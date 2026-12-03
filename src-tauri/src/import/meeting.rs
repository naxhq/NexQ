//! Writes an imported recording into the database as a past meeting.
//!
//! The meeting is made like any other (`create_meeting_filed`: in the workspace
//! asked for, or the default one), then dated when the recording was made. Its
//! lines are the "Them" side, as a call's other party is, with a speaker tag
//! each: the provider's own speakers ("Speaker 1", "Speaker 2"...), or one
//! "Speaker" the user can rename when the provider does not tell them apart.

use chrono::{DateTime, Utc};
use rusqlite::{params, Connection};
use uuid::Uuid;

use super::FileSegment;
use crate::db::meetings::{self, MeetingSpeaker, TranscriptSegment};
use crate::meeting_title;

/// What a new imported meeting is made from.
pub struct NewImport<'a> {
    /// What the user typed (empty: the name of the file).
    pub title: Option<&'a str>,
    pub file_stem: &'a str,
    pub start_time: DateTime<Utc>,
    pub duration_ms: u64,
    pub workspace_id: Option<&'a str>,
    /// Workspaces are set up (`crate::workspace::available()`); without them the meeting is not filed.
    pub workspaces: bool,
}

/// The title of an import: the one typed, else the file's name.
pub fn title_for(title: Option<&str>, file_stem: &str) -> (String, bool) {
    let typed = title.map(str::trim).filter(|t| !t.is_empty());
    match typed {
        Some(t) => (t.chars().take(200).collect(), true),
        None => {
            let name = file_stem.trim();
            (if name.is_empty() { "Imported recording".to_string() } else { name.chars().take(200).collect() }, false)
        }
    }
}

/// Speakers of the lines: each distinct number becomes a tag "S1", "S2"...
fn tag_of(speaker: Option<u32>) -> String {
    format!("S{}", speaker.unwrap_or(1).max(1))
}

/// Creates the meeting with its lines and speakers. Returns its id. Nothing is left behind on failure.
pub fn create_imported_meeting(conn: &Connection, new: &NewImport<'_>, lines: &[FileSegment]) -> Result<String, String> {
    let (title, typed) = title_for(new.title, new.file_stem);
    let (meeting, _notice) = crate::commands::meeting_commands::create_meeting_filed(conn, &title, new.workspace_id, new.workspaces)?;
    let id = meeting.id.clone();
    match fill(conn, &id, new, typed, lines) {
        Ok(()) => Ok(id),
        Err(e) => {
            if let Err(cleanup) = meetings::delete_meeting(conn, &id) {
                log::warn!("import: the half-made meeting {id} was not removed: {cleanup}");
            }
            Err(e)
        }
    }
}

fn fill(conn: &Connection, id: &str, new: &NewImport<'_>, typed_title: bool, lines: &[FileSegment]) -> Result<(), String> {
    let db_err = |what: &str, e: rusqlite::Error| format!("Could not save the meeting ({what}): {e}");
    let start_ms = new.start_time.timestamp_millis();
    let end_time = new.start_time + chrono::Duration::milliseconds(new.duration_ms as i64);

    let tx = crate::db::immediate_tx(conn).map_err(|e| db_err("start", e))?;
    tx.execute(
        "UPDATE meetings SET start_time = ?2, end_time = ?3, duration_seconds = ?4 WHERE id = ?1",
        params![id, new.start_time.to_rfc3339(), end_time.to_rfc3339(), (new.duration_ms / 1000) as i64],
    )
    .map_err(|e| db_err("dates", e))?;
    // Where it came from; missing only if the upgrade did not run, and then nothing depends on it.
    if let Err(e) = tx.execute("UPDATE meetings SET source = 'import' WHERE id = ?1", params![id]) {
        log::debug!("import: meetings.source not set: {e}");
    }
    // Retention counts a meeting's age from when it was added to NexQ, not from when
    // the recording was made: a year-old file added today is not expired. (The column is
    // missing only if the retention upgrade did not run, and then nothing reads it.)
    if let Err(e) = tx.execute("UPDATE meetings SET added_at = ?2 WHERE id = ?1", params![id, chrono::Utc::now().to_rfc3339()]) {
        log::debug!("import: meetings.added_at not set: {e}");
    }
    // Its transcript is the "Imported" version.
    crate::db::transcript_versions::mark_imported(&tx, id).map_err(|e| db_err("transcript version", e))?;
    meeting_title::mark_title_source(&tx, id, if typed_title { meeting_title::USER } else { meeting_title::AUTO });

    // The lines, in time order, each with its speaker.
    let mut tags: Vec<String> = Vec::new();
    let created = Utc::now().to_rfc3339();
    for line in lines {
        let tag = tag_of(line.speaker);
        if !tags.contains(&tag) {
            tags.push(tag.clone());
        }
        let segment = TranscriptSegment {
            id: Uuid::new_v4().to_string(),
            meeting_id: id.to_string(),
            text: line.text.clone(),
            speaker: "Them".to_string(),
            speaker_id: Some("them".to_string()),
            timestamp_ms: start_ms + line.start_ms as i64,
            is_final: true,
            confidence: 0.9,
            created_at: created.clone(),
            speaker_tag: Some(tag),
            ..Default::default()
        };
        meetings::append_transcript_segment(&tx, id, &segment).map_err(|e| format!("Could not save the meeting (transcript): {e}"))?;
    }

    // Speakers: a number each; a lone speaker is "Speaker", ready to be renamed.
    tags.sort_by_key(|t| t[1..].parse::<u32>().unwrap_or(0));
    let only_one = tags.len() == 1;
    let speakers: Vec<MeetingSpeaker> = tags
        .iter()
        .map(|tag| {
            let own: Vec<&FileSegment> = lines.iter().filter(|l| tag_of(l.speaker) == *tag).collect();
            MeetingSpeaker {
                id: Uuid::new_v4().to_string(),
                meeting_id: id.to_string(),
                speaker_id: meetings::remote_speaker_id(tag),
                display_name: if only_one { "Speaker".to_string() } else { meetings::default_remote_speaker_name(tag) },
                source: "remote_tag".to_string(),
                color: None,
                segment_count: own.len() as i64,
                word_count: own.iter().map(|l| l.text.split_whitespace().count() as i64).sum(),
                talk_time_ms: own.iter().map(|l| l.end_ms.saturating_sub(l.start_ms) as i64).sum(),
            }
        })
        .collect();
    meetings::save_meeting_speakers(&tx, id, &speakers).map_err(|e| format!("Could not save the meeting (speakers): {e}"))?;
    tx.commit().map_err(|e| db_err("commit", e))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::workspace::test_support::memory_db;

    fn line(start: u64, end: u64, text: &str, speaker: Option<u32>) -> FileSegment {
        FileSegment { start_ms: start, end_ms: end, text: text.to_string(), speaker }
    }

    fn when() -> DateTime<Utc> {
        DateTime::parse_from_rfc3339("2026-02-10T09:30:00Z").unwrap().with_timezone(&Utc)
    }

    fn new<'a>(title: Option<&'a str>, workspace: Option<&'a str>) -> NewImport<'a> {
        NewImport { title, file_stem: "Voice 014", start_time: when(), duration_ms: 125_000, workspace_id: workspace, workspaces: true }
    }

    #[test]
    fn the_meeting_is_dated_when_it_was_recorded_and_ends_after_its_length() {
        let conn = memory_db();
        let id = create_imported_meeting(&conn, &new(Some("Budget review"), None), &[line(0, 4000, "Hello", None)]).unwrap();
        let m = meetings::get_meeting(&conn, &id).unwrap();
        assert_eq!(m.title, "Budget review");
        assert_eq!(m.start_time, "2026-02-10T09:30:00+00:00");
        assert_eq!(m.end_time.as_deref(), Some("2026-02-10T09:32:05+00:00"));
        assert_eq!(m.duration_seconds, Some(125));
        let source: String = conn.query_row("SELECT source FROM meetings WHERE id = ?1", [&id], |r| r.get(0)).unwrap();
        assert_eq!(source, "import");
        // the first transcript says where it came from, and holds the lines
        let versions = crate::db::transcript_versions::list(&conn, &id).unwrap();
        assert_eq!(versions.len(), 1);
        assert_eq!((versions[0].source.as_str(), versions[0].label.as_str(), versions[0].is_active, versions[0].line_count), ("import", "Imported", true, 1));
    }

    #[test]
    fn an_imported_meeting_is_as_old_as_the_day_it_was_added_for_retention() {
        use crate::retention::{engine, Period, RetentionSettings};
        let conn = memory_db();
        let id = create_imported_meeting(&conn, &new(Some("Old recording"), None), &[line(0, 4000, "Hello", None)]).unwrap();
        // the recording is from February; it was added just now
        let added: String = conn.query_row("SELECT added_at FROM meetings WHERE id = ?1", [&id], |r| r.get(0)).unwrap();
        let added = DateTime::parse_from_rfc3339(&added).unwrap().with_timezone(&Utc);
        assert!((Utc::now() - added).num_seconds().abs() < 60, "added_at is the moment of the import, not {added}");
        // a meeting recorded in February and never imported has no added_at: it is as old as its start
        conn.execute("INSERT INTO meetings (id, title, start_time) VALUES ('recorded', 'Recorded', ?1)", [when().to_rfc3339()]).unwrap();
        conn.execute("UPDATE meetings SET added_at = start_time WHERE id = 'recorded'", []).unwrap();
        conn.execute(
            "INSERT INTO transcript_segments (id, meeting_id, text, speaker, timestamp_ms, is_final, confidence, created_at) VALUES ('r1', 'recorded', 'hi', 'User', 0, 1, 1.0, 'x')",
            [],
        )
        .unwrap();

        let settings = RetentionSettings { audio: Period::Forever, transcripts: Period::Week, delete_meeting: false };
        let dir = std::env::temp_dir();
        let totals = engine::preview(&conn, &settings, Utc::now(), &dir, &|_| false).unwrap();
        assert_eq!(totals.transcript_meetings, 1, "only the meeting recorded and left for months expires, not the one just imported");
    }

    #[test]
    fn lines_carry_epoch_times_so_the_player_finds_them_and_stay_in_order() {
        let conn = memory_db();
        let lines = [line(0, 3000, "First.", None), line(3500, 9000, "Second.", None), line(65_000, 70_000, "A minute in.", None)];
        let id = create_imported_meeting(&conn, &new(None, None), &lines).unwrap();
        let m = meetings::get_meeting(&conn, &id).unwrap();
        let segments = m.transcript.as_array().unwrap();
        assert_eq!(segments.len(), 3);
        let start = when().timestamp_millis();
        let times: Vec<i64> = segments.iter().map(|s| s["timestamp_ms"].as_i64().unwrap()).collect();
        assert_eq!(times, [start, start + 3500, start + 65_000], "relative to the meeting start the player subtracts, so the offset into the audio is exact");
        assert_eq!(segments[1]["text"], "Second.");
        assert!(segments.iter().all(|s| s["speaker"] == "Them" && s["is_final"] == true));
    }

    #[test]
    fn without_a_title_the_file_name_is_used_and_the_ai_may_replace_it() {
        let conn = memory_db();
        let id = create_imported_meeting(&conn, &new(None, None), &[line(0, 1000, "Hi", None)]).unwrap();
        assert_eq!(meetings::get_meeting(&conn, &id).unwrap().title, "Voice 014");
        assert!(meeting_title::is_auto(&conn, &id), "a title nobody typed may be replaced by the AI title");
        let typed = create_imported_meeting(&conn, &new(Some("  My title  "), None), &[line(0, 1000, "Hi", None)]).unwrap();
        assert_eq!(meetings::get_meeting(&conn, &typed).unwrap().title, "My title");
        assert!(!meeting_title::is_auto(&conn, &typed), "a typed title is kept");
        assert_eq!(title_for(Some("   "), "").0, "Imported recording");
    }

    #[test]
    fn a_provider_that_tells_speakers_apart_gives_numbered_speakers_with_their_counts() {
        let conn = memory_db();
        let lines = [line(0, 2000, "Welcome all of you.", Some(1)), line(2500, 4000, "Thanks.", Some(2)), line(4500, 8000, "Let us begin the review.", Some(1))];
        let id = create_imported_meeting(&conn, &new(None, None), &lines).unwrap();
        let segments = meetings::get_meeting(&conn, &id).unwrap().transcript;
        let tags: Vec<&str> = segments.as_array().unwrap().iter().map(|s| s["speaker_tag"].as_str().unwrap()).collect();
        assert_eq!(tags, ["S1", "S2", "S1"]);
        let speakers = meetings::list_meeting_speakers(&conn, &id).unwrap();
        let mut named: Vec<(String, String, i64, i64)> = speakers.iter().map(|s| (s.speaker_id.clone(), s.display_name.clone(), s.segment_count, s.word_count)).collect();
        named.sort();
        assert_eq!(named, [("them:S1".into(), "Speaker 1".into(), 2, 9), ("them:S2".into(), "Speaker 2".into(), 1, 1)]);
    }

    #[test]
    fn a_provider_without_speakers_gives_one_renameable_speaker() {
        let conn = memory_db();
        let id = create_imported_meeting(&conn, &new(None, None), &[line(0, 2000, "One voice.", None), line(2500, 4000, "Still one.", None)]).unwrap();
        let speakers = meetings::list_meeting_speakers(&conn, &id).unwrap();
        assert_eq!(speakers.len(), 1);
        assert_eq!((speakers[0].speaker_id.as_str(), speakers[0].display_name.as_str()), ("them:S1", "Speaker"));
        meetings::rename_speaker(&conn, &id, "them:S1", "Erin").unwrap();
        assert_eq!(meetings::list_meeting_speakers(&conn, &id).unwrap()[0].display_name, "Erin");
    }

    #[test]
    fn the_meeting_is_filed_in_the_workspace_asked_for() {
        let conn = memory_db();
        let ws = crate::workspace::test_support::new_ws(&conn, "Clients", false, false);
        let home = |id: &str| -> String { conn.query_row("SELECT workspace_id FROM meetings WHERE id = ?1", [id], |r| r.get(0)).unwrap() };
        let id = create_imported_meeting(&conn, &new(None, Some(&ws)), &[line(0, 1000, "Hi", None)]).unwrap();
        assert_eq!(home(&id), ws);
        let default = create_imported_meeting(&conn, &new(None, None), &[line(0, 1000, "Hi", None)]).unwrap();
        assert_ne!(home(&default), ws, "no workspace asked: the default one");
    }

    #[test]
    fn a_failed_save_leaves_no_half_made_meeting() {
        let conn = memory_db();
        // The line's insert fails: a trigger that refuses any transcript line.
        conn.execute_batch("CREATE TRIGGER refuse_lines BEFORE INSERT ON transcript_segments BEGIN SELECT RAISE(ABORT, 'disk full'); END;").unwrap();
        let before: i64 = conn.query_row("SELECT COUNT(*) FROM meetings", [], |r| r.get(0)).unwrap();
        let err = create_imported_meeting(&conn, &new(None, None), &[line(0, 1000, "Hi", None)]).unwrap_err();
        assert!(err.contains("transcript") && err.contains("disk full"), "{err}");
        let after: i64 = conn.query_row("SELECT COUNT(*) FROM meetings", [], |r| r.get(0)).unwrap();
        assert_eq!(before, after, "the meeting made first was removed again");
    }

    #[test]
    fn an_imported_meeting_is_listed_like_any_other_and_found_by_its_words() {
        let conn = memory_db();
        let id = create_imported_meeting(&conn, &new(Some("Roadmap"), None), &[line(0, 2000, "We will ship the quarterly forecast soon.", None)]).unwrap();
        let listed = meetings::list_meetings(&conn, 50, 0).unwrap();
        assert!(listed.iter().any(|m| m.id == id && m.segment_count == 1));
        let found = meetings::search_meetings(&conn, "forecast").unwrap();
        assert!(found.iter().any(|m| m.id == id));
    }
}
