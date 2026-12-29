use tauri::{command, AppHandle, Manager};

use crate::user_error::UserError;
use crate::state::AppState;
use crate::stt::provider::{self, STTProviderType};

/// Switch the active STT provider.
///
/// `provider` is one of: "windows_native", "deepgram", "whisper_api", "azure_speech", "groq_whisper", "cartesia"
#[command]
pub async fn set_stt_provider(app: AppHandle, provider: String) -> Result<(), UserError> {
    let provider_type = STTProviderType::from_str(&provider)
        .ok_or_else(|| UserError::new("stt.unknownProvider").with("provider", provider.as_str()))?;

    let state = app.state::<AppState>();

    // Initialize STTRouter if not yet created
    ensure_stt_initialized(&app, &state)?;

    let stt_arc = state
        .stt
        .as_ref()
        .ok_or_else(UserError::not_ready)?
        .clone();

    // We need to use a tokio task since set_provider is async
    // but we're holding a std::sync::Mutex
    let mut router = stt_arc
        .lock()
        .map_err(|_| UserError::busy())?;

    if provider_type == STTProviderType::GoogleLive {
        router.set_google_live_service_account(google_live_credentials(&state).as_deref());
    }

    // Load API key from credentials for the selected provider
    if let Some(ref cred_arc) = state.credentials {
        if let Ok(cred) = cred_arc.lock() {
            match provider_type {
                STTProviderType::Deepgram => {
                    if let Ok(Some(key)) = cred.get_key("deepgram") {
                        router.set_deepgram_api_key(&key);
                    }
                }
                STTProviderType::WhisperApi => {
                    load_whisper_api_credentials(&mut router, &cred);
                }
                STTProviderType::AzureSpeech => {
                    if let Ok(Some(key)) = cred.get_key("azure_speech") {
                        router.set_azure_speech_key(&key);
                    }
                    if let Ok(Some(region)) = cred.get_key("azure_speech_region") {
                        router.set_azure_speech_region(&region);
                    }
                }
                STTProviderType::AzureMaiStreaming => {
                    // Per-party routing reads these credentials directly when
                    // it creates each provider; do not cache the MAI key here.
                }
                STTProviderType::GroqWhisper => {
                    if let Ok(Some(key)) = cred.get_key("groq_whisper") {
                        router.set_groq_whisper_api_key(&key);
                    }
                }
                STTProviderType::Cartesia => {
                    if let Ok(Some(key)) = cred.get_key("cartesia") {
                        router.set_cartesia_api_key(&key);
                    }
                }
                STTProviderType::GoogleLive => {},
                STTProviderType::WindowsNative | STTProviderType::WhisperCpp => {
                    // No API key needed for local providers
                }
                STTProviderType::WebSpeech => {
                    // Frontend-only — no API key needed
                }
                STTProviderType::GigaAm | STTProviderType::SherpaOnnx | STTProviderType::OrtStreaming | STTProviderType::ParakeetTdt => {
                    // Local providers — no API key needed
                }
            }
        }
    }

    // For async operations on the router, we use block_in_place
    // since the Mutex is std::sync, not tokio
    tokio::task::block_in_place(|| {
        let rt = tokio::runtime::Handle::current();
        rt.block_on(async { router.set_provider(provider_type).await })
    })?;

    log::info!("STT provider set to: {}", provider);
    Ok(())
}

/// Test whether a given STT provider is available and configured correctly.
#[command]
pub async fn test_stt_connection(app: AppHandle, provider: String) -> Result<bool, UserError> {
    let provider_type = STTProviderType::from_str(&provider)
        .ok_or_else(|| UserError::new("stt.unknownProvider").with("provider", provider.as_str()))?;

    let state = app.state::<AppState>();

    if provider_type == STTProviderType::GigaAm {
        let manager = state.model_manager.as_ref().ok_or_else(UserError::not_ready)?;
        let manager = manager.lock().map_err(|_| UserError::busy())?;
        return Ok(manager.is_model_downloaded("gigaam", crate::stt::local_engines::model_registry::GIGAAM_MODEL_ID));
    }

    // MAI's test opens a short-lived SDK bridge session. Read its credentials
    // fresh from secure storage and avoid holding the blocking STTRouter mutex
    // across the asynchronous SDK probe.
    if provider_type == STTProviderType::AzureMaiStreaming {
        let (key, region) = get_azure_mai_credentials(&state)?;
        return crate::stt::azure_mai_streaming::test_azure_mai_connection(app, key, region).await;
    }

    if provider_type == STTProviderType::GoogleLive {
        return test_google_live_connection(google_live_credentials(&state).unwrap_or_default()).await;
    }

    // Initialize STTRouter if needed
    ensure_stt_initialized(&app, &state)?;

    let stt_arc = state
        .stt
        .as_ref()
        .ok_or_else(UserError::not_ready)?
        .clone();

    let mut router = stt_arc
        .lock()
        .map_err(|_| UserError::busy())?;

    // Load API keys from credentials before testing
    if let Some(ref cred_arc) = state.credentials {
        if let Ok(cred) = cred_arc.lock() {
            match provider_type {
                STTProviderType::Deepgram => {
                    if let Ok(Some(key)) = cred.get_key("deepgram") {
                        router.set_deepgram_api_key(&key);
                    }
                }
                STTProviderType::WhisperApi => {
                    load_whisper_api_credentials(&mut router, &cred);
                }
                STTProviderType::AzureSpeech => {
                    if let Ok(Some(key)) = cred.get_key("azure_speech") {
                        router.set_azure_speech_key(&key);
                    }
                    if let Ok(Some(region)) = cred.get_key("azure_speech_region") {
                        router.set_azure_speech_region(&region);
                    }
                }
                STTProviderType::AzureMaiStreaming => {
                    // Handled above without holding the router lock.
                }
                STTProviderType::GroqWhisper => {
                    if let Ok(Some(key)) = cred.get_key("groq_whisper") {
                        router.set_groq_whisper_api_key(&key);
                    }
                }
                STTProviderType::Cartesia => {
                    if let Ok(Some(key)) = cred.get_key("cartesia") {
                        router.set_cartesia_api_key(&key);
                    }
                }
                STTProviderType::GoogleLive => {},
                STTProviderType::WindowsNative | STTProviderType::WhisperCpp => {}
                STTProviderType::WebSpeech => {}
                STTProviderType::GigaAm | STTProviderType::SherpaOnnx | STTProviderType::OrtStreaming | STTProviderType::ParakeetTdt => {
                    // Local providers — no API key needed
                }
            }
        }
    }

    let result = tokio::task::block_in_place(|| {
        let rt = tokio::runtime::Handle::current();
        rt.block_on(async { router.test_provider_connection(&provider_type).await })
    })?;

    Ok(result)
}

/// Load the Whisper API settings into the router: the OpenAI key, the optional
/// key for a custom endpoint, and the optional custom endpoint and model.
/// Missing values clear the cached ones so a removed value does not linger.
fn load_whisper_api_credentials(
    router: &mut crate::stt::STTRouter,
    cred: &crate::credentials::CredentialManager,
) {
    use crate::stt::whisper_api as w;
    let get = |key: &str| {
        cred.get_key(key)
            .ok()
            .flatten()
            .filter(|v| !v.trim().is_empty())
    };
    router.set_whisper_api_config(
        get(w::OPENAI_KEY_CREDENTIAL_KEY).as_deref(),
        get(w::CUSTOM_KEY_CREDENTIAL_KEY).as_deref(),
        get(w::BASE_URL_CREDENTIAL_KEY).as_deref(),
        get(w::MODEL_CREDENTIAL_KEY).as_deref(),
    );
}

/// Read Azure MAI credentials directly from secure storage. There is
/// intentionally no environment-variable or STTRouter cache fallback.
fn get_azure_mai_credentials(state: &AppState) -> Result<(String, String), UserError> {
    let credentials = state
        .credentials
        .as_ref()
        .ok_or_else(UserError::not_ready)?;
    let credentials = credentials
        .lock()
        .map_err(|_| UserError::busy())?;
    let key = credentials
        .get_key(crate::stt::azure_mai_streaming::ID)
        .map_err(|e| UserError::because("credentials.readFailed", e))?
        .ok_or_else(|| UserError::new("stt.maiKeyMissing"))?;
    let region = credentials
        .get_key(crate::stt::azure_mai_streaming::REGION_KEY)
        .map_err(|e| UserError::because("credentials.readFailed", e))?
        .ok_or_else(|| UserError::new("stt.maiRegionMissing"))?;
    Ok((key, region))
}

/// Update whisper.cpp dual-pass configuration. Takes effect immediately,
/// even during an active meeting.
#[command]
pub async fn update_whisper_dual_pass_config(
    app: AppHandle,
    short_chunk_secs: f32,
    long_chunk_secs: f32,
    pause_secs: f32,
) -> Result<(), UserError> {
    use crate::stt::provider::DualPassConfig;

    let new_config = DualPassConfig {
        short_chunk_secs: short_chunk_secs.clamp(0.3, 5.0),
        long_chunk_secs: long_chunk_secs.clamp(1.0, 10.0),
        pause_secs: pause_secs.clamp(0.3, 5.0),
    };

    // Write to the shared config — WhisperCppSTT reads this on each feed_audio call.
    let config_arc = app.state::<AppState>().whisper_config.clone();
    let result = {
        match config_arc.write() {
            Ok(mut cfg) => {
                *cfg = new_config;
                log::info!(
                    "Whisper dual-pass config updated: fast={}s, correction={}s, pause={}s",
                    cfg.short_chunk_secs,
                    cfg.long_chunk_secs,
                    cfg.pause_secs
                );
                Ok(())
            }
            Err(_) => Err(UserError::busy()),
        }
    };
    result
}

/// List available STT providers with their metadata.
#[command]
pub async fn get_available_stt_providers() -> Result<String, UserError> {
    let providers = provider::list_available_providers();
    serde_json::to_string(&providers)
        .map_err(UserError::internal)
}

/// Ensure the STTRouter is initialized in the app state.
/// This is a helper that initializes lazily on first use.
fn ensure_stt_initialized(_app: &AppHandle, state: &AppState) -> Result<(), UserError> {
    // The AppState.stt field is Option<Arc<Mutex<STTRouter>>>.
    // Since AppState is behind Tauri's managed state (immutable reference),
    // we can't directly mutate it here. The STTRouter should be initialized
    // in lib.rs setup. For now, if it's None, we log a warning.
    //
    // In practice, lib.rs should initialize it during setup just like LLMRouter.
    if state.stt.is_none() {
        log::warn!("STT router not initialized — it should be initialized in app setup");
        return Err(UserError::new("stt.notReady"));
    }
    Ok(())
}

/// Update the Deepgram model/feature configuration.
/// The config takes effect on the next Deepgram connection (not mid-stream).
#[command]
pub async fn update_deepgram_config(app: AppHandle, config_json: String) -> Result<(), UserError> {
    let config: crate::stt::deepgram::DeepgramConfig = serde_json::from_str(&config_json)
        .map_err(UserError::internal)?;

    let state = app.state::<AppState>();
    if let Some(ref stt_arc) = state.stt {
        let mut router = stt_arc
            .lock()
            .map_err(|_| UserError::busy())?;
        router.set_deepgram_config(config);
        log::info!("Deepgram config updated via IPC");
    }
    Ok(())
}

/// Update the Groq Whisper configuration.
/// Takes effect immediately — the running provider reads the shared config
/// on each API call, so settings changes apply to the very next batch.
#[command]
pub async fn update_groq_config(app: AppHandle, config_json: String) -> Result<(), UserError> {
    let config: crate::stt::groq_whisper::GroqConfig = serde_json::from_str(&config_json)
        .map_err(UserError::internal)?;

    let state = app.state::<AppState>();

    // Preserve the router's current language — config updates must not clobber it.
    let current_language = if let Some(ref stt_arc) = state.stt {
        let router = stt_arc
            .lock()
            .map_err(|_| UserError::busy())?;
        router.language.clone()
    } else {
        config.language.clone()
    };

    // Update the shared config Arc — running providers read this on each API call.
    // Apply the preserved language so the shared Arc stays in sync with the router.
    {
        let mut cfg = state
            .shared_groq_config
            .write()
            .map_err(|_| UserError::busy())?;
        *cfg = config.clone();
        cfg.language = current_language.clone();
    }

    // Also update the STTRouter's copy (for new provider creation)
    if let Some(ref stt_arc) = state.stt {
        let mut router = stt_arc
            .lock()
            .map_err(|_| UserError::busy())?;
        let mut config_with_lang = config;
        config_with_lang.language = current_language;
        router.set_groq_config(config_with_lang);
    }

    log::info!("Groq config updated via IPC (applies immediately to running provider)");
    Ok(())
}

/// Set the recognition language for all STT providers.
/// Accepts BCP-47 codes (e.g., "es-ES", "en-US"). Takes effect on next connection.
#[command]
pub async fn set_stt_language(app: AppHandle, language: String) -> Result<(), UserError> {
    let state = app.state::<AppState>();

    // Keep shared_groq_config in sync — Groq reads it on every API call via current_config().
    {
        let mut cfg = state
            .shared_groq_config
            .write()
            .map_err(|_| UserError::busy())?;
        cfg.language = language.clone();
    }

    if let Some(ref stt_arc) = state.stt {
        let mut router = stt_arc
            .lock()
            .map_err(|_| UserError::busy())?;
        router.set_language(&language);
        log::info!("STT language set to: {}", language);
    }
    Ok(())
}

/// Set the universal pause threshold for transcript line-breaking.
/// Takes effect immediately for system audio STT (the spawned task reads
/// the atomic value on each result). Value is in milliseconds.
#[command]
pub async fn set_pause_threshold(app: AppHandle, ms: u64) -> Result<(), UserError> {
    use std::sync::atomic::Ordering;
    let state = app.state::<AppState>();
    state.pause_threshold_ms.store(ms, Ordering::Relaxed);
    log::info!("Pause threshold updated to {}ms", ms);
    Ok(())
}

/// Get the current pause threshold (ms).
#[command]
pub async fn get_pause_threshold(app: AppHandle) -> Result<u64, UserError> {
    use std::sync::atomic::Ordering;
    let state = app.state::<AppState>();
    Ok(state.pause_threshold_ms.load(Ordering::Relaxed))
}

/// Estimate Deepgram cost for a given meeting duration.
/// Returns JSON: { "cost_usd": 0.46, "streams": 2, "rate_per_min": 0.0043 }
#[command]
pub async fn estimate_deepgram_cost(duration_minutes: f32) -> Result<String, UserError> {
    let streams = 2u32; // typically You + Them
    let (cost, rate) = crate::stt::deepgram::estimate_cost(duration_minutes, streams);
    let result = serde_json::json!({
        "cost_usd": (cost * 100.0).round() / 100.0,
        "streams": streams,
        "rate_per_min": rate,
    });
    serde_json::to_string(&result)
        .map_err(UserError::internal)
}

fn google_live_credentials(state: &AppState) -> Option<String> {
    state.credentials.as_ref()?.lock().ok()?.get_key("google_live").ok().flatten()
}

/// Probe supplied credentials without replacing a working credential in secure storage.
#[command]
pub async fn test_google_live_connection(credentials: String) -> Result<bool, UserError> {
    let p = crate::stt::google_live::GoogleLiveSTT::with_service_account(&credentials);
    crate::stt::provider::STTProvider::test_connection(&p).await.map_err(|e| crate::stt::user_error_of(e.as_ref()))
}
