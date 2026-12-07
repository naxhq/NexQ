//! Global shortcuts through the desktop portal on Wayland (see `portal_shortcuts`).
//! Everywhere else the status is `off` and the webview keeps the X11 plugin.

use tauri::{command, AppHandle};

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
