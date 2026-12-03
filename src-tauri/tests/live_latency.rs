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
static ARRIVALS: std::sync::Mutex<Vec<(Instant, usize)>> = std::sync::Mutex::new(Vec::new());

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
struct Ev { t: f64, fin: bool, text: String, seg: String }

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
}

#[test]
#[ignore]
fn live_latency_both_sides_local() {
    let mask = usize::from_str_radix(&std::env::var("NEXQ_LAT_AFFINITY").unwrap_or("55".into()), 16).unwrap();
    pin(mask);
    cap(mask);
    nexq_lib::stt::lat_probe::enable();
    let engines = std::env::var("NEXQ_LAT_ENGINES").unwrap_or("parakeet,parakeet".into());
    let eng: Vec<&str> = engines.split(',').collect();
    let you_pcm = read_wav(&std::env::var("NEXQ_LAT_YOU").expect("NEXQ_LAT_YOU"));
    let them_pcm = read_wav(&std::env::var("NEXQ_LAT_THEM").expect("NEXQ_LAT_THEM"));
    let warm = read_wav(&std::env::var("NEXQ_LAT_WARM").expect("NEXQ_LAT_WARM"));
    println!("CONFIG engines={engines} affinity=0x{mask:x} threads={:?}", std::env::var("NEXQ_ORT_THREADS").ok());

    let rt = tokio::runtime::Builder::new_multi_thread().worker_threads(2).enable_all().build().unwrap();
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
        let ev2 = events.clone();
        std::thread::spawn(move || {
            while let Some(r) = rx.blocking_recv() {
                ev2.lock().unwrap().push((Instant::now(), r));
            }
        });
        sides.push(Side { name, source, pcm, provider, events });
    }

    // Model load + warm-up through the same path, results discarded.
    std::thread::sleep(Duration::from_secs(10));
    let chunk = 160usize;
    let tick = Duration::from_millis(10);
    let mut perapp_rx: Option<tokio::sync::mpsc::Receiver<AudioChunk>> = None;
    let mut perapp_onset: Option<Instant> = None;
    let mut feed_all = |sides: &mut Vec<Side>, pcms: &[&[i16]], offsets: &[usize], perapp_rx: &mut Option<tokio::sync::mpsc::Receiver<AudioChunk>>, perapp_onset: &mut Option<Instant>| -> (Vec<f64>, Instant) {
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
                            ARRIVALS.lock().unwrap().push((Instant::now(), c.pcm_data.len()));
                            if perapp_onset.is_none() && c.pcm_data.iter().any(|s| s.unsigned_abs() > 3000) { *perapp_onset = Some(Instant::now()); println!("PERAPP: first loud audio heard"); }
                            rt.block_on(side.provider.feed_audio(c)).unwrap();
                        }
                        continue;
                    }
                }
                let start = offsets[si] / chunk;
                if k < start { continue; }
                let a = (k - start) * chunk;
                let data = if a < pcms[si].len() { pcms[si][a..(a + chunk).min(pcms[si].len())].to_vec() } else { vec![0i16; chunk] };
                let c = AudioChunk { pcm_data: data, source: side.source.clone(), timestamp_ms: (k * 10) as u64, is_speech: true };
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
    for s in &sides { s.events.lock().unwrap().clear(); }

    // Measured run.
    let cpu0 = proc_cpu_secs();
    let wall0 = Instant::now();
    let (p0, p1) = (sides[0].pcm.clone(), sides[1].pcm.clone());
    // Optional: Them through the app's per-app capture of a real player process.
    let mut _player = None;
    let mut _capture = None;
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
        _player = Some(std::process::Command::new("cmd").args(["/c", "start", "/b", "", &ffplay, "-nodisp", "-autoexit", "-loglevel", "quiet", &them_path]).stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null()).spawn().expect("ffplay"));
        perapp_rx = Some(rx);
        println!("PERAPP: ffplay + per-app capture for Them");
    }
    let (lag, t0) = feed_all(&mut sides, &[&p0, &p1], &[0, 0], &mut perapp_rx, &mut perapp_onset);
    // Clock offset between the file and what the capture heard: first loud sample in each.
    {
        let a = ARRIVALS.lock().unwrap();
        if !a.is_empty() {
            let mut gaps: Vec<f64> = a.windows(2).map(|w| (w[1].0 - w[0].0).as_secs_f64() * 1000.0).collect();
            let mut sizes: Vec<f64> = a.iter().map(|x| x.1 as f64 / 16.0).collect();
            println!("PERAPP chunks: n={} size ms p50={:.0} p95={:.0} max={:.0}; arrival gap ms p50={:.1} p95={:.1} max={:.1}", a.len(), pct(&mut sizes, 0.5), pct(&mut sizes, 0.95), sizes.iter().cloned().fold(0.0, f64::max), pct(&mut gaps, 0.5), pct(&mut gaps, 0.95), gaps.iter().cloned().fold(0.0, f64::max));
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
            .map(|(i, r)| Ev { t: (*i - t0).as_secs_f64() - if side.name == "Them" { perapp_shift } else { 0.0 }, fin: r.is_final, text: r.text.clone(), seg: r.segment_id.clone().unwrap_or_default() })
            .collect();
        let sp = spans(&side.pcm);
        println!("\n===== {} ({}) audio={:.1}s utterances={} events={} (partials {}, finals {})", side.name, eng[if side.name == "You" { 0 } else { 1 }],
            audio_secs, sp.len(), evs.len(), evs.iter().filter(|e| !e.fin).count(), evs.iter().filter(|e| e.fin).count());
        for e in &evs { println!("  EV t={:7.2} {} {:?} {}", e.t, if e.fin { "FINAL  " } else { "partial" }, e.seg, e.text); }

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
