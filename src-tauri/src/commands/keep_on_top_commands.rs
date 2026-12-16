use tauri::{command, AppHandle, Manager};

/// Which NexQ windows stay above other apps ("Keep NexQ on top").
///
/// The frontend sends the mode from the saved `keepOnTop` setting:
/// - `meeting`: the setting was never changed. Only the live meeting window is
///   on top, as it has always been (`tauri.conf.json` builds it that way).
/// - `all`: the user turned it on. The live meeting window and the dashboard.
/// - `off`: the user turned it off. No NexQ window is on top.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Mode {
    Meeting,
    All,
    Off,
}

impl Mode {
    fn parse(text: &str) -> Option<Mode> {
        match text {
            "meeting" => Some(Mode::Meeting),
            "all" => Some(Mode::All),
            "off" => Some(Mode::Off),
            _ => None,
        }
    }
}

/// The two windows this setting governs. The meeting-detected prompt is left
/// out on purpose: it is a short-lived card that must show above the call
/// window to be seen at all, so it is always on top. The dev log window is a
/// developer surface and keeps its own setting.
const GOVERNED: [&str; 2] = ["overlay", "launcher"];

/// Whether the window with `label` should be on top in `mode`.
fn wants_on_top(mode: Mode, label: &str) -> bool {
    match mode {
        Mode::Meeting => label == "overlay",
        Mode::All => GOVERNED.contains(&label),
        Mode::Off => false,
    }
}

/// Put every governed window's always-on-top flag in line with `mode`.
///
/// A window already in the wanted state is not touched, so the default
/// (`meeting`) changes nothing at all. A window that is hidden right now
/// (the meeting window between meetings, the dashboard during one) gets the
/// flag too: it is a z-order flag, not the display affinity or accent that
/// ghosts a hidden WebView2 window, and it must be right when the window is
/// next shown.
#[command]
pub fn set_keep_on_top(app: AppHandle, mode: String) -> Result<(), String> {
    let mode = Mode::parse(&mode).ok_or_else(|| format!("unknown keep-on-top mode '{mode}'"))?;
    crate::dock_icon::meeting_window_on_top(&app, wants_on_top(mode, "overlay"));
    let mut failed = Vec::new();
    for label in GOVERNED {
        let Some(window) = app.get_webview_window(label) else { continue };
        let wanted = wants_on_top(mode, label);
        if window.is_always_on_top().unwrap_or(!wanted) == wanted {
            continue;
        }
        if let Err(e) = window.set_always_on_top(wanted) {
            log::warn!("Keep on top: couldn't change window '{label}': {e}");
            failed.push(format!("{label}: {e}"));
        }
    }
    if failed.is_empty() {
        log::info!("Keep on top: {mode:?}");
        Ok(())
    } else {
        Err(failed.join("; "))
    }
}

/// The frontend shows (or just hid) the meeting window itself: macOS needs to know, so that the window can float over
/// full-screen apps (see `dock_icon`).
#[command]
pub fn set_meeting_window_shown(app: AppHandle, shown: bool) {
    crate::dock_icon::meeting_window_shown(&app, shown);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_default_keeps_only_the_meeting_window_on_top() {
        assert!(wants_on_top(Mode::Meeting, "overlay"));
        assert!(!wants_on_top(Mode::Meeting, "launcher"));
    }

    #[test]
    fn on_keeps_the_meeting_window_and_the_dashboard_on_top() {
        assert!(wants_on_top(Mode::All, "overlay"));
        assert!(wants_on_top(Mode::All, "launcher"));
    }

    #[test]
    fn off_keeps_no_window_on_top() {
        assert!(!wants_on_top(Mode::Off, "overlay"));
        assert!(!wants_on_top(Mode::Off, "launcher"));
    }

    #[test]
    fn other_windows_are_never_pushed_on_top() {
        for mode in [Mode::Meeting, Mode::All, Mode::Off] {
            assert!(!wants_on_top(mode, "meeting-prompt"));
            assert!(!wants_on_top(mode, "devlog"));
        }
    }

    #[test]
    fn modes_parse_from_the_frontend_words() {
        assert_eq!(Mode::parse("meeting"), Some(Mode::Meeting));
        assert_eq!(Mode::parse("all"), Some(Mode::All));
        assert_eq!(Mode::parse("off"), Some(Mode::Off));
        assert_eq!(Mode::parse("on"), None);
    }
}
