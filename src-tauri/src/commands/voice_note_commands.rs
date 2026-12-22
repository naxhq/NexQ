//! IPC for voice notes (`crate::voice_note`).
//!
//! Each command may make or close the note window, so each is async and does its work on a
//! blocking thread: a window made from a synchronous command deadlocks on Windows, and opening
//! the microphone can take a moment.

use tauri::{command, AppHandle, State};

use crate::import::ProviderChoice;
use crate::state::AppState;
use crate::user_error::UserError;
use crate::voice_note::{self, NoteEngine, NoteTarget, RetryWith, Status};

/// The voice note key was pressed: start a note in `target`'s workspace, or save the one being recorded.
#[command]
pub async fn voice_note_toggle(target: NoteTarget, app: AppHandle) {
    let _ = tauri::async_runtime::spawn_blocking(move || voice_note::toggle(&app, target)).await;
}

/// Stop listening and save the note (the window's Save button).
#[command]
pub async fn voice_note_save(app: AppHandle) {
    let _ = tauri::async_runtime::spawn_blocking(move || voice_note::save_now(&app)).await;
}

/// Transcribe and save a note that failed again, with the engine and language chosen now.
#[command]
pub async fn voice_note_retry(settings: Option<RetryWith>, app: AppHandle) {
    let _ = tauri::async_runtime::spawn_blocking(move || voice_note::retry(&app, settings)).await;
}

/// Put a kept note's card away; the audio stays (the card's Hide during a meeting).
#[command]
pub async fn voice_note_hide(app: AppHandle) {
    let _ = tauri::async_runtime::spawn_blocking(move || voice_note::hide(&app)).await;
}

/// Close a notice (the card's Close button). A note recorded, saved or kept is left alone.
#[command]
pub async fn voice_note_dismiss(app: AppHandle) {
    let _ = tauri::async_runtime::spawn_blocking(move || voice_note::dismiss(&app)).await;
}

/// The pointer is on the card: its notice doesn't close meanwhile.
#[command]
pub fn voice_note_hold(held: bool) {
    voice_note::hold(held);
}

/// Open Settings on the speech engines, in the launcher.
#[command]
pub async fn voice_note_open_settings(app: AppHandle) {
    let _ = tauri::async_runtime::spawn_blocking(move || voice_note::open_settings(&app)).await;
}

/// Drop the note being recorded, transcribed or kept after a failure.
#[command]
pub async fn voice_note_cancel(app: AppHandle) {
    let _ = tauri::async_runtime::spawn_blocking(move || voice_note::cancel(&app)).await;
}

/// The card's workspace picker: the note being recorded goes to this workspace instead.
#[command]
pub async fn voice_note_set_workspace(workspace_id: String, app: AppHandle) {
    let _ = tauri::async_runtime::spawn_blocking(move || voice_note::set_workspace(&app, &workspace_id)).await;
}

/// The engine "Same as your meetings" uses right now, for Settings.
#[command]
pub async fn voice_note_default_engine(meeting_engine: Option<ProviderChoice>, language: String, state: State<'_, AppState>) -> Result<NoteEngine, UserError> {
    voice_note::default_engine(&state, meeting_engine.as_ref(), &language)
}

#[command]
pub fn get_voice_note_status() -> Status {
    voice_note::status()
}
