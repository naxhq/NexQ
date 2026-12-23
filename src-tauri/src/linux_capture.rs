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

/// The KWin script that keeps NexQ's small floating windows (the meeting prompt) above other
/// windows, on every virtual desktop and out of the task switcher, placed at the top center of
/// their screen. Wayland gives an app no way to ask for any of that (GTK's keep-above does
/// nothing there), and KWin otherwise opens a window that doesn't take focus below the active one.
/// It stays loaded, so it covers the windows as they are opened (they are destroyed after use).
pub fn kwin_float_script(pid: u32, captions: &[String], top_margin: u32) -> String {
    let captions = serde_json::to_string(captions).unwrap_or_else(|_| "[]".to_string());
    // KWin shows a caption with its whitespace simplified (a translation's no-break space before
    // a colon becomes a plain space), so both sides are compared that way.
    format!(
        "// NexQ: keep its floating windows on top.\n\
         const pid = {pid};\n\
         const norm = (s) => String(s || \"\").replace(/\\s+/g, \" \").trim();\n\
         const captions = {captions}.map(norm);\n\
         const margin = {top_margin};\n\
         const ours = (w) => w.pid === pid && captions.includes(norm(w.caption));\n\
         function apply(w) {{\n\
         \x20   if (!ours(w)) return;\n\
         \x20   w.keepAbove = true;\n\
         \x20   w.onAllDesktops = true;\n\
         \x20   w.skipTaskbar = true;\n\
         \x20   w.skipSwitcher = true;\n\
         \x20   w.skipPager = true;\n\
         \x20   const area = workspace.clientArea(KWin.MaximizeArea, w);\n\
         \x20   const g = w.frameGeometry;\n\
         \x20   w.frameGeometry = {{ x: Math.round(area.x + (area.width - g.width) / 2), y: area.y + margin, width: g.width, height: g.height }};\n\
         }}\n\
         // A new window of ours doesn't keep the keyboard from the call: when KWin activates it, the\n\
         // window that had the focus before gets it back, once (a click still focuses it).\n\
         let lastOther = workspace.activeWindow && !ours(workspace.activeWindow) ? workspace.activeWindow : null;\n\
         const handBack = new Set();\n\
         function giveBack(w) {{\n\
         \x20   handBack.delete(w);\n\
         \x20   if (lastOther && lastOther !== w && workspace.activeWindow === w) workspace.activeWindow = lastOther;\n\
         }}\n\
         workspace.windowActivated.connect((active) => {{\n\
         \x20   if (!active) return;\n\
         \x20   if (handBack.has(active)) giveBack(active);\n\
         \x20   else if (!ours(active)) lastOther = active;\n\
         }});\n\
         function follow(w) {{\n\
         \x20   if (w.pid !== pid) return;\n\
         \x20   apply(w);\n\
         \x20   w.captionChanged.connect(() => apply(w));\n\
         \x20   if (!ours(w)) return;\n\
         \x20   handBack.add(w);\n\
         \x20   if (workspace.activeWindow === w) giveBack(w);\n\
         }}\n\
         (workspace.windowList ? workspace.windowList() : workspace.clientList()).forEach(apply);\n\
         (workspace.windowAdded || workspace.clientAdded).connect(follow);\n"
    )
}

/// KDE Plasma under Wayland: keep the windows titled `captions` on top (see [`kwin_float_script`]).
/// Elsewhere nothing: X11 window managers honor the window's own keep-above.
pub fn float_on_top(captions: &[String], top_margin: u32) {
    if !matches!(desktop(), Desktop::KdeWayland { .. }) {
        return;
    }
    if let Err(e) = kwin::run_named_script(FLOAT_SCRIPT_NAME, &kwin_float_script(std::process::id(), captions, top_margin)) {
        log::warn!("Couldn't keep NexQ's prompt on top through KWin: {e}");
    }
}

/// The name the floating-windows script is loaded under.
const FLOAT_SCRIPT_NAME: &str = "nexq-float-on-top";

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
            kwin::run_script(&kwin_script(std::process::id(), hide))?;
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

/// KWin over the session bus.
mod kwin {
    use super::*;
    use dbus::blocking::Connection;

    const TIMEOUT: Duration = Duration::from_secs(3);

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

    /// Load `source` as NexQ's KWin script, replacing the one loaded before, and run it.
    pub fn run_script(source: &str) -> Result<(), String> {
        run_named_script(SCRIPT_NAME, source)
    }

    /// Load `source` as the KWin script `name`, replacing the one loaded before under that name, and run it.
    pub fn run_named_script(name: &str, source: &str) -> Result<(), String> {
        let dir = script_dir_in(std::env::var_os("XDG_RUNTIME_DIR"), std::env::temp_dir());
        let path = dir.join(format!("{name}-{}.js", std::process::id()));
        std::fs::write(&path, source).map_err(|e| format!("couldn't write the KWin script: {e}"))?;
        let conn = connect()?;
        let scripting = conn.with_proxy("org.kde.KWin", "/Scripting", TIMEOUT);
        let call = |e: dbus::Error| format!("KWin scripting failed: {e}");
        let _: (bool,) = scripting.method_call("org.kde.kwin.Scripting", "unloadScript", (name,)).map_err(call)?;
        let (id,): (i32,) = scripting
            .method_call("org.kde.kwin.Scripting", "loadScript", (path.to_string_lossy().as_ref(), name))
            .map_err(call)?;
        if id < 0 {
            return Err("KWin refused the script".to_string());
        }
        let _: () = scripting.method_call("org.kde.kwin.Scripting", "start", ()).map_err(call)?;
        Ok(())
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
    fn the_float_script_keeps_only_nexqs_titled_windows_on_top() {
        let s = kwin_float_script(4242, &["Meeting detected".to_string(), "Quote \"x\"".to_string()], 14);
        assert!(s.contains("const pid = 4242;"));
        assert!(s.contains(r#"const captions = ["Meeting detected","Quote \"x\""].map(norm);"#));
        assert!(s.contains(r#"String(s || "").replace(/\s+/g, " ").trim()"#));
        assert!(s.contains("const margin = 14;"));
        assert!(s.contains("w.keepAbove = true;"));
        assert!(s.contains("workspace.windowAdded || workspace.clientAdded"));
    }

    #[test]
    fn the_script_goes_in_the_runtime_directory_when_there_is_one() {
        let tmp = std::env::temp_dir();
        let fallback = std::path::PathBuf::from("/fallback");
        assert_eq!(script_dir_in(Some(tmp.clone().into_os_string()), fallback.clone()), tmp);
        assert_eq!(script_dir_in(Some("/no/such/runtime/dir".into()), fallback.clone()), fallback);
        assert_eq!(script_dir_in(None, fallback.clone()), fallback);
    }
}
