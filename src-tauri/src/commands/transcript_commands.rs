//! IPC for what a saved meeting's transcript can be: edited line by line without
//! losing the original, kept in several versions, and made again from the
//! recording. The rules live in `crate::db::transcript_edits`,
//! `crate::db::transcript_versions` and `crate::retranscribe`.

use serde::{Deserialize, Serialize};
use tauri::{command, State};

use crate::db::transcript_edits::{self, EditStatus, LineEdit};
use crate::db::transcript_versions::{self, Version, VersionLine};
use crate::import::providers;
use crate::import::ProviderChoice;
use crate::jobs::engine::JobView;
use crate::jobs::store::JobStatus;
use crate::jobs::{runner, JobKind};
use crate::retranscribe::RetranscribeParams;
use crate::state::AppState;
use crate::user_error::UserError;

fn with_connection<T>(state: &AppState, f: impl FnOnce(&rusqlite::Connection) -> Result<T, UserError>) -> Result<T, UserError> {
    let db = state.database.as_ref().ok_or_else(UserError::db_not_ready)?;
    let guard = db.lock().map_err(|_| UserError::busy())?;
    f(guard.connection())
}

/// What read the old transcript is told to read again: the live search chunks of the
/// meeting go (they hold the old text), and the search index looks at the meeting.
pub(crate) fn reindex(state: &AppState, meeting_id: &str) {
    if let Err(e) = with_connection(state, |conn| crate::workspace::purge::purge_transcript_chunks(conn, meeting_id).map_err(UserError::from)) {
        log::warn!("transcript: the live search chunks of {meeting_id} were not cleared: {e}");
    }
    crate::workspace_chat::runtime::meeting_ended(&state.workspace_chat, meeting_id);
    // An open past-meeting session of the Claude CLI holds the old transcript.
    super::meeting_commands::past_transcript_changed(state, meeting_id);
}

/// The transcripts the meeting has, newest first (the active one is marked).
#[command]
pub async fn list_transcript_versions(meeting_id: String, state: State<'_, AppState>) -> Result<Vec<Version>, UserError> {
    with_connection(&state, |conn| transcript_versions::list(conn, &meeting_id).map_err(UserError::db_read))
}

/// The lines of one version as they read (edits applied), for the compare view.
#[command]
pub async fn get_transcript_version_lines(meeting_id: String, version_id: String, state: State<'_, AppState>) -> Result<Vec<VersionLine>, UserError> {
    with_connection(&state, |conn| transcript_versions::lines_of(conn, &meeting_id, &version_id).map_err(UserError::db_read))
}

/// Makes a version the one the meeting uses. Search and the AI read it from now on.
#[command]
pub async fn set_active_transcript_version(meeting_id: String, version_id: String, app: tauri::AppHandle, state: State<'_, AppState>) -> Result<Vec<Version>, UserError> {
    let versions = with_connection(&state, |conn| {
        transcript_versions::set_active(conn, &meeting_id, &version_id)?;
        transcript_versions::list(conn, &meeting_id).map_err(UserError::db_read)
    })?;
    // The speaker rows may have followed the version (Speakers found on this PC): every window reads them again.
    let _ = tauri::Emitter::emit(&app, "meeting_speakers_updated", serde_json::json!({ "meeting_id": meeting_id }));
    reindex(&state, &meeting_id);
    Ok(versions)
}

/// Deletes a version that is not the active one, with its lines and edits.
#[command]
pub async fn delete_transcript_version(meeting_id: String, version_id: String, state: State<'_, AppState>) -> Result<Vec<Version>, UserError> {
    with_connection(&state, |conn| {
        transcript_versions::delete(conn, &meeting_id, &version_id)?;
        transcript_versions::list(conn, &meeting_id).map_err(UserError::db_read)
    })
}

/// How many lines of the active transcript are edited or hidden, and whether the summary is older than the last edit.
#[command]
pub async fn get_transcript_edit_status(meeting_id: String, state: State<'_, AppState>) -> Result<EditStatus, UserError> {
    with_connection(&state, |conn| transcript_edits::status(conn, &meeting_id))
}

/// Edits one line (its text, its speaker, or hides it), or with no edit puts the original back.
/// The original text and time are never changed.
#[command]
pub async fn set_transcript_line_edit(meeting_id: String, segment_id: String, edit: Option<LineEdit>, state: State<'_, AppState>) -> Result<EditStatus, UserError> {
    with_connection(&state, |conn| {
        transcript_edits::set(conn, &meeting_id, &segment_id, edit.as_ref())?;
        transcript_edits::status(conn, &meeting_id)
    })
}

/// Edits several lines in one step (a line that was made of more than one saved line), all or none.
#[command]
pub async fn set_transcript_line_edits(meeting_id: String, edits: Vec<LineEditRequest>, state: State<'_, AppState>) -> Result<EditStatus, UserError> {
    with_connection(&state, |conn| {
        let tx = crate::db::immediate_tx(conn).map_err(UserError::db_write)?;
        for item in &edits {
            transcript_edits::set(&tx, &meeting_id, &item.segment_id, item.edit.as_ref())?;
        }
        tx.commit().map_err(UserError::db_write)?;
        transcript_edits::status(conn, &meeting_id)
    })
}

#[derive(Debug, Deserialize)]
pub struct LineEditRequest {
    pub segment_id: String,
    pub edit: Option<LineEdit>,
}

/// Puts every original line back.
#[command]
pub async fn restore_transcript_edits(meeting_id: String, state: State<'_, AppState>) -> Result<EditStatus, UserError> {
    let status = with_connection(&state, |conn| {
        transcript_edits::restore_all(conn, &meeting_id)?;
        transcript_edits::status(conn, &meeting_id)
    })?;
    reindex(&state, &meeting_id);
    Ok(status)
}

/// Search and the AI read the meeting's transcript again. The window asks once the user has stopped editing.
#[command]
pub async fn reindex_meeting_transcript(meeting_id: String, state: State<'_, AppState>) -> Result<(), UserError> {
    reindex(&state, &meeting_id);
    Ok(())
}

/// Whether the meeting's transcript can be made again, and how.
#[derive(Debug, Serialize)]
pub struct RetranscribeInfo {
    pub available: bool,
    /// Why not, when it is not (English text; `reason_code` and `reason_params` let the window say it in its own language).
    pub reason: Option<String>,
    pub reason_code: Option<String>,
    pub reason_params: Option<serde_json::Map<String, serde_json::Value>>,
    /// "split" (You and Them separately) or "mixed" (one track; speakers are matched by time).
    pub layout: String,
    /// The job that is already working on this meeting.
    pub running_job: Option<String>,
}

fn recording_problem(path: Option<&str>) -> Option<UserError> {
    match path {
        None => Some(UserError::new("transcript.noRecording")),
        Some(p) if !std::path::Path::new(p).is_file() => Some(UserError::new("transcript.recordingGone")),
        Some(_) => None,
    }
}

/// Why "Transcribe again" is off while a job for the meeting is still in the list.
fn busy_reason(status: JobStatus) -> UserError {
    match status {
        JobStatus::Failed => UserError::new("transcript.lastTryFailed"),
        JobStatus::Interrupted => UserError::new("transcript.lastTryInterrupted"),
        _ => UserError::new("transcript.alreadyRunning"),
    }
}

/// Whether "Transcribe again" is possible for a meeting (a recording, and no such job already running).
#[command]
pub async fn get_retranscribe_info(meeting_id: String, state: State<'_, AppState>) -> Result<RetranscribeInfo, UserError> {
    let (path, layout) = with_connection(&state, |conn| {
        let path: Option<String> = conn
            .query_row("SELECT recording_path FROM meetings WHERE id = ?1", [&meeting_id], |r| r.get(0))
            .map_err(|_| UserError::new("meeting.gone"))?;
        Ok((path, crate::db::meetings::recording_layout(conn, &meeting_id).as_str().to_string()))
    })?;
    let running_job = runner::global().and_then(|r| r.engine().open_jobs().into_iter().find(|j| j.kind == JobKind::Retranscribe && j.meeting_id.as_deref() == Some(meeting_id.as_str())).map(|j| (j.id, j.status)));
    let reason = recording_problem(path.as_deref()).or_else(|| running_job.as_ref().map(|(_, status)| busy_reason(*status)));
    let running_job = running_job.map(|(id, _)| id);
    Ok(RetranscribeInfo {
        available: reason.is_none(),
        reason_code: reason.as_ref().map(|r| r.code.clone()),
        reason_params: reason.as_ref().map(|r| r.params.clone()).filter(|p| !p.is_empty()),
        reason: reason.map(|r| r.message),
        layout,
        running_job,
    })
}

#[derive(Debug, Deserialize)]
pub struct StartRetranscribeRequest {
    pub meeting_id: String,
    /// "en-US", "fr-FR"... or "auto".
    pub language: String,
    pub you_provider: String,
    pub you_model: Option<String>,
    pub them_provider: String,
    pub them_model: Option<String>,
    /// The window asked the person first: this meeting is kept out of AI and its recording goes to a cloud speech service.
    #[serde(default)]
    pub confirm_private: Option<bool>,
}

/// The provider a retranscribe job is queued under. The queue holds one, and it decides whether
/// the job waits for a live meeting: if either side runs on this PC, the job does.
pub(crate) fn queue_provider<'a>(you: &'a str, them: &'a str) -> &'a str {
    if crate::jobs::store::is_local_provider(Some(you)) && !crate::jobs::store::is_local_provider(Some(them)) {
        you
    } else {
        them
    }
}

/// A recording that goes to a cloud service leaves this PC: for a meeting kept out of AI only after the person
/// said yes in the window (`confirmed`). A provider on this PC never needs it.
pub(crate) fn private_retranscribe_gate(
    state: &AppState,
    listed: &[providers::ImportProviderOption],
    you: &ProviderChoice,
    them: &ProviderChoice,
    confirmed: bool,
    meeting_id: &str,
) -> Result<(), UserError> {
    let uploads = |choice: &ProviderChoice| listed.iter().any(|o| o.id == choice.id && (choice.model.is_none() || o.model == choice.model) && o.uploads);
    if (uploads(you) || uploads(them)) && crate::ai_privacy::state_refuses_unconfirmed(state, confirmed, meeting_id) {
        return Err(UserError::new("privacy.needsOk"));
    }
    Ok(())
}

/// Queues the transcript to be made again from the recording. The new version appears when the job is done.
#[command]
pub async fn start_retranscribe(request: StartRetranscribeRequest, state: State<'_, AppState>) -> Result<JobView, UserError> {
    if request.language.trim().is_empty() {
        return Err(UserError::new("transcript.pickLanguage"));
    }
    let (path, title) = with_connection(&state, |conn| {
        conn.query_row("SELECT recording_path, title FROM meetings WHERE id = ?1", [&request.meeting_id], |r| Ok((r.get::<_, Option<String>>(0)?, r.get::<_, String>(1)?)))
            .map_err(|_| UserError::new("meeting.gone"))
    })?;
    if let Some(problem) = recording_problem(path.as_deref()) {
        return Err(problem);
    }
    // Each provider must be usable now: a missing key or model is said here, not after a wait.
    let inventory = providers::inventory(&state);
    let listed = providers::options(&inventory, &request.language);
    let check = |id: &str, model: &Option<String>| -> Result<ProviderChoice, UserError> {
        let choice = ProviderChoice { id: id.to_string(), model: model.clone() };
        match listed.iter().find(|o| o.id == choice.id && (choice.model.is_none() || o.model == choice.model)) {
            Some(option) if !option.available => Err(match &option.unavailable_reason {
                Some(reason) => UserError::new("transcript.providerUnavailable").with("provider", option.label.clone()).with("reason", reason.clone()),
                None => UserError::new("transcript.providerUnavailableNoReason").with("provider", option.label.clone()),
            }),
            None => Err(UserError::new("transcript.providerCannotTake")),
            Some(_) => Ok(choice),
        }
    };
    let you = check(&request.you_provider, &request.you_model)?;
    let them = check(&request.them_provider, &request.them_model)?;
    private_retranscribe_gate(&state, &listed, &you, &them, request.confirm_private == Some(true), &request.meeting_id)?;
    let runner = runner::global().ok_or_else(|| UserError::new("transcript.jobsNotReady"))?;
    let params = RetranscribeParams { meeting_id: request.meeting_id.clone(), title, language: request.language.clone(), you: you.clone(), them: them.clone() };
    let value = serde_json::to_value(&params).map_err(UserError::internal)?;
    // The look for a job already on this meeting and the insert are one transaction: a double click queues one.
    let job = runner
        .engine()
        .enqueue_for_meeting(JobKind::Retranscribe, Some(queue_provider(&you.id, &them.id)), &value, &request.meeting_id)?
        .ok_or_else(|| UserError::new("transcript.alreadyRunning"))?;
    runner.wake();
    let mut view = runner.engine().view(&job);
    view.meeting_id = Some(request.meeting_id);
    Ok(view)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_refusal_names_what_state_the_job_is_in() {
        assert_eq!(busy_reason(JobStatus::Failed).code, "transcript.lastTryFailed");
        assert_eq!(busy_reason(JobStatus::Failed).message, "The last try failed. Retry or remove it first.");
        assert_eq!(busy_reason(JobStatus::Interrupted).code, "transcript.lastTryInterrupted");
        assert_eq!(busy_reason(JobStatus::Queued).message, "This meeting is already being transcribed again.");
        assert_eq!(busy_reason(JobStatus::Running).code, "transcript.alreadyRunning");
    }

    fn option(id: &str, model: &str, uploads: bool) -> providers::ImportProviderOption {
        providers::ImportProviderOption {
            id: id.into(),
            model: Some(model.into()),
            label: id.into(),
            detail: String::new(),
            local: !uploads,
            uploads,
            diarizes: false,
            available: true,
            unavailable_reason: None,
            is_default: false,
        }
    }

    #[test]
    fn start_retranscribe_refuses_a_private_meeting_without_confirm_private_when_a_cloud_service_gets_the_recording() {
        let state = crate::ai_privacy::test_state_with_meetings();
        let listed = [option("whisper_cpp", "large-v3", false), option("deepgram", "nova-3", true)];
        let choice = |id: &str, model: &str| ProviderChoice { id: id.into(), model: Some(model.into()) };
        let (local, cloud) = (choice("whisper_cpp", "large-v3"), choice("deepgram", "nova-3"));
        let refused = Err(UserError::new("privacy.needsOk"));
        assert_eq!(private_retranscribe_gate(&state, &listed, &cloud, &cloud, false, "secret"), refused);
        assert_eq!(private_retranscribe_gate(&state, &listed, &local, &cloud, false, "secret"), refused, "one cloud side is enough");
        assert_eq!(private_retranscribe_gate(&state, &listed, &cloud, &local, false, "secret"), refused);
        assert_eq!(private_retranscribe_gate(&state, &listed, &cloud, &cloud, true, "secret"), Ok(()), "the window asked and the person said yes");
        assert_eq!(private_retranscribe_gate(&state, &listed, &cloud, &cloud, false, "open"), Ok(()), "a meeting that is not private");
        assert_eq!(private_retranscribe_gate(&state, &listed, &local, &local, false, "secret"), Ok(()), "both sides on this PC");
    }

    #[test]
    fn a_job_is_local_when_either_side_is_local() {
        use crate::jobs::store::is_local_provider;
        assert!(is_local_provider(Some(queue_provider("whisper_cpp", "deepgram"))));
        assert!(is_local_provider(Some(queue_provider("deepgram", "whisper_cpp"))));
        assert!(is_local_provider(Some(queue_provider("sherpa_onnx", "ort_streaming"))));
        assert!(!is_local_provider(Some(queue_provider("deepgram", "groq_whisper"))));
        assert_eq!(queue_provider("deepgram", "groq_whisper"), "groq_whisper");
    }

    #[test]
    fn a_meeting_without_its_recording_says_why() {
        assert!(recording_problem(None).unwrap().message.contains("no recording"));
        let missing = std::env::temp_dir().join(format!("nexq-no-such-recording-{}.ogg", std::process::id()));
        assert!(recording_problem(missing.to_str()).unwrap().message.contains("is gone"));
        let there = std::env::temp_dir().join(format!("nexq-recording-{}.ogg", std::process::id()));
        std::fs::write(&there, b"x").unwrap();
        assert!(recording_problem(there.to_str()).is_none());
        let _ = std::fs::remove_file(there);
    }
}
