//! A whole saved recording to speaker turns: the speech detector cuts it into
//! utterances, the speaker model embeds each, and the offline clusterer
//! ([`recluster`]) groups them with hindsight. Pure and synchronous, with the
//! model behind [`Embed`], so the job after the meeting ("Find speakers") and
//! its tests run the same code.

use super::cluster::{cosine, normalize, recluster, Observation, RefineConfig};
use super::pipeline::{embed_recording_progress, Embed, LabelledUtterance, SegmenterConfig};
use super::timeline::{fill_unlabelled, Entry};
use crate::stt::vad::Vad;

/// A cluster with less embedded speech than this (3 s) is noise or a stray word, not a person
/// (the same bar `post.rs` uses for moving a speaker).
pub const MIN_CLUSTER_SECONDS: f32 = 3.0;
/// A clip with this much speech says clearly whose voice it is (utterances are cut at 3 s). The voiceprint of a
/// shorter reply can match nobody well, over a compressed call above all.
const SOLID_CLIP_SECONDS: f32 = 2.0;
/// A person whose voice (cosine of the two mean voices) is at least this like a bigger one's, and who has less than
/// [`LOOK_ALIKE_SHARE`] of its speech, is that voice again.
const LOOK_ALIKE_SIMILARITY: f32 = 0.35;
const LOOK_ALIKE_SHARE: f32 = 0.15;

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
    /// Every utterance, with its voiceprint and its cluster in `speaker` (none for a clip too short to say, and for
    /// a reply only given to the nearest voice, so that it stays out of that voice's print).
    pub utterances: Vec<LabelledUtterance>,
    /// The speech as turns, in time order (a short clip takes the label of the speech next to it).
    pub turns: Vec<Turn>,
    /// People found (see [`label_utterances`]).
    pub speakers: usize,
    /// The run was stopped before the end.
    pub stopped: bool,
}

/// Who said each utterance.
#[derive(Debug, Clone, Default)]
pub struct Labels {
    /// The speaker of each utterance (none for a clip too short to embed).
    pub labels: Vec<Option<usize>>,
    /// The same without the replies that were only given to the nearest voice: what a voiceprint may be made of.
    pub own: Vec<Option<usize>>,
    pub speakers: usize,
}

/// Labels utterances that already have embeddings: clusters them, decides which clusters are people, and renumbers.
///
/// A person has [`MIN_CLUSTER_SECONDS`] of speech in clips of at least [`SOLID_CLIP_SECONDS`]. A cluster of nothing
/// but short replies is not a person: each of its clips goes to the voice it is closest to (#298: 37 "speakers" for
/// two people). When no cluster has that, every cluster of at least [`MIN_CLUSTER_SECONDS`] is a person.
pub fn label_utterances(utterances: &[LabelledUtterance], config: RefineConfig) -> Labels {
    let indexed: Vec<usize> = (0..utterances.len()).filter(|&i| utterances[i].embedding.is_some()).collect();
    let observations: Vec<Observation> =
        indexed.iter().map(|&i| Observation { embedding: utterances[i].embedding.clone().unwrap_or_default(), seconds: utterances[i].seconds }).collect();
    let groups = recluster(&observations, config);

    let count = groups.iter().max().map_or(0, |g| g + 1);
    let mut seconds = vec![0.0f32; count];
    let mut solid = vec![0.0f32; count];
    for (o, &g) in observations.iter().zip(&groups) {
        seconds[g] += o.seconds;
        if o.seconds >= SOLID_CLIP_SECONDS {
            solid[g] += o.seconds;
        }
    }
    let enough = |speech: &[f32]| -> Vec<bool> { speech.iter().map(|s| *s >= MIN_CLUSTER_SECONDS).collect() };
    let mut people = enough(&solid);
    if !people.contains(&true) {
        people = enough(&seconds);
    }

    fold_look_alikes(&observations, &groups, &seconds, &mut people);

    let voices: Vec<(usize, Vec<f32>)> = (0..count).filter(|&g| people[g]).map(|g| (g, centre(&observations, &groups, g))).collect();
    let nearest = |o: &Observation| {
        voices.iter().map(|(g, voice)| (*g, cosine(voice, &o.embedding))).max_by(|a, b| a.1.total_cmp(&b.1)).map(|(g, _)| g)
    };

    // Dense numbers in order of first appearance, like the live clusterer's.
    let mut renumber: Vec<Option<usize>> = vec![None; count];
    let mut speakers = 0;
    let mut labels = vec![None; utterances.len()];
    let mut own = vec![None; utterances.len()];
    for ((o, &g), &i) in observations.iter().zip(&groups).zip(&indexed) {
        let Some(person) = (if people[g] { Some(g) } else { nearest(o) }) else { continue };
        let number = *renumber[person].get_or_insert_with(|| {
            speakers += 1;
            speakers - 1
        });
        labels[i] = Some(number);
        if people[g] {
            own[i] = Some(number);
        }
    }
    Labels { labels, own, speakers }
}

/// A small "person" whose voice is close to a much bigger one is that one heard in other conditions, not someone else
/// (#298: on an hour-long call the compressed clips of one speaker formed clusters of their own, a few seconds past
/// the bar each). Takes it out of `people`, smallest first, so its clips go to the nearest remaining voice and stay
/// out of that voice's print. A real third person sounds unlike the others and is never folded, however little they say.
fn fold_look_alikes(observations: &[Observation], groups: &[usize], seconds: &[f32], people: &mut [bool]) {
    let mut order: Vec<usize> = (0..people.len()).filter(|&g| people[g]).collect();
    order.sort_by(|a, b| seconds[*a].total_cmp(&seconds[*b]));
    for g in order {
        let voice = centre(observations, groups, g);
        let closest = (0..people.len())
            .filter(|&other| other != g && people[other] && seconds[other] * LOOK_ALIKE_SHARE > seconds[g])
            .map(|other| cosine(&voice, &centre(observations, groups, other)))
            .max_by(f32::total_cmp);
        if closest.is_some_and(|c| c >= LOOK_ALIKE_SIMILARITY) {
            people[g] = false;
        }
    }
}

/// The voice of one group: the mean direction of its clips, weighted by their speech.
fn centre(observations: &[Observation], groups: &[usize], group: usize) -> Vec<f32> {
    let mut sum = vec![0.0f32; observations.first().map_or(0, |o| o.embedding.len())];
    for (o, _) in observations.iter().zip(groups).filter(|(_, g)| **g == group) {
        for (s, v) in sum.iter_mut().zip(normalize(&o.embedding)) {
            *s += v * o.seconds;
        }
    }
    normalize(&sum)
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
    let Labels { labels, own, speakers } = label_utterances(&utterances, config);
    let turns = turns_of(&utterances, &labels);
    for (u, l) in utterances.iter_mut().zip(&own) {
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

    /// A made-up voiceprint: `voice` picks the person, `likeness` is the cosine to that person's voice, the rest is
    /// noise of its own for each `seed` (two clips share almost none of it, as in a real 512-number voiceprint).
    fn print(voice: usize, likeness: f32, seed: u64) -> Vec<f32> {
        let mut state = seed.wrapping_mul(0x9E37_79B9_7F4A_7C15) | 1;
        let mut v: Vec<f32> = (0..512)
            .map(|i| {
                state ^= state << 13;
                state ^= state >> 7;
                state ^= state << 17;
                if i < 8 { 0.0 } else { (state >> 40) as f32 / (1u64 << 24) as f32 - 0.5 }
            })
            .collect();
        let norm = v.iter().map(|x| x * x).sum::<f32>().sqrt();
        v.iter_mut().for_each(|x| *x *= (1.0 - likeness * likeness).sqrt() / norm);
        v[voice] = likeness;
        v
    }

    fn clip(at_s: f32, seconds: f32, embedding: Vec<f32>) -> LabelledUtterance {
        let start_ms = (at_s * 1000.0) as u64;
        LabelledUtterance { start_ms, end_ms: start_ms + (seconds * 1000.0) as u64, speaker: None, new_speaker: false, embedding: Some(embedding), seconds }
    }

    /// Two people over a compressed call (#298): long clips are clear, and short replies come in look-alike sets of
    /// three that resemble each other more than either person.
    fn noisy_call() -> (Vec<LabelledUtterance>, Vec<usize>) {
        let (mut clips, mut truth) = (Vec::new(), Vec::new());
        for i in 0..60u64 {
            let who = (i % 2) as usize;
            clips.push(clip(i as f32 * 10.0, 3.0, print(who, 0.8, i + 1)));
            truth.push(who);
        }
        for set in 0..10u64 {
            let who = (set % 2) as usize;
            let base = print(who, 0.3, 1_000 + set);
            for k in 0..3u64 {
                let own = print(7, 0.0, 5_000 + set * 10 + k);
                let mixed: Vec<f32> = base.iter().zip(&own).map(|(b, o)| b + 0.5 * o).collect();
                clips.push(clip(600.0 + (set * 3 + k) as f32 * 10.0, 1.6, mixed));
                truth.push(who);
            }
        }
        (clips, truth)
    }

    #[test]
    fn short_replies_do_not_become_people_of_their_own() {
        let (clips, truth) = noisy_call();
        let found = label_utterances(&clips, RefineConfig::default());
        assert_eq!(found.speakers, 2, "two voices, not one more for each set of short replies");
        let expected: Vec<Option<usize>> = truth.into_iter().map(Some).collect();
        assert_eq!(found.labels, expected, "each reply goes to the voice it is closest to");
    }

    #[test]
    fn replies_given_to_the_nearest_voice_stay_out_of_its_voiceprint() {
        let (clips, _) = noisy_call();
        let found = label_utterances(&clips, RefineConfig::default());
        assert!(found.own[..60].iter().all(Option::is_some));
        assert!(found.own[60..].iter().all(Option::is_none));
    }

    #[test]
    fn someone_who_speaks_little_but_in_full_sentences_is_still_a_person() {
        let (mut clips, _) = noisy_call();
        clips.push(clip(2_000.0, 3.0, print(2, 0.8, 9_001)));
        clips.push(clip(2_003.0, 2.2, print(2, 0.8, 9_002)));
        let found = label_utterances(&clips, RefineConfig::default());
        assert_eq!(found.speakers, 3);
        assert_eq!(&found.labels[90..], &[Some(2), Some(2)]);
    }

    /// A clip of person `voice` that the call has bent towards a sound of its own (`artifact` is a direction shared by
    /// all the bent clips): it is closer to its fellow bent clips than to the voice it came from, yet not far from it.
    fn bent(voice: usize, artifact: usize, seed: u64) -> Vec<f32> {
        let noise = print(7, 0.0, seed);
        let mut v: Vec<f32> = noise.iter().map(|x| x * 0.15).collect();
        v[voice] = 0.4;
        v[artifact] = 0.8;
        v
    }

    /// Two people, and 6 clips of 2.5 s of the first one (15 s: past the 3 s bar) bent the same way (#298).
    fn call_with_a_bent_tail() -> Vec<LabelledUtterance> {
        let mut clips = Vec::new();
        for i in 0..40u64 {
            clips.push(clip(i as f32 * 10.0, 3.0, print(0, 0.8, i + 1)));
            clips.push(clip(i as f32 * 10.0 + 5.0, 3.0, print(1, 0.8, i + 101)));
        }
        for k in 0..6u64 {
            clips.push(clip(1_000.0 + k as f32 * 30.0, 2.5, bent(0, 6, 300 + k)));
        }
        clips
    }

    #[test]
    fn a_small_cluster_that_sounds_like_a_bigger_voice_is_not_a_person() {
        let found = label_utterances(&call_with_a_bent_tail(), RefineConfig::default());
        assert_eq!(found.speakers, 2, "two voices, not a third for the bent clips");
        assert!(found.labels[80..].iter().all(|l| *l == found.labels[0]), "they go to the voice they bend from");
        assert!(found.own[80..].iter().all(Option::is_none), "and stay out of its voiceprint");
    }

    #[test]
    fn a_line_over_clips_of_one_voice_is_not_left_without_a_speaker_by_the_bent_one() {
        use crate::diarize::assign::{assign, Candidate, Timing};
        // One line of 5.2 s of person 0: the first 3 s are clear, the next 2.2 s sound bent.
        let mut clips = call_with_a_bent_tail();
        clips.truncate(80);
        clips.push(clip(2_000.0, 3.0, print(0, 0.8, 777)));
        clips.push(clip(2_003.0, 2.2, bent(0, 6, 778)));
        for k in 0..5u64 {
            clips.push(clip(3_000.0 + k as f32 * 30.0, 2.5, bent(0, 6, 400 + k)));
        }
        let found = label_utterances(&clips, RefineConfig::default());
        let turns = turns_of(&clips, &found.labels);
        let line = Candidate { id: "l".into(), start_ms: 2_000_000, end_ms: 2_005_200, timing: Timing::Exact };
        assert_eq!(assign(&[line], &turns), vec![found.labels[0]]);
    }

    #[test]
    fn a_recording_of_only_short_clips_keeps_its_speakers() {
        let clips: Vec<LabelledUtterance> = (0..12u64).map(|i| clip(i as f32 * 5.0, 1.5, print((i % 2) as usize, 0.9, i + 1))).collect();
        let found = label_utterances(&clips, RefineConfig::default());
        assert_eq!(found.speakers, 2);
        assert!(found.labels.iter().all(Option::is_some));
    }
}
