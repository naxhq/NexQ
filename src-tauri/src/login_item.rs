//! "Start on Login": NexQ starts when the user signs in to Windows, hidden in the tray.
//!
//! The entry is one value in the current user's `Run` key (`HKCU`, so no admin rights and no
//! other user is touched). Its command line is the quoted path of this exe plus
//! [`AUTOSTART_ARG`]; a launch with that flag shows no window (the tray icon and the meeting
//! detection run as usual) and never starts a meeting.
//!
//! The entry is rewritten at every start from the saved setting, so a moved or updated exe never
//! leaves a stale path. The value name is the product name (what the uninstaller deletes) for the
//! real app; a build with another identifier (a test build) uses a name of its own, so it can
//! never replace or remove the real app's entry.
//!
//! The registry sits behind [`RunEntries`]: the decisions are tested against an in-memory
//! fake, never against the real `Run` key.

use std::ffi::OsStr;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};

/// The command line flag of a launch made by the login item.
pub const AUTOSTART_ARG: &str = "--autostart";

/// The `Run` key of the current user.
#[cfg(windows)]
pub const RUN_SUBKEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";

/// The key of the saved settings that holds the switch (Settings > General).
const SETTING_KEY: &str = "startOnLogin";
const STORE_FILE: &str = "config.json";

/// Whether this process was started by the login item (argv holds [`AUTOSTART_ARG`]).
pub fn is_autostart_launch<I, S>(args: I) -> bool
where
    I: IntoIterator<Item = S>,
    S: AsRef<OsStr>,
{
    args.into_iter().skip(1).any(|a| a.as_ref() == OsStr::new(AUTOSTART_ARG))
}

static LAUNCHED_HIDDEN: AtomicBool = AtomicBool::new(false);

/// Remember how this process was started (called once, from `run`).
pub fn note_launch<I, S>(args: I)
where
    I: IntoIterator<Item = S>,
    S: AsRef<OsStr>,
{
    LAUNCHED_HIDDEN.store(is_autostart_launch(args), Ordering::SeqCst);
}

/// True when this run was started by the login item: no window opens by itself.
pub fn is_launched_hidden() -> bool {
    LAUNCHED_HIDDEN.load(Ordering::SeqCst)
}

/// The page asks at start whether it may show the launcher.
#[tauri::command]
pub fn launched_hidden() -> bool {
    is_launched_hidden()
}

/// The name of the `Run` value. The real app uses the product name, which is also the value the
/// installer's uninstaller deletes; another identifier gets a name of its own.
pub fn entry_name(product_name: &str, identifier: &str) -> String {
    if identifier == crate::app_paths::DEFAULT_IDENTIFIER {
        product_name.to_string()
    } else {
        format!("{product_name} ({identifier})")
    }
}

/// The command the `Run` value holds: the exe path in quotes, then the flag.
pub fn entry_value(exe: &Path) -> String {
    let path = exe.to_string_lossy();
    let path = path.strip_prefix(r"\\?\").unwrap_or(&path);
    format!("\"{path}\" {AUTOSTART_ARG}")
}

/// What [`apply`] did.
#[derive(Debug, PartialEq, Eq, Clone, Copy)]
pub enum Applied {
    /// The entry was written (new, or a different command).
    Written,
    /// The entry was removed.
    Removed,
    /// Already as wanted.
    Unchanged,
}

/// Named string values of a `Run`-like key.
pub trait RunEntries {
    fn read(&self, name: &str) -> Result<Option<String>, String>;
    fn write(&mut self, name: &str, value: &str) -> Result<(), String>;
    /// Removing a value that is not there is not an error.
    fn remove(&mut self, name: &str) -> Result<(), String>;
}

/// Makes the entry match the setting: on writes the command for `exe` (only when it differs), off
/// removes it (only when it is there).
pub fn apply<K: RunEntries>(key: &mut K, name: &str, exe: &Path, enabled: bool) -> Result<Applied, String> {
    let current = key.read(name)?;
    if enabled {
        let wanted = entry_value(exe);
        if current.as_deref().is_some_and(|c| c.eq_ignore_ascii_case(&wanted)) {
            return Ok(Applied::Unchanged);
        }
        key.write(name, &wanted)?;
        Ok(Applied::Written)
    } else if current.is_some() {
        key.remove(name)?;
        Ok(Applied::Removed)
    } else {
        Ok(Applied::Unchanged)
    }
}

/// The value name and exe of this run.
fn this_run(app: &tauri::AppHandle) -> Result<(String, std::path::PathBuf), String> {
    let product = app.config().product_name.clone().unwrap_or_else(|| "NexQ".to_string());
    let exe = std::env::current_exe().map_err(|e| format!("cannot find NexQ's own file: {e}"))?;
    Ok((entry_name(&product, &app.config().identifier), exe))
}

/// A development build (`tauri dev`) must not put its debug exe in the real app's login item.
fn skipped_in_dev_build() -> bool {
    cfg!(debug_assertions)
}

#[cfg(windows)]
fn apply_to_registry(name: &str, exe: &Path, enabled: bool) -> Result<Applied, String> {
    let mut key = windows_run::UserRunKey::new(RUN_SUBKEY);
    apply(&mut key, name, exe, enabled)
}

#[cfg(not(windows))]
fn apply_to_registry(_name: &str, _exe: &Path, _enabled: bool) -> Result<Applied, String> {
    // Windows only for now: the setting is saved and shown, nothing else registers a login item.
    Ok(Applied::Unchanged)
}

/// The switch was changed in Settings > General.
#[tauri::command]
pub fn set_login_item(app: tauri::AppHandle, enabled: bool) -> Result<(), crate::user_error::UserError> {
    if skipped_in_dev_build() {
        log::info!("Start on Login: a development build leaves the login item alone");
        return Ok(());
    }
    let (name, exe) = this_run(&app)?;
    let done = apply_to_registry(&name, &exe, enabled)?;
    log::info!("Start on Login set to {enabled}: {done:?}");
    Ok(())
}

/// At start: the login item follows the saved setting (a moved exe gets its new path).
pub fn sync_at_startup(app: &tauri::AppHandle) {
    use tauri_plugin_store::StoreExt;
    if skipped_in_dev_build() {
        return;
    }
    let enabled = app
        .store(STORE_FILE)
        .ok()
        .and_then(|store| store.get(SETTING_KEY))
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    match this_run(app).and_then(|(name, exe)| apply_to_registry(&name, &exe, enabled)) {
        Ok(done) => log::info!("Start on Login is {enabled} ({done:?})"),
        Err(e) => log::warn!("Start on Login could not be applied: {e}"),
    }
}

#[cfg(windows)]
mod windows_run {
    use super::RunEntries;
    use windows::core::HSTRING;
    use windows::Win32::Foundation::{ERROR_FILE_NOT_FOUND, ERROR_SUCCESS, WIN32_ERROR};
    use windows::Win32::System::Registry::{
        RegCloseKey, RegCreateKeyExW, RegDeleteValueW, RegQueryValueExW, RegSetValueExW, HKEY,
        HKEY_CURRENT_USER, KEY_ALL_ACCESS, REG_OPTION_NON_VOLATILE, REG_SZ, REG_VALUE_TYPE,
    };

    /// Values of one key under `HKEY_CURRENT_USER`.
    pub struct UserRunKey {
        subkey: String,
    }

    impl UserRunKey {
        pub fn new(subkey: &str) -> Self {
            Self { subkey: subkey.to_string() }
        }

        /// Deletes the (empty) key itself: for the test key only.
        #[cfg(test)]
        pub fn delete_key(&self) {
            unsafe {
                let _ = windows::Win32::System::Registry::RegDeleteKeyW(HKEY_CURRENT_USER, &HSTRING::from(self.subkey.as_str()));
            }
        }

        fn open(&self) -> Result<HKEY, String> {
            let mut key = HKEY::default();
            let status = unsafe {
                RegCreateKeyExW(
                    HKEY_CURRENT_USER,
                    &HSTRING::from(self.subkey.as_str()),
                    None,
                    None,
                    REG_OPTION_NON_VOLATILE,
                    KEY_ALL_ACCESS,
                    None,
                    &mut key,
                    None,
                )
            };
            check(status, "open the Run key")?;
            Ok(key)
        }
    }

    fn check(status: WIN32_ERROR, what: &str) -> Result<(), String> {
        if status == ERROR_SUCCESS {
            Ok(())
        } else {
            Err(format!("cannot {what} (Windows error {})", status.0))
        }
    }

    impl RunEntries for UserRunKey {
        fn read(&self, name: &str) -> Result<Option<String>, String> {
            let key = self.open()?;
            let name = HSTRING::from(name);
            let mut kind = REG_VALUE_TYPE(0);
            let mut bytes = 0u32;
            let probe = unsafe { RegQueryValueExW(key, &name, None, Some(&mut kind), None, Some(&mut bytes)) };
            let result = if probe == ERROR_FILE_NOT_FOUND {
                Ok(None)
            } else if let Err(e) = check(probe, "read the login item") {
                Err(e)
            } else if kind != REG_SZ {
                // Not a plain string (someone else's value): treat as different, it gets replaced.
                Ok(Some(String::new()))
            } else {
                let mut buf = vec![0u8; bytes as usize];
                let status = unsafe { RegQueryValueExW(key, &name, None, None, Some(buf.as_mut_ptr()), Some(&mut bytes)) };
                check(status, "read the login item").map(|_| {
                    let units: Vec<u16> =
                        buf[..bytes as usize].as_chunks::<2>().0.iter().map(|c| u16::from_le_bytes([c[0], c[1]])).collect();
                    Some(String::from_utf16_lossy(&units).trim_end_matches('\0').to_string())
                })
            };
            unsafe {
                let _ = RegCloseKey(key);
            }
            result
        }

        fn write(&mut self, name: &str, value: &str) -> Result<(), String> {
            let key = self.open()?;
            let mut data: Vec<u8> = value.encode_utf16().chain(std::iter::once(0)).flat_map(|u| u.to_le_bytes()).collect();
            data.shrink_to_fit();
            let status = unsafe { RegSetValueExW(key, &HSTRING::from(name), None, REG_SZ, Some(&data)) };
            unsafe {
                let _ = RegCloseKey(key);
            }
            check(status, "write the login item")
        }

        fn remove(&mut self, name: &str) -> Result<(), String> {
            let key = self.open()?;
            let status = unsafe { RegDeleteValueW(key, &HSTRING::from(name)) };
            unsafe {
                let _ = RegCloseKey(key);
            }
            if status == ERROR_FILE_NOT_FOUND {
                return Ok(());
            }
            check(status, "remove the login item")
        }
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        /// A private key (never the real `Run` key), removed at the end.
        #[test]
        fn the_registry_key_round_trips_in_a_private_test_key() {
            let subkey = format!(r"Software\NexQ\login-item-test-{}", std::process::id());
            let mut key = UserRunKey::new(&subkey);
            assert_eq!(key.read("NexQ").unwrap(), None);
            key.write("NexQ", r#""C:\Apps\NexQ\nexq.exe" --autostart"#).unwrap();
            assert_eq!(key.read("NexQ").unwrap().as_deref(), Some(r#""C:\Apps\NexQ\nexq.exe" --autostart"#));
            key.write("NexQ", r#""D:\Moved\nexq.exe" --autostart"#).unwrap();
            assert_eq!(key.read("NexQ").unwrap().as_deref(), Some(r#""D:\Moved\nexq.exe" --autostart"#));
            key.remove("NexQ").unwrap();
            key.remove("NexQ").unwrap();
            assert_eq!(key.read("NexQ").unwrap(), None);
            key.delete_key();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::BTreeMap;

    #[derive(Default)]
    struct Fake {
        values: BTreeMap<String, String>,
        writes: usize,
        removes: usize,
    }

    impl RunEntries for Fake {
        fn read(&self, name: &str) -> Result<Option<String>, String> {
            Ok(self.values.get(name).cloned())
        }
        fn write(&mut self, name: &str, value: &str) -> Result<(), String> {
            self.writes += 1;
            self.values.insert(name.to_string(), value.to_string());
            Ok(())
        }
        fn remove(&mut self, name: &str) -> Result<(), String> {
            self.removes += 1;
            self.values.remove(name);
            Ok(())
        }
    }

    const EXE: &str = r"C:\Users\Me\AppData\Local\NexQ\nexq.exe";

    #[test]
    fn the_entry_is_the_quoted_exe_then_the_flag() {
        assert_eq!(
            entry_value(Path::new(EXE)),
            r#""C:\Users\Me\AppData\Local\NexQ\nexq.exe" --autostart"#
        );
        // A path with spaces stays one argument.
        assert_eq!(
            entry_value(Path::new(r"C:\Program Files\NexQ\nexq.exe")),
            r#""C:\Program Files\NexQ\nexq.exe" --autostart"#
        );
        // The extended-length prefix is not written.
        assert_eq!(entry_value(Path::new(r"\\?\C:\NexQ\nexq.exe")), r#""C:\NexQ\nexq.exe" --autostart"#);
    }

    #[test]
    fn the_real_app_uses_the_product_name_the_uninstaller_deletes() {
        assert_eq!(entry_name("NexQ", "com.nexq.app"), "NexQ");
        let nsis = include_str!("../nsis/installer.nsi");
        assert!(
            nsis.contains(r#"DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "${PRODUCTNAME}""#),
            "the uninstaller must delete the value named like the product"
        );
        let conf = include_str!("../tauri.conf.json");
        assert!(conf.contains(r#""productName": "NexQ""#));
    }

    #[test]
    fn another_identifier_never_shares_the_real_apps_entry() {
        let test_build = entry_name("NexQ", "com.nexq.r3ctest");
        assert_ne!(test_build, entry_name("NexQ", "com.nexq.app"));
        assert!(test_build.contains("com.nexq.r3ctest"));
    }

    #[test]
    fn a_launch_with_the_flag_is_hidden() {
        assert!(is_autostart_launch(["nexq.exe", "--autostart"]));
        assert!(is_autostart_launch([r"C:\NexQ\nexq.exe", "--other", "--autostart"]));
        assert!(is_autostart_launch(vec![std::ffi::OsString::from("nexq.exe"), std::ffi::OsString::from(AUTOSTART_ARG)]));
    }

    #[test]
    fn a_normal_launch_is_not_hidden() {
        assert!(!is_autostart_launch(["nexq.exe"]));
        assert!(!is_autostart_launch(Vec::<String>::new()));
        assert!(!is_autostart_launch(["nexq.exe", "--autostart-later"]));
        assert!(!is_autostart_launch(["nexq.exe", "autostart"]));
        // The program name itself is not an argument.
        assert!(!is_autostart_launch(["--autostart"]));
    }

    #[test]
    fn turning_it_on_writes_the_command() {
        let mut key = Fake::default();
        assert_eq!(apply(&mut key, "NexQ", Path::new(EXE), true), Ok(Applied::Written));
        assert_eq!(key.values["NexQ"], entry_value(Path::new(EXE)));
    }

    #[test]
    fn turning_it_on_again_leaves_a_correct_entry_alone() {
        let mut key = Fake::default();
        apply(&mut key, "NexQ", Path::new(EXE), true).unwrap();
        assert_eq!(apply(&mut key, "NexQ", Path::new(EXE), true), Ok(Applied::Unchanged));
        assert_eq!(key.writes, 1);
    }

    #[test]
    fn a_moved_exe_gets_its_new_path() {
        let mut key = Fake::default();
        key.values.insert("NexQ".into(), r#""C:\Old\nexq.exe" --autostart"#.into());
        assert_eq!(apply(&mut key, "NexQ", Path::new(EXE), true), Ok(Applied::Written));
        assert_eq!(key.values["NexQ"], entry_value(Path::new(EXE)));
    }

    #[test]
    fn an_entry_without_the_flag_is_replaced() {
        let mut key = Fake::default();
        key.values.insert("NexQ".into(), format!("\"{EXE}\""));
        assert_eq!(apply(&mut key, "NexQ", Path::new(EXE), true), Ok(Applied::Written));
        assert!(key.values["NexQ"].ends_with(AUTOSTART_ARG));
    }

    #[test]
    fn turning_it_off_removes_only_its_own_value() {
        let mut key = Fake::default();
        key.values.insert("NexQ".into(), entry_value(Path::new(EXE)));
        key.values.insert("Other".into(), "other.exe".into());
        assert_eq!(apply(&mut key, "NexQ", Path::new(EXE), false), Ok(Applied::Removed));
        assert!(!key.values.contains_key("NexQ"));
        assert_eq!(key.values["Other"], "other.exe");
    }

    #[test]
    fn turning_it_off_with_nothing_there_does_nothing() {
        let mut key = Fake::default();
        assert_eq!(apply(&mut key, "NexQ", Path::new(EXE), false), Ok(Applied::Unchanged));
        assert_eq!(key.removes, 0);
    }

    #[test]
    fn a_registry_error_is_reported() {
        struct Broken;
        impl RunEntries for Broken {
            fn read(&self, _: &str) -> Result<Option<String>, String> {
                Err("access denied".into())
            }
            fn write(&mut self, _: &str, _: &str) -> Result<(), String> {
                Err("access denied".into())
            }
            fn remove(&mut self, _: &str) -> Result<(), String> {
                Err("access denied".into())
            }
        }
        assert_eq!(apply(&mut Broken, "NexQ", Path::new(EXE), true), Err("access denied".to_string()));
    }
}
