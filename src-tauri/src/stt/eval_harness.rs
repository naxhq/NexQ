// Real-audio evaluation harness for the local speech models (ignored tests, no data inside).
//
// These tests only run when someone points them at audio and a downloaded model through
// environment variables; nothing is downloaded or committed. They drive the engines the way a
// meeting does: the Parakeet family through the same segmenter, voice detector and 15 s cut as
// the app (`ort_streaming::transcribe_clip_results`), and GigaAM through its own provider
// (`GigaAmSTT`: start_stream, feed_audio, results), so the numbers are those of the real path.
//
// Results are written as JSON lines for a script to score (word error rate is computed outside,
// against the reference transcripts).
//
//   ORT-family (Parakeet v3, Orukeet) over one recording:
//     NEXQ_EVAL_MODEL_DIR=<model folder> NEXQ_EVAL_WAV=<16 kHz mono wav> NEXQ_EVAL_OUT=<jsonl>
//     [NEXQ_EVAL_LANG=en] [NEXQ_EVAL_RETRY=off|all|final] [NEXQ_EVAL_PARTIALS=1] NEXQ_REQUIRE_ORT=1
//     cargo test --release --lib eval_ort_wav -- --ignored --nocapture
//   NEXQ_EVAL_RETRY picks when a nearly empty decode is tried again (see `nemo::recognize_robust`):
//   `off` never, `all` every decode including partials, `final` finals only (the app's setting).
//   NEXQ_EVAL_VAD=always|adaptive swaps the app's Silero detector for one that calls every window speech
//   (a stress test: what the decoder does with audio a weak detector let through) or the adaptive energy one.
//   NEXQ_EVAL_PARTIALS=1 also writes the partial lines. Decode times are written as "decode" rows.
//
//   GigaAM over a list of recordings (one wav path per line), joined with silence:
//     For CUDA set NEXQ_EVAL_GIGAAM_MODEL=gigaam-v4-stream-fp16-cuda and point
//     NEXQ_EVAL_MODEL_DIR at the downloaded .safetensors file instead of the INT8 directory.
//     NEXQ_EVAL_MODEL_DIR=<folder> NEXQ_EVAL_LIST=<list file> NEXQ_EVAL_OUT=<jsonl>
//     NEXQ_EVAL_INTERVAL_MS=160|320|640 [NEXQ_EVAL_LANG=ru] [NEXQ_EVAL_PACED=1] [NEXQ_EVAL_LIMIT=n]
//     NEXQ_REQUIRE_ORT=1 cargo test --release --lib eval_gigaam_list -- --ignored --nocapture

use crate::audio::{AudioChunk, AudioSource};
use crate::stt::provider::{STTProvider, TranscriptResult};
use serde_json::json;
use std::io::Write;
use std::path::PathBuf;
use std::time::{Duration, Instant};

const RATE: usize = 16_000;

fn env(name: &str) -> Option<String> {
    std::env::var(name).ok().filter(|v| !v.is_empty())
}

fn read_wav(path: &std::path::Path) -> Vec<i16> {
    let mut reader = hound::WavReader::open(path).unwrap_or_else(|e| panic!("{}: {e}", path.display()));
    let spec = reader.spec();
    assert_eq!((spec.sample_rate, spec.channels, spec.bits_per_sample), (16_000, 1, 16), "{}: need 16 kHz mono 16-bit", path.display());
    reader.samples::<i16>().map(|s| s.unwrap()).collect()
}

fn out_file() -> std::fs::File {
    std::fs::File::create(env("NEXQ_EVAL_OUT").expect("NEXQ_EVAL_OUT")).expect("create the output file")
}

/// The Parakeet family through the app's own segmenter.
#[test]
#[ignore = "needs a downloaded model and a recording"]
fn eval_ort_wav() {
    let (Some(dir), Some(wav)) = (env("NEXQ_EVAL_MODEL_DIR"), env("NEXQ_EVAL_WAV")) else {
        return;
    };
    let lang = env("NEXQ_EVAL_LANG").unwrap_or_else(|| "en".into());
    let samples = read_wav(std::path::Path::new(&wav));
    let _ = crate::stt::ort_streaming::take_segment_trace();
    let run = crate::stt::ort_streaming::transcribe_clip_results(std::path::Path::new(&dir), &lang, &samples).expect("the model decodes the recording");
    let mut out = out_file();
    let mut finals = 0;
    let mut partials = 0;
    for result in &run.results {
        if result.is_interim_clear() {
            continue;
        }
        if result.is_final {
            finals += 1;
            writeln!(out, "{}", json!({"kind": "final", "n": finals, "text": result.text, "duration_ms": result.duration_ms})).unwrap();
        } else {
            partials += 1;
            if env("NEXQ_EVAL_PARTIALS").is_some_and(|v| v != "0") {
                writeln!(out, "{}", json!({"kind": "partial", "n": partials, "text": result.text, "duration_ms": result.duration_ms})).unwrap();
            }
        }
    }
    // What the segmenter did with every segment, including the ones that decoded to nothing.
    for entry in crate::stt::ort_streaming::take_segment_trace() {
        // One decode call of the segmenter (a partial, or the decode of a final): how long it took and
        // how many model runs it made (a retry of a collapsed decode makes more than one).
        if entry.kind.starts_with("decode_") {
            writeln!(
                out,
                "{}",
                json!({"kind": "decode", "final_pass": entry.kind == "decode_final", "ms": entry.decode_ms, "calls": entry.decode_calls,
                       "words": entry.words, "start_s": entry.start as f64 / RATE as f64, "end_s": entry.end as f64 / RATE as f64})
            )
            .unwrap();
            continue;
        }
        writeln!(
            out,
            "{}",
            json!({"kind": "trace", "what": entry.kind, "start_s": entry.start as f64 / RATE as f64, "end_s": entry.end as f64 / RATE as f64,
                   "speech_s": entry.speech_samples as f64 / RATE as f64, "continues": entry.continues, "had_partial": entry.had_partial,
                   "fresh_decode": entry.fresh_decode, "text_chars": entry.text_chars})
        )
        .unwrap();
    }
    writeln!(
        out,
        "{}",
        json!({"kind": "summary", "audio_secs": run.audio_secs, "load_secs": run.load_secs, "decode_secs": run.decode_secs,
               "rtf": run.decode_secs / run.audio_secs, "finals": finals, "partials": partials,
               "threads": crate::stt::local_threads::session_threads()})
    )
    .unwrap();
    println!("{} finals, {} partials, {:.1} s of audio decoded in {:.1} s (RTF {:.3}, load {:.1} s)", finals, partials, run.audio_secs, run.decode_secs, run.decode_secs / run.audio_secs, run.load_secs);
}

/// Where speech starts and where it last is heard in a recording, by the detector the app uses,
/// in ms (None when it hears none).
fn speech_span_ms(samples: &[i16]) -> Option<(u64, u64)> {
    let mut vad = crate::stt::vad::create();
    let (mut first, mut last) = (None, 0);
    for (i, window) in samples.as_chunks::<{ crate::stt::vad::WINDOW }>().0.iter().enumerate() {
        let window: Vec<f32> = window.iter().map(|&s| s as f32 / 32768.0).collect();
        if vad.push_window(&window) {
            let at = ((i + 1) * crate::stt::vad::WINDOW * 1000 / RATE) as u64;
            first.get_or_insert(at);
            last = at;
        }
    }
    first.map(|f| (f, last))
}

/// GigaAM through its provider, a list of recordings played one after another with 4 s of silence
/// between them. In paced mode the audio is fed at real time (100 ms pieces) and the arrival time
/// of every result is recorded, so first-partial latency is real; otherwise it is fed as fast as
/// the model takes it.
#[test]
#[ignore = "needs the downloaded model and recordings"]
fn eval_gigaam_list() {
    let (Some(dir), Some(list)) = (env("NEXQ_EVAL_MODEL_DIR"), env("NEXQ_EVAL_LIST")) else {
        return;
    };
    let interval: u32 = env("NEXQ_EVAL_INTERVAL_MS").and_then(|v| v.parse().ok()).unwrap_or(160);
    let lang = env("NEXQ_EVAL_LANG").unwrap_or_else(|| "ru".into());
    let paced = env("NEXQ_EVAL_PACED").is_some_and(|v| v != "0");
    let limit: usize = env("NEXQ_EVAL_LIMIT").and_then(|v| v.parse().ok()).unwrap_or(usize::MAX);
    let paths: Vec<PathBuf> = std::fs::read_to_string(&list).unwrap().lines().filter(|l| !l.trim().is_empty()).take(limit).map(PathBuf::from).collect();

    // Build the one long stream, remembering where each recording sits in it.
    let gap = vec![0i16; 4 * RATE];
    let mut stream: Vec<i16> = vec![0i16; RATE];
    let mut utterances = Vec::new(); // (name, start_ms, end_ms, (speech onset ms, last speech ms))
    for path in &paths {
        let samples = read_wav(path);
        let start = stream.len();
        let base = (start * 1000 / RATE) as u64;
        let span = speech_span_ms(&samples).map(|(a, b)| (a + base, b + base));
        stream.extend_from_slice(&samples);
        utterances.push((path.file_stem().unwrap().to_string_lossy().to_string(), base, (stream.len() * 1000 / RATE) as u64, span));
        stream.extend_from_slice(&gap);
    }
    let audio_secs = stream.len() as f64 / RATE as f64;

    let runtime = tokio::runtime::Builder::new_multi_thread().enable_all().build().unwrap();
    let mut out = out_file();
    for (name, start, end, span) in &utterances {
        writeln!(out, "{}", json!({"kind": "utterance", "name": name, "start_ms": start, "end_ms": end, "onset_ms": span.map(|s| s.0), "speech_end_ms": span.map(|s| s.1)})).unwrap();
    }

    let (arrivals, load_secs, wall_secs) = runtime.block_on(async {
        let mut provider = crate::stt::gigaam::GigaAmSTT::with_context_ms(interval);
        let model = env("NEXQ_EVAL_GIGAAM_MODEL");
        provider.set_model(crate::stt::gigaam::model_id(model.as_deref()), PathBuf::from(&dir));
        provider.set_language(&lang);
        let (tx, mut rx) = tokio::sync::mpsc::channel::<TranscriptResult>(8_192);
        let load_started = Instant::now();
        provider.start_stream(tx).await.expect("the stream starts (model loads)");
        let load_secs = load_started.elapsed().as_secs_f64();
        let t0 = Instant::now();
        let collector = tokio::spawn(async move {
            let mut arrivals: Vec<(f64, TranscriptResult)> = Vec::new();
            while let Some(result) = rx.recv().await {
                arrivals.push((t0.elapsed().as_secs_f64(), result));
            }
            arrivals
        });
        let piece = RATE / 10;
        for (i, pcm) in stream.chunks(piece).enumerate() {
            if paced {
                // The piece's audio is complete at (i + 1) * 100 ms of the stream.
                let due = t0 + Duration::from_millis((i as u64 + 1) * 100);
                tokio::time::sleep_until(tokio::time::Instant::from_std(due)).await;
            }
            let timestamp_ms = ((i + 1) * piece * 1000 / RATE) as u64;
            provider
                .feed_audio(AudioChunk { pcm_data: pcm.to_vec(), source: AudioSource::Mic, timestamp_ms, is_speech: true })
                .await
                .unwrap();
        }
        let fed_at = t0.elapsed().as_secs_f64();
        provider.stop_stream().await.unwrap();
        let wall = t0.elapsed().as_secs_f64();
        drop(provider);
        let arrivals = collector.await.unwrap();
        println!("fed in {fed_at:.1} s, drained at {wall:.1} s");
        (arrivals, load_secs, wall)
    });

    for (at, result) in &arrivals {
        writeln!(out, "{}", json!({"kind": if result.is_final { "final" } else { "interim" }, "arrival_s": at, "stream_ms": result.timestamp_ms, "text": result.text})).unwrap();
    }
    writeln!(
        out,
        "{}",
        json!({"kind": "summary", "interval_ms": interval, "paced": paced, "audio_secs": audio_secs, "load_secs": load_secs, "wall_secs": wall_secs,
               "rtf": wall_secs / audio_secs, "utterances": utterances.len(), "threads": crate::stt::local_threads::session_threads()})
    )
    .unwrap();
    println!("GigaAM {interval} ms, paced={paced}: {:.0} s of audio, wall {:.1} s (x{:.3}), load {:.1} s", audio_secs, wall_secs, wall_secs / audio_secs, load_secs);
}
