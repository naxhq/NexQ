//! "All lines of Speaker 2 are Speaker 1" (a join), said by the user during the meeting.
//!
//! The screen retags those lines itself and marks them `by_hand`. Here the pass after the meeting learns who was joined
//! into whom, so none of its steps undoes part of it: the local history is read with the joins applied, the one a speaker
//! was joined into counts as chosen by the user, and what was decided on screen for a joined-away speaker is dropped.
//! Joins are kept as tags: `from` -> `into` (`S2` -> `S1`, or `X1`, a person the user made by hand).

use std::collections::{BTreeMap, HashSet};

use super::fusion::{deepgram_index, tag_for_cluster};
use super::live_names::LiveOutcome;
use super::pipeline::LabelledUtterance;

/// Joins by tag: the lines of the first are the second.
pub type Joins = BTreeMap<String, String>;

/// Whether `tag` is a speaker tag the screen can join: `S<number>` (a detected speaker, from 1) or `X<number>`.
pub fn valid_tag(tag: &str) -> bool {
    let Some(number) = tag.strip_prefix(['S', 'X']) else { return false };
    number.parse::<u32>().is_ok_and(|n| n > 0 || tag.starts_with('X')) && number.chars().all(|c| c.is_ascii_digit())
}

/// Notes (`into` is a tag) or removes (`None`) the join of `from`. What is not a tag, and a join into itself, is ignored.
pub fn set(joins: &mut Joins, from: &str, into: Option<&str>) {
    match into {
        Some(into) if valid_tag(from) && valid_tag(into) && from != into => {
            joins.insert(from.to_string(), into.to_string());
        }
        Some(_) => {}
        None => {
            joins.remove(from);
        }
    }
}

/// The tag `tag` ends up as: joins are followed, one into another. Joins that go round in a circle all end at the
/// smallest tag of the circle, so every tag of it agrees.
pub fn resolve(joins: &Joins, tag: &str) -> String {
    let mut path: Vec<&str> = vec![tag];
    let mut at = tag;
    while let Some(next) = joins.get(at) {
        if let Some(seen) = path.iter().position(|t| *t == next.as_str()) {
            return path[seen..].iter().min().map(|t| t.to_string()).unwrap_or_else(|| tag.to_string());
        }
        path.push(next);
        at = next;
    }
    at.to_string()
}

/// Whether `tag` was joined into another speaker.
pub fn is_joined_away(joins: &Joins, tag: &str) -> bool {
    joins.contains_key(tag) && resolve(joins, tag) != tag
}

/// The live speakers (cluster numbers) the user joined others into: they count as chosen by the user.
pub fn chosen_clusters(joins: &Joins) -> HashSet<usize> {
    joins.keys().map(|from| resolve(joins, from)).filter(|into| !is_joined_away(joins, into)).filter_map(|into| deepgram_index(&into)).map(|n| n as usize).collect()
}

/// The history with the joins applied: an utterance of a joined-away speaker is the one it was joined into. When that is
/// a person the user made (`X1`, not a detector speaker) it leaves the history: it neither merges with others nor is
/// learned as anyone.
pub fn apply_to_history(history: Vec<LabelledUtterance>, joins: &Joins) -> Vec<LabelledUtterance> {
    if joins.is_empty() {
        return history;
    }
    history
        .into_iter()
        .filter_map(|mut u| {
            let Some(cluster) = u.speaker else { return Some(u) };
            let tag = tag_for_cluster(cluster);
            if !is_joined_away(joins, &tag) {
                return Some(u);
            }
            u.speaker = Some(deepgram_index(&resolve(joins, &tag))? as usize);
            Some(u)
        })
        .collect()
}

/// The tag of a speaker key of the meeting's speaker list (`them:S2`, `speaker_1`, `them:X1`, `manual_X1`).
pub fn tag_of_key(key: &str) -> Option<String> {
    if let Some(tag) = key.strip_prefix("them:").or_else(|| key.strip_prefix("manual_")) {
        return valid_tag(tag).then(|| tag.to_string());
    }
    let n: usize = key.strip_prefix("speaker_")?.parse().ok()?;
    Some(format!("S{}", n + 1))
}

/// What the user decided on screen, without what was about a speaker that was joined away: that speaker has no row
/// after the meeting, and none is made for it again.
pub fn drop_joined(live: &LiveOutcome, joins: &Joins) -> LiveOutcome {
    if joins.is_empty() {
        return live.clone();
    }
    let kept = |key: &str| !tag_of_key(key).is_some_and(|tag| is_joined_away(joins, &tag));
    LiveOutcome {
        confirmed: live.confirmed.iter().filter(|(k, _)| kept(k)).cloned().collect(),
        rejected: live.rejected.iter().filter(|(k, _)| kept(k)).cloned().collect(),
        typed: live.typed.iter().filter(|k| kept(k)).cloned().collect(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn joins(list: &[(&str, &str)]) -> Joins {
        list.iter().map(|(a, b)| (a.to_string(), b.to_string())).collect()
    }

    fn utt(speaker: usize) -> LabelledUtterance {
        LabelledUtterance { start_ms: 0, end_ms: 1_000, speaker: Some(speaker), new_speaker: false, embedding: Some(vec![1.0]), seconds: 1.0 }
    }

    #[test]
    fn only_speaker_and_made_tags_are_joined_and_never_into_themselves() {
        let mut j = Joins::new();
        for (from, into) in [("S2", "S1"), ("S3", "X1"), ("X2", "S1"), ("S4", "S4"), ("Z1", "S1"), ("S5", "Y1"), ("S", "S1"), ("S0", "S1"), ("S6", "S-1"), ("S7", "S1x")] {
            set(&mut j, from, Some(into));
        }
        assert_eq!(j, joins(&[("S2", "S1"), ("S3", "X1"), ("X2", "S1")]));
        set(&mut j, "S2", None);
        assert_eq!(j, joins(&[("S3", "X1"), ("X2", "S1")]));
    }

    #[test]
    fn joins_are_followed_in_a_chain() {
        let j = joins(&[("S3", "S2"), ("S2", "S1")]);
        assert_eq!((resolve(&j, "S3"), resolve(&j, "S2"), resolve(&j, "S1"), resolve(&j, "S9")), ("S1".into(), "S1".into(), "S1".into(), "S9".into()));
    }

    #[test]
    fn a_circle_of_joins_ends_at_one_tag_for_everybody() {
        let j = joins(&[("S1", "S2"), ("S2", "S3"), ("S3", "S2"), ("S4", "S1")]);
        for tag in ["S1", "S2", "S3", "S4"] {
            assert_eq!(resolve(&j, tag), "S2", "{tag}");
        }
        let j = joins(&[("S1", "S2"), ("S2", "S1")]);
        assert_eq!((resolve(&j, "S1"), resolve(&j, "S2")), ("S1".into(), "S1".into()));
        assert!(!is_joined_away(&j, "S1"), "the one every tag of the circle ends at stays");
        assert!(is_joined_away(&j, "S2"));
    }

    #[test]
    fn the_history_is_read_with_the_joins_applied() {
        let history = vec![utt(0), utt(1), utt(2), utt(3)];
        let j = joins(&[("S2", "S1"), ("S4", "S2")]);
        let speakers: Vec<Option<usize>> = apply_to_history(history, &j).iter().map(|u| u.speaker).collect();
        assert_eq!(speakers, [Some(0), Some(0), Some(2), Some(0)]);
    }

    #[test]
    fn utterances_joined_into_a_person_the_user_made_leave_the_history() {
        let history = vec![utt(0), utt(1), utt(2)];
        let j = joins(&[("S2", "X1")]);
        let speakers: Vec<Option<usize>> = apply_to_history(history.clone(), &j).iter().map(|u| u.speaker).collect();
        assert_eq!(speakers, [Some(0), Some(2)]);
        assert_eq!(apply_to_history(history.clone(), &Joins::new()).len(), 3);
    }

    #[test]
    fn who_was_joined_into_counts_as_chosen() {
        assert_eq!(chosen_clusters(&joins(&[("S2", "S1"), ("S3", "S2")])), HashSet::from([0]));
        assert_eq!(chosen_clusters(&joins(&[("S2", "S1"), ("S5", "S4")])), HashSet::from([0, 3]));
        assert!(chosen_clusters(&joins(&[("S2", "X1")])).is_empty(), "a person the user made is not a detector speaker");
        assert!(chosen_clusters(&Joins::new()).is_empty());
    }

    #[test]
    fn keys_of_the_speaker_list_name_their_tag() {
        assert_eq!(tag_of_key("them:S2").as_deref(), Some("S2"));
        assert_eq!(tag_of_key("speaker_1").as_deref(), Some("S2"));
        assert_eq!(tag_of_key("them:X1").as_deref(), Some("X1"));
        assert_eq!(tag_of_key("manual_X3").as_deref(), Some("X3"));
        assert_eq!(tag_of_key("them"), None);
        assert_eq!(tag_of_key("speaker_x"), None);
    }

    #[test]
    fn what_was_decided_for_a_joined_away_speaker_is_dropped() {
        let live = LiveOutcome {
            confirmed: vec![("them:S2".into(), "p1".into()), ("them:S1".into(), "p2".into()), ("speaker_1".into(), "p3".into())],
            rejected: vec![("them:S2".into(), "p4".into()), ("them:S3".into(), "p5".into())],
            typed: vec!["them:S2".into(), "them:X1".into(), "manual_X2".into(), "speaker_1".into(), "speaker_0".into()],
        };
        let j = joins(&[("S2", "S1"), ("X1", "S1"), ("X2", "S3")]);
        assert_eq!(
            drop_joined(&live, &j),
            LiveOutcome {
                confirmed: vec![("them:S1".into(), "p2".into())],
                rejected: vec![("them:S3".into(), "p5".into())],
                typed: vec!["speaker_0".into()],
            }
        );
        assert_eq!(drop_joined(&live, &Joins::new()), live);
    }
}
