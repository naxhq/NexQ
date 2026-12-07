//! Speaker memory, the pure part: what is kept of a voice and how a speaker of
//! a meeting is matched with the people the user has named.
//!
//! Nothing here touches the database, the model or the network. The app
//! (`memory.rs`) and the calibration run (`eval_memory.rs`) call the same
//! functions, so the thresholds measured by the run are the ones that ship.
//!
//! A voiceprint is one centroid per speaker per meeting: the seconds-weighted
//! mean of the L2-normalised embeddings of the speaker's utterances that are at
//! least [`MIN_CLIP_SECONDS`] long, kept only when the speaker has at least
//! [`MIN_SPEAKER_SECONDS`] of such speech. Audio is never kept.

use std::collections::BTreeMap;

use super::cluster::{cosine, normalize};
use super::pipeline::LabelledUtterance;

/// Utterances shorter than this (1.2 s) say too little about who is talking.
pub const MIN_CLIP_SECONDS: f32 = 1.2;
/// A speaker needs this much speech (in clips of at least [`MIN_CLIP_SECONDS`])
/// to get a voiceprint, and to be matched at all.
pub const MIN_SPEAKER_SECONDS: f32 = 10.0;
/// A person's score is the mean of this many best cosines to their prints.
pub const TOP_K: usize = 3;
/// A person is skipped for a speaker when the speaker is at least this close
/// (below the score) to one of the person's reject prints.
pub const REJECT_MARGIN: f32 = 0.02;
/// Added to the score of a person whose name is on the meeting's attendee list.
pub const CALENDAR_BONUS: f32 = 0.03;
/// Most positive prints kept per person; the first [`ANCHORS`] are never evicted.
pub const MAX_POSITIVE: usize = 8;
pub const ANCHORS: usize = 2;
/// Most reject prints kept per person (the oldest goes first).
pub const MAX_REJECT: usize = 8;

/// The cut-offs of the bands, calibrated by `eval_memory.rs` (`speaker_memory_eval`).
///
/// Data: AMI meetings that repeat their speakers (ES2004b and c, TS3003a and b)
/// plus EN2002b and IS1009a, and 21 VoxConverse files as people never enrolled:
/// 165 query speakers (24 to 28 with their person in the gallery, 137 to 141
/// strangers) and 350 to 426 speaker/print pairs. The pipeline is the shipped one
/// (live clusterer 0.40, after-meeting merges 0.40, clips of 1.2 s or more, 10 s).
///
/// | | same person | different people |
/// |---|---|---|
/// | enrolled from true segments | every pair at or above 0.74 (12 of 14 at 0.82) | none at or above 0.50 (426 pairs) |
/// | enrolled from the live centroid (what the app stores) | every pair at or above 0.90 (12 of 12) | none at or above 0.54 (350 pairs) |
///
/// Wrong names among all 165 speakers, by threshold (live-centroid enrollment):
/// 12.7% at 0.30, 4.8% at 0.36, 1.2% at 0.38, 0.6% at 0.40 to 0.44, and 0 of 165
/// from 0.46 up. The right name is given to every known speaker (24 of 24)
/// up to 0.90; with true-segment enrollment to 100% at 0.74 and 92.9% at 0.80.
///
/// Choice, with a wide margin over the strangers' top of 0.54 because a wrong
/// name goes into summaries:
/// - [`T_HI`] 0.70: name the speaker. 0 of 165 wrong (95% upper bound about 1.8%), right for all known speakers.
/// - [`T_MID`] 0.55: offer "John?". 0 of 165 wrong.
/// - [`T_SAME`] 0.60: link a renamed speaker to the one person of that name.
///   Different-person pairs at or above it: 0 of 350.
///
/// Limits: AMI meetings of a series share a room, microphones and a few days;
/// real meetings differ more, so the same person scores lower across devices
/// (a lower recall, not more wrong names). Deepgram-labelled meetings were not
/// measured (that needs sending audio to Deepgram); their voiceprints use the
/// same centroid code on Deepgram's tags. The calendar bonus is not in the run.
pub mod calibrated {
    /// Auto-naming is on: [`T_HI`] is reachable.
    pub const HIGH_ENABLED: bool = true;
    pub const T_HI: f32 = 0.70;
    pub const T_MID: f32 = 0.55;
    pub const T_SAME: f32 = 0.60;
}

/// Where a score lands.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Band {
    /// Name the speaker.
    High,
    /// Offer the name ("John?").
    Mid,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Thresholds {
    pub high: f32,
    pub mid: f32,
}

impl Thresholds {
    /// The shipped cut-offs. With auto-naming off, `high` is out of reach.
    pub fn shipped() -> Self {
        Self { high: if calibrated::HIGH_ENABLED { calibrated::T_HI } else { f32::INFINITY }, mid: calibrated::T_MID }
    }

    pub fn band(&self, score: f32) -> Option<Band> {
        if score >= self.high {
            Some(Band::High)
        } else if score >= self.mid {
            Some(Band::Mid)
        } else {
            None
        }
    }
}

/// One speaker's voice in one meeting.
#[derive(Debug, Clone, PartialEq)]
pub struct Voiceprint {
    /// L2-normalised.
    pub embedding: Vec<f32>,
    /// Seconds of speech (in clips of at least [`MIN_CLIP_SECONDS`]) behind it.
    pub seconds: f32,
}

/// The centroid of a speaker's clips `(embedding, seconds)`, or `None` when
/// the speaker has under [`MIN_SPEAKER_SECONDS`] of usable speech.
pub fn centroid<'a>(clips: impl IntoIterator<Item = (&'a [f32], f32)>) -> Option<Voiceprint> {
    let mut sum: Vec<f32> = Vec::new();
    let mut seconds = 0.0f32;
    for (embedding, secs) in clips {
        if secs < MIN_CLIP_SECONDS || embedding.is_empty() {
            continue;
        }
        if sum.is_empty() {
            sum = vec![0.0; embedding.len()];
        }
        if embedding.len() != sum.len() {
            continue;
        }
        for (acc, x) in sum.iter_mut().zip(normalize(embedding)) {
            *acc += x * secs;
        }
        seconds += secs;
    }
    if seconds < MIN_SPEAKER_SECONDS {
        return None;
    }
    Some(Voiceprint { embedding: normalize(&sum), seconds })
}

/// One centroid per speaker key of a meeting's history. `speaker_of` maps an
/// utterance's live cluster to the speaker it ended up as (after the merges);
/// utterances without a speaker or an embedding are skipped.
pub fn centroids_by_speaker<K: Ord + Clone>(
    history: &[LabelledUtterance],
    speaker_of: impl Fn(&LabelledUtterance) -> Option<K>,
) -> BTreeMap<K, Voiceprint> {
    let mut groups: BTreeMap<K, Vec<(&[f32], f32)>> = BTreeMap::new();
    for u in history {
        if let (Some(key), Some(embedding)) = (speaker_of(u), u.embedding.as_deref()) {
            groups.entry(key).or_default().push((embedding, u.seconds));
        }
    }
    groups.into_iter().filter_map(|(key, clips)| centroid(clips).map(|v| (key, v))).collect()
}

/// An embedding as stored: `f32` little endian, no header.
pub fn to_blob(embedding: &[f32]) -> Vec<u8> {
    embedding.iter().flat_map(|x| x.to_le_bytes()).collect()
}

/// The embedding in a stored blob; `None` when it is not a whole number of floats.
pub fn from_blob(blob: &[u8]) -> Option<Vec<f32>> {
    if blob.is_empty() || !blob.len().is_multiple_of(4) {
        return None;
    }
    let (words, _) = blob.as_chunks::<4>();
    Some(words.iter().map(|b| f32::from_le_bytes(*b)).collect())
}

/// What is known about one person's voice.
#[derive(Debug, Clone, Default)]
pub struct PersonPrints {
    pub id: String,
    pub positives: Vec<Vec<f32>>,
    pub rejects: Vec<Vec<f32>>,
    /// Added to the score (the calendar bonus), 0 when none.
    pub bonus: f32,
}

/// The mean of the [`TOP_K`] best cosines of `speaker` to the person's positive
/// prints; `None` when the person has no prints.
pub fn similarity(speaker: &[f32], positives: &[Vec<f32>]) -> Option<f32> {
    if positives.is_empty() {
        return None;
    }
    let mut sims: Vec<f32> = positives.iter().map(|p| cosine(speaker, p)).collect();
    sims.sort_by(|a, b| b.total_cmp(a));
    sims.truncate(TOP_K);
    Some(sims.iter().sum::<f32>() / sims.len() as f32)
}

/// The score of `speaker` against `person`: [`similarity`], plus the person's
/// bonus. `None` when the person has no prints, or when the speaker is at least
/// as close to one of the person's reject prints as to their prints (less
/// [`REJECT_MARGIN`]): the user already said "not this person".
pub fn score(speaker: &[f32], person: &PersonPrints) -> Option<f32> {
    score_with(speaker, person, &[])
}

/// [`score`] with more reject prints than the person has stored (the ones the user gave during this meeting).
pub fn score_with(speaker: &[f32], person: &PersonPrints, extra_rejects: &[Vec<f32>]) -> Option<f32> {
    let similarity = similarity(speaker, &person.positives)?;
    if person.rejects.iter().chain(extra_rejects).any(|r| cosine(speaker, r) >= similarity - REJECT_MARGIN) {
        return None;
    }
    Some(similarity + person.bonus)
}

/// A speaker of the meeting matched with a person.
#[derive(Debug, Clone, PartialEq)]
pub struct Match {
    /// Index into the `speakers` given to [`assign`].
    pub speaker: usize,
    /// Index into the `people` given to [`assign`].
    pub person: usize,
    pub score: f32,
    pub band: Band,
}

/// Matches the speakers of one meeting with people, one to one: the highest
/// score first, each person and each speaker used at most once. Only pairs that
/// reach a band are returned.
pub fn assign(speakers: &[Vec<f32>], people: &[PersonPrints], thresholds: Thresholds) -> Vec<Match> {
    assign_scored(speakers.len(), people.len(), thresholds, |s, p| score(&speakers[s], &people[p]))
}

/// [`assign`] over a score function `(speaker, person) -> score` (none: not a candidate), for callers
/// whose scores depend on more than the person's prints (the live matcher adds the rejects of this meeting).
pub fn assign_scored(speakers: usize, people: usize, thresholds: Thresholds, score_of: impl Fn(usize, usize) -> Option<f32>) -> Vec<Match> {
    let mut pairs: Vec<Match> = Vec::new();
    for s in 0..speakers {
        for p in 0..people {
            if let Some(score) = score_of(s, p) {
                if let Some(band) = thresholds.band(score) {
                    pairs.push(Match { speaker: s, person: p, score, band });
                }
            }
        }
    }
    pairs.sort_by(|a, b| b.score.total_cmp(&a.score).then(a.speaker.cmp(&b.speaker)).then(a.person.cmp(&b.person)));
    let (mut speaker_used, mut person_used) = (vec![false; speakers], vec![false; people]);
    let mut out = Vec::new();
    for pair in pairs {
        if speaker_used[pair.speaker] || person_used[pair.person] {
            continue;
        }
        speaker_used[pair.speaker] = true;
        person_used[pair.person] = true;
        out.push(pair);
    }
    out.sort_by_key(|m| m.speaker);
    out
}

// ---------------------------------------------------------------- the review: ranking, verdicts, confidence

/// How far the best person must lead the second one (in score) for a match to be "clear". Within it, both are
/// offered ("Alice or Bob?") and nobody is named. A starting value: the calibration run (`eval_memory.rs`) needs
/// the AMI/VoxConverse audio, which is not shipped, so it is not re-measured here; on the owner's real prints
/// (45e04b95 S1: Lucia Dettori 0.73, Bamshad 0.73) it separates the ties the thresholds alone get wrong.
pub const CLOSE_MARGIN: f32 = 0.10;

/// The cut-offs of the percentage a score is shown as: `(score, percent)`, piecewise linear between them and
/// clamped at both ends. 0.55 and 0.70 are [`calibrated::T_MID`] and [`calibrated::T_HI`].
pub const PCT_CUTS: [(f32, f32); 4] = [(0.30, 0.0), (calibrated::T_MID, 50.0), (calibrated::T_HI, 80.0), (0.90, 100.0)];

/// A score as a percentage of confidence in the match (0 to 100).
pub fn pct_of(score: f32) -> u8 {
    let [first, .., last] = PCT_CUTS;
    if score <= first.0 {
        return first.1 as u8;
    }
    if score >= last.0 {
        return last.1 as u8;
    }
    for pair in PCT_CUTS.windows(2) {
        let ((x0, y0), (x1, y1)) = (pair[0], pair[1]);
        if score <= x1 {
            return (y0 + (y1 - y0) * (score - x0) / (x1 - x0)).round() as u8;
        }
    }
    last.1 as u8
}

/// What the best two scores of a speaker say.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Verdict {
    /// One person leads: the best score is at least [`calibrated::T_MID`] and the second is below it or [`CLOSE_MARGIN`] behind.
    Clear,
    /// Two people are within [`CLOSE_MARGIN`] of each other, both at least [`calibrated::T_MID`]: never named by the app.
    Close,
    /// Nobody reaches [`calibrated::T_MID`].
    None,
}

/// The verdict for the best score `s1` and the second best `s2` (if any; `s1 >= s2`).
pub fn verdict(s1: Option<f32>, s2: Option<f32>) -> Verdict {
    let Some(s1) = s1.filter(|s| *s >= calibrated::T_MID) else { return Verdict::None };
    match s2 {
        Some(s2) if s2 >= calibrated::T_MID && s1 - s2 < CLOSE_MARGIN => Verdict::Close,
        _ => Verdict::Clear,
    }
}

/// The people a speaker is most like, best first (at most `top`), each person once: the score of [`score_with`]
/// (so a person the user rejected for this voice is left out). Only people with prints have a score.
pub fn rank(speaker: &[f32], people: &[PersonPrints], extra_rejects: &[Vec<f32>], top: usize) -> Vec<(usize, f32)> {
    let mut scored: Vec<(usize, f32)> = people.iter().enumerate().filter_map(|(i, p)| score_with(speaker, p, extra_rejects).map(|s| (i, s))).collect();
    scored.sort_by(|a, b| b.1.total_cmp(&a.1).then(a.0.cmp(&b.0)));
    scored.truncate(top);
    scored
}

/// A pair of speakers of one meeting that sound like one person.
#[derive(Debug, Clone, PartialEq)]
pub struct SamePair {
    pub a: usize,
    pub b: usize,
    pub score: f32,
}

/// The least cosine of a pair of speakers of the same meeting to be taken for one voice.
pub const SAME_VOICE_MIN: f32 = 0.80;
/// How far a pair must be above each speaker's best cosine to any third speaker of the meeting.
pub const SAME_VOICE_LEAD: f32 = 0.10;

/// Speakers of one meeting that are one voice split in two (relative rule): `cos(a, b) >= 0.80`, and it is at
/// least 0.10 above the best cosine of `a`, and of `b`, to every other speaker of the meeting. A plain threshold
/// would flag about half of all pairs in a meeting of people who sound alike; the lead keeps only the pair that
/// is clearly closer to each other than to anyone else. With only two speakers there is no third to compare.
pub fn same_voice_pairs(prints: &[Vec<f32>]) -> Vec<SamePair> {
    let n = prints.len();
    let cos: Vec<Vec<f32>> = (0..n).map(|i| (0..n).map(|j| if i == j { 1.0 } else { cosine(&prints[i], &prints[j]) }).collect()).collect();
    let best_other = |i: usize, not: usize| (0..n).filter(|&k| k != i && k != not).map(|k| cos[i][k]).fold(f32::NEG_INFINITY, f32::max);
    let mut out = Vec::new();
    for (a, row) in cos.iter().enumerate() {
        for (b, &s) in row.iter().enumerate().skip(a + 1) {
            if s >= SAME_VOICE_MIN && s - best_other(a, b) >= SAME_VOICE_LEAD && s - best_other(b, a) >= SAME_VOICE_LEAD {
                out.push(SamePair { a, b, score: s });
            }
        }
    }
    out
}

/// The voiceprint of two speakers that turn out to be one: the seconds-weighted mean of the two, normalised.
pub fn merge_prints(a: &Voiceprint, b: &Voiceprint) -> Voiceprint {
    if a.embedding.len() != b.embedding.len() {
        return if a.seconds >= b.seconds { a.clone() } else { b.clone() };
    }
    let sum: Vec<f32> = a.embedding.iter().zip(&b.embedding).map(|(x, y)| x * a.seconds + y * b.seconds).collect();
    Voiceprint { embedding: normalize(&sum), seconds: a.seconds + b.seconds }
}

/// Most seconds one meeting counts for in a person's confidence.
pub const CONFIDENCE_SECONDS_PER_PRINT: f32 = 60.0;
/// Seconds of speech at which the seconds part of the confidence is full.
pub const CONFIDENCE_SECONDS_FULL: f32 = 240.0;
/// The mean cosine between a person's prints at which the agreement part starts, and the one at which it is full
/// (0.55 is [`calibrated::T_MID`]; 0.85 is about the lower bound of same-person pairs from true segments).
pub const AGREEMENT_FROM: f32 = 0.55;
pub const AGREEMENT_FULL: f32 = 0.85;

/// How well NexQ knows a person's voice.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Confidence {
    /// 0 to 100.
    pub percent: u8,
    /// Positive prints (at most [`MAX_POSITIVE`]).
    pub samples: usize,
    /// Seconds of speech that count: each print at most [`CONFIDENCE_SECONDS_PER_PRINT`].
    pub seconds: f32,
    /// 0 to 100: how much the prints agree with each other (0 at a mean cosine of 0.55, 100 at 0.85). `None` under two prints.
    pub agreement: Option<f32>,
}

/// The confidence in a person's voice from their positive prints `(embedding, seconds)`: 50% how many prints
/// (of 8), 25% how much speech (of 240 s, a meeting counting at most 60 s), 25% how well the prints agree
/// (needs two). One print can never give more than 31%; each further meeting adds about 6 for the count, up to
/// 6 for the speech, and the agreement. The percentage is rounded half to even (12.5 is 12).
pub fn confidence(prints: &[(&[f32], f32)]) -> Confidence {
    let samples = prints.len().min(MAX_POSITIVE);
    let seconds: f32 = prints.iter().map(|(_, s)| s.clamp(0.0, CONFIDENCE_SECONDS_PER_PRINT)).sum();
    let agreement = (prints.len() >= 2).then(|| {
        let mut sum = 0.0f32;
        let mut pairs = 0u32;
        for i in 0..prints.len() {
            for j in i + 1..prints.len() {
                sum += cosine(prints[i].0, prints[j].0);
                pairs += 1;
            }
        }
        ((sum / pairs as f32 - AGREEMENT_FROM) / (AGREEMENT_FULL - AGREEMENT_FROM)).clamp(0.0, 1.0)
    });
    let count = samples as f32 / MAX_POSITIVE as f32;
    let speech = seconds.min(CONFIDENCE_SECONDS_FULL) / CONFIDENCE_SECONDS_FULL;
    let percent = (100.0 * (0.50 * count + 0.25 * speech + 0.25 * agreement.unwrap_or(0.0))).round_ties_even().clamp(0.0, 100.0) as u8;
    Confidence { percent, samples, seconds, agreement: agreement.map(|g| (g * 100.0).round_ties_even()) }
}

/// A stored positive print, as far as eviction needs to know it.
#[derive(Debug, Clone)]
pub struct StoredPrint {
    pub id: i64,
    pub embedding: Vec<f32>,
    pub is_anchor: bool,
}

/// The print to drop to make room for one more positive print: none while there
/// is room; else the non-anchor print that is on average closest to the person's
/// other prints (the most redundant one). `None` also when every print is an
/// anchor (cannot happen under the cap, kept safe).
pub fn print_to_evict(prints: &[StoredPrint]) -> Option<i64> {
    if prints.len() < MAX_POSITIVE {
        return None;
    }
    prints
        .iter()
        .filter(|p| !p.is_anchor)
        .map(|p| {
            let others: Vec<f32> = prints.iter().filter(|o| o.id != p.id).map(|o| cosine(&p.embedding, &o.embedding)).collect();
            let mean = if others.is_empty() { 0.0 } else { others.iter().sum::<f32>() / others.len() as f32 };
            (p.id, mean)
        })
        .max_by(|a, b| a.1.total_cmp(&b.1).then(b.0.cmp(&a.0)))
        .map(|(id, _)| id)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A unit vector at `angle` degrees in the first two dimensions.
    fn at(angle: f32) -> Vec<f32> {
        let a = angle.to_radians();
        vec![a.cos(), a.sin(), 0.0]
    }

    fn utt(speaker: usize, angle: f32, seconds: f32) -> LabelledUtterance {
        LabelledUtterance { start_ms: 0, end_ms: (seconds * 1000.0) as u64, speaker: Some(speaker), new_speaker: false, embedding: Some(at(angle)), seconds }
    }

    fn person(id: &str, positives: &[f32], rejects: &[f32]) -> PersonPrints {
        PersonPrints { id: id.into(), positives: positives.iter().map(|a| at(*a)).collect(), rejects: rejects.iter().map(|a| at(*a)).collect(), bonus: 0.0 }
    }

    const BANDS: Thresholds = Thresholds { high: 0.9, mid: 0.7 };

    #[test]
    fn a_centroid_needs_ten_seconds_of_clips_of_at_least_1_2_seconds() {
        // 8 s in long clips plus lots of short ones: the short ones do not count.
        let h: Vec<_> = vec![utt(0, 0.0, 4.0), utt(0, 0.0, 4.0), utt(0, 0.0, 1.0), utt(0, 0.0, 1.0), utt(0, 0.0, 1.0)];
        assert!(centroids_by_speaker(&h, |u| u.speaker).is_empty());
        let h: Vec<_> = vec![utt(0, 0.0, 4.0), utt(0, 0.0, 4.0), utt(0, 0.0, 2.0)];
        let c = centroids_by_speaker(&h, |u| u.speaker);
        assert_eq!(c.len(), 1);
        assert!((c[&0].seconds - 10.0).abs() < 1e-4);
    }

    #[test]
    fn a_centroid_is_the_seconds_weighted_mean_and_is_normalised() {
        let h = vec![utt(0, 0.0, 9.0), utt(0, 90.0, 3.0)];
        let c = &centroids_by_speaker(&h, |u| u.speaker)[&0];
        let norm: f32 = c.embedding.iter().map(|x| x * x).sum::<f32>().sqrt();
        assert!((norm - 1.0).abs() < 1e-5);
        // Direction of (9, 3): atan(3/9) = 18.43 degrees.
        let angle = c.embedding[1].atan2(c.embedding[0]).to_degrees();
        assert!((angle - 18.43).abs() < 0.1, "{angle}");
    }

    #[test]
    fn utterances_without_a_speaker_or_an_embedding_are_left_out() {
        let mut none = utt(0, 0.0, 20.0);
        none.speaker = None;
        let mut bare = utt(0, 0.0, 20.0);
        bare.embedding = None;
        assert!(centroids_by_speaker(&[none, bare], |u| u.speaker).is_empty());
    }

    #[test]
    fn the_speaker_key_can_be_remapped_after_merges() {
        let h = vec![utt(0, 0.0, 6.0), utt(2, 4.0, 6.0)];
        let c = centroids_by_speaker(&h, |u| u.speaker.map(|s| if s == 2 { 0 } else { s }));
        assert_eq!(c.len(), 1);
        assert!((c[&0].seconds - 12.0).abs() < 1e-4);
    }

    #[test]
    fn blobs_round_trip_and_reject_garbage() {
        let v = vec![0.5f32, -0.25, 1.0];
        assert_eq!(from_blob(&to_blob(&v)), Some(v));
        assert_eq!(from_blob(&[]), None);
        assert_eq!(from_blob(&[1, 2, 3]), None);
    }

    #[test]
    fn the_score_is_the_mean_of_the_top_three() {
        let p = person("a", &[0.0, 10.0, 20.0, 80.0], &[]);
        let s = score(&at(0.0), &p).unwrap();
        let expected = (1.0 + 10f32.to_radians().cos() + 20f32.to_radians().cos()) / 3.0;
        assert!((s - expected).abs() < 1e-5, "{s} vs {expected}");
        assert_eq!(score(&at(0.0), &person("none", &[], &[])), None, "a person without prints has no score");
    }

    #[test]
    fn a_reject_print_close_to_the_speaker_skips_the_person() {
        // Speaker at 0; the person's print at 20 degrees (score 0.94); a reject at 5 degrees is closer.
        let p = person("a", &[20.0], &[5.0]);
        assert_eq!(score(&at(0.0), &p), None);
        // A reject far away does not matter.
        let p = person("a", &[20.0], &[90.0]);
        assert!(score(&at(0.0), &p).is_some());
        // Within the margin counts as rejected: reject 0.02 below the score is still skipped.
        let sim = 20f32.to_radians().cos();
        let angle = (sim - 0.015).acos().to_degrees();
        let p = person("a", &[20.0], &[angle]);
        assert_eq!(score(&at(0.0), &p), None);
        let angle = (sim - 0.05).acos().to_degrees();
        let p = person("a", &[20.0], &[angle]);
        assert!(score(&at(0.0), &p).is_some());
    }

    #[test]
    fn the_calendar_bonus_adds_to_the_score() {
        let mut p = person("a", &[25.0], &[]);
        let plain = score(&at(0.0), &p).unwrap();
        p.bonus = CALENDAR_BONUS;
        assert!((score(&at(0.0), &p).unwrap() - plain - 0.03).abs() < 1e-6);
    }

    #[test]
    fn bands_follow_the_thresholds() {
        assert_eq!(BANDS.band(0.95), Some(Band::High));
        assert_eq!(BANDS.band(0.9), Some(Band::High));
        assert_eq!(BANDS.band(0.8), Some(Band::Mid));
        assert_eq!(BANDS.band(0.69), None);
        let off = Thresholds { high: f32::INFINITY, mid: 0.7 };
        assert_eq!(off.band(0.99), Some(Band::Mid), "with auto-naming off nothing is High");
    }

    #[test]
    fn assignment_is_one_to_one_highest_score_first() {
        // Two speakers both closest to person A; the closer one gets A, the other falls to B (still above MID).
        let speakers = vec![at(0.0), at(10.0)];
        let people = vec![person("A", &[1.0], &[]), person("B", &[35.0], &[])];
        let m = assign(&speakers, &people, BANDS);
        assert_eq!(m.len(), 2, "{m:?}");
        assert_eq!((m[0].speaker, m[0].person), (0, 0));
        assert_eq!((m[1].speaker, m[1].person), (1, 1));
        // With only A known, the second speaker stays unnamed.
        let m = assign(&speakers, &people[..1], BANDS);
        assert_eq!(m.len(), 1);
        assert_eq!(m[0].speaker, 0);
    }

    #[test]
    fn a_person_is_never_used_twice_even_when_both_speakers_score_high() {
        let speakers = vec![at(0.0), at(2.0)];
        let people = vec![person("A", &[1.0], &[])];
        let m = assign(&speakers, &people, BANDS);
        assert_eq!(m.len(), 1);
    }

    #[test]
    fn rejected_people_are_skipped_in_the_assignment() {
        let speakers = vec![at(0.0)];
        let people = vec![person("A", &[5.0], &[1.0]), person("B", &[30.0], &[])];
        let m = assign(&speakers, &people, BANDS);
        assert_eq!(m.len(), 1);
        assert_eq!(m[0].person, 1, "A is rejected for this voice, B takes it");
    }

    #[test]
    fn the_percentage_follows_the_cuts_and_is_clamped() {
        assert_eq!(pct_of(0.10), 0);
        assert_eq!(pct_of(0.30), 0);
        assert_eq!(pct_of(0.425), 25, "halfway between 0.30 and 0.55");
        assert_eq!(pct_of(0.55), 50);
        assert_eq!(pct_of(0.625), 65);
        assert_eq!(pct_of(0.70), 80);
        assert_eq!(pct_of(0.80), 90);
        assert_eq!(pct_of(0.90), 100);
        assert_eq!(pct_of(1.0), 100);
        let mut last = 0;
        for i in 0..=100 {
            let p = pct_of(i as f32 / 100.0);
            assert!(p >= last, "the percentage never goes down as the score goes up");
            last = p;
        }
    }

    #[test]
    fn the_verdict_is_clear_close_or_none_by_the_margin() {
        assert_eq!(verdict(None, None), Verdict::None);
        assert_eq!(verdict(Some(0.54), Some(0.40)), Verdict::None, "below T_MID");
        assert_eq!(verdict(Some(0.80), None), Verdict::Clear);
        assert_eq!(verdict(Some(0.80), Some(0.50)), Verdict::Clear, "the second is below T_MID");
        assert_eq!(verdict(Some(0.80), Some(0.69)), Verdict::Clear, "11 points ahead");
        assert_eq!(verdict(Some(0.80), Some(0.71)), Verdict::Close, "9 points ahead");
        assert_eq!(verdict(Some(0.73), Some(0.73)), Verdict::Close, "an exact tie is never clear");
        assert_eq!(verdict(Some(0.56), Some(0.55)), Verdict::Close);
    }

    #[test]
    fn ranking_gives_each_person_once_best_first_and_honours_rejects() {
        let people = vec![person("far", &[80.0], &[]), person("near", &[5.0], &[]), person("mid", &[30.0, 31.0], &[]), person("rejected", &[2.0], &[1.0])];
        let top = rank(&at(0.0), &people, &[], 2);
        assert_eq!(top.iter().map(|(i, _)| people[*i].id.as_str()).collect::<Vec<_>>(), ["near", "mid"], "the rejected person is skipped");
        assert!(top[0].1 > top[1].1);
        assert_eq!(rank(&at(0.0), &people, &[], 10).len(), 3);
        // A reject given during the meeting counts like a stored one.
        let top = rank(&at(0.0), &people, &[at(25.0)], 5);
        assert_eq!(top.iter().map(|(i, _)| people[*i].id.as_str()).collect::<Vec<_>>(), ["near"], "the reject is closer to the speaker than to the rest");
    }

    #[test]
    fn two_speakers_much_closer_to_each_other_than_to_anyone_are_one_voice() {
        // 0 and 10 degrees (cos 0.985) with a third far away.
        let prints = vec![at(0.0), at(10.0), at(70.0)];
        let pairs = same_voice_pairs(&prints);
        assert_eq!(pairs.len(), 1);
        assert_eq!((pairs[0].a, pairs[0].b), (0, 1));
        // Only two speakers: no third to compare with.
        assert_eq!(same_voice_pairs(&prints[..2]).len(), 1);
        // Everyone alike (the owner's d108e747): a pair is above 0.80 but not clearly above the others.
        let alike = vec![at(0.0), at(8.0), at(14.0), at(20.0)];
        assert!(same_voice_pairs(&alike).is_empty(), "{:?}", same_voice_pairs(&alike));
        // Not alike enough.
        assert!(same_voice_pairs(&[at(0.0), at(50.0)]).is_empty());
    }

    #[test]
    fn merged_prints_are_the_seconds_weighted_normalised_mean() {
        let merged = merge_prints(&Voiceprint { embedding: at(0.0), seconds: 30.0 }, &Voiceprint { embedding: at(90.0), seconds: 10.0 });
        assert!((merged.seconds - 40.0).abs() < 1e-4);
        let angle = merged.embedding[1].atan2(merged.embedding[0]).to_degrees();
        assert!((angle - 18.43).abs() < 0.1, "{angle}");
        let norm: f32 = merged.embedding.iter().map(|x| x * x).sum::<f32>().sqrt();
        assert!((norm - 1.0).abs() < 1e-5);
    }

    fn conf(angles_seconds: &[(f32, f32)]) -> Confidence {
        let owned: Vec<(Vec<f32>, f32)> = angles_seconds.iter().map(|(a, s)| (at(*a), *s)).collect();
        let borrowed: Vec<(&[f32], f32)> = owned.iter().map(|(e, s)| (e.as_slice(), *s)).collect();
        confidence(&borrowed)
    }

    #[test]
    fn one_print_never_gives_more_than_31_percent_and_a_minute_gives_12() {
        let c = conf(&[(0.0, 60.0)]);
        assert_eq!(c.percent, 12, "12.5 rounds half to even");
        assert_eq!((c.samples, c.seconds, c.agreement), (1, 60.0, None));
        let c = conf(&[(0.0, 600.0)]);
        assert_eq!(c.seconds, 60.0, "one meeting counts for at most 60 s");
        assert_eq!(c.percent, 12);
        assert_eq!(conf(&[(0.0, 30.0)]).percent, 9, "9.4");
        assert_eq!(conf(&[]).percent, 0);
    }

    #[test]
    fn confidence_grows_with_prints_seconds_and_agreement() {
        // The owner's You: three prints, 159 s, agreeing at about 0.80: 56%.
        let a = 36.87f32; // cos 0.80 between the ends at this spacing
        let three = conf(&[(0.0, 60.0), (a, 60.0), (a / 2.0, 39.0)]);
        assert_eq!(three.samples, 3);
        assert!((three.seconds - 159.0).abs() < 1e-3);
        assert!((50..=62).contains(&three.percent), "{}", three.percent);
        assert!(three.agreement.unwrap() > 60.0);
        // The same prints when they disagree (orthogonal): less.
        let apart = conf(&[(0.0, 60.0), (90.0, 60.0), (180.0, 39.0)]);
        assert!(apart.percent < three.percent);
        assert_eq!(apart.agreement, Some(0.0));
        // Eight agreeing prints of a minute: full marks.
        let full = conf(&(0..8).map(|i| (i as f32 * 0.5, 60.0)).collect::<Vec<_>>());
        assert_eq!(full.percent, 100);
        // More prints never lower it.
        let mut last = 0;
        for n in 1..=8 {
            let c = conf(&(0..n).map(|i| (i as f32, 40.0)).collect::<Vec<_>>());
            assert!(c.percent >= last);
            last = c.percent;
        }
    }

    fn stored(id: i64, angle: f32, anchor: bool) -> StoredPrint {
        StoredPrint { id, embedding: at(angle), is_anchor: anchor }
    }

    #[test]
    fn nothing_is_evicted_while_there_is_room() {
        let prints: Vec<_> = (0..7).map(|i| stored(i, i as f32, i < 2)).collect();
        assert_eq!(print_to_evict(&prints), None);
    }

    #[test]
    fn the_most_redundant_non_anchor_print_is_evicted_and_anchors_stay() {
        // Eight prints: ids 0 and 1 are anchors at 0 and 80 degrees; the rest cluster near 40 except id 7 at 60.
        let mut prints = vec![stored(0, 0.0, true), stored(1, 80.0, true)];
        for (id, angle) in [(2, 40.0), (3, 41.0), (4, 42.0), (5, 39.0), (6, 40.5), (7, 60.0)] {
            prints.push(stored(id, angle, false));
        }
        let evicted = print_to_evict(&prints).unwrap();
        assert!([2, 3, 4, 5, 6].contains(&evicted), "evicted {evicted}");
        assert_ne!(evicted, 7, "the odd one out is the most useful");
        // Even when an anchor is the most similar to the rest, it is kept.
        let mut prints: Vec<_> = (0..8).map(|i| stored(i, 40.0 + i as f32 * 0.1, i < 2)).collect();
        prints[7].embedding = at(10.0);
        let evicted = print_to_evict(&prints).unwrap();
        assert!(evicted >= 2, "never an anchor: {evicted}");
    }
}
