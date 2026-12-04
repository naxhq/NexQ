//! Live STT latency with both sides local. Ignored: needs model files and takes minutes.
//!
//! Feeds two speech WAVs (16 kHz mono) in real time, 10 ms chunks paced on the wall clock,
//! into two provider instances at once (You + Them), the way the live audio loop does
//! (one loop feeds both sides, one chunk each per tick), and measures per side.
//!
//! cargo test --test live_latency -- --ignored --nocapture
//! env: NEXQ_LAT_ENGINES=parakeet,whisper (You,Them)   NEXQ_LAT_YOU/NEXQ_LAT_THEM = wav paths
//!      NEXQ_LAT_PARAKEET / NEXQ_LAT_NEMOTRON = model dir        NEXQ_LAT_WHISPER = ggml file
//!      NEXQ_LAT_AFFINITY = hex mask (default 55 = 4 physical cores)   NEXQ_ORT_THREADS = per session (default: the app's own choice)
//!      NEXQ_LAT_YOU / NEXQ_LAT_THEM / NEXQ_LAT_WARM = 16 kHz mono s16 WAV paths (any speech recordings)
//!      NEXQ_LAT_LIVE_THRESHOLD = live clustering threshold (default 0.40); a higher one over-splits voices, to exercise the after-meeting merge
//!      NEXQ_LAT_SPEAKERS = path of the CAM++ speaker model: local diarization on Them ("Tell speakers apart", Only on this PC),
//!        wired as the app wires it (chunks to the `LiveDiarizer` worker, final lines through `LineLabeler`, in the same
//!        sequential loop that also reads the partials). Chunks then carry epoch-ms stamps, as the capture stamps them.
//!      NEXQ_LAT_THEM_PERAPP = path of ffplay.exe: Them is not fed from the file but played by ffplay and captured
//!        by the app's own per-app capture (`process_loopback::spawn`, ThemAudioSource::App "ffplay.exe"); it is audible.

#![cfg(windows)]

use nexq_lib::audio::{AudioChunk, AudioSource};
use nexq_lib::stt::provider::{DualPassConfig, STTProvider, TranscriptResult};
use std::sync::{Arc, RwLock};
use std::time::{Duration, Instant};

#[link(name = "winmm")]
extern "system" {
    fn timeBeginPeriod(u: u32) -> u32;
}

/// (arrival time, samples) of every chunk the per-app capture delivered.
static ARRIVALS: std::sync::Mutex<Vec<(Instant, Vec<i16>)>> = std::sync::Mutex::new(Vec::new());

fn pin(mask: usize) {
    use windows::Win32::System::Threading::{GetCurrentProcess, SetProcessAffinityMask};
    unsafe {
        SetProcessAffinityMask(GetCurrentProcess(), mask).expect("affinity");
        timeBeginPeriod(1);
    }
}

/// NEXQ_LAT_CAP = percent of the pinned cores' worth of CPU this process may use (Job Object hard cap, this process only).
fn cap(mask: usize) {
    #[repr(C)] struct CpuRate { flags: u32, rate: u32 }
    #[link(name = "kernel32")]
    extern "system" {
        fn CreateJobObjectW(a: *const u8, n: *const u16) -> isize;
        fn SetInformationJobObject(h: isize, class: i32, info: *const CpuRate, len: u32) -> i32;
        fn AssignProcessToJobObject(h: isize, p: isize) -> i32;
        fn GetCurrentProcess() -> isize;
    }
    let Some(pct) = std::env::var("NEXQ_LAT_CAP").ok().and_then(|v| v.parse::<f64>().ok()) else { return };
    let total = std::thread::available_parallelism().unwrap().get() as f64;
    // CpuRate is hundredths of a percent of ALL logical processors.
    let rate = (pct / 100.0 * mask.count_ones() as f64 / total * 10_000.0).round().max(1.0) as u32;
    unsafe {
        let job = CreateJobObjectW(std::ptr::null(), std::ptr::null());
        assert!(job != 0, "CreateJobObject");
        let info = CpuRate { flags: 1 | 4, rate }; // ENABLE | HARD_CAP
        assert!(SetInformationJobObject(job, 15, &info, 8) != 0, "SetInformationJobObject");
        assert!(AssignProcessToJobObject(job, GetCurrentProcess()) != 0, "AssignProcessToJobObject");
    }
    println!("CAP {pct}% of {} cores = CpuRate {rate}/10000 of {total} logical processors (~{:.2} cores)", mask.count_ones(), pct / 100.0 * mask.count_ones() as f64);
}

fn proc_cpu_secs() -> f64 {
    use windows::Win32::Foundation::FILETIME;
    use windows::Win32::System::Threading::{GetCurrentProcess, GetProcessTimes};
    let (mut c, mut e, mut k, mut u) = (FILETIME::default(), FILETIME::default(), FILETIME::default(), FILETIME::default());
    unsafe { GetProcessTimes(GetCurrentProcess(), &mut c, &mut e, &mut k, &mut u).unwrap() };
    let t = |f: FILETIME| ((f.dwHighDateTime as u64) << 32 | f.dwLowDateTime as u64) as f64 / 1e7;
    t(k) + t(u)
}

fn read_wav(path: &str) -> Vec<i16> {
    let mut r = hound::WavReader::open(path).unwrap_or_else(|e| panic!("{path}: {e}"));
    let s = r.spec();
    assert_eq!((s.channels, s.sample_rate, s.bits_per_sample), (1, 16000, 16), "{path} must be 16k mono s16");
    r.samples::<i16>().map(|x| x.unwrap()).collect()
}

/// Speech spans (start, end) in seconds: 20 ms frames above -42 dBFS, gaps under 1.0 s merged.
fn spans(pcm: &[i16]) -> Vec<(f64, f64)> {
    let frame = 320;
    let thr = 10f64.powf(-42.0 / 20.0) * 32768.0;
    let mut active: Vec<bool> = pcm
        .chunks(frame)
        .map(|f| (f.iter().map(|&x| (x as f64).powi(2)).sum::<f64>() / f.len() as f64).sqrt() > thr)
        .collect();
    // drop blips shorter than 60 ms
    let n = active.len();
    let mut i = 0;
    while i < n {
        if active[i] {
            let mut j = i;
            while j < n && active[j] { j += 1; }
            if j - i < 3 { for a in &mut active[i..j] { *a = false; } }
            i = j;
        } else { i += 1; }
    }
    let mut out: Vec<(f64, f64)> = Vec::new();
    let mut i = 0;
    while i < n {
        if active[i] {
            let mut j = i;
            while j < n && active[j] { j += 1; }
            let (s, e) = (i as f64 * 0.02, j as f64 * 0.02);
            match out.last_mut() {
                Some(l) if s - l.1 < 1.0 => l.1 = e,
                _ => out.push((s, e)),
            }
            i = j;
        } else { i += 1; }
    }
    out
}

#[derive(Clone, Debug)]
struct Ev { t: f64, fin: bool, text: String, seg: String, tag: Option<String>, win: (u64, u64) }

fn epoch_ms() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_millis() as u64
}

fn pct(v: &mut Vec<f64>, p: f64) -> f64 {
    if v.is_empty() { return f64::NAN; }
    v.sort_by(|a, b| a.partial_cmp(b).unwrap());
    v[(((v.len() - 1) as f64) * p).round() as usize]
}

fn make_provider(engine: &str) -> Box<dyn STTProvider> {
    match engine {
        "parakeet" => {
            let dir = std::env::var("NEXQ_LAT_PARAKEET").expect("NEXQ_LAT_PARAKEET");
            let mut p = nexq_lib::stt::ort_streaming::OrtStreamingSTT::new(dir.into());
            p.set_language("en");
            Box::new(p)
        }
        "nemotron" => {
            let dir = std::env::var("NEXQ_LAT_NEMOTRON").expect("NEXQ_LAT_NEMOTRON");
            let mut p = nexq_lib::stt::ort_streaming::OrtStreamingSTT::new(dir.into());
            p.set_language("en");
            Box::new(p)
        }
        "whisper" => {
            let f = std::env::var("NEXQ_LAT_WHISPER").expect("NEXQ_LAT_WHISPER");
            let mut p = nexq_lib::stt::whisper_cpp::WhisperCppSTT::new(f.into(), Arc::new(RwLock::new(DualPassConfig::default())));
            p.set_language("en");
            p.set_vocabulary(Vec::new());
            Box::new(p)
        }
        o => panic!("engine {o}"),
    }
}

struct Side {
    name: &'static str,
    source: AudioSource,
    pcm: Vec<i16>,
    provider: Box<dyn STTProvider>,
    events: Arc<std::sync::Mutex<Vec<(Instant, TranscriptResult)>>>,
    /// (recorded at, milliseconds the final line waited in the speaker labeler) (Them with speakers on).
    label_wait: Arc<std::sync::Mutex<Vec<(Instant, f64)>>>,
}

/// NEXQ_LAT_LOG=debug|info|...: the app's `log` lines (capture timing at debug) on stderr.
struct StderrLog(log::LevelFilter);
impl log::Log for StderrLog {
    fn enabled(&self, m: &log::Metadata) -> bool { m.level() <= self.0 && m.target().starts_with("nexq_lib") }
    fn log(&self, r: &log::Record) { if self.enabled(r.metadata()) { eprintln!("LOG {:?} {} {}", Instant::now(), r.level(), r.args()); } }
    fn flush(&self) {}
}

#[test]
#[ignore]
fn live_latency_both_sides_local() {
    if let Some(level) = std::env::var("NEXQ_LAT_LOG").ok().and_then(|v| v.parse::<log::LevelFilter>().ok()) {
        let _ = log::set_logger(Box::leak(Box::new(StderrLog(level))));
        log::set_max_level(level);
    }
    let mask = usize::from_str_radix(&std::env::var("NEXQ_LAT_AFFINITY").unwrap_or("55".into()), 16).unwrap();
    pin(mask);
    cap(mask);
    nexq_lib::stt::lat_probe::enable();
    let engines = std::env::var("NEXQ_LAT_ENGINES").unwrap_or("parakeet,parakeet".into());
    let eng: Vec<&str> = engines.split(',').collect();
    let you_pcm = read_wav(&std::env::var("NEXQ_LAT_YOU").expect("NEXQ_LAT_YOU"));
    let mut them_pcm = read_wav(&std::env::var("NEXQ_LAT_THEM").expect("NEXQ_LAT_THEM"));
    // NEXQ_LAT_THEM_GAIN=0.7071: Them's file scaled (to see what a level drop alone does).
    if let Some(g) = std::env::var("NEXQ_LAT_THEM_GAIN").ok().and_then(|v| v.parse::<f64>().ok()) {
        for s in them_pcm.iter_mut() { *s = (*s as f64 * g).round().clamp(-32768.0, 32767.0) as i16; }
        println!("GAIN: Them scaled by {g}");
    }
    // NEXQ_LAT_THEM_PHASE=n: n samples of silence in front of Them's file (moves every chunk and VAD window against the speech).
    if let Some(n) = std::env::var("NEXQ_LAT_THEM_PHASE").ok().and_then(|v| v.parse::<usize>().ok()) {
        let mut shifted = vec![0i16; n];
        shifted.extend_from_slice(&them_pcm);
        them_pcm = shifted;
        println!("PHASE: {n} samples of silence in front of Them");
    }
    // NEXQ_LAT_THEM_ROUNDTRIP=1: Them's file goes through the capture's own conversion (16 kHz -> 48 kHz stereo f32 -> `PcmConverter`)
    // with no Windows audio in between. Tells our resampler's effect from the capture's.
    if std::env::var("NEXQ_LAT_THEM_ROUNDTRIP").is_ok() {
        let mut conv = nexq_lib::audio::per_app::PcmConverter::new();
        let mut out = Vec::with_capacity(them_pcm.len());
        let mut prev = 0f32;
        for block in them_pcm.chunks(160) {
            let mut bytes = Vec::with_capacity(block.len() * 3 * 8);
            for &s in block {
                let cur = s as f32 / 32768.0;
                for k in 0..3 { let v = prev + (cur - prev) * (k as f32 + 1.0) / 3.0; bytes.extend_from_slice(&v.to_le_bytes()); bytes.extend_from_slice(&v.to_le_bytes()); }
                prev = cur;
            }
            out.extend(conv.process(&bytes));
        }
        println!("ROUNDTRIP: Them {} -> {} samples through PcmConverter", them_pcm.len(), out.len());
        them_pcm = out;
    }
    let warm = read_wav(&std::env::var("NEXQ_LAT_WARM").expect("NEXQ_LAT_WARM"));
    println!("CONFIG engines={engines} affinity=0x{mask:x} threads={:?}", std::env::var("NEXQ_ORT_THREADS").ok());

    let rt = tokio::runtime::Builder::new_multi_thread().worker_threads(2).enable_all().build().unwrap();
    // Local speaker detection on Them, as `start_for_meeting` starts it (the model loads on the worker's thread).
    let speakers_model = std::env::var("NEXQ_LAT_SPEAKERS").ok();
    let diarizer: Option<Arc<nexq_lib::diarize::live::LiveDiarizer>> = speakers_model.as_ref().map(|m| {
        println!("SPEAKERS on: CAM++ {m}");
        Arc::new(nexq_lib::diarize::live::LiveDiarizer::start(
            m.into(),
            { let mut c = nexq_lib::diarize::cluster::OnlineConfig::default(); if let Some(t) = std::env::var("NEXQ_LAT_LIVE_THRESHOLD").ok().and_then(|v| v.parse().ok()) { println!("SPEAKERS live threshold forced to {t} (over-splits on purpose, to show the after-meeting merge)"); c.threshold = t; } c },
            Box::new(|c| println!("SPEAKERS new voice: speaker {}", c + 1)),
        ))
    });
    let labeler = diarizer.clone().map(|d| Arc::new(nexq_lib::diarize::live::LineLabeler::new(d, false).for_local_engine(true)));
    // Both providers exist before either starts, as in the app, so the thread decision sees two local sessions.
    let mut made = Vec::new();
    for (i, (name, source, pcm)) in [("You", AudioSource::Mic, you_pcm), ("Them", AudioSource::System, them_pcm)].into_iter().enumerate() {
        made.push((name, source, pcm, make_provider(eng[i])));
    }
    let mut sides: Vec<Side> = Vec::new();
    for (name, source, pcm, mut provider) in made {
        std::env::set_var("NEXQ_LAT_TAG", name);
        let (tx, mut rx) = tokio::sync::mpsc::channel::<TranscriptResult>(256);
        rt.block_on(provider.start_stream(tx)).expect("start_stream");
        let events = Arc::new(std::sync::Mutex::new(Vec::new()));
        let label_wait = Arc::new(std::sync::Mutex::new(Vec::new()));
        let ev2 = events.clone();
        let lw2 = label_wait.clone();
        // Them with speakers on: one sequential loop, as the app's transcript task is. A final waits in the
        // labeler (up to 1 s) before it is recorded, and a partial behind it waits too.
        let side_labeler = if name == "Them" { labeler.clone() } else { None };
        let handle = rt.handle().clone();
        std::thread::spawn(move || {
            while let Some(mut r) = rx.blocking_recv() {
                if let Some(l) = side_labeler.as_ref() {
                    if r.is_final {
                        let t = Instant::now();
                        handle.block_on(l.label(&mut r));
                        lw2.lock().unwrap().push((Instant::now(), t.elapsed().as_secs_f64() * 1000.0));
                    }
                }
                ev2.lock().unwrap().push((Instant::now(), r));
            }
        });
        sides.push(Side { name, source, pcm, provider, events, label_wait });
    }

    // Model load + warm-up through the same path, results discarded.
    std::thread::sleep(Duration::from_secs(10));
    let chunk = 160usize;
    let tick = Duration::from_millis(10);
    let mut perapp_rx: Option<tokio::sync::mpsc::Receiver<AudioChunk>> = None;
    let mut perapp_onset: Option<Instant> = None;
    let feed_all = |sides: &mut Vec<Side>, pcms: &[&[i16]], offsets: &[usize], perapp_rx: &mut Option<tokio::sync::mpsc::Receiver<AudioChunk>>, perapp_onset: &mut Option<Instant>| -> (Vec<f64>, Instant) {
        let t0 = Instant::now();
        let total = pcms.iter().zip(offsets).map(|(p, o)| (p.len() + o) / chunk + 1).max().unwrap();
        let mut lag = Vec::with_capacity(total);
        for k in 0..total {
            let due = t0 + tick * k as u32;
            loop {
                let now = Instant::now();
                if now >= due { lag.push((now - due).as_secs_f64() * 1000.0); break; }
                if due - now > Duration::from_millis(2) { std::thread::sleep(Duration::from_millis(1)); } else { std::hint::spin_loop(); }
            }
            for (si, side) in sides.iter_mut().enumerate() {
                if si == 1 {
                    if let Some(rx) = perapp_rx.as_mut() {
                        // Them comes from the per-app capture: whatever it delivered since the last tick, as delivered.
                        while let Ok(c) = rx.try_recv() {
                            ARRIVALS.lock().unwrap().push((Instant::now(), c.pcm_data.clone()));
                            if perapp_onset.is_none() && c.pcm_data.iter().any(|s| s.unsigned_abs() > 3000) { *perapp_onset = Some(Instant::now()); println!("PERAPP: first loud audio heard"); }
                            if let Some(d) = diarizer.as_ref() { d.feed(&c.pcm_data, c.timestamp_ms); }
                            rt.block_on(side.provider.feed_audio(c)).unwrap();
                        }
                        continue;
                    }
                }
                let start = offsets[si] / chunk;
                if k < start { continue; }
                let a = (k - start) * chunk;
                let data = if a < pcms[si].len() { pcms[si][a..(a + chunk).min(pcms[si].len())].to_vec() } else { vec![0i16; chunk] };
                // With speakers on the stamp is the wall clock (as the capture stamps), so the labeler's windows line up.
                let stamp = if diarizer.is_some() { epoch_ms() } else { (k * 10) as u64 };
                let c = AudioChunk { pcm_data: data, source: side.source.clone(), timestamp_ms: stamp, is_speech: true };
                if si == 1 { if let Some(d) = diarizer.as_ref() { d.feed(&c.pcm_data, c.timestamp_ms); } }
                rt.block_on(side.provider.feed_audio(c)).unwrap();
            }
        }
        (lag, t0)
    };
    let mut padded = warm.clone();
    padded.extend(vec![0i16; 16000 * 3]);
    feed_all(&mut sides, &[&padded, &padded], &[0, 0], &mut None, &mut None);
    std::thread::sleep(Duration::from_secs(3));
    let before: std::collections::HashMap<_, _> = nexq_lib::stt::lat_probe::snapshot();
    for s in &sides { s.events.lock().unwrap().clear(); s.label_wait.lock().unwrap().clear(); }

    // Measured run.
    let cpu0 = proc_cpu_secs();
    let wall0 = Instant::now();
    let epoch0 = epoch_ms();
    let (p0, p1) = (sides[0].pcm.clone(), sides[1].pcm.clone());
    // Optional: Them through the app's per-app capture of a real player process.
    let mut _player = None;
    let mut _capture = None;
    // NEXQ_LAT_THEM_REPLAY = schedule written by NEXQ_LAT_DUMP_ARR: Them is NEXQ_LAT_THEM (the dumped capture) delivered
    // in the same chunks at the same times the capture delivered them. Tells the audio's content from its timing.
    if let Ok(schedule) = std::env::var("NEXQ_LAT_THEM_REPLAY") {
        let (tx, rx) = tokio::sync::mpsc::channel::<AudioChunk>(4096);
        let pcm = sides[1].pcm.clone();
        let plan: Vec<(f64, usize)> = std::fs::read_to_string(&schedule).expect("schedule").lines()
            .filter_map(|l| { let mut p = l.split(','); Some((p.next()?.parse().ok()?, p.next()?.parse().ok()?)) }).collect();
        let t_start = Instant::now();
        std::thread::spawn(move || {
            let mut at = 0usize;
            for (t, n) in plan {
                let due = t_start + Duration::from_secs_f64(t);
                loop {
                    let now = Instant::now();
                    if now >= due { break; }
                    if due - now > Duration::from_millis(2) { std::thread::sleep(Duration::from_millis(1)); } else { std::hint::spin_loop(); }
                }
                let end = (at + n).min(pcm.len());
                if tx.blocking_send(AudioChunk { pcm_data: pcm[at..end].to_vec(), source: AudioSource::System, timestamp_ms: epoch_ms(), is_speech: false }).is_err() { break; }
                at = end;
            }
        });
        perapp_rx = Some(rx);
        println!("REPLAY: Them is the dumped capture, delivered on the recorded schedule {schedule}");
    }
    if let Ok(ffplay) = std::env::var("NEXQ_LAT_THEM_PERAPP") {
        let (tx, rx) = tokio::sync::mpsc::channel::<AudioChunk>(4096);
        let spec = nexq_lib::audio::process_loopback::AppCaptureSpec {
            source: nexq_lib::audio::per_app::ThemAudioSource::app("ffplay.exe", None),
            tx,
            route: Arc::new(nexq_lib::audio::per_app::ThemRoute::new(false)),
            report: Arc::new(|st| println!("PERAPP status: {} {:?}", st.state, st.app_name)),
        };
        _capture = Some(nexq_lib::audio::process_loopback::spawn(spec).expect("per-app capture"));
        let them_path = std::env::var("NEXQ_LAT_THEM").unwrap();
        // Not a child of this process: the capture leaves the app's own process tree out (as it must for NexQ itself).
        // NEXQ_LAT_FFPLAY_AF: an audio filter for the player, e.g. "pan=stereo|c0=c0|c1=c0" to send both channels at full level
        // (a mono file played as is reaches the capture 3 dB lower: Windows mixes mono into stereo at -3 dB).
        // The player starts through `cmd`, which would read a `|` as a pipe: it is escaped here.
        let af: Vec<String> = std::env::var("NEXQ_LAT_FFPLAY_AF").ok().map(|f| vec!["-af".to_string(), f.replace('|', "^|")]).unwrap_or_default();
        _player = Some(std::process::Command::new("cmd").args(["/c", "start", "/b", "", &ffplay, "-nodisp", "-autoexit", "-loglevel", "quiet"]).args(&af).arg(&them_path).stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null()).spawn().expect("ffplay"));
        perapp_rx = Some(rx);
        println!("PERAPP: ffplay + per-app capture for Them");
    }
    let (lag, t0) = feed_all(&mut sides, &[&p0, &p1], &[0, 0], &mut perapp_rx, &mut perapp_onset);
    // Clock offset between the file and what the capture heard: first loud sample in each.
    {
        let a = ARRIVALS.lock().unwrap();
        if !a.is_empty() {
            let mut gaps: Vec<f64> = a.windows(2).map(|w| (w[1].0 - w[0].0).as_secs_f64() * 1000.0).collect();
            let mut sizes: Vec<f64> = a.iter().map(|x| x.1.len() as f64 / 16.0).collect();
            println!("PERAPP chunks: n={} size ms p50={:.0} p95={:.0} max={:.0}; arrival gap ms p50={:.1} p95={:.1} max={:.1}", a.len(), pct(&mut sizes, 0.5), pct(&mut sizes, 0.95), sizes.iter().cloned().fold(0.0, f64::max), pct(&mut gaps, 0.5), pct(&mut gaps, 0.95), gaps.iter().cloned().fold(0.0, f64::max));
        }
    }
    // NEXQ_LAT_DUMP_ARR = path prefix: the audio the capture delivered (<prefix>.wav) and when each chunk arrived (<prefix>.csv: seconds from the feed start, samples).
    if let Ok(prefix) = std::env::var("NEXQ_LAT_DUMP_ARR") {
        let a = ARRIVALS.lock().unwrap();
        if !a.is_empty() {
            let spec = hound::WavSpec { channels: 1, sample_rate: 16000, bits_per_sample: 16, sample_format: hound::SampleFormat::Int };
            let mut w = hound::WavWriter::create(format!("{prefix}.wav"), spec).expect("dump wav");
            for (_, c) in a.iter() { for &s in c { w.write_sample(s).unwrap(); } }
            w.finalize().unwrap();
            let csv: String = a.iter().map(|(i, c)| format!("{:.6},{}\n", (*i - t0).as_secs_f64(), c.len())).collect();
            std::fs::write(format!("{prefix}.csv"), csv).expect("dump csv");
            println!("DUMP: {} chunks written to {prefix}.wav/.csv", a.len());
        }
    }
    let perapp_shift: f64 = match perapp_onset {
        Some(o) => {
            let file_onset = sides[1].pcm.iter().position(|s| s.unsigned_abs() > 3000).unwrap_or(0) as f64 / 16000.0;
            let shift = (o - t0).as_secs_f64() - file_onset;
            println!("PERAPP: file onset {file_onset:.3}s, heard at {:.3}s => capture path + player start offset {shift:+.3}s (subtracted from Them times)", (o - t0).as_secs_f64());
            shift
        }
        None => 0.0,
    };
    // Per-app only: speech spans as they ARRIVED at the app (arrival time of the chunk holding each span's
    // first and last loud frame, less the part of the chunk after that sample). Independent of the player's
    // start-up and of its clock drifting against ours; includes the capture path's own delay, as the app sees it.
    let cap_spans: Option<Vec<(f64, f64)>> = {
        let a = ARRIVALS.lock().unwrap();
        if a.is_empty() { None } else {
            let mut pcm: Vec<i16> = Vec::new();
            let mut starts: Vec<usize> = Vec::new();
            for (_, c) in a.iter() { starts.push(pcm.len()); pcm.extend_from_slice(c); }
            let wall_of = |idx: usize| -> f64 {
                let k = starts.partition_point(|&st| st <= idx).saturating_sub(1);
                let end = starts[k] + a[k].1.len();
                (a[k].0 - t0).as_secs_f64() - (end - idx) as f64 / 16000.0
            };
            Some(spans(&pcm).into_iter().map(|(s, e)| (wall_of((s * 16000.0) as usize), wall_of(((e * 16000.0) as usize).min(pcm.len() - 1)))).collect())
        }
    };
    let feed_wall = wall0.elapsed().as_secs_f64();
    std::thread::sleep(Duration::from_secs(5));
    let wall = wall0.elapsed().as_secs_f64();
    let cpu = proc_cpu_secs() - cpu0;
    let after = nexq_lib::stt::lat_probe::snapshot();

    let mut lag_s = lag.clone();
    println!("FEEDER tick lag ms: p50={:.2} p95={:.2} max={:.2}", pct(&mut lag_s, 0.5), pct(&mut lag_s, 0.95), lag.iter().cloned().fold(0.0, f64::max));
    println!("PROCESS cpu={:.1}s wall={:.1}s (feed {:.1}s) => {:.2} cores busy = {:.0}% of {} cores", cpu, wall, feed_wall, cpu / wall, cpu / wall / mask.count_ones() as f64 * 100.0, mask.count_ones());

    for side in sides.iter() {
        let audio_secs = side.pcm.len() as f64 / 16000.0;
        let evs: Vec<Ev> = side.events.lock().unwrap().iter()
            .filter(|(_, r)| !r.is_interim_clear() && !r.text.trim().is_empty())
            .map(|(i, r)| Ev { t: (*i - t0).as_secs_f64() - if side.name == "Them" { perapp_shift } else { 0.0 }, fin: r.is_final, text: r.text.clone(), seg: r.segment_id.clone().unwrap_or_default(), tag: r.speaker_tag.clone(), win: nexq_lib::diarize::live::line_window(r) })
            .collect();
        let sp = spans(&side.pcm);
        println!("\n===== {} ({}) audio={:.1}s utterances={} events={} (partials {}, finals {})", side.name, eng[if side.name == "You" { 0 } else { 1 }],
            audio_secs, sp.len(), evs.len(), evs.iter().filter(|e| !e.fin).count(), evs.iter().filter(|e| e.fin).count());
        for e in &evs { println!("  EV t={:7.2} {} {:?} {}", e.t, if e.fin { "FINAL  " } else { "partial" }, e.seg, e.text); }
        if diarizer.is_some() && side.name == "Them" {
            for e in evs.iter().filter(|e| e.fin) { println!("  TAG t={:7.2} win={:.2}-{:.2} {}", e.t, e.win.0.saturating_sub(epoch0) as f64 / 1000.0, e.win.1.saturating_sub(epoch0) as f64 / 1000.0, e.tag.clone().unwrap_or("-".into())); }
            let mut lw: Vec<f64> = side.label_wait.lock().unwrap().iter().map(|x| x.1).collect();
            println!("  LABEL WAIT ms (final lines in the speaker labeler): n={} p50={:.0} p95={:.0} max={:.0}", lw.len(), pct(&mut lw, 0.5), pct(&mut lw, 0.95), lw.iter().cloned().fold(0.0, f64::max));
            if let Some(d) = diarizer.as_ref() {
                println!("  SPEAKERS found={} dropped_chunks={} failed={}", d.speaker_count(), d.dropped_chunks(), d.is_failed());
                // The after-meeting pass, as `diarize::session::after_meeting` runs it: finish, then plan the merges.
                d.finish();
                let waited = Instant::now();
                while !d.is_finished() && d.is_alive() && waited.elapsed() < Duration::from_secs(30) { std::thread::sleep(Duration::from_millis(100)); }
                let history = d.take_history();
                let mut secs: std::collections::BTreeMap<usize, f32> = Default::default();
                for u in &history { if let Some(s) = u.speaker { *secs.entry(s + 1).or_default() += u.seconds; } }
                println!("  HISTORY utterances={} seconds per live speaker: {:?}", history.len(), secs);
                let merges = nexq_lib::diarize::post::plan_merges(&history, nexq_lib::diarize::cluster::RefineConfig::default());
                println!("  AFTER-MEETING merges (from -> into, 1-based): {:?}", merges.iter().map(|(f, t)| (f + 1, t + 1)).collect::<Vec<_>>());
                let gone: std::collections::BTreeSet<usize> = merges.iter().map(|m| m.0 + 1).collect();
                println!("  AFTER-MEETING speakers left: {:?}", secs.keys().filter(|k| !gone.contains(k)).collect::<Vec<_>>());
            }
        }

        let (mut first, mut finals_after, mut spacing, mut lines) = (Vec::new(), Vec::new(), Vec::new(), Vec::new());
        let mut no_partial = 0;
        let mut no_final = 0;
        for (k, &(s, e)) in sp.iter().enumerate() {
            let next = sp.get(k + 1).map(|x| x.0).unwrap_or(f64::MAX);
            let fp = evs.iter().find(|x| !x.fin && x.t >= s && x.t < next).map(|p| p.t - s);
            let fa_ = evs.iter().find(|x| x.fin && x.t >= e && x.t < next).map(|f| f.t - e);
            println!("  SPAN {:2} speech {:7.2}-{:7.2} ({:5.1}s)  first_partial={:?}  final_after={:?}", k, s, e, e - s, fp.map(|v| (v * 100.0).round() / 100.0), fa_.map(|v| (v * 100.0).round() / 100.0));
            if let Some(v) = fp { first.push(v); } else { no_partial += 1; }
            if let Some(v) = fa_ { finals_after.push(v); } else { no_final += 1; }
            let inside: Vec<&Ev> = evs.iter().filter(|x| x.t >= s && x.t <= e).collect();
            let mut prev = s; // spacing from speech start to first event counted separately as first-partial latency
            let mut first_ev = true;
            for x in &inside { if !first_ev { spacing.push(x.t - prev); } first_ev = false; prev = x.t; }
            let mut last_ref = s;
            for f in evs.iter().filter(|x| x.fin && x.t > s && x.t < e + 6.0 && x.t < next) { lines.push((f.t - last_ref, k)); last_ref = f.t; }
        }
        let ml = |v: &Vec<f64>| v.iter().cloned().fold(f64::NAN, f64::max);
        let mut fs = first.clone(); let mut fa = finals_after.clone(); let mut sg = spacing.clone();
        let mut ld: Vec<f64> = lines.iter().map(|x| x.0).collect();
        println!("  FIRST PARTIAL s: n={} p50={:.2} p95={:.2} max={:.2} (utterances with no partial: {})", first.len(), pct(&mut fs, 0.5), pct(&mut fs, 0.95), ml(&first), no_partial);
        println!("  PARTIAL SPACING s (events while speaking): n={} p50={:.2} p95={:.2} max={:.2}", spacing.len(), pct(&mut sg, 0.5), pct(&mut sg, 0.95), ml(&spacing));
        println!("  FINAL AFTER PAUSE s: n={} p50={:.2} p95={:.2} max={:.2} (utterances with no final: {})", finals_after.len(), pct(&mut fa, 0.5), pct(&mut fa, 0.95), ml(&finals_after), no_final);
        println!("  LONGEST LINE s (speech start/prev final -> final): n={} p50={:.2} max={:.2}", ld.len(), pct(&mut ld, 0.5), ml(&lines.iter().map(|x| x.0).collect()));
        println!("  LONGEST UTTERANCE FED s: {:.1}", sp.iter().map(|x| x.1 - x.0).fold(0.0, f64::max));
        if side.name == "Them" {
            if let Some(cs) = cap_spans.as_ref() {
                let raw: Vec<Ev> = evs.iter().map(|e| Ev { t: e.t + perapp_shift, ..e.clone() }).collect();
                let (mut f1, mut f2, mut f3) = (Vec::new(), Vec::new(), Vec::new());
                let (mut np, mut nf) = (0, 0);
                for (k, &(s, e)) in cs.iter().enumerate() {
                    let next = cs.get(k + 1).map(|x| x.0).unwrap_or(f64::MAX);
                    match raw.iter().find(|x| !x.fin && x.t >= s && x.t < next) { Some(p) => f1.push(p.t - s), None => np += 1 }
                    match raw.iter().find(|x| x.fin && x.t >= e && x.t < next) { Some(f) => f2.push(f.t - e), None => nf += 1 }
                    let inside: Vec<&Ev> = raw.iter().filter(|x| x.t >= s && x.t <= e).collect();
                    for w in inside.windows(2) { f3.push(w[1].t - w[0].t); }
                }
                let mx = |v: &Vec<f64>| v.iter().cloned().fold(f64::NAN, f64::max);
                let (m1, m2, m3) = (mx(&f1), mx(&f2), mx(&f3));
                // Per span: the first partial and final as the capture heard the span, and (speakers on) the speaker-label wait
                // of the final recorded just before the partial, plus the longest wait among finals recorded from 1 s before
                // the span start to the partial. Times are seconds from the start of the feed.
                let lws: Vec<(f64, f64)> = side.label_wait.lock().unwrap().iter().map(|(i, w)| ((*i - t0).as_secs_f64(), *w)).collect();
                for (k, &(s, e)) in cs.iter().enumerate() {
                    let next = cs.get(k + 1).map(|x| x.0).unwrap_or(f64::MAX);
                    let p = raw.iter().find(|x| !x.fin && x.t >= s && x.t < next);
                    let f = raw.iter().find(|x| x.fin && x.t >= e && x.t < next);
                    let (prev, mx) = match p {
                        Some(p) if !lws.is_empty() => {
                            let prev = lws.iter().filter(|x| x.0 <= p.t).next_back().map(|x| format!("{:.0}ms (recorded {:.2}s before the partial)", x.1, p.t - x.0)).unwrap_or("-".into());
                            let mx = lws.iter().filter(|x| x.0 >= s - 1.0 && x.0 <= p.t).map(|x| x.1).fold(0.0, f64::max);
                            (prev, format!("{mx:.0}ms"))
                        }
                        _ => ("-".into(), "-".into()),
                    };
                    println!("  ARR SPAN {:2} arrived {:7.2}-{:7.2}  first_partial={}  final_after={}  label_wait_prev={}  label_wait_max_1s_before={}", k, s, e,
                        p.map(|p| format!("{:.2}", p.t - s)).unwrap_or("-".into()), f.map(|f| format!("{:.2}", f.t - e)).unwrap_or("-".into()), prev, mx);
                }
                println!("  ARR spans heard by the capture: {} (file {})", cs.len(), sp.len());
                println!("  ARR FIRST PARTIAL s: n={} p50={:.2} p95={:.2} max={:.2} (no partial: {})", f1.len(), pct(&mut f1, 0.5), pct(&mut f1, 0.95), m1, np);
                println!("  ARR PARTIAL SPACING s: n={} p50={:.2} p95={:.2} max={:.2}", f3.len(), pct(&mut f3, 0.5), pct(&mut f3, 0.95), m3);
                println!("  ARR FINAL AFTER PAUSE s: n={} p50={:.2} p95={:.2} max={:.2} (no final: {})", f2.len(), pct(&mut f2, 0.5), pct(&mut f2, 0.95), m2, nf);
            }
        }
        let tag = side.name;
        let key = after.keys().find(|k| k.ends_with(&format!("-{tag}"))).cloned();
        if let Some(k) = key {
            let a = after[&k]; let b = before.get(&k).cloned().unwrap_or((0, 0, 0));
            let ns = a.0 - b.0; let n = a.1 - b.1;
            println!("  DECODE: {} decodes, total {:.1}s over {:.1}s audio => RTF {:.3}; mean {:.0} ms, longest {:.0} ms", n, ns as f64 / 1e9, audio_secs, ns as f64 / 1e9 / audio_secs, ns as f64 / 1e6 / n.max(1) as f64, a.2 as f64 / 1e6);
        } else { println!("  DECODE: no probe for {tag}"); }
    }
    for s in sides.iter_mut() { let _ = rt.block_on(s.provider.stop_stream()); }
}
