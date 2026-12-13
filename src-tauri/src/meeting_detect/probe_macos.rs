//! macOS: which apps are recording from a microphone (Core Audio process
//! objects, macOS 14 or later), and the titles of their windows.
//!
//! Core Audio lists every process that uses audio and says whether each one
//! is taking input right now (`kAudioProcessPropertyIsRunningInput`), the
//! equivalent of an active capture session on Windows. Reading it needs no
//! permission. The process doing the recording is often a helper (Chrome's
//! audio service, Safari's WebKit GPU process), so each one is mapped to the
//! app responsible for it, named after its outermost `.app` bundle: "Google
//! Chrome", "zoom.us", lowercased like the executable names of the rules.
//!
//! Window titles need a permission: the Accessibility API (when NexQ is
//! trusted there) reads them for call apps and browsers; otherwise the window
//! list has them when Screen Recording is allowed. Without either, desktop
//! call apps are still recognized, untitled, and calls in a browser are not.

use std::collections::HashMap;
use std::ffi::c_void;
use std::mem::size_of;
use std::ptr;

use core_foundation::array::{CFArray, CFArrayRef};
use core_foundation::base::{CFType, CFTypeRef, TCFType};
use core_foundation::dictionary::{CFDictionary, CFDictionaryRef};
use core_foundation::number::CFNumber;
use core_foundation::string::{CFString, CFStringRef};
use coreaudio_sys::{
    kAudioObjectPropertyElementMain, kAudioObjectPropertyScopeGlobal, kAudioObjectSystemObject,
    AudioObjectGetPropertyData, AudioObjectGetPropertyDataSize, AudioObjectHasProperty, AudioObjectID,
    AudioObjectPropertyAddress,
};

use super::rules::WindowInfo;

const fn fourcc(code: &[u8; 4]) -> u32 {
    u32::from_be_bytes(*code)
}

/// `kAudioHardwarePropertyProcessObjectList` (macOS 14).
const PROCESS_OBJECT_LIST: u32 = fourcc(b"prs#");
/// `kAudioProcessPropertyPID`.
const PROCESS_PID: u32 = fourcc(b"ppid");
/// `kAudioProcessPropertyIsRunningInput`.
const PROCESS_IS_RUNNING_INPUT: u32 = fourcc(b"piri");

fn address(selector: u32) -> AudioObjectPropertyAddress {
    AudioObjectPropertyAddress {
        mSelector: selector,
        mScope: kAudioObjectPropertyScopeGlobal,
        mElement: kAudioObjectPropertyElementMain,
    }
}

/// Whether this macOS lists audio processes (macOS 14 Sonoma or later).
pub fn available() -> bool {
    // SAFETY: a plain query on the system object.
    unsafe { AudioObjectHasProperty(kAudioObjectSystemObject, &address(PROCESS_OBJECT_LIST)) != 0 }
}

fn process_objects() -> Vec<AudioObjectID> {
    let address = address(PROCESS_OBJECT_LIST);
    let mut size = 0u32;
    // SAFETY: size query, then a buffer of that size.
    unsafe {
        if AudioObjectGetPropertyDataSize(kAudioObjectSystemObject, &address, 0, ptr::null(), &mut size) != 0 {
            return Vec::new();
        }
        let mut objects = vec![0 as AudioObjectID; size as usize / size_of::<AudioObjectID>()];
        if objects.is_empty() {
            return objects;
        }
        if AudioObjectGetPropertyData(
            kAudioObjectSystemObject,
            &address,
            0,
            ptr::null(),
            &mut size,
            objects.as_mut_ptr().cast(),
        ) != 0
        {
            return Vec::new();
        }
        objects.truncate(size as usize / size_of::<AudioObjectID>());
        objects
    }
}

fn u32_property(object: AudioObjectID, selector: u32) -> Option<u32> {
    let mut value = 0u32;
    let mut size = size_of::<u32>() as u32;
    // SAFETY: a 4-byte property into a 4-byte buffer.
    let status = unsafe {
        AudioObjectGetPropertyData(object, &address(selector), 0, ptr::null(), &mut size, (&mut value as *mut u32).cast())
    };
    (status == 0 && size as usize == size_of::<u32>()).then_some(value)
}

/// Lowercase app names ("zoom.us", "google chrome") of processes taking
/// microphone input now, excluding NexQ itself.
pub fn capturing_processes() -> Vec<String> {
    let own_pid = std::process::id() as i32;
    let mut names: Vec<String> = Vec::new();
    for object in process_objects() {
        if u32_property(object, PROCESS_IS_RUNNING_INPUT) != Some(1) {
            continue;
        }
        let Some(pid) = u32_property(object, PROCESS_PID).map(|p| p as i32) else { continue };
        if pid <= 0 || pid == own_pid {
            continue;
        }
        let app = responsible_pid(pid);
        if app == own_pid {
            continue;
        }
        if let Some(name) = app_name(app).or_else(|| app_name(pid)) {
            if !names.contains(&name) {
                names.push(name);
            }
        }
    }
    names
}

/// The process responsible for `pid` (its app, for a helper or XPC service),
/// or `pid` itself when macOS doesn't say.
fn responsible_pid(pid: i32) -> i32 {
    type Responsible = unsafe extern "C" fn(i32) -> i32;
    static FUNCTION: std::sync::OnceLock<Option<Responsible>> = std::sync::OnceLock::new();
    let function = FUNCTION.get_or_init(|| {
        // SAFETY: dlsym on the default handle; the symbol, when present, has this signature.
        let symbol = unsafe { libc::dlsym(libc::RTLD_DEFAULT, c"responsibility_get_pid_responsible_for_pid".as_ptr()) };
        (!symbol.is_null()).then(|| unsafe { std::mem::transmute::<*mut c_void, Responsible>(symbol) })
    });
    match function {
        // SAFETY: takes and returns a pid.
        Some(f) => match unsafe { f(pid) } {
            p if p > 0 => p,
            _ => pid,
        },
        None => pid,
    }
}

/// The executable path of a process.
fn process_path(pid: i32) -> Option<String> {
    let mut buf = vec![0u8; libc::PROC_PIDPATHINFO_MAXSIZE as usize];
    // SAFETY: the buffer holds PROC_PIDPATHINFO_MAXSIZE bytes, as told.
    let len = unsafe { libc::proc_pidpath(pid, buf.as_mut_ptr().cast(), buf.len() as u32) };
    if len <= 0 {
        return None;
    }
    buf.truncate(len as usize);
    Some(String::from_utf8_lossy(&buf).into_owned())
}

/// An app's name from an executable path: its outermost `.app` bundle
/// ("/Applications/Google Chrome.app/…/Google Chrome Helper.app/…" → "google
/// chrome"), else the file name; lowercase.
pub fn name_from_path(path: &str) -> Option<String> {
    let bundle = path.split('/').find_map(|part| part.strip_suffix(".app")).filter(|n| !n.is_empty());
    let name = bundle.or_else(|| path.rsplit('/').next()).filter(|n| !n.is_empty())?;
    Some(name.to_lowercase())
}

fn app_name(pid: i32) -> Option<String> {
    name_from_path(&process_path(pid)?)
}

// ---- Window titles ----

#[link(name = "CoreGraphics", kind = "framework")]
extern "C" {
    fn CGWindowListCopyWindowInfo(option: u32, relative_to_window: u32) -> CFArrayRef;
    fn CGPreflightScreenCaptureAccess() -> bool;
    static kCGWindowOwnerPID: CFStringRef;
    static kCGWindowName: CFStringRef;
    static kCGWindowLayer: CFStringRef;
}

#[link(name = "ApplicationServices", kind = "framework")]
extern "C" {
    fn AXIsProcessTrusted() -> bool;
    fn AXUIElementCreateApplication(pid: i32) -> CFTypeRef;
    fn AXUIElementCopyAttributeValue(element: CFTypeRef, attribute: CFStringRef, value: *mut CFTypeRef) -> i32;
    fn AXUIElementSetMessagingTimeout(element: CFTypeRef, seconds: f32) -> i32;
    fn AXIsProcessTrustedWithOptions(options: CFDictionaryRef) -> bool;
    static kAXTrustedCheckOptionPrompt: CFStringRef;
}

/// Ask macOS for Accessibility: it shows its prompt (once per launch at most)
/// and lists NexQ in System Settings, where the person allows it.
pub fn request_accessibility() {
    // SAFETY: the options dictionary lives for the call.
    unsafe {
        let key = CFString::wrap_under_get_rule(kAXTrustedCheckOptionPrompt);
        let options = CFDictionary::from_CFType_pairs(&[(key.as_CFType(), core_foundation::boolean::CFBoolean::true_value().as_CFType())]);
        AXIsProcessTrustedWithOptions(options.as_concrete_TypeRef());
    }
}

/// `kCGWindowListOptionOnScreenOnly | kCGWindowListExcludeDesktopElements`.
const ON_SCREEN: u32 = (1 << 0) | (1 << 4);

/// Whether call titles can be read: Accessibility or Screen Recording is allowed.
pub fn titles_readable() -> bool {
    // SAFETY: plain queries; neither asks the user.
    unsafe { AXIsProcessTrusted() || CGPreflightScreenCaptureAccess() }
}

/// On-screen windows of other apps (pid, title). The title is empty unless
/// Screen Recording is allowed.
fn window_list() -> Vec<(i32, String)> {
    // SAFETY: a "Copy" function: the array is owned here.
    let raw = unsafe { CGWindowListCopyWindowInfo(ON_SCREEN, 0) };
    if raw.is_null() {
        return Vec::new();
    }
    let array: CFArray<CFDictionary<CFString, CFType>> = unsafe { CFArray::wrap_under_create_rule(raw) };
    let key = |k: CFStringRef| unsafe { CFString::wrap_under_get_rule(k) };
    let (pid_key, name_key, layer_key) = unsafe { (key(kCGWindowOwnerPID), key(kCGWindowName), key(kCGWindowLayer)) };
    let mut out = Vec::new();
    for dict in array.iter() {
        let number = |k: &CFString| dict.find(k).and_then(|v| v.downcast::<CFNumber>()).and_then(|n| n.to_i64());
        // Layer 0 is normal app windows (menus, the Dock and status items are higher).
        if number(&layer_key) != Some(0) {
            continue;
        }
        let Some(pid) = number(&pid_key) else { continue };
        let title = dict.find(&name_key).and_then(|v| v.downcast::<CFString>()).map(|s| s.to_string()).unwrap_or_default();
        out.push((pid as i32, title));
    }
    out
}

/// Titles of an app's windows through the Accessibility API (when trusted).
fn ax_titles(pid: i32) -> Vec<String> {
    // SAFETY: the element and every copied value are released by their wrappers.
    unsafe {
        let app = AXUIElementCreateApplication(pid);
        if app.is_null() {
            return Vec::new();
        }
        let app = CFType::wrap_under_create_rule(app);
        // An app that doesn't answer must not hold up the check.
        AXUIElementSetMessagingTimeout(app.as_CFTypeRef(), 0.25);
        let mut windows: CFTypeRef = ptr::null();
        let attr = CFString::from_static_string("AXWindows");
        if AXUIElementCopyAttributeValue(app.as_CFTypeRef(), attr.as_concrete_TypeRef(), &mut windows) != 0 || windows.is_null() {
            return Vec::new();
        }
        let windows = CFType::wrap_under_create_rule(windows);
        let Some(windows) = windows.downcast::<CFArray>() else { return Vec::new() };
        let title_attr = CFString::from_static_string("AXTitle");
        windows
            .iter()
            .take(32)
            .filter_map(|window| {
                // Each item is an AXUIElement the array keeps alive.
                let window: CFTypeRef = *window;
                let mut title: CFTypeRef = ptr::null();
                if window.is_null() {
                    return None;
                }
                if AXUIElementCopyAttributeValue(window, title_attr.as_concrete_TypeRef(), &mut title) != 0
                    || title.is_null()
                {
                    return None;
                }
                CFType::wrap_under_create_rule(title).downcast::<CFString>().map(|s| s.to_string())
            })
            .filter(|t| !t.trim().is_empty())
            .collect()
    }
}

/// Windows with a title, of the apps on screen. Titles of call apps and
/// browsers come from the Accessibility API when NexQ is trusted there.
pub fn visible_windows() -> Vec<WindowInfo> {
    let own_pid = std::process::id() as i32;
    // SAFETY: plain query; it doesn't ask the user.
    let trusted = unsafe { AXIsProcessTrusted() };
    let mut names: HashMap<i32, Option<String>> = HashMap::new();
    let mut out: Vec<WindowInfo> = Vec::new();
    let mut asked: Vec<i32> = Vec::new();
    for (pid, title) in window_list() {
        if pid == own_pid {
            continue;
        }
        let Some(exe) = names.entry(pid).or_insert_with(|| app_name(pid)).clone() else { continue };
        if trusted && !asked.contains(&pid) && super::rules::may_hold_call(&exe) {
            asked.push(pid);
            for title in ax_titles(pid) {
                out.push(WindowInfo { exe: exe.clone(), title, class: String::new() });
            }
        }
        if !title.trim().is_empty() && !out.iter().any(|w| w.exe == exe && w.title == title) {
            out.push(WindowInfo { exe, title, class: String::new() });
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_app_is_named_after_its_outermost_bundle() {
        let helper = "/Applications/Google Chrome.app/Contents/Frameworks/Google Chrome Framework.framework/Versions/131.0/Helpers/Google Chrome Helper.app/Contents/MacOS/Google Chrome Helper";
        assert_eq!(name_from_path(helper).as_deref(), Some("google chrome"));
        assert_eq!(name_from_path("/Applications/zoom.us.app/Contents/MacOS/zoom.us").as_deref(), Some("zoom.us"));
        assert_eq!(name_from_path("/usr/sbin/coreaudiod").as_deref(), Some("coreaudiod"));
        assert_eq!(name_from_path("").as_deref(), None);
    }

    /// Live probe of this machine: `cargo test --lib probe_macos::tests::live_probe -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn live_probe() {
        println!("process list available: {}", available());
        println!("titles readable: {}", titles_readable());
        let t = std::time::Instant::now();
        println!("capturing: {:?} ({:?})", capturing_processes(), t.elapsed());
        let t = std::time::Instant::now();
        let windows = visible_windows();
        println!("windows ({:?}):", t.elapsed());
        for w in windows.iter().take(40) {
            println!("{:<22} {}", w.exe, w.title);
        }
    }
}
