//! IPC for voice dictation and voice questions (`crate::voice`).
//!
//! Every command that may make or close a window is async: a window made from a synchronous
//! command (which runs on the main thread) deadlocks on Windows.

use tauri::{command, AppHandle};

use crate::user_error::UserError;
use crate::voice::{self, ask, insert, keys::KeyEvent, windows, Mode, VoiceSettings, VoiceStatus};

/// Settings > Voice changed (and once at start, from the launcher).
#[command]
pub async fn set_voice_settings(settings: VoiceSettings, app: AppHandle) {
    voice::apply_settings(&app, settings);
}

/// A voice key went down (`pressed`) or up: from the global-shortcut plugin in the launcher.
#[command]
pub async fn voice_key(mode: Mode, pressed: bool, app: AppHandle) {
    voice::key(&app, mode, if pressed { KeyEvent::Press } else { KeyEvent::Release });
}

/// Start or stop listening (a click on the pill, the mic button of the question window).
#[command]
pub async fn voice_toggle(mode: Mode, app: AppHandle) {
    voice::toggle(&app, mode);
}

/// Drop the take being recorded or transcribed.
#[command]
pub async fn voice_cancel(app: AppHandle) {
    voice::cancel(&app);
}

#[command]
pub fn get_voice_status() -> VoiceStatus {
    voice::status()
}

/// The part of the pill window that is drawn (the rest lets clicks through).
#[command]
pub async fn voice_pill_hit_area(area: windows::HitArea, app: AppHandle) {
    windows::set_hit_area(&app, area);
}

/// A typed question (or follow-up) from the question window. Returns its request id.
#[command]
pub fn voice_ask_send(text: String, app: AppHandle) -> Result<String, UserError> {
    ask::ask(&app, &text, false, voice::settings().ask_options)
}

#[command]
pub fn voice_ask_conversation() -> Vec<ask::Turn> {
    ask::snapshot()
}

/// Stop the answer being written.
#[command]
pub fn voice_ask_stop() {
    ask::cancel();
}

/// Start a new conversation.
#[command]
pub async fn voice_ask_reset(app: AppHandle) {
    ask::reset(&app);
}

/// Close the question window (the conversation stays for the next time it opens).
#[command]
pub async fn voice_ask_close(app: AppHandle) {
    if matches!(voice::status(), VoiceStatus::Listening { mode: Mode::Ask } | VoiceStatus::Transcribing { mode: Mode::Ask }) {
        voice::cancel(&app);
    }
    windows::close_ask(&app);
}

/// "Insert": close the question window and paste `text` into the app that gets the focus back.
#[command]
pub async fn voice_insert_text(text: String, app: AppHandle) -> Result<insert::Delivered, UserError> {
    windows::close_ask(&app);
    // The focus goes back to the previous window first.
    tokio::time::sleep(std::time::Duration::from_millis(220)).await;
    insert::deliver(&text, true, std::time::Instant::now()).await.map(|(d, _)| d).map_err(|e| UserError::because("voice.clipboardFailed", e))
}

/// Whether NexQ can press the paste keys on this desktop, and how.
#[command]
pub async fn voice_paste_support() -> insert::PasteSupport {
    insert::support().await
}

/// Ask the desktop for the paste permission now (Wayland), instead of at the first dictation.
#[command]
pub async fn voice_prepare_paste() -> Result<bool, UserError> {
    insert::prepare().await.map_err(|e| UserError::because("voice.pastePermission", e))
}
