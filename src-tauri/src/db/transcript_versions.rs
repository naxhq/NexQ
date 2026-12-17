//! Transcript versions: a meeting keeps every transcript it has had. The one
//! made while it ran (or by an import) is "Live"; each time the recording is
//! transcribed again the result is a new version beside it. One version is
//! active; the rest are kept so they can be compared, switched to, or deleted.
//!
//! Lines belong to a version (`transcript_segments.version_id`) and so do
//! their edits (`transcript_edits`): a new version starts clean. What the rest
//! of the app reads is only ever the active version (`db::transcript`).
//!
//! Migration step 23 makes the tables and gives every existing meeting one
//! version, in one idempotent step. Step 29 adds `edited_speaker_key` (a line given to another
//! person of the meeting).

use std::sync::atomic::{AtomicBool, Ordering};

use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use uuid::Uuid;

use super::workspace_migrations::add_column_if_missing;
use crate::user_error::UserError;

pub const LABEL_LIVE: &str = "Live";
pub const LABEL_IMPORT: &str = "Imported";

/// Where a version came from.
pub const SOURCE_LIVE: &str = "live";
pub const SOURCE_IMPORT: &str = "import";
pub const SOURCE_RETRANSCRIBE: &str = "retranscribe";

/// Set once this process has seen a database that has the version columns.
/// Never cleared: a database that has them keeps them. Until then the readers
/// of a transcript use the plain `text` column, so an app whose upgrade did not
/// finish keeps showing its meetings as before.
static READY: AtomicBool = AtomicBool::new(false);

/// Whether the transcripts of this process's database have versions and edits.
pub fn ready() -> bool {
    READY.load(Ordering::Relaxed)
}

fn column_exists(conn: &Connection, table: &str, column: &str) -> bool {
    conn.query_row("SELECT COUNT(*) FROM pragma_table_info(?1) WHERE name = ?2", params![table, column], |r| r.get::<_, i64>(0))
        .map(|n| n > 0)
        .unwrap_or(false)
}

fn table_exists(conn: &Connection, table: &str) -> bool {
    conn.query_row("SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = ?1", params![table], |r| r.get::<_, i64>(0))
        .map(|n| n > 0)
        .unwrap_or(false)
}

/// Whether `conn`'s database has the version tables and the edit columns. Without them an upgrade did not
/// finish. A database that is not upgraded yet (the MCP server opens it read-only and never migrates) still
/// reads edits, hidden lines and the active version: only the column of step 29 may be missing, see [`keyed`].
pub fn present(conn: &Connection) -> bool {
    table_exists(conn, "transcript_versions") && column_exists(conn, "transcript_segments", "version_id") && column_exists(conn, "transcript_segments", "edited_text")
}

/// Whether lines can be given to another person of the meeting here: [`present`], and the column of step 29.
/// Every SQL that names `edited_speaker_key` asks this first.
pub fn keyed(conn: &Connection) -> bool {
    present(conn) && column_exists(conn, "transcript_segments", "edited_speaker_key")
}

/// Called wherever a connection is opened: remembers that the database has versions.
pub fn mark_if_present(conn: &Connection) {
    if !ready() && present(conn) {
        READY.store(true, Ordering::Relaxed);
    }
}

/// Migration step 29: a line can be given to another person of the meeting. The column holds the target's
/// `meeting_speakers.speaker_id`; the line's own speaker, id and tag are never written. Additive: an old row
/// has no key and reads as before.
pub fn migrate_speaker_key(conn: &Connection) -> rusqlite::Result<()> {
    // A database whose step 23 did not finish has no table to add to: nothing to do until it does.
    if !table_exists(conn, "transcript_segments") {
        return Ok(());
    }
    add_column_if_missing(conn, "transcript_segments", "edited_speaker_key", "TEXT")
}

/// Migration step 23: versions, edits, and a "Live" version for every meeting.
pub fn migrate(conn: &Connection) -> rusqlite::Result<()> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS transcript_versions (
            id          TEXT PRIMARY KEY NOT NULL,
            meeting_id  TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
            label       TEXT NOT NULL,
            source      TEXT NOT NULL CHECK(source IN ('live', 'import', 'retranscribe')),
            provider    TEXT,
            model       TEXT,
            language    TEXT,
            created_at  TEXT NOT NULL,
            status      TEXT NOT NULL DEFAULT 'ready' CHECK(status IN ('ready', 'failed')),
            is_active   INTEGER NOT NULL DEFAULT 0 CHECK(is_active IN (0, 1))
        );
        CREATE INDEX IF NOT EXISTS idx_transcript_versions_meeting ON transcript_versions(meeting_id, created_at);
        CREATE UNIQUE INDEX IF NOT EXISTS idx_transcript_versions_active ON transcript_versions(meeting_id) WHERE is_active = 1;",
    )?;
    // Lines belong to a version; an edit never touches `text` or the time.
    add_column_if_missing(conn, "transcript_segments", "version_id", "TEXT")?;
    add_column_if_missing(conn, "transcript_segments", "edited_text", "TEXT")?;
    add_column_if_missing(conn, "transcript_segments", "edited_at", "TEXT")?;
    add_column_if_missing(conn, "transcript_segments", "hidden", "INTEGER NOT NULL DEFAULT 0")?;
    add_column_if_missing(conn, "transcript_segments", "edited_speaker", "TEXT")?;
    conn.execute_batch("CREATE INDEX IF NOT EXISTS idx_transcript_segments_version ON transcript_segments(meeting_id, version_id);")?;
    // When the summary was written, and when the transcript was last edited: a summary older than an edit is stale.
    add_column_if_missing(conn, "meetings", "summary_at", "TEXT")?;
    add_column_if_missing(conn, "meetings", "transcript_changed_at", "TEXT")?;

    // One version for each meeting that has none (a meeting added from a file keeps that as its source).
    let imported = if column_exists(conn, "meetings", "source") { "m.source = 'import'" } else { "0" };
    conn.execute_batch(&format!(
        "INSERT INTO transcript_versions (id, meeting_id, label, source, created_at, status, is_active)
         SELECT lower(hex(randomblob(16))), m.id,
                CASE WHEN {imported} THEN '{LABEL_IMPORT}' ELSE '{LABEL_LIVE}' END,
                CASE WHEN {imported} THEN '{SOURCE_IMPORT}' ELSE '{SOURCE_LIVE}' END,
                COALESCE(m.end_time, m.start_time), 'ready', 1
         FROM meetings m
         WHERE NOT EXISTS (SELECT 1 FROM transcript_versions v WHERE v.meeting_id = m.id);
         UPDATE transcript_segments
            SET version_id = (SELECT v.id FROM transcript_versions v WHERE v.meeting_id = transcript_segments.meeting_id AND v.is_active = 1)
          WHERE version_id IS NULL;
         UPDATE meetings SET summary_at = COALESCE(end_time, start_time)
          WHERE summary_at IS NULL AND summary IS NOT NULL AND TRIM(summary) != '';"
    ))
}

/// A version as the windows list it.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Version {
    pub id: String,
    pub meeting_id: String,
    pub label: String,
    pub source: String,
    pub provider: Option<String>,
    pub model: Option<String>,
    pub language: Option<String>,
    pub created_at: String,
    pub status: String,
    pub is_active: bool,
    /// Lines that count (final, not hidden, not empty).
    pub line_count: i64,
    pub word_count: i64,
    /// Lines with an edit or hidden.
    pub edited_count: i64,
}

const COLUMNS: &str = "id, meeting_id, label, source, provider, model, language, created_at, status, is_active";

fn row_to_version(r: &rusqlite::Row<'_>) -> rusqlite::Result<Version> {
    Ok(Version {
        id: r.get(0)?,
        meeting_id: r.get(1)?,
        label: r.get(2)?,
        source: r.get(3)?,
        provider: r.get(4)?,
        model: r.get(5)?,
        language: r.get(6)?,
        created_at: r.get(7)?,
        status: r.get(8)?,
        is_active: r.get::<_, i64>(9)? != 0,
        line_count: 0,
        word_count: 0,
        edited_count: 0,
    })
}

/// The versions of a meeting, newest first, with their sizes. Empty without versions.
pub fn list(conn: &Connection, meeting_id: &str) -> rusqlite::Result<Vec<Version>> {
    if !present(conn) {
        return Ok(Vec::new());
    }
    let mut stmt = conn.prepare(&format!("SELECT {COLUMNS} FROM transcript_versions WHERE meeting_id = ?1 ORDER BY created_at DESC, rowid DESC"))?;
    let mut versions: Vec<Version> = stmt.query_map(params![meeting_id], row_to_version)?.collect::<Result<_, _>>()?;
    for v in &mut versions {
        let lines = lines_of(conn, meeting_id, &v.id)?;
        v.line_count = lines.len() as i64;
        v.word_count = lines.iter().map(|l| l.text.split_whitespace().count() as i64).sum();
        v.edited_count = conn.query_row(
            &format!("SELECT COUNT(*) FROM transcript_segments WHERE meeting_id = ?1 AND version_id = ?2 AND is_final = 1 AND {}", super::transcript::edited_sql(conn, "")),
            params![meeting_id, v.id],
            |r| r.get(0),
        )?;
    }
    Ok(versions)
}

pub fn get(conn: &Connection, meeting_id: &str, version_id: &str) -> rusqlite::Result<Option<Version>> {
    conn.query_row(&format!("SELECT {COLUMNS} FROM transcript_versions WHERE meeting_id = ?1 AND id = ?2"), params![meeting_id, version_id], row_to_version).optional()
}

/// The id of the meeting's active version.
pub fn active_id(conn: &Connection, meeting_id: &str) -> Option<String> {
    if !present(conn) {
        return None;
    }
    conn.query_row("SELECT id FROM transcript_versions WHERE meeting_id = ?1 AND is_active = 1", params![meeting_id], |r| r.get(0)).ok()
}

/// Makes the first version of a new meeting (its live transcript, or an import's), active.
/// Does nothing when the database has no versions yet or the meeting has one.
pub fn create_initial(conn: &Connection, meeting_id: &str, source: &str) -> rusqlite::Result<Option<String>> {
    if !present(conn) {
        return Ok(None);
    }
    if let Some(id) = active_id(conn, meeting_id) {
        return Ok(Some(id));
    }
    let (label, source) = if source == SOURCE_IMPORT { (LABEL_IMPORT, SOURCE_IMPORT) } else { (LABEL_LIVE, SOURCE_LIVE) };
    let id = Uuid::new_v4().to_string();
    conn.execute(
        "INSERT INTO transcript_versions (id, meeting_id, label, source, created_at, status, is_active) VALUES (?1, ?2, ?3, ?4, ?5, 'ready', 1)",
        params![id, meeting_id, label, source, chrono::Utc::now().to_rfc3339()],
    )?;
    Ok(Some(id))
}

/// A meeting made from a file: its first version says so.
pub fn mark_imported(conn: &Connection, meeting_id: &str) -> rusqlite::Result<()> {
    if !present(conn) {
        return Ok(());
    }
    conn.execute(
        "UPDATE transcript_versions SET source = ?2, label = ?3 WHERE meeting_id = ?1 AND is_active = 1 AND source = 'live'",
        params![meeting_id, SOURCE_IMPORT, LABEL_IMPORT],
    )?;
    Ok(())
}

/// What a new version is made from.
pub struct NewVersion<'a> {
    pub meeting_id: &'a str,
    pub label: &'a str,
    pub provider: Option<&'a str>,
    pub model: Option<&'a str>,
    pub language: Option<&'a str>,
}

/// One line of a new version.
#[derive(Debug, Clone, PartialEq)]
pub struct NewLine {
    pub speaker: String,
    pub speaker_id: Option<String>,
    pub speaker_tag: Option<String>,
    pub text: String,
    pub timestamp_ms: i64,
    pub confidence: f64,
}

/// Saves a transcribed-again transcript as a new, inactive version, all or nothing. Returns its id.
pub fn add_retranscribed(conn: &Connection, new: &NewVersion<'_>, lines: &[NewLine]) -> Result<String, String> {
    if !present(conn) {
        return Err("This meeting file has no transcript versions yet.".to_string());
    }
    let tx = super::immediate_tx(conn).map_err(|e| format!("Could not save the new transcript: {e}"))?;
    let id = Uuid::new_v4().to_string();
    let now = chrono::Utc::now().to_rfc3339();
    tx.execute(
        "INSERT INTO transcript_versions (id, meeting_id, label, source, provider, model, language, created_at, status, is_active)
         VALUES (?1, ?2, ?3, 'retranscribe', ?4, ?5, ?6, ?7, 'ready', 0)",
        params![id, new.meeting_id, new.label, new.provider, new.model, new.language, now],
    )
    .map_err(|e| format!("Could not save the new transcript: {e}"))?;
    for line in lines {
        tx.execute(
            "INSERT INTO transcript_segments (id, meeting_id, text, speaker, speaker_id, speaker_tag, timestamp_ms, is_final, confidence, created_at, version_id)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 1, ?8, ?9, ?10)",
            params![Uuid::new_v4().to_string(), new.meeting_id, line.text, line.speaker, line.speaker_id, line.speaker_tag, line.timestamp_ms, line.confidence, now, id],
        )
        .map_err(|e| format!("Could not save the new transcript: {e}"))?;
    }
    tx.commit().map_err(|e| format!("Could not save the new transcript: {e}"))?;
    Ok(id)
}

/// A line of a copied version that gets another speaker tag (and speaker id).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Retag {
    pub tag: String,
    pub speaker_id: Option<String>,
}

/// Saves a copy of `base_version_id` as a new version, all of its lines with their edits (the text the person
/// fixed, lines hidden, speakers the person set), except that the lines in `retag` get a new speaker tag.
/// `activate` makes the copy the version in use. Run it inside a transaction the caller owns (`conn` may be one):
/// the caller commits. Returns the new version's id.
pub fn add_copy(conn: &Connection, new: &NewVersion<'_>, base_version_id: &str, activate: bool, retag: &std::collections::HashMap<String, Retag>) -> Result<String, String> {
    if !present(conn) {
        return Err("This meeting file has no transcript versions yet.".to_string());
    }
    let failed = |e: rusqlite::Error| format!("Could not save the new transcript: {e}");
    let id = Uuid::new_v4().to_string();
    let now = chrono::Utc::now().to_rfc3339();
    if activate {
        conn.execute("UPDATE transcript_versions SET is_active = 0 WHERE meeting_id = ?1 AND is_active = 1", params![new.meeting_id]).map_err(failed)?;
    }
    conn.execute(
        "INSERT INTO transcript_versions (id, meeting_id, label, source, provider, model, language, created_at, status, is_active)
         VALUES (?1, ?2, ?3, 'retranscribe', ?4, ?5, ?6, ?7, 'ready', ?8)",
        params![id, new.meeting_id, new.label, new.provider, new.model, new.language, now, activate as i64],
    )
    .map_err(failed)?;
    // A database not upgraded to step 29 has no key to copy.
    let key_col = if keyed(conn) { "edited_speaker_key" } else { "NULL" };
    let mut stmt = conn
        .prepare(&format!(
            "SELECT id, text, speaker, speaker_id, speaker_tag, timestamp_ms, confidence, edited_text, edited_at, hidden, edited_speaker, {key_col}
             FROM transcript_segments WHERE meeting_id = ?1 AND version_id = ?2 AND is_final = 1 ORDER BY timestamp_ms, id"
        ))
        .map_err(failed)?;
    let has_key = keyed(conn);
    type Row = (String, String, String, Option<String>, Option<String>, i64, f64, Option<String>, Option<String>, i64, Option<String>, Option<String>);
    let rows: Vec<Row> = stmt
        .query_map(params![new.meeting_id, base_version_id], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?, r.get(6)?, r.get(7)?, r.get(8)?, r.get(9)?, r.get(10)?, r.get(11)?))
        })
        .and_then(|rows| rows.collect())
        .map_err(failed)?;
    for (old_id, text, speaker, speaker_id, tag, ts, confidence, edited_text, edited_at, hidden, edited_speaker, edited_speaker_key) in rows {
        let (speaker_id, tag) = match retag.get(&old_id) {
            Some(r) => (r.speaker_id.clone().or(speaker_id), Some(r.tag.clone())),
            None => (speaker_id, tag),
        };
        if has_key {
            conn.execute(
                "INSERT INTO transcript_segments (id, meeting_id, text, speaker, speaker_id, speaker_tag, timestamp_ms, is_final, confidence, created_at, version_id, edited_text, edited_at, hidden, edited_speaker, edited_speaker_key)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 1, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)",
                params![Uuid::new_v4().to_string(), new.meeting_id, text, speaker, speaker_id, tag, ts, confidence, now, id, edited_text, edited_at, hidden, edited_speaker, edited_speaker_key],
            )
        } else {
            conn.execute(
                "INSERT INTO transcript_segments (id, meeting_id, text, speaker, speaker_id, speaker_tag, timestamp_ms, is_final, confidence, created_at, version_id, edited_text, edited_at, hidden, edited_speaker)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 1, ?8, ?9, ?10, ?11, ?12, ?13, ?14)",
                params![Uuid::new_v4().to_string(), new.meeting_id, text, speaker, speaker_id, tag, ts, confidence, now, id, edited_text, edited_at, hidden, edited_speaker],
            )
        }
        .map_err(failed)?;
    }
    Ok(id)
}

/// Makes `version_id` the one the app reads. The old one is kept.
pub fn set_active(conn: &Connection, meeting_id: &str, version_id: &str) -> Result<(), UserError> {
    let found = get(conn, meeting_id, version_id).map_err(UserError::db_read)?.ok_or_else(|| UserError::new("transcript.versionNotInMeeting"))?;
    if found.status != "ready" {
        return Err(UserError::new("transcript.versionUnfinished"));
    }
    let tx = super::immediate_tx(conn).map_err(UserError::db_write)?;
    let before = active_id(&tx, meeting_id);
    // The unique index allows one active version: the old one goes first.
    tx.execute("UPDATE transcript_versions SET is_active = 0 WHERE meeting_id = ?1 AND is_active = 1", params![meeting_id]).map_err(UserError::db_write)?;
    tx.execute("UPDATE transcript_versions SET is_active = 1 WHERE meeting_id = ?1 AND id = ?2", params![meeting_id, version_id]).map_err(UserError::db_write)?;
    // Speakers found on this PC made rows for the version they made; going to or from it puts them back.
    crate::diarize::past::speakers_follow_version(&tx, meeting_id, before.as_deref(), version_id)?;
    tx.commit().map_err(UserError::db_write)
}

/// Deletes a version and its lines. The active one stays: switch first.
pub fn delete(conn: &Connection, meeting_id: &str, version_id: &str) -> Result<usize, UserError> {
    let found = get(conn, meeting_id, version_id).map_err(UserError::db_read)?.ok_or_else(|| UserError::new("transcript.versionGone"))?;
    if found.is_active {
        return Err(UserError::new("transcript.versionIsActive"));
    }
    let tx = super::immediate_tx(conn).map_err(UserError::db_write)?;
    let lines = tx.execute("DELETE FROM transcript_segments WHERE meeting_id = ?1 AND version_id = ?2", params![meeting_id, version_id]).map_err(UserError::db_write)?;
    tx.execute("DELETE FROM transcript_versions WHERE meeting_id = ?1 AND id = ?2", params![meeting_id, version_id]).map_err(UserError::db_write)?;
    tx.commit().map_err(UserError::db_write)?;
    Ok(lines)
}

/// Removes every version of a meeting that is being deleted (its lines go with the meeting).
pub fn delete_all_for_meeting(conn: &Connection, meeting_id: &str) -> rusqlite::Result<()> {
    if table_exists(conn, "transcript_versions") {
        conn.execute("DELETE FROM transcript_versions WHERE meeting_id = ?1", params![meeting_id])?;
    }
    Ok(())
}

/// A line of a version as the compare view reads it.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct VersionLine {
    pub id: String,
    pub speaker: String,
    pub speaker_id: Option<String>,
    pub speaker_tag: Option<String>,
    /// What the line reads as (edits applied).
    pub text: String,
    pub timestamp_ms: i64,
}

/// The lines of one version (not only the active one) as they read with their edits:
/// final, not hidden, not empty, in time order.
pub fn lines_of(conn: &Connection, meeting_id: &str, version_id: &str) -> rusqlite::Result<Vec<VersionLine>> {
    use super::transcript::{speaker_id_sql_for, speaker_sql_for, speaker_tag_sql_for};
    let mut stmt = conn.prepare(&format!(
        "SELECT ts.id, {speaker}, {sid}, {tag}, COALESCE(ts.edited_text, ts.text), ts.timestamp_ms
         FROM transcript_segments ts
         WHERE ts.meeting_id = ?1 AND ts.version_id = ?2 AND ts.is_final = 1 AND ts.hidden = 0 AND TRIM(COALESCE(ts.edited_text, ts.text)) != ''
         ORDER BY ts.timestamp_ms, ts.id",
        speaker = speaker_sql_for(conn, "ts"),
        sid = speaker_id_sql_for(conn, "ts"),
        tag = speaker_tag_sql_for(conn, "ts"),
    ))?;
    let rows = stmt.query_map(params![meeting_id, version_id], |r| {
        Ok(VersionLine { id: r.get(0)?, speaker: r.get(1)?, speaker_id: r.get(2)?, speaker_tag: r.get(3)?, text: r.get(4)?, timestamp_ms: r.get(5)? })
    })?;
    rows.collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::workspace_migrations::{run_steps, Step, STEPS};

    fn conn_with_steps_before_versions() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        crate::db::migrations::run(&conn).unwrap();
        let before: Vec<Step> = STEPS.iter().filter(|s| s.version < 23).map(|s| Step { version: s.version, name: s.name, run: s.run }).collect();
        run_steps(&conn, None, &before).unwrap();
        conn
    }

    fn meeting(conn: &Connection, id: &str, source: &str) {
        conn.execute("INSERT INTO meetings (id, title, start_time, end_time, source) VALUES (?1, 'T', '2026-01-01T10:00:00Z', '2026-01-01T11:00:00Z', ?2)", params![id, source]).unwrap();
    }

    fn line(conn: &Connection, id: &str, meeting_id: &str, text: &str, ts: i64) {
        conn.execute(
            "INSERT INTO transcript_segments (id, meeting_id, text, speaker, timestamp_ms, is_final, created_at) VALUES (?1, ?2, ?3, 'Them', ?4, 1, 't')",
            params![id, meeting_id, text, ts],
        )
        .unwrap();
    }

    fn all_steps(conn: &Connection) {
        run_steps(conn, None, STEPS).unwrap();
    }

    #[test]
    fn every_existing_meeting_gets_one_active_version_and_its_lines_join_it() {
        let conn = conn_with_steps_before_versions();
        meeting(&conn, "a", "live");
        meeting(&conn, "b", "import");
        meeting(&conn, "empty", "live");
        line(&conn, "s1", "a", "hello", 1);
        line(&conn, "s2", "b", "world", 2);
        all_steps(&conn);

        let rows: Vec<(String, String, String, i64)> = conn
            .prepare("SELECT meeting_id, label, source, is_active FROM transcript_versions ORDER BY meeting_id")
            .unwrap()
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))
            .unwrap()
            .collect::<Result<_, _>>()
            .unwrap();
        assert_eq!(
            rows,
            [
                ("a".into(), "Live".into(), "live".into(), 1),
                ("b".into(), "Imported".into(), "import".into(), 1),
                ("empty".into(), "Live".into(), "live".into(), 1),
            ]
        );
        for (seg, meeting_id) in [("s1", "a"), ("s2", "b")] {
            let v: String = conn.query_row("SELECT version_id FROM transcript_segments WHERE id = ?1", [seg], |r| r.get(0)).unwrap();
            assert_eq!(Some(v), active_id(&conn, meeting_id));
        }
    }

    #[test]
    fn the_step_can_run_again_without_adding_versions_or_moving_lines() {
        let conn = conn_with_steps_before_versions();
        meeting(&conn, "a", "live");
        line(&conn, "s1", "a", "hello", 1);
        all_steps(&conn);
        let first = active_id(&conn, "a").unwrap();
        migrate(&conn).unwrap();
        migrate(&conn).unwrap();
        let count: i64 = conn.query_row("SELECT COUNT(*) FROM transcript_versions", [], |r| r.get(0)).unwrap();
        assert_eq!(count, 1);
        assert_eq!(active_id(&conn, "a"), Some(first.clone()));
        let v: String = conn.query_row("SELECT version_id FROM transcript_segments WHERE id = 's1'", [], |r| r.get(0)).unwrap();
        assert_eq!(v, first);
    }

    #[test]
    fn summaries_that_exist_are_dated_so_only_later_edits_make_them_stale() {
        let conn = conn_with_steps_before_versions();
        meeting(&conn, "a", "live");
        conn.execute("UPDATE meetings SET summary = 'Notes' WHERE id = 'a'", []).unwrap();
        meeting(&conn, "b", "live");
        all_steps(&conn);
        let at = |id: &str| -> Option<String> { conn.query_row("SELECT summary_at FROM meetings WHERE id = ?1", [id], |r| r.get(0)).unwrap() };
        assert_eq!(at("a").as_deref(), Some("2026-01-01T11:00:00Z"));
        assert_eq!(at("b"), None);
    }

    #[test]
    fn a_meeting_can_have_only_one_active_version() {
        let conn = crate::workspace::test_support::memory_db();
        meeting(&conn, "a", "live");
        create_initial(&conn, "a", SOURCE_LIVE).unwrap();
        let second = add_retranscribed(&conn, &NewVersion { meeting_id: "a", label: "Whisper", provider: Some("whisper_cpp"), model: None, language: Some("en-US") }, &[]).unwrap();
        // The database itself refuses a second active version.
        let err = conn.execute("UPDATE transcript_versions SET is_active = 1 WHERE id = ?1", [&second]).unwrap_err();
        assert!(err.to_string().contains("UNIQUE"), "{err}");
        // A different meeting has its own.
        meeting(&conn, "b", "live");
        create_initial(&conn, "b", SOURCE_LIVE).unwrap();
        assert!(active_id(&conn, "b").is_some());
    }

    #[test]
    fn switching_moves_the_active_mark_and_never_loses_a_version() {
        let conn = crate::workspace::test_support::memory_db();
        meeting(&conn, "a", "live");
        let live = create_initial(&conn, "a", SOURCE_LIVE).unwrap().unwrap();
        let new = add_retranscribed(&conn, &NewVersion { meeting_id: "a", label: "Deepgram", provider: Some("deepgram"), model: Some("nova-3"), language: None }, &[]).unwrap();
        assert_eq!(active_id(&conn, "a"), Some(live.clone()));
        set_active(&conn, "a", &new).unwrap();
        assert_eq!(active_id(&conn, "a"), Some(new.clone()));
        let versions = list(&conn, "a").unwrap();
        assert_eq!(versions.len(), 2);
        assert_eq!(versions.iter().filter(|v| v.is_active).count(), 1);
        assert!(set_active(&conn, "a", "nope").is_err());
        assert!(set_active(&conn, "other", &live).is_err(), "a version of another meeting is not switchable here");
    }

    #[test]
    fn only_a_version_that_is_not_active_can_be_deleted_and_its_lines_go_with_it() {
        let conn = crate::workspace::test_support::memory_db();
        meeting(&conn, "a", "live");
        let live = create_initial(&conn, "a", SOURCE_LIVE).unwrap().unwrap();
        let lines = [NewLine { speaker: "Them".into(), speaker_id: Some("them".into()), speaker_tag: None, text: "again".into(), timestamp_ms: 5, confidence: 0.9 }];
        let new = add_retranscribed(&conn, &NewVersion { meeting_id: "a", label: "x", provider: None, model: None, language: None }, &lines).unwrap();
        assert!(delete(&conn, "a", &live).unwrap_err().is("transcript.versionIsActive"));
        assert_eq!(delete(&conn, "a", &new).unwrap(), 1);
        assert_eq!(list(&conn, "a").unwrap().len(), 1);
        let left: i64 = conn.query_row("SELECT COUNT(*) FROM transcript_segments WHERE version_id = ?1", [&new], |r| r.get(0)).unwrap();
        assert_eq!(left, 0);
    }

    #[test]
    fn a_new_version_starts_clean_whatever_the_live_one_had_edited() {
        let conn = crate::workspace::test_support::memory_db();
        meeting(&conn, "a", "live");
        let live = create_initial(&conn, "a", SOURCE_LIVE).unwrap().unwrap();
        conn.execute("INSERT INTO transcript_segments (id, meeting_id, text, speaker, timestamp_ms, is_final, created_at, version_id, edited_text) VALUES ('s', 'a', 'teh', 'Them', 1, 1, 't', ?1, 'the')", [&live]).unwrap();
        let lines = [NewLine { speaker: "Them".into(), speaker_id: None, speaker_tag: None, text: "teh".into(), timestamp_ms: 1, confidence: 0.9 }];
        let new = add_retranscribed(&conn, &NewVersion { meeting_id: "a", label: "x", provider: None, model: None, language: None }, &lines).unwrap();
        let versions = list(&conn, "a").unwrap();
        assert_eq!(versions.iter().find(|v| v.id == live).unwrap().edited_count, 1);
        assert_eq!(versions.iter().find(|v| v.id == new).unwrap().edited_count, 0);
        assert_eq!(lines_of(&conn, "a", &live).unwrap()[0].text, "the");
        assert_eq!(lines_of(&conn, "a", &new).unwrap()[0].text, "teh");
    }

    #[test]
    fn an_import_marks_its_first_version() {
        let conn = crate::workspace::test_support::memory_db();
        meeting(&conn, "a", "live");
        create_initial(&conn, "a", SOURCE_LIVE).unwrap();
        mark_imported(&conn, "a").unwrap();
        let v = &list(&conn, "a").unwrap()[0];
        assert_eq!((v.source.as_str(), v.label.as_str()), ("import", "Imported"));
    }

    #[test]
    fn a_database_already_on_step_28_gets_the_key_column_and_every_old_line_reads_as_before() {
        let conn = Connection::open_in_memory().unwrap();
        crate::db::migrations::run(&conn).unwrap();
        let upto_28: Vec<Step> = STEPS.iter().filter(|s| s.version <= 28).map(|s| Step { version: s.version, name: s.name, run: s.run }).collect();
        run_steps(&conn, None, &upto_28).unwrap();
        assert!(!column_exists(&conn, "transcript_segments", "edited_speaker_key"));
        assert!(present(&conn), "edits, hidden lines and versions are read without the column of step 29");
        assert!(!keyed(&conn), "only a line given to a person needs it");
        meeting(&conn, "a", "live");
        // the old database has its version (made by step 23 when the meeting was saved)
        conn.execute("INSERT INTO transcript_versions (id, meeting_id, label, source, created_at, status, is_active) VALUES ('v1', 'a', 'Live', 'live', 't', 'ready', 1)", []).unwrap();
        for (id, speaker_id, tag, text) in [("s1", "them", "S9", "hello"), ("s2", "them", "S1", "world")] {
            conn.execute(
                "INSERT INTO transcript_segments (id, meeting_id, text, speaker, speaker_id, speaker_tag, timestamp_ms, is_final, created_at, version_id, edited_text, edited_speaker)
                 SELECT ?1, 'a', ?2, 'Them', ?3, ?4, 1, 1, 't', v.id, CASE WHEN ?1 = 's2' THEN 'World' END, CASE WHEN ?1 = 's2' THEN 'Them' END FROM transcript_versions v WHERE v.meeting_id = 'a'",
                params![id, text, speaker_id, tag],
            )
            .unwrap();
        }
        let before: Vec<(String, Option<String>, Option<String>, String)> =
            conn.prepare("SELECT speaker, speaker_id, speaker_tag, COALESCE(edited_text, text) FROM transcript_segments ORDER BY id").unwrap().query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?))).unwrap().collect::<Result<_, _>>().unwrap();
        // the upgrade runs the one step that is left, twice over harmlessly
        run_steps(&conn, None, STEPS).unwrap();
        run_steps(&conn, None, STEPS).unwrap();
        assert!(column_exists(&conn, "transcript_segments", "edited_speaker_key"));
        assert!(present(&conn) && keyed(&conn));
        let after: Vec<(String, Option<String>, Option<String>, String)> =
            conn.prepare("SELECT speaker, speaker_id, speaker_tag, COALESCE(edited_text, text) FROM transcript_segments ORDER BY id").unwrap().query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?))).unwrap().collect::<Result<_, _>>().unwrap();
        assert_eq!(before, after, "nothing of an old row was touched");
        let keys: i64 = conn.query_row("SELECT COUNT(*) FROM transcript_segments WHERE edited_speaker_key IS NOT NULL", [], |r| r.get(0)).unwrap();
        assert_eq!(keys, 0);
        // an old row reads exactly as before: its own id and tag, and a side edited by hand still drops them
        let lines = crate::db::transcript::final_lines(&conn, "a").unwrap();
        assert_eq!((lines[0].speaker_id.as_deref(), lines[0].speaker_tag.as_deref()), (Some("them"), Some("S9")));
        assert_eq!((lines[1].speaker_id.as_deref(), lines[1].speaker_tag.as_deref(), lines[1].text.as_str()), (None, None, "World"));
    }
}
