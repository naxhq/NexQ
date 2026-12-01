//! Writes an exported meeting into the folder chosen for automatic export.
//!
//! The name is `<stem>.<ext>`: the stem is made safe for Windows and macOS
//! (no reserved characters or device names, no trailing dots or spaces, a
//! length cap), and a file that already exists is never overwritten: the next
//! free " (2)", " (3)" ... is used.

use std::io::Write;
use std::path::{Path, PathBuf};

/// Extensions an export may have.
pub const EXTENSIONS: &[&str] = &["md", "srt", "vtt", "json", "txt"];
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

/// Writes `content` to `folder/<stem>.<ext>` without overwriting anything and
/// returns the path written.
pub fn write_unique(folder: &Path, stem: &str, ext: &str, content: &str) -> Result<PathBuf, String> {
    let ext = ext.trim_start_matches('.').to_lowercase();
    if !EXTENSIONS.contains(&ext.as_str()) {
        return Err(format!("Can't export as .{ext}"));
    }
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
                file.write_all(content.as_bytes()).map_err(|e| format!("Couldn't write the export: {e}"))?;
                return Ok(path);
            }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(format!("Couldn't write the export: {e}")),
        }
    }
    Err("Couldn't find a free file name".to_string())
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
}
