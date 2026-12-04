//! Settings → General → Network: the proxy setting for every outgoing
//! connection (see `crate::net`).

use tauri::{command, AppHandle};
use tauri_plugin_store::StoreExt;

use crate::credentials::CredentialManager;
use crate::net::{self, ProxyConfig, ProxyMode};
use crate::user_error::UserError;

const STORE_FILE: &str = "config.json";
const STORE_KEY: &str = "proxy";

/// Reads the saved setting and the password. Called once at start, before any
/// connection is made. A missing or unreadable value means `system`.
pub fn init(app: &AppHandle) {
    let saved = app.store(STORE_FILE).ok().and_then(|store| store.get(STORE_KEY));
    let config = ProxyConfig::from_saved(saved.as_ref());
    let password = if config.mode == ProxyMode::Manual && !config.username.trim().is_empty() {
        CredentialManager::new().get_key(net::PASSWORD_KEY).ok().flatten()
    } else {
        None
    };
    net::init(saved.as_ref(), password);
}

/// Puts the setting in force for the next connection. A manual address that is
/// not valid is refused with a message for the user and the old setting stays.
#[command]
pub fn set_proxy_config(config: ProxyConfig) -> Result<(), UserError> {
    // The password is read at start only in manual mode; switching to manual
    // later has to load it here, or the proxy answers 407.
    net::apply_loading_password(config, || CredentialManager::new().get_key(net::PASSWORD_KEY).ok().flatten())
}

/// Saves the proxy password in the OS credential store (never in config.json).
/// An empty password removes it.
#[command]
pub fn set_proxy_password(password: String) -> Result<(), UserError> {
    let creds = CredentialManager::new();
    if password.is_empty() {
        creds.delete_key(net::PASSWORD_KEY).map_err(|e| crate::credentials::coded(e, |e| UserError::because("credentials.deleteFailed", e)))?;
        net::set_password(None);
    } else {
        creds.store_key(net::PASSWORD_KEY, &password).map_err(|e| crate::credentials::coded(e, |e| UserError::because("credentials.writeFailed", e)))?;
        net::set_password(Some(password));
    }
    Ok(())
}

/// Whether a proxy password is saved. The password itself never leaves the backend.
#[command]
pub fn has_proxy_password() -> Result<bool, UserError> {
    CredentialManager::new().has_key(net::PASSWORD_KEY).map_err(|e| crate::credentials::coded(e, |e| UserError::because("credentials.readFailed", e)))
}

/// One request to a well-known HTTPS host through the setting in force.
#[command]
pub async fn test_proxy_connection() -> net::ProxyTestResult {
    net::test_connection().await
}
