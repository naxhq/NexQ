//! From a stream of audio to labelled utterances: voice activity detection
//! cuts it into utterances, the speaker model gives each one an embedding, and
//! the clusterer names the speaker. Pure and synchronous, so the live worker,
//! the post-meeting pass and the evaluation all run the same code.

use std::collections::VecDeque;

use super::cluster::{Evidence, OnlineClusterer, OnlineConfig};
use crate::stt::vad::{Vad, SAMPLE_RATE, WINDOW};

/// Silence that ends an utterance (about 0.35 s).
pub const GAP_WINDOWS: usize = 11;
/// Longest utterance before it is cut and a new one starts (speaker changes
/// inside long speech get a chance to show).
pub const MAX_UTTERANCE_SAMPLES: usize = 3 * SAMPLE_RATE;

/// How speech is cut into utterances.
#[derive(Debug, Clone, Copy)]
pub struct SegmenterConfig {
    pub gap_windows: usize,
    pub max_samples: usize,
}

impl Default for SegmenterConfig {
    fn default() -> Self {
        Self { gap_windows: GAP_WINDOWS, max_samples: MAX_UTTERANCE_SAMPLES }
    }
}
/// Speech shorter than this (0.25 s) is a click or a breath, not an utterance.
const MIN_UTTERANCE_SAMPLES: usize = SAMPLE_RATE / 4;
/// Utterances shorter than this (0.6 s) are not embedded at all.
pub const MIN_EMBED_SAMPLES: usize = SAMPLE_RATE * 6 / 10;

/// One stretch of speech cut from the stream.
#[derive(Debug, Clone)]
pub struct Utterance {
    /// Sample index of its first sample in the stream.
    pub start_sample: usize,
    pub audio: Vec<f32>,
}

impl Utterance {
    pub fn end_sample(&self) -> usize {
        self.start_sample + self.audio.len()
    }
}

/// Cuts a 16 kHz mono stream into utterances with a [`Vad`].
pub struct UtteranceSegmenter {
    config: SegmenterConfig,
    vad: Box<dyn Vad>,
    carry: Vec<f32>,
    /// Stream index of the first sample in `carry`.
    carry_start: usize,
    current: Option<(usize, Vec<f32>)>,
    silent_windows: usize,
    /// Stream index up to which the stream has been judged.
    judged_to: usize,
}

impl UtteranceSegmenter {
    pub fn new(vad: Box<dyn Vad>) -> Self {
        Self::with_config(vad, SegmenterConfig::default())
    }

    pub fn with_config(vad: Box<dyn Vad>, config: SegmenterConfig) -> Self {
        Self { config, vad, carry: Vec::with_capacity(WINDOW), carry_start: 0, current: None, silent_windows: 0, judged_to: 0 }
    }

    /// Stream index before which every sample is part of a finished utterance
    /// or silence (the start of the utterance in progress, else all judged audio).
    pub fn settled_to(&self) -> usize {
        self.current.as_ref().map_or(self.judged_to, |(start, _)| *start)
    }

    /// Feeds samples in order; returns the utterances that ended.
    pub fn push(&mut self, samples: &[f32]) -> Vec<Utterance> {
        let mut done = Vec::new();
        for &sample in samples {
            self.carry.push(sample);
            if self.carry.len() < WINDOW {
                continue;
            }
            let window_start = self.carry_start;
            let speech = self.vad.push_window(&self.carry);
            self.judged_to = window_start + WINDOW;
            self.on_window(window_start, speech, &mut done);
            self.carry_start += WINDOW;
            // The window is consumed by `on_window`; start the next one.
            self.carry.clear();
        }
        done
    }

    fn on_window(&mut self, window_start: usize, speech: bool, done: &mut Vec<Utterance>) {
        match (&mut self.current, speech) {
            (None, false) => {}
            (None, true) => {
                self.current = Some((window_start, self.carry.clone()));
                self.silent_windows = 0;
            }
            (Some((_, audio)), speech) => {
                audio.extend_from_slice(&self.carry);
                if speech {
                    self.silent_windows = 0;
                } else {
                    self.silent_windows += 1;
                }
                if self.silent_windows >= self.config.gap_windows {
                    self.finish(true, done);
                } else if audio.len() >= self.config.max_samples {
                    self.finish(false, done);
                }
            }
        }
    }

    /// Ends the utterance in progress (trailing silence trimmed when `trim`).
    fn finish(&mut self, trim: bool, done: &mut Vec<Utterance>) {
        if let Some((start, mut audio)) = self.current.take() {
            if trim {
                // Keep one window of the silence: the tail of the last word.
                let drop = self.silent_windows.saturating_sub(1) * WINDOW;
                audio.truncate(audio.len().saturating_sub(drop));
            }
            self.silent_windows = 0;
            if audio.len() >= MIN_UTTERANCE_SAMPLES {
                done.push(Utterance { start_sample: start, audio });
            }
        }
    }

    /// Ends the stream: the utterance in progress is returned.
    pub fn flush(&mut self) -> Option<Utterance> {
        let mut done = Vec::new();
        self.finish(true, &mut done);
        done.pop()
    }
}

/// The speaker model as the pipeline sees it (a fake in tests).
pub trait Embed: Send {
    fn embed(&mut self, audio: &[f32]) -> Result<Vec<f32>, String>;
}

impl Embed for super::embedder::SpeakerEmbedder {
    fn embed(&mut self, audio: &[f32]) -> Result<Vec<f32>, String> {
        super::embedder::SpeakerEmbedder::embed(self, audio)
    }
}

/// An utterance with its place in time and its speaker.
#[derive(Debug, Clone)]
pub struct LabelledUtterance {
    pub start_ms: u64,
    pub end_ms: u64,
    /// Cluster index, or None when the clip was too short to say.
    pub speaker: Option<usize>,
    /// The speaker was first heard in this utterance.
    pub new_speaker: bool,
    pub embedding: Option<Vec<f32>>,
    pub seconds: f32,
}

/// Maps stream sample indices to wall-clock milliseconds. The stream can have
/// gaps (system audio sends nothing while it is silent), so each chunk's end
/// time anchors the samples it carried.
#[derive(Debug, Default)]
pub struct StreamClock {
    anchors: VecDeque<(usize, u64)>,
}

impl StreamClock {
    /// Records that the stream now holds `end_sample` samples and the last of
    /// them was captured at `end_ms`.
    pub fn note(&mut self, end_sample: usize, end_ms: u64) {
        self.anchors.push_back((end_sample, end_ms));
    }

    /// Milliseconds of `sample`, from the first chunk that contained it.
    pub fn ms_of(&self, sample: usize) -> u64 {
        let anchor = self.anchors.iter().find(|(end, _)| *end >= sample).or_else(|| self.anchors.back());
        match anchor {
            Some(&(end, end_ms)) => {
                let back_ms = (end as i64 - sample as i64) * 1000 / SAMPLE_RATE as i64;
                (end_ms as i64 - back_ms).max(0) as u64
            }
            None => 0,
        }
    }

    /// Forgets anchors that only describe samples before `sample`.
    pub fn forget_before(&mut self, sample: usize) {
        while self.anchors.len() > 1 && self.anchors.front().is_some_and(|(end, _)| *end < sample) {
            self.anchors.pop_front();
        }
    }
}

/// Test-only switch for the streaming evaluation: place a start the way it was before the gap fix (read at the
/// first window's own start), to measure what the fix changes.
#[cfg(test)]
pub(crate) static OLD_GAP_PLACEMENT: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// Segmenter + embedder + online clusterer.
pub struct Diarizer {
    segmenter: UtteranceSegmenter,
    embedder: Box<dyn Embed>,
    clusterer: OnlineClusterer,
    clock: StreamClock,
    pushed: usize,
    /// Failed embeddings so far (logged by the owner once).
    pub embed_errors: usize,
}

impl Diarizer {
    pub fn new(vad: Box<dyn Vad>, embedder: Box<dyn Embed>, config: OnlineConfig) -> Self {
        Self {
            segmenter: UtteranceSegmenter::new(vad),
            embedder,
            clusterer: OnlineClusterer::new(config),
            clock: StreamClock::default(),
            pushed: 0,
            embed_errors: 0,
        }
    }

    pub fn speaker_count(&self) -> usize {
        self.clusterer.speaker_count()
    }

    /// Milliseconds up to which every utterance has been labelled.
    pub fn settled_ms(&self) -> u64 {
        self.clock.ms_of(self.segmenter.settled_to())
    }

    /// Feeds a chunk whose last sample was captured at `end_ms`; returns the
    /// utterances that ended in it, labelled.
    pub fn push(&mut self, samples: &[f32], end_ms: u64) -> Vec<LabelledUtterance> {
        self.pushed += samples.len();
        self.clock.note(self.pushed, end_ms);
        let utterances = self.segmenter.push(samples);
        let labelled: Vec<_> = utterances.into_iter().map(|u| self.label(u)).collect();
        self.clock.forget_before(self.segmenter.settled_to());
        labelled
    }

    /// Ends the stream.
    pub fn flush(&mut self) -> Vec<LabelledUtterance> {
        match self.segmenter.flush() {
            Some(u) => vec![self.label(u)],
            None => Vec::new(),
        }
    }

    /// Wall-clock milliseconds at which an utterance starting at stream index `start_sample` began.
    fn start_ms_of(&self, start_sample: usize) -> u64 {
        #[cfg(test)]
        if OLD_GAP_PLACEMENT.load(std::sync::atomic::Ordering::Relaxed) {
            return self.clock.ms_of(start_sample);
        }
        let window_ms = (WINDOW * 1000 / SAMPLE_RATE) as u64;
        self.clock.ms_of(start_sample + WINDOW).saturating_sub(window_ms)
    }

    fn label(&mut self, utterance: Utterance) -> LabelledUtterance {
        let seconds = utterance.audio.len() as f32 / SAMPLE_RATE as f32;
        // The end follows from the length: samples after a gap in the stream carry a later clock. The start is
        // read at the end of the first window: that window can begin before a gap (system audio sends nothing
        // while it is silent) and would put the whole utterance on the old side of it.
        let start_ms = self.start_ms_of(utterance.start_sample);
        let end_ms = start_ms + (seconds * 1000.0) as u64;
        let mut result = LabelledUtterance { start_ms, end_ms, speaker: None, new_speaker: false, embedding: None, seconds };
        if utterance.audio.len() < MIN_EMBED_SAMPLES {
            return result;
        }
        match self.embedder.embed(&utterance.audio) {
            Ok(embedding) => {
                let before = self.clusterer.speaker_count();
                result.speaker = self.clusterer.assign(&embedding, Evidence { seconds });
                result.new_speaker = self.clusterer.speaker_count() > before;
                result.embedding = Some(embedding);
            }
            Err(error) => {
                self.embed_errors += 1;
                log::debug!("speaker embedding failed: {error}");
            }
        }
        result
    }
}

/// Runs a whole recording through segmentation and embedding (no clustering):
/// the post-meeting pass and the evaluation cluster the result themselves.
/// `cancelled` is polled between chunks.
pub fn embed_recording(
    audio: &[f32],
    vad: Box<dyn Vad>,
    config: SegmenterConfig,
    embedder: &mut dyn Embed,
    cancelled: &dyn Fn() -> bool,
) -> Vec<LabelledUtterance> {
    embed_recording_progress(audio, vad, config, embedder, cancelled, &|_| {})
}

/// [`embed_recording`] that also reports how far through the audio it is (0.0 to 1.0).
pub fn embed_recording_progress(
    audio: &[f32],
    vad: Box<dyn Vad>,
    config: SegmenterConfig,
    embedder: &mut dyn Embed,
    cancelled: &dyn Fn() -> bool,
    progress: &dyn Fn(f32),
) -> Vec<LabelledUtterance> {
    let mut segmenter = UtteranceSegmenter::with_config(vad, config);
    let mut out = Vec::new();
    let emit = |u: Utterance, out: &mut Vec<LabelledUtterance>, embedder: &mut dyn Embed| {
        let seconds = u.audio.len() as f32 / SAMPLE_RATE as f32;
        let embedding = if u.audio.len() >= MIN_EMBED_SAMPLES { embedder.embed(&u.audio).ok() } else { None };
        out.push(LabelledUtterance {
            start_ms: u.start_sample as u64 * 1000 / SAMPLE_RATE as u64,
            end_ms: u.end_sample() as u64 * 1000 / SAMPLE_RATE as u64,
            speaker: None,
            new_speaker: false,
            embedding,
            seconds,
        });
    };
    let mut done = 0usize;
    for chunk in audio.chunks(SAMPLE_RATE) {
        if cancelled() {
            return out;
        }
        for u in segmenter.push(chunk) {
            emit(u, &mut out, embedder);
        }
        done += chunk.len();
        progress(done as f32 / audio.len().max(1) as f32);
    }
    if let Some(u) = segmenter.flush() {
        emit(u, &mut out, embedder);
    }
    progress(1.0);
    out
}

#[cfg(test)]
pub(crate) mod test_support {
    use super::*;

    /// Speech is anything loud enough.
    pub struct LevelVad;

    impl Vad for LevelVad {
        fn push_window(&mut self, window: &[f32]) -> bool {
            window.iter().map(|x| x * x).sum::<f32>() / window.len() as f32 > 1e-4
        }
        fn reset(&mut self) {}
        fn name(&self) -> &'static str {
            "level"
        }
    }

    /// A "speaker" is a tone frequency; the embedding is the unit vector at
    /// the angle that frequency maps to.
    pub struct ToneEmbedder;

    impl Embed for ToneEmbedder {
        fn embed(&mut self, audio: &[f32]) -> Result<Vec<f32>, String> {
            // Zero crossings give the frequency.
            let crossings = audio.windows(2).filter(|w| (w[0] < 0.0) != (w[1] < 0.0)).count();
            let hz = crossings as f32 * SAMPLE_RATE as f32 / (2.0 * audio.len() as f32);
            let angle = (hz / 100.0).round() * 40.0;
            let a = angle.to_radians();
            Ok(vec![a.cos(), a.sin(), 0.0, 0.0])
        }
    }

    pub fn tone(hz: f32, seconds: f32) -> Vec<f32> {
        (0..(seconds * SAMPLE_RATE as f32) as usize)
            .map(|i| 0.3 * (2.0 * std::f32::consts::PI * hz * i as f32 / SAMPLE_RATE as f32).sin())
            .collect()
    }

    pub fn silence(seconds: f32) -> Vec<f32> {
        vec![0.0; (seconds * SAMPLE_RATE as f32) as usize]
    }
}

#[cfg(test)]
mod tests {
    use super::test_support::*;
    use super::*;

    fn run(parts: &[Vec<f32>]) -> Vec<LabelledUtterance> {
        let mut d = Diarizer::new(Box::new(LevelVad), Box::new(ToneEmbedder), OnlineConfig::default());
        let mut out = Vec::new();
        let mut t = 1_000_000u64;
        for part in parts {
            for chunk in part.chunks(1600) {
                t += (chunk.len() * 1000 / SAMPLE_RATE) as u64;
                out.extend(d.push(chunk, t));
            }
        }
        out.extend(d.flush());
        out
    }

    #[test]
    fn two_voices_with_a_pause_between_become_two_speakers() {
        let utts = run(&[silence(0.5), tone(200.0, 2.0), silence(0.8), tone(500.0, 2.0), silence(0.8), tone(200.0, 2.0), silence(0.8)]);
        let speakers: Vec<_> = utts.iter().map(|u| u.speaker).collect();
        assert_eq!(speakers, vec![Some(0), Some(1), Some(0)]);
        assert!(utts[1].new_speaker && !utts[2].new_speaker);
    }

    #[test]
    fn utterance_times_follow_the_chunk_clock() {
        let utts = run(&[silence(1.0), tone(200.0, 2.0), silence(1.0)]);
        assert_eq!(utts.len(), 1);
        // Stream time 1.0 s..3.0 s; sample 0 was captured at 1_000_000 ms.
        let offset = 1_000_000;
        assert!((utts[0].start_ms as i64 - (offset + 1000) as i64).abs() < 80, "start {}", utts[0].start_ms);
        assert!((utts[0].end_ms as i64 - (offset + 3000) as i64).abs() < 150, "end {}", utts[0].end_ms);
    }

    #[test]
    fn a_gap_in_the_stream_does_not_shift_earlier_speech() {
        let mut d = Diarizer::new(Box::new(LevelVad), Box::new(ToneEmbedder), OnlineConfig::default());
        let speech = tone(200.0, 2.0);
        let mut t = 5_000u64;
        let mut out = Vec::new();
        for chunk in speech.chunks(1600) {
            t += 100;
            out.extend(d.push(chunk, t));
        }
        // Nothing is sent for a minute, then silence resumes.
        t += 60_000;
        out.extend(d.push(&silence(1.0), t));
        assert_eq!(out.len(), 1);
        assert!(out[0].start_ms < 5_300 && out[0].end_ms < 7_500, "{:?}", (out[0].start_ms, out[0].end_ms));
    }

    #[test]
    fn speech_that_starts_right_after_a_gap_is_placed_after_it() {
        // The window the speech starts in began before the gap (3 s of silence is not a whole number of windows):
        // reading the start there put the whole utterance 8 s early.
        let mut d = Diarizer::new(Box::new(LevelVad), Box::new(ToneEmbedder), OnlineConfig::default());
        let mut t = 1_000_000u64;
        let mut out = Vec::new();
        for chunk in silence(3.0).chunks(1600) {
            t += 100;
            out.extend(d.push(chunk, t));
        }
        t += 8_000; // nothing is captured for 8 s
        let speech_starts = t;
        for chunk in tone(200.0, 2.0).chunks(1600) {
            t += 100;
            out.extend(d.push(chunk, t));
        }
        for chunk in silence(1.0).chunks(1600) {
            t += 100;
            out.extend(d.push(chunk, t));
        }
        assert_eq!(out.len(), 1);
        assert!((out[0].start_ms as i64 - speech_starts as i64).abs() < 80, "start {} expected about {speech_starts}", out[0].start_ms);
        assert!((out[0].end_ms as i64 - (speech_starts + 2_000) as i64).abs() < 150, "end {}", out[0].end_ms);
    }

    #[test]
    fn long_speech_is_cut_into_pieces() {
        let utts = run(&[tone(200.0, 12.0), silence(1.0)]);
        assert!(utts.len() >= 3, "{} pieces", utts.len());
        assert!(utts.iter().all(|u| u.speaker == Some(0)));
    }

    #[test]
    fn a_blip_is_not_an_utterance_and_a_short_word_is_not_embedded() {
        let utts = run(&[tone(200.0, 0.1), silence(1.0), tone(200.0, 0.4), silence(1.0)]);
        assert_eq!(utts.len(), 1, "the 0.1 s blip is dropped");
        assert!(utts[0].embedding.is_none() && utts[0].speaker.is_none());
    }

    #[test]
    fn settled_time_holds_at_the_start_of_the_utterance_in_progress() {
        let mut d = Diarizer::new(Box::new(LevelVad), Box::new(ToneEmbedder), OnlineConfig::default());
        let mut t = 10_000u64;
        for chunk in silence(1.0).chunks(1600) {
            t += 100;
            d.push(chunk, t);
        }
        let quiet = d.settled_ms();
        for chunk in tone(200.0, 1.0).chunks(1600) {
            t += 100;
            d.push(chunk, t);
        }
        let during = d.settled_ms();
        assert!(during >= quiet && during <= quiet + 200, "stays at the utterance start: {quiet} -> {during}");
    }

    #[test]
    fn embed_recording_returns_embeddings_and_stops_when_cancelled() {
        let audio: Vec<f32> = [silence(0.5), tone(200.0, 2.0), silence(1.0), tone(500.0, 2.0), silence(1.0)].concat();
        let utts = embed_recording(&audio, Box::new(LevelVad), SegmenterConfig::default(), &mut ToneEmbedder, &|| false);
        assert_eq!(utts.len(), 2);
        assert!(utts.iter().all(|u| u.embedding.is_some()));
        assert!((utts[0].start_ms as i64 - 500).abs() < 80);
        let none = embed_recording(&audio, Box::new(LevelVad), SegmenterConfig::default(), &mut ToneEmbedder, &|| true);
        assert!(none.is_empty());
    }

    #[test]
    fn stream_clock_uses_the_chunk_that_held_the_sample() {
        let mut c = StreamClock::default();
        c.note(1600, 1_000);
        c.note(3200, 61_000); // a minute passed with no audio
        assert_eq!(c.ms_of(1600), 1_000);
        assert_eq!(c.ms_of(0), 900);
        assert_eq!(c.ms_of(3200), 61_000);
    }
}
