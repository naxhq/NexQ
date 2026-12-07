//! Runs queued jobs one at a time through a handler.
//!
//! Knows nothing about Tauri: the database, the "is a meeting live" question,
//! the event sink and the handler are given to it, so the whole life of a job
//! (queue order, the wait for a live meeting, cancel, failure, yielding to a
//! meeting, a panic) is tested with a fake handler.

use std::collections::HashMap;
use std::panic::{catch_unwind, AssertUnwindSafe};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use rusqlite::Connection;
use serde::Serialize;
use serde_json::{Map, Value};

use crate::user_error::UserError;

use super::store::{self, is_local_provider, Job, JobKind, JobStatus};

/// The event every window listens to.
pub const PROGRESS_EVENT: &str = "job_progress";

/// Where the engine keeps its rows. The app's database, or a plain connection in tests.
pub trait JobDb: Send + Sync {
    fn with(&self, f: &mut dyn FnMut(&Connection));
}

impl JobDb for Arc<Mutex<crate::db::DatabaseManager>> {
    fn with(&self, f: &mut dyn FnMut(&Connection)) {
        if let Ok(guard) = self.lock() {
            f(guard.connection());
        }
    }
}

impl JobDb for Mutex<Connection> {
    fn with(&self, f: &mut dyn FnMut(&Connection)) {
        if let Ok(guard) = self.lock() {
            f(&guard);
        }
    }
}

/// Runs `f` on the connection and gives back what it returned (None when the database is not there).
pub fn query<R>(db: &dyn JobDb, f: impl FnOnce(&Connection) -> R) -> Option<R> {
    let mut f = Some(f);
    let mut out = None;
    db.with(&mut |conn| {
        if let Some(f) = f.take() {
            out = Some(f(conn));
        }
    });
    out
}

/// Why a handler stopped without a result.
#[derive(Debug, Clone, PartialEq)]
pub enum JobError {
    /// The user cancelled it.
    Cancelled,
    /// A meeting started and the job uses a model on this PC: it goes back to the queue.
    Yield,
    /// It failed, with the reason to show (a code the window translates, or plain English text).
    Failed(UserError),
}

impl From<String> for JobError {
    fn from(message: String) -> Self {
        JobError::Failed(UserError::from(message))
    }
}

impl From<&str> for JobError {
    fn from(message: &str) -> Self {
        JobError::Failed(UserError::from(message))
    }
}

impl From<UserError> for JobError {
    fn from(error: UserError) -> Self {
        JobError::Failed(error)
    }
}

/// What a handler gets: the job, and the ways to report and to be told to stop.
pub struct JobCtx {
    pub job: Job,
    cancel: Arc<AtomicBool>,
    live: Arc<dyn Fn() -> bool + Send + Sync>,
    report: Reporter,
}

/// Where a handler's progress goes: the job, how far (0.0 to 1.0) and what is happening.
type Reporter = Arc<dyn Fn(&Job, f64, Option<&str>) + Send + Sync>;

impl JobCtx {
    /// Call between pieces of work. `Err` means stop now and hand the error back.
    pub fn check(&self) -> Result<(), JobError> {
        if self.cancel.load(Ordering::SeqCst) {
            return Err(JobError::Cancelled);
        }
        if is_local_provider(self.job.provider.as_deref()) && (self.live)() {
            return Err(JobError::Yield);
        }
        Ok(())
    }

    /// Progress of the whole job (0.0 to 1.0) and what is happening: one of the codes of `jobs::phase`.
    pub fn progress(&self, fraction: f64, phase: &str) {
        (self.report)(&self.job, fraction, Some(phase));
    }

    /// Like `progress`, for a phase that counts its pieces ("reading voices, 3 of 7"). The window gets `step`
    /// (`{ code, done, total }`) next to the phase.
    pub fn progress_step(&self, fraction: f64, phase: &str, done: usize, total: usize) {
        (self.report)(&self.job, fraction, Some(&format!("{phase}{STEP_SEP}{done}{STEP_SEP}{total}")));
    }

    /// The flag that is set when the user cancels (for loops that poll it).
    pub fn cancel_flag(&self) -> Arc<AtomicBool> {
        self.cancel.clone()
    }

    /// A context for tests of handlers: the flags that stop it, and a list of what it was told.
    #[cfg(test)]
    pub fn for_test(job: Job, cancel: Arc<AtomicBool>, live: Arc<AtomicBool>, reports: Arc<Mutex<Vec<(f64, String)>>>) -> Self {
        Self {
            job,
            cancel,
            live: Arc::new(move || live.load(Ordering::SeqCst)),
            report: Arc::new(move |_, fraction, phase| reports.lock().unwrap().push((fraction, phase.unwrap_or_default().to_string()))),
        }
    }
}

/// A step of a job that works in steps: `code` is `separate`, `read` or `match`; `done` and `total` count the pieces
/// of the step when it has them (the voices read so far).
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct StepView {
    pub code: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub done: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub total: Option<usize>,
}

/// A job as the windows see it (the event and `list_jobs`).
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct JobView {
    pub id: String,
    pub kind: JobKind,
    pub meeting_id: Option<String>,
    pub status: JobStatus,
    pub progress: f64,
    pub provider: Option<String>,
    /// Why it failed, in English.
    pub error: Option<String>,
    /// The code of `error` in `backend.json` (the window shows the text in its language), when it has one.
    pub error_code: Option<String>,
    pub error_params: Option<Map<String, Value>>,
    pub created_at: String,
    pub updated_at: String,
    /// What is happening now ("Reading the file", "Transcribing"), in English.
    pub phase: Option<String>,
    /// The code of `phase` in `backend.json`.
    pub phase_code: Option<String>,
    /// The step of a job that works in steps ("Recognize people"), when it has one.
    pub step: Option<StepView>,
    /// Why a queued job has not started ("Waiting for your meeting to end"), in English.
    pub waiting: Option<String>,
    /// The code of `waiting` in `backend.json`.
    pub waiting_code: Option<String>,
    /// What to call it in a list: the title given, else the file's name.
    pub title: String,
    /// It runs on this PC (a cloud job sends the audio to its provider).
    pub local: bool,
    pub workspace_id: Option<String>,
    /// A "Recognize people" job (a `speakers` job that always works out the voices and matches them with people).
    pub recognize: bool,
}

fn title_of(job: &Job) -> String {
    let given = job.params.get("title").and_then(|t| t.as_str()).map(str::trim).filter(|t| !t.is_empty());
    if let Some(t) = given {
        return t.to_string();
    }
    // No title and no file name: empty, and the window says "Recording" in its language.
    job.params
        .get("source_path")
        .and_then(|p| p.as_str())
        .and_then(|p| std::path::Path::new(p).file_stem())
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_default()
}

/// Separates the parts of a phase that counts its pieces (`code|done|total`, see `JobCtx::progress_step`).
const STEP_SEP: char = '|';

/// A phase as stored: the code, and the counts when it has them.
fn split_step(stored: &str) -> (&str, Option<(usize, usize)>) {
    let mut parts = stored.split(STEP_SEP);
    let code = parts.next().unwrap_or(stored);
    let done = parts.next().and_then(|d| d.parse::<usize>().ok());
    let total = parts.next().and_then(|t| t.parse::<usize>().ok());
    match (done, total) {
        (Some(done), Some(total)) => (code, Some((done, total))),
        _ => (code, None),
    }
}

/// The step name the window uses for a phase code (the one of "Recognize people").
fn step_of(code: &str) -> Option<&'static str> {
    match code {
        crate::jobs::phase::READING_RECORDING | crate::jobs::phase::SEPARATING => Some("separate"),
        crate::jobs::phase::READING_VOICES => Some("read"),
        crate::jobs::phase::MATCHING => Some("match"),
        _ => None,
    }
}

/// The English text of a phase or waiting code, and the code when the catalog has it. Anything else (a test's own
/// word) is shown as it is.
fn coded_text(code: &str) -> (String, Option<String>) {
    match crate::user_error::english(code, &Map::new()) {
        Some(text) => (text, Some(code.to_string())),
        None => (code.to_string(), None),
    }
}

/// The handler of one job kind: the job in, the meeting it made (or works on) out.
type Handler = dyn Fn(&JobCtx) -> Result<String, JobError> + Send + Sync;

/// What the engine and the progress reports of a running job share.
struct Shared {
    db: Arc<dyn JobDb>,
    live: Arc<dyn Fn() -> bool + Send + Sync>,
    emit: Arc<dyn Fn(&JobView) + Send + Sync>,
    phases: Mutex<HashMap<String, String>>,
    /// Last whole percent sent per job: progress is stored and sent when it moves one point.
    sent: Mutex<HashMap<String, i64>>,
}

impl Shared {
    fn view(&self, job: &Job) -> JobView {
        let phase = self.phases.lock().ok().and_then(|p| p.get(&job.id).cloned());
        let running_phase = if job.status == JobStatus::Running { phase } else { None };
        let counts = running_phase.as_deref().and_then(|p| split_step(p).1);
        // Only a phase that came with counts (`progress_step`) is a step of the job.
        let step = running_phase
            .as_deref()
            .and_then(|p| counts.and_then(|(done, total)| step_of(split_step(p).0).map(|code| StepView { code: code.to_string(), done: Some(done), total: Some(total) })));
        let phase = running_phase.map(|p| coded_text(split_step(&p).0));
        let waiting = store::waiting_reason(job, (self.live)()).map(coded_text);
        let error = job.error.as_deref().map(store::decode_error);
        JobView {
            id: job.id.clone(),
            kind: job.kind,
            meeting_id: job.meeting_id.clone(),
            status: job.status,
            progress: job.progress,
            provider: job.provider.clone(),
            error: error.as_ref().map(|e| e.message.clone()),
            error_code: error.as_ref().map(|e| e.code.clone()).filter(|c| !c.is_empty()),
            error_params: error.filter(|e| !e.code.is_empty() && !e.params.is_empty()).map(|e| e.params),
            created_at: job.created_at.clone(),
            updated_at: job.updated_at.clone(),
            phase_code: phase.as_ref().and_then(|(_, code)| code.clone()),
            phase: phase.map(|(text, _)| text),
            step,
            waiting_code: waiting.as_ref().and_then(|(_, code)| code.clone()),
            waiting: waiting.map(|(text, _)| text),
            title: title_of(job),
            local: is_local_provider(job.provider.as_deref()),
            workspace_id: job.params.get("workspace_id").and_then(|w| w.as_str()).map(str::to_string),
            recognize: job.params.get("recognize").and_then(|r| r.as_bool()).unwrap_or(false),
        }
    }

    fn announce(&self, id: &str) {
        if let Some(Some(job)) = query(self.db.as_ref(), |c| store::get(c, id).ok().flatten()) {
            (self.emit)(&self.view(&job));
        }
    }

    /// A handler's report: stored and sent when the percent moved or the phase changed.
    fn report(&self, job: &Job, fraction: f64, phase: Option<&str>) {
        let percent = (fraction.clamp(0.0, 1.0) * 100.0).floor() as i64;
        let mut phase_changed = false;
        if let (Some(phase), Ok(mut phases)) = (phase, self.phases.lock()) {
            if phases.get(&job.id).map(String::as_str) != Some(phase) {
                phases.insert(job.id.clone(), phase.to_string());
                phase_changed = true;
            }
        }
        let moved = self
            .sent
            .lock()
            .map(|mut sent| {
                let last = sent.get(&job.id).copied().unwrap_or(-1);
                if percent > last {
                    sent.insert(job.id.clone(), percent);
                    true
                } else {
                    false
                }
            })
            .unwrap_or(false);
        if moved {
            let _ = query(self.db.as_ref(), |c| store::set_progress(c, &job.id, fraction));
        }
        if moved || phase_changed {
            self.announce(&job.id);
        }
    }
}

pub struct Engine {
    shared: Arc<Shared>,
    handler: Arc<Handler>,
    cancels: Mutex<HashMap<String, Arc<AtomicBool>>>,
}

impl Engine {
    pub fn new(
        db: Arc<dyn JobDb>,
        live: Arc<dyn Fn() -> bool + Send + Sync>,
        emit: Arc<dyn Fn(&JobView) + Send + Sync>,
        handler: Arc<Handler>,
    ) -> Self {
        Self {
            shared: Arc::new(Shared { db, live, emit, phases: Mutex::new(HashMap::new()), sent: Mutex::new(HashMap::new()) }),
            handler,
            cancels: Mutex::new(HashMap::new()),
        }
    }

    fn db(&self) -> &dyn JobDb {
        self.shared.db.as_ref()
    }

    fn live(&self) -> bool {
        (self.shared.live)()
    }

    pub fn view(&self, job: &Job) -> JobView {
        self.shared.view(job)
    }

    /// App start: jobs that were running when the app closed become "interrupted"; old rows go.
    pub fn start_up(&self) -> usize {
        query(self.db(), |c| {
            let _ = store::prune(c);
            store::interrupt_running(c).unwrap_or(0)
        })
        .unwrap_or(0)
    }

    /// The jobs the list shows (not finished), with where they stand.
    pub fn open_jobs(&self) -> Vec<JobView> {
        let jobs = query(self.db(), |c| store::list_open(c).unwrap_or_default()).unwrap_or_default();
        jobs.iter().map(|j| self.view(j)).collect()
    }

    /// The imports that finished and whose after-meeting steps nobody has taken up yet (the launcher
    /// was not listening when they reported `done`). Each is returned once.
    pub fn take_finished_imports(&self) -> Vec<JobView> {
        let jobs = query(self.db(), |c| store::take_post_pending(c).unwrap_or_default()).unwrap_or_default();
        jobs.iter().map(|j| self.view(j)).collect()
    }

    /// Adds a job and tells the windows. The caller wakes the runner.
    pub fn enqueue(&self, kind: JobKind, provider: Option<&str>, params: &serde_json::Value) -> Result<Job, UserError> {
        let job = query(self.db(), |c| store::enqueue(c, kind, provider, params))
            .ok_or_else(UserError::db_not_ready)?
            .map_err(UserError::db_write)?;
        (self.shared.emit)(&self.view(&job));
        Ok(job)
    }

    /// Like `enqueue` for a job on a saved meeting: refused (`Ok(None)`) while one of the
    /// same kind is already open for it. The check and the insert are one transaction.
    pub fn enqueue_for_meeting(&self, kind: JobKind, provider: Option<&str>, params: &serde_json::Value, meeting_id: &str) -> Result<Option<Job>, UserError> {
        let job = query(self.db(), |c| store::enqueue_for_meeting(c, kind, provider, params, meeting_id))
            .ok_or_else(UserError::db_not_ready)?
            .map_err(UserError::db_write)?;
        if let Some(job) = &job {
            (self.shared.emit)(&self.view(job));
        }
        Ok(job)
    }

    /// Cancels a queued job at once, or tells a running one to stop at its next check.
    pub fn cancel(&self, id: &str) -> bool {
        if let Some(flag) = self.cancels.lock().ok().and_then(|c| c.get(id).cloned()) {
            flag.store(true, Ordering::SeqCst);
            return true;
        }
        let moved = query(self.db(), |c| store::mark_cancelled(c, id).unwrap_or(false)).unwrap_or(false);
        if moved {
            self.shared.announce(id);
        }
        moved
    }

    /// Puts a failed or interrupted job back in the queue.
    pub fn retry(&self, id: &str) -> bool {
        let moved = query(self.db(), |c| store::retry(c, id).unwrap_or(false)).unwrap_or(false);
        if moved {
            self.shared.announce(id);
        }
        moved
    }

    /// Removes a job that is not running from the list.
    pub fn dismiss(&self, id: &str) -> bool {
        let before = query(self.db(), |c| store::get(c, id).ok().flatten()).flatten();
        let gone = query(self.db(), |c| store::dismiss(c, id).unwrap_or(false)).unwrap_or(false);
        if gone {
            if let Some(mut job) = before {
                // Listeners drop it from their list when it is cancelled.
                job.status = JobStatus::Cancelled;
                (self.shared.emit)(&self.view(&job));
            }
        }
        gone
    }

    /// Whether a queued job could start now.
    pub fn has_ready_job(&self) -> bool {
        let live = self.live();
        query(self.db(), |c| store::next_runnable(&store::list_queued(c).unwrap_or_default(), live).is_some()).unwrap_or(false)
    }

    /// Runs the next job that may run, to the end. Returns whether there was one.
    /// Blocking: call it from a blocking thread.
    pub fn run_next(&self) -> bool {
        let live = self.live();
        let Some(job) = query(self.db(), |c| {
            let queued = store::list_queued(c).unwrap_or_default();
            store::next_runnable(&queued, live).cloned()
        })
        .flatten() else {
            return false;
        };
        let started = query(self.db(), |c| store::mark_running(c, &job.id).unwrap_or(false)).unwrap_or(false);
        if !started {
            return true; // cancelled between the look and the start: look again
        }
        self.run(job);
        true
    }

    fn run(&self, job: Job) {
        let flag = Arc::new(AtomicBool::new(false));
        if let Ok(mut cancels) = self.cancels.lock() {
            cancels.insert(job.id.clone(), flag.clone());
        }
        if let Ok(mut sent) = self.shared.sent.lock() {
            sent.insert(job.id.clone(), -1);
        }
        self.shared.announce(&job.id);

        let shared = self.shared.clone();
        let ctx = JobCtx {
            job: job.clone(),
            cancel: flag.clone(),
            live: self.shared.live.clone(),
            report: Arc::new(move |job, fraction, phase| shared.report(job, fraction, phase)),
        };
        let outcome = catch_unwind(AssertUnwindSafe(|| (self.handler)(&ctx)))
            .unwrap_or_else(|_| Err(JobError::Failed(UserError::new("job.unexpected"))));
        // A cancel that arrived as the work failed counts as a cancel.
        let outcome = match outcome {
            Err(JobError::Failed(_)) if flag.load(Ordering::SeqCst) => Err(JobError::Cancelled),
            other => other,
        };

        if let Ok(mut cancels) = self.cancels.lock() {
            cancels.remove(&job.id);
        }
        let id = job.id.clone();
        query(self.db(), |c| match &outcome {
            Ok(meeting_id) => store::mark_done(c, &id, meeting_id),
            Err(JobError::Cancelled) => store::mark_cancelled(c, &id),
            Err(JobError::Yield) => store::mark_yielded(c, &id),
            Err(JobError::Failed(reason)) => store::mark_failed(c, &id, &store::encode_error(reason)),
        });
        self.shared.announce(&id);
        if let Ok(mut phases) = self.shared.phases.lock() {
            phases.remove(&id);
        }
        if let Ok(mut sent) = self.shared.sent.lock() {
            sent.remove(&id);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::AtomicUsize;

    struct Rig {
        engine: Engine,
        db: Arc<Mutex<Connection>>,
        events: Arc<Mutex<Vec<JobView>>>,
        live: Arc<AtomicBool>,
    }

    fn rig(handler: Arc<Handler>) -> Rig {
        rig_with_live(Arc::new(AtomicBool::new(false)), handler)
    }

    fn rig_with_live(live: Arc<AtomicBool>, handler: Arc<Handler>) -> Rig {
        let conn = Connection::open_in_memory().unwrap();
        crate::db::migrations::run(&conn).unwrap();
        store::migrate(&conn).unwrap();
        let db = Arc::new(Mutex::new(conn));
        let events = Arc::new(Mutex::new(Vec::<JobView>::new()));
        let sink = events.clone();
        let live_flag = live.clone();
        let engine = Engine::new(
            db.clone(),
            Arc::new(move || live_flag.load(Ordering::SeqCst)),
            Arc::new(move |v| sink.lock().unwrap().push(v.clone())),
            handler,
        );
        Rig { engine, db, events, live }
    }

    fn params(name: &str) -> serde_json::Value {
        serde_json::json!({ "source_path": format!("C:/audio/{name}.mp3"), "workspace_id": "general" })
    }

    fn status(rig: &Rig, id: &str) -> JobStatus {
        query(rig.db.as_ref(), |c| store::get(c, id).unwrap().unwrap().status).unwrap()
    }

    #[test]
    fn jobs_run_in_order_one_at_a_time_and_end_done_with_their_meeting() {
        let order = Arc::new(Mutex::new(Vec::<String>::new()));
        let seen = order.clone();
        let rig = rig(Arc::new(move |ctx| {
            ctx.progress(0.5, "Transcribing");
            seen.lock().unwrap().push(ctx.job.params["source_path"].as_str().unwrap().to_string());
            Ok(format!("meeting-of-{}", ctx.job.id))
        }));
        let a = rig.engine.enqueue(JobKind::Import, Some("deepgram"), &params("a")).unwrap();
        let b = rig.engine.enqueue(JobKind::Import, Some("deepgram"), &params("b")).unwrap();

        assert!(rig.engine.run_next());
        assert_eq!(status(&rig, &a.id), JobStatus::Done);
        assert_eq!(status(&rig, &b.id), JobStatus::Queued, "one at a time");
        assert!(rig.engine.run_next());
        assert!(!rig.engine.run_next(), "nothing left");
        assert_eq!(order.lock().unwrap().as_slice(), ["C:/audio/a.mp3", "C:/audio/b.mp3"]);
        let done = query(rig.db.as_ref(), |c| store::get(c, &a.id).unwrap().unwrap()).unwrap();
        assert_eq!(done.meeting_id.as_deref(), Some(format!("meeting-of-{}", a.id).as_str()));
    }

    #[test]
    fn progress_events_carry_the_phase_and_the_percent_and_end_with_done() {
        let rig = rig(Arc::new(|ctx| {
            ctx.progress(0.1, "Reading the file");
            ctx.progress(0.1, "Reading the file"); // same point: nothing new to say
            ctx.progress(0.55, "Transcribing");
            Ok("m".to_string())
        }));
        let job = rig.engine.enqueue(JobKind::Import, Some("groq_whisper"), &params("talk")).unwrap();
        rig.engine.run_next();
        let events = rig.events.lock().unwrap();
        let mine: Vec<&JobView> = events.iter().filter(|e| e.id == job.id).collect();
        assert_eq!(mine.first().unwrap().status, JobStatus::Queued);
        assert!(mine.iter().any(|e| e.status == JobStatus::Running && e.phase.as_deref() == Some("Reading the file")));
        assert!(mine.iter().any(|e| e.status == JobStatus::Running && e.phase.as_deref() == Some("Transcribing") && (e.progress - 0.55).abs() < 1e-9));
        assert_eq!(mine.last().unwrap().status, JobStatus::Done);
        assert_eq!(mine.last().unwrap().title, "talk", "the file's name when no title was given");
        assert!(mine.last().unwrap().phase.is_none());
        let reading = mine.iter().filter(|e| e.phase.as_deref() == Some("Reading the file")).count();
        assert_eq!(reading, 1, "no repeated events for the same point");
    }

    #[test]
    fn a_phase_with_counts_is_a_step_with_done_and_total_and_the_others_have_none() {
        let rig = rig(Arc::new(|ctx| {
            ctx.progress_step(0.2, crate::jobs::phase::SEPARATING, 0, 1);
            ctx.progress_step(0.5, crate::jobs::phase::READING_VOICES, 2, 5);
            ctx.progress(0.7, "Transcribing");
            Ok("m".to_string())
        }));
        let job = rig.engine.enqueue(JobKind::Import, Some("groq_whisper"), &params("talk")).unwrap();
        rig.engine.run_next();
        let events = rig.events.lock().unwrap();
        let mine: Vec<&JobView> = events.iter().filter(|e| e.id == job.id).collect();
        let read = mine.iter().find(|e| e.phase_code.as_deref() == Some(crate::jobs::phase::READING_VOICES)).expect("a read event");
        assert_eq!(read.step, Some(StepView { code: "read".into(), done: Some(2), total: Some(5) }));
        assert_eq!(serde_json::to_value(read).unwrap()["step"], serde_json::json!({ "code": "read", "done": 2, "total": 5 }));
        let separate = mine.iter().find(|e| e.phase_code.as_deref() == Some(crate::jobs::phase::SEPARATING)).expect("a separate event");
        assert_eq!(separate.step.as_ref().map(|s| s.code.as_str()), Some("separate"));
        let plain = mine.iter().find(|e| e.phase.as_deref() == Some("Transcribing")).unwrap();
        assert_eq!(plain.step, None);
    }

    #[test]
    fn a_failure_is_kept_with_its_reason_and_retry_runs_it_again() {
        let attempts = Arc::new(AtomicUsize::new(0));
        let n = attempts.clone();
        let rig = rig(Arc::new(move |_| {
            if n.fetch_add(1, Ordering::SeqCst) == 0 {
                Err(JobError::Failed("Deepgram refused the key".into()))
            } else {
                Ok("m".to_string())
            }
        }));
        let job = rig.engine.enqueue(JobKind::Import, Some("deepgram"), &params("x")).unwrap();
        rig.engine.run_next();
        let failed = rig.engine.open_jobs().into_iter().find(|j| j.id == job.id).unwrap();
        assert_eq!((failed.status, failed.error.as_deref()), (JobStatus::Failed, Some("Deepgram refused the key")));
        assert!(!rig.engine.run_next(), "a failed job does not run again by itself");
        assert!(rig.engine.retry(&job.id));
        assert!(rig.engine.run_next());
        assert_eq!(status(&rig, &job.id), JobStatus::Done);
    }

    #[test]
    fn a_panicking_handler_fails_the_job_and_the_engine_goes_on() {
        let rig = rig(Arc::new(|ctx| {
            if ctx.job.params["source_path"].as_str().unwrap().contains("bad") {
                panic!("decoder bug");
            }
            Ok("m".to_string())
        }));
        let bad = rig.engine.enqueue(JobKind::Import, Some("deepgram"), &params("bad")).unwrap();
        let good = rig.engine.enqueue(JobKind::Import, Some("deepgram"), &params("good")).unwrap();
        rig.engine.run_next();
        rig.engine.run_next();
        assert_eq!(status(&rig, &bad.id), JobStatus::Failed);
        assert_eq!(status(&rig, &good.id), JobStatus::Done);
    }

    #[test]
    fn cancelling_a_queued_job_is_immediate_and_it_never_runs() {
        let ran = Arc::new(AtomicUsize::new(0));
        let r = ran.clone();
        let rig = rig(Arc::new(move |_| {
            r.fetch_add(1, Ordering::SeqCst);
            Ok("m".to_string())
        }));
        let job = rig.engine.enqueue(JobKind::Import, Some("deepgram"), &params("x")).unwrap();
        assert!(rig.engine.cancel(&job.id));
        assert_eq!(status(&rig, &job.id), JobStatus::Cancelled);
        assert!(!rig.engine.run_next());
        assert_eq!(ran.load(Ordering::SeqCst), 0);
        assert!(!rig.engine.cancel(&job.id), "already cancelled");
    }

    #[test]
    fn cancelling_a_running_job_stops_it_at_its_next_check() {
        let started = Arc::new(AtomicBool::new(false));
        let go = started.clone();
        let rig = Arc::new(rig(Arc::new(move |ctx| {
            go.store(true, Ordering::SeqCst);
            loop {
                ctx.check()?;
                std::thread::sleep(std::time::Duration::from_millis(5));
            }
        })));
        let job = rig.engine.enqueue(JobKind::Import, Some("groq_whisper"), &params("long")).unwrap();
        let worker = {
            let rig = rig.clone();
            std::thread::spawn(move || rig.engine.run_next())
        };
        while !started.load(Ordering::SeqCst) {
            std::thread::sleep(std::time::Duration::from_millis(2));
        }
        assert!(rig.engine.cancel(&job.id));
        worker.join().unwrap();
        assert_eq!(status(&rig, &job.id), JobStatus::Cancelled);
        let last = rig.events.lock().unwrap().last().unwrap().clone();
        assert_eq!(last.status, JobStatus::Cancelled);
    }

    #[test]
    fn a_local_job_waits_while_a_meeting_is_live_and_a_cloud_job_goes_ahead() {
        let rig = rig(Arc::new(|ctx| Ok(format!("m-{}", ctx.job.provider.clone().unwrap()))));
        let local = rig.engine.enqueue(JobKind::Import, Some("whisper_cpp"), &params("local")).unwrap();
        let cloud = rig.engine.enqueue(JobKind::Import, Some("deepgram"), &params("cloud")).unwrap();
        rig.live.store(true, Ordering::SeqCst);

        let waiting = rig.engine.open_jobs().into_iter().find(|j| j.id == local.id).unwrap();
        assert_eq!(waiting.waiting.as_deref(), Some("Waiting for your meeting to end"));
        assert!(waiting.local);
        assert!(rig.engine.has_ready_job());
        assert!(rig.engine.run_next(), "the cloud job runs");
        assert_eq!(status(&rig, &cloud.id), JobStatus::Done);
        assert_eq!(status(&rig, &local.id), JobStatus::Queued);
        assert!(!rig.engine.has_ready_job());
        assert!(!rig.engine.run_next(), "the local job keeps waiting");

        rig.live.store(false, Ordering::SeqCst);
        assert!(rig.engine.has_ready_job());
        assert!(rig.engine.run_next());
        assert_eq!(status(&rig, &local.id), JobStatus::Done);
    }

    #[test]
    fn a_running_local_job_steps_aside_when_a_meeting_starts_and_runs_after() {
        let live = Arc::new(AtomicBool::new(false));
        let flag = live.clone();
        let calls = Arc::new(AtomicUsize::new(0));
        let c = calls.clone();
        let rig = rig_with_live(
            live.clone(),
            Arc::new(move |ctx| {
                // The first time through, a meeting starts while the job works.
                if c.fetch_add(1, Ordering::SeqCst) == 0 {
                    flag.store(true, Ordering::SeqCst);
                }
                ctx.check()?;
                Ok("m".to_string())
            }),
        );
        let job = rig.engine.enqueue(JobKind::Import, Some("parakeet_tdt"), &params("x")).unwrap();
        assert!(rig.engine.run_next());
        assert_eq!(status(&rig, &job.id), JobStatus::Queued, "back in the queue, not failed");
        assert!(!rig.engine.run_next(), "waits while the meeting is live");
        live.store(false, Ordering::SeqCst);
        assert!(rig.engine.run_next());
        assert_eq!(status(&rig, &job.id), JobStatus::Done);
        assert_eq!(calls.load(Ordering::SeqCst), 2);
    }

    #[test]
    fn start_up_interrupts_what_was_running_and_the_list_shows_it_for_retry() {
        let rig = rig(Arc::new(|_| Ok("m".to_string())));
        let job = rig.engine.enqueue(JobKind::Import, Some("whisper_cpp"), &params("x")).unwrap();
        query(rig.db.as_ref(), |c| store::mark_running(c, &job.id).unwrap());
        assert_eq!(rig.engine.start_up(), 1);
        let shown = rig.engine.open_jobs().into_iter().find(|j| j.id == job.id).unwrap();
        assert_eq!(shown.status, JobStatus::Interrupted);
        assert!(rig.engine.retry(&job.id));
        assert!(rig.engine.run_next());
        assert_eq!(status(&rig, &job.id), JobStatus::Done);
    }

    #[test]
    fn dismissing_a_failed_job_removes_it_and_tells_the_windows() {
        let rig = rig(Arc::new(|_| Err("no".into())));
        let job = rig.engine.enqueue(JobKind::Import, Some("deepgram"), &params("x")).unwrap();
        rig.engine.run_next();
        assert!(rig.engine.dismiss(&job.id));
        assert!(rig.engine.open_jobs().is_empty());
        assert_eq!(rig.events.lock().unwrap().last().unwrap().status, JobStatus::Cancelled);
        assert!(!rig.engine.dismiss(&job.id));
    }

    #[test]
    fn a_retranscribe_with_a_local_you_side_waits_for_a_live_meeting() {
        // You on whisper.cpp, Them on Deepgram: the command queues it under the local one.
        let rig = rig(Arc::new(|_| Ok("m".to_string())));
        rig.live.store(true, Ordering::SeqCst);
        let provider = crate::commands::transcript_commands::queue_provider("whisper_cpp", "deepgram");
        let job = rig.engine.enqueue_for_meeting(JobKind::Retranscribe, Some(provider), &serde_json::json!({ "meeting_id": "m1" }), "m1").unwrap().unwrap();
        assert!(rig.engine.view(&job).local);
        assert!(!rig.engine.has_ready_job());
        assert!(!rig.engine.run_next());
        rig.live.store(false, Ordering::SeqCst);
        assert!(rig.engine.run_next());
        assert_eq!(status(&rig, &job.id), JobStatus::Done);
    }

    #[test]
    fn a_double_enqueue_for_one_meeting_makes_one_job() {
        let rig = rig(Arc::new(|_| Ok("m".to_string())));
        let p = serde_json::json!({ "meeting_id": "m1" });
        let first = rig.engine.enqueue_for_meeting(JobKind::Retranscribe, Some("deepgram"), &p, "m1").unwrap();
        let second = rig.engine.enqueue_for_meeting(JobKind::Retranscribe, Some("deepgram"), &p, "m1").unwrap();
        assert!(first.is_some());
        assert!(second.is_none());
        assert_eq!(rig.engine.open_jobs().len(), 1);
        // Another meeting is not blocked.
        assert!(rig.engine.enqueue_for_meeting(JobKind::Retranscribe, Some("deepgram"), &p, "m2").unwrap().is_some());
    }

    #[test]
    fn a_retranscribe_job_goes_through_the_same_queue() {
        let kinds = Arc::new(Mutex::new(Vec::<JobKind>::new()));
        let seen = kinds.clone();
        let rig = rig(Arc::new(move |ctx| {
            seen.lock().unwrap().push(ctx.job.kind);
            Ok("m".to_string())
        }));
        rig.engine.enqueue(JobKind::Import, Some("deepgram"), &params("a")).unwrap();
        rig.engine.enqueue(JobKind::Retranscribe, Some("deepgram"), &serde_json::json!({ "meeting_id": "m1" })).unwrap();
        while rig.engine.run_next() {}
        assert_eq!(kinds.lock().unwrap().as_slice(), [JobKind::Import, JobKind::Retranscribe]);
    }
}
