//! macOS: the displays, the pointer and the pixels for the area picker, and
//! the text in a picked area.
//!
//! Rectangles are in points of the global display space (what AppKit places
//! windows in); the pictures are in pixels. The pixels come from
//! ScreenCaptureKit (macOS 14+), with NexQ's own app excluded from the shot,
//! the way `WDA_EXCLUDEFROMCAPTURE` leaves it out on Windows; before macOS 14
//! from the display directly. Either needs the Screen Recording permission:
//! without it macOS is asked once to show its prompt, and the person is told
//! where to allow it (and to reopen NexQ: macOS applies it on the next start).
//!
//! NexQ needs macOS 12.3 or later (`minimumSystemVersion` in
//! `tauri.macos.conf.json`): `objc2-screen-capture-kit` links ScreenCaptureKit
//! strongly, and that framework first shipped in 12.3, so on anything older
//! the app would not even start. Weak linking isn't an option: the crate's own
//! `-framework` flag still links it strongly. macOS 12.3 to 13 have
//! ScreenCaptureKit without `SCScreenshotManager`; they take the direct grab.
//!
//! Text: Apple's Vision (`VNRecognizeTextRequest`), on the device, in the
//! languages it detects.

use std::ffi::c_void;
use std::sync::mpsc;
use std::time::Duration;

use block2::RcBlock;
use objc2::rc::{autoreleasepool, Retained};
use objc2::runtime::AnyClass;
use objc2::AnyThread;
use objc2_core_foundation::{CFRetained, CGPoint, CGRect, CGSize};
use objc2_core_graphics::{
    kCGNullDirectDisplay, CGBitmapContextCreate, CGBitmapContextCreateImage, CGColorSpace, CGContext,
    CGDirectDisplayID, CGDisplayBounds, CGDisplayMirrorsDisplay, CGError, CGEvent, CGGetActiveDisplayList, CGImage,
    CGImageAlphaInfo, CGImageByteOrderInfo, CGPreflightScreenCaptureAccess, CGRequestScreenCaptureAccess,
};
use objc2_foundation::{NSArray, NSDictionary, NSError};
use objc2_screen_capture_kit::{
    SCContentFilter, SCRunningApplication, SCScreenshotManager, SCShareableContent, SCStreamConfiguration, SCWindow,
};
use objc2_vision::{VNImageRequestHandler, VNRecognizeTextRequest, VNRequest, VNRequestTextRecognitionLevel};
use tauri::AppHandle;

use super::{failed, pick_monitor, Frame, GrabStop, OcrSlot, Rect};
use crate::user_error::UserError;

/// `kCGImageAlphaNoneSkipFirst | kCGBitmapByteOrder32Little`: B, G, R and an
/// unused byte in memory (a [`Frame`] has no alpha).
const BGRX: u32 = CGImageAlphaInfo::NoneSkipFirst.0 | CGImageByteOrderInfo::Order32Little.0;

/// How long ScreenCaptureKit may take to list what can be shared. Generous: on
/// macOS 15 it can first show its own "allow NexQ to record the screen" prompt,
/// even with the permission granted, and waits for the person to answer.
const LIST_TIMEOUT: Duration = Duration::from_secs(60);

/// How long one screenshot may take.
const SHOT_TIMEOUT: Duration = Duration::from_secs(12);

/// The active displays, in the order macOS lists them, without the ones that
/// only mirror another (they would put a second picker on the same spot).
fn displays() -> Vec<(CGDirectDisplayID, Rect)> {
    let mut ids = [0 as CGDirectDisplayID; 32];
    let mut count = 0u32;
    // SAFETY: the buffer holds 32 ids, as told; `count` is a valid out pointer.
    if unsafe { CGGetActiveDisplayList(ids.len() as u32, ids.as_mut_ptr(), &mut count) } != CGError::Success {
        log::warn!("screen capture: CGGetActiveDisplayList failed");
        return Vec::new();
    }
    ids[..(count as usize).min(ids.len())]
        .iter()
        .filter(|&&id| CGDisplayMirrorsDisplay(id) == kCGNullDirectDisplay)
        .map(|&id| {
            let b = CGDisplayBounds(id);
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
pub fn layout(app: &AppHandle) -> Result<(Vec<Rect>, usize), UserError> {
    let rects: Vec<Rect> = displays().into_iter().map(|(_, r)| r).collect();
    if rects.is_empty() {
        log::warn!("screen capture: no displays found");
        return Err(failed());
    }
    let pointer = pointer_monitor(app, &rects).unwrap_or(0);
    Ok((rects, pointer))
}

/// The display the pointer is on now.
pub fn pointer_monitor(_app: &AppHandle, rects: &[Rect]) -> Option<usize> {
    let event = CGEvent::new(None)?;
    let at = CGEvent::location(Some(&event));
    pick_monitor(rects, at.x.floor() as i32, at.y.floor() as i32)
}

/// Whether NexQ may record the screen; when not, macOS is asked to show its
/// prompt (it does once) and the person is told where to allow it. Asked
/// before the picker windows are built, so a missing permission costs nothing.
pub fn check_access() -> Result<(), UserError> {
    if CGPreflightScreenCaptureAccess() {
        return Ok(());
    }
    log::info!("screen capture: Screen Recording isn't allowed; asking macOS");
    CGRequestScreenCaptureAccess();
    Err(UserError::new("screen.permissionMac"))
}

/// The pixels of each display in `rects` (from [`layout`]), in order.
/// ScreenCaptureKit can't be interrupted: a cancelled pick just stops waiting
/// for it (`screen_picker_commands::pick_area`).
pub fn grab_rects(rects: &[Rect], _stop: &GrabStop) -> Result<Vec<Frame>, UserError> {
    check_access()?;
    // `layout` listed the displays in this same order: matched by position, so
    // two displays with the same bounds can't be confused. A display added,
    // removed or moved since then fails the grab rather than show the wrong one.
    let listed = displays();
    if listed.len() != rects.len() || listed.iter().zip(rects).any(|((_, now), then)| now != then) {
        log::warn!("screen capture: the displays changed since they were listed");
        return Err(failed());
    }
    let ids: Vec<CGDirectDisplayID> = listed.into_iter().map(|(id, _)| id).collect();
    if AnyClass::get(c"SCScreenshotManager").is_some() {
        sck::grab(&ids)
    } else {
        ids.iter().map(|&id| grab_display_legacy(id)).collect()
    }
}

/// Before macOS 14: the display's picture as macOS composes it (NexQ's windows
/// with "Hide from screen share" on are left out by macOS itself).
#[allow(deprecated)] // ScreenCaptureKit's screenshots need macOS 14.
fn grab_display_legacy(id: CGDirectDisplayID) -> Result<Frame, UserError> {
    let image = objc2_core_graphics::CGDisplayCreateImage(id).ok_or_else(|| {
        log::warn!("screen capture: CGDisplayCreateImage returned nothing");
        failed()
    })?;
    image_to_frame(&image)
}

/// A bitmap context drawing into `bgra` (`width * height * 4` bytes, B G R X).
///
/// # Safety
/// `bgra` must hold `width * height * 4` bytes and outlive the context.
unsafe fn bitmap_context(bgra: &mut [u8], width: usize, height: usize) -> Option<CFRetained<CGContext>> {
    let space = CGColorSpace::new_device_rgb()?;
    // SAFETY: the caller's promise about `bgra`.
    unsafe { CGBitmapContextCreate(bgra.as_mut_ptr().cast::<c_void>(), width, height, 8, width * 4, Some(&space), BGRX) }
}

/// A CGImage as BGRA pixels (drawn into a bitmap of a known layout).
fn image_to_frame(image: &CGImage) -> Result<Frame, UserError> {
    let (width, height) = (CGImage::width(Some(image)), CGImage::height(Some(image)));
    if width == 0 || height == 0 {
        return Err(failed());
    }
    let mut bgra = vec![0u8; width * height * 4];
    {
        // SAFETY: `bgra` holds exactly `width * height * 4` bytes and outlives the context (this block).
        let context = unsafe { bitmap_context(&mut bgra, width, height) }.ok_or_else(|| {
            log::warn!("screen capture: CGBitmapContextCreate failed");
            failed()
        })?;
        let all = CGRect { origin: CGPoint { x: 0.0, y: 0.0 }, size: CGSize { width: width as f64, height: height as f64 } };
        CGContext::draw_image(Some(&context), all, Some(image));
    }
    Ok(Frame { width: width as u32, height: height as u32, bgra })
}

/// A frame as a CGImage (a copy: the frame's pixels go with it).
fn frame_to_image(mut frame: Frame) -> Result<CFRetained<CGImage>, UserError> {
    let (width, height) = (frame.width as usize, frame.height as usize);
    if width == 0 || height == 0 || frame.bgra.len() != width * height * 4 {
        return Err(UserError::because("screen.ocrFailed", format!("malformed frame {width}x{height}")));
    }
    // SAFETY: `frame.bgra` holds exactly `width * height * 4` bytes and outlives the context.
    let context = unsafe { bitmap_context(&mut frame.bgra, width, height) }
        .ok_or_else(|| UserError::because("screen.ocrFailed", "couldn't make a bitmap"))?;
    // The image is a copy of the bitmap, so the context and the pixels can go afterwards.
    let image = CGBitmapContextCreateImage(Some(&context));
    drop(context);
    image.ok_or_else(|| UserError::because("screen.ocrFailed", "couldn't make an image"))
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
            autoreleasepool(|_| {
                // SAFETY: a content object ScreenCaptureKit hands over, retained here to outlive the callback.
                let result = unsafe { Retained::retain(content) }.ok_or_else(|| error_text(error));
                let _ = tx.send(Sendable(result));
            })
        });
        // SAFETY: the block lives until ScreenCaptureKit is done with it (it copies it).
        unsafe {
            SCShareableContent::getShareableContentExcludingDesktopWindows_onScreenWindowsOnly_completionHandler(
                false, true, &block,
            )
        };
        match rx.recv_timeout(LIST_TIMEOUT) {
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

    /// The pixels of each display in `ids`, in order. The Objective-C objects
    /// made on this (Tokio) thread are released before it returns.
    pub fn grab(ids: &[CGDirectDisplayID]) -> Result<Vec<Frame>, UserError> {
        autoreleasepool(|_| grab_in_pool(ids))
    }

    fn grab_in_pool(ids: &[CGDirectDisplayID]) -> Result<Vec<Frame>, UserError> {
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
            autoreleasepool(|_| {
                // SAFETY: a live CGImage (or null) for the duration of the callback.
                let result = match unsafe { image.as_ref() } {
                    // Converted here, while ScreenCaptureKit keeps the image alive.
                    Some(image) => image_to_frame(image).map_err(|e| e.code),
                    None => Err(error_text(error)),
                };
                let _ = tx.send(result);
            })
        });
        // SAFETY: the block lives until ScreenCaptureKit is done with it (it copies it).
        unsafe { SCScreenshotManager::captureImageWithFilter_configuration_completionHandler(filter, config, Some(&block)) };
        match rx.recv_timeout(SHOT_TIMEOUT) {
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

/// How long Vision may take on a picked area.
pub const OCR_TIMEOUT: Duration = Duration::from_secs(30);

/// Nothing to check before the pick: Vision is always there.
pub struct OcrSetup;

pub async fn prepare_ocr() -> Result<OcrSetup, UserError> {
    Ok(OcrSetup)
}

/// The text in a frame, read by Vision on a blocking thread (which keeps
/// `slot` until it is done).
pub async fn recognize(frame: Frame, _setup: OcrSetup, slot: OcrSlot) -> Result<String, UserError> {
    tokio::task::spawn_blocking(move || {
        let text = read_frame_text(frame);
        drop(slot);
        text
    })
    .await
    .map_err(UserError::internal)?
}

/// The text in a frame, read by Vision, line by line.
fn read_frame_text(frame: Frame) -> Result<String, UserError> {
    if super::is_black(&frame.bgra) {
        log::warn!("screen capture: the picked area came out entirely black");
        return Err(UserError::new("screen.black"));
    }
    autoreleasepool(|_| {
        let image = frame_to_image(frame)?;
        recognize_image(&image)
    })
}

fn recognize_image(image: &CGImage) -> Result<String, UserError> {
    let request = VNRecognizeTextRequest::new();
    request.setRecognitionLevel(VNRequestTextRecognitionLevel::Accurate);
    request.setUsesLanguageCorrection(true);
    // macOS 13+: pick the script and language by itself (Latin, Chinese, Japanese…).
    if objc2::runtime::NSObjectProtocol::respondsToSelector(&*request, objc2::sel!(setAutomaticallyDetectsLanguage:)) {
        request.setAutomaticallyDetectsLanguage(true);
    }
    // SAFETY: `image` is a live CGImage for the call.
    let handler = unsafe {
        VNImageRequestHandler::initWithCGImage_options(VNImageRequestHandler::alloc(), image, &NSDictionary::new())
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
        let listed = displays();
        let rects: Vec<Rect> = listed.iter().map(|(_, r)| *r).collect();
        println!("displays {listed:?}");
        match grab_rects(&rects, &GrabStop::default()) {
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
    fn vision_reads_a_blank_picture_as_no_text() {
        // Black text on white would need a font; a blank picture must simply read as no text.
        let frame = Frame { width: 64, height: 32, bgra: vec![255; 64 * 32 * 4] };
        assert_eq!(read_frame_text(frame).unwrap(), "");
    }

    #[test]
    fn a_black_or_malformed_frame_is_refused() {
        let black = Frame { width: 8, height: 8, bgra: vec![0; 8 * 8 * 4] };
        assert!(read_frame_text(black).unwrap_err().is("screen.black"));
        let short = Frame { width: 8, height: 8, bgra: vec![255; 12] };
        assert!(read_frame_text(short).is_err());
        assert!(frame_to_image(Frame { width: 0, height: 0, bgra: vec![] }).is_err());
    }

    #[test]
    fn a_frame_survives_the_round_trip_through_a_cgimage() {
        let bgra: Vec<u8> = (0..4 * 3).flat_map(|i: u8| [i, 100, 200, 0]).collect();
        let image = frame_to_image(Frame { width: 4, height: 3, bgra: bgra.clone() }).unwrap();
        let back = image_to_frame(&image).unwrap();
        assert_eq!((back.width, back.height), (4, 3));
        for (a, b) in back.bgra.as_chunks::<4>().0.iter().zip(bgra.as_chunks::<4>().0) {
            assert_eq!(a[..3], b[..3]);
        }
    }
}
