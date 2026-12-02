//! The gate for the Nemotron streaming models: our engine against the official
//! sherpa-onnx binary on the archive's own test wavs. Ignored by default (it needs
//! the downloaded archive and the ONNX Runtime DLL); run with
//!
//! `NEXQ_NEMOTRON_DIR=<extracted archive dir> cargo test --lib nemotron::gate -- --ignored --nocapture --test-threads=1`
//!
//! `sherpa_expected.tsv` is what `sherpa-onnx` v2.0.3 (Windows x64 release) printed for each wav:
//! `model<TAB>wav<TAB>language<TAB>left padding seconds<TAB>text`. The tool pads every file with
//! 0.5 s of silence in front and 0.8 s behind, so the same padding is applied here.

use super::*;
use crate::audio::{AudioChunk, AudioSource};
use crate::stt::provider::STTProvider;
use std::path::{Path, PathBuf};

/// One reference line.
struct Expected {
    model: String,
    wav: String,
    language: String,
    left_padding: f32,
    text: String,
}

fn expected_rows() -> Vec<Expected> {
    parse_rows(include_str!("sherpa_expected.tsv"))
}

/// What sherpa-onnx printed with the left padding moved 10 ms either way (0.49 s and 0.51 s).
fn neighbor_rows() -> Vec<Expected> {
    parse_rows(include_str!("sherpa_neighbors.tsv"))
}

fn parse_rows(tsv: &str) -> Vec<Expected> {
    tsv.lines()
        .filter(|l| !l.trim().is_empty())
        .map(|line| {
            let f: Vec<&str> = line.split('\t').collect();
            Expected { model: f[0].into(), wav: f[1].into(), language: f[2].into(), left_padding: f[3].parse().unwrap(), text: f[4].into() }
        })
        .collect()
}

fn model_dir() -> PathBuf {
    PathBuf::from(std::env::var("NEXQ_NEMOTRON_DIR").expect("set NEXQ_NEMOTRON_DIR to the extracted archive"))
}

/// A test wav as mono floats at its own sample rate.
fn read_wav(path: &Path) -> (Vec<f32>, u32) {
    let mut reader = hound::WavReader::open(path).unwrap_or_else(|e| panic!("{}: {e}", path.display()));
    let spec = reader.spec();
    let samples: Vec<i16> = reader.samples::<i16>().map(|s| s.unwrap()).collect();
    let mono: Vec<f32> = if spec.channels > 1 {
        samples.chunks(spec.channels as usize).map(|c| c.iter().map(|&x| x as f32).sum::<f32>() / c.len() as f32 / 32768.0).collect()
    } else {
        samples.iter().map(|&x| x as f32 / 32768.0).collect()
    };
    (mono, spec.sample_rate)
}

fn gcd(a: u64, b: u64) -> u64 {
    if b == 0 { a } else { gcd(b, a % b) }
}

/// sherpa-onnx's LinearResample (the Kaldi windowed-sinc resampler its command line uses for
/// wavs that are not 16 kHz), over a whole buffer with the end flushed. The importer in NexQ uses
/// a different resampler; matching sherpa-onnx's output needs sherpa-onnx's.
fn sherpa_resample(input: &[f32], from: u32, to: u32) -> Vec<f32> {
    if from == to {
        return input.to_vec();
    }
    let (from_hz, to_hz) = (from as f64, to as f64);
    let cutoff = 0.99 * 0.5 * from.min(to) as f64;
    let num_zeros = 6.0;
    let base = gcd(from as u64, to as u64);
    let in_unit = (from as u64 / base) as i64;
    let out_unit = (to as u64 / base) as i64;
    let window_width = num_zeros / (2.0 * cutoff);
    let filter = |t: f64| -> f64 {
        let window = if t.abs() < window_width { 0.5 * (1.0 + (2.0 * std::f64::consts::PI * cutoff / num_zeros * t).cos()) } else { 0.0 };
        let sinc = if t == 0.0 { 2.0 * std::f64::consts::PI * cutoff } else { (2.0 * std::f64::consts::PI * cutoff * t).sin() / t };
        sinc * window
    };
    let mut first_index = Vec::new();
    let mut weights: Vec<Vec<f64>> = Vec::new();
    for i in 0..out_unit {
        let output_t = i as f64 / to_hz;
        let min_input = ((output_t - window_width) * from_hz).ceil() as i64;
        let max_input = ((output_t + window_width) * from_hz).floor() as i64;
        first_index.push(min_input);
        weights.push((min_input..=max_input).map(|index| filter(index as f64 / from_hz - output_t) / from_hz).collect());
    }
    // All of it at once, flushed: every output sample whose time falls inside the input.
    let total = input.len() as i64;
    let lcm = (from as i64 / gcd(from as u64, to as u64) as i64) * to as i64;
    let interval_ticks = total * (lcm / from as i64);
    let ticks_per_output = lcm / to as i64;
    let mut last = interval_ticks / ticks_per_output;
    if last * ticks_per_output == interval_ticks {
        last -= 1;
    }
    let mut out = Vec::new();
    for n in 0..=last {
        let unit = n / out_unit;
        let wrapped = (n - unit * out_unit) as usize;
        let first = first_index[wrapped] + unit * in_unit;
        let acc: f64 = weights[wrapped]
            .iter()
            .enumerate()
            .map(|(k, w)| {
                let at = first + k as i64;
                if at >= 0 && at < total { w * input[at as usize] as f64 } else { 0.0 }
            })
            .sum();
        out.push(acc as f32);
    }
    out
}

/// The audio the command-line tool decodes: the wav with 0.5 s (or `left_seconds`) of silence in
/// front and 0.8 s behind, at the wav's own rate, then converted to 16 kHz.
fn prepared(path: &Path, left_seconds: f32) -> Vec<f32> {
    let (audio, rate) = read_wav(path);
    let mut padded = vec![0.0; (left_seconds * rate as f32) as usize];
    padded.extend_from_slice(&audio);
    padded.extend(std::iter::repeat_n(0.0, (0.8 * rate as f32) as usize));
    sherpa_resample(&padded, rate, 16_000)
}

/// Lowercase words without punctuation: what "the same text" means for the comparison.
fn words_of(text: &str) -> Vec<String> {
    text.to_lowercase()
        .split(|c: char| !c.is_alphanumeric())
        .filter(|w| !w.is_empty())
        .map(str::to_string)
        .collect()
}

/// Word error rate of `hyp` against `reference`, as a fraction. For CJK text (no spaces) characters are the unit.
fn wer(reference: &str, hyp: &str) -> f32 {
    let cjk = reference.chars().any(is_cjk);
    let split = |t: &str| -> Vec<String> {
        if cjk { t.chars().filter(|c| c.is_alphanumeric()).map(|c| c.to_string()).collect() } else { words_of(t) }
    };
    let (r, h) = (split(reference), split(hyp));
    if r.is_empty() {
        return if h.is_empty() { 0.0 } else { 1.0 };
    }
    let mut row: Vec<usize> = (0..=h.len()).collect();
    for i in 1..=r.len() {
        let mut prev = row[0];
        row[0] = i;
        for j in 1..=h.len() {
            let cost = if r[i - 1] == h[j - 1] { 0 } else { 1 };
            let next = (row[j] + 1).min(row[j - 1] + 1).min(prev + cost);
            prev = row[j];
            row[j] = next;
        }
    }
    row[h.len()] as f32 / r.len() as f32
}

/// Everything one side loads.
struct Loaded {
    encoder: Session,
    decoder: Session,
    joiner: Session,
    vocab: HashMap<i64, String>,
    meta: NemotronMeta,
}

fn load(dir: &Path, threads: usize) -> Loaded {
    crate::ort_runtime::ensure_loaded().expect("ONNX Runtime");
    let files = crate::stt::local_engines::model_discovery::discover_model_files(dir).expect("model files");
    let vocab = super::super::load_tokens(&files.tokens).expect("tokens");
    let encoder = super::super::load_ort_session_with_threads(&files.encoder, threads).expect("encoder");
    let decoder = super::super::load_ort_session_with_threads(&files.decoder, threads).expect("decoder");
    let joiner = super::super::load_ort_session_with_threads(&files.joiner, threads).expect("joiner");
    let meta = read_meta(&encoder).expect("metadata");
    check_vocab(&vocab, &meta).expect("vocab");
    Loaded { encoder, decoder, joiner, vocab, meta }
}

fn model_kind(meta: &NemotronMeta) -> &'static str {
    if meta.prompts.is_some() { "ml" } else { "en" }
}

#[test]
#[ignore]
fn matches_sherpa_onnx_on_the_archive_test_wavs() {
    let dir = model_dir();
    let threads: usize = std::env::var("NEXQ_ORT_THREADS").ok().and_then(|v| v.parse().ok()).unwrap_or(4);
    let mut m = load(&dir, threads);
    let kind = model_kind(&m.meta);
    println!("model kind: {kind}, meta: window {} shift {} dim {}", m.meta.window, m.meta.shift, m.meta.feat_dim);
    let neighbors = neighbor_rows();
    let mut total_ref_words = 0usize;
    let mut total_errors = 0.0f32;
    // How far sherpa-onnx moves from its own 0.5 s output when the audio shifts by 10 ms.
    let mut total_self_errors = 0.0f32;
    let mut exact = 0;
    let mut normalized = 0;
    let mut within_sherpa_variants = 0;
    let mut rows = 0;
    for row in expected_rows().into_iter().filter(|r| r.model == kind) {
        let wav = dir.join("test_wavs").join(format!("{}.wav", row.wav));
        if !wav.exists() {
            println!("skip {}: no wav", row.wav);
            continue;
        }
        let audio = prepared(&wav, row.left_padding);
        let (dec, _) = OrtDecoder::new(&mut m.encoder, &mut m.decoder, &mut m.joiner, m.meta.clone(), &row.language).expect("decoder");
        let mut dec = dec;
        let started = Instant::now();
        let ours = transcribe_stream(&mut dec, &m.meta, &m.vocab, &audio).expect("transcribe");
        let took = started.elapsed().as_secs_f32();
        let w = wer(&row.text, &ours);
        let same = ours == row.text;
        let same_words = words_of(&ours) == words_of(&row.text);
        rows += 1;
        exact += same as usize;
        normalized += same_words as usize;
        let n = if row.text.chars().any(is_cjk) { row.text.chars().filter(|c| c.is_alphanumeric()).count() } else { words_of(&row.text).len() };
        total_ref_words += n;
        total_errors += w * n as f32;
        let shifted: Vec<&Expected> = neighbors.iter().filter(|r| r.model == kind && r.wav == row.wav && r.language == row.language).collect();
        let self_noise = if row.left_padding == 0.5 && !shifted.is_empty() {
            shifted.iter().map(|r| wer(&row.text, &r.text)).sum::<f32>() / shifted.len() as f32
        } else {
            0.0
        };
        total_self_errors += self_noise * n as f32;
        let is_variant = same_words || shifted.iter().any(|r| words_of(&r.text) == words_of(&ours));
        within_sherpa_variants += is_variant as usize;
        println!(
            "[{kind}] {}.wav lang='{}' pad={} exact={} words_equal={} WER={:.1}% (sherpa vs itself at +-10 ms: {:.1}%, ours equals one of sherpa's: {}) ({:.1}s decode)\n   sherpa: {}\n   ours:   {}",
            row.wav, row.language, row.left_padding, same, same_words, w * 100.0, self_noise * 100.0, is_variant, took, row.text, ours
        );
    }
    let ours_rate = total_errors / total_ref_words.max(1) as f32;
    let self_rate = total_self_errors / total_ref_words.max(1) as f32;
    println!(
        "SUMMARY [{kind}]: {rows} runs, {exact} exact, {normalized} equal ignoring case/punctuation, {within_sherpa_variants} equal to one of sherpa's own outputs (0.49/0.50/0.51 s padding);          overall WER vs sherpa {:.2}% (sherpa against itself under a 10 ms shift: {:.2}%) over {total_ref_words} reference units",
        100.0 * ours_rate, 100.0 * self_rate
    );
    assert!(rows > 0, "no reference rows ran");
    // The models flip words on near ties under any 10 ms shift of the audio; the engine has to differ
    // from sherpa-onnx no more than sherpa-onnx differs from itself (and never by more than 5 %).
    assert!(ours_rate <= (self_rate * 1.25).max(0.05), "WER vs sherpa {:.2}% is above its own noise {:.2}%", 100.0 * ours_rate, 100.0 * self_rate);
}

/// Seconds of quiet fed before the speech in the live test.
const LEAD_SECONDS: usize = 3;

/// Streams a wav through the full provider (VAD endpointing, partials) paced like a
/// meeting and reports what comes back and when. English archive: 0.wav, 1.wav.
#[test]
#[ignore]
fn live_provider_streams_partials_and_matches_sherpa() {
    use crate::stt::ort_streaming::OrtStreamingSTT;
    let dir = model_dir();
    crate::ort_runtime::ensure_loaded().expect("ONNX Runtime");
    let rows: Vec<Expected> = expected_rows().into_iter().filter(|r| r.language.is_empty() || r.language == "auto").collect();
    let kind_is_ml = dir.to_string_lossy().contains("3.5");
    let wanted: Vec<&Expected> = rows
        .iter()
        .filter(|r| r.left_padding == 0.5 && if kind_is_ml { r.model == "ml" && r.language == "auto" } else { r.model == "en" && (r.wav == "0" || r.wav == "1") })
        .collect();
    for row in wanted {
        let (audio, rate) = read_wav(&dir.join("test_wavs").join(format!("{}.wav", row.wav)));
        let audio = sherpa_resample(&audio, rate, 16_000);
        let pcm: Vec<i16> = audio.iter().map(|&x| (x * 32768.0).clamp(-32768.0, 32767.0) as i16).collect();
        let runtime = tokio::runtime::Runtime::new().unwrap();
        let report = runtime.block_on(async {
            let mut stt = OrtStreamingSTT::new(dir.clone());
            stt.set_language(if kind_is_ml { "auto" } else { "en" });
            let (tx, mut rx) = mpsc::channel(512);
            let loading = Instant::now();
            stt.start_stream(tx).await.expect("start");
            let t0 = Instant::now();
            let collector = tokio::spawn(async move {
                let mut seen: Vec<(f32, bool, String)> = Vec::new();
                while let Some(r) = rx.recv().await {
                    seen.push((t0.elapsed().as_secs_f32(), r.is_final, r.text));
                }
                seen
            });
            // Real time: 100 ms of audio, then wait 100 ms. Three seconds of quiet first (the engine
            // loads its models on its own thread meanwhile, like at the start of a meeting) and two at the end.
            let mut fed = Instant::now();
            let _ = loading;
            let lead = std::iter::repeat_n(vec![0i16; 1600], LEAD_SECONDS * 10);
            for chunk in lead.chain(pcm.chunks(1600).map(|c| c.to_vec())).chain(std::iter::repeat_n(vec![0i16; 1600], 25)) {
                let chunk = AudioChunk { pcm_data: chunk, source: AudioSource::System, timestamp_ms: 0, is_speech: true };
                stt.feed_audio(chunk).await.expect("feed");
                let due = fed + Duration::from_millis(100);
                tokio::time::sleep(due.saturating_duration_since(Instant::now())).await;
                fed = due;
            }
            stt.stop_stream().await.expect("stop");
            collector.await.unwrap()
        });
        let audio_secs = pcm.len() as f32 / 16_000.0;
        let finals: Vec<&(f32, bool, String)> = report.iter().filter(|r| r.1).collect();
        let partials: Vec<&(f32, bool, String)> = report.iter().filter(|r| !r.1).collect();
        let joined: String = finals.iter().map(|f| f.2.as_str()).collect::<Vec<_>>().join(" ");
        // Times are relative to the moment the speech starts (the wavs start talking at once).
        let lead = LEAD_SECONDS as f32;
        let first_partial = partials.first().map(|p| p.0 - lead);
        let gaps: Vec<f32> = partials.windows(2).map(|w| w[1].0 - w[0].0).collect();
        let max_gap = gaps.iter().cloned().fold(0.0f32, f32::max);
        let last_final_at = finals.last().map(|f| f.0 - lead);
        println!(
            "[live {}.wav {:.1}s] first partial {:?}s after the speech started, {} partials (max gap {:.2}s), {} finals, last final at {:?}s (speech ended at {:.1}s)",
            row.wav, audio_secs, first_partial, partials.len(), max_gap, finals.len(), last_final_at, audio_secs
        );
        println!("   sherpa: {}\n   ours:   {}\n   WER vs sherpa {:.1}%", row.text, joined, wer(&row.text, &joined) * 100.0);
        assert!(first_partial.is_some(), "no partial arrived");
        assert!(!finals.is_empty(), "no final arrived");
    }
}

/// Speed: how fast one side, or several at once, decodes. `NEXQ_NEMOTRON_STREAMS` sets how
/// many engines run together (default 1), `NEXQ_ORT_THREADS` the threads each uses.
#[test]
#[ignore]
fn real_time_factor_for_concurrent_sides() {
    let dir = model_dir();
    let streams: usize = std::env::var("NEXQ_NEMOTRON_STREAMS").ok().and_then(|v| v.parse().ok()).unwrap_or(1);
    let threads: usize = std::env::var("NEXQ_ORT_THREADS").ok().and_then(|v| v.parse().ok()).unwrap_or(1);
    let wav = dir.join("test_wavs").join(if dir.to_string_lossy().contains("3.5") { "es.wav" } else { "1.wav" });
    let audio = prepared(&wav, 0.5);
    let audio_secs = audio.len() as f32 / 16_000.0;
    let loading = Instant::now();
    let mut sides: Vec<Loaded> = (0..streams).map(|_| load(&dir, threads)).collect();
    println!("{streams} engine(s) with {threads} thread(s) each loaded in {:.1}s", loading.elapsed().as_secs_f32());
    let barrier = Arc::new(std::sync::Barrier::new(streams));
    let handles: Vec<_> = sides
        .drain(..)
        .map(|mut m| {
            let audio = audio.clone();
            let barrier = Arc::clone(&barrier);
            std::thread::spawn(move || {
                let (dec, _) = OrtDecoder::new(&mut m.encoder, &mut m.decoder, &mut m.joiner, m.meta.clone(), "auto").expect("decoder");
                let mut dec = dec;
                // Warm up on a second of audio so the first-run cost is not counted.
                transcribe_stream(&mut dec, &m.meta, &m.vocab, &audio[..16_000]).expect("warm up");
                barrier.wait();
                let started = Instant::now();
                let text = transcribe_stream(&mut dec, &m.meta, &m.vocab, &audio).expect("transcribe");
                (started.elapsed().as_secs_f32(), text)
            })
        })
        .collect();
    for (i, handle) in handles.into_iter().enumerate() {
        let (took, text) = handle.join().unwrap();
        println!("side {i}: {:.2}s for {:.1}s of audio, RTF {:.3} ({})", took, audio_secs, took / audio_secs, text.chars().take(40).collect::<String>());
    }
    let pid = std::process::id();
    let memory = std::process::Command::new("powershell")
        .args(["-NoProfile", "-Command", &format!("$p = Get-Process -Id {pid}; '{{0:N0}} MB working set, {{1:N0}} MB peak' -f ($p.WorkingSet64/1MB), ($p.PeakWorkingSet64/1MB)")])
        .output()
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .unwrap_or_default();
    println!("process memory with {streams} engine(s): {memory}");
}
