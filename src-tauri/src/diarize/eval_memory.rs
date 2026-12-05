//! Calibration of speaker memory: how often is a remembered voice matched with
//! the wrong name, the right name, or no name, at each threshold?
//!
//! Protocol (`speaker_memory_eval`, `#[ignore]`d: it needs the speaker model and
//! the datasets):
//! - Every AMI meeting is run through the same pipeline the app runs (VAD
//!   segments, CAM++ embeddings, the live clusterer at its shipped threshold,
//!   then the after-meeting merges). Each final speaker with at least
//!   [`MIN_SPEAKER_SECONDS`] of speech becomes a *query*: its centroid is
//!   built by [`voiceprint::centroids_by_speaker`] and its true person is the
//!   reference speaker it overlaps most.
//! - People are enrolled from the *other* meetings. AMI ids are global (ES2004b
//!   and ES2004c share FEE013, FEE016, MEE014, MEO015; TS3003a and TS3003b share
//!   four more), so a later meeting of a series holds people the gallery knows.
//!   Two ways to enroll: `ts` from the true speaker segments (the protocol of
//!   the spec) and `live` from the live pipeline's own centroid of that
//!   meeting, which is what the app stores.
//! - Scenarios per query meeting: `K` the gallery knows every speaker, `P1`/`P2`
//!   it knows half of them, `U` it knows none (a new group of people). Meetings
//!   without a repeat (EN2002b, IS1009a, every VoxConverse file) are `U`.
//! - For every threshold, the speakers of a meeting are matched one to one
//!   ([`voiceprint::assign`]); a name given to a speaker whose person is not
//!   the true one (or not in the gallery) is a wrong name.
//!
//! Run (release, one thread of embedding):
//! `NEXQ_SPEAKER_MODEL=<onnx> NEXQ_AMI_DIR=<wav+rttm> NEXQ_VOX_DIR=<wav+rttm> NEXQ_MEMORY_EVAL_OUT=<md>
//!  [NEXQ_MEMORY_EVAL_CACHE=<dir>] cargo test --release --lib speaker_memory_eval -- --ignored --nocapture`

use std::collections::{BTreeMap, BTreeSet};

use super::eval::Turn;
use super::pipeline::LabelledUtterance;
use super::voiceprint::{self, MIN_SPEAKER_SECONDS};

/// The reference speaker that overlaps `[start_ms, end_ms]` most, with the overlap in seconds.
pub fn dominant_reference(start_ms: u64, end_ms: u64, reference: &[Turn]) -> Option<(String, f32)> {
    let (s, e) = (start_ms as f64 / 1000.0, end_ms as f64 / 1000.0);
    let mut by_speaker: BTreeMap<&str, f64> = BTreeMap::new();
    for t in reference {
        let overlap = (t.end_s.min(e) - t.start_s.max(s)).max(0.0);
        if overlap > 0.0 {
            *by_speaker.entry(t.speaker.as_str()).or_default() += overlap;
        }
    }
    by_speaker.into_iter().max_by(|a, b| a.1.total_cmp(&b.1)).map(|(k, v)| (k.to_string(), v as f32))
}

/// The true person behind each final speaker label: the reference speaker with
/// the most overlapped seconds across the label's utterances, and the share of
/// the label's speech that belongs to it.
pub fn truth_of_labels(utts: &[LabelledUtterance], labels: &[Option<usize>], reference: &[Turn]) -> BTreeMap<usize, (String, f32)> {
    let mut seconds: BTreeMap<usize, BTreeMap<String, f32>> = BTreeMap::new();
    for (u, l) in utts.iter().zip(labels) {
        let Some(label) = l else { continue };
        if u.embedding.is_none() {
            continue;
        }
        if let Some((who, secs)) = dominant_reference(u.start_ms, u.end_ms, reference) {
            *seconds.entry(*label).or_default().entry(who).or_default() += secs;
        }
    }
    seconds
        .into_iter()
        .filter_map(|(label, by_person)| {
            let total: f32 = by_person.values().sum();
            by_person.into_iter().max_by(|a, b| a.1.total_cmp(&b.1)).map(|(who, secs)| (label, (who, if total > 0.0 { secs / total } else { 0.0 })))
        })
        .collect()
}

/// Cuts a reference turn into pieces of at most 3 s (the live segmenter's cap),
/// as `(start_s, end_s)`; a turn under [`voiceprint::MIN_CLIP_SECONDS`] gives none.
pub fn pieces_of(turn: &Turn) -> Vec<(f64, f64)> {
    let len = turn.end_s - turn.start_s;
    if len < voiceprint::MIN_CLIP_SECONDS as f64 {
        return Vec::new();
    }
    let n = (len / 3.0).ceil().max(1.0) as usize;
    let step = len / n as f64;
    (0..n).map(|i| (turn.start_s + i as f64 * step, turn.start_s + (i + 1) as f64 * step)).collect()
}

/// One trial's outcome at one threshold.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Outcome {
    Right,
    Wrong,
    Unnamed,
}

/// A query speaker with what the gallery needs to judge the answer.
#[derive(Debug, Clone)]
pub struct Query {
    pub embedding: Vec<f32>,
    pub truth: String,
}

/// Matches a meeting's speakers against `gallery` (person id, their prints) at
/// `threshold` and judges each: a speaker named as its true person is Right, as
/// anybody else (including when its person is not in the gallery) Wrong.
pub fn judge(queries: &[Query], gallery: &[voiceprint::PersonPrints], threshold: f32) -> Vec<Outcome> {
    let speakers: Vec<Vec<f32>> = queries.iter().map(|q| q.embedding.clone()).collect();
    let matches = voiceprint::assign(&speakers, gallery, voiceprint::Thresholds { high: f32::INFINITY, mid: threshold });
    let mut out = vec![Outcome::Unnamed; queries.len()];
    for m in matches {
        out[m.speaker] = if gallery[m.person].id == queries[m.speaker].truth { Outcome::Right } else { Outcome::Wrong };
    }
    out
}

#[derive(Debug, Default, Clone, Copy)]
pub struct Tally {
    pub right: usize,
    pub wrong: usize,
    pub unnamed: usize,
}

impl Tally {
    pub fn add(&mut self, o: Outcome) {
        match o {
            Outcome::Right => self.right += 1,
            Outcome::Wrong => self.wrong += 1,
            Outcome::Unnamed => self.unnamed += 1,
        }
    }

    pub fn n(&self) -> usize {
        self.right + self.wrong + self.unnamed
    }

    pub fn pct(&self, x: usize) -> f64 {
        if self.n() == 0 {
            0.0
        } else {
            x as f64 * 100.0 / self.n() as f64
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::diarize::voiceprint::PersonPrints;

    fn turn(a: f64, b: f64, who: &str) -> Turn {
        Turn { start_s: a, end_s: b, speaker: who.into() }
    }

    fn at(angle: f32) -> Vec<f32> {
        let a = angle.to_radians();
        vec![a.cos(), a.sin(), 0.0]
    }

    #[test]
    fn the_dominant_reference_speaker_is_the_one_with_most_overlap() {
        let reference = vec![turn(0.0, 5.0, "A"), turn(5.0, 10.0, "B")];
        assert_eq!(dominant_reference(2_000, 7_000, &reference).map(|(w, _)| w), Some("A".to_string()));
        assert_eq!(dominant_reference(4_000, 9_000, &reference).map(|(w, _)| w), Some("B".to_string()));
        assert_eq!(dominant_reference(20_000, 21_000, &reference), None);
    }

    #[test]
    fn a_label_takes_the_person_of_most_of_its_speech_and_reports_its_purity() {
        let utt = |start_ms: u64, end_ms: u64| LabelledUtterance {
            start_ms,
            end_ms,
            speaker: Some(0),
            new_speaker: false,
            embedding: Some(vec![1.0]),
            seconds: (end_ms - start_ms) as f32 / 1000.0,
        };
        let reference = vec![turn(0.0, 6.0, "A"), turn(6.0, 8.0, "B")];
        let utts = vec![utt(0, 3_000), utt(3_000, 6_000), utt(6_000, 8_000)];
        let truth = truth_of_labels(&utts, &[Some(0), Some(0), Some(0)], &reference);
        let (who, purity) = &truth[&0];
        assert_eq!(who, "A");
        assert!((purity - 0.75).abs() < 1e-3);
    }

    #[test]
    fn long_turns_are_cut_to_pieces_of_three_seconds_or_less() {
        assert!(pieces_of(&turn(0.0, 1.0, "A")).is_empty());
        assert_eq!(pieces_of(&turn(0.0, 2.0, "A")).len(), 1);
        let p = pieces_of(&turn(10.0, 13.1, "A"));
        assert_eq!(p.len(), 2);
        assert!(p.iter().all(|(a, b)| b - a <= 3.0 && b - a >= 1.2));
        assert!((p[1].1 - 13.1).abs() < 1e-9 && (p[0].0 - 10.0).abs() < 1e-9);
    }

    fn person(id: &str, angle: f32) -> PersonPrints {
        PersonPrints { id: id.into(), positives: vec![at(angle)], rejects: vec![], bonus: 0.0 }
    }

    #[test]
    fn a_name_for_somebody_else_or_for_a_stranger_is_wrong() {
        let gallery = vec![person("A", 0.0), person("B", 60.0)];
        let queries = vec![Query { embedding: at(2.0), truth: "A".into() }, Query { embedding: at(58.0), truth: "Z".into() }, Query { embedding: at(130.0), truth: "Y".into() }];
        let out = judge(&queries, &gallery, 0.8);
        assert_eq!(out, vec![Outcome::Right, Outcome::Wrong, Outcome::Unnamed]);
    }

    #[test]
    fn tallies_count_each_outcome() {
        let mut t = Tally::default();
        for o in [Outcome::Right, Outcome::Wrong, Outcome::Unnamed, Outcome::Unnamed] {
            t.add(o);
        }
        assert_eq!((t.n(), t.right, t.wrong, t.unnamed), (4, 1, 1, 2));
        assert!((t.pct(t.unnamed) - 50.0).abs() < 1e-9);
    }
}

#[cfg(test)]
pub(crate) mod real {
    use super::*;
    use crate::diarize::cluster::{RefineConfig, DEFAULT_REFINE_THRESHOLD, DEFAULT_THRESHOLD};
    use crate::diarize::embedder::SpeakerEmbedder;
    use crate::diarize::eval::real::{live_labels, merged_labels};
    use crate::diarize::eval::{parse_rttm, read_wav};
    use crate::diarize::pipeline::{embed_recording, SegmenterConfig};
    use crate::diarize::voiceprint::{centroid, centroids_by_speaker, similarity, PersonPrints, Voiceprint};
    use serde::{Deserialize, Serialize};
    use std::path::{Path, PathBuf};

    /// What the (slow) embedding of a file gives; cached on disk.
    #[derive(Serialize, Deserialize)]
    struct Embedded {
        /// (start_ms, end_ms, seconds, embedding)
        utts: Vec<(u64, u64, f32, Option<Vec<f32>>)>,
        /// Per reference speaker: (seconds, embedding) of every piece of its true turns.
        pieces: BTreeMap<String, Vec<(f32, Vec<f32>)>>,
    }

    fn embed_file(id: &str, wav: &Path, rttm: &Path, with_pieces: bool, embedder: &mut SpeakerEmbedder, cache: Option<&Path>) -> (Embedded, Vec<Turn>) {
        let reference = parse_rttm(&std::fs::read_to_string(rttm).expect("rttm"));
        if let Some(dir) = cache {
            if let Ok(text) = std::fs::read_to_string(dir.join(format!("{id}.json"))) {
                if let Ok(e) = serde_json::from_str::<Embedded>(&text) {
                    if !with_pieces || !e.pieces.is_empty() {
                        eprintln!("{id}: from the cache");
                        return (e, reference);
                    }
                }
            }
        }
        let audio = read_wav(wav).expect("wav");
        let started = std::time::Instant::now();
        let utts = embed_recording(&audio, crate::stt::vad::create(), SegmenterConfig::default(), embedder, &|| false);
        let mut pieces: BTreeMap<String, Vec<(f32, Vec<f32>)>> = BTreeMap::new();
        if with_pieces {
            for t in &reference {
                for (a, b) in pieces_of(t) {
                    let (i, j) = ((a * 16_000.0) as usize, ((b * 16_000.0) as usize).min(audio.len()));
                    if j > i && j - i >= 6_400 {
                        if let Ok(e) = embedder.embed(&audio[i..j]) {
                            pieces.entry(t.speaker.clone()).or_default().push(((j - i) as f32 / 16_000.0, e));
                        }
                    }
                }
            }
        }
        eprintln!("{id}: {:.0} s audio embedded in {:.0} s", audio.len() as f64 / 16_000.0, started.elapsed().as_secs_f64());
        let e = Embedded { utts: utts.iter().map(|u| (u.start_ms, u.end_ms, u.seconds, u.embedding.clone())).collect(), pieces };
        if let Some(dir) = cache {
            let _ = std::fs::create_dir_all(dir);
            let _ = std::fs::write(dir.join(format!("{id}.json")), serde_json::to_string(&e).unwrap());
        }
        (e, reference)
    }

    struct Speaker {
        truth: String,
        purity: f32,
        print: Voiceprint,
    }

    struct Meeting {
        id: String,
        /// The query speakers the app would match (>= 10 s of speech).
        speakers: Vec<Speaker>,
        /// Enrollment from the true segments, per reference speaker.
        enroll_ts: BTreeMap<String, Voiceprint>,
        /// Enrollment from the live pipeline's centroid, per true person.
        enroll_live: BTreeMap<String, Voiceprint>,
        /// Ground truth people with at least 10 s of reference speech.
        people: BTreeSet<String>,
    }

    fn analyse(id: &str, e: &Embedded, reference: &[Turn]) -> Meeting {
        let utts: Vec<LabelledUtterance> = e
            .utts
            .iter()
            .map(|(s, en, secs, emb)| LabelledUtterance { start_ms: *s, end_ms: *en, speaker: None, new_speaker: false, embedding: emb.clone(), seconds: *secs })
            .collect();
        // The live labels at the shipped threshold, then the merges of the pass after the meeting.
        let live = live_labels(&utts, DEFAULT_THRESHOLD);
        let merged = merged_labels(&utts, &live, DEFAULT_REFINE_THRESHOLD);
        let _ = RefineConfig::default();
        let history: Vec<LabelledUtterance> = utts.iter().zip(&merged).map(|(u, l)| LabelledUtterance { speaker: *l, ..u.clone() }).collect();
        let prints = centroids_by_speaker(&history, |u| u.speaker);
        let truth = truth_of_labels(&utts, &merged, reference);
        let mut speakers = Vec::new();
        let mut enroll_live: BTreeMap<String, Voiceprint> = BTreeMap::new();
        for (label, print) in prints {
            let Some((who, purity)) = truth.get(&label) else { continue };
            speakers.push(Speaker { truth: who.clone(), purity: *purity, print: print.clone() });
            if *purity >= 0.7 && enroll_live.get(who).is_none_or(|old| old.seconds < print.seconds) {
                enroll_live.insert(who.clone(), print);
            }
        }
        let mut enroll_ts = BTreeMap::new();
        for (who, pieces) in &e.pieces {
            if let Some(v) = centroid(pieces.iter().map(|(secs, emb)| (emb.as_slice(), *secs))) {
                enroll_ts.insert(who.clone(), v);
            }
        }
        let mut seconds: BTreeMap<&str, f64> = BTreeMap::new();
        for t in reference {
            *seconds.entry(t.speaker.as_str()).or_default() += t.end_s - t.start_s;
        }
        let people = seconds.into_iter().filter(|(_, s)| *s >= MIN_SPEAKER_SECONDS as f64).map(|(k, _)| k.to_string()).collect();
        Meeting { id: id.to_string(), speakers, enroll_ts, enroll_live, people }
    }

    fn files(dir: &Path) -> Vec<(String, PathBuf, PathBuf)> {
        let mut ids: Vec<String> = std::fs::read_dir(dir)
            .expect("dir")
            .filter_map(|e| e.ok())
            .filter(|e| e.path().extension().is_some_and(|x| x == "wav"))
            .filter_map(|e| e.path().file_stem().map(|s| s.to_string_lossy().to_string()))
            .collect();
        ids.sort();
        ids.into_iter().map(|id| (id.clone(), dir.join(format!("{id}.wav")), dir.join(format!("{id}.rttm")))).collect()
    }

    #[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Debug)]
    enum Group {
        Known,
        Half,
        Strangers,
        Single,
        Vox,
    }

    impl Group {
        fn name(self) -> &'static str {
            match self {
                Group::Known => "K: every speaker enrolled",
                Group::Half => "P: half of the speakers enrolled",
                Group::Strangers => "U: series speakers not enrolled",
                Group::Single => "S: AMI meetings that never repeat",
                Group::Vox => "V: VoxConverse (never enrolled)",
            }
        }
    }

    /// One scenario: the query speakers and the gallery they are matched against.
    struct Trial {
        group: Group,
        queries: Vec<Query>,
        gallery: Vec<PersonPrints>,
        /// Per query: is the true person in the gallery?
        known: Vec<bool>,
    }

    fn gallery_of(meetings: &[&Meeting], live: bool, excluded: &BTreeSet<String>) -> Vec<PersonPrints> {
        let mut by_person: BTreeMap<String, Vec<Vec<f32>>> = BTreeMap::new();
        for m in meetings {
            let enrolled = if live { &m.enroll_live } else { &m.enroll_ts };
            for (who, v) in enrolled {
                if !excluded.contains(who) {
                    by_person.entry(who.clone()).or_default().push(v.embedding.clone());
                }
            }
        }
        by_person.into_iter().map(|(id, positives)| PersonPrints { id, positives, rejects: vec![], bonus: 0.0 }).collect()
    }

    fn trials(ami: &[Meeting], vox: &[Meeting], live: bool) -> Vec<Trial> {
        let mut out = Vec::new();
        let mut add = |group: Group, q: &Meeting, others: &[&Meeting], excluded: BTreeSet<String>, only: Option<&BTreeSet<String>>| {
            let gallery = gallery_of(others, live, &excluded);
            let in_gallery: BTreeSet<&str> = gallery.iter().map(|p| p.id.as_str()).collect();
            let speakers: Vec<&Speaker> = q.speakers.iter().filter(|s| only.is_none_or(|o| o.contains(&s.truth))).collect();
            if speakers.is_empty() {
                return;
            }
            out.push(Trial {
                group,
                known: speakers.iter().map(|s| in_gallery.contains(s.truth.as_str())).collect(),
                queries: speakers.iter().map(|s| Query { embedding: s.print.embedding.clone(), truth: s.truth.clone() }).collect(),
                gallery,
            });
        };
        for q in ami {
            let others: Vec<&Meeting> = ami.iter().filter(|m| m.id != q.id).collect();
            // Which of this meeting's people appear in another meeting?
            let repeats: BTreeSet<String> =
                q.people.iter().filter(|p| others.iter().any(|o| o.people.contains(*p))).cloned().collect();
            if repeats.is_empty() {
                add(Group::Single, q, &others, BTreeSet::new(), None);
                continue;
            }
            add(Group::Known, q, &others, BTreeSet::new(), None);
            // U: nobody of the meeting is known.
            add(Group::Strangers, q, &others, q.people.clone(), None);
            // P: half of the repeating speakers are known (two runs, each half the other's complement).
            let list: Vec<String> = repeats.iter().cloned().collect();
            let (a, b) = list.split_at(list.len() / 2);
            add(Group::Half, q, &others, a.iter().cloned().collect(), None);
            add(Group::Half, q, &others, b.iter().cloned().collect(), None);
        }
        let all: Vec<&Meeting> = ami.iter().collect();
        for q in vox {
            add(Group::Vox, q, &all, BTreeSet::new(), None);
        }
        out
    }

    struct Row {
        all: Tally,
        known: Tally,
        unknown: Tally,
        by_group: BTreeMap<Group, Tally>,
    }

    fn sweep(trials: &[Trial], t: f32) -> Row {
        let mut row = Row { all: Tally::default(), known: Tally::default(), unknown: Tally::default(), by_group: BTreeMap::new() };
        for trial in trials {
            let outcomes = judge(&trial.queries, &trial.gallery, t);
            for (o, known) in outcomes.into_iter().zip(&trial.known) {
                row.all.add(o);
                if *known {
                    row.known.add(o);
                } else {
                    row.unknown.add(o);
                }
                row.by_group.entry(trial.group).or_default().add(o);
            }
        }
        row
    }

    fn table(trials: &[Trial], title: &str, thresholds: &[f32]) -> String {
        let mut s = format!("### {title}\n\n");
        let n_all: usize = trials.iter().map(|t| t.queries.len()).sum();
        let n_known: usize = trials.iter().map(|t| t.known.iter().filter(|k| **k).count()).sum();
        s.push_str(&format!("Trials: {n_all} speakers, {n_known} of them with their person in the gallery, {} with a stranger.\n\n", n_all - n_known));
        s.push_str("| threshold | wrong % (all) | right % (all) | unnamed % (all) | right % of known | wrong % of known | false accept % of strangers | wrong/n (all) |\n|---|---|---|---|---|---|---|---|\n");
        for &t in thresholds {
            let r = sweep(trials, t);
            s.push_str(&format!(
                "| {t:.2} | {:.1} | {:.1} | {:.1} | {:.1} | {:.1} | {:.1} | {}/{} |\n",
                r.all.pct(r.all.wrong),
                r.all.pct(r.all.right),
                r.all.pct(r.all.unnamed),
                r.known.pct(r.known.right),
                r.known.pct(r.known.wrong),
                r.unknown.pct(r.unknown.wrong),
                r.all.wrong,
                r.all.n(),
            ));
        }
        s.push_str("\nPer group (right/wrong/unnamed counts):\n\n| threshold |");
        let groups: Vec<Group> = [Group::Known, Group::Half, Group::Strangers, Group::Single, Group::Vox].to_vec();
        for g in &groups {
            s.push_str(&format!(" {} |", g.name()));
        }
        s.push_str("\n|---|");
        s.push_str(&"---|".repeat(groups.len()));
        s.push('\n');
        for &t in thresholds.iter().step_by(2) {
            let r = sweep(trials, t);
            s.push_str(&format!("| {t:.2} |"));
            for g in &groups {
                let c = r.by_group.get(g).copied().unwrap_or_default();
                s.push_str(&format!(" {}/{}/{} |", c.right, c.wrong, c.unnamed));
            }
            s.push('\n');
        }
        s.push('\n');
        s
    }

    /// Same-person vs different-person similarity of one speaker to one enrolled print.
    fn pair_table(ami: &[Meeting], live: bool) -> String {
        let mut same: Vec<f32> = Vec::new();
        let mut diff: Vec<f32> = Vec::new();
        for q in ami {
            for sp in &q.speakers {
                for o in ami.iter().filter(|o| o.id != q.id) {
                    let enrolled = if live { &o.enroll_live } else { &o.enroll_ts };
                    for (who, v) in enrolled {
                        let sim = similarity(&sp.print.embedding, std::slice::from_ref(&v.embedding)).unwrap_or(0.0);
                        if *who == sp.truth {
                            same.push(sim);
                        } else {
                            diff.push(sim);
                        }
                    }
                }
            }
        }
        let mut s = format!("Same person pairs: {}, different person pairs: {}.\n\n| threshold | same person at or above % | different person at or above % | different pairs at or above |\n|---|---|---|---|\n", same.len(), diff.len());
        let mut t = 0.30f32;
        while t <= 0.901 {
            let a = same.iter().filter(|x| **x >= t).count();
            let b = diff.iter().filter(|x| **x >= t).count();
            s.push_str(&format!("| {t:.2} | {:.1} | {:.2} | {b} |\n", a as f64 * 100.0 / same.len().max(1) as f64, b as f64 * 100.0 / diff.len().max(1) as f64));
            t += 0.04;
        }
        s.push('\n');
        s
    }

    #[test]
    #[ignore = "needs NEXQ_SPEAKER_MODEL, NEXQ_AMI_DIR and NEXQ_VOX_DIR"]
    fn speaker_memory_eval() {
        let model = std::env::var("NEXQ_SPEAKER_MODEL").expect("NEXQ_SPEAKER_MODEL");
        let ami_dir = PathBuf::from(std::env::var("NEXQ_AMI_DIR").expect("NEXQ_AMI_DIR"));
        let vox_dir = std::env::var("NEXQ_VOX_DIR").ok().map(PathBuf::from);
        let cache = std::env::var("NEXQ_MEMORY_EVAL_CACHE").ok().map(PathBuf::from);
        let mut embedder = SpeakerEmbedder::load(Path::new(&model)).expect("model");

        let mut ami = Vec::new();
        for (id, wav, rttm) in files(&ami_dir) {
            let (e, reference) = embed_file(&id, &wav, &rttm, true, &mut embedder, cache.as_deref());
            ami.push(analyse(&id, &e, &reference));
        }
        let mut vox = Vec::new();
        if let Some(dir) = vox_dir {
            for (id, wav, rttm) in files(&dir) {
                let (e, reference) = embed_file(&format!("vox_{id}"), &wav, &rttm, false, &mut embedder, cache.as_deref());
                vox.push(analyse(&format!("vox_{id}"), &e, &reference));
            }
        }

        let mut report = String::from("# Speaker memory calibration\n\n");
        report.push_str("Pipeline: shipped live clusterer (0.40) + after-meeting merges (0.40), centroids of utterances >= 1.2 s, speakers with >= 10 s.\n\n## Speakers found\n\n| meeting | speaker | true person | purity | seconds |\n|---|---|---|---|---|\n");
        for m in ami.iter().chain(&vox) {
            for s in &m.speakers {
                report.push_str(&format!("| {} | | {} | {:.2} | {:.0} |\n", m.id, s.truth, s.purity, s.print.seconds));
            }
        }
        report.push('\n');
        let grid: Vec<f32> = (15..=46).map(|i| i as f32 * 0.02).collect();
        for (live, name) in [(false, "Enrolled from the true segments (spec protocol)"), (true, "Enrolled from the live pipeline centroid (what the app stores)")] {
            report.push_str(&format!("## {name}\n\n"));
            report.push_str(&format!("### Similarity of one speaker to one enrolled print\n\n{}", pair_table(&ami, live)));
            report.push_str(&table(&trials(&ami, &vox, live), "Matching (score = similarity, no calendar bonus)", &grid));
        }
        eprintln!("{report}");
        let out = std::env::var("NEXQ_MEMORY_EVAL_OUT").unwrap_or_else(|_| "speaker-memory-eval.md".into());
        std::fs::write(out, &report).expect("write report");
    }
}
