//! Grouping speaker embeddings into people.
//!
//! [`OnlineClusterer`] runs live: one embedding per utterance, each joins the
//! closest known speaker when the cosine similarity reaches the threshold and
//! otherwise starts a new one. [`recluster`] runs after the meeting on every
//! embedding at once (average-linkage agglomerative clustering, then a few
//! passes that move each utterance to its nearest speaker), so an early
//! mistake made without hindsight can be fixed.

/// L2-normalises `v` (a zero vector stays zero).
pub fn normalize(v: &[f32]) -> Vec<f32> {
    let norm = v.iter().map(|x| x * x).sum::<f32>().sqrt();
    if norm <= f32::EPSILON {
        return v.to_vec();
    }
    v.iter().map(|x| x / norm).collect()
}

/// Cosine similarity of two vectors.
pub fn cosine(a: &[f32], b: &[f32]) -> f32 {
    let (mut dot, mut na, mut nb) = (0.0f32, 0.0f32, 0.0f32);
    for (x, y) in a.iter().zip(b) {
        dot += x * y;
        na += x * x;
        nb += y * y;
    }
    let denom = (na * nb).sqrt();
    if denom <= f32::EPSILON {
        0.0
    } else {
        dot / denom
    }
}

/// What a clusterer needs to know about one utterance.
#[derive(Debug, Clone, Copy)]
pub struct Evidence {
    /// Seconds of speech behind the embedding. Short clips give weak
    /// embeddings: they may join a speaker but never start one or move one.
    pub seconds: f32,
}

#[derive(Debug, Clone)]
struct Centroid {
    /// Sum of the normalised embeddings that joined (weighted by seconds).
    sum: Vec<f32>,
}

impl Centroid {
    fn direction(&self) -> Vec<f32> {
        normalize(&self.sum)
    }
}

/// Settings of the live clusterer.
#[derive(Debug, Clone, Copy)]
pub struct OnlineConfig {
    /// Cosine similarity at or above which an utterance joins a speaker.
    pub threshold: f32,
    /// Fewest seconds of speech an utterance needs to start a new speaker
    /// or to move a speaker's centre.
    pub min_seconds_to_learn: f32,
    /// No new speaker is started beyond this many; the closest one is used.
    pub max_speakers: usize,
}

/// Live threshold, tuned on the evaluation set (see `verify/diarization.md`).
pub const DEFAULT_THRESHOLD: f32 = 0.40;
/// Offline threshold, tuned on the evaluation set.
pub const DEFAULT_REFINE_THRESHOLD: f32 = 0.40;
/// Fewest seconds of speech that count as evidence of who is talking.
pub const DEFAULT_MIN_LEARN_SECONDS: f32 = 1.2;
/// Most people told apart in one meeting.
pub const DEFAULT_MAX_SPEAKERS: usize = 12;

impl Default for OnlineConfig {
    fn default() -> Self {
        Self {
            threshold: DEFAULT_THRESHOLD,
            min_seconds_to_learn: DEFAULT_MIN_LEARN_SECONDS,
            max_speakers: DEFAULT_MAX_SPEAKERS,
        }
    }
}

/// Incremental clustering: speaker indices are stable for the whole meeting.
#[derive(Debug, Clone)]
pub struct OnlineClusterer {
    config: OnlineConfig,
    centroids: Vec<Centroid>,
}

impl OnlineClusterer {
    pub fn new(config: OnlineConfig) -> Self {
        Self { config, centroids: Vec::new() }
    }

    pub fn speaker_count(&self) -> usize {
        self.centroids.len()
    }

    /// Cosine similarity of `embedding` to every speaker, best first.
    pub fn similarities(&self, embedding: &[f32]) -> Vec<(usize, f32)> {
        let mut scores: Vec<(usize, f32)> =
            self.centroids.iter().enumerate().map(|(i, c)| (i, cosine(&c.direction(), embedding))).collect();
        scores.sort_by(|a, b| b.1.total_cmp(&a.1));
        scores
    }

    /// Assigns one utterance. `None` when the clip is too short to be trusted
    /// and matches nobody (it stays unlabelled instead of inventing a person).
    pub fn assign(&mut self, embedding: &[f32], evidence: Evidence) -> Option<usize> {
        let embedding = normalize(embedding);
        let best = self.similarities(&embedding).first().copied();
        let learns = evidence.seconds >= self.config.min_seconds_to_learn;
        match best {
            Some((index, score)) if score >= self.config.threshold => {
                if learns {
                    self.learn(index, &embedding, evidence.seconds);
                }
                Some(index)
            }
            Some((index, _)) if self.centroids.len() >= self.config.max_speakers => Some(index),
            _ if learns => {
                self.centroids.push(Centroid { sum: embedding.iter().map(|x| x * evidence.seconds).collect() });
                Some(self.centroids.len() - 1)
            }
            Some((index, score)) if score >= self.config.threshold * 0.7 => Some(index),
            _ => None,
        }
    }

    fn learn(&mut self, index: usize, embedding: &[f32], seconds: f32) {
        let centroid = &mut self.centroids[index];
        for (s, e) in centroid.sum.iter_mut().zip(embedding) {
            *s += e * seconds;
        }
    }
}

/// One utterance to cluster after the meeting.
#[derive(Debug, Clone)]
pub struct Observation {
    pub embedding: Vec<f32>,
    pub seconds: f32,
}

/// Settings of the post-meeting pass.
#[derive(Debug, Clone, Copy)]
pub struct RefineConfig {
    /// Average-linkage cosine similarity at or above which two groups merge.
    pub merge_threshold: f32,
    /// Utterances with less speech than this follow their nearest group
    /// instead of shaping the groups.
    pub min_seconds_to_learn: f32,
    /// Passes that move each utterance to its nearest group.
    pub passes: usize,
}

impl Default for RefineConfig {
    fn default() -> Self {
        Self { merge_threshold: DEFAULT_REFINE_THRESHOLD, min_seconds_to_learn: DEFAULT_MIN_LEARN_SECONDS, passes: 3 }
    }
}

/// Clusters every observation at once. Returns a label per observation
/// (dense, 0-based, in order of first appearance).
pub fn recluster(observations: &[Observation], config: RefineConfig) -> Vec<usize> {
    let n = observations.len();
    if n == 0 {
        return Vec::new();
    }
    let vectors: Vec<Vec<f32>> = observations.iter().map(|o| normalize(&o.embedding)).collect();
    let anchors: Vec<usize> = (0..n).filter(|&i| observations[i].seconds >= config.min_seconds_to_learn).collect();
    if anchors.is_empty() {
        // Nothing long enough to trust: one speaker.
        return vec![0; n];
    }

    // Average linkage over the anchors with a similarity matrix updated by the
    // Lance-Williams rule (weights are seconds of speech), and each row's best
    // partner cached so a merge costs O(m) rather than O(m^2).
    let m = anchors.len();
    let mut weight: Vec<f32> = anchors.iter().map(|&i| observations[i].seconds.max(0.1)).collect();
    let mut sim = vec![vec![0.0f32; m]; m];
    for a in 0..m {
        for b in a + 1..m {
            let s = cosine(&vectors[anchors[a]], &vectors[anchors[b]]);
            sim[a][b] = s;
            sim[b][a] = s;
        }
    }
    let mut alive = vec![true; m];
    let mut members: Vec<Vec<usize>> = anchors.iter().map(|&i| vec![i]).collect();
    let best_of = |row: usize, sim: &Vec<Vec<f32>>, alive: &Vec<bool>| -> Option<(usize, f32)> {
        (0..sim.len()).filter(|&k| k != row && alive[k]).map(|k| (k, sim[row][k])).max_by(|x, y| x.1.total_cmp(&y.1))
    };
    let mut best: Vec<Option<(usize, f32)>> = (0..m).map(|r| best_of(r, &sim, &alive)).collect();
    loop {
        let pick = (0..m)
            .filter(|&r| alive[r])
            .filter_map(|r| best[r].map(|(k, s)| (r, k, s)))
            .max_by(|x, y| x.2.total_cmp(&y.2));
        let Some((a, b, score)) = pick else { break };
        if score < config.merge_threshold {
            break;
        }
        // Merge b into a.
        let (wa, wb) = (weight[a], weight[b]);
        for k in 0..m {
            if k != a && k != b && alive[k] {
                let merged = (wa * sim[a][k] + wb * sim[b][k]) / (wa + wb);
                sim[a][k] = merged;
                sim[k][a] = merged;
            }
        }
        weight[a] = wa + wb;
        alive[b] = false;
        let moved = std::mem::take(&mut members[b]);
        members[a].extend(moved);
        for r in 0..m {
            if alive[r] && (r == a || best[r].is_none_or(|(k, _)| k == a || k == b)) {
                best[r] = best_of(r, &sim, &alive);
            }
        }
    }
    let dim = vectors[0].len();
    let groups: Vec<&Vec<usize>> = (0..m).filter(|&r| alive[r]).map(|r| &members[r]).collect();
    let centre_of = |group: &[usize]| {
        let mut sum = vec![0.0f32; dim];
        for &i in group {
            for (s, v) in sum.iter_mut().zip(&vectors[i]) {
                *s += v * observations[i].seconds;
            }
        }
        normalize(&sum)
    };
    let mut centres: Vec<Vec<f32>> = groups.iter().map(|g| centre_of(g)).collect();

    // Refinement: every utterance (short ones included) moves to its nearest
    // centre; centres are recomputed from the anchors that belong to them.
    let mut labels = vec![0usize; n];
    for _ in 0..config.passes.max(1) {
        for i in 0..n {
            labels[i] = (0..centres.len())
                .max_by(|&a, &b| cosine(&centres[a], &vectors[i]).total_cmp(&cosine(&centres[b], &vectors[i])))
                .unwrap_or(0);
        }
        let mut sums = vec![vec![0.0f32; dim]; centres.len()];
        for &i in &anchors {
            for (s, v) in sums[labels[i]].iter_mut().zip(&vectors[i]) {
                *s += v * observations[i].seconds;
            }
        }
        for (centre, sum) in centres.iter_mut().zip(&sums) {
            if sum.iter().any(|x| *x != 0.0) {
                *centre = normalize(sum);
            }
        }
    }
    dense_labels(&labels)
}

/// Renumbers labels 0.. in order of first appearance.
pub fn dense_labels(labels: &[usize]) -> Vec<usize> {
    let mut seen: Vec<usize> = Vec::new();
    labels
        .iter()
        .map(|l| match seen.iter().position(|s| s == l) {
            Some(p) => p,
            None => {
                seen.push(*l);
                seen.len() - 1
            }
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn unit(angle_deg: f32) -> Vec<f32> {
        let a = angle_deg.to_radians();
        vec![a.cos(), a.sin(), 0.0]
    }

    fn ev(seconds: f32) -> Evidence {
        Evidence { seconds }
    }

    #[test]
    fn cosine_of_parallel_and_orthogonal_vectors() {
        assert!((cosine(&[1.0, 0.0], &[2.0, 0.0]) - 1.0).abs() < 1e-6);
        assert!(cosine(&[1.0, 0.0], &[0.0, 3.0]).abs() < 1e-6);
        assert_eq!(cosine(&[0.0, 0.0], &[1.0, 0.0]), 0.0);
    }

    #[test]
    fn the_first_utterance_starts_speaker_zero() {
        let mut c = OnlineClusterer::new(OnlineConfig::default());
        assert_eq!(c.assign(&unit(0.0), ev(2.0)), Some(0));
        assert_eq!(c.speaker_count(), 1);
    }

    #[test]
    fn a_close_utterance_joins_and_a_far_one_starts_a_new_speaker() {
        let mut c = OnlineClusterer::new(OnlineConfig { threshold: 0.5, ..OnlineConfig::default() });
        assert_eq!(c.assign(&unit(0.0), ev(2.0)), Some(0));
        assert_eq!(c.assign(&unit(30.0), ev(2.0)), Some(0), "cos 30deg = 0.87");
        assert_eq!(c.assign(&unit(85.0), ev(2.0)), Some(1), "cos 85deg = 0.09");
        assert_eq!(c.assign(&unit(88.0), ev(2.0)), Some(1));
        assert_eq!(c.speaker_count(), 2);
    }

    #[test]
    fn the_threshold_decides_where_the_split_is() {
        let at = |threshold: f32| {
            let mut c = OnlineClusterer::new(OnlineConfig { threshold, ..OnlineConfig::default() });
            c.assign(&unit(0.0), ev(2.0));
            c.assign(&unit(60.0), ev(2.0)); // cos = 0.5
            c.speaker_count()
        };
        assert_eq!(at(0.4), 1, "low threshold merges");
        assert_eq!(at(0.6), 2, "high threshold splits");
    }

    #[test]
    fn a_short_clip_never_starts_a_speaker_and_stays_unlabelled_when_unmatched() {
        let mut c = OnlineClusterer::new(OnlineConfig::default());
        assert_eq!(c.assign(&unit(0.0), ev(0.5)), None, "nobody known yet");
        assert_eq!(c.speaker_count(), 0);
        c.assign(&unit(0.0), ev(3.0));
        assert_eq!(c.assign(&unit(90.0), ev(0.5)), None, "short and unlike anyone");
        assert_eq!(c.speaker_count(), 1);
        assert_eq!(c.assign(&unit(10.0), ev(0.5)), Some(0), "short but alike joins");
    }

    #[test]
    fn a_short_clip_does_not_move_a_centre() {
        let mut c = OnlineClusterer::new(OnlineConfig { threshold: 0.3, ..OnlineConfig::default() });
        c.assign(&unit(0.0), ev(3.0));
        let before = c.similarities(&unit(0.0))[0].1;
        c.assign(&unit(60.0), ev(0.4)); // joins but must not pull the centre
        let after = c.similarities(&unit(0.0))[0].1;
        assert!((before - after).abs() < 1e-6);
    }

    #[test]
    fn no_new_speaker_beyond_the_cap() {
        let mut c = OnlineClusterer::new(OnlineConfig { threshold: 0.99, max_speakers: 2, ..OnlineConfig::default() });
        c.assign(&unit(0.0), ev(2.0));
        c.assign(&unit(90.0), ev(2.0));
        assert!(c.assign(&[0.0, 0.0, 1.0], ev(2.0)).is_some());
        assert_eq!(c.speaker_count(), 2);
    }

    #[test]
    fn labels_are_stable_across_the_meeting() {
        let mut c = OnlineClusterer::new(OnlineConfig::default());
        let sequence = [0.0, 90.0, 5.0, 85.0, 175.0, 2.0, 92.0];
        let labels: Vec<_> = sequence.iter().map(|a| c.assign(&unit(*a), ev(2.0)).unwrap()).collect();
        assert_eq!(labels, vec![0, 1, 0, 1, 2, 0, 1]);
    }

    fn obs(angle: f32, seconds: f32) -> Observation {
        Observation { embedding: unit(angle), seconds }
    }

    #[test]
    fn recluster_finds_the_groups_and_numbers_them_by_first_appearance() {
        let data = vec![obs(90.0, 2.0), obs(0.0, 2.0), obs(92.0, 2.0), obs(3.0, 2.0), obs(88.0, 2.0)];
        assert_eq!(recluster(&data, RefineConfig::default()), vec![0, 1, 0, 1, 0]);
    }

    #[test]
    fn recluster_repairs_a_live_mistake_with_hindsight() {
        // The live pass saw 60deg first, started a speaker there, and then
        // split the real speaker; offline all the 0..60 utterances merge.
        let data = vec![obs(60.0, 2.0), obs(0.0, 2.0), obs(30.0, 2.0), obs(10.0, 2.0), obs(90.0, 0.2)];
        let mut live = OnlineClusterer::new(OnlineConfig { threshold: 0.8, ..OnlineConfig::default() });
        for o in &data {
            live.assign(&o.embedding, Evidence { seconds: o.seconds });
        }
        assert!(live.speaker_count() > 1, "live splits the one speaker");
        let offline = recluster(&data, RefineConfig { merge_threshold: 0.6, ..RefineConfig::default() });
        assert_eq!(&offline[..4], &[0, 0, 0, 0]);
    }

    #[test]
    fn recluster_assigns_short_clips_to_the_nearest_speaker() {
        let data = vec![obs(0.0, 3.0), obs(90.0, 3.0), obs(80.0, 0.3), obs(10.0, 0.3)];
        assert_eq!(recluster(&data, RefineConfig::default()), vec![0, 1, 1, 0]);
    }

    #[test]
    fn recluster_with_only_short_clips_is_one_speaker() {
        assert_eq!(recluster(&[obs(0.0, 0.3), obs(90.0, 0.3)], RefineConfig::default()), vec![0, 0]);
        assert!(recluster(&[], RefineConfig::default()).is_empty());
    }

    #[test]
    fn recluster_handles_a_few_hundred_utterances_quickly() {
        let data: Vec<Observation> = (0..600).map(|i| obs(if i % 3 == 0 { 0.0 } else if i % 3 == 1 { 100.0 } else { 200.0 } + (i % 7) as f32, 2.0)).collect();
        let started = std::time::Instant::now();
        let labels = recluster(&data, RefineConfig::default());
        assert!(started.elapsed().as_secs() < 5);
        assert_eq!(labels.iter().max().copied(), Some(2));
    }

    #[test]
    fn dense_labels_renumber_in_order_of_appearance() {
        assert_eq!(dense_labels(&[5, 2, 5, 9, 2]), vec![0, 1, 0, 2, 1]);
    }
}
