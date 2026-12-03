//! Text the Rust side shows to people: the tray menu and the tray tooltip (NexQ sends no OS
//! notifications of its own yet; when it does, they go here too). English is the source text.
//! German, Spanish, French, Brazilian Portuguese, Simplified Chinese and Japanese are in
//! `translated`; every language function matches every `Msg`, so a new message does not compile
//! until all six have it. A language without a table (the "en-XA" pseudo language) shows English.
//! Backend error text stays English on purpose. The wording follows `src/i18n/termbase.json`.
//! No em or en dashes anywhere: the tooltip reads "NexQ: state" (zh-CN and ja: "NexQ · state").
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
        Msg::TipIdle => "NexQ: Idle",
        Msg::TipIdleWithText => "NexQ: Idle · {text}",
        Msg::TipRecording => "NexQ: Recording · {elapsed} elapsed",
        Msg::TipRecordingMicMuted => "NexQ: Recording (Mic Muted) · {elapsed} elapsed",
        Msg::TipRecordingOverlayHidden => "NexQ: Recording (Overlay Hidden) · {elapsed} elapsed",
        Msg::TipAiProcessing => "NexQ: AI Processing...",
        Msg::TipIndexing => "NexQ: Indexing files...",
        Msg::TipIndexingWithText => "NexQ: {text}",
    }
}

/// The translation of `msg` into `lang`, when there is one.
fn translated(lang: &str, msg: Msg) -> Option<&'static str> {
    match lang {
        "de" => Some(de(msg)),
        "es" => Some(es(msg)),
        "fr" => Some(fr(msg)),
        "pt-BR" => Some(pt_br(msg)),
        "zh-CN" => Some(zh_cn(msg)),
        "ja" => Some(ja(msg)),
        _ => None,
    }
}

fn de(msg: Msg) -> &'static str {
    match msg {
        Msg::OpenDashboard => "Dashboard öffnen",
        Msg::StartMeeting => "Meeting starten",
        Msg::StopMeeting => "Meeting beenden",
        Msg::ShowOverlay => "Overlay anzeigen",
        Msg::CopyAiAnswer => "Letzte KI-Antwort kopieren",
        Msg::CopyActionItems => "Aufgaben kopieren",
        Msg::CopySummary => "Zusammenfassung kopieren",
        Msg::CopyTranscript => "Transkript kopieren",
        Msg::HideFromScreenShare => "Bei Bildschirmfreigabe ausblenden",
        Msg::BringWindows => "Fenster auf diesen Bildschirm holen",
        Msg::Settings => "Einstellungen",
        Msg::Quit => "NexQ beenden",
        Msg::MuteMicrophone => "Mikrofon stummschalten",
        Msg::MuteSystemAudio => "Ton von diesem PC stummschalten",
        Msg::HideOverlay => "Overlay ausblenden",
        Msg::TipIdle => "NexQ: Inaktiv",
        Msg::TipIdleWithText => "NexQ: Inaktiv · {text}",
        Msg::TipRecording => "NexQ: Aufnahme · Dauer {elapsed}",
        Msg::TipRecordingMicMuted => "NexQ: Aufnahme (Mikrofon stumm) · Dauer {elapsed}",
        Msg::TipRecordingOverlayHidden => "NexQ: Aufnahme (Overlay ausgeblendet) · Dauer {elapsed}",
        Msg::TipAiProcessing => "NexQ: KI verarbeitet…",
        Msg::TipIndexing => "NexQ: Dateien werden indiziert…",
        Msg::TipIndexingWithText => "NexQ: {text}",
    }
}

fn es(msg: Msg) -> &'static str {
    match msg {
        Msg::OpenDashboard => "Abrir panel",
        Msg::StartMeeting => "Iniciar reunión",
        Msg::StopMeeting => "Detener reunión",
        Msg::ShowOverlay => "Mostrar superposición",
        Msg::CopyAiAnswer => "Copiar última respuesta de IA",
        Msg::CopyActionItems => "Copiar tareas",
        Msg::CopySummary => "Copiar resumen",
        Msg::CopyTranscript => "Copiar transcripción",
        Msg::HideFromScreenShare => "Ocultar al compartir pantalla",
        Msg::BringWindows => "Traer ventanas a esta pantalla",
        Msg::Settings => "Configuración",
        Msg::Quit => "Salir de NexQ",
        Msg::MuteMicrophone => "Silenciar micrófono",
        Msg::MuteSystemAudio => "Silenciar sonido de este PC",
        Msg::HideOverlay => "Ocultar superposición",
        Msg::TipIdle => "NexQ: Inactivo",
        Msg::TipIdleWithText => "NexQ: Inactivo · {text}",
        Msg::TipRecording => "NexQ: Grabación · duración {elapsed}",
        Msg::TipRecordingMicMuted => "NexQ: Grabación (micrófono silenciado) · duración {elapsed}",
        Msg::TipRecordingOverlayHidden => "NexQ: Grabación (superposición oculta) · duración {elapsed}",
        Msg::TipAiProcessing => "NexQ: IA procesando…",
        Msg::TipIndexing => "NexQ: Indexando archivos…",
        Msg::TipIndexingWithText => "NexQ: {text}",
    }
}

// French puts a no-break space (\u{a0}) before a colon.
fn fr(msg: Msg) -> &'static str {
    match msg {
        Msg::OpenDashboard => "Ouvrir le tableau de bord",
        Msg::StartMeeting => "Démarrer la réunion",
        Msg::StopMeeting => "Arrêter la réunion",
        Msg::ShowOverlay => "Afficher l'overlay",
        Msg::CopyAiAnswer => "Copier la dernière réponse IA",
        Msg::CopyActionItems => "Copier les tâches",
        Msg::CopySummary => "Copier le résumé",
        Msg::CopyTranscript => "Copier la transcription",
        Msg::HideFromScreenShare => "Masquer lors du partage d'écran",
        Msg::BringWindows => "Amener les fenêtres sur cet écran",
        Msg::Settings => "Paramètres",
        Msg::Quit => "Quitter NexQ",
        Msg::MuteMicrophone => "Couper le son du microphone",
        Msg::MuteSystemAudio => "Couper le son de ce PC",
        Msg::HideOverlay => "Masquer l'overlay",
        Msg::TipIdle => "NexQ\u{a0}: Inactif",
        Msg::TipIdleWithText => "NexQ\u{a0}: Inactif · {text}",
        Msg::TipRecording => "NexQ\u{a0}: Enregistrement · durée\u{a0}: {elapsed}",
        Msg::TipRecordingMicMuted => "NexQ\u{a0}: Enregistrement (microphone coupé) · durée\u{a0}: {elapsed}",
        Msg::TipRecordingOverlayHidden => "NexQ\u{a0}: Enregistrement (overlay masqué) · durée\u{a0}: {elapsed}",
        Msg::TipAiProcessing => "NexQ\u{a0}: traitement IA en cours…",
        Msg::TipIndexing => "NexQ\u{a0}: indexation des fichiers…",
        Msg::TipIndexingWithText => "NexQ\u{a0}: {text}",
    }
}

fn pt_br(msg: Msg) -> &'static str {
    match msg {
        Msg::OpenDashboard => "Abrir painel",
        Msg::StartMeeting => "Iniciar reunião",
        Msg::StopMeeting => "Parar reunião",
        Msg::ShowOverlay => "Mostrar sobreposição",
        Msg::CopyAiAnswer => "Copiar última resposta de IA",
        Msg::CopyActionItems => "Copiar tarefas",
        Msg::CopySummary => "Copiar resumo",
        Msg::CopyTranscript => "Copiar transcrição",
        Msg::HideFromScreenShare => "Ocultar no compartilhamento de tela",
        Msg::BringWindows => "Trazer janelas para esta tela",
        Msg::Settings => "Configurações",
        Msg::Quit => "Sair do NexQ",
        Msg::MuteMicrophone => "Silenciar microfone",
        Msg::MuteSystemAudio => "Silenciar som deste PC",
        Msg::HideOverlay => "Ocultar sobreposição",
        Msg::TipIdle => "NexQ: Inativo",
        Msg::TipIdleWithText => "NexQ: Inativo · {text}",
        Msg::TipRecording => "NexQ: Gravação · duração {elapsed}",
        Msg::TipRecordingMicMuted => "NexQ: Gravação (microfone silenciado) · duração {elapsed}",
        Msg::TipRecordingOverlayHidden => "NexQ: Gravação (sobreposição oculta) · duração {elapsed}",
        Msg::TipAiProcessing => "NexQ: IA processando…",
        Msg::TipIndexing => "NexQ: Indexando arquivos…",
        Msg::TipIndexingWithText => "NexQ: {text}",
    }
}

// zh-CN and ja write " · " after the product name instead of a colon, so no full-width colon
// has to sit next to the Latin word.
fn zh_cn(msg: Msg) -> &'static str {
    match msg {
        Msg::OpenDashboard => "打开仪表板",
        Msg::StartMeeting => "开始会议",
        Msg::StopMeeting => "停止会议",
        Msg::ShowOverlay => "显示悬浮窗",
        Msg::CopyAiAnswer => "复制上一条 AI 回答",
        Msg::CopyActionItems => "复制行动项",
        Msg::CopySummary => "复制摘要",
        Msg::CopyTranscript => "复制转录文本",
        Msg::HideFromScreenShare => "共享屏幕时隐藏",
        Msg::BringWindows => "将窗口移到此屏幕",
        Msg::Settings => "设置",
        Msg::Quit => "退出 NexQ",
        Msg::MuteMicrophone => "麦克风静音",
        Msg::MuteSystemAudio => "此电脑的声音静音",
        Msg::HideOverlay => "隐藏悬浮窗",
        Msg::TipIdle => "NexQ · 空闲",
        Msg::TipIdleWithText => "NexQ · 空闲 · {text}",
        Msg::TipRecording => "NexQ · 录音中 · 已录 {elapsed}",
        Msg::TipRecordingMicMuted => "NexQ · 录音中（麦克风已静音）· 已录 {elapsed}",
        Msg::TipRecordingOverlayHidden => "NexQ · 录音中（悬浮窗已隐藏）· 已录 {elapsed}",
        Msg::TipAiProcessing => "NexQ · AI 处理中…",
        Msg::TipIndexing => "NexQ · 正在索引文件…",
        Msg::TipIndexingWithText => "NexQ · {text}",
    }
}

fn ja(msg: Msg) -> &'static str {
    match msg {
        Msg::OpenDashboard => "ダッシュボードを開く",
        Msg::StartMeeting => "会議を開始",
        Msg::StopMeeting => "会議を停止",
        Msg::ShowOverlay => "オーバーレイを表示",
        Msg::CopyAiAnswer => "直前のAI回答をコピー",
        Msg::CopyActionItems => "アクションアイテムをコピー",
        Msg::CopySummary => "要約をコピー",
        Msg::CopyTranscript => "文字起こしをコピー",
        Msg::HideFromScreenShare => "画面共有で非表示",
        Msg::BringWindows => "ウィンドウをこの画面に移動",
        Msg::Settings => "設定",
        Msg::Quit => "NexQを終了",
        Msg::MuteMicrophone => "マイクをミュート",
        Msg::MuteSystemAudio => "このPCの音声をミュート",
        Msg::HideOverlay => "オーバーレイを非表示",
        Msg::TipIdle => "NexQ · 待機中",
        Msg::TipIdleWithText => "NexQ · 待機中 · {text}",
        Msg::TipRecording => "NexQ · 録音中 · {elapsed}経過",
        Msg::TipRecordingMicMuted => "NexQ · 録音中（マイクをミュート中）· {elapsed}経過",
        Msg::TipRecordingOverlayHidden => "NexQ · 録音中（オーバーレイ非表示）· {elapsed}経過",
        Msg::TipAiProcessing => "NexQ · AI処理中…",
        Msg::TipIndexing => "NexQ · ファイルをインデックス中…",
        Msg::TipIndexingWithText => "NexQ · {text}",
    }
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
    ];

    const TRANSLATED: &[&str] = &["de", "es", "fr", "pt-BR", "zh-CN", "ja"];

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
    fn every_language_text_is_filled_in() {
        let _g = LOCK.lock().unwrap();
        for lang in TRANSLATED {
            set_language(lang);
            assert_eq!(text(Msg::Quit), translated(lang, Msg::Quit).unwrap());
            assert_eq!(
                fmt(Msg::TipRecording, &[("elapsed", "01:02")]),
                translated(lang, Msg::TipRecording).unwrap().replace("{elapsed}", "01:02")
            );
        }
        set_language("en");
    }

    #[test]
    fn every_message_has_english_text_and_placeholders_are_filled() {
        let _g = LOCK.lock().unwrap();
        for lang in ["en", "de", "es", "fr", "pt-BR", "zh-CN", "ja"] {
            set_language(lang);
            for msg in [
                Msg::TipIdleWithText,
                Msg::TipRecording,
                Msg::TipRecordingMicMuted,
                Msg::TipRecordingOverlayHidden,
                Msg::TipIndexingWithText,
            ] {
                let out = fmt(msg, &[("text", "x"), ("elapsed", "00:01")]);
                assert!(!out.contains('{'), "{lang} {msg:?} left a placeholder: {out}");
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
            let _exhaustive = match msg {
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
                | Msg::TipIndexingWithText => (),
            };
            assert!(seen.insert(*msg as usize), "{msg:?} is listed twice");
        }
        assert_eq!(seen.len(), 23);
    }

    #[test]
    fn every_translated_language_has_every_message() {
        for lang in TRANSLATED {
            assert!(KNOWN_LANGUAGES.contains(lang), "{lang} is not a known language");
            for msg in ALL {
                let t = translated(lang, *msg).unwrap_or_else(|| panic!("{lang} has no text for {msg:?}"));
                assert!(!t.trim().is_empty(), "{lang} {msg:?} is empty");
                // "NexQ: {text}" is the same in several languages by design.
                if *msg != Msg::TipIndexingWithText {
                    assert_ne!(t, english(*msg), "{lang} {msg:?} is still the English text");
                }
            }
        }
        assert!(translated("en", Msg::Quit).is_none());
        assert!(translated("en-XA", Msg::Quit).is_none());
    }

    fn placeholders(s: &str) -> Vec<&'static str> {
        ["{text}", "{elapsed}"].into_iter().filter(|p| s.contains(p)).collect()
    }

    #[test]
    fn placeholders_survive_in_every_language() {
        for lang in TRANSLATED {
            for msg in ALL {
                let t = translated(lang, *msg).unwrap();
                assert_eq!(placeholders(t), placeholders(english(*msg)), "{lang} {msg:?}: {t}");
                let stripped = t.replace("{text}", "").replace("{elapsed}", "");
                assert!(!stripped.contains('{') && !stripped.contains('}'), "{lang} {msg:?} has a stray brace: {t}");
            }
        }
    }

    #[test]
    fn no_em_or_en_dashes_anywhere() {
        for msg in ALL {
            let en = english(*msg);
            assert!(!en.contains('\u{2014}') && !en.contains('\u{2013}'), "english {msg:?}: {en}");
            for lang in TRANSLATED {
                let t = translated(lang, *msg).unwrap();
                assert!(!t.contains('\u{2014}') && !t.contains('\u{2013}'), "{lang} {msg:?}: {t}");
            }
        }
    }

    #[test]
    fn the_tooltip_names_the_product_first() {
        for lang in TRANSLATED {
            for msg in [Msg::TipIdle, Msg::TipRecording, Msg::TipAiProcessing, Msg::TipIndexing] {
                assert!(translated(lang, msg).unwrap().starts_with("NexQ"), "{lang} {msg:?}");
            }
        }
    }
}
