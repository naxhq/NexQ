//! System-wide keys: held through the global-shortcut plugin by the backend (`global_keys`), or,
//! on Wayland, through the desktop portal (`portal_shortcuts`).

use tauri::{command, AppHandle, WebviewWindow};

/// Holds `key` for action `id` (replacing the key it had); its presses come back to this window
/// as `global_key` events. Resolves to the token `release_global_key` takes; fails when another
/// app has the key.
#[command]
pub async fn hold_global_key(id: String, key: String, window: WebviewWindow) -> Result<u64, String> {
    crate::global_keys::hold(&window, id, &key).await
}

/// Gives back the key of action `id`, if `token` is still the one its last hold got.
#[command]
pub async fn release_global_key(id: String, token: u64) {
    crate::global_keys::release(id, token);
}

/// Whether the OS would give NexQ `key` now (false: another app has it).
#[command]
pub async fn probe_global_key(key: String) -> bool {
    crate::global_keys::probe(&key).await
}

#[cfg(target_os = "linux")]
pub use crate::portal_shortcuts::{PortalShortcuts, WantedShortcut};

/// Off everywhere but Linux.
#[cfg(not(target_os = "linux"))]
pub type PortalShortcuts = serde_json::Value;
#[cfg(not(target_os = "linux"))]
pub type WantedShortcut = serde_json::Value;

#[cfg(not(target_os = "linux"))]
fn off() -> serde_json::Value {
    serde_json::json!({ "state": "off", "shortcuts": [] })
}

/// Whether the portal holds NexQ's global shortcuts, and their triggers.
#[command]
pub fn get_portal_shortcuts() -> PortalShortcuts {
    #[cfg(target_os = "linux")]
    return crate::portal_shortcuts::status();
    #[cfg(not(target_os = "linux"))]
    off()
}

/// Binds `shortcuts` through the portal, replacing an earlier binding (an
/// empty list releases every key). Returns the new status.
#[command]
pub async fn bind_portal_shortcuts(shortcuts: Vec<WantedShortcut>, app: AppHandle) -> PortalShortcuts {
    #[cfg(target_os = "linux")]
    return crate::portal_shortcuts::bind(&app, shortcuts).await;
    #[cfg(not(target_os = "linux"))]
    {
        let _ = (shortcuts, app);
        off()
    }
}
