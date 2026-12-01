//! The one place that says what a saved transcript line reads as. Exports,
//! summaries and other prompts, the search index (FTS), the saved-meeting
//! readers, the MCP server and stats all read saved transcripts through
//! here, so what a line means is decided once. The live in-meeting stream
//! does not use it.
//!
//! A line reads as its edited text when it has one, else its original `text`;
//! a hidden line is left out; an edited speaker replaces the speaker. Only the
//! meeting's active transcript version counts (`db::transcript_versions`).
//! Mirrors `src/lib/transcriptText.ts`.

use rusqlite::{params, Connection};

use super::transcript_versions;

fn text_expr(alias: &str, edits: bool) -> String {
    if edits {
        format!("COALESCE({alias}.edited_text, {alias}.text)")
    } else {
        format!("{alias}.text")
    }
}

fn visible_expr(alias: &str, edits: bool) -> String {
    if edits {
        format!(
            "({alias}.hidden = 0 AND ({alias}.version_id IS NULL OR {alias}.version_id =              (SELECT v.id FROM transcript_versions v WHERE v.meeting_id = {alias}.meeting_id AND v.is_active = 1)))"
        )
    } else {
        "1=1".to_string()
    }
}

/// The SQL expression for what the line of table alias `alias` (a
/// `transcript_segments` row) reads as.
pub fn text_sql(alias: &str) -> String {
    text_expr(alias, transcript_versions::ready())
}

/// The SQL expression for the speaker of the line of table alias `alias`.
pub fn speaker_sql(alias: &str) -> String {
    if transcript_versions::ready() {
        format!("COALESCE({alias}.edited_speaker, {alias}.speaker)")
    } else {
        format!("{alias}.speaker")
    }
}

/// The SQL condition that says the line of table alias `alias` counts: it is
/// not hidden and belongs to the meeting's active version.
pub fn visible_sql(alias: &str) -> String {
    visible_expr(alias, transcript_versions::ready())
}

/// [`text_sql`] decided by the database of `conn` itself, for code that holds one.
pub fn text_sql_for(conn: &Connection, alias: &str) -> String {
    text_expr(alias, transcript_versions::present(conn))
}

/// [`visible_sql`] decided by the database of `conn` itself.
pub fn visible_sql_for(conn: &Connection, alias: &str) -> String {
    visible_expr(alias, transcript_versions::present(conn))
}

/// What a saved line (as JSON, the shape `get_meeting` returns) reads as.
/// `None` for a hidden line or one without text.
pub fn effective_text_of(line: &serde_json::Value) -> Option<&str> {
    if line.get("hidden").and_then(|h| h.as_bool()).unwrap_or(false) {
        return None;
    }
    match line.get("edited_text").and_then(|t| t.as_str()) {
        Some(edited) => Some(edited),
        None => line.get("text")?.as_str(),
    }
}

/// A saved final line as the readers see it.
#[derive(Debug, Clone, PartialEq)]
pub struct EffectiveLine {
    pub id: String,
    pub speaker: String,
    pub speaker_id: Option<String>,
    pub speaker_tag: Option<String>,
    pub text: String,
    pub timestamp_ms: i64,
}

fn has_column(conn: &Connection, name: &str) -> bool {
    conn.query_row("SELECT COUNT(*) FROM pragma_table_info('transcript_segments') WHERE name = ?1", params![name], |r| r.get::<_, i64>(0))
        .map(|n| n > 0)
        .unwrap_or(false)
}

/// A number that changes whenever what the active transcript reads as changes without its
/// line count or length changing (an edit of the same length, a switch to another version).
/// 0 for a transcript nobody has touched, so a meeting indexed before edits existed stays as it is.
pub fn change_stamp(conn: &Connection, meeting_id: &str) -> i64 {
    if !transcript_versions::present(conn) {
        return 0;
    }
    let Some(active) = transcript_versions::active_id(conn, meeting_id) else { return 0 };
    let original: bool = conn
        .query_row("SELECT source IN ('live', 'import') FROM transcript_versions WHERE id = ?1", params![active], |r| r.get::<_, i64>(0))
        .map(|n| n != 0)
        .unwrap_or(true);
    let edits: (i64, Option<String>) = conn
        .query_row(
            "SELECT COUNT(*), MAX(edited_at) FROM transcript_segments WHERE meeting_id = ?1 AND version_id = ?2 AND (edited_text IS NOT NULL OR hidden = 1 OR edited_speaker IS NOT NULL)",
            params![meeting_id, active],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .unwrap_or((0, None));
    // The original transcript of a meeting with no edits is the one every index so far has seen.
    let first_version_untouched = original && edits.0 == 0 && conn.query_row("SELECT COUNT(*) FROM transcript_versions WHERE meeting_id = ?1 AND source IN ('live', 'import')", params![meeting_id], |r| r.get::<_, i64>(0)).unwrap_or(1) <= 1;
    if first_version_untouched {
        return 0;
    }
    let mut hash: u64 = 1469598103934665603;
    for byte in format!("{active}|{}|{}", edits.0, edits.1.unwrap_or_default()).bytes() {
        hash ^= byte as u64;
        hash = hash.wrapping_mul(1099511628211);
    }
    ((hash >> 1) % 1_000_000_007) as i64 + 1
}

/// The final, non-empty lines of a meeting in time order, with the text each
/// reads as. Empty when the meeting has none.
pub fn final_lines(conn: &Connection, meeting_id: &str) -> rusqlite::Result<Vec<EffectiveLine>> {
    let edits = transcript_versions::present(conn);
    let tag = if !has_column(conn, "speaker_tag") {
        "NULL".to_string()
    } else if edits {
        "CASE WHEN ts.edited_speaker IS NULL THEN ts.speaker_tag END".to_string()
    } else {
        "ts.speaker_tag".to_string()
    };
    let sid = if !has_column(conn, "speaker_id") {
        "NULL".to_string()
    } else if edits {
        "CASE WHEN ts.edited_speaker IS NULL THEN ts.speaker_id END".to_string()
    } else {
        "ts.speaker_id".to_string()
    };
    let speaker = if edits { "COALESCE(ts.edited_speaker, ts.speaker)" } else { "ts.speaker" };
    let sql = format!(
        "SELECT ts.id, {speaker}, {sid}, {tag}, {text}, ts.timestamp_ms
         FROM transcript_segments ts
         WHERE ts.meeting_id = ?1 AND ts.is_final = 1 AND {visible} AND TRIM({text}) != ''
         ORDER BY ts.timestamp_ms, ts.id",
        text = text_expr("ts", edits),
        visible = visible_expr("ts", edits),
    );
    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map(params![meeting_id], |r| {
        Ok(EffectiveLine {
            id: r.get(0)?,
            speaker: r.get(1)?,
            speaker_id: r.get(2)?,
            speaker_tag: r.get(3)?,
            text: r.get(4)?,
            timestamp_ms: r.get(5)?,
        })
    })?;
    rows.collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lines_are_final_non_empty_and_in_time_order() {
        let conn = Connection::open_in_memory().unwrap();
        crate::db::migrations::run(&conn).unwrap();
        conn.execute("INSERT INTO meetings (id, title, start_time) VALUES ('m', 'T', '2026-01-01T00:00:00Z')", []).unwrap();
        for (id, text, ts, fin) in [("b", "second", 2000, 1), ("a", "first", 1000, 1), ("c", "  ", 3000, 1), ("d", "partial", 4000, 0)] {
            conn.execute(
                "INSERT INTO transcript_segments (id, meeting_id, text, speaker, timestamp_ms, is_final, created_at) VALUES (?1,'m',?2,'Them',?3,?4,'t')",
                params![id, text, ts, fin],
            )
            .unwrap();
        }
        let lines = final_lines(&conn, "m").unwrap();
        assert_eq!(lines.iter().map(|l| l.text.as_str()).collect::<Vec<_>>(), ["first", "second"]);
        assert!(final_lines(&conn, "none").unwrap().is_empty());
    }

    #[test]
    fn the_sql_pieces_read_edits_hidden_lines_and_only_the_active_version() {
        use crate::db::transcript_versions::{self, NewLine, NewVersion};
        let conn = crate::workspace::test_support::memory_db();
        conn.execute("INSERT INTO meetings (id, title, start_time) VALUES ('m', 'T', '2026-01-01T00:00:00Z')", []).unwrap();
        let live = transcript_versions::create_initial(&conn, "m", "live").unwrap().unwrap();
        for (id, text, edited, hidden) in [("a", "teh plan", Some("the plan"), 0), ("b", "secret", None, 1), ("c", "ok", None, 0)] {
            conn.execute(
                "INSERT INTO transcript_segments (id, meeting_id, text, speaker, timestamp_ms, is_final, created_at, version_id, edited_text, hidden)
                 VALUES (?1, 'm', ?2, 'Them', 1, 1, 't', ?3, ?4, ?5)",
                params![id, text, live, edited, hidden],
            )
            .unwrap();
        }
        let read = |conn: &Connection| -> Vec<String> {
            let sql = format!("SELECT {} FROM transcript_segments ts WHERE ts.meeting_id = 'm' AND {} ORDER BY ts.id", text_sql_for(conn, "ts"), visible_sql_for(conn, "ts"));
            conn.prepare(&sql).unwrap().query_map([], |r| r.get(0)).unwrap().collect::<Result<_, _>>().unwrap()
        };
        assert_eq!(read(&conn), ["the plan", "ok"]);
        // the lines of another version are not read while it is not the active one, and the live ones stop being read once it is
        let new = transcript_versions::add_retranscribed(
            &conn,
            &NewVersion { meeting_id: "m", label: "x", provider: None, model: None, language: None },
            &[NewLine { speaker: "Them".into(), speaker_id: None, speaker_tag: None, text: "fresh".into(), timestamp_ms: 1, confidence: 0.9 }],
        )
        .unwrap();
        assert_eq!(read(&conn), ["the plan", "ok"]);
        transcript_versions::set_active(&conn, "m", &new).unwrap();
        assert_eq!(read(&conn), ["fresh"]);
        // a database from before versions reads the plain text
        let old = Connection::open_in_memory().unwrap();
        crate::db::migrations::run(&old).unwrap();
        assert_eq!(text_sql_for(&old, "ts"), "ts.text");
        assert_eq!(visible_sql_for(&old, "ts"), "1=1");
    }

    #[test]
    fn a_saved_line_as_json_reads_as_its_edit_and_a_hidden_one_not_at_all() {
        let plain = serde_json::json!({ "text": "teh plan" });
        let edited = serde_json::json!({ "text": "teh plan", "edited_text": "the plan" });
        let hidden = serde_json::json!({ "text": "secret", "hidden": true });
        let cleared = serde_json::json!({ "text": "x", "edited_text": "" });
        assert_eq!(effective_text_of(&plain), Some("teh plan"));
        assert_eq!(effective_text_of(&edited), Some("the plan"));
        assert_eq!(effective_text_of(&hidden), None);
        assert_eq!(effective_text_of(&cleared), Some(""), "an emptied line reads as empty, which the readers skip");
    }

    #[test]
    fn the_change_stamp_is_zero_for_an_untouched_transcript_and_moves_with_every_change() {
        use crate::db::transcript_edits::{self, LineEdit};
        use crate::db::transcript_versions::{self, NewVersion};
        let conn = crate::workspace::test_support::memory_db();
        conn.execute("INSERT INTO meetings (id, title, start_time) VALUES ('m', 'T', '2026-01-01T00:00:00Z')", []).unwrap();
        let live = transcript_versions::create_initial(&conn, "m", "live").unwrap().unwrap();
        conn.execute("INSERT INTO transcript_segments (id, meeting_id, text, speaker, timestamp_ms, is_final, created_at, version_id) VALUES ('a', 'm', 'hello', 'Them', 1, 1, 't', ?1)", [&live]).unwrap();
        assert_eq!(change_stamp(&conn, "m"), 0, "what every index so far has seen");
        let edit = LineEdit { edited_text: Some("hallo".into()), ..Default::default() };
        transcript_edits::set(&conn, "m", "a", Some(&edit)).unwrap();
        let edited = change_stamp(&conn, "m");
        assert_ne!(edited, 0);
        transcript_edits::set(&conn, "m", "a", None).unwrap();
        assert_eq!(change_stamp(&conn, "m"), 0);
        let other = transcript_versions::add_retranscribed(&conn, &NewVersion { meeting_id: "m", label: "x", provider: None, model: None, language: None }, &[]).unwrap();
        transcript_versions::set_active(&conn, "m", &other).unwrap();
        assert!(change_stamp(&conn, "m") != 0 && change_stamp(&conn, "m") != edited);
    }
}
