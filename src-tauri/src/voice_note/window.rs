//! The voice note window: a small card at the top of the screen while a note is recorded and
//! saved. It never takes the focus (the person stays in the app they were in), and it is
//! destroyed, never hidden, once the note is saved: a webview costs memory, and a note is
//! recorded now and then.
//!
//! Hide from screen share follows the setting without a line here: every new window gets it
//! from `stealth_commands::apply_to_new_window`.

use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

pub const WINDOW: &str = "voice-note";
const WIDTH: f64 = 420.0;
const HEIGHT: f64 = 64.0;
const TOP_MARGIN: f64 = 14.0;

fn window(app: &AppHandle) -> tauri::Result<WebviewWindow> {
    if let Some(w) = app.get_webview_window(WINDOW) {
        return Ok(w);
    }
    WebviewWindowBuilder::new(app, WINDOW, WebviewUrl::App("index.html?view=voice-note".into()))
        .title(crate::tray::catalog::text(crate::tray::catalog::Msg::WindowVoiceNote))
        .inner_size(WIDTH, HEIGHT)
        .resizable(false)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .focused(false)
        .visible(false)
        .build()
}

/// Shows the window at the top center of the screen, without taking the focus. Not from a
/// synchronous command: making a window there deadlocks on Windows.
pub fn show(app: &AppHandle) -> tauri::Result<()> {
    let window = window(app)?;
    // A window still up from the last note may have grown for its workspace list.
    window.set_size(tauri::LogicalSize::new(WIDTH, HEIGHT))?;
    if let Some(monitor) = window.primary_monitor()?.or(window.current_monitor()?) {
        let scale = monitor.scale_factor();
        let size = monitor.size().to_logical::<f64>(scale);
        let origin = monitor.position().to_logical::<f64>(scale);
        let x = origin.x + (size.width - WIDTH) / 2.0;
        window.set_position(tauri::LogicalPosition::new(x, origin.y + TOP_MARGIN))?;
    }
    #[cfg(target_os = "windows")]
    {
        use windows::Win32::Foundation::HWND;
        use windows::Win32::UI::WindowsAndMessaging::{ShowWindow, SW_SHOWNOACTIVATE};
        let hwnd = window.hwnd()?;
        unsafe {
            let _ = ShowWindow(HWND(hwnd.0 as *mut _), SW_SHOWNOACTIVATE);
        }
        window.set_always_on_top(true)?;
    }
    #[cfg(not(target_os = "windows"))]
    window.show()?;
    Ok(())
}

pub fn close(app: &AppHandle) {
    if let Some(w) = app.get_webview_window(WINDOW) {
        let _ = w.destroy();
    }
}
