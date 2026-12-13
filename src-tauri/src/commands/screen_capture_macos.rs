//! macOS: the displays, the pointer and the pixels for the area picker, and
//! the text in a picked area.
//!
//! Rectangles are in points of the global display space (what AppKit places
//! windows in); the pictures are in pixels. The pixels come from
//! ScreenCaptureKit (macOS 14+), with NexQ's own app excluded from the shot,
//! the way `WDA_EXCLUDEFROMCAPTURE` leaves it out on Windows; before macOS 14
//! from the display directly. Either needs the Screen Recording permission:
//! without it macOS is asked once to show its prompt, and the person is told
//! where to allow it.
//!
//! Text: Apple's Vision (`VNRecognizeTextRequest`), on the device, in the
//! languages it detects.

use std::ffi::c_void;
use std::ptr;
use std::sync::mpsc;
use std::time::Duration;

use block2::RcBlock;
use objc2::rc::Retained;
use objc2::runtime::AnyClass;
use objc2::AnyThread;
use objc2_core_foundation::{CGPoint, CGRect, CGSize};
use objc2_core_graphics::CGImage;
use objc2_foundation::{NSArray, NSDictionary, NSError};
use objc2_screen_capture_kit::{
    SCContentFilter, SCRunningApplication, SCScreenshotManager, SCShareableContent, SCStreamConfiguration, SCWindow,
};
use objc2_vision::{VNImageRequestHandler, VNRecognizeTextRequest, VNRequest, VNRequestTextRecognitionLevel};

use super::{failed, pick_monitor, Frame, Rect};
use crate::user_error::UserError;

type DisplayId = u32;

#[link(name = "CoreGraphics", kind = "framework")]
extern "C" {
    fn CGGetActiveDisplayList(max: u32, displays: *mut DisplayId, count: *mut u32) -> i32;
    fn CGDisplayBounds(display: DisplayId) -> CGRect;
    fn CGDisplayCreateImage(display: DisplayId) -> *mut c_void;
    fn CGEventCreate(source: *const c_void) -> *mut c_void;
    fn CGEventGetLocation(event: *const c_void) -> CGPoint;
    fn CGPreflightScreenCaptureAccess() -> bool;
    fn CGRequestScreenCaptureAccess() -> bool;
    fn CGImageGetWidth(image: *const c_void) -> usize;
    fn CGImageGetHeight(image: *const c_void) -> usize;
    fn CGImageRelease(image: *mut c_void);
    fn CGColorSpaceCreateDeviceRGB() -> *mut c_void;
    fn CGColorSpaceRelease(space: *mut c_void);
    fn CGBitmapContextCreate(
        data: *mut c_void,
        width: usize,
        height: usize,
        bits_per_component: usize,
        bytes_per_row: usize,
        space: *mut c_void,
        bitmap_info: u32,
    ) -> *mut c_void;
    fn CGBitmapContextCreateImage(context: *mut c_void) -> *mut c_void;
    fn CGContextDrawImage(context: *mut c_void, rect: CGRect, image: *const c_void);
    fn CGContextRelease(context: *mut c_void);
}

#[link(name = "CoreFoundation", kind = "framework")]
extern "C" {
    fn CFRelease(object: *const c_void);
}

/// `kCGImageAlphaPremultipliedFirst | kCGBitmapByteOrder32Little`: B, G, R, A in memory.
const BGRA: u32 = 2 | (2 << 12);

/// How long ScreenCaptureKit may take to answer.
const SCK_TIMEOUT: Duration = Duration::from_secs(6);

fn displays() -> Vec<(DisplayId, Rect)> {
    let mut ids = [0 as DisplayId; 32];
    let mut count = 0u32;
    // SAFETY: the buffer holds 32 ids, as told.
    if unsafe { CGGetActiveDisplayList(ids.len() as u32, ids.as_mut_ptr(), &mut count) } != 0 {
        log::warn!("screen capture: CGGetActiveDisplayList failed");
        return Vec::new();
    }
    ids[..count as usize]
        .iter()
        .map(|&id| {
            // SAFETY: plain query.
            let b = unsafe { CGDisplayBounds(id) };
            let rect = Rect {
                left: b.origin.x.round() as i32,
                top: b.origin.y.round() as i32,
                right: (b.origin.x + b.size.width).round() as i32,
                bottom: (b.origin.y + b.size.height).round() as i32,
            };
            (id, rect)
        })
        .filter(|(_, r)| r.width() > 0 && r.height() > 0)
        .collect()
}

/// Every display (points) and the one the pointer is on.
pub fn layout() -> Result<(Vec<Rect>, usize), UserError> {
    let rects: Vec<Rect> = displays().into_iter().map(|(_, r)| r).collect();
    if rects.is_empty() {
        log::warn!("screen capture: no displays found");
        return Err(failed());
    }
    let pointer = pointer_monitor(&rects).unwrap_or(0);
    Ok((rects, pointer))
}

/// The display the pointer is on now.
pub fn pointer_monitor(rects: &[Rect]) -> Option<usize> {
    // SAFETY: a "Create" function: the event is released here.
    let at = unsafe {
        let event = CGEventCreate(ptr::null());
        if event.is_null() {
            return None;
        }
        let at = CGEventGetLocation(event);
        CFRelease(event);
        at
    };
    pick_monitor(rects, at.x.floor() as i32, at.y.floor() as i32)
}

/// Whether NexQ may record the screen; when not, macOS is asked to show its
/// prompt (it does once) and the person is told where to allow it.
fn check_permission() -> Result<(), UserError> {
    // SAFETY: plain queries.
    if unsafe { CGPreflightScreenCaptureAccess() } {
        return Ok(());
    }
    log::info!("screen capture: Screen Recording isn't allowed; asking macOS");
    unsafe { CGRequestScreenCaptureAccess() };
    Err(UserError::new("screen.permissionMac"))
}

/// The pixels of each display in `rects`, in order.
pub fn grab_rects(rects: &[Rect]) -> Result<Vec<Frame>, UserError> {
    check_permission()?;
    let listed = displays();
    let ids: Vec<DisplayId> = rects
        .iter()
        .map(|r| listed.iter().find(|(_, d)| d == r).map(|(id, _)| *id).ok_or_else(failed))
        .collect::<Result<_, _>>()?;
    if AnyClass::get(c"SCScreenshotManager").is_some() {
        sck::grab(&ids)
    } else {
        ids.iter().map(|&id| grab_display_legacy(id)).collect()
    }
}

/// Before macOS 14: the display's picture as macOS composes it (NexQ's windows
/// with "Hide from screen share" on are left out by macOS itself).
fn grab_display_legacy(id: DisplayId) -> Result<Frame, UserError> {
    // SAFETY: a "Create" function: the image is released by `image_to_frame`'s caller.
    let image = unsafe { CGDisplayCreateImage(id) };
    if image.is_null() {
        log::warn!("screen capture: CGDisplayCreateImage returned nothing");
        return Err(failed());
    }
    let frame = image_to_frame(image);
    unsafe { CGImageRelease(image) };
    frame
}

/// A CGImage as BGRA pixels (drawn into a bitmap of a known layout).
fn image_to_frame(image: *const c_void) -> Result<Frame, UserError> {
    // SAFETY: `image` is a live CGImage; the context draws into `bgra`, which
    // holds exactly `width * height * 4` bytes, and is released before it is read.
    unsafe {
        let (width, height) = (CGImageGetWidth(image), CGImageGetHeight(image));
        if width == 0 || height == 0 {
            return Err(failed());
        }
        let mut bgra = vec![0u8; width * height * 4];
        let space = CGColorSpaceCreateDeviceRGB();
        let context = CGBitmapContextCreate(bgra.as_mut_ptr().cast(), width, height, 8, width * 4, space, BGRA);
        CGColorSpaceRelease(space);
        if context.is_null() {
            log::warn!("screen capture: CGBitmapContextCreate failed");
            return Err(failed());
        }
        let all = CGRect { origin: CGPoint { x: 0.0, y: 0.0 }, size: CGSize { width: width as f64, height: height as f64 } };
        CGContextDrawImage(context, all, image);
        CGContextRelease(context);
        Ok(Frame { width: width as u32, height: height as u32, bgra })
    }
}

/// A frame as a CGImage (owned: release it with `CGImageRelease`).
fn frame_to_image(frame: &Frame) -> Result<*mut c_void, UserError> {
    let mut bgra = frame.bgra.clone();
    let (width, height) = (frame.width as usize, frame.height as usize);
    // SAFETY: the context wraps `bgra` (exactly `width * height * 4` bytes) for
    // the call; the image is a copy of it, so the buffer can go afterwards.
    unsafe {
        let space = CGColorSpaceCreateDeviceRGB();
        let context = CGBitmapContextCreate(bgra.as_mut_ptr().cast(), width, height, 8, width * 4, space, BGRA);
        CGColorSpaceRelease(space);
        if context.is_null() {
            return Err(UserError::because("screen.ocrFailed", "couldn't make a bitmap"));
        }
        let image = CGBitmapContextCreateImage(context);
        CGContextRelease(context);
        if image.is_null() {
            return Err(UserError::because("screen.ocrFailed", "couldn't make an image"));
        }
        Ok(image)
    }
}

/// ScreenCaptureKit (macOS 14+).
mod sck {
    use super::*;

    /// Objective-C objects handed from ScreenCaptureKit's queue to the waiting thread.
    struct Sendable<T>(T);
    // SAFETY: ScreenCaptureKit's objects are immutable snapshots, used by one thread at a time.
    unsafe impl<T> Send for Sendable<T> {}

    fn error_text(error: *mut NSError) -> String {
        if error.is_null() {
            return "no reason given".to_string();
        }
        // SAFETY: a live NSError for the duration of the callback.
        unsafe { (*error).localizedDescription().to_string() }
    }

    fn shareable_content() -> Result<Retained<SCShareableContent>, UserError> {
        let (tx, rx) = mpsc::channel::<Sendable<Result<Retained<SCShareableContent>, String>>>();
        let block = RcBlock::new(move |content: *mut SCShareableContent, error: *mut NSError| {
            // SAFETY: a content object ScreenCaptureKit hands over, retained here to outlive the callback.
            let result = unsafe { Retained::retain(content) }.ok_or_else(|| error_text(error));
            let _ = tx.send(Sendable(result));
        });
        // SAFETY: the block lives until ScreenCaptureKit is done with it (it copies it).
        unsafe {
            SCShareableContent::getShareableContentExcludingDesktopWindows_onScreenWindowsOnly_completionHandler(
                false, true, &block,
            )
        };
        match rx.recv_timeout(SCK_TIMEOUT) {
            Ok(Sendable(Ok(content))) => Ok(content),
            Ok(Sendable(Err(reason))) => {
                log::warn!("screen capture: ScreenCaptureKit refused: {reason}");
                Err(UserError::new("screen.permissionMac"))
            }
            Err(_) => {
                log::warn!("screen capture: ScreenCaptureKit didn't answer");
                Err(failed())
            }
        }
    }

    pub fn grab(ids: &[DisplayId]) -> Result<Vec<Frame>, UserError> {
        let content = shareable_content()?;
        let own = std::process::id() as i32;
        // SAFETY: plain reads of the content snapshot.
        let (displays, ours) = unsafe {
            let apps = content.applications();
            let ours: Vec<Retained<SCRunningApplication>> =
                (0..apps.count()).map(|i| apps.objectAtIndex(i)).filter(|a| a.processID() == own).collect();
            (content.displays(), ours)
        };
        let excluded = NSArray::from_retained_slice(&ours);
        let none: Retained<NSArray<SCWindow>> = NSArray::new();
        ids.iter()
            .map(|&id| {
                // SAFETY: plain reads of the content snapshot.
                let display = unsafe { (0..displays.count()).map(|i| displays.objectAtIndex(i)).find(|d| d.displayID() == id) }
                    .ok_or_else(|| {
                        log::warn!("screen capture: display {id} isn't shareable");
                        failed()
                    })?;
                // SAFETY: ScreenCaptureKit objects built and used on this thread.
                let (filter, config) = unsafe {
                    let filter = SCContentFilter::initWithDisplay_excludingApplications_exceptingWindows(
                        SCContentFilter::alloc(),
                        &display,
                        &excluded,
                        &none,
                    );
                    let scale = filter.pointPixelScale().max(1.0) as f64;
                    let config = SCStreamConfiguration::new();
                    config.setWidth((display.width() as f64 * scale).round() as usize);
                    config.setHeight((display.height() as f64 * scale).round() as usize);
                    config.setShowsCursor(false);
                    (filter, config)
                };
                capture(&filter, &config)
            })
            .collect()
    }

    fn capture(filter: &SCContentFilter, config: &SCStreamConfiguration) -> Result<Frame, UserError> {
        let (tx, rx) = mpsc::channel::<Result<Frame, String>>();
        let block = RcBlock::new(move |image: *mut CGImage, error: *mut NSError| {
            let result = if image.is_null() {
                Err(error_text(error))
            } else {
                // Converted here, while ScreenCaptureKit keeps the image alive.
                image_to_frame(image.cast::<c_void>()).map_err(|e| e.code)
            };
            let _ = tx.send(result);
        });
        // SAFETY: the block lives until ScreenCaptureKit is done with it (it copies it).
        unsafe { SCScreenshotManager::captureImageWithFilter_configuration_completionHandler(filter, config, Some(&block)) };
        match rx.recv_timeout(SCK_TIMEOUT) {
            Ok(Ok(frame)) => Ok(frame),
            Ok(Err(reason)) => {
                log::warn!("screen capture: ScreenCaptureKit screenshot failed: {reason}");
                Err(failed())
            }
            Err(_) => {
                log::warn!("screen capture: ScreenCaptureKit screenshot didn't answer");
                Err(failed())
            }
        }
    }
}

/// The text in a frame, read by Vision, line by line.
pub fn read_frame_text(frame: Frame) -> Result<String, UserError> {
    objc2::rc::autoreleasepool(|_| {
        let image = frame_to_image(&frame)?;
        drop(frame);
        let result = recognize(image);
        // SAFETY: owned by this function since `frame_to_image`.
        unsafe { CGImageRelease(image) };
        result
    })
}

fn recognize(image: *mut c_void) -> Result<String, UserError> {
    let request = VNRecognizeTextRequest::new();
    request.setRecognitionLevel(VNRequestTextRecognitionLevel::Accurate);
    request.setUsesLanguageCorrection(true);
    // macOS 13+: pick the script and language by itself (Latin, Chinese, Japanese…).
    if objc2::runtime::NSObjectProtocol::respondsToSelector(&*request, objc2::sel!(setAutomaticallyDetectsLanguage:)) {
        request.setAutomaticallyDetectsLanguage(true);
    }
    // SAFETY: `image` is a live CGImage for the call.
    let handler = unsafe {
        VNImageRequestHandler::initWithCGImage_options(
            VNImageRequestHandler::alloc(),
            &*(image as *const CGImage),
            &NSDictionary::new(),
        )
    };
    let as_request: &VNRequest = &request;
    handler
        .performRequests_error(&NSArray::from_slice(&[as_request]))
        .map_err(|e| UserError::because("screen.ocrFailed", e.localizedDescription()))?;
    let Some(results) = request.results() else { return Ok(String::new()) };
    let mut text = String::new();
    for i in 0..results.count() {
        let observation = results.objectAtIndex(i);
        let Some(best) = observation.topCandidates(1).firstObject() else { continue };
        if !text.is_empty() {
            text.push('\n');
        }
        text.push_str(&best.string().to_string());
    }
    Ok(text.trim().chars().take(6_000).collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Live run on this Mac: the displays, a grab (needs Screen Recording) and Vision
    /// on what was grabbed. `cargo test --lib screen_capture_macos -- --ignored --nocapture`
    #[test]
    #[ignore = "reads the screen"]
    fn live_capture() {
        let (rects, pointer) = layout().unwrap();
        println!("displays {rects:?}, pointer on {pointer}");
        match grab_rects(&rects) {
            Ok(frames) => {
                for f in &frames {
                    println!("frame {}x{}", f.width, f.height);
                }
                let frame = frames.into_iter().next().unwrap();
                println!("text: {:?}", read_frame_text(frame).map(|t| t.chars().take(300).collect::<String>()));
            }
            Err(e) => println!("grab failed: {}", e.code),
        }
    }

    #[test]
    fn vision_reads_a_synthetic_picture() {
        // Black text on white would need a font; a blank picture must simply read as no text.
        let frame = Frame { width: 64, height: 32, bgra: vec![255; 64 * 32 * 4] };
        assert_eq!(read_frame_text(frame).unwrap(), "");
    }
}
