//! Linux: the monitors, the pointer and the pixels for the area picker, and
//! the text in a picked area.
//!
//! Monitors come from the windowing toolkit: X11 pixels on X11, and on Wayland
//! the desktop's logical layout (GTK reports each monitor in logical units;
//! Tauri multiplies them by that monitor's own scale, which on monitors of
//! mixed scaling gives rectangles that overlap, so they are turned back). The
//! pointer is only known on X11. The pixels:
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

use std::process::Stdio;
use std::time::{Duration, Instant};

use tauri::AppHandle;

use super::{failed, pick_monitor, Frame, GrabStop, OcrSlot, Rect};
use crate::linux_capture::{self, Desktop};
use crate::user_error::UserError;

/// How long the screenshot portal may take: the desktop may first ask the
/// person whether NexQ may take screenshots (the picker waits as long).
const PORTAL_TIMEOUT: Duration = crate::commands::screen_picker_commands::PICK_TIMEOUT;

/// A monitor's rectangle from what Tauri reports: its position and size in
/// physical pixels, and its scale. On Wayland (`logical`) Tauri's numbers are
/// GTK's logical ones times that monitor's own scale: divided back, every
/// monitor shares the desktop's one logical space. Never smaller than 1x1, so
/// every monitor keeps its place in the list (GTK numbers them in this order).
pub fn monitor_rect(position: (i32, i32), size: (u32, u32), scale: f64, logical: bool) -> Rect {
    let scale = if logical && scale.is_finite() && scale > 0.0 { scale } else { 1.0 };
    let left = (position.0 as f64 / scale).round() as i32;
    let top = (position.1 as f64 / scale).round() as i32;
    let width = ((size.0 as f64 / scale).round() as i32).max(1);
    let height = ((size.1 as f64 / scale).round() as i32).max(1);
    Rect { left, top, right: left + width, bottom: top + height }
}

/// Every monitor (see [`monitor_rect`]) and the one the pointer is on.
pub fn layout(app: &AppHandle) -> Result<(Vec<Rect>, usize), UserError> {
    let monitors = app.available_monitors().map_err(|e| {
        log::warn!("screen capture: monitors unavailable: {e}");
        failed()
    })?;
    let logical = !on_x11();
    let rects: Vec<Rect> = monitors
        .iter()
        .map(|m| {
            let (p, s) = (m.position(), m.size());
            monitor_rect((p.x, p.y), (s.width, s.height), m.scale_factor(), logical)
        })
        .collect();
    if rects.is_empty() {
        log::warn!("screen capture: no monitors found");
        return Err(failed());
    }
    let pointer = pointer_monitor(app, &rects).unwrap_or(0);
    Ok((rects, pointer))
}

/// The monitor the pointer is on; `None` on Wayland, where an app doesn't
/// learn where the pointer is (Tauri then says (0, 0)): the picker covers
/// every monitor, and Enter takes the one whose picker has the keyboard.
pub fn pointer_monitor(app: &AppHandle, rects: &[Rect]) -> Option<usize> {
    if !on_x11() {
        return None;
    }
    let at = app.cursor_position().ok()?;
    pick_monitor(rects, at.x.round() as i32, at.y.round() as i32)
}

fn on_x11() -> bool {
    linux_capture::desktop() == Desktop::X11 && std::env::var_os("DISPLAY").is_some()
}

/// Any app may ask: X11 lets every app read the screen, and on Wayland the
/// portal asks the person itself.
pub fn check_access() -> Result<(), UserError> {
    Ok(())
}

/// The pixels of each monitor, in order. `stop` ends a wait for the portal
/// (the pick was cancelled).
pub fn grab_rects(rects: &[Rect], stop: &GrabStop) -> Result<Vec<Frame>, UserError> {
    if on_x11() {
        return x11::grab(rects);
    }
    let desktop = portal::grab_desktop(stop)?;
    Ok(split_desktop(&desktop, rects))
}

/// One picture of the whole desktop cut into the monitors' pictures. The
/// portal's picture covers the monitors' bounding box; when its scale differs
/// (fractional or mixed scaling), the rectangles are scaled to it. Each piece
/// is at least 1x1 and inside the picture, so the picker always has something
/// to draw.
pub fn split_desktop(desktop: &Frame, rects: &[Rect]) -> Vec<Frame> {
    let left = rects.iter().map(|r| r.left).min().unwrap_or(0);
    let top = rects.iter().map(|r| r.top).min().unwrap_or(0);
    let right = rects.iter().map(|r| r.right).max().unwrap_or(1);
    let bottom = rects.iter().map(|r| r.bottom).max().unwrap_or(1);
    let sx = desktop.width as f64 / (right - left).max(1) as f64;
    let sy = desktop.height as f64 / (bottom - top).max(1) as f64;
    // Start and end of a span on one axis, inside 0..len and at least 1 long.
    let span = |from: i32, to: i32, scale: f64, len: u32| -> (i32, i32) {
        let len = len.max(1) as i64;
        let start = ((from as f64 * scale).round() as i64).clamp(0, len - 1);
        let end = ((to as f64 * scale).round() as i64).clamp(start + 1, len);
        (start as i32, end as i32)
    };
    rects
        .iter()
        .map(|r| {
            if desktop.width == 0 || desktop.height == 0 {
                return Frame { width: 1, height: 1, bgra: vec![0; 4] };
            }
            let (x0, x1) = span(r.left - left, r.right - left, sx, desktop.width);
            let (y0, y1) = span(r.top - top, r.bottom - top, sy, desktop.height);
            crate::commands::screen_picker_commands::crop_frame(desktop, Rect { left: x0, top: y0, right: x1, bottom: y1 })
        })
        .collect()
}

/// `rect` cut to the root window (`width` x `height`): X11 refuses a GetImage
/// that reaches outside it. `None` when nothing is left.
pub fn clamp_to_root(rect: Rect, width: u16, height: u16) -> Option<Rect> {
    let clamped = Rect {
        left: rect.left.clamp(0, width as i32),
        top: rect.top.clamp(0, height as i32),
        right: rect.right.clamp(0, width as i32),
        bottom: rect.bottom.clamp(0, height as i32),
    };
    (clamped.width() > 0 && clamped.height() > 0).then_some(clamped)
}

/// Whether X11 hands over pixels NexQ can read as B, G, R, unused: 8 bits per
/// color in 32-bit pixels, least significant byte first. A 30-bit (10 bits per
/// color) root also has 32-bit pixels, packed differently: not readable this way.
pub fn x11_format_supported(depth: u8, bits_per_pixel: Option<u8>, lsb_first: bool) -> bool {
    matches!(depth, 24 | 32) && bits_per_pixel == Some(32) && lsb_first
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
        let root = &setup.roots[screen];
        let depth = root.root_depth;
        let bpp = setup.pixmap_formats.iter().find(|f| f.depth == depth).map(|f| f.bits_per_pixel);
        if !x11_format_supported(depth, bpp, setup.image_byte_order == ImageOrder::LSB_FIRST) {
            log::warn!("screen capture: X11 pixel format not supported (depth {depth}, {bpp:?} bits per pixel)");
            return Err(failed());
        }
        let (root_w, root_h) = (root.width_in_pixels, root.height_in_pixels);
        rects
            .iter()
            .map(|&r| {
                let Some(r) = clamp_to_root(r, root_w, root_h) else {
                    log::warn!("screen capture: monitor {r:?} is outside the X11 screen ({root_w}x{root_h})");
                    return Err(failed());
                };
                let (w, h) = (r.width() as u16, r.height() as u16);
                let image = conn
                    .get_image(ImageFormat::Z_PIXMAP, root.root, r.left as i16, r.top as i16, w, h, !0)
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

    /// The file the portal wrote its picture to.
    fn picture_path(shot: &Screenshot) -> Option<std::path::PathBuf> {
        tauri::Url::parse(shot.uri().as_str()).ok()?.to_file_path().ok()
    }

    fn delete_picture(path: &std::path::Path) {
        if let Err(e) = std::fs::remove_file(path) {
            log::warn!("screen capture: couldn't delete the portal's picture: {e}");
        }
    }

    /// The whole desktop, through the screenshot portal. Gives up when the
    /// desktop doesn't answer in time or `stop` is set (the pick was cancelled).
    pub fn grab_desktop(stop: &GrabStop) -> Result<Frame, UserError> {
        // Back to normal as soon as the portal is done (also when it fails).
        let left_out = crate::commands::stealth_commands::leave_out_of_screenshot();
        let started = Instant::now();
        // A task of its own: a request can't be taken back, so one that is given up
        // on is still waited for, to delete the picture the desktop may yet write.
        let mut request = tauri::async_runtime::spawn(async {
            Screenshot::request().interactive(false).modal(false).send().await?.response()
        });
        let shot = tauri::async_runtime::block_on(async {
            tokio::select! {
                shot = tokio::time::timeout(PORTAL_TIMEOUT, &mut request) => Some(shot),
                () = stop.stopped() => None,
            }
        });
        drop(left_out);
        if !matches!(shot, Some(Ok(_))) {
            tauri::async_runtime::spawn(async move {
                if let Ok(Ok(late)) = request.await {
                    if let Some(path) = picture_path(&late) {
                        delete_picture(&path);
                    }
                }
            });
        }
        let shot = match shot {
            None => {
                log::debug!("screen capture: the pick ended while the portal was busy");
                return Err(UserError::new("screen.portalDenied"));
            }
            Some(Err(_)) => {
                log::warn!("screen capture: the screenshot portal didn't answer in {PORTAL_TIMEOUT:?}");
                return Err(UserError::new("screen.portalNoAnswer"));
            }
            Some(Ok(Err(e))) => {
                log::warn!("screen capture: the screenshot portal task failed: {e}");
                return Err(failed());
            }
            Some(Ok(Ok(shot))) => shot,
        };
        let shot = shot.map_err(|e| {
            log::warn!("screen capture: the screenshot portal failed: {e}");
            match e {
                ashpd::Error::Response(ashpd::desktop::ResponseError::Cancelled) => UserError::new("screen.portalDenied"),
                _ => UserError::new("screen.portalFailed"),
            }
        })?;
        let path = picture_path(&shot).ok_or_else(|| {
            log::warn!("screen capture: the portal returned a picture that isn't a file");
            failed()
        })?;
        let image = image::open(&path);
        // The picture is ours alone and only needed in memory.
        delete_picture(&path);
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

/// The system's language for messages: the first of `LC_ALL`, `LC_MESSAGES`
/// and `LANG` that is set to something (an empty one doesn't count, as in libc).
pub fn system_locale(var: impl Fn(&str) -> Option<String>) -> String {
    ["LC_ALL", "LC_MESSAGES", "LANG"].into_iter().filter_map(var).find(|v| !v.is_empty()).unwrap_or_default()
}

/// What `tesseract --list-langs` lists.
async fn installed_languages() -> Result<Vec<String>, UserError> {
    let out = tokio::process::Command::new("tesseract")
        .arg("--list-langs")
        .stdin(Stdio::null())
        .kill_on_drop(true)
        .output()
        .await
        .map_err(|e| {
            if e.kind() == std::io::ErrorKind::NotFound {
                UserError::new("screen.ocrNeedsTesseract")
            } else {
                UserError::because("screen.ocrFailed", e)
            }
        })?;
    if !out.status.success() {
        let stderr = String::from_utf8_lossy(&out.stderr);
        log::warn!("Screen OCR: tesseract --list-langs exited with {}: {}", out.status, stderr.trim());
        return Err(UserError::because("screen.ocrFailed", format!("tesseract --list-langs exited with {}", out.status)));
    }
    // The header line goes to stdout or stderr depending on the version.
    let text = String::from_utf8_lossy(&out.stdout);
    Ok(text
        .lines()
        .skip_while(|l| l.contains("List of available languages"))
        .map(|l| l.trim().to_string())
        .filter(|l| !l.is_empty() && !l.contains(' '))
        .collect())
}

/// Tesseract can't take more time than this on a picked area (it is stopped then).
pub const OCR_TIMEOUT: Duration = Duration::from_secs(30);

/// Tesseract's `-l` argument ("deu+eng"), worked out before the pick.
pub type OcrSetup = String;

/// Whether tesseract is there to read text, and in which languages (asked
/// before the person picks an area: NexQ's language and the system's, when
/// installed, with English).
pub async fn prepare_ocr() -> Result<OcrSetup, UserError> {
    let installed = installed_languages().await?;
    let ui = crate::tray::catalog::language();
    let system = system_locale(|name| std::env::var(name).ok());
    let wanted: Vec<&str> = [tesseract_code(&ui), tesseract_code(&system)].into_iter().flatten().collect();
    languages_arg(&wanted, &installed).ok_or_else(|| UserError::new("screen.ocrNeedsTesseract"))
}

/// The text in a frame, read by tesseract in `languages`. Tesseract is
/// stopped when this is dropped (the time limit ran out), so nothing is left
/// running; it may use two cores, so a live call keeps the rest.
pub async fn recognize(frame: Frame, languages: OcrSetup, _slot: OcrSlot) -> Result<String, UserError> {
    use tokio::io::AsyncWriteExt;

    // Full size up to a limit (small text needs it), as a PNM tesseract reads from stdin.
    let pnm = tokio::task::spawn_blocking(move || -> Result<Vec<u8>, UserError> {
        let (image, _) = super::resize_frame(frame, 6000)?;
        let mut pnm = format!("P6\n{} {}\n255\n", image.width(), image.height()).into_bytes();
        pnm.extend_from_slice(image.as_raw());
        Ok(pnm)
    })
    .await
    .map_err(UserError::internal)??;

    let started = Instant::now();
    let mut child = tokio::process::Command::new("tesseract")
        .args(["stdin", "stdout", "-l", &languages, "--psm", "3"])
        .env("OMP_THREAD_LIMIT", "2")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .kill_on_drop(true)
        .spawn()
        .map_err(|e| UserError::because("screen.ocrFailed", e))?;
    let mut stdin = child.stdin.take().ok_or_else(|| UserError::internal("tesseract has no stdin"))?;
    let feed = async move {
        // A tesseract that stops early closes the pipe: its exit status says why.
        let _ = stdin.write_all(&pnm).await;
    };
    let ((), out) = tokio::join!(feed, child.wait_with_output());
    let out = out.map_err(|e| UserError::because("screen.ocrFailed", e))?;
    if !out.status.success() {
        return Err(UserError::because("screen.ocrFailed", format!("tesseract exited with {}", out.status)));
    }
    log::debug!("Screen OCR (tesseract, {languages}) took {:?}", started.elapsed());
    Ok(tidy_tesseract_text(&String::from_utf8_lossy(&out.stdout)))
}

/// Tesseract separates blocks with blank lines and ends with a form feed:
/// one blank line between blocks, nothing around them, at most 6000 characters.
pub fn tidy_tesseract_text(text: &str) -> String {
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
    out.trim().chars().take(6_000).collect()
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
    fn an_empty_locale_variable_falls_through_to_the_next() {
        let env = |pairs: &'static [(&'static str, &'static str)]| {
            move |name: &str| pairs.iter().find(|(k, _)| *k == name).map(|(_, v)| v.to_string())
        };
        assert_eq!(system_locale(env(&[("LC_ALL", ""), ("LC_MESSAGES", ""), ("LANG", "de_DE.UTF-8")])), "de_DE.UTF-8");
        assert_eq!(system_locale(env(&[("LC_ALL", ""), ("LC_MESSAGES", "fr_FR.UTF-8"), ("LANG", "de_DE.UTF-8")])), "fr_FR.UTF-8");
        assert_eq!(system_locale(env(&[("LC_ALL", "ja_JP.UTF-8"), ("LANG", "de_DE.UTF-8")])), "ja_JP.UTF-8");
        assert_eq!(system_locale(env(&[("LC_ALL", "")])), "");
        assert_eq!(system_locale(env(&[])), "");
    }

    #[test]
    fn tesseract_text_keeps_one_blank_line_between_blocks() {
        assert_eq!(tidy_tesseract_text("Hello  \nworld\n\n\n\nNext block\n\n\u{c}"), "Hello\nworld\n\nNext block");
        assert_eq!(tidy_tesseract_text("\n\n\u{c}"), "");
    }

    #[test]
    fn x11_reads_only_8_bit_color_in_32_bit_pixels() {
        assert!(x11_format_supported(24, Some(32), true));
        assert!(x11_format_supported(32, Some(32), true));
        // 10 bits per color: 32-bit pixels, but not B, G, R bytes.
        assert!(!x11_format_supported(30, Some(32), true));
        assert!(!x11_format_supported(24, Some(24), true));
        assert!(!x11_format_supported(24, Some(32), false));
        assert!(!x11_format_supported(16, Some(16), true));
    }

    #[test]
    fn monitors_are_cut_to_the_x11_screen() {
        let r = |left, top, right, bottom| Rect { left, top, right, bottom };
        assert_eq!(clamp_to_root(r(0, 0, 1920, 1080), 3840, 1080), Some(r(0, 0, 1920, 1080)));
        // Reaching past the screen (a monitor the root window doesn't cover all of).
        assert_eq!(clamp_to_root(r(1920, -10, 4000, 1100), 3840, 1080), Some(r(1920, 0, 3840, 1080)));
        assert_eq!(clamp_to_root(r(4000, 0, 5000, 1080), 3840, 1080), None);
    }

    #[test]
    fn wayland_monitors_of_mixed_scaling_share_one_logical_space() {
        // GTK: a 1920x1080 monitor at scale 1 and, right of it, a 2560x1440 logical one at scale 2.
        // Tauri reports the second one's position and size times 2.
        let first = monitor_rect((0, 0), (1920, 1080), 1.0, true);
        let second = monitor_rect((3840, 0), (5120, 2880), 2.0, true);
        assert_eq!(first, Rect { left: 0, top: 0, right: 1920, bottom: 1080 });
        assert_eq!(second, Rect { left: 1920, top: 0, right: 4480, bottom: 1440 });
        // Fractional scaling (125%) rounds to whole logical pixels.
        assert_eq!(monitor_rect((2400, 0), (3200, 1800), 1.25, true), Rect { left: 1920, top: 0, right: 4480, bottom: 1440 });
        // X11 keeps Tauri's pixels as they are.
        assert_eq!(monitor_rect((3840, 0), (5120, 2880), 2.0, false), Rect { left: 3840, top: 0, right: 8960, bottom: 2880 });
        // A monitor reported without a size keeps its place (GTK numbers monitors in this order).
        assert_eq!(monitor_rect((0, 0), (0, 0), 1.0, true), Rect { left: 0, top: 0, right: 1, bottom: 1 });
        assert_eq!(monitor_rect((0, 0), (10, 10), f64::NAN, true), Rect { left: 0, top: 0, right: 10, bottom: 10 });
    }

    #[test]
    fn a_mixed_scaling_desktop_is_cut_without_overlap() {
        // The two monitors above; the portal's picture is the logical desktop at scale 2.
        let rects = [monitor_rect((0, 0), (1920, 1080), 1.0, true), monitor_rect((3840, 0), (5120, 2880), 2.0, true)];
        let (w, h) = (4480 * 2, 1440 * 2);
        let mut bgra = vec![0u8; (w * h * 4) as usize];
        // Mark where the second monitor starts.
        for y in 0..h {
            bgra[((y * w + 3840) * 4) as usize] = 255;
        }
        let frames = split_desktop(&Frame { width: w, height: h, bgra }, &rects);
        assert_eq!((frames[0].width, frames[0].height), (3840, 2160));
        assert_eq!((frames[1].width, frames[1].height), (5120, 2880));
        assert_eq!(frames[0].bgra[(3839 * 4) as usize], 0, "the first monitor ends before the second starts");
        assert_eq!(frames[1].bgra[0], 255);
    }

    #[test]
    fn every_piece_of_the_desktop_is_at_least_one_pixel() {
        let desktop = Frame { width: 100, height: 50, bgra: vec![7; 100 * 50 * 4] };
        let r = |left, top, right, bottom| Rect { left, top, right, bottom };
        // A monitor past the picture's edge and a 1x1 one still get a pixel each.
        let frames = split_desktop(&desktop, &[r(0, 0, 100, 50), r(100, 0, 101, 1), r(-5, -5, -4, -4)]);
        for f in &frames {
            assert!(f.width >= 1 && f.height >= 1, "{}x{}", f.width, f.height);
            assert_eq!(f.bgra.len(), (f.width * f.height * 4) as usize);
        }
        // An empty picture gives one black pixel per monitor rather than nothing.
        let frames = split_desktop(&Frame { width: 0, height: 0, bgra: vec![] }, &[r(0, 0, 10, 10)]);
        assert_eq!((frames[0].width, frames[0].height), (1, 1));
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
        let rt = tokio::runtime::Runtime::new().unwrap();
        let text = rt.block_on(async {
            let languages = prepare_ocr().await.unwrap();
            let slot = std::sync::Arc::new(tokio::sync::Mutex::new(())).try_lock_owned().unwrap();
            recognize(Frame { width, height, bgra }, languages, slot).await.unwrap()
        });
        println!("recognized text:\n{text}");
        // "NEXQ" can read as "NEXO" with a language model other than English.
        assert!(text.contains("OCR TEST"), "{text}");
    }
}
