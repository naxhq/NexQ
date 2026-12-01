//! The one place that says what a saved transcript line reads as. Exports,
//! summaries and other prompts, the search index (FTS), the saved-meeting
//! readers, the MCP server and stats all read saved transcripts through
//! here, so a change in what a line means (edited text, hidden lines) is made
//! once. The live in-meeting stream does not use it.
//!
//! Today a line reads as its `text`, and no line is left out. Mirrors
//! `src/lib/transcriptText.ts`.

use rusqlite::{params, Connection};

/// The SQL expression for what the line of table alias `alias` (a
/// `transcript_segments` row) reads as.
pub fn text_sql(alias: &str) -> String {
    format!("{alias}.text")
}

/// The SQL condition that says the line of table alias `alias` counts.
pub fn visible_sql(_alias: &str) -> String {
    "1=1".to_string()
}

/// What a saved line (as JSON, the shape `get_meeting` returns) reads as.
pub fn effective_text_of(line: &serde_json::Value) -> Option<&str> {
    line.get("text")?.as_str()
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

/// The final, non-empty lines of a meeting in time order, with the text each
/// reads as. Empty when the meeting has none.
pub fn final_lines(conn: &Connection, meeting_id: &str) -> rusqlite::Result<Vec<EffectiveLine>> {
    let tag = if has_column(conn, "speaker_tag") { "ts.speaker_tag" } else { "NULL" };
    let sid = if has_column(conn, "speaker_id") { "ts.speaker_id" } else { "NULL" };
    let sql = format!(
        "SELECT ts.id, ts.speaker, {sid}, {tag}, {text}, ts.timestamp_ms
         FROM transcript_segments ts
         WHERE ts.meeting_id = ?1 AND ts.is_final = 1 AND {visible} AND TRIM({text}) != ''
         ORDER BY ts.timestamp_ms, ts.id",
        text = text_sql("ts"),
        visible = visible_sql("ts"),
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
        assert_eq!(text_sql("ts"), "ts.text");
    }
}
