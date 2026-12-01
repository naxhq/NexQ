use tauri::{command, State};

use crate::retention::{engine, meeting_has_job, RetentionSettings, Totals};
use crate::state::AppState;

/// What a run with `settings` would remove right now: how many recordings (and
/// bytes), transcripts (and lines) and whole meetings. Changes nothing. The settings
/// page shows it, and asks for a confirmation, before a shorter period is saved.
#[command]
pub async fn preview_retention(settings: RetentionSettings, state: State<'_, AppState>) -> Result<Totals, String> {
    let readers = state.readers.clone().ok_or_else(|| "Database not initialized".to_string())?;
    let live: Option<String> = state.live_meeting.lock().ok().and_then(|m| m.as_ref().map(|m| m.id.clone()));
    tokio::task::spawn_blocking(move || {
        let dir = crate::app_paths::recordings_dir();
        let skip = |id: &str| live.as_deref() == Some(id) || meeting_has_job(id);
        readers.with(|conn| engine::preview(conn, &settings, chrono::Utc::now(), &dir, &skip))?
    })
    .await
    .map_err(|e| format!("The check was interrupted: {e}"))?
}

/// Pins a meeting ("Keep") so retention never removes or trims it, or unpins it.
#[command]
pub async fn set_meeting_keep(meeting_id: String, keep: bool, state: State<'_, AppState>) -> Result<(), String> {
    let db = state.database.as_ref().ok_or_else(|| "Database not initialized".to_string())?;
    let db = db.lock().map_err(|e| format!("Failed to lock database: {e}"))?;
    crate::retention::set_keep_forever(db.connection(), &meeting_id, keep)
}
