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

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
#[cfg(not(target_os = "linux"))]
use std::sync::atomic::AtomicU64;
use std::sync::{LazyLock, Mutex};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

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

/// [`spot`] in a monitor's physical pixels: the window's logical size and gaps scaled by its factor.
fn spot_scaled(origin: (f64, f64), size: (f64, f64), w: f64, h: f64, pos: PillPosition, lift: f64, scale: f64) -> (f64, f64) {
    let (x, y) = spot((origin.0 / scale, origin.1 / scale), (size.0 / scale, size.1 / scale), w, h, pos, lift);
    (x * scale, y * scale)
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

    fn snap(self) -> Self {
        Self {
            x: self.x.floor(),
            y: self.y.floor(),
            width: self.width.max(0.0).ceil(),
            height: self.height.max(0.0).ceil(),
        }
    }
}

static HIT_AREAS: LazyLock<Mutex<HashMap<&'static str, HitArea>>> = LazyLock::new(|| Mutex::new(HashMap::new()));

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
/// at the chosen position, `lift` from the top or bottom of the work area. In physical pixels of
/// that monitor: a logical position would be scaled by the monitor the window is on now, which on
/// mixed-DPI desktops is another one.
fn placed(app: &AppHandle, window: &WebviewWindow, w: f64, h: f64, lift: f64) -> Option<PhysicalPosition<i32>> {
    let monitor = app
        .cursor_position()
        .ok()
        .and_then(|p| app.monitor_from_point(p.x, p.y).ok().flatten())
        .or_else(|| window.primary_monitor().ok().flatten())
        .or_else(|| window.current_monitor().ok().flatten())?;
    let scale = monitor.scale_factor();
    let area = monitor.work_area();
    let origin = (f64::from(area.position.x), f64::from(area.position.y));
    let size = (f64::from(area.size.width), f64::from(area.size.height));
    let (x, y) = spot_scaled(origin, size, w, h, position(), lift, scale);
    Some(PhysicalPosition::new(x.round() as i32, y.round() as i32))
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
  function area(w) {{ return workspace.clientArea(KWin.MaximizeArea, (w && w.output) || workspace.activeScreen, workspace.currentDesktop); }}
  function place(w, lift) {{
    var a = area(w), g = w.frameGeometry;
    if (!g || g.width <= 0 || g.height <= 0) return;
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
fn ensure_kwin_script(app: &AppHandle) {
    if !kde_wayland() || KWIN_LOADED.swap(true, Ordering::SeqCst) {
        return;
    }
    load_kwin_script(app);
}

fn load_kwin_script(app: &AppHandle) {
    #[cfg(target_os = "linux")]
    {
        let pill_title = app.get_webview_window(PILL).and_then(|w| w.title().ok()).unwrap_or_else(|| text(Msg::WindowVoicePill));
        let ask_title = app.get_webview_window(ASK).and_then(|w| w.title().ok()).unwrap_or_else(|| text(Msg::WindowVoiceAsk));
        let script = kwin_script(std::process::id(), &pill_title, &ask_title, position());
        if let Err(e) = crate::linux_capture::run_kwin_script("nexq-voice-windows", &script) {
            log::warn!("Voice: couldn't ask KWin to place the voice windows: {e}");
            KWIN_LOADED.store(false, Ordering::SeqCst);
        }
    }
    #[cfg(not(target_os = "linux"))]
    let _ = app;
}

/// Unload the voice-window KWin script and remove its temp file on app exit.
pub fn cleanup() {
    #[cfg(target_os = "linux")]
    if KWIN_LOADED.swap(false, Ordering::SeqCst) {
        crate::linux_capture::unload_kwin_script("nexq-voice-windows");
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
            let app = app.clone();
            tauri::async_runtime::spawn_blocking(move || load_kwin_script(&app));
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
}

/// Keep the GTK/WebKit pill window locked to `PILL_W`×`PILL_H` (prevents GTK3 non-resizable 200 px clamp on X11).
#[cfg(target_os = "linux")]
fn enforce_pill_size_and_place(app: &AppHandle, window: &WebviewWindow) {
    use gtk::prelude::*;
    fn lock_size(widget: &gtk::Widget, w: i32, h: i32) {
        widget.set_size_request(w, h);
        if let Some(container) = widget.downcast_ref::<gtk::Container>() {
            for child in container.children() {
                lock_size(&child, w, h);
            }
            container.connect_add(move |_, child| {
                child.set_size_request(w, h);
            });
        }
    }
    let (app_c, win_c) = (app.clone(), window.clone());
    let _ = app.run_on_main_thread(move || {
        let Ok(gtk_window) = win_c.gtk_window() else { return };
        let (w, h) = (PILL_W as i32, PILL_H as i32);
        lock_size(gtk_window.upcast_ref::<gtk::Widget>(), w, h);
        gtk_window.resize(w, h);
        let place_app = app_c.clone();
        let place_win = win_c.clone();
        gtk_window.connect_configure_event(move |gw, event| {
            let (_, eh) = event.size();
            let alloc = gw.allocation();
            if eh as i32 > h + 2 || alloc.height() > h + 2 {
                gw.resize(w, h);
                if !kde_wayland() {
                    if let Some(pos) = placed(&place_app, &place_win, PILL_W, PILL_H, PILL_BOTTOM) {
                        let _ = place_win.set_position(pos);
                    }
                }
            }
            false
        });
    });
}

fn is_window_visible(window: &WebviewWindow) -> bool {
    #[cfg(target_os = "windows")]
    {
        use windows::Win32::Foundation::HWND;
        use windows::Win32::UI::WindowsAndMessaging::IsWindowVisible;
        return window
            .hwnd()
            .is_ok_and(|h| unsafe { IsWindowVisible(HWND(h.0 as *mut _)) }.as_bool());
    }
    #[cfg(not(target_os = "windows"))]
    {
        window.is_visible().unwrap_or(true)
    }
}

/// The pill, made (and shown, without the focus) when it isn't there.
pub fn show_pill(app: &AppHandle) -> tauri::Result<WebviewWindow> {
    PILL_HIDDEN_AT.store(0, Ordering::SeqCst);
    if let Some(w) = app.get_webview_window(PILL) {
        if !is_window_visible(&w) {
            show_without_focus(&w)?;
        }
        return Ok(w);
    }
    ensure_kwin_script(app);
    let window = WebviewWindowBuilder::new(app, PILL, WebviewUrl::App("index.html?view=voice-pill".into()))
        .title(text(Msg::WindowVoicePill))
        .inner_size(PILL_W, PILL_H)
        .min_inner_size(PILL_W, PILL_H)
        .max_inner_size(PILL_W, PILL_H)
        .resizable(false)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(true)
        .visible_on_all_workspaces(true)
        .skip_taskbar(true)
        .focused(false)
        .focusable(false)
        // macOS: the first click on a window that never takes the focus goes to the page, rather
        // than only bringing the pointer to it (the pill otherwise needed two clicks).
        .accept_first_mouse(true)
        .visible(false)
        .build()?;
    #[cfg(target_os = "macos")]
    crate::commands::stealth_commands::float_over_full_screen(&window.as_ref().window());
    #[cfg(target_os = "macos")]
    make_non_activating(&window);
    #[cfg(target_os = "linux")]
    enforce_pill_size_and_place(app, &window);
    if !kde_wayland() {
        if let Some(pos) = placed(app, &window, PILL_W, PILL_H, PILL_BOTTOM) {
            let _ = window.set_position(pos);
        }
    }
    #[cfg(target_os = "linux")]
    tell_when_the_pointer_leaves(app, &window);
    show_without_focus(&window)?;
    #[cfg(target_os = "linux")]
    if !kde_wayland() {
        if let Some(pos) = placed(app, &window, PILL_W, PILL_H, PILL_BOTTOM) {
            let _ = window.set_position(pos);
        }
    }
    // Until the page says where the pill is, only its middle takes clicks.
    set_hit_area(app, HitArea { x: PILL_W / 2.0 - 20.0, y: PILL_H - 52.0, width: 40.0, height: 40.0 });
    #[cfg(not(target_os = "linux"))]
    watch_window_hit_area(app.clone(), PILL, PointerEvents { entered: Some(POINTER_ENTERED_EVENT), left: Some(POINTER_LEFT_EVENT) });
    Ok(window)
}

pub fn close_pill(app: &AppHandle) {
    PILL_HIDDEN_AT.store(0, Ordering::SeqCst);
    clear_window_hit_area(PILL);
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
    hide_without_focus(&w);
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

/// Show a floating Win32 window topmost without stealing focus or going through `tao`'s
/// `WindowFlags` (which otherwise calls `SW_HIDE` when updating styles on a window built `.visible(false)`).
#[cfg(target_os = "windows")]
pub(crate) fn win_show_topmost_noactivate(window: &WebviewWindow) -> tauri::Result<()> {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{
        SetWindowPos, HWND_TOPMOST, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_SHOWWINDOW,
    };
    let hwnd = HWND(window.hwnd()?.0 as *mut _);
    unsafe {
        let _ = SetWindowPos(
            hwnd,
            Some(HWND_TOPMOST),
            0,
            0,
            0,
            0,
            SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW,
        );
    }
    Ok(())
}

fn hide_without_focus(window: &WebviewWindow) {
    #[cfg(target_os = "windows")]
    {
        use windows::Win32::Foundation::HWND;
        use windows::Win32::UI::WindowsAndMessaging::{ShowWindow, SW_HIDE};
        if let Ok(hwnd) = window.hwnd() {
            unsafe {
                let _ = ShowWindow(HWND(hwnd.0 as *mut _), SW_HIDE);
            }
        }
        return;
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = window.hide();
    }
}

fn show_without_focus(window: &WebviewWindow) -> tauri::Result<()> {
    #[cfg(target_os = "windows")]
    {
        return win_show_topmost_noactivate(window);
    }
    #[allow(unreachable_code)]
    window.show()
}

/// Makes the pill a non-activating panel: a click on it neither activates NexQ nor brings any of
/// its windows to the front, so the app being dictated into keeps the focus (and gets the paste).
#[cfg(target_os = "macos")]
fn make_non_activating(window: &WebviewWindow) {
    let target = window.clone();
    // AppKit must only be touched from the main thread.
    let queued = window.run_on_main_thread(move || match target.ns_window() {
        // SAFETY: `ptr` is the live NSWindow backing this window, on the main thread.
        Ok(ptr) if !ptr.is_null() => unsafe { macos_panel::make_non_activating(ptr) },
        Ok(_) => log::warn!("Voice: the pill has no NSWindow; a click on it will activate NexQ"),
        Err(e) => log::warn!("Voice: the pill has no NSWindow ({e}); a click on it will activate NexQ"),
    });
    if let Err(e) = queued {
        log::warn!("Voice: couldn't reach the main thread to make the pill non-activating: {e}");
    }
}

/// An NSPanel that never becomes key or main, set as the pill window's class: only a panel can be
/// non-activating, and AppKit makes a window one after it is created by changing its class.
#[cfg(target_os = "macos")]
mod macos_panel {
    use std::sync::OnceLock;

    use objc2::runtime::{AnyClass, AnyObject, Bool, ClassBuilder, Sel};
    use objc2::{msg_send, sel};

    /// NSWindowStyleMaskNonactivatingPanel.
    const NON_ACTIVATING_PANEL: usize = 1 << 7;

    extern "C-unwind" fn no(_: &AnyObject, _: Sel) -> Bool {
        Bool::NO
    }

    fn panel_class() -> Option<&'static AnyClass> {
        static CLASS: OnceLock<Option<&'static AnyClass>> = OnceLock::new();
        *CLASS.get_or_init(|| {
            let mut builder = ClassBuilder::new(c"NexQNonActivatingPanel", AnyClass::get(c"NSPanel")?)?;
            // SAFETY: both selectors take no argument and return BOOL.
            unsafe {
                builder.add_method(sel!(canBecomeKeyWindow), no as extern "C-unwind" fn(_, _) -> _);
                builder.add_method(sel!(canBecomeMainWindow), no as extern "C-unwind" fn(_, _) -> _);
            }
            Some(builder.register())
        })
    }

    /// # Safety
    /// `ns_window` must point to a live NSWindow, on the main thread.
    pub unsafe fn make_non_activating(ns_window: *mut std::ffi::c_void) {
        let window = ns_window as *mut AnyObject;
        let Some(panel) = panel_class() else {
            log::warn!("Voice: no NSPanel class; a click on the pill will activate NexQ");
            return;
        };
        let current = (*window).class();
        if current != panel {
            // The object was allocated for its own class: the panel class must not need more room.
            if panel.instance_size() > current.instance_size() {
                log::warn!("Voice: the pill's window class can't become a panel; a click on it will activate NexQ");
                return;
            }
            objc2::ffi::object_setClass(window, panel);
        }
        let window: &AnyObject = &*window;
        let mask: usize = msg_send![window, styleMask];
        let _: () = msg_send![window, setStyleMask: mask | NON_ACTIVATING_PANEL];
        // A panel hides when its app is not the active one, and NexQ rarely is while dictating.
        let _: () = msg_send![window, setHidesOnDeactivate: false];
    }
}

/// The pill's drawn shape changed: only that part takes clicks.
pub fn set_hit_area(app: &AppHandle, area: HitArea) {
    set_window_hit_area(app, PILL, area);
}

/// Set the interactive hit region of any floating window (`voice-pill`, `meeting-prompt`).
pub(crate) fn set_window_hit_area(app: &AppHandle, label: &'static str, area: HitArea) {
    let area = area.snap();
    {
        let mut areas = HIT_AREAS.lock().unwrap_or_else(|e| e.into_inner());
        // The same area again changes nothing: no trip to the main thread.
        if areas.get(label) == Some(&area) && app.get_webview_window(label).is_some() {
            return;
        }
        areas.insert(label, area);
    }
    #[cfg(target_os = "linux")]
    {
        // GTK's input shape: the compositor sends clicks outside it to the window below (X11 and Wayland).
        let Some(window) = app.get_webview_window(label) else { return };
        let _ = app.run_on_main_thread(move || {
            use gtk::prelude::WidgetExt;
            let Ok(gtk_window) = window.gtk_window() else { return };
            let rect = gtk::cairo::RectangleInt::new(area.x as i32, area.y as i32, area.width as i32, area.height as i32);
            gtk_window.input_shape_combine_region(Some(&gtk::cairo::Region::create_rectangle(&rect)));
        });
    }
    #[cfg(not(target_os = "linux"))]
    let _ = app;
}

/// Forget the hit region (and stop any pointer watcher) when a floating window is destroyed.
pub(crate) fn clear_window_hit_area(label: &'static str) {
    HIT_AREAS.lock().unwrap_or_else(|e| e.into_inner()).remove(label);
    #[cfg(not(target_os = "linux"))]
    WATCHERS.lock().unwrap_or_else(|e| e.into_inner()).remove(label);
}

/// The pointer left the part of the pill that takes clicks (the page shrinks the pill back).
pub const POINTER_LEFT_EVENT: &str = "voice_pill_pointer_left";
/// The pointer came onto the pill's interactive region, told to the page: a window that never
/// takes the focus gets no pointer moves in its webview on macOS, so the page can't see it come.
#[cfg(not(target_os = "linux"))]
pub const POINTER_ENTERED_EVENT: &str = "voice_pill_pointer_entered";

/// What a pointer watcher tells its window when the pointer comes onto or leaves its region.
#[cfg(not(target_os = "linux"))]
#[derive(Clone, Copy, Default)]
pub(crate) struct PointerEvents {
    pub entered: Option<&'static str>,
    pub left: Option<&'static str>,
}

/// The page can't always tell the pointer left: a quick move takes it off the input shape in one
/// step, and on Wayland the leave carries no position, so the web view's last one (on the pill)
/// stands. GTK's own leave and focus-out events say it.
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
            let app_add = app.clone();
            container.connect_add(move |_, child| {
                watch(child, &app_add);
            });
        }
    }
    let (app, window) = (app.clone(), window.clone());
    let _ = app.clone().run_on_main_thread(move || {
        if let Ok(gtk_window) = window.gtk_window() {
            watch(gtk_window.upcast_ref::<gtk::Widget>(), &app);
            let to_focus = app.clone();
            gtk_window.connect_focus_out_event(move |_, _| {
                let _ = to_focus.emit_to(PILL, POINTER_LEFT_EVENT, ());
                gtk::glib::Propagation::Proceed
            });
        }
    });
}

#[cfg(any(target_os = "windows", test))]
pub(crate) fn win_point_to_window_local(pt: (i32, i32), rect_origin: (i32, i32), dpi: u32) -> (f64, f64) {
    let scale = if dpi > 0 { f64::from(dpi) / 96.0 } else { 1.0 };
    (f64::from(pt.0 - rect_origin.0) / scale, f64::from(pt.1 - rect_origin.1) / scale)
}

#[cfg(any(target_os = "macos", test))]
pub(crate) fn cocoa_point_to_window_local(mouse: (f64, f64), frame_origin: (f64, f64), frame_size: (f64, f64)) -> (f64, f64) {
    (mouse.0 - frame_origin.0, (frame_origin.1 + frame_size.1) - mouse.1)
}

#[cfg(not(target_os = "linux"))]
static WATCHERS: LazyLock<Mutex<HashMap<&'static str, u64>>> = LazyLock::new(|| Mutex::new(HashMap::new()));
#[cfg(not(target_os = "linux"))]
static NEXT_WATCHER: AtomicU64 = AtomicU64::new(0);

#[cfg(not(target_os = "linux"))]
fn watcher_active(label: &'static str, id: u64) -> bool {
    WATCHERS.lock().unwrap_or_else(|e| e.into_inner()).get(label).copied() == Some(id)
}

#[cfg(target_os = "macos")]
enum PollResult {
    Hidden,
    State { ignoring: bool, near: bool, left: bool, entered: bool },
}

/// Windows and macOS have no input shape for a webview window: a floating window lets clicks through
/// while the pointer is outside its interactive region.
#[cfg(target_os = "windows")]
pub(crate) fn watch_window_hit_area(app: AppHandle, label: &'static str, events: PointerEvents) {
    use std::time::Duration;
    use windows::Win32::Foundation::{HWND, POINT, RECT};
    use windows::Win32::UI::HiDpi::GetDpiForWindow;
    use windows::Win32::UI::WindowsAndMessaging::{
        GetCursorPos, GetWindowLongPtrW, GetWindowRect, IsWindowVisible, SetWindowLongPtrW, SetWindowPos,
        GWL_EXSTYLE, SWP_ASYNCWINDOWPOS, SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_NOZORDER,
        WS_EX_LAYERED, WS_EX_TRANSPARENT,
    };

    const NEAR: f64 = 120.0;
    let me = NEXT_WATCHER.fetch_add(1, Ordering::SeqCst) + 1;
    WATCHERS.lock().unwrap_or_else(|e| e.into_inner()).insert(label, me);

    let set_click_through = |hwnd: HWND, ignore: bool| {
        let mask = (WS_EX_TRANSPARENT.0 | WS_EX_LAYERED.0) as isize;
        unsafe {
            let ex = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
            let next = if ignore { ex | mask } else { ex & !mask };
            if next != ex {
                SetWindowLongPtrW(hwnd, GWL_EXSTYLE, next);
                let _ = SetWindowPos(
                    hwnd,
                    None,
                    0,
                    0,
                    0,
                    0,
                    SWP_NOZORDER | SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_FRAMECHANGED | SWP_ASYNCWINDOWPOS,
                );
            }
        }
    };

    let spawned = std::thread::Builder::new().name(format!("nexq-pointer-{label}")).spawn(move || {
        let mut ignoring: Option<bool> = None;
        while watcher_active(label, me) {
            let Some(window) = app.get_webview_window(label) else { return };
            if label == PILL && PILL_HIDDEN_AT.load(Ordering::SeqCst) != 0 {
                ignoring = None;
                std::thread::sleep(Duration::from_millis(250));
                continue;
            }
            let Ok(raw_hwnd) = window.hwnd() else {
                std::thread::sleep(Duration::from_millis(100));
                continue;
            };
            let hwnd = HWND(raw_hwnd.0 as *mut _);
            if !unsafe { IsWindowVisible(hwnd) }.as_bool() {
                ignoring = None;
                std::thread::sleep(Duration::from_millis(250));
                continue;
            }
            let hit = HIT_AREAS.lock().unwrap_or_else(|e| e.into_inner()).get(label).copied();
            let Some(hit) = hit else {
                std::thread::sleep(Duration::from_millis(100));
                continue;
            };
            let mut pt = POINT::default();
            let mut rect = RECT::default();
            let got = unsafe { GetCursorPos(&mut pt).is_ok() && GetWindowRect(hwnd, &mut rect).is_ok() };
            if !got {
                std::thread::sleep(Duration::from_millis(100));
                continue;
            }
            let dpi = unsafe { GetDpiForWindow(hwnd) };
            let (x, y) = win_point_to_window_local((pt.x, pt.y), (rect.left, rect.top), dpi);
            let inside = hit.contains(x, y);
            let want_ignore = !inside;
            if ignoring != Some(want_ignore) {
                set_click_through(hwnd, want_ignore);
                let event = if want_ignore { events.left.filter(|_| ignoring == Some(false)) } else { events.entered };
                if let Some(ev) = event {
                    let _ = app.emit_to(label, ev, ());
                }
                ignoring = Some(want_ignore);
            }
            let near = hit.distance(x, y) < NEAR;
            std::thread::sleep(Duration::from_millis(if near { 33 } else { 100 }));
        }
    });
    if let Err(e) = spawned {
        log::warn!("Voice: '{label}' can't let clicks through ({e})");
    }
}

/// macOS pointer watcher using native Cocoa logical coordinates (`[NSEvent mouseLocation]` and
/// `[nsWindow frame]`), avoiding `tao`'s mixed-DPI coordinate mismatch and stale frame cache.
#[cfg(target_os = "macos")]
pub(crate) fn watch_window_hit_area(app: AppHandle, label: &'static str, events: PointerEvents) {
    use std::sync::mpsc;
    use std::time::Duration;
    use objc2::encode::{Encode, Encoding, RefEncode};
    use objc2::msg_send;
    use objc2::runtime::{AnyClass, AnyObject, Bool};

    #[repr(C)]
    #[derive(Clone, Copy)]
    struct CGPoint {
        x: f64,
        y: f64,
    }
    #[repr(C)]
    #[derive(Clone, Copy)]
    struct CGSize {
        width: f64,
        height: f64,
    }
    #[repr(C)]
    #[derive(Clone, Copy)]
    struct CGRect {
        origin: CGPoint,
        size: CGSize,
    }
    // SAFETY: 64-bit macOS Objective-C type encodings for CGPoint, CGSize, and CGRect.
    unsafe impl Encode for CGPoint {
        const ENCODING: Encoding = Encoding::Struct("CGPoint", &[f64::ENCODING, f64::ENCODING]);
    }
    unsafe impl RefEncode for CGPoint {
        const ENCODING_REF: Encoding = Encoding::Pointer(&Self::ENCODING);
    }
    unsafe impl Encode for CGSize {
        const ENCODING: Encoding = Encoding::Struct("CGSize", &[f64::ENCODING, f64::ENCODING]);
    }
    unsafe impl RefEncode for CGSize {
        const ENCODING_REF: Encoding = Encoding::Pointer(&Self::ENCODING);
    }
    unsafe impl Encode for CGRect {
        const ENCODING: Encoding = Encoding::Struct("CGRect", &[CGPoint::ENCODING, CGSize::ENCODING]);
    }
    unsafe impl RefEncode for CGRect {
        const ENCODING_REF: Encoding = Encoding::Pointer(&Self::ENCODING);
    }

    const NEAR: f64 = 120.0;
    let me = NEXT_WATCHER.fetch_add(1, Ordering::SeqCst) + 1;
    WATCHERS.lock().unwrap_or_else(|e| e.into_inner()).insert(label, me);

    let spawned = std::thread::Builder::new().name(format!("nexq-pointer-{label}")).spawn(move || {
        let mut ignoring: Option<bool> = None;
        while watcher_active(label, me) {
            let Some(window) = app.get_webview_window(label) else { return };
            if label == PILL && PILL_HIDDEN_AT.load(Ordering::SeqCst) != 0 {
                ignoring = None;
                std::thread::sleep(Duration::from_millis(250));
                continue;
            }
            let hit = HIT_AREAS.lock().unwrap_or_else(|e| e.into_inner()).get(label).copied();
            let Some(hit) = hit else {
                std::thread::sleep(Duration::from_millis(100));
                continue;
            };
            let prev = ignoring;
            let (tx, rx) = mpsc::sync_channel::<Option<PollResult>>(1);
            let target = window.clone();
            if app
                .run_on_main_thread(move || {
                    objc2::rc::autoreleasepool(|_| {
                        let res = (|| {
                            let ptr = target.ns_window().ok()?;
                            if ptr.is_null() {
                                return None;
                            }
                            // SAFETY: running on the macOS main thread with a live NSWindow backing `target`.
                            let ns_window: &AnyObject = unsafe { &*(ptr as *const AnyObject) };
                            let visible: Bool = unsafe { msg_send![ns_window, isVisible] };
                            if !visible.as_bool() {
                                return Some(PollResult::Hidden);
                            }
                            let ns_event = AnyClass::get(c"NSEvent")?;
                            let mouse: CGPoint = unsafe { msg_send![ns_event, mouseLocation] };
                            let frame: CGRect = unsafe { msg_send![ns_window, frame] };
                            let (x, y) = cocoa_point_to_window_local((mouse.x, mouse.y), (frame.origin.x, frame.origin.y), (frame.size.width, frame.size.height));
                            let inside = hit.contains(x, y);
                            let want_ignore = !inside;
                            if prev != Some(want_ignore) {
                                let _: () = unsafe { msg_send![ns_window, setIgnoresMouseEvents: Bool::new(want_ignore)] };
                            }
                            Some(PollResult::State {
                                ignoring: want_ignore,
                                near: hit.distance(x, y) < NEAR,
                                left: prev == Some(false) && want_ignore,
                                entered: prev != Some(false) && !want_ignore,
                            })
                        })();
                        let _ = tx.send(res);
                    });
                })
                .is_err()
            {
                return;
            }
            let Ok(Some(result)) = rx.recv_timeout(Duration::from_millis(200)) else {
                std::thread::sleep(Duration::from_millis(100));
                continue;
            };
            match result {
                PollResult::Hidden => {
                    ignoring = None;
                    std::thread::sleep(Duration::from_millis(250));
                }
                PollResult::State { ignoring: next, near, left, entered } => {
                    ignoring = Some(next);
                    let event = if left { events.left } else if entered { events.entered } else { None };
                    if let Some(ev) = event {
                        let _ = app.emit_to(label, ev, ());
                    }
                    std::thread::sleep(Duration::from_millis(if near { 33 } else { 100 }));
                }
            }
        }
    });
    if let Err(e) = spawned {
        log::warn!("Voice: '{label}' can't let clicks through ({e})");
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
    ensure_kwin_script(app);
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
    fn on_a_scaled_monitor_the_window_is_placed_in_that_monitors_pixels() {
        // A second monitor at 200 %, right of a 1920 px one: 3840×2160 physical from x = 1920.
        let (x, y) = spot_scaled((1920.0, 0.0), (3840.0, 2160.0), 380.0, 76.0, PillPosition::BottomCenter, 16.0, 2.0);
        // Centred on it, the window's 760×152 physical box 32 px up from the bottom.
        assert_eq!((x, y), (1920.0 + (3840.0 - 760.0) / 2.0, 2160.0 - 152.0 - 32.0));
    }

    #[test]
    fn the_position_is_saved_in_snake_case_and_defaults_to_the_bottom_center() {
        assert_eq!(serde_json::to_string(&PillPosition::TopRight).unwrap(), "\"top_right\"");
        assert_eq!(PillPosition::default(), PillPosition::BottomCenter);
    }

    #[test]
    fn windows_local_coordinates_account_for_monitor_dpi() {
        // 150% monitor (144 DPI): window top-left at physical (1920, 900), pointer 30 physical px in.
        assert_eq!(win_point_to_window_local((1950, 930), (1920, 900), 144), (20.0, 20.0));
        // Zero DPI falls back to 1.0x scale cleanly.
        assert_eq!(win_point_to_window_local((110, 225), (100, 200), 0), (10.0, 25.0));
    }

    #[test]
    fn macos_cocoa_coordinates_flip_y_relative_to_window_top_left() {
        // NSWindow at Cocoa (500, 100) with size (380, 76): top edge is y = 176 in Cocoa.
        // Pointer at (520, 166) is 20 pt right of left edge and 10 pt down from top edge.
        assert_eq!(cocoa_point_to_window_local((520.0, 166.0), (500.0, 100.0), (380.0, 76.0)), (20.0, 10.0));
    }

    #[test]
    fn hit_area_snap_rounds_outward_to_integer_pixels() {
        let snapped = HitArea { x: 10.8, y: 20.2, width: 39.1, height: 40.0 }.snap();
        assert_eq!(snapped, HitArea { x: 10.0, y: 20.0, width: 40.0, height: 40.0 });
    }
}
