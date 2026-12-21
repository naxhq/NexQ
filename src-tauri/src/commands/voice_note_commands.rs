//! IPC for voice notes (`crate::voice_note`).
//!
//! Each command may make or close the note window, so each is async and does its work on a
//! blocking thread: a window made from a synchronous command deadlocks on Windows, and opening
//! the microphone can take a moment.

use tauri::{command, AppHandle};

use crate::voice_note::{self, NoteTarget, Status};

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

/// Drop the note being recorded or transcribed.
#[command]
pub async fn voice_note_cancel(app: AppHandle) {
    let _ = tauri::async_runtime::spawn_blocking(move || voice_note::cancel(&app)).await;
}

/// The card's workspace picker: the note being recorded goes to this workspace instead.
#[command]
pub async fn voice_note_set_workspace(workspace_id: String, app: AppHandle) {
    let _ = tauri::async_runtime::spawn_blocking(move || voice_note::set_workspace(&app, &workspace_id)).await;
}

#[command]
pub fn get_voice_note_status() -> Status {
    voice_note::status()
}
