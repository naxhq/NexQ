// Tauri commands for managing local STT model downloads.

use serde::Serialize;
use std::path::PathBuf;
use std::sync::atomic::Ordering;
use tauri::{command, AppHandle, Manager};
use tauri_plugin_store::StoreExt;

use crate::idle_unload::IdleTimeout;
use crate::state::AppState;
use crate::stt::local_engines::{custom_models, validate};

/// Where the frontend keeps its settings.
const STORE_FILE: &str = "config.json";
/// The saved "free idle models after" setting: minutes, 0 for never.
const IDLE_SETTING_KEY: &str = "modelIdleMinutes";

/// List all local STT engines with their models and download status.
#[command]
pub async fn list_local_stt_engines(app: AppHandle) -> Result<String, String> {
    let state = app.state::<AppState>();
    let model_mgr = state
        .model_manager
        .as_ref()
        .ok_or("Model manager not initialized")?;
    let mgr = model_mgr
        .lock()
        .map_err(|_| "Model manager lock poisoned".to_string())?;

    let engines = mgr.list_engines_with_status();
    serde_json::to_string(&engines)
        .map_err(|e| format!("Failed to serialize engine list: {}", e))
}

/// Start downloading a local STT model. Progress emitted via `model_download_progress` events.
#[command]
pub async fn download_local_stt_model(
    app: AppHandle,
    engine: String,
    model_id: String,
) -> Result<(), String> {
    let state = app.state::<AppState>();
    let model_mgr = state
        .model_manager
        .as_ref()
        .ok_or("Model manager not initialized")?;

    let mut mgr = model_mgr
        .lock()
        .map_err(|_| "Model manager lock poisoned".to_string())?;

    mgr.download_model(&engine, &model_id, app.clone())
}

/// Cancel an active model download.
#[command]
pub async fn cancel_model_download(
    app: AppHandle,
    engine: String,
    model_id: String,
) -> Result<(), String> {
    let state = app.state::<AppState>();
    let model_mgr = state
        .model_manager
        .as_ref()
        .ok_or("Model manager not initialized")?;

    let mut mgr = model_mgr
        .lock()
        .map_err(|_| "Model manager lock poisoned".to_string())?;

    mgr.cancel_download(&engine, &model_id);
    Ok(())
}

/// Delete a downloaded local STT model.
#[command]
pub async fn delete_local_stt_model(
    app: AppHandle,
    engine: String,
    model_id: String,
) -> Result<(), String> {
    let state = app.state::<AppState>();
    let model_mgr = state
        .model_manager
        .as_ref()
        .ok_or("Model manager not initialized")?;

    let mut mgr = model_mgr
        .lock()
        .map_err(|_| "Model manager lock poisoned".to_string())?;

    mgr.delete_model(&engine, &model_id)
}

/// What the page is told about a model that was added.
#[derive(Debug, Clone, Serialize)]
pub struct ImportedModel {
    pub engine: String,
    pub model_id: String,
    pub name: String,
    pub live: bool,
    /// "whisper.cpp model", "NeMo CTC"...
    pub kind: String,
}

/// Clears the single-flight flag of the heavy model checks when dropped.
struct CheckFlag<'a>(&'a std::sync::atomic::AtomicBool);

impl Drop for CheckFlag<'_> {
    fn drop(&mut self) {
        self.0.store(false, Ordering::SeqCst);
    }
}

const NOT_DURING_A_MEETING: &str =
    "Not while a meeting is running: checking a model uses the processor at full speed and would slow the live transcript. Try again after the meeting.";

/// Takes the one slot for a heavy model check, outside meetings.
fn begin_check(state: &AppState) -> Result<CheckFlag<'_>, String> {
    if state.meeting_active.load(Ordering::SeqCst) {
        return Err(NOT_DURING_A_MEETING.to_string());
    }
    if state.speed_check_running.swap(true, Ordering::SeqCst) {
        return Err("Another model check is still running. Wait for it to finish.".to_string());
    }
    Ok(CheckFlag(&state.speed_check_running))
}

fn models_dir_of(state: &AppState) -> Result<PathBuf, String> {
    let manager = state.model_manager.as_ref().ok_or("Model manager not initialized")?;
    let manager = manager.lock().map_err(|_| "Model manager lock poisoned".to_string())?;
    Ok(manager.models_dir().to_path_buf())
}

/// Adds a model from the user's own file: a whisper.cpp ggml `.bin`, or a folder with an ONNX
/// model in a layout NexQ runs. It is run on the bundled clip first; only a model that loads
/// and writes text is copied into the models folder.
#[command]
pub async fn import_custom_stt_model(app: AppHandle, path: String) -> Result<ImportedModel, String> {
    let state = app.state::<AppState>();
    let _slot = begin_check(&state)?;
    // No model is freed from memory while the check runs.
    let _lease = state.idle_unload.job_lease();
    let models_dir = models_dir_of(&state)?;
    let source = PathBuf::from(path);

    let entry = tokio::task::spawn_blocking(move || -> Result<custom_models::CustomModel, String> {
        let layout = custom_models::detect_layout(&source)?;
        validate::check_decodes(&source)
            .map_err(|e| format!("This {} did not pass the check, so it was not added. {e}", layout.label()))?;
        let name = custom_models::display_name(&source);
        let salt = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos().to_string())
            .unwrap_or_default();
        let id = custom_models::make_id(layout, &name, &salt);
        let copied = custom_models::copy_into(&models_dir, &id, layout, &source)?;
        Ok(custom_models::entry_for(id, &name, layout, copied))
    })
    .await
    .map_err(|e| format!("The check stopped unexpectedly: {e}"))??;

    let imported = ImportedModel {
        engine: entry.engine.clone(),
        model_id: entry.id.clone(),
        name: entry.name.clone(),
        live: entry.live,
        kind: entry.layout.label().to_string(),
    };
    let manager = state.model_manager.as_ref().ok_or("Model manager not initialized")?;
    let mut manager = manager.lock().map_err(|_| "Model manager lock poisoned".to_string())?;
    manager.add_custom(entry)?;
    Ok(imported)
}

/// Runs a downloaded model over the bundled ~24 s clip and says whether it keeps up live on this
/// PC. Never during a meeting.
#[command]
pub async fn check_local_model_speed(
    app: AppHandle,
    engine: String,
    model_id: String,
) -> Result<validate::SpeedCheck, String> {
    let state = app.state::<AppState>();
    let _slot = begin_check(&state)?;
    let _lease = state.idle_unload.job_lease();

    let (path, live_capable) = {
        let manager = state.model_manager.as_ref().ok_or("Model manager not initialized")?;
        let manager = manager.lock().map_err(|_| "Model manager lock poisoned".to_string())?;
        let path = manager
            .get_model_path(&engine, &model_id)
            .ok_or_else(|| "Download the model first, then check its speed.".to_string())?;
        (path, manager.is_live_capable(&engine, &model_id))
    };
    if model_id.contains("sense-voice") {
        return Err("SenseVoice runs through the sherpa-onnx offline program, so its speed cannot be checked here.".to_string());
    }

    let run = tokio::task::spawn_blocking(move || validate::run_clip(&path, &validate::speed_clip()))
        .await
        .map_err(|e| format!("The speed check stopped unexpectedly: {e}"))??;
    if state.meeting_active.load(Ordering::SeqCst) {
        return Err("A meeting started while the check was running, so the result would not be fair. Check again after the meeting.".to_string());
    }
    validate::SpeedCheck::from_run(&engine, &model_id, live_capable, &run)
}

/// Applies the "free models after" setting (minutes; 0 for never).
#[command]
pub fn set_model_idle_minutes(app: AppHandle, minutes: u32) -> Result<(), String> {
    if !matches!(minutes, 0 | 5 | 10 | 30) {
        return Err("Choose 5, 10 or 30 minutes, or never.".to_string());
    }
    app.state::<AppState>().idle_unload.set_timeout(IdleTimeout::from_setting(Some(minutes as i64)));
    Ok(())
}

/// The setting the page saved, read before the page is up. A config from before the setting
/// existed has none: 10 minutes.
pub fn saved_idle_timeout(app: &AppHandle) -> IdleTimeout {
    let saved = app.store(STORE_FILE).ok().and_then(|store| store.get(IDLE_SETTING_KEY)).and_then(|v| v.as_i64());
    IdleTimeout::from_setting(saved)
}

/// Starts the idle-model timer with the saved setting, and hands the idle manager to the
/// features that keep a model loaded between meetings.
pub fn init_idle_unload(app: &AppHandle, state: &AppState) {
    state.idle_unload.set_timeout(saved_idle_timeout(app));
    if let Some(translation) = &state.translation {
        if let Ok(mut router) = translation.lock() {
            router.set_idle_unload(state.idle_unload.clone());
        }
    }
    crate::idle_unload::spawn_timer(state.idle_unload.clone());
}
