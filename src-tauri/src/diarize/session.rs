//! Tying local diarization to a meeting: starting the worker with the capture,
//! and the pass after the meeting.

use std::path::PathBuf;
use std::sync::atomic::Ordering;
use std::sync::Arc;
use std::time::Duration;

use tauri::{AppHandle, Emitter, Manager};

use super::cluster::{OnlineConfig, RefineConfig};
use super::live::LiveDiarizer;
use super::post;
use crate::state::AppState;
use crate::stt::local_engines::model_registry::{SPEAKER_ENGINE, SPEAKER_MODEL_ID};

/// A meeting's id and its speaker worker.
pub type MeetingDiarizer = (String, Arc<LiveDiarizer>);

/// How long the pass after the meeting waits for the worker to label the last utterance.
const FINISH_WAIT: Duration = Duration::from_secs(15);

/// Where the speaker model is, once downloaded.
pub fn model_path(state: &AppState) -> Option<PathBuf> {
    let manager = state.model_manager.as_ref()?;
    let manager = manager.lock().ok()?;
    manager.get_model_path(SPEAKER_ENGINE, SPEAKER_MODEL_ID)
}

/// Starts the worker for a meeting that is beginning, when the setting is on
/// and the model is there. The choice holds for the whole meeting.
pub fn start_for_meeting(app: &AppHandle) -> Option<Arc<LiveDiarizer>> {
    let state = app.state::<AppState>();
    if !state.local_diarization.load(Ordering::Relaxed) {
        return None;
    }
    let Some(model) = model_path(&state) else {
        crate::stt::emit_stt_debug(app, "warn", "diarize", "Tell speakers apart on this PC is on, but its speaker model is not downloaded: speakers are not told apart.");
        return None;
    };
    // The meeting's own worker keeps running across a hot-swap of the capture.
    let meeting_id = state.live_meeting.lock().ok().and_then(|m| m.as_ref().map(|m| m.id.clone())).unwrap_or_default();
    if let Ok(mut slot) = state.live_diarizer.lock() {
        match slot.as_ref() {
            Some((id, running)) if *id == meeting_id && running.is_alive() => return Some(running.clone()),
            Some((_, stale)) => stale.finish(),
            None => {}
        }
        *slot = None;
    }
    let announce = app.clone();
    let diarizer = Arc::new(LiveDiarizer::start(
        model,
        OnlineConfig::default(),
        Box::new(move |cluster| {
            // In-person meetings add each new voice as a speaker; online
            // meetings ignore the event and tell people apart by line tag.
            let payload = serde_json::json!({ "speaker_id": format!("speaker_{cluster}"), "meeting_id": "" });
            let _ = announce.emit("speaker_detected", &payload);
            log::info!("Speaker detection: a new voice (speaker {})", cluster + 1);
        }),
    ));
    if let Ok(mut slot) = state.live_diarizer.lock() {
        *slot = Some((meeting_id, diarizer.clone()));
    }
    Some(diarizer)
}

/// After the meeting: gives the worker a moment to finish, clusters the
/// meeting's voiceprints once more, and merges live speakers that were one
/// person. Runs in the background; never while another meeting is live.
pub fn after_meeting(app: &AppHandle, meeting_id: &str) {
    let state = app.state::<AppState>();
    let taken = match state.live_diarizer.lock() {
        Ok(mut slot) => slot.take(),
        Err(_) => None,
    };
    let Some((id, diarizer)) = taken else { return };
    // The worker labels its last utterance and stops.
    diarizer.finish();
    if id != meeting_id {
        return; // a leftover of another meeting
    }
    let app = app.clone();
    let meeting_id = meeting_id.to_string();
    tauri::async_runtime::spawn(async move {
        let started = std::time::Instant::now();
        while !diarizer.is_finished() && diarizer.is_alive() && started.elapsed() < FINISH_WAIT {
            tokio::time::sleep(Duration::from_millis(100)).await;
        }
        let history = diarizer.take_history();
        let state = app.state::<AppState>();
        if history.is_empty() || state.meeting_active.load(Ordering::SeqCst) {
            // A new meeting has begun: its capture owns the CPU now.
            return;
        }
        let merges = tokio::task::spawn_blocking(move || post::plan_merges(&history, RefineConfig::default())).await.unwrap_or_default();
        if merges.is_empty() {
            return;
        }
        let Some(db) = state.database.as_ref() else { return };
        let applied = match db.lock() {
            Ok(db) => post::apply_merges(db.connection(), &meeting_id, &merges),
            Err(_) => return,
        };
        match applied {
            Ok(done) if !done.is_empty() => {
                log::info!("Speaker detection: after the meeting, {} speaker(s) of {meeting_id} were found to be the same person", done.len());
                let _ = app.emit("meeting_speakers_updated", serde_json::json!({ "meeting_id": meeting_id }));
            }
            Ok(_) => {}
            Err(error) => log::warn!("Speaker detection: could not update the saved speakers: {error}"),
        }
    });
}
