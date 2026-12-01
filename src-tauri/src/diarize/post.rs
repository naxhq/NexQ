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

use std::collections::HashMap;

use rusqlite::{params, Connection};

use super::cluster::{recluster, Observation, RefineConfig};
use super::fusion::tag_for_cluster;
use super::pipeline::LabelledUtterance;
use crate::db::meetings::{default_remote_speaker_name, remote_speaker_id};
use crate::stt::provider::diarized_speaker_id;

/// A live speaker needs this much speech to be moved at all.
const MIN_SPEAKER_SECONDS: f32 = 3.0;
/// Share of a live speaker's speech that must land in one offline group.
const MIN_HOME_SHARE: f32 = 0.6;

/// `(from, into)` pairs of live cluster indices: `from` is the same person as
/// `into` (the lower index).
pub fn plan_merges(history: &[LabelledUtterance], config: RefineConfig) -> Vec<(usize, usize)> {
    let labelled: Vec<&LabelledUtterance> = history.iter().filter(|u| u.embedding.is_some() && u.speaker.is_some()).collect();
    if labelled.len() < 2 {
        return Vec::new();
    }
    let observations: Vec<Observation> = labelled
        .iter()
        .map(|u| Observation { embedding: u.embedding.clone().unwrap_or_default(), seconds: u.seconds })
        .collect();
    let offline = recluster(&observations, config);
    // Seconds of each live speaker inside each offline group.
    let mut overlap: HashMap<usize, HashMap<usize, f32>> = HashMap::new();
    for (u, group) in labelled.iter().zip(&offline) {
        if let Some(live) = u.speaker {
            *overlap.entry(live).or_default().entry(*group).or_insert(0.0) += u.seconds;
        }
    }
    let mut home_of: HashMap<usize, Vec<usize>> = HashMap::new();
    for (live, groups) in &overlap {
        let total: f32 = groups.values().sum();
        let Some((group, seconds)) = groups.iter().max_by(|a, b| a.1.total_cmp(b.1).then(b.0.cmp(a.0))) else { continue };
        if total >= MIN_SPEAKER_SECONDS && *seconds / total >= MIN_HOME_SHARE {
            home_of.entry(*group).or_default().push(*live);
        }
    }
    let mut merges = Vec::new();
    for members in home_of.values_mut() {
        members.sort_unstable();
        if let Some((&target, rest)) = members.split_first() {
            merges.extend(rest.iter().map(|&from| (from, target)));
        }
    }
    merges.sort_unstable();
    merges
}

/// Applies merges to a saved meeting. Returns the merges that were made.
pub fn apply_merges(conn: &Connection, meeting_id: &str, merges: &[(usize, usize)]) -> Result<Vec<(usize, usize)>, String> {
    let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;
    let mut done = Vec::new();
    for &(from, into) in merges {
        let (old_tag, new_tag) = (tag_for_cluster(from), tag_for_cluster(into));
        let keys: Vec<String> = [Some(remote_speaker_id(&old_tag)), diarized_speaker_id(&old_tag)].into_iter().flatten().collect();
        // A person the user named stays: only "Speaker N" is merged away.
        let renamed = keys.iter().any(|key| {
            tx.query_row(
                "SELECT display_name FROM meeting_speakers WHERE meeting_id = ?1 AND speaker_id = ?2",
                params![meeting_id, key],
                |row| row.get::<_, String>(0),
            )
            .map(|name| name != default_remote_speaker_name(&old_tag))
            .unwrap_or(false)
        });
        if renamed {
            continue;
        }
        let new_in_person_id = diarized_speaker_id(&new_tag);
        let old_in_person_id = diarized_speaker_id(&old_tag);
        let moved = tx
            .execute(
                "UPDATE transcript_segments
                 SET speaker_tag = ?3,
                     speaker_id = CASE WHEN speaker_id = ?4 THEN ?5 ELSE speaker_id END
                 WHERE meeting_id = ?1 AND speaker_tag = ?2 AND speaker <> 'User'",
                params![meeting_id, old_tag, new_tag, old_in_person_id, new_in_person_id],
            )
            .map_err(|e| e.to_string())?;
        for key in &keys {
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
    fn two_live_speakers_that_sound_alike_are_merged_into_the_lower_one() {
        // Live split one person (0 and 2) and kept another (1).
        let history = vec![
            utt(0, 0.0, 3.0, 0),
            utt(1, 90.0, 3.0, 4_000),
            utt(2, 12.0, 3.0, 8_000),
            utt(0, 4.0, 2.0, 12_000),
            utt(2, 8.0, 2.5, 15_000),
            utt(1, 88.0, 2.0, 18_000),
        ];
        assert_eq!(plan_merges(&history, RefineConfig::default()), vec![(2, 0)]);
    }

    #[test]
    fn distinct_speakers_are_left_alone() {
        let history = vec![utt(0, 0.0, 3.0, 0), utt(1, 90.0, 3.0, 4_000), utt(0, 3.0, 3.0, 8_000), utt(1, 91.0, 3.0, 12_000)];
        assert!(plan_merges(&history, RefineConfig::default()).is_empty());
    }

    #[test]
    fn a_speaker_with_little_speech_is_not_moved() {
        let history = vec![utt(0, 0.0, 4.0, 0), utt(1, 5.0, 1.0, 5_000), utt(0, 2.0, 4.0, 7_000)];
        assert!(plan_merges(&history, RefineConfig::default()).is_empty(), "speaker 1 has 1 s");
    }

    #[test]
    fn nothing_or_one_utterance_plans_nothing() {
        assert!(plan_merges(&[], RefineConfig::default()).is_empty());
        assert!(plan_merges(&[utt(0, 0.0, 3.0, 0)], RefineConfig::default()).is_empty());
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
        let done = apply_merges(&conn, "m", &[(2, 0)]).unwrap();
        assert_eq!(done, vec![(2, 0)]);
        assert_eq!(tag_of(&conn, "b").as_deref(), Some("S1"));
        assert_eq!(tag_of(&conn, "a").as_deref(), Some("S1"));
        assert_eq!(tag_of(&conn, "c"), None, "the user's own line is never touched");
        let rows: i64 = conn.query_row("SELECT COUNT(*) FROM meeting_speakers WHERE meeting_id = 'm'", [], |r| r.get(0)).unwrap();
        assert_eq!(rows, 0);
    }

    #[test]
    fn a_renamed_speaker_is_never_merged_away() {
        let conn = db();
        line(&conn, "a", "Them", "them", Some("S1"));
        line(&conn, "b", "Them", "them", Some("S2"));
        conn.execute("INSERT INTO meeting_speakers (id, meeting_id, speaker_id, display_name, source) VALUES ('x', 'm', 'them:S2', 'Erin', 'remote_tag')", []).unwrap();
        assert!(apply_merges(&conn, "m", &[(1, 0)]).unwrap().is_empty());
        assert_eq!(tag_of(&conn, "b").as_deref(), Some("S2"));
    }

    #[test]
    fn an_in_person_merge_also_moves_the_diarized_speaker_id() {
        let conn = db();
        line(&conn, "a", "Them", "speaker_0", Some("S1"));
        line(&conn, "b", "Them", "speaker_1", Some("S2"));
        apply_merges(&conn, "m", &[(1, 0)]).unwrap();
        let id: String = conn.query_row("SELECT speaker_id FROM transcript_segments WHERE id = 'b'", [], |r| r.get(0)).unwrap();
        assert_eq!((id.as_str(), tag_of(&conn, "b").as_deref()), ("speaker_0", Some("S1")));
    }

    #[test]
    fn a_meeting_from_before_speaker_detection_is_not_changed() {
        let conn = db();
        line(&conn, "a", "Them", "them", None);
        line(&conn, "b", "Them", "them", None);
        conn.execute("INSERT INTO meeting_speakers (id, meeting_id, speaker_id, display_name, source) VALUES ('x', 'm', 'them', 'Them', 'fixed')", []).unwrap();
        assert!(apply_merges(&conn, "m", &[(1, 0)]).unwrap().is_empty());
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
        apply_merges(&conn, "m", &[(1, 0)]).unwrap();
        let other: String = conn.query_row("SELECT speaker_tag FROM transcript_segments WHERE id = 'z'", [], |r| r.get(0)).unwrap();
        assert_eq!(other, "S2");
    }
}
