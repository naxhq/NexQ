//! The setting that lets other AI apps read the meetings, kept in a small
//! file in the data folder (`mcp-access.json`) so the standalone `--mcp`
//! process can read it without the app running. The app writes it (Settings
//! → "Use NexQ in other AI apps"); the server reads it on every tool call, so
//! turning it off takes effect at once.
//!
//! Off by default: a missing, empty or unreadable file means off.

use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

/// The file name inside the data folder.
pub const FILE: &str = "mcp-access.json";

#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
pub struct Access {
    /// "Let other AI apps read your meetings".
    #[serde(default)]
    pub enabled: bool,
    /// The workspaces that may be read. Empty: all of them.
    #[serde(default)]
    pub workspace_ids: Vec<String>,
}

pub fn path_in(data_dir: &Path) -> PathBuf {
    data_dir.join(FILE)
}

/// The saved setting; off when there is none or it can't be read.
pub fn load(data_dir: &Path) -> Access {
    std::fs::read_to_string(path_in(data_dir))
        .ok()
        .and_then(|text| serde_json::from_str::<Access>(text.trim_start_matches('\u{feff}')).ok())
        .unwrap_or_default()
}

/// Save the setting (the file is replaced whole or not at all).
pub fn save(data_dir: &Path, access: &Access) -> std::io::Result<()> {
    std::fs::create_dir_all(data_dir)?;
    let text = serde_json::to_string_pretty(access).map_err(std::io::Error::other)?;
    crate::store_guard::write_atomic(&path_in(data_dir), text.as_bytes())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn dir(tag: &str) -> PathBuf {
        std::env::temp_dir().join(format!("nexq-access-{tag}-{}", uuid::Uuid::new_v4()))
    }

    #[test]
    fn no_file_an_empty_file_and_garbage_all_mean_off() {
        let d = dir("off");
        assert_eq!(load(&d), Access::default());
        std::fs::create_dir_all(&d).unwrap();
        for text in ["", "not json", "[1]", "{\"enabled\": \"yes\"}"] {
            std::fs::write(path_in(&d), text).unwrap();
            assert!(!load(&d).enabled, "{text}");
        }
        // A file from a build that knew fewer keys.
        std::fs::write(path_in(&d), "{}").unwrap();
        assert_eq!(load(&d), Access::default());
        let _ = std::fs::remove_dir_all(d);
    }

    #[test]
    fn what_is_saved_is_read_back() {
        let d = dir("save");
        let a = Access { enabled: true, workspace_ids: vec!["w1".into(), "w2".into()] };
        save(&d, &a).unwrap();
        assert_eq!(load(&d), a);
        save(&d, &Access::default()).unwrap();
        assert!(!load(&d).enabled);
        let _ = std::fs::remove_dir_all(d);
    }
}
