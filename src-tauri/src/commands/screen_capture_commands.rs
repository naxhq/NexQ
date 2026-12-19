//! Capture an area of the screen the user selects, for the Ask box.
//!
//! Every capture starts with the area picker (`screen_picker_commands`): all
//! monitors are grabbed once, the user drags a rectangle on a frozen copy, and
//! only that crop is encoded or read. The grab leaves NexQ's own windows out.
//!
//! The picture lives in memory only: it is grabbed, shrunk, PNG-encoded and
//! handed to the frontend as raw bytes. Nothing is written to disk, and
//! nothing about the picture is logged (only steps, timings and error codes).
//!
//! Windows: GDI `BitBlt` from the screen device context. It respects
//! `WDA_EXCLUDEFROMCAPTURE`, so NexQ's own windows are left out of the shot:
//! for the instant of the grab the windows on screen get that flag (unless
//! "Hide from screen share" has it on already) and get their old setting back
//! right after (`stealth_commands::leave_out_of_capture`). NexQ never hides or
//! moves its windows, and never touches a hidden one. Text: Windows OCR.
//!
//! macOS (`screen_capture_macos.rs`): ScreenCaptureKit, which leaves NexQ's
//! windows out by itself; text: Apple's Vision. Linux
//! (`screen_capture_linux.rs`): X11, or the desktop's screenshot portal on
//! Wayland; text: tesseract, when installed.

use std::io::Cursor;
use std::time::{Duration, Instant};

use image::codecs::png::PngEncoder;
use image::imageops::FilterType;
use image::{ExtendedColorType, ImageEncoder, RgbImage};
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{command, AppHandle, State, Window};

use crate::commands::screen_picker_commands;
#[cfg(windows)]
use crate::commands::stealth_commands;
use crate::state::AppState;
use crate::user_error::UserError;

/// Longest edge of the picture handed to the frontend. Claude shrinks anything
/// larger anyway; this matches `MAX_IMAGE_EDGE` in `src/lib/imageAttachments.ts`.
const MAX_EDGE: u32 = 1568;

/// How the picture is shrunk.
const RESIZE_FILTER: FilterType = FilterType::Lanczos3;

/// The one sentence for every way the capture can fail (the reason goes to the log, never the picture).
fn failed() -> UserError {
    UserError::new("screen.captureFailed")
}

/// A rectangle in virtual-desktop pixels (`right` and `bottom` are exclusive).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Rect {
    pub left: i32,
    pub top: i32,
    pub right: i32,
    pub bottom: i32,
}

impl Rect {
    pub fn width(&self) -> i32 {
        self.right - self.left
    }
    pub fn height(&self) -> i32 {
        self.bottom - self.top
    }
    fn contains(&self, x: i32, y: i32) -> bool {
        x >= self.left && x < self.right && y >= self.top && y < self.bottom
    }
    /// Squared distance from the point to the rectangle (0 when inside).
    fn distance_sq(&self, x: i32, y: i32) -> i64 {
        let dx = (self.left - x).max(0).max(x - (self.right - 1)) as i64;
        let dy = (self.top - y).max(0).max(y - (self.bottom - 1)) as i64;
        dx * dx + dy * dy
    }
}

/// The monitor under the pointer: the one that contains it, else the nearest
/// (the pointer can sit in a gap between differently sized monitors). All
/// coordinates are physical pixels of the virtual desktop, so negative values
/// (monitors left of or above the primary one) and monitors of different DPI
/// scaling need no special treatment. `None` only when there are no monitors.
#[cfg_attr(not(any(windows, test)), allow(dead_code))]
pub fn pick_monitor(monitors: &[Rect], x: i32, y: i32) -> Option<usize> {
    if let Some(i) = monitors.iter().position(|m| m.contains(x, y)) {
        return Some(i);
    }
    monitors
        .iter()
        .enumerate()
        .min_by_key(|(_, m)| m.distance_sq(x, y))
        .map(|(i, _)| i)
}

/// `width` x `height` scaled down (never up) so the long edge is at most `max`.
pub fn fit_within(width: u32, height: u32, max: u32) -> (u32, u32) {
    let longest = width.max(height);
    if longest <= max {
        return (width, height);
    }
    let scale = max as f64 / longest as f64;
    (
        ((width as f64 * scale).round() as u32).max(1),
        ((height as f64 * scale).round() as u32).max(1),
    )
}

/// A raw frame from the OS: `bgra` is `width * height * 4` bytes, rows tightly packed.
pub struct Frame {
    pub width: u32,
    pub height: u32,
    pub bgra: Vec<u8>,
}

/// BGRA to RGB in one pass, and whether every pixel was pure black (a locked
/// screen, or content the system refuses to hand over: DRM video, protected
/// windows). Alpha is ignored (GDI leaves it at 0).
pub fn bgra_to_rgb(bgra: &[u8]) -> (Vec<u8>, bool) {
    let mut rgb = vec![0u8; bgra.len() / 4 * 3];
    let mut any = 0u8;
    for (src, dst) in bgra.as_chunks::<4>().0.iter().zip(rgb.as_chunks_mut::<3>().0.iter_mut()) {
        dst[0] = src[2];
        dst[1] = src[1];
        dst[2] = src[0];
        any |= src[0] | src[1] | src[2];
    }
    (rgb, any == 0)
}

/// Whether every pixel is pure black (alpha ignored): see [`bgra_to_rgb`].
#[cfg_attr(not(any(target_os = "macos", test)), allow(dead_code))]
pub fn is_black(bgra: &[u8]) -> bool {
    bgra.as_chunks::<4>().0.iter().all(|p| p[0] | p[1] | p[2] == 0)
}

/// Where the time of an encode went.
#[derive(Debug, Default, Clone, Copy)]
pub struct Timings {
    pub convert: Duration,
    pub resize: Duration,
    pub encode: Duration,
}

/// The frame as PNG bytes, shrunk so its long edge is at most `max_edge`.
pub fn encode_png(frame: Frame, max_edge: u32) -> Result<(Vec<u8>, Timings), UserError> {
    let (img, mut timings) = resize_frame(frame, max_edge)?;
    let t = Instant::now();
    let mut out = Cursor::new(Vec::new());
    PngEncoder::new(&mut out)
        .write_image(img.as_raw(), img.width(), img.height(), ExtendedColorType::Rgb8)
        .map_err(|e| {
            log::warn!("screen capture: PNG encoding failed: {e}");
            failed()
        })?;
    timings.encode = t.elapsed();
    Ok((out.into_inner(), timings))
}

fn resize_frame(frame: Frame, max_edge: u32) -> Result<(RgbImage, Timings), UserError> {
    let Frame { width, height, bgra } = frame;
    if width == 0 || height == 0 || bgra.len() != width as usize * height as usize * 4 {
        log::warn!("screen capture: malformed frame {width}x{height}, {} bytes", bgra.len());
        return Err(failed());
    }
    let mut timings = Timings::default();

    let t = Instant::now();
    let (rgb, blank) = bgra_to_rgb(&bgra);
    drop(bgra);
    timings.convert = t.elapsed();
    if blank {
        log::warn!("screen capture: the screen came out entirely black");
        return Err(UserError::new("screen.black"));
    }
    let mut img = RgbImage::from_raw(width, height, rgb).ok_or_else(|| {
        log::warn!("screen capture: pixel buffer does not match {width}x{height}");
        failed()
    })?;

    let t = Instant::now();
    let (new_w, new_h) = fit_within(width, height, max_edge);
    if (new_w, new_h) != (width, height) {
        img = image::imageops::resize(&img, new_w, new_h, RESIZE_FILTER);
    }
    timings.resize = t.elapsed();

    Ok((img, timings))
}

/// Whether `label` may capture: only the overlay window, and only during a
/// meeting (the shortcut is held by the overlay for the meeting's length).
pub fn check_allowed(label: &str, meeting_active: bool) -> Result<(), UserError> {
    if label != "overlay" {
        return Err(UserError::new("screen.overlayOnly"));
    }
    if !meeting_active {
        return Err(UserError::new("screen.meetingOnly"));
    }
    Ok(())
}

/// What the user picked, as PNG bytes (at most 1568 px on the long edge), or an
/// empty body when they cancelled. Only the overlay may ask, during a meeting.
/// `picker_hint` is the picker's one line of instructions, already in the
/// user's language. Errors are messages to show.
#[command]
pub async fn capture_screen_under_cursor(
    window: Window,
    app: AppHandle,
    state: State<'_, AppState>,
    picker_hint: Option<String>,
) -> Result<tauri::ipc::Response, UserError> {
    if let Err(refusal) = check_allowed(window.label(), state.meeting_active.load(Ordering::SeqCst)) {
        log::warn!("screen capture refused for window '{}': {refusal}", window.label());
        return Err(refusal);
    }
    let started = Instant::now();
    let Some(frame) = screen_picker_commands::pick_area(&app, &state.screen_picker, picker_hint.unwrap_or_default()).await?
    else {
        return Ok(tauri::ipc::Response::new(Vec::new()));
    };
    let picked = started.elapsed();
    let (png, timings) = tokio::task::spawn_blocking(move || encode_png(frame, MAX_EDGE)).await.map_err(|e| {
        log::warn!("screen capture: worker thread failed: {e}");
        failed()
    })??;
    log::debug!(
        "screen capture: {} bytes in {:?} (picked after {:?}, convert {:?}, resize {:?}, encode {:?})",
        png.len(),
        started.elapsed(),
        picked,
        timings.convert,
        timings.resize,
        timings.encode
    );
    Ok(tauri::ipc::Response::new(png))
}

/// Reads the text in the area the user picks (the whole screen with Enter),
/// with the system's OCR (Windows OCR, Apple's Vision, tesseract on Linux).
/// Sends only the recognized text back to the overlay for local review; `None`
/// when the user cancelled the picker.
#[command]
pub async fn read_screen_text(
    window: Window,
    app: AppHandle,
    state: State<'_, AppState>,
    picker_hint: Option<String>,
) -> Result<Option<String>, UserError> {
    check_allowed(window.label(), state.meeting_active.load(Ordering::SeqCst))?;
    // Say what OCR lacks (Linux: tesseract) before the person picks an area.
    let setup = platform::prepare_ocr().await?;
    let Some(frame) = screen_picker_commands::pick_area(&app, &state.screen_picker, picker_hint.unwrap_or_default()).await?
    else {
        return Ok(None);
    };
    read_text_on_worker(frame, setup).await.map(Some)
}

/// The monitors (physical pixels of the virtual desktop; points on macOS) and
/// the index of the one the pointer is on. Cheap: no pixels are read. Fails
/// first when the screen can't be read at all (macOS without Screen Recording),
/// so no picker window is built for nothing.
pub(crate) fn monitor_layout(app: &AppHandle) -> Result<(Vec<Rect>, usize), UserError> {
    platform::check_access()?;
    platform::layout(app)
}

/// The pixels of every monitor in `rects`, grabbed once with NexQ's own windows
/// left out (only for the grab itself: the guard is gone before the picture is
/// shown or read). `stop` ends a grab that is waiting on the desktop.
pub(crate) fn grab_without_nexq(windows: &[isize], rects: &[Rect], stop: &GrabStop) -> Result<Vec<Frame>, UserError> {
    #[cfg(windows)]
    let _left_out = stealth_commands::leave_out_of_capture(windows);
    #[cfg(not(windows))]
    let _ = windows;
    platform::grab_rects(rects, stop)
}

/// Tells a grab that waits on the desktop (Linux's screenshot portal, which
/// may be asking the person) that the pick was cancelled, so it gives up at
/// once instead of at its time limit. One per pick.
#[derive(Default)]
pub(crate) struct GrabStop {
    stopped: AtomicBool,
    notify: tokio::sync::Notify,
}

impl GrabStop {
    pub fn stop(&self) {
        self.stopped.store(true, Ordering::SeqCst);
        self.notify.notify_waiters();
    }

    /// Resolves once [`GrabStop::stop`] was called (at once if it was already).
    #[cfg_attr(not(any(target_os = "linux", test)), allow(dead_code))]
    pub async fn stopped(&self) {
        loop {
            let notified = self.notify.notified();
            tokio::pin!(notified);
            // Registered before the check, so a stop in between is not missed.
            notified.as_mut().enable();
            if self.stopped.load(Ordering::SeqCst) {
                return;
            }
            notified.await;
        }
    }
}

/// The monitors as [`monitor_layout`] lists them, without an app (Windows reads
/// them itself), for timing tests.
#[cfg(all(windows, test))]
pub(crate) fn windows_layout_for_tests() -> Result<(Vec<Rect>, usize), UserError> {
    platform::layout_here()
}

/// The monitor the pointer is on now, as an index into `rects`.
pub(crate) fn pointer_monitor(app: &AppHandle, rects: &[Rect]) -> Option<usize> {
    platform::pointer_monitor(app, rects)
}

/// One OCR at a time: each takes the whole picture and a good part of the CPU.
static OCR: std::sync::LazyLock<std::sync::Arc<tokio::sync::Mutex<()>>> = std::sync::LazyLock::new(Default::default);

/// Held by the OCR going on, for as long as its work runs (a worker thread
/// that outlives the time limit keeps it until it is done).
pub(crate) type OcrSlot = tokio::sync::OwnedMutexGuard<()>;

/// The text in `frame`, read by the system's OCR within its time limit. Busy
/// while another read is going on; `screen.noText` when nothing was found.
async fn read_text_on_worker(frame: Frame, setup: platform::OcrSetup) -> Result<String, UserError> {
    let started = Instant::now();
    let slot = OCR.clone().try_lock_owned().map_err(|_| UserError::busy())?;
    let text = tokio::time::timeout(platform::OCR_TIMEOUT, platform::recognize(frame, setup, slot))
        .await
        .unwrap_or_else(|e| Err(UserError::because("screen.ocrFailed", e)))
        .inspect_err(|error| log::warn!("Screen OCR failed after {:?}: {}", started.elapsed(), error.code))?;
    log::debug!("Screen OCR read {} characters in {:?}", text.chars().count(), started.elapsed());
    if text.is_empty() {
        return Err(UserError::new("screen.noText"));
    }
    Ok(text)
}

#[cfg(all(test, windows))]
#[tokio::test]
#[ignore = "requires an installed Windows OCR language and NEXQ_OCR_TEST_IMAGE"]
async fn windows_ocr_reads_a_synthetic_image_from_an_sta_caller() {
    use windows::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED};
    struct Sta;
    impl Drop for Sta {
        fn drop(&mut self) {
            unsafe { CoUninitialize() };
        }
    }
    // The Tokio test runs on one thread, so the guard uninitializes this STA.
    unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED) }.ok().unwrap();
    let _sta = Sta;
    // Use real WinRT OCR on a known frame without reading the desktop.
    let path = std::env::var_os("NEXQ_OCR_TEST_IMAGE").expect("NEXQ_OCR_TEST_IMAGE");
    let image = image::open(std::path::Path::new(&path)).unwrap().to_rgba8();
    let (width, height) = image.dimensions();
    let mut bgra = image.into_raw();
    for pixel in bgra.as_chunks_mut::<4>().0 {
        pixel.swap(0, 2);
    }
    let text = read_text_on_worker(Frame { width, height, bgra }, platform::OcrSetup)
        .await
        .expect("run OCR from an STA caller");
    println!("recognized text:\n{text}");
    assert!(text.contains("NEXQ OCR TEST"), "the synthetic fixture was not recognized");
}

#[cfg(windows)]
mod platform {
    use super::{failed, pick_monitor, Frame, GrabStop, OcrSlot, Rect};
    use crate::user_error::UserError;
    use std::ffi::c_void;
    use std::time::Duration;
    use tauri::AppHandle;
    use windows::core::BOOL;
    use windows::Win32::Foundation::{LPARAM, POINT, RECT};
    use windows::Win32::Graphics::Gdi::{
        BitBlt, CreateCompatibleBitmap, CreateCompatibleDC, DeleteDC, DeleteObject, EnumDisplayMonitors, GetDC,
        GetDIBits, ReleaseDC, SelectObject, BITMAPINFO, BITMAPINFOHEADER, BI_RGB, CAPTUREBLT, DIB_RGB_COLORS, HBITMAP,
        HDC, HGDIOBJ, HMONITOR, SRCCOPY,
    };
    use windows::Win32::UI::HiDpi::{
        SetThreadDpiAwarenessContext, DPI_AWARENESS_CONTEXT, DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2,
    };
    use windows::Win32::UI::WindowsAndMessaging::GetCursorPos;

    /// Makes this thread per-monitor DPI aware while it captures, so the pointer
    /// and monitor rectangles are physical pixels on every monitor, and puts the
    /// previous awareness back (tokio reuses blocking threads).
    pub struct DpiAwareThread(DPI_AWARENESS_CONTEXT);
    impl DpiAwareThread {
        pub fn new() -> Self {
            // SAFETY: plain Win32 call with a constant context.
            Self(unsafe { SetThreadDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2) })
        }
    }
    impl Drop for DpiAwareThread {
        fn drop(&mut self) {
            if !self.0 .0.is_null() {
                // SAFETY: restores the context this thread had.
                unsafe { SetThreadDpiAwarenessContext(self.0) };
            }
        }
    }

    unsafe extern "system" fn collect(_: HMONITOR, _: HDC, rect: *mut RECT, data: LPARAM) -> BOOL {
        // SAFETY: `data` is the `Vec<Rect>` passed by `monitors`; `rect` is valid for the call.
        let list = &mut *(data.0 as *mut Vec<Rect>);
        let r = &*rect;
        list.push(Rect { left: r.left, top: r.top, right: r.right, bottom: r.bottom });
        BOOL(1)
    }

    /// Every monitor, in physical pixels of the virtual desktop (call on a
    /// per-monitor DPI aware thread).
    pub fn monitors() -> Vec<Rect> {
        let mut list: Vec<Rect> = Vec::new();
        // SAFETY: the callback only runs during this call, with `list` alive.
        let listed =
            unsafe { EnumDisplayMonitors(None, None, Some(collect), LPARAM(&mut list as *mut Vec<Rect> as isize)) };
        if !listed.as_bool() {
            log::warn!("screen capture: EnumDisplayMonitors failed");
        }
        list
    }

    struct ScreenDc(HDC);
    impl Drop for ScreenDc {
        fn drop(&mut self) {
            // SAFETY: obtained from `GetDC(None)`.
            unsafe { ReleaseDC(None, self.0) };
        }
    }
    struct MemDc(HDC);
    impl Drop for MemDc {
        fn drop(&mut self) {
            // SAFETY: created by `CreateCompatibleDC`.
            unsafe {
                let _ = DeleteDC(self.0);
            }
        }
    }
    struct Bitmap(HBITMAP);
    impl Drop for Bitmap {
        fn drop(&mut self) {
            // SAFETY: created by `CreateCompatibleBitmap`; never selected into a DC at this point.
            unsafe {
                let _ = DeleteObject(HGDIOBJ(self.0 .0));
            }
        }
    }

    /// Every monitor, and the one the pointer is on.
    pub fn layout(_app: &AppHandle) -> Result<(Vec<Rect>, usize), UserError> {
        layout_here()
    }

    /// Any app may read the screen on Windows.
    pub fn check_access() -> Result<(), UserError> {
        Ok(())
    }

    pub(super) fn layout_here() -> Result<(Vec<Rect>, usize), UserError> {
        let _dpi = DpiAwareThread::new();
        let rects = monitors();
        if rects.is_empty() {
            log::warn!("screen capture: no monitors found");
            return Err(failed());
        }
        let pointer = pointer_monitor_here(&rects).unwrap_or(0);
        Ok((rects, pointer))
    }

    /// The pixels of each monitor, in order (quick: nothing to stop).
    pub fn grab_rects(rects: &[Rect], _stop: &GrabStop) -> Result<Vec<Frame>, UserError> {
        let _dpi = DpiAwareThread::new();
        rects.iter().map(grab_monitor).collect()
    }

    /// The monitor the pointer is on now (for any thread: it makes itself DPI aware).
    pub fn pointer_monitor(_app: &AppHandle, rects: &[Rect]) -> Option<usize> {
        let _dpi = DpiAwareThread::new();
        pointer_monitor_here(rects)
    }

    fn pointer_monitor_here(rects: &[Rect]) -> Option<usize> {
        let mut cursor = POINT::default();
        // SAFETY: `cursor` is a valid out pointer.
        if let Err(e) = unsafe { GetCursorPos(&mut cursor) } {
            log::warn!("screen capture: GetCursorPos failed: {e}");
            return None;
        }
        pick_monitor(rects, cursor.x, cursor.y)
    }

    /// The pixels of one monitor (a rectangle of the virtual desktop).
    pub fn grab_monitor(monitor: &Rect) -> Result<Frame, UserError> {
        let (width, height) = (monitor.width(), monitor.height());
        if width <= 0 || height <= 0 {
            log::warn!("screen capture: monitor rectangle {width}x{height} is empty");
            return Err(failed());
        }
        let fail = |step: &str| -> UserError {
            log::warn!("screen capture: {step} failed: {}", windows::core::Error::from_thread());
            failed()
        };

        // SAFETY: every handle is checked and released by its guard; the
        // buffer holds exactly `width * height * 4` bytes, as `GetDIBits` is told.
        unsafe {
            let screen = ScreenDc(GetDC(None));
            if screen.0.is_invalid() {
                return Err(fail("GetDC"));
            }
            let mem = MemDc(CreateCompatibleDC(Some(screen.0)));
            if mem.0.is_invalid() {
                return Err(fail("CreateCompatibleDC"));
            }
            let bitmap = Bitmap(CreateCompatibleBitmap(screen.0, width, height));
            if bitmap.0.is_invalid() {
                return Err(fail("CreateCompatibleBitmap"));
            }
            let previous = SelectObject(mem.0, HGDIOBJ(bitmap.0 .0));
            if previous.is_invalid() {
                return Err(fail("SelectObject"));
            }
            // CAPTUREBLT includes layered (transparent) windows.
            let copied = BitBlt(mem.0, 0, 0, width, height, Some(screen.0), monitor.left, monitor.top, SRCCOPY | CAPTUREBLT);
            // GetDIBits needs the bitmap out of every DC: put the original back first.
            SelectObject(mem.0, previous);
            if let Err(e) = copied {
                log::warn!("screen capture: BitBlt failed: {e}");
                return Err(failed());
            }
            let mut info = BITMAPINFO {
                bmiHeader: BITMAPINFOHEADER {
                    biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                    biWidth: width,
                    biHeight: -height, // top-down rows
                    biPlanes: 1,
                    biBitCount: 32,
                    biCompression: BI_RGB.0,
                    ..Default::default()
                },
                ..Default::default()
            };
            let mut bgra = vec![0u8; width as usize * height as usize * 4];
            let lines = GetDIBits(
                screen.0,
                bitmap.0,
                0,
                height as u32,
                Some(bgra.as_mut_ptr() as *mut c_void),
                &mut info,
                DIB_RGB_COLORS,
            );
            if lines != height {
                log::warn!("screen capture: GetDIBits returned {lines} of {height} lines");
                return Err(failed());
            }
            Ok(Frame { width: width as u32, height: height as u32, bgra })
        }
    }

    /// Windows OCR is quick: a read that takes longer than this is stuck.
    pub const OCR_TIMEOUT: Duration = Duration::from_secs(12);

    /// Nothing to check before the pick: a missing OCR language is said by the read.
    pub struct OcrSetup;

    pub async fn prepare_ocr() -> Result<OcrSetup, UserError> {
        Ok(OcrSetup)
    }

    /// The text in a frame, read by Windows OCR. The shared runtime pool can
    /// already be in an STA; WinRT OCR needs a known MTA, so it runs on a
    /// fresh native thread (which keeps `slot` until it is done).
    pub async fn recognize(frame: Frame, _setup: OcrSetup, slot: OcrSlot) -> Result<String, UserError> {
        let (result_tx, result_rx) = tokio::sync::oneshot::channel();
        std::thread::Builder::new()
            .name("screen-ocr".into())
            .spawn(move || {
                let result = read_frame_text(frame);
                drop(slot);
                let _ = result_tx.send(result);
            })
            .map_err(UserError::internal)?;
        result_rx.await.map_err(UserError::internal)?
    }

    fn read_frame_text(frame: Frame) -> Result<String, UserError> {
        use windows::Graphics::Imaging::{BitmapPixelFormat, SoftwareBitmap};
        use windows::Media::Ocr::OcrEngine;
        use windows::Storage::Streams::DataWriter;
        use windows::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_MULTITHREADED};

        struct Com;
        impl Drop for Com {
            fn drop(&mut self) {
                unsafe { CoUninitialize() };
            }
        }
        let ocr = |e: windows::core::Error| UserError::because("screen.ocrFailed", e);
        // This worker has no UI apartment. Each successful init is
        // balanced on that same thread, including when a WinRT call fails.
        unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) }.ok().map_err(ocr)?;
        let _com = Com;
        let engine = OcrEngine::TryCreateFromUserProfileLanguages().map_err(ocr)?;
        // Full size: shrinking a wide screen made small text too small to read.
        // Only a picture the engine can't take is shrunk, to its limit.
        let max_edge = OcrEngine::MaxImageDimension().map_err(ocr)?;
        let (image, _) = super::resize_frame(frame, max_edge)?;
        let bytes: Vec<u8> = image.pixels().flat_map(|p| [p[2], p[1], p[0], 255]).collect();
        let writer = DataWriter::new().map_err(ocr)?;
        writer.WriteBytes(&bytes).map_err(ocr)?;
        let bitmap = SoftwareBitmap::CreateCopyFromBuffer(
            &writer.DetachBuffer().map_err(ocr)?,
            BitmapPixelFormat::Bgra8,
            image.width() as i32,
            image.height() as i32,
        )
        .map_err(ocr)?;
        let lines = engine.RecognizeAsync(&bitmap).and_then(|op| op.join()).and_then(|r| r.Lines()).map_err(ocr)?;
        let mut text = String::new();
        for i in 0..lines.Size().map_err(ocr)? {
            if !text.is_empty() {
                text.push('\n');
            }
            text.push_str(&lines.GetAt(i).and_then(|l| l.Text()).map_err(ocr)?.to_string_lossy());
        }
        Ok(text.trim().chars().take(6_000).collect())
    }
}

#[cfg(target_os = "linux")]
#[path = "screen_capture_linux.rs"]
mod platform;

#[cfg(target_os = "macos")]
#[path = "screen_capture_macos.rs"]
mod platform;


#[cfg(test)]
mod tests {
    use super::*;

    const fn r(left: i32, top: i32, right: i32, bottom: i32) -> Rect {
        Rect { left, top, right, bottom }
    }

    // A 5120x1440 primary at the origin and a 3840x2160 monitor above-right of
    // it (physical pixels, mixed DPI scaling).
    const PRIMARY: Rect = r(0, 0, 5120, 1440);
    const ABOVE: Rect = r(812, -2160, 4652, 0);

    #[test]
    fn picks_the_monitor_that_contains_the_pointer() {
        let monitors = [PRIMARY, ABOVE];
        assert_eq!(pick_monitor(&monitors, 100, 100), Some(0));
        assert_eq!(pick_monitor(&monitors, 2000, -1), Some(1));
        assert_eq!(pick_monitor(&monitors, 2000, 0), Some(0));
        assert_eq!(pick_monitor(&monitors, 812, -2160), Some(1));
    }

    #[test]
    fn right_and_bottom_edges_belong_to_the_next_monitor() {
        let monitors = [r(0, 0, 1920, 1080), r(1920, 0, 3840, 1080)];
        assert_eq!(pick_monitor(&monitors, 1919, 500), Some(0));
        assert_eq!(pick_monitor(&monitors, 1920, 500), Some(1));
    }

    #[test]
    fn handles_monitors_left_of_the_primary_with_negative_coordinates() {
        let monitors = [r(0, 0, 1920, 1080), r(-2560, -200, 0, 1240)];
        assert_eq!(pick_monitor(&monitors, -1, 0), Some(1));
        assert_eq!(pick_monitor(&monitors, -2560, -200), Some(1));
        assert_eq!(pick_monitor(&monitors, 0, 0), Some(0));
    }

    #[test]
    fn a_pointer_in_a_gap_goes_to_the_nearest_monitor() {
        // A small monitor next to a tall one leaves empty desktop beside it.
        let monitors = [r(0, 0, 1920, 1080), r(1920, 0, 3840, 600)];
        // Directly under the second monitor: 300 px from it, 580 px from the first.
        assert_eq!(pick_monitor(&monitors, 2500, 900), Some(1));
        // Far off to the left: nearest is the first.
        assert_eq!(pick_monitor(&monitors, -50, 1500), Some(0));
    }

    #[test]
    fn no_monitors_means_none() {
        assert_eq!(pick_monitor(&[], 0, 0), None);
    }

    #[test]
    fn fits_within_the_edge_without_enlarging() {
        assert_eq!(fit_within(800, 600, 1568), (800, 600));
        assert_eq!(fit_within(1568, 900, 1568), (1568, 900));
        assert_eq!(fit_within(5120, 1440, 1568), (1568, 441));
        assert_eq!(fit_within(1440, 5120, 1568), (441, 1568));
        assert_eq!(fit_within(3840, 2160, 1568), (1568, 882));
        // Never collapses to nothing.
        assert_eq!(fit_within(100_000, 10, 1568), (1568, 1));
    }

    #[test]
    fn converts_bgra_to_rgb_in_one_pass_and_spots_a_black_screen() {
        let (rgb, blank) = bgra_to_rgb(&[10, 20, 30, 0, 1, 2, 3, 255]);
        assert_eq!(rgb, [30, 20, 10, 3, 2, 1]);
        assert!(!blank);
        // Alpha is ignored; every pixel must be black.
        assert!(bgra_to_rgb(&[0, 0, 0, 0, 0, 0, 0, 255]).1);
        assert!(!bgra_to_rgb(&[0, 0, 0, 0, 0, 1, 0, 0]).1);
        assert_eq!(bgra_to_rgb(&[]), (vec![], true));
        assert!(is_black(&[0, 0, 0, 255, 0, 0, 0, 0]));
        assert!(!is_black(&[0, 0, 0, 0, 0, 0, 1, 0]));
    }

    fn frame(width: u32, height: u32, fill: [u8; 4]) -> Frame {
        Frame { width, height, bgra: fill.iter().copied().cycle().take((width * height * 4) as usize).collect() }
    }

    #[test]
    fn encodes_a_png_with_swapped_channels_and_the_right_size() {
        // BGRA (blue 10, green 20, red 30) must come out as RGB (30, 20, 10).
        let (png, _) = encode_png(frame(40, 20, [10, 20, 30, 0]), MAX_EDGE).unwrap();
        assert_eq!(&png[..8], b"\x89PNG\r\n\x1a\n");
        let img = image::load_from_memory_with_format(&png, image::ImageFormat::Png).unwrap().into_rgb8();
        assert_eq!(img.dimensions(), (40, 20));
        assert_eq!(img.get_pixel(5, 5).0, [30, 20, 10]);
    }

    #[test]
    fn shrinks_a_wide_screen_to_the_edge_limit() {
        let (png, _) = encode_png(frame(5120, 1440, [200, 100, 50, 0]), MAX_EDGE).unwrap();
        let img = image::load_from_memory_with_format(&png, image::ImageFormat::Png).unwrap().into_rgb8();
        assert_eq!(img.dimensions(), (1568, 441));
        assert_eq!(img.get_pixel(700, 200).0, [50, 100, 200]);
    }

    #[test]
    fn refuses_a_black_screen_and_a_malformed_frame() {
        let black = encode_png(frame(64, 64, [0, 0, 0, 0]), MAX_EDGE).unwrap_err();
        assert!(black.is("screen.black"), "{black}");
        let short = Frame { width: 10, height: 10, bgra: vec![1; 12] };
        assert!(encode_png(short, MAX_EDGE).is_err());
        assert!(encode_png(Frame { width: 0, height: 0, bgra: vec![] }, MAX_EDGE).is_err());
    }

    #[tokio::test]
    async fn a_grab_stop_wakes_a_waiter_and_a_late_one_at_once() {
        let stop = std::sync::Arc::new(GrabStop::default());
        let waiter = tokio::spawn({
            let stop = stop.clone();
            async move { stop.stopped().await }
        });
        tokio::task::yield_now().await;
        stop.stop();
        tokio::time::timeout(Duration::from_secs(5), waiter).await.expect("woken").unwrap();
        // Asked after the stop: no wait at all.
        tokio::time::timeout(Duration::from_secs(5), stop.stopped()).await.expect("already stopped");
    }

    #[test]
    fn only_the_overlay_during_a_meeting_may_capture() {
        assert!(check_allowed("overlay", true).is_ok());
        assert!(check_allowed("overlay", false).is_err());
        assert!(check_allowed("launcher", true).is_err());
        assert!(check_allowed("", true).is_err());
    }

    /// Release timing of grab + convert + resize + encode on every monitor
    /// (does not move the pointer). Nothing is saved.
    /// `cargo test --release --lib -- --ignored capture_timing --nocapture`
    #[cfg(windows)]
    #[test]
    #[ignore]
    fn capture_timing() {
        let _dpi = platform::DpiAwareThread::new();
        let monitors = platform::monitors();
        assert!(!monitors.is_empty());
        for (i, m) in monitors.iter().enumerate() {
            let mut totals = Vec::new();
            for run in 1..=5 {
                let t0 = Instant::now();
                let frame = platform::grab_monitor(m).expect("grab");
                let grab = t0.elapsed();
                let (w, h) = (frame.width, frame.height);
                let (png, t) = encode_png(frame, MAX_EDGE).expect("encode");
                let total = t0.elapsed();
                println!(
                    "monitor {i} ({w}x{h}) run {run}: total {total:?} = grab {grab:?} + convert {:?} + resize {:?} + encode {:?}; {} bytes",
                    t.convert,
                    t.resize,
                    t.encode,
                    png.len()
                );
                totals.push(total);
            }
            totals.sort();
            println!("monitor {i}: median {:?}", totals[2]);
        }
    }

    /// A small plain Win32 window painted one unusual colour, on the monitor
    /// under the pointer, shown without taking focus. Lives on its own thread
    /// until dropped.
    #[cfg(windows)]
    struct ColourWindow {
        hwnd: isize,
        /// Where it is in the monitor's own pixels.
        x: i32,
        y: i32,
        size: i32,
        monitor: Rect,
        thread: Option<std::thread::JoinHandle<()>>,
    }

    #[cfg(windows)]
    const COLOUR_BGR: [u8; 3] = [89, 231, 17]; // R 17, G 231, B 89

    #[cfg(windows)]
    /// The two live tests share one spot and one colour: one at a time.
    #[cfg(windows)]
    static LIVE: std::sync::Mutex<()> = std::sync::Mutex::new(());

    #[cfg(windows)]
    impl ColourWindow {
        fn open() -> Self {
            use windows::core::w;
            use windows::Win32::Foundation::{COLORREF, HWND, LPARAM, LRESULT, POINT, WPARAM};
            use windows::Win32::Graphics::Gdi::{CreateSolidBrush, UpdateWindow};
            use windows::Win32::System::LibraryLoader::GetModuleHandleW;
            use windows::Win32::UI::WindowsAndMessaging::{
                CreateWindowExW, DefWindowProcW, DispatchMessageW, GetCursorPos, GetMessageW, PostQuitMessage,
                RegisterClassW, ShowWindow, MSG, SW_SHOWNOACTIVATE, WM_DESTROY, WNDCLASSW,
                WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW, WS_EX_TOPMOST, WS_POPUP,
            };

            unsafe extern "system" fn proc(h: HWND, m: u32, w: WPARAM, l: LPARAM) -> LRESULT {
                if m == WM_DESTROY {
                    PostQuitMessage(0);
                    return LRESULT(0);
                }
                DefWindowProcW(h, m, w, l)
            }

            let (tx, rx) = std::sync::mpsc::channel();
            let thread = std::thread::spawn(move || unsafe {
                let _dpi = platform::DpiAwareThread::new();
                let mut cursor = POINT::default();
                GetCursorPos(&mut cursor).expect("cursor");
                let monitors = platform::monitors();
                let monitor = monitors[pick_monitor(&monitors, cursor.x, cursor.y).expect("a monitor")];
                let size = 120;
                let (x, y) = (monitor.left + 40, monitor.top + 40);
                let brush = CreateSolidBrush(COLORREF(0x0059_E711)); // 0x00BBGGRR
                let module = GetModuleHandleW(None).expect("module");
                let class = WNDCLASSW {
                    lpfnWndProc: Some(proc),
                    hInstance: module.into(),
                    lpszClassName: w!("NexQLiveExcludeTest"),
                    hbrBackground: brush,
                    ..Default::default()
                };
                RegisterClassW(&class);
                let hwnd = CreateWindowExW(
                    WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE,
                    w!("NexQLiveExcludeTest"),
                    w!(""),
                    WS_POPUP,
                    x,
                    y,
                    size,
                    size,
                    None,
                    None,
                    Some(module.into()),
                    None,
                )
                .expect("window");
                let _ = ShowWindow(hwnd, SW_SHOWNOACTIVATE);
                let _ = UpdateWindow(hwnd);
                tx.send((hwnd.0 as isize, x, y, size, monitor)).unwrap();
                let mut msg = MSG::default();
                while GetMessageW(&mut msg, None, 0, 0).as_bool() {
                    DispatchMessageW(&msg);
                }
            });
            let (hwnd, x, y, size, monitor) = rx.recv().expect("window thread");
            // Let the compositor draw it before anything is grabbed.
            std::thread::sleep(Duration::from_millis(400));
            Self { hwnd, x: x - monitor.left, y: y - monitor.top, size, monitor, thread: Some(thread) }
        }

        /// How many pixels of its square show its colour in a fresh grab.
        fn visible_pixels(&self) -> usize {
            let frame = platform::grab_monitor(&self.monitor).expect("grab");
            let mut n = 0;
            for row in self.y..self.y + self.size {
                let start = (row as usize * frame.width as usize + self.x as usize) * 4;
                n += frame.bgra[start..start + self.size as usize * 4]
                    .as_chunks::<4>()
                    .0
                    .iter()
                    .filter(|p| p[..3] == COLOUR_BGR)
                    .count();
            }
            n
        }

        fn affinity(&self) -> u32 {
            use windows::Win32::Foundation::HWND;
            use windows::Win32::UI::WindowsAndMessaging::GetWindowDisplayAffinity;
            let mut a = 0u32;
            unsafe { GetWindowDisplayAffinity(HWND(self.hwnd as *mut _), &mut a) }.expect("affinity");
            a
        }
    }

    #[cfg(windows)]
    impl Drop for ColourWindow {
        fn drop(&mut self) {
            use windows::Win32::Foundation::{HWND, LPARAM, WPARAM};
            use windows::Win32::UI::WindowsAndMessaging::{PostMessageW, WM_CLOSE};
            unsafe {
                let _ = PostMessageW(Some(HWND(self.hwnd as *mut _)), WM_CLOSE, WPARAM(0), LPARAM(0));
            }
            if let Some(t) = self.thread.take() {
                let _ = t.join();
            }
        }
    }

    /// Live check on the monitor under the pointer (a 120 px square of one
    /// colour appears for about a second, without taking focus): the square
    /// is in a plain grab, gone from a grab while left out of capture, and
    /// the window's affinity is back to what it was afterwards.
    /// `cargo test --lib -- --ignored left_out_window --nocapture`
    #[cfg(windows)]
    #[test]
    #[ignore = "puts a small window on the screen for a second"]
    fn left_out_window_is_not_in_the_grab_and_gets_its_setting_back() {
        let _one_at_a_time = LIVE.lock().unwrap_or_else(|e| e.into_inner());
        let window = ColourWindow::open();
        let area = (window.size * window.size) as usize;
        assert!(window.visible_pixels() > area * 9 / 10, "control: the square should be in a plain grab");
        assert_eq!(window.affinity(), 0);

        for round in 1..=10 {
            let left_out = crate::commands::stealth_commands::leave_out_of_capture(&[window.hwnd]);
            let leaked = window.visible_pixels();
            drop(left_out);
            assert_eq!(leaked, 0, "round {round}: the square leaked into the grab");
            assert_eq!(window.affinity(), 0, "round {round}: affinity not restored");
        }
        assert!(window.visible_pixels() > area * 9 / 10, "the square is back after the restore");
    }

    /// How long the compositor needs: grabs right after leaving a window out,
    /// with different waits, and counts the pixels that still leak.
    /// `cargo test --lib -- --ignored settle_timing --nocapture`
    #[cfg(windows)]
    #[test]
    #[ignore = "puts a small window on the screen for several seconds"]
    fn settle_timing() {
        let _one_at_a_time = LIVE.lock().unwrap_or_else(|e| e.into_inner());
        use crate::commands::stealth_commands::leave_out_of_capture_settling;
        let window = ColourWindow::open();
        let flush = || {
            let _ = unsafe { windows::Win32::Graphics::Dwm::DwmFlush() };
        };
        #[allow(clippy::type_complexity)]
        let waits: Vec<(&str, Box<dyn Fn()>)> = vec![
            ("no wait", Box::new(|| {})),
            ("sleep 10ms", Box::new(|| std::thread::sleep(Duration::from_millis(10)))),
            ("sleep 30ms", Box::new(|| std::thread::sleep(Duration::from_millis(30)))),
            ("sleep 60ms", Box::new(|| std::thread::sleep(Duration::from_millis(60)))),
            ("one DwmFlush", Box::new(flush)),
            ("two DwmFlush", Box::new(move || {
                flush();
                flush();
            })),
        ];
        for (name, wait) in &waits {
            let (mut leaks, mut worst, mut took) = (0, 0, Duration::ZERO);
            for _ in 0..10 {
                let t = Instant::now();
                let left_out = leave_out_of_capture_settling(&[window.hwnd], wait);
                took += t.elapsed();
                let leaked = window.visible_pixels();
                drop(left_out);
                if leaked > 0 {
                    leaks += 1;
                    worst = worst.max(leaked);
                }
                std::thread::sleep(Duration::from_millis(60));
            }
            println!("{name}: {leaks}/10 grabs leaked (worst {worst} px), leave-out took {:?} on average", took / 10);
        }
    }
}
