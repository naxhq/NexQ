//! The `jobs` table, the states of a job and the choice of what runs next.
//!
//! ```text
//! queued --> running --> done
//!   |  ^        |  |---> failed -----> (retry) queued
//!   |  '--------'  |---> interrupted -> (retry) queued     (the app closed)
//!   |   yield      '---> cancelled
//!   '------------------> cancelled
//! ```
//!
//! `running` goes back to `queued` ("yield") when a local-model job has to
//! make way for a live meeting.

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};

use crate::db::workspace_migrations::add_column_if_missing;

/// What a job does. Add a kind here and a handler in [`super::runner`].
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum JobKind {
    /// Add a meeting from an audio or video file.
    Import,
    /// Transcribe a saved meeting's recording again (a later feature).
    Retranscribe,
    /// Tell the speakers of a saved meeting apart from its recording ("Find speakers").
    Speakers,
}

impl JobKind {
    pub fn as_str(self) -> &'static str {
        match self {
            JobKind::Import => "import",
            JobKind::Retranscribe => "retranscribe",
            JobKind::Speakers => "speakers",
        }
    }

    pub fn from_db(value: &str) -> Option<Self> {
        match value {
            "import" => Some(JobKind::Import),
            "retranscribe" => Some(JobKind::Retranscribe),
            "speakers" => Some(JobKind::Speakers),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum JobStatus {
    Queued,
    Running,
    Done,
    Failed,
    /// The app closed while it ran. Retry starts it again.
    Interrupted,
    Cancelled,
}

impl JobStatus {
    pub fn as_str(self) -> &'static str {
        match self {
            JobStatus::Queued => "queued",
            JobStatus::Running => "running",
            JobStatus::Done => "done",
            JobStatus::Failed => "failed",
            JobStatus::Interrupted => "interrupted",
            JobStatus::Cancelled => "cancelled",
        }
    }

    pub fn from_db(value: &str) -> Option<Self> {
        Some(match value {
            "queued" => JobStatus::Queued,
            "running" => JobStatus::Running,
            "done" => JobStatus::Done,
            "failed" => JobStatus::Failed,
            "interrupted" => JobStatus::Interrupted,
            "cancelled" => JobStatus::Cancelled,
            _ => return None,
        })
    }

    /// The state graph in the module's header.
    pub fn can_become(self, next: JobStatus) -> bool {
        use JobStatus::*;
        matches!(
            (self, next),
            (Queued, Running)
                | (Queued, Cancelled)
                | (Running, Done)
                | (Running, Failed)
                | (Running, Interrupted)
                | (Running, Cancelled)
                | (Running, Queued)
                | (Failed, Queued)
                | (Interrupted, Queued)
        )
    }
}

/// One row of the `jobs` table.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Job {
    pub id: String,
    pub kind: JobKind,
    /// The meeting the job made or works on (an import has none until it is done).
    pub meeting_id: Option<String>,
    pub status: JobStatus,
    /// 0.0 to 1.0.
    pub progress: f64,
    /// The speech-to-text provider, by its id (`deepgram`, `whisper_cpp`...).
    pub provider: Option<String>,
    pub error: Option<String>,
    pub created_at: String,
    pub updated_at: String,
    /// What the kind needs to run (an import: the file, title, date, workspace, language, model).
    pub params: serde_json::Value,
}

/// Providers that run on this PC. Their jobs wait while a meeting is live.
pub fn is_local_provider(provider: Option<&str>) -> bool {
    matches!(provider, Some("whisper_cpp" | "sherpa_onnx" | "ort_streaming" | "parakeet_tdt" | crate::diarize::past::PROVIDER))
}

/// Engines that run on this PC while a meeting is live: the providers of jobs, and GigaAM, which only works
/// live (a job can not use it: it is not an import or retranscribe provider, see `import::providers`). The
/// speaker labeler asks this to know a live engine shares the PC with it.
pub fn is_local_live_engine(provider: Option<&str>) -> bool {
    // The speaker model of "Find speakers" is a job's, not a live speech engine.
    (is_local_provider(provider) && provider != Some(crate::diarize::past::PROVIDER)) || provider == Some("gigaam")
}

fn now() -> String {
    chrono::Utc::now().to_rfc3339()
}

/// Migration step 22: the queue, and where a meeting came from.
pub fn migrate(conn: &Connection) -> rusqlite::Result<()> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS jobs (
            id          TEXT PRIMARY KEY,
            kind        TEXT NOT NULL,
            meeting_id  TEXT,
            status      TEXT NOT NULL,
            progress    REAL NOT NULL DEFAULT 0,
            provider    TEXT,
            error       TEXT,
            created_at  TEXT NOT NULL,
            updated_at  TEXT NOT NULL,
            params      TEXT NOT NULL DEFAULT '{}'
        );
        CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs(status, created_at);
        CREATE INDEX IF NOT EXISTS idx_jobs_meeting ON jobs(meeting_id);",
    )?;
    // 'live' for every meeting recorded in the app, 'import' for one added from a file.
    add_column_if_missing(conn, "meetings", "source", "TEXT NOT NULL DEFAULT 'live'")
}

const COLUMNS: &str = "id, kind, meeting_id, status, progress, provider, error, created_at, updated_at, params";

fn row_to_job(row: &rusqlite::Row<'_>) -> rusqlite::Result<Job> {
    let kind: String = row.get(1)?;
    let status: String = row.get(3)?;
    let params: String = row.get(9)?;
    Ok(Job {
        id: row.get(0)?,
        kind: JobKind::from_db(&kind).unwrap_or(JobKind::Import),
        meeting_id: row.get(2)?,
        status: JobStatus::from_db(&status).unwrap_or(JobStatus::Failed),
        progress: row.get(4)?,
        provider: row.get(5)?,
        error: row.get(6)?,
        created_at: row.get(7)?,
        updated_at: row.get(8)?,
        params: serde_json::from_str(&params).unwrap_or(serde_json::Value::Null),
    })
}

/// Adds a job to the end of the queue.
pub fn enqueue(conn: &Connection, kind: JobKind, provider: Option<&str>, params: &serde_json::Value) -> rusqlite::Result<Job> {
    let id = uuid::Uuid::new_v4().to_string();
    let stamp = now();
    conn.execute(
        "INSERT INTO jobs (id, kind, status, progress, provider, created_at, updated_at, params)
         VALUES (?1, ?2, 'queued', 0, ?3, ?4, ?4, ?5)",
        params![id, kind.as_str(), provider, stamp, params.to_string()],
    )?;
    get(conn, &id)?.ok_or(rusqlite::Error::QueryReturnedNoRows)
}

/// Adds a job that works on a saved meeting, unless one of the same kind already waits, runs
/// or can be retried for it. The look and the insert are one transaction, so a double click
/// queues one job. `Ok(None)`: the meeting is busy.
pub fn enqueue_for_meeting(
    conn: &Connection,
    kind: JobKind,
    provider: Option<&str>,
    params: &serde_json::Value,
    meeting_id: &str,
) -> rusqlite::Result<Option<Job>> {
    let tx = conn.unchecked_transaction()?;
    let busy: i64 = tx.query_row(
        "SELECT COUNT(*) FROM jobs WHERE kind = ?1 AND meeting_id = ?2 AND status IN ('queued', 'running', 'failed', 'interrupted')",
        params![kind.as_str(), meeting_id],
        |r| r.get(0),
    )?;
    if busy > 0 {
        return Ok(None);
    }
    let id = uuid::Uuid::new_v4().to_string();
    let stamp = now();
    tx.execute(
        "INSERT INTO jobs (id, kind, meeting_id, status, progress, provider, created_at, updated_at, params)
         VALUES (?1, ?2, ?3, 'queued', 0, ?4, ?5, ?5, ?6)",
        params![id, kind.as_str(), meeting_id, provider, stamp, params.to_string()],
    )?;
    tx.commit()?;
    get(conn, &id)
}

pub fn get(conn: &Connection, id: &str) -> rusqlite::Result<Option<Job>> {
    conn.query_row(&format!("SELECT {COLUMNS} FROM jobs WHERE id = ?1"), params![id], row_to_job).optional()
}

/// Jobs that are not finished: waiting, running, failed or interrupted, oldest first.
pub fn list_open(conn: &Connection) -> rusqlite::Result<Vec<Job>> {
    let mut stmt = conn.prepare(&format!(
        "SELECT {COLUMNS} FROM jobs WHERE status IN ('queued', 'running', 'failed', 'interrupted') ORDER BY created_at, rowid"
    ))?;
    let rows = stmt.query_map([], row_to_job)?;
    rows.collect()
}

/// The queued jobs, oldest first.
pub fn list_queued(conn: &Connection) -> rusqlite::Result<Vec<Job>> {
    let mut stmt = conn.prepare(&format!("SELECT {COLUMNS} FROM jobs WHERE status = 'queued' ORDER BY created_at, rowid"))?;
    let rows = stmt.query_map([], row_to_job)?;
    rows.collect()
}

/// Moves a job to `next` when the graph allows it from where it is. `set` is extra
/// `, column = ?n` assignments (from ?5), `extra` their values. Returns whether it moved.
fn transition(conn: &Connection, id: &str, next: JobStatus, set: &str, extra: &[&dyn rusqlite::ToSql]) -> rusqlite::Result<bool> {
    let Some(current) = get(conn, id)? else { return Ok(false) };
    if !current.status.can_become(next) {
        return Ok(false);
    }
    let sql = format!("UPDATE jobs SET status = ?1, updated_at = ?2{set} WHERE id = ?3 AND status = ?4");
    let stamp = now();
    let from = current.status.as_str();
    let to = next.as_str();
    let mut all: Vec<&dyn rusqlite::ToSql> = vec![&to, &stamp, &id, &from];
    all.extend_from_slice(extra);
    Ok(conn.execute(&sql, all.as_slice())? == 1)
}

pub fn mark_running(conn: &Connection, id: &str) -> rusqlite::Result<bool> {
    transition(conn, id, JobStatus::Running, ", error = NULL", &[])
}

/// A job that works on a saved meeting says which one (so deleting the meeting removes the job).
pub fn set_meeting(conn: &Connection, id: &str, meeting_id: &str) -> rusqlite::Result<()> {
    conn.execute("UPDATE jobs SET meeting_id = ?2 WHERE id = ?1", params![id, meeting_id])?;
    Ok(())
}

pub fn mark_done(conn: &Connection, id: &str, meeting_id: &str) -> rusqlite::Result<bool> {
    let moved = transition(conn, id, JobStatus::Done, ", progress = 1, error = NULL, meeting_id = ?5", &[&meeting_id])?;
    if moved {
        forget_source_path(conn, id)?;
        mark_post_pending(conn, id)?;
    }
    Ok(moved)
}

/// The key in a finished import's params that says its after-meeting steps (summary, title, export)
/// have not been taken up yet. The launcher takes them up when the job reports `done`; a job that
/// finished while no window was listening (a queued import resumed at start-up) is still marked.
const POST_PENDING: &str = "post_pending";

fn mark_post_pending(conn: &Connection, id: &str) -> rusqlite::Result<()> {
    let Some(job) = get(conn, id)? else { return Ok(()) };
    if job.kind != JobKind::Import {
        return Ok(());
    }
    let mut value = job.params;
    let Some(object) = value.as_object_mut() else { return Ok(()) };
    object.insert(POST_PENDING.to_string(), serde_json::Value::Bool(true));
    conn.execute("UPDATE jobs SET params = ?2 WHERE id = ?1", params![id, value.to_string()])?;
    Ok(())
}

/// The finished imports whose after-meeting steps nobody has taken up yet. Each one is returned
/// once: taking it clears the mark.
pub fn take_post_pending(conn: &Connection) -> rusqlite::Result<Vec<Job>> {
    let mut stmt = conn.prepare(&format!(
        "SELECT {COLUMNS} FROM jobs WHERE status = 'done' AND kind = 'import' ORDER BY created_at, rowid"
    ))?;
    let done = stmt.query_map([], row_to_job)?.collect::<rusqlite::Result<Vec<_>>>()?;
    let mut taken = Vec::new();
    for job in done {
        let mut value = job.params.clone();
        let marked = value.as_object_mut().and_then(|o| o.remove(POST_PENDING)).and_then(|v| v.as_bool()).unwrap_or(false);
        if !marked {
            continue;
        }
        conn.execute("UPDATE jobs SET params = ?2 WHERE id = ?1", params![job.id, value.to_string()])?;
        taken.push(Job { params: value, ..job });
    }
    Ok(taken)
}

/// A finished job keeps no path to the user's file: the row stays in the list for a while.
/// A failed job keeps it, because Retry needs it; dismissing deletes the whole row.
fn forget_source_path(conn: &Connection, id: &str) -> rusqlite::Result<()> {
    let Some(job) = get(conn, id)? else { return Ok(()) };
    let mut value = job.params;
    let Some(object) = value.as_object_mut() else { return Ok(()) };
    let Some(path) = object.remove("source_path") else { return Ok(()) };
    // The list names the job after the file when no title was given: keep that name, not the path.
    let titled = object.get("title").and_then(|t| t.as_str()).is_some_and(|t| !t.trim().is_empty());
    if !titled {
        if let Some(stem) = path.as_str().and_then(|p| std::path::Path::new(p).file_stem()) {
            object.insert("title".to_string(), serde_json::Value::String(stem.to_string_lossy().to_string()));
        }
    }
    conn.execute("UPDATE jobs SET params = ?2 WHERE id = ?1", params![id, value.to_string()])?;
    Ok(())
}

pub fn mark_failed(conn: &Connection, id: &str, error: &str) -> rusqlite::Result<bool> {
    transition(conn, id, JobStatus::Failed, ", error = ?5", &[&error])
}

pub fn mark_cancelled(conn: &Connection, id: &str) -> rusqlite::Result<bool> {
    let moved = transition(conn, id, JobStatus::Cancelled, "", &[])?;
    if moved {
        forget_source_path(conn, id)?;
    }
    Ok(moved)
}

/// A running local job steps aside for a live meeting: back in the queue, from the start.
pub fn mark_yielded(conn: &Connection, id: &str) -> rusqlite::Result<bool> {
    transition(conn, id, JobStatus::Queued, ", progress = 0", &[])
}

/// Failed or interrupted jobs go back to the queue.
pub fn retry(conn: &Connection, id: &str) -> rusqlite::Result<bool> {
    transition(conn, id, JobStatus::Queued, ", progress = 0, error = NULL", &[])
}

/// Progress of a running job (0.0 to 1.0, never backwards).
pub fn set_progress(conn: &Connection, id: &str, progress: f64) -> rusqlite::Result<()> {
    conn.execute(
        "UPDATE jobs SET progress = MAX(progress, ?1), updated_at = ?2 WHERE id = ?3 AND status = 'running'",
        params![progress.clamp(0.0, 1.0), now(), id],
    )?;
    Ok(())
}

/// At app start: the jobs that were running when the app closed become `interrupted`
/// ("Interrupted - Retry"). Returns how many. Queued jobs stay queued and run again.
pub fn interrupt_running(conn: &Connection) -> rusqlite::Result<usize> {
    conn.execute(
        "UPDATE jobs SET status = 'interrupted', updated_at = ?1, error = 'NexQ closed while this was running.' WHERE status = 'running'",
        params![now()],
    )
}

/// Removes a job that is not running (the user dismissed it).
pub fn dismiss(conn: &Connection, id: &str) -> rusqlite::Result<bool> {
    Ok(conn.execute("DELETE FROM jobs WHERE id = ?1 AND status != 'running'", params![id])? == 1)
}

/// A meeting was deleted: its jobs go with it.
pub fn forget_meeting(conn: &Connection, meeting_id: &str) {
    if let Err(e) = conn.execute("DELETE FROM jobs WHERE meeting_id = ?1", params![meeting_id]) {
        // Without the table (the upgrade did not run) there is nothing to forget.
        log::debug!("jobs of {meeting_id} not removed: {e}");
    }
}

/// Finished rows older than 30 days are history nobody needs.
pub fn prune(conn: &Connection) -> rusqlite::Result<usize> {
    let cutoff = (chrono::Utc::now() - chrono::Duration::days(30)).to_rfc3339();
    conn.execute("DELETE FROM jobs WHERE status IN ('done', 'cancelled') AND updated_at < ?1", params![cutoff])
}

/// Why a queued job is not running yet, in a sentence for the list (None: it will start).
pub fn waiting_reason(job: &Job, meeting_live: bool) -> Option<&'static str> {
    (job.status == JobStatus::Queued && meeting_live && is_local_provider(job.provider.as_deref())).then_some(super::phase::WAITING_FOR_MEETING)
}

/// What the `error` column holds for a failure: the English text for an error without a code (and for every
/// row written before errors had codes), else the error as JSON, so the window can translate it.
pub fn encode_error(error: &crate::user_error::UserError) -> String {
    if error.code.is_empty() {
        error.message.clone()
    } else {
        serde_json::to_string(error).unwrap_or_else(|_| error.message.clone())
    }
}

/// The error a row's `error` text stands for (see [`encode_error`]).
pub fn decode_error(stored: &str) -> crate::user_error::UserError {
    if stored.starts_with('{') {
        if let Ok(error) = serde_json::from_str::<crate::user_error::UserError>(stored) {
            if !error.code.is_empty() {
                return error;
            }
        }
    }
    crate::user_error::UserError::raw(stored)
}

/// The job to run next: the oldest queued one that may run now. A job that uses a
/// model on this PC waits while a meeting is live; one that uses a cloud service goes on.
pub fn next_runnable(queued: &[Job], meeting_live: bool) -> Option<&Job> {
    queued
        .iter()
        .find(|j| j.status == JobStatus::Queued && waiting_reason(j, meeting_live).is_none())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn db() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        crate::db::migrations::run(&conn).unwrap();
        migrate(&conn).unwrap();
        conn
    }

    fn params_json() -> serde_json::Value {
        serde_json::json!({ "source_path": "C:/a.mp3" })
    }

    #[test]
    fn gigaam_shares_the_pc_with_the_labeler_but_is_never_a_job_provider() {
        assert!(is_local_live_engine(Some("gigaam")));
        assert!(!is_local_provider(Some("gigaam")), "a job never waits on, or runs with, GigaAM");
        for id in ["whisper_cpp", "sherpa_onnx", "ort_streaming", "parakeet_tdt"] {
            assert!(is_local_live_engine(Some(id)) && is_local_provider(Some(id)), "{id}");
        }
        for id in [Some("deepgram"), Some("groq_whisper"), None] {
            assert!(!is_local_live_engine(id), "{id:?}");
        }
    }

    #[test]
    fn a_job_is_queued_with_no_progress_and_its_params() {
        let conn = db();
        let job = enqueue(&conn, JobKind::Import, Some("deepgram"), &params_json()).unwrap();
        assert_eq!((job.status, job.progress, job.kind), (JobStatus::Queued, 0.0, JobKind::Import));
        assert_eq!(job.provider.as_deref(), Some("deepgram"));
        assert_eq!(job.params["source_path"], "C:/a.mp3");
        assert_eq!(job.meeting_id, None);
    }

    #[test]
    fn the_happy_path_ends_done_with_the_meeting() {
        let conn = db();
        let job = enqueue(&conn, JobKind::Import, Some("groq_whisper"), &params_json()).unwrap();
        assert!(mark_running(&conn, &job.id).unwrap());
        set_progress(&conn, &job.id, 0.4).unwrap();
        set_progress(&conn, &job.id, 0.2).unwrap(); // never backwards
        assert_eq!(get(&conn, &job.id).unwrap().unwrap().progress, 0.4);
        assert!(mark_done(&conn, &job.id, "m1").unwrap());
        let done = get(&conn, &job.id).unwrap().unwrap();
        assert_eq!((done.status, done.progress, done.meeting_id.as_deref()), (JobStatus::Done, 1.0, Some("m1")));
        assert!(list_open(&conn).unwrap().is_empty(), "a finished job is not listed");
    }

    #[test]
    fn a_finished_import_is_taken_up_once_even_when_nobody_was_listening() {
        let conn = db();
        let done = enqueue(&conn, JobKind::Import, Some("deepgram"), &params_json()).unwrap();
        assert!(mark_running(&conn, &done.id).unwrap());
        assert!(mark_done(&conn, &done.id, "m1").unwrap());
        let running = enqueue(&conn, JobKind::Import, Some("deepgram"), &params_json()).unwrap();
        assert!(mark_running(&conn, &running.id).unwrap());

        let taken = take_post_pending(&conn).unwrap();
        assert_eq!(taken.iter().map(|j| (j.id.as_str(), j.meeting_id.as_deref())).collect::<Vec<_>>(), vec![(done.id.as_str(), Some("m1"))]);
        assert!(take_post_pending(&conn).unwrap().is_empty(), "taken once");
    }

    #[test]
    fn a_transcript_made_again_is_not_an_import_to_take_up() {
        let conn = db();
        let job = enqueue(&conn, JobKind::Retranscribe, Some("deepgram"), &params_json()).unwrap();
        assert!(mark_running(&conn, &job.id).unwrap());
        assert!(mark_done(&conn, &job.id, "m1").unwrap());
        assert!(take_post_pending(&conn).unwrap().is_empty());
    }

    #[test]
    fn a_finished_job_forgets_the_path_of_the_file_and_a_failed_one_keeps_it_for_retry() {
        let conn = db();
        let done = enqueue(&conn, JobKind::Import, Some("deepgram"), &params_json()).unwrap();
        assert!(mark_running(&conn, &done.id).unwrap());
        assert!(mark_done(&conn, &done.id, "m1").unwrap());
        let kept = get(&conn, &done.id).unwrap().unwrap().params;
        assert!(kept.get("source_path").is_none());
        assert_eq!(kept["title"], "a", "the list still names it after the file");

        let cancelled = enqueue(&conn, JobKind::Import, Some("deepgram"), &params_json()).unwrap();
        assert!(mark_cancelled(&conn, &cancelled.id).unwrap());
        assert!(get(&conn, &cancelled.id).unwrap().unwrap().params.get("source_path").is_none());

        let failed = enqueue(&conn, JobKind::Import, Some("deepgram"), &params_json()).unwrap();
        assert!(mark_running(&conn, &failed.id).unwrap());
        assert!(mark_failed(&conn, &failed.id, "boom").unwrap());
        assert_eq!(get(&conn, &failed.id).unwrap().unwrap().params["source_path"], "C:/a.mp3");
        // Dismissing it removes the row, path included.
        assert!(dismiss(&conn, &failed.id).unwrap());
        assert!(get(&conn, &failed.id).unwrap().is_none());
    }

    #[test]
    fn moves_the_graph_does_not_allow_are_refused() {
        let conn = db();
        let job = enqueue(&conn, JobKind::Import, None, &params_json()).unwrap();
        assert!(!mark_done(&conn, &job.id, "m").unwrap(), "queued cannot finish");
        assert!(!retry(&conn, &job.id).unwrap(), "queued is not retried");
        assert!(mark_running(&conn, &job.id).unwrap());
        assert!(!mark_running(&conn, &job.id).unwrap(), "already running");
        assert!(mark_failed(&conn, &job.id, "boom").unwrap());
        assert!(!mark_cancelled(&conn, &job.id).unwrap(), "failed is not cancelled");
        assert!(!mark_running(&conn, &job.id).unwrap(), "failed must be retried first");
        assert!(retry(&conn, &job.id).unwrap());
        assert!(mark_cancelled(&conn, &job.id).unwrap(), "queued can be cancelled");
        assert!(!retry(&conn, &job.id).unwrap(), "cancelled stays cancelled");
        assert!(!JobStatus::Done.can_become(JobStatus::Queued));
    }

    #[test]
    fn a_failure_keeps_its_reason_and_retry_clears_it() {
        let conn = db();
        let job = enqueue(&conn, JobKind::Import, Some("deepgram"), &params_json()).unwrap();
        mark_running(&conn, &job.id).unwrap();
        set_progress(&conn, &job.id, 0.7).unwrap();
        mark_failed(&conn, &job.id, "Deepgram refused the key").unwrap();
        let failed = get(&conn, &job.id).unwrap().unwrap();
        assert_eq!((failed.status, failed.error.as_deref()), (JobStatus::Failed, Some("Deepgram refused the key")));
        assert_eq!(list_open(&conn).unwrap().len(), 1, "failed stays in the list for Retry");
        assert!(retry(&conn, &job.id).unwrap());
        let again = get(&conn, &job.id).unwrap().unwrap();
        assert_eq!((again.status, again.progress, again.error), (JobStatus::Queued, 0.0, None));
    }

    #[test]
    fn after_a_restart_running_jobs_are_interrupted_and_queued_ones_are_not() {
        let conn = db();
        let running = enqueue(&conn, JobKind::Import, Some("whisper_cpp"), &params_json()).unwrap();
        let waiting = enqueue(&conn, JobKind::Import, Some("whisper_cpp"), &params_json()).unwrap();
        let failed = enqueue(&conn, JobKind::Import, Some("deepgram"), &params_json()).unwrap();
        mark_running(&conn, &running.id).unwrap();
        mark_running(&conn, &failed.id).unwrap();
        mark_failed(&conn, &failed.id, "x").unwrap();

        assert_eq!(interrupt_running(&conn).unwrap(), 1);
        assert_eq!(get(&conn, &running.id).unwrap().unwrap().status, JobStatus::Interrupted);
        assert!(get(&conn, &running.id).unwrap().unwrap().error.unwrap().contains("closed"));
        assert_eq!(get(&conn, &waiting.id).unwrap().unwrap().status, JobStatus::Queued);
        assert_eq!(get(&conn, &failed.id).unwrap().unwrap().status, JobStatus::Failed);
        // Interrupted jobs are listed (Interrupted, Retry) and retry puts them back.
        assert!(list_open(&conn).unwrap().iter().any(|j| j.id == running.id && j.status == JobStatus::Interrupted));
        assert!(retry(&conn, &running.id).unwrap());
        assert_eq!(get(&conn, &running.id).unwrap().unwrap().status, JobStatus::Queued);
    }

    #[test]
    fn a_local_job_waits_for_a_live_meeting_and_a_cloud_job_does_not() {
        let conn = db();
        let local = enqueue(&conn, JobKind::Import, Some("whisper_cpp"), &params_json()).unwrap();
        let cloud = enqueue(&conn, JobKind::Import, Some("deepgram"), &params_json()).unwrap();
        let queued = list_queued(&conn).unwrap();

        assert_eq!(next_runnable(&queued, false).unwrap().id, local.id, "oldest first when nothing is live");
        assert_eq!(next_runnable(&queued, true).unwrap().id, cloud.id, "the cloud job goes past the waiting local one");
        assert_eq!(waiting_reason(&queued[0], true), Some("job.waitingForMeeting"));
        assert_eq!(waiting_reason(&queued[1], true), None);
        assert_eq!(waiting_reason(&queued[0], false), None);
        assert!(next_runnable(&queued[..1], true).is_none(), "only a local job: nothing runs until the meeting ends");
    }

    #[test]
    fn a_yielding_local_job_goes_back_to_the_queue_from_the_start() {
        let conn = db();
        let job = enqueue(&conn, JobKind::Import, Some("parakeet_tdt"), &params_json()).unwrap();
        mark_running(&conn, &job.id).unwrap();
        set_progress(&conn, &job.id, 0.5).unwrap();
        assert!(mark_yielded(&conn, &job.id).unwrap());
        let back = get(&conn, &job.id).unwrap().unwrap();
        assert_eq!((back.status, back.progress), (JobStatus::Queued, 0.0));
        assert!(is_local_provider(back.provider.as_deref()));
    }

    #[test]
    fn dismiss_removes_everything_but_a_running_job() {
        let conn = db();
        let a = enqueue(&conn, JobKind::Import, None, &params_json()).unwrap();
        let b = enqueue(&conn, JobKind::Import, None, &params_json()).unwrap();
        mark_running(&conn, &a.id).unwrap();
        assert!(!dismiss(&conn, &a.id).unwrap());
        assert!(dismiss(&conn, &b.id).unwrap());
        assert!(get(&conn, &b.id).unwrap().is_none());
    }

    #[test]
    fn deleting_a_meeting_removes_its_jobs_and_old_finished_rows_are_pruned() {
        let conn = db();
        let job = enqueue(&conn, JobKind::Import, None, &params_json()).unwrap();
        mark_running(&conn, &job.id).unwrap();
        mark_done(&conn, &job.id, "m1").unwrap();
        let other = enqueue(&conn, JobKind::Import, None, &params_json()).unwrap();
        mark_running(&conn, &other.id).unwrap();
        mark_done(&conn, &other.id, "m2").unwrap();
        forget_meeting(&conn, "m1");
        assert!(get(&conn, &job.id).unwrap().is_none());
        assert!(get(&conn, &other.id).unwrap().is_some());

        conn.execute("UPDATE jobs SET updated_at = '2020-01-01T00:00:00+00:00' WHERE id = ?1", params![other.id]).unwrap();
        assert_eq!(prune(&conn).unwrap(), 1);
    }

    #[test]
    fn the_migration_is_idempotent_and_adds_the_meeting_source() {
        let conn = db();
        migrate(&conn).unwrap();
        conn.execute("INSERT INTO meetings (id, title, start_time) VALUES ('m', 't', 'x')", []).unwrap();
        let source: String = conn.query_row("SELECT source FROM meetings WHERE id = 'm'", [], |r| r.get(0)).unwrap();
        assert_eq!(source, "live", "every meeting from before is a live one");
    }

    #[test]
    fn a_v3_1_0_database_gets_step_22_and_keeps_its_meetings() {
        use crate::db::workspace_migrations::{run_steps, Step, STEPS};
        let conn = Connection::open_in_memory().unwrap();
        crate::db::migrations::run(&conn).unwrap();
        let older: Vec<Step> = STEPS.iter().filter(|s| s.version < 22).map(|s| Step { version: s.version, name: s.name, run: s.run }).collect();
        run_steps(&conn, None, &older).unwrap();
        conn.execute("INSERT INTO meetings (id, title, start_time) VALUES ('old', 'Old', '2026-01-01T00:00:00Z')", []).unwrap();
        let table: i64 = conn.query_row("SELECT COUNT(*) FROM sqlite_master WHERE name = 'jobs'", [], |r| r.get(0)).unwrap();
        assert_eq!(table, 0);
        run_steps(&conn, None, STEPS).unwrap();
        let table: i64 = conn.query_row("SELECT COUNT(*) FROM sqlite_master WHERE name = 'jobs'", [], |r| r.get(0)).unwrap();
        assert_eq!(table, 1);
        let source: String = conn.query_row("SELECT source FROM meetings WHERE id = 'old'", [], |r| r.get(0)).unwrap();
        assert_eq!(source, "live");
    }
}
