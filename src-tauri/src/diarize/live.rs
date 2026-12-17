//! The live side: a worker thread that tells the remote speakers apart as the
//! meeting goes, and the stage that puts its answer on transcript lines.
//!
//! Nothing here runs on the audio or the speech recognizers' threads. The audio
//! loop hands each chunk to a bounded queue (a full queue drops the chunk: the
//! transcript matters more than a voiceprint); the worker segments, embeds
//! one utterance at a time and appends to a shared [`Timeline`]; the transcript
//! task waits briefly for the worker to catch up with a line and reads who
//! spoke.

use std::path::PathBuf;
use std::collections::HashSet;
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicU8, Ordering};
use std::sync::mpsc::{sync_channel, Receiver, SyncSender, TrySendError};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use super::cluster::OnlineConfig;
use super::embedder::SpeakerEmbedder;
use super::fusion::{deepgram_index, tag_for_cluster, Fusion};
use super::joins::{self, Joins};
use super::live_names::{LiveEvent, LiveNames, LiveOutcome, LivePerson};
use super::pipeline::{Diarizer, LabelledUtterance};
use super::timeline::{Entry, Timeline};
use crate::stt::provider::TranscriptResult;

/// Chunks (about 100 ms each) the queue holds while the model loads or a long
/// utterance is embedded: one minute.
const QUEUE_CHUNKS: usize = 600;
/// How long a line waits for the worker to catch up with its audio.
/// Short on purpose: a line is never held back longer than this for a voiceprint
/// (in continuous speech the pieces before it name the speaker anyway).
const MAX_WAIT: Duration = Duration::from_millis(1_000);
const POLL: Duration = Duration::from_millis(40);

/// Speech spans of the other side that lie closer than this are one span.
const OTHER_SPEECH_JOIN_MS: u64 = 300;

const LOADING: u8 = 0;
const RUNNING: u8 = 1;
const FAILED: u8 = 2;
const FINISHED: u8 = 3;

enum Message {
    Audio { pcm: Vec<f32>, end_ms: u64 },
    /// The capture stopped (maybe to restart in a hot-swap): label what is
    /// in progress so the last lines do not wait for audio that is not coming.
    Pause,
    Finish,
}

/// What the worker tells its owner.
pub type NewSpeaker = Box<dyn Fn(usize) + Send>;

/// Naming people while the meeting runs (speaker memory): the matcher, and how it reaches the database
/// (to load the people at its first check) and the screen (to say what it found).
pub struct NamesHook {
    names: Mutex<LiveNames>,
    /// The "Recognize people I've named" switch, read at every check: turned off mid-meeting, nothing more is shown.
    enabled: Arc<AtomicBool>,
    load: Box<dyn Fn() -> Vec<LivePerson> + Send + Sync>,
    emit: Box<dyn Fn(&LiveEvent) + Send + Sync>,
}

impl NamesHook {
    pub fn new(names: LiveNames, enabled: Arc<AtomicBool>, load: Box<dyn Fn() -> Vec<LivePerson> + Send + Sync>, emit: Box<dyn Fn(&LiveEvent) + Send + Sync>) -> Self {
        Self { names: Mutex::new(names), enabled, load, emit }
    }

    fn on(&self) -> bool {
        self.enabled.load(Ordering::Relaxed)
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, LiveNames> {
        self.names.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Checks whoever has enough new speech and tells the screen what changed.
    fn run(&self, names: &mut LiveNames) {
        if !names.due() {
            return;
        }
        if !names.people_loaded() {
            names.set_people((self.load)());
        }
        for event in names.evaluate() {
            (self.emit)(&event);
        }
    }

    /// New utterances with their voiceprints.
    pub fn utterances(&self, utterances: &[LabelledUtterance]) {
        if !self.on() {
            return;
        }
        let mut names = self.lock();
        for u in utterances {
            names.add_utterance(u);
        }
        self.run(&mut names);
    }

    /// A final line of the remote side with Deepgram's tag (embed-only mode).
    pub fn line(&self, tag: &str, start_ms: u64, end_ms: u64) {
        if !self.on() {
            return;
        }
        let mut names = self.lock();
        names.add_line(tag, start_ms, end_ms);
        self.run(&mut names);
    }

    /// The user typed a name for a live speaker.
    pub fn named(&self, key: &str, name: &str) {
        self.lock().named(key, name);
    }

    pub fn confirm(&self, key: &str, person_id: &str) {
        self.lock().confirm(key, person_id);
    }

    pub fn reject(&self, key: &str, person_id: &str) {
        self.lock().reject(key, person_id);
    }

    /// What the user decided during the meeting.
    pub fn outcome(&self) -> LiveOutcome {
        self.lock().outcome()
    }
}

/// Handle on the running worker.
pub struct LiveDiarizer {
    tx: SyncSender<Message>,
    timeline: Arc<Mutex<Timeline>>,
    state: Arc<AtomicU8>,
    dropped: Arc<AtomicU64>,
    /// Every utterance with its voiceprint, for the pass after the meeting.
    history: Arc<Mutex<Vec<LabelledUtterance>>>,
    /// Deepgram names the lines: the worker only collects voiceprints into `history`.
    /// It never labels a line or announces a speaker; after the meeting the lines are
    /// checked against the voices (`voice_check`).
    embed_only: bool,
    /// Names people during the meeting (speaker memory on).
    names: Option<Arc<NamesHook>>,
    /// Stretches of time `[start_ms, end_ms]` the other side of the call was speaking, as the audio loop's
    /// speech detector heard it (kept on the microphone's worker, to tell the user's voice from the echo of the call).
    other_speech: Arc<Mutex<Vec<(u64, u64)>>>,
    /// Lines (by id) the user gave to someone during the meeting: nothing moves them afterwards.
    by_hand: Mutex<HashSet<String>>,
    /// Speakers the user said are another one (`S2` -> `S1`): the pass after the meeting must not undo it.
    joins: Mutex<Joins>,
    /// The engine changed during the meeting from or to one that names speakers itself: this worker heard only a part,
    /// and the numbers before and after do not mean the same people.
    after_switch: bool,
}

impl LiveDiarizer {
    /// Starts the worker; the model loads on its thread, audio queues up meanwhile.
    pub fn start(model: PathBuf, config: OnlineConfig, on_new_speaker: NewSpeaker) -> Self {
        Self::start_with(model, config, on_new_speaker, None)
    }

    /// [`start`](Self::start), also naming people during the meeting with `names`.
    pub fn start_with(model: PathBuf, config: OnlineConfig, on_new_speaker: NewSpeaker, names: Option<Arc<NamesHook>>) -> Self {
        let (tx, rx) = sync_channel(QUEUE_CHUNKS);
        let timeline = Arc::new(Mutex::new(Timeline::default()));
        let state = Arc::new(AtomicU8::new(LOADING));
        let dropped = Arc::new(AtomicU64::new(0));
        let history = Arc::new(Mutex::new(Vec::new()));
        let (t, s, h) = (timeline.clone(), state.clone(), history.clone());
        let hook = names.clone();
        let spawned = std::thread::Builder::new().name("nexq-diarize".into()).spawn(move || {
            match SpeakerEmbedder::load(&model) {
                Ok(embedder) => {
                    s.store(RUNNING, Ordering::SeqCst);
                    run(rx, Diarizer::new(crate::stt::vad::create(), Box::new(embedder), config), &t, &h, &s, &*on_new_speaker, hook.as_deref());
                }
                Err(error) => {
                    log::warn!("Speaker detection is off for this meeting: {error}");
                    s.store(FAILED, Ordering::SeqCst);
                }
            }
        });
        if let Err(error) = spawned {
            log::warn!("Speaker detection could not start its thread: {error}");
            state.store(FAILED, Ordering::SeqCst);
        }
        Self { tx, timeline, state, dropped, history, embed_only: false, names, other_speech: Arc::new(Mutex::new(Vec::new())), by_hand: Mutex::default(), joins: Mutex::default(), after_switch: false }
    }

    /// The matcher that names people during the meeting, when speaker memory is on.
    pub fn names(&self) -> Option<&Arc<NamesHook>> {
        self.names.as_ref()
    }

    /// A final line of the remote side carries Deepgram's `tag` over `[start_ms, end_ms]` (embed-only mode).
    pub fn note_line(&self, tag: &str, start_ms: u64, end_ms: u64) {
        if let Some(hook) = &self.names {
            hook.line(tag, start_ms, end_ms);
        }
    }

    /// The user gave these lines to someone (`by_hand`), or took that back.
    pub fn set_lines_by_hand(&self, ids: impl IntoIterator<Item = String>, by_hand: bool) {
        let mut lines = self.by_hand.lock().unwrap_or_else(|e| e.into_inner());
        for id in ids {
            if by_hand {
                lines.insert(id);
            } else {
                lines.remove(&id);
            }
        }
    }

    /// The lines noted by [`set_lines_by_hand`](Self::set_lines_by_hand).
    pub fn lines_by_hand(&self) -> HashSet<String> {
        self.by_hand.lock().unwrap_or_else(|e| e.into_inner()).clone()
    }

    /// The user said all lines of speaker `from` are `into` (a tag: `S1`, `X1`), or took that back (`None`).
    pub fn set_speaker_joined(&self, from: &str, into: Option<&str>) {
        joins::set(&mut self.joins.lock().unwrap_or_else(|e| e.into_inner()), from, into);
    }

    /// The joins noted by [`set_speaker_joined`](Self::set_speaker_joined).
    pub fn joins(&self) -> Joins {
        self.joins.lock().unwrap_or_else(|e| e.into_inner()).clone()
    }

    /// Marks the worker as started by a change of engine during the meeting (see the field).
    pub fn after_switch(mut self, after_switch: bool) -> Self {
        self.after_switch = after_switch;
        self
    }

    pub fn is_after_switch(&self) -> bool {
        self.after_switch
    }

    /// The other side of the call was speaking during `[start_ms, end_ms]`.
    pub fn note_other_speech(&self, start_ms: u64, end_ms: u64) {
        let mut spans = self.other_speech.lock().unwrap_or_else(|e| e.into_inner());
        match spans.last_mut() {
            Some(last) if start_ms <= last.1 + OTHER_SPEECH_JOIN_MS => last.1 = last.1.max(end_ms),
            _ => spans.push((start_ms, end_ms)),
        }
    }

    /// The spans noted by [`note_other_speech`](Self::note_other_speech) (once).
    pub fn take_other_speech(&self) -> Vec<(u64, u64)> {
        std::mem::take(&mut *self.other_speech.lock().unwrap_or_else(|e| e.into_inner()))
    }

    /// Marks the worker as collecting voiceprints only (see the field).
    pub fn embed_only(mut self, embed_only: bool) -> Self {
        self.embed_only = embed_only;
        self
    }

    /// Whether the worker only collects voiceprints and names no line.
    pub fn is_embed_only(&self) -> bool {
        self.embed_only
    }

    /// Whether lines can still expect an answer.
    pub fn is_alive(&self) -> bool {
        matches!(self.state.load(Ordering::SeqCst), LOADING | RUNNING)
    }

    pub fn is_failed(&self) -> bool {
        self.state.load(Ordering::SeqCst) == FAILED
    }

    /// Chunks dropped because the worker fell behind.
    pub fn dropped_chunks(&self) -> u64 {
        self.dropped.load(Ordering::Relaxed)
    }

    /// Hands over a chunk of 16 kHz mono PCM whose last sample was captured at
    /// `end_ms` (epoch milliseconds). Never blocks.
    pub fn feed(&self, pcm: &[i16], end_ms: u64) {
        if self.state.load(Ordering::Relaxed) == FAILED {
            return;
        }
        let pcm: Vec<f32> = pcm.iter().map(|&s| s as f32 / 32768.0).collect();
        if let Err(TrySendError::Full(_)) = self.tx.try_send(Message::Audio { pcm, end_ms }) {
            self.dropped.fetch_add(1, Ordering::Relaxed);
        }
    }

    /// The capture has stopped: the utterance in progress is labelled now.
    pub fn pause(&self) {
        let _ = self.tx.send(Message::Pause);
    }

    /// The meeting is over: the worker labels its last utterance and ends.
    pub fn finish(&self) {
        let _ = self.tx.send(Message::Finish);
    }

    /// Whether the worker has labelled everything and stopped.
    pub fn is_finished(&self) -> bool {
        self.state.load(Ordering::SeqCst) == FINISHED
    }

    /// The meeting's utterances with their voiceprints and live labels (once;
    /// call after [`Self::is_finished`]).
    pub fn take_history(&self) -> Vec<LabelledUtterance> {
        std::mem::take(&mut *self.history.lock().unwrap_or_else(|e| e.into_inner()))
    }

    /// People told apart so far.
    pub fn speaker_count(&self) -> usize {
        self.timeline.lock().map(|t| t.speaker_count()).unwrap_or(0)
    }

    /// Waits (bounded) until every utterance up to `until_ms` is labelled.
    pub async fn wait_until(&self, until_ms: u64) {
        let started = std::time::Instant::now();
        while self.is_alive() && started.elapsed() < MAX_WAIT {
            let settled = self.timeline.lock().map(|t| t.settled_ms()).unwrap_or(u64::MAX);
            if settled >= until_ms {
                return;
            }
            tokio::time::sleep(POLL).await;
        }
    }

    /// Per-cluster overlap (ms) with `[start_ms, end_ms]`, largest first; when
    /// nothing overlaps, the nearest labelled speech stands in with `0` ms.
    pub fn overlaps(&self, start_ms: u64, end_ms: u64) -> Vec<(usize, u64)> {
        let Ok(timeline) = self.timeline.lock() else { return Vec::new() };
        let overlaps = timeline.overlaps(start_ms, end_ms);
        if !overlaps.is_empty() {
            return overlaps;
        }
        timeline.speaker_for(start_ms, end_ms).map(|s| vec![(s, 1)]).unwrap_or_default()
    }
}

fn run(
    rx: Receiver<Message>,
    mut diarizer: Diarizer,
    timeline: &Mutex<Timeline>,
    history: &Mutex<Vec<LabelledUtterance>>,
    state: &AtomicU8,
    on_new_speaker: &dyn Fn(usize),
    names: Option<&NamesHook>,
) {
    let publish = |utterances: Vec<LabelledUtterance>, diarizer: &Diarizer| {
        history.lock().unwrap_or_else(|e| e.into_inner()).extend(utterances.iter().cloned());
        if let Some(hook) = names {
            hook.utterances(&utterances);
        }
        let mut tl = timeline.lock().unwrap_or_else(|e| e.into_inner());
        for u in &utterances {
            tl.push(Entry { start_ms: u.start_ms, end_ms: u.end_ms, speaker: u.speaker });
        }
        tl.set_settled(diarizer.settled_ms());
        drop(tl);
        for u in utterances.iter().filter(|u| u.new_speaker) {
            if let Some(speaker) = u.speaker {
                on_new_speaker(speaker);
            }
        }
    };
    while let Ok(message) = rx.recv() {
        match message {
            Message::Audio { pcm, end_ms } => {
                let utterances = diarizer.push(&pcm, end_ms);
                publish(utterances, &diarizer);
            }
            Message::Pause => {
                let utterances = diarizer.flush();
                publish(utterances, &diarizer);
            }
            Message::Finish => {
                let utterances = diarizer.flush();
                publish(utterances, &diarizer);
                break;
            }
        }
    }
    timeline.lock().unwrap_or_else(|e| e.into_inner()).set_settled(u64::MAX);
    if diarizer.embed_errors > 0 {
        log::warn!("Speaker detection: {} utterances could not be embedded", diarizer.embed_errors);
    }
    state.store(FINISHED, Ordering::SeqCst);
}

/// Words a speaker says per second, for guessing how long a line lasted.
const WORDS_PER_SECOND: f64 = 2.6;
/// How long after the audio a provider that reports no duration emits a final
/// (its pause detection).
const FINAL_LAG_MS: u64 = 700;
const MIN_WINDOW_MS: u64 = 1_000;
const MAX_WINDOW_MS: u64 = 15_000;

/// The stretch of audio a final result covers, in epoch ms. Deepgram reports
/// start and duration; the local engines stamp the moment they emit, so the
/// audio is estimated from the text and ends a pause before the stamp.
pub fn line_window(result: &TranscriptResult) -> (u64, u64) {
    window_of(&result.text, result.timestamp_ms, result.duration_ms)
}

/// [`line_window`] from the parts of a line: its text, its stamp (any clock, the answer is on the same one)
/// and its duration when the provider reports one. A saved line has no duration.
pub fn window_of(text: &str, timestamp_ms: u64, duration_ms: Option<u64>) -> (u64, u64) {
    if let Some(duration) = duration_ms {
        return (timestamp_ms, timestamp_ms + duration.max(MIN_WINDOW_MS));
    }
    let words = text.split_whitespace().count() as f64;
    let spoken = ((words / WORDS_PER_SECOND * 1000.0) as u64).clamp(MIN_WINDOW_MS, MAX_WINDOW_MS);
    let end = timestamp_ms.saturating_sub(FINAL_LAG_MS);
    (end.saturating_sub(spoken), end)
}

/// Puts speaker tags on the final lines of the remote side.
pub struct LineLabeler {
    diarizer: Arc<LiveDiarizer>,
    fusion: Mutex<Fusion>,
    /// In-person meetings show an unnamed line as "pending" for good, so a
    /// line nobody could place goes to the first speaker instead.
    in_person: bool,
    /// The remote side's engine runs on this PC. Its results come in step with
    /// the audio, so a result queued behind a final means the line is old enough
    /// to go on without the worker. A cloud engine (Deepgram) streams interims
    /// all the time, so there that rule would cut every wait short: its finals
    /// keep the full wait.
    local_engine: bool,
}

impl LineLabeler {
    pub fn new(diarizer: Arc<LiveDiarizer>, in_person: bool) -> Self {
        Self { diarizer, fusion: Mutex::new(Fusion::default()), in_person, local_engine: false }
    }

    /// Marks the side's engine as one that runs on this PC (see [`ends_wait_early`](Self::ends_wait_early)).
    pub fn for_local_engine(mut self, local: bool) -> Self {
        self.local_engine = local;
        self
    }

    /// Whether a final's wait for the worker ends when a newer result is queued
    /// behind it. Only for a local engine; a cloud engine's finals wait out the
    /// worker (up to a second) however many interims follow.
    pub fn ends_wait_early(&self) -> bool {
        self.local_engine
    }

    pub fn diarizer(&self) -> &Arc<LiveDiarizer> {
        &self.diarizer
    }

    /// Tags a final result. A line Deepgram already numbered is named by its
    /// local cluster (see [`Fusion`]); an unlabelled one gets the local tag;
    /// when the model is not running the result is left as it came.
    pub async fn label(&self, result: &mut TranscriptResult) {
        if !self.labels(result) {
            return;
        }
        let (_, end) = line_window(result);
        self.diarizer.wait_until(end).await;
        self.name_line(result);
    }

    /// [`label`](Self::label) without the wait: names the line from what the worker has
    /// settled so far. The transcript task uses it when a newer result is already
    /// queued behind the line, so that result is never held up for a voiceprint.
    pub fn label_without_waiting(&self, result: &mut TranscriptResult) {
        if self.labels(result) {
            self.name_line(result);
        }
    }

    /// Only a final line with text is labelled, and only while the worker runs.
    /// Partials are never touched: nothing here may ever delay one.
    fn labels(&self, result: &TranscriptResult) -> bool {
        result.is_final && !result.text.trim().is_empty() && !self.diarizer.is_failed() && !self.diarizer.is_embed_only()
    }

    fn name_line(&self, result: &mut TranscriptResult) {
        let (start, end) = line_window(result);
        let local = self.diarizer.overlaps(start, end);
        let deepgram = result.speaker_tag.as_deref().and_then(deepgram_index);
        let named = self.fusion.lock().unwrap_or_else(|e| e.into_inner()).name_line(deepgram, &local);
        match named {
            Some(cluster) => result.speaker_tag = Some(tag_for_cluster(cluster)),
            None if self.in_person => result.speaker_tag = Some(tag_for_cluster(0)),
            // Cloud numbers must not leak into local names: without a local
            // answer the line is left untagged rather than collide with them.
            None if deepgram.is_some() => result.speaker_tag = None,
            None => {}
        }
    }
}

/// A labeler over a worker that is alive but has settled only up to `settled_ms`
/// and has no speech on its timeline: a final past that point waits the full
/// [`MAX_WAIT`] for it. For tests of the transcript task.
#[cfg(test)]
pub(crate) fn lagging_labeler_for_test(settled_ms: u64, local_engine: bool) -> LineLabeler {
    let (tx, _rx) = sync_channel(1);
    let mut timeline = Timeline::default();
    timeline.set_settled(settled_ms);
    let diarizer = LiveDiarizer {
        tx,
        timeline: Arc::new(Mutex::new(timeline)),
        state: Arc::new(AtomicU8::new(RUNNING)),
        dropped: Arc::new(AtomicU64::new(0)),
        history: Arc::new(Mutex::new(Vec::new())),
        embed_only: false,
        names: None,
        other_speech: Arc::new(Mutex::new(Vec::new())),
        by_hand: Mutex::default(), joins: Mutex::default(), after_switch: false,
    };
    LineLabeler::new(Arc::new(diarizer), false).for_local_engine(local_engine)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn result(text: &str, timestamp_ms: u64, duration_ms: Option<u64>, tag: Option<&str>) -> TranscriptResult {
        TranscriptResult {
            text: text.into(),
            is_final: true,
            confidence: 1.0,
            timestamp_ms,
            speaker: Some("Them".into()),
            language: None,
            segment_id: None,
            duration_ms,
            speaker_tag: tag.map(str::to_string),
            turn: None,
        }
    }

    #[test]
    fn deepgram_lines_use_their_reported_span() {
        let (s, e) = line_window(&result("hello there", 10_000, Some(2_000), Some("S1")));
        assert_eq!((s, e), (10_000, 12_000));
    }

    #[test]
    fn local_lines_are_placed_before_the_moment_they_were_emitted() {
        // 13 words is about 5 s of speech, ending a pause before the stamp.
        let text = "one two three four five six seven eight nine ten eleven twelve thirteen";
        let (s, e) = line_window(&result(text, 100_000, None, None));
        assert_eq!(e, 99_300);
        assert!((4_900..=5_100).contains(&(e - s)), "{}", e - s);
        let (s, e) = line_window(&result("ok", 100_000, None, None));
        assert_eq!(e - s, 1_000, "never shorter than a second");
        let long = "word ".repeat(200);
        let (s, e) = line_window(&result(&long, 100_000, None, None));
        assert_eq!(e - s, 15_000, "never longer than fifteen seconds");
    }

    #[test]
    fn a_window_at_the_start_of_time_does_not_underflow() {
        let (s, e) = line_window(&result("hi", 100, None, None));
        assert_eq!((s, e), (0, 0));
    }

    /// A worker whose model never loads: the labeler must leave lines alone.
    fn failed_diarizer() -> Arc<LiveDiarizer> {
        let d = LiveDiarizer::start(PathBuf::from("does-not-exist.onnx"), OnlineConfig::default(), Box::new(|_| {}));
        for _ in 0..200 {
            if d.is_failed() {
                break;
            }
            std::thread::sleep(Duration::from_millis(10));
        }
        Arc::new(d)
    }

    #[tokio::test]
    async fn a_failed_model_leaves_every_line_untouched() {
        let labeler = LineLabeler::new(failed_diarizer(), false);
        let mut line = result("hello there", 10_000, Some(2_000), Some("S2"));
        labeler.label(&mut line).await;
        assert_eq!(line.speaker_tag.as_deref(), Some("S2"), "Deepgram's own tag stays");
        let mut plain = result("hello there", 10_000, None, None);
        labeler.label(&mut plain).await;
        assert_eq!(plain.speaker_tag, None);
    }

    /// A labeler over a hand-made timeline.
    fn labeler_with(entries: &[(u64, u64, Option<usize>)]) -> LineLabeler {
        labeler_in_mode(entries, false)
    }

    fn labeler_in_mode(entries: &[(u64, u64, Option<usize>)], embed_only: bool) -> LineLabeler {
        let (tx, _rx) = sync_channel(1);
        let mut timeline = Timeline::default();
        for &(start_ms, end_ms, speaker) in entries {
            timeline.push(Entry { start_ms, end_ms, speaker });
        }
        timeline.set_settled(u64::MAX);
        let diarizer = LiveDiarizer { tx, timeline: Arc::new(Mutex::new(timeline)), state: Arc::new(AtomicU8::new(RUNNING)), dropped: Arc::new(AtomicU64::new(0)), history: Arc::new(Mutex::new(Vec::new())), embed_only, names: None, other_speech: Arc::new(Mutex::new(Vec::new())), by_hand: Mutex::default(), joins: Mutex::default(), after_switch: false };
        LineLabeler::new(Arc::new(diarizer), false)
    }

    #[tokio::test]
    async fn a_local_line_gets_the_tag_of_who_spoke_then() {
        let labeler = labeler_with(&[(0, 5_000, Some(0)), (6_000, 11_000, Some(1))]);
        let mut line = result("a reasonably short sentence here", 12_500, None, None);
        labeler.label(&mut line).await;
        assert_eq!(line.speaker_tag.as_deref(), Some("S2"));
        let mut first = result("something said earlier on", 6_000, None, None);
        labeler.label(&mut first).await;
        assert_eq!(first.speaker_tag.as_deref(), Some("S1"));
    }

    #[tokio::test]
    async fn deepgram_numbers_are_replaced_by_local_clusters_and_survive_a_reset() {
        let labeler = labeler_with(&[(0, 4_000, Some(0)), (5_000, 9_000, Some(1)), (20_000, 24_000, Some(1))]);
        let mut a = result("first speaker talking", 0, Some(4_000), Some("S1"));
        labeler.label(&mut a).await;
        assert_eq!(a.speaker_tag.as_deref(), Some("S1"));
        let mut b = result("second speaker talking", 5_000, Some(4_000), Some("S2"));
        labeler.label(&mut b).await;
        assert_eq!(b.speaker_tag.as_deref(), Some("S2"));
        // After a Deepgram reconnect the second person is "S1" again.
        let mut c = result("second speaker again", 20_000, Some(4_000), Some("S1"));
        labeler.label(&mut c).await;
        assert_eq!(c.speaker_tag.as_deref(), Some("S2"), "the local identity wins");
    }

    #[tokio::test]
    async fn a_deepgram_line_nobody_can_place_is_left_untagged() {
        let labeler = labeler_with(&[(0, 4_000, Some(0))]);
        let mut line = result("far away in time", 500_000, Some(3_000), Some("S3"));
        labeler.label(&mut line).await;
        assert_eq!(line.speaker_tag, None);
    }

    #[tokio::test]
    async fn an_in_person_line_nobody_can_place_goes_to_the_first_speaker() {
        let mut labeler = labeler_with(&[(0, 4_000, Some(1))]);
        labeler.in_person = true;
        let mut line = result("far away in time", 500_000, Some(3_000), None);
        labeler.label(&mut line).await;
        assert_eq!(line.speaker_tag.as_deref(), Some("S1"));
    }

    #[tokio::test]
    async fn interim_and_empty_results_are_not_touched() {
        let labeler = labeler_with(&[(0, 4_000, Some(0))]);
        let mut interim = result("partial", 1_000, None, None);
        interim.is_final = false;
        labeler.label(&mut interim).await;
        assert_eq!(interim.speaker_tag, None);
        let mut empty = result("   ", 1_000, None, None);
        labeler.label(&mut empty).await;
        assert_eq!(empty.speaker_tag, None);
    }

    #[tokio::test]
    async fn an_embed_only_worker_never_touches_deepgram_tags() {
        // The local timeline disagrees with Deepgram (cluster 1 where Deepgram says S1) and knows
        // nothing of the second line: a labelling worker would rename the first and clear the second.
        let labeler = labeler_in_mode(&[(0, 4_000, Some(1))], true);
        let mut placed = result("first speaker talking", 0, Some(4_000), Some("S1"));
        labeler.label(&mut placed).await;
        assert_eq!(placed.speaker_tag.as_deref(), Some("S1"));
        let mut lost = result("far away in time", 500_000, Some(3_000), Some("S3"));
        labeler.label(&mut lost).await;
        assert_eq!(lost.speaker_tag.as_deref(), Some("S3"));
        let mut quick = result("no waiting either", 0, Some(4_000), Some("S2"));
        labeler.label_without_waiting(&mut quick);
        assert_eq!(quick.speaker_tag.as_deref(), Some("S2"));
        // The same timeline in labelling mode does rename the first and clear the second.
        let labelling = labeler_in_mode(&[(0, 4_000, Some(1))], false);
        let mut a = result("first speaker talking", 0, Some(4_000), Some("S1"));
        labelling.label(&mut a).await;
        assert_eq!(a.speaker_tag.as_deref(), Some("S2"));
        let mut b = result("far away in time", 500_000, Some(3_000), Some("S3"));
        labelling.label(&mut b).await;
        assert_eq!(b.speaker_tag, None);
    }

    #[test]
    fn a_worker_starts_in_labelling_mode_and_is_marked_embed_only_on_request() {
        let worker = LiveDiarizer::start(PathBuf::from("does-not-exist.onnx"), OnlineConfig::default(), Box::new(|_| {}));
        assert!(!worker.is_embed_only());
        let marked = LiveDiarizer::start(PathBuf::from("does-not-exist.onnx"), OnlineConfig::default(), Box::new(|_| {})).embed_only(true);
        assert!(marked.is_embed_only());
    }

    fn clip(cluster: usize, start_ms: u64) -> LabelledUtterance {
        LabelledUtterance { start_ms, end_ms: start_ms + 3_000, speaker: Some(cluster), new_speaker: false, embedding: Some(vec![1.0, 0.0, 0.0, 0.0]), seconds: 3.0 }
    }

    type Hooked = (NamesHook, Arc<AtomicBool>, Arc<Mutex<Vec<LiveEvent>>>, Arc<AtomicU64>);

    fn hook(enabled: bool) -> Hooked {
        let flag = Arc::new(AtomicBool::new(enabled));
        let sink = Arc::new(Mutex::new(Vec::new()));
        let loads = Arc::new(AtomicU64::new(0));
        let (out, counted) = (sink.clone(), loads.clone());
        let john = LivePerson {
            id: "john".into(),
            name: "John".into(),
            color: "#fff".into(),
            is_self: false,
            prints: super::super::voiceprint::PersonPrints { id: "john".into(), positives: vec![vec![1.0, 0.0, 0.0, 0.0]], rejects: Vec::new(), bonus: 0.0 },
        };
        let hook = NamesHook::new(
            LiveNames::new(false, false),
            flag.clone(),
            Box::new(move || {
                counted.fetch_add(1, Ordering::Relaxed);
                vec![john.clone()]
            }),
            Box::new(move |e| out.lock().unwrap().push(e.clone())),
        );
        (hook, flag, sink, loads)
    }

    #[test]
    fn the_hook_names_a_speaker_after_ten_seconds_and_loads_the_people_once() {
        let (hook, _, sink, loads) = hook(true);
        hook.utterances(&[clip(0, 0), clip(0, 3_000), clip(0, 6_000)]);
        assert!(sink.lock().unwrap().is_empty(), "9 s: too early, and nobody is loaded for it");
        assert_eq!(loads.load(Ordering::Relaxed), 0);
        hook.utterances(&[clip(0, 9_000)]);
        let events = sink.lock().unwrap().clone();
        assert_eq!((events.len(), events[0].band, events[0].speaker_id.as_str()), (1, "high", "them:S1"));
        hook.utterances(&[clip(0, 12_000), clip(0, 15_000), clip(0, 18_000), clip(0, 21_000)]);
        assert_eq!(loads.load(Ordering::Relaxed), 1);
    }

    #[test]
    fn with_the_setting_off_the_hook_does_nothing_even_mid_meeting() {
        let (hook, flag, sink, loads) = hook(false);
        hook.utterances(&[clip(0, 0), clip(0, 3_000), clip(0, 6_000), clip(0, 9_000)]);
        assert!(sink.lock().unwrap().is_empty());
        assert_eq!(loads.load(Ordering::Relaxed), 0, "the database is not even read");
        flag.store(true, Ordering::Relaxed);
        flag.store(false, Ordering::Relaxed);
        hook.line("S1", 0, 5_000);
        assert!(sink.lock().unwrap().is_empty());
    }

    #[test]
    fn the_other_sides_speech_is_kept_as_joined_spans() {
        let worker = LiveDiarizer::start(PathBuf::from("does-not-exist.onnx"), OnlineConfig::default(), Box::new(|_| {}));
        worker.note_other_speech(1_000, 1_100);
        worker.note_other_speech(1_200, 1_300);
        worker.note_other_speech(5_000, 5_100);
        assert_eq!(worker.take_other_speech(), vec![(1_000, 1_300), (5_000, 5_100)]);
        assert!(worker.take_other_speech().is_empty());
    }
}
