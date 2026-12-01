//! Writes an exported meeting into the folder chosen for automatic export. The folder is
//! picked with a native dialog by the backend and kept in the OS credential store (never read
//! from `config.json`, which the webview can write).
//!
//! The name is `<stem>.<ext>`: the stem is made safe for Windows and macOS
//! (no reserved characters or device names, no trailing dots or spaces, a
//! length cap), and a file that already exists is never overwritten: the next
//! free " (2)", " (3)" ... is used.

use std::io::Write;
use std::path::{Path, PathBuf};

/// Extensions an export may have.
pub const EXTENSIONS: &[&str] = &["md", "srt", "vtt", "json"];
/// Largest export accepted, in bytes.
pub const MAX_CONTENT_BYTES: usize = 20 * 1024 * 1024;
/// Longest stem kept, in characters (a full path stays well under 260).
pub const MAX_STEM_CHARS: usize = 120;

/// A file name stem that is valid on Windows and macOS.
pub fn safe_stem(stem: &str) -> String {
    let cleaned: String = stem
        .chars()
        .filter(|c| !matches!(c, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*') && !c.is_control())
        .collect();
    let collapsed = cleaned.split_whitespace().collect::<Vec<_>>().join(" ");
    let capped: String = collapsed.chars().take(MAX_STEM_CHARS).collect();
    let name = capped.trim().trim_end_matches(['.', ' ']).trim_start_matches('.').trim().to_string();
    let name = if name.is_empty() { "meeting".to_string() } else { name };
    // Windows reserves device names even with an extension
    let base = name.split('.').next().unwrap_or("").to_lowercase();
    let reserved = matches!(base.as_str(), "con" | "prn" | "aux" | "nul")
        || ((base.starts_with("com") || base.starts_with("lpt")) && base.chars().count() == 4 && base.chars().last().map_or(false, |c| c.is_ascii_digit() && c != '0'));
    if reserved {
        format!("_{name}")
    } else {
        name
    }
}

/// `<stem>.<ext>` or `<stem> (n).<ext>` for the first `n` >= 2 where `exists` says no.
pub fn numbered_name(stem: &str, ext: &str, exists: &dyn Fn(&str) -> bool) -> String {
    let first = format!("{stem}.{ext}");
    if !exists(&first) {
        return first;
    }
    let mut n = 2;
    loop {
        let name = format!("{stem} ({n}).{ext}");
        if !exists(&name) {
            return name;
        }
        n += 1;
    }
}

/// The extension (lower case, no dot) when it is allowed and the content is not too large.
fn check_input(ext: &str, content: &str) -> Result<String, String> {
    let ext = ext.trim_start_matches('.').to_lowercase();
    if !EXTENSIONS.contains(&ext.as_str()) {
        return Err(format!("Can't export as .{ext}"));
    }
    if content.len() > MAX_CONTENT_BYTES {
        return Err(format!("The export is too large ({} MB at most)", MAX_CONTENT_BYTES / (1024 * 1024)));
    }
    Ok(ext)
}

/// Writes `content` to `folder/<stem>.<ext>` without overwriting anything and
/// returns the path written.
pub fn write_unique(folder: &Path, stem: &str, ext: &str, content: &str) -> Result<PathBuf, String> {
    let ext = check_input(ext, content)?;
    if folder.as_os_str().is_empty() {
        return Err("No export folder is chosen".to_string());
    }
    std::fs::create_dir_all(folder).map_err(|e| format!("Can't use the export folder: {e}"))?;
    let stem = safe_stem(stem);
    // create_new makes the claim atomic: two exports never pick the same name
    for _ in 0..1000 {
        let path = folder.join(numbered_name(&stem, &ext, &|n| folder.join(n).exists()));
        match std::fs::OpenOptions::new().write(true).create_new(true).open(&path) {
            Ok(mut file) => {
                // the stem has no separators, so the file sits directly in the folder; check anyway
                if path.parent() != Some(folder) {
                    drop(file);
                    let _ = std::fs::remove_file(&path);
                    return Err("The export name is not valid".to_string());
                }
                file.write_all(content.as_bytes()).map_err(|e| format!("Couldn't write the export: {e}"))?;
                return Ok(path);
            }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(format!("Couldn't write the export: {e}")),
        }
    }
    Err("Couldn't find a free file name".to_string())
}

/// Credential name the export folder is kept under. It is in the backend-only list of
/// `CredentialManager`, so no IPC command reads, writes or deletes it. The folder is not
/// kept in a file because every file in the app data directories can be written by the
/// webview through the store plugin.
pub const FOLDER_KEY: &str = "export_folder";

/// An older build kept the folder in this file in the app config directory. It is never
/// read; it is deleted when a folder is saved or cleared.
const LEGACY_FOLDER_FILE: &str = "export-folder.json";

/// Where the export folder is kept (the credential store in the app; a fake in tests).
pub trait FolderStore {
    fn get(&self) -> Result<Option<String>, String>;
    fn set(&self, value: &str) -> Result<(), String>;
    fn delete(&self) -> Result<(), String>;
}

/// The OS credential store.
pub struct CredentialFolderStore;

impl FolderStore for CredentialFolderStore {
    fn get(&self) -> Result<Option<String>, String> {
        crate::credentials::CredentialManager::new().get_key(FOLDER_KEY)
    }
    fn set(&self, value: &str) -> Result<(), String> {
        crate::credentials::CredentialManager::new().store_key(FOLDER_KEY, value)
    }
    fn delete(&self) -> Result<(), String> {
        crate::credentials::CredentialManager::new().delete_key(FOLDER_KEY)
    }
}

/// Deletes the file an older build kept the folder in. Best effort.
pub fn remove_legacy_file(dir: &Path) {
    let _ = std::fs::remove_file(dir.join(LEGACY_FOLDER_FILE));
}

/// The saved export folder. Err when none has been chosen.
pub fn load_folder(store: &dyn FolderStore) -> Result<PathBuf, String> {
    let none = || "No export folder is chosen".to_string();
    let stored = store.get()?.ok_or_else(none)?;
    let folder = stored.trim();
    if folder.is_empty() {
        return Err(none());
    }
    Ok(PathBuf::from(folder))
}

/// Saves `folder` (already checked by [`choose_folder`]) in the store.
pub fn save_folder(store: &dyn FolderStore, folder: &Path) -> Result<(), String> {
    store
        .set(&folder.to_string_lossy())
        .map_err(|e| format!("Couldn't save the export folder: {e}"))
}

/// Forgets the export folder. Nothing to forget is fine.
pub fn clear_folder(store: &dyn FolderStore) -> Result<(), String> {
    store.delete().map_err(|e| format!("Couldn't clear the export folder: {e}"))
}

/// True when an older build saved a folder in the `autoExport` setting of `config.json`
/// and no backend folder has been chosen since. That folder is never trusted: the
/// user picks it again.
pub fn legacy_folder_pending(setting: Option<&serde_json::Value>, store: &dyn FolderStore) -> bool {
    if load_folder(store).is_ok() {
        return false;
    }
    setting
        .and_then(|s| s.get("folder"))
        .and_then(|f| f.as_str())
        .map_or(false, |f| !f.trim().is_empty())
}

/// A verbatim prefix on a plain drive path is dropped (`\\?\C:\x` becomes `C:\x`).
/// Verbatim UNC and device paths keep theirs, so they stay recognisable (and refused).
pub fn plain_path(path: &Path) -> PathBuf {
    let text = path.to_string_lossy();
    if let Some(rest) = text.strip_prefix(r"\\?\") {
        let b = rest.as_bytes();
        if b.len() >= 2 && b[0].is_ascii_alphabetic() && b[1] == b':' {
            return PathBuf::from(rest);
        }
    }
    path.to_path_buf()
}

/// Refuses what is not an ordinary local folder path: a relative one, UNC and device
/// paths (`\\server\share`, `\\?\`, `\\.\`), `..` and any component that starts with a
/// dot (`.ssh`, `.config`, ...), where configuration and keys live.
pub fn check_folder_path(path: &Path) -> Result<(), String> {
    let refused = || "That folder can't be used for exports".to_string();
    let text = path.to_string_lossy();
    if text.starts_with(r"\\") || text.starts_with("//") {
        return Err(refused());
    }
    if !path.is_absolute() {
        return Err("The export folder must be a full path".to_string());
    }
    for component in path.components() {
        match component {
            std::path::Component::ParentDir => return Err(refused()),
            std::path::Component::Prefix(p) => {
                if !matches!(p.kind(), std::path::Prefix::Disk(_)) {
                    return Err(refused());
                }
            }
            std::path::Component::Normal(name) => {
                if name.to_string_lossy().starts_with('.') {
                    return Err(refused());
                }
            }
            _ => {}
        }
    }
    Ok(())
}

/// The folder to save for a path the user picked: resolved (symlinks, `..`), and refused
/// when it is not an ordinary local folder or is (inside) one of `protected`.
pub fn choose_folder(picked: &Path, protected: &[PathBuf]) -> Result<PathBuf, String> {
    let refused = || "That folder can't be used for exports".to_string();
    check_folder_path(picked)?;
    let canonical = std::fs::canonicalize(picked).map_err(|e| format!("Can't use that folder: {e}"))?;
    if !canonical.is_dir() {
        return Err(refused());
    }
    let canonical = plain_path(&canonical);
    check_folder_path(&canonical)?;
    if is_protected(&canonical, protected) || is_protected(picked, protected) {
        return Err(refused());
    }
    Ok(canonical)
}

/// A path as a comparable string: no verbatim (`\\?\`) prefix, forward slashes, no trailing
/// slash, lower case on Windows (its file names are case-insensitive).
fn comparable(path: &Path) -> String {
    let text = path.to_string_lossy();
    let text = text.strip_prefix(r"\\?\").unwrap_or(&text).replace('\\', "/");
    let text = text.trim_end_matches('/').to_string();
    if cfg!(windows) {
        text.to_lowercase()
    } else {
        text
    }
}

/// Whether `folder` is, or is inside, one of the `protected` folders.
pub fn is_protected(folder: &Path, protected: &[PathBuf]) -> bool {
    let f = comparable(folder);
    protected.iter().map(|p| comparable(p)).filter(|p| !p.is_empty()).any(|p| f == p || f.starts_with(&format!("{p}/")))
}

/// System locations and NexQ's own data: an export never goes there. `app_dirs`
/// are NexQ's app data / config / local data directories.
pub fn protected_folders(app_dirs: &[PathBuf]) -> Vec<PathBuf> {
    let mut list: Vec<PathBuf> = app_dirs.to_vec();
    for var in ["SystemRoot", "windir", "ProgramFiles", "ProgramFiles(x86)", "ProgramW6432", "ProgramData"] {
        if let Some(v) = std::env::var_os(var) {
            list.push(PathBuf::from(v));
        }
    }
    if !cfg!(windows) {
        for p in ["/etc", "/usr", "/bin", "/sbin", "/lib", "/boot", "/dev", "/proc", "/sys", "/System", "/Library", "/Applications", "/private/etc"] {
            list.push(PathBuf::from(p));
        }
    }
    // the canonical spelling too (symlinks, verbatim prefixes)
    let canon: Vec<PathBuf> = list.iter().filter_map(|p| std::fs::canonicalize(p).ok()).collect();
    list.extend(canon);
    list
}

/// Writes an export into the configured folder and nowhere else: refuses an
/// extension outside [`EXTENSIONS`], a too large content and a folder that is (or
/// is inside) one of `protected`, checked again after the folder is created and
/// resolved (symlinks, `..`). The file name never leaves the folder.
pub fn write_export(configured: &Path, protected: &[PathBuf], stem: &str, ext: &str, content: &str) -> Result<PathBuf, String> {
    let refused = || "That folder can't be used for exports".to_string();
    check_folder_path(configured)?;
    if is_protected(configured, protected) {
        return Err(refused());
    }
    // before the folder is touched
    check_input(ext, content)?;
    std::fs::create_dir_all(configured).map_err(|e| format!("Can't use the export folder: {e}"))?;
    let canonical = std::fs::canonicalize(configured).map_err(|e| format!("Can't use the export folder: {e}"))?;
    // where it really is (a link into .ssh, a share) is checked again
    check_folder_path(&plain_path(&canonical))?;
    if is_protected(&canonical, protected) {
        return Err(refused());
    }
    write_unique(&canonical, stem, ext, content)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("nexq-export-{name}-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn a_stem_is_valid_on_windows() {
        assert_eq!(safe_stem("2026-11-30 1405 Q4: plan/budget?"), "2026-11-30 1405 Q4 planbudget");
        assert_eq!(safe_stem("  trailing dots... "), "trailing dots");
        assert_eq!(safe_stem(".hidden"), "hidden");
        assert_eq!(safe_stem("***"), "meeting");
        assert_eq!(safe_stem("con"), "_con");
        assert_eq!(safe_stem("COM1.backup"), "_COM1.backup");
        assert_eq!(safe_stem("com0"), "com0");
        assert_eq!(safe_stem("Caf\u{e9} \u{4f1a}\u{8bae}"), "Caf\u{e9} \u{4f1a}\u{8bae}");
        assert_eq!(safe_stem(&"a".repeat(500)).chars().count(), MAX_STEM_CHARS);
        assert!(!safe_stem("..\\..\\evil").contains(['\\', '/']));
    }

    #[test]
    fn a_taken_name_gets_a_number() {
        let taken = ["a.md", "a (2).md"];
        assert_eq!(numbered_name("a", "md", &|n| taken.contains(&n)), "a (3).md");
        assert_eq!(numbered_name("b", "md", &|n| taken.contains(&n)), "b.md");
    }

    #[test]
    fn writes_never_overwrite() {
        let dir = temp_dir("w");
        let first = write_unique(&dir, "2026-11-30 1405 Plan", "md", "one").unwrap();
        let second = write_unique(&dir, "2026-11-30 1405 Plan", "md", "two").unwrap();
        let third = write_unique(&dir, "2026-11-30 1405 Plan", ".MD", "three").unwrap();
        assert_eq!(first.file_name().unwrap(), "2026-11-30 1405 Plan.md");
        assert_eq!(second.file_name().unwrap(), "2026-11-30 1405 Plan (2).md");
        assert_eq!(third.file_name().unwrap(), "2026-11-30 1405 Plan (3).md");
        assert_eq!(std::fs::read_to_string(&first).unwrap(), "one");
        assert_eq!(std::fs::read_to_string(&second).unwrap(), "two");
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn refuses_odd_extensions_and_makes_the_folder() {
        let dir = temp_dir("x");
        assert!(write_unique(&dir, "a", "exe", "x").is_err());
        assert!(write_unique(&dir, "a", "", "x").is_err());
        let nested = dir.join("sub").join("deeper");
        let path = write_unique(&nested, "a", "vtt", "WEBVTT").unwrap();
        assert!(path.exists());
        assert!(write_unique(Path::new(""), "a", "md", "x").is_err());
        let _ = std::fs::remove_dir_all(dir);
    }

    /// In-memory stand-in for the credential store.
    #[derive(Default)]
    struct FakeStore(std::cell::RefCell<Option<String>>);

    impl FolderStore for FakeStore {
        fn get(&self) -> Result<Option<String>, String> {
            Ok(self.0.borrow().clone())
        }
        fn set(&self, value: &str) -> Result<(), String> {
            *self.0.borrow_mut() = Some(value.to_string());
            Ok(())
        }
        fn delete(&self) -> Result<(), String> {
            *self.0.borrow_mut() = None;
            Ok(())
        }
    }

    #[test]
    fn the_folder_round_trips_through_the_store_and_writes_no_file() {
        let cfg = temp_dir("cfg");
        let out = temp_dir("out");
        let store = FakeStore::default();
        // nothing chosen: nothing to write into
        assert!(load_folder(&store).is_err());
        save_folder(&store, &out).unwrap();
        assert_eq!(load_folder(&store).unwrap(), out);
        clear_folder(&store).unwrap();
        assert!(load_folder(&store).is_err());
        clear_folder(&store).unwrap(); // nothing to clear is fine
        store.set("  ").unwrap();
        assert!(load_folder(&store).is_err());
        // no file was created anywhere in the config directory
        assert_eq!(std::fs::read_dir(&cfg).unwrap().count(), 0);
        let _ = std::fs::remove_dir_all(cfg);
        let _ = std::fs::remove_dir_all(out);
    }

    #[test]
    fn an_old_export_folder_file_is_ignored_and_removed() {
        let cfg = temp_dir("oldfile");
        let old = cfg.join(LEGACY_FOLDER_FILE);
        std::fs::write(&old, r#"{"folder":"C:/Elsewhere"}"#).unwrap();
        let store = FakeStore::default();
        assert!(load_folder(&store).is_err());
        remove_legacy_file(&cfg);
        assert!(!old.exists());
        remove_legacy_file(&cfg); // already gone is fine
        let _ = std::fs::remove_dir_all(cfg);
    }

    #[test]
    fn the_folder_key_is_backend_only() {
        use crate::credentials::CredentialManager;
        assert!(CredentialManager::is_backend_only(FOLDER_KEY));
        assert!(CredentialManager::is_write_protected(FOLDER_KEY));
    }

    #[test]
    fn an_old_config_folder_is_never_trusted() {
        use serde_json::json;
        let dir = temp_dir("legacy");
        let store = FakeStore::default();
        let old = json!({ "enabled": true, "folder": "C:/Old", "formats": ["markdown"] });
        // the old key is not read as a folder, only noticed
        assert!(load_folder(&store).is_err());
        assert!(legacy_folder_pending(Some(&old), &store));
        assert!(!legacy_folder_pending(Some(&json!({ "enabled": true, "folder": " " })), &store));
        assert!(!legacy_folder_pending(Some(&json!({ "enabled": true })), &store));
        assert!(!legacy_folder_pending(None, &store));
        // once a folder is chosen again, nothing is pending
        save_folder(&store, &dir).unwrap();
        assert!(!legacy_folder_pending(Some(&old), &store));
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn dot_folders_and_unc_or_device_paths_are_refused() {
        for bad in [
            r"C:\Users\a\.ssh",
            r"C:\Users\a\.config\x",
            r"C:\Users\a\.hidden\deeper\out",
            r"\\server\share\out",
            r"\\?\C:\out",
            r"\\?\UNC\server\share",
            r"\\.\C:\out",
            "//server/share/out",
            r"C:\out\..\other",
            "relative/out",
            "",
        ] {
            assert!(check_folder_path(Path::new(bad)).is_err(), "{bad}");
        }
        let dir = temp_dir("dots");
        let dotted = dir.join(".ssh");
        std::fs::create_dir_all(&dotted).unwrap();
        assert!(write_export(&dotted, &[], "a", "md", "x").is_err());
        assert!(write_export(&dotted.join("nested"), &[], "a", "md", "x").is_err());
        assert!(!dotted.join("nested").exists());
        assert!(std::fs::read_dir(&dotted).unwrap().next().is_none());
        assert!(choose_folder(&dotted, &[]).is_err());
        assert!(write_export(Path::new(r"\\server\share\out"), &[], "a", "md", "x").is_err());
        assert!(write_export(Path::new(r"\\?\C:\out"), &[], "a", "md", "x").is_err());
        assert!(check_folder_path(&dir).is_ok());
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn choosing_a_folder_keeps_the_plain_resolved_path() {
        let dir = temp_dir("choose");
        let chosen = choose_folder(&dir, &[]).unwrap();
        assert_eq!(chosen, plain_path(&std::fs::canonicalize(&dir).unwrap()));
        assert!(!chosen.to_string_lossy().starts_with(r"\\?\"));
        assert!(choose_folder(&dir.join("missing"), &[]).is_err());
        let file = dir.join("f.txt");
        std::fs::write(&file, "x").unwrap();
        assert!(choose_folder(&file, &[]).is_err());
        assert!(choose_folder(&dir, &[dir.clone()]).is_err());
        assert!(choose_folder(&dir.join("sub").join(".."), &[]).is_err());
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn protected_folders_are_refused() {
        let dir = temp_dir("p");
        let app = dir.join("AppData").join("NexQ");
        std::fs::create_dir_all(&app).unwrap();
        let protected = vec![app.clone()];
        assert!(is_protected(&app, &protected));
        assert!(is_protected(&app.join("sub"), &protected));
        assert!(!is_protected(&dir.join("AppData").join("NexQ2"), &protected));
        assert!(!is_protected(&dir, &protected));
        // refused before anything is created
        let inner = app.join("exports");
        assert!(write_export(&inner, &protected, "a", "md", "x").is_err());
        assert!(!inner.exists());
        assert!(write_export(&app, &protected, "a", "md", "x").is_err());
        // a spelling with ".." resolves into the protected folder
        let sneaky = dir.join("other").join("..").join("AppData").join("NexQ");
        std::fs::create_dir_all(dir.join("other")).unwrap();
        assert!(write_export(&sneaky, &protected, "a", "md", "x").is_err());
        assert!(std::fs::read_dir(&app).unwrap().next().is_none());
        // the real system folders are in the list
        let list = protected_folders(&[app.clone()]);
        assert!(list.contains(&app));
        if cfg!(windows) {
            let win = std::env::var("SystemRoot").unwrap_or_else(|_| "C:/Windows".into());
            assert!(is_protected(&Path::new(&win).join("System32"), &list));
            assert!(is_protected(Path::new(&win.to_lowercase()), &list));
        } else {
            assert!(is_protected(Path::new("/etc/cron.d"), &list));
        }
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn write_export_happy_path_and_limits() {
        let dir = temp_dir("e");
        let out = dir.join("exports");
        let canonical_out = {
            std::fs::create_dir_all(&out).unwrap();
            std::fs::canonicalize(&out).unwrap()
        };
        let first = write_export(&out, &[], "2026-11-30 Plan", "MD", "one").unwrap();
        let second = write_export(&out, &[], "2026-11-30 Plan", "md", "two").unwrap();
        assert_eq!(first.parent().unwrap(), canonical_out);
        assert_eq!(second.file_name().unwrap(), "2026-11-30 Plan (2).md");
        assert_eq!(std::fs::read_to_string(&first).unwrap(), "one");
        for ext in ["md", "srt", "vtt", "json"] {
            assert!(write_export(&out, &[], "x", ext, "{}").is_ok(), "{ext}");
        }
        // extensions outside the list
        for ext in ["exe", "txt", "bat", "ps1", "dll", "lnk", "", "md.exe", "../md"] {
            assert!(write_export(&out, &[], "x", ext, "x").is_err(), "{ext}");
        }
        // a relative folder is not a folder the user chose
        assert!(write_export(Path::new("exports"), &[], "x", "md", "x").is_err());
        // too large
        let big = "x".repeat(MAX_CONTENT_BYTES + 1);
        assert!(write_export(&out, &[], "big", "md", &big).unwrap_err().contains("too large"));
        assert!(!canonical_out.join("big.md").exists());
        let at_cap = "x".repeat(MAX_CONTENT_BYTES);
        assert!(write_export(&out, &[], "cap", "md", &at_cap).is_ok());
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn a_stem_cannot_leave_the_folder() {
        let dir = temp_dir("t");
        let out = dir.join("exports");
        for stem in ["..\\..\\evil", "../../evil", "..", "../", "C:\\Windows\\evil", "/etc/evil", "a/../../b", "..\\.."] {
            let path = write_export(&out, &[], stem, "md", "x").unwrap();
            assert_eq!(path.parent().unwrap(), std::fs::canonicalize(&out).unwrap(), "{stem}");
        }
        // nothing landed beside the folder
        let mut names: Vec<_> = std::fs::read_dir(&dir).unwrap().map(|e| e.unwrap().file_name()).collect();
        names.sort();
        assert_eq!(names, vec![std::ffi::OsString::from("exports")]);
        let _ = std::fs::remove_dir_all(dir);
    }
}
