use std::ffi::OsStr;
use crate::user_error::UserError;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::{command, AppHandle, Emitter, ExitRequestApi, Manager, State};
use tauri_plugin_store::StoreExt;
use tauri_plugin_updater::{Update, UpdaterExt};

use crate::state::AppState;

/// Plugin-store file and keys for the updater preferences ("Automatic updates",
/// "Skip this version"). Written by the frontend (`useUpdater`); read at quit.
const SETTINGS_STORE: &str = "nexq-settings.json";
const AUTO_UPDATE_KEY: &str = "auto_update";
const SKIPPED_VERSION_KEY: &str = "skipped_version";

/// How long Restart waits for the last recording to finish saving.
const RECORDING_WAIT_LIMIT: Duration = Duration::from_secs(120);
/// How long quit (with an update to install) waits for the last recording.
const QUIT_RECORDING_WAIT_LIMIT: Duration = Duration::from_secs(600);

/// Passed to the installer for an install on quit. The NSIS installer
/// forwards everything after `/ARGS` to the NexQ it relaunches (`/R`), and
/// a NexQ started with this argument exits at once (`run`), so quitting
/// with an update installs it without reopening the app.
pub const POST_UPDATE_QUIT_ARG: &str = "--nexq-post-update-quit";

/// True when the process was relaunched by an update installed on quit.
pub fn is_post_update_quit<I, S>(args: I) -> bool
where
    I: IntoIterator<Item = S>,
    S: AsRef<OsStr>,
{
    args.into_iter().any(|a| a.as_ref() == OsStr::new(POST_UPDATE_QUIT_ARG))
}

/// Set once quit has been deferred for a recording, so the second exit
/// request goes through even if the wait timed out.
static QUIT_WAITED_FOR_RECORDING: AtomicBool = AtomicBool::new(false);

/// Information about an available update.
#[derive(Debug, Clone, Serialize)]
pub struct UpdateInfo {
    pub version: String,
    pub body: Option<String>,
    pub date: Option<String>,
    /// This copy was installed from a .deb or .rpm: it updates by installing the newer package, so
    /// the update is only announced, never downloaded.
    pub package_install: bool,
}

impl UpdateInfo {
    fn from_update(update: &Update, package_install: bool) -> Self {
        Self {
            version: update.version.clone(),
            body: update.body.clone(),
            date: update.date.map(|d| d.to_string()),
            package_install,
        }
    }
}

/// The latest.json entry of the Linux AppImage, the only Linux build that updates itself.
const APPIMAGE_TARGET: &str = "linux-x86_64-appimage";

/// True for a .deb or .rpm install: Linux, and not running from an AppImage (which sets `APPIMAGE`).
fn package_install_on(linux: bool, appimage: Option<&OsStr>) -> bool {
    linux && appimage.is_none_or(|p| p.is_empty())
}

fn package_install() -> bool {
    package_install_on(cfg!(target_os = "linux"), std::env::var_os("APPIMAGE").as_deref())
}

/// Whether this copy updates by installing a newer package (.deb or .rpm) instead of itself.
#[command]
pub fn is_package_install() -> bool {
    package_install()
}

/// A downloaded update waiting to be installed (on Restart or on quit).
pub struct PendingUpdate {
    /// Installs and reopens NexQ (Restart).
    pub update: Update,
    /// The same release with [`POST_UPDATE_QUIT_ARG`] for the installer
    /// (installs on quit without reopening). `None` if it couldn't be
    /// fetched; quit then installs with `update`.
    pub quit_update: Option<Update>,
    pub bytes: Vec<u8>,
    pub info: UpdateInfo,
}

/// The updater with the app's proxy setting (Settings → General → Network):
/// `system` leaves its own default (environment and OS), `none` is direct, and
/// `manual` goes through the typed proxy unless the update host is bypassed.
fn build_updater(
    app: &AppHandle,
    installer_arg: Option<&str>,
    target: Option<&str>,
) -> tauri_plugin_updater::Result<tauri_plugin_updater::Updater> {
    let mut builder = app.updater_builder().configure_client(crate::net::updater_tls);
    if let Some(arg) = installer_arg {
        builder = builder.installer_arg(arg);
    }
    if let Some(target) = target {
        builder = builder.target(target);
    }
    let host = url::Url::parse("https://github.com/").expect("update host");
    builder = match crate::net::updater_choice(&host) {
        crate::net::UpdaterRoute::Default => builder,
        crate::net::UpdaterRoute::Direct => builder.no_proxy(),
        crate::net::UpdaterRoute::Proxy(proxy) => builder.proxy(proxy),
    };
    builder.build()
}

/// Check for an available update.
///
/// Returns `Some(UpdateInfo)` if a newer version is available, or `None` if the
/// app is already up-to-date.
///
/// A .deb or .rpm install has no entry of its own in latest.json, so it reads the release's version
/// from the AppImage's entry: the person is told a newer version exists and installs the package.
/// Nothing is downloaded for it (`download_update` refuses).
#[command]
pub async fn check_for_update(app: AppHandle) -> Result<Option<UpdateInfo>, UserError> {
    let package = package_install();
    let updater = build_updater(&app, None, package.then_some(APPIMAGE_TARGET))
        .map_err(|e| UserError::because("update.setupFailed", e))?;

    let update = match updater.check().await {
        Ok(update) => update,
        Err(e) if no_update_entry_for_this_install(&e) => {
            log::info!("A newer version exists, but this install has no update entry: {e}");
            None
        }
        Err(e) => return Err(UserError::because("update.checkFailed", e)),
    };

    Ok(update.as_ref().map(|u| UpdateInfo::from_update(u, package)))
}

/// On Linux only the AppImage updates itself: latest.json has an entry for it and none for a
/// `.deb` or `.rpm` install, which is updated by installing the newer package. For such an
/// install a newer release reads as "nothing to install", not as a failed check. Everywhere
/// else a missing entry stays an error.
fn no_update_entry_for_this_install(e: &tauri_plugin_updater::Error) -> bool {
    cfg!(target_os = "linux")
        && matches!(
            e,
            tauri_plugin_updater::Error::TargetNotFound(_) | tauri_plugin_updater::Error::TargetsNotFound(_)
        )
}

/// Download the latest update in the background and keep the bytes in
/// `AppState.pending_update` (nothing is installed yet).
///
/// Emits `update_download_progress { chunk_length, content_length }` while
/// downloading, then `update_downloaded { version, body, date }` or
/// `update_download_failed { message }`.
#[command]
pub async fn download_update(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<UpdateInfo, UserError> {
    if state.update_downloading.swap(true, Ordering::SeqCst) {
        return Err(UserError::new("update.downloadRunning"));
    }
    let result = download_into_pending(&app, &state).await;
    state.update_downloading.store(false, Ordering::SeqCst);
    if let Err(message) = &result {
        let _ = app.emit(
            "update_download_failed",
            serde_json::json!({ "message": message.message, "code": message.code, "params": message.params }),
        );
    }
    result
}

async fn download_into_pending(app: &AppHandle, state: &AppState) -> Result<UpdateInfo, UserError> {
    // A package install must not replace its files itself: the package manager owns them.
    if package_install() {
        return Err(UserError::new("update.packageInstall"));
    }
    let updater = build_updater(app, None, None).map_err(|e| UserError::because("update.setupFailed", e))?;
    let update = match updater.check().await {
        Ok(update) => update,
        Err(e) if no_update_entry_for_this_install(&e) => None,
        Err(e) => return Err(UserError::because("update.checkFailed", e)),
    }
    .ok_or_else(|| UserError::new("update.none"))?;
    let info = UpdateInfo::from_update(&update, false);

    // Already downloaded this version — nothing to do.
    if let Ok(pending) = state.pending_update.lock() {
        if let Some(p) = pending.as_ref() {
            if p.info.version == info.version {
                return Ok(p.info.clone());
            }
        }
    }

    let progress_app = app.clone();
    let bytes = update
        .download(
            move |chunk_length, content_length| {
                let _ = progress_app.emit(
                    "update_download_progress",
                    serde_json::json!({
                        "chunk_length": chunk_length,
                        "content_length": content_length,
                    }),
                );
            },
            || {},
        )
        .await
        .map_err(|e| UserError::because("update.downloadFailed", e))?;

    log::info!("Update v{} downloaded ({} bytes)", info.version, bytes.len());
    let quit_update = quit_variant(app, &info.version).await;

    *state
        .pending_update
        .lock()
        .map_err(|_| UserError::busy())? = Some(PendingUpdate {
        update,
        quit_update,
        bytes,
        info: info.clone(),
    });

    let _ = app.emit("update_downloaded", &info);
    Ok(info)
}

/// `version` as an [`Update`] whose installer gets [`POST_UPDATE_QUIT_ARG`]
/// (installer arguments are fixed when the updater is built).
async fn quit_variant(app: &AppHandle, version: &str) -> Option<Update> {
    let checked = match build_updater(app, Some(POST_UPDATE_QUIT_ARG), None) {
        Ok(updater) => updater.check().await.map_err(|e| e.to_string()),
        Err(e) => Err(e.to_string()),
    };
    match checked {
        Ok(Some(update)) if update.version == version => Some(update),
        Ok(_) => {
            log::warn!("Install-on-quit variant of v{version} not found; quit will reopen NexQ after installing");
            None
        }
        Err(e) => {
            log::warn!("Install-on-quit variant of v{version} unavailable ({e}); quit will reopen NexQ after installing");
            None
        }
    }
}

/// The downloaded update waiting to be installed, if any.
#[command]
pub async fn get_pending_update(state: State<'_, AppState>) -> Result<Option<UpdateInfo>, UserError> {
    let pending = state
        .pending_update
        .lock()
        .map_err(|_| UserError::busy())?;
    Ok(pending.as_ref().map(|p| p.info.clone()))
}

/// Install the downloaded update now. On Windows the NSIS installer is launched
/// in passive mode (`/P /R`: progress only, relaunches NexQ) and this process
/// exits, so on success this never returns. On macOS the bundle is replaced
/// in place and NexQ restarts itself. (Install on quit passes
/// [`POST_UPDATE_QUIT_ARG`] so the relaunched NexQ exits at once.)
///
/// Waits (up to 2 min) for post-meeting recording pipelines first, so ending a
/// meeting right before the restart doesn't lose its recording.
/// Refuses while a meeting is active, while a voice note is recorded, saved
/// or kept (the person finishes it first), or if the recording is still
/// saving after the wait.
#[command]
pub async fn install_update_now(app: AppHandle, state: State<'_, AppState>) -> Result<(), UserError> {
    if state.meeting_active.load(Ordering::SeqCst) {
        return Err(UserError::new("update.endMeetingFirst"));
    }
    refuse_over_a_voice_note(&app)?;
    if !wait_for_recordings(&state, RECORDING_WAIT_LIMIT).await {
        return Err(UserError::new("update.savingRecording"));
    }
    // One may have been started during the wait.
    refuse_over_a_voice_note(&app)?;
    install_pending(&state, InstallFor::Restart)?;
    // macOS replaces the app bundle in place and returns: relaunch it.
    #[cfg(not(target_os = "windows"))]
    app.restart();
    #[cfg(target_os = "windows")]
    {
        let _ = app;
        Ok(())
    }
}

/// A voice note that isn't saved yet: say so, and bring its card back.
fn refuse_over_a_voice_note(app: &AppHandle) -> Result<(), UserError> {
    if !crate::voice_note::holds_a_note() {
        return Ok(());
    }
    let app = app.clone();
    // The card is a window: made off this thread.
    tauri::async_runtime::spawn_blocking(move || crate::voice_note::show_kept(&app));
    Err(UserError::new("update.voiceNoteFirst"))
}

/// Wait until no post-meeting recording pipeline is running. Returns false on timeout.
async fn wait_for_recordings(state: &AppState, limit: Duration) -> bool {
    let deadline = Instant::now() + limit;
    while state.recording_jobs.load(Ordering::SeqCst) > 0 {
        if Instant::now() >= deadline {
            return false;
        }
        tokio::time::sleep(Duration::from_millis(250)).await;
    }
    true
}

/// Why the downloaded update is installed.
#[derive(Clone, Copy)]
enum InstallFor {
    /// Restart pill: NexQ reopens after installing.
    Restart,
    /// Quit: the installer's relaunch exits at once.
    Quit,
}

fn install_pending(state: &AppState, why: InstallFor) -> Result<(), UserError> {
    let pending = state
        .pending_update
        .lock()
        .map_err(|_| UserError::busy())?;
    let p = pending
        .as_ref()
        .ok_or_else(|| UserError::new("update.nothingDownloaded"))?;

    let update = match why {
        InstallFor::Quit => p.quit_update.as_ref().unwrap_or(&p.update),
        InstallFor::Restart => &p.update,
    };

    log::info!("Installing update v{}...", p.info.version);
    // The plugin's default `on_before_exit` hook runs `cleanup_before_exit`
    // (drops plugin stores, flushing pending saves; clears the tray icon)
    // before the process exits.
    update
        .install(&p.bytes)
        .map_err(|e| UserError::because("update.installFailed", e))
}

/// True while a quit is deferred waiting for a recording to finish saving.
/// Tray actions that would start new work are ignored meanwhile.
pub fn quit_pending() -> bool {
    QUIT_WAITED_FOR_RECORDING.load(Ordering::SeqCst)
}

/// Whether a quit is deferred (waiting for the last recording to save), so
/// the frontend doesn't start a meeting meanwhile (e.g. Ctrl+M).
#[command]
pub fn is_quit_pending() -> bool {
    quit_pending()
}

/// What to do with a downloaded update when the app is asked to exit.
#[derive(Debug, PartialEq, Eq)]
pub enum QuitAction {
    /// Exit normally without installing.
    Exit,
    /// Defer the exit until the last recording has finished saving.
    WaitForRecording,
    /// Install the update (the process exits inside the install).
    Install,
}

/// Installs only when an update is pending, no meeting is running, automatic
/// updates are on and the version wasn't skipped. A recording still being
/// saved defers the quit once; if it is still running after the wait, exit
/// without installing.
pub fn quit_action(
    pending: bool,
    meeting_active: bool,
    auto_update: bool,
    skipped: bool,
    recording_jobs: usize,
    already_waited: bool,
) -> QuitAction {
    if !pending || meeting_active || !auto_update || skipped {
        return QuitAction::Exit;
    }
    if recording_jobs > 0 {
        return if already_waited {
            QuitAction::Exit
        } else {
            QuitAction::WaitForRecording
        };
    }
    QuitAction::Install
}

/// `RunEvent::ExitRequested` handler (tray Quit calls `app.exit(0)`).
pub fn on_exit_requested(app: &AppHandle, api: &ExitRequestApi) {
    let state = app.state::<AppState>();

    let pending_version = state
        .pending_update
        .lock()
        .ok()
        .and_then(|p| p.as_ref().map(|p| p.info.version.clone()));
    let skipped = match &pending_version {
        Some(v) => skipped_version(app).as_deref() == Some(v.as_str()),
        None => false,
    };

    let action = quit_action(
        pending_version.is_some(),
        state.meeting_active.load(Ordering::SeqCst),
        auto_update_enabled(app),
        skipped,
        state.recording_jobs.load(Ordering::SeqCst),
        QUIT_WAITED_FOR_RECORDING.load(Ordering::SeqCst),
    );

    match action {
        QuitAction::Exit => {}
        QuitAction::Install => {
            if let Err(e) = install_pending(&state, InstallFor::Quit) {
                log::error!("Install on quit failed: {}", e);
            }
        }
        QuitAction::WaitForRecording => {
            log::info!("Quit deferred until the last recording finishes saving");
            QUIT_WAITED_FOR_RECORDING.store(true, Ordering::SeqCst);
            api.prevent_exit();
            for (_, window) in app.webview_windows() {
                let _ = window.hide();
            }
            let app = app.clone();
            tauri::async_runtime::spawn(async move {
                let state = app.state::<AppState>();
                if !wait_for_recordings(&state, QUIT_RECORDING_WAIT_LIMIT).await {
                    log::warn!("Recording still saving after the quit wait; exiting without installing");
                }
                app.exit(0);
            });
        }
    }
}

fn setting(app: &AppHandle, key: &str) -> Option<serde_json::Value> {
    app.store(SETTINGS_STORE).ok().and_then(|store| store.get(key))
}

/// "Automatic updates" preference; defaults to on when unset or unreadable.
fn auto_update_enabled(app: &AppHandle) -> bool {
    setting(app, AUTO_UPDATE_KEY)
        .and_then(|v| v.as_bool())
        .unwrap_or(true)
}

fn skipped_version(app: &AppHandle) -> Option<String> {
    setting(app, SKIPPED_VERSION_KEY).and_then(|v| v.as_str().map(str::to_string))
}

#[cfg(test)]
mod tests {
    use super::{is_post_update_quit, no_update_entry_for_this_install, package_install_on, quit_action, QuitAction, POST_UPDATE_QUIT_ARG};

    #[test]
    fn only_a_linux_copy_outside_an_appimage_is_a_package_install() {
        use std::ffi::OsStr;
        assert!(package_install_on(true, None));
        assert!(package_install_on(true, Some(OsStr::new(""))));
        assert!(!package_install_on(true, Some(OsStr::new("/home/me/NexQ_3.6.0_amd64.AppImage"))));
        assert!(!package_install_on(false, None));
    }

    #[test]
    fn a_missing_update_entry_is_only_no_update_on_linux() {
        use tauri_plugin_updater::Error;
        let missing = [Error::TargetNotFound("linux-x86_64".into()), Error::TargetsNotFound(vec!["linux-x86_64-deb".into()])];
        for e in &missing {
            assert_eq!(no_update_entry_for_this_install(e), cfg!(target_os = "linux"));
        }
        // Any other failure of the check is still a failure.
        assert!(!no_update_entry_for_this_install(&Error::UnsupportedOs));
    }

    #[test]
    fn relaunch_after_install_on_quit_is_recognised() {
        assert!(is_post_update_quit([r"C:\NexQ\nexq.exe", POST_UPDATE_QUIT_ARG]));
        assert!(is_post_update_quit(vec![
            std::ffi::OsString::from("nexq.exe"),
            std::ffi::OsString::from("--flag"),
            std::ffi::OsString::from(POST_UPDATE_QUIT_ARG),
        ]));
    }

    #[test]
    fn normal_launch_and_restart_relaunch_are_not_post_update_quit() {
        assert!(!is_post_update_quit(["nexq.exe"]));
        assert!(!is_post_update_quit(Vec::<String>::new()));
        assert!(!is_post_update_quit(["nexq.exe", "--nexq-post-update-quit-later"]));
    }

    #[test]
    fn installs_when_everything_allows_it() {
        assert_eq!(quit_action(true, false, true, false, 0, false), QuitAction::Install);
    }

    #[test]
    fn exits_without_pending_update() {
        assert_eq!(quit_action(false, false, true, false, 0, false), QuitAction::Exit);
    }

    #[test]
    fn never_installs_during_a_meeting() {
        assert_eq!(quit_action(true, true, true, false, 0, false), QuitAction::Exit);
    }

    #[test]
    fn respects_automatic_updates_off() {
        assert_eq!(quit_action(true, false, false, false, 0, false), QuitAction::Exit);
    }

    #[test]
    fn skipped_version_is_not_installed() {
        assert_eq!(quit_action(true, false, true, true, 0, false), QuitAction::Exit);
    }

    #[test]
    fn waits_for_a_recording_still_saving() {
        assert_eq!(
            quit_action(true, false, true, false, 1, false),
            QuitAction::WaitForRecording
        );
    }

    #[test]
    fn exits_without_installing_if_recording_outlasts_the_wait() {
        assert_eq!(quit_action(true, false, true, false, 1, true), QuitAction::Exit);
    }

    #[test]
    fn installs_after_the_wait_once_recording_is_saved() {
        assert_eq!(quit_action(true, false, true, false, 0, true), QuitAction::Install);
    }
}
