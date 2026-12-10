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

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, LogicalPosition, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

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

/// Where the pill sits on the screen. The question window opens on the same side.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PillPosition {
    TopLeft,
    TopCenter,
    TopRight,
    BottomLeft,
    #[default]
    BottomCenter,
    BottomRight,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Side {
    Left,
    Center,
    Right,
}

impl PillPosition {
    fn top(self) -> bool {
        matches!(self, PillPosition::TopLeft | PillPosition::TopCenter | PillPosition::TopRight)
    }

    fn side(self) -> Side {
        match self {
            PillPosition::TopLeft | PillPosition::BottomLeft => Side::Left,
            PillPosition::TopCenter | PillPosition::BottomCenter => Side::Center,
            PillPosition::TopRight | PillPosition::BottomRight => Side::Right,
        }
    }
}

/// From the work area's side edges to a voice window at the left or the right.
const SIDE_GAP: f64 = 16.0;

static POSITION: Mutex<PillPosition> = Mutex::new(PillPosition::BottomCenter);

fn position() -> PillPosition {
    *POSITION.lock().unwrap_or_else(|e| e.into_inner())
}

/// Top left of a `w`×`h` box at `pos` in the work area (`origin`, `size`), `lift` from the top or
/// bottom edge it sits against.
fn spot(origin: (f64, f64), size: (f64, f64), w: f64, h: f64, pos: PillPosition, lift: f64) -> (f64, f64) {
    let x = match pos.side() {
        Side::Left => origin.0 + SIDE_GAP,
        Side::Center => origin.0 + (size.0 - w) / 2.0,
        Side::Right => origin.0 + size.0 - w - SIDE_GAP,
    };
    let y = if pos.top() { origin.1 + lift } else { origin.1 + size.1 - h - lift };
    (x.max(origin.0), y.max(origin.1))
}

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

    /// How far (x, y) is from the area (0 inside).
    pub fn distance(&self, x: f64, y: f64) -> f64 {
        let dx = (self.x - x).max(x - (self.x + self.width)).max(0.0);
        let dy = (self.y - y).max(y - (self.y + self.height)).max(0.0);
        dx.hypot(dy)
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

/// Where a `w`×`h` voice window goes on the monitor the pointer is on (else the primary one):
/// at the chosen position, `lift` from the top or bottom of the work area.
fn placed(app: &AppHandle, window: &WebviewWindow, w: f64, h: f64, lift: f64) -> Option<LogicalPosition<f64>> {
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
    let (x, y) = spot((origin.x, origin.y), (size.width, size.height), w, h, position(), lift);
    Some(LogicalPosition::new(x, y))
}

/// The KWin script for both windows, loaded again when the position changes: it keeps them
/// above other windows, off the taskbar and the window switcher, places them (as they appear, and
/// the ones already there when it loads), and gives the focus back to the previous window when
/// the pill gets it.
#[cfg(any(target_os = "linux", test))]
fn kwin_script(pid: u32, pill: &str, ask: &str, pos: PillPosition) -> String {
    let quote = |s: &str| serde_json::to_string(s).unwrap_or_else(|_| "\"\"".into());
    let side = match pos.side() {
        Side::Left => "left",
        Side::Center => "center",
        Side::Right => "right",
    };
    format!(
        r#"(function () {{
  var pid = {pid}, PILL = {pill}, ASK = {ask}, SIDE = "{side}", TOP = {top};
  var last = workspace.activeWindow;
  function area() {{ return workspace.clientArea(KWin.MaximizeArea, workspace.activeScreen, workspace.currentDesktop); }}
  function place(w, lift) {{
    var a = area(), g = w.frameGeometry;
    var x = SIDE === "left" ? a.x + {side_gap} : SIDE === "right" ? a.x + a.width - g.width - {side_gap} : a.x + (a.width - g.width) / 2;
    var y = TOP ? a.y + lift : a.y + a.height - g.height - lift;
    w.frameGeometry = {{ x: Math.round(Math.max(a.x, x)), y: Math.round(Math.max(a.y, y)), width: g.width, height: g.height }};
  }}
  function setup(w) {{
    if (!w || w.pid !== pid) return;
    if (w.caption === PILL) {{
      w.keepAbove = true; w.skipTaskbar = true; w.skipPager = true; w.skipSwitcher = true; w.onAllDesktops = true;
      place(w, {pill_lift});
    }} else if (w.caption === ASK) {{
      w.keepAbove = true; w.skipTaskbar = true; w.skipPager = true;
      place(w, {ask_lift});
    }}
  }}
  workspace.windowAdded.connect(setup);
  (workspace.windowList ? workspace.windowList() : workspace.clientList()).forEach(setup);
  workspace.windowActivated.connect(function (w) {{
    if (!w) return;
    if (w.pid === pid && w.caption === PILL) {{ if (last && last !== w) workspace.activeWindow = last; }}
    else {{ last = w; }}
  }});
}})();
"#,
        pill = quote(pill),
        ask = quote(ask),
        top = pos.top(),
        side_gap = SIDE_GAP,
        pill_lift = PILL_BOTTOM,
        ask_lift = ASK_BOTTOM,
    )
}

static KWIN_LOADED: AtomicBool = AtomicBool::new(false);

/// Loads the KWin script before the first voice window appears (KDE Plasma on Wayland only).
fn ensure_kwin_script() {
    if !kde_wayland() || KWIN_LOADED.swap(true, Ordering::SeqCst) {
        return;
    }
    load_kwin_script();
}

fn load_kwin_script() {
    #[cfg(target_os = "linux")]
    {
        let script = kwin_script(std::process::id(), &text(Msg::WindowVoicePill), &text(Msg::WindowVoiceAsk), position());
        if let Err(e) = crate::linux_capture::run_kwin_script("nexq-voice-windows", &script) {
            log::warn!("Voice: couldn't ask KWin to place the voice windows: {e}");
            KWIN_LOADED.store(false, Ordering::SeqCst);
        }
    }
}

/// The person chose where the pill sits: the voice windows that are open move there.
pub fn set_position(app: &AppHandle, pos: PillPosition) {
    {
        let mut current = POSITION.lock().unwrap_or_else(|e| e.into_inner());
        if *current == pos {
            return;
        }
        *current = pos;
    }
    if kde_wayland() {
        // KWin places the windows: its script is loaded again with the new place (it moves the open ones).
        if KWIN_LOADED.load(Ordering::SeqCst) {
            tauri::async_runtime::spawn_blocking(load_kwin_script);
        }
        return;
    }
    for (label, w, h, lift) in [(PILL, PILL_W, PILL_H, PILL_BOTTOM), (ASK, ASK_W, ASK_H, ASK_BOTTOM)] {
        if let Some(window) = app.get_webview_window(label) {
            if let Some(at) = placed(app, &window, w, h, lift) {
                let _ = window.set_position(at);
            }
        }
    }
    #[cfg(not(target_os = "linux"))]
    PILL_MOVES.fetch_add(1, Ordering::SeqCst);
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
        if let Some(pos) = placed(app, &window, PILL_W, PILL_H, PILL_BOTTOM) {
            let _ = window.set_position(pos);
        }
    }
    #[cfg(target_os = "linux")]
    tell_when_the_pointer_leaves(app, &window);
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

/// The pointer left the part of the pill that takes clicks (the page shrinks the pill back).
pub const POINTER_LEFT_EVENT: &str = "voice_pill_pointer_left";

/// The page can't always tell the pointer left: a quick move takes it off the input shape in one
/// step, and on Wayland the leave carries no position, so the web view's last one (on the pill)
/// stands. GTK's own leave event says it.
#[cfg(target_os = "linux")]
fn tell_when_the_pointer_leaves(app: &AppHandle, window: &WebviewWindow) {
    use gtk::prelude::*;
    fn watch(widget: &gtk::Widget, app: &AppHandle) {
        widget.add_events(gtk::gdk::EventMask::LEAVE_NOTIFY_MASK);
        let to = app.clone();
        widget.connect_leave_notify_event(move |_, event| {
            // Into a child of the same window is no leave.
            if event.detail() != gtk::gdk::NotifyType::Inferior {
                let _ = to.emit_to(PILL, POINTER_LEFT_EVENT, ());
            }
            gtk::glib::Propagation::Proceed
        });
        if let Some(container) = widget.downcast_ref::<gtk::Container>() {
            for child in container.children() {
                watch(&child, app);
            }
        }
    }
    let (app, window) = (app.clone(), window.clone());
    let _ = app.clone().run_on_main_thread(move || {
        if let Ok(gtk_window) = window.gtk_window() {
            watch(gtk_window.upcast_ref::<gtk::Widget>(), &app);
        }
    });
}

/// Bumped when the pill window moves: the pointer watcher reads its place again.
#[cfg(not(target_os = "linux"))]
static PILL_MOVES: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);

/// The pointer watcher that runs: a newer one (for a pill made again) makes an older one end.
#[cfg(not(target_os = "linux"))]
static WATCHER: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);

/// Windows and macOS have no input shape for a webview window: the pill lets clicks through
/// while the pointer is outside the drawn pill. The pointer is looked at 30 times a second near
/// the pill and 10 times far from it, not at all while the pill is hidden; the window's place is
/// read once, and again when it moves (each read is a trip to the main thread).
#[cfg(not(target_os = "linux"))]
fn follow_pointer(app: AppHandle) {
    use std::time::Duration;
    /// Farther than this (logical px) from the drawn pill, the pointer can't reach it before the next look.
    const NEAR: f64 = 120.0;
    let me = WATCHER.fetch_add(1, Ordering::SeqCst) + 1;
    let spawned = std::thread::Builder::new().name("nexq-voice-pointer".into()).spawn(move || {
        let mut ignoring: Option<bool> = None;
        // The window's top left (physical px), its scale, and the move it was read at.
        let mut frame: Option<(f64, f64, f64, u64)> = None;
        while WATCHER.load(Ordering::SeqCst) == me {
            let Some(window) = app.get_webview_window(PILL) else { return };
            if PILL_HIDDEN_AT.load(Ordering::SeqCst) != 0 {
                std::thread::sleep(Duration::from_millis(250));
                continue;
            }
            let moves = PILL_MOVES.load(Ordering::SeqCst);
            if frame.is_none_or(|f| f.3 != moves) {
                frame = match (window.outer_position(), window.scale_factor()) {
                    (Ok(origin), Ok(scale)) => Some((origin.x as f64, origin.y as f64, scale, moves)),
                    _ => None,
                };
            }
            let (Some((left, top, scale, _)), Ok(cursor)) = (frame, app.cursor_position()) else {
                std::thread::sleep(Duration::from_millis(100));
                continue;
            };
            let (x, y) = ((cursor.x - left) / scale, (cursor.y - top) / scale);
            let hit = *HIT.lock().unwrap_or_else(|e| e.into_inner());
            let inside = hit.is_some_and(|h| h.contains(x, y));
            if ignoring != Some(!inside) && window.set_ignore_cursor_events(!inside).is_ok() {
                // Ignored, the page hears no more of the pointer: it is told it left.
                if ignoring == Some(false) {
                    let _ = app.emit_to(PILL, POINTER_LEFT_EVENT, ());
                }
                ignoring = Some(!inside);
            }
            let near = hit.is_some_and(|h| h.distance(x, y) < NEAR);
            std::thread::sleep(Duration::from_millis(if near { 33 } else { 100 }));
        }
    });
    if let Err(e) = spawned {
        log::warn!("Voice: the pill can't let clicks through ({e})");
    }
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
        if let Some(pos) = placed(app, &window, ASK_W, ASK_H, ASK_BOTTOM) {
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
        assert_eq!(a.distance(30.0, 40.0), 0.0);
        assert_eq!(a.distance(53.0, 64.0), 5.0);
        assert_eq!(a.distance(0.0, 30.0), 10.0);
    }

    #[test]
    fn the_kwin_script_quotes_the_titles_and_only_touches_nexqs_windows() {
        let s = kwin_script(42, "NexQ: \"dictation\"", "NexQ · question", PillPosition::BottomCenter);
        assert!(s.contains(r#"PILL = "NexQ: \"dictation\"""#));
        assert!(s.contains("ASK = \"NexQ · question\""));
        assert!(s.contains("var pid = 42"));
        assert!(s.contains("w.pid !== pid) return"));
        assert!(s.contains(r#"SIDE = "center", TOP = false"#));
        // The windows already open are placed again when the script is loaded with a new position.
        assert!(s.contains(".forEach(setup)"));
        let top_right = kwin_script(42, "p", "a", PillPosition::TopRight);
        assert!(top_right.contains(r#"SIDE = "right", TOP = true"#));
    }

    #[test]
    fn a_voice_window_sits_at_the_chosen_side_and_edge_of_the_work_area() {
        // A 1920×1040 work area that starts 40 px down (a panel on top).
        let (origin, size) = ((0.0, 40.0), (1920.0, 1040.0));
        assert_eq!(spot(origin, size, 380.0, 76.0, PillPosition::BottomCenter, 16.0), (770.0, 40.0 + 1040.0 - 76.0 - 16.0));
        assert_eq!(spot(origin, size, 380.0, 76.0, PillPosition::TopLeft, 16.0), (SIDE_GAP, 56.0));
        assert_eq!(spot(origin, size, 380.0, 76.0, PillPosition::TopRight, 16.0), (1920.0 - 380.0 - SIDE_GAP, 56.0));
        // The question window keeps clear of the pill on the same side.
        let (_, ask_top) = spot(origin, size, 460.0, 580.0, PillPosition::TopCenter, ASK_BOTTOM);
        assert!(ask_top >= 56.0 + PILL_H);
        let (_, ask_bottom) = spot(origin, size, 460.0, 580.0, PillPosition::BottomLeft, ASK_BOTTOM);
        assert!(ask_bottom + 580.0 <= 40.0 + 1040.0 - 16.0 - PILL_H);
        // A work area smaller than the window: the window starts at its top left.
        assert_eq!(spot(origin, (300.0, 50.0), 380.0, 76.0, PillPosition::BottomRight, 16.0), (0.0, 40.0));
    }

    #[test]
    fn the_position_is_saved_in_snake_case_and_defaults_to_the_bottom_center() {
        assert_eq!(serde_json::to_string(&PillPosition::TopRight).unwrap(), "\"top_right\"");
        assert_eq!(PillPosition::default(), PillPosition::BottomCenter);
    }
}
