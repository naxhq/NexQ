//! IPC for "Add a meeting from a recording" and the job list it shows.

use std::path::Path;

use serde::Deserialize;
use tauri::{command, AppHandle, State};

use crate::import::decode::{self, MediaInfo, MEDIA_EXTENSIONS};
use crate::import::providers::{self, ImportProviderOption};
use crate::import::{ImportParams, ProviderChoice};
use crate::jobs::engine::{Engine, JobView};
use crate::jobs::runner;
use crate::jobs::JobKind;
use crate::state::AppState;

fn engine() -> Result<std::sync::Arc<Engine>, String> {
    runner::global().map(|r| r.engine().clone()).ok_or_else(|| "NexQ can not add recordings right now: its meetings file is not open.".to_string())
}

/// An absolute path on a drive letter of this PC (`C:\...`). Network shares, `\\?\` and
/// `\\.\` paths are refused whatever the slashes, since Windows reads `\/host/share` as a
/// share too. Elsewhere, any absolute path.
fn is_local_drive_path(path: &str) -> bool {
    let p = Path::new(path);
    if !p.is_absolute() {
        return false;
    }
    #[cfg(windows)]
    {
        use std::path::{Component, Prefix};
        let starts_with_slash_pair = {
            let mut c = path.chars();
            matches!((c.next(), c.next()), (Some('\\' | '/'), Some('\\' | '/')))
        };
        if starts_with_slash_pair {
            return false;
        }
        matches!(p.components().next(), Some(Component::Prefix(pre)) if matches!(pre.kind(), Prefix::Disk(_)))
    }
    #[cfg(not(windows))]
    {
        true
    }
}

/// A path the dialog or a drop gave, checked to be a media file that exists.
fn media_file(path: &str) -> Result<&Path, String> {
    if !decode::is_media_path(path) {
        return Err(format!("That is not an audio or video file NexQ can read. It reads {}.", decode::SUPPORTED_FORMATS));
    }
    // The webview can hand over any string: no network shares and no device paths.
    if !is_local_drive_path(path) {
        return Err("Pick a file from a drive on this PC, not a network share or device path.".to_string());
    }
    let file = Path::new(path);
    if !file.is_file() {
        return Err("That file is not there any more.".to_string());
    }
    Ok(file)
}

/// The native file picker, for an audio or video file. Returns the path, or null when cancelled.
#[command]
pub async fn pick_media_file(app: AppHandle) -> Result<Option<String>, String> {
    use tauri_plugin_dialog::DialogExt;
    let dialog_app = app.clone();
    use crate::tray::catalog::{self, Msg};
    // The picker is the operating system's own window: its title and filter name follow the app's language.
    let (title, filter) = (catalog::text(Msg::DialogAddMeeting), catalog::text(Msg::DialogMediaFilter));
    let picked = tokio::task::spawn_blocking(move || {
        dialog_app.dialog().file().set_title(title).add_filter(filter, MEDIA_EXTENSIONS).blocking_pick_file()
    })
    .await
    .map_err(|e| format!("The file picker failed: {e}"))?;
    let Some(picked) = picked else { return Ok(None) };
    let path = picked.into_path().map_err(|e| format!("Can not use that file: {e}"))?;
    Ok(Some(path.to_string_lossy().to_string()))
}

/// What the dialog shows about a file: length, format, when it was recorded.
#[command]
pub async fn probe_media_file(path: String) -> Result<MediaInfo, String> {
    media_file(&path)?;
    tokio::task::spawn_blocking(move || decode::probe(Path::new(&path)).map_err(String::from))
        .await
        .map_err(|e| format!("Could not read the file: {e}"))?
}

/// The providers that can take a file, with the default marked. `preferred_*` is the provider
/// of the "Them" side in the settings; the last choice the user made is the dialog's to apply.
#[command]
pub async fn list_import_providers(language: String, preferred_id: Option<String>, preferred_model: Option<String>, state: State<'_, AppState>) -> Result<Vec<ImportProviderOption>, String> {
    let inventory = providers::inventory(&state);
    let mut listed = providers::options(&inventory, &language);
    providers::mark_default(&mut listed, &inventory, preferred_id.as_deref().map(|id| (id, preferred_model.as_deref())));
    Ok(listed)
}

#[derive(Debug, Deserialize)]
pub struct StartImportRequest {
    pub path: String,
    /// Empty: the file's name.
    pub title: Option<String>,
    /// When it was recorded (RFC 3339).
    pub start_time: String,
    pub workspace_id: Option<String>,
    /// "en-US", "fr-FR"... or "auto".
    pub language: String,
    pub provider: String,
    pub model: Option<String>,
}

/// Queues the recording for import. The meeting appears when the job is done.
#[command]
pub async fn start_import(request: StartImportRequest, state: State<'_, AppState>) -> Result<JobView, String> {
    media_file(&request.path)?;
    let start = chrono::DateTime::parse_from_rfc3339(&request.start_time).map_err(|_| "The date is not valid.".to_string())?;
    if request.language.trim().is_empty() {
        return Err("Pick the language of the recording.".to_string());
    }
    // The provider must be usable now: a missing key or model is said here, not after a wait.
    let inventory = providers::inventory(&state);
    let listed = providers::options(&inventory, &request.language);
    let choice = ProviderChoice { id: request.provider.clone(), model: request.model.clone() };
    match listed.iter().find(|o| o.id == choice.id && (choice.model.is_none() || o.model == choice.model)) {
        Some(option) if !option.available => return Err(format!("{}: {}.", option.label, option.unavailable_reason.clone().unwrap_or_else(|| "not available".to_string()))),
        None => return Err("That provider can not take a recording. Pick another one.".to_string()),
        Some(_) => {}
    }
    let params = ImportParams {
        source_path: request.path.clone(),
        title: request.title.clone().map(|t| t.trim().to_string()).filter(|t| !t.is_empty()),
        start_time: start.with_timezone(&chrono::Utc).to_rfc3339(),
        duration_ms: None,
        workspace_id: request.workspace_id.clone().filter(|w| !w.is_empty()),
        language: request.language.clone(),
        provider: choice,
    };
    let runner = runner::global().ok_or_else(|| "NexQ can not add recordings right now: its meetings file is not open.".to_string())?;
    let value = serde_json::to_value(&params).map_err(|e| e.to_string())?;
    let job = runner.engine().enqueue(JobKind::Import, Some(&request.provider), &value)?;
    runner.wake();
    Ok(runner.engine().view(&job))
}

/// The jobs that are not finished: waiting, running, failed or interrupted.
#[command]
pub async fn list_jobs() -> Result<Vec<JobView>, String> {
    Ok(engine()?.open_jobs())
}

/// The imports that finished while no window was listening, once each: the launcher runs their
/// summary, title and export. Also called when a job reports `done`, so the mark is cleared.
#[command]
pub async fn take_finished_jobs() -> Result<Vec<JobView>, String> {
    Ok(engine()?.take_finished_imports())
}

/// Cancels a job: at once while it waits, at its next step while it runs.
#[command]
pub async fn cancel_job(job_id: String) -> Result<bool, String> {
    Ok(engine()?.cancel(&job_id))
}

/// Starts a failed or interrupted job again.
#[command]
pub async fn retry_job(job_id: String) -> Result<bool, String> {
    let runner = runner::global().ok_or_else(|| "NexQ can not add recordings right now: its meetings file is not open.".to_string())?;
    let moved = runner.engine().retry(&job_id);
    if moved {
        runner.wake();
    }
    Ok(moved)
}

/// Removes a failed, interrupted or cancelled job from the list.
#[command]
pub async fn dismiss_job(job_id: String) -> Result<bool, String> {
    Ok(engine()?.dismiss(&job_id))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_media_files_that_exist_are_taken() {
        let dir = std::env::temp_dir().join(format!("nexq-import-cmd-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let audio = dir.join("a.mp3");
        std::fs::write(&audio, b"x").unwrap();
        assert!(media_file(audio.to_str().unwrap()).is_ok());
        let missing = dir.join("b.mp3");
        assert!(media_file(missing.to_str().unwrap()).unwrap_err().contains("not there"));
        let doc = dir.join("notes.pdf");
        std::fs::write(&doc, b"x").unwrap();
        let err = media_file(doc.to_str().unwrap()).unwrap_err();
        assert!(err.contains("not an audio or video file") && err.contains("FLAC"), "{err}");
        assert!(media_file(dir.to_str().unwrap()).is_err(), "a folder is not a file");
        #[cfg(windows)]
        for odd in [
            r"\\server\share\a.mp3",
            r"\\?\C:\a.mp3",
            r"\\.\PhysicalDrive0\a.mp3",
            "//server/share/a.mp3",
            r"\\?\UNC\server\share\a.mp3",
            r"\/host/share/a.mp3",
            r"/\host\share\a.mp3",
            r"C:a.mp3",
            r"\a.mp3",
            "a.mp3",
        ] {
            let err = media_file(odd).unwrap_err();
            assert!(err.contains("network share or device"), "{odd}: {err}");
        }
        assert!(media_file(r"C:\no\such\a.exe").unwrap_err().contains("not an audio or video file"), "the extension is checked");
    }

    #[cfg(windows)]
    #[test]
    fn only_drive_letter_paths_count_as_local() {
        assert!(is_local_drive_path(r"C:\Users\me\a.mp3"));
        assert!(is_local_drive_path("D:/rec/a.mp3"));
        for odd in [r"\\server\share\a.mp3", r"\/host/share/a.mp3", r"/\host\share\a.mp3", r"\\?\C:\a.mp3", r"\\.\C:\a.mp3", r"C:a.mp3", r"\a.mp3", "a.mp3"] {
            assert!(!is_local_drive_path(odd), "{odd}");
        }
    }
}
