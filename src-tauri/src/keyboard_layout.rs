//! What the active keyboard layout prints on the keys a shortcut can use.
//!
//! A shortcut is held by the key's place on the keyboard (the global-shortcut plugin registers a
//! virtual key code, the webview matches `KeyboardEvent.code`), and NexQ spells that place the way a
//! US keyboard prints it: "A", "/". On a French keyboard the key in the place of A prints Q, and the
//! one in the place of / prints =. Settings and the hints show the key as the person's keyboard
//! prints it, from this map.
//!
//! macOS only for now: elsewhere the map is empty and the keys read as on a US keyboard.

use std::collections::HashMap;

/// Each key by its US spelling, with the macOS virtual key code of its place (kVK_ANSI_*).
/// Digits are left out: every layout marks those keys with their digit.
#[cfg(target_os = "macos")]
const KEYS: &[(&str, u16)] = &[
    ("A", 0x00),
    ("S", 0x01),
    ("D", 0x02),
    ("F", 0x03),
    ("H", 0x04),
    ("G", 0x05),
    ("Z", 0x06),
    ("X", 0x07),
    ("C", 0x08),
    ("V", 0x09),
    ("B", 0x0B),
    ("Q", 0x0C),
    ("W", 0x0D),
    ("E", 0x0E),
    ("R", 0x0F),
    ("Y", 0x10),
    ("T", 0x11),
    ("=", 0x18),
    ("-", 0x1B),
    ("]", 0x1E),
    ("O", 0x1F),
    ("U", 0x20),
    ("[", 0x21),
    ("I", 0x22),
    ("P", 0x23),
    ("L", 0x25),
    ("J", 0x26),
    ("'", 0x27),
    ("K", 0x28),
    (";", 0x29),
    ("\\", 0x2A),
    (",", 0x2B),
    ("/", 0x2C),
    ("N", 0x2D),
    ("M", 0x2E),
    (".", 0x2F),
    ("`", 0x32),
];

#[cfg(target_os = "macos")]
mod mac {
    use std::ffi::c_void;

    use core_foundation::base::{CFRelease, CFTypeRef, TCFType};
    use core_foundation::data::{CFData, CFDataRef};
    use core_foundation::string::CFStringRef;

    #[link(name = "Carbon", kind = "framework")]
    extern "C" {
        fn TISCopyCurrentKeyboardLayoutInputSource() -> *mut c_void;
        fn TISCopyCurrentASCIICapableKeyboardLayoutInputSource() -> *mut c_void;
        fn TISGetInputSourceProperty(source: *mut c_void, key: CFStringRef) -> *const c_void;
        static kTISPropertyUnicodeKeyLayoutData: CFStringRef;
        fn LMGetKbdType() -> u8;
        fn UCKeyTranslate(
            layout: *const u8,
            virtual_key_code: u16,
            key_action: u16,
            modifier_key_state: u32,
            keyboard_type: u32,
            key_translate_options: u32,
            dead_key_state: *mut u32,
            max_string_length: usize,
            actual_string_length: *mut usize,
            unicode_string: *mut u16,
        ) -> i32;
    }

    #[allow(non_upper_case_globals)]
    extern "C" {
        static _dispatch_main_q: c_void;
        fn dispatch_sync_f(queue: *const c_void, context: *mut c_void, work: extern "C" fn(*mut c_void));
        fn pthread_main_np() -> i32;
    }

    const K_UC_KEY_ACTION_DISPLAY: u16 = 3;
    const K_UC_KEY_TRANSLATE_NO_DEAD_KEYS_MASK: u32 = 1;
    /// cmdKey >> 8: the Command key held, as UCKeyTranslate takes modifiers.
    const COMMAND_HELD: u32 = 1;
    /// kVK_ANSI_V: where V is on a US keyboard.
    const ANSI_V: u16 = 0x09;

    /// Runs `f` on the main thread and waits for it (macOS asks for the layout there). From a
    /// thread the main thread never waits on, such as a blocking worker.
    pub fn on_main<F: FnOnce() -> T + Send, T: Send>(f: F) -> T {
        // SAFETY: pthread_main_np only reads the current thread.
        if unsafe { pthread_main_np() } != 0 {
            return f();
        }
        struct Job<F, T> {
            f: Option<F>,
            out: Option<T>,
        }
        extern "C" fn run<F: FnOnce() -> T, T>(context: *mut c_void) {
            // SAFETY: `context` is the Job below, alive until dispatch_sync_f returns.
            let job = unsafe { &mut *(context as *mut Job<F, T>) };
            if let Some(f) = job.f.take() {
                job.out = Some(f());
            }
        }
        let mut job: Job<F, T> = Job { f: Some(f), out: None };
        // SAFETY: dispatch_sync_f returns only once `run` has finished with `job`.
        unsafe { dispatch_sync_f(&_dispatch_main_q, &mut job as *mut Job<F, T> as *mut c_void, run::<F, T>) };
        job.out.expect("the main queue ran the job")
    }

    /// The layout data of the current layout, or of the last Latin one when the current input
    /// source has none (an input method such as Pinyin: its keys are then those of that layout).
    fn layout_data() -> Option<CFData> {
        // SAFETY: the TIS functions return a +1 reference (released here) or null; the property
        // is owned by the source, so it is retained (get rule) before the source goes.
        unsafe {
            for copy in [TISCopyCurrentKeyboardLayoutInputSource, TISCopyCurrentASCIICapableKeyboardLayoutInputSource] {
                let source = copy();
                if source.is_null() {
                    continue;
                }
                let data = TISGetInputSourceProperty(source, kTISPropertyUnicodeKeyLayoutData) as CFDataRef;
                let held = (!data.is_null()).then(|| CFData::wrap_under_get_rule(data));
                CFRelease(source as CFTypeRef);
                if held.is_some() {
                    return held;
                }
            }
        }
        None
    }

    /// What the key at `code` types with `modifiers` held (UCKeyTranslate's form), or None.
    fn typed(layout: &CFData, code: u16, modifiers: u32) -> Option<String> {
        let mut dead = 0u32;
        let mut len = 0usize;
        let mut chars = [0u16; 4];
        // SAFETY: `layout` is a UCKeyboardLayout kept alive by the CFData; the buffers are ours.
        let status = unsafe {
            UCKeyTranslate(
                layout.bytes().as_ptr(),
                code,
                K_UC_KEY_ACTION_DISPLAY,
                modifiers,
                u32::from(LMGetKbdType()),
                K_UC_KEY_TRANSLATE_NO_DEAD_KEYS_MASK,
                &mut dead,
                chars.len(),
                &mut len,
                chars.as_mut_ptr(),
            )
        };
        if status != 0 || len == 0 {
            return None;
        }
        String::from_utf16(&chars[..len.min(chars.len())]).ok()
    }

    /// What the key at `code` prints on its cap (what it types with no modifier), or None.
    fn printed(layout: &CFData, code: u16) -> Option<String> {
        let text = typed(layout, code, 0)?;
        let mut it = text.chars();
        let c = it.next()?;
        if it.next().is_some() || c.is_control() || c.is_whitespace() {
            return None;
        }
        Some(c.to_uppercase().collect())
    }

    /// The key that pastes with Command on this layout: the one that types "v" while Command is
    /// held (a "Dvorak - QWERTY ⌘" layout turns to QWERTY then), else where V is on a US keyboard.
    /// On the main thread.
    pub fn paste_key() -> u16 {
        let Some(layout) = layout_data() else { return ANSI_V };
        let types_v = |code: u16| typed(&layout, code, COMMAND_HELD).is_some_and(|t| t.eq_ignore_ascii_case("v"));
        if types_v(ANSI_V) {
            return ANSI_V;
        }
        (0..128).find(|code| types_v(*code)).unwrap_or(ANSI_V)
    }

    /// Each key's US spelling with what this layout prints on it (only those that differ).
    pub fn read() -> super::HashMap<String, String> {
        let Some(layout) = layout_data() else { return Default::default() };
        super::KEYS
            .iter()
            .filter_map(|(us, code)| printed(&layout, *code).filter(|p| p != us).map(|p| (us.to_string(), p)))
            .collect()
    }
}

/// The virtual key code that pastes with Command on the active layout (V on a US keyboard).
/// Waits for the main thread: call it from a blocking worker, never from the main thread's queue.
#[cfg(target_os = "macos")]
pub fn paste_key_code() -> u16 {
    mac::on_main(mac::paste_key)
}

/// The keys the active layout prints differently from a US keyboard: `{ "A": "Q", "/": "=" }`.
/// Read on the main thread (macOS asks for it there).
#[tauri::command]
pub async fn keyboard_layout_keys(app: tauri::AppHandle) -> HashMap<String, String> {
    #[cfg(target_os = "macos")]
    {
        let (tx, rx) = tokio::sync::oneshot::channel();
        if app.run_on_main_thread(move || drop(tx.send(mac::read()))).is_err() {
            return HashMap::new();
        }
        rx.await.unwrap_or_default()
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = app;
        HashMap::new()
    }
}
