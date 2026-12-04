use tauri::{command, State};

use crate::state::AppState;
use crate::user_error::UserError;

#[command]
pub async fn store_api_key(
    provider: String,
    key: String,
    state: State<'_, AppState>,
) -> Result<(), UserError> {
    if crate::credentials::CredentialManager::is_write_protected(&provider) {
        return Err(UserError::new("credentials.managedByNexQ"));
    }
    let cred_mgr = state
        .credentials
        .as_ref()
        .ok_or_else(UserError::not_ready)?;

    let cred = cred_mgr
        .lock()
        .map_err(|_| UserError::busy())?;

    cred.store_key(&provider, &key).map_err(|e| crate::credentials::coded(e, |e| UserError::because("credentials.writeFailed", e)))
}

#[command]
pub async fn get_api_key(
    provider: String,
    state: State<'_, AppState>,
) -> Result<Option<String>, UserError> {
    // The MAI key and the proxy password are read by the backend only (MAI
    // settings need presence, the runtime a short-lived Speech token). The
    // check normalizes like every read does, so no other spelling gets through.
    if crate::credentials::CredentialManager::is_backend_only(&provider) {
        return Ok(None);
    }
    let cred_mgr = state
        .credentials
        .as_ref()
        .ok_or_else(UserError::not_ready)?;

    let cred = cred_mgr
        .lock()
        .map_err(|_| UserError::busy())?;

    cred.get_key(&provider).map_err(|e| crate::credentials::coded(e, |e| UserError::because("credentials.readFailed", e)))
}

#[command]
pub async fn delete_api_key(
    provider: String,
    state: State<'_, AppState>,
) -> Result<(), UserError> {
    if crate::credentials::CredentialManager::is_write_protected(&provider) {
        return Err(UserError::new("credentials.managedByNexQ"));
    }
    let cred_mgr = state
        .credentials
        .as_ref()
        .ok_or_else(UserError::not_ready)?;

    let cred = cred_mgr
        .lock()
        .map_err(|_| UserError::busy())?;

    cred.delete_key(&provider).map_err(|e| crate::credentials::coded(e, |e| UserError::because("credentials.deleteFailed", e)))
}

#[command]
pub async fn has_api_key(
    provider: String,
    state: State<'_, AppState>,
) -> Result<bool, UserError> {
    let cred_mgr = state
        .credentials
        .as_ref()
        .ok_or_else(UserError::not_ready)?;

    let cred = cred_mgr
        .lock()
        .map_err(|_| UserError::busy())?;

    cred.has_key(&provider).map_err(|e| crate::credentials::coded(e, |e| UserError::because("credentials.readFailed", e)))
}
