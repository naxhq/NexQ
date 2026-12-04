//! IPC for "Tell speakers apart on this PC" (Settings → Audio & Devices).
//! The model is downloaded with the shared model commands under the
//! `diarization` engine; these only carry the switch and the model's status.

use std::sync::atomic::Ordering;

use serde::Serialize;
use tauri::{command, State};

use crate::state::AppState;
use crate::user_error::UserError;
use crate::stt::local_engines::model_registry::{get_model, SPEAKER_ENGINE, SPEAKER_MODEL_ID};

/// What the setting shows about the speaker model.
#[derive(Debug, Serialize)]
pub struct SpeakerModelStatus {
    pub engine: String,
    pub model_id: String,
    pub display_name: String,
    pub size_bytes: u64,
    pub downloaded: bool,
}

/// Turns the feature on or off for meetings that start from now on.
#[command]
pub async fn set_local_diarization(enabled: bool, state: State<'_, AppState>) -> Result<(), UserError> {
    state.local_diarization.store(enabled, Ordering::Relaxed);
    log::info!("Tell speakers apart on this PC: {}", if enabled { "on" } else { "off" });
    Ok(())
}

/// The speaker model and whether it is on this PC.
#[command]
pub async fn get_speaker_model_status(state: State<'_, AppState>) -> Result<SpeakerModelStatus, UserError> {
    let def = get_model(SPEAKER_ENGINE, SPEAKER_MODEL_ID).ok_or_else(|| UserError::internal("The speaker model is not registered"))?;
    Ok(SpeakerModelStatus {
        engine: def.engine.to_string(),
        model_id: def.model_id.to_string(),
        display_name: def.display_name.to_string(),
        size_bytes: def.size_bytes,
        downloaded: crate::diarize::session::model_path(&state).is_some(),
    })
}
