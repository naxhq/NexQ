//! Global shortcuts on Wayland, through the XDG Desktop Portal's
//! `GlobalShortcuts` interface (GNOME 48+, KDE Plasma 6).
//!
//! `tauri-plugin-global-shortcut` grabs keys through X11. Under Wayland that
//! grab goes to XWayland and only fires while an XWayland window has focus, so
//! on GNOME the keys did nothing while a native app (NexQ itself included) had
//! focus. On a Wayland session NexQ asks the portal instead, and the desktop
//! owns the keys: on the first bind GNOME and KDE show their own dialog where
//! the person confirms or changes them, and later binds reuse what they chose.
//!
//! The small interface the webview uses:
//! - **bind**: [`bind`] (re)binds the shortcuts NexQ wants, in a new session;
//! - **list**: [`status`] says whether the portal is in use and which trigger
//!   each shortcut has (the text the desktop reports, e.g. "Ctrl+M");
//! - **changed**: [`STATUS_EVENT`] carries the same status whenever it changes
//!   (a bind, or the person editing a key in the system settings).
//!
//! An activation is sent as [`ACTIVATED_EVENT`] to the NexQ window that should
//! handle it. Anywhere the portal can't be used (X11, no portal, no app id),
//! the status says so and the webview keeps the X11 plugin exactly as before.

use ashpd::desktop::global_shortcuts::{GlobalShortcuts, NewShortcut, Shortcut};
use ashpd::desktop::{CreateSessionOptions, Session};
use futures::StreamExt;
use serde::{Deserialize, Serialize};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager};

/// Event: the portal status changed (payload: [`PortalShortcuts`]).
pub const STATUS_EVENT: &str = "portal_shortcuts_changed";
/// Event: a bound shortcut was pressed (payload: [`PortalShortcutPressed`]).
pub const ACTIVATED_EVENT: &str = "portal_shortcut_pressed";

/// The desktop file the .deb and .rpm install (`/usr/share/applications/NexQ.desktop`).
const PACKAGE_APP_ID: &str = "NexQ";
/// The app id an AppImage registers, with a hidden desktop file of its own.
const APPIMAGE_APP_ID: &str = "com.nexq.app";

/// Whether the portal holds NexQ's global shortcuts.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum PortalState {
    /// Not a Wayland session, or the portal can't be used: the X11 plugin
    /// registers the keys, as before.
    Off,
    /// A Wayland session where the first bind hasn't finished yet.
    Pending,
    /// The portal holds the shortcuts in `shortcuts`.
    Active,
}

/// One bound shortcut: its id and the trigger the desktop reports for it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct BoundShortcut {
    pub id: String,
    /// As the desktop describes it ("Ctrl+M" on KDE, "Press <Control>m" on
    /// GNOME); empty when the person left the shortcut without a key.
    pub trigger: String,
}

/// The status the webview reads and gets with [`STATUS_EVENT`].
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct PortalShortcuts {
    pub state: PortalState,
    pub shortcuts: Vec<BoundShortcut>,
}

/// A shortcut NexQ asks the desktop for.
#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct WantedShortcut {
    pub id: String,
    /// What it does, in the person's language (the desktop's dialog shows it).
    pub description: String,
    /// The key NexQ suggests, in the XDG shortcuts format (`CTRL+m`).
    pub preferred_trigger: String,
}

/// Payload of [`ACTIVATED_EVENT`].
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct PortalShortcutPressed {
    pub id: String,
}

/// The ids NexQ binds, and which window handles each.
pub const TOGGLE_MEETING: &str = "toggle-meeting";
pub const SWITCH_VIEW: &str = "switch-view";
/// The voice keys: handled here, by the voice controller, without a window in between (a
/// window that answered would take the focus from the app the text is for).
pub const VOICE_DICTATE: &str = "voice-dictate";
pub const VOICE_ASK: &str = "voice-ask";

/// The voice mode a portal id stands for.
pub fn voice_mode(id: &str) -> Option<crate::voice::Mode> {
    match id {
        VOICE_DICTATE => Some(crate::voice::Mode::Dictate),
        VOICE_ASK => Some(crate::voice::Mode::Ask),
        _ => None,
    }
}

static STATUS: Mutex<PortalShortcuts> = Mutex::new(PortalShortcuts { state: PortalState::Off, shortcuts: Vec::new() });

/// The live session, with the connection it was opened on.
struct Live {
    connection: ashpd::zbus::Connection,
    session: Option<Session<GlobalShortcuts>>,
    listener: Option<tauri::async_runtime::JoinHandle<()>>,
}

static LIVE: tokio::sync::Mutex<Option<Live>> = tokio::sync::Mutex::const_new(None);

/// Whether this session is Wayland (where the X11 grab can't see native windows).
pub fn is_wayland(wayland_display: Option<&str>, session_type: Option<&str>) -> bool {
    wayland_display.is_some_and(|d| !d.is_empty()) || session_type == Some("wayland")
}

/// At start: Pending on Wayland (the launcher binds once it has loaded), Off elsewhere.
pub fn init() {
    let wayland = is_wayland(std::env::var("WAYLAND_DISPLAY").ok().as_deref(), std::env::var("XDG_SESSION_TYPE").ok().as_deref());
    set_status(None, if wayland { PortalState::Pending } else { PortalState::Off }, Vec::new());
}

/// The current status.
pub fn status() -> PortalShortcuts {
    STATUS.lock().map(|s| s.clone()).unwrap_or(PortalShortcuts { state: PortalState::Off, shortcuts: Vec::new() })
}

fn set_status(app: Option<&AppHandle>, state: PortalState, shortcuts: Vec<BoundShortcut>) {
    let next = PortalShortcuts { state, shortcuts };
    let changed = match STATUS.lock() {
        Ok(mut s) if *s != next => {
            *s = next.clone();
            true
        }
        _ => false,
    };
    if let (true, Some(app)) = (changed, app) {
        let _ = app.emit(STATUS_EVENT, next);
    }
}

/// Binds `wanted` through the portal, replacing an earlier binding (an empty
/// list releases every key). Off sessions stay Off. When the portal can't be
/// used, the status becomes Off and the webview falls back to the X11 plugin.
pub async fn bind(app: &AppHandle, wanted: Vec<WantedShortcut>) -> PortalShortcuts {
    if status().state == PortalState::Off {
        return status();
    }
    let mut live = LIVE.lock().await;
    // One session at a time: the old one's keys go back to the desktop first.
    if let Some(old) = live.as_mut() {
        if let Some(task) = old.listener.take() {
            task.abort();
        }
        if let Some(session) = old.session.take() {
            let _ = session.close().await;
        }
    }
    if live.is_none() {
        match connect().await {
            Ok(connection) => *live = Some(Live { connection, session: None, listener: None }),
            Err(e) => {
                log::warn!("Global shortcuts: the portal can't be used ({e}); keeping the X11 shortcuts");
                set_status(Some(app), PortalState::Off, Vec::new());
                return status();
            }
        }
    }
    let Some(current) = live.as_mut() else { return status() };
    if wanted.is_empty() {
        set_status(Some(app), PortalState::Active, Vec::new());
        return status();
    }
    match open(app, &current.connection, &wanted).await {
        Ok((session, listener, bound)) => {
            log::info!("Global shortcuts: bound through the portal: {}", describe(&bound));
            current.session = Some(session);
            current.listener = Some(listener);
            set_status(Some(app), PortalState::Active, bound);
        }
        Err(Opened::Declined) => {
            // The person cancelled the desktop's dialog: no key, and no X11 grab either.
            log::info!("Global shortcuts: the desktop's dialog was cancelled; no global keys this session");
            set_status(Some(app), PortalState::Active, Vec::new());
        }
        Err(Opened::Failed(e)) => {
            log::warn!("Global shortcuts: binding through the portal failed ({e}); keeping the X11 shortcuts");
            set_status(Some(app), PortalState::Off, Vec::new());
        }
    }
    status()
}

fn describe(bound: &[BoundShortcut]) -> String {
    bound.iter().map(|b| format!("{} = {}", b.id, if b.trigger.is_empty() { "(no key)" } else { &b.trigger })).collect::<Vec<_>>().join(", ")
}

/// A session bus connection registered with the portal under NexQ's app id
/// (the portal refuses an app without one, and keeps the person's choices by it).
async fn connect() -> Result<ashpd::zbus::Connection, String> {
    let connection = ashpd::zbus::Connection::session().await.map_err(|e| e.to_string())?;
    let portal = GlobalShortcuts::with_connection(connection.clone()).await.map_err(|e| e.to_string())?;
    if portal.version() == 0 {
        return Err("no GlobalShortcuts portal".into());
    }
    register_app(&connection).await?;
    Ok(connection)
}

/// Register `connection` with the portal under NexQ's app id: the installed package's, else
/// (an AppImage that isn't installed) a hidden desktop file of its own. Every portal NexQ
/// uses (here, and the RemoteDesktop session of voice dictation) needs it first.
pub(crate) async fn register_app(connection: &ashpd::zbus::Connection) -> Result<(), String> {
    if register(connection, PACKAGE_APP_ID).await.is_ok() {
        return Ok(());
    }
    // An AppImage that isn't installed has no desktop file: it gets a hidden one of its own.
    let Some(appimage) = std::env::var_os("APPIMAGE") else {
        return Err(format!("no {PACKAGE_APP_ID}.desktop is installed"));
    };
    let file = applications_dir().ok_or("no applications folder")?.join(format!("{APPIMAGE_APP_ID}.desktop"));
    write_if_changed(&file, &appimage_desktop_entry(&appimage.to_string_lossy())).map_err(|e| format!("{}: {e}", file.display()))?;
    register(connection, APPIMAGE_APP_ID).await
}

/// `org.freedesktop.host.portal.Registry.Register` on `connection`.
async fn register(connection: &ashpd::zbus::Connection, app_id: &str) -> Result<(), String> {
    let options: std::collections::HashMap<&str, ashpd::zbus::zvariant::OwnedValue> = Default::default();
    connection
        .call_method(
            Some("org.freedesktop.portal.Desktop"),
            "/org/freedesktop/portal/desktop",
            Some("org.freedesktop.host.portal.Registry"),
            "Register",
            &(app_id, options),
        )
        .await
        .map(|_| ())
        .map_err(|e| e.to_string())
}

/// `$XDG_DATA_HOME/applications`, else `~/.local/share/applications`.
fn applications_dir() -> Option<std::path::PathBuf> {
    let base = std::env::var_os("XDG_DATA_HOME")
        .filter(|v| !v.is_empty())
        .map(std::path::PathBuf::from)
        .or_else(|| std::env::var_os("HOME").map(|h| std::path::PathBuf::from(h).join(".local").join("share")))?;
    Some(base.join("applications"))
}

/// A desktop entry that names the AppImage for the portal, hidden from menus
/// so it never adds a second NexQ next to an installed one.
pub fn appimage_desktop_entry(appimage: &str) -> String {
    let exec = appimage.replace('\\', "\\\\").replace('"', "\\\"");
    format!(
        "[Desktop Entry]\nType=Application\nName=NexQ\nComment=Lets the desktop keep NexQ's global shortcuts\nExec=\"{exec}\"\nIcon=nexq\nTerminal=false\nNoDisplay=true\nStartupWMClass=nexq\n"
    )
}

fn write_if_changed(path: &std::path::Path, text: &str) -> std::io::Result<()> {
    if std::fs::read_to_string(path).is_ok_and(|old| old == text) {
        return Ok(());
    }
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir)?;
    }
    std::fs::write(path, text)
}

enum Opened {
    /// The person cancelled the desktop's dialog.
    Declined,
    Failed(String),
}

/// A new session with `wanted` bound, and the task that listens to it.
async fn open(
    app: &AppHandle,
    connection: &ashpd::zbus::Connection,
    wanted: &[WantedShortcut],
) -> Result<(Session<GlobalShortcuts>, tauri::async_runtime::JoinHandle<()>, Vec<BoundShortcut>), Opened> {
    let failed = |e: ashpd::Error| Opened::Failed(e.to_string());
    let portal = GlobalShortcuts::with_connection(connection.clone()).await.map_err(failed)?;
    let session = portal.create_session(CreateSessionOptions::default()).await.map_err(failed)?;
    let shortcuts: Vec<NewShortcut> = wanted
        .iter()
        .map(|w| NewShortcut::new(w.id.clone(), w.description.clone()).preferred_trigger(Some(w.preferred_trigger.as_str())))
        .collect();
    // Listen before binding, so no press after the dialog is missed.
    let activated = portal.receive_activated().await.map_err(failed)?;
    // Releases: the voice keys' hold-to-talk.
    let deactivated = portal.receive_deactivated().await.map_err(failed)?;
    let changed = portal.receive_shortcuts_changed().await.map_err(failed)?;
    // The desktop's dialog opens over NexQ (GNOME otherwise puts it behind the window).
    let parent = parent_window(app).await;
    log::info!("Global shortcuts: binding {} shortcut(s){}", shortcuts.len(), if parent.is_some() { " over the launcher window" } else { "" });
    let response = portal.bind_shortcuts(&session, &shortcuts, parent.as_ref(), Default::default()).await.map_err(failed)?.response();
    let bound = match response {
        Ok(r) => bound_shortcuts(r.shortcuts()),
        Err(ashpd::Error::Response(ashpd::desktop::ResponseError::Cancelled)) => {
            let _ = session.close().await;
            return Err(Opened::Declined);
        }
        Err(e) => {
            let _ = session.close().await;
            return Err(failed(e));
        }
    };
    // The session's object path (ashpd only exposes it through Serialize): signals of
    // an earlier session of this connection are ignored.
    let path = serde_json::to_value(&session).ok().and_then(|v| v.as_str().map(str::to_string)).unwrap_or_default();
    let app = app.clone();
    let listener = tauri::async_runtime::spawn(async move {
        let mut activated = activated.fuse();
        let mut deactivated = deactivated.fuse();
        let mut changed = changed.fuse();
        loop {
            // Presses first: both signals come over one connection in order, so when a release is
            // ready its press already is, and hold-to-talk needs the press handled first.
            futures::select_biased! {
                a = activated.next() => match a {
                    Some(a) if a.session_handle().as_str() == path => {
                        let token = a.options().get("activation_token").and_then(|v| String::try_from(v.try_clone().ok()?).ok());
                        pressed(&app, a.shortcut_id(), token);
                    }
                    Some(_) => {}
                    None => break,
                },
                d = deactivated.next() => match d {
                    Some(d) if d.session_handle().as_str() == path => {
                        if let Some(mode) = voice_mode(d.shortcut_id()) {
                            crate::voice::input(&app, crate::voice::Input::Key(mode, crate::voice::keys::KeyEvent::Release));
                        }
                    }
                    Some(_) => {}
                    None => break,
                },
                c = changed.next() => match c {
                    Some(c) if c.session_handle().as_str() == path => {
                        let bound = bound_shortcuts(c.shortcuts());
                        log::info!("Global shortcuts: changed in the system settings: {}", describe(&bound));
                        set_status(Some(&app), PortalState::Active, bound);
                    }
                    Some(_) => {}
                    None => break,
                },
            }
        }
    });
    Ok((session, listener, bound))
}

/// The launcher window as the parent of a portal dialog: an xdg-foreign handle GTK
/// exports for it (GTK 3.22+). None when it isn't shown or not on Wayland.
async fn parent_window(app: &AppHandle) -> Option<ashpd::WindowIdentifier> {
    use std::ffi::{c_char, c_int, c_void, CStr};
    type Slot = Option<tokio::sync::oneshot::Sender<String>>;

    extern "C" {
        fn gdk_wayland_window_export_handle(
            window: *mut gtk::gdk::ffi::GdkWindow,
            callback: extern "C" fn(*mut gtk::gdk::ffi::GdkWindow, *const c_char, *mut c_void),
            user_data: *mut c_void,
            destroy: Option<extern "C" fn(*mut c_void)>,
        ) -> c_int;
    }
    extern "C" fn exported(_window: *mut gtk::gdk::ffi::GdkWindow, handle: *const c_char, data: *mut c_void) {
        // SAFETY: `data` is the Slot boxed below, alive until `release` runs.
        let slot = unsafe { &mut *(data as *mut Slot) };
        if let (Some(tx), false) = (slot.take(), handle.is_null()) {
            // SAFETY: GDK passes a NUL-terminated handle string.
            let _ = tx.send(unsafe { CStr::from_ptr(handle) }.to_string_lossy().into_owned());
        }
    }
    extern "C" fn release(data: *mut c_void) {
        // SAFETY: GDK calls this once, with the pointer from Box::into_raw.
        drop(unsafe { Box::from_raw(data as *mut Slot) });
    }

    // The launcher starts hidden and the webview shows it once placed: wait for that.
    let launcher = app.get_webview_window("launcher")?;
    for _ in 0..25 {
        if launcher.is_visible().unwrap_or(false) {
            break;
        }
        tokio::time::sleep(std::time::Duration::from_millis(200)).await;
    }
    let (tx, rx) = tokio::sync::oneshot::channel::<String>();
    let handle = app.clone();
    app.run_on_main_thread(move || {
        use gtk::glib::translate::ToGlibPtr;
        use gtk::prelude::WidgetExt;
        let Some(window) = handle.get_webview_window("launcher") else { return };
        if !window.is_visible().unwrap_or(false) {
            return;
        }
        let Some(gdk_window) = window.gtk_window().ok().and_then(|w| w.window()) else { return };
        let slot = Box::into_raw(Box::new(Some(tx)));
        // SAFETY: a live GdkWindow on the main thread; GDK owns `slot` once this
        // returns TRUE (it calls `release`), we free it when it returns FALSE.
        let ok = unsafe { gdk_wayland_window_export_handle(gdk_window.to_glib_none().0, exported, slot as *mut c_void, Some(release)) };
        if ok == 0 {
            drop(unsafe { Box::from_raw(slot) });
        }
    })
    .ok()?;
    let handle = tokio::time::timeout(std::time::Duration::from_secs(2), rx).await.ok()?.ok()?;
    Some(ashpd::WindowIdentifier::from_xdg_foreign_exported(handle))
}

fn bound_shortcuts(shortcuts: &[Shortcut]) -> Vec<BoundShortcut> {
    shortcuts.iter().map(|s| BoundShortcut { id: s.id().to_string(), trigger: s.trigger_description().to_string() }).collect()
}

/// Which window handles a press: Start/End meeting is the launcher's (it owns
/// the meeting flow). Switch view goes to the NexQ window that has focus, so a
/// focused editor can keep Ctrl+B as bold, else to the launcher.
pub fn target_window(id: &str, focused: Option<&str>) -> &'static str {
    match (id, focused) {
        (TOGGLE_MEETING, _) => "launcher",
        (SWITCH_VIEW, Some("overlay")) => "overlay",
        _ => "launcher",
    }
}

fn pressed(app: &AppHandle, id: &str, token: Option<String>) {
    if let Some(mode) = voice_mode(id) {
        crate::voice::input(app, crate::voice::Input::Key(mode, crate::voice::keys::KeyEvent::Press));
        return;
    }
    let focused = app.webview_windows().into_iter().find(|(_, w)| w.is_focused().unwrap_or(false)).map(|(label, _)| label);
    let target = target_window(id, focused.as_deref());
    // The desktop's activation token lets the window that answers come to the
    // front (GNOME otherwise shows a "NexQ is ready" notice instead).
    if let Some(token) = token {
        let handle = app.clone();
        let _ = app.run_on_main_thread(move || {
            use gtk::prelude::GtkWindowExt;
            for window in handle.webview_windows().values() {
                if let Ok(gtk_window) = window.gtk_window() {
                    gtk_window.set_startup_id(&token);
                }
            }
        });
    }
    let _ = app.emit_to(target, ACTIVATED_EVENT, PortalShortcutPressed { id: id.to_string() });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_wayland_session_uses_the_portal() {
        assert!(is_wayland(Some("wayland-0"), Some("wayland")));
        assert!(is_wayland(Some("wayland-0"), None));
        assert!(is_wayland(None, Some("wayland")));
        assert!(!is_wayland(None, Some("x11")));
        assert!(!is_wayland(Some(""), None));
        assert!(!is_wayland(None, None));
    }

    #[test]
    fn a_press_goes_to_the_window_that_handles_it() {
        // Start/End meeting is always the launcher's.
        assert_eq!(target_window(TOGGLE_MEETING, Some("overlay")), "launcher");
        assert_eq!(target_window(TOGGLE_MEETING, None), "launcher");
        // Switch view: the focused NexQ window, so its editor can keep Ctrl+B.
        assert_eq!(target_window(SWITCH_VIEW, Some("overlay")), "overlay");
        assert_eq!(target_window(SWITCH_VIEW, Some("launcher")), "launcher");
        assert_eq!(target_window(SWITCH_VIEW, None), "launcher");
        // A window NexQ doesn't route to (the dev log) leaves it to the launcher.
        assert_eq!(target_window(SWITCH_VIEW, Some("devlog")), "launcher");
    }

    #[test]
    fn the_appimage_entry_is_hidden_and_quotes_its_path() {
        let entry = appimage_desktop_entry("/home/a b/NexQ \"x\".AppImage");
        assert!(entry.starts_with("[Desktop Entry]\n"));
        assert!(entry.contains("\nNoDisplay=true\n"), "never a second NexQ in the menus");
        assert!(entry.contains("\nExec=\"/home/a b/NexQ \\\"x\\\".AppImage\"\n"), "{entry}");
    }

    #[test]
    fn the_status_the_webview_reads() {
        let status = PortalShortcuts {
            state: PortalState::Active,
            shortcuts: vec![
                BoundShortcut { id: TOGGLE_MEETING.into(), trigger: "Ctrl+M".into() },
                BoundShortcut { id: SWITCH_VIEW.into(), trigger: String::new() },
            ],
        };
        crate::contract::check("portal_shortcuts_changed", &status);
        crate::contract::check("portal_shortcut_pressed", &PortalShortcutPressed { id: TOGGLE_MEETING.into() });
        let wanted: Vec<WantedShortcut> = crate::contract::input("bind_portal_shortcuts", "shortcuts");
        assert_eq!(wanted[0].preferred_trigger, "CTRL+m");
    }
}
