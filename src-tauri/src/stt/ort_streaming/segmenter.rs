// Speech segmentation shared by the offline NeMo decoders (TDT in nemo.rs,
// CTC in ctc.rs). Audio arrives in arbitrary chunks; this buffers it, decides
// with a voice activity detector (stt/vad.rs) where a segment starts and ends,
// hands the audio to a recognizer, and sends the text on. The decoders keep
// only their model contract and `recognize`. The token helpers they both need
// (`argmax`, `decode_tokens`) live here too.
//
// These models decode a whole utterance at once, so there is nothing to show
// until a segment is decoded. To keep text close to the speech the segment is
// also decoded while it is still growing (a pseudo-partial, `is_final: false`)
// and the final decode, or a reuse of the last partial, replaces it.

use super::{AudioMessage, TranscriptResult, SAMPLE_RATE};
use crate::stt::vad::{self, Vad, WINDOW};
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};
use tokio::sync::mpsc;

/// Samples in `ms` milliseconds of 16 kHz audio.
const fn ms(ms: usize) -> usize {
    SAMPLE_RATE as usize / 1000 * ms
}

/// The tunable timings of the segmenter, in milliseconds.
#[derive(Debug, Clone)]
pub(super) struct SegmenterConfig {
    /// Non-speech that ends a segment.
    pub pause_ms: usize,
    /// Once a segment is this long a shorter pause ends it, so the hard cap
    /// rarely has to cut through a word.
    pub long_segment_ms: usize,
    /// The pause that ends a segment that is already `long_segment_ms` long.
    pub long_pause_ms: usize,
    /// Speech a segment needs before it is decoded (shorter blips are noise).
    pub min_speech_ms: usize,
    /// A segment is not finished while less than this is buffered.
    pub min_segment_ms: usize,
    /// A segment never grows past this.
    pub max_segment_ms: usize,
    /// Audio kept from before the VAD noticed speech, so a word's first
    /// phoneme is not cut.
    pub preroll_ms: usize,
    /// Trailing silence left on a finished segment; the rest is not decoded.
    pub tail_keep_ms: usize,
    /// Shortest gap between two partial decodes of a segment.
    pub partial_min_interval_ms: u64,
    /// The gap is also at least this many times what the last decode took, so partials never take
    /// more than one part in this many of the time.
    pub partial_decode_factor: u64,
    /// Wait before trying again after a partial decode came back empty: the
    /// first words are usually a moment away (a soft onset can take a second
    /// to show up), so this is shorter. Still never less than `partial_decode_factor`
    /// times the last decode, so the retries cannot crowd out the audio.
    pub empty_partial_retry_ms: u64,
    /// Speech a segment needs before its first partial.
    pub first_partial_speech_ms: usize,
    /// No partial once the speaker has been quiet this long: the final is near.
    pub partial_max_silence_ms: usize,
    /// A final does not reuse a partial whose text `looks_collapsed`: it decodes again, as a final
    /// (the recognizer may then try harder, see `nemo::recognize_robust`).
    pub redecode_collapsed_partial: bool,
    /// Decode a growing segment to show it as an interim line. Off for audio nobody is reading
    /// while it is heard (a voice note): each segment is then decoded once, when it ends.
    pub partials: bool,
}

impl Default for SegmenterConfig {
    fn default() -> Self {
        Self {
            pause_ms: 600,
            long_segment_ms: 8_000,
            long_pause_ms: 300,
            min_speech_ms: 200,
            min_segment_ms: 800,
            max_segment_ms: 15_000,
            preroll_ms: 300,
            tail_keep_ms: 200,
            partial_min_interval_ms: 600,
            partial_decode_factor: 2,
            empty_partial_retry_ms: 150,
            first_partial_speech_ms: 300,
            partial_max_silence_ms: 200,
            redecode_collapsed_partial: false,
            partials: true,
        }
    }
}

/// With no audio arriving for this long, what is buffered is decoded.
const IDLE_FLUSH: Duration = Duration::from_millis(800);
/// How long one wait for audio lasts before the stop flag and idle time are checked.
const POLL: Duration = Duration::from_millis(100);

pub(super) fn argmax(values: &[f32]) -> usize {
    values.iter().enumerate().max_by(|a, b| a.1.total_cmp(b.1)).map(|x| x.0).unwrap_or(0)
}

/// SentencePiece pieces to text: `▁` is a space, `<...>` pieces are dropped.
pub(super) fn decode_tokens(ids: &[i64], vocab: &HashMap<i64, String>) -> String {
    let mut text = String::new();
    for id in ids {
        if let Some(piece) = vocab.get(id) {
            if !piece.starts_with('<') {
                text.extend(piece.chars().map(|c| if c == '▁' { ' ' } else { c }));
            }
        }
    }
    text.trim().to_owned()
}

fn epoch_ms() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_millis() as u64
}

/// A detector that calls every window speech: with it the evaluation harness shows what the
/// decoder does with audio that a weak detector let through (`NEXQ_EVAL_VAD=always`).
#[cfg(test)]
struct AlwaysSpeech;
#[cfg(test)]
impl Vad for AlwaysSpeech {
    fn push_window(&mut self, _window: &[f32]) -> bool { true }
    fn reset(&mut self) {}
    fn name(&self) -> &'static str { "always-speech (evaluation)" }
}

/// The detector the evaluation harness asked for with `NEXQ_EVAL_VAD=always|adaptive` (the
/// default is the app's: Silero). Test builds only.
#[cfg(test)]
fn eval_detector() -> Option<Box<dyn Vad>> {
    match std::env::var("NEXQ_EVAL_VAD").as_deref() {
        Ok("always") => Some(Box::new(AlwaysSpeech)),
        Ok("adaptive") => Some(Box::new(vad::AdaptiveEnergyVad::new())),
        _ => None,
    }
}
#[cfg(not(test))]
fn eval_detector() -> Option<Box<dyn Vad>> {
    None
}

/// A decode of at least this much audio that writes fewer words per second than
/// `COLLAPSE_WORDS_PER_SEC` is taken to be a collapse of the int8 TDT graphs (see
/// `nemo::recognize_robust`): read speech runs at 2 to 3 words a second, and a meeting segment with
/// pauses at well over one.
pub(super) const COLLAPSE_MIN_SECS: f64 = 4.0;
pub(super) const COLLAPSE_WORDS_PER_SEC: f64 = 0.7;

/// Whether `text` is too little for `samples` of audio (see `COLLAPSE_MIN_SECS`).
pub(super) fn looks_collapsed(text: &str, samples: usize) -> bool {
    let secs = samples as f64 / SAMPLE_RATE as f64;
    secs >= COLLAPSE_MIN_SECS && (text.split_whitespace().count() as f64) < secs * COLLAPSE_WORDS_PER_SEC
}

/// What the segmenter did with each segment, recorded for the real-audio evaluation harness
/// (`stt/eval_harness.rs`). Test builds only: an empty final sends nothing, so without this
/// a segment that decoded to nothing could not be seen from the outside.
#[cfg(test)]
pub(super) mod trace {
    use std::sync::Mutex;

    #[derive(Debug, Clone, Default)]
    pub struct Entry {
        /// "final" (decoded), "discard" (too little speech, never decoded), "decode_partial" or
        /// "decode_final" (one decode call of the segmenter: `decode_ms`, `decode_calls`, `text_chars`).
        pub kind: &'static str,
        /// Audio time of the segment's first sample and of the last sample decoded, in samples.
        pub start: u64,
        pub end: u64,
        /// The speech detector's samples in the segment.
        pub speech_samples: u64,
        /// Ended by the 15 s cap while speech continued.
        pub continues: bool,
        /// A partial of this segment had been shown.
        pub had_partial: bool,
        /// The final decode ran again (otherwise the last partial's text was reused).
        pub fresh_decode: bool,
        pub text_chars: usize,
        /// Decode entries: wall ms the decode took, decoder runs inside it (a retry makes it more than
        /// one), words written.
        pub decode_ms: u64,
        pub decode_calls: u64,
        pub words: usize,
    }

    static ENTRIES: Mutex<Vec<Entry>> = Mutex::new(Vec::new());
    static CALLS: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);

    /// Counted by the recognizer for every run of the model.
    pub fn count_call() {
        CALLS.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    }

    pub fn calls() -> u64 {
        CALLS.load(std::sync::atomic::Ordering::Relaxed)
    }

    pub fn push(entry: Entry) {
        ENTRIES.lock().unwrap().push(entry);
    }

    pub fn take() -> Vec<Entry> {
        std::mem::take(&mut *ENTRIES.lock().unwrap())
    }
}

/// The segmenting state machine. Audio goes in through `feed`; recognized text
/// comes out on `result_tx`. Everything runs on the caller's thread, so there
/// is at most one decode in flight; audio that arrives meanwhile waits in the
/// channel, and the next partial is scheduled from audio time (so a slow
/// decode makes partials rarer, never queues them).
struct Segmenter<'a, R: FnMut(&[f32], bool) -> Result<String, String>> {
    cfg: SegmenterConfig,
    vad: Box<dyn Vad>,
    recognize: R,
    result_tx: &'a mpsc::Sender<TranscriptResult>,
    language: Option<String>,
    /// Monotonic wall clock in ms; only used to time decodes.
    clock: Box<dyn Fn() -> u64 + 'a>,
    /// Id number of the segment being built; advances when a final has text.
    segment: u64,
    /// Samples that have not filled a VAD window yet.
    carry: Vec<f32>,
    /// Audio of the current segment, or the last `preroll_ms` of audio before one.
    buf: Vec<f32>,
    in_segment: bool,
    /// Samples the VAD called speech in this segment.
    speech_samples: usize,
    /// Consecutive non-speech samples at the end of the buffer.
    silence_run: usize,
    /// Audio fed so far, in samples (the time base of partial scheduling).
    fed_samples: u64,
    /// Epoch ms of the buffer's first sample when the segment started.
    segment_start_ms: u64,
    /// Audio time of the last partial decode of this segment.
    last_partial_at: Option<u64>,
    /// The last partial decode returned no text (retried sooner).
    last_partial_empty: bool,
    /// Wall time the last decode took.
    last_decode_ms: u64,
    /// Speech heard since the last decode of this segment.
    speech_since_decode: bool,
    /// Text of the last decode of this segment (even when empty).
    last_decode_text: Option<String>,
    /// The last partial sent, so an unchanged one is not sent again.
    shown_partial: Option<String>,
}

impl<'a, R: FnMut(&[f32], bool) -> Result<String, String>> Segmenter<'a, R> {
    fn new(
        vad: Box<dyn Vad>, cfg: SegmenterConfig, recognize: R, result_tx: &'a mpsc::Sender<TranscriptResult>,
        language: &str, segment: u64, clock: Box<dyn Fn() -> u64 + 'a>,
    ) -> Self {
        Self {
            cfg, vad, recognize, result_tx, clock, segment,
            language: crate::stt::provider::reported_language(language),
            carry: Vec::with_capacity(WINDOW),
            buf: Vec::new(),
            in_segment: false,
            speech_samples: 0,
            silence_run: 0,
            fed_samples: 0,
            segment_start_ms: 0,
            last_partial_at: None,
            last_partial_empty: false,
            last_decode_ms: 0,
            speech_since_decode: false,
            last_decode_text: None,
            shown_partial: None,
        }
    }

    fn fed_ms(&self) -> u64 {
        self.fed_samples * 1000 / SAMPLE_RATE as u64
    }

    /// Takes a chunk of 16 kHz PCM that arrived at `arrived_ms` (epoch ms).
    fn feed(&mut self, audio: &[i16], arrived_ms: u64) -> Result<(), String> {
        // The chunk just arrived: its first sample was captured `len / 16` ms ago.
        let chunk_start_ms = arrived_ms.saturating_sub(audio.len() as u64 * 1000 / SAMPLE_RATE as u64);
        let mut consumed = 0;
        while consumed < audio.len() {
            let take = (WINDOW - self.carry.len()).min(audio.len() - consumed);
            self.carry.extend(audio[consumed..consumed + take].iter().map(|&x| x as f32 / 32768.0));
            consumed += take;
            if self.carry.len() == WINDOW {
                let window = std::mem::take(&mut self.carry);
                let end_ms = chunk_start_ms + consumed as u64 * 1000 / SAMPLE_RATE as u64;
                self.window(&window, end_ms)?;
                self.carry = window;
                self.carry.clear();
            }
        }
        Ok(())
    }

    fn window(&mut self, window: &[f32], end_ms: u64) -> Result<(), String> {
        self.fed_samples += WINDOW as u64;
        self.buf.extend_from_slice(window);
        let speech = self.vad.push_window(window);
        if !self.in_segment {
            if !speech {
                // Only the pre-roll is worth keeping while nobody talks.
                let keep = ms(self.cfg.preroll_ms);
                if self.buf.len() > keep {
                    self.buf.drain(..self.buf.len() - keep);
                }
                return Ok(());
            }
            self.begin_segment(end_ms);
        }
        if speech {
            self.speech_samples += WINDOW;
            self.silence_run = 0;
            self.speech_since_decode = true;
        } else {
            self.silence_run += WINDOW;
        }
        let pause = if self.buf.len() >= ms(self.cfg.long_segment_ms) { self.cfg.long_pause_ms } else { self.cfg.pause_ms };
        if self.silence_run >= ms(pause) {
            if self.speech_samples < ms(self.cfg.min_speech_ms) {
                self.discard();
            } else if self.buf.len() >= ms(self.cfg.min_segment_ms) {
                self.finalize(false, end_ms)?;
            }
        } else if self.buf.len() >= ms(self.cfg.max_segment_ms) {
            // A hard cut; speech that is still going on continues in the next segment.
            self.finalize(speech, end_ms)?;
        } else if self.partial_due() {
            self.partial()?;
        }
        Ok(())
    }

    /// Starts a segment at the current window; the buffer holds the pre-roll and the window.
    fn begin_segment(&mut self, end_ms: u64) {
        self.in_segment = true;
        self.speech_samples = 0;
        self.silence_run = 0;
        self.last_partial_at = None;
        self.last_partial_empty = false;
        self.speech_since_decode = false;
        self.last_decode_text = None;
        self.shown_partial = None;
        self.segment_start_ms = end_ms.saturating_sub(self.buf.len() as u64 * 1000 / SAMPLE_RATE as u64);
    }

    /// Drops a segment that never had enough speech, keeping the pre-roll.
    fn discard(&mut self) {
        #[cfg(test)]
        trace::push(trace::Entry {
            kind: "discard",
            start: self.fed_samples.saturating_sub(self.buf.len() as u64),
            end: self.fed_samples,
            speech_samples: self.speech_samples as u64,
            continues: false,
            had_partial: self.shown_partial.is_some(),
            fresh_decode: false,
            text_chars: 0,
            ..Default::default()
        });
        self.in_segment = false;
        self.speech_samples = 0;
        self.silence_run = 0;
        let keep = ms(self.cfg.preroll_ms);
        if self.buf.len() > keep {
            self.buf.drain(..self.buf.len() - keep);
        }
    }

    fn partial_due(&self) -> bool {
        if !self.cfg.partials || !self.in_segment || !self.speech_since_decode || self.silence_run >= ms(self.cfg.partial_max_silence_ms) {
            return false;
        }
        match self.last_partial_at {
            None => self.speech_samples >= ms(self.cfg.first_partial_speech_ms.max(self.cfg.min_speech_ms)),
            Some(at) => {
                // An empty decode is not a partial: retry soon, still no faster than the decode allows.
                let wait = if self.last_partial_empty { self.cfg.empty_partial_retry_ms } else { self.cfg.partial_min_interval_ms };
                self.fed_ms().saturating_sub(at) >= wait.max(self.cfg.partial_decode_factor * self.last_decode_ms)
            }
        }
    }

    /// Decodes the buffer, timing it. `final_pass` tells the recognizer this text becomes the final
    /// line (it may spend more effort), as against a partial that the next decode replaces.
    fn decode(&mut self, end: usize, final_pass: bool) -> Result<String, String> {
        let started = (self.clock)();
        #[cfg(test)]
        let calls_before = trace::calls();
        let text = (self.recognize)(&self.buf[..end], final_pass);
        self.last_decode_ms = (self.clock)().saturating_sub(started);
        self.speech_since_decode = false;
        #[cfg(test)]
        trace::push(trace::Entry {
            kind: if final_pass { "decode_final" } else { "decode_partial" },
            start: self.fed_samples.saturating_sub(self.buf.len() as u64),
            end: self.fed_samples.saturating_sub(self.buf.len() as u64) + end as u64,
            decode_ms: self.last_decode_ms,
            decode_calls: trace::calls() - calls_before,
            text_chars: text.as_ref().map_or(0, |t| t.chars().count()),
            words: text.as_ref().map_or(0, |t| t.split_whitespace().count()),
            ..Default::default()
        });
        text
    }

    /// Decodes the growing segment and shows the text as an interim line.
    fn partial(&mut self) -> Result<(), String> {
        self.last_partial_at = Some(self.fed_ms());
        // A failed partial is skipped; the final decode reports a real failure.
        let Ok(text) = self.decode(self.buf.len(), false) else { return Ok(()); };
        self.last_decode_text = Some(text.clone());
        self.last_partial_empty = text.is_empty();
        if !text.is_empty() && self.shown_partial.as_deref() != Some(text.as_str()) {
            self.shown_partial = Some(text.clone());
            let duration = self.buf.len() as u64 * 1000 / SAMPLE_RATE as u64;
            // Interim lines are replaced by the next one: a full channel just drops this one.
            let _ = self.result_tx.try_send(self.result(text, false, duration));
        }
        Ok(())
    }

    fn result(&self, text: String, is_final: bool, duration_ms: u64) -> TranscriptResult {
        TranscriptResult {
            text, is_final, confidence: if is_final { 0.9 } else { 0.8 },
            timestamp_ms: self.segment_start_ms,
            speaker: None, language: self.language.clone(), segment_id: Some(format!("ort_{}", self.segment)),
            duration_ms: Some(duration_ms), speaker_tag: None,
            turn: None,
        }
    }

    /// Ends the current segment. `continues` starts the next one right away
    /// (a hard cut in the middle of speech).
    fn finalize(&mut self, continues: bool, end_ms: u64) -> Result<(), String> {
        // Long silence at the end is not decoded; a short tail helps the decoder find the end.
        let tail = ms(self.cfg.tail_keep_ms);
        let end = self.buf.len() - self.silence_run.saturating_sub(tail).min(self.buf.len());
        let duration = end as u64 * 1000 / SAMPLE_RATE as u64;
        // Nothing new was said since the last decode: its text is the final text, unless that text is
        // a collapse (a partial gets one decode and no retry, so a collapsed one is not worth keeping).
        let reuse = match (&self.last_decode_text, self.speech_since_decode) {
            (Some(text), false) if !(self.cfg.redecode_collapsed_partial && looks_collapsed(text, end)) => Some(text.clone()),
            _ => None,
        };
        #[cfg(test)]
        let fresh = reuse.is_none();
        let text = match reuse {
            Some(text) => text,
            None => {
                let words = |t: &str| t.split_whitespace().count();
                // Redoing a collapsed partial: the decode that was shown stays the fallback.
                let earlier = self.last_decode_text.clone().filter(|_| self.cfg.redecode_collapsed_partial && !self.speech_since_decode);
                match (self.decode(end, true), earlier) {
                    (Ok(text), Some(earlier)) if words(&earlier) > words(&text) => earlier,
                    (Ok(text), _) => text,
                    (Err(_), Some(earlier)) => earlier,
                    (Err(e), None) => return Err(e),
                }
            }
        };
        #[cfg(test)]
        trace::push(trace::Entry {
            kind: "final",
            start: self.fed_samples.saturating_sub(self.buf.len() as u64),
            end: self.fed_samples.saturating_sub(self.buf.len() as u64) + end as u64,
            speech_samples: self.speech_samples as u64,
            continues,
            had_partial: self.shown_partial.is_some(),
            fresh_decode: fresh,
            text_chars: text.chars().count(),
            ..Default::default()
        });
        if text.is_empty() {
            if self.shown_partial.is_some() {
                // The partial turned out to be noise: take it off the screen.
                self.result_tx.blocking_send(TranscriptResult::clear_interim()).map_err(|e| e.to_string())?;
            }
        } else {
            self.result_tx.blocking_send(self.result(text, true, duration)).map_err(|e| e.to_string())?;
            self.segment += 1;
        }
        self.buf.clear();
        self.silence_run = 0;
        self.speech_samples = 0;
        self.in_segment = false;
        if continues {
            self.begin_segment(end_ms);
            self.in_segment = true;
        }
        Ok(())
    }

    /// Finishes what is buffered (idle flush, stop, closed channel).
    fn flush(&mut self, end_ms: u64) -> Result<(), String> {
        if self.in_segment {
            if self.speech_samples >= ms(self.cfg.min_speech_ms) {
                self.finalize(false, end_ms)?;
            } else {
                self.discard();
            }
        }
        Ok(())
    }

    /// Final flush: the last audio shorter than a VAD window counts too.
    fn finish(&mut self, end_ms: u64) -> Result<(), String> {
        if self.in_segment {
            let tail = self.carry.len();
            self.buf.append(&mut self.carry);
            // The detector has not seen this tail: it continues whatever came before.
            if self.silence_run > 0 {
                self.silence_run += tail;
            }
        }
        self.carry.clear();
        self.flush(end_ms)
    }
}

/// Buffers audio from `audio_rx` into speech segments and sends each
/// recognized segment on `result_tx`, until a stop (the flag or a `Stop`
/// message, which decode what is already buffered) or the audio channel closes.
///
/// A voice activity detector marks speech. A segment ends after a 600 ms
/// pause (300 ms once it is 8 s long), at 15 s, when no audio has arrived for 0.8 s, or on stop; audio
/// without speech is never decoded. While a segment grows it is decoded again
/// about every 0.7 s (longer when decoding is slow) and sent as an interim
/// line (unless `cfg.partials` is off). `recognize` gets the audio as 16 kHz mono floats in
/// [-1, 1], and `true` when the text becomes the final line, so it may treat a final differently
/// from a partial. Segment ids (`ort_<n>`, from `segment`) advance only when a final has text.
pub(super) fn segment_loop_with_pass(
    stop: &AtomicBool,
    audio_rx: &std::sync::mpsc::Receiver<AudioMessage>,
    result_tx: &mpsc::Sender<TranscriptResult>,
    segment: u64,
    language: &str,
    cfg: SegmenterConfig,
    recognize: impl FnMut(&[f32], bool) -> Result<String, String>,
) -> Result<(), String> {
    let detector = eval_detector().unwrap_or_else(vad::create);
    log::info!("[ort_streaming] segmenting with the {} voice activity detector", detector.name());
    let started = Instant::now();
    run_segments(
        stop, audio_rx, result_tx, segment, language, recognize, detector, cfg,
        Box::new(move || started.elapsed().as_millis() as u64),
    )
}

#[allow(clippy::too_many_arguments)]
fn run_segments<'a>(
    stop: &AtomicBool,
    audio_rx: &std::sync::mpsc::Receiver<AudioMessage>,
    result_tx: &'a mpsc::Sender<TranscriptResult>,
    segment: u64,
    language: &str,
    recognize: impl FnMut(&[f32], bool) -> Result<String, String>,
    detector: Box<dyn Vad>,
    cfg: SegmenterConfig,
    clock: Box<dyn Fn() -> u64 + 'a>,
) -> Result<(), String> {
    let mut segmenter = Segmenter::new(detector, cfg, recognize, result_tx, language, segment, clock);
    let mut received = Instant::now();
    loop {
        // A stop request flushes only what is already buffered; queued audio is dropped.
        let message = if stop.load(Ordering::SeqCst) {
            Ok(AudioMessage::Stop)
        } else {
            audio_rx.recv_timeout(POLL)
        };
        match message {
            Ok(AudioMessage::Samples(audio)) => {
                received = Instant::now();
                segmenter.feed(&audio, epoch_ms())?;
            }
            Ok(AudioMessage::Sync) => {
                segmenter.flush(epoch_ms())?;
                let _ = result_tx.blocking_send(super::synced());
            }
            Ok(AudioMessage::Stop) | Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => {
                return segmenter.finish(epoch_ms());
            }
            Err(std::sync::mpsc::RecvTimeoutError::Timeout) => {
                if stop.load(Ordering::SeqCst) {
                    return segmenter.finish(epoch_ms());
                }
                if received.elapsed() >= IDLE_FLUSH {
                    segmenter.flush(epoch_ms())?;
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::stt::vad::AdaptiveEnergyVad;
    use std::cell::{Cell, RefCell};
    use std::rc::Rc;
    use std::sync::mpsc::{channel, Sender};
    use std::sync::Arc;

    /// A stand-in detector: a window is speech when it has any sample above 1 % of full scale.
    struct AmplitudeVad;
    impl Vad for AmplitudeVad {
        fn push_window(&mut self, window: &[f32]) -> bool { window.iter().any(|x| x.abs() > 0.01) }
        fn reset(&mut self) {}
        fn name(&self) -> &'static str { "amplitude" }
    }

    /// `ms` of a loud tone (counts as speech) as 16 kHz samples.
    fn speech(ms: usize) -> Vec<i16> { vec![1000; ms * 16] }
    fn silence(ms: usize) -> Vec<i16> { vec![0; ms * 16] }

    /// What a test recognizer saw and a fake wall clock it advances.
    #[derive(Default)]
    struct Probe {
        /// Buffer length (samples) of each decode.
        decodes: RefCell<Vec<usize>>,
        wall_ms: Cell<u64>,
        in_flight: Cell<bool>,
    }

    /// A segmenter on the amplitude VAD whose recognizer answers `d<n>` (the
    /// decode count) and takes `decode_ms` of fake wall time per decode.
    fn segmenter<'a>(
        probe: &'a Rc<Probe>, tx: &'a mpsc::Sender<TranscriptResult>, decode_ms: u64,
    ) -> Segmenter<'a, impl FnMut(&[f32], bool) -> Result<String, String> + 'a> {
        let for_clock = Rc::clone(probe);
        let for_recognize = Rc::clone(probe);
        Segmenter::new(
            Box::new(AmplitudeVad), SegmenterConfig::default(),
            move |samples: &[f32], _final: bool| {
                assert!(!for_recognize.in_flight.replace(true), "two decodes in flight");
                for_recognize.decodes.borrow_mut().push(samples.len());
                for_recognize.wall_ms.set(for_recognize.wall_ms.get() + decode_ms);
                for_recognize.in_flight.set(false);
                Ok(format!("d{}", for_recognize.decodes.borrow().len()))
            },
            tx, "en", 0, Box::new(move || for_clock.wall_ms.get()),
        )
    }

    /// Feeds `audio` in 100 ms messages.
    fn feed_all<R: FnMut(&[f32], bool) -> Result<String, String>>(s: &mut Segmenter<R>, audio: &[i16]) {
        for chunk in audio.chunks(1600) { s.feed(chunk, 1_000_000_000_000).unwrap(); }
    }

    fn drain(rx: &mut mpsc::Receiver<TranscriptResult>) -> Vec<TranscriptResult> {
        let mut results = Vec::new();
        while let Ok(result) = rx.try_recv() { results.push(result); }
        results
    }

    #[test]
    fn a_pause_ends_the_segment_within_a_second_of_the_speech_ending() {
        let probe = Rc::new(Probe::default());
        let (tx, mut rx) = mpsc::channel(64);
        let mut s = segmenter(&probe, &tx, 100);
        feed_all(&mut s, &speech(1000));
        assert!(drain(&mut rx).iter().all(|r| !r.is_final), "no final while talking");
        // 560 ms of silence: still inside the pause.
        feed_all(&mut s, &silence(560));
        assert!(drain(&mut rx).iter().all(|r| !r.is_final));
        // By 640 ms of silence (600 ms plus the 32 ms window) the final is out.
        feed_all(&mut s, &silence(80));
        let finals: Vec<_> = drain(&mut rx).into_iter().filter(|r| r.is_final).collect();
        assert_eq!(finals.len(), 1);
        assert_eq!(finals[0].segment_id.as_deref(), Some("ort_0"));
        // Speech, plus a 200 ms tail: the 600 ms of silence is not decoded.
        let duration = finals[0].duration_ms.unwrap();
        assert!((1200..=1250).contains(&duration), "decoded {duration} ms");
    }

    #[test]
    fn partials_follow_the_adaptive_interval() {
        // Fast decode: one partial per 600 ms of audio.
        let probe = Rc::new(Probe::default());
        let (tx, mut rx) = mpsc::channel(256);
        let mut s = segmenter(&probe, &tx, 50);
        feed_all(&mut s, &speech(10_000));
        let lengths = probe.decodes.borrow().clone();
        assert!((15..=18).contains(&lengths.len()), "{} decodes", lengths.len());
        assert!(lengths.windows(2).all(|w| w[1] - w[0] >= ms(600)), "{lengths:?}");
        let partials = drain(&mut rx);
        assert!(partials.iter().all(|r| !r.is_final && r.segment_id.as_deref() == Some("ort_0")));
        assert_eq!(partials.len(), lengths.len());

        // Slow decode (1.2 s): the gap grows to twice that.
        let probe = Rc::new(Probe::default());
        let (tx, _rx) = mpsc::channel(256);
        let mut s = segmenter(&probe, &tx, 1200);
        feed_all(&mut s, &speech(10_000));
        let lengths = probe.decodes.borrow().clone();
        assert!(lengths.len() >= 2);
        assert!(lengths.windows(2).all(|w| w[1] - w[0] >= ms(2400)), "{lengths:?}");
        assert!(lengths.len() <= 5, "{} decodes", lengths.len());
    }

    #[test]
    fn an_empty_first_decode_is_retried_after_150_ms_not_600() {
        let decodes = Rc::new(RefCell::new(Vec::<usize>::new()));
        let for_recognize = Rc::clone(&decodes);
        let (tx, mut rx) = mpsc::channel(64);
        let mut s = Segmenter::new(
            Box::new(AmplitudeVad), SegmenterConfig::default(),
            move |samples: &[f32], _final: bool| {
                let mut seen = for_recognize.borrow_mut();
                seen.push(samples.len());
                Ok(if seen.len() == 1 { String::new() } else { "hello".to_owned() })
            },
            &tx, "en", 0, Box::new(|| 0),
        );
        feed_all(&mut s, &speech(1500));
        let lengths = decodes.borrow().clone();
        assert!(lengths.len() >= 2, "{lengths:?}");
        let gap = lengths[1] - lengths[0];
        assert!(gap >= ms(150) && gap < ms(300), "retry gap {} ms", gap / 16);
        let partials = drain(&mut rx);
        assert!(!partials.is_empty() && partials[0].text == "hello");
        // Real text brings back the normal spacing.
        assert!(lengths.len() < 4 || lengths[3] - lengths[2] >= ms(600), "{lengths:?}");
    }

    #[test]
    fn the_first_partial_comes_after_300_ms_of_speech_not_before() {
        let probe = Rc::new(Probe::default());
        let (tx, mut rx) = mpsc::channel(64);
        let mut s = segmenter(&probe, &tx, 50);
        feed_all(&mut s, &speech(250));
        assert!(probe.decodes.borrow().is_empty(), "decoded after 250 ms of speech");
        feed_all(&mut s, &speech(150));
        let lengths = probe.decodes.borrow().clone();
        assert_eq!(lengths.len(), 1, "{lengths:?}");
        // The segment holds the pre-roll as well; the decode is of what has been heard, not more.
        assert!(lengths[0] < ms(300 + 300 + 100), "first decode of {} ms", lengths[0] / 16);
        assert_eq!(drain(&mut rx).len(), 1);
    }

    #[test]
    fn empty_retries_wait_for_twice_the_last_decode_when_that_is_longer() {
        // A 200 ms decode that finds nothing: the 150 ms retry is stretched to 400 ms (2 x decode).
        let decodes = Rc::new(RefCell::new(Vec::<usize>::new()));
        let wall = Rc::new(Cell::new(0u64));
        let (for_recognize, for_decode_clock, for_clock) = (Rc::clone(&decodes), Rc::clone(&wall), Rc::clone(&wall));
        let (tx, _rx) = mpsc::channel(64);
        let mut s = Segmenter::new(
            Box::new(AmplitudeVad), SegmenterConfig::default(),
            move |samples: &[f32], _final: bool| {
                for_recognize.borrow_mut().push(samples.len());
                for_decode_clock.set(for_decode_clock.get() + 200);
                Ok(String::new())
            },
            &tx, "en", 0, Box::new(move || for_clock.get()),
        );
        feed_all(&mut s, &speech(2000));
        let lengths = decodes.borrow().clone();
        assert!(lengths.len() >= 3, "{lengths:?}");
        assert!(lengths.windows(2).all(|w| w[1] - w[0] >= ms(400)), "{lengths:?}");
    }

    #[test]
    fn a_decode_is_never_started_while_another_runs() {
        // The recognizer asserts it is not re-entered; a very slow decode just makes partials rare.
        let probe = Rc::new(Probe::default());
        let (tx, mut rx) = mpsc::channel(256);
        let mut s = segmenter(&probe, &tx, 5_000);
        feed_all(&mut s, &speech(30_000));
        feed_all(&mut s, &silence(1_000));
        let lengths = probe.decodes.borrow().clone();
        // 10 s between decodes at best, never one queued per skipped interval.
        // Fast decoding would run about 40 of them in 30 s.
        assert!(lengths.len() <= 8, "{lengths:?}");
        assert!(drain(&mut rx).iter().any(|r| r.is_final));
    }

    #[test]
    fn no_partial_without_new_speech_and_the_final_reuses_the_last_decode() {
        let probe = Rc::new(Probe::default());
        let (tx, mut rx) = mpsc::channel(64);
        let mut s = segmenter(&probe, &tx, 50);
        // Partials at about 300 ms and 900 ms; the speech ends at 900 ms, so the second one is the last word.
        feed_all(&mut s, &speech(900));
        feed_all(&mut s, &silence(800));
        let results = drain(&mut rx);
        let decodes = probe.decodes.borrow().len();
        // Partials while talking and once just after; then nothing new was said.
        assert_eq!(decodes, results.len() - 1, "decodes {decodes}, results {}", results.len());
        let last_partial = results.iter().rev().find(|r| !r.is_final).unwrap();
        let final_result = results.last().unwrap();
        assert!(final_result.is_final);
        assert_eq!(final_result.text, last_partial.text, "the final reuses the last decode");
    }

    #[test]
    fn partials_stop_once_the_speaker_goes_quiet() {
        let probe = Rc::new(Probe::default());
        let (tx, _rx) = mpsc::channel(64);
        let mut s = segmenter(&probe, &tx, 50);
        feed_all(&mut s, &speech(1200));
        let before = probe.decodes.borrow().len();
        // 500 ms of silence: at most the one partial inside the first 200 ms.
        feed_all(&mut s, &silence(500));
        assert!(probe.decodes.borrow().len() <= before + 1);
    }

    #[test]
    fn a_partial_that_turns_out_empty_is_cleared_when_the_final_is_empty() {
        let (tx, mut rx) = mpsc::channel(64);
        let calls = Cell::new(0);
        let mut s = Segmenter::new(
            Box::new(AmplitudeVad), SegmenterConfig::default(),
            |_: &[f32], _final: bool| { calls.set(calls.get() + 1); Ok(if calls.get() == 1 { "um".to_owned() } else { String::new() }) },
            &tx, "en", 0, Box::new(|| 0),
        );
        feed_all(&mut s, &speech(600));
        feed_all(&mut s, &speech(500));
        feed_all(&mut s, &silence(900));
        let results = drain(&mut rx);
        assert_eq!(results.first().map(|r| r.text.as_str()), Some("um"));
        assert!(results.last().unwrap().is_interim_clear());
    }

    #[test]
    fn a_segment_never_grows_past_fifteen_seconds() {
        let probe = Rc::new(Probe::default());
        let (tx, mut rx) = mpsc::channel(256);
        let mut s = segmenter(&probe, &tx, 50);
        feed_all(&mut s, &speech(40_000));
        let finals: Vec<_> = drain(&mut rx).into_iter().filter(|r| r.is_final).collect();
        assert_eq!(finals.len(), 2, "two hard cuts in 40 s");
        assert!(finals.iter().all(|r| (15_000..=15_040).contains(&r.duration_ms.unwrap())), "{finals:?}");
        let ids: Vec<_> = finals.iter().map(|r| r.segment_id.clone().unwrap()).collect();
        assert_eq!(ids, ["ort_0", "ort_1"]);
    }

    #[test]
    fn silence_is_not_decoded() {
        let probe = Rc::new(Probe::default());
        let (tx, mut rx) = mpsc::channel(64);
        let mut s = segmenter(&probe, &tx, 50);
        feed_all(&mut s, &silence(10_000));
        assert!(probe.decodes.borrow().is_empty());
        // Two utterances with 5 s of silence between: each decode is the speech plus its pre-roll/tail, no silence.
        feed_all(&mut s, &speech(1000));
        feed_all(&mut s, &silence(5_000));
        feed_all(&mut s, &speech(1000));
        feed_all(&mut s, &silence(2_000));
        let finals: Vec<_> = drain(&mut rx).into_iter().filter(|r| r.is_final).collect();
        assert_eq!(finals.len(), 2);
        assert!(probe.decodes.borrow().iter().all(|&len| len <= ms(1000 + 300 + 200 + 64)), "{:?}", probe.decodes.borrow());
    }

    #[test]
    fn a_blip_shorter_than_the_minimum_speech_is_dropped() {
        let probe = Rc::new(Probe::default());
        let (tx, mut rx) = mpsc::channel(64);
        let mut s = segmenter(&probe, &tx, 50);
        feed_all(&mut s, &speech(100));
        feed_all(&mut s, &silence(2_000));
        s.finish(0).unwrap();
        assert!(probe.decodes.borrow().is_empty());
        assert!(drain(&mut rx).is_empty());
    }

    #[test]
    fn a_short_word_finishes_after_the_pause_not_a_second() {
        let probe = Rc::new(Probe::default());
        let (tx, mut rx) = mpsc::channel(64);
        let mut s = segmenter(&probe, &tx, 50);
        feed_all(&mut s, &silence(500));
        feed_all(&mut s, &speech(300));
        feed_all(&mut s, &silence(640));
        let finals: Vec<_> = drain(&mut rx).into_iter().filter(|r| r.is_final).collect();
        assert_eq!(finals.len(), 1);
    }

    #[test]
    fn a_stop_decodes_what_is_buffered_including_a_partial_window() {
        let probe = Rc::new(Probe::default());
        let (tx, mut rx) = mpsc::channel(64);
        let mut s = segmenter(&probe, &tx, 50);
        feed_all(&mut s, &speech(500));
        s.finish(0).unwrap();
        assert_eq!(*probe.decodes.borrow().last().unwrap(), 8_000);
        assert!(drain(&mut rx).iter().any(|r| r.is_final));
    }

    /// 181 whole VAD windows (5.79 s) of speech: with the default timing the tenth partial falls on
    /// the very last window, so the final finds nothing new said since the last decode.
    fn speech_ending_on_a_partial() -> Vec<i16> { vec![1000; 181 * WINDOW] }

    /// 5.8 s of speech then a pause, decoded by a recognizer that writes one word for every partial
    /// and a sentence for a final decode. Returns what the recognizer saw `(final_pass flags)` and
    /// the final line.
    fn collapsed_partial_run(redecode: bool) -> (Vec<bool>, String) {
        let seen = RefCell::new(Vec::new());
        let (tx, mut rx) = mpsc::channel(64);
        let cfg = SegmenterConfig { redecode_collapsed_partial: redecode, ..SegmenterConfig::default() };
        let mut s = Segmenter::new(
            Box::new(AmplitudeVad), cfg,
            |_: &[f32], final_pass: bool| {
                seen.borrow_mut().push(final_pass);
                Ok(if final_pass { "one two three four five six seven eight".to_owned() } else { "um".to_owned() })
            },
            &tx, "en", 0, Box::new(|| 0),
        );
        feed_all(&mut s, &speech_ending_on_a_partial());
        feed_all(&mut s, &silence(800));
        let results = drain(&mut rx);
        let text = results.iter().find(|r| r.is_final).map(|r| r.text.clone()).unwrap_or_default();
        drop(s);
        (seen.into_inner(), text)
    }

    #[test]
    fn a_collapsed_partial_is_not_reused_as_the_final_when_the_config_says_so() {
        let (seen, text) = collapsed_partial_run(true);
        assert_eq!(seen.iter().filter(|&&f| f).count(), 1, "one final decode: {seen:?}");
        assert!(seen.iter().filter(|&&f| !f).count() >= 2, "partials ran as partials: {seen:?}");
        assert!(*seen.last().unwrap(), "the final decode comes last");
        assert_eq!(text, "one two three four five six seven eight");
    }

    #[test]
    fn a_collapsed_partial_is_reused_as_the_final_by_default() {
        let (seen, text) = collapsed_partial_run(false);
        assert!(seen.iter().all(|&f| !f), "only partials ran: {seen:?}");
        assert_eq!(text, "um");
    }

    #[test]
    fn a_redecoded_final_never_writes_fewer_words_than_the_partial_it_replaces() {
        let (tx, mut rx) = mpsc::channel(64);
        let cfg = SegmenterConfig { redecode_collapsed_partial: true, ..SegmenterConfig::default() };
        let mut s = Segmenter::new(
            Box::new(AmplitudeVad), cfg,
            |_: &[f32], final_pass: bool| if final_pass { Ok(String::new()) } else { Ok("one two".to_owned()) },
            &tx, "en", 0, Box::new(|| 0),
        );
        feed_all(&mut s, &speech_ending_on_a_partial());
        feed_all(&mut s, &silence(800));
        let results = drain(&mut rx);
        assert_eq!(results.iter().find(|r| r.is_final).map(|r| r.text.as_str()), Some("one two"));
    }

    #[test]
    fn a_short_or_wordy_partial_is_always_reused() {
        assert!(!looks_collapsed("", 16_000 * 3), "under 4 s is never a collapse");
        assert!(looks_collapsed("um", 16_000 * 5));
        assert!(!looks_collapsed("one two three four", 16_000 * 5), "0.8 words a second is speech");
    }

    #[test]
    fn a_decode_error_in_a_partial_is_skipped_but_in_a_final_is_reported() {
        let (tx, mut rx) = mpsc::channel(64);
        let mut s = Segmenter::new(
            Box::new(AmplitudeVad), SegmenterConfig::default(),
            |_: &[f32], _final: bool| Err("boom".to_owned()), &tx, "en", 0, Box::new(|| 0),
        );
        feed_all(&mut s, &speech(1000));
        assert!(drain(&mut rx).is_empty());
        assert_eq!(s.feed(&silence(800), 0).unwrap_err(), "boom");
    }

    /// Queued messages through the whole loop with the amplitude detector.
    fn run_queued(messages: Vec<AudioMessage>, texts: &[&str], start: u64, language: &str) -> (Vec<usize>, Vec<TranscriptResult>) {
        let (tx, rx) = channel();
        for message in messages { tx.send(message).unwrap(); }
        drop(tx);
        let (result_tx, mut result_rx) = mpsc::channel(64);
        let mut lengths = Vec::new();
        let mut texts = texts.iter();
        run_segments(
            &AtomicBool::new(false), &rx, &result_tx, start, language,
            |segment, _final| {
                lengths.push(segment.len());
                Ok(texts.next().copied().unwrap_or("t").to_owned())
            },
            Box::new(AmplitudeVad), SegmenterConfig::default(), Box::new(|| 0),
        ).unwrap();
        drop(result_tx);
        let mut results = Vec::new();
        while let Ok(result) = result_rx.try_recv() { results.push(result); }
        (lengths, results)
    }

    #[test]
    fn a_sync_is_answered_after_every_line_of_the_audio_before_it() {
        // Two lines in one stretch, the second still open when the mark arrives.
        let messages = vec![
            AudioMessage::Samples([speech(1000), silence(800), speech(1000)].concat()),
            AudioMessage::Sync,
            AudioMessage::Samples(speech(1000)),
            AudioMessage::Sync,
        ];
        let (_, results) = run_queued(messages, &[], 0, "en");
        let got: Vec<&str> = results.iter().filter(|r| r.is_final || r.segment_id.as_deref() == Some("synced")).map(|r| if r.is_final { "line" } else { "synced" }).collect();
        assert_eq!(got, ["line", "line", "synced", "line", "synced"]);
    }

    #[test]
    fn auto_detect_never_tags_a_line_with_the_word_auto() {
        let (_, results) = run_queued(vec![AudioMessage::Samples([speech(1000), silence(800)].concat())], &[], 0, "auto");
        assert!(!results.is_empty());
        assert!(results.iter().all(|r| r.language.is_none()));
    }

    #[test]
    fn a_closed_audio_channel_decodes_what_is_buffered() {
        let (lengths, results) = run_queued(vec![AudioMessage::Samples(speech(500))], &[], 0, "en");
        assert_eq!(lengths.last(), Some(&8_000));
        assert!(results.last().unwrap().is_final);
    }

    #[test]
    fn the_stop_flag_drops_queued_audio() {
        let (tx, rx) = channel();
        tx.send(AudioMessage::Samples(speech(500))).unwrap();
        let (result_tx, _result_rx) = mpsc::channel(4);
        let mut calls = 0;
        run_segments(
            &AtomicBool::new(true), &rx, &result_tx, 0, "en", |_, _| { calls += 1; Ok("t".into()) },
            Box::new(AmplitudeVad), SegmenterConfig::default(), Box::new(|| 0),
        ).unwrap();
        assert_eq!(calls, 0);
    }

    #[test]
    fn segment_ids_advance_only_when_there_is_text() {
        // The recognizer answers by loudness: the first segment decodes to nothing.
        let probe = Rc::new(Probe::default());
        let (tx, mut rx) = mpsc::channel(64);
        let mut s = Segmenter::new(
            Box::new(AmplitudeVad), SegmenterConfig::default(),
            |samples: &[f32], _final: bool| {
                let peak = samples.iter().fold(0.0f32, |a, &b| a.max(b.abs()));
                Ok(if peak < 0.04 { "" } else if peak < 0.08 { "one" } else { "two" }.to_owned())
            },
            &tx, "en", 5, Box::new({ let probe = Rc::clone(&probe); move || probe.wall_ms.get() }),
        );
        for level in [1000i16, 2000, 3000] {
            feed_all(&mut s, &vec![level; 16_000]);
            feed_all(&mut s, &silence(800));
        }
        let results = drain(&mut rx);
        let finals: Vec<_> = results.iter().filter(|r| r.is_final).collect();
        let ids: Vec<_> = finals.iter().map(|r| r.segment_id.clone().unwrap()).collect();
        assert_eq!(ids, ["ort_5", "ort_6"]);
        let texts: Vec<_> = finals.iter().map(|r| r.text.as_str()).collect();
        assert_eq!(texts, ["one", "two"]);
        assert!(finals.iter().all(|r| r.language.as_deref() == Some("en")));
    }

    #[test]
    fn buffered_audio_is_decoded_after_800_ms_without_more_audio() {
        let (tx, rx): (Sender<AudioMessage>, _) = channel();
        let (result_tx, mut result_rx) = mpsc::channel(8);
        let stop = Arc::new(AtomicBool::new(false));
        let worker = {
            let stop = Arc::clone(&stop);
            std::thread::spawn(move || {
                let mut lengths = Vec::new();
                run_segments(
                    &stop, &rx, &result_tx, 0, "en",
                    |segment, _final| { lengths.push(segment.len()); Ok("idle".into()) },
                    Box::new(AmplitudeVad), SegmenterConfig::default(), Box::new(|| 0),
                ).unwrap();
                lengths
            })
        };
        let sent = Instant::now();
        tx.send(AudioMessage::Samples(speech(300))).unwrap();
        // The sender stays open, so only the idle timer can flush this.
        let deadline = Instant::now() + Duration::from_secs(5);
        let result = loop {
            match result_rx.try_recv() {
                Ok(result) if result.is_final => break result,
                Ok(_) => {}
                Err(_) if Instant::now() < deadline => std::thread::sleep(Duration::from_millis(20)),
                Err(_) => {
                    let _ = tx.send(AudioMessage::Stop);
                    panic!("the idle flush sent nothing within 5 s");
                }
            }
        };
        assert!(sent.elapsed() >= Duration::from_millis(700), "flushed after {:?}", sent.elapsed());
        assert_eq!(result.text, "idle");
        tx.send(AudioMessage::Stop).unwrap();
        assert!(!worker.join().unwrap().is_empty());
    }

    /// Deterministic noise of the given RMS (linear, full scale 1.0), as i16.
    fn noise(ms: usize, rms: f32, seed: &mut u32) -> Vec<i16> {
        let amplitude = rms * 3.0f32.sqrt();
        (0..ms * 16)
            .map(|_| {
                *seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
                (((*seed >> 8) as f32 / (1u32 << 24) as f32 * 2.0 - 1.0) * amplitude * 32768.0) as i16
            })
            .collect()
    }

    #[test]
    fn pauses_register_over_a_minus_45_dbfs_noise_floor() {
        // Regression: the old fixed threshold (mean power 1e-6) called this hiss
        // speech, so the segment ran to the cap and text came 20 s late.
        let hiss = 10f32.powf(-45.0 / 20.0);
        let voice = 10f32.powf(-20.0 / 20.0);
        let mut seed = 1;
        let mut audio = noise(2_000, hiss, &mut seed);
        audio.extend(noise(3_000, voice, &mut seed));
        audio.extend(noise(2_000, hiss, &mut seed));
        audio.extend(noise(3_000, voice, &mut seed));
        audio.extend(noise(2_000, hiss, &mut seed));
        let (lengths, results) = run_queued_with(audio, Box::new(AdaptiveEnergyVad::new()));
        let finals: Vec<_> = results.iter().filter(|r| r.is_final).collect();
        assert_eq!(finals.len(), 2, "two utterances, two finals");
        assert!(lengths.iter().all(|&len| len <= ms(3_000 + 300 + 200 + 400)), "{lengths:?}");
    }

    fn run_queued_with(audio: Vec<i16>, vad: Box<dyn Vad>) -> (Vec<usize>, Vec<TranscriptResult>) {
        let (tx, rx) = channel();
        for chunk in audio.chunks(1600) { tx.send(AudioMessage::Samples(chunk.to_vec())).unwrap(); }
        drop(tx);
        let (result_tx, mut result_rx) = mpsc::channel(256);
        let mut lengths = Vec::new();
        run_segments(
            &AtomicBool::new(false), &rx, &result_tx, 0, "en",
            |segment, _final| { lengths.push(segment.len()); Ok("t".into()) },
            vad, SegmenterConfig::default(), Box::new(|| 0),
        ).unwrap();
        drop(result_tx);
        let mut results = Vec::new();
        while let Ok(result) = result_rx.try_recv() { results.push(result); }
        (lengths, results)
    }

    /// Measures segmentation on a real 16 kHz mono recording (first
    /// `NEXQ_TEST_SECONDS`, default 120) with the real detector and a fake
    /// recognizer, against the old fixed 1e-6 energy rule:
    ///
    /// `NEXQ_TEST_WAV=<wav> cargo test --lib segments_a_real_recording -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn segments_a_real_recording() {
        let wav = std::env::var("NEXQ_TEST_WAV").expect("set NEXQ_TEST_WAV");
        let seconds: usize = std::env::var("NEXQ_TEST_SECONDS").ok().and_then(|s| s.parse().ok()).unwrap_or(120);
        let samples: Vec<i16> = hound::WavReader::open(&wav).expect("wav").into_samples::<i16>().take(seconds * 16_000).map(|s| s.expect("sample")).collect();

        // The old rule: 0.8 s of chunks under 1e-6 mean power end a segment (after 1 s), 20 s cap.
        let (mut old_lengths, mut run, mut silence_run) = (Vec::new(), 0usize, 0usize);
        let mut loud = 0usize;
        for chunk in samples.chunks(160) {
            let energy = chunk.iter().map(|&x| (x as f64 / 32768.0).powi(2)).sum::<f64>() / chunk.len() as f64;
            if energy >= 1e-6 { silence_run = 0; loud += 1 } else { silence_run += chunk.len() }
            run += chunk.len();
            if (silence_run >= 12_800 && run >= 16_000) || run >= 320_000 { old_lengths.push(run); run = 0; silence_run = 0; }
        }
        let old_ms: Vec<usize> = old_lengths.iter().map(|l| l / 16).collect();
        println!("old rule: {:.0}% of 10 ms chunks above 1e-6, {} segments, longest {} ms", loud as f64 * 100.0 / (samples.len() / 160) as f64, old_ms.len(), old_ms.iter().max().unwrap_or(&0));

        crate::ort_runtime::ensure_loaded().expect("ONNX Runtime");
        let detector = vad::create();
        println!("detector: {}", detector.name());
        let (tx, mut rx) = mpsc::channel(4096);
        let mut s = Segmenter::new(detector, SegmenterConfig::default(), |a: &[f32], _final: bool| Ok(format!("{} ms", a.len() / 16)), &tx, "en", 0, Box::new(|| 0));
        for chunk in samples.chunks(1600) { s.feed(chunk, 1_000_000_000_000).unwrap(); }
        s.finish(0).unwrap();
        let results = drain(&mut rx);
        let finals: Vec<u64> = results.iter().filter(|r| r.is_final).map(|r| r.duration_ms.unwrap()).collect();
        println!("new: {} finals, {} partials, longest final {} ms, mean {} ms", finals.len(), results.len() - finals.len(), finals.iter().max().unwrap_or(&0), finals.iter().sum::<u64>() / finals.len().max(1) as u64);
        println!("first finals (ms): {:?}", &finals[..finals.len().min(20)]);
    }

    #[test]
    fn sentencepiece_preserves_case_spaces_and_unicode() {
        let vocab = HashMap::from([(0, "<unk>".into()), (1, "▁Hello".into()), (2, ",".into()), (3, "▁café".into()), (4, "!".into()), (5, "<blk>".into())]);
        assert_eq!(decode_tokens(&[1, 2, 3, 4], &vocab), "Hello, café!");
    }

    #[test]
    fn argmax_picks_the_largest_value_index() {
        assert_eq!(argmax(&[0.5, 2.0, 1.0]), 1);
        assert_eq!(argmax(&[]), 0);
    }
}
