//! After the meeting: the whole meeting's voiceprints are clustered once more,
//! with hindsight, and live speakers the second look shows to be one person
//! are merged in the saved transcript.
//!
//! Only merges are applied. Live clustering errs on the side of splitting a
//! person who sounds different on a bad line, and a merge is exact: every line
//! of the merged-away speaker moves to the other. Splitting one live speaker
//! into two would need to know which audio each saved line came from, and the
//! stored timestamps of the local recognizers are the moment of emission, not
//! of the audio, so it is left alone (the live labels stay). A speaker the user
//! has already renamed is never merged away.

use std::collections::{BTreeMap, HashSet};

use rusqlite::{params, Connection};

use super::cluster::RefineConfig;
use super::fusion::tag_for_cluster;
use super::offline::label_utterances;
use super::pipeline::LabelledUtterance;
use crate::db::meetings::{default_remote_speaker_name, remote_speaker_id};
use crate::stt::provider::diarized_speaker_id;

/// Share of a live speaker's speech that must be one person's for the speaker to become that person.
const MIN_HOME_SHARE: f32 = 0.5;

/// What the second look found.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct SecondLook {
    /// `(from, into)` pairs of live cluster indices: `from` is the same person as `into`.
    pub merges: Vec<(usize, usize)>,
    /// Positions in the history of clips that only went to the nearest voice: not to be learned as that voice.
    pub borrowed: Vec<usize>,
}

/// Decides who the people of the meeting are with the same rules as "Find speakers" ([`label_utterances`]), and sends
/// every live speaker to the person most of its speech belongs to. The live speaker who said the most keeps its number.
///
/// Live, one odd clip is enough to start a speaker. The old pass clustered the same way again and so found those
/// speakers again: on 26 recordings, clean and at call quality, it left all 183 false live speakers, and this leaves 11.
pub fn second_look(history: &[LabelledUtterance], config: RefineConfig) -> SecondLook {
    let at: Vec<usize> = (0..history.len()).filter(|&i| history[i].embedding.is_some() && history[i].speaker.is_some()).collect();
    if at.len() < 2 {
        return SecondLook::default();
    }
    let clips: Vec<LabelledUtterance> = at.iter().map(|&i| history[i].clone()).collect();
    let found = label_utterances(&clips, config);
    // Seconds of each live speaker that belong to each person.
    let mut speech: BTreeMap<usize, BTreeMap<usize, f32>> = BTreeMap::new();
    for (clip, person) in clips.iter().zip(&found.labels) {
        if let (Some(live), Some(person)) = (clip.speaker, person) {
            *speech.entry(live).or_default().entry(*person).or_insert(0.0) += clip.seconds;
        }
    }
    let mut members: BTreeMap<usize, Vec<(usize, f32)>> = BTreeMap::new();
    for (live, people) in &speech {
        let total: f32 = people.values().sum();
        let Some((person, seconds)) = people.iter().max_by(|a, b| a.1.total_cmp(b.1).then(b.0.cmp(a.0))) else { continue };
        if *seconds >= total * MIN_HOME_SHARE {
            members.entry(*person).or_default().push((*live, total));
        }
    }
    let mut merges = Vec::new();
    for live in members.values() {
        let Some((target, _)) = live.iter().max_by(|a, b| a.1.total_cmp(&b.1).then(b.0.cmp(&a.0))) else { continue };
        merges.extend(live.iter().filter(|(from, _)| from != target).map(|(from, _)| (*from, *target)));
    }
    merges.sort_unstable();
    let borrowed = at.iter().zip(&found.own).filter(|(_, own)| own.is_none()).map(|(i, _)| *i).collect();
    SecondLook { merges, borrowed }
}

/// Whether the user gave live speaker `cluster` a name.
fn is_named(conn: &Connection, meeting_id: &str, cluster: usize) -> bool {
    let tag = tag_for_cluster(cluster);
    [Some(remote_speaker_id(&tag)), diarized_speaker_id(&tag)].into_iter().flatten().any(|key| {
        conn.query_row("SELECT display_name FROM meeting_speakers WHERE meeting_id = ?1 AND speaker_id = ?2", params![meeting_id, key], |row| row.get::<_, String>(0))
            .is_ok_and(|name| name != default_remote_speaker_name(&tag))
    })
}

/// Whether the user chose live speaker `cluster`: gave it a name, or joined other speakers into it (`chosen`).
fn is_chosen(conn: &Connection, meeting_id: &str, cluster: usize, chosen: &HashSet<usize>) -> bool {
    chosen.contains(&cluster) || is_named(conn, meeting_id, cluster)
}

/// The same merges, with a chosen speaker as the one that stays, also when an unchosen double said more.
fn into_named(conn: &Connection, meeting_id: &str, merges: &[(usize, usize)], chosen: &HashSet<usize>) -> Vec<(usize, usize)> {
    let mut groups: BTreeMap<usize, Vec<usize>> = BTreeMap::new();
    for &(from, into) in merges {
        groups.entry(into).or_default().push(from);
    }
    let mut out = Vec::new();
    for (into, mut members) in groups {
        let mut target = into;
        if !is_chosen(conn, meeting_id, into, chosen) {
            if let Some(at) = members.iter().position(|from| is_chosen(conn, meeting_id, *from, chosen)) {
                target = std::mem::replace(&mut members[at], into);
            }
        }
        out.extend(members.into_iter().map(|from| (from, target)));
    }
    out.sort_unstable();
    out
}

/// Applies merges to a saved meeting, except to the lines the user gave to someone (`by_hand`, ids). A speaker the user
/// joined others into (`chosen`) stays like a named one. Returns the merges that were made.
pub fn apply_merges(conn: &Connection, meeting_id: &str, merges: &[(usize, usize)], by_hand: &HashSet<String>, chosen: &HashSet<usize>) -> Result<Vec<(usize, usize)>, String> {
    let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;
    let mut done = Vec::new();
    for (from, into) in into_named(&tx, meeting_id, merges, chosen) {
        let (old_tag, new_tag) = (tag_for_cluster(from), tag_for_cluster(into));
        let keys: Vec<String> = [Some(remote_speaker_id(&old_tag)), diarized_speaker_id(&old_tag)].into_iter().flatten().collect();
        // A person the user named or joined others into stays: only "Speaker N" is merged away.
        if is_chosen(&tx, meeting_id, from, chosen) {
            continue;
        }
        let new_in_person_id = diarized_speaker_id(&new_tag);
        let old_in_person_id = diarized_speaker_id(&old_tag);
        let mut lines = tx
            .prepare("SELECT id FROM transcript_segments WHERE meeting_id = ?1 AND speaker_tag = ?2 AND speaker <> 'User'")
            .map_err(|e| e.to_string())?;
        let ids: Vec<String> = lines
            .query_map(params![meeting_id, old_tag], |row| row.get(0))
            .and_then(|rows| rows.collect())
            .map_err(|e| e.to_string())?;
        // A line the user gave to this speaker stays theirs, and so does the speaker then.
        let (stay, go): (Vec<&String>, Vec<&String>) = ids.iter().partition(|id| by_hand.contains(*id));
        let mut moved = 0;
        for id in go {
            moved += tx
                .execute(
                    "UPDATE transcript_segments
                     SET speaker_tag = ?3,
                         speaker_id = CASE WHEN speaker_id = ?4 THEN ?5 ELSE speaker_id END
                     WHERE meeting_id = ?1 AND id = ?2",
                    params![meeting_id, id, new_tag, old_in_person_id, new_in_person_id],
                )
                .map_err(|e| e.to_string())?;
        }
        for key in keys.iter().filter(|_| stay.is_empty()) {
            tx.execute("DELETE FROM meeting_speakers WHERE meeting_id = ?1 AND speaker_id = ?2", params![meeting_id, key])
                .map_err(|e| e.to_string())?;
        }
        if moved > 0 {
            done.push((from, into));
        }
    }
    tx.commit().map_err(|e| e.to_string())?;
    Ok(done)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::migrations;

    fn utt(speaker: usize, angle: f32, seconds: f32, at: u64) -> LabelledUtterance {
        let a = angle.to_radians();
        LabelledUtterance {
            start_ms: at,
            end_ms: at + (seconds * 1000.0) as u64,
            speaker: Some(speaker),
            new_speaker: false,
            embedding: Some(vec![a.cos(), a.sin(), 0.0]),
            seconds,
        }
    }

    #[test]
    fn two_live_speakers_that_sound_alike_are_merged() {
        // Live split one person (0 and 2) and kept another (1).
        let history = vec![
            utt(0, 0.0, 3.0, 0),
            utt(1, 90.0, 3.0, 4_000),
            utt(2, 12.0, 3.0, 8_000),
            utt(0, 4.0, 3.0, 12_000),
            utt(2, 8.0, 2.5, 15_000),
            utt(1, 88.0, 2.0, 18_000),
        ];
        assert_eq!(second_look(&history, RefineConfig::default()).merges, vec![(2, 0)]);
    }

    #[test]
    fn distinct_speakers_are_left_alone() {
        let history = vec![utt(0, 0.0, 3.0, 0), utt(1, 90.0, 3.0, 4_000), utt(0, 3.0, 3.0, 8_000), utt(1, 91.0, 3.0, 12_000)];
        assert!(second_look(&history, RefineConfig::default()).merges.is_empty());
    }

    #[test]
    fn a_live_speaker_made_of_one_odd_clip_joins_the_voice_it_is_closest_to() {
        // The live clusterer gave one clip of 3 s, far from everyone, a speaker of its own (2).
        let mut history: Vec<LabelledUtterance> = (0..20).map(|i| utt(i % 2, 90.0 * (i % 2) as f32 + (i % 5) as f32, 3.0, i as u64 * 4_000)).collect();
        history.push(LabelledUtterance { embedding: Some(vec![0.3, 0.1, 0.95]), ..utt(2, 0.0, 3.0, 90_000) });
        let look = second_look(&history, RefineConfig::default());
        assert_eq!(look.merges, vec![(2, 0)]);
        assert_eq!(look.borrowed, vec![20], "its clip is not learned as that person's voice");
    }

    #[test]
    fn the_speaker_who_said_the_most_keeps_its_number() {
        let mut history: Vec<LabelledUtterance> = (0..8).map(|i| utt(1, i as f32, 3.0, 10_000 + i * 4_000)).collect();
        history.insert(0, utt(0, 10.0, 1.5, 0));
        assert_eq!(second_look(&history, RefineConfig::default()).merges, vec![(0, 1)]);
    }

    #[test]
    fn nothing_or_one_utterance_plans_nothing() {
        assert!(second_look(&[], RefineConfig::default()).merges.is_empty());
        assert!(second_look(&[utt(0, 0.0, 3.0, 0)], RefineConfig::default()).merges.is_empty());
    }

    fn db() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        migrations::run(&conn).unwrap();
        conn.execute("INSERT INTO meetings (id, title, start_time) VALUES ('m', 'T', '2026-01-01T10:00:00Z')", []).unwrap();
        conn
    }

    fn line(conn: &Connection, id: &str, speaker: &str, speaker_id: &str, tag: Option<&str>) {
        conn.execute(
            "INSERT INTO transcript_segments (id, meeting_id, text, speaker, speaker_id, timestamp_ms, is_final, confidence, created_at, speaker_tag)
             VALUES (?1, 'm', 'text', ?2, ?3, 1, 1, 1.0, 'now', ?4)",
            params![id, speaker, speaker_id, tag],
        )
        .unwrap();
    }

    fn tag_of(conn: &Connection, id: &str) -> Option<String> {
        conn.query_row("SELECT speaker_tag FROM transcript_segments WHERE id = ?1", params![id], |r| r.get(0)).unwrap()
    }

    #[test]
    fn a_merge_moves_the_lines_of_the_online_speaker_and_drops_its_unnamed_row() {
        let conn = db();
        line(&conn, "a", "Them", "them", Some("S1"));
        line(&conn, "b", "Them", "them", Some("S3"));
        line(&conn, "c", "User", "you", None);
        conn.execute("INSERT INTO meeting_speakers (id, meeting_id, speaker_id, display_name, source) VALUES ('x', 'm', 'them:S3', 'Speaker 3', 'remote_tag')", []).unwrap();
        let done = apply_merges(&conn, "m", &[(2, 0)], &HashSet::new(), &HashSet::new()).unwrap();
        assert_eq!(done, vec![(2, 0)]);
        assert_eq!(tag_of(&conn, "b").as_deref(), Some("S1"));
        assert_eq!(tag_of(&conn, "a").as_deref(), Some("S1"));
        assert_eq!(tag_of(&conn, "c"), None, "the user's own line is never touched");
        let rows: i64 = conn.query_row("SELECT COUNT(*) FROM meeting_speakers WHERE meeting_id = 'm'", [], |r| r.get(0)).unwrap();
        assert_eq!(rows, 0);
    }

    #[test]
    fn two_named_speakers_are_never_merged() {
        let conn = db();
        line(&conn, "a", "Them", "them", Some("S1"));
        line(&conn, "b", "Them", "them", Some("S2"));
        for (id, key, name) in [("x", "them:S1", "Sam"), ("y", "them:S2", "Erin")] {
            conn.execute("INSERT INTO meeting_speakers (id, meeting_id, speaker_id, display_name, source) VALUES (?1, 'm', ?2, ?3, 'remote_tag')", [id, key, name]).unwrap();
        }
        assert!(apply_merges(&conn, "m", &[(1, 0)], &HashSet::new(), &HashSet::new()).unwrap().is_empty());
        assert_eq!(tag_of(&conn, "b").as_deref(), Some("S2"));
    }

    #[test]
    fn a_named_speaker_takes_in_an_unnamed_double_that_said_more() {
        let conn = db();
        line(&conn, "a", "Them", "them", Some("S1"));
        line(&conn, "b", "Them", "them", Some("S2"));
        conn.execute("INSERT INTO meeting_speakers (id, meeting_id, speaker_id, display_name, source) VALUES ('x', 'm', 'them:S2', 'Erin', 'remote_tag')", []).unwrap();
        assert_eq!(apply_merges(&conn, "m", &[(1, 0)], &HashSet::new(), &HashSet::new()).unwrap(), vec![(0, 1)]);
        assert_eq!(tag_of(&conn, "a").as_deref(), Some("S2"));
    }

    #[test]
    fn a_line_the_user_gave_to_a_speaker_is_not_merged_away() {
        let conn = db();
        line(&conn, "a", "Them", "them", Some("S1"));
        line(&conn, "b", "Them", "them", Some("S2"));
        line(&conn, "c", "Them", "them", Some("S2"));
        conn.execute("INSERT INTO meeting_speakers (id, meeting_id, speaker_id, display_name, source) VALUES ('x', 'm', 'them:S2', 'Speaker 2', 'remote_tag')", []).unwrap();
        apply_merges(&conn, "m", &[(1, 0)], &HashSet::from(["b".to_string()]), &HashSet::new()).unwrap();
        assert_eq!(tag_of(&conn, "b").as_deref(), Some("S2"));
        assert_eq!(tag_of(&conn, "c").as_deref(), Some("S1"));
        let rows: i64 = conn.query_row("SELECT COUNT(*) FROM meeting_speakers WHERE speaker_id = 'them:S2'", [], |r| r.get(0)).unwrap();
        assert_eq!(rows, 1, "they still have a line");
    }

    /// S1 has its own line `a` and the lines `b` the user joined into it (saved as S1, by hand); S3 has `c`.
    fn joined_meeting() -> Connection {
        let conn = db();
        for (id, tag) in [("a", "S1"), ("b", "S1"), ("c", "S3")] {
            line(&conn, id, "Them", "them", Some(tag));
        }
        conn
    }

    #[test]
    fn a_speaker_others_were_joined_into_stays_when_the_voices_say_it_is_the_same_as_another() {
        let by_hand = HashSet::from(["b".to_string()]);
        let chosen = HashSet::from([0]);
        // S3 said more, so the voices ask for S1 to go into S3: S1 is the one that stays.
        let conn = joined_meeting();
        assert_eq!(apply_merges(&conn, "m", &[(0, 2)], &by_hand, &chosen).unwrap(), vec![(2, 0)]);
        assert_eq!((tag_of(&conn, "a").as_deref(), tag_of(&conn, "b").as_deref(), tag_of(&conn, "c").as_deref()), (Some("S1"), Some("S1"), Some("S1")));
        // The other way round, S3 goes into S1 as it was asked.
        let conn = joined_meeting();
        assert_eq!(apply_merges(&conn, "m", &[(2, 0)], &by_hand, &chosen).unwrap(), vec![(2, 0)]);
        assert_eq!(tag_of(&conn, "c").as_deref(), Some("S1"));
        assert_eq!(tag_of(&conn, "b").as_deref(), Some("S1"));
    }

    #[test]
    fn two_speakers_others_were_joined_into_are_never_merged() {
        let chosen = HashSet::from([0, 2]);
        for merge in [(2, 0), (0, 2)] {
            let conn = joined_meeting();
            assert!(apply_merges(&conn, "m", &[merge], &HashSet::from(["b".to_string()]), &chosen).unwrap().is_empty());
            assert_eq!((tag_of(&conn, "a").as_deref(), tag_of(&conn, "c").as_deref()), (Some("S1"), Some("S3")));
        }
    }

    #[test]
    fn an_in_person_merge_also_moves_the_diarized_speaker_id() {
        let conn = db();
        line(&conn, "a", "Them", "speaker_0", Some("S1"));
        line(&conn, "b", "Them", "speaker_1", Some("S2"));
        apply_merges(&conn, "m", &[(1, 0)], &HashSet::new(), &HashSet::new()).unwrap();
        let id: String = conn.query_row("SELECT speaker_id FROM transcript_segments WHERE id = 'b'", [], |r| r.get(0)).unwrap();
        assert_eq!((id.as_str(), tag_of(&conn, "b").as_deref()), ("speaker_0", Some("S1")));
    }

    #[test]
    fn a_meeting_from_before_speaker_detection_is_not_changed() {
        let conn = db();
        line(&conn, "a", "Them", "them", None);
        line(&conn, "b", "Them", "them", None);
        conn.execute("INSERT INTO meeting_speakers (id, meeting_id, speaker_id, display_name, source) VALUES ('x', 'm', 'them', 'Them', 'fixed')", []).unwrap();
        assert!(apply_merges(&conn, "m", &[(1, 0)], &HashSet::new(), &HashSet::new()).unwrap().is_empty());
        assert_eq!((tag_of(&conn, "a"), tag_of(&conn, "b")), (None, None));
        let rows: i64 = conn.query_row("SELECT COUNT(*) FROM meeting_speakers", [], |r| r.get(0)).unwrap();
        assert_eq!(rows, 1);
    }

    #[test]
    fn another_meeting_is_not_touched() {
        let conn = db();
        conn.execute("INSERT INTO meetings (id, title, start_time) VALUES ('other', 'O', '2026-01-02T10:00:00Z')", []).unwrap();
        line(&conn, "b", "Them", "them", Some("S2"));
        conn.execute(
            "INSERT INTO transcript_segments (id, meeting_id, text, speaker, speaker_id, timestamp_ms, is_final, confidence, created_at, speaker_tag)
             VALUES ('z', 'other', 't', 'Them', 'them', 1, 1, 1.0, 'now', 'S2')",
            [],
        )
        .unwrap();
        apply_merges(&conn, "m", &[(1, 0)], &HashSet::new(), &HashSet::new()).unwrap();
        let other: String = conn.query_row("SELECT speaker_tag FROM transcript_segments WHERE id = 'z'", [], |r| r.get(0)).unwrap();
        assert_eq!(other, "S2");
    }
}
