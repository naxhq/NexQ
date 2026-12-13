//! Global shortcuts through the desktop portal on Wayland (see `portal_shortcuts`).
//! Everywhere else the status is `off` and the webview keeps the X11 plugin.
//! Also the command the webview holds a system-wide key with (`hold_global_shortcut`).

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

/// A press or release of a key held with [`hold_global_shortcut`], as the global-shortcut
/// plugin's own JS `register` callback gets it.
#[derive(Clone, serde::Serialize)]
pub struct HeldShortcutEvent {
    shortcut: String,
    id: u32,
    state: tauri_plugin_global_shortcut::ShortcutState,
}

/// Holds a system-wide key for the page and sends its presses and releases to `on_event`.
///
/// Same as the global-shortcut plugin's `register` command, but through the plugin's Rust
/// `on_shortcut`. The plugin's command keeps its lock while it waits for the key thread to take
/// the key, and on X11 that thread takes the same lock to deliver a press: a key pressed while
/// another one was being registered froze the app. `on_shortcut` takes the lock only once the
/// key is held. Giving a key back stays the plugin's `unregister`, which has no such wait.
#[command]
pub fn hold_global_shortcut(
    app: AppHandle,
    shortcut: String,
    on_event: tauri::ipc::Channel<HeldShortcutEvent>,
) -> Result<(), String> {
    use tauri_plugin_global_shortcut::GlobalShortcutExt;
    app.global_shortcut()
        .on_shortcut(shortcut.as_str(), move |_app, held, event| {
            let _ = on_event.send(HeldShortcutEvent { shortcut: held.into_string(), id: event.id, state: event.state });
        })
        .map_err(|e| e.to_string())
}
