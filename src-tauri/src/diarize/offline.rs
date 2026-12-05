//! A whole saved recording to speaker turns: the speech detector cuts it into
//! utterances, the speaker model embeds each, and the offline clusterer
//! ([`recluster`]) groups them with hindsight. Pure and synchronous, with the
//! model behind [`Embed`], so the job after the meeting ("Find speakers") and
//! its tests run the same code.

use super::cluster::{recluster, Observation, RefineConfig};
use super::pipeline::{embed_recording_progress, Embed, LabelledUtterance, SegmenterConfig};
use super::timeline::{fill_unlabelled, Entry};
use crate::stt::vad::Vad;

/// A cluster with less embedded speech than this (3 s) is noise or a stray word, not a person:
/// its utterances follow their nearest neighbour (the same bar `post.rs` uses for moving a speaker).
pub const MIN_CLUSTER_SECONDS: f32 = 3.0;

/// Who spoke during a stretch of the recording, in milliseconds of audio.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Turn {
    pub start_ms: u64,
    pub end_ms: u64,
    pub speaker: usize,
}

/// What the analysis of one recording found.
#[derive(Debug, Clone, Default)]
pub struct Analysis {
    /// Every utterance, with its voiceprint and its cluster in `speaker` (none for a clip too short to say).
    pub utterances: Vec<LabelledUtterance>,
    /// The speech as turns, in time order (a short clip takes the label of the speech next to it).
    pub turns: Vec<Turn>,
    /// People found (clusters of at least [`MIN_CLUSTER_SECONDS`]).
    pub speakers: usize,
    /// The run was stopped before the end.
    pub stopped: bool,
}

/// Labels utterances that already have embeddings (clusters them, drops the tiny clusters, renumbers).
/// Returns the labels, one per utterance, and how many speakers there are.
pub fn label_utterances(utterances: &[LabelledUtterance], config: RefineConfig) -> (Vec<Option<usize>>, usize) {
    let indexed: Vec<usize> = (0..utterances.len()).filter(|&i| utterances[i].embedding.is_some()).collect();
    let observations: Vec<Observation> =
        indexed.iter().map(|&i| Observation { embedding: utterances[i].embedding.clone().unwrap_or_default(), seconds: utterances[i].seconds }).collect();
    let groups = recluster(&observations, config);
    // Seconds of speech per group; a group under the bar is dropped.
    let mut seconds: Vec<f32> = Vec::new();
    for (k, &g) in groups.iter().enumerate() {
        if seconds.len() <= g {
            seconds.resize(g + 1, 0.0);
        }
        seconds[g] += utterances[indexed[k]].seconds;
    }
    let mut renumber: Vec<Option<usize>> = vec![None; seconds.len()];
    let mut next = 0;
    // Dense numbers in order of first appearance, like the live clusterer's.
    for &g in &groups {
        if renumber[g].is_none() && seconds[g] >= MIN_CLUSTER_SECONDS {
            renumber[g] = Some(next);
            next += 1;
        }
    }
    let mut labels = vec![None; utterances.len()];
    for (k, &i) in indexed.iter().enumerate() {
        labels[i] = renumber[groups[k]];
    }
    (labels, next)
}

/// The turns for utterances with labels (a clip without one takes its nearest labelled neighbour's, within
/// [`super::timeline::NEAREST_WITHIN_MS`]; speech nobody can be named for is left out).
pub fn turns_of(utterances: &[LabelledUtterance], labels: &[Option<usize>]) -> Vec<Turn> {
    let mut entries: Vec<Entry> = utterances.iter().zip(labels).map(|(u, l)| Entry { start_ms: u.start_ms, end_ms: u.end_ms, speaker: *l }).collect();
    fill_unlabelled(&mut entries);
    let mut turns: Vec<Turn> =
        entries.iter().filter_map(|e| e.speaker.map(|speaker| Turn { start_ms: e.start_ms, end_ms: e.end_ms, speaker })).collect();
    turns.sort_by_key(|t| (t.start_ms, t.end_ms));
    turns
}

/// Runs a recording (16 kHz mono) through the whole pipeline. `cancelled` is polled between chunks and
/// `progress` gets 0.0 to 1.0 as the audio is read.
pub fn analyze(
    audio: &[f32],
    vad: Box<dyn Vad>,
    embedder: &mut dyn Embed,
    config: RefineConfig,
    cancelled: &dyn Fn() -> bool,
    progress: &dyn Fn(f32),
) -> Analysis {
    let mut utterances = embed_recording_progress(audio, vad, SegmenterConfig::default(), embedder, cancelled, progress);
    if cancelled() {
        return Analysis { utterances, stopped: true, ..Default::default() };
    }
    let (labels, speakers) = label_utterances(&utterances, config);
    let turns = turns_of(&utterances, &labels);
    for (u, l) in utterances.iter_mut().zip(&labels) {
        u.speaker = *l;
    }
    Analysis { utterances, turns, speakers, stopped: false }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::diarize::pipeline::test_support::{silence, tone, LevelVad, ToneEmbedder};

    fn two_voices() -> Vec<f32> {
        [silence(0.5), tone(200.0, 4.0), silence(1.0), tone(500.0, 4.0), silence(1.0), tone(200.0, 4.0), silence(1.0)].concat()
    }

    #[test]
    fn two_voices_become_two_speakers_with_turns_in_audio_time() {
        let a = analyze(&two_voices(), Box::new(LevelVad), &mut ToneEmbedder, RefineConfig::default(), &|| false, &|_| {});
        assert_eq!(a.speakers, 2);
        assert!(!a.stopped);
        let who: Vec<usize> = a.turns.iter().map(|t| t.speaker).collect();
        // 4 s of speech is cut into pieces of at most 3 s: the first and last voice are the same speaker.
        assert_eq!(who.first(), who.last());
        assert!(who.iter().any(|s| *s != who[0]));
        let first = a.turns.first().unwrap();
        assert!((first.start_ms as i64 - 500).abs() < 80, "starts at 0.5 s: {}", first.start_ms);
        assert!(a.turns.windows(2).all(|w| w[0].start_ms <= w[1].start_ms));
    }

    #[test]
    fn a_stray_word_is_not_a_speaker() {
        // 5 s of one voice and a 1 s blip of another: the blip is under the bar and follows its neighbour.
        let audio = [silence(0.5), tone(200.0, 5.0), silence(0.6), tone(500.0, 1.0), silence(0.6), tone(200.0, 5.0), silence(1.0)].concat();
        let a = analyze(&audio, Box::new(LevelVad), &mut ToneEmbedder, RefineConfig::default(), &|| false, &|_| {});
        assert_eq!(a.speakers, 1);
        assert!(a.turns.iter().all(|t| t.speaker == 0));
    }

    #[test]
    fn a_cancelled_run_says_so_and_returns_no_turns() {
        let a = analyze(&two_voices(), Box::new(LevelVad), &mut ToneEmbedder, RefineConfig::default(), &|| true, &|_| {});
        assert!(a.stopped);
        assert!(a.turns.is_empty());
    }

    #[test]
    fn progress_reaches_the_end() {
        let seen = std::sync::Mutex::new(Vec::new());
        analyze(&two_voices(), Box::new(LevelVad), &mut ToneEmbedder, RefineConfig::default(), &|| false, &|f| seen.lock().unwrap().push(f));
        let seen = seen.into_inner().unwrap();
        assert!(seen.windows(2).all(|w| w[0] <= w[1]));
        assert!(*seen.last().unwrap() > 0.95);
    }

    #[test]
    fn silence_has_no_speakers() {
        let a = analyze(&silence(5.0), Box::new(LevelVad), &mut ToneEmbedder, RefineConfig::default(), &|| false, &|_| {});
        assert_eq!((a.speakers, a.turns.len()), (0, 0));
    }
}
