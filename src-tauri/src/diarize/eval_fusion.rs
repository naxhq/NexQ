//! Deepgram + local speaker fusion evaluation.
//!
//! Scores, on the same files and with the same scorer as `eval.rs`, five
//! ways of naming who spoke: the local pipeline alone, Deepgram's diarization
//! alone, fusion as `fusion.rs` does it, and a few fusions that put Deepgram's
//! labels to work inside the local clustering. The real run is `#[ignore]`d:
//! it needs the speaker model, the audio + RTTM directories, a cache
//! directory for Deepgram's answers and (to send anything) the key in the
//! credential store. See [`real::fusion_eval`] for the environment variables.
//!
//! The helpers up here are pure and tested in a plain `cargo test --lib`.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

use super::cluster::{cosine, normalize};
use super::eval::{merge_turns, score, Der, Turn};

/// Hard stop for the audio sent to Deepgram over the whole evaluation, in minutes.
pub const MINUTES_CAP: f64 = 400.0;
/// A hypothesis speaker counts toward the speaker count with at least this much speech.
pub const COUNT_MIN_SECONDS: f64 = 3.0;

// ---------------------------------------------------------------------------
// Deepgram's answer
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, PartialEq)]
pub struct DgWord {
    pub start: f64,
    pub end: f64,
    pub speaker: Option<u32>,
}

/// One utterance of a pre-recorded response (what a transcript line is made of).
#[derive(Debug, Clone, PartialEq)]
pub struct DgLine {
    pub start: f64,
    pub end: f64,
    pub speaker: Option<u32>,
}

#[derive(Debug, Clone, Default)]
pub struct DgParsed {
    pub words: Vec<DgWord>,
    pub lines: Vec<DgLine>,
    /// What Deepgram says it billed (`metadata.duration`), seconds.
    pub duration_s: f64,
}

fn number(v: &serde_json::Value, key: &str) -> Option<f64> {
    v.get(key).and_then(|x| x.as_f64())
}

/// Words and utterances of a pre-recorded response, in the order Deepgram gave them.
pub fn parse_response(body: &str) -> Result<DgParsed, String> {
    let v: serde_json::Value = serde_json::from_str(body).map_err(|e| format!("not JSON: {e}"))?;
    let results = v.get("results").ok_or("no results")?;
    let words = results
        .pointer("/channels/0/alternatives/0/words")
        .and_then(|w| w.as_array())
        .map(|ws| {
            ws.iter()
                .filter_map(|w| {
                    Some(DgWord { start: number(w, "start")?, end: number(w, "end")?, speaker: w.get("speaker").and_then(|s| s.as_u64()).map(|s| s as u32) })
                })
                .collect()
        })
        .unwrap_or_default();
    let lines = results
        .get("utterances")
        .and_then(|u| u.as_array())
        .map(|us| {
            us.iter()
                .filter_map(|u| {
                    Some(DgLine { start: number(u, "start")?, end: number(u, "end")?, speaker: u.get("speaker").and_then(|s| s.as_u64()).map(|s| s as u32) })
                })
                .collect()
        })
        .unwrap_or_default();
    let duration_s = v.pointer("/metadata/duration").and_then(|d| d.as_f64()).unwrap_or(0.0);
    Ok(DgParsed { words, lines, duration_s })
}

/// A stretch of one Deepgram speaker.
#[derive(Debug, Clone, PartialEq)]
pub struct Unit {
    pub start: f64,
    pub end: f64,
    pub speaker: u32,
}

/// Consecutive words of one speaker with gaps of at most `max_gap_s` between them.
pub fn word_units(words: &[DgWord], max_gap_s: f64) -> Vec<Unit> {
    let mut out: Vec<Unit> = Vec::new();
    for w in words {
        let Some(speaker) = w.speaker else { continue };
        match out.last_mut() {
            Some(last) if last.speaker == speaker && w.start - last.end <= max_gap_s => last.end = last.end.max(w.end),
            _ => out.push(Unit { start: w.start, end: w.end, speaker }),
        }
    }
    out
}

/// Cuts a unit into equal parts of at most `max_len_s` (the local pipeline never embeds more than 3 s at once).
pub fn split_unit(unit: &Unit, max_len_s: f64) -> Vec<Unit> {
    let len = unit.end - unit.start;
    let parts = (len / max_len_s).ceil().max(1.0) as usize;
    let step = len / parts as f64;
    (0..parts).map(|i| Unit { start: unit.start + step * i as f64, end: unit.start + step * (i + 1) as f64, speaker: unit.speaker }).collect()
}

/// The Deepgram speaker with the most word time inside `[start_s, end_s]`.
/// `words` must be in time order.
pub fn dominant_speaker(words: &[DgWord], start_s: f64, end_s: f64) -> Option<u32> {
    let first = words.partition_point(|w| w.end <= start_s);
    let mut totals: Vec<(u32, f64)> = Vec::new();
    for w in &words[first..] {
        if w.start >= end_s {
            break;
        }
        let Some(speaker) = w.speaker else { continue };
        let overlap = w.end.min(end_s) - w.start.max(start_s);
        if overlap <= 0.0 {
            continue;
        }
        match totals.iter_mut().find(|(s, _)| *s == speaker) {
            Some((_, t)) => *t += overlap,
            None => totals.push((speaker, overlap)),
        }
    }
    totals.into_iter().max_by(|a, b| a.1.total_cmp(&b.1).then(b.0.cmp(&a.0))).map(|(s, _)| s)
}

// ---------------------------------------------------------------------------
// Budget ledger
// ---------------------------------------------------------------------------

/// Minutes of audio sent to Deepgram, kept on disk so no rerun can lose count.
#[derive(Debug, Default, Clone, Serialize, Deserialize, PartialEq)]
pub struct Ledger {
    pub minutes_sent: f64,
    pub files: BTreeMap<String, f64>,
}

impl Ledger {
    pub fn allows(&self, minutes: f64, cap: f64) -> bool {
        self.minutes_sent + minutes <= cap + 1e-9
    }

    pub fn record(&mut self, id: &str, minutes: f64) {
        self.minutes_sent += minutes;
        *self.files.entry(id.to_string()).or_insert(0.0) += minutes;
    }
}

/// Dollars for `minutes` of audio: the Nova-3 pre-recorded rate, with or without the diarization add-on.
pub fn estimated_dollars(minutes: f64, with_diarization_addon: bool) -> f64 {
    minutes * (0.0043 + if with_diarization_addon { 0.0020 } else { 0.0 })
}

// ---------------------------------------------------------------------------
// Scoring helpers
// ---------------------------------------------------------------------------

/// How many speakers a hypothesis has: those with at least [`COUNT_MIN_SECONDS`] of speech.
pub fn count_speakers(turns: &[Turn], min_seconds: f64) -> usize {
    let mut totals: BTreeMap<&str, f64> = BTreeMap::new();
    for t in turns {
        *totals.entry(t.speaker.as_str()).or_insert(0.0) += t.end_s - t.start_s;
    }
    totals.values().filter(|s| **s >= min_seconds).count()
}

/// Turns from spans, unlabelled ones dropped, in time order.
pub fn turns_of(spans: impl IntoIterator<Item = (f64, f64, Option<String>)>) -> Vec<Turn> {
    let mut turns: Vec<Turn> =
        spans.into_iter().filter_map(|(s, e, l)| l.map(|speaker| Turn { start_s: s, end_s: e, speaker })).filter(|t| t.end_s > t.start_s).collect();
    turns.sort_by(|a, b| a.start_s.total_cmp(&b.start_s));
    merge_turns(&turns, 0.0)
}

/// One file scored: DER with and without overlap, and the speaker counts.
#[derive(Debug, Clone, Copy)]
pub struct Measure {
    pub overlap: Der,
    pub no_overlap: Der,
    pub hyp_speakers: usize,
    pub ref_speakers: usize,
}

pub fn measure(reference: &[Turn], hypothesis: &[Turn], seconds: f64) -> Measure {
    let ref_speakers = reference.iter().map(|t| t.speaker.as_str()).collect::<std::collections::BTreeSet<_>>().len();
    Measure {
        overlap: score(reference, hypothesis, seconds, 0.25, false),
        no_overlap: score(reference, hypothesis, seconds, 0.25, true),
        hyp_speakers: count_speakers(hypothesis, COUNT_MIN_SECONDS),
        ref_speakers,
    }
}

/// Measures added up over files.
#[derive(Debug, Default, Clone)]
pub struct Agg {
    pub overlap: Der,
    pub no_overlap: Der,
    pub files: usize,
    pub abs_count_error: f64,
    pub signed_count_error: f64,
    pub exact_count: usize,
}

impl Agg {
    pub fn add(&mut self, m: &Measure) {
        self.overlap.add(&m.overlap);
        self.no_overlap.add(&m.no_overlap);
        self.files += 1;
        let d = m.hyp_speakers as f64 - m.ref_speakers as f64;
        self.abs_count_error += d.abs();
        self.signed_count_error += d;
        self.exact_count += (m.hyp_speakers == m.ref_speakers) as usize;
    }

    pub fn row(&self) -> String {
        let t = self.overlap.total.max(1e-9);
        let n = self.files.max(1) as f64;
        format!(
            "{:.1} | {:.1} | {:.1} | {:.1} | {:.1} | {:.1} | {:.2} | {:+.2} | {}/{}",
            self.overlap.rate() * 100.0,
            self.no_overlap.rate() * 100.0,
            self.overlap.missed / t * 100.0,
            self.overlap.false_alarm / t * 100.0,
            self.overlap.confusion / t * 100.0,
            self.overlap.confusion / (t - self.overlap.missed).max(1e-9) * 100.0,
            self.abs_count_error / n,
            self.signed_count_error / n,
            self.exact_count,
            self.files
        )
    }
}

// ---------------------------------------------------------------------------
// Fusion variants (pure)
// ---------------------------------------------------------------------------

/// An embedding with a Deepgram label folded in: the cosine of two such vectors is
/// `(1 - gamma) * cos(embeddings) + gamma * [same Deepgram speaker]`, so ordinary clustering
/// treats two clips Deepgram put together as closer by `gamma`. `dims` is the number of
/// Deepgram speaker slots (one more is used for "no label").
pub fn augment(embedding: &[f32], deepgram: Option<u32>, gamma: f32, dims: usize) -> Vec<f32> {
    let gamma = gamma.clamp(0.0, 1.0);
    let (keep, add) = ((1.0 - gamma).sqrt(), gamma.sqrt());
    let mut out: Vec<f32> = normalize(embedding).into_iter().map(|x| x * keep).collect();
    let slot = deepgram.map_or(dims, |d| (d as usize).min(dims.saturating_sub(1)));
    let base = out.len();
    out.resize(base + dims + 1, 0.0);
    out[base + slot] = add;
    out
}

/// Average-linkage merging of a few weighted centroids (Deepgram speakers):
/// pairs whose cosine reaches `threshold` become one group. Returns a group number per input.
pub fn merge_by_centroid(centroids: &[(Vec<f32>, f32)], threshold: f32) -> Vec<usize> {
    struct Group {
        sum: Vec<f32>,
        weight: f32,
        members: Vec<usize>,
    }
    let mut groups: Vec<Group> = centroids
        .iter()
        .enumerate()
        .map(|(i, (c, w))| Group { sum: normalize(c).iter().map(|x| x * w.max(0.01)).collect(), weight: w.max(0.01), members: vec![i] })
        .collect();
    loop {
        let mut best: Option<(usize, usize, f32)> = None;
        for a in 0..groups.len() {
            for b in a + 1..groups.len() {
                let s = cosine(&groups[a].sum, &groups[b].sum);
                if best.is_none_or(|(_, _, bs)| s > bs) {
                    best = Some((a, b, s));
                }
            }
        }
        let Some((a, b, s)) = best else { break };
        if s < threshold {
            break;
        }
        let gb = groups.remove(b);
        let ga = &mut groups[a];
        for (x, y) in ga.sum.iter_mut().zip(&gb.sum) {
            *x += y;
        }
        ga.weight += gb.weight;
        ga.members.extend(gb.members);
    }
    let mut labels = vec![0usize; centroids.len()];
    for (g, group) in groups.iter().enumerate() {
        for &m in &group.members {
            labels[m] = g;
        }
    }
    labels
}

/// Moves a clip to another speaker's centroid when it is closer to it than to its own by at least `margin`.
/// `clips` are `(speaker slot, embedding)`; `centroids[slot]` is the unit-length centroid of that speaker
/// (None for a speaker without voiceprints). Returns the slot per clip.
pub fn reassign_by_margin(clips: &[(usize, &[f32])], centroids: &[Option<Vec<f32>>], margin: f32) -> Vec<usize> {
    clips
        .iter()
        .map(|&(own, e)| {
            let Some(Some(c)) = centroids.get(own) else { return own };
            let own_sim = cosine(c, e);
            let best = centroids
                .iter()
                .enumerate()
                .filter(|(i, c)| *i != own && c.is_some())
                .map(|(i, c)| (i, cosine(c.as_ref().unwrap(), e)))
                .max_by(|a, b| a.1.total_cmp(&b.1));
            match best {
                Some((i, sim)) if sim - own_sim >= margin => i,
                _ => own,
            }
        })
        .collect()
}

/// Local clusters that stand for one Deepgram speaker are one person: for each cluster the Deepgram
/// speaker with most of its speech (needs `min_seconds` of it and a `min_share` of the cluster's
/// labelled speech); clusters with the same home are merged into the lowest-numbered one.
/// `clips` are `(local cluster, Deepgram speaker, seconds)`. Returns `(from, into)` pairs.
pub fn merges_by_deepgram_majority(clips: &[(usize, u32, f32)], min_seconds: f32, min_share: f32) -> Vec<(usize, usize)> {
    let mut per_cluster: BTreeMap<usize, BTreeMap<u32, f32>> = BTreeMap::new();
    for &(c, d, s) in clips {
        *per_cluster.entry(c).or_default().entry(d).or_insert(0.0) += s;
    }
    let mut homes: BTreeMap<u32, Vec<usize>> = BTreeMap::new();
    for (c, speakers) in &per_cluster {
        let total: f32 = speakers.values().sum();
        let Some((d, s)) = speakers.iter().max_by(|a, b| a.1.total_cmp(b.1).then(b.0.cmp(a.0))) else { continue };
        if total >= min_seconds && *s / total >= min_share {
            homes.entry(*d).or_default().push(*c);
        }
    }
    let mut merges = Vec::new();
    for members in homes.values() {
        if let Some((&target, rest)) = members.split_first() {
            merges.extend(rest.iter().map(|&from| (from, target)));
        }
    }
    merges.sort_unstable();
    merges
}

#[cfg(test)]
mod tests {
    use super::*;

    const BODY: &str = r#"{"metadata":{"duration":12.5},"results":{"channels":[{"alternatives":[{"words":[
        {"word":"hi","start":0.5,"end":0.8,"speaker":0},
        {"word":"there","start":0.9,"end":1.3,"speaker":0},
        {"word":"hello","start":2.6,"end":3.0,"speaker":1},
        {"word":"again","start":3.1,"end":3.6,"speaker":0}]}]}],
        "utterances":[{"start":0.5,"end":1.3,"transcript":"hi there","speaker":0},{"start":2.6,"end":3.0,"transcript":"hello","speaker":1}]}}"#;

    #[test]
    fn a_response_gives_words_lines_and_the_billed_duration() {
        let p = parse_response(BODY).unwrap();
        assert_eq!(p.words.len(), 4);
        assert_eq!(p.lines, vec![DgLine { start: 0.5, end: 1.3, speaker: Some(0) }, DgLine { start: 2.6, end: 3.0, speaker: Some(1) }]);
        assert_eq!(p.duration_s, 12.5);
        assert!(parse_response("nope").is_err());
        assert!(parse_response("{}").is_err());
    }

    #[test]
    fn words_group_into_units_by_speaker_and_gap() {
        let p = parse_response(BODY).unwrap();
        let units = word_units(&p.words, 0.5);
        assert_eq!(
            units,
            vec![
                Unit { start: 0.5, end: 1.3, speaker: 0 },
                Unit { start: 2.6, end: 3.0, speaker: 1 },
                Unit { start: 3.1, end: 3.6, speaker: 0 }
            ]
        );
        // A wide enough gap joins the two speaker-0 stretches only if nobody speaks between them.
        assert_eq!(word_units(&p.words, 5.0).len(), 3);
        let one = word_units(&[DgWord { start: 0.0, end: 1.0, speaker: Some(2) }, DgWord { start: 3.0, end: 4.0, speaker: Some(2) }], 2.5);
        assert_eq!(one, vec![Unit { start: 0.0, end: 4.0, speaker: 2 }]);
    }

    #[test]
    fn a_long_unit_is_cut_into_equal_parts() {
        let parts = split_unit(&Unit { start: 10.0, end: 17.0, speaker: 1 }, 3.0);
        assert_eq!(parts.len(), 3);
        assert!((parts[0].end - parts[1].start).abs() < 1e-9);
        assert!((parts[2].end - 17.0).abs() < 1e-9);
        assert!(parts.iter().all(|p| p.end - p.start <= 3.0 + 1e-9));
        assert_eq!(split_unit(&Unit { start: 0.0, end: 1.0, speaker: 0 }, 3.0).len(), 1);
    }

    #[test]
    fn the_dominant_speaker_is_the_one_with_most_word_time_inside() {
        let p = parse_response(BODY).unwrap();
        assert_eq!(dominant_speaker(&p.words, 0.0, 1.5), Some(0));
        assert_eq!(dominant_speaker(&p.words, 2.5, 3.05), Some(1));
        assert_eq!(dominant_speaker(&p.words, 1.5, 2.5), None);
        // 0.4 s of speaker 0 against 0.5 s of speaker 1.
        assert_eq!(dominant_speaker(&p.words, 2.9, 3.4), Some(0));
    }

    #[test]
    fn the_ledger_stops_before_the_cap() {
        let mut l = Ledger::default();
        assert!(l.allows(376.0, MINUTES_CAP));
        l.record("a", 376.0);
        assert!(l.allows(24.0, MINUTES_CAP));
        assert!(!l.allows(24.5, MINUTES_CAP));
        l.record("a", 1.0);
        assert_eq!(l.files["a"], 377.0);
        assert_eq!(l.minutes_sent, 377.0);
        let again: Ledger = serde_json::from_str(&serde_json::to_string(&l).unwrap()).unwrap();
        assert_eq!(again, l);
    }

    #[test]
    fn the_worst_case_price_of_the_whole_set_stays_under_the_dollar_cap() {
        assert!(estimated_dollars(400.0, true) < 3.0);
        assert!((estimated_dollars(376.0, false) - 1.6168).abs() < 1e-3);
    }

    fn turn(s: f64, e: f64, who: &str) -> Turn {
        Turn { start_s: s, end_s: e, speaker: who.into() }
    }

    #[test]
    fn speakers_with_a_few_seconds_of_speech_are_counted() {
        let turns = vec![turn(0.0, 5.0, "a"), turn(5.0, 6.0, "b"), turn(6.0, 8.0, "b"), turn(8.0, 9.0, "c")];
        assert_eq!(count_speakers(&turns, 3.0), 2, "c has 1 s, b has 3 s");
        assert_eq!(count_speakers(&turns, 0.5), 3);
        assert_eq!(count_speakers(&[], 3.0), 0);
    }

    #[test]
    fn spans_without_a_label_are_dropped_and_neighbours_joined() {
        let turns = turns_of([(4.0, 6.0, Some("a".to_string())), (0.0, 2.0, Some("a".into())), (2.0, 4.0, Some("a".into())), (6.0, 7.0, None)]);
        assert_eq!(turns, vec![turn(0.0, 6.0, "a")]);
    }

    #[test]
    fn the_measure_scores_and_counts_one_file() {
        let reference = vec![turn(0.0, 10.0, "A"), turn(10.0, 20.0, "B")];
        let right = vec![turn(0.0, 10.0, "x"), turn(10.0, 20.0, "y")];
        let m = measure(&reference, &right, 20.0);
        assert!(m.overlap.rate() < 1e-6);
        assert_eq!((m.hyp_speakers, m.ref_speakers), (2, 2));
        let one = vec![turn(0.0, 20.0, "x")];
        let m = measure(&reference, &one, 20.0);
        assert!((m.overlap.rate() - 0.5).abs() < 0.01);
        let mut agg = Agg::default();
        agg.add(&m);
        assert_eq!((agg.abs_count_error, agg.signed_count_error, agg.exact_count), (1.0, -1.0, 0));
        assert!(agg.row().contains("50.0"));
    }

    #[test]
    fn augmented_vectors_get_closer_by_gamma_when_deepgram_agrees() {
        let a = [1.0f32, 0.2, 0.0, 0.1];
        let b = [0.9f32, 0.0, 0.3, 0.1];
        let plain = cosine(&a, &b);
        let g = 0.3;
        let same = cosine(&augment(&a, Some(1), g, 3), &augment(&b, Some(1), g, 3));
        let other = cosine(&augment(&a, Some(1), g, 3), &augment(&b, Some(2), g, 3));
        assert!((same - ((1.0 - g) * plain + g)).abs() < 1e-5, "{same} vs {plain}");
        assert!((other - (1.0 - g) * plain).abs() < 1e-5);
        // gamma 0 is the plain embedding; no label never gets the bonus.
        assert!((cosine(&augment(&a, Some(1), 0.0, 3), &augment(&b, Some(1), 0.0, 3)) - plain).abs() < 1e-5);
        assert!(cosine(&augment(&a, None, g, 3), &augment(&b, Some(1), g, 3)) < same);
        // A label past the slots is clamped, never a panic.
        assert_eq!(augment(&a, Some(99), g, 3).len(), 4 + 4);
    }

    #[test]
    fn centroids_that_point_the_same_way_merge() {
        let c = vec![(vec![1.0f32, 0.0], 10.0f32), (vec![0.95, 0.1], 5.0), (vec![0.0, 1.0], 8.0)];
        assert_eq!(merge_by_centroid(&c, 0.9), vec![0, 0, 1]);
        assert_eq!(merge_by_centroid(&c, 0.999), vec![0, 1, 2]);
        assert_eq!(merge_by_centroid(&c, -1.0), vec![0, 0, 0]);
        assert!(merge_by_centroid(&[], 0.5).is_empty());
    }

    #[test]
    fn a_clip_moves_only_when_another_speaker_is_clearly_closer() {
        let centroids = vec![Some(vec![1.0f32, 0.0]), Some(vec![0.0, 1.0]), None];
        let near_zero: &[f32] = &[0.9, 0.1];
        let between: &[f32] = &[0.55, 0.5];
        let near_one: &[f32] = &[0.1, 0.9];
        let clips = vec![(0usize, near_zero), (0, between), (0, near_one), (2, near_one)];
        assert_eq!(reassign_by_margin(&clips, &centroids, 0.3), vec![0, 0, 1, 2]);
        assert_eq!(reassign_by_margin(&clips, &centroids, 9.0), vec![0, 0, 0, 2]);
    }

    #[test]
    fn two_local_clusters_in_one_deepgram_speaker_merge_only_with_enough_evidence() {
        // Clusters 0 and 2 are both Deepgram speaker 5; cluster 1 is speaker 6; cluster 3 is mixed.
        let clips = vec![(0, 5, 10.0), (2, 5, 8.0), (1, 6, 12.0), (3, 5, 4.0), (3, 6, 4.0), (4, 5, 1.0)];
        assert_eq!(merges_by_deepgram_majority(&clips, 3.0, 0.6), vec![(2, 0)]);
        assert!(merges_by_deepgram_majority(&clips, 30.0, 0.6).is_empty());
    }
}

// ---------------------------------------------------------------------------
// The real run
// ---------------------------------------------------------------------------

#[cfg(test)]
mod real {
    use super::*;
    use crate::credentials::CredentialManager;
    use crate::diarize::cluster::{recluster, Observation, RefineConfig, DEFAULT_THRESHOLD};
    use crate::diarize::embedder::SpeakerEmbedder;
    use crate::diarize::eval::{parse_rttm, read_wav, real as local};
    use crate::diarize::fusion::Fusion;
    use crate::diarize::pipeline::{embed_recording, LabelledUtterance, SegmenterConfig, MIN_EMBED_SAMPLES};
    use crate::diarize::post::second_look;
    use crate::diarize::timeline::{fill_unlabelled, Entry, Timeline};
    use crate::import::cloud::DeepgramRequest;
    use std::path::{Path, PathBuf};
    use std::time::Instant;

    const SAMPLE_RATE: usize = 16_000;
    /// Longest stretch embedded in one go (the local segmenter's own cap).
    const PIECE_S: f64 = 3.0;
    /// Gap that joins one Deepgram speaker's words into one turn.
    const GAP_S: f64 = 0.5;

    #[cfg(windows)]
    fn cpu_seconds() -> f64 {
        use windows::Win32::Foundation::FILETIME;
        use windows::Win32::System::Threading::{GetCurrentProcess, GetProcessTimes};
        let (mut c, mut e, mut k, mut u) = (FILETIME::default(), FILETIME::default(), FILETIME::default(), FILETIME::default());
        // SAFETY: plain out-parameters of the current process.
        unsafe {
            let _ = GetProcessTimes(GetCurrentProcess(), &mut c, &mut e, &mut k, &mut u);
        }
        let t = |f: FILETIME| (((f.dwHighDateTime as u64) << 32) | f.dwLowDateTime as u64) as f64 / 1e7;
        t(k) + t(u)
    }

    #[cfg(not(windows))]
    fn cpu_seconds() -> f64 {
        0.0
    }

    // ---- Deepgram: cache, budget, request ----------------------------------

    fn read_ledger(cache: &Path) -> Ledger {
        std::fs::read_to_string(cache.join("ledger.json")).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default()
    }

    fn write_ledger(cache: &Path, ledger: &Ledger) {
        std::fs::write(cache.join("ledger.json"), serde_json::to_string_pretty(ledger).expect("ledger")).expect("write ledger");
    }

    /// The cached answer for `id`; else, only when sending is switched on and the budget allows, one request.
    fn deepgram_answer(cache: &Path, id: &str, samples: &[f32], send: bool, key: &mut Option<String>) -> Result<String, String> {
        let path = cache.join(format!("{id}.dg.json"));
        if let Ok(body) = std::fs::read_to_string(&path) {
            return Ok(body);
        }
        if !send {
            return Err(format!("{id}: no cached Deepgram answer and NEXQ_FUSION_SEND is not 1"));
        }
        let minutes = samples.len() as f64 / SAMPLE_RATE as f64 / 60.0;
        let mut ledger = read_ledger(cache);
        if !ledger.allows(minutes, MINUTES_CAP) {
            return Err(format!("{id}: {minutes:.1} min would take the total past {MINUTES_CAP} min (sent so far {:.1})", ledger.minutes_sent));
        }
        if key.is_none() {
            let found = CredentialManager::new().get_key("deepgram").map_err(|e| format!("credential store: {e}"))?;
            let found = found.filter(|k| !k.trim().is_empty()).ok_or("no Deepgram key in the credential store")?;
            eprintln!("Deepgram key present: yes");
            *key = Some(found);
        }
        let pcm: Vec<i16> = samples.iter().map(|s| (s.clamp(-1.0, 1.0) * 32767.0) as i16).collect();
        let opus = crate::audio::encoder::encode_mono_samples_to_opus(&pcm)?;
        // Counted before the request: a request that fails still may have been billed.
        ledger.record(id, minutes);
        write_ledger(cache, &ledger);
        eprintln!(
            "SEND {id}: {minutes:.1} min ({:.1} MB opus); running total {:.1} of {MINUTES_CAP} min, about ${:.2} to ${:.2}",
            opus.len() as f64 / 1e6,
            ledger.minutes_sent,
            estimated_dollars(ledger.minutes_sent, false),
            estimated_dollars(ledger.minutes_sent, true)
        );
        // The request import sends: nova-3, diarize, utterances, smart format, no keyterms.
        let request = DeepgramRequest {
            base_url: "https://api.deepgram.com".to_string(),
            api_key: key.clone().unwrap_or_default(),
            model: "nova-3".to_string(),
            language: "en-US".to_string(),
            keyterms: Vec::new(),
        };
        let url = request.url();
        let key_value = request.api_key.clone();
        let runtime = tokio::runtime::Builder::new_current_thread().enable_all().build().map_err(|e| e.to_string())?;
        let body = runtime.block_on(async {
            let client = crate::net::client();
            let timeout = std::time::Duration::from_secs(600 + (opus.len() / 4_000) as u64);
            let response = client
                .post(&url)
                .header("Authorization", format!("Token {key_value}"))
                .header("Content-Type", "audio/ogg")
                .timeout(timeout)
                .body(opus)
                .send()
                .await
                .map_err(|e| format!("request failed: {}", e.without_url()))?;
            let status = response.status();
            let text = response.text().await.map_err(|e| format!("reading the answer failed: {}", e.without_url()))?;
            if !status.is_success() {
                return Err(format!("Deepgram answered {status}: {}", text.chars().take(300).collect::<String>()));
            }
            Ok::<String, String>(text)
        })?;
        std::fs::write(&path, &body).map_err(|e| format!("cache write: {e}"))?;
        Ok(body)
    }

    // ---- cached local embeddings --------------------------------------------

    #[derive(Serialize, Deserialize)]
    struct CachedUtt {
        start_ms: u64,
        end_ms: u64,
        seconds: f32,
        embedding: Option<Vec<f32>>,
    }

    #[derive(Serialize, Deserialize)]
    struct CachedVad {
        utts: Vec<CachedUtt>,
        wall_s: f64,
        cpu_s: f64,
    }

    #[derive(Serialize, Deserialize)]
    struct CachedPiece {
        start_s: f64,
        end_s: f64,
        speaker: u32,
        embedding: Option<Vec<f32>>,
    }

    #[derive(Serialize, Deserialize)]
    struct CachedPieces {
        pieces: Vec<CachedPiece>,
        wall_s: f64,
        cpu_s: f64,
        embedded_audio_s: f64,
    }

    struct FileData {
        set: String,
        id: String,
        fold: usize,
        seconds: f64,
        reference: Vec<Turn>,
        utts: Vec<LabelledUtterance>,
        vad_timing: (f64, f64),
        dg: DgParsed,
        pieces: Vec<CachedPiece>,
        piece_timing: (f64, f64, f64),
        /// Deepgram's dominant speaker per local utterance.
        vad_dg: Vec<Option<u32>>,
        dims: usize,
    }

    fn read_json<T: for<'de> Deserialize<'de>>(path: &Path) -> Option<T> {
        serde_json::from_str(&std::fs::read_to_string(path).ok()?).ok()
    }

    fn load_vad(cache: &Path, id: &str, audio: &[f32], embedder: &mut SpeakerEmbedder) -> (Vec<LabelledUtterance>, (f64, f64)) {
        let path = cache.join(format!("{id}.vad.json"));
        let cached: CachedVad = match read_json(&path) {
            Some(c) => c,
            None => {
                let (w0, c0) = (Instant::now(), cpu_seconds());
                let utts = embed_recording(audio, crate::stt::vad::create(), SegmenterConfig::default(), embedder, &|| false);
                let cached = CachedVad {
                    utts: utts.iter().map(|u| CachedUtt { start_ms: u.start_ms, end_ms: u.end_ms, seconds: u.seconds, embedding: u.embedding.clone() }).collect(),
                    wall_s: w0.elapsed().as_secs_f64(),
                    cpu_s: cpu_seconds() - c0,
                };
                std::fs::write(&path, serde_json::to_string(&cached).expect("json")).expect("cache write");
                cached
            }
        };
        let timing = (cached.wall_s, cached.cpu_s);
        let utts = cached
            .utts
            .into_iter()
            .map(|u| LabelledUtterance { start_ms: u.start_ms, end_ms: u.end_ms, speaker: None, new_speaker: false, embedding: u.embedding, seconds: u.seconds })
            .collect();
        (utts, timing)
    }

    fn load_pieces(cache: &Path, id: &str, audio: &[f32], dg: &DgParsed, embedder: &mut SpeakerEmbedder) -> CachedPieces {
        let path = cache.join(format!("{id}.pieces.json"));
        if let Some(c) = read_json::<CachedPieces>(&path) {
            return c;
        }
        let (w0, c0) = (Instant::now(), cpu_seconds());
        let mut embedded_audio = 0.0;
        let mut pieces = Vec::new();
        for unit in word_units(&dg.words, GAP_S) {
            for part in split_unit(&unit, PIECE_S) {
                let a = ((part.start * SAMPLE_RATE as f64) as usize).min(audio.len());
                let b = ((part.end * SAMPLE_RATE as f64) as usize).min(audio.len());
                let embedding = if b - a >= MIN_EMBED_SAMPLES {
                    embedded_audio += (b - a) as f64 / SAMPLE_RATE as f64;
                    embedder.embed(&audio[a..b]).ok()
                } else {
                    None
                };
                pieces.push(CachedPiece { start_s: part.start, end_s: part.end, speaker: part.speaker, embedding });
            }
        }
        let cached = CachedPieces { pieces, wall_s: w0.elapsed().as_secs_f64(), cpu_s: cpu_seconds() - c0, embedded_audio_s: embedded_audio };
        std::fs::write(&path, serde_json::to_string(&cached).expect("json")).expect("cache write");
        cached
    }

    // ---- methods ---------------------------------------------------------------

    fn label(i: usize) -> Option<String> {
        Some(format!("S{i}"))
    }

    fn dg_label(d: u32) -> Option<String> {
        Some(format!("D{d}"))
    }

    fn unit_turns(f: &FileData, gap: f64) -> Vec<Turn> {
        turns_of(word_units(&f.dg.words, gap).into_iter().map(|u| (u.start, u.end, dg_label(u.speaker))))
    }

    fn live_pre_merge(f: &FileData) -> Vec<Option<usize>> {
        local::live_labels(&f.utts, DEFAULT_THRESHOLD)
    }

    /// What ships: live labels with the after-meeting merges applied.
    fn local_shipped(f: &FileData) -> Vec<Turn> {
        let live = live_pre_merge(f);
        local::hypothesis(&f.utts, &local::merged_labels(&f.utts, &live, 0.40))
    }

    fn local_post(f: &FileData) -> Vec<Turn> {
        local::hypothesis(&f.utts, &local::post_labels(&f.utts, 0.40))
    }

    fn naive(f: &FileData) -> Vec<Turn> {
        local::hypothesis(&f.utts, &vec![Some(0); f.utts.len()])
    }

    /// Deepgram's speaker for each local utterance (the local segmentation, Deepgram's labels).
    fn dg_on_vad(f: &FileData) -> Vec<Turn> {
        let labels: Vec<Option<usize>> = f.vad_dg.iter().map(|d| d.map(|d| d as usize)).collect();
        local::hypothesis(&f.utts, &labels)
    }

    /// Replays `LineLabeler` over `lines` (start s, end s, Deepgram speaker): each is named by `Fusion` from
    /// the live timeline, the after-meeting merges applied. Returns the turns and how many lines stayed unnamed.
    fn fusion_as_shipped(f: &FileData, lines: &[(f64, f64, Option<u32>)]) -> (Vec<Turn>, usize) {
        let live = live_pre_merge(f);
        let mut timeline = Timeline::default();
        for (u, l) in f.utts.iter().zip(&live) {
            timeline.push(Entry { start_ms: u.start_ms, end_ms: u.end_ms, speaker: *l });
        }
        let history: Vec<LabelledUtterance> = f.utts.iter().zip(&live).map(|(u, l)| LabelledUtterance { speaker: *l, ..u.clone() }).collect();
        let merges = second_look(&history, RefineConfig { merge_threshold: 0.40, ..RefineConfig::default() }).merges;
        let mut fusion = Fusion::default();
        let mut unnamed = 0;
        let mut spans = Vec::new();
        for &(s, e, dg) in lines {
            let (sm, em) = ((s * 1000.0) as u64, (e * 1000.0) as u64);
            let overlaps = timeline.overlaps(sm, em);
            let named = fusion.name_line(dg, &overlaps).map(|c| merges.iter().find(|(from, _)| *from == c).map_or(c, |(_, into)| *into));
            if named.is_none() {
                unnamed += 1;
            }
            spans.push((s, e, named.and_then(label)));
        }
        (turns_of(spans), unnamed)
    }

    fn lines_of_dg(f: &FileData) -> Vec<(f64, f64, Option<u32>)> {
        f.dg.lines.iter().map(|l| (l.start, l.end, l.speaker)).collect()
    }

    fn lines_of_units(f: &FileData) -> Vec<(f64, f64, Option<u32>)> {
        word_units(&f.dg.words, GAP_S).into_iter().map(|u| (u.start, u.end, Some(u.speaker))).collect()
    }

    /// Local live clusters (after merges) merged again when most of their speech is one Deepgram speaker.
    fn merge_local_by_dg(f: &FileData) -> Vec<Turn> {
        let live = live_pre_merge(f);
        let labels = local::merged_labels(&f.utts, &live, 0.40);
        let clips: Vec<(usize, u32, f32)> = (0..f.utts.len()).filter_map(|i| Some((labels[i]?, f.vad_dg[i]?, f.utts[i].seconds))).collect();
        let merges = merges_by_deepgram_majority(&clips, 3.0, 0.6);
        let mapped: Vec<Option<usize>> = labels.iter().map(|l| l.map(|l| merges.iter().find(|(from, _)| *from == l).map_or(l, |(_, into)| *into))).collect();
        local::hypothesis(&f.utts, &mapped)
    }

    /// Clustering of the local utterances with Deepgram's speaker as a prior (`gamma` 0 is the plain post-meeting pass).
    fn prior_on_vad(f: &FileData, gamma: f32, threshold: f32) -> Vec<Turn> {
        let indexed: Vec<usize> = (0..f.utts.len()).filter(|&i| f.utts[i].embedding.is_some()).collect();
        let observations: Vec<Observation> = indexed
            .iter()
            .map(|&i| Observation { embedding: augment(f.utts[i].embedding.as_ref().unwrap(), f.vad_dg[i], gamma, f.dims), seconds: f.utts[i].seconds })
            .collect();
        let labels = recluster(&observations, RefineConfig { merge_threshold: threshold, ..RefineConfig::default() });
        let mut out = vec![None; f.utts.len()];
        for (k, &i) in indexed.iter().enumerate() {
            out[i] = Some(labels[k]);
        }
        local::hypothesis(&f.utts, &out)
    }

    /// Names the pieces without an embedding: by what their Deepgram speaker was called elsewhere, else the nearest neighbour.
    fn finish_pieces(f: &FileData, mut labels: Vec<Option<usize>>) -> Vec<Turn> {
        let mut seconds: BTreeMap<u32, BTreeMap<usize, f64>> = BTreeMap::new();
        for (p, l) in f.pieces.iter().zip(&labels) {
            if let Some(l) = l {
                *seconds.entry(p.speaker).or_default().entry(*l).or_insert(0.0) += p.end_s - p.start_s;
            }
        }
        for (p, l) in f.pieces.iter().zip(labels.iter_mut()) {
            if l.is_none() {
                *l = seconds.get(&p.speaker).and_then(|m| m.iter().max_by(|a, b| a.1.total_cmp(b.1).then(b.0.cmp(a.0))).map(|(c, _)| *c));
            }
        }
        let mut entries: Vec<Entry> =
            f.pieces.iter().zip(&labels).map(|(p, l)| Entry { start_ms: (p.start_s * 1000.0) as u64, end_ms: (p.end_s * 1000.0) as u64, speaker: *l }).collect();
        fill_unlabelled(&mut entries);
        turns_of(entries.iter().map(|e| (e.start_ms as f64 / 1000.0, e.end_ms as f64 / 1000.0, e.speaker.and_then(label))))
    }

    /// Deepgram's turns, clustered by the local voiceprints with Deepgram's speaker as a prior.
    fn prior_on_pieces(f: &FileData, gamma: f32, threshold: f32) -> Vec<Turn> {
        let indexed: Vec<usize> = (0..f.pieces.len()).filter(|&i| f.pieces[i].embedding.is_some()).collect();
        let observations: Vec<Observation> = indexed
            .iter()
            .map(|&i| {
                let p = &f.pieces[i];
                Observation { embedding: augment(p.embedding.as_ref().unwrap(), Some(p.speaker), gamma, f.dims), seconds: (p.end_s - p.start_s) as f32 }
            })
            .collect();
        let found = recluster(&observations, RefineConfig { merge_threshold: threshold, ..RefineConfig::default() });
        let mut labels = vec![None; f.pieces.len()];
        for (k, &i) in indexed.iter().enumerate() {
            labels[i] = Some(found[k]);
        }
        finish_pieces(f, labels)
    }

    /// Deepgram's labels, except that speakers whose voiceprints are alike are one.
    fn merge_dg_speakers(f: &FileData, threshold: f32) -> Vec<Turn> {
        let mut sums: BTreeMap<u32, (Vec<f32>, f32)> = BTreeMap::new();
        for p in &f.pieces {
            let Some(e) = &p.embedding else { continue };
            let w = (p.end_s - p.start_s) as f32;
            let entry = sums.entry(p.speaker).or_insert_with(|| (vec![0.0; e.len()], 0.0));
            for (s, x) in entry.0.iter_mut().zip(normalize(e)) {
                *s += x * w;
            }
            entry.1 += w;
        }
        let speakers: Vec<u32> = sums.keys().copied().collect();
        let centroids: Vec<(Vec<f32>, f32)> = speakers.iter().map(|s| sums[s].clone()).collect();
        let groups = merge_by_centroid(&centroids, threshold);
        turns_of(f.pieces.iter().map(|p| {
            let g = speakers.iter().position(|s| *s == p.speaker).map(|i| groups[i]);
            (p.start_s, p.end_s, g.and_then(label).or_else(|| dg_label(p.speaker)))
        }))
    }

    /// Deepgram's turns, except that a clip whose voiceprint is clearly closer to another Deepgram speaker moves to it.
    fn reassign_dg(f: &FileData, margin: f32) -> Vec<Turn> {
        let mut sums: BTreeMap<u32, Vec<f32>> = BTreeMap::new();
        for p in &f.pieces {
            let Some(e) = &p.embedding else { continue };
            let w = (p.end_s - p.start_s) as f32;
            let entry = sums.entry(p.speaker).or_insert_with(|| vec![0.0; e.len()]);
            for (s, x) in entry.iter_mut().zip(normalize(e)) {
                *s += x * w;
            }
        }
        let slots = f.dims + 1;
        let mut centroids: Vec<Option<Vec<f32>>> = vec![None; slots];
        for (s, sum) in sums {
            centroids[(s as usize).min(slots - 1)] = Some(normalize(&sum));
        }
        let embedded: Vec<usize> = (0..f.pieces.len()).filter(|&i| f.pieces[i].embedding.is_some()).collect();
        let clips: Vec<(usize, &[f32])> = embedded.iter().map(|&i| ((f.pieces[i].speaker as usize).min(slots - 1), f.pieces[i].embedding.as_deref().unwrap())).collect();
        let moved = reassign_by_margin(&clips, &centroids, margin);
        let mut slot: Vec<usize> = f.pieces.iter().map(|p| (p.speaker as usize).min(slots - 1)).collect();
        for (k, &i) in embedded.iter().enumerate() {
            slot[i] = moved[k];
        }
        turns_of(f.pieces.iter().zip(&slot).map(|(p, s)| (p.start_s, p.end_s, label(*s))))
    }

    /// Deepgram's turns, except that a speaker whose voiceprints fall into two clear groups is split in two.
    fn split_dg(f: &FileData, threshold: f32) -> Vec<Turn> {
        const MIN_GROUP_SECONDS: f32 = 20.0;
        let mut labels: Vec<Option<usize>> = vec![None; f.pieces.len()];
        let mut next = 0usize;
        let speakers: std::collections::BTreeSet<u32> = f.pieces.iter().map(|p| p.speaker).collect();
        for s in speakers {
            let idx: Vec<usize> = (0..f.pieces.len()).filter(|&i| f.pieces[i].speaker == s && f.pieces[i].embedding.is_some()).collect();
            if idx.is_empty() {
                continue;
            }
            let observations: Vec<Observation> =
                idx.iter().map(|&i| Observation { embedding: f.pieces[i].embedding.clone().unwrap(), seconds: (f.pieces[i].end_s - f.pieces[i].start_s) as f32 }).collect();
            let groups = recluster(&observations, RefineConfig { merge_threshold: threshold, ..RefineConfig::default() });
            let mut seconds: BTreeMap<usize, f32> = BTreeMap::new();
            for (k, g) in groups.iter().enumerate() {
                *seconds.entry(*g).or_insert(0.0) += observations[k].seconds;
            }
            let largest = seconds.iter().max_by(|a, b| a.1.total_cmp(b.1).then(b.0.cmp(a.0))).map(|(g, _)| *g).unwrap_or(0);
            let mut slot_of: BTreeMap<usize, usize> = BTreeMap::new();
            for (k, &i) in idx.iter().enumerate() {
                // A group too small to be a person goes back to the speaker's main group.
                let g = if seconds[&groups[k]] >= MIN_GROUP_SECONDS { groups[k] } else { largest };
                let slot = *slot_of.entry(g).or_insert_with(|| {
                    next += 1;
                    next - 1
                });
                labels[i] = Some(slot);
            }
        }
        finish_pieces(f, labels)
    }

    // ---- tuning with a held-out split -----------------------------------------------

    /// One setting of a tuned variant, with its measure on every file.
    struct Setting {
        name: String,
        measures: Vec<Measure>,
    }

    fn total_rate(files: &[usize], s: &Setting) -> f64 {
        let mut d = Der::default();
        for &i in files {
            d.add(&s.measures[i].overlap);
        }
        d.rate()
    }

    /// For each fold, the setting that is best on the other fold's files; every file is then scored with the
    /// setting chosen without it. Returns the held-out measure per file and what was chosen per fold.
    fn cross_fit(folds: &[usize], settings: &[Setting]) -> (Vec<Measure>, [String; 2]) {
        let in_fold = |f: usize| -> Vec<usize> { (0..folds.len()).filter(|&i| folds[i] == f).collect() };
        let chosen: [usize; 2] = std::array::from_fn(|f| {
            let dev = in_fold(f);
            (0..settings.len())
                .min_by(|&a, &b| total_rate(&dev, &settings[a]).total_cmp(&total_rate(&dev, &settings[b])).then(a.cmp(&b)))
                .unwrap_or(0)
        });
        // Files of fold g were never seen by the setting tuned on the other fold.
        let held: Vec<Measure> = (0..folds.len()).map(|i| settings[chosen[1 - folds[i]]].measures[i]).collect();
        (held, [settings[chosen[0]].name.clone(), settings[chosen[1]].name.clone()])
    }

    // ---- the run -----------------------------------------------------------------------

    fn fold_of(set: &str, index: usize, id: &str) -> usize {
        if set == "ami" {
            // Meetings of one series stay together: ES2004b/c, TS3003a/b.
            usize::from(!matches!(id, "EN2002b" | "ES2004b" | "ES2004c"))
        } else {
            index % 2
        }
    }

    fn list_ids(dir: &Path) -> Vec<String> {
        let mut ids: Vec<String> = std::fs::read_dir(dir)
            .expect("set directory")
            .filter_map(|e| e.ok())
            .map(|e| e.path())
            .filter(|p| p.extension().is_some_and(|x| x == "wav"))
            .filter_map(|p| p.file_stem().map(|s| s.to_string_lossy().to_string()))
            .collect();
        ids.sort();
        ids
    }

    /// The evaluation. Run with
    ///
    /// `NEXQ_SPEAKER_MODEL=<onnx> NEXQ_FUSION_SETS="ami=<dir>;vox=<dir>" NEXQ_FUSION_CACHE=<dir outside the repo>
    ///  NEXQ_FUSION_OUT=<markdown> [NEXQ_FUSION_SEND=1] [NEXQ_FUSION_FILES=id,id] [NEXQ_FUSION_PHASE=fetch]
    ///  cargo test --lib diarize::eval_fusion::real::fusion_eval -- --ignored --exact --nocapture`
    ///
    /// Each set directory holds `<id>.wav` (16 kHz) and `<id>.rttm`. Nothing is sent to Deepgram unless
    /// `NEXQ_FUSION_SEND=1`, and never more than [`MINUTES_CAP`] minutes in total (counted in the cache's
    /// `ledger.json`). Answers are cached, so a rerun costs nothing.
    #[test]
    #[ignore = "needs the speaker model, audio sets and a Deepgram cache; sends audio only with NEXQ_FUSION_SEND=1"]
    fn fusion_eval() {
        let sets_spec = std::env::var("NEXQ_FUSION_SETS").expect("NEXQ_FUSION_SETS");
        let cache = PathBuf::from(std::env::var("NEXQ_FUSION_CACHE").expect("NEXQ_FUSION_CACHE"));
        std::fs::create_dir_all(&cache).expect("cache dir");
        let send = std::env::var("NEXQ_FUSION_SEND").is_ok_and(|v| v == "1");
        let fetch_only = std::env::var("NEXQ_FUSION_PHASE").is_ok_and(|v| v == "fetch");
        let only: Option<Vec<String>> = std::env::var("NEXQ_FUSION_FILES").ok().map(|v| v.split(',').map(|s| s.trim().to_string()).collect());

        let mut sets: Vec<(String, PathBuf)> = Vec::new();
        for part in sets_spec.split(';').filter(|p| !p.trim().is_empty()) {
            let (name, dir) = part.split_once('=').expect("set=dir");
            sets.push((name.trim().to_string(), PathBuf::from(dir.trim())));
        }

        let mut key: Option<String> = None;
        let mut embedder = if fetch_only { None } else { Some(SpeakerEmbedder::load(Path::new(&std::env::var("NEXQ_SPEAKER_MODEL").expect("NEXQ_SPEAKER_MODEL"))).expect("model")) };
        let mut files: Vec<FileData> = Vec::new();
        for (set, dir) in &sets {
            for (index, id) in list_ids(dir).into_iter().enumerate() {
                if only.as_ref().is_some_and(|o| !o.contains(&id)) {
                    continue;
                }
                let audio = read_wav(&dir.join(format!("{id}.wav"))).expect("wav");
                let seconds = audio.len() as f64 / SAMPLE_RATE as f64;
                let body = match deepgram_answer(&cache, &id, &audio, send, &mut key) {
                    Ok(b) => b,
                    Err(e) => panic!("{e}"),
                };
                let dg = parse_response(&body).unwrap_or_else(|e| panic!("{id}: {e}"));
                eprintln!("{id}: {:.1} min audio, Deepgram billed {:.1} min, {} words, {} lines", seconds / 60.0, dg.duration_s / 60.0, dg.words.len(), dg.lines.len());
                let Some(embedder) = embedder.as_mut() else { continue };
                let reference = parse_rttm(&std::fs::read_to_string(dir.join(format!("{id}.rttm"))).expect("rttm"));
                let (utts, vad_timing) = load_vad(&cache, &id, &audio, embedder);
                let cp = load_pieces(&cache, &id, &audio, &dg, embedder);
                let vad_dg: Vec<Option<u32>> = utts.iter().map(|u| dominant_speaker(&dg.words, u.start_ms as f64 / 1000.0, u.end_ms as f64 / 1000.0)).collect();
                let dims = dg.words.iter().filter_map(|w| w.speaker).max().map_or(1, |m| m as usize + 1);
                files.push(FileData {
                    set: set.clone(),
                    id: id.clone(),
                    fold: fold_of(set, index, &id),
                    seconds,
                    reference,
                    utts,
                    vad_timing,
                    dg,
                    piece_timing: (cp.wall_s, cp.cpu_s, cp.embedded_audio_s),
                    pieces: cp.pieces,
                    vad_dg,
                    dims,
                });
            }
        }
        let ledger = read_ledger(&cache);
        eprintln!("Deepgram minutes sent in total (ledger): {:.1} of {MINUTES_CAP}", ledger.minutes_sent);
        if fetch_only {
            return;
        }

        // Fixed methods.
        let folds: Vec<usize> = files.iter().map(|f| f.fold).collect();
        let mut methods: Vec<(String, Vec<Measure>)> = Vec::new();
        let run = |name: &str, f: &dyn Fn(&FileData) -> Vec<Turn>, methods: &mut Vec<(String, Vec<Measure>)>| {
            let ms: Vec<Measure> = files.iter().map(|d| measure(&d.reference, &f(d), d.seconds)).collect();
            methods.push((name.to_string(), ms));
        };
        let unnamed_lines = std::cell::Cell::new(0usize);
        let unnamed_units = std::cell::Cell::new(0usize);
        let mut timing_lines = String::new();
        let t0 = Instant::now();
        run("naive: every utterance one speaker", &naive, &mut methods);
        run("a. local, shipped (live 0.40 + merges)", &local_shipped, &mut methods);
        timing_lines.push_str(&format!("- local live + merges, all files: {:.1} s wall\n", t0.elapsed().as_secs_f64()));
        let t0 = Instant::now();
        run("a2. local, post-meeting recluster 0.40", &local_post, &mut methods);
        timing_lines.push_str(&format!("- local post recluster, all files: {:.1} s wall\n", t0.elapsed().as_secs_f64()));
        run("b. Deepgram only (word turns, gap 0.5 s)", &|f| unit_turns(f, GAP_S), &mut methods);
        run("b2. Deepgram only, gap 0 s", &|f| unit_turns(f, 0.0), &mut methods);
        run("b3. Deepgram only, gap 1 s", &|f| unit_turns(f, 1.0), &mut methods);
        run("b4. Deepgram labels on the local utterances", &dg_on_vad, &mut methods);
        run("b5. Deepgram only, its utterances as lines", &|f| turns_of(f.dg.lines.iter().map(|l| (l.start, l.end, l.speaker.and_then(dg_label)))), &mut methods);
        run(
            "c. fusion.rs as shipped, Deepgram utterances as lines",
            &|f| {
                let (t, n) = fusion_as_shipped(f, &lines_of_dg(f));
                unnamed_lines.set(unnamed_lines.get() + n);
                t
            },
            &mut methods,
        );
        run(
            "c2. fusion.rs as shipped, word turns as lines",
            &|f| {
                let (t, n) = fusion_as_shipped(f, &lines_of_units(f));
                unnamed_units.set(unnamed_units.get() + n);
                t
            },
            &mut methods,
        );
        run("d4. local clusters merged by Deepgram majority", &merge_local_by_dg, &mut methods);
        let total_lines: usize = files.iter().map(|f| f.dg.lines.len()).sum();

        // Tuned methods, each with a two-fold held-out result.
        let mut tuned: Vec<(String, Vec<Measure>, [String; 2])> = Vec::new();
        let thresholds = [0.30f32, 0.35, 0.40, 0.45, 0.50, 0.55, 0.60, 0.65];
        let gammas = [0.0f32, 0.1, 0.2, 0.3, 0.4, 0.5];
        let grid = |f: &dyn Fn(&FileData, f32, f32) -> Vec<Turn>, gs: &[f32]| -> Vec<Setting> {
            let mut out = Vec::new();
            for &g in gs {
                for &t in &thresholds {
                    out.push(Setting { name: format!("gamma {g:.1}, threshold {t:.2}"), measures: files.iter().map(|d| measure(&d.reference, &f(d, g, t), d.seconds)).collect() });
                }
            }
            out
        };
        let t0 = Instant::now();
        let d1 = grid(&prior_on_pieces, &[0.0]);
        timing_lines.push_str(&format!("- Deepgram turns clustered locally (post pass), {} thresholds, all files: {:.1} s wall\n", thresholds.len(), t0.elapsed().as_secs_f64()));
        let (m, c) = cross_fit(&folds, &d1);
        tuned.push(("d1. Deepgram turns, clustered by local voiceprints only (threshold tuned)".into(), m, c));
        let d3u = grid(&prior_on_pieces, &gammas);
        let (m, c) = cross_fit(&folds, &d3u);
        tuned.push(("d3. Deepgram turns, local clustering with Deepgram speaker as prior (gamma, threshold tuned)".into(), m, c));
        let d3v = grid(&prior_on_vad, &gammas);
        let (m, c) = cross_fit(&folds, &d3v);
        tuned.push(("d3v. local utterances, local clustering with Deepgram speaker as prior (gamma, threshold tuned)".into(), m, c));
        let d2: Vec<Setting> = [0.30f32, 0.40, 0.50, 0.60, 0.70, 0.80]
            .iter()
            .map(|&t| Setting { name: format!("centroid threshold {t:.2}"), measures: files.iter().map(|d| measure(&d.reference, &merge_dg_speakers(d, t), d.seconds)).collect() })
            .collect();
        let (m, c) = cross_fit(&folds, &d2);
        tuned.push(("d2. Deepgram speakers merged when their voiceprints are alike (threshold tuned)".into(), m, c));
        let d5: Vec<Setting> = [9.0f32, 0.30, 0.20, 0.15, 0.10, 0.05, 0.0]
            .iter()
            .map(|&m| Setting { name: format!("margin {m:.2}"), measures: files.iter().map(|d| measure(&d.reference, &reassign_dg(d, m), d.seconds)).collect() })
            .collect();
        let (m, c) = cross_fit(&folds, &d5);
        tuned.push(("d5. Deepgram speakers, clips moved to a clearly closer voiceprint (margin tuned)".into(), m, c));
        let d6: Vec<Setting> = [-1.0f32, 0.10, 0.15, 0.20, 0.25, 0.30]
            .iter()
            .map(|&t| Setting { name: format!("split threshold {t:.2}"), measures: files.iter().map(|d| measure(&d.reference, &split_dg(d, t), d.seconds)).collect() })
            .collect();
        let (m, c) = cross_fit(&folds, &d6);
        tuned.push(("d6. Deepgram speakers split when their voiceprints form two groups (threshold tuned)".into(), m, c));
        // In-sample bests, for reference only.
        let best_in_sample = |s: &[Setting]| -> String {
            let all: Vec<usize> = (0..files.len()).collect();
            let b = (0..s.len()).min_by(|&a, &b| total_rate(&all, &s[a]).total_cmp(&total_rate(&all, &s[b]))).unwrap_or(0);
            format!("{} ({:.1}%)", s[b].name, total_rate(&all, &s[b]) * 100.0)
        };

        // ---- report ----
        let mut report = String::new();
        let header = "| method | DER % | DER no overlap % | missed % | false alarm % | confusion % | confusion % of the speech it named | mean abs speaker-count error | mean signed count error | exact count |\n|---|---|---|---|---|---|---|---|---|---|\n";
        let set_names: Vec<String> = sets.iter().map(|(n, _)| n.clone()).collect();
        type View = (String, Box<dyn Fn(&FileData) -> bool>);
        let mut views: Vec<View> = Vec::new();
        for n in &set_names {
            let n = n.clone();
            let label = format!("{} ({} files)", n, files.iter().filter(|f| f.set == n).count());
            views.push((label, Box::new(move |f: &FileData| f.set == n)));
        }
        if set_names.len() > 1 {
            views.push((format!("all ({} files)", files.len()), Box::new(|_| true)));
        }
        // Files where Deepgram (language en-US) heard speech at all: the rest are other languages or music.
        let heard = |f: &FileData| f.dg.words.len() >= 50;
        for n in &set_names {
            let n = n.clone();
            let count = files.iter().filter(|f| f.set == n && heard(f)).count();
            if count < files.iter().filter(|f| f.set == n).count() {
                views.push((format!("{n}, only the {count} files where Deepgram heard speech (50+ words)"), Box::new(move |f: &FileData| f.set == n && f.dg.words.len() >= 50)));
            }
        }
        views.push((format!("all, only the {} files where Deepgram heard speech", files.iter().filter(|f| heard(f)).count()), Box::new(|f: &FileData| f.dg.words.len() >= 50)));
        for (title, pred) in &views {
            let idx: Vec<usize> = (0..files.len()).filter(|&i| pred(&files[i])).collect();
            let minutes: f64 = idx.iter().map(|&i| files[i].seconds).sum::<f64>() / 60.0;
            report.push_str(&format!("### {title}, {minutes:.0} min of audio\n\n{header}"));
            for (name, ms) in &methods {
                let mut a = Agg::default();
                idx.iter().for_each(|&i| a.add(&ms[i]));
                report.push_str(&format!("| {name} | {} |\n", a.row()));
            }
            for (name, ms, _) in &tuned {
                let mut a = Agg::default();
                idx.iter().for_each(|&i| a.add(&ms[i]));
                report.push_str(&format!("| {name} (held out) | {} |\n", a.row()));
            }
            report.push('\n');
        }
        report.push_str("### Chosen on the other fold\n\n| variant | fold 0 files use | fold 1 files use |\n|---|---|---|\n");
        for (name, _, c) in &tuned {
            // c[f] was chosen on fold f and applies to the files of fold 1 - f.
            report.push_str(&format!("| {name} | {} | {} |\n", c[1], c[0]));
        }
        report.push_str(&format!(
            "\nFolds: AMI by series (EN2002b, ES2004b, ES2004c | IS1009a, TS3003a, TS3003b), VoxConverse alternate sorted ids. In-sample best, not held out: d1 {}; d3 {}; d3v {}; d2 {}; d5 {}; d6 {}\n",
            best_in_sample(&d1),
            best_in_sample(&d3u),
            best_in_sample(&d3v),
            best_in_sample(&d2),
            best_in_sample(&d5),
            best_in_sample(&d6)
        ));
        report.push_str(&format!("\nFusion replay: {} of {} Deepgram lines stayed unnamed in method c; {} word-turn lines in c2.\n", unnamed_lines.get(), total_lines, unnamed_units.get()));

        // Per file.
        report.push_str("\n### Per file (DER %, with overlap): naive | a shipped | a2 post | b Deepgram | b4 Deepgram on local utterances | c fusion | d3 | d3v | d2 | d1\n\n| set | file | min | speakers | naive | a | a2 | b | b4 | c | d3 | d3v | d2 | d1 |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|---|\n");
        let pick = |name: &str| methods.iter().position(|(n, _)| n.starts_with(name)).expect("method");
        let tpick = |name: &str| tuned.iter().position(|(n, _, _)| n.starts_with(name)).expect("tuned");
        for (i, f) in files.iter().enumerate() {
            let m = |k: usize| methods[k].1[i].overlap.rate() * 100.0;
            let t = |k: usize| tuned[k].1[i].overlap.rate() * 100.0;
            report.push_str(&format!(
                "| {} | {} | {:.0} | {} | {:.1} | {:.1} | {:.1} | {:.1} | {:.1} | {:.1} | {:.1} | {:.1} | {:.1} | {:.1} |\n",
                f.set,
                f.id,
                f.seconds / 60.0,
                methods[1].1[i].ref_speakers,
                m(pick("naive")),
                m(pick("a.")),
                m(pick("a2.")),
                m(pick("b.")),
                m(pick("b4.")),
                m(pick("c.")),
                t(tpick("d3.")),
                t(tpick("d3v")),
                t(tpick("d2")),
                t(tpick("d1"))
            ));
        }

        // Time and money.
        report.push_str("\n### Local compute (one thread; CPU is the whole test process)\n\n| what | audio min | wall s | CPU s | x real time (wall) | x real time (CPU) |\n|---|---|---|---|---|---|\n");
        for (title, pred) in &views {
            let sel: Vec<&FileData> = files.iter().filter(|f| pred(f)).collect();
            let audio: f64 = sel.iter().map(|f| f.seconds).sum();
            let (w, c) = sel.iter().fold((0.0, 0.0), |a, f| (a.0 + f.vad_timing.0, a.1 + f.vad_timing.1));
            report.push_str(&format!("| VAD + segmentation + CAM++ on every utterance, {title} | {:.0} | {w:.0} | {c:.0} | {:.3} | {:.3} |\n", audio / 60.0, w / audio, c / audio));
            let (w, c, a) = sel.iter().fold((0.0, 0.0, 0.0), |x, f| (x.0 + f.piece_timing.0, x.1 + f.piece_timing.1, x.2 + f.piece_timing.2));
            report.push_str(&format!("| CAM++ on Deepgram's turns (3 s pieces), {title}: audio embedded {:.0} min | {:.0} | {w:.0} | {c:.0} | {:.3} | {:.3} |\n", a / 60.0, audio / 60.0, w / audio, c / audio));
        }
        report.push_str(&format!("\nClustering passes (all files, timed in this run):\n\n{timing_lines}"));
        let billed: f64 = files.iter().map(|f| f.dg.duration_s).sum::<f64>() / 60.0;
        let audio_min: f64 = files.iter().map(|f| f.seconds).sum::<f64>() / 60.0;
        report.push_str(&format!(
            "\n### Deepgram usage\n\n- Audio of the scored files: {audio_min:.1} min; Deepgram's own `metadata.duration` sums to {billed:.1} min\n- Ledger (all sends, cache dir): {:.1} min of the {MINUTES_CAP} min cap\n- Estimated cost of the ledger minutes: ${:.2} (Nova-3 pre-recorded $0.0043/min) to ${:.2} (with a $0.0020/min diarization add-on)\n",
            ledger.minutes_sent,
            estimated_dollars(ledger.minutes_sent, false),
            estimated_dollars(ledger.minutes_sent, true)
        ));
        eprintln!("{report}");
        if let Ok(out) = std::env::var("NEXQ_FUSION_OUT") {
            std::fs::write(out, &report).expect("write report");
        }
    }
}
