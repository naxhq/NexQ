//! Commands for "Them" listening to one app instead of all system audio
//! (rules and capture: `audio::per_app`, `audio::process_loopback`).
//!
//! The saved source comes from Settings and is pushed on load and on change.
//! The overlay's quick switcher sets one for the running meeting only; it
//! lasts until the capture stops and never changes the saved one. Changing the
//! source mid-meeting replaces only "Them"'s capture: speech-to-text and the
//! recording keep running.

use std::sync::Arc;

use tauri::{command, AppHandle, Emitter, Manager};

use crate::audio::per_app::{self, AudioApp, PerAppSupport, StatusReporter, ThemAudioSource, ThemSourceStatus};
use crate::audio::AudioCaptureManager;
use crate::state::AppState;

/// Where the capture thread's status goes: remembered (the overlay asks for
/// it when it opens) and sent as `them_source_status`.
pub fn status_reporter(app: &AppHandle) -> StatusReporter {
    let app = app.clone();
    Arc::new(move |mut status: ThemSourceStatus| {
        let state = app.state::<AppState>();
        if let Ok(mut source) = state.them_source.lock() {
            status.meeting_only = source.meeting.is_some();
            source.status = Some(status.clone());
        }
        log::info!(
            "Them source: {} {} {}{}",
            status.mode,
            status.state,
            status.app_name.as_deref().unwrap_or(""),
            status.note.as_deref().map(|n| format!(" ({n})")).unwrap_or_default()
        );
        let _ = app.emit("them_source_status", &status);
    })
}

/// Give a manager the source in force before it starts capturing.
pub fn prepare_capture(app: &AppHandle, mgr: &mut AudioCaptureManager) {
    let state = app.state::<AppState>();
    let source = state.them_source.lock().map(|s| s.effective()).unwrap_or_default();
    mgr.set_them_source(source, status_reporter(app));
}

/// The legacy single-provider route captures all system audio.
pub fn prepare_capture_all(app: &AppHandle, mgr: &mut AudioCaptureManager) {
    mgr.set_them_source(ThemAudioSource::All, status_reporter(app));
}

/// A real stop ends the meeting's own choice and its status.
pub fn forget_meeting(state: &AppState) {
    if let Ok(mut source) = state.them_source.lock() {
        source.meeting = None;
        source.status = None;
    }
}

/// Whether this PC can capture one app, and why not if it can't.
#[command]
pub fn get_per_app_support() -> PerAppSupport {
    per_app::support()
}

/// Running call apps, running browsers and every app with an audio session (playing or idle), with icons (NexQ left out).
#[command]
pub async fn list_audio_apps() -> Result<Vec<AudioApp>, String> {
    #[cfg(target_os = "windows")]
    {
        tokio::task::spawn_blocking(|| {
            use crate::audio::process_loopback as backend;
            let procs = backend::list_processes();
            let mut apps = per_app::list_apps(&procs, &backend::audio_sessions(), std::process::id());
            for app in &mut apps {
                app.icon = procs
                    .iter()
                    .filter(|p| p.exe == app.exe)
                    .find_map(|p| backend::process_exe_path(p.pid))
                    .and_then(|path| backend::exe_icon(&path));
            }
            apps
        })
        .await
        .map_err(|e| format!("Couldn't list the apps playing audio: {e}"))
    }
    #[cfg(not(target_os = "windows"))]
    {
        Ok(Vec::new())
    }
}

fn normalized(source: ThemAudioSource) -> ThemAudioSource {
    match source {
        ThemAudioSource::App { exe, name } => ThemAudioSource::app(&exe, name),
        other => other,
    }
}

/// Make `effective` the capture's source, if a capture is running (otherwise it
/// applies when capture starts). Only "Them"'s capture is replaced.
async fn apply(app: AppHandle, effective: ThemAudioSource) -> Result<(), String> {
    tokio::task::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let mut guard = state.audio.lock().map_err(|_| "Audio state lock poisoned".to_string())?;
        match guard.as_mut() {
            Some(mgr) if mgr.is_capturing() => mgr.switch_them_source(effective),
            _ => Ok(()),
        }
    })
    .await
    .map_err(|e| format!("Couldn't switch the audio source: {e}"))?
}

/// Set the source "Them" listens to. `meeting_only`: for the running meeting
/// only (the quick switcher); otherwise it is the saved setting and replaces
/// any choice made for the meeting. While a meeting runs the change applies at
/// once, to "Them"'s capture alone.
#[command]
pub async fn set_them_audio_source(app: AppHandle, source: ThemAudioSource, meeting_only: bool) -> Result<(), String> {
    let source = normalized(source);
    let effective = {
        let state = app.state::<AppState>();
        let mut held = state.them_source.lock().map_err(|_| "Audio source lock poisoned".to_string())?;
        if meeting_only {
            held.meeting = Some(source);
        } else {
            held.saved = source;
            held.meeting = None;
        }
        held.effective()
    };
    apply(app, effective).await
}

/// Every window pushes the saved source when it loads. Unlike
/// `set_them_audio_source` it leaves a choice made for the running meeting
/// alone, so a window that opens mid-meeting never undoes it.
#[command]
pub async fn sync_them_audio_source(app: AppHandle, source: ThemAudioSource) -> Result<(), String> {
    let effective = {
        let state = app.state::<AppState>();
        let mut held = state.them_source.lock().map_err(|_| "Audio source lock poisoned".to_string())?;
        held.saved = normalized(source);
        if held.meeting.is_some() {
            return Ok(());
        }
        held.effective()
    };
    apply(app, effective).await
}

/// The last status of "Them"'s source, for a window that opened after it was sent.
#[command]
pub fn get_them_source_status(state: tauri::State<'_, AppState>) -> Option<ThemSourceStatus> {
    state.them_source.lock().ok().and_then(|s| s.status.clone())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::audio::per_app::ThemSourceState;

    #[test]
    fn the_meetings_choice_wins_until_a_saved_one_replaces_it() {
        let mut held = ThemSourceState::default();
        assert_eq!(held.effective(), ThemAudioSource::All, "old configs capture everything");
        held.saved = ThemAudioSource::CallAppAuto;
        assert_eq!(held.effective(), ThemAudioSource::CallAppAuto);
        held.meeting = Some(ThemAudioSource::All);
        assert_eq!(held.effective(), ThemAudioSource::All);
        held.meeting = None;
        assert_eq!(held.effective(), ThemAudioSource::CallAppAuto);
    }
}
