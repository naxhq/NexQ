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
/// A cluster with less clear speech than this (seconds in solid clips) has to prove it is a person: see [`drop_false_people`].
const SURE_PERSON_SECONDS: f32 = 15.0;
/// Two clusters whose mean voices are at least this alike are one person, however much each one said.
const SAME_VOICE_SIMILARITY: f32 = 0.65;
/// One solid clip is a person of its own only when it is less like everyone bigger than this: a voice nobody else has.
const LONE_CLIP_SIMILARITY: f32 = 0.20;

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
/// two people). When no cluster has that, every cluster of at least [`MIN_CLUSTER_SECONDS`] is a person. Small clusters
/// must also sound like one voice of their own (see [`drop_false_people`]).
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
    if people.contains(&true) {
        drop_false_people(&observations, &groups, &seconds, &solid, &mut people);
    } else {
        // Only short clips: too little to judge a voice by.
        people = enough(&seconds);
    }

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

/// Takes the clusters that are not a person of their own out of `people`, smallest first, so their clips go to the
/// nearest remaining voice and stay out of its print (#298).
///
/// Laughter, two people at once and a bad line make clusters that pass the bar with one clip, or with clips that are no
/// more like each other than like someone else. So a cluster with little clear speech is a person only when its solid
/// clips sound more like each other than its voice sounds like any bigger person's (a single clip: when it sounds like
/// nobody). A quiet person usually passes, because their clips match, but one
/// with only about 6 s of speech is still often taken for someone else. Measured on 26 recordings (AMI, VoxConverse), clean and at call
/// quality: 202 false people became 10, with less speech under the wrong person. A plain likeness limit instead took
/// real quiet people for someone else.
fn drop_false_people(observations: &[Observation], groups: &[usize], seconds: &[f32], solid: &[f32], people: &mut [bool]) {
    let voices: Vec<Vec<f32>> = (0..people.len()).map(|g| if people[g] { centre(observations, groups, g) } else { Vec::new() }).collect();
    let mut order: Vec<usize> = (0..people.len()).filter(|&g| people[g]).collect();
    order.sort_by(|a, b| seconds[*a].total_cmp(&seconds[*b]));
    for (at, &g) in order.iter().enumerate() {
        // Only bigger ones: they are looked at later, so all of them are still people here.
        let Some(likeness) = order[at + 1..].iter().map(|&other| cosine(&voices[g], &voices[other])).max_by(f32::total_cmp) else { continue };
        let own_voice = match cohesion(observations, groups, g) {
            None => likeness < LONE_CLIP_SIMILARITY,
            Some(cohesion) => likeness < SAME_VOICE_SIMILARITY && (solid[g] >= SURE_PERSON_SECONDS || cohesion >= likeness),
        };
        people[g] = own_voice;
    }
}

/// How alike the solid clips of one group are: the mean cosine over every pair. None with fewer than two.
fn cohesion(observations: &[Observation], groups: &[usize], group: usize) -> Option<f32> {
    let clips: Vec<&Vec<f32>> =
        observations.iter().zip(groups).filter(|(o, g)| **g == group && o.seconds >= SOLID_CLIP_SECONDS).map(|(o, _)| &o.embedding).collect();
    let pairs = clips.len() * clips.len().saturating_sub(1) / 2;
    let sum: f32 = clips.iter().enumerate().flat_map(|(i, a)| clips[i + 1..].iter().map(move |b| cosine(a, b))).sum();
    (pairs > 0).then(|| sum / pairs as f32)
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

    /// Two people with 40 long clear clips each.
    fn two_people() -> Vec<LabelledUtterance> {
        (0..80u64).map(|i| clip(i as f32 * 5.0, 3.0, print((i % 2) as usize, 0.8, i + 1))).collect()
    }

    /// A clip of `voice` mixed with something else the clips of one set share (crosstalk, a bad line): `shared` picks it.
    fn muddled(voice: usize, shared: usize, seed: u64) -> Vec<f32> {
        let noise = print(7, 0.0, seed);
        let mut v: Vec<f32> = noise.iter().map(|x| x * 0.72).collect();
        v[voice] = 0.46;
        v[shared] = 0.52;
        v
    }

    #[test]
    fn one_odd_clip_is_not_a_person() {
        let mut clips = two_people();
        clips.push(clip(1_000.0, 3.0, print(0, 0.3, 900)));
        let found = label_utterances(&clips, RefineConfig::default());
        assert_eq!(found.speakers, 2);
        assert_eq!(found.labels[80], found.labels[0], "it goes to the voice it is closest to");
        assert_eq!(found.own[80], None, "and stays out of its voiceprint");
    }

    #[test]
    fn clips_no_more_like_each_other_than_like_someone_bigger_are_not_a_person() {
        let mut clips = two_people();
        clips.extend((0..4u64).map(|k| clip(1_000.0 + k as f32 * 30.0, 3.0, muddled(0, 5, 300 + k))));
        let groups = recluster(&clips.iter().map(|c| Observation { embedding: c.embedding.clone().unwrap(), seconds: c.seconds }).collect::<Vec<_>>(), RefineConfig::default());
        assert!(groups[80..].iter().all(|g| *g != groups[0]), "the clusterer alone takes them for a third person");
        let found = label_utterances(&clips, RefineConfig::default());
        assert_eq!(found.speakers, 2);
        assert!(found.labels[80..].iter().all(|l| *l == found.labels[0]));
        assert!(found.own[80..].iter().all(Option::is_none));
    }

    #[test]
    fn a_quiet_person_who_sounds_a_little_like_someone_is_kept() {
        // Two clips, 5.2 s in all: alike 0.64 with each other, about 0.4 like the first person's voice.
        let quiet = |seed: u64| {
            let mut v = print(7, 0.0, seed).iter().map(|x| x * 0.6).collect::<Vec<f32>>();
            v[0] = 0.4;
            v[2] = 0.69;
            v
        };
        let mut clips = two_people();
        clips.push(clip(2_000.0, 3.0, quiet(901)));
        clips.push(clip(2_100.0, 2.2, quiet(902)));
        let found = label_utterances(&clips, RefineConfig::default());
        assert_eq!(found.speakers, 3, "with a limit of 0.35 on the likeness alone this person was merged into the first");
        assert_eq!(&found.own[80..], &[Some(2), Some(2)]);
    }

    #[test]
    fn a_recording_of_only_short_clips_keeps_its_speakers() {
        let clips: Vec<LabelledUtterance> = (0..12u64).map(|i| clip(i as f32 * 5.0, 1.5, print((i % 2) as usize, 0.9, i + 1))).collect();
        let found = label_utterances(&clips, RefineConfig::default());
        assert_eq!(found.speakers, 2);
        assert!(found.labels.iter().all(Option::is_some));
    }
}
