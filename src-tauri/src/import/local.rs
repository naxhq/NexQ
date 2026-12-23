//! Speech-to-text for a whole file with the models that run on this PC.
//!
//! * whisper.cpp takes the whole recording in one call and returns lines with
//!   their times (it slides its own 30 s window), with progress and a way to stop.
//! * The ONNX engines (Parakeet, the Zipformer models) listen like a live
//!   meeting does: a stretch of speech is fed as fast as they take it, followed
//!   by a pause and a mark they answer once everything before it is decoded
//!   ([`LiveClip`]), and the lines are dated by where the stretch is in the file.
//! * The offline program of sherpa-onnx (SenseVoice and others) is run on
//!   each stretch of speech.
//!
//! All of it is heavy work on this PC: the job runner does not start it while a
//! meeting is live, and stops it when one starts.

use std::path::Path;
use std::sync::atomic::{AtomicBool, AtomicI32, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

use super::chunking::{wav_bytes, Span};
use super::{Check, FileSegment};
use crate::jobs::engine::JobError;
use crate::stt::ort_streaming::LiveClip;
use crate::user_error::UserError;

/// A pause fed after each stretch of speech so the engine closes the line
/// (the ONNX engines end a line after about 3 s without words).
const CLOSING_SILENCE_SECS: f64 = 3.6;
/// Audio fed per call, in samples (100 ms).
const FEED_SAMPLES: usize = 1600;

/// How long an engine may take no audio and give no answer before the job fails. Long enough for
/// a slow PC to load a model or decode a stretch.
pub const STALL: Duration = Duration::from_secs(180);

/// whisper.cpp asks this between steps whether to stop: `user_data` is the `AtomicBool` of [`whisper_cpp`].
unsafe extern "C" fn stop_requested(user_data: *mut std::ffi::c_void) -> bool {
    // SAFETY: see the call in `whisper_cpp`; the flag outlives the whisper.cpp call.
    unsafe { (*(user_data as *const AtomicBool)).load(Ordering::Relaxed) }
}

/// whisper.cpp over the whole recording.
pub fn whisper_cpp(model_path: &Path, samples: &[i16], language: &str, prompt: &str, check: Check<'_>, progress: &(dyn Fn(f64) + Sync)) -> Result<Vec<FileSegment>, JobError> {
    check()?;
    WhisperModel::load(model_path)?.lines(samples, language, prompt, check, progress)
}

/// A whisper.cpp model in memory, ready for one stretch of audio after another.
pub struct WhisperModel {
    state: whisper_rs::WhisperState,
}

impl WhisperModel {
    pub fn load(model_path: &Path) -> Result<Self, JobError> {
        use whisper_rs::{WhisperContext, WhisperContextParameters};

        let model = model_path.to_string_lossy().to_string();
        let ctx = WhisperContext::new_with_params(&model, WhisperContextParameters::default()).map_err(|e| JobError::Failed(UserError::because("import.whisperLoadFailed", e)))?;
        // The state keeps the model loaded.
        let state = ctx.create_state().map_err(|e| JobError::Failed(UserError::because("import.whisperLoadFailed", e)))?;
        Ok(Self { state })
    }

    /// The lines of `samples`, dated from their start.
    pub fn lines(&mut self, samples: &[i16], language: &str, prompt: &str, check: Check<'_>, progress: &(dyn Fn(f64) + Sync)) -> Result<Vec<FileSegment>, JobError> {
        whisper_lines(&mut self.state, samples, language, prompt, check, progress)
    }
}

fn whisper_lines(state: &mut whisper_rs::WhisperState, samples: &[i16], language: &str, prompt: &str, check: Check<'_>, progress: &(dyn Fn(f64) + Sync)) -> Result<Vec<FileSegment>, JobError> {
    use whisper_rs::{FullParams, SamplingStrategy};

    check()?;
    let audio: Vec<f32> = samples.iter().map(|&s| s as f32 / 32768.0).collect();

    let mut params = FullParams::new(SamplingStrategy::Greedy { best_of: 1 });
    let code = language.split('-').next().unwrap_or(language);
    params.set_language(if code.eq_ignore_ascii_case("auto") || code.is_empty() { None } else { Some(code) });
    params.set_print_special(false);
    params.set_print_progress(false);
    params.set_print_realtime(false);
    params.set_print_timestamps(false);
    params.set_n_threads(std::thread::available_parallelism().map(|n| n.get().min(8)).unwrap_or(4) as i32);
    params.set_suppress_blank(true);
    params.set_suppress_nst(true);
    params.set_no_speech_thold(0.6);
    if !prompt.trim().is_empty() {
        params.set_initial_prompt(prompt);
    }
    let percent = Arc::new(AtomicI32::new(0));
    let stop = Arc::new(AtomicBool::new(false));
    {
        let percent = percent.clone();
        params.set_progress_callback_safe(move |p: i32| percent.store(p, Ordering::Relaxed));
    }
    // Not `set_abort_callback_safe`: whisper-rs 0.16 reads that closure through the wrong pointer type, so a
    // closure that holds anything answers with garbage ("true"), whisper.cpp stops at once and every file
    // fails with "failed to encode" (-6). `stop` outlives the call below.
    // SAFETY: `user_data` is the AtomicBool inside `stop`, alive until `full` has returned.
    unsafe {
        params.set_abort_callback(Some(stop_requested));
        params.set_abort_callback_user_data(Arc::as_ptr(&stop) as *mut std::ffi::c_void);
    }

    // A second thread watches for cancel and reports progress while whisper.cpp works.
    let finished = AtomicBool::new(false);
    let mut stopped: Option<JobError> = None;
    let outcome = std::thread::scope(|scope| {
        let watcher = scope.spawn(|| {
            let mut reason = None;
            while !finished.load(Ordering::Relaxed) {
                progress(percent.load(Ordering::Relaxed) as f64 / 100.0);
                if let Err(e) = check() {
                    stop.store(true, Ordering::Relaxed);
                    reason = Some(e);
                    break;
                }
                std::thread::sleep(Duration::from_millis(250));
            }
            reason
        });
        let result = state.full(params, &audio);
        finished.store(true, Ordering::Relaxed);
        stopped = watcher.join().ok().flatten();
        result
    });
    if let Some(reason) = stopped {
        return Err(reason);
    }
    outcome.map_err(|e| JobError::Failed(UserError::because("import.whisperTranscribeFailed", e)))?;

    let mut lines = Vec::new();
    for i in 0..state.full_n_segments() {
        let Some(segment) = state.get_segment(i) else { continue };
        if segment.no_speech_probability() > 0.8 {
            continue;
        }
        let text = segment.to_str().map(crate::stt::whisper_cpp::clean_whisper_text).unwrap_or_default();
        if text.is_empty() {
            continue;
        }
        // Whisper counts in hundredths of a second.
        let start = segment.start_timestamp().max(0) as u64 * 10;
        let end = (segment.end_timestamp().max(0) as u64 * 10).max(start);
        lines.push(FileSegment { start_ms: start, end_ms: end, text, speaker: None });
    }
    progress(1.0);
    Ok(lines)
}

/// An engine that takes a file one stretch of speech at a time, and says when it has decoded all
/// of one. Nothing here waits: false or `None` means ask again.
pub trait StretchEngine {
    /// Hands over more audio; false while there is no room for it.
    fn push(&mut self, samples: &[i16]) -> Result<bool, UserError>;
    /// Marks the end of a stretch; false while there is no room.
    fn end_stretch(&mut self) -> Result<bool, UserError>;
    /// The stretch's lines, once every sample before its mark is decoded.
    fn lines(&mut self) -> Result<Option<Vec<String>>, UserError>;
    /// Drops what is queued and waits until the engine is gone.
    fn stop(self: Box<Self>);
}

/// The ONNX engines, fed the way a meeting feeds them, without live partials.
impl StretchEngine for LiveClip {
    fn push(&mut self, samples: &[i16]) -> Result<bool, UserError> {
        self.try_push(samples).map_err(|e| engine_failed(self.loaded(), e))
    }
    fn end_stretch(&mut self) -> Result<bool, UserError> {
        self.try_mark().map_err(|e| engine_failed(self.loaded(), e))
    }
    fn lines(&mut self) -> Result<Option<Vec<String>>, UserError> {
        self.try_lines().map_err(|e| engine_failed(self.loaded(), e))
    }
    fn stop(self: Box<Self>) {
        LiveClip::stop(*self)
    }
}

fn engine_failed(loaded: bool, why: String) -> UserError {
    UserError::because(if loaded { "import.modelStopped" } else { "import.modelStartFailed" }, why)
}

/// Drives a streaming engine through the whole file, one stretch of speech at a time. A stretch is
/// done when the engine says it has decoded it, however long that takes: nothing is dropped on a
/// slow PC, and no text lands on a later stretch's line. Blocking.
pub fn drive_streaming(mut engine: Box<dyn StretchEngine>, samples: &[i16], spans: &[Span], stall: Duration, check: Check<'_>, progress: &(dyn Fn(f64) + Sync)) -> Result<Vec<FileSegment>, JobError> {
    let silence = vec![0i16; ((CLOSING_SILENCE_SECS * 16_000.0) as usize / FEED_SAMPLES + 1) * FEED_SAMPLES];
    let mut lines: Vec<FileSegment> = Vec::new();
    let mut run = || {
        for (n, span) in spans.iter().enumerate() {
            check()?;
            progress(n as f64 / spans.len().max(1) as f64);
            for chunk in samples[span.start..span.end].chunks(FEED_SAMPLES).chain(silence.chunks(FEED_SAMPLES)) {
                when_ready(stall, check, || Ok(engine.push(chunk)?.then_some(())))?;
            }
            when_ready(stall, check, || Ok(engine.end_stretch()?.then_some(())))?;
            let text = when_ready(stall, check, || engine.lines())?.join(" ");
            if !text.is_empty() {
                lines.push(FileSegment { start_ms: span.start_ms(), end_ms: span.end_ms(), text, speaker: None });
            }
        }
        Ok::<(), JobError>(())
    };
    let result = run();
    engine.stop();
    result?;
    progress(1.0);
    Ok(lines)
}

/// Asks `step` until it has an answer, the job is told to stop, or `stall` has passed.
fn when_ready<T>(stall: Duration, check: Check<'_>, mut step: impl FnMut() -> Result<Option<T>, UserError>) -> Result<T, JobError> {
    let since = Instant::now();
    loop {
        check()?;
        if let Some(done) = step().map_err(JobError::Failed)? {
            return Ok(done);
        }
        if since.elapsed() >= stall {
            return Err(JobError::Failed(UserError::because("import.modelStopped", "it stopped answering")));
        }
        std::thread::sleep(Duration::from_millis(5));
    }
}

/// A folder of its own for the audio handed to another program, removed when dropped: however
/// the work ends, a panic included, no audio is left behind.
struct TempAudio(std::path::PathBuf);

impl TempAudio {
    fn new() -> std::io::Result<Self> {
        let dir = std::env::temp_dir().join(format!("nexq-import-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir)?;
        Ok(Self(dir))
    }
}

impl Drop for TempAudio {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

/// The offline program of sherpa-onnx on each stretch of speech.
#[allow(clippy::too_many_arguments)]
pub fn sherpa_offline(
    binary: &Path,
    model: &Path,
    tokens: &Path,
    model_type: crate::stt::sherpa_offline::OfflineModelType,
    language: &str,
    samples: &[i16],
    spans: &[Span],
    check: Check<'_>,
    progress: &(dyn Fn(f64) + Sync),
) -> Result<Vec<FileSegment>, JobError> {
    use crate::stt::sherpa_offline::{offline_args, parse_offline_text};
    let working_dir = binary.parent().unwrap_or(binary).to_path_buf();
    let temp = TempAudio::new().map_err(|e| JobError::Failed(UserError::because("import.tempFailed", e)))?;
    let mut lines = Vec::new();
    let result = (|| {
        for (n, span) in spans.iter().enumerate() {
            check()?;
            progress(n as f64 / spans.len().max(1) as f64);
            let wav = temp.0.join("piece.wav");
            std::fs::write(&wav, wav_bytes(&samples[span.start..span.end])).map_err(|e| JobError::Failed(UserError::because("import.tempFailed", e)))?;
            let output = std::process::Command::new(binary)
                .args(offline_args(model_type, model, tokens, language, &wav))
                .current_dir(&working_dir)
                .output()
                .map_err(|e| JobError::Failed(UserError::because("import.programFailed", e)))?;
            let text = parse_offline_text(&String::from_utf8_lossy(&output.stderr), &String::from_utf8_lossy(&output.stdout));
            if !text.is_empty() {
                lines.push(FileSegment { start_ms: span.start_ms(), end_ms: span.end_ms(), text, speaker: None });
            }
        }
        Ok::<(), JobError>(())
    })();
    drop(temp);
    result?;
    progress(1.0);
    Ok(lines)
}

#[cfg(test)]
#[path = "local_tests.rs"]
mod tests;
