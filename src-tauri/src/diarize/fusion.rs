//! Naming a transcript line's speaker: from the local timeline alone, or with
//! Deepgram's own speaker numbers on top.
//!
//! The local clusters are the stable identity: they are numbered in order of
//! first appearance for the whole meeting. Deepgram's indices are not: they
//! restart whenever its connection is re-established, so "speaker 0" after a
//! reconnect may be another person. Each line that has local evidence is
//! simply named by its local cluster, and teaches the Deepgram index → cluster
//! mapping (weighted by overlap time, older evidence fading). A line without
//! local evidence (too short to embed, not yet processed) falls back to that
//! mapping.

use std::collections::HashMap;

/// Each new observation of a Deepgram index scales its older votes by this,
/// so after an index is reused for someone else the new person wins within a
/// few lines.
const FADE: f64 = 0.6;
/// A mapping needs at least this much evidence (ms of overlap) to be used as
/// a fallback.
const MIN_FALLBACK_MS: f64 = 1_500.0;

/// The tag ("S1", "S2"...) the transcript carries for local cluster `cluster`.
pub fn tag_for_cluster(cluster: usize) -> String {
    format!("S{}", cluster + 1)
}

/// Deepgram's speaker index behind a tag ("S3" → 2).
pub fn deepgram_index(tag: &str) -> Option<u32> {
    tag.strip_prefix('S')?.parse::<u32>().ok()?.checked_sub(1)
}

#[derive(Debug, Default)]
pub struct Fusion {
    votes: HashMap<u32, HashMap<usize, f64>>,
}

impl Fusion {
    /// The cluster Deepgram index `index` currently stands for, if known well enough.
    pub fn cluster_of(&self, index: u32) -> Option<usize> {
        let votes = self.votes.get(&index)?;
        let (cluster, weight) = votes.iter().max_by(|a, b| a.1.total_cmp(b.1).then(b.0.cmp(a.0)))?;
        (*weight >= MIN_FALLBACK_MS).then_some(*cluster)
    }

    /// Names one line. `deepgram` is the provider's own index for it (None
    /// without cloud diarization); `local` is the line's overlap with each
    /// local cluster in ms, largest first.
    pub fn name_line(&mut self, deepgram: Option<u32>, local: &[(usize, u64)]) -> Option<usize> {
        let best = local.first().map(|(cluster, _)| *cluster);
        if let Some(index) = deepgram {
            if let Some((cluster, ms)) = local.first() {
                let votes = self.votes.entry(index).or_default();
                for weight in votes.values_mut() {
                    *weight *= FADE;
                }
                *votes.entry(*cluster).or_insert(0.0) += *ms as f64;
            }
            if best.is_none() {
                return self.cluster_of(index);
            }
        }
        best
    }

    /// Forgets what Deepgram's indices meant (its connection restarted).
    pub fn reset_deepgram(&mut self) {
        self.votes.clear();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tags_and_indices_round_trip() {
        assert_eq!(tag_for_cluster(0), "S1");
        assert_eq!(tag_for_cluster(11), "S12");
        assert_eq!(deepgram_index("S1"), Some(0));
        assert_eq!(deepgram_index("S12"), Some(11));
        assert_eq!(deepgram_index("S0"), None);
        assert_eq!(deepgram_index("x"), None);
    }

    #[test]
    fn without_cloud_the_local_cluster_names_the_line() {
        let mut f = Fusion::default();
        assert_eq!(f.name_line(None, &[(2, 3_000), (0, 500)]), Some(2));
        assert_eq!(f.name_line(None, &[]), None);
    }

    #[test]
    fn the_local_cluster_wins_over_a_disagreeing_deepgram_index() {
        let mut f = Fusion::default();
        // Deepgram calls both lines speaker 0, locally they are two people.
        assert_eq!(f.name_line(Some(0), &[(0, 4_000)]), Some(0));
        assert_eq!(f.name_line(Some(0), &[(1, 4_000)]), Some(1));
    }

    #[test]
    fn a_line_without_local_evidence_follows_what_the_deepgram_index_meant() {
        let mut f = Fusion::default();
        f.name_line(Some(1), &[(0, 4_000)]);
        f.name_line(Some(1), &[(0, 3_000)]);
        assert_eq!(f.name_line(Some(1), &[]), Some(0));
        assert_eq!(f.name_line(Some(5), &[]), None, "an index never seen stays unnamed");
        assert_eq!(f.name_line(None, &[]), None);
    }

    #[test]
    fn a_weak_mapping_is_not_trusted() {
        let mut f = Fusion::default();
        f.name_line(Some(0), &[(0, 400)]);
        assert_eq!(f.name_line(Some(0), &[]), None);
    }

    #[test]
    fn a_reused_deepgram_index_moves_to_the_new_person_after_a_reconnect() {
        let mut f = Fusion::default();
        // Before the reconnect index 0 is cluster 0.
        for _ in 0..4 {
            f.name_line(Some(0), &[(0, 3_000)]);
        }
        assert_eq!(f.cluster_of(0), Some(0));
        // After it, index 0 is the person local clustering calls cluster 2.
        for _ in 0..3 {
            f.name_line(Some(0), &[(2, 3_000)]);
        }
        assert_eq!(f.cluster_of(0), Some(2));
        assert_eq!(f.name_line(Some(0), &[]), Some(2));
    }

    #[test]
    fn an_explicit_reset_forgets_the_mapping() {
        let mut f = Fusion::default();
        f.name_line(Some(0), &[(1, 5_000)]);
        f.reset_deepgram();
        assert_eq!(f.cluster_of(0), None);
    }

    #[test]
    fn two_deepgram_indices_can_stand_for_one_person() {
        let mut f = Fusion::default();
        f.name_line(Some(0), &[(0, 4_000)]);
        f.name_line(Some(1), &[(0, 4_000)]);
        assert_eq!((f.cluster_of(0), f.cluster_of(1)), (Some(0), Some(0)));
    }
}
