//! Non-destructive edits of a saved transcript. A line keeps its original text
//! and time for good; an edit is stored beside it (`edited_text`, `hidden`,
//! `edited_speaker`) and read through `db::transcript`. Removing an edit
//! brings the original back. Edits belong to the line's version.

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};

use super::transcript_versions;
use crate::user_error::UserError;

/// What was changed on one line. Nothing set means no edit at all.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct LineEdit {
    #[serde(default)]
    pub edited_text: Option<String>,
    #[serde(default)]
    pub hidden: bool,
    #[serde(default)]
    pub edited_speaker: Option<String>,
}

impl LineEdit {
    pub fn is_empty(&self) -> bool {
        self.edited_text.is_none() && !self.hidden && self.edited_speaker.is_none()
    }
}

/// Where a meeting's transcript edits stand, for the banner and the toolbar.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct EditStatus {
    pub active_version_id: Option<String>,
    /// Lines with changed text or speaker, in the active version.
    pub edited_count: i64,
    pub hidden_count: i64,
    /// When the transcript was last edited (any line, any edit or restore).
    pub changed_at: Option<String>,
    /// When the summary was written.
    pub summary_at: Option<String>,
    /// There is a summary and an edit came after it.
    pub summary_stale: bool,
}

fn not_ready() -> UserError {
    UserError::new("transcript.editsNotReady")
}

/// The line's current edit.
pub fn get(conn: &Connection, segment_id: &str) -> rusqlite::Result<Option<LineEdit>> {
    conn.query_row("SELECT edited_text, hidden, edited_speaker FROM transcript_segments WHERE id = ?1", params![segment_id], |r| {
        Ok(LineEdit { edited_text: r.get(0)?, hidden: r.get::<_, i64>(1)? != 0, edited_speaker: r.get(2)? })
    })
    .optional()
}

fn touch(conn: &Connection, meeting_id: &str) -> rusqlite::Result<()> {
    conn.execute("UPDATE meetings SET transcript_changed_at = ?2 WHERE id = ?1", params![meeting_id, chrono::Utc::now().to_rfc3339()])?;
    Ok(())
}

/// Sets (or, with `None` or an empty edit, removes) the edit of one line of the meeting's active version.
/// Text equal to the original is no edit. The original text and time are never written.
pub fn set(conn: &Connection, meeting_id: &str, segment_id: &str, edit: Option<&LineEdit>) -> Result<(), UserError> {
    if !transcript_versions::present(conn) {
        return Err(not_ready());
    }
    let (original, version): (String, Option<String>) = conn
        .query_row("SELECT text, version_id FROM transcript_segments WHERE id = ?1 AND meeting_id = ?2", params![segment_id, meeting_id], |r| Ok((r.get(0)?, r.get(1)?)))
        .map_err(|e| match e {
            rusqlite::Error::QueryReturnedNoRows => UserError::new("transcript.lineNotInMeeting"),
            other => UserError::db_read(other),
        })?;
    if version != transcript_versions::active_id(conn, meeting_id) {
        return Err(UserError::new("transcript.lineOldVersion"));
    }
    let cleaned = edit.map(|e| LineEdit {
        edited_text: e.edited_text.as_ref().map(|t| t.trim().to_string()).filter(|t| t != original.trim()),
        hidden: e.hidden,
        edited_speaker: e.edited_speaker.as_ref().map(|s| s.trim().to_string()).filter(|s| !s.is_empty()),
    });
    match cleaned.filter(|e| !e.is_empty()) {
        Some(e) => conn.execute(
            "UPDATE transcript_segments SET edited_text = ?2, hidden = ?3, edited_speaker = ?4, edited_at = ?5 WHERE id = ?1",
            params![segment_id, e.edited_text, e.hidden as i64, e.edited_speaker, chrono::Utc::now().to_rfc3339()],
        ),
        None => conn.execute("UPDATE transcript_segments SET edited_text = NULL, hidden = 0, edited_speaker = NULL, edited_at = NULL WHERE id = ?1", params![segment_id]),
    }
    .map_err(UserError::db_write)?;
    touch(conn, meeting_id).map_err(UserError::db_write)?;
    Ok(())
}

/// Removes every edit of the meeting's active version. Returns how many lines had one.
pub fn restore_all(conn: &Connection, meeting_id: &str) -> Result<usize, UserError> {
    if !transcript_versions::present(conn) {
        return Err(not_ready());
    }
    let Some(version) = transcript_versions::active_id(conn, meeting_id) else { return Ok(0) };
    let n = conn.execute(
        "UPDATE transcript_segments SET edited_text = NULL, hidden = 0, edited_speaker = NULL, edited_at = NULL
         WHERE meeting_id = ?1 AND version_id = ?2 AND (edited_text IS NOT NULL OR hidden = 1 OR edited_speaker IS NOT NULL)",
        params![meeting_id, version],
    )
    .map_err(UserError::db_write)?;
    if n > 0 {
        touch(conn, meeting_id).map_err(UserError::db_write)?;
    }
    Ok(n)
}

/// The numbers the banner and toolbar need.
pub fn status(conn: &Connection, meeting_id: &str) -> Result<EditStatus, UserError> {
    if !transcript_versions::present(conn) {
        return Ok(EditStatus { active_version_id: None, edited_count: 0, hidden_count: 0, changed_at: None, summary_at: None, summary_stale: false });
    }
    let active = transcript_versions::active_id(conn, meeting_id);
    let (edited, hidden): (i64, i64) = conn.query_row(
        "SELECT COALESCE(SUM(CASE WHEN edited_text IS NOT NULL OR edited_speaker IS NOT NULL THEN 1 ELSE 0 END), 0),
                COALESCE(SUM(CASE WHEN hidden = 1 THEN 1 ELSE 0 END), 0)
         FROM transcript_segments WHERE meeting_id = ?1 AND version_id IS ?2 AND is_final = 1",
        params![meeting_id, active],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )
    .map_err(UserError::db_read)?;
    let (changed_at, summary_at, has_summary): (Option<String>, Option<String>, bool) = conn
        .query_row(
            "SELECT transcript_changed_at, summary_at, summary IS NOT NULL AND TRIM(summary) != '' FROM meetings WHERE id = ?1",
            params![meeting_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get::<_, i64>(2)? != 0)),
        )
        .map_err(|e| match e {
            rusqlite::Error::QueryReturnedNoRows => UserError::new("transcript.meetingGone"),
            other => UserError::db_read(other),
        })?;
    // Compared as instants: the stamps are RFC 3339 but may differ in offset or precision.
    let stale = has_summary
        && match (changed_at.as_deref().and_then(parse), summary_at.as_deref().and_then(parse)) {
            (Some(edit), Some(summary)) => edit > summary,
            (Some(_), None) => true,
            _ => false,
        };
    Ok(EditStatus { active_version_id: active, edited_count: edited, hidden_count: hidden, changed_at, summary_at, summary_stale: stale })
}

fn parse(s: &str) -> Option<chrono::DateTime<chrono::Utc>> {
    chrono::DateTime::parse_from_rfc3339(s).ok().map(|d| d.with_timezone(&chrono::Utc))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::{transcript, transcript_versions::SOURCE_LIVE};
    use crate::workspace::test_support::memory_db;

    fn setup() -> (Connection, String) {
        let conn = memory_db();
        conn.execute("INSERT INTO meetings (id, title, start_time) VALUES ('m', 'T', '2026-01-01T10:00:00Z')", []).unwrap();
        let version = transcript_versions::create_initial(&conn, "m", SOURCE_LIVE).unwrap().unwrap();
        for (id, text, ts) in [("a", "the budget is teh same", 1000), ("b", "okay", 2000), ("c", "see you", 3000)] {
            conn.execute(
                "INSERT INTO transcript_segments (id, meeting_id, text, speaker, timestamp_ms, is_final, created_at, version_id) VALUES (?1, 'm', ?2, 'Them', ?3, 1, 't', ?4)",
                params![id, text, ts, version],
            )
            .unwrap();
        }
        (conn, version)
    }

    fn read(conn: &Connection) -> Vec<String> {
        transcript::final_lines(conn, "m").unwrap().into_iter().map(|l| format!("{}:{}", l.speaker, l.text)).collect()
    }

    fn edit(text: &str) -> LineEdit {
        LineEdit { edited_text: Some(text.to_string()), ..Default::default() }
    }

    #[test]
    fn an_edit_changes_what_the_line_reads_as_and_never_the_original() {
        let (conn, _) = setup();
        set(&conn, "m", "a", Some(&edit("the budget is the same"))).unwrap();
        assert_eq!(read(&conn), ["Them:the budget is the same", "Them:okay", "Them:see you"]);
        let (text, ts): (String, i64) = conn.query_row("SELECT text, timestamp_ms FROM transcript_segments WHERE id = 'a'", [], |r| Ok((r.get(0)?, r.get(1)?))).unwrap();
        assert_eq!((text.as_str(), ts), ("the budget is teh same", 1000));
        let (stamp,): (Option<String>,) = conn.query_row("SELECT edited_at FROM transcript_segments WHERE id = 'a'", [], |r| Ok((r.get(0)?,))).unwrap();
        assert!(stamp.is_some());
    }

    #[test]
    fn a_hidden_line_is_left_out_and_comes_back_on_restore() {
        let (conn, _) = setup();
        set(&conn, "m", "b", Some(&LineEdit { hidden: true, ..Default::default() })).unwrap();
        assert_eq!(read(&conn), ["Them:the budget is teh same", "Them:see you"]);
        assert_eq!(status(&conn, "m").unwrap().hidden_count, 1);
        set(&conn, "m", "b", None).unwrap();
        assert_eq!(read(&conn).len(), 3);
        assert_eq!(status(&conn, "m").unwrap().hidden_count, 0);
    }

    #[test]
    fn an_edited_speaker_replaces_the_speaker_and_drops_the_tag_that_named_the_old_one() {
        let (conn, _) = setup();
        conn.execute("UPDATE transcript_segments SET speaker_tag = 'S2', speaker_id = 'them' WHERE id = 'c'", []).unwrap();
        set(&conn, "m", "c", Some(&LineEdit { edited_speaker: Some("User".into()), ..Default::default() })).unwrap();
        let lines = transcript::final_lines(&conn, "m").unwrap();
        let c = lines.iter().find(|l| l.id == "c").unwrap();
        assert_eq!((c.speaker.as_str(), c.speaker_tag.as_deref(), c.speaker_id.as_deref()), ("User", None, None));
    }

    #[test]
    fn text_equal_to_the_original_is_no_edit() {
        let (conn, _) = setup();
        set(&conn, "m", "a", Some(&edit("  the budget is teh same "))).unwrap();
        assert_eq!(get(&conn, "a").unwrap().unwrap(), LineEdit::default());
        assert_eq!(status(&conn, "m").unwrap().edited_count, 0);
    }

    #[test]
    fn restore_all_brings_every_original_back_and_reports_how_many() {
        let (conn, _) = setup();
        set(&conn, "m", "a", Some(&edit("changed"))).unwrap();
        set(&conn, "m", "b", Some(&LineEdit { hidden: true, ..Default::default() })).unwrap();
        assert_eq!(restore_all(&conn, "m").unwrap(), 2);
        assert_eq!(read(&conn), ["Them:the budget is teh same", "Them:okay", "Them:see you"]);
        assert_eq!(restore_all(&conn, "m").unwrap(), 0);
    }

    #[test]
    fn a_line_of_another_meeting_or_version_is_refused() {
        let (conn, _) = setup();
        assert!(set(&conn, "other", "a", Some(&edit("x"))).unwrap_err().is("transcript.lineNotInMeeting"));
        let new = transcript_versions::add_retranscribed(
            &conn,
            &transcript_versions::NewVersion { meeting_id: "m", label: "x", provider: None, model: None, language: None },
            &[transcript_versions::NewLine { speaker: "Them".into(), speaker_id: None, speaker_tag: None, text: "n".into(), timestamp_ms: 1, confidence: 0.9 }],
        )
        .unwrap();
        transcript_versions::set_active(&conn, "m", &new).unwrap();
        assert!(set(&conn, "m", "a", Some(&edit("x"))).is_err(), "the old version's line is no longer editable");
    }

    #[test]
    fn the_summary_is_stale_only_when_an_edit_came_after_it() {
        let (conn, _) = setup();
        assert!(!status(&conn, "m").unwrap().summary_stale, "no summary: nothing to be stale");
        conn.execute("UPDATE meetings SET summary = 'S', summary_at = '2026-01-01T12:00:00Z' WHERE id = 'm'", []).unwrap();
        assert!(!status(&conn, "m").unwrap().summary_stale);
        set(&conn, "m", "a", Some(&edit("changed"))).unwrap();
        assert!(status(&conn, "m").unwrap().summary_stale);
        // A summary written afterwards is current again.
        conn.execute("UPDATE meetings SET summary_at = '2999-01-01T00:00:00Z' WHERE id = 'm'", []).unwrap();
        assert!(!status(&conn, "m").unwrap().summary_stale);
    }

    #[test]
    fn undoing_back_to_the_original_still_counts_as_a_change_after_the_summary() {
        let (conn, _) = setup();
        conn.execute("UPDATE meetings SET summary = 'S', summary_at = '2026-01-01T12:00:00Z' WHERE id = 'm'", []).unwrap();
        set(&conn, "m", "a", Some(&edit("changed"))).unwrap();
        set(&conn, "m", "a", None).unwrap();
        assert!(status(&conn, "m").unwrap().summary_stale);
    }

    #[test]
    fn the_saved_meeting_shows_the_active_versions_lines_with_their_edits_and_the_original_text() {
        let (conn, _) = setup();
        set(&conn, "m", "a", Some(&edit("the budget is the same"))).unwrap();
        set(&conn, "m", "b", Some(&LineEdit { hidden: true, ..Default::default() })).unwrap();
        let new = transcript_versions::add_retranscribed(
            &conn,
            &transcript_versions::NewVersion { meeting_id: "m", label: "x", provider: None, model: None, language: None },
            &[transcript_versions::NewLine { speaker: "Them".into(), speaker_id: None, speaker_tag: None, text: "other".into(), timestamp_ms: 5, confidence: 0.9 }],
        )
        .unwrap();
        let json = crate::db::meetings::get_meeting(&conn, "m").unwrap().transcript;
        let lines = json.as_array().unwrap();
        assert_eq!(lines.len(), 3, "only the active version's lines, hidden ones included for the editor");
        assert_eq!(lines[0]["text"], "the budget is teh same");
        assert_eq!(lines[0]["edited_text"], "the budget is the same");
        assert_eq!(lines[1]["hidden"], true);
        assert!(lines[2].get("edited_text").is_none() && lines[2].get("hidden").is_none(), "an untouched line carries no edit fields");
        transcript_versions::set_active(&conn, "m", &new).unwrap();
        let json = crate::db::meetings::get_meeting(&conn, "m").unwrap().transcript;
        assert_eq!(json.as_array().unwrap().len(), 1);
        // the list of meetings counts the lines that count
        let listed = crate::db::meetings::list_meetings(&conn, 10, 0).unwrap();
        assert_eq!(listed[0].segment_count, 1);
    }

    #[test]
    fn a_line_saved_again_keeps_its_edit_and_joins_the_active_version() {
        let (conn, version) = setup();
        set(&conn, "m", "a", Some(&edit("changed"))).unwrap();
        let again = crate::db::meetings::TranscriptSegment {
            id: "a".into(),
            meeting_id: "m".into(),
            text: "the budget is teh same, again".into(),
            speaker: "Them".into(),
            timestamp_ms: 1000,
            is_final: true,
            created_at: "t".into(),
            ..Default::default()
        };
        crate::db::meetings::append_transcript_segment(&conn, "m", &again).unwrap();
        let (text, edited, v): (String, Option<String>, String) = conn.query_row("SELECT text, edited_text, version_id FROM transcript_segments WHERE id = 'a'", [], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?))).unwrap();
        assert_eq!((text.as_str(), edited.as_deref(), v.as_str()), ("the budget is teh same, again", Some("changed"), version.as_str()));
        // a new line made while the meeting runs joins the meeting's version too
        let fresh = crate::db::meetings::TranscriptSegment { id: "z".into(), meeting_id: "m".into(), text: "new".into(), speaker: "User".into(), timestamp_ms: 9, is_final: true, created_at: "t".into(), ..Default::default() };
        crate::db::meetings::append_transcript_segment(&conn, "m", &fresh).unwrap();
        let v: String = conn.query_row("SELECT version_id FROM transcript_segments WHERE id = 'z'", [], |r| r.get(0)).unwrap();
        assert_eq!(v, version);
    }
}
