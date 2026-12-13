//! Meeting detection: notice when a call app (Zoom, Teams, Google Meet,
//! Webex…) starts a meeting and offer to start NexQ, like Notion's desktop
//! meeting detection. Only *which process* holds an active microphone session
//! and its window titles are read — never any audio.
//!
//! A background thread samples every `check_interval_secs` (3 s by default,
//! at least 1 s); [`rules::Tracker`] turns
//! samples into one prompt per call. The prompt is a small always-on-top
//! window (`meeting-prompt`, `index.html?view=meeting-prompt`) shown without
//! taking focus from the call, created when needed and closed afterwards.
//!
//! What happens to a call is its app's policy: ask (the prompt), start
//! automatically, or leave it alone. Once a meeting has started from a call
//! the same window turns into a small pill ("Meeting started", with Undo), and
//! later into "Call ended" with a countdown ([`autoend`]) that ends the
//! meeting through the same stop path as the tray's Stop, which every window
//! listens to, the hidden launcher included.
//!
//! Cost: an idle check reads the microphone sessions only (~3 ms, mostly
//! waiting on the Windows audio service; device handles are reused); window
//! titles are read only while a call app or browser holds the mic.

pub mod autoend;
pub mod probe;
#[cfg(target_os = "linux")]
mod probe_linux;
#[cfg(target_os = "macos")]
mod probe_macos;
pub mod rules;

use std::sync::atomic::Ordering;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use tauri::{command, AppHandle, Emitter, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

use crate::state::AppState;
use autoend::{AutoEnd, AutoEndEvent, END_COUNTDOWN};
pub use rules::{AppPolicy, DetectedMeeting, MeetingDetectionConfig};

/// What the prompt window shows (mirrors `MeetingPromptInfo` in types.ts).
#[derive(Debug, Clone, serde::Serialize)]
pub struct MeetingPromptInfo {
    pub meeting: DetectedMeeting,
    pub auto_dismiss_secs: u32,
    pub default_scenario: String,
}

fn prompt_info(mut meeting: DetectedMeeting) -> MeetingPromptInfo {
    // the call app shows no title: the calendar event that fits this call names it
    if meeting.title.is_none() {
        meeting.title = crate::calendar::hint_for_detected_call(&meeting.app);
    }
    let config = with_detector(|d| d.config.clone());
    MeetingPromptInfo { meeting, auto_dismiss_secs: config.auto_dismiss_secs, default_scenario: config.default_scenario }
}
use rules::{Tracker, TrackerEvent};

pub const PROMPT_WINDOW: &str = "meeting-prompt";
const PROMPT_WIDTH: f64 = 480.0;
const PROMPT_HEIGHT: f64 = 104.0;
const PROMPT_TOP_MARGIN: f64 = 14.0;

/// What the window is showing, so a call that ends or a meeting that starts
/// never closes a card that is in use.
#[derive(Debug, Clone, PartialEq)]
enum Island {
    Closed,
    /// The offer card ("Zoom meeting detected").
    Offer,
    /// Start was pressed; the meeting is starting.
    Starting,
    /// "Meeting started" (about 4 s).
    Started(Linked),
    /// "Call ended", with the countdown running out at this time.
    Ending(Linked, Instant),
}

/// The meeting a pill is about.
#[derive(Debug, Clone, PartialEq)]
struct Linked {
    meeting_id: String,
    call: DetectedMeeting,
}

/// Phase of the pill (mirrors `IslandPill["phase"]` in types.ts).
#[derive(Debug, Clone, Copy, PartialEq, serde::Serialize)]
#[serde(rename_all = "snake_case")]
pub enum PillPhase {
    Started,
    Ending,
}

/// What the pill shows (mirrors `IslandPill` in types.ts).
#[derive(Debug, Clone, PartialEq, serde::Serialize)]
pub struct IslandPill {
    pub phase: PillPhase,
    pub meeting_id: String,
    pub app: String,
    pub app_name: String,
    pub title: Option<String>,
    /// Milliseconds left of the countdown (`ending` only).
    pub ends_in_ms: Option<u64>,
}

impl Island {
    fn pill(&self, now: Instant) -> Option<IslandPill> {
        let (phase, linked, ends_in_ms) = match self {
            Island::Started(l) => (PillPhase::Started, l, None),
            Island::Ending(l, ends_at) => {
                (PillPhase::Ending, l, Some(u64::try_from(ends_at.saturating_duration_since(now).as_millis()).unwrap_or(0)))
            }
            _ => return None,
        };
        Some(IslandPill {
            phase,
            meeting_id: linked.meeting_id.clone(),
            app: linked.call.app.clone(),
            app_name: linked.call.app_name.clone(),
            title: linked.call.title.clone(),
            ends_in_ms,
        })
    }
}

struct Detector {
    config: MeetingDetectionConfig,
    tracker: Tracker,
    auto_end: AutoEnd,
    island: Island,
}

static DETECTOR: Mutex<Option<Detector>> = Mutex::new(None);

/// Never call this from inside `f`: the detector is locked meanwhile.
fn with_detector<T>(f: impl FnOnce(&mut Detector) -> T) -> T {
    let mut guard = DETECTOR.lock().unwrap_or_else(|e| e.into_inner());
    let det = guard.get_or_insert_with(|| Detector {
        config: MeetingDetectionConfig::default(),
        tracker: Tracker::default(),
        auto_end: AutoEnd::default(),
        island: Island::Closed,
    });
    f(det)
}

/// Start the background detector (once, from setup).
pub fn start(app: &AppHandle) {
    let app = app.clone();
    let spawned = std::thread::Builder::new().name("meeting-detect".into()).spawn(move || {
        #[cfg(target_os = "windows")]
        unsafe {
            use windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        }
        loop {
            // A running countdown is checked every second so it ends on time.
            let interval = with_detector(|d| {
                let every = d.config.check_interval();
                if d.auto_end.is_counting() { every.min(Duration::from_secs(1)) } else { every }
            });
            std::thread::sleep(interval);
            let config = with_detector(|d| d.config.clone());
            let meeting_active = app.state::<AppState>().meeting_active.load(Ordering::SeqCst);
            // Sampling is skipped while off; while NexQ records the tracker still
            // follows the call so it doesn't prompt for it once NexQ stops.
            let calls = if config.enabled {
                let capturing = probe::capturing_processes();
                if rules::may_be_call(&capturing) {
                    rules::detect_all(&capturing, &probe::visible_windows(), &config)
                } else {
                    Vec::new()
                }
            } else {
                Vec::new()
            };
            let now = Instant::now();
            let (events, auto_end_events) = with_detector(|d| {
                let events = d.tracker.tick(now, calls.first().cloned(), meeting_active);
                let auto_end_events = d.auto_end.tick(now, &calls, config.enabled && config.end_when_call_ends, meeting_active);
                (events, auto_end_events)
            });
            for event in events {
                handle(&app, event);
            }
            for event in auto_end_events {
                handle_auto_end(&app, event);
            }
        }
    });
    if let Err(e) = spawned {
        log::warn!("Meeting detection unavailable: {e}");
    }
}

fn handle(app: &AppHandle, event: TrackerEvent) {
    match event {
        TrackerEvent::Prompt(meeting) => {
            let policy = with_detector(|d| d.config.policy_for_id(&meeting.app));
            log::info!("Meeting detected: {} ({:?}), policy {policy:?}", meeting.app_name, meeting.title);
            match policy {
                AppPolicy::Off => with_detector(|d| d.tracker.prompt_closed()),
                AppPolicy::Ask => {
                    with_detector(|d| d.island = Island::Offer);
                    if let Err(e) = show_prompt(app) {
                        log::warn!("Couldn't show the meeting prompt: {e}");
                    }
                    let _ = app.emit("meeting_detected", prompt_info(meeting));
                }
                AppPolicy::Auto => {
                    // The launcher starts it and tells us once it has (`detected_meeting_started`).
                    with_detector(|d| d.tracker.prompt_closed());
                    let _ = app.emit("meeting_autostart", prompt_info(meeting));
                }
            }
        }
        TrackerEvent::Ended => {
            log::info!("Detected meeting ended");
            hide_offer(app);
            let _ = app.emit("detected_meeting_ended", ());
        }
        TrackerEvent::Hide => hide_offer(app),
    }
}

fn handle_auto_end(app: &AppHandle, event: AutoEndEvent) {
    match event {
        AutoEndEvent::Countdown { meeting_id, call } => {
            log::info!("The call in {} ended; ending the meeting in {} s unless it comes back", call.app_name, END_COUNTDOWN.as_secs());
            let pill = with_detector(|d| {
                let now = Instant::now();
                d.island = Island::Ending(Linked { meeting_id, call }, now + END_COUNTDOWN);
                d.island.pill(now)
            });
            if let Err(e) = show_prompt(app) {
                log::warn!("Couldn't show the call-ended notice: {e}");
            }
            let _ = app.emit("meeting_island", pill);
        }
        AutoEndEvent::Cancelled => {
            if with_detector(|d| matches!(d.island, Island::Ending(..))) {
                close_island(app);
            }
        }
        AutoEndEvent::EndNow => {
            log::info!("The call ended: ending the meeting");
            stop_meeting(app);
            close_island(app);
        }
        AutoEndEvent::NewCall(call) => {
            log::info!("{} took over from the call: ending the meeting and offering the new call", call.app_name);
            stop_meeting(app);
            // The new call is offered, or started, by its app's policy once NexQ is free.
            with_detector(|d| d.tracker.reoffer());
            close_island(app);
        }
    }
}

/// End the meeting like the tray's Stop: every window runs `endMeetingFlow` and
/// saves what it holds (the summary, title and export follow in the launcher,
/// which keeps running while hidden).
fn stop_meeting(app: &AppHandle) {
    let _ = app.emit("tray_stop_meeting", ());
}

fn prompt_window(app: &AppHandle) -> tauri::Result<WebviewWindow> {
    if let Some(w) = app.get_webview_window(PROMPT_WINDOW) {
        return Ok(w);
    }
    WebviewWindowBuilder::new(app, PROMPT_WINDOW, WebviewUrl::App("index.html?view=meeting-prompt".into()))
        .title(crate::tray::catalog::text(crate::tray::catalog::Msg::WindowMeetingDetected))
        .inner_size(PROMPT_WIDTH, PROMPT_HEIGHT)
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

/// Show the window (card or pill) at the top center of the primary screen,
/// without taking focus from the call.
///
/// Hide from screen share follows the setting without a line here: every new
/// window gets it from `stealth_commands::apply_to_new_window` (on page load)
/// and its show hook, which set the affinity while the window is visible. The
/// window is destroyed, never hidden, when it is done, so no hidden WebView2
/// window ever has its affinity changed.
fn show_prompt(app: &AppHandle) -> tauri::Result<()> {
    #[cfg(target_os = "linux")]
    float_prompt_on_top();
    let window = prompt_window(app)?;
    if let Some(monitor) = window.primary_monitor()?.or(window.current_monitor()?) {
        let scale = monitor.scale_factor();
        let size = monitor.size().to_logical::<f64>(scale);
        let origin = monitor.position().to_logical::<f64>(scale);
        let x = origin.x + (size.width - PROMPT_WIDTH) / 2.0;
        let y = origin.y + PROMPT_TOP_MARGIN;
        window.set_position(tauri::LogicalPosition::new(x, y))?;
    }
    #[cfg(target_os = "windows")]
    {
        use windows::Win32::Foundation::HWND;
        use windows::Win32::UI::WindowsAndMessaging::{ShowWindow, SW_SHOWNOACTIVATE};
        let hwnd = window.hwnd()?;
        unsafe {
            let _ = ShowWindow(HWND(hwnd.0 as *mut _), SW_SHOWNOACTIVATE);
        }
        // Keep it above the (often full-screen) call window.
        window.set_always_on_top(true)?;
    }
    #[cfg(target_os = "macos")]
    {
        // Over a full-screen call too (its own Space).
        crate::commands::stealth_commands::float_over_full_screen(&window.as_ref().window());
        window.show()?;
        window.set_always_on_top(true)?;
    }
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    {
        window.show()?;
        window.set_always_on_top(true)?;
    }
    Ok(())
}

/// KDE Plasma under Wayland opens the prompt below the active window, wherever
/// it likes: KWin is told to keep it on top, at the top center. Reloaded only
/// when the window's (translated) title changes.
#[cfg(target_os = "linux")]
fn float_prompt_on_top() {
    static APPLIED: Mutex<Option<String>> = Mutex::new(None);
    let title = crate::tray::catalog::text(crate::tray::catalog::Msg::WindowMeetingDetected);
    let mut applied = APPLIED.lock().unwrap_or_else(|e| e.into_inner());
    if applied.as_deref() != Some(title.as_str()) {
        crate::linux_capture::float_on_top(std::slice::from_ref(&title), PROMPT_TOP_MARGIN as u32);
        *applied = Some(title);
    }
}

/// Close the prompt window entirely: a webview costs memory, and a call
/// prompts rarely (it is recreated, in well under a second, for the next).
fn hide_prompt(app: &AppHandle) {
    if let Some(w) = app.get_webview_window(PROMPT_WINDOW) {
        let _ = w.destroy();
    }
}

/// Close the window when it shows the offer card (a pill is not the offer to close).
fn hide_offer(app: &AppHandle) {
    let closes = with_detector(|d| {
        let offer = d.island == Island::Offer;
        if offer {
            d.island = Island::Closed;
        }
        offer
    });
    if closes {
        hide_prompt(app);
    }
}

/// Close whatever the window shows.
fn close_island(app: &AppHandle) {
    with_detector(|d| d.island = Island::Closed);
    hide_prompt(app);
    let _ = app.emit("meeting_island_closed", ());
}

/// Whether detection works on this computer (mirrors `MeetingDetectionSupport` in types.ts).
#[derive(Debug, Clone, PartialEq, serde::Serialize)]
pub struct DetectionSupport {
    /// Calls can be detected at all.
    pub available: bool,
    /// Why not, when not: `no_pipewire` (Linux), `macos_too_old` (before macOS 14).
    pub reason: Option<&'static str>,
    /// Calls in a browser tab can be recognized (window titles can be read).
    pub browser_tabs: bool,
    /// Why browser tabs can't be, when they can't: `macos_permission` (neither
    /// Accessibility nor Screen Recording is allowed), `wayland` (a Wayland desktop
    /// other than KDE Plasma, where only XWayland windows and Firefox's streams have a title).
    pub browser_note: Option<&'static str>,
}

/// The settings ask once on load (on macOS again after a permission may have changed).
#[command]
pub async fn get_meeting_detection_support() -> DetectionSupport {
    tauri::async_runtime::spawn_blocking(detection_support).await.unwrap_or(DetectionSupport {
        available: false,
        reason: None,
        browser_tabs: false,
        browser_note: None,
    })
}

fn detection_support() -> DetectionSupport {
    #[cfg(target_os = "windows")]
    {
        DetectionSupport { available: true, reason: None, browser_tabs: true, browser_note: None }
    }
    #[cfg(target_os = "linux")]
    {
        use crate::linux_capture::Desktop;
        let available = probe_linux::available();
        let browser_tabs = matches!(crate::linux_capture::desktop(), Desktop::X11 | Desktop::KdeWayland { .. });
        DetectionSupport {
            available,
            reason: (!available).then_some("no_pipewire"),
            browser_tabs,
            browser_note: (!browser_tabs).then_some("wayland"),
        }
    }
    #[cfg(target_os = "macos")]
    {
        let available = probe_macos::available();
        let browser_tabs = probe_macos::titles_readable();
        DetectionSupport {
            available,
            reason: (!available).then_some("macos_too_old"),
            browser_tabs,
            browser_note: (!browser_tabs).then_some("macos_permission"),
        }
    }
    #[cfg(not(any(target_os = "windows", target_os = "linux", target_os = "macos")))]
    {
        DetectionSupport { available: false, reason: None, browser_tabs: false, browser_note: None }
    }
}

/// macOS: ask for Accessibility, which lets detection read browser window
/// titles (macOS shows its own prompt, which leads to System Settings).
#[command]
pub async fn request_meeting_detection_permission() {
    #[cfg(target_os = "macos")]
    probe_macos::request_accessibility();
}

/// Apply the user's settings (pushed by the frontend on load and on change).
#[command]
pub fn set_meeting_detection_config(app: AppHandle, config: MeetingDetectionConfig) {
    let turned_off = !config.enabled;
    with_detector(|d| d.config = config);
    if turned_off {
        hide_offer(&app);
    }
}

/// The call in progress right now, as the detector last saw it (per-app audio
/// follows it). None when detection is off or no call is going.
pub fn current_call() -> Option<DetectedMeeting> {
    with_detector(|d| d.tracker.current().cloned())
}

/// The call the prompt is about (the prompt window asks on load).
#[command]
pub fn get_detected_meeting() -> Option<MeetingPromptInfo> {
    with_detector(|d| d.tracker.current().cloned()).map(prompt_info)
}

/// The pill the window should show, if it is one (the window asks on load,
/// before it asks for the offer).
#[command]
pub fn get_meeting_island() -> Option<IslandPill> {
    with_detector(|d| d.island.pill(Instant::now()))
}

/// Start was pressed on the offer: the window stays (as the pill) while the
/// launcher starts the meeting.
#[command]
pub fn meeting_prompt_accepted() {
    with_detector(|d| {
        d.tracker.prompt_closed();
        d.island = Island::Starting;
    });
}

/// The launcher started a meeting from a detected call (after Start, or by
/// "Start automatically"): follow the call to end the meeting with it, and show
/// the "Meeting started" pill.
///
/// `async`, never a plain `fn`: a plain command runs on the main thread, and the
/// first start of a call that has no card (the window was closed after the last
/// one, "Start automatically" never opens one) builds the window here. Building
/// a window on the main thread from inside a command blocks that thread for good
/// on Windows, which froze every window and left the new meeting half set up.
#[command]
pub async fn detected_meeting_started(app: AppHandle, meeting_id: String, detected: DetectedMeeting) {
    let pill = with_detector(|d| {
        d.tracker.prompt_closed();
        d.auto_end.link(meeting_id.clone(), detected.clone());
        d.island = Island::Started(Linked { meeting_id, call: detected });
        d.island.pill(Instant::now())
    });
    if let Err(e) = show_prompt(&app) {
        log::warn!("Couldn't show the meeting-started pill: {e}");
    }
    let _ = app.emit("meeting_island", pill);
}

/// "Keep going": this meeting is not ended when its call ends.
#[command]
pub fn keep_meeting_going(app: AppHandle) {
    with_detector(|d| d.auto_end.keep_going());
    close_island(&app);
}

/// "End now" while the countdown runs.
#[command]
pub fn end_detected_meeting_now(app: AppHandle) {
    with_detector(|d| d.auto_end.unlink());
    stop_meeting(&app);
    close_island(&app);
}

/// The prompt was dismissed, timed out or finished (the pill's time is up).
/// A "Call ended" countdown is not closed this way: it asks the user.
#[command]
pub fn dismiss_meeting_prompt(app: AppHandle) {
    let ending = with_detector(|d| {
        d.tracker.prompt_closed();
        let ending = matches!(d.island, Island::Ending(..));
        if !ending {
            d.island = Island::Closed;
        }
        ending
    });
    if !ending {
        hide_prompt(&app);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn linked() -> Linked {
        Linked {
            meeting_id: "m1".into(),
            call: DetectedMeeting { app: "zoom".into(), app_name: "Zoom".into(), title: Some("Standup".into()), exe: None },
        }
    }

    #[test]
    fn the_pill_carries_the_meeting_and_the_time_left() {
        let now = Instant::now();
        assert_eq!(Island::Offer.pill(now), None);
        assert_eq!(Island::Starting.pill(now), None);
        let started = Island::Started(linked()).pill(now).unwrap();
        assert_eq!((started.phase, started.app_name.as_str(), started.ends_in_ms), (PillPhase::Started, "Zoom", None));
        let ending = Island::Ending(linked(), now + Duration::from_secs(30)).pill(now + Duration::from_secs(12)).unwrap();
        assert_eq!((ending.phase, ending.ends_in_ms), (PillPhase::Ending, Some(18_000)));
        // Past the deadline it is zero, not negative.
        let late = Island::Ending(linked(), now).pill(now + Duration::from_secs(5)).unwrap();
        assert_eq!(late.ends_in_ms, Some(0));
    }

    #[test]
    fn the_pill_serializes_as_the_frontend_reads_it() {
        let now = Instant::now();
        let json = serde_json::to_value(Island::Ending(linked(), now + Duration::from_secs(30)).pill(now).unwrap()).unwrap();
        assert_eq!(json["phase"], "ending");
        assert_eq!(json["meeting_id"], "m1");
        assert_eq!(json["app_name"], "Zoom");
        assert_eq!(json["title"], "Standup");
        assert_eq!(json["ends_in_ms"], 30_000);
    }

    /// Every `.rs` file under `dir`.
    fn rust_files(dir: &std::path::Path, out: &mut Vec<std::path::PathBuf>) {
        for entry in std::fs::read_dir(dir).unwrap().flatten() {
            let path = entry.path();
            if path.is_dir() {
                rust_files(&path, out);
            } else if path.extension().is_some_and(|e| e == "rs") {
                out.push(path);
            }
        }
    }

    /// The commands (`#[command]` / `#[tauri::command]`) in `source` that are plain `fn`s, with their bodies.
    fn sync_commands(source: &str) -> Vec<(String, String)> {
        let lines: Vec<&str> = source.lines().collect();
        let mut found = Vec::new();
        for (i, line) in lines.iter().enumerate() {
            let attr = line.trim();
            if attr != "#[command]" && attr != "#[tauri::command]" && !attr.starts_with("#[tauri::command(") {
                continue;
            }
            // Skip further attributes and doc lines down to the signature.
            let Some(sig_at) = (i + 1..lines.len()).find(|&j| {
                let l = lines[j].trim_start();
                !l.starts_with("#[") && !l.starts_with("///")
            }) else {
                continue;
            };
            let sig = lines[sig_at];
            if sig.contains("async fn") {
                continue;
            }
            // The body runs to the first line that is just the closing brace at the signature's indent.
            let indent = &sig[..sig.len() - sig.trim_start().len()];
            let end = (sig_at + 1..lines.len()).find(|&j| lines[j] == format!("{indent}}}")).unwrap_or(lines.len() - 1);
            found.push((sig.trim().to_string(), lines[sig_at..=end].join("\n")));
        }
        found
    }

    #[test]
    fn the_command_scanner_tells_sync_from_async_commands() {
        let source = "#[command]\npub fn plain(a: u8) {\n    a;\n}\n\n/// doc\n#[command]\npub async fn later() {\n    b();\n}\n";
        let found = sync_commands(source);
        assert_eq!(found.len(), 1);
        assert!(found[0].0.starts_with("pub fn plain"));
        assert!(found[0].1.contains("a;"));
    }

    /// A plain command runs on the main thread, and on Windows building a window there blocks that thread
    /// for good: every window freezes, the tray menu stays as it was, and only quitting gets out. This
    /// happened to "Start automatically" (the first pill of a call builds its window). tauri documents it
    /// on `WebviewWindowBuilder::new`: "On Windows, this function deadlocks when used in a synchronous
    /// command and event handlers ... use `async` commands and separate threads when creating windows".
    /// A real deadlock needs a WebView2 and a message loop, so this checks the source instead.
    #[test]
    fn no_plain_command_builds_a_window() {
        let mut files = Vec::new();
        rust_files(&std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("src"), &mut files);
        let builds = ["show_prompt(", "prompt_window(", "WebviewWindowBuilder", "WindowBuilder::", "WebviewBuilder::"];
        let mut offenders = Vec::new();
        for file in files {
            let source = std::fs::read_to_string(&file).unwrap();
            for (signature, body) in sync_commands(&source) {
                if builds.iter().any(|b| body.contains(b)) {
                    offenders.push(format!("{}: {signature}", file.display()));
                }
            }
        }
        assert!(offenders.is_empty(), "a plain command builds a window (make it async): {offenders:?}");
    }

    #[test]
    fn the_meeting_started_command_is_async() {
        let source = include_str!("mod.rs");
        // Built from parts so this test's own text does not match.
        let signature = |keyword: &str| format!("pub {keyword} detected_meeting_started(");
        assert!(source.contains(&signature("async fn")));
        assert!(!source.contains(&signature("fn")));
    }
}
