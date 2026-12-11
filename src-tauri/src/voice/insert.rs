//! Puts dictated text where the person is: on the clipboard (always: it stays there, so it can
//! be pasted again), then into the app that has the focus, by pressing the paste keys for them.
//!
//! The paste keys, pressed once the keys that stopped the take are let go (Ctrl+Alt still down
//! would turn Ctrl+V into Ctrl+Alt+V, AltGr+V on Windows):
//! - Windows: Ctrl+V (the V virtual key, which the layout maps). macOS: ⌘ with the key in V's
//!   place (what macOS itself falls back to for ⌘ shortcuts on a Cyrillic or Greek layout);
//!   needs the Accessibility permission.
//! - Linux: Shift+Insert, with the text on both the clipboard and the primary selection. It
//!   pastes in terminals (where Ctrl+V doesn't), Qt, GTK, Electron and the browsers alike.
//!   X11 presses it through XTest. Wayland lets no app press keys for another, so it goes
//!   through the desktop's RemoteDesktop portal (the desktop asks once; the grant is kept), and
//!   `ydotool` or `wtype` when they are installed and the portal can't.
//!
//! When no way works the text is still on the clipboard and the pill says so.

use std::sync::Mutex;
use std::time::Duration;

use serde::Serialize;

/// How the text reached the person.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Delivered {
    /// Pasted into the app (and on the clipboard).
    Typed,
    /// On the clipboard only.
    Copied,
}

/// Why the paste keys couldn't be pressed (the text is on the clipboard).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum PasteBlock {
    /// macOS: NexQ isn't allowed to control the computer (Accessibility).
    Accessibility,
    /// Wayland: the desktop refused to let NexQ press keys, and no tool is installed.
    WaylandDenied,
    /// Wayland: no portal and no tool to press keys.
    WaylandNoWay,
    /// Anything else (logged).
    Failed,
}

/// Longest wait for the keys that stopped the take to be let go (a release the desktop never sent).
const KEYS_UP_WAIT: Duration = Duration::from_millis(600);
/// Once they are up: time for the target app to have the focus back.
const SETTLE: Duration = Duration::from_millis(40);

/// The clipboard is kept for the life of the app: on Linux its owner serves the text to the
/// apps that paste it, and dropping it would empty the clipboard.
static CLIPBOARD: Mutex<Option<arboard::Clipboard>> = Mutex::new(None);

/// Puts `text` on the clipboard (and, on Linux, on the primary selection Shift+Insert reads in some apps).
pub fn copy(text: &str) -> Result<(), String> {
    let mut guard = CLIPBOARD.lock().unwrap_or_else(|e| e.into_inner());
    if guard.is_none() {
        *guard = Some(arboard::Clipboard::new().map_err(|e| format!("no clipboard: {e}"))?);
    }
    let clipboard = guard.as_mut().expect("set above");
    clipboard.set_text(text.to_string()).map_err(|e| format!("couldn't set the clipboard: {e}"))?;
    #[cfg(target_os = "linux")]
    {
        use arboard::{LinuxClipboardKind, SetExtLinux};
        if let Err(e) = clipboard.set().clipboard(LinuxClipboardKind::Primary).text(text.to_string()) {
            log::debug!("Voice: couldn't set the primary selection: {e}");
        }
    }
    Ok(())
}

/// Copies `text`, then pastes it into the focused app when `paste` is on, once `key_down` (the
/// shortcut that stopped the take) and every modifier key are let go, unless `wanted` says the
/// text is no longer wanted by then (the take was cancelled while it waited).
pub async fn deliver(text: &str, paste: bool, key_down: impl Fn() -> bool, wanted: impl Fn() -> bool) -> Result<(Delivered, Option<PasteBlock>), String> {
    copy(text)?;
    if !paste {
        return Ok((Delivered::Copied, None));
    }
    let waited = std::time::Instant::now();
    while (key_down() || modifiers_down()) && waited.elapsed() < KEYS_UP_WAIT {
        tokio::time::sleep(Duration::from_millis(8)).await;
    }
    tokio::time::sleep(SETTLE).await;
    if !wanted() {
        return Ok((Delivered::Copied, None));
    }
    match press_paste().await {
        Ok(()) => Ok((Delivered::Typed, None)),
        Err(block) => Ok((Delivered::Copied, Some(block))),
    }
}

/// Gets pasting ready while the person speaks: on Wayland, the desktop's session for pressing
/// keys is opened when the desktop already said yes (it would otherwise open at the first paste).
pub async fn warm_up() {
    #[cfg(target_os = "linux")]
    if crate::linux_capture::desktop() != crate::linux_capture::Desktop::X11 && wayland::has_grant() {
        if let Err(e) = wayland::connect_session().await {
            log::debug!("Voice: the paste session didn't open ahead ({e})");
        }
    }
}

/// Whether a modifier key (Shift, Ctrl, Alt, the Windows or ⌘ key) is down. Linux has no way to tell
/// on Wayland: there the shortcut's own release is waited for.
fn modifiers_down() -> bool {
    #[cfg(target_os = "windows")]
    {
        #[link(name = "user32")]
        extern "system" {
            fn GetAsyncKeyState(key: i32) -> i16;
        }
        // VK_SHIFT, VK_CONTROL, VK_MENU (Alt), VK_LWIN, VK_RWIN: the high bit says down.
        return [0x10, 0x11, 0x12, 0x5B, 0x5C].into_iter().any(|vk| unsafe { GetAsyncKeyState(vk) } < 0);
    }
    #[cfg(target_os = "macos")]
    {
        #[link(name = "CoreGraphics", kind = "framework")]
        extern "C" {
            fn CGEventSourceFlagsState(state: i32) -> u64;
        }
        const HID_SYSTEM_STATE: i32 = 1;
        // Shift, Control, Option, Command.
        const MODIFIERS: u64 = 0x0002_0000 | 0x0004_0000 | 0x0008_0000 | 0x0010_0000;
        return unsafe { CGEventSourceFlagsState(HID_SYSTEM_STATE) } & MODIFIERS != 0;
    }
    #[allow(unreachable_code)]
    false
}

#[cfg(any(target_os = "windows", target_os = "macos"))]
async fn press_paste() -> Result<(), PasteBlock> {
    tokio::task::spawn_blocking(enigo_paste).await.map_err(|_| PasteBlock::Failed)?
}

#[cfg(any(target_os = "windows", target_os = "macos", target_os = "linux"))]
fn enigo_paste() -> Result<(), PasteBlock> {
    use enigo::{Direction, Enigo, Key, Keyboard, Settings};
    #[cfg(target_os = "macos")]
    if !macos_trusted() {
        return Err(PasteBlock::Accessibility);
    }
    let mut enigo = Enigo::new(&Settings::default()).map_err(|e| {
        log::warn!("Voice: no keyboard to press the paste keys: {e}");
        PasteBlock::Failed
    })?;
    #[cfg(target_os = "windows")]
    let (modifier, key) = (Key::Control, Key::V);
    // The key that types "v" with ⌘ on this layout, by its code: a letter would be looked up by
    // enigo, and a layout without it gave the key of A. Where V is on a US keyboard is not enough:
    // on Dvorak that key types "." and ⌘. cancels.
    #[cfg(target_os = "macos")]
    let (modifier, key) = (Key::Meta, Key::Other(u32::from(crate::keyboard_layout::paste_key_code())));
    #[cfg(target_os = "linux")]
    let (modifier, key) = (Key::Shift, Key::Insert);
    let press = |enigo: &mut Enigo| -> enigo::InputResult<()> {
        enigo.key(modifier, Direction::Press)?;
        std::thread::sleep(Duration::from_millis(12));
        let result = enigo.key(key, Direction::Click);
        std::thread::sleep(Duration::from_millis(12));
        enigo.key(modifier, Direction::Release)?;
        result
    };
    press(&mut enigo).map_err(|e| {
        log::warn!("Voice: pressing the paste keys failed: {e}");
        PasteBlock::Failed
    })
}

#[cfg(target_os = "macos")]
fn macos_trusted() -> bool {
    #[link(name = "ApplicationServices", kind = "framework")]
    extern "C" {
        fn AXIsProcessTrusted() -> bool;
    }
    unsafe { AXIsProcessTrusted() }
}

#[cfg(target_os = "linux")]
async fn press_paste() -> Result<(), PasteBlock> {
    use crate::linux_capture::{desktop, Desktop};
    if desktop() == Desktop::X11 {
        return tokio::task::spawn_blocking(enigo_paste).await.map_err(|_| PasteBlock::Failed)?;
    }
    let portal = wayland::portal_paste().await;
    match portal {
        Ok(()) => return Ok(()),
        Err(ref e) => log::info!("Voice: the RemoteDesktop portal didn't paste ({e}); trying the installed tools"),
    }
    if tokio::task::spawn_blocking(wayland::tool_paste).await.unwrap_or(false) {
        return Ok(());
    }
    Err(match portal {
        Err(wayland::PortalError::Denied) => PasteBlock::WaylandDenied,
        _ => PasteBlock::WaylandNoWay,
    })
}

#[cfg(not(any(target_os = "windows", target_os = "macos", target_os = "linux")))]
async fn press_paste() -> Result<(), PasteBlock> {
    Err(PasteBlock::Failed)
}

/// Whether pasting works without asking on this desktop (the settings page shows the setup
/// step only where it doesn't).
#[derive(Debug, Clone, Serialize)]
pub struct PasteSupport {
    /// "native" (Windows, macOS, X11), "portal" (Wayland with the RemoteDesktop portal), "tool"
    /// (Wayland, ydotool or wtype), "none".
    pub method: String,
    /// Wayland: the desktop has already said yes (a saved grant).
    pub granted: bool,
    /// macOS: the Accessibility permission is missing.
    pub needs_accessibility: bool,
    /// GNOME on Wayland: compositor controls floating window placement and always-on-top stacking.
    pub gnome_wayland: bool,
}

pub async fn support() -> PasteSupport {
    #[cfg(target_os = "macos")]
    {
        return PasteSupport { method: "native".into(), granted: true, needs_accessibility: !macos_trusted(), gnome_wayland: false };
    }
    #[cfg(target_os = "windows")]
    {
        return PasteSupport { method: "native".into(), granted: true, needs_accessibility: false, gnome_wayland: false };
    }
    #[cfg(target_os = "linux")]
    {
        use crate::linux_capture::{desktop, Desktop};
        let d = desktop();
        let gnome_wayland = d == Desktop::Gnome;
        if d == Desktop::X11 {
            return PasteSupport { method: "native".into(), granted: true, needs_accessibility: false, gnome_wayland: false };
        }
        if wayland::portal_available().await {
            return PasteSupport { method: "portal".into(), granted: wayland::has_grant(), needs_accessibility: false, gnome_wayland };
        }
        let tool = tokio::task::spawn_blocking(wayland::tool_installed).await.unwrap_or(false);
        return PasteSupport { method: if tool { "tool" } else { "none" }.into(), granted: tool, needs_accessibility: false, gnome_wayland };
    }
    #[allow(unreachable_code)]
    PasteSupport { method: "none".into(), granted: false, needs_accessibility: false, gnome_wayland: false }
}

/// Ask the desktop for the paste permission now (Settings' "Set up" button), so the first
/// dictation doesn't stop on the desktop's question.
pub async fn prepare() -> Result<bool, String> {
    #[cfg(target_os = "linux")]
    {
        return wayland::connect_session().await.map(|_| true).map_err(|e| e.to_string());
    }
    #[allow(unreachable_code)]
    Ok(true)
}

#[cfg(target_os = "linux")]
mod wayland {
    //! Pressing Shift+Insert on Wayland.

    use std::path::PathBuf;
    use std::process::Command;
    use std::time::Duration;

    use ashpd::desktop::remote_desktop::{DeviceType, KeyState, RemoteDesktop, SelectDevicesOptions};
    use ashpd::desktop::{PersistMode, Session};

    const SHIFT_L: i32 = 0xffe1;
    const INSERT: i32 = 0xff63;

    #[derive(Debug)]
    pub enum PortalError {
        Unavailable(String),
        Denied,
        Failed(String),
    }

    impl std::fmt::Display for PortalError {
        fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
            match self {
                PortalError::Unavailable(e) => write!(f, "no RemoteDesktop portal: {e}"),
                PortalError::Denied => write!(f, "the desktop said no"),
                PortalError::Failed(e) => write!(f, "{e}"),
            }
        }
    }

    struct Live {
        portal: RemoteDesktop,
        session: Session<RemoteDesktop>,
    }

    /// The session, kept open between dictations close together: every paste is then instant. The
    /// desktop asks only once (the grant is kept), so reopening it later costs a moment, not a question.
    static LIVE: tokio::sync::Mutex<Option<Live>> = tokio::sync::Mutex::const_new(None);

    /// An unused session is closed after this: GNOME shows a "being controlled" mark while one is open.
    const KEEP_OPEN: Duration = Duration::from_secs(90);

    /// Counts the uses of the session: a close planned before a newer use does nothing.
    static USES: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);

    /// The session was just used (or opened): it closes after [`KEEP_OPEN`] unless used again.
    fn close_when_idle() {
        let me = USES.fetch_add(1, std::sync::atomic::Ordering::SeqCst) + 1;
        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(KEEP_OPEN).await;
            if USES.load(std::sync::atomic::Ordering::SeqCst) != me {
                return;
            }
            if let Some(live) = LIVE.lock().await.take() {
                let _ = live.session.close().await;
                log::debug!("Voice: the paste session closed (unused)");
            }
        });
    }

    /// The grant the desktop gave, so the next start of NexQ doesn't ask again.
    fn token_path() -> PathBuf {
        crate::app_paths::data_dir().join("voice-paste-permission")
    }

    pub fn has_grant() -> bool {
        token_path().exists()
    }

    pub async fn portal_available() -> bool {
        match RemoteDesktop::new().await {
            Ok(p) => p.available_device_types().await.is_ok_and(|t| t.contains(DeviceType::Keyboard)),
            Err(_) => false,
        }
    }

    /// Opens the session (asking the desktop the first time) unless one is open.
    pub async fn connect_session() -> Result<(), PortalError> {
        let mut live = LIVE.lock().await;
        if live.is_none() {
            *live = Some(open().await?);
        }
        close_when_idle();
        Ok(())
    }

    async fn open() -> Result<Live, PortalError> {
        let connection = ashpd::zbus::Connection::session().await.map_err(|e| PortalError::Unavailable(e.to_string()))?;
        if let Err(e) = crate::portal_shortcuts::register_app(&connection).await {
            log::debug!("Voice: the portal registration failed ({e}); trying without it");
        }
        let portal = RemoteDesktop::with_connection(connection).await.map_err(|e| PortalError::Unavailable(e.to_string()))?;
        let session = portal.create_session(Default::default()).await.map_err(|e| PortalError::Failed(e.to_string()))?;
        let saved = std::fs::read_to_string(token_path()).ok();
        let options = SelectDevicesOptions::default()
            .set_devices(ashpd::enumflags2::BitFlags::from(DeviceType::Keyboard))
            .set_persist_mode(PersistMode::ExplicitlyRevoked)
            .set_restore_token(saved.as_deref().map(str::trim).filter(|t| !t.is_empty()));
        portal
            .select_devices(&session, options)
            .await
            .and_then(|r| r.response())
            .map_err(|e| PortalError::Failed(format!("select devices: {e}")))?;
        let started = portal.start(&session, None, Default::default()).await.map_err(|e| PortalError::Failed(format!("start: {e}")))?;
        let selected = match started.response() {
            Ok(s) => s,
            Err(ashpd::Error::Response(ashpd::desktop::ResponseError::Cancelled)) => {
                let _ = std::fs::remove_file(token_path());
                return Err(PortalError::Denied);
            }
            Err(e) => return Err(PortalError::Failed(format!("start: {e}"))),
        };
        if !selected.devices().contains(DeviceType::Keyboard) {
            return Err(PortalError::Denied);
        }
        if let Some(token) = selected.restore_token() {
            if let Err(e) = std::fs::write(token_path(), token) {
                log::warn!("Voice: couldn't keep the paste permission: {e}");
            }
        }
        log::info!("Voice: the desktop lets NexQ press the paste keys");
        Ok(Live { portal, session })
    }

    async fn press(live: &Live) -> Result<(), ashpd::Error> {
        let key = |sym, state| live.portal.notify_keyboard_keysym(&live.session, sym, state, Default::default());
        key(SHIFT_L, KeyState::Pressed).await?;
        tokio::time::sleep(Duration::from_millis(12)).await;
        let result = async {
            key(INSERT, KeyState::Pressed).await?;
            tokio::time::sleep(Duration::from_millis(12)).await;
            key(INSERT, KeyState::Released).await
        }
        .await;
        key(SHIFT_L, KeyState::Released).await?;
        result
    }

    pub async fn portal_paste() -> Result<(), PortalError> {
        let mut live = LIVE.lock().await;
        if live.is_none() {
            *live = Some(open().await?);
        }
        let result = press(live.as_ref().expect("opened above")).await;
        if let Err(e) = result {
            // The desktop closed the session (it was revoked, or the portal restarted): open it again once.
            log::info!("Voice: the paste session ended ({e}); opening it again");
            *live = Some(open().await?);
            press(live.as_ref().expect("opened above")).await.map_err(|e| PortalError::Failed(e.to_string()))?;
        }
        close_when_idle();
        Ok(())
    }

    fn found(tool: &str) -> bool {
        std::env::var_os("PATH").is_some_and(|paths| std::env::split_paths(&paths).any(|dir| dir.join(tool).is_file()))
    }

    pub fn tool_installed() -> bool {
        found("ydotool") || found("wtype")
    }

    /// ydotool (any compositor, needs its daemon) or wtype (wlroots compositors).
    pub fn tool_paste() -> bool {
        let ok = |cmd: &mut Command| cmd.output().is_ok_and(|o| o.status.success());
        // Linux key codes: 42 Left Shift, 110 Insert.
        if found("ydotool") && ok(Command::new("ydotool").args(["key", "42:1", "110:1", "110:0", "42:0"])) {
            return true;
        }
        found("wtype") && ok(Command::new("wtype").args(["-M", "shift", "-k", "Insert", "-m", "shift"]))
    }
}
