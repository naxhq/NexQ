//! IPC for the custom vocabulary (Settings → Vocabulary). The lists live in the
//! database; providers read them when a meeting starts (see `crate::vocabulary`).

use tauri::{command, State};

use crate::state::AppState;
use crate::vocabulary::{self, KeytermMove, Usage};

fn with_connection<T>(state: &AppState, f: impl FnOnce(&rusqlite::Connection) -> Result<T, String>) -> Result<T, String> {
    let db = state.database.as_ref().ok_or_else(|| "The meetings file isn't open yet.".to_string())?;
    let guard = db.lock().map_err(|e| format!("Failed to lock database: {e}"))?;
    f(guard.connection())
}

/// A list's terms in order: the global list, or one workspace's.
#[command]
pub async fn get_vocabulary(workspace_id: Option<String>, state: State<'_, AppState>) -> Result<Vec<String>, String> {
    with_connection(&state, |conn| vocabulary::try_list(conn, workspace_id.as_deref()))
}

/// Saves a list (cleaned: trimmed, no repeats, nothing empty or over 100 characters)
/// and returns what was stored. It applies to the next meeting.
#[command]
pub async fn set_vocabulary(
    workspace_id: Option<String>,
    terms: Vec<String>,
    state: State<'_, AppState>,
) -> Result<Vec<String>, String> {
    with_connection(&state, |conn| vocabulary::replace(conn, workspace_id.as_deref(), &terms))
}

/// 3.4.0, once: moves the saved Deepgram keyterms to the top of the global list. The list is read and
/// replaced in one transaction (nothing another window writes in between is lost); a list that cannot
/// be read is an error, never an empty list. Returns the list, how many moved and what did not fit.
#[command]
pub async fn move_keyterms_to_vocabulary(keyterms: Vec<String>, state: State<'_, AppState>) -> Result<KeytermMove, String> {
    with_connection(&state, |conn| vocabulary::move_keyterms(conn, &keyterms))
}

/// What each provider takes of the terms a meeting in this workspace would use.
#[command]
pub async fn get_vocabulary_usage(workspace_id: Option<String>, state: State<'_, AppState>) -> Result<Usage, String> {
    let merged = with_connection(&state, |conn| Ok(vocabulary::merged_for_home(conn, workspace_id.as_deref())))?;
    let (model, own) = state
        .stt
        .as_ref()
        .and_then(|stt| stt.lock().ok().map(|r| (r.deepgram_config.model.clone(), r.deepgram_config.keyterms.clone())))
        .unwrap_or_else(|| {
            let d = crate::stt::deepgram::DeepgramConfig::default();
            (d.model, d.keyterms)
        });
    let groq_prompt = state.shared_groq_config.read().map(|c| c.prompt.clone()).unwrap_or_default();
    Ok(vocabulary::usage(&merged, &model, &own, &groq_prompt))
}
