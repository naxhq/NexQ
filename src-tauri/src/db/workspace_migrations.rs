//! Migrations for workspaces and everything built on them (v9 and later).
//!
//! The workspace steps (v9 to [`LAST_WORKSPACE_STEP`]) run in ONE transaction
//! after v8: a failure rolls them all back, records the error (shown to the
//! user) and the app keeps running as it did before, with workspaces
//! unavailable. The steps after them (title source, recording layout,
//! vocabulary, retention) don't need workspaces and workspaces don't need them:
//! each runs in a transaction of its own, and one that fails is named in the
//! error and logged but leaves workspaces available. Every step is idempotent
//! and the applied ones are listed in `schema_steps`, so a kill midway leaves
//! nothing half done and a step added later still runs.
//!
//! To add a step (v10 search, v11 chat, v12 notes), write its function in its
//! own file and add one line to [`STEPS`].

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, SystemTime};

use rusqlite::{params, Connection};

/// One migration: its version, a name for the log, and the function.
pub struct Step {
    pub version: i64,
    pub name: &'static str,
    pub run: fn(&Connection) -> rusqlite::Result<()>,
}

/// The steps in version order. Add a line here for each new step.
pub const STEPS: &[Step] = &[
    Step { version: 9, name: "workspaces", run: v9_workspaces },
    Step { version: 10, name: "search", run: crate::workspace_search::migrate::migrate_conn },
    Step { version: 11, name: "chat", run: crate::workspace_chat::migrate::migrate },
    Step { version: 12, name: "notes", run: crate::live_notes::migrate::migrate_notes_conn },
    Step { version: 13, name: "talking_points", run: v13_talking_points },
    Step { version: 14, name: "brief", run: v14_brief },
    Step { version: 15, name: "memory", run: v15_memory },
    Step { version: 16, name: "chat_provenance", run: crate::workspace_chat::migrate::migrate_provenance },
    Step { version: 17, name: "recap_state", run: crate::workspace_search::migrate::migrate_recap_state },
    Step { version: 18, name: "title_source", run: crate::meeting_title::migrate },
    Step { version: 19, name: "recording_layout", run: v19_recording_layout },
    Step { version: 20, name: "vocabulary", run: crate::vocabulary::migrate },
    Step { version: 21, name: "retention", run: crate::retention::migrate },
    Step { version: 22, name: "jobs", run: crate::jobs::store::migrate },
    Step { version: 23, name: "transcript_versions", run: crate::db::transcript_versions::migrate },
    Step { version: 24, name: "calendar_event", run: crate::calendar::apply::migrate },
    Step { version: 25, name: "ai_private", run: crate::ai_privacy::migrate },
    Step { version: 26, name: "one_summary", run: crate::workspace_search::migrate::migrate_one_summary },
    Step { version: 27, name: "speaker_memory", run: crate::diarize::memory::migrate },
    Step { version: 28, name: "speaker_review", run: crate::diarize::review::migrate },
    Step { version: 29, name: "line_speaker_key", run: crate::db::transcript_versions::migrate_speaker_key },
];

/// The last step that belongs to the workspace group (one transaction, and
/// workspaces are unavailable if it fails). Later steps stand alone.
pub const LAST_WORKSPACE_STEP: i64 = 17;

const STEP_ERROR_KEY: &str = "schema_step_error";
const BACKUP_NAME: &str = "nexq-before-workspaces.db";
/// `nexq-before-v<target>.db`: the copy made before every upgrade (see `backup_before_upgrade`).
const UPGRADE_BACKUP_PREFIX: &str = "nexq-before-v";
const BACKUP_KEEP: Duration = Duration::from_secs(14 * 24 * 3600);
const ERROR_KEY: &str = "workspace_migration_error";

static AVAILABLE: AtomicBool = AtomicBool::new(false);
static TABLES_STATE: std::sync::atomic::AtomicU8 = std::sync::atomic::AtomicU8::new(0);
static LAST_ERROR: Mutex<Option<String>> = Mutex::new(None);

/// Whether the workspace tables are in place in this run.
pub fn available() -> bool {
    AVAILABLE.load(Ordering::SeqCst)
}

/// Whether the workspaces table is known to be in the database.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TablesState {
    /// Not looked at yet, or the look failed: treated as "may exist".
    Unknown,
    /// The query worked and the table is not there: workspaces never ran.
    Absent,
    /// The table is there.
    Present,
}

impl TablesState {
    fn code(self) -> u8 {
        match self {
            TablesState::Unknown => 0,
            TablesState::Absent => 1,
            TablesState::Present => 2,
        }
    }

    fn from_code(code: u8) -> Self {
        match code {
            1 => TablesState::Absent,
            2 => TablesState::Present,
            _ => TablesState::Unknown,
        }
    }
}

/// The state recorded by the last migration run (Unknown until one ran).
pub fn tables_state() -> TablesState {
    TablesState::from_code(TABLES_STATE.load(Ordering::SeqCst))
}

/// Looks for the workspaces table. A failing query is Unknown, never Absent.
pub fn probe_tables(conn: &Connection) -> TablesState {
    classify(conn.query_row("SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'workspaces'", [], |r| r.get::<_, i64>(0)))
}

/// The state an answer to "how many workspaces tables?" means: only a
/// successful zero is Absent.
fn classify(answer: rusqlite::Result<i64>) -> TablesState {
    match answer {
        Ok(0) => TablesState::Absent,
        Ok(_) => TablesState::Present,
        Err(_) => TablesState::Unknown,
    }
}

/// Whether the workspaces table exists in `conn`.
pub fn tables_present(conn: &Connection) -> bool {
    probe_tables(conn) == TablesState::Present
}

/// Why the last migration failed, if it did.
pub fn last_error() -> Option<String> {
    LAST_ERROR.lock().ok().and_then(|e| e.clone())
}

/// Runs the pending steps of [`STEPS`] and records whether workspaces are
/// available in this run. `db_path` is where the pre-upgrade copy goes.
pub fn run(conn: &Connection, db_path: Option<&Path>) -> Result<(), String> {
    let outcome = run_steps_detailed(conn, db_path, STEPS);
    AVAILABLE.store(outcome.workspaces_ok(), Ordering::SeqCst);
    TABLES_STATE.store(probe_tables(conn).code(), Ordering::SeqCst);
    if let Ok(mut slot) = LAST_ERROR.lock() {
        // What the user sees is why workspaces are off; a later step failing
        // is only logged.
        *slot = outcome.workspace.as_ref().err().cloned();
    }
    outcome.into_result()
}

/// What a run of the steps did: the workspace group as a whole, and each later
/// step that failed.
#[derive(Debug)]
pub struct Outcome {
    /// `Err` when the workspace group rolled back.
    pub workspace: Result<(), String>,
    /// One message per later step that failed, each naming the step.
    pub later: Vec<String>,
}

impl Outcome {
    /// Whether workspaces can be used: only the workspace group decides.
    pub fn workspaces_ok(&self) -> bool {
        self.workspace.is_ok()
    }

    fn into_result(self) -> Result<(), String> {
        self.workspace?;
        if self.later.is_empty() {
            Ok(())
        } else {
            Err(self.later.join(" "))
        }
    }
}

/// Runs the pending `steps` (see the module notes); `Err` for any failure.
pub fn run_steps(conn: &Connection, db_path: Option<&Path>, steps: &[Step]) -> Result<(), String> {
    run_steps_detailed(conn, db_path, steps).into_result()
}

fn workspace_failure(message: String) -> Outcome {
    Outcome { workspace: Err(message), later: Vec::new() }
}

/// Runs the pending `steps`: the workspace group in one transaction, every
/// later step in its own.
pub fn run_steps_detailed(conn: &Connection, db_path: Option<&Path>, steps: &[Step]) -> Outcome {
    if let Err(e) = conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS schema_steps (
            version    INTEGER PRIMARY KEY NOT NULL,
            name       TEXT NOT NULL,
            applied_at INTEGER NOT NULL
        );",
    ) {
        return workspace_failure(format!("Couldn't prepare the upgrade: {e}"));
    }

    let applied = match applied_versions(conn) {
        Ok(applied) => applied,
        Err(e) => return workspace_failure(e),
    };
    let mut pending: Vec<&Step> = steps.iter().filter(|s| !applied.contains(&s.version)).collect();
    pending.sort_by_key(|s| s.version);
    if pending.is_empty() {
        super::transcript_versions::mark_if_present(conn);
        return Outcome { workspace: Ok(()), later: Vec::new() };
    }

    if let Some(path) = db_path {
        let workspaces_copy = pending.iter().any(|s| s.version == 9);
        if workspaces_copy {
            backup_before_workspaces(conn, path);
        }
        // Every upgrade that has something to run leaves one copy of the database as it was. The v9 copy
        // above is that copy when the upgrade starts below v9: one file, not two.
        if !(workspaces_copy && backup_path(path).exists()) {
            let target = pending.iter().map(|s| s.version).max().unwrap_or(0);
            backup_before_upgrade(conn, path, target);
        }
    }

    let (group, later): (Vec<&Step>, Vec<&Step>) = pending.into_iter().partition(|s| s.version <= LAST_WORKSPACE_STEP);

    let workspace = if group.is_empty() {
        Ok(())
    } else {
        match apply(conn, &group) {
            Ok(()) => {
                clear_error(conn);
                Ok(())
            }
            Err(e) => {
                let message = format!("The upgrade for workspaces didn't finish: {e}");
                record_error(conn, &message);
                Err(message)
            }
        }
    };

    let mut failures = Vec::new();
    for step in later {
        if let Err(e) = apply(conn, &[step]) {
            let message = format!("The upgrade step v{} ({}) didn't finish: {e}", step.version, step.name);
            log::error!("{message}");
            failures.push(message);
        }
    }
    if failures.is_empty() {
        let _ = conn.execute("DELETE FROM app_state WHERE key = ?1", params![STEP_ERROR_KEY]);
    } else {
        let _ = conn.execute(
            "INSERT OR REPLACE INTO app_state (key, value) VALUES (?1, ?2)",
            params![STEP_ERROR_KEY, failures.join(" ")],
        );
    }
    super::transcript_versions::mark_if_present(conn);
    Outcome { workspace, later: failures }
}

fn applied_versions(conn: &Connection) -> Result<Vec<i64>, String> {
    let mut stmt = conn
        .prepare("SELECT version FROM schema_steps")
        .map_err(|e| format!("Couldn't read the upgrade state: {e}"))?;
    let rows = stmt
        .query_map([], |row| row.get::<_, i64>(0))
        .map_err(|e| format!("Couldn't read the upgrade state: {e}"))?;
    rows.collect::<Result<Vec<_>, _>>().map_err(|e| format!("Couldn't read the upgrade state: {e}"))
}

/// The pending steps in one transaction; dropping it on error rolls back.
fn apply(conn: &Connection, pending: &[&Step]) -> Result<(), String> {
    let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;
    let mut top = 0;
    for step in pending {
        (step.run)(&tx).map_err(|e| format!("step v{} ({}): {e}", step.version, step.name))?;
        tx.execute(
            "INSERT INTO schema_steps (version, name, applied_at) VALUES (?1, ?2, ?3)",
            params![step.version, step.name, now_ms()],
        )
        .map_err(|e| e.to_string())?;
        top = top.max(step.version);
    }
    let marker = current_user_version(&tx).max(top);
    tx.execute_batch(&format!("PRAGMA user_version = {marker};")).map_err(|e| e.to_string())?;
    tx.commit().map_err(|e| e.to_string())
}

fn current_user_version(conn: &Connection) -> i64 {
    conn.query_row("PRAGMA user_version", [], |row| row.get(0)).unwrap_or(0)
}

fn record_error(conn: &Connection, message: &str) {
    let _ = conn.execute(
        "INSERT OR REPLACE INTO app_state (key, value) VALUES (?1, ?2)",
        params![ERROR_KEY, message],
    );
}

fn clear_error(conn: &Connection) {
    let _ = conn.execute("DELETE FROM app_state WHERE key = ?1", params![ERROR_KEY]);
}

/// The error a previous run recorded (it stays until a migration succeeds).
pub fn recorded_error(conn: &Connection) -> Option<String> {
    conn.query_row("SELECT value FROM app_state WHERE key = ?1", params![ERROR_KEY], |row| row.get(0)).ok()
}

pub fn now_ms() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

// ── Pre-upgrade copy ─────────────────────────────────────────────────────────

fn backup_path(db_path: &Path) -> PathBuf {
    db_path.with_file_name(BACKUP_NAME)
}

fn has_user_data(conn: &Connection) -> bool {
    conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM meetings) OR EXISTS(SELECT 1 FROM context_resources)",
        [],
        |row| row.get::<_, bool>(0),
    )
    .unwrap_or(false)
}

/// Copies the database beside itself once, before v9 first runs on a database
/// that holds something. It goes to a temporary name and is renamed when
/// complete. A failure is logged and the upgrade goes on: the changes only add.
fn backup_before_workspaces(conn: &Connection, db_path: &Path) {
    let target = backup_path(db_path);
    if target.exists() || !has_user_data(conn) {
        return;
    }
    let tmp = target.with_extension("db.tmp");
    let _ = std::fs::remove_file(&tmp);
    let copied = conn
        .execute("VACUUM INTO ?1", params![tmp.to_string_lossy()])
        .map_err(|e| e.to_string())
        .and_then(|_| std::fs::rename(&tmp, &target).map_err(|e| e.to_string()));
    match copied {
        Ok(()) => log::info!("Copied the database to {} before the upgrade", target.display()),
        Err(e) => {
            let _ = std::fs::remove_file(&tmp);
            log::warn!("Couldn't copy the database before the upgrade, going on: {e}");
        }
    }
}

/// `nexq-before-v<target>.db`: the copy made before an upgrade whose last step is `target`.
fn upgrade_backup_path(db_path: &Path, target: i64) -> PathBuf {
    db_path.with_file_name(format!("{UPGRADE_BACKUP_PREFIX}{target}.db"))
}

/// Copies the database beside itself before any pending step runs, once per target version, when it
/// holds something. Same way as [`backup_before_workspaces`]: a temporary name, renamed when complete; a
/// failure is logged and the upgrade goes on. The recovery screen lists these `nexq-before-*` copies.
fn backup_before_upgrade(conn: &Connection, db_path: &Path, target: i64) {
    let copy = upgrade_backup_path(db_path, target);
    if copy.exists() || !has_user_data(conn) {
        return;
    }
    let tmp = copy.with_extension("db.tmp");
    let _ = std::fs::remove_file(&tmp);
    let copied = conn
        .execute("VACUUM INTO ?1", params![tmp.to_string_lossy()])
        .map_err(|e| e.to_string())
        .and_then(|_| std::fs::rename(&tmp, &copy).map_err(|e| e.to_string()));
    match copied {
        Ok(()) => log::info!("Copied the database to {} before the upgrade to v{target}", copy.display()),
        Err(e) => {
            let _ = std::fs::remove_file(&tmp);
            log::warn!("Couldn't copy the database before the upgrade to v{target}, going on: {e}");
        }
    }
}

fn remove_if_old(path: &Path) {
    let Ok(modified) = std::fs::metadata(path).and_then(|m| m.modified()) else {
        return;
    };
    let age = SystemTime::now().duration_since(modified).unwrap_or_default();
    if age >= BACKUP_KEEP {
        match std::fs::remove_file(path) {
            Ok(()) => log::info!("Removed the pre-upgrade database copy {} (older than 14 days)", path.display()),
            Err(e) => log::warn!("Couldn't remove the old database copy {}: {e}", path.display()),
        }
    }
}

/// Deletes the pre-upgrade copies (`nexq-before-workspaces.db` and `nexq-before-v<N>.db`) 14 days
/// after they were made (they keep transcripts the user may have deleted since).
pub fn cleanup_old_backup(db_path: &Path) {
    let target = backup_path(db_path);
    let _ = std::fs::remove_file(target.with_extension("db.tmp"));
    remove_if_old(&target);
    let Some(dir) = db_path.parent() else { return };
    let Ok(entries) = std::fs::read_dir(dir) else { return };
    for entry in entries.filter_map(Result::ok) {
        let name = entry.file_name().to_string_lossy().to_string();
        let Some(rest) = name.strip_prefix(UPGRADE_BACKUP_PREFIX) else { continue };
        if let Some(version) = rest.strip_suffix(".db.tmp") {
            if version.chars().all(|c| c.is_ascii_digit()) && !version.is_empty() {
                let _ = std::fs::remove_file(entry.path());
            }
        } else if let Some(version) = rest.strip_suffix(".db") {
            if version.chars().all(|c| c.is_ascii_digit()) && !version.is_empty() {
                remove_if_old(&entry.path());
            }
        }
    }
}

// ── Steps ────────────────────────────────────────────────────────────────────

fn column_exists(conn: &Connection, table: &str, column: &str) -> rusqlite::Result<bool> {
    conn.query_row(
        "SELECT COUNT(*) FROM pragma_table_info(?1) WHERE name = ?2",
        params![table, column],
        |row| row.get::<_, i64>(0),
    )
    .map(|n| n > 0)
}

/// v9: workspaces, their items, the meeting's home and borrowed workspaces,
/// the cached text of documents. General is seeded once (marker) with every
/// document in the library.
fn v9_workspaces(conn: &Connection) -> rusqlite::Result<()> {
    conn.execute_batch(
        "
        CREATE TABLE IF NOT EXISTS workspaces (
            id               TEXT PRIMARY KEY NOT NULL,
            name             TEXT NOT NULL,
            icon             TEXT,
            color            TEXT,
            description      TEXT NOT NULL DEFAULT '',
            instructions     TEXT NOT NULL DEFAULT '',
            include_general  INTEGER NOT NULL DEFAULT 1,
            keep_separate    INTEGER NOT NULL DEFAULT 0,
            default_scenario TEXT,
            recaps_with_ai   INTEGER NOT NULL DEFAULT 0,
            suggest_memory   INTEGER NOT NULL DEFAULT 0,
            brief_default    INTEGER NOT NULL DEFAULT 0,
            is_default       INTEGER NOT NULL DEFAULT 0,
            pinned           INTEGER NOT NULL DEFAULT 0,
            archived         INTEGER NOT NULL DEFAULT 0,
            sort             INTEGER NOT NULL DEFAULT 0,
            created_at       INTEGER NOT NULL,
            updated_at       INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS workspace_items (
            workspace_id TEXT NOT NULL,
            kind         TEXT NOT NULL CHECK(kind IN ('document','folder','server')),
            ref_id       TEXT NOT NULL,
            label        TEXT,
            pinned       INTEGER NOT NULL DEFAULT 0,
            index_opt_in INTEGER NOT NULL DEFAULT 0,
            added_at     INTEGER NOT NULL,
            PRIMARY KEY (workspace_id, kind, ref_id)
        );
        CREATE INDEX IF NOT EXISTS idx_workspace_items_ref ON workspace_items(kind, ref_id);

        CREATE TABLE IF NOT EXISTS meeting_borrowed (
            meeting_id   TEXT NOT NULL,
            workspace_id TEXT NOT NULL,
            added_at     INTEGER NOT NULL,
            removed_at   INTEGER,
            PRIMARY KEY (meeting_id, workspace_id)
        );

        CREATE TABLE IF NOT EXISTS document_text (
            resource_id  TEXT PRIMARY KEY NOT NULL,
            text         TEXT NOT NULL DEFAULT '',
            token_count  INTEGER NOT NULL DEFAULT 0,
            status       TEXT NOT NULL DEFAULT 'ready',
            error        TEXT,
            extracted_at INTEGER NOT NULL
        );
        ",
    )?;

    if !column_exists(conn, "meetings", "workspace_id")? {
        conn.execute_batch("ALTER TABLE meetings ADD COLUMN workspace_id TEXT NOT NULL DEFAULT 'general'")?;
    }
    conn.execute_batch("CREATE INDEX IF NOT EXISTS idx_meetings_workspace ON meetings(workspace_id, start_time)")?;

    seed_general_once(conn)
}

/// General exists from the first run of v9 and never again gains items on its
/// own: a document added later and filed nowhere stays unfiled.
fn seed_general_once(conn: &Connection) -> rusqlite::Result<()> {
    let seeded: bool = conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM app_state WHERE key = 'workspaces_seeded')",
        [],
        |row| row.get(0),
    )?;
    if seeded {
        return Ok(());
    }
    let now = now_ms();
    conn.execute(
        "INSERT OR IGNORE INTO workspaces
            (id, name, description, instructions, include_general, keep_separate, is_default, sort, created_at, updated_at)
         VALUES ('general', 'General', '', '', 1, 0, 1, 0, ?1, ?1)",
        params![now],
    )?;
    conn.execute(
        "INSERT OR IGNORE INTO workspace_items (workspace_id, kind, ref_id, added_at)
         SELECT 'general', 'document', id, ?1 FROM context_resources",
        params![now],
    )?;
    conn.execute("INSERT OR REPLACE INTO app_state (key, value) VALUES ('workspaces_seeded', '1')", [])?;
    Ok(())
}

/// v13: talking points, "this meeting only" edits, and what was said per meeting.
fn v13_talking_points(conn: &Connection) -> rusqlite::Result<()> {
    conn.execute_batch(
        "
        CREATE TABLE IF NOT EXISTS talking_points (
            id           TEXT PRIMARY KEY NOT NULL,
            workspace_id TEXT NOT NULL,
            title        TEXT NOT NULL DEFAULT '',
            doc_json     TEXT NOT NULL DEFAULT '{}',
            markdown     TEXT NOT NULL DEFAULT '',
            plain_text   TEXT NOT NULL DEFAULT '',
            in_context   INTEGER NOT NULL DEFAULT 1,
            sort         INTEGER NOT NULL DEFAULT 0,
            created_at   INTEGER NOT NULL,
            updated_at   INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_talking_points_ws ON talking_points(workspace_id, sort);

        CREATE TABLE IF NOT EXISTS talking_point_edits (
            meeting_id TEXT NOT NULL,
            point_id   TEXT NOT NULL,
            doc_json   TEXT NOT NULL,
            PRIMARY KEY (meeting_id, point_id)
        );

        CREATE TABLE IF NOT EXISTS talking_point_progress (
            meeting_id TEXT NOT NULL,
            point_id   TEXT NOT NULL,
            said_json  TEXT NOT NULL DEFAULT '[]',
            PRIMARY KEY (meeting_id, point_id)
        );
        ",
    )
}

/// v14: the brief of a meeting.
fn v14_brief(conn: &Connection) -> rusqlite::Result<()> {
    conn.execute_batch(
        "
        CREATE TABLE IF NOT EXISTS meeting_briefs (
            meeting_id  TEXT PRIMARY KEY NOT NULL,
            sheet_json  TEXT NOT NULL DEFAULT '{}',
            status      TEXT NOT NULL DEFAULT 'idle',
            tokens_used INTEGER NOT NULL DEFAULT 0,
            cap         INTEGER NOT NULL DEFAULT 0,
            updated_at  INTEGER NOT NULL,
            fingerprint TEXT NOT NULL DEFAULT ''
        );
        ",
    )?;
    add_column_if_missing(conn, "meeting_briefs", "fingerprint", "TEXT NOT NULL DEFAULT ''")
}

/// v15: workspace memory.
fn v15_memory(conn: &Connection) -> rusqlite::Result<()> {
    conn.execute_batch(
        "
        CREATE TABLE IF NOT EXISTS workspace_memory (
            id             TEXT PRIMARY KEY NOT NULL,
            workspace_id   TEXT NOT NULL,
            kind           TEXT NOT NULL CHECK(kind IN ('person','decision','open_item','fact','preference')),
            title          TEXT NOT NULL DEFAULT '',
            text           TEXT NOT NULL DEFAULT '',
            source_meeting TEXT,
            source_ms      INTEGER,
            status         TEXT NOT NULL CHECK(status IN ('suggested','saved','dismissed')),
            created_at     INTEGER NOT NULL,
            updated_at     INTEGER NOT NULL,
            unsupported    INTEGER NOT NULL DEFAULT 0
        );
        CREATE INDEX IF NOT EXISTS idx_workspace_memory_ws ON workspace_memory(workspace_id, status);
        ",
    )?;
    add_column_if_missing(conn, "workspace_memory", "unsupported", "INTEGER NOT NULL DEFAULT 0")
}

/// v19: how a meeting's recording keeps the two sides: `mixed` (one mono track,
/// every recording made before the split) or `split` (You and Them on separate
/// channels). Existing rows are `mixed`.
fn v19_recording_layout(conn: &Connection) -> rusqlite::Result<()> {
    add_column_if_missing(conn, "meetings", "recording_layout", "TEXT NOT NULL DEFAULT 'mixed'")
}

/// Adds a column to a table made by an earlier build of an unreleased step.
pub(crate) fn add_column_if_missing(conn: &Connection, table: &str, column: &str, ddl: &str) -> rusqlite::Result<()> {
    let has: bool = conn
        .prepare(&format!("PRAGMA table_info({table})"))?
        .query_map([], |r| r.get::<_, String>(1))?
        .filter_map(Result::ok)
        .any(|c| c == column);
    if has {
        Ok(())
    } else {
        conn.execute_batch(&format!("ALTER TABLE {table} ADD COLUMN {column} {ddl}"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::migrations;

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("nexq-wsmig-{name}-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    /// A database as v8 left it, with a meeting and two documents in it.
    fn v8_database(dir: &Path) -> (Connection, PathBuf) {
        let path = dir.join("nexq.db");
        let conn = Connection::open(&path).unwrap();
        migrations::run(&conn).unwrap();
        conn.execute(
            "INSERT INTO meetings (id, title, start_time) VALUES ('m1', 'Old call', '2026-01-01T10:00:00Z')",
            [],
        )
        .unwrap();
        for id in ["d1", "d2"] {
            conn.execute(
                "INSERT INTO context_resources (id, name, file_type, file_path, loaded_at)
                 VALUES (?1, ?1, 'txt', 'x', 'now')",
                params![id],
            )
            .unwrap();
        }
        (conn, path)
    }

    fn count(conn: &Connection, sql: &str) -> i64 {
        conn.query_row(sql, [], |row| row.get(0)).unwrap()
    }

    fn table_exists(conn: &Connection, name: &str) -> bool {
        count(conn, &format!("SELECT COUNT(*) FROM sqlite_master WHERE name = '{name}'")) > 0
    }

    /// The version of the last step (what `user_version` reads once every step ran).
    fn newest_version() -> i64 {
        STEPS.iter().map(|s| s.version).max().unwrap()
    }

    #[test]
    fn step_26_drops_the_ai_cards_and_the_recap_tables_and_keeps_every_other_card() {
        let dir = temp_dir("v26");
        let (conn, path) = v8_database(&dir);
        run_steps(&conn, Some(&path), &steps_up_to(25)).unwrap();
        assert_eq!(count(&conn, "PRAGMA user_version"), 25);
        // before 3.4.0 the AI recap state lived in two tables
        for table in ["meeting_recap_failed", "meeting_recap_off"] {
            assert!(table_exists(&conn, table), "{table} missing before step 26");
        }
        for (id, origin) in [("m1", "ai"), ("m2", "summary"), ("m3", "extract")] {
            conn.execute("INSERT INTO meeting_cards (meeting_id, recap, origin) VALUES (?1, 'text', ?2)", rusqlite::params![id, origin]).unwrap();
        }
        run_steps(&conn, Some(&path), STEPS).unwrap();
        assert_eq!(count(&conn, "PRAGMA user_version"), newest_version());
        assert_eq!(count(&conn, "SELECT COUNT(*) FROM meeting_cards WHERE origin = 'ai'"), 0, "no AI card is left");
        assert_eq!(count(&conn, "SELECT COUNT(*) FROM meeting_cards WHERE meeting_id IN ('m2', 'm3')"), 2, "the summary and the extract cards stay");
        for table in ["meeting_recap_failed", "meeting_recap_off"] {
            assert!(!table_exists(&conn, table), "{table} should be gone");
        }
        // running the step again (a build that crashed midway) is harmless
        crate::workspace_search::migrate::migrate_one_summary(&conn).unwrap();
        assert_eq!(count(&conn, "SELECT COUNT(*) FROM meeting_cards"), 2);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn the_steps_count_up_from_one_without_gaps_or_repeats() {
        let versions: Vec<i64> = STEPS.iter().map(|s| s.version).collect();
        let expected: Vec<i64> = (1..=STEPS.len() as i64).map(|n| n + versions[0] - 1).collect();
        assert_eq!(versions, expected, "steps must be listed in order, each version once");
        assert_eq!(newest_version(), 29, "3.3.0 adds jobs (22) and transcript versions (23) after retention (21); 3.4.0 adds the calendar event (24), Keep out of AI (25) and the one summary cleanup (26); speaker memory adds people and voiceprints (27); the recognize review adds the voice records and the undo (28); a line given to another person of the meeting adds its key (29)");
        let names: std::collections::HashSet<&str> = STEPS.iter().map(|s| s.name).collect();
        assert_eq!(names.len(), STEPS.len(), "step names are unique");
    }

    #[test]
    fn a_database_upgraded_by_3_2_x_gets_the_jobs_and_transcript_versions_steps_and_keeps_its_meetings() {
        let dir = temp_dir("from-3-2");
        let (conn, path) = v8_database(&dir);
        // what 3.2.x ran: everything up to retention (21)
        let released: Vec<Step> = STEPS.iter().filter(|s| s.version <= 21).map(|s| Step { version: s.version, name: s.name, run: s.run }).collect();
        run_steps(&conn, Some(&path), &released).unwrap();
        assert_eq!(count(&conn, "PRAGMA user_version"), 21);
        assert!(!table_exists(&conn, "jobs") && !table_exists(&conn, "transcript_versions"));
        conn.execute(
            "INSERT INTO transcript_segments (id, meeting_id, text, speaker, timestamp_ms, is_final, confidence, created_at)
             VALUES ('s1', 'm1', 'hello', 'User', 0, 1, 1.0, 'x')",
            [],
        )
        .unwrap();

        let outcome = run_steps_detailed(&conn, Some(&path), STEPS);
        assert!(outcome.workspaces_ok() && outcome.later.is_empty(), "{:?}", outcome.later);
        assert_eq!(count(&conn, "PRAGMA user_version"), 29);
        assert!(table_exists(&conn, "jobs") && table_exists(&conn, "transcript_versions"));
        assert!(column_exists(&conn, "meetings", "calendar_event").unwrap(), "the calendar step (24) ran too");
        assert!(column_exists(&conn, "meetings", "ai_private").unwrap(), "so did Keep out of AI (25)");
        // every meeting has its first version, and its lines belong to it
        assert_eq!(count(&conn, "SELECT COUNT(*) FROM meetings WHERE id NOT IN (SELECT meeting_id FROM transcript_versions WHERE is_active = 1)"), 0);
        assert_eq!(count(&conn, "SELECT COUNT(*) FROM transcript_segments WHERE id = 's1' AND version_id IS NOT NULL"), 1);
        assert_eq!(count(&conn, "SELECT COUNT(*) FROM transcript_segments WHERE id = 's1' AND text = 'hello' AND edited_text IS NULL"), 1, "the text is untouched");
        assert!(column_exists(&conn, "meetings", "keep_forever").unwrap(), "retention's columns are still there");
        // a second run changes nothing
        let versions = count(&conn, "SELECT COUNT(*) FROM transcript_versions");
        run_steps(&conn, Some(&path), STEPS).unwrap();
        assert_eq!(count(&conn, "SELECT COUNT(*) FROM transcript_versions"), versions);
        assert_eq!(count(&conn, "SELECT COUNT(*) FROM schema_steps"), STEPS.len() as i64);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn retention_columns_start_unpinned_and_dated_from_the_start_time_and_the_step_is_idempotent() {
        let dir = temp_dir("retention");
        let (conn, path) = v8_database(&dir);
        let before: Vec<Step> = STEPS.iter().filter(|s| s.version < 21).map(|s| Step { version: s.version, name: s.name, run: s.run }).collect();
        run_steps(&conn, Some(&path), &before).unwrap();
        assert!(!column_exists(&conn, "meetings", "keep_forever").unwrap());

        run_steps(&conn, Some(&path), STEPS).unwrap();
        for column in ["keep_forever", "added_at", "transcript_removed_note", "recording_removed_note"] {
            assert!(column_exists(&conn, "meetings", column).unwrap(), "{column} missing");
        }
        let row = |id: &str| -> (i64, Option<String>, Option<String>) {
            conn.query_row("SELECT keep_forever, added_at, transcript_removed_note FROM meetings WHERE id = ?1", params![id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?))).unwrap()
        };
        assert_eq!(row("m1"), (0, Some("2026-01-01T10:00:00Z".to_string()), None), "an existing meeting is unpinned and as old as its start");

        // a pin and a date survive running the step again (a build that crashed midway)
        conn.execute("UPDATE meetings SET keep_forever = 1, added_at = '2026-06-01T00:00:00Z' WHERE id = 'm1'", []).unwrap();
        crate::retention::migrate(&conn).unwrap();
        run_steps(&conn, Some(&path), STEPS).unwrap();
        assert_eq!(row("m1"), (1, Some("2026-06-01T00:00:00Z".to_string()), None));
        // and a meeting added later without a date reads as added at its start
        conn.execute("INSERT INTO meetings (id, title, start_time) VALUES ('m2', 'New', '2026-02-01T10:00:00Z')", []).unwrap();
        assert_eq!(row("m2").0, 0);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn the_calendar_step_adds_an_empty_column_and_leaves_old_meetings_alone() {
        let dir = temp_dir("calendar");
        let (conn, path) = v8_database(&dir);
        let before: Vec<Step> = STEPS.iter().filter(|s| s.version < 24).map(|s| Step { version: s.version, name: s.name, run: s.run }).collect();
        run_steps(&conn, Some(&path), &before).unwrap();
        assert!(!column_exists(&conn, "meetings", "calendar_event").unwrap());
        // before the step the lookup finds nothing and nothing breaks
        assert!(crate::calendar::apply::read_event(&conn, "m1").is_none());

        run_steps(&conn, Some(&path), STEPS).unwrap();
        assert!(column_exists(&conn, "meetings", "calendar_event").unwrap());
        assert!(crate::calendar::apply::read_event(&conn, "m1").is_none(), "an existing meeting has no event");
        let (title, source): (String, String) = conn.query_row("SELECT title, title_source FROM meetings WHERE id = 'm1'", [], |r| Ok((r.get(0)?, r.get(1)?))).unwrap();
        assert_eq!((title.as_str(), source.as_str()), ("Old call", "user"), "title and its lock are untouched");
        // running it again (a build that crashed midway) keeps a stored event
        conn.execute("UPDATE meetings SET calendar_event = '{\"uid\":\"e\"}' WHERE id = 'm1'", []).unwrap();
        crate::calendar::apply::migrate(&conn).unwrap();
        run_steps(&conn, Some(&path), STEPS).unwrap();
        let kept: Option<String> = conn.query_row("SELECT calendar_event FROM meetings WHERE id = 'm1'", [], |r| r.get(0)).unwrap();
        assert!(kept.is_some());
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn recording_layout_defaults_old_meetings_to_mixed_and_is_idempotent() {
        let dir = temp_dir("layout");
        let (conn, path) = v8_database(&dir);
        let upto18: Vec<Step> = STEPS.iter().filter(|s| s.version <= 18).map(|s| Step { version: s.version, name: s.name, run: s.run }).collect();
        run_steps(&conn, Some(&path), &upto18).unwrap();
        assert!(!column_exists(&conn, "meetings", "recording_layout").unwrap());
        conn.execute("UPDATE meetings SET recording_path = 'old.ogg' WHERE id = 'm1'", []).unwrap();

        run_steps(&conn, Some(&path), STEPS).unwrap();
        assert!(column_exists(&conn, "meetings", "recording_layout").unwrap());
        let layout = |id: &str| -> String {
            conn.query_row("SELECT recording_layout FROM meetings WHERE id = ?1", params![id], |r| r.get(0)).unwrap()
        };
        assert_eq!(layout("m1"), "mixed", "a recording from before the split");
        conn.execute("INSERT INTO meetings (id, title, start_time) VALUES ('m2', 'New', '2026-02-01T10:00:00Z')", []).unwrap();
        assert_eq!(layout("m2"), "mixed", "new rows start mixed until the recording says otherwise");
        crate::db::meetings::set_recording_layout(&conn, "m2", crate::audio::recording_format::RecordingLayout::Split);
        assert_eq!(layout("m2"), "split");

        // Running the step again (as a build that crashed midway would) keeps the data.
        v19_recording_layout(&conn).unwrap();
        run_steps(&conn, Some(&path), STEPS).unwrap();
        assert_eq!((layout("m1").as_str(), layout("m2").as_str()), ("mixed", "split"));
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn upgrades_a_v8_database_and_keeps_everything() {
        let dir = temp_dir("up");
        let (conn, path) = v8_database(&dir);
        run_steps(&conn, Some(&path), STEPS).unwrap();

        for table in ["workspaces", "workspace_items", "meeting_borrowed", "talking_points", "meeting_briefs", "workspace_memory", "meeting_notes", "vocabulary_terms"] {
            assert!(table_exists(&conn, table), "{table} missing");
        }
        assert_eq!(count(&conn, "PRAGMA user_version"), newest_version());
        for table in ["meeting_recap_off", "meeting_recap_failed"] {
            assert!(!table_exists(&conn, table), "{table} is gone since the one summary step");
        }
        // General is the default and holds every existing document.
        assert_eq!(count(&conn, "SELECT COUNT(*) FROM workspaces WHERE id = 'general' AND is_default = 1"), 1);
        assert_eq!(count(&conn, "SELECT COUNT(*) FROM workspace_items WHERE workspace_id = 'general' AND kind = 'document'"), 2);
        // The old meeting is in General.
        let home: String = conn.query_row("SELECT workspace_id FROM meetings WHERE id = 'm1'", [], |r| r.get(0)).unwrap();
        assert_eq!(home, "general");
        assert_eq!(count(&conn, "SELECT COUNT(*) FROM meetings"), 1);
        assert_eq!(count(&conn, "SELECT COUNT(*) FROM context_resources"), 2);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn running_twice_changes_nothing_and_never_reseeds() {
        let dir = temp_dir("twice");
        let (conn, path) = v8_database(&dir);
        run_steps(&conn, Some(&path), STEPS).unwrap();
        // The user takes a document out of General and adds an unfiled one.
        conn.execute("DELETE FROM workspace_items WHERE ref_id = 'd2'", []).unwrap();
        conn.execute(
            "INSERT INTO context_resources (id, name, file_type, file_path, loaded_at) VALUES ('d3', 'd3', 'txt', 'x', 'now')",
            [],
        )
        .unwrap();
        run_steps(&conn, Some(&path), STEPS).unwrap();
        assert_eq!(count(&conn, "SELECT COUNT(*) FROM workspace_items"), 1);
        assert_eq!(count(&conn, "SELECT COUNT(*) FROM workspaces"), 1);
        assert_eq!(count(&conn, "SELECT COUNT(*) FROM schema_steps"), STEPS.len() as i64);
        // Even with the steps forgotten, running them again is harmless and does not reseed.
        conn.execute("DELETE FROM schema_steps", []).unwrap();
        run_steps(&conn, Some(&path), STEPS).unwrap();
        assert_eq!(count(&conn, "SELECT COUNT(*) FROM workspace_items"), 1);
        assert_eq!(count(&conn, "SELECT COUNT(*) FROM workspaces"), 1);
        let _ = std::fs::remove_dir_all(dir);
    }

    fn failing_step(_: &Connection) -> rusqlite::Result<()> {
        Err(rusqlite::Error::InvalidQuery)
    }

    #[test]
    fn a_failure_rolls_everything_back_and_records_the_error() {
        let dir = temp_dir("fail");
        let (conn, path) = v8_database(&dir);
        let broken = [
            Step { version: 9, name: "workspaces", run: v9_workspaces },
            Step { version: 13, name: "talking_points", run: v13_talking_points },
            Step { version: 16, name: "broken", run: failing_step },
        ];
        let err = run_steps(&conn, Some(&path), &broken).unwrap_err();
        assert!(err.contains("v16"), "{err}");
        assert!(!table_exists(&conn, "workspaces"));
        assert!(!table_exists(&conn, "talking_points"));
        assert!(!column_exists(&conn, "meetings", "workspace_id").unwrap());
        assert_eq!(count(&conn, "SELECT COUNT(*) FROM schema_steps"), 0);
        assert_eq!(count(&conn, "PRAGMA user_version"), 0);
        assert!(recorded_error(&conn).unwrap().contains("didn't finish"));
        // The old data is untouched.
        assert_eq!(count(&conn, "SELECT COUNT(*) FROM meetings"), 1);
        // A later run with the good steps works and clears the error.
        run_steps(&conn, Some(&path), STEPS).unwrap();
        assert!(table_exists(&conn, "workspaces"));
        assert!(recorded_error(&conn).is_none());
        let _ = std::fs::remove_dir_all(dir);
    }

    fn with_step_failing(version: i64) -> Vec<Step> {
        STEPS
            .iter()
            .map(|s| if s.version == version { Step { version, name: s.name, run: failing_step } } else { Step { version: s.version, name: s.name, run: s.run } })
            .collect()
    }

    #[test]
    fn a_failing_later_step_is_named_and_leaves_workspaces_available() {
        let dir = temp_dir("later-fail");
        let (conn, path) = v8_database(&dir);
        let steps = with_step_failing(19);
        let outcome = run_steps_detailed(&conn, Some(&path), &steps);
        assert!(outcome.workspaces_ok(), "{:?}", outcome.workspace);
        assert_eq!(outcome.later.len(), 1);
        assert!(outcome.later[0].contains("v19") && outcome.later[0].contains("recording_layout"), "{:?}", outcome.later);
        assert!(tables_present(&conn));
        assert!(column_exists(&conn, "meetings", "workspace_id").unwrap());
        // the steps around it were applied; only the failed one is pending
        assert_eq!(count(&conn, "SELECT COUNT(*) FROM schema_steps WHERE version = 19"), 0);
        assert_eq!(count(&conn, "SELECT COUNT(*) FROM schema_steps WHERE version IN (17, 18, 20, 21)"), 4);
        assert!(recorded_error(&conn).is_none(), "the workspace error is not set");
        assert!(run_steps(&conn, Some(&path), &steps).unwrap_err().contains("v19"));
        // fixed by the real step on the next start
        run_steps(&conn, Some(&path), STEPS).unwrap();
        assert!(column_exists(&conn, "meetings", "recording_layout").unwrap());
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn a_failing_workspace_step_still_turns_workspaces_off_and_later_steps_still_run() {
        let dir = temp_dir("ws-fail");
        let (conn, path) = v8_database(&dir);
        let steps = with_step_failing(15);
        let outcome = run_steps_detailed(&conn, Some(&path), &steps);
        assert!(!outcome.workspaces_ok());
        assert!(outcome.workspace.as_ref().unwrap_err().contains("v15"));
        assert!(!table_exists(&conn, "workspaces"), "the group rolled back");
        assert!(outcome.later.is_empty());
        assert!(column_exists(&conn, "meetings", "recording_layout").unwrap(), "the independent steps ran");
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn the_copy_is_made_once_without_a_leftover_temp_file() {
        let dir = temp_dir("copy");
        let (conn, path) = v8_database(&dir);
        run_steps(&conn, Some(&path), STEPS).unwrap();
        let backup = backup_path(&path);
        assert!(backup.exists());
        assert!(!backup.with_extension("db.tmp").exists());
        // The copy holds the data as it was before the upgrade.
        let copy = Connection::open(&backup).unwrap();
        assert_eq!(count(&copy, "SELECT COUNT(*) FROM meetings"), 1);
        assert!(!table_exists(&copy, "workspaces"));
        drop(copy);
        // A second pending v9 does not overwrite it.
        let stamp = std::fs::metadata(&backup).unwrap().modified().unwrap();
        conn.execute("DELETE FROM schema_steps", []).unwrap();
        run_steps(&conn, Some(&path), STEPS).unwrap();
        assert_eq!(std::fs::metadata(&backup).unwrap().modified().unwrap(), stamp);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn the_tables_are_found_after_v9_even_if_a_later_step_fails() {
        let dir = temp_dir("present");
        let (conn, path) = v8_database(&dir);
        assert!(!tables_present(&conn), "before v9 there are none");
        run_steps(&conn, Some(&path), STEPS).unwrap();
        assert!(tables_present(&conn));
        // A step added later fails: the earlier ones stay, and the tables are still there.
        let steps: Vec<Step> = STEPS
            .iter()
            .map(|s| Step { version: s.version, name: s.name, run: s.run })
            .chain([Step { version: 40, name: "broken", run: failing_step }])
            .collect();
        assert!(run_steps(&conn, Some(&path), &steps).is_err());
        assert!(tables_present(&conn));
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn a_failing_look_is_unknown_never_absent() {
        let dir = temp_dir("probe");
        let (conn, _) = v8_database(&dir);
        assert_eq!(probe_tables(&conn), TablesState::Absent, "the query worked and there is no table");
        run_steps(&conn, None, STEPS).unwrap();
        assert_eq!(probe_tables(&conn), TablesState::Present);
        // A look that failed is Unknown, never Absent.
        assert_eq!(classify(Err(rusqlite::Error::InvalidQuery)), TablesState::Unknown);
        assert_eq!(classify(Ok(0)), TablesState::Absent);
        assert_eq!(classify(Ok(1)), TablesState::Present);
        assert_eq!(TablesState::from_code(TablesState::Unknown.code()), TablesState::Unknown);
        assert_eq!(TablesState::from_code(TablesState::Absent.code()), TablesState::Absent);
        assert_eq!(TablesState::from_code(TablesState::Present.code()), TablesState::Present);
        let _ = std::fs::remove_dir_all(dir);
    }

    /// How long a start takes on the database side: the upgrade of a database with
    /// 60 meetings (the copy included), then a start on the upgraded one.
    #[test]
    fn starting_with_sixty_meetings_is_fast_on_the_first_upgrade_and_after() {
        let dir = temp_dir("timing");
        let path = dir.join("nexq.db");
        {
            let conn = Connection::open(&path).unwrap();
            migrations::run(&conn).unwrap();
            let tx = conn.unchecked_transaction().unwrap();
            for m in 0..60 {
                tx.execute(
                    "INSERT INTO meetings (id, title, start_time, transcript, summary) VALUES (?1, ?2, '2026-01-01T10:00:00Z', '[]', 'a summary')",
                    params![format!("m{m}"), format!("Meeting {m}")],
                )
                .unwrap();
                for i in 0..400 {
                    tx.execute(
                        "INSERT INTO transcript_segments (id, meeting_id, text, speaker, timestamp_ms, is_final, created_at)
                         VALUES (?1, ?2, 'we talked about the quarterly budget and the hiring plan for next year', 'Them', ?3, 1, 'x')",
                        params![format!("s{m}-{i}"), format!("m{m}"), i * 1000],
                    )
                    .unwrap();
                }
            }
            for d in 0..10 {
                tx.execute("INSERT INTO context_resources (id, name, file_type, file_path, loaded_at) VALUES (?1, ?1, 'txt', 'x', 'now')", params![format!("d{d}")]).unwrap();
            }
            tx.commit().unwrap();
        }
        // The first start after the upgrade: open, v1 to v8, the copy, v9 to v15.
        let first = std::time::Instant::now();
        let conn = Connection::open(&path).unwrap();
        migrations::run(&conn).unwrap();
        cleanup_old_backup(&path);
        run_steps(&conn, Some(&path), STEPS).unwrap();
        let upgrade = first.elapsed();
        assert!(backup_path(&path).exists());
        drop(conn);
        // The next start: nothing pending.
        let second = std::time::Instant::now();
        let conn = Connection::open(&path).unwrap();
        migrations::run(&conn).unwrap();
        cleanup_old_backup(&path);
        run_steps(&conn, Some(&path), STEPS).unwrap();
        let again = second.elapsed();
        let (meetings, segments): (i64, i64) =
            (count(&conn, "SELECT COUNT(*) FROM meetings"), count(&conn, "SELECT COUNT(*) FROM transcript_segments"));
        println!("startup timing: upgrade of {meetings} meetings / {segments} segments {upgrade:?}, next start {again:?}");
        assert_eq!((meetings, segments), (60, 24_000));
        assert!(upgrade < Duration::from_secs(10), "the upgrade took {upgrade:?}");
        assert!(again < Duration::from_secs(2), "the next start took {again:?}");
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn a_fresh_database_makes_no_copy() {
        let dir = temp_dir("fresh");
        let path = dir.join("nexq.db");
        let conn = Connection::open(&path).unwrap();
        migrations::run(&conn).unwrap();
        run_steps(&conn, Some(&path), STEPS).unwrap();
        assert!(!backup_path(&path).exists());
        assert_eq!(count(&conn, "SELECT COUNT(*) FROM workspaces"), 1);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn a_failed_copy_logs_and_the_upgrade_goes_on() {
        let dir = temp_dir("nocopy");
        let (conn, _) = v8_database(&dir);
        let missing_dir = dir.join("gone").join("nexq.db");
        run_steps(&conn, Some(&missing_dir), STEPS).unwrap();
        assert!(table_exists(&conn, "workspaces"));
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn the_copy_is_removed_after_14_days_only() {
        let dir = temp_dir("old");
        let path = dir.join("nexq.db");
        let backup = backup_path(&path);
        std::fs::write(&backup, b"x").unwrap();
        cleanup_old_backup(&path);
        assert!(backup.exists());
        let old = SystemTime::now() - Duration::from_secs(15 * 24 * 3600);
        std::fs::File::options().write(true).open(&backup).unwrap().set_modified(old).unwrap();
        cleanup_old_backup(&path);
        assert!(!backup.exists());
        let _ = std::fs::remove_dir_all(dir);
    }

    fn steps_up_to(last: i64) -> Vec<Step> {
        STEPS.iter().filter(|s| s.version <= last).map(|s| Step { version: s.version, name: s.name, run: s.run }).collect()
    }

    #[test]
    fn any_pending_step_copies_the_database_first_as_nexq_before_v_target() {
        let dir = temp_dir("upgrade-copy");
        let (conn, path) = v8_database(&dir);
        // a database already on step 28 (3.9.x): only the line speaker key (29) is pending
        run_steps(&conn, Some(&path), &steps_up_to(28)).unwrap();
        let _ = std::fs::remove_file(backup_path(&path));
        let target = STEPS.iter().map(|s| s.version).max().unwrap();
        assert_eq!(target, 29);
        let copy = upgrade_backup_path(&path, target);
        assert!(!copy.exists(), "nothing was pending, so nothing was copied");
        run_steps(&conn, Some(&path), STEPS).unwrap();
        assert!(copy.exists());
        assert_eq!(copy.file_name().unwrap().to_string_lossy(), "nexq-before-v29.db");
        assert!(!copy.with_extension("db.tmp").exists());
        // the copy is the database as it was: the meeting is there, the line speaker key is not
        let before = Connection::open(&copy).unwrap();
        assert_eq!(count(&before, "SELECT COUNT(*) FROM meetings"), 1);
        assert_eq!(count(&before, "SELECT COUNT(*) FROM schema_steps WHERE version = 29"), 0);
        assert_eq!(count(&before, "SELECT COUNT(*) FROM schema_steps WHERE version = 28"), 1);
        drop(before);
        // the recovery screen offers it
        assert!(crate::db::health::list_backups(&dir).iter().any(|b| b.name == "nexq-before-v29.db"));
        // a start with nothing pending leaves the copy alone and makes no other
        let stamp = std::fs::metadata(&copy).unwrap().modified().unwrap();
        run_steps(&conn, Some(&path), STEPS).unwrap();
        assert_eq!(std::fs::metadata(&copy).unwrap().modified().unwrap(), stamp);
        let _ = std::fs::remove_dir_all(dir);
    }

    /// Every table's rows as text, without `schema_steps` and the privacy column step 25 adds.
    fn dump_without_new(conn: &Connection) -> Vec<(String, Vec<String>)> {
        use rusqlite::types::ValueRef;
        let names: Vec<String> = conn
            .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name != 'schema_steps' ORDER BY name")
            .unwrap()
            .query_map([], |r| r.get::<_, String>(0))
            .unwrap()
            .map(Result::unwrap)
            .collect();
        names
            .into_iter()
            .map(|t| {
                let cols: Vec<String> = conn
                    .prepare(&format!("SELECT name FROM pragma_table_info('{t}') ORDER BY cid"))
                    .unwrap()
                    .query_map([], |r| r.get::<_, String>(0))
                    .unwrap()
                    .map(Result::unwrap)
                    .filter(|c| !(t == "meetings" && c == "ai_private"))
                    .collect();
                let list = cols.iter().map(|c| format!("\"{c}\"")).collect::<Vec<_>>().join(", ");
                let mut stmt = conn.prepare(&format!("SELECT {list} FROM \"{t}\"")).unwrap();
                let n = cols.len();
                let mut rows: Vec<String> = stmt
                    .query_map([], |row| {
                        let mut line = String::new();
                        for i in 0..n {
                            match row.get_ref(i).unwrap() {
                                ValueRef::Null => line.push_str("\u{0}null|"),
                                ValueRef::Integer(v) => line.push_str(&format!("{v}|")),
                                ValueRef::Real(v) => line.push_str(&format!("{v}|")),
                                ValueRef::Text(t) => line.push_str(&format!("{}|", String::from_utf8_lossy(t))),
                                ValueRef::Blob(b) => line.push_str(&format!("{b:?}|")),
                            }
                        }
                        Ok(line)
                    })
                    .unwrap()
                    .map(Result::unwrap)
                    .collect();
                rows.sort();
                (t, rows)
            })
            .collect()
    }

    #[test]
    fn step_25_changes_nothing_but_its_column_and_its_record_and_leaves_every_meeting_not_private() {
        let dir = temp_dir("v25-whole");
        let (conn, path) = v8_database(&dir);
        run_steps(&conn, Some(&path), &steps_up_to(24)).unwrap();
        let before = dump_without_new(&conn);
        assert!(!column_exists(&conn, "meetings", "ai_private").unwrap());
        run_steps(&conn, Some(&path), &steps_up_to(25)).unwrap();
        assert!(column_exists(&conn, "meetings", "ai_private").unwrap());
        assert_eq!(count(&conn, "SELECT COUNT(*) FROM schema_steps WHERE version = 25"), 1);
        assert_eq!(count(&conn, "SELECT COUNT(*) FROM meetings WHERE ai_private != 0"), 0, "no existing meeting is private");
        assert_eq!(dump_without_new(&conn), before, "a table or a value changed in the 24 to 25 upgrade");
        // running the step again (a build that crashed midway) keeps a switch the user set
        conn.execute("UPDATE meetings SET ai_private = 1 WHERE id = 'm1'", []).unwrap();
        crate::ai_privacy::migrate(&conn).unwrap();
        run_steps(&conn, Some(&path), &steps_up_to(25)).unwrap();
        assert!(crate::ai_privacy::is_private(&conn, "m1"));
        let mut stmt = conn.prepare("PRAGMA foreign_key_check").unwrap();
        assert_eq!(stmt.query_map([], |_| Ok(())).unwrap().count(), 0, "foreign key violations");
        drop(stmt);
        assert_eq!(conn.query_row("PRAGMA integrity_check", [], |r| r.get::<_, String>(0)).unwrap(), "ok");
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn an_upgrade_from_before_v9_leaves_one_copy_not_two() {
        let dir = temp_dir("upgrade-one");
        let (conn, path) = v8_database(&dir);
        run_steps(&conn, Some(&path), STEPS).unwrap();
        assert!(backup_path(&path).exists());
        assert!(!upgrade_backup_path(&path, 29).exists());
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn an_empty_database_or_a_missing_folder_makes_no_upgrade_copy_and_the_upgrade_goes_on() {
        let dir = temp_dir("upgrade-none");
        let path = dir.join("nexq.db");
        let conn = Connection::open(&path).unwrap();
        migrations::run(&conn).unwrap();
        run_steps(&conn, Some(&path), &steps_up_to(25)).unwrap();
        run_steps(&conn, Some(&path), STEPS).unwrap();
        assert!(!upgrade_backup_path(&path, 29).exists(), "nothing in it worth a copy");
        let (conn2, _) = v8_database(&temp_dir("upgrade-gone"));
        run_steps(&conn2, Some(&dir.join("gone").join("nexq.db")), &steps_up_to(25)).unwrap();
        run_steps(&conn2, Some(&dir.join("gone").join("nexq.db")), STEPS).unwrap();
        assert!(table_exists(&conn2, "workspaces"));
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn the_upgrade_copies_go_after_14_days_and_nothing_else_does() {
        let dir = temp_dir("upgrade-old");
        let path = dir.join("nexq.db");
        std::fs::write(&path, b"db").unwrap();
        let (recent, old, tmp, other) = (
            upgrade_backup_path(&path, 24),
            upgrade_backup_path(&path, 25),
            dir.join("nexq-before-v27.db.tmp"),
            dir.join("nexq-before-vx.db"),
        );
        for f in [&recent, &old, &tmp, &other] {
            std::fs::write(f, b"x").unwrap();
        }
        let past = SystemTime::now() - Duration::from_secs(15 * 24 * 3600);
        for f in [&old, &other] {
            std::fs::File::options().write(true).open(f).unwrap().set_modified(past).unwrap();
        }
        cleanup_old_backup(&path);
        assert!(recent.exists());
        assert!(!old.exists());
        assert!(!tmp.exists(), "a leftover temporary copy goes at once");
        assert!(other.exists(), "only the copies this module makes");
        assert!(path.exists());
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn a_step_added_later_runs_alone() {
        let dir = temp_dir("later");
        let (conn, path) = v8_database(&dir);
        run_steps(&conn, Some(&path), STEPS).unwrap();
        fn v10(conn: &Connection) -> rusqlite::Result<()> {
            conn.execute_batch("CREATE TABLE IF NOT EXISTS later_thing (id TEXT)")
        }
        let mut with_v10: Vec<Step> = STEPS.iter().map(|s| Step { version: s.version, name: s.name, run: s.run }).collect();
        let later = newest_version() + 1;
        with_v10.push(Step { version: later, name: "later", run: v10 });
        run_steps(&conn, Some(&path), &with_v10).unwrap();
        assert!(table_exists(&conn, "later_thing"));
        assert_eq!(count(&conn, "PRAGMA user_version"), later);
        let _ = std::fs::remove_dir_all(dir);
    }
}
