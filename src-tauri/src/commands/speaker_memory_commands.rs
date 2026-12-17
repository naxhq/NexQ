//! IPC for speaker memory ("Recognize people I've named"): the switch, the
//! People page, and what the Speakers tab needs to ask and show.
//!
//! Voiceprints never cross this boundary: the screens get names, colors,
//! counts and similarity scores, never the numbers of a voice.

use std::sync::atomic::Ordering;

use tauri::{command, AppHandle, Emitter, State};

use crate::diarize::apply::{self, Applied, ReviewDecision};
use crate::diarize::memory::{self, Choice, PersonInfo, PersonMeeting, RenameOutcome, Resolution, SpeakerPeople};
use crate::diarize::review::{self, RecognizeReview};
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
    state.speaker_memory.store(enabled, Ordering::SeqCst);
    if !enabled {
        // A speakers job that is working now would write voices and people at its end.
        state.speaker_forget_generation.fetch_add(1, Ordering::SeqCst);
        cancel_speakers_jobs();
    }
    log::info!("Recognize people I've named: {}", if enabled { "on" } else { "off" });
    Ok(())
}

/// Stops the speakers jobs that are queued or running: what they would write at their end must not come back after
/// the people were forgotten, or the switch turned off. Call it after the database lock was released.
fn cancel_speakers_jobs() {
    let Some(runner) = crate::jobs::runner::global() else { return };
    let engine = runner.engine();
    for job in engine.open_jobs().into_iter().filter(|j| j.kind == crate::jobs::JobKind::Speakers) {
        engine.cancel(&job.id);
    }
}

/// The names matcher of the meeting that is running (none when speaker memory was off at its start).
fn live_names(state: &State<'_, AppState>) -> Option<std::sync::Arc<crate::diarize::live::NamesHook>> {
    let slot = state.live_diarizer.lock().ok()?;
    slot.as_ref().and_then(|(_, d)| d.names().cloned())
}

/// The user typed a name for a live speaker (`them:S2`, `speaker_1`): it is theirs from now on, and the
/// person with that name is not offered for another speaker.
#[command]
pub async fn live_speaker_named(speaker_id: String, name: String, state: State<'_, AppState>) -> Result<(), UserError> {
    if let Some(names) = live_names(&state) {
        names.named(&speaker_id, &name);
    }
    Ok(())
}

/// The user gave these transcript lines to someone during the meeting (`by_hand`), or took that back: the pass after
/// the meeting leaves them alone.
#[command]
pub async fn set_lines_by_hand(ids: Vec<String>, by_hand: bool, state: State<'_, AppState>) -> Result<(), UserError> {
    if let Ok(slot) = state.live_diarizer.lock() {
        if let Some((_, diarizer)) = slot.as_ref() {
            diarizer.set_lines_by_hand(ids, by_hand);
        }
    }
    Ok(())
}

/// The user said all lines of speaker `from_tag` (`S2`) are `into_tag` (`S1`, or `X1`, a person made by hand), or took
/// that back (`None`): the pass after the meeting must not undo any of it. Anything that is not such a tag is ignored.
#[command]
pub async fn set_speaker_joined(from_tag: String, into_tag: Option<String>, state: State<'_, AppState>) -> Result<(), UserError> {
    if let Ok(slot) = state.live_diarizer.lock() {
        if let Some((_, diarizer)) = slot.as_ref() {
            diarizer.set_speaker_joined(&from_tag, into_tag.as_deref());
        }
    }
    Ok(())
}

/// Every window has saved the meeting that ended: look at its speakers once more. Returns when that is done, with
/// whether a saved line or speaker changed.
#[command]
pub async fn finish_meeting_speakers(meeting_id: String, app: tauri::AppHandle) -> Result<bool, UserError> {
    Ok(crate::diarize::session::finish_meeting(&app, &meeting_id).await)
}

/// The user accepted "John?" on a live speaker. It is kept for the pass after the meeting, which links the person.
#[command]
pub async fn live_speaker_confirm(speaker_id: String, person_id: String, state: State<'_, AppState>) -> Result<(), UserError> {
    if let Some(names) = live_names(&state) {
        names.confirm(&speaker_id, &person_id);
    }
    Ok(())
}

/// The user rejected "John?" on a live speaker: it is not offered again for this voice during the meeting,
/// and the pass after the meeting teaches John that this voice is not his.
#[command]
pub async fn live_speaker_reject(speaker_id: String, person_id: String, state: State<'_, AppState>) -> Result<(), UserError> {
    if let Some(names) = live_names(&state) {
        names.reject(&speaker_id, &person_id);
    }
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
    // The counter moves under the database lock, after the forget: a job that writes under the lock sees it move.
    let done = with_db(&state, |c| {
        let done = memory::forget_person(c, &person_id);
        state.speaker_forget_generation.fetch_add(1, Ordering::SeqCst);
        done
    })?;
    cancel_speakers_jobs();
    if done {
        speakers_changed(&app, "");
    }
    Ok(done)
}

/// The review of a meeting's speakers after "Recognize people": one entry per speaker with the verdict, the best
/// matches, the names that look alike, a clip to listen to, and the pairs that sound like the same voice. Reads the
/// database only (fast, no audio).
#[command]
pub async fn get_recognize_review(meeting_id: String, state: State<'_, AppState>) -> Result<RecognizeReview, UserError> {
    let db = state.database.as_ref().ok_or_else(UserError::db_not_ready)?;
    let db = db.lock().map_err(|_| UserError::busy())?;
    review::build(db.connection(), &meeting_id)
}

/// Applies the decisions of the review in one go (`{ speaker_id, action: "person" | "new" | "merge_speaker" | "skip", ... }`)
/// and returns what changed plus an `undo_id` for `undo_recognize_people`.
#[command]
pub async fn apply_recognize_review(
    meeting_id: String,
    decisions: Vec<ReviewDecision>,
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Applied, UserError> {
    if !state.speaker_memory.load(Ordering::Relaxed) {
        return Err(UserError::new("speakers.memoryOff"));
    }
    // A running speakers job is refused inside `apply`, under this same lock (a job is queued under it too).
    let db = state.database.as_ref().ok_or_else(UserError::db_not_ready)?;
    let db = db.lock().map_err(|_| UserError::busy())?;
    let applied = apply::apply(db.connection(), &meeting_id, &decisions)?;
    drop(db);
    announce_review_change(&app, &state, &meeting_id, applied.merged > 0);
    Ok(applied)
}

/// Tells the windows and the search index that a review was applied or undone.
fn announce_review_change(app: &AppHandle, state: &State<'_, AppState>, meeting_id: &str, lines_changed: bool) {
    speakers_changed(app, meeting_id);
    if lines_changed {
        // Lines changed speaker in every version.
        let _ = app.emit("transcript_versions_changed", serde_json::json!({ "meeting_id": meeting_id }));
    }
    // The search index writes the meeting's passages with the speakers' names: read the meeting again.
    crate::commands::transcript_commands::reindex(state, meeting_id);
}

/// Takes back what `apply_recognize_review` did for `meeting_id`: the people it made, the voices it added, the
/// renames and the merges. `undo_id` is the one it returned (without one nothing is undone). Returns whether
/// anything was undone.
#[command]
pub async fn undo_recognize_people(meeting_id: String, undo_id: Option<String>, app: AppHandle, state: State<'_, AppState>) -> Result<bool, UserError> {
    let Some(undo_id) = undo_id else { return Ok(false) };
    let db = state.database.as_ref().ok_or_else(UserError::db_not_ready)?;
    let db = db.lock().map_err(|_| UserError::busy())?;
    let done = apply::undo(db.connection(), &meeting_id, &undo_id)?;
    drop(db);
    if done {
        // Merged lines may be back: tell everything that reads them.
        announce_review_change(&app, &state, &meeting_id, true);
    }
    Ok(done)
}

#[command]
pub async fn forget_everyone(app: AppHandle, state: State<'_, AppState>) -> Result<(), UserError> {
    with_db(&state, |c| {
        let done = memory::forget_everyone(c);
        state.speaker_forget_generation.fetch_add(1, Ordering::SeqCst);
        done
    })?;
    cancel_speakers_jobs();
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
    // The search index writes the meeting's passages with the speakers' names: read the meeting again.
    crate::workspace_chat::runtime::meeting_ended(&state.workspace_chat, &meeting_id);
    Ok(outcome)
}

/// "John?" accepted.
#[command]
pub async fn confirm_speaker_suggestion(meeting_id: String, speaker_id: String, app: AppHandle, state: State<'_, AppState>) -> Result<(), UserError> {
    let enabled = state.speaker_memory.load(Ordering::Relaxed);
    let person = with_db(&state, |c| memory::confirm_suggestion(c, enabled, &meeting_id, &speaker_id))?;
    if person.is_some() {
        speakers_changed(&app, &meeting_id);
        crate::workspace_chat::runtime::meeting_ended(&state.workspace_chat, &meeting_id);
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
