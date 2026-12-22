//! A voice note's text worked out while the person is still talking, with an engine on this PC, so
//! Save only has the last words left to do.
//!
//! A [`LiveSession`] is a thread that loads the model as the microphone opens and is handed the
//! take as it comes. The channel to it is unbounded: the recording thread must never wait for a
//! model, and dropping audio would corrupt the text, so audio the engine hasn't reached waits in
//! memory, which the longest take bounds (about 19 MB). The take itself is kept by the recording
//! thread as before, and is what is transcribed whole when a session fails, stalls or hears
//! nothing ([`super::text_of`]).
//!
//! A service is never sent anything before Save. What can be done ahead for one is done on this
//! PC: Deepgram's upload is encoded while the take is recorded ([`LiveSpec::Upload`], which has no
//! address or key to send with).
//!
//! How each engine is fed:
//! * the ONNX models decode as a meeting does ([`LiveClip`]), each stretch once, when it ends;
//! * whisper.cpp stays loaded and takes pieces of 15 to 28 s cut in pauses ([`Cutter`]);
//! * the offline program of sherpa-onnx is run on each stretch of speech as it closes.

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::mpsc as std_mpsc;
use std::sync::Arc;
use std::time::{Duration, Instant};

use crate::import::chunking::{self, Span};
use crate::import::local::{self, WhisperModel};
use crate::import::transcribe::FileProvider;
use crate::jobs::engine::JobError;
use crate::stt::ort_streaming::LiveClip;
use crate::stt::sherpa_offline::OfflineModelType;
use crate::stt::vad::{self, Vad, WINDOW};

/// 16 kHz mono.
const SECOND: usize = 16_000;
/// Audio handed to an engine per call (100 ms).
const FEED: usize = SECOND / 10;
/// How often a wait for a session looks for a cancel.
const POLL: Duration = Duration::from_millis(20);
/// A session that takes no audio and gives no text for this long (plus twice the audio still
/// waiting) is stuck.
pub const STALL: Duration = Duration::from_secs(60);
/// whisper.cpp gives nothing for less than a second of audio: shorter pieces are padded with silence.
const WHISPER_MIN: usize = SECOND * 11 / 10;

/// What a session listens with. Two equal specs hear a take the same way.
#[derive(Debug, Clone, PartialEq)]
pub enum LiveSpec {
    Onnx { model_dir: PathBuf, language: String },
    Whisper { model_path: PathBuf, language: String, prompt: String },
    Sherpa { binary: PathBuf, model: PathBuf, tokens: PathBuf, model_type: OfflineModelType, language: String },
    /// Nothing is heard: the take is only encoded as Ogg Opus, ready to upload at Save.
    Upload,
}

impl LiveSpec {
    /// What to do with a take for `provider` while it is recorded. A service gets it once, after
    /// Save: Deepgram's is encoded meanwhile, the Whisper ones take plain audio. Only whisper.cpp
    /// is told the workspace's names and terms.
    pub fn of(provider: &FileProvider, language: &str, vocabulary: &[String]) -> Option<Self> {
        let language = language.to_string();
        match provider {
            FileProvider::Onnx { model_dir } => Some(Self::Onnx { model_dir: model_dir.clone(), language }),
            FileProvider::WhisperCpp { model_path } => {
                let prompt = crate::vocabulary::whisper_prompt("", vocabulary);
                Some(Self::Whisper { model_path: model_path.clone(), language, prompt })
            }
            FileProvider::SherpaOffline { binary, model, tokens, model_type } => Some(Self::Sherpa {
                binary: binary.clone(),
                model: model.clone(),
                tokens: tokens.clone(),
                model_type: *model_type,
                language,
            }),
            FileProvider::Deepgram(_) => Some(Self::Upload),
            FileProvider::Whisper(_) => None,
        }
    }

    /// With `behind` of `total` samples still to hear, transcribing the whole take would be done
    /// sooner. Only for whisper.cpp, which spends the same on a short piece as on 30 s of audio.
    pub fn whole_take_is_faster(&self, behind: usize, total: usize) -> bool {
        matches!(self, Self::Whisper { .. }) && behind > 30 * SECOND && behind > total / 2
    }

    /// Loads the engine. Blocking: on the session's thread.
    fn open(self, abort: Arc<AtomicBool>) -> Result<Box<dyn LiveEngine>, String> {
        Ok(match self {
            Self::Onnx { model_dir, language } => Box::new(OnnxLive(LiveClip::start(&model_dir, &language, abort)?)),
            Self::Whisper { model_path, language, prompt } => {
                let model = WhisperModel::load(&model_path).map_err(job_error)?;
                let cutter = Cutter::new(WHISPER_CUTS, vad::create());
                Box::new(Pieces { cutter, lines: Vec::new(), hear: Box::new(whisper_piece(model, language, prompt, abort)) })
            }
            Self::Sherpa { binary, model, tokens, model_type, language } => {
                let cutter = Cutter::new(SHERPA_CUTS, vad::create());
                let hear = move |piece: Vec<i16>| {
                    let check = || if abort.load(Ordering::SeqCst) { Err(JobError::Cancelled) } else { Ok(()) };
                    let spans = [Span { start: 0, end: piece.len() }];
                    local::sherpa_offline(&binary, &model, &tokens, model_type, &language, &piece, &spans, &check, &|_| {})
                        .map(|lines| lines.into_iter().map(|l| l.text).collect())
                        .map_err(job_error)
                };
                Box::new(Pieces { cutter, lines: Vec::new(), hear: Box::new(hear) })
            }
            Self::Upload => Box::new(Encoding::start(abort)?),
        })
    }
}

fn whisper_piece(mut model: WhisperModel, language: String, prompt: String, abort: Arc<AtomicBool>) -> impl FnMut(Vec<i16>) -> Result<Vec<String>, String> {
    move |mut piece| {
        let check = || if abort.load(Ordering::SeqCst) { Err(JobError::Cancelled) } else { Ok(()) };
        piece.resize(piece.len().max(WHISPER_MIN), 0);
        let lines = model.lines(&piece, &language, &prompt, &check, &|_| {}).map_err(job_error)?;
        Ok(lines.into_iter().map(|l| l.text).collect())
    }
}

/// The log's wording of an engine's failure.
fn job_error(error: JobError) -> String {
    match error {
        JobError::Failed(error) => error.message,
        _ => "cancelled".to_string(),
    }
}

/// What a session has ready when the take ends.
#[derive(Debug, PartialEq)]
pub enum Ready {
    /// The lines an engine on this PC heard (none, perhaps).
    Lines(Vec<String>),
    /// The take as Ogg Opus, not sent anywhere yet.
    Upload(Vec<u8>),
}

/// An engine fed as the person talks. It lives on the session's thread.
pub trait LiveEngine {
    /// More audio, 16 kHz mono. May take a while: it decodes what is ready.
    fn push(&mut self, samples: &[i16]) -> Result<(), String>;
    /// Does what is left.
    fn finish(self: Box<Self>) -> Result<Ready, String>;
}

/// The Opus encoder, which pulls its samples: on a thread of its own, fed by [`Self::push`].
struct Encoding {
    audio: std_mpsc::Sender<Vec<i16>>,
    thread: std::thread::JoinHandle<Result<Vec<u8>, String>>,
}

impl Encoding {
    fn start(abort: Arc<AtomicBool>) -> Result<Self, String> {
        let (audio, chunks) = std_mpsc::channel::<Vec<i16>>();
        let thread = std::thread::Builder::new()
            .name("nexq-voice-note-opus".into())
            .spawn(move || {
                let samples = chunks.into_iter().flatten().map(|s| if abort.load(Ordering::Relaxed) { Err("cancelled".to_string()) } else { Ok(s) });
                crate::audio::encoder::encode_mono_stream_to_opus(samples)
            })
            .map_err(|e| format!("Could not start the encoder: {e}"))?;
        Ok(Self { audio, thread })
    }
}

impl LiveEngine for Encoding {
    fn push(&mut self, samples: &[i16]) -> Result<(), String> {
        self.audio.send(samples.to_vec()).map_err(|_| "the encoder stopped".to_string())
    }
    fn finish(self: Box<Self>) -> Result<Ready, String> {
        let Self { audio, thread } = *self;
        drop(audio); // the end of the take
        thread.join().map_err(|_| "the encoder crashed".to_string())?.map(Ready::Upload)
    }
}

struct OnnxLive(LiveClip);

impl LiveEngine for OnnxLive {
    fn push(&mut self, samples: &[i16]) -> Result<(), String> {
        self.0.push(samples)
    }
    fn finish(self: Box<Self>) -> Result<Ready, String> {
        self.0.finish().map(Ready::Lines)
    }
}

/// Gives the lines of one piece of audio.
type Hear = Box<dyn FnMut(Vec<i16>) -> Result<Vec<String>, String>>;

/// An engine that takes whole pieces of audio: whisper.cpp and the offline program.
struct Pieces {
    cutter: Cutter,
    lines: Vec<String>,
    hear: Hear,
}

impl LiveEngine for Pieces {
    fn push(&mut self, samples: &[i16]) -> Result<(), String> {
        for piece in self.cutter.push(samples) {
            self.lines.extend((self.hear)(piece)?);
        }
        Ok(())
    }
    fn finish(mut self: Box<Self>) -> Result<Ready, String> {
        if let Some(tail) = self.cutter.finish() {
            self.lines.extend((self.hear)(tail)?);
        }
        Ok(Ready::Lines(self.lines))
    }
}

/// Where a running take is cut into pieces, in samples.
#[derive(Debug, Clone, Copy)]
pub struct CutRules {
    /// A piece ends in a pause this long, once it is `min` long.
    pause: usize,
    min: usize,
    /// A piece never grows past this: it is cut at the quietest point before.
    max: usize,
    /// Of a silence before any speech, only this much is kept; `None`: every sample is kept.
    lead: Option<usize>,
}

/// whisper.cpp hears best with a good stretch of context, and works in windows of 30 s.
const WHISPER_CUTS: CutRules = CutRules { pause: SECOND / 2, min: 15 * SECOND, max: 28 * SECOND, lead: None };
/// The stretches of speech of [`chunking::speech_spans`], which the whole take is run in.
const SHERPA_CUTS: CutRules = CutRules {
    pause: (chunking::MERGE_GAP_SECS * SECOND as f64) as usize,
    min: 0,
    max: (chunking::MAX_SPAN_SECS * SECOND as f64) as usize,
    lead: Some(SECOND / 2),
};

/// Cuts audio that is still coming into pieces that touch end to end: a cut is made in the middle
/// of a pause, so no word is split, lost or heard twice.
pub struct Cutter {
    rules: CutRules,
    vad: Box<dyn Vad>,
    buf: Vec<i16>,
    /// Samples of `buf` the voice detector has seen.
    seen: usize,
    /// Speech is in the piece being built.
    spoke: bool,
    /// Samples without speech at the end of what was seen.
    quiet: usize,
}

impl Cutter {
    pub fn new(rules: CutRules, vad: Box<dyn Vad>) -> Self {
        Self { rules, vad, buf: Vec::new(), seen: 0, spoke: false, quiet: 0 }
    }

    /// Takes more audio and gives the pieces it completes.
    pub fn push(&mut self, samples: &[i16]) -> Vec<Vec<i16>> {
        self.buf.extend_from_slice(samples);
        let mut pieces = Vec::new();
        let mut window = [0f32; WINDOW];
        while self.seen + WINDOW <= self.buf.len() {
            for (w, &s) in window.iter_mut().zip(&self.buf[self.seen..]) {
                *w = s as f32 / 32768.0;
            }
            self.seen += WINDOW;
            if self.vad.push_window(&window) {
                self.spoke = true;
                self.quiet = 0;
            } else {
                self.quiet += WINDOW;
            }
            if let (false, Some(lead)) = (self.spoke, self.rules.lead) {
                let extra = self.seen.saturating_sub(lead);
                self.buf.drain(..extra);
                self.seen -= extra;
                continue;
            }
            if self.spoke && self.quiet >= self.rules.pause && self.seen >= self.rules.min {
                self.cut(self.seen - self.quiet / 2, &mut pieces);
            } else if self.seen >= self.rules.max {
                let from = self.rules.min.max(self.rules.max * 3 / 4);
                self.cut(chunking::quietest_point(&self.buf, from, self.seen), &mut pieces);
            }
        }
        pieces
    }

    fn cut(&mut self, at: usize, pieces: &mut Vec<Vec<i16>>) {
        let piece: Vec<i16> = self.buf.drain(..at).collect();
        self.seen -= at;
        self.quiet = self.quiet.min(self.seen);
        if self.spoke || worth_hearing(&piece) {
            pieces.push(piece);
        }
        self.spoke = self.seen > self.quiet;
    }

    /// The piece still being built, if there is anything in it to hear.
    pub fn finish(self) -> Option<Vec<i16>> {
        let keep = self.spoke || (self.rules.lead.is_none() && worth_hearing(&self.buf));
        keep.then_some(self.buf)
    }
}

/// Not near-silence, even if the detector heard no speech in it: a quiet voice is not dropped.
fn worth_hearing(samples: &[i16]) -> bool {
    samples.chunks(SECOND / 10).any(|c| chunking::rms(c) > 0.0035 * i16::MAX as f64)
}

/// How a session ended.
#[derive(Debug, PartialEq)]
pub enum Ended {
    Ready(Ready),
    /// It didn't start, failed, crashed or is stuck.
    Failed(String),
    Cancelled,
}

/// An engine hearing a take on its own thread. Dropping it stops the engine without waiting.
pub struct LiveSession {
    abort: Arc<AtomicBool>,
    /// Samples the engine has taken.
    taken: Arc<AtomicUsize>,
    done: std_mpsc::Receiver<Result<Ready, String>>,
}

impl LiveSession {
    /// Starts a thread that opens an engine and feeds it what is sent on the returned channel,
    /// which never blocks. The take ends when that sender is dropped. `None` when no thread can
    /// be started.
    pub fn start(
        open: impl FnOnce(Arc<AtomicBool>) -> Result<Box<dyn LiveEngine>, String> + Send + 'static,
    ) -> Option<(Self, std_mpsc::Sender<Vec<i16>>)> {
        let abort = Arc::new(AtomicBool::new(false));
        let taken = Arc::new(AtomicUsize::new(0));
        let (audio_tx, audio_rx) = std_mpsc::channel::<Vec<i16>>();
        let (done_tx, done) = std_mpsc::channel();
        let (thread_abort, thread_taken) = (abort.clone(), taken.clone());
        std::thread::Builder::new()
            .name("nexq-voice-note-live".into())
            .spawn(move || {
                let run = std::panic::AssertUnwindSafe(|| run(open, &audio_rx, &thread_abort, &thread_taken));
                let out = std::panic::catch_unwind(run).unwrap_or_else(|_| Err("the engine crashed".to_string()));
                if let (Err(why), false) = (&out, thread_abort.load(Ordering::SeqCst)) {
                    log::warn!("Voice note: the live session failed: {why}");
                }
                let _ = done_tx.send(out);
            })
            .map_err(|e| log::warn!("Voice note: no thread for a live session: {e}"))
            .ok()?;
        Some((Self { abort, taken, done }, audio_tx))
    }

    /// Samples of a take of `total` that the engine has not taken yet.
    pub fn behind(&self, total: usize) -> usize {
        total.saturating_sub(self.taken.load(Ordering::SeqCst))
    }

    /// Waits for what is ready of a take whose sender is gone. `current` turning false cancels; no
    /// audio taken for `stall` (and twice the audio still waiting) gives up.
    pub fn finish(self, total: usize, current: &dyn Fn() -> bool, stall: Duration) -> Ended {
        let mut taken = self.taken.load(Ordering::SeqCst);
        let allowed = stall + Duration::from_secs_f64(self.behind(total) as f64 / SECOND as f64 * 2.0);
        let mut moved = Instant::now();
        loop {
            match self.done.recv_timeout(POLL) {
                Ok(Ok(ready)) => return Ended::Ready(ready),
                Ok(Err(why)) => return Ended::Failed(why),
                Err(std_mpsc::RecvTimeoutError::Disconnected) => return Ended::Failed("the session ended".to_string()),
                Err(std_mpsc::RecvTimeoutError::Timeout) => {}
            }
            if !current() {
                return Ended::Cancelled;
            }
            let now = self.taken.load(Ordering::SeqCst);
            if now != taken {
                taken = now;
                moved = Instant::now();
            } else if moved.elapsed() >= allowed {
                return Ended::Failed("the engine stopped answering".to_string());
            }
        }
    }
}

impl Drop for LiveSession {
    fn drop(&mut self) {
        self.abort.store(true, Ordering::SeqCst);
    }
}

fn run(
    open: impl FnOnce(Arc<AtomicBool>) -> Result<Box<dyn LiveEngine>, String>,
    audio: &std_mpsc::Receiver<Vec<i16>>,
    abort: &Arc<AtomicBool>,
    taken: &AtomicUsize,
) -> Result<Ready, String> {
    let cancelled = || abort.load(Ordering::SeqCst).then(|| "cancelled".to_string());
    let mut engine = open(abort.clone())?;
    while let Ok(chunk) = audio.recv() {
        for piece in chunk.chunks(FEED) {
            cancelled().map_or(Ok(()), Err)?;
            engine.push(piece)?;
            taken.fetch_add(piece.len(), Ordering::SeqCst);
        }
    }
    cancelled().map_or(Ok(()), Err)?;
    engine.finish()
}

/// A session for `spec`, with the channel its audio goes to.
pub fn open(spec: LiveSpec) -> Option<(LiveSession, std_mpsc::Sender<Vec<i16>>)> {
    LiveSession::start(move |abort| spec.open(abort))
}

/// Makes `live` hear the take as `spec` says. A session that already does is kept; another is
/// stopped and replaced, and the new one gets the take from its start: `tap` sends the take's
/// audio to the channel it is given, the part already recorded first.
pub fn retune<S: Clone + PartialEq>(
    live: &mut Option<(S, LiveSession)>,
    spec: Option<S>,
    open: impl FnOnce(S) -> Option<(LiveSession, std_mpsc::Sender<Vec<i16>>)>,
    tap: impl FnOnce(Option<std_mpsc::Sender<Vec<i16>>>),
) {
    if live.as_ref().map(|(s, _)| s) == spec.as_ref() {
        return;
    }
    *live = None; // stops the old one
    match spec.and_then(|spec| open(spec.clone()).map(|(session, audio)| (spec, session, audio))) {
        Some((spec, session, audio)) => {
            *live = Some((spec, session));
            tap(Some(audio));
        }
        None => tap(None),
    }
}

#[cfg(test)]
#[path = "live_tests.rs"]
pub(super) mod tests;
