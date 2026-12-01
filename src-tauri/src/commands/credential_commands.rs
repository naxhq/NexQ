use tauri::{command, State};

use crate::state::AppState;

#[command]
pub async fn store_api_key(
    provider: String,
    key: String,
    state: State<'_, AppState>,
) -> Result<(), String> {
    if crate::credentials::CredentialManager::is_proxy_password(&provider) {
        return Err("The proxy password is set in Settings > General > Network".to_string());
    }
    let cred_mgr = state
        .credentials
        .as_ref()
        .ok_or_else(|| "Credential manager not initialized".to_string())?;

    let cred = cred_mgr
        .lock()
        .map_err(|e| format!("Failed to lock credential manager: {}", e))?;

    cred.store_key(&provider, &key)
}

#[command]
pub async fn get_api_key(
    provider: String,
    state: State<'_, AppState>,
) -> Result<Option<String>, String> {
    // The MAI key and the proxy password are read by the backend only (MAI
    // settings need presence, the runtime a short-lived Speech token). The
    // check normalizes like every read does, so no other spelling gets through.
    if crate::credentials::CredentialManager::is_backend_only(&provider) {
        return Ok(None);
    }
    let cred_mgr = state
        .credentials
        .as_ref()
        .ok_or_else(|| "Credential manager not initialized".to_string())?;

    let cred = cred_mgr
        .lock()
        .map_err(|e| format!("Failed to lock credential manager: {}", e))?;

    cred.get_key(&provider)
}

#[command]
pub async fn delete_api_key(
    provider: String,
    state: State<'_, AppState>,
) -> Result<(), String> {
    if crate::credentials::CredentialManager::is_proxy_password(&provider) {
        return Err("The proxy password is set in Settings > General > Network".to_string());
    }
    let cred_mgr = state
        .credentials
        .as_ref()
        .ok_or_else(|| "Credential manager not initialized".to_string())?;

    let cred = cred_mgr
        .lock()
        .map_err(|e| format!("Failed to lock credential manager: {}", e))?;

    cred.delete_key(&provider)
}

#[command]
pub async fn has_api_key(
    provider: String,
    state: State<'_, AppState>,
) -> Result<bool, String> {
    let cred_mgr = state
        .credentials
        .as_ref()
        .ok_or_else(|| "Credential manager not initialized".to_string())?;

    let cred = cred_mgr
        .lock()
        .map_err(|e| format!("Failed to lock credential manager: {}", e))?;

    cred.has_key(&provider)
}
