//! Text the Rust side shows to people outside the windows: the tray menu, the tray tooltip, the titles of the native
//! file pickers and of the meeting-detected window (NexQ sends no OS notifications of its own yet; when it does, they go
//! here too). English is the source text.
//!
//! The text lives in `src/i18n/locales/<code>/tray.json`, next to the other catalogs, and `build.rs`
//! turns every `tray.json` and `language.json` into a table at build time (`tray_catalog.rs` in
//! OUT_DIR). Adding a language is adding its folder: nothing here changes. English must have every
//! `Msg` (a test checks it); another language may have only some, and a message it lacks shows in
//! English. A language without a table (the "en-XA" pseudo language) shows English.
//! Error and status text the windows show comes from `src/i18n/locales/<code>/backend.json` instead (see `user_error.rs`).
//! The wording follows `src/i18n/termbase.json`.
//! No em or en dashes anywhere: the tooltip reads "NexQ: state" (zh-CN and ja: "NexQ · state").
//!
//! The window sets the language with the `set_ui_language` command whenever the saved
//! language changes, and the tray rebuilds its menu from here.

use std::sync::RwLock;

include!(concat!(env!("OUT_DIR"), "/tray_catalog.rs"));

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
    // Tooltip. `{{elapsed}}` and `{{text}}` are filled in by `fmt`.
    TipIdle,
    TipIdleWithText,
    TipRecording,
    TipRecordingMicMuted,
    TipRecordingOverlayHidden,
    TipAiProcessing,
    TipIndexing,
    TipIndexingWithText,
    // Titles of the native file and folder pickers the backend opens.
    DialogAddMeeting,
    DialogMediaFilter,
    DialogExportFolder,
    // Title of the window that offers to start a meeting NexQ detected.
    WindowMeetingDetected,
    // Title of the floating dictation pill (no taskbar button; screen readers and the window list read it).
    WindowVoicePill,
    // Title of the voice question window.
    WindowVoiceAsk,
}

impl Msg {
    /// The key of this message in every `tray.json`. The match is exhaustive: a new `Msg` does not
    /// compile until it has a key (and `tray.json` in English must then have its text).
    pub fn key(self) -> &'static str {
        match self {
            Msg::OpenDashboard => "openDashboard",
            Msg::StartMeeting => "startMeeting",
            Msg::StopMeeting => "stopMeeting",
            Msg::ShowOverlay => "showOverlay",
            Msg::CopyAiAnswer => "copyAiAnswer",
            Msg::CopyActionItems => "copyActionItems",
            Msg::CopySummary => "copySummary",
            Msg::CopyTranscript => "copyTranscript",
            Msg::HideFromScreenShare => "hideFromScreenShare",
            Msg::BringWindows => "bringWindows",
            Msg::Settings => "settings",
            Msg::Quit => "quit",
            Msg::MuteMicrophone => "muteMicrophone",
            Msg::MuteSystemAudio => "muteSystemAudio",
            Msg::HideOverlay => "hideOverlay",
            Msg::TipIdle => "tipIdle",
            Msg::TipIdleWithText => "tipIdleWithText",
            Msg::TipRecording => "tipRecording",
            Msg::TipRecordingMicMuted => "tipRecordingMicMuted",
            Msg::TipRecordingOverlayHidden => "tipRecordingOverlayHidden",
            Msg::TipAiProcessing => "tipAiProcessing",
            Msg::TipIndexing => "tipIndexing",
            Msg::TipIndexingWithText => "tipIndexingWithText",
            Msg::DialogAddMeeting => "dialogAddMeeting",
            Msg::DialogMediaFilter => "dialogMediaFilter",
            Msg::DialogExportFolder => "dialogExportFolder",
            Msg::WindowMeetingDetected => "windowMeetingDetected",
            Msg::WindowVoicePill => "windowVoicePill",
            Msg::WindowVoiceAsk => "windowVoiceAsk",
        }
    }
}

type Tables<'a> = &'a [(&'a str, &'a [(&'a str, &'a str)])];

/// The text of `key` in `lang`, when that language's tray.json has it.
fn lookup<'a>(tables: Tables<'a>, lang: &str, key: &str) -> Option<&'a str> {
    let (_, table) = tables.iter().find(|(code, _)| *code == lang)?;
    table.iter().find(|(k, _)| *k == key).map(|(_, text)| *text)
}

/// `msg` in `lang`, else in English, else its key (a bug the tests catch: English has every message).
fn resolve<'a>(tables: Tables<'a>, lang: &str, msg: Msg) -> &'a str {
    lookup(tables, lang, msg.key())
        .or_else(|| lookup(tables, "en", msg.key()))
        .unwrap_or_else(|| msg.key())
}

#[cfg(test)]
fn english(msg: Msg) -> &'static str {
    resolve(TRAY_TEXT, "en", msg)
}

/// The translation of `msg` into `lang`, when there is one.
#[cfg(test)]
fn translated(lang: &str, msg: Msg) -> Option<&'static str> {
    if lang == "en" {
        return None;
    }
    lookup(TRAY_TEXT, lang, msg.key())
}

static LANGUAGE: RwLock<String> = RwLock::new(String::new());

/// Set the UI language. An unknown code means English. Returns the code now in effect.
pub fn set_language(code: &str) -> String {
    let code = code.trim();
    let next = if KNOWN_LANGUAGES.contains(&code) { code } else { "en" };
    if let Ok(mut lang) = LANGUAGE.write() {
        *lang = next.to_string();
    }
    next.to_string()
}

/// Sets the language from the saved `uiLanguage` setting (`config.json`) when the app starts, so the tray, the
/// window titles and the dialogs are in the right language before any window has loaded and called
/// `set_ui_language`. A config saved before the setting existed has no such key, and a missing, unknown or
/// non-text value is English, as it is in the window.
pub fn seed_language(saved: Option<&serde_json::Value>) -> String {
    set_language(saved.and_then(|v| v.as_str()).unwrap_or(""))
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
    resolve(TRAY_TEXT, &language(), msg).to_string()
}

/// `text(msg)` with `{{name}}` placeholders replaced.
pub fn fmt(msg: Msg, args: &[(&str, &str)]) -> String {
    let mut out = text(msg);
    for (name, value) in args {
        out = out.replace(&format!("{{{{{name}}}}}"), value);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Mutex;

    // The language is process-wide: tests that change it run one at a time.
    static LOCK: Mutex<()> = Mutex::new(());

    const ALL: &[Msg] = &[
        Msg::OpenDashboard,
        Msg::StartMeeting,
        Msg::StopMeeting,
        Msg::ShowOverlay,
        Msg::CopyAiAnswer,
        Msg::CopyActionItems,
        Msg::CopySummary,
        Msg::CopyTranscript,
        Msg::HideFromScreenShare,
        Msg::BringWindows,
        Msg::Settings,
        Msg::Quit,
        Msg::MuteMicrophone,
        Msg::MuteSystemAudio,
        Msg::HideOverlay,
        Msg::TipIdle,
        Msg::TipIdleWithText,
        Msg::TipRecording,
        Msg::TipRecordingMicMuted,
        Msg::TipRecordingOverlayHidden,
        Msg::TipAiProcessing,
        Msg::TipIndexing,
        Msg::TipIndexingWithText,
        Msg::DialogAddMeeting,
        Msg::DialogMediaFilter,
        Msg::DialogExportFolder,
        Msg::WindowMeetingDetected,
        Msg::WindowVoicePill,
        Msg::WindowVoiceAsk,
    ];

    /// The languages other than English that have a tray.json (any number of messages).
    fn other_languages() -> Vec<&'static str> {
        TRAY_TEXT.iter().map(|(code, _)| *code).filter(|c| *c != "en").collect()
    }

    /// The languages that shipped with a complete table. A new language may be partial.
    const SHIPPED_COMPLETE: &[&str] = &["de", "es", "fr", "pt-BR", "zh-CN", "ja", "ru"];

    #[test]
    fn the_saved_language_is_used_at_startup_and_an_old_config_means_english() {
        let _g = LOCK.lock().unwrap();
        // A config saved by an older version: no `uiLanguage` key at all.
        let old: serde_json::Value = serde_json::from_str(r#"{"theme":"dark","modelIdleMinutes":10}"#).unwrap();
        assert_eq!(seed_language(old.get("uiLanguage")), "en");
        assert_eq!(text(Msg::Settings), "Settings");
        assert_eq!(text(Msg::WindowMeetingDetected), "NexQ: meeting detected");
        // A config saved with German.
        let german: serde_json::Value = serde_json::from_str(r#"{"theme":"dark","uiLanguage":"de"}"#).unwrap();
        assert_eq!(seed_language(german.get("uiLanguage")), "de");
        assert_eq!(text(Msg::Settings), "Einstellungen");
        assert_eq!(text(Msg::WindowMeetingDetected), "NexQ: Meeting erkannt");
        // A value that is not a language NexQ has, or not text, falls back to English.
        assert_eq!(seed_language(Some(&serde_json::json!("xx"))), "en");
        assert_eq!(seed_language(Some(&serde_json::json!(5))), "en");
        set_language("en");
    }

    #[test]
    fn english_is_the_text_the_tray_always_had() {
        let _g = LOCK.lock().unwrap();
        set_language("en");
        assert_eq!(text(Msg::OpenDashboard), "Open Dashboard");
        assert_eq!(text(Msg::Quit), "Quit NexQ");
        assert_eq!(fmt(Msg::TipIdleWithText, &[("text", "3 meetings")]), "NexQ: Idle · 3 meetings");
        assert_eq!(
            fmt(Msg::TipRecordingMicMuted, &[("elapsed", "01:02")]),
            "NexQ: Recording (Mic Muted) · 01:02 elapsed"
        );
    }

    #[test]
    fn the_file_picker_titles_follow_the_language() {
        let _g = LOCK.lock().unwrap();
        set_language("en");
        assert_eq!(text(Msg::DialogAddMeeting), "Add a meeting from a recording");
        assert_eq!(text(Msg::DialogMediaFilter), "Audio and video");
        assert_eq!(text(Msg::DialogExportFolder), "Choose a folder for exported meetings");
        set_language("fr");
        assert_eq!(text(Msg::DialogMediaFilter), "Audio et vidéo");
        set_language("en");
    }

    #[test]
    fn an_unknown_language_means_english() {
        let _g = LOCK.lock().unwrap();
        assert_eq!(set_language("xx"), "en");
        assert_eq!(text(Msg::Settings), "Settings");
        assert_eq!(set_language("de"), "de");
        assert_eq!(text(Msg::Settings), "Einstellungen");
        // The pseudo language has no table here: English shows.
        assert_eq!(set_language("en-XA"), "en-XA");
        assert_eq!(text(Msg::Settings), "Settings");
        set_language("en");
    }

    #[test]
    fn the_known_languages_are_the_locale_folders() {
        assert_eq!(KNOWN_LANGUAGES[0], "en");
        assert!(KNOWN_LANGUAGES.contains(&"en-XA"));
        for code in SHIPPED_COMPLETE {
            assert!(KNOWN_LANGUAGES.contains(code), "{code} is not a known language");
        }
        // Every folder with a language.json is known, and nothing else is (but the pseudo language).
        let locales = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../src/i18n/locales");
        let mut folders: Vec<String> = std::fs::read_dir(locales)
            .unwrap()
            .filter_map(|e| e.ok())
            .filter(|e| e.path().join("language.json").is_file())
            .map(|e| e.file_name().to_string_lossy().to_string())
            .collect();
        folders.push("en-XA".to_string());
        let mut known: Vec<String> = KNOWN_LANGUAGES.iter().map(|s| s.to_string()).collect();
        folders.sort();
        known.sort();
        assert_eq!(known, folders);
        for (code, _) in TRAY_TEXT {
            assert!(KNOWN_LANGUAGES.contains(code), "{code} has a tray.json but no language.json");
        }
    }

    #[test]
    fn the_shipped_languages_show_their_own_text() {
        let _g = LOCK.lock().unwrap();
        for lang in SHIPPED_COMPLETE {
            set_language(lang);
            assert_eq!(text(Msg::Quit), translated(lang, Msg::Quit).unwrap());
            assert_eq!(
                fmt(Msg::TipRecording, &[("elapsed", "01:02")]),
                translated(lang, Msg::TipRecording).unwrap().replace("{{elapsed}}", "01:02")
            );
        }
        set_language("en");
    }

    #[test]
    fn every_message_has_english_text_and_placeholders_are_filled() {
        let _g = LOCK.lock().unwrap();
        let mut langs = vec!["en"];
        langs.extend(other_languages());
        for lang in langs {
            set_language(lang);
            for msg in [
                Msg::TipIdleWithText,
                Msg::TipRecording,
                Msg::TipRecordingMicMuted,
                Msg::TipRecordingOverlayHidden,
                Msg::TipIndexingWithText,
            ] {
                let out = fmt(msg, &[("text", "x"), ("elapsed", "00:01")]);
                assert!(!out.contains('{') && !out.contains('}'), "{lang} {msg:?} left a placeholder: {out}");
            }
        }
        set_language("en");
    }

    /// A message added to `Msg` but not to `ALL` fails to compile here (the match is exhaustive),
    /// and a message listed twice or missing from the count fails the asserts.
    #[test]
    fn the_list_of_all_messages_is_complete() {
        let mut seen = std::collections::HashSet::new();
        for msg in ALL {
            match msg {
                Msg::OpenDashboard
                | Msg::StartMeeting
                | Msg::StopMeeting
                | Msg::ShowOverlay
                | Msg::CopyAiAnswer
                | Msg::CopyActionItems
                | Msg::CopySummary
                | Msg::CopyTranscript
                | Msg::HideFromScreenShare
                | Msg::BringWindows
                | Msg::Settings
                | Msg::Quit
                | Msg::MuteMicrophone
                | Msg::MuteSystemAudio
                | Msg::HideOverlay
                | Msg::TipIdle
                | Msg::TipIdleWithText
                | Msg::TipRecording
                | Msg::TipRecordingMicMuted
                | Msg::TipRecordingOverlayHidden
                | Msg::TipAiProcessing
                | Msg::TipIndexing
                | Msg::TipIndexingWithText
                | Msg::DialogAddMeeting
                | Msg::DialogMediaFilter
                | Msg::DialogExportFolder
                | Msg::WindowMeetingDetected
                | Msg::WindowVoicePill
                | Msg::WindowVoiceAsk => (),
            };
            assert!(seen.insert(*msg as usize), "{msg:?} is listed twice");
        }
        assert_eq!(seen.len(), 29);
    }

    #[test]
    fn english_has_text_for_every_message_and_nothing_else() {
        let keys: Vec<&str> = ALL.iter().map(|m| m.key()).collect();
        let unique: std::collections::HashSet<_> = keys.iter().collect();
        assert_eq!(unique.len(), keys.len(), "two messages share a key");
        for msg in ALL {
            let t = lookup(TRAY_TEXT, "en", msg.key()).unwrap_or_else(|| panic!("en/tray.json has no text for {msg:?} ({})", msg.key()));
            assert!(!t.trim().is_empty(), "{msg:?} is empty in English");
        }
        let (_, en) = TRAY_TEXT.iter().find(|(c, _)| *c == "en").unwrap();
        for (key, _) in en.iter() {
            assert!(keys.contains(key), "en/tray.json has \"{key}\", which is no message");
        }
    }

    #[test]
    fn a_language_may_have_only_some_messages() {
        let _g = LOCK.lock().unwrap();
        // The shipped languages are complete.
        for lang in SHIPPED_COMPLETE {
            for msg in ALL {
                let t = translated(lang, *msg).unwrap_or_else(|| panic!("{lang} has no text for {msg:?}"));
                assert!(!t.trim().is_empty(), "{lang} {msg:?} is empty");
                // "NexQ: {{text}}" is the same in several languages by design.
                if *msg != Msg::TipIndexingWithText {
                    assert_ne!(t, english(*msg), "{lang} {msg:?} is still the English text");
                }
            }
        }
        // Whatever a language has uses a key that is a message, and missing ones fall back to English.
        let partial: Tables = &[("en", &[("quit", "Quit NexQ"), ("settings", "Settings")]), ("xx", &[("quit", "Salir")])];
        assert_eq!(resolve(partial, "xx", Msg::Quit), "Salir");
        assert_eq!(resolve(partial, "xx", Msg::Settings), "Settings");
        assert_eq!(resolve(partial, "yy", Msg::Quit), "Quit NexQ");
        assert_eq!(resolve(partial, "en", Msg::Quit), "Quit NexQ");
        let keys: Vec<&str> = ALL.iter().map(|m| m.key()).collect();
        for (code, table) in TRAY_TEXT {
            for (key, _) in table.iter() {
                assert!(keys.contains(key), "{code}/tray.json has \"{key}\", which is no message");
            }
        }
        assert!(translated("en", Msg::Quit).is_none());
        assert!(translated("en-XA", Msg::Quit).is_none());
    }

    /// The `{{name}}` placeholders of a text, sorted.
    fn placeholders(s: &str) -> Vec<String> {
        let mut found: Vec<String> = Vec::new();
        let mut rest = s;
        while let Some(start) = rest.find("{{") {
            let Some(len) = rest[start..].find("}}") else { break };
            found.push(rest[start..start + len + 2].to_string());
            rest = &rest[start + len + 2..];
        }
        found.sort();
        found
    }

    #[test]
    fn placeholders_survive_in_every_language() {
        for lang in other_languages() {
            for msg in ALL {
                let Some(t) = translated(lang, *msg) else { continue };
                assert_eq!(placeholders(t), placeholders(english(*msg)), "{lang} {msg:?}: {t}");
                let mut stripped = t.to_string();
                for p in placeholders(t) {
                    stripped = stripped.replace(&p, "");
                }
                assert!(!stripped.contains('{') && !stripped.contains('}'), "{lang} {msg:?} has a stray brace: {t}");
            }
        }
    }

    #[test]
    fn no_em_or_en_dashes_anywhere() {
        for (code, table) in TRAY_TEXT {
            for (key, t) in table.iter() {
                assert!(!t.contains('\u{2014}') && !t.contains('\u{2013}'), "{code} {key}: {t}");
            }
        }
    }

    #[test]
    fn the_tooltip_names_the_product_first() {
        for lang in other_languages() {
            for msg in [Msg::TipIdle, Msg::TipRecording, Msg::TipAiProcessing, Msg::TipIndexing] {
                if let Some(t) = translated(lang, msg) {
                    assert!(t.starts_with("NexQ"), "{lang} {msg:?}");
                }
            }
        }
    }
}
