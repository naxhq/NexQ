//! Hiding NexQ from screen sharing on Linux.
//!
//! There is no Wayland protocol for an app to keep its own window out of a capture yet (the
//! proposed `ext-surface-capture-control` isn't merged), and on X11 any app can read the whole
//! screen. So it depends on the compositor:
//!
//! - KDE Plasma 6.6 or later (Wayland): KWin has a per-window "Hide from Screenshots and Screen
//!   Recordings" flag (`excludeFromCapture`). NexQ sets it on its own windows with a small KWin
//!   script loaded over D-Bus, which also covers windows NexQ opens later.
//! - GNOME, other compositors and X11: nothing an app can ask for. [`desktop`] tells them apart so
//!   Settings can say why, and what to do instead.

use std::sync::{Mutex, OnceLock, PoisonError};
use std::time::Duration;

/// The desktop, as far as hiding from capture goes.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Desktop {
    /// KDE Plasma on Wayland, with KWin's version when it could be read.
    KdeWayland { kwin: Option<(u32, u32)> },
    Gnome,
    Hyprland,
    X11,
    OtherWayland,
}

/// KWin's first release with `excludeFromCapture` (Plasma 6.6).
const KWIN_MIN: (u32, u32) = (6, 6);

/// The name the KWin script is loaded under, so the next change replaces it.
const SCRIPT_NAME: &str = "nexq-hide-from-capture";

impl Desktop {
    /// Whether NexQ can hide its windows from capture here.
    pub fn supported(self) -> bool {
        matches!(self, Desktop::KdeWayland { kwin: Some(v) } if v >= KWIN_MIN)
    }
}

/// Which desktop this session runs, from its environment (`XDG_SESSION_TYPE`,
/// `XDG_CURRENT_DESKTOP`, `WAYLAND_DISPLAY`, `HYPRLAND_INSTANCE_SIGNATURE`) and, on KDE, KWin's
/// version. `kwin_version` is only called on KDE Plasma.
pub fn classify(var: impl Fn(&str) -> Option<String>, kwin_version: impl FnOnce() -> Option<(u32, u32)>) -> Desktop {
    let wayland = var("XDG_SESSION_TYPE").is_some_and(|t| t.eq_ignore_ascii_case("wayland"))
        || var("WAYLAND_DISPLAY").is_some_and(|d| !d.is_empty());
    if !wayland {
        return Desktop::X11;
    }
    let desktops = var("XDG_CURRENT_DESKTOP").unwrap_or_default();
    let is = |name: &str| desktops.split(':').any(|d| d.eq_ignore_ascii_case(name));
    if is("KDE") {
        Desktop::KdeWayland { kwin: kwin_version() }
    } else if is("GNOME") {
        Desktop::Gnome
    } else if is("Hyprland") || var("HYPRLAND_INSTANCE_SIGNATURE").is_some() {
        Desktop::Hyprland
    } else {
        Desktop::OtherWayland
    }
}

/// This session's desktop, worked out once.
pub fn desktop() -> Desktop {
    static DESKTOP: OnceLock<Desktop> = OnceLock::new();
    *DESKTOP.get_or_init(|| {
        let desktop = classify(|name| std::env::var(name).ok(), || kwin::version().ok().flatten());
        log::info!("Hide from screen share: desktop {desktop:?}, supported: {}", desktop.supported());
        desktop
    })
}

/// "6.8.4" from KWin's support information ("KWin version: 6.8.4").
pub fn parse_kwin_version(support_information: &str) -> Option<(u32, u32)> {
    let line = support_information.lines().find_map(|l| l.trim().strip_prefix("KWin version:"))?;
    let mut parts = line.trim().split('.');
    let major = parts.next()?.trim().parse().ok()?;
    let minor = parts.next()?.trim().parse().ok()?;
    Some((major, minor))
}

/// The KWin script that sets (or clears) the flag on every window of the process `pid`, now and,
/// when hiding, for windows it opens later.
pub fn kwin_script(pid: u32, hide: bool) -> String {
    let follow = if hide { "workspace.windowAdded.connect(apply);\n" } else { "" };
    format!(
        "// NexQ: Hide from screen share ({state}).\n\
         const pid = {pid};\n\
         function apply(window) {{\n    if (window.pid === pid) window.excludeFromCapture = {hide};\n}}\n\
         workspace.windowList().forEach(apply);\n{follow}",
        state = if hide { "on" } else { "off" },
    )
}

/// What was last applied, so the call for each window doesn't reload the script.
static APPLIED: Mutex<Option<bool>> = Mutex::new(None);

/// Hide NexQ's windows from capture, or show them again.
pub fn set_excluded(hide: bool) -> Result<(), String> {
    let mut applied = APPLIED.lock().unwrap_or_else(PoisonError::into_inner);
    if *applied == Some(hide) {
        return Ok(());
    }
    match desktop() {
        d if d.supported() => {
            kwin::run_script(SCRIPT_NAME, &kwin_script(std::process::id(), hide))?;
            *applied = Some(hide);
            Ok(())
        }
        // Showing needs nothing where nothing was hidden.
        _ if !hide => {
            *applied = Some(false);
            Ok(())
        }
        _ => Err("this desktop can't hide a window from screen capture".to_string()),
    }
}

/// Where the KWin script is written: the person's own runtime directory (private to them), not the
/// shared /tmp, where another user could plant a link at the script's name before it is written.
fn script_dir_in(runtime_dir: Option<std::ffi::OsString>, fallback: std::path::PathBuf) -> std::path::PathBuf {
    match runtime_dir {
        Some(dir) if std::path::Path::new(&dir).is_dir() => dir.into(),
        _ => fallback,
    }
}

/// Run `source` as the KWin script `name` (KDE Plasma only): the voice windows use it to sit
/// where NexQ puts them and keep the focus off the dictation pill (src/voice/windows.rs).
pub fn run_kwin_script(name: &str, source: &str) -> Result<(), String> {
    kwin::run_script(name, source)
}

/// Unload KWin script `name` and remove its temporary script file (called on exit).
pub fn unload_kwin_script(name: &str) {
    kwin::unload_script(name);
}

/// Unload NexQ's capture-hiding KWin script and remove its temp file if it was loaded.
pub fn cleanup() {
    let loaded = APPLIED.lock().unwrap_or_else(PoisonError::into_inner).is_some();
    if loaded {
        kwin::unload_script(SCRIPT_NAME);
    }
}

fn script_path_in(runtime_dir: Option<std::ffi::OsString>, fallback: std::path::PathBuf, name: &str, pid: u32) -> std::path::PathBuf {
    script_dir_in(runtime_dir, fallback).join(format!("{name}-{pid}.js"))
}

fn remove_script_file(path: &std::path::Path) {
    match std::fs::remove_file(path) {
        Ok(()) => {}
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
        Err(e) => log::debug!("KWin: couldn't remove temporary script {}: {e}", path.display()),
    }
}

/// KWin over the session bus.
mod kwin {
    use super::*;
    use dbus::blocking::Connection;

    const TIMEOUT: Duration = Duration::from_secs(3);
    static SCRIPT_LOCK: Mutex<()> = Mutex::new(());

    fn connect() -> Result<Connection, String> {
        Connection::new_session().map_err(|e| format!("no session bus: {e}"))
    }

    /// KWin's major and minor version, or `None` when KWin doesn't say.
    pub fn version() -> Result<Option<(u32, u32)>, String> {
        let conn = connect()?;
        let proxy = conn.with_proxy("org.kde.KWin", "/KWin", TIMEOUT);
        let (info,): (String,) = proxy
            .method_call("org.kde.KWin", "supportInformation", ())
            .map_err(|e| format!("KWin didn't answer: {e}"))?;
        Ok(parse_kwin_version(&info))
    }

    fn script_path(name: &str) -> std::path::PathBuf {
        script_path_in(std::env::var_os("XDG_RUNTIME_DIR"), std::env::temp_dir(), name, std::process::id())
    }

    /// Load `source` as NexQ's KWin script `name`, replacing the one loaded under that name before, and run it.
    pub fn run_script(name: &str, source: &str) -> Result<(), String> {
        let _guard = SCRIPT_LOCK.lock().unwrap_or_else(PoisonError::into_inner);
        let path = script_path(name);
        std::fs::write(&path, source).map_err(|e| format!("couldn't write the KWin script: {e}"))?;
        let conn = connect()?;
        let scripting = conn.with_proxy("org.kde.KWin", "/Scripting", TIMEOUT);
        let call = |e: dbus::Error| format!("KWin scripting failed: {e}");
        let _: (bool,) = scripting.method_call("org.kde.kwin.Scripting", "unloadScript", (name,)).map_err(call)?;
        let load = || -> Result<i32, String> {
            let (id,): (i32,) = scripting
                .method_call("org.kde.kwin.Scripting", "loadScript", (path.to_string_lossy().as_ref(), name))
                .map_err(call)?;
            Ok(id)
        };
        let mut id = load()?;
        if id < 0 {
            // KWin 6 can still be tearing down the unloaded script briefly; retry once.
            std::thread::sleep(Duration::from_millis(50));
            let _ = scripting.method_call::<(bool,), _, _, _>("org.kde.kwin.Scripting", "unloadScript", (name,));
            id = load()?;
        }
        if id < 0 {
            return Err("KWin refused the script".to_string());
        }
        let _: () = scripting.method_call("org.kde.kwin.Scripting", "start", ()).map_err(call)?;
        Ok(())
    }

    /// Unload `name` from KWin and delete its temporary script file.
    pub fn unload_script(name: &str) {
        let _guard = SCRIPT_LOCK.lock().unwrap_or_else(PoisonError::into_inner);
        let path = script_path(name);
        if let Ok(conn) = connect() {
            let scripting = conn.with_proxy("org.kde.KWin", "/Scripting", TIMEOUT);
            let _: Result<(bool,), _> = scripting.method_call("org.kde.kwin.Scripting", "unloadScript", (name,));
        }
        remove_script_file(&path);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashMap;

    fn env(pairs: &[(&str, &str)]) -> impl Fn(&str) -> Option<String> {
        let map: HashMap<String, String> = pairs.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect();
        move |name| map.get(name).cloned()
    }

    #[test]
    fn the_desktop_comes_from_the_session() {
        let kwin = || Some((6, 8));
        assert_eq!(
            classify(env(&[("XDG_SESSION_TYPE", "wayland"), ("XDG_CURRENT_DESKTOP", "KDE")]), kwin),
            Desktop::KdeWayland { kwin: Some((6, 8)) }
        );
        assert_eq!(classify(env(&[("XDG_SESSION_TYPE", "wayland"), ("XDG_CURRENT_DESKTOP", "ubuntu:GNOME")]), kwin), Desktop::Gnome);
        assert_eq!(classify(env(&[("WAYLAND_DISPLAY", "wayland-1"), ("XDG_CURRENT_DESKTOP", "Hyprland")]), kwin), Desktop::Hyprland);
        assert_eq!(classify(env(&[("WAYLAND_DISPLAY", "wayland-1"), ("HYPRLAND_INSTANCE_SIGNATURE", "x")]), kwin), Desktop::Hyprland);
        assert_eq!(classify(env(&[("XDG_SESSION_TYPE", "wayland"), ("XDG_CURRENT_DESKTOP", "sway")]), kwin), Desktop::OtherWayland);
        // KDE on X11 is X11: KWin's flag only covers its own Wayland capture.
        assert_eq!(classify(env(&[("XDG_SESSION_TYPE", "x11"), ("XDG_CURRENT_DESKTOP", "KDE")]), kwin), Desktop::X11);
        assert_eq!(classify(env(&[]), kwin), Desktop::X11);
    }

    #[test]
    fn kwin_is_only_asked_on_kde() {
        let asked = std::cell::Cell::new(false);
        classify(env(&[("XDG_SESSION_TYPE", "wayland"), ("XDG_CURRENT_DESKTOP", "GNOME")]), || {
            asked.set(true);
            None
        });
        assert!(!asked.get());
    }

    #[test]
    fn only_kde_plasma_6_6_or_later_on_wayland_is_supported() {
        assert!(Desktop::KdeWayland { kwin: Some((6, 6)) }.supported());
        assert!(Desktop::KdeWayland { kwin: Some((7, 0)) }.supported());
        assert!(!Desktop::KdeWayland { kwin: Some((6, 5)) }.supported());
        assert!(!Desktop::KdeWayland { kwin: None }.supported());
        for d in [Desktop::Gnome, Desktop::Hyprland, Desktop::X11, Desktop::OtherWayland] {
            assert!(!d.supported());
        }
    }

    #[test]
    fn reads_kwins_version_from_its_support_information() {
        let info = "Version\n=======\nKWin version: 6.8.4\nQt Version: 6.11.2\n";
        assert_eq!(parse_kwin_version(info), Some((6, 8)));
        assert_eq!(parse_kwin_version("KWin version: 6.10\n"), Some((6, 10)));
        assert_eq!(parse_kwin_version("Qt Version: 6.11.2\n"), None);
    }

    #[test]
    fn the_script_marks_only_nexqs_windows() {
        let on = kwin_script(4242, true);
        assert!(on.contains("const pid = 4242;"));
        assert!(on.contains("window.excludeFromCapture = true"));
        assert!(on.contains("workspace.windowAdded.connect(apply)"));
        let off = kwin_script(4242, false);
        assert!(off.contains("window.excludeFromCapture = false"));
        assert!(!off.contains("windowAdded"));
    }

    #[test]
    fn the_script_goes_in_the_runtime_directory_when_there_is_one() {
        let tmp = std::env::temp_dir();
        let fallback = std::path::PathBuf::from("/fallback");
        assert_eq!(script_dir_in(Some(tmp.clone().into_os_string()), fallback.clone()), tmp);
        assert_eq!(script_dir_in(Some("/no/such/runtime/dir".into()), fallback.clone()), fallback);
        assert_eq!(script_dir_in(None, fallback.clone()), fallback);
    }

    #[test]
    fn script_path_and_cleanup_handle_temp_files() {
        let dir = std::env::temp_dir();
        let name = format!("nexq-test-kwin-{}", std::process::id());
        let path = script_path_in(Some(dir.clone().into_os_string()), dir, &name, 4242);
        assert_eq!(path.file_name().and_then(|n| n.to_str()), Some(format!("{name}-4242.js").as_str()));
        std::fs::write(&path, "test").unwrap();
        assert!(path.exists());
        remove_script_file(&path);
        assert!(!path.exists());
        // Missing files do not fail cleanup.
        remove_script_file(&path);
    }
}
