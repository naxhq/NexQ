//! The two voice windows:
//!
//! - **The pill** (`voice-pill`): a small mark at the bottom of the screen that turns into a
//!   moving sound strip while NexQ listens. Never takes the focus (the text goes to the app the
//!   person is in), never changes size (a transparent window that resizes shows a stale frame):
//!   only what it draws changes. Only the drawn pill takes clicks; the rest of its box lets them
//!   through to the app below (`set_hit_area`).
//! - **The question window** (`voice-ask`): the conversation with the AI, above the pill.
//!
//! On KDE Plasma (Wayland) an app can't place its own windows or keep them above others; a KWin
//! script does it, and gives the focus back to the app the person was in when the pill is clicked.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;

use serde::Deserialize;
use tauri::{AppHandle, LogicalPosition, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

use crate::tray::catalog::{text, Msg};

pub const PILL: &str = "voice-pill";
pub const ASK: &str = super::ask::WINDOW;

/// The pill's box (logical px). The pill sits at its bottom centre; the room around it is for the
/// shadow and for notices, which are wider than the pill.
pub const PILL_W: f64 = 380.0;
pub const PILL_H: f64 = 76.0;
/// From the bottom of the work area to the pill's box.
const PILL_BOTTOM: f64 = 16.0;

pub const ASK_W: f64 = 460.0;
pub const ASK_H: f64 = 580.0;
const ASK_MIN_W: f64 = 360.0;
const ASK_MIN_H: f64 = 280.0;
/// The question window's bottom edge sits this far above the work area's bottom (over the pill).
const ASK_BOTTOM: f64 = 96.0;

/// The part of the pill's box that takes clicks, in logical px from its top left.
#[derive(Debug, Clone, Copy, PartialEq, Deserialize)]
pub struct HitArea {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

impl HitArea {
    pub fn contains(&self, x: f64, y: f64) -> bool {
        x >= self.x && y >= self.y && x < self.x + self.width && y < self.y + self.height
    }
}

static HIT: Mutex<Option<HitArea>> = Mutex::new(None);

fn kde_wayland() -> bool {
    #[cfg(target_os = "linux")]
    {
        matches!(crate::linux_capture::desktop(), crate::linux_capture::Desktop::KdeWayland { .. })
    }
    #[cfg(not(target_os = "linux"))]
    {
        false
    }
}

/// Bottom centre of the monitor the pointer is on (else the primary one), for a box `w`×`h`
/// whose bottom edge is `lift` above the work area's bottom.
fn bottom_centre(app: &AppHandle, window: &WebviewWindow, w: f64, h: f64, lift: f64) -> Option<LogicalPosition<f64>> {
    let monitor = app
        .cursor_position()
        .ok()
        .and_then(|p| app.monitor_from_point(p.x, p.y).ok().flatten())
        .or_else(|| window.primary_monitor().ok().flatten())
        .or_else(|| window.current_monitor().ok().flatten())?;
    let scale = monitor.scale_factor();
    let area = monitor.work_area();
    let origin = area.position.to_logical::<f64>(scale);
    let size = area.size.to_logical::<f64>(scale);
    let x = origin.x + (size.width - w) / 2.0;
    let y = (origin.y + size.height - h - lift).max(origin.y);
    Some(LogicalPosition::new(x, y))
}

/// The KWin script for both windows, loaded once: it keeps them above other windows, off the
/// taskbar and the window switcher, places them as they appear, and gives the focus back to the
/// previous window when the pill gets it.
fn kwin_script(pid: u32, pill: &str, ask: &str) -> String {
    let quote = |s: &str| serde_json::to_string(s).unwrap_or_else(|_| "\"\"".into());
    format!(
        r#"(function () {{
  var pid = {pid}, PILL = {pill}, ASK = {ask};
  var last = workspace.activeWindow;
  function area() {{ return workspace.clientArea(KWin.MaximizeArea, workspace.activeScreen, workspace.currentDesktop); }}
  function bottom(w, lift) {{
    var a = area(), g = w.frameGeometry;
    w.frameGeometry = {{ x: Math.round(a.x + (a.width - g.width) / 2), y: Math.round(Math.max(a.y, a.y + a.height - g.height - lift)), width: g.width, height: g.height }};
  }}
  function setup(w) {{
    if (!w || w.pid !== pid) return;
    if (w.caption === PILL) {{
      w.keepAbove = true; w.skipTaskbar = true; w.skipPager = true; w.skipSwitcher = true; w.onAllDesktops = true;
      bottom(w, {pill_bottom});
    }} else if (w.caption === ASK) {{
      w.keepAbove = true; w.skipTaskbar = true; w.skipPager = true;
      bottom(w, {ask_bottom});
    }}
  }}
  workspace.windowAdded.connect(setup);
  workspace.windowActivated.connect(function (w) {{
    if (!w) return;
    if (w.pid === pid && w.caption === PILL) {{ if (last && last !== w) workspace.activeWindow = last; }}
    else {{ last = w; }}
  }});
}})();
"#,
        pill = quote(pill),
        ask = quote(ask),
        pill_bottom = PILL_BOTTOM,
        ask_bottom = ASK_BOTTOM,
    )
}

static KWIN_LOADED: AtomicBool = AtomicBool::new(false);

/// Loads the KWin script before the first voice window appears (KDE Plasma on Wayland only).
fn ensure_kwin_script() {
    if !kde_wayland() || KWIN_LOADED.swap(true, Ordering::SeqCst) {
        return;
    }
    #[cfg(target_os = "linux")]
    {
        let script = kwin_script(std::process::id(), &text(Msg::WindowVoicePill), &text(Msg::WindowVoiceAsk));
        if let Err(e) = crate::linux_capture::run_kwin_script("nexq-voice-windows", &script) {
            log::warn!("Voice: couldn't ask KWin to place the voice windows: {e}");
            KWIN_LOADED.store(false, Ordering::SeqCst);
        }
    }
}

/// The pill, made (and shown, without the focus) when it isn't there.
pub fn show_pill(app: &AppHandle) -> tauri::Result<WebviewWindow> {
    PILL_HIDDEN_AT.store(0, Ordering::SeqCst);
    if let Some(w) = app.get_webview_window(PILL) {
        if !w.is_visible().unwrap_or(true) {
            show_without_focus(&w)?;
        }
        return Ok(w);
    }
    ensure_kwin_script();
    let window = WebviewWindowBuilder::new(app, PILL, WebviewUrl::App("index.html?view=voice-pill".into()))
        .title(text(Msg::WindowVoicePill))
        .inner_size(PILL_W, PILL_H)
        .resizable(false)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(true)
        .visible_on_all_workspaces(true)
        .skip_taskbar(true)
        .focused(false)
        .focusable(false)
        .visible(false)
        .build()?;
    if !kde_wayland() {
        if let Some(pos) = bottom_centre(app, &window, PILL_W, PILL_H, PILL_BOTTOM) {
            let _ = window.set_position(pos);
        }
    }
    show_without_focus(&window)?;
    // Until the page says where the pill is, only its middle takes clicks.
    set_hit_area(app, HitArea { x: PILL_W / 2.0 - 20.0, y: PILL_H - 52.0, width: 40.0, height: 40.0 });
    #[cfg(not(target_os = "linux"))]
    follow_pointer(app.clone());
    Ok(window)
}

pub fn close_pill(app: &AppHandle) {
    PILL_HIDDEN_AT.store(0, Ordering::SeqCst);
    if let Some(w) = app.get_webview_window(PILL) {
        let _ = w.destroy();
    }
}

/// A hidden pill is kept this long, so the next dictation shows it at once; then it is freed.
const PILL_KEEP: std::time::Duration = std::time::Duration::from_secs(120);

/// When the pill was last hidden (a count of hides; 0: shown or gone). A newer hide or a show
/// makes the pending free of an older hide do nothing.
static PILL_HIDDEN_AT: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
static PILL_HIDES: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);

/// Hides the pill (a pill that only shows while it works, between takes) and frees it if it
/// isn't wanted again within [`PILL_KEEP`].
pub fn hide_pill(app: &AppHandle) {
    let Some(w) = app.get_webview_window(PILL) else { return };
    let _ = w.hide();
    let hide = PILL_HIDES.fetch_add(1, Ordering::SeqCst) + 1;
    PILL_HIDDEN_AT.store(hide, Ordering::SeqCst);
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(PILL_KEEP).await;
        if PILL_HIDDEN_AT.load(Ordering::SeqCst) == hide {
            close_pill(&app);
        }
    });
}

fn show_without_focus(window: &WebviewWindow) -> tauri::Result<()> {
    #[cfg(target_os = "windows")]
    {
        use windows::Win32::Foundation::HWND;
        use windows::Win32::UI::WindowsAndMessaging::{ShowWindow, SW_SHOWNOACTIVATE};
        let hwnd = window.hwnd()?;
        unsafe {
            let _ = ShowWindow(HWND(hwnd.0 as *mut _), SW_SHOWNOACTIVATE);
        }
        window.set_always_on_top(true)?;
        return Ok(());
    }
    #[allow(unreachable_code)]
    window.show()
}

/// The pill's drawn shape changed: only that part takes clicks.
pub fn set_hit_area(app: &AppHandle, area: HitArea) {
    {
        let mut hit = HIT.lock().unwrap_or_else(|e| e.into_inner());
        // The same area again changes nothing: no trip to the main thread.
        if *hit == Some(area) && app.get_webview_window(PILL).is_some() {
            return;
        }
        *hit = Some(area);
    }
    #[cfg(target_os = "linux")]
    {
        // GTK's input shape: the compositor sends clicks outside it to the window below (X11 and Wayland).
        let Some(window) = app.get_webview_window(PILL) else { return };
        let _ = app.run_on_main_thread(move || {
            use gtk::prelude::WidgetExt;
            let Ok(gtk_window) = window.gtk_window() else { return };
            let rect = gtk::cairo::RectangleInt::new(area.x.floor() as i32, area.y.floor() as i32, area.width.ceil() as i32, area.height.ceil() as i32);
            gtk_window.input_shape_combine_region(Some(&gtk::cairo::Region::create_rectangle(&rect)));
        });
    }
    #[cfg(not(target_os = "linux"))]
    let _ = app;
}

/// Windows and macOS have no input shape for a webview window: the pill lets clicks through
/// while the pointer is outside the drawn pill, checked 30 times a second while it exists.
#[cfg(not(target_os = "linux"))]
fn follow_pointer(app: AppHandle) {
    std::thread::spawn(move || {
        let mut ignoring: Option<bool> = None;
        loop {
            std::thread::sleep(std::time::Duration::from_millis(33));
            let Some(window) = app.get_webview_window(PILL) else { return };
            let (Ok(cursor), Ok(origin), Ok(scale)) = (app.cursor_position(), window.outer_position(), window.scale_factor()) else { continue };
            let x = (cursor.x - origin.x as f64) / scale;
            let y = (cursor.y - origin.y as f64) / scale;
            let inside = HIT.lock().ok().and_then(|h| *h).is_some_and(|h| h.contains(x, y));
            if ignoring != Some(!inside) {
                if window.set_ignore_cursor_events(!inside).is_ok() {
                    ignoring = Some(!inside);
                }
            }
        }
    });
}

/// The question window, made when it isn't there, shown and focused (the person may type).
pub fn show_ask(app: &AppHandle) -> tauri::Result<WebviewWindow> {
    if let Some(w) = app.get_webview_window(ASK) {
        let _ = w.unminimize();
        w.show()?;
        let _ = w.set_focus();
        return Ok(w);
    }
    ensure_kwin_script();
    let window = WebviewWindowBuilder::new(app, ASK, WebviewUrl::App("index.html?view=voice-ask".into()))
        .title(text(Msg::WindowVoiceAsk))
        .inner_size(ASK_W, ASK_H)
        .min_inner_size(ASK_MIN_W, ASK_MIN_H)
        .resizable(true)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .visible(false)
        .build()?;
    if !kde_wayland() {
        if let Some(pos) = bottom_centre(app, &window, ASK_W, ASK_H, ASK_BOTTOM) {
            let _ = window.set_position(pos);
        }
    }
    window.show()?;
    let _ = window.set_focus();
    Ok(window)
}

/// Closes the question window (destroyed, not hidden: the conversation lives in the backend).
pub fn close_ask(app: &AppHandle) {
    if let Some(w) = app.get_webview_window(ASK) {
        let _ = w.destroy();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_hit_area_is_half_open() {
        let a = HitArea { x: 10.0, y: 20.0, width: 40.0, height: 40.0 };
        assert!(a.contains(10.0, 20.0) && a.contains(49.9, 59.9));
        assert!(!a.contains(50.0, 30.0) && !a.contains(9.9, 30.0) && !a.contains(30.0, 60.0));
    }

    #[test]
    fn the_kwin_script_quotes_the_titles_and_only_touches_nexqs_windows() {
        let s = kwin_script(42, "NexQ: \"dictation\"", "NexQ · question");
        assert!(s.contains(r#"PILL = "NexQ: \"dictation\"""#));
        assert!(s.contains("ASK = \"NexQ · question\""));
        assert!(s.contains("var pid = 42"));
        assert!(s.contains("w.pid !== pid) return"));
    }
}
