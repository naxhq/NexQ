//! Linux: the monitors, the pointer and the pixels for the area picker, and
//! the text in a picked area.
//!
//! Monitors and the pointer come from the windowing toolkit (X11 coordinates
//! on X11, physical pixels on Wayland). The pixels:
//! - X11: read straight from the root window (any app can, on X11).
//! - Wayland: an app can't read the screen, so the desktop's screenshot portal
//!   takes one (GNOME asks the person once whether NexQ may; KDE doesn't ask).
//!   It returns one picture of the whole desktop, written to a file that is
//!   read and deleted at once.
//!
//! NexQ's own windows are left out on KDE Plasma 6.6+ (KWin's "hide from
//! capture" flag, set for the instant of the grab like on Windows). On X11
//! and GNOME no app can leave a window out, so a NexQ window under the picked
//! area is in the picture.
//!
//! Text: Linux has no OCR of its own; the `tesseract` program does it when it
//! is installed, in the person's language when that one is installed too.

use std::io::{Read, Write};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

use tauri::AppHandle;

use super::{failed, pick_monitor, Frame, Rect};
use crate::linux_capture::{self, Desktop};
use crate::user_error::UserError;

/// Every monitor (physical pixels of the desktop) and the one the pointer is on.
pub fn layout(app: &AppHandle) -> Result<(Vec<Rect>, usize), UserError> {
    let monitors = app.available_monitors().map_err(|e| {
        log::warn!("screen capture: monitors unavailable: {e}");
        failed()
    })?;
    let rects: Vec<Rect> = monitors
        .iter()
        .map(|m| {
            let (p, s) = (m.position(), m.size());
            Rect { left: p.x, top: p.y, right: p.x + s.width as i32, bottom: p.y + s.height as i32 }
        })
        .filter(|r| r.width() > 0 && r.height() > 0)
        .collect();
    if rects.is_empty() {
        log::warn!("screen capture: no monitors found");
        return Err(failed());
    }
    let pointer = pointer_monitor(app, &rects).unwrap_or(0);
    Ok((rects, pointer))
}

/// The monitor the pointer is on. On Wayland only the pointer over NexQ's own
/// windows is known, which is enough: the picker covers every monitor.
pub fn pointer_monitor(app: &AppHandle, rects: &[Rect]) -> Option<usize> {
    let at = app.cursor_position().ok()?;
    pick_monitor(rects, at.x.round() as i32, at.y.round() as i32)
}

fn on_x11() -> bool {
    linux_capture::desktop() == Desktop::X11 && std::env::var_os("DISPLAY").is_some()
}

/// The pixels of each monitor, in order.
pub fn grab_rects(rects: &[Rect]) -> Result<Vec<Frame>, UserError> {
    if on_x11() {
        return x11::grab(rects);
    }
    let desktop = portal::grab_desktop()?;
    Ok(split_desktop(&desktop, rects))
}

/// One picture of the whole desktop cut into the monitors' pictures. The
/// portal's picture covers the monitors' bounding box; when its scale differs
/// (fractional scaling), the rectangles are scaled to it.
pub fn split_desktop(desktop: &Frame, rects: &[Rect]) -> Vec<Frame> {
    let left = rects.iter().map(|r| r.left).min().unwrap_or(0);
    let top = rects.iter().map(|r| r.top).min().unwrap_or(0);
    let right = rects.iter().map(|r| r.right).max().unwrap_or(1);
    let bottom = rects.iter().map(|r| r.bottom).max().unwrap_or(1);
    let sx = desktop.width as f64 / (right - left).max(1) as f64;
    let sy = desktop.height as f64 / (bottom - top).max(1) as f64;
    rects
        .iter()
        .map(|r| {
            let x0 = (((r.left - left) as f64 * sx).round() as i64).clamp(0, desktop.width as i64) as i32;
            let y0 = (((r.top - top) as f64 * sy).round() as i64).clamp(0, desktop.height as i64) as i32;
            let x1 = (((r.right - left) as f64 * sx).round() as i64).clamp(0, desktop.width as i64) as i32;
            let y1 = (((r.bottom - top) as f64 * sy).round() as i64).clamp(0, desktop.height as i64) as i32;
            crate::commands::screen_picker_commands::crop_frame(desktop, Rect { left: x0, top: y0, right: x1, bottom: y1 })
        })
        .collect()
}

mod x11 {
    use super::*;
    use x11rb::connection::Connection;
    use x11rb::protocol::xproto::{ConnectionExt, ImageFormat, ImageOrder};

    pub fn grab(rects: &[Rect]) -> Result<Vec<Frame>, UserError> {
        let fail = |step: &str, e: &dyn std::fmt::Display| {
            log::warn!("screen capture: X11 {step} failed: {e}");
            failed()
        };
        let (conn, screen) = x11rb::connect(None).map_err(|e| fail("connect", &e))?;
        let setup = conn.setup();
        let root = setup.roots[screen].root;
        let depth = setup.roots[screen].root_depth;
        let bpp = setup.pixmap_formats.iter().find(|f| f.depth == depth).map(|f| f.bits_per_pixel);
        if bpp != Some(32) || setup.image_byte_order != ImageOrder::LSB_FIRST {
            log::warn!("screen capture: X11 pixel format not supported (depth {depth}, {bpp:?} bits per pixel)");
            return Err(failed());
        }
        rects
            .iter()
            .map(|r| {
                let (w, h) = (r.width() as u16, r.height() as u16);
                let image = conn
                    .get_image(ImageFormat::Z_PIXMAP, root, r.left as i16, r.top as i16, w, h, !0)
                    .map_err(|e| fail("GetImage", &e))?
                    .reply()
                    .map_err(|e| fail("GetImage reply", &e))?;
                // 32 bits per pixel, least significant byte first: B, G, R, unused.
                if image.data.len() != w as usize * h as usize * 4 {
                    log::warn!("screen capture: X11 returned {} bytes for {w}x{h}", image.data.len());
                    return Err(failed());
                }
                Ok(Frame { width: w as u32, height: h as u32, bgra: image.data })
            })
            .collect()
    }
}

mod portal {
    use super::*;
    use ashpd::desktop::screenshot::Screenshot;

    /// Leaves NexQ's windows out of the shot where KWin can, and puts the
    /// setting back afterwards.
    struct LeftOut(bool);
    impl LeftOut {
        fn new() -> Self {
            let can = linux_capture::desktop().supported() && !crate::commands::stealth_commands::stealth_enabled();
            if can {
                if let Err(e) = linux_capture::set_excluded(true) {
                    log::warn!("screen capture: couldn't leave NexQ's windows out: {e}");
                    return Self(false);
                }
                // KWin applies the flag with its next frame.
                std::thread::sleep(Duration::from_millis(120));
            }
            Self(can)
        }
    }
    impl Drop for LeftOut {
        fn drop(&mut self) {
            if self.0 {
                let _ = linux_capture::set_excluded(false);
            }
        }
    }

    /// The whole desktop, through the screenshot portal.
    pub fn grab_desktop() -> Result<Frame, UserError> {
        let left_out = LeftOut::new();
        let started = Instant::now();
        let shot = tauri::async_runtime::block_on(async {
            Screenshot::request().interactive(false).modal(false).send().await?.response()
        });
        drop(left_out);
        let shot = shot.map_err(|e| {
            log::warn!("screen capture: the screenshot portal failed: {e}");
            match e {
                ashpd::Error::Response(ashpd::desktop::ResponseError::Cancelled) => UserError::new("screen.portalDenied"),
                _ => UserError::new("screen.portalFailed"),
            }
        })?;
        let path = tauri::Url::parse(shot.uri().as_str()).ok().and_then(|u| u.to_file_path().ok()).ok_or_else(|| {
            log::warn!("screen capture: the portal returned a picture that isn't a file");
            failed()
        })?;
        let image = image::open(&path);
        // The picture is ours alone and only needed in memory.
        if let Err(e) = std::fs::remove_file(&path) {
            log::warn!("screen capture: couldn't delete the portal's picture: {e}");
        }
        let image = image
            .map_err(|e| {
                log::warn!("screen capture: couldn't read the portal's picture: {e}");
                failed()
            })?
            .to_rgba8();
        log::debug!("screen capture: portal picture {}x{} in {:?}", image.width(), image.height(), started.elapsed());
        let (width, height) = image.dimensions();
        let mut bgra = image.into_raw();
        for pixel in bgra.as_chunks_mut::<4>().0 {
            pixel.swap(0, 2);
        }
        Ok(Frame { width, height, bgra })
    }
}

// ---- Text (tesseract) ----

/// Tesseract's language code for a language NexQ or the system speaks
/// ("de", "pt-BR", "zh_CN.UTF-8"…).
pub fn tesseract_code(lang: &str) -> Option<&'static str> {
    let lang = lang.split(['.', '@']).next().unwrap_or("").replace('_', "-").to_lowercase();
    let base = lang.split('-').next().unwrap_or("");
    Some(match (base, lang.as_str()) {
        ("zh", "zh-tw" | "zh-hk" | "zh-hant") => "chi_tra",
        ("zh", _) => "chi_sim",
        ("en", _) => "eng",
        ("de", _) => "deu",
        ("fr", _) => "fra",
        ("es", _) => "spa",
        ("it", _) => "ita",
        ("pt", _) => "por",
        ("nl", _) => "nld",
        ("pl", _) => "pol",
        ("ru", _) => "rus",
        ("uk", _) => "ukr",
        ("tr", _) => "tur",
        ("ja", _) => "jpn",
        ("ko", _) => "kor",
        ("ar", _) => "ara",
        ("he", _) => "heb",
        ("hi", _) => "hin",
        ("sv", _) => "swe",
        ("da", _) => "dan",
        ("nb" | "no", _) => "nor",
        ("fi", _) => "fin",
        ("cs", _) => "ces",
        ("el", _) => "ell",
        ("hu", _) => "hun",
        ("ro", _) => "ron",
        ("vi", _) => "vie",
        ("id", _) => "ind",
        ("th", _) => "tha",
        ("fa", _) => "fas",
        _ => return None,
    })
}

/// The `-l` argument: the wanted languages that are installed ("deu+eng"),
/// else whatever is installed first. `None` when none is.
pub fn languages_arg(wanted: &[&str], installed: &[String]) -> Option<String> {
    let mut picked: Vec<&str> = Vec::new();
    for lang in wanted.iter().copied().chain(["eng"]) {
        if installed.iter().any(|i| i == lang) && !picked.contains(&lang) {
            picked.push(lang);
        }
    }
    if picked.is_empty() {
        picked.extend(installed.iter().map(String::as_str).find(|l| *l != "osd" && *l != "equ"));
    }
    (!picked.is_empty()).then(|| picked.join("+"))
}

/// What `tesseract --list-langs` lists.
fn installed_languages() -> Result<Vec<String>, UserError> {
    let out = Command::new("tesseract").arg("--list-langs").stdin(Stdio::null()).output().map_err(|e| {
        if e.kind() == std::io::ErrorKind::NotFound {
            UserError::new("screen.ocrNeedsTesseract")
        } else {
            UserError::because("screen.ocrFailed", e)
        }
    })?;
    // The header line goes to stdout or stderr depending on the version.
    let text = String::from_utf8_lossy(&out.stdout);
    Ok(text.lines().skip_while(|l| l.contains("List of available languages")).map(|l| l.trim().to_string()).filter(|l| !l.is_empty() && !l.contains(' ')).collect())
}

/// Whether tesseract is there to read text (asked before the person picks an area).
pub fn check_ocr() -> Result<(), UserError> {
    match languages_arg(&[], &installed_languages()?) {
        Some(_) => Ok(()),
        None => Err(UserError::new("screen.ocrNeedsTesseract")),
    }
}

/// The text in a frame, read by tesseract.
pub fn read_frame_text(frame: Frame) -> Result<String, UserError> {
    let installed = installed_languages()?;
    let ui = crate::tray::catalog::language();
    let system = std::env::var("LC_ALL").or_else(|_| std::env::var("LC_MESSAGES")).or_else(|_| std::env::var("LANG")).unwrap_or_default();
    let wanted: Vec<&str> = [tesseract_code(&ui), tesseract_code(&system)].into_iter().flatten().collect();
    let Some(languages) = languages_arg(&wanted, &installed) else {
        return Err(UserError::new("screen.ocrNeedsTesseract"));
    };

    // Full size up to a limit (small text needs it), as a PNM tesseract reads from stdin.
    let (image, _) = super::resize_frame(frame, 6000)?;
    let mut pnm = format!("P6\n{} {}\n255\n", image.width(), image.height()).into_bytes();
    pnm.extend_from_slice(image.as_raw());

    let started = Instant::now();
    let mut child = Command::new("tesseract")
        .args(["stdin", "stdout", "-l", &languages, "--psm", "3"])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| UserError::because("screen.ocrFailed", e))?;
    let mut stdin = child.stdin.take().ok_or_else(|| UserError::internal("tesseract has no stdin"))?;
    let writer = std::thread::spawn(move || {
        let _ = stdin.write_all(&pnm);
    });
    let mut stdout = child.stdout.take().ok_or_else(|| UserError::internal("tesseract has no stdout"))?;
    let reader = std::thread::spawn(move || {
        let mut text = String::new();
        let _ = stdout.read_to_string(&mut text);
        text
    });
    let limit = Duration::from_secs(25);
    let status = loop {
        if let Some(status) = child.try_wait().map_err(|e| UserError::because("screen.ocrFailed", e))? {
            break status;
        }
        if started.elapsed() > limit {
            let _ = child.kill();
            let _ = child.wait();
            return Err(UserError::because("screen.ocrFailed", "tesseract took too long"));
        }
        std::thread::sleep(Duration::from_millis(20));
    };
    let _ = writer.join();
    let text = reader.join().unwrap_or_default();
    if !status.success() {
        return Err(UserError::because("screen.ocrFailed", format!("tesseract exited with {status}")));
    }
    log::debug!("Screen OCR (tesseract, {languages}) took {:?}", started.elapsed());
    // Tesseract separates blocks with blank lines and ends with a form feed.
    let mut out = String::new();
    for line in text.replace('\u{c}', "").lines().map(str::trim_end) {
        if line.trim().is_empty() {
            if !out.ends_with("\n\n") && !out.is_empty() {
                out.push('\n');
            }
            continue;
        }
        out.push_str(line);
        out.push('\n');
    }
    Ok(out.trim().chars().take(6_000).collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn languages_map_to_tesseract_codes() {
        assert_eq!(tesseract_code("de"), Some("deu"));
        assert_eq!(tesseract_code("pt-BR"), Some("por"));
        assert_eq!(tesseract_code("zh-CN"), Some("chi_sim"));
        assert_eq!(tesseract_code("zh_TW.UTF-8"), Some("chi_tra"));
        assert_eq!(tesseract_code("fr_FR.UTF-8"), Some("fra"));
        assert_eq!(tesseract_code("C.UTF-8"), None);
        assert_eq!(tesseract_code(""), None);
    }

    #[test]
    fn the_wanted_installed_languages_are_used_with_english() {
        let installed = ["eng", "deu", "osd"].map(String::from);
        assert_eq!(languages_arg(&["deu"], &installed).as_deref(), Some("deu+eng"));
        assert_eq!(languages_arg(&["fra"], &installed).as_deref(), Some("eng"));
        assert_eq!(languages_arg(&["deu", "deu"], &installed).as_deref(), Some("deu+eng"));
        // Whatever is there when none of them is.
        assert_eq!(languages_arg(&["fra"], &["osd", "spa"].map(String::from)).as_deref(), Some("spa"));
        assert_eq!(languages_arg(&["fra"], &["osd".to_string()]), None);
        assert_eq!(languages_arg(&[], &[]), None);
    }

    #[test]
    fn the_desktop_picture_is_cut_into_monitors_at_its_own_scale() {
        // Two 100x50 monitors side by side; the picture is twice that (scale 2).
        let (w, h) = (400u32, 100u32);
        let mut bgra = vec![0u8; (w * h * 4) as usize];
        // Mark the right half.
        for y in 0..h {
            for x in 200..w {
                bgra[((y * w + x) * 4) as usize] = 255;
            }
        }
        let desktop = Frame { width: w, height: h, bgra };
        let rects = [Rect { left: 0, top: 0, right: 100, bottom: 50 }, Rect { left: 100, top: 0, right: 200, bottom: 50 }];
        let frames = split_desktop(&desktop, &rects);
        assert_eq!((frames[0].width, frames[0].height), (200, 100));
        assert_eq!((frames[1].width, frames[1].height), (200, 100));
        assert_eq!(frames[0].bgra[0], 0);
        assert_eq!(frames[1].bgra[0], 255);
    }

    /// Reads a synthetic picture with the installed tesseract:
    /// `cargo test --lib screen_capture_linux -- --ignored`.
    #[test]
    #[ignore = "needs tesseract"]
    fn tesseract_reads_a_synthetic_picture() {
        let path = std::env::var_os("NEXQ_OCR_TEST_IMAGE").expect("NEXQ_OCR_TEST_IMAGE");
        let image = image::open(std::path::Path::new(&path)).unwrap().to_rgba8();
        let (width, height) = image.dimensions();
        let mut bgra = image.into_raw();
        for pixel in bgra.as_chunks_mut::<4>().0 {
            pixel.swap(0, 2);
        }
        let text = read_frame_text(Frame { width, height, bgra }).unwrap();
        println!("recognized text:\n{text}");
        // "NEXQ" can read as "NEXO" with a language model other than English.
        assert!(text.contains("OCR TEST"), "{text}");
    }
}
