//! IPC for "Find speakers" in a past meeting: whether it can run, and queuing it. The job itself is
//! `crate::diarize::past`; progress and cancel are the shared job commands.

use serde::Serialize;
use tauri::{command, State};

use crate::diarize::past::{self, SpeakersParams};
use crate::jobs::engine::JobView;
use crate::jobs::{runner, JobKind, JobStatus};
use crate::state::AppState;
use crate::user_error::UserError;

/// Whether "Find speakers" is possible for a meeting.
#[derive(Debug, Serialize)]
pub struct SpeakersInfo {
    pub available: bool,
    /// Why not (English text; `reason_code` and `reason_params` let the window say it in its own language).
    pub reason: Option<String>,
    pub reason_code: Option<String>,
    pub reason_params: Option<serde_json::Map<String, serde_json::Value>>,
    /// "find" (the lines get speakers) or "voices" (the lines keep their speakers; only voices are worked out).
    pub mode: String,
    /// The job that is already working on this meeting.
    pub running_job: Option<String>,
}

fn busy_reason(status: JobStatus) -> UserError {
    match status {
        JobStatus::Failed => UserError::new("speakers.lastTryFailed"),
        JobStatus::Interrupted => UserError::new("speakers.lastTryInterrupted"),
        _ => UserError::new("speakers.alreadyRunning"),
    }
}

/// The reason "Find speakers" is off for a meeting (if it is), the mode it would run in, and the job already on it.
fn problem(state: &AppState, meeting_id: &str) -> (Option<UserError>, String, Option<String>) {
    let running = runner::global()
        .and_then(|r| r.engine().open_jobs().into_iter().find(|j| j.kind == JobKind::Speakers && j.meeting_id.as_deref() == Some(meeting_id)).map(|j| (j.id, j.status)));
    let running_id = running.as_ref().map(|(id, _)| id.clone());
    let live_here = state.live_meeting.lock().ok().and_then(|m| m.as_ref().map(|m| m.id == meeting_id)).unwrap_or(false);
    let memory_on = state.speaker_memory.load(std::sync::atomic::Ordering::Relaxed);
    let mut mode = "find".to_string();
    let reason = if live_here {
        Some(UserError::new("speakers.meetingLive"))
    } else if crate::diarize::session::model_path(state).is_none() {
        Some(UserError::new("speakers.noModel"))
    } else if let Some((_, status)) = running {
        Some(busy_reason(status))
    } else {
        match state.database.as_ref().and_then(|db| db.lock().ok()) {
            None => Some(UserError::db_not_ready()),
            Some(db) => match past::load_facts(db.connection(), meeting_id, None) {
                Err(e) => Some(e),
                Ok(facts) => {
                    if facts.mode() == past::Mode::Voices {
                        mode = "voices".to_string();
                    }
                    past::blocked(&facts, memory_on).map(UserError::new)
                }
            },
        }
    };
    (reason, mode, running_id)
}

/// The reason "Recognize people" is off for a meeting (if it is), and the job already on it.
fn recognize_problem(state: &AppState, meeting_id: &str) -> (Option<UserError>, Option<String>) {
    let running = runner::global()
        .and_then(|r| r.engine().open_jobs().into_iter().find(|j| j.kind == JobKind::Speakers && j.meeting_id.as_deref() == Some(meeting_id)).map(|j| (j.id, j.status)));
    let running_id = running.as_ref().map(|(id, _)| id.clone());
    let live_here = state.live_meeting.lock().ok().and_then(|m| m.as_ref().map(|m| m.id == meeting_id)).unwrap_or(false);
    let memory_on = state.speaker_memory.load(std::sync::atomic::Ordering::Relaxed);
    let reason = if !memory_on {
        Some(UserError::new("speakers.memoryOff"))
    } else if live_here {
        Some(UserError::new("speakers.meetingLive"))
    } else if let Some((_, status)) = running {
        Some(busy_reason(status))
    } else {
        match state.database.as_ref().and_then(|db| db.lock().ok()) {
            None => Some(UserError::db_not_ready()),
            Some(db) => match past::load_facts(db.connection(), meeting_id, None) {
                Err(e) => Some(e),
                Ok(facts) => {
                    let prints = crate::diarize::memory::meeting_prints(db.connection(), meeting_id).unwrap_or_default();
                    match past::recognize_blocked(&facts, &prints, memory_on) {
                        Some(code) => Some(UserError::new(code)),
                        // The voices are not stored yet: the speaker model is needed to work them out.
                        None if past::needs_analysis(&facts, &prints) && crate::diarize::session::model_path(state).is_none() => Some(UserError::new("speakers.noModel")),
                        None => None,
                    }
                }
            },
        }
    };
    (reason, running_id)
}

/// Whether "Recognize people" is possible for a meeting, and why not when it is not.
#[command]
pub async fn get_recognize_info(meeting_id: String, state: State<'_, AppState>) -> Result<SpeakersInfo, UserError> {
    let (reason, running_job) = recognize_problem(&state, &meeting_id);
    Ok(SpeakersInfo {
        available: reason.is_none(),
        reason_code: reason.as_ref().map(|r| r.code.clone()),
        reason_params: reason.as_ref().map(|r| r.params.clone()).filter(|p| !p.is_empty()),
        reason: reason.map(|r| r.message),
        mode: "recognize".to_string(),
        running_job,
    })
}

/// Queues "Recognize people" for a past meeting: its speakers' voices are worked out (when they are not stored
/// yet) and matched with the people the person has named.
#[command]
pub async fn start_recognize_people(meeting_id: String, state: State<'_, AppState>) -> Result<JobView, UserError> {
    if let (Some(reason), _) = recognize_problem(&state, &meeting_id) {
        return Err(reason);
    }
    let title: String = {
        let db = state.database.as_ref().ok_or_else(UserError::db_not_ready)?;
        let db = db.lock().map_err(|_| UserError::busy())?;
        db.connection().query_row("SELECT title FROM meetings WHERE id = ?1", [&meeting_id], |r| r.get(0)).map_err(|_| UserError::new("meeting.gone"))?
    };
    let runner = runner::global().ok_or_else(|| UserError::new("speakers.jobsNotReady"))?;
    let params = SpeakersParams { meeting_id: meeting_id.clone(), title, base_version_id: None, recognize: true };
    let value = serde_json::to_value(&params).map_err(UserError::internal)?;
    let job = runner
        .engine()
        .enqueue_for_meeting(JobKind::Speakers, Some(past::PROVIDER), &value, &meeting_id)?
        .ok_or_else(|| UserError::new("speakers.alreadyRunning"))?;
    runner.wake();
    let mut view = runner.engine().view(&job);
    view.meeting_id = Some(meeting_id);
    Ok(view)
}

#[command]
pub async fn get_speakers_info(meeting_id: String, state: State<'_, AppState>) -> Result<SpeakersInfo, UserError> {
    let (reason, mode, running_job) = problem(&state, &meeting_id);
    Ok(SpeakersInfo {
        available: reason.is_none(),
        reason_code: reason.as_ref().map(|r| r.code.clone()),
        reason_params: reason.as_ref().map(|r| r.params.clone()).filter(|p| !p.is_empty()),
        reason: reason.map(|r| r.message),
        mode,
        running_job,
    })
}

/// Queues "Find speakers" for a past meeting. The result appears as a new transcript version when the job is done.
#[command]
pub async fn start_find_speakers(meeting_id: String, state: State<'_, AppState>) -> Result<JobView, UserError> {
    if let (Some(reason), _, _) = problem(&state, &meeting_id) {
        return Err(reason);
    }
    let title: String = {
        let db = state.database.as_ref().ok_or_else(UserError::db_not_ready)?;
        let db = db.lock().map_err(|_| UserError::busy())?;
        db.connection().query_row("SELECT title FROM meetings WHERE id = ?1", [&meeting_id], |r| r.get(0)).map_err(|_| UserError::new("meeting.gone"))?
    };
    let runner = runner::global().ok_or_else(|| UserError::new("speakers.jobsNotReady"))?;
    let params = SpeakersParams { meeting_id: meeting_id.clone(), title, base_version_id: None, recognize: false };
    let value = serde_json::to_value(&params).map_err(UserError::internal)?;
    let job = runner
        .engine()
        .enqueue_for_meeting(JobKind::Speakers, Some(past::PROVIDER), &value, &meeting_id)?
        .ok_or_else(|| UserError::new("speakers.alreadyRunning"))?;
    runner.wake();
    let mut view = runner.engine().view(&job);
    view.meeting_id = Some(meeting_id);
    Ok(view)
}
