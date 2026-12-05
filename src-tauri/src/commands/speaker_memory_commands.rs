//! IPC for speaker memory ("Recognize people I've named"): the switch, the
//! People page, and what the Speakers tab needs to ask and show.
//!
//! Voiceprints never cross this boundary: the screens get names, colors,
//! counts and similarity scores, never the numbers of a voice.

use std::sync::atomic::Ordering;

use tauri::{command, AppHandle, Emitter, State};

use crate::diarize::memory::{self, Choice, PersonInfo, PersonMeeting, RenameOutcome, Resolution, SpeakerPeople};
use crate::state::AppState;
use crate::user_error::UserError;

/// Event sent to every window when people change (a rename, a merge, a forget).
pub const PEOPLE_EVENT: &str = "people_changed";

fn with_db<T>(state: &State<'_, AppState>, f: impl FnOnce(&rusqlite::Connection) -> rusqlite::Result<T>) -> Result<T, UserError> {
    let db = state.database.as_ref().ok_or_else(UserError::db_not_ready)?;
    let db = db.lock().map_err(|_| UserError::busy())?;
    f(db.connection()).map_err(UserError::db_write)
}

fn speakers_changed(app: &AppHandle, meeting_id: &str) {
    let _ = app.emit("meeting_speakers_updated", serde_json::json!({ "meeting_id": meeting_id }));
    let _ = app.emit(PEOPLE_EVENT, serde_json::json!({}));
}

/// Turns speaker memory on or off for meetings from now on. Turning it off keeps
/// what is remembered (the screen asks whether to forget it).
#[command]
pub async fn set_speaker_memory(enabled: bool, state: State<'_, AppState>) -> Result<(), UserError> {
    state.speaker_memory.store(enabled, Ordering::Relaxed);
    log::info!("Recognize people I've named: {}", if enabled { "on" } else { "off" });
    Ok(())
}

#[command]
pub async fn list_people(state: State<'_, AppState>) -> Result<Vec<PersonInfo>, UserError> {
    with_db(&state, memory::list_people)
}

#[command]
pub async fn list_person_meetings(person_id: String, state: State<'_, AppState>) -> Result<Vec<PersonMeeting>, UserError> {
    with_db(&state, |c| memory::person_meetings(c, &person_id))
}

#[command]
pub async fn rename_person(person_id: String, name: String, app: AppHandle, state: State<'_, AppState>) -> Result<bool, UserError> {
    let done = with_db(&state, |c| memory::rename_person(c, &person_id, &name))?;
    if done {
        speakers_changed(&app, "");
    }
    Ok(done)
}

#[command]
pub async fn merge_people(from: String, into: String, app: AppHandle, state: State<'_, AppState>) -> Result<bool, UserError> {
    let done = with_db(&state, |c| memory::merge_people(c, &from, &into))?;
    if done {
        speakers_changed(&app, "");
    }
    Ok(done)
}

#[command]
pub async fn forget_person(person_id: String, app: AppHandle, state: State<'_, AppState>) -> Result<bool, UserError> {
    let done = with_db(&state, |c| memory::forget_person(c, &person_id))?;
    if done {
        speakers_changed(&app, "");
    }
    Ok(done)
}

#[command]
pub async fn forget_everyone(app: AppHandle, state: State<'_, AppState>) -> Result<(), UserError> {
    with_db(&state, memory::forget_everyone)?;
    speakers_changed(&app, "");
    Ok(())
}

/// The people behind a meeting's speakers, with "John?" suggestions and the names that need a choice.
#[command]
pub async fn get_meeting_people(meeting_id: String, state: State<'_, AppState>) -> Result<Vec<SpeakerPeople>, UserError> {
    let enabled = state.speaker_memory.load(Ordering::Relaxed);
    with_db(&state, |c| memory::meeting_people(c, enabled, &meeting_id))
}

/// What renaming a speaker would do with people: who else has that name and whether to link without asking.
#[command]
pub async fn resolve_person_for_name(meeting_id: String, speaker_id: String, name: String, state: State<'_, AppState>) -> Result<Resolution, UserError> {
    let enabled = state.speaker_memory.load(Ordering::Relaxed);
    with_db(&state, |c| memory::resolve_person_for_name(c, enabled, &meeting_id, &speaker_id, &name))
}

/// Renames a speaker and teaches speaker memory the way the person chose
/// (`{ "kind": "auto" | "new" | "skip" }` or `{ "kind": "person", "person_id": "..." }`).
#[command]
pub async fn rename_speaker_as(
    meeting_id: String,
    speaker_id: String,
    new_name: String,
    choice: Choice,
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<RenameOutcome, UserError> {
    let enabled = state.speaker_memory.load(Ordering::Relaxed);
    let db = state.database.as_ref().ok_or_else(UserError::db_not_ready)?;
    let db = db.lock().map_err(|_| UserError::busy())?;
    let outcome = memory::rename_and_learn(db.connection(), enabled, &meeting_id, &speaker_id, &new_name, &choice).map_err(UserError::db_write)?;
    drop(db);
    if outcome.person_id.is_some() {
        speakers_changed(&app, &meeting_id);
    }
    Ok(outcome)
}

/// "John?" accepted.
#[command]
pub async fn confirm_speaker_suggestion(meeting_id: String, speaker_id: String, app: AppHandle, state: State<'_, AppState>) -> Result<(), UserError> {
    let enabled = state.speaker_memory.load(Ordering::Relaxed);
    let person = with_db(&state, |c| memory::confirm_suggestion(c, enabled, &meeting_id, &speaker_id))?;
    if person.is_some() {
        speakers_changed(&app, &meeting_id);
    }
    Ok(())
}

/// "John?" rejected: this voice is not John.
#[command]
pub async fn reject_speaker_suggestion(meeting_id: String, speaker_id: String, app: AppHandle, state: State<'_, AppState>) -> Result<(), UserError> {
    let enabled = state.speaker_memory.load(Ordering::Relaxed);
    let done = with_db(&state, |c| memory::reject_suggestion(c, enabled, &meeting_id, &speaker_id))?;
    if done {
        speakers_changed(&app, &meeting_id);
    }
    Ok(())
}
