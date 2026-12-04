//! A message for the person using NexQ, sent as a code the window translates.
//!
//! A command that can fail in a way the user sees (a meeting that will not start, a model that
//! will not download) returns `Result<T, UserError>`. It reaches the window as
//! `{ code, params, message }`:
//!
//! - `code` names the text in `src/i18n/locales/<lang>/backend.json` (`"context.pdfParser"`; the
//!   nested JSON keys joined with dots). The window turns it into the user's language
//!   (`src/lib/backendMessage.ts`).
//! - `params` fill the `{{placeholders}}` of that text. A number named `count` picks the plural
//!   form (`code_one`, `code_other`).
//! - `message` is the English text, made here from the same English catalog, so the sentence is
//!   written once. The window shows it for a code it does not know and the log keeps it.
//!
//! An error without a code (`UserError::from(String)`, which `?` makes from any `String` error)
//! has an empty `code` and its text only in `message`: it shows as is, in English. That is how
//! a command moves over one error at a time: change its error type, and the `String` errors it
//! already returns keep working.
//!
//! Text for people that only Rust shows (the tray, the file picker titles, the title of the
//! meeting-detected window) is in `src/i18n/locales/<lang>/tray.json` (`crate::tray::catalog`).
//! Text only for the log stays English and is not a `UserError`.

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

include!(concat!(env!("OUT_DIR"), "/backend_catalog.rs"));

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct UserError {
    /// The key of the text in `backend.json`, or empty for an error that only has English text.
    pub code: String,
    /// The values of the `{{placeholders}}` of the text.
    #[serde(default)]
    pub params: Map<String, Value>,
    /// The English text, with the params filled in.
    pub message: String,
}

#[cfg(test)]
fn catalog(code: &str) -> Option<&'static str> {
    BACKEND_EN.iter().find(|(key, _)| *key == code).map(|(_, text)| *text)
}

/// The English text of `code` with `params` filled in: the plural form for a numeric `count`.
pub fn english(code: &str, params: &Map<String, Value>) -> Option<String> {
    render(BACKEND_EN, code, params)
}

fn render(table: &[(&str, &str)], code: &str, params: &Map<String, Value>) -> Option<String> {
    let find = |key: &str| table.iter().find(|(k, _)| *k == key).map(|(_, text)| *text);
    let plural = params.get("count").and_then(Value::as_f64).map(|n| if n == 1.0 { "one" } else { "other" });
    let template = plural.and_then(|form| find(&format!("{code}_{form}"))).or_else(|| find(code))?;
    let mut out = template.to_string();
    for (name, value) in params {
        let text = match value {
            Value::String(s) => s.clone(),
            Value::Null => String::new(),
            // A message inside a message (`with_error`): its English text.
            Value::Object(nested) => nested.get("message").and_then(Value::as_str).unwrap_or_default().to_string(),
            // A list of messages (`with_errors`): their English texts, one after the other.
            Value::Array(list) => list
                .iter()
                .map(|item| item.get("message").and_then(Value::as_str).unwrap_or_default())
                .collect::<Vec<_>>()
                .join("; "),
            other => other.to_string(),
        };
        out = out.replace(&format!("{{{{{name}}}}}"), &text);
    }
    Some(out)
}

impl UserError {
    /// The message with this code. A code that is not in `backend.json` is a bug the tests catch
    /// (`every_code_in_the_source_is_in_the_catalog`); at run time the message is the code itself, and a
    /// release build says so in the log (the window then shows the code itself too).
    pub fn new(code: &str) -> Self {
        let params = Map::new();
        let message = english(code, &params).unwrap_or_else(|| {
            debug_assert!(false, "{code} is not in src/i18n/locales/en/backend.json");
            log::warn!("The code {code} is not in the backend catalog; the person sees the code itself");
            code.to_string()
        });
        Self { code: code.to_string(), params, message }
    }

    /// Fill in `{{name}}` (and pick the plural form when the name is `count`).
    pub fn with(mut self, name: &str, value: impl Into<Value>) -> Self {
        self.params.insert(name.to_string(), value.into());
        if let Some(message) = english(&self.code, &self.params) {
            self.message = message;
        }
        self
    }

    /// Fill in `{{name}}` with another message. The window shows it translated too, so a sentence can hold
    /// a reason NexQ words itself ("Couldn't open {{path}}: {{reason}}").
    pub fn with_error(self, name: &str, nested: &UserError) -> Self {
        self.with(name, serde_json::to_value(nested).unwrap_or(Value::Null))
    }

    /// Fill in `{{name}}` with a list of messages, shown one after the other ("A; B"), each in the user's language.
    pub fn with_errors(self, name: &str, nested: &[UserError]) -> Self {
        self.with(name, serde_json::to_value(nested).unwrap_or(Value::Null))
    }

    /// A message with one `{{reason}}`: the technical text of what failed underneath (in English).
    pub fn because(code: &str, reason: impl std::fmt::Display) -> Self {
        Self::new(code).with("reason", reason.to_string())
    }

    /// A part of the app has not started yet (the commands arrived before its state was built).
    pub fn not_ready() -> Self {
        Self::new("app.notReady")
    }

    /// An internal lock was poisoned: something panicked while it was held.
    pub fn busy() -> Self {
        Self::new("app.busy")
    }

    /// An internal failure with a technical reason (a value that would not serialize, a bad internal call).
    pub fn internal(reason: impl std::fmt::Display) -> Self {
        Self::new("app.internal").with("reason", reason.to_string())
    }

    /// The meetings file is not open (yet).
    pub fn db_not_ready() -> Self {
        Self::new("database.notReady")
    }

    /// A read from the meetings file failed.
    pub fn db_read(reason: impl std::fmt::Display) -> Self {
        Self::new("database.readFailed").with("reason", reason.to_string())
    }

    /// A write to the meetings file failed.
    pub fn db_write(reason: impl std::fmt::Display) -> Self {
        Self::new("database.writeFailed").with("reason", reason.to_string())
    }

    /// An error with only English text: it shows as it is, whatever the language.
    pub fn raw(message: impl Into<String>) -> Self {
        Self { code: String::new(), params: Map::new(), message: message.into() }
    }

    /// Names a place in the window (a button, a tab) in `{{place}}`: the English label for the message here, and
    /// the key of its label in the window's catalogs (`placeKey`, "workspace:chip.noWorkspace"), so the window shows the
    /// name the screen itself uses in the user's language.
    pub fn place(self, english_label: &str, catalog_key: &str) -> Self {
        self.with("place", english_label).with("placeKey", catalog_key)
    }

    /// Is this the error with that code?
    pub fn is(&self, code: &str) -> bool {
        self.code == code
    }
}

impl std::fmt::Display for UserError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.message)
    }
}

impl std::error::Error for UserError {}

/// English sentences that older code still passes around as plain strings (constants that are compared,
/// matched and tested as text). Turning one of them into a `UserError` gives it its code, so the window
/// translates it (the English `message` is then the one in `en/backend.json`; a test checks every code is there).
fn known_sentences() -> Vec<(&'static str, &'static str)> {
    use crate::context::sentences as ctx;
    vec![
        (crate::ai_privacy::NEEDS_OK, "privacy.needsOk"),
        (crate::ai_privacy::REFUSAL, "privacy.refusal"),
        (crate::ai_privacy::LIVE_REFUSAL, "privacy.liveRefusal"),
        (crate::commands::model_commands::NOT_DURING_A_MEETING, "model.notDuringMeeting"),
        (ctx::PDF_NO_TEXT, "library.pdfNoText"),
        (ctx::PDF_TOO_MANY_PARTS, "library.pdfTooComplex"),
        (ctx::PDF_TOO_MANY_PAGES, "library.pdfTooManyPages"),
        (ctx::PDF_TOO_BIG, "library.pdfTooBig"),
        (ctx::PDF_TOO_SLOW, "library.pdfTooSlow"),
        (ctx::WORD_TOO_MANY_PARTS, "library.wordTooComplex"),
        (ctx::WORD_TOO_BIG, "library.wordTooBig"),
        // Sentences of the export folder code (src/export_file.rs).
        ("That folder can't be used for exports", "export.folderRefused"),
        ("No export folder is chosen", "export.noFolder"),
        ("The export folder must be a full path", "export.folderNotAbsolute"),
        ("The export name is not valid", "export.nameInvalid"),
        ("Couldn't find a free file name", "export.noFreeName"),
        // Sentences of the calendar code (src/calendar).
        ("Paste the calendar link", "calendar.pasteLink"),
        ("That link is too long", "calendar.linkTooLong"),
        ("That doesn't look like a link", "calendar.notALink"),
        ("The link must start with https://", "calendar.needsHttps"),
        ("That doesn't look like a calendar link", "calendar.notCalendarLink"),
        ("That calendar is already added", "calendar.alreadyAdded"),
        ("Couldn't read the calendar", "calendar.readFailed"),
        ("Couldn't reach the calendar", "calendar.unreachable"),
        ("The calendar link no longer works. Paste a new one", "calendar.linkGone"),
        ("The calendar file is too large", "calendar.tooLarge"),
        ("That link doesn't lead to a calendar", "calendar.notACalendar"),
        ("That event is no longer in your calendar", "calendar.eventGone"),
        // Messages of the speech-to-text providers' status events (src/stt).
        ("KeepAlive failed", "stt.keepAliveFailed"),
        ("COM initialization failed", "stt.comFailed"),
        ("This server needs an API key.", "stt.serverNeedsKey"),
        ("Cartesia refused the API key or account \u{2014} check it in Settings \u{2192} STT", "stt.cartesiaKeyRefused"),
        ("Microphone unavailable. Check your audio device settings.", "stt.micUnavailable"),
    ]
}

/// Older messages that end in the technical reason (`Couldn't write the export: <reason>`): the start
/// of the sentence, the code of its text, and the name of the value the rest becomes. A test checks
/// that each start is still in the source, so renaming one without changing this table fails.
const KNOWN_PREFIXES: &[(&str, &str, &str)] = &[
    ("Can't export as .", "export.badExtension", "extension"),
    ("Can't use the export folder: ", "export.folderUnusable", "reason"),
    ("Couldn't write the export: ", "export.writeFailed", "reason"),
    ("Couldn't save the export folder: ", "export.saveFolderFailed", "reason"),
    ("Couldn't clear the export folder: ", "export.clearFolderFailed", "reason"),
    ("Can't use that folder: ", "export.pickedUnusable", "reason"),
    ("Couldn't save the calendar link: ", "calendar.saveFailed", "reason"),
    ("Couldn't remove the calendar link: ", "calendar.removeFailed", "reason"),
    ("Write error: ", "stt.writeError", "reason"),
    ("The server answered ", "stt.serverAnswered", "reason"),
    ("Failed to start STT: ", "stt.startFailed", "reason"),
];

/// Sentences with numbers in them that run errors carry as text (`AiRunError::TooLong` shown through
/// `LlmError::message`): their codes. The text is read back into the values.
const TEMPLATED: &[&str] = &["aiRun.tooLong", "aiRun.tooLongNoWindow"];

/// The values of `template` ("This request (about {{needed}} tokens) ...") that make `message`, if it is that sentence.
fn read_template(template: &str, message: &str) -> Option<Map<String, Value>> {
    let mut params = Map::new();
    let mut rest = message;
    let mut parts = template.split("{{");
    // Text before the first placeholder.
    rest = rest.strip_prefix(parts.next()?)?;
    for part in parts {
        let (name, after) = part.split_once("}}")?;
        // The value runs up to the next fixed text (or to the end).
        let value = if after.is_empty() { rest } else { &rest[..rest.find(after)?] };
        if value.is_empty() || value.contains(' ') {
            return None;
        }
        params.insert(name.to_string(), value.parse::<u64>().map(Value::from).unwrap_or_else(|_| Value::from(value)));
        rest = rest.get(value.len()..)?.strip_prefix(after)?;
    }
    rest.is_empty().then_some(params)
}

impl From<String> for UserError {
    fn from(message: String) -> Self {
        if let Some((_, code)) = known_sentences().into_iter().find(|(text, _)| *text == message) {
            return Self::new(code);
        }
        for (prefix, code, name) in KNOWN_PREFIXES {
            if let Some(rest) = message.strip_prefix(prefix) {
                return Self::new(code).with(name, rest.trim());
            }
        }
        for code in TEMPLATED {
            if let Some(template) = BACKEND_EN.iter().find(|(c, _)| c == code).map(|(_, t)| *t) {
                if let Some(params) = read_template(template, &message) {
                    return Self { code: code.to_string(), message, params };
                }
            }
        }
        // A sentence that is exactly one of the catalog's own (without values), such as the status
        // messages of a speech provider that are built from `UserError::message`.
        if !message.is_empty() {
            if let Some((code, _)) = BACKEND_EN.iter().find(|(code, text)| *text == message && !text.contains("{{") && !code.ends_with("_other")) {
                return Self::new(code);
            }
        }
        Self::raw(message)
    }
}

impl From<&str> for UserError {
    fn from(message: &str) -> Self {
        Self::from(message.to_string())
    }
}

/// Adds `code` and `params` to an event payload when `message` is a known coded message
/// (the same ones `UserError::from(String)` knows), so the window shows the text in its own language.
pub fn tag_event(payload: &mut Value, message: &str) {
    let error = UserError::from(message);
    if error.code.is_empty() {
        return;
    }
    if let Some(object) = payload.as_object_mut() {
        object.insert("code".to_string(), Value::String(error.code));
        if !error.params.is_empty() {
            object.insert("params".to_string(), Value::Object(error.params));
        }
    }
}

/// For the code that calls a command like a function and handles its error as text.
impl From<UserError> for String {
    fn from(error: UserError) -> Self {
        error.message
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{fs, path::Path};

    const SAMPLE: &[(&str, &str)] = &[("test.sample", "Sample for {{name}}."), ("test.plural_one", "{{count}} file"), ("test.plural_other", "{{count}} files")];

    fn params(pairs: &[(&str, Value)]) -> Map<String, Value> {
        pairs.iter().map(|(k, v)| (k.to_string(), v.clone())).collect()
    }

    #[test]
    fn placeholders_are_filled_in_the_english_text() {
        let text = render(SAMPLE, "test.sample", &params(&[("name", Value::from("Zoom"))]));
        assert_eq!(text.as_deref(), Some("Sample for Zoom."));
        assert_eq!(render(SAMPLE, "test.nothing", &Map::new()), None);
    }

    #[test]
    fn a_message_inside_a_message_keeps_its_code_and_its_english_text() {
        let inner = UserError::new("app.notReady");
        let outer = UserError::new("sources.noneUsable").with_error("reason", &inner);
        assert!(outer.message.ends_with(&inner.message), "{}", outer.message);
        assert_eq!(outer.params["reason"]["code"], "app.notReady");
        let list = UserError::new("sources.noneUsable").with_errors("reason", &[inner.clone(), UserError::busy()]);
        assert!(list.message.ends_with(&format!("{}; {}", inner.message, UserError::busy().message)), "{}", list.message);
        assert_eq!(list.params["reason"][1]["code"], "app.busy");
    }

    #[test]
    fn a_count_picks_the_plural_form() {
        assert_eq!(render(SAMPLE, "test.plural", &params(&[("count", Value::from(1))])).as_deref(), Some("1 file"));
        assert_eq!(render(SAMPLE, "test.plural", &params(&[("count", Value::from(3))])).as_deref(), Some("3 files"));
    }

    #[test]
    fn a_coded_error_serializes_as_code_params_and_message() {
        let error = UserError { code: "a.b".into(), params: params(&[("name", Value::from("Zoom"))]), message: "Hi Zoom".into() };
        let json = serde_json::to_value(&error).unwrap();
        assert_eq!(json, serde_json::json!({ "code": "a.b", "params": { "name": "Zoom" }, "message": "Hi Zoom" }));
    }

    #[test]
    fn an_error_without_a_code_shows_its_own_text() {
        let error: UserError = String::from("Disk full").into();
        assert_eq!(error.code, "");
        assert_eq!(error.message, "Disk full");
        assert_eq!(String::from(error), "Disk full");
    }

    #[test]
    fn question_mark_turns_string_errors_into_user_errors() {
        fn inner() -> Result<(), String> {
            Err("boom".to_string())
        }
        fn command() -> Result<(), UserError> {
            inner()?;
            Ok(())
        }
        assert_eq!(command().unwrap_err().message, "boom");
    }

    fn rust_files(dir: &Path, out: &mut Vec<std::path::PathBuf>) {
        for entry in fs::read_dir(dir).unwrap().flatten() {
            let path = entry.path();
            if path.is_dir() {
                rust_files(&path, out);
            } else if path.extension().is_some_and(|e| e == "rs") {
                out.push(path);
            }
        }
    }

    /// The codes named in the source: `UserError::new("a.b")`, also across a line break.
    fn codes_in_source() -> Vec<(String, String)> {
        let mut files = Vec::new();
        rust_files(&Path::new(env!("CARGO_MANIFEST_DIR")).join("src"), &mut files);
        let mut found = Vec::new();
        for file in files {
            // This file's own tests use made-up codes.
            if file.ends_with("user_error.rs") {
                continue;
            }
            let text = fs::read_to_string(&file).unwrap();
            // `UserError::new("code")`, `UserError::because("code", reason)`, `Notice::coded("code")` and a code
            // named in an arm or a condition (`e.is("code")`, also across a line break).
            for opener in ["UserError::new(", "UserError::because(", "Notice::coded(", ".is("] {
                let mut rest = text.as_str();
                while let Some(at) = rest.find(opener) {
                    rest = &rest[at + opener.len()..];
                    let trimmed = rest.trim_start();
                    if let Some(quoted) = trimmed.strip_prefix('"') {
                        if let Some(end) = quoted.find('"') {
                            found.push((quoted[..end].to_string(), file.display().to_string()));
                        }
                    }
                }
            }
        }
        found
    }

    #[test]
    fn every_code_in_the_source_is_in_the_catalog() {
        let codes = codes_in_source();
        assert!(codes.len() > 10, "found only {} codes: has the source moved?", codes.len());
        // The scan also reads `Notice::coded("...")` and the `.is("...")` of a match arm or a condition.
        for named in ["chat.noteNoTools", "privacy.refusal"] {
            assert!(codes.iter().any(|(code, _)| code == named), "the scan does not see {named}");
        }
        for (code, file) in codes {
            let known = catalog(&code).is_some() || catalog(&format!("{code}_other")).is_some();
            assert!(known, "{code} (used in {file}) is not in src/i18n/locales/en/backend.json");
        }
    }

    #[test]
    fn a_known_sentence_gets_its_code() {
        for (text, code) in known_sentences() {
            assert!(catalog(code).is_some(), "{code} is not in en/backend.json");
            let error = UserError::from(text.to_string());
            assert_eq!(error.code, code);
        }
    }

    #[test]
    fn a_sentence_with_numbers_is_read_back_into_its_code() {
        let error = UserError::new("aiRun.tooLong").with("needed", 9000u64).with("window", 8000u64);
        let back = UserError::from(error.message.clone());
        assert_eq!(back.code, "aiRun.tooLong");
        assert_eq!(back.params["needed"], 9000);
        assert_eq!(back.params["window"], 8000);
        let none = UserError::new("aiRun.tooLongNoWindow").with("needed", 5u64);
        assert_eq!(UserError::from(none.message.clone()).code, "aiRun.tooLongNoWindow");
        assert_eq!(UserError::from("This request (about many tokens) does not fit".to_string()).code, "");
    }

    #[test]
    fn a_known_prefix_keeps_its_reason() {
        let error = UserError::from("Couldn't write the export: disk full".to_string());
        assert_eq!(error.code, "export.writeFailed");
        assert_eq!(error.params["reason"], "disk full");
        assert_eq!(UserError::from("Can't export as .exe".to_string()).params["extension"], "exe");
    }

    #[test]
    fn every_known_text_is_still_in_the_source_and_in_the_catalog() {
        let mut files = Vec::new();
        rust_files(&Path::new(env!("CARGO_MANIFEST_DIR")).join("src"), &mut files);
        let sources: Vec<String> = files
            .iter()
            .filter(|f| !f.ends_with("user_error.rs"))
            .map(|f| fs::read_to_string(f).unwrap())
            .collect();
        let in_source = |text: &str| sources.iter().any(|s| s.contains(text) || s.contains(&text.replace('"', "\\\"")));
        for (code, text) in KNOWN_PREFIXES.iter().map(|(p, c, _)| (*c, *p)).chain(known_sentences().into_iter().map(|(t, c)| (c, t))) {
            assert!(catalog(code).is_some(), "{code} is not in en/backend.json");
            assert!(in_source(text), "{text:?} (for {code}) is not in the source any more: update src/user_error.rs");
        }
    }

    /// Every `.rs`, `.ts` and `.tsx` file of the app (not the catalogs themselves).
    fn app_sources() -> String {
        fn walk(dir: &Path, exts: &[&str], out: &mut String) {
            for entry in fs::read_dir(dir).into_iter().flatten().flatten() {
                let path = entry.path();
                if path.is_dir() {
                    if path.file_name().is_some_and(|n| n == "locales" || n == "node_modules") {
                        continue;
                    }
                    walk(&path, exts, out);
                } else if path.extension().and_then(|e| e.to_str()).is_some_and(|e| exts.contains(&e)) {
                    out.push_str(&fs::read_to_string(&path).unwrap_or_default());
                }
            }
        }
        let root = Path::new(env!("CARGO_MANIFEST_DIR"));
        let mut text = String::new();
        walk(&root.join("src"), &["rs"], &mut text);
        walk(&root.join("..").join("src"), &["ts", "tsx"], &mut text);
        text
    }

    /// A text nobody asks for is a text somebody pays to translate: every code of the catalog is named in the
    /// source, in Rust (`UserError::new("a.b")`, `Notice::coded("a.b")`) or in the window (`"a.b"`, `backend:a.b`).
    #[test]
    fn every_code_in_the_catalog_is_used() {
        let sources = app_sources();
        assert!(sources.len() > 100_000, "found only {} bytes of source: has it moved?", sources.len());
        let unused: Vec<&str> = BACKEND_EN
            .iter()
            .map(|(code, _)| code.rsplit_once('_').filter(|(_, form)| ["one", "other", "few", "many", "zero", "two"].contains(form)).map_or(*code, |(base, _)| base))
            .filter(|code| !sources.contains(&format!("\"{code}\"")) && !sources.contains(&format!("backend:{code}")) && !sources.contains(&format!("`{code}`")))
            .collect();
        assert!(unused.is_empty(), "these codes of en/backend.json are not used anywhere (remove them, or use them): {unused:?}");
    }

    #[test]
    fn the_english_text_has_no_dash_and_matching_braces() {
        for (code, text) in BACKEND_EN {
            assert!(!text.contains('\u{2014}') && !text.contains('\u{2013}'), "{code} has a dash");
            assert_eq!(text.matches("{{").count(), text.matches("}}").count(), "{code} has unbalanced placeholders");
        }
    }
}
