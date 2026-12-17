//! Diarization error rate (DER) and the evaluation run behind
//! `verify/diarization.md`.
//!
//! The scorer follows pyannote.metrics / md-eval: 10 ms frames, a collar
//! around every reference boundary that is not scored (0.25 s on each side),
//! the best one-to-one mapping between reference and hypothesis speakers
//! (Hungarian), and DER = (missed + false alarm + confusion) / reference
//! speech. Overlapped reference speech counts (a single-speaker output misses
//! the second talker), and a second figure skips it.
//!
//! The real run is `#[ignore]`d: it needs the model file and a directory of
//! `<id>.wav` + `<id>.rttm` pairs (see the environment variables on
//! [`evaluate_directory`]).

// Frame arithmetic reads better as loops over frame numbers.
#![allow(clippy::needless_range_loop)]

const FRAME_MS: u64 = 10;

/// One speaker turn.
#[derive(Debug, Clone, PartialEq)]
pub struct Turn {
    pub start_s: f64,
    pub end_s: f64,
    pub speaker: String,
}

/// Parses `SPEAKER <file> 1 <start> <dur> <NA> <NA> <speaker> <NA> <NA>` lines.
pub fn parse_rttm(text: &str) -> Vec<Turn> {
    text.lines()
        .filter_map(|line| {
            let f: Vec<&str> = line.split_whitespace().collect();
            if f.len() < 8 || f[0] != "SPEAKER" {
                return None;
            }
            let start: f64 = f[3].parse().ok()?;
            let dur: f64 = f[4].parse().ok()?;
            Some(Turn { start_s: start, end_s: start + dur, speaker: f[7].to_string() })
        })
        .collect()
}

#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub struct Der {
    pub missed: f64,
    pub false_alarm: f64,
    pub confusion: f64,
    /// Seconds of reference speech scored.
    pub total: f64,
}

impl Der {
    pub fn rate(&self) -> f64 {
        if self.total <= 0.0 {
            0.0
        } else {
            (self.missed + self.false_alarm + self.confusion) / self.total
        }
    }

    pub fn add(&mut self, other: &Der) {
        self.missed += other.missed;
        self.false_alarm += other.false_alarm;
        self.confusion += other.confusion;
        self.total += other.total;
    }
}

/// Optimal one-to-one assignment maximising `gain[row][col]` (rows and columns
/// may differ in number). Returns, per row, the chosen column.
pub fn best_mapping(gain: &[Vec<f64>]) -> Vec<Option<usize>> {
    let rows = gain.len();
    let cols = gain.first().map_or(0, |r| r.len());
    let n = rows.max(cols);
    if n == 0 {
        return vec![None; rows];
    }
    // Hungarian algorithm on a square cost matrix (cost = -gain, padding 0).
    let cost = |i: usize, j: usize| -> f64 {
        if i < rows && j < cols {
            -gain[i][j]
        } else {
            0.0
        }
    };
    let inf = f64::INFINITY;
    let mut u = vec![0.0; n + 1];
    let mut v = vec![0.0; n + 1];
    let mut p = vec![0usize; n + 1];
    let mut way = vec![0usize; n + 1];
    for i in 1..=n {
        p[0] = i;
        let mut j0 = 0;
        let mut minv = vec![inf; n + 1];
        let mut used = vec![false; n + 1];
        loop {
            used[j0] = true;
            let i0 = p[j0];
            let mut delta = inf;
            let mut j1 = 0;
            for j in 1..=n {
                if !used[j] {
                    let cur = cost(i0 - 1, j - 1) - u[i0] - v[j];
                    if cur < minv[j] {
                        minv[j] = cur;
                        way[j] = j0;
                    }
                    if minv[j] < delta {
                        delta = minv[j];
                        j1 = j;
                    }
                }
            }
            for j in 0..=n {
                if used[j] {
                    u[p[j]] += delta;
                    v[j] -= delta;
                } else {
                    minv[j] -= delta;
                }
            }
            j0 = j1;
            if p[j0] == 0 {
                break;
            }
        }
        loop {
            let j1 = way[j0];
            p[j0] = p[j1];
            j0 = j1;
            if j0 == 0 {
                break;
            }
        }
    }
    let mut result = vec![None; rows];
    for j in 1..=n {
        let i = p[j];
        if i >= 1 && i <= rows && j <= cols {
            result[i - 1] = Some(j - 1);
        }
    }
    result
}

/// DER of `hypothesis` (one speaker per stretch, string labels) against
/// `reference` over `[0, duration_s)`.
pub fn score(reference: &[Turn], hypothesis: &[Turn], duration_s: f64, collar_s: f64, skip_overlap: bool) -> Der {
    let frames = (duration_s * 1000.0 / FRAME_MS as f64).ceil() as usize + 1;
    let ref_names: Vec<String> = {
        let mut names: Vec<String> = reference.iter().map(|t| t.speaker.clone()).collect();
        names.sort();
        names.dedup();
        names
    };
    let hyp_names: Vec<String> = {
        let mut names: Vec<String> = hypothesis.iter().map(|t| t.speaker.clone()).collect();
        names.sort();
        names.dedup();
        names
    };
    let frame_of = |s: f64| ((s * 1000.0 / FRAME_MS as f64).round().max(0.0) as usize).min(frames);
    // Reference speakers per frame (bitset up to 64 speakers) and the hypothesis label.
    let mut ref_mask = vec![0u64; frames];
    for t in reference {
        let i = ref_names.iter().position(|n| *n == t.speaker).unwrap_or(0).min(63);
        for f in frame_of(t.start_s)..frame_of(t.end_s) {
            ref_mask[f] |= 1 << i;
        }
    }
    let mut hyp_label: Vec<Option<usize>> = vec![None; frames];
    for t in hypothesis {
        let i = hyp_names.iter().position(|n| *n == t.speaker).unwrap_or(0);
        for f in frame_of(t.start_s)..frame_of(t.end_s) {
            hyp_label[f] = Some(i);
        }
    }
    // Frames inside a collar around a reference boundary are not scored.
    let mut ignored = vec![false; frames];
    let collar_frames = (collar_s * 1000.0 / FRAME_MS as f64).round() as usize;
    if collar_frames > 0 {
        for t in reference {
            for boundary in [frame_of(t.start_s), frame_of(t.end_s)] {
                for f in boundary.saturating_sub(collar_frames)..(boundary + collar_frames).min(frames) {
                    ignored[f] = true;
                }
            }
        }
    }
    let scored = |f: usize| !ignored[f] && !(skip_overlap && ref_mask[f].count_ones() > 1);
    // Best mapping from co-occurrence.
    let mut gain = vec![vec![0.0f64; hyp_names.len()]; ref_names.len()];
    for f in 0..frames {
        if !scored(f) {
            continue;
        }
        if let Some(h) = hyp_label[f] {
            for r in 0..ref_names.len() {
                if ref_mask[f] >> r & 1 == 1 {
                    gain[r][h] += 1.0;
                }
            }
        }
    }
    let mapping = best_mapping(&gain);
    let mut der = Der::default();
    let unit = FRAME_MS as f64 / 1000.0;
    for f in 0..frames {
        if !scored(f) {
            continue;
        }
        let n_ref = ref_mask[f].count_ones() as f64;
        let n_hyp = if hyp_label[f].is_some() { 1.0 } else { 0.0 };
        let correct = match hyp_label[f] {
            Some(h) => (0..ref_names.len()).any(|r| ref_mask[f] >> r & 1 == 1 && mapping[r] == Some(h)) as u8 as f64,
            None => 0.0,
        };
        der.total += n_ref * unit;
        der.missed += (n_ref - n_hyp).max(0.0) * unit;
        der.false_alarm += (n_hyp - n_ref).max(0.0) * unit;
        der.confusion += (n_ref.min(n_hyp) - correct) * unit;
    }
    der
}

/// Merges neighbouring turns of one label that touch (gap under `max_gap_s`).
pub fn merge_turns(turns: &[Turn], max_gap_s: f64) -> Vec<Turn> {
    let mut out: Vec<Turn> = Vec::new();
    for t in turns {
        match out.last_mut() {
            Some(last) if last.speaker == t.speaker && t.start_s - last.end_s <= max_gap_s => last.end_s = last.end_s.max(t.end_s),
            _ => out.push(t.clone()),
        }
    }
    out
}

/// Reads a 16 kHz mono WAV (first channel of a wider one) as f32.
pub fn read_wav(path: &std::path::Path) -> Result<Vec<f32>, String> {
    let mut reader = hound::WavReader::open(path).map_err(|e| format!("{}: {e}", path.display()))?;
    let spec = reader.spec();
    if spec.sample_rate != 16_000 {
        return Err(format!("{}: {} Hz, expected 16000", path.display(), spec.sample_rate));
    }
    let channels = spec.channels as usize;
    let samples: Vec<f32> = match spec.sample_format {
        hound::SampleFormat::Int => {
            let scale = (1i64 << (spec.bits_per_sample - 1)) as f32;
            reader.samples::<i32>().filter_map(|s| s.ok()).map(|s| s as f32 / scale).collect()
        }
        hound::SampleFormat::Float => reader.samples::<f32>().filter_map(|s| s.ok()).collect(),
    };
    Ok(samples.into_iter().step_by(channels.max(1)).collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn turn(start: f64, end: f64, speaker: &str) -> Turn {
        Turn { start_s: start, end_s: end, speaker: speaker.to_string() }
    }

    #[test]
    fn rttm_lines_parse() {
        let turns = parse_rttm("SPEAKER f 1 1.500 2.000 <NA> <NA> spk01 <NA> <NA>\nbad line\nSPEAKER f 1 0 1 <NA> <NA> B <NA> <NA>");
        assert_eq!(turns, vec![turn(1.5, 3.5, "spk01"), turn(0.0, 1.0, "B")]);
    }

    #[test]
    fn a_perfect_hypothesis_with_other_names_scores_zero() {
        let reference = vec![turn(0.0, 5.0, "A"), turn(5.0, 10.0, "B"), turn(10.0, 15.0, "A")];
        let hypothesis = vec![turn(0.0, 5.0, "x"), turn(5.0, 10.0, "y"), turn(10.0, 15.0, "x")];
        let der = score(&reference, &hypothesis, 15.0, 0.0, false);
        assert!(der.rate() < 1e-9, "{der:?}");
        assert!((der.total - 15.0).abs() < 0.05);
    }

    #[test]
    fn confusion_missed_and_false_alarm_are_counted() {
        let reference = vec![turn(0.0, 10.0, "A"), turn(10.0, 20.0, "B")];
        // Second half called A (5 s of it wrongly), the last 5 s missing, 2 s of noise after the end.
        let hypothesis = vec![turn(0.0, 15.0, "A"), turn(20.0, 22.0, "A")];
        let der = score(&reference, &hypothesis, 22.0, 0.0, false);
        assert!((der.confusion - 5.0).abs() < 0.05, "{der:?}");
        assert!((der.missed - 5.0).abs() < 0.05, "{der:?}");
        assert!((der.false_alarm - 2.0).abs() < 0.05, "{der:?}");
        assert!((der.rate() - 0.6).abs() < 0.01);
    }

    #[test]
    fn the_collar_hides_errors_at_boundaries() {
        let reference = vec![turn(0.0, 10.0, "A"), turn(10.0, 20.0, "B")];
        let hypothesis = vec![turn(0.0, 10.2, "A"), turn(10.2, 20.0, "B")]; // 0.2 s late switch
        assert!(score(&reference, &hypothesis, 20.0, 0.0, false).rate() > 0.005);
        assert!(score(&reference, &hypothesis, 20.0, 0.25, false).rate() < 1e-9);
    }

    #[test]
    fn overlapped_reference_speech_counts_as_missed_unless_skipped() {
        let reference = vec![turn(0.0, 10.0, "A"), turn(4.0, 6.0, "B")];
        let hypothesis = vec![turn(0.0, 10.0, "x")];
        let with = score(&reference, &hypothesis, 10.0, 0.0, false);
        assert!((with.missed - 2.0).abs() < 0.05, "{with:?}");
        let without = score(&reference, &hypothesis, 10.0, 0.0, true);
        assert!(without.rate() < 1e-9, "{without:?}");
    }

    #[test]
    fn the_mapping_is_the_best_one_to_one_assignment() {
        // Rows are reference speakers: 0 overlaps column 1 most, 1 overlaps column 0.
        assert_eq!(best_mapping(&[vec![1.0, 9.0], vec![8.0, 2.0]]), vec![Some(1), Some(0)]);
        // More reference speakers than hypothesis speakers: one stays unmatched.
        let m = best_mapping(&[vec![5.0], vec![9.0], vec![1.0]]);
        assert_eq!(m, vec![None, Some(0), None]);
        // Greedy would take 10 first and end with 10 + 1; optimal is 9 + 9.
        assert_eq!(best_mapping(&[vec![10.0, 9.0], vec![9.0, 1.0]]), vec![Some(1), Some(0)]);
    }

    #[test]
    fn one_speaker_for_everything_is_the_naive_baseline() {
        let reference = vec![turn(0.0, 6.0, "A"), turn(6.0, 10.0, "B")];
        let hypothesis = vec![turn(0.0, 10.0, "x")];
        let der = score(&reference, &hypothesis, 10.0, 0.0, false);
        assert!((der.rate() - 0.4).abs() < 0.01, "the smaller speaker's share: {der:?}");
    }

    #[test]
    fn merge_turns_joins_touching_turns_of_one_speaker() {
        let merged = merge_turns(&[turn(0.0, 1.0, "a"), turn(1.2, 2.0, "a"), turn(2.1, 3.0, "b"), turn(3.1, 4.0, "a")], 0.5);
        assert_eq!(merged, vec![turn(0.0, 2.0, "a"), turn(2.1, 3.0, "b"), turn(3.1, 4.0, "a")]);
    }
}

/// The real evaluation: embeds every `<id>.wav` in a directory, clusters live
/// and after the meeting at several thresholds, and prints DER per file and in
/// total. Run with
///
/// `NEXQ_SPEAKER_MODEL=<onnx> NEXQ_DIAR_EVAL_DIR=<dir with wav+rttm> NEXQ_DIAR_EVAL_OUT=<markdown path>
///  cargo test --lib diarize::eval::real -- --ignored --nocapture`
#[cfg(test)]
pub(crate) mod real {
    use super::*;
    use crate::diarize::cluster::{recluster, Observation, OnlineClusterer, OnlineConfig, RefineConfig};
    use crate::diarize::embedder::SpeakerEmbedder;
    use crate::diarize::pipeline::{embed_recording, LabelledUtterance, SegmenterConfig};
    use crate::diarize::timeline::{fill_unlabelled, Entry};

    pub(crate) fn hypothesis(utts:&[LabelledUtterance], labels: &[Option<usize>]) -> Vec<Turn> {
        let mut entries: Vec<Entry> =
            utts.iter().zip(labels).map(|(u, l)| Entry { start_ms: u.start_ms, end_ms: u.end_ms, speaker: *l }).collect();
        fill_unlabelled(&mut entries);
        let turns: Vec<Turn> = entries
            .iter()
            .filter_map(|e| e.speaker.map(|s| Turn { start_s: e.start_ms as f64 / 1000.0, end_s: e.end_ms as f64 / 1000.0, speaker: format!("S{s}") }))
            .collect();
        merge_turns(&turns, 0.0)
    }

    pub(crate) fn live_labels(utts:&[LabelledUtterance], threshold: f32) -> Vec<Option<usize>> {
        let mut c = OnlineClusterer::new(OnlineConfig { threshold, ..OnlineConfig::default() });
        utts.iter()
            .map(|u| u.embedding.as_ref().and_then(|e| c.assign(e, crate::diarize::cluster::Evidence { seconds: u.seconds })))
            .collect()
    }

    /// What the saved transcript looks like after the meeting: the live labels
    /// with the speakers the second look found to be one person merged.
    pub(crate) fn merged_labels(utts:&[LabelledUtterance], live: &[Option<usize>], threshold: f32) -> Vec<Option<usize>> {
        let history: Vec<LabelledUtterance> =
            utts.iter().zip(live).map(|(u, l)| LabelledUtterance { speaker: *l, ..u.clone() }).collect();
        let merges = crate::diarize::post::second_look(&history, RefineConfig { merge_threshold: threshold, ..RefineConfig::default() }).merges;
        live.iter().map(|l| l.map(|l| merges.iter().find(|(from, _)| *from == l).map_or(l, |(_, into)| *into))).collect()
    }

    pub(crate) fn post_labels(utts:&[LabelledUtterance], threshold: f32) -> Vec<Option<usize>> {
        let indexed: Vec<usize> = (0..utts.len()).filter(|&i| utts[i].embedding.is_some()).collect();
        let observations: Vec<Observation> =
            indexed.iter().map(|&i| Observation { embedding: utts[i].embedding.clone().unwrap(), seconds: utts[i].seconds }).collect();
        let labels = recluster(&observations, RefineConfig { merge_threshold: threshold, ..RefineConfig::default() });
        let mut out = vec![None; utts.len()];
        for (k, &i) in indexed.iter().enumerate() {
            out[i] = Some(labels[k]);
        }
        out
    }

    #[test]
    #[ignore = "needs NEXQ_SPEAKER_MODEL and NEXQ_DIAR_EVAL_DIR"]
    fn evaluate_directory() {
        let model = std::env::var("NEXQ_SPEAKER_MODEL").expect("NEXQ_SPEAKER_MODEL");
        let dir = std::path::PathBuf::from(std::env::var("NEXQ_DIAR_EVAL_DIR").expect("NEXQ_DIAR_EVAL_DIR"));
        let limit: usize = std::env::var("NEXQ_DIAR_EVAL_FILES").ok().and_then(|v| v.parse().ok()).unwrap_or(usize::MAX);
        let mut embedder = SpeakerEmbedder::load(std::path::Path::new(&model)).expect("model");
        let mut ids: Vec<String> = std::fs::read_dir(&dir)
            .unwrap()
            .filter_map(|e| e.ok())
            .filter_map(|e| e.path().file_stem().map(|s| s.to_string_lossy().to_string()).filter(|_| e.path().extension().is_some_and(|x| x == "wav")))
            .collect();
        ids.sort();
        ids.truncate(limit);

        let mut seg_config = SegmenterConfig::default();
        if let Some(v) = std::env::var("NEXQ_DIAR_MAX_UTT_S").ok().and_then(|v| v.parse::<usize>().ok()) {
            seg_config.max_samples = v * 16_000;
        }
        if let Some(v) = std::env::var("NEXQ_DIAR_GAP_WINDOWS").ok().and_then(|v| v.parse::<usize>().ok()) {
            seg_config.gap_windows = v;
        }
        let thresholds = [0.25f32, 0.3, 0.35, 0.4, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7];
        // [threshold index] -> DER sums for live, post (collar 0.25), plus without overlap.
        let mut live: Vec<(Der, Der)> = vec![(Der::default(), Der::default()); thresholds.len()];
        let mut post: Vec<(Der, Der)> = vec![(Der::default(), Der::default()); thresholds.len()];
        // Live labels at the shipped live threshold with the after-meeting merges applied, per merge threshold.
        let mut merged: Vec<Der> = vec![Der::default(); thresholds.len()];
        let mut baseline = (Der::default(), Der::default());
        let mut per_file = String::new();
        let mut speed = (0.0f64, 0.0f64);
        for id in &ids {
            let audio = read_wav(&dir.join(format!("{id}.wav"))).expect("wav");
            let reference = parse_rttm(&std::fs::read_to_string(dir.join(format!("{id}.rttm"))).expect("rttm"));
            let seconds = audio.len() as f64 / 16_000.0;
            let started = std::time::Instant::now();
            let utts = embed_recording(&audio, crate::stt::vad::create(), seg_config, &mut embedder, &|| false);
            let took = started.elapsed().as_secs_f64();
            speed.0 += took;
            speed.1 += seconds;
            let ref_speakers = reference.iter().map(|t| t.speaker.as_str()).collect::<std::collections::BTreeSet<_>>().len();
            per_file.push_str(&format!("| {id} | {:.0} | {ref_speakers} | {} |", seconds, utts.len()));
            // Naive baseline: every detected utterance is one speaker.
            let one = hypothesis(&utts, &vec![Some(0); utts.len()]);
            baseline.0.add(&score(&reference, &one, seconds, 0.25, false));
            baseline.1.add(&score(&reference, &one, seconds, 0.25, true));
            let mut row = String::new();
            for (k, &t) in thresholds.iter().enumerate() {
                let hl = hypothesis(&utts, &live_labels(&utts, t));
                let pl = hypothesis(&utts, &post_labels(&utts, t));
                let live_at_default = live_labels(&utts, crate::diarize::cluster::DEFAULT_THRESHOLD);
                let ml = hypothesis(&utts, &merged_labels(&utts, &live_at_default, t));
                merged[k].add(&score(&reference, &ml, seconds, 0.25, false));
                let (l1, l2) = (score(&reference, &hl, seconds, 0.25, false), score(&reference, &hl, seconds, 0.25, true));
                let (p1, p2) = (score(&reference, &pl, seconds, 0.25, false), score(&reference, &pl, seconds, 0.25, true));
                live[k].0.add(&l1);
                live[k].1.add(&l2);
                post[k].0.add(&p1);
                post[k].1.add(&p2);
                row.push_str(&format!(" {:.1}/{:.1} |", l1.rate() * 100.0, p1.rate() * 100.0));
            }
            per_file.push_str(&row);
            per_file.push('\n');
            eprintln!("{id}: {seconds:.0} s audio, {} utterances, embedded in {took:.1} s ({:.3} x real time)", utts.len(), took / seconds);
        }

        let mut report = String::new();
        report.push_str(&format!("Files: {}; audio {:.0} min; embedding+VAD speed {:.3} x real time (one thread)\n\n", ids.len(), speed.1 / 60.0, speed.0 / speed.1));
        report.push_str(&format!(
            "Naive baseline (every detected utterance one speaker): DER {:.1}% (without overlap {:.1}%); missed {:.1}% and false alarm {:.1}% of it are the speech detector's, in every row below\n\n",
            baseline.0.rate() * 100.0,
            baseline.1.rate() * 100.0,
            baseline.0.missed / baseline.0.total * 100.0,
            baseline.0.false_alarm / baseline.0.total * 100.0
        ));
        report.push_str("| threshold | live DER % | live (no overlap) | live confusion % | post DER % | post (no overlap) | post confusion % |\n|---|---|---|---|---|---|---|\n");
        for (k, t) in thresholds.iter().enumerate() {
            report.push_str(&format!(
                "| {t:.2} | {:.1} | {:.1} | {:.1} | {:.1} | {:.1} | {:.1} |\n",
                live[k].0.rate() * 100.0,
                live[k].1.rate() * 100.0,
                live[k].0.confusion / live[k].0.total * 100.0,
                post[k].0.rate() * 100.0,
                post[k].1.rate() * 100.0,
                post[k].0.confusion / post[k].0.total * 100.0
            ));
        }
        report.push_str("\nLive labels at the shipped live threshold, with the after-meeting merges applied (merge threshold in the first column):\n\n| merge threshold | DER % |\n|---|---|\n");
        for (k, t) in thresholds.iter().enumerate() {
            report.push_str(&format!("| {t:.2} | {:.1} |\n", merged[k].rate() * 100.0));
        }
        report.push_str("\nPer file (live/post DER % at each threshold):\n\n| file | seconds | speakers | utterances |");
        for t in thresholds {
            report.push_str(&format!(" {t:.2} |"));
        }
        report.push('\n');
        report.push_str(&format!("|---|---|---|---|{}\n", "---|".repeat(thresholds.len())));
        report.push_str(&per_file);
        eprintln!("{report}");
        if let Ok(out) = std::env::var("NEXQ_DIAR_EVAL_OUT") {
            std::fs::write(out, &report).expect("write report");
        }
    }

    type SharedModel = std::sync::Arc<std::sync::Mutex<(SpeakerEmbedder, std::collections::HashMap<u64, Vec<f32>>)>>;

    /// Embedder shared between passes, with the answers kept: the placement passes feed the same audio, so the
    /// second one costs no embedding (and gets the very same embeddings).
    struct SharedEmbedder {
        inner: SharedModel,
    }

    impl crate::diarize::pipeline::Embed for SharedEmbedder {
        fn embed(&mut self, audio: &[f32]) -> Result<Vec<f32>, String> {
            use std::hash::{Hash, Hasher};
            let mut h = std::collections::hash_map::DefaultHasher::new();
            audio.len().hash(&mut h);
            for s in audio {
                s.to_bits().hash(&mut h);
            }
            let key = h.finish();
            let mut guard = self.inner.lock().unwrap();
            if let Some(hit) = guard.1.get(&key) {
                return Ok(hit.clone());
            }
            let e = guard.0.embed(audio)?;
            guard.1.insert(key, e.clone());
            Ok(e)
        }
    }

    /// How the wall clock and the stream relate in a streaming pass.
    #[derive(Clone, Copy, PartialEq)]
    enum Stream {
        /// Every chunk arrives, stamped with its exact capture time.
        Continuous,
        /// Every chunk arrives, stamped with its capture time plus up to 40 ms of scheduling noise (never going back).
        Jitter,
        /// Chunks whose peak is below the gate are not sent at all (system audio sends nothing while it is silent),
        /// the rest are stamped with their exact capture time: the stream has gaps.
        Gated(f32),
    }

    /// Feeds one recording through the real streaming path (`Diarizer::push` with a wall-clock stamp per chunk, then
    /// `flush`) and returns its labelled utterances with times relative to the recording start.
    fn stream_recording(audio: &[f32], chunk: usize, mode: Stream, embedder: &SharedModel) -> Vec<LabelledUtterance> {
        use crate::diarize::pipeline::Diarizer;
        const T0: u64 = 1_700_000_000_000;
        let mut d = Diarizer::new(crate::stt::vad::create(), Box::new(SharedEmbedder { inner: embedder.clone() }), OnlineConfig::default());
        let mut out = Vec::new();
        let mut rng = 0x2545_F491_4F6C_DD1Du64;
        let mut last_stamp = 0u64;
        let mut end = 0usize;
        for piece in audio.chunks(chunk) {
            end += piece.len();
            let exact = T0 + end as u64 * 1000 / 16_000;
            let stamp = match mode {
                Stream::Jitter => {
                    rng ^= rng << 13;
                    rng ^= rng >> 7;
                    rng ^= rng << 17;
                    (exact + rng % 41).max(last_stamp)
                }
                _ => exact,
            };
            last_stamp = stamp;
            if let Stream::Gated(gate) = mode {
                if piece.iter().fold(0.0f32, |m, s| m.max(s.abs())) < gate {
                    continue;
                }
            }
            out.extend(d.push(piece, stamp));
        }
        out.extend(d.flush());
        for u in &mut out {
            u.start_ms = u.start_ms.saturating_sub(T0);
            u.end_ms = u.end_ms.saturating_sub(T0);
        }
        out
    }

    /// The streaming counterpart of [`evaluate_directory`]: each recording goes through the path the app runs live
    /// (100 ms chunks with wall-clock stamps, `Diarizer::push`, the shipped online threshold) instead of
    /// `embed_recording` and offline labels, and is scored with the same scorer, once with the start of an
    /// utterance placed as shipped and once as before the gap fix (`OLD_GAP_PLACEMENT`). The speaker labels do not
    /// depend on the placement; only the times do.
    ///
    /// `NEXQ_SPEAKER_MODEL`, `NEXQ_DIAR_EVAL_DIR`, optional `NEXQ_DIAR_EVAL_FILES`, `NEXQ_DIAR_EVAL_OUT`,
    /// `NEXQ_DIAR_STREAM_CHUNK_MS` (100) and `NEXQ_DIAR_STREAM_GATE` (peak below which a chunk is not sent in the
    /// gated pass, 0.002).
    #[test]
    #[ignore = "needs NEXQ_SPEAKER_MODEL and NEXQ_DIAR_EVAL_DIR"]
    fn evaluate_streaming() {
        use crate::diarize::pipeline::OLD_GAP_PLACEMENT;
        use std::sync::atomic::Ordering;
        let model = std::env::var("NEXQ_SPEAKER_MODEL").expect("NEXQ_SPEAKER_MODEL");
        let dir = std::path::PathBuf::from(std::env::var("NEXQ_DIAR_EVAL_DIR").expect("NEXQ_DIAR_EVAL_DIR"));
        let limit: usize = std::env::var("NEXQ_DIAR_EVAL_FILES").ok().and_then(|v| v.parse().ok()).unwrap_or(usize::MAX);
        let chunk_ms: usize = std::env::var("NEXQ_DIAR_STREAM_CHUNK_MS").ok().and_then(|v| v.parse().ok()).unwrap_or(100);
        let gate: f32 = std::env::var("NEXQ_DIAR_STREAM_GATE").ok().and_then(|v| v.parse().ok()).unwrap_or(0.002);
        let chunk = chunk_ms * 16;
        let embedder: SharedModel = std::sync::Arc::new(std::sync::Mutex::new((
            SpeakerEmbedder::load(std::path::Path::new(&model)).expect("model"),
            std::collections::HashMap::new(),
        )));
        let mut ids: Vec<String> = std::fs::read_dir(&dir)
            .unwrap()
            .filter_map(|e| e.ok())
            .filter_map(|e| e.path().file_stem().map(|s| s.to_string_lossy().to_string()).filter(|_| e.path().extension().is_some_and(|x| x == "wav")))
            .collect();
        ids.sort();
        ids.truncate(limit);

        let modes = [("continuous", Stream::Continuous), ("jitter", Stream::Jitter), ("gated", Stream::Gated(gate))];
        // [mode][placement: 0 new, 1 old] -> (live, live with the merges after the meeting)
        let mut totals = vec![[(Der::default(), Der::default()); 2]; modes.len()];
        let mut shifted = vec![(0usize, 0usize); modes.len()];
        let mut per_file = String::from(
            "| file | seconds | stream | new live DER % | old live DER % | new merged % | old merged % |\n|---|---|---|---|---|---|---|\n",
        );
        for id in &ids {
            let audio = read_wav(&dir.join(format!("{id}.wav"))).expect("wav");
            let reference = parse_rttm(&std::fs::read_to_string(dir.join(format!("{id}.rttm"))).expect("rttm"));
            let seconds = audio.len() as f64 / 16_000.0;
            for (m, (name, mode)) in modes.iter().enumerate() {
                let mut ders = [(Der::default(), Der::default()); 2];
                let mut by_placement: Vec<Vec<LabelledUtterance>> = Vec::new();
                for placement in 0..2 {
                    OLD_GAP_PLACEMENT.store(placement == 1, Ordering::Relaxed);
                    let utts = stream_recording(&audio, chunk, *mode, &embedder);
                    OLD_GAP_PLACEMENT.store(false, Ordering::Relaxed);
                    let live: Vec<Option<usize>> = utts.iter().map(|u| u.speaker).collect();
                    let live_der = score(&reference, &hypothesis(&utts, &live), seconds, 0.25, false);
                    let merges = crate::diarize::post::second_look(&utts, RefineConfig::default()).merges;
                    let merged: Vec<Option<usize>> =
                        live.iter().map(|l| l.map(|l| merges.iter().find(|(from, _)| *from == l).map_or(l, |(_, into)| *into))).collect();
                    let merged_der = score(&reference, &hypothesis(&utts, &merged), seconds, 0.25, false);
                    ders[placement] = (live_der, merged_der);
                    totals[m][placement].0.add(&live_der);
                    totals[m][placement].1.add(&merged_der);
                    by_placement.push(utts);
                }
                let (a, b) = (&by_placement[0], &by_placement[1]);
                assert_eq!(a.len(), b.len(), "the placement must not change which utterances exist");
                assert!(a.iter().zip(b).all(|(x, y)| x.speaker == y.speaker), "the placement must not change a speaker label");
                shifted[m].0 += a.iter().zip(b).filter(|(x, y)| x.start_ms != y.start_ms).count();
                shifted[m].1 += a.len();
                per_file.push_str(&format!(
                    "| {id} | {seconds:.0} | {name} | {:.2} | {:.2} | {:.2} | {:.2} |\n",
                    ders[0].0.rate() * 100.0,
                    ders[1].0.rate() * 100.0,
                    ders[0].1.rate() * 100.0,
                    ders[1].1.rate() * 100.0
                ));
                eprintln!("{id} {name}: new {:.2} old {:.2}", ders[0].0.rate() * 100.0, ders[1].0.rate() * 100.0);
            }
        }

        let mut report = format!("Streaming eval: {} files, {chunk_ms} ms chunks, shipped online threshold, gate {gate} for the gated pass\n\n", ids.len());
        report.push_str(
            "| stream | placement | live DER % | live confusion % | live missed % | live false alarm % | merged DER % | merged confusion % | starts moved by the fix |\n|---|---|---|---|---|---|---|---|---|\n",
        );
        for (m, (name, _)) in modes.iter().enumerate() {
            for (placement, label) in ["new (shipped)", "old (before the fix)"].iter().enumerate() {
                let (l, g) = &totals[m][placement];
                report.push_str(&format!(
                    "| {name} | {label} | {:.2} | {:.2} | {:.2} | {:.2} | {:.2} | {:.2} | {}/{} |\n",
                    l.rate() * 100.0,
                    l.confusion / l.total * 100.0,
                    l.missed / l.total * 100.0,
                    l.false_alarm / l.total * 100.0,
                    g.rate() * 100.0,
                    g.confusion / g.total * 100.0,
                    shifted[m].0,
                    shifted[m].1
                ));
            }
        }
        report.push_str("\nPer file:\n\n");
        report.push_str(&per_file);
        eprintln!("{report}");
        if let Ok(out) = std::env::var("NEXQ_DIAR_EVAL_OUT") {
            std::fs::write(out, &report).expect("write report");
        }
    }
}
