//! IPC for live notes, the live brief and memory suggestions. Thin: the work
//! is in `live_runtime`. Start commands refuse a meeting that is not the
//! running one, so a demo or an old meeting never reaches a model.

use crate::live_runtime::notes::NoteEdit;
use crate::live_runtime::{global, LiveRuntimes};
use crate::user_error::UserError;
use crate::workspace::types::MemoryItem;
use serde_json::Value;
use std::sync::Arc;
use tauri::command;

fn rt() -> Result<Arc<LiveRuntimes>, UserError> {
    global().ok_or_else(|| UserError::new("live.unavailable"))
}

#[command]
pub async fn notetaker_start(meeting_id: String) -> Result<(), UserError> {
    rt()?.notetaker_start(&meeting_id)
}

#[command]
pub async fn notetaker_stop(meeting_id: String) -> Result<(), UserError> {
    rt()?.notetaker_stop(&meeting_id);
    Ok(())
}

#[command]
pub async fn notetaker_update_now(meeting_id: String, confirm_private: Option<bool>) -> Result<(), UserError> {
    rt()?.notetaker_update_now_asked(&meeting_id, confirm_private == Some(true))
}

/// Pause the automatic runs (the meeting goes on). Refused with a reason when notes are not running.
#[command]
pub async fn notetaker_pause(meeting_id: String) -> Result<(), UserError> {
    rt()?.notetaker_pause(&meeting_id)
}

/// Run again from any state: a paused or failed actor resumes with the current settings, a stopped one starts.
#[command]
pub async fn notetaker_resume(meeting_id: String) -> Result<(), UserError> {
    rt()?.notetaker_resume(&meeting_id)
}

/// The state the panel shows (same payload as the `notetaker_state` event).
#[command]
pub async fn get_notetaker_state(meeting_id: String) -> Result<Value, UserError> {
    Ok(rt()?.notetaker_state(&meeting_id).await)
}

#[command]
pub async fn get_brief_state(meeting_id: String) -> Result<Value, UserError> {
    Ok(rt()?.brief_state(&meeting_id).await)
}

/// What "Automatic" means (the cheapest good-enough model) for a provider, or for the active one.
#[command]
pub async fn get_automatic_model(provider: Option<String>) -> Result<Option<crate::live_runtime::cheapest::CheapestChoice>, UserError> {
    Ok(rt()?.automatic_model(provider.as_deref()))
}

#[command]
pub async fn notetaker_continue(meeting_id: String, confirm_private: Option<bool>) -> Result<(), UserError> {
    rt()?.notetaker_continue_asked(&meeting_id, confirm_private == Some(true))
}

#[command]
pub async fn get_notetaker_settings() -> Result<Value, UserError> {
    serde_json::to_value(rt()?.notetaker_settings()).map_err(UserError::internal)
}

/// Merges a patch; returns the merged settings.
#[command]
pub async fn set_notetaker_settings(patch: Value) -> Result<Value, UserError> {
    serde_json::to_value(rt()?.patch_notetaker(&patch)?).map_err(UserError::internal)
}

#[command]
pub async fn get_meeting_notes(meeting_id: String) -> Result<Option<Value>, UserError> {
    Ok(rt()?.get_notes(&meeting_id).await)
}

#[command]
pub async fn save_meeting_notes_edit(meeting_id: String, edit: NoteEdit) -> Result<Value, UserError> {
    rt()?.edit_notes(&meeting_id, edit).await
}

#[command]
pub async fn get_meeting_brief(meeting_id: String) -> Result<Option<Value>, UserError> {
    Ok(rt()?.get_brief(&meeting_id).await)
}

#[command]
pub async fn brief_start(meeting_id: String) -> Result<(), UserError> {
    rt()?.brief_start(&meeting_id)
}

#[command]
pub async fn brief_stop(meeting_id: String) -> Result<(), UserError> {
    rt()?.brief_stop(&meeting_id);
    Ok(())
}

#[command]
pub async fn brief_refresh(meeting_id: String) -> Result<(), UserError> {
    rt()?.brief_refresh(&meeting_id).await
}

/// The person saw "Automatic moved to an online model": the line goes away.
#[command]
pub async fn notetaker_dismiss_moved(meeting_id: String) -> Result<(), UserError> {
    rt()?.dismiss_moved_online(&meeting_id, false);
    Ok(())
}

#[command]
pub async fn brief_dismiss_moved(meeting_id: String) -> Result<(), UserError> {
    rt()?.dismiss_moved_online(&meeting_id, true);
    Ok(())
}

#[command]
pub async fn brief_pause(meeting_id: String) -> Result<(), UserError> {
    rt()?.brief_pause(&meeting_id)
}

#[command]
pub async fn brief_resume(meeting_id: String) -> Result<(), UserError> {
    rt()?.brief_resume(&meeting_id)
}

#[command]
pub async fn brief_continue(meeting_id: String) -> Result<(), UserError> {
    rt()?.brief_continue(&meeting_id)
}

#[command]
pub async fn get_brief_settings() -> Result<Value, UserError> {
    serde_json::to_value(rt()?.brief_settings()).map_err(UserError::internal)
}

#[command]
pub async fn set_brief_settings(patch: Value) -> Result<Value, UserError> {
    serde_json::to_value(rt()?.patch_brief(&patch)?).map_err(UserError::internal)
}

#[command]
pub async fn get_memory_settings() -> Result<Value, UserError> {
    serde_json::to_value(rt()?.memory_settings()).map_err(UserError::internal)
}

/// Merges `{provider?, model?, effort?}` (null clears: the cheapest automatic choice).
#[command]
pub async fn set_memory_settings(patch: Value) -> Result<Value, UserError> {
    serde_json::to_value(rt()?.patch_memory(&patch)?).map_err(UserError::internal)
}

/// How the last automatic suggestion run of this workspace that added nothing ended (`{meeting_id, kind, reason, reason_code, reason_params, at}`; kind: failed, skipped, nothing_new), or null.
#[command]
pub async fn get_memory_auto_run(workspace_id: String) -> Result<Value, UserError> {
    serde_json::to_value(rt()?.memory_auto_run(&workspace_id)).map_err(UserError::internal)
}

/// The person dismissed the note about an automatic suggestion run.
#[command]
pub async fn dismiss_memory_auto_run(workspace_id: String) -> Result<(), UserError> {
    rt()?.dismiss_memory_auto_run(&workspace_id);
    Ok(())
}

/// One AI call per chunk of the finished meeting; proposals come back as `suggested`. A meeting kept out of AI
/// is read only with `confirm_private` (the window asked the person first).
#[command]
pub async fn suggest_memory(workspace_id: String, meeting_id: String, confirm_private: Option<bool>) -> Result<Vec<MemoryItem>, UserError> {
    rt()?.suggest_memory_asked(&workspace_id, &meeting_id, confirm_private == Some(true)).await
}
