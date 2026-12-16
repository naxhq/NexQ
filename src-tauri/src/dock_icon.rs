//! The Dock icon on macOS, decided in one place.
//!
//! macOS doesn't let a window of an app with a Dock icon float over another app's full-screen Space, whatever the
//! window's level and collection behavior say. Electron hides its Dock icon for the same reason
//! (`NativeWindowMac::SetVisibleOnAllWorkspaces`). So NexQ has no Dock icon while the meeting window is up and kept on
//! top (#297), nor under "Hide from screen share". The menu-bar icon and the shortcuts work without it.

use std::sync::atomic::{AtomicBool, Ordering};

use tauri::AppHandle;

/// The meeting window is on screen, or is about to be.
static MEETING_WINDOW_SHOWN: AtomicBool = AtomicBool::new(false);
/// The meeting window is kept on top (it is built that way).
static MEETING_WINDOW_ON_TOP: AtomicBool = AtomicBool::new(true);

#[cfg_attr(not(any(target_os = "macos", test)), allow(dead_code))]
fn wanted(stealth: bool, meeting_window_shown: bool, meeting_window_on_top: bool) -> bool {
    !stealth && !(meeting_window_shown && meeting_window_on_top)
}

/// Call before the meeting window is shown (so that it comes up over a full-screen app) and when it is hidden.
pub fn meeting_window_shown(app: &AppHandle, shown: bool) {
    MEETING_WINDOW_SHOWN.store(shown, Ordering::SeqCst);
    sync(app);
}

/// Call when "Keep NexQ on top" changes what the meeting window does.
pub fn meeting_window_on_top(app: &AppHandle, on_top: bool) {
    MEETING_WINDOW_ON_TOP.store(on_top, Ordering::SeqCst);
    sync(app);
}

/// Puts the Dock icon in line with stealth mode and the meeting window.
#[cfg(target_os = "macos")]
pub fn sync(app: &AppHandle) {
    use std::sync::Mutex;

    /// What the Dock icon was last set to. Setting it again is not free: tao starts its 1 s wait (below) anew.
    static SHOWING: Mutex<bool> = Mutex::new(true);

    fn wanted_now() -> bool {
        wanted(
            crate::commands::stealth_commands::stealth_enabled(),
            MEETING_WINDOW_SHOWN.load(Ordering::SeqCst),
            MEETING_WINDOW_ON_TOP.load(Ordering::SeqCst),
        )
    }

    let mut showing = SHOWING.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    let want = wanted_now();
    if *showing == want {
        return;
    }
    if let Err(e) = app.set_dock_visibility(want) {
        log::warn!("Couldn't change the Dock icon: {e}");
        return;
    }
    *showing = want;
    drop(showing);
    // tao skips a Dock hide that comes within 1 s of a Dock show (it works around a macOS bug that leaves duplicate
    // Dock icons), so a quick show and hide would leave the icon up. Hide it again once that second has passed.
    if !want {
        let app = app.clone();
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(1100));
            if !wanted_now() {
                let _ = app.set_dock_visibility(false);
            }
        });
    }
}

#[cfg(not(target_os = "macos"))]
pub fn sync(_app: &AppHandle) {}

#[cfg(test)]
mod tests {
    use super::wanted;

    #[test]
    fn the_dock_icon_goes_while_the_meeting_window_floats() {
        assert!(wanted(false, false, true), "no meeting window on screen");
        assert!(!wanted(false, true, true), "it must float over a full-screen call");
        assert!(wanted(false, true, false), "Keep NexQ on top is off: nothing floats");
    }

    #[test]
    fn stealth_hides_the_dock_icon_whatever_the_meeting_window_does() {
        for shown in [false, true] {
            for on_top in [false, true] {
                assert!(!wanted(true, shown, on_top));
            }
        }
    }
}
