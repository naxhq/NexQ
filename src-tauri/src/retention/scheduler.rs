//! Runs retention in the background: about five minutes after NexQ starts, then
//! once a day. It reads the saved setting every time, so a change made in the
//! settings applies at the next run, never mid-run. Nothing runs during a meeting
//! or while a recording is saved (it waits, then runs); a meeting with a job of its
//! own is skipped (see [`super::register_meeting_busy_hook`]).

use std::time::Duration;

use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_store::StoreExt;

use super::engine::{execute, Env};
use super::{meeting_has_job, Busy, RetentionSettings, SystemTrash, Totals};
use crate::state::AppState;

/// After NexQ starts.
const FIRST_RUN: Duration = Duration::from_secs(5 * 60);
/// Between runs.
const EVERY: Duration = Duration::from_secs(24 * 3600);
/// How long to wait before looking again while a meeting is live or a recording saves.
const RECHECK_WHEN_BUSY: Duration = Duration::from_secs(10 * 60);

const STORE_FILE: &str = "config.json";
const KEY: &str = "retention";
/// The one quiet notice after a run that removed something.
pub const RUN_EVENT: &str = "retention_run_complete";

/// The saved setting. Never saved, unreadable or newer than this build: keep everything.
pub fn read_settings(app: &AppHandle) -> RetentionSettings {
    RetentionSettings::from_config(app.store(STORE_FILE).ok().and_then(|s| s.get(KEY)))
}

/// What the running app says is in use.
pub struct AppBusy(pub AppHandle);

impl Busy for AppBusy {
    fn all(&self) -> bool {
        let state = self.0.state::<AppState>();
        state.meeting_active.load(std::sync::atomic::Ordering::SeqCst)
            || state.live_meeting.lock().map(|m| m.is_some()).unwrap_or(true)
            || state.pending_recording.lock().map(|p| p.is_some()).unwrap_or(true)
            || state.recording_jobs.load(std::sync::atomic::Ordering::SeqCst) > 0
    }

    fn meeting(&self, meeting_id: &str) -> bool {
        let state = self.0.state::<AppState>();
        let live = state.live_meeting.lock().map(|m| m.as_ref().is_some_and(|m| m.id == meeting_id)).unwrap_or(true);
        live || meeting_has_job(meeting_id)
    }
}

/// Starts the background schedule.
pub fn spawn(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(FIRST_RUN).await;
        loop {
            run_scheduled(&app).await;
            tokio::time::sleep(EVERY).await;
        }
    });
}

async fn run_scheduled(app: &AppHandle) {
    if read_settings(app).keeps_everything() {
        return;
    }
    // wait out a meeting or a recording being saved
    while AppBusy(app.clone()).all() {
        tokio::time::sleep(RECHECK_WHEN_BUSY).await;
    }
    // the setting is read again: it may have changed while waiting
    let settings = read_settings(app);
    if settings.keeps_everything() {
        return;
    }
    let handle = app.clone();
    let totals = tokio::task::spawn_blocking(move || run_now(&handle, &settings)).await.unwrap_or_default();
    if !totals.is_empty() {
        let _ = app.emit(RUN_EVENT, totals);
    }
}

/// One run with the real database, trash and Delete path. Blocking.
fn run_now(app: &AppHandle, settings: &RetentionSettings) -> Totals {
    let state = app.state::<AppState>();
    let Some(db) = state.database.clone() else {
        return Totals::default();
    };
    let lender = |f: &mut dyn FnMut(&rusqlite::Connection)| match db.lock() {
        Ok(guard) => {
            f(guard.connection());
            true
        }
        Err(_) => false,
    };
    let dir = crate::app_paths::recordings_dir();
    let busy = AppBusy(app.clone());
    let env = Env { dir: &dir, trasher: &SystemTrash, busy: &busy, now: chrono::Utc::now() };
    // The same path as the Delete button: rows of every table, workspace and chat data.
    let mut delete = |id: &str| {
        let handle = app.clone();
        tauri::async_runtime::block_on(crate::commands::meeting_commands::delete_meeting(id.to_string(), handle.state::<AppState>(), handle.clone())).map_err(String::from)
    };
    execute(&lender, settings, &env, &mut delete)
}
