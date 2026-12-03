//! Text the Rust side shows to people: the tray menu and the tray tooltip (NexQ sends no OS
//! notifications of its own yet; when it does, they go here too). English is the source text.
//! Other languages are added to `translated` (phase 2 of localization); a language or a message
//! without a translation shows English. Backend error text stays English on purpose.
//!
//! The window sets the language with the `set_ui_language` command whenever the saved
//! language changes, and the tray rebuilds its menu from here.

use std::sync::RwLock;

/// Every message the tray can show.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Msg {
    OpenDashboard,
    StartMeeting,
    StopMeeting,
    ShowOverlay,
    CopyAiAnswer,
    CopyActionItems,
    CopySummary,
    CopyTranscript,
    HideFromScreenShare,
    BringWindows,
    Settings,
    Quit,
    MuteMicrophone,
    MuteSystemAudio,
    HideOverlay,
    // Tooltip. `{elapsed}` and `{text}` are filled in by `fmt`.
    TipIdle,
    TipIdleWithText,
    TipRecording,
    TipRecordingMicMuted,
    TipRecordingOverlayHidden,
    TipAiProcessing,
    TipIndexing,
    TipIndexingWithText,
}

fn english(msg: Msg) -> &'static str {
    match msg {
        Msg::OpenDashboard => "Open Dashboard",
        Msg::StartMeeting => "Start Meeting",
        Msg::StopMeeting => "Stop Meeting",
        Msg::ShowOverlay => "Show Overlay",
        Msg::CopyAiAnswer => "Copy Last AI Answer",
        Msg::CopyActionItems => "Copy Action Items",
        Msg::CopySummary => "Copy Summary",
        Msg::CopyTranscript => "Copy Transcript",
        Msg::HideFromScreenShare => "Hide from Screen Share",
        Msg::BringWindows => "Bring windows to this screen",
        Msg::Settings => "Settings",
        Msg::Quit => "Quit NexQ",
        Msg::MuteMicrophone => "Mute Microphone",
        Msg::MuteSystemAudio => "Mute System Audio",
        Msg::HideOverlay => "Hide Overlay",
        Msg::TipIdle => "NexQ — Idle",
        Msg::TipIdleWithText => "NexQ — Idle · {text}",
        Msg::TipRecording => "NexQ — Recording · {elapsed} elapsed",
        Msg::TipRecordingMicMuted => "NexQ — Recording (Mic Muted) · {elapsed} elapsed",
        Msg::TipRecordingOverlayHidden => "NexQ — Recording (Overlay Hidden) · {elapsed} elapsed",
        Msg::TipAiProcessing => "NexQ — AI Processing...",
        Msg::TipIndexing => "NexQ — Indexing files...",
        Msg::TipIndexingWithText => "NexQ — {text}",
    }
}

/// The translation of `msg` into `lang`, when there is one. Phase 2 fills this in.
fn translated(_lang: &str, _msg: Msg) -> Option<&'static str> {
    None
}

static LANGUAGE: RwLock<String> = RwLock::new(String::new());

/// Languages the window may ask for. Anything else (and "en") means English.
pub const KNOWN_LANGUAGES: &[&str] = &["en", "de", "es", "fr", "pt-BR", "zh-CN", "ja", "en-XA"];

/// Set the UI language. An unknown code means English. Returns the code now in effect.
pub fn set_language(code: &str) -> String {
    let code = code.trim();
    let next = if KNOWN_LANGUAGES.contains(&code) { code } else { "en" };
    if let Ok(mut lang) = LANGUAGE.write() {
        *lang = next.to_string();
    }
    next.to_string()
}

/// The language in effect ("en" until the window says otherwise).
pub fn language() -> String {
    LANGUAGE
        .read()
        .map(|l| if l.is_empty() { "en".to_string() } else { l.clone() })
        .unwrap_or_else(|_| "en".to_string())
}

/// The text of `msg` in the current language (English when it has no translation).
pub fn text(msg: Msg) -> String {
    let lang = language();
    translated(&lang, msg).unwrap_or_else(|| english(msg)).to_string()
}

/// `text(msg)` with `{name}` placeholders replaced.
pub fn fmt(msg: Msg, args: &[(&str, &str)]) -> String {
    let mut out = text(msg);
    for (name, value) in args {
        out = out.replace(&format!("{{{name}}}"), value);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Mutex;

    // The language is process-wide: tests that change it run one at a time.
    static LOCK: Mutex<()> = Mutex::new(());

    #[test]
    fn english_is_the_text_the_tray_always_had() {
        let _g = LOCK.lock().unwrap();
        set_language("en");
        assert_eq!(text(Msg::OpenDashboard), "Open Dashboard");
        assert_eq!(text(Msg::Quit), "Quit NexQ");
        assert_eq!(fmt(Msg::TipIdleWithText, &[("text", "3 meetings")]), "NexQ — Idle · 3 meetings");
        assert_eq!(
            fmt(Msg::TipRecordingMicMuted, &[("elapsed", "01:02")]),
            "NexQ — Recording (Mic Muted) · 01:02 elapsed"
        );
    }

    #[test]
    fn an_unknown_language_means_english() {
        let _g = LOCK.lock().unwrap();
        assert_eq!(set_language("xx"), "en");
        assert_eq!(set_language("de"), "de");
        // No German text yet: the English text shows.
        assert_eq!(text(Msg::Settings), "Settings");
        set_language("en");
    }

    #[test]
    fn every_message_has_english_text_and_placeholders_are_filled() {
        let _g = LOCK.lock().unwrap();
        set_language("en");
        for msg in [
            Msg::TipIdleWithText,
            Msg::TipRecording,
            Msg::TipRecordingMicMuted,
            Msg::TipRecordingOverlayHidden,
            Msg::TipIndexingWithText,
        ] {
            let out = fmt(msg, &[("text", "x"), ("elapsed", "00:01")]);
            assert!(!out.contains('{'), "{msg:?} left a placeholder: {out}");
        }
    }
}
