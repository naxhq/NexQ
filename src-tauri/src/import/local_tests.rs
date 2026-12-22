use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::Arc;

use async_trait::async_trait;

use super::*;
use crate::stt::provider::{STTProviderType, TranscriptResult};

fn fast() -> Pacing {
    Pacing { settle: Duration::from_millis(60), min_allowance: Duration::from_millis(400), load_allowance: Duration::from_millis(300) }
}

fn result(text: &str, is_final: bool) -> TranscriptResult {
    TranscriptResult {
        text: text.to_string(),
        is_final,
        confidence: 0.9,
        timestamp_ms: 0,
        speaker: None,
        language: None,
        segment_id: None,
        duration_ms: None,
        speaker_tag: None,
        turn: None,
    }
}

/// Behaves like the ONNX engines: partial text while there is speech, a final line after
/// about 3 s without any.
struct FakeEngine {
    tx: Option<mpsc::Sender<TranscriptResult>>,
    loud: usize,
    quiet_run: usize,
    lines: usize,
    answer_finals: bool,
    stopped: Arc<AtomicBool>,
    seen_loud: Arc<AtomicUsize>,
}

impl FakeEngine {
    fn new(answer_finals: bool, stopped: Arc<AtomicBool>) -> Self {
        Self { tx: None, loud: 0, quiet_run: 0, lines: 0, answer_finals, stopped, seen_loud: Arc::new(AtomicUsize::new(0)) }
    }
}

#[async_trait]
impl STTProvider for FakeEngine {
    fn provider_name(&self) -> &str {
        "fake"
    }
    fn provider_type(&self) -> STTProviderType {
        STTProviderType::OrtStreaming
    }
    async fn start_stream(&mut self, result_tx: mpsc::Sender<TranscriptResult>) -> Result<(), Box<dyn std::error::Error + Send + Sync>> {
        self.tx = Some(result_tx);
        Ok(())
    }
    async fn feed_audio(&mut self, chunk: AudioChunk) -> Result<(), Box<dyn std::error::Error + Send + Sync>> {
        let tx = self.tx.clone().ok_or("not started")?;
        if chunk.pcm_data.iter().all(|&s| s == 0) {
            self.quiet_run += chunk.pcm_data.len();
            if self.quiet_run >= 3 * 16_000 && self.loud > 0 {
                self.lines += 1;
                if self.answer_finals {
                    let _ = tx.send(result(&format!("line {} ({} samples)", self.lines, self.loud), true)).await;
                }
                self.loud = 0;
            }
        } else {
            if self.loud == 0 {
                let _ = tx.send(result("partial", false)).await;
            }
            self.quiet_run = 0;
            self.loud += chunk.pcm_data.len();
            self.seen_loud.fetch_add(chunk.pcm_data.len(), Ordering::SeqCst);
        }
        Ok(())
    }
    async fn stop_stream(&mut self) -> Result<(), Box<dyn std::error::Error + Send + Sync>> {
        self.stopped.store(true, Ordering::SeqCst);
        self.tx = None;
        Ok(())
    }
    async fn test_connection(&self) -> Result<bool, Box<dyn std::error::Error + Send + Sync>> {
        Ok(true)
    }
    fn set_language(&mut self, _language: &str) {}
}

fn no_stop() -> Result<(), JobError> {
    Ok(())
}

/// 12 s of audio: speech at 1-3 s, 5-8 s and 10-11 s.
fn audio() -> (Vec<i16>, Vec<Span>) {
    let mut samples = vec![0i16; 12 * 16_000];
    let spans = vec![Span { start: 16_000, end: 3 * 16_000 }, Span { start: 5 * 16_000, end: 8 * 16_000 }, Span { start: 10 * 16_000, end: 11 * 16_000 }];
    for span in &spans {
        for s in &mut samples[span.start..span.end] {
            *s = 3000;
        }
    }
    (samples, spans)
}

#[tokio::test]
async fn each_stretch_becomes_a_line_dated_where_it_starts_in_the_file() {
    let (samples, spans) = audio();
    let stopped = Arc::new(AtomicBool::new(false));
    let engine = FakeEngine::new(true, stopped.clone());
    let seen = engine.seen_loud.clone();
    let progress = std::sync::Mutex::new(Vec::<f64>::new());
    let lines = drive_streaming(Box::new(engine), &samples, &spans, fast(), &no_stop, &|p| progress.lock().unwrap().push(p)).await.unwrap();

    assert_eq!(lines.len(), 3);
    assert_eq!(lines.iter().map(|l| (l.start_ms, l.end_ms)).collect::<Vec<_>>(), [(1000, 3000), (5000, 8000), (10_000, 11_000)]);
    assert_eq!(lines[0].text, "line 1 (32000 samples)");
    assert_eq!(lines[2].text, "line 3 (16000 samples)");
    assert!(lines.iter().all(|l| l.speaker.is_none()));
    assert_eq!(seen.load(Ordering::SeqCst), 32_000 + 48_000 + 16_000, "only the speech was fed, in order");
    assert!(stopped.load(Ordering::SeqCst), "the engine is stopped at the end");
    let progress = progress.lock().unwrap().clone();
    assert!(progress.windows(2).all(|w| w[0] <= w[1]) && *progress.last().unwrap() == 1.0, "{progress:?}");
}

#[tokio::test]
async fn an_engine_that_only_sends_partial_text_still_gives_the_line() {
    let (samples, spans) = audio();
    let lines = drive_streaming(Box::new(FakeEngine::new(false, Arc::new(AtomicBool::new(false)))), &samples, &spans[..1], fast(), &no_stop, &|_| {}).await.unwrap();
    assert_eq!(lines.len(), 1);
    assert_eq!(lines[0].text, "partial");
    assert_eq!(lines[0].start_ms, 1000);
}

#[tokio::test]
async fn cancelling_stops_the_engine_and_returns_nothing() {
    let (samples, spans) = audio();
    let stopped = Arc::new(AtomicBool::new(false));
    let polls = AtomicUsize::new(0);
    let check = || {
        if polls.fetch_add(1, Ordering::SeqCst) > 6 {
            Err(JobError::Cancelled)
        } else {
            Ok(())
        }
    };
    let err = drive_streaming(Box::new(FakeEngine::new(true, stopped.clone())), &samples, &spans, fast(), &check, &|_| {}).await.unwrap_err();
    assert_eq!(err, JobError::Cancelled);
    assert!(stopped.load(Ordering::SeqCst), "stopped, not left running");
}

#[tokio::test]
async fn a_meeting_starting_stops_a_local_engine_with_a_yield() {
    let (samples, spans) = audio();
    let stopped = Arc::new(AtomicBool::new(false));
    let check = || Err(JobError::Yield);
    let err = drive_streaming(Box::new(FakeEngine::new(true, stopped.clone())), &samples, &spans, fast(), &check, &|_| {}).await.unwrap_err();
    assert_eq!(err, JobError::Yield);
    assert!(stopped.load(Ordering::SeqCst));
}

struct BrokenEngine;

#[async_trait]
impl STTProvider for BrokenEngine {
    fn provider_name(&self) -> &str {
        "broken"
    }
    fn provider_type(&self) -> STTProviderType {
        STTProviderType::OrtStreaming
    }
    async fn start_stream(&mut self, _tx: mpsc::Sender<TranscriptResult>) -> Result<(), Box<dyn std::error::Error + Send + Sync>> {
        Err("Model discovery failed in C:/models/x: no encoder".into())
    }
    async fn feed_audio(&mut self, _chunk: AudioChunk) -> Result<(), Box<dyn std::error::Error + Send + Sync>> {
        Ok(())
    }
    async fn stop_stream(&mut self) -> Result<(), Box<dyn std::error::Error + Send + Sync>> {
        Ok(())
    }
    async fn test_connection(&self) -> Result<bool, Box<dyn std::error::Error + Send + Sync>> {
        Ok(false)
    }
    fn set_language(&mut self, _language: &str) {}
}

#[tokio::test]
async fn an_engine_that_cannot_start_fails_with_its_reason() {
    let (samples, spans) = audio();
    let JobError::Failed(message) = drive_streaming(Box::new(BrokenEngine), &samples, &spans, fast(), &no_stop, &|_| {}).await.unwrap_err() else { panic!() };
    assert!(message.message.contains("Could not start the speech model") && message.message.contains("no encoder"), "{message}");
}

#[test]
fn the_offline_program_is_called_with_flags_for_its_model_and_the_text_is_read_back() {
    use crate::stt::sherpa_offline::{offline_args, parse_offline_text, OfflineModelType};
    let args = offline_args(OfflineModelType::SenseVoice, Path::new("C:/m/model.int8.onnx"), Path::new("C:/m/tokens.txt"), "ja-JP", Path::new("C:/t/piece.wav"));
    assert_eq!(&args[..2], ["--sense-voice-model", "C:/m/model.int8.onnx"]);
    assert!(args.windows(2).any(|w| w == ["--sense-voice-language", "ja"]));
    assert_eq!(args.last().unwrap(), "C:/t/piece.wav");
    let nemo = offline_args(OfflineModelType::NemoCtc, Path::new("m.onnx"), Path::new("t.txt"), "en", Path::new("p.wav"));
    assert_eq!(nemo[0], "--nemo-ctc-model");
    assert!(!nemo.iter().any(|a| a.contains("sense-voice")));
    assert_eq!(parse_offline_text("started\n  text: hello there \nend", ""), "hello there");
    assert_eq!(parse_offline_text("", "text : from stdout"), "from stdout");
    assert_eq!(parse_offline_text("nothing", "here"), "");
}

#[test]
fn whisper_stops_early_with_a_clear_reason_when_the_model_is_missing() {
    let err = whisper_cpp(Path::new("C:/no/such/ggml-tiny.bin"), &[0; 16_000], "en", "", &no_stop, &|_| {}).unwrap_err();
    let JobError::Failed(message) = err else { panic!() };
    assert!(message.message.contains("Could not load the Whisper model"), "{message}");
}

#[test]
fn whisper_does_not_start_when_already_cancelled() {
    let err = whisper_cpp(Path::new("C:/no/such/ggml-tiny.bin"), &[0; 16_000], "en", "", &|| Err(JobError::Cancelled), &|_| {}).unwrap_err();
    assert_eq!(err, JobError::Cancelled);
}

#[test]
fn the_stop_flag_is_read_through_the_pointer_whisper_gives_back() {
    let flag = AtomicBool::new(false);
    let ptr = &flag as *const AtomicBool as *mut std::ffi::c_void;
    // SAFETY: `ptr` points at a live AtomicBool.
    unsafe {
        assert!(!stop_requested(ptr));
        flag.store(true, Ordering::Relaxed);
        assert!(stop_requested(ptr));
    }
}

/// With a real model: `NEXQ_TEST_WHISPER_MODEL=<ggml-tiny.bin> NEXQ_TEST_WAV=<16 kHz mono 16-bit wav> cargo test --lib
/// a_file_is_transcribed_with_the_stop_check_in_place -- --ignored`. Before the fix every file failed with -6.
#[test]
#[ignore = "needs a whisper model and a wav file"]
fn a_file_is_transcribed_with_the_stop_check_in_place() {
    let (model, wav) = (std::env::var("NEXQ_TEST_WHISPER_MODEL").unwrap(), std::env::var("NEXQ_TEST_WAV").unwrap());
    let samples: Vec<i16> = hound::WavReader::open(wav).unwrap().samples::<i16>().map(|s| s.unwrap()).collect();
    let lines = whisper_cpp(Path::new(&model), &samples, "en", "", &|| Ok(()), &|_| {}).expect("the file is transcribed");
    assert!(!lines.is_empty());
    // And a stop request still stops it.
    let stopped = whisper_cpp(Path::new(&model), &samples, "en", "", &|| Err(JobError::Cancelled), &|_| {});
    assert_eq!(stopped.unwrap_err(), JobError::Cancelled);
}

#[test]
fn the_audio_handed_to_another_program_is_removed_however_the_work_ends() {
    let write = |temp: &TempAudio| std::fs::write(temp.0.join("piece.wav"), b"audio").unwrap();

    let temp = TempAudio::new().unwrap();
    let dir = temp.0.clone();
    write(&temp);
    drop(temp);
    assert!(!dir.exists(), "dropped");

    let temp = TempAudio::new().unwrap();
    let dir = temp.0.clone();
    write(&temp);
    let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(move || {
        let _temp = temp;
        panic!("the program's output");
    }));
    assert!(result.is_err() && !dir.exists(), "a panic");
}
