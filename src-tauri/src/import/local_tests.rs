use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::mpsc::{channel, sync_channel, Receiver, SyncSender, TrySendError};
use std::sync::Arc;

use super::*;

/// What a fake engine is like.
#[derive(Clone, Copy, PartialEq)]
enum Fake {
    /// A line for each second of speech, each taking a while to work out.
    Slow,
    /// Takes audio and never answers.
    Stuck,
    /// Stops with an error.
    Fails,
}

enum Message {
    Audio(Vec<i16>),
    End,
}

/// Like the real engines: a short queue, a thread that works through it, several lines for a
/// stretch and all of them late.
struct FakeEngine {
    audio: Option<SyncSender<Message>>,
    answers: Receiver<Vec<String>>,
    thread: Option<std::thread::JoinHandle<()>>,
    stopped: Arc<AtomicBool>,
    heard: Arc<AtomicUsize>,
}

impl FakeEngine {
    fn new(does: Fake) -> Self {
        let (audio, queued) = sync_channel::<Message>(4);
        let (answer, answers) = channel();
        let stopped = Arc::new(AtomicBool::new(false));
        let heard = Arc::new(AtomicUsize::new(0));
        let (stop, loud_total) = (stopped.clone(), heard.clone());
        let thread = std::thread::spawn(move || {
            let (mut loud, mut words, mut lines) = (0, 0, Vec::new());
            while let Ok(message) = queued.recv() {
                if stop.load(Ordering::SeqCst) || does == Fake::Fails {
                    break;
                }
                match message {
                    Message::Audio(chunk) => {
                        let speech = chunk.iter().filter(|&&s| s != 0).count();
                        loud_total.fetch_add(speech, Ordering::SeqCst);
                        loud += speech;
                        if loud >= 16_000 {
                            loud -= 16_000;
                            words += 1;
                            std::thread::sleep(Duration::from_millis(40));
                            lines.push(format!("word{words}"));
                        }
                    }
                    Message::End if does == Fake::Stuck => {}
                    Message::End => {
                        std::thread::sleep(Duration::from_millis(40));
                        let _ = answer.send(std::mem::take(&mut lines));
                    }
                }
            }
        });
        Self { audio: Some(audio), answers, thread: Some(thread), stopped, heard }
    }

    fn send(&mut self, message: Message) -> Result<bool, UserError> {
        match self.audio.as_ref().expect("not stopped").try_send(message) {
            Ok(()) => Ok(true),
            Err(TrySendError::Full(_)) => Ok(false),
            Err(TrySendError::Disconnected(_)) => Err(UserError::because("import.modelStopped", "it broke")),
        }
    }
}

impl StretchEngine for FakeEngine {
    fn push(&mut self, samples: &[i16]) -> Result<bool, UserError> {
        self.send(Message::Audio(samples.to_vec()))
    }
    fn end_stretch(&mut self) -> Result<bool, UserError> {
        self.send(Message::End)
    }
    fn lines(&mut self) -> Result<Option<Vec<String>>, UserError> {
        match self.answers.try_recv() {
            Ok(lines) => Ok(Some(lines)),
            Err(std::sync::mpsc::TryRecvError::Empty) => Ok(None),
            Err(_) => Err(UserError::because("import.modelStopped", "it broke")),
        }
    }
    fn stop(mut self: Box<Self>) {
        self.stopped.store(true, Ordering::SeqCst);
        self.audio = None;
        if let Some(thread) = self.thread.take() {
            let _ = thread.join();
        }
    }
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

fn drive(engine: FakeEngine, stall: Duration, check: Check<'_>, progress: &(dyn Fn(f64) + Sync)) -> Result<Vec<FileSegment>, JobError> {
    let (samples, spans) = audio();
    drive_streaming(Box::new(engine), &samples, &spans, stall, check, progress)
}

#[test]
fn a_slow_engine_loses_no_words_and_dates_each_in_its_own_line() {
    let engine = FakeEngine::new(Fake::Slow);
    let (stopped, heard) = (engine.stopped.clone(), engine.heard.clone());
    let progress = std::sync::Mutex::new(Vec::<f64>::new());
    let lines = drive(engine, STALL, &no_stop, &|p| progress.lock().unwrap().push(p)).unwrap();

    let got: Vec<_> = lines.iter().map(|l| (l.start_ms, l.end_ms, l.text.as_str())).collect();
    assert_eq!(got, [(1000, 3000, "word1 word2"), (5000, 8000, "word3 word4 word5"), (10_000, 11_000, "word6")]);
    assert!(lines.iter().all(|l| l.speaker.is_none()));
    assert_eq!(heard.load(Ordering::SeqCst), 32_000 + 48_000 + 16_000, "all of the speech was fed, and only it");
    assert!(stopped.load(Ordering::SeqCst), "the engine is stopped at the end");
    let progress = progress.lock().unwrap().clone();
    assert!(progress.windows(2).all(|w| w[0] <= w[1]) && *progress.last().unwrap() == 1.0, "{progress:?}");
}

#[test]
fn cancel_and_a_meeting_starting_stop_the_engine_at_once() {
    for why in [JobError::Cancelled, JobError::Yield] {
        let engine = FakeEngine::new(Fake::Stuck);
        let stopped = engine.stopped.clone();
        let polls = AtomicUsize::new(0);
        let check = || if polls.fetch_add(1, Ordering::SeqCst) > 60 { Err(why.clone()) } else { Ok(()) };
        assert_eq!(drive(engine, STALL, &check, &|_| {}).unwrap_err(), why);
        assert!(stopped.load(Ordering::SeqCst), "stopped, not left running");
    }
}

#[test]
fn an_engine_that_stops_or_never_answers_fails_the_job_instead_of_losing_text() {
    for does in [Fake::Fails, Fake::Stuck] {
        let engine = FakeEngine::new(does);
        let JobError::Failed(error) = drive(engine, Duration::from_millis(300), &no_stop, &|_| {}).unwrap_err() else { panic!("not a failure") };
        assert_eq!(error.code, "import.modelStopped");
    }
}

#[test]
fn a_model_that_cannot_start_fails_with_its_reason() {
    let runtime = tokio::runtime::Runtime::new().unwrap();
    let provider = crate::import::transcribe::FileProvider::Onnx { model_dir: "C:/no/such/model".into() };
    let (samples, _) = audio();
    let out = crate::import::transcribe::transcribe(runtime.handle(), &provider, &samples, "en", &[], &no_stop, &|_| {});
    let JobError::Failed(error) = out.unwrap_err() else { panic!("not a failure") };
    assert_eq!(error.code, "import.modelStartFailed");
}

#[test]
fn the_offline_program_is_called_with_flags_for_its_model_and_the_text_is_read_back() {
    use crate::stt::sherpa_offline::{offline_args, parse_offline_text, OfflineModelType};
    let args = offline_args(OfflineModelType::SenseVoice, Path::new("C:/bin"), Path::new("C:/m/model.int8.onnx"), Path::new("C:/m/tokens.txt"), "ja-JP", Path::new("C:/t/piece.wav"));
    // The program refuses `--flag value`: only the file to read stands alone, at the end.
    assert_eq!(args[0], "--sense-voice-model=C:/m/model.int8.onnx");
    assert!(args.contains(&"--tokens=C:/m/tokens.txt".to_string()) && args.contains(&"--sense-voice-language=ja".to_string()));
    let (file, flags) = args.split_last().unwrap();
    assert_eq!(file, "C:/t/piece.wav");
    assert!(flags.iter().all(|a| a.starts_with("--") && a.contains('=')), "{flags:?}");
    let nemo = offline_args(OfflineModelType::NemoCtc, Path::new("bin"), Path::new("m.onnx"), Path::new("t.txt"), "en", Path::new("p.wav"));
    assert_eq!(nemo[0], "--nemo-ctc-model=m.onnx");
    assert!(!nemo.iter().any(|a| a.contains("sense-voice")));

    let result = r#"{"lang": "<|en|>", "lang_probs": [], "emotion": "", "event": "", "text": " Say \"hello\" there. ", "timestamps": [0.10], "durations": [], "tokens":["Say"], "words": []}"#;
    let log = "OfflineRecognizerConfig(feat_config=...)\nStarted\nDone!\n\nC:/t/piece.wav";
    let heard = Some("Say \"hello\" there.".to_string());
    assert_eq!(parse_offline_text(&format!("{log}\n----"), result), heard, "on stdout");
    assert_eq!(parse_offline_text(&format!("{log}\n{result}\n----"), ""), heard, "on stderr, as older versions print it");
    assert_eq!(parse_offline_text(log, r#"{"text": ""}"#), Some(String::new()), "no words is a result");
    assert_eq!(parse_offline_text("started\n  text: hello there \nend", ""), Some("hello there".to_string()));
    assert_eq!(parse_offline_text("Invalid option --tokens (option format is --x=y).", ""), None, "a failed run is not");
}

/// Runs the import over two stretches with a stand-in for the offline program.
fn run_offline_program(windows: &str, unix: &str) -> Result<Vec<FileSegment>, JobError> {
    let dir = TempAudio::new().unwrap();
    let program = dir.0.join(if cfg!(windows) { "program.cmd" } else { "program.sh" });
    std::fs::write(&program, if cfg!(windows) { format!("@echo off\r\n{windows}\r\n") } else { format!("#!/bin/sh\n{unix}\n") }).unwrap();
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&program, std::fs::Permissions::from_mode(0o755)).unwrap();
    }
    let spans = [Span { start: 0, end: 16_000 }, Span { start: 16_000, end: 32_000 }];
    let kind = crate::stt::sherpa_offline::OfflineModelType::SenseVoice;
    sherpa_offline(&program, Path::new("m.onnx"), Path::new("t.txt"), kind, "en", &[0; 32_000], &spans, &no_stop, &|_| {})
}

#[test]
fn the_offline_program_gives_a_line_for_each_stretch() {
    let lines = run_offline_program(r#"echo {"text": "hello"}"#, r#"echo '{"text": "hello"}'"#).unwrap();
    assert_eq!(lines.iter().map(|l| (l.text.as_str(), l.start_ms)).collect::<Vec<_>>(), [("hello", 0), ("hello", 1000)]);
}

#[test]
fn an_offline_program_that_fails_fails_the_job_with_its_reason_instead_of_losing_a_line() {
    // Also one that ends well without a result.
    for code in [1, 0] {
        let script = format!("echo out of memory 1>&2\nexit {}{code}", if cfg!(windows) { "/b " } else { "" });
        let JobError::Failed(error) = run_offline_program(&script, &script).unwrap_err() else { panic!("not a failure") };
        assert_eq!(error.code, "import.programFailed");
        assert!(error.message.contains("out of memory"), "{}", error.message);
    }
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
