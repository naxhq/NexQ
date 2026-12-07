//! The app's job runner: one [`Engine`] on the app's database, the live-meeting
//! check, the `job_progress` events, and the handler of each job kind.

use std::path::{Path, PathBuf};
use std::sync::atomic::Ordering;
use std::sync::{Arc, OnceLock};
use std::time::Duration;

use tauri::{AppHandle, Emitter, Manager};
use tokio::runtime::Handle;
use tokio::sync::Notify;

use super::engine::{Engine, JobDb, JobError, PROGRESS_EVENT};
use super::store::{JobKind, JobStatus};
use crate::diarize::past::{run_speakers, SpeakersHost};
use crate::import::providers::{self, Inventory};
use crate::import::run::{run_import, ImportHost};
use crate::retranscribe::{run_retranscribe, RetranscribeHost};
use crate::state::AppState;

/// How often a waiting job looks again (a meeting may have ended).
const LOOK_AGAIN: Duration = Duration::from_secs(3);

pub struct JobRunner {
    engine: Arc<Engine>,
    wake: Notify,
}

impl JobRunner {
    pub fn engine(&self) -> &Arc<Engine> {
        &self.engine
    }

    /// A job was added or put back: look now.
    pub fn wake(&self) {
        self.wake.notify_one();
    }
}

static RUNNER: OnceLock<Arc<JobRunner>> = OnceLock::new();

/// Whether a job that has not finished (waiting or running; not a failed or interrupted one)
/// works on `meeting_id`: retention skips that meeting.
pub fn meeting_has_waiting_or_running_job(meeting_id: &str) -> bool {
    global().is_some_and(|runner| busy_with(&runner.engine().open_jobs(), meeting_id))
}

fn busy_with(jobs: &[super::engine::JobView], meeting_id: &str) -> bool {
    jobs.iter().any(|j| j.meeting_id.as_deref() == Some(meeting_id) && matches!(j.status, JobStatus::Queued | JobStatus::Running))
}

/// The runner, once the app has started it (never without the meetings file).
pub fn global() -> Option<Arc<JobRunner>> {
    RUNNER.get().cloned()
}

/// What an import needs from the running app.
struct AppHost {
    app: AppHandle,
    runtime: Handle,
}

impl AppHost {
    fn state(&self) -> tauri::State<'_, AppState> {
        self.app.state::<AppState>()
    }
}

impl ImportHost for AppHost {
    fn db(&self) -> Arc<dyn JobDb> {
        match self.state().database.clone() {
            Some(db) => Arc::new(db),
            None => Arc::new(std::sync::Mutex::new(rusqlite::Connection::open_in_memory().expect("an in-memory database"))),
        }
    }

    fn runtime(&self) -> Handle {
        self.runtime.clone()
    }

    fn inventory(&self) -> Inventory {
        providers::inventory(&self.state())
    }

    fn vocabulary(&self, workspace_id: Option<&str>) -> Vec<String> {
        let state = self.state();
        let Some(db) = state.database.as_ref() else { return Vec::new() };
        let Ok(guard) = db.lock() else { return Vec::new() };
        let conn = guard.connection();
        let home = workspace_id.filter(|w| !w.is_empty()).map(str::to_string).unwrap_or_else(|| crate::workspace::store::default_workspace_id(conn));
        crate::vocabulary::merged_for_home(conn, Some(&home))
    }

    fn recordings_dir(&self) -> PathBuf {
        crate::app_paths::recordings_dir()
    }

    fn save_audio(&self, wav: &Path, meeting_id: &str) -> Result<(), String> {
        let state = self.state();
        let db = state.database.clone().ok_or("The meetings file is not open.")?;
        // Counted like a meeting's own recording job: an update waits for the file to be written.
        state.recording_jobs.fetch_add(1, Ordering::SeqCst);
        self.runtime.block_on(crate::audio::process_recording(wav.to_path_buf(), meeting_id.to_string(), 0, db, self.app.clone()));
        state.recording_jobs.fetch_sub(1, Ordering::SeqCst);
        Ok(())
    }

    fn meeting_saved(&self, meeting_id: &str) {
        let state = self.state();
        crate::workspace_chat::runtime::meeting_ended(&state.workspace_chat, meeting_id);
        // like a meeting that just ended: the workspace's automatic memory suggestions, after the same wait
        if let Some(rt) = crate::live_runtime::global() {
            let _in_runtime = self.runtime.enter();
            rt.on_meeting_imported(meeting_id);
        }
        self.find_speakers_after(meeting_id, None);
    }
}

impl RetranscribeHost for AppHost {
    fn db(&self) -> Arc<dyn JobDb> {
        ImportHost::db(self)
    }

    fn runtime(&self) -> Handle {
        self.runtime.clone()
    }

    fn vocabulary(&self, workspace_id: Option<&str>) -> Vec<String> {
        ImportHost::vocabulary(self, workspace_id)
    }

    fn provider(&self, choice: &crate::import::ProviderChoice, language: &str, vocabulary: &[String]) -> Result<crate::import::transcribe::FileProvider, crate::user_error::UserError> {
        providers::resolve(&self.inventory(), choice, language, vocabulary)
    }

    fn decode(&self, path: &Path) -> Result<crate::audio::recording_decode::RecordingPcm, String> {
        crate::audio::recording_decode::decode_recording(path)
    }

    fn transcribe(
        &self,
        provider: &crate::import::transcribe::FileProvider,
        samples: &[i16],
        language: &str,
        vocabulary: &[String],
        check: crate::import::Check<'_>,
        progress: &(dyn Fn(f64) + Sync),
    ) -> Result<crate::import::transcribe::Transcribed, JobError> {
        crate::import::transcribe::transcribe(&self.runtime, provider, samples, language, vocabulary, check, progress)
    }

    fn version_saved(&self, meeting_id: &str, version_id: &str) {
        let _ = self.app.emit("transcript_versions_changed", serde_json::json!({ "meeting_id": meeting_id }));
        // With "Tell speakers apart on this PC" on, a transcript without speakers is given them (it stays unused like the new one).
        self.find_speakers_after(meeting_id, Some(version_id));
    }
}

impl SpeakersHost for AppHost {
    fn db(&self) -> Arc<dyn JobDb> {
        ImportHost::db(self)
    }

    fn decode(&self, path: &Path) -> Result<crate::audio::recording_decode::RecordingPcm, String> {
        crate::audio::recording_decode::decode_recording(path)
    }

    fn embedder(&self) -> Result<Box<dyn crate::diarize::pipeline::Embed>, crate::user_error::UserError> {
        use crate::user_error::UserError;
        let model = crate::diarize::session::model_path(&self.state()).ok_or_else(|| UserError::new("speakers.noModel"))?;
        let embedder = crate::diarize::embedder::SpeakerEmbedder::load(&model).map_err(|e| UserError::because("speakers.modelFailed", e))?;
        Ok(Box::new(embedder))
    }

    fn vad(&self) -> Box<dyn crate::stt::vad::Vad> {
        crate::stt::vad::create()
    }

    fn memory_on(&self) -> bool {
        self.state().speaker_memory.load(Ordering::Relaxed)
    }

    fn forget_generation(&self) -> u64 {
        self.state().speaker_forget_generation.load(Ordering::SeqCst)
    }

    fn finished(&self, outcome: &crate::diarize::past::Outcome) {
        let payload = serde_json::json!({ "meeting_id": outcome.meeting_id });
        if outcome.kind == crate::diarize::past::Kind::NewVersion {
            let _ = self.app.emit("transcript_versions_changed", &payload);
            if outcome.active {
                // Search and the AI read the transcript in use: they read this one now.
                crate::commands::transcript_commands::reindex(&self.state(), &outcome.meeting_id);
            }
        }
        let _ = self.app.emit("meeting_speakers_updated", &payload);
        if outcome.recognize {
            // The People list counts the meetings of each person.
            let _ = self.app.emit(crate::commands::speaker_memory_commands::PEOPLE_EVENT, serde_json::json!({}));
        }
        let _ = self.app.emit(crate::diarize::past::EVENT, outcome);
    }
}

impl AppHost {
    /// Queues "Find speakers" for a meeting that was just made (an import, or a transcript made again) when
    /// "Tell speakers apart on this PC" is on, its model is on this PC, and the transcript has no speakers.
    fn find_speakers_after(&self, meeting_id: &str, base_version: Option<&str>) {
        let state = self.state();
        if !state.local_diarization.load(Ordering::Relaxed) || crate::diarize::session::model_path(&state).is_none() {
            return;
        }
        let Some(runner) = global() else { return };
        let Some(db) = state.database.as_ref() else { return };
        let Ok(db) = db.lock() else { return };
        let conn = db.connection();
        let Ok(facts) = crate::diarize::past::load_facts(conn, meeting_id, base_version) else { return };
        if !crate::diarize::past::would_find(&facts) {
            return;
        }
        let title: String = conn.query_row("SELECT title FROM meetings WHERE id = ?1", [meeting_id], |r| r.get(0)).unwrap_or_default();
        drop(db);
        let params = crate::diarize::past::SpeakersParams { meeting_id: meeting_id.to_string(), title, base_version_id: base_version.map(str::to_string), recognize: false };
        let Ok(value) = serde_json::to_value(&params) else { return };
        match runner.engine().enqueue_for_meeting(JobKind::Speakers, Some(crate::diarize::past::PROVIDER), &value, meeting_id) {
            Ok(_) => runner.wake(),
            Err(error) => log::warn!("Find speakers: could not queue it for {meeting_id}: {}", error.message),
        }
    }
}

/// Starts the runner: jobs the last run left running become "interrupted", queued ones go on.
pub fn attach(app: &AppHandle) {
    let state = app.state::<AppState>();
    let Some(db) = state.database.clone() else { return };
    let live_flag = state.meeting_active.clone();
    let emitter = app.clone();
    let app_for_host = app.clone();

    tauri::async_runtime::spawn(async move {
        let runtime = Handle::current();
        let host = Arc::new(AppHost { app: app_for_host, runtime });
        let handler = {
            let host = host.clone();
            Arc::new(move |ctx: &super::engine::JobCtx| match ctx.job.kind {
                JobKind::Import => run_import(host.as_ref(), ctx),
                JobKind::Retranscribe => run_retranscribe(host.as_ref(), ctx),
                JobKind::Speakers => run_speakers(host.as_ref(), ctx),
            })
        };
        let engine = Arc::new(Engine::new(
            Arc::new(db),
            Arc::new(move || live_flag.load(Ordering::SeqCst)),
            Arc::new(move |view| {
                let _ = emitter.emit(PROGRESS_EVENT, view);
            }),
            handler,
        ));
        let interrupted = engine.start_up();
        if interrupted > 0 {
            log::info!("{interrupted} job(s) were interrupted when NexQ last closed");
        }
        let runner = Arc::new(JobRunner { engine: engine.clone(), wake: Notify::new() });
        if RUNNER.set(runner.clone()).is_err() {
            return;
        }
        // Retention leaves a meeting alone while a job works on it.
        crate::retention::register_meeting_busy_hook(meeting_has_waiting_or_running_job);
        loop {
            let worker = engine.clone();
            let ran = tokio::task::spawn_blocking(move || worker.run_next()).await.unwrap_or(false);
            if ran {
                continue;
            }
            tokio::select! {
                _ = runner.wake.notified() => {}
                _ = tokio::time::sleep(LOOK_AGAIN) => {}
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::jobs::engine::JobView;

    fn view(meeting: Option<&str>, status: JobStatus) -> JobView {
        JobView {
            id: "j".into(),
            kind: JobKind::Retranscribe,
            meeting_id: meeting.map(str::to_string),
            status,
            progress: 0.0,
            provider: None,
            error: None,
            error_code: None,
            error_params: None,
            created_at: String::new(),
            updated_at: String::new(),
            phase: None,
            phase_code: None,
            step: None,
            waiting: None,
            waiting_code: None,
            title: "t".into(),
            local: true,
            workspace_id: None,
            recognize: false,
        }
    }

    #[test]
    fn retention_leaves_a_meeting_alone_only_while_a_job_for_it_waits_or_runs() {
        let jobs = vec![
            view(Some("a"), JobStatus::Running),
            view(Some("b"), JobStatus::Queued),
            view(Some("c"), JobStatus::Failed),
            view(Some("d"), JobStatus::Interrupted),
            view(None, JobStatus::Queued),
        ];
        assert!(busy_with(&jobs, "a"));
        assert!(busy_with(&jobs, "b"));
        assert!(!busy_with(&jobs, "c"), "a failed job does not hold the meeting");
        assert!(!busy_with(&jobs, "d"));
        assert!(!busy_with(&jobs, "e"));
        // no runner yet (before start-up): nothing is busy
        assert!(!meeting_has_waiting_or_running_job("a"));
    }
}
