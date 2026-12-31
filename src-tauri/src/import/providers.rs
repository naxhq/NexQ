//! Which speech-to-text providers can take a file, which one is the default, and
//! turning the user's choice into something [`super::transcribe`] can run.
//!
//! Left out because they only work live: Web Speech, Windows Speech, Azure,
//! Cartesia and the other streaming-only cloud services.
//!
//! What the PC has (keys, downloaded models) is read once into an [`Inventory`];
//! the choices below work on that, so they are tested without an app.

use std::path::PathBuf;

use serde::Serialize;
use serde_json::{Map, Value};

use super::cloud::{DeepgramRequest, WhisperRequest};
use super::transcribe::FileProvider;
use super::ProviderChoice;
use crate::state::AppState;
use crate::stt::sherpa_offline::OfflineModelType;
use crate::user_error::UserError;

pub const DEEPGRAM: &str = "deepgram";
pub const GROQ: &str = "groq_whisper";
pub const OPENAI: &str = "whisper_api";
pub const WHISPER_CPP: &str = "whisper_cpp";
pub const PARAKEET: &str = "parakeet_tdt";
pub const ORT: &str = "ort_streaming";
pub const SHERPA: &str = "sherpa_onnx";

/// A model on this PC.
#[derive(Debug, Clone)]
pub struct LocalModel {
    pub engine: String,
    pub model_id: String,
    pub display_name: String,
    pub accuracy: u8,
    pub speed: u8,
    pub size_bytes: u64,
    pub path: PathBuf,
}

/// The settings of the OpenAI-compatible provider.
#[derive(Debug, Clone, Default)]
pub struct OpenAiSetting {
    pub base_url: Option<String>,
    pub model: Option<String>,
    pub openai_key: Option<String>,
    pub custom_key: Option<String>,
}

/// What this PC has to transcribe with.
#[derive(Debug, Clone, Default)]
pub struct Inventory {
    pub deepgram_key: Option<String>,
    pub deepgram_model: String,
    pub groq_key: Option<String>,
    pub groq_model: String,
    pub openai: OpenAiSetting,
    pub local_models: Vec<LocalModel>,
    /// The offline program of sherpa-onnx, if installed.
    pub sherpa_binary: Option<PathBuf>,
}

/// A provider as the dialog lists it.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct ImportProviderOption {
    pub id: String,
    pub model: Option<String>,
    pub label: String,
    /// One line under the name: what it is good for, and where the audio goes.
    pub detail: String,
    pub local: bool,
    /// The audio is sent to this provider's servers.
    pub uploads: bool,
    /// It tells speakers apart by itself.
    pub diarizes: bool,
    pub available: bool,
    pub unavailable_reason: Option<String>,
    pub is_default: bool,
}

/// A provider with the two texts of the list as coded messages (`ImportProviderOption` has them in English only).
#[derive(Debug, Clone)]
pub struct CodedOption {
    pub option: ImportProviderOption,
    pub detail: UserError,
    /// Why it can not be used now (set when `option.available` is false).
    pub unavailable: Option<UserError>,
}

/// What the dialog gets: the option, and the codes of its texts so the window shows them in its language.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct ImportProviderListing {
    #[serde(flatten)]
    pub option: ImportProviderOption,
    pub detail_code: String,
    pub detail_params: Map<String, Value>,
    pub unavailable_code: Option<String>,
    pub unavailable_params: Option<Map<String, Value>>,
}

fn has(key: &Option<String>) -> bool {
    key.as_deref().map(str::trim).is_some_and(|k| !k.is_empty())
}

fn custom_endpoint(setting: &OpenAiSetting) -> Option<String> {
    let base = setting.base_url.as_deref().map(str::trim).filter(|b| !b.is_empty())?;
    let (resolved, _) = crate::stt::whisper_api::resolve_endpoint(Some(base), None).ok()?;
    (!resolved.eq_ignore_ascii_case(crate::stt::whisper_api::DEFAULT_BASE_URL)).then_some(resolved)
}

/// The host of a URL, for a label ("your Whisper server at 192.168.1.5").
fn host_of(url: &str) -> String {
    url::Url::parse(url).ok().and_then(|u| u.host_str().map(str::to_string)).unwrap_or_else(|| url.to_string())
}

/// The name of a language as the language picker shows it ("ja" is "Japanese"); a code the picker
/// does not list is shown as it came.
pub(crate) fn language_name(code: &str) -> String {
    match code {
        "en" => "English",
        "es" => "Spanish",
        "fr" => "French",
        "de" => "German",
        "it" => "Italian",
        "pt" => "Portuguese",
        "ja" => "Japanese",
        "zh" => "Chinese",
        "ko" => "Korean",
        "nl" => "Dutch",
        "hi" => "Hindi",
        "ru" => "Russian",
        "uk" => "Ukrainian",
        "ar" => "Arabic",
        "tr" => "Turkish",
        "pl" => "Polish",
        "cs" => "Czech",
        "sv" => "Swedish",
        "vi" => "Vietnamese",
        other => return other.to_string(),
    }
    .to_string()
}

/// Whether a model on this PC can follow `language` ("en-US", "fr-FR", "auto"). The languages
/// come from the model registry, the data the model picker's language filter reads; a model
/// the user added is not in it and is trusted.
pub fn local_supports(engine: &str, model_id: &str, language: &str) -> Result<(), UserError> {
    let code = language.split('-').next().unwrap_or(language).to_ascii_lowercase();
    if code == "auto" || code.is_empty() {
        return Ok(());
    }
    let Some(info) = crate::stt::local_engines::model_registry::get_model(engine, model_id).and_then(|m| m.info.as_ref()) else {
        return Ok(());
    };
    // Empty means English only (the picker reads it the same way).
    let languages: &[&str] = if info.languages.is_empty() { &["en"] } else { info.languages };
    // Norwegian is written "nb" or "no" depending on who lists it.
    let alias = match code.as_str() {
        "no" => "nb",
        "nb" => "no",
        _ => "",
    };
    if languages.iter().any(|l| *l == code || *l == alias) {
        return Ok(());
    }
    // The names are English; the window names the language itself from the codes (`languageCode`, `coversCode`).
    let asked = UserError::new("import.languageEnglishOnly");
    let asked_name = language_name(&code);
    Err(match languages {
        ["en"] => asked.with("language", asked_name).with("languageCode", code.as_str()),
        [one] => UserError::new("import.languageOne").with("language", asked_name).with("languageCode", code.as_str()).with("covers", language_name(one)).with("coversCode", *one),
        many => UserError::new("import.languageMany").with("language", asked_name).with("languageCode", code.as_str()).with("languages", many.len()),
    })
}

/// Every provider that can take a file, with whether it can be used now and why not.
pub fn options(inv: &Inventory, language: &str) -> Vec<ImportProviderOption> {
    coded_options(inv, language).into_iter().map(|c| c.option).collect()
}

/// [`options`] with the coded texts, marked with the default: what the dialog lists.
pub fn listing(inv: &Inventory, language: &str, preferred: Option<(&str, Option<&str>)>) -> Vec<ImportProviderListing> {
    let coded = coded_options(inv, language);
    let mut options: Vec<ImportProviderOption> = coded.iter().map(|c| c.option.clone()).collect();
    mark_default(&mut options, inv, preferred);
    options
        .into_iter()
        .zip(coded)
        .map(|(option, c)| ImportProviderListing {
            option,
            detail_code: c.detail.code,
            detail_params: c.detail.params,
            unavailable_code: c.unavailable.as_ref().map(|u| u.code.clone()),
            unavailable_params: c.unavailable.map(|u| u.params),
        })
        .collect()
}

/// [`options`] with the texts as coded messages.
pub fn coded_options(inv: &Inventory, language: &str) -> Vec<CodedOption> {
    let mut out = Vec::new();

    // Cloud
    let dg_model = if inv.deepgram_model.is_empty() { "nova-3" } else { inv.deepgram_model.as_str() };
    out.push(cloud_option(
        DEEPGRAM,
        Some(dg_model.to_string()),
        format!("Deepgram ({dg_model})"),
        UserError::new("import.detailDeepgram").with("service", "Deepgram"),
        true,
        has(&inv.deepgram_key),
        UserError::new("import.needKey").with("service", "Deepgram"),
    ));
    let groq_model = if inv.groq_model.is_empty() { "whisper-large-v3-turbo" } else { inv.groq_model.as_str() };
    out.push(cloud_option(GROQ, Some(groq_model.to_string()), format!("Groq ({groq_model})"), UserError::new("import.detailFastCloud").with("service", "Groq"), false, has(&inv.groq_key), UserError::new("import.needKey").with("service", "Groq")));
    match custom_endpoint(&inv.openai) {
        Some(base) => {
            let host = host_of(&base);
            let model = inv.openai.model.clone().filter(|m| !m.trim().is_empty()).unwrap_or_else(|| crate::stt::whisper_api::DEFAULT_MODEL.to_string());
            out.push(cloud_option(OPENAI, Some(model.clone()), format!("Whisper server {host} ({model})"), UserError::new("import.detailSentTo").with("service", host.as_str()), false, true, UserError::new("import.needKey").with("service", host.as_str())));
        }
        None => {
            let model = inv.openai.model.clone().filter(|m| !m.trim().is_empty()).unwrap_or_else(|| crate::stt::whisper_api::DEFAULT_MODEL.to_string());
            out.push(cloud_option(OPENAI, Some(model.clone()), format!("OpenAI ({model})"), UserError::new("import.detailSentTo").with("service", "OpenAI"), false, has(&inv.openai.openai_key), UserError::new("import.needKey").with("service", "OpenAI")));
        }
    }

    // On this PC
    for m in &inv.local_models {
        let needs_binary = m.engine == SHERPA && is_offline_model(m) && inv.sherpa_binary.is_none();
        let language_problem = local_supports(&m.engine, &m.model_id, language).err();
        let reason = if needs_binary { Some(UserError::new("import.needOfflineProgram")) } else { language_problem };
        let detail = size_note(m.size_bytes);
        out.push(CodedOption {
            option: ImportProviderOption {
                id: m.engine.clone(),
                model: Some(m.model_id.clone()),
                label: m.display_name.clone(),
                detail: detail.message.clone(),
                local: true,
                uploads: false,
                diarizes: false,
                available: reason.is_none(),
                unavailable_reason: reason.as_ref().map(|r| r.message.clone()),
                is_default: false,
            },
            detail,
            unavailable: reason,
        });
    }
    out
}

/// "Stays on this PC. 150 MB on disk."
fn size_note(bytes: u64) -> UserError {
    if bytes >= 1_000_000_000 {
        UserError::new("import.detailLocalGb").with("size", format!("{:.1}", bytes as f64 / 1e9))
    } else {
        UserError::new("import.detailLocalMb").with("size", bytes / 1_000_000)
    }
}

fn is_offline_model(m: &LocalModel) -> bool {
    m.engine == SHERPA && crate::stt::local_engines::model_discovery::discover_offline_model_files(&m.path).is_ok()
}

fn cloud_option(id: &str, model: Option<String>, label: String, detail: UserError, diarizes: bool, available: bool, reason: UserError) -> CodedOption {
    let unavailable = (!available).then_some(reason);
    CodedOption {
        option: ImportProviderOption {
            id: id.to_string(),
            model,
            label,
            detail: detail.message.clone(),
            local: false,
            uploads: true,
            diarizes,
            available,
            unavailable_reason: unavailable.as_ref().map(|r| r.message.clone()),
            is_default: false,
        },
        detail,
        unavailable,
    }
}

/// How good a local model is, for picking the best one: accuracy first, then speed.
fn local_rank(m: &LocalModel) -> (u8, u8, u64) {
    (m.accuracy, m.speed, m.size_bytes)
}

/// Marks the default: the provider of the "Them" side when it can take a file, else the best
/// model downloaded to this PC, else the first cloud one that is set up.
pub fn mark_default(options: &mut [ImportProviderOption], inv: &Inventory, preferred: Option<(&str, Option<&str>)>) {
    let matches_preferred = |o: &ImportProviderOption| match preferred {
        Some((id, model)) => o.id == id && (model.is_none() || o.model.as_deref() == model || !o.local),
        None => false,
    };
    let chosen = options
        .iter()
        .position(|o| o.available && matches_preferred(o))
        .or_else(|| {
            options
                .iter()
                .enumerate()
                .filter(|(_, o)| o.available && o.local)
                .max_by_key(|(_, o)| inv.local_models.iter().find(|m| m.engine == o.id && Some(&m.model_id) == o.model.as_ref()).map(local_rank).unwrap_or_default())
                .map(|(i, _)| i)
        })
        .or_else(|| options.iter().position(|o| o.available));
    if let Some(i) = chosen {
        options[i].is_default = true;
    }
}

/// Does a downloaded engine of this id take a file? GigaAM is not one of them: it only works live.
fn takes_files(engine: &str) -> bool {
    matches!(engine, WHISPER_CPP | PARAKEET | ORT | SHERPA)
}

/// The inventory of this app: stored keys, the Deepgram and Groq models in use, downloaded models.
pub fn inventory(state: &AppState) -> Inventory {
    use crate::stt::whisper_api::{BASE_URL_CREDENTIAL_KEY, CUSTOM_KEY_CREDENTIAL_KEY, MODEL_CREDENTIAL_KEY, OPENAI_KEY_CREDENTIAL_KEY};
    let key = |name: &str| state.credentials.as_ref().and_then(|c| c.lock().ok()).and_then(|c| c.get_key(name).ok().flatten());
    let deepgram_model = state.stt.as_ref().and_then(|s| s.lock().ok().map(|r| r.deepgram_config.model.clone())).unwrap_or_default();
    let groq_model = state.shared_groq_config.read().map(|g| g.model.clone()).unwrap_or_default();

    let mut local_models = Vec::new();
    let mut sherpa_binary = None;
    if let Some(manager) = state.model_manager.as_ref().and_then(|m| m.lock().ok()) {
        for engine in manager.list_engines_with_status() {
            if !takes_files(engine.engine.as_str()) {
                continue;
            }
            for m in engine.models.iter().filter(|m| m.is_downloaded) {
                if let Some(path) = manager.get_model_path(&engine.engine, &m.definition.model_id) {
                    local_models.push(LocalModel {
                        engine: engine.engine.clone(),
                        model_id: m.definition.model_id.to_string(),
                        display_name: m.definition.display_name.to_string(),
                        accuracy: m.definition.accuracy_rating,
                        speed: m.definition.speed_rating,
                        size_bytes: m.definition.size_bytes,
                        path,
                    });
                }
            }
        }
        sherpa_binary = crate::stt::sherpa_offline::find_offline_binary(manager.models_dir());
    }
    Inventory {
        deepgram_key: key("deepgram"),
        deepgram_model,
        groq_key: key("groq_whisper"),
        groq_model,
        openai: OpenAiSetting { base_url: key(BASE_URL_CREDENTIAL_KEY), model: key(MODEL_CREDENTIAL_KEY), openai_key: key(OPENAI_KEY_CREDENTIAL_KEY), custom_key: key(CUSTOM_KEY_CREDENTIAL_KEY) },
        local_models,
        sherpa_binary,
    }
}

/// The language code a Whisper-style API takes, or None to let it detect ("fr-FR" gives "fr").
pub fn whisper_language(language: &str) -> Option<String> {
    let code = language.split('-').next().unwrap_or(language).trim().to_ascii_lowercase();
    (!code.is_empty() && code != "auto").then_some(code)
}

/// The provider the user chose, ready to run. `Err` is a sentence for the dialog or the failed job.
pub fn resolve(inv: &Inventory, choice: &ProviderChoice, language: &str, vocabulary: &[String]) -> Result<FileProvider, UserError> {
    match choice.id.as_str() {
        DEEPGRAM => {
            let api_key = inv.deepgram_key.clone().filter(|k| !k.trim().is_empty()).ok_or_else(|| UserError::new("import.needKey").with("service", "Deepgram"))?;
            let model = choice.model.clone().filter(|m| !m.is_empty()).or_else(|| Some(inv.deepgram_model.clone()).filter(|m| !m.is_empty())).unwrap_or_else(|| "nova-3".to_string());
            let keyterms = crate::vocabulary::deepgram_keyterms(&model, &[], vocabulary);
            Ok(FileProvider::Deepgram(DeepgramRequest { base_url: "https://api.deepgram.com".to_string(), api_key, model, language: language.to_string(), keyterms }))
        }
        GROQ => {
            let api_key = inv.groq_key.clone().filter(|k| !k.trim().is_empty()).ok_or_else(|| UserError::new("import.needKey").with("service", "Groq"))?;
            let model = choice.model.clone().filter(|m| !m.is_empty()).or_else(|| Some(inv.groq_model.clone()).filter(|m| !m.is_empty())).unwrap_or_else(|| "whisper-large-v3-turbo".to_string());
            Ok(FileProvider::Whisper(WhisperRequest {
                service: "Groq".to_string(),
                base_url: "https://api.groq.com/openai/v1".to_string(),
                api_key,
                model,
                language: whisper_language(language),
                prompt: crate::vocabulary::whisper_prompt("", vocabulary),
                retry_base: std::time::Duration::from_secs(2),
            }))
        }
        OPENAI => {
            let custom = custom_endpoint(&inv.openai);
            let (base_url, default_model) = crate::stt::whisper_api::resolve_endpoint(inv.openai.base_url.as_deref(), inv.openai.model.as_deref())?;
            // The OpenAI key goes only to OpenAI's own address, a custom server gets only its own key.
            let (service, api_key) = match &custom {
                Some(base) => (format!("Whisper server {}", host_of(base)), inv.openai.custom_key.clone().unwrap_or_default()),
                None => ("OpenAI".to_string(), inv.openai.openai_key.clone().filter(|k| !k.trim().is_empty()).ok_or_else(|| UserError::new("import.needKey").with("service", "OpenAI"))?),
            };
            Ok(FileProvider::Whisper(WhisperRequest {
                service,
                base_url,
                api_key: api_key.trim().to_string(),
                model: choice.model.clone().filter(|m| !m.is_empty()).unwrap_or(default_model),
                language: whisper_language(language),
                prompt: crate::vocabulary::whisper_prompt("", vocabulary),
                retry_base: std::time::Duration::from_secs(2),
            }))
        }
        engine @ (WHISPER_CPP | PARAKEET | ORT | SHERPA) => {
            let wanted = choice.model.as_deref();
            let model = inv
                .local_models
                .iter()
                .filter(|m| m.engine == engine && wanted.is_none_or(|w| m.model_id == w))
                .max_by_key(|m| local_rank(m))
                .ok_or_else(|| UserError::new("model.notDownloaded").with("model", wanted.unwrap_or(engine)))?;
            local_supports(&model.engine, &model.model_id, language)?;
            Ok(match engine {
                WHISPER_CPP => FileProvider::WhisperCpp { model_path: model.path.clone() },
                SHERPA if is_offline_model(model) => {
                    let binary = inv.sherpa_binary.clone().ok_or_else(|| UserError::new("import.needOfflineProgram"))?;
                    let files = crate::stt::local_engines::model_discovery::discover_offline_model_files(&model.path).map_err(|e| UserError::new("model.filesUnreadable").with_error("reason", &e))?;
                    let model_type = if model.model_id.contains("sense-voice") { OfflineModelType::SenseVoice } else { OfflineModelType::NemoCtc };
                    FileProvider::SherpaOffline { binary, model: files.model, tokens: files.tokens, model_type }
                }
                _ => FileProvider::Onnx { model_dir: model.path.clone() },
            })
        }
        other => Err(UserError::new("import.cannotTakeFile").with("provider", other)),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn local(engine: &str, id: &str, accuracy: u8, speed: u8) -> LocalModel {
        LocalModel { engine: engine.into(), model_id: id.into(), display_name: id.into(), accuracy, speed, size_bytes: 150_000_000, path: PathBuf::from(format!("C:/models/{id}")) }
    }

    fn inv() -> Inventory {
        Inventory { deepgram_model: "nova-3".into(), groq_model: "whisper-large-v3-turbo".into(), ..Default::default() }
    }

    fn default_of(options: &[ImportProviderOption]) -> Option<(String, Option<String>)> {
        options.iter().find(|o| o.is_default).map(|o| (o.id.clone(), o.model.clone()))
    }

    #[test]
    fn streaming_only_providers_are_never_listed() {
        let mut inventory = inv();
        inventory.deepgram_key = Some("k".into());
        let listed = options(&inventory, "en-US");
        let ids: Vec<&str> = listed.iter().map(|o| o.id.as_str()).collect();
        assert_eq!(ids, [DEEPGRAM, GROQ, OPENAI]);
        for banned in ["web_speech", "windows_native", "azure_speech", "azure_mai_streaming", "cartesia", "openai_live", "gigaam"] {
            assert!(!ids.contains(&banned));
        }
    }

    #[test]
    fn a_downloaded_gigaam_model_is_not_taken_into_the_inventory_of_files() {
        // GigaAM only works live: the engines a file can use are these four, and it is none of them.
        for engine in [WHISPER_CPP, PARAKEET, ORT, SHERPA] {
            assert!(takes_files(engine), "{engine}");
        }
        assert!(!takes_files("gigaam"));
        assert!(!takes_files("nonsense"));
    }

    #[test]
    fn a_cloud_provider_without_a_key_says_what_to_do_and_says_the_audio_is_sent() {
        let listed = options(&inv(), "en-US");
        for o in &listed {
            assert!(!o.available && o.unavailable_reason.as_deref().unwrap().contains("Settings, STT Providers"), "{o:?}");
            assert!(o.uploads && !o.local);
            assert!(o.detail.contains("Your audio is sent to"), "the privacy note is on the option: {}", o.detail);
        }
        let mut with_keys = inv();
        with_keys.groq_key = Some("g".into());
        with_keys.openai.openai_key = Some("o".into());
        let listed = options(&with_keys, "en-US");
        assert!(!listed[0].available && listed[1].available && listed[2].available);
        assert!(listed[0].diarizes && !listed[1].diarizes);
    }

    #[test]
    fn a_custom_whisper_server_needs_no_key_and_is_named_by_its_host() {
        let mut inventory = inv();
        inventory.openai.base_url = Some("http://192.168.1.5:8000/v1".into());
        let listed = options(&inventory, "en-US");
        let server = listed.iter().find(|o| o.id == OPENAI).unwrap();
        assert!(server.available);
        assert!(server.label.contains("192.168.1.5") && server.detail.contains("192.168.1.5"), "{server:?}");
    }

    #[test]
    fn downloaded_models_are_listed_as_staying_on_this_pc() {
        let mut inventory = inv();
        inventory.local_models = vec![local(WHISPER_CPP, "small", 4, 3), local(PARAKEET, "parakeet-tdt-0.6b-v3-int8", 5, 4)];
        let listed = options(&inventory, "en-US");
        let small = listed.iter().find(|o| o.model.as_deref() == Some("small")).unwrap();
        assert!(small.local && !small.uploads && small.available);
        assert!(small.detail.starts_with("Stays on this PC"));
    }

    #[test]
    fn an_english_only_model_is_not_offered_for_another_language() {
        let mut inventory = inv();
        inventory.local_models = vec![local(WHISPER_CPP, "distil-large-v3", 5, 4), local(WHISPER_CPP, "small", 4, 3), local(PARAKEET, "parakeet-tdt-0.6b-v3-int8", 5, 4)];
        let listed = options(&inventory, "ja-JP");
        let by = |m: &str| listed.iter().find(|o| o.model.as_deref() == Some(m)).unwrap().clone();
        assert!(!by("distil-large-v3").available && by("distil-large-v3").unavailable_reason.as_deref() == Some("Doesn't cover Japanese: this model is English only."));
        assert!(by("small").available);
        assert!(!by("parakeet-tdt-0.6b-v3-int8").available, "Parakeet v3 does not cover Japanese");
        let english = options(&inventory, "en-US");
        assert!(english.iter().filter(|o| o.local).all(|o| o.available));
        assert!(options(&inventory, "auto").iter().filter(|o| o.local).all(|o| o.available), "auto-detect does not rule models out");
    }

    #[test]
    fn nemotron_english_is_refused_for_french_and_the_multilingual_one_takes_it() {
        assert_eq!(local_supports(ORT, "nemotron-speech-streaming-en-0.6b-560ms", "fr-FR").unwrap_err().message, "Doesn't cover French: this model is English only.");
        assert!(local_supports(ORT, "nemotron-speech-streaming-en-0.6b-560ms", "en-GB").is_ok());
        assert!(local_supports(ORT, "nemotron-3.5-asr-streaming-0.6b-560ms", "fr-FR").is_ok());
        assert!(local_supports(ORT, "nemotron-3.5-asr-streaming-0.6b-560ms", "no-NO").is_ok(), "Norwegian is listed as nb");
        assert!(local_supports(ORT, "nemotron-3.5-asr-streaming-0.6b-560ms", "he-IL").is_err());
    }

    #[test]
    fn import_honours_the_languages_of_every_registry_model() {
        use crate::stt::local_engines::model_registry::{get_engines, get_models_for_engine};
        let mut checked = 0;
        for engine in get_engines() {
            for model in get_models_for_engine(engine.engine) {
                let Some(info) = &model.info else { continue };
                let english = ["en"];
                let languages: &[&str] = if info.languages.is_empty() { &english } else { info.languages };
                for code in languages {
                    assert!(local_supports(engine.engine, model.model_id, &format!("{code}-XX")).is_ok(), "{} should take {code}", model.model_id);
                }
                // A language no model lists is refused, and "auto" never is.
                assert!(local_supports(engine.engine, model.model_id, "xx-XX").is_err(), "{} should refuse xx", model.model_id);
                assert!(local_supports(engine.engine, model.model_id, "auto").is_ok());
                checked += 1;
            }
        }
        assert!(checked >= 10, "the registry was not read ({checked} models)");
    }

    #[test]
    fn the_default_is_the_them_provider_when_it_can_take_a_file() {
        let mut inventory = inv();
        inventory.deepgram_key = Some("k".into());
        inventory.groq_key = Some("g".into());
        inventory.local_models = vec![local(WHISPER_CPP, "large-v3-turbo", 5, 3)];
        let mut listed = options(&inventory, "en-US");
        mark_default(&mut listed, &inventory, Some((GROQ, None)));
        assert_eq!(default_of(&listed), Some((GROQ.to_string(), Some("whisper-large-v3-turbo".to_string()))));

        let mut listed = options(&inventory, "en-US");
        mark_default(&mut listed, &inventory, Some((WHISPER_CPP, Some("large-v3-turbo"))));
        assert_eq!(default_of(&listed), Some((WHISPER_CPP.to_string(), Some("large-v3-turbo".to_string()))));
        assert_eq!(listed.iter().filter(|o| o.is_default).count(), 1);
    }

    #[test]
    fn a_them_provider_that_cannot_take_a_file_gives_the_best_local_model() {
        let mut inventory = inv();
        inventory.deepgram_key = Some("k".into());
        inventory.local_models = vec![local(WHISPER_CPP, "base", 3, 4), local(WHISPER_CPP, "large-v3-turbo", 5, 3), local(WHISPER_CPP, "small", 4, 3)];
        for them in ["web_speech", "windows_native", "cartesia", "openai_live", "azure_speech"] {
            let mut listed = options(&inventory, "en-US");
            mark_default(&mut listed, &inventory, Some((them, None)));
            assert_eq!(default_of(&listed), Some((WHISPER_CPP.to_string(), Some("large-v3-turbo".to_string()))), "{them}");
        }
        // A Them provider that is set up but has no key: also the best local one.
        let mut listed = options(&inventory, "en-US");
        mark_default(&mut listed, &inventory, Some((GROQ, None)));
        assert_eq!(default_of(&listed).unwrap().0, WHISPER_CPP);
    }

    #[test]
    fn with_no_local_model_the_first_cloud_provider_that_is_set_up_is_the_default_and_with_nothing_there_is_none() {
        let mut inventory = inv();
        inventory.groq_key = Some("g".into());
        let mut listed = options(&inventory, "en-US");
        mark_default(&mut listed, &inventory, None);
        assert_eq!(default_of(&listed).unwrap().0, GROQ);
        let mut nothing = options(&inv(), "en-US");
        mark_default(&mut nothing, &inv(), None);
        assert_eq!(default_of(&nothing), None);
    }

    #[test]
    fn a_default_that_does_not_cover_the_language_is_passed_over() {
        let mut inventory = inv();
        inventory.local_models = vec![local(WHISPER_CPP, "distil-large-v3", 5, 4), local(WHISPER_CPP, "base", 3, 4)];
        let mut listed = options(&inventory, "de-DE");
        mark_default(&mut listed, &inventory, Some((WHISPER_CPP, Some("distil-large-v3"))));
        assert_eq!(default_of(&listed).unwrap().1.as_deref(), Some("base"));
    }

    #[test]
    fn deepgram_is_built_with_the_key_the_model_and_the_vocabulary() {
        let mut inventory = inv();
        inventory.deepgram_key = Some("dg".into());
        let vocabulary = vec!["NexQ".to_string(), "Kubernetes".to_string()];
        let choice = ProviderChoice { id: DEEPGRAM.into(), model: Some("nova-3".into()) };
        let FileProvider::Deepgram(req) = resolve(&inventory, &choice, "en-US", &vocabulary).unwrap() else { panic!() };
        assert_eq!((req.api_key.as_str(), req.model.as_str(), req.language.as_str()), ("dg", "nova-3", "en-US"));
        assert_eq!(req.keyterms, vocabulary);
        // An older model takes no keyterms.
        let older = ProviderChoice { id: DEEPGRAM.into(), model: Some("nova-2".into()) };
        let FileProvider::Deepgram(req) = resolve(&inventory, &older, "en-US", &vocabulary).unwrap() else { panic!() };
        assert!(req.keyterms.is_empty());
        assert!(resolve(&inv(), &choice, "en-US", &[]).unwrap_err().message.contains("Deepgram key"));
    }

    #[test]
    fn groq_and_openai_are_built_with_a_language_code_and_the_vocabulary_prompt() {
        let mut inventory = inv();
        inventory.groq_key = Some("gq".into());
        inventory.openai.openai_key = Some("sk-openai".into());
        let vocabulary = vec!["NexQ".to_string()];
        let FileProvider::Whisper(groq) = resolve(&inventory, &ProviderChoice { id: GROQ.into(), model: None }, "fr-FR", &vocabulary).unwrap() else { panic!() };
        assert_eq!((groq.api_key.as_str(), groq.language.as_deref(), groq.model.as_str()), ("gq", Some("fr"), "whisper-large-v3-turbo"));
        assert!(groq.prompt.contains("NexQ"));
        assert!(groq.base_url.ends_with("/openai/v1"));
        let FileProvider::Whisper(openai) = resolve(&inventory, &ProviderChoice { id: OPENAI.into(), model: None }, "auto", &[]).unwrap() else { panic!() };
        assert_eq!((openai.base_url.as_str(), openai.language, openai.model.as_str()), ("https://api.openai.com/v1", None, "whisper-1"));
        assert_eq!(openai.api_key, "sk-openai");
    }

    #[test]
    fn the_openai_key_is_never_sent_to_a_custom_server() {
        let mut inventory = inv();
        inventory.openai = OpenAiSetting { base_url: Some("http://127.0.0.1:8000/v1/".into()), model: Some("large".into()), openai_key: Some("sk-secret".into()), custom_key: None };
        let FileProvider::Whisper(req) = resolve(&inventory, &ProviderChoice { id: OPENAI.into(), model: None }, "en", &[]).unwrap() else { panic!() };
        assert_eq!(req.base_url, "http://127.0.0.1:8000/v1");
        assert_eq!(req.api_key, "", "the server has no key of its own: nothing is sent");
        assert_eq!(req.model, "large");
        inventory.openai.custom_key = Some("local-key".into());
        let FileProvider::Whisper(req) = resolve(&inventory, &ProviderChoice { id: OPENAI.into(), model: None }, "en", &[]).unwrap() else { panic!() };
        assert_eq!(req.api_key, "local-key");
    }

    #[test]
    fn a_local_model_resolves_to_its_engine_and_a_missing_one_says_to_download_it() {
        let mut inventory = inv();
        inventory.local_models = vec![local(WHISPER_CPP, "small", 4, 3), local(PARAKEET, "parakeet-tdt-0.6b-v3-int8", 5, 4)];
        let FileProvider::WhisperCpp { model_path } = resolve(&inventory, &ProviderChoice { id: WHISPER_CPP.into(), model: Some("small".into()) }, "en-US", &[]).unwrap() else { panic!() };
        assert_eq!(model_path, PathBuf::from("C:/models/small"));
        assert!(matches!(resolve(&inventory, &ProviderChoice { id: PARAKEET.into(), model: None }, "de-DE", &[]).unwrap(), FileProvider::Onnx { .. }));
        let missing = resolve(&inventory, &ProviderChoice { id: WHISPER_CPP.into(), model: Some("medium".into()) }, "en-US", &[]).unwrap_err();
        assert_eq!(missing.code, "model.notDownloaded");
        let wrong_language = resolve(&inventory, &ProviderChoice { id: PARAKEET.into(), model: None }, "ja-JP", &[]).unwrap_err();
        assert_eq!(wrong_language.code, "import.languageMany");
        assert!(wrong_language.message.contains("Doesn't cover Japanese") && wrong_language.message.contains("covers 25 languages"), "{wrong_language}");
        assert_eq!(wrong_language.params["languageCode"], "ja");
    }

    #[test]
    fn providers_that_only_work_live_are_refused() {
        for id in ["web_speech", "windows_native", "azure_speech", "azure_mai_streaming", "cartesia", "openai_live", "gigaam", "nonsense"] {
            let err = resolve(&inv(), &ProviderChoice { id: id.into(), model: None }, "en", &[]).unwrap_err();
            assert!(err.message.contains("can not take a file"), "{id}: {err}");
        }
    }

    #[test]
    fn language_codes_for_the_whisper_apis() {
        assert_eq!(whisper_language("en-US").as_deref(), Some("en"));
        assert_eq!(whisper_language("pt-BR").as_deref(), Some("pt"));
        assert_eq!(whisper_language("auto"), None);
        assert_eq!(whisper_language(""), None);
    }
}
