use std::sync::Arc;
use crate::user_error::UserError;
use tauri::{command, State};
use tokio::sync::Mutex as TokioMutex;

use crate::llm::provider::{GenerationParams, LLMMessage, LLMProvider, TokenSink};
use crate::llm::{create_provider, LLMRouter, ProviderConfig, ProviderType};
use crate::llm::openrouter_models;
use crate::state::AppState;

/// Resolve the provider for a read-only operation (model listing, connection test).
///
/// A JSON `ProviderConfig` builds a temporary provider and never touches the
/// router; a bare type name (or anything else) uses the currently active provider.
fn resolve_provider(
    llm: &std::sync::Mutex<LLMRouter>,
    provider: &str,
) -> Result<Arc<TokioMutex<Box<dyn LLMProvider>>>, UserError> {
    if let Ok(config) = serde_json::from_str::<ProviderConfig>(provider) {
        let temp = create_provider(&config).map_err(crate::llm::coded_setup_error)?;
        return Ok(Arc::new(TokioMutex::new(temp)));
    }

    let router = llm
        .lock()
        .map_err(|_| UserError::busy())?;
    router
        .get_provider()
        .map_err(|e| e.user_error(|reason| UserError::because("ai.noActiveProvider", reason)))
}

#[command]
pub async fn set_llm_provider(
    provider: String,
    state: State<'_, AppState>,
) -> Result<(), UserError> {
    // Parse the provider config from the JSON string, or create a simple one from the provider name
    let config: ProviderConfig = match serde_json::from_str(&provider) {
        Ok(config) => config,
        Err(_) => {
            // Treat the input as just a provider type name
            ProviderConfig {
                provider_type: provider.clone(),
                api_key: None,
                base_url: None,
                auth_type: None,
                auth_value: None,
                auth_header: None,
                thinking: Default::default(),
                extra_request_json: None,
            }
        }
    };

    let llm = state
        .llm
        .as_ref()
        .ok_or_else(UserError::not_ready)?;

    let mut router = llm
        .lock()
        .map_err(|_| UserError::busy())?;

    // Log the provider type only: the raw config JSON carries the API key / auth value.
    let provider_type = config.provider_type.clone();
    // Which local server live answers use, so background AI runs on the same one yield.
    if let Ok(pt) = ProviderType::from_str(&provider_type) {
        crate::ai_runs::LiveGate::global().set_target(crate::ai_runs::LiveTarget::for_provider(&pt, config.base_url.as_deref()));
    }
    // Background AI runs find this provider's endpoint (a custom or remote
    // Ollama address) here; the key is never kept.
    if let Some(ai) = state.ai_runs.as_ref() {
        ai.set_hint(config.clone());
    }
    router
        .set_provider(config)
        .map_err(|e| e.user_error(|reason| UserError::because("ai.setProviderFailed", reason)))?;

    // A CLI agent provider: its sessions are the ones to keep. The previous CLI's
    // sessions close in the background, and its health no longer applies.
    drop(router);
    if let Some(kind) = ProviderType::from_str(&provider_type).ok().and_then(|p| p.cli_agent_kind()) {
        if state.cli_settings.set_active(kind) {
            state.claude_health.mark_healthy();
            let sessions = state.agent_sessions.clone();
            tauri::async_runtime::spawn(async move {
                let closed = sessions.close_other_kinds().await;
                if closed > 0 {
                    log::info!("closed {closed} session(s) of the previous CLI agent");
                }
            });
        }
    }

    // "Automatic" model names (notes, brief, memory, recaps) follow the provider in use:
    // fetch its model list in the background if one is due (never during a live answer).
    if let Some(runs) = state.ai_runs.clone() {
        let provider = provider_type.clone();
        tauri::async_runtime::spawn(async move {
            runs.refresh_models(&provider).await;
        });
    }
    log::info!("LLM provider set to: {}", provider_type);
    Ok(())
}

#[command]
pub async fn list_models(
    provider: String,
    state: State<'_, AppState>,
) -> Result<String, UserError> {
    let llm = state
        .llm
        .as_ref()
        .ok_or_else(UserError::not_ready)?;

    // A JSON config uses a temporary provider; the active provider is never switched.
    let provider_arc = resolve_provider(llm, &provider)?;

    let provider_guard = provider_arc.lock().await;
    let models = provider_guard
        .list_models()
        .await
        .map_err(|e| e.user_error(|reason| UserError::because("ai.listModelsFailed", reason)))?;

    serde_json::to_string(&models).map_err(UserError::internal)
}

#[command]
pub async fn set_active_model(
    _provider: String,
    model_id: String,
    state: State<'_, AppState>,
) -> Result<(), UserError> {
    let llm = state
        .llm
        .as_ref()
        .ok_or_else(UserError::not_ready)?;

    let mut router = llm
        .lock()
        .map_err(|_| UserError::busy())?;

    router.set_active_model(model_id.clone());
    log::info!("Active model set to: {}", model_id);
    Ok(())
}

#[command]
pub async fn test_llm_connection(
    provider: String,
    state: State<'_, AppState>,
) -> Result<bool, UserError> {
    let llm = state
        .llm
        .as_ref()
        .ok_or_else(UserError::not_ready)?;

    // A JSON config uses a temporary provider; the active provider is never switched.
    let provider_arc = resolve_provider(llm, &provider)?;

    let provider_guard = provider_arc.lock().await;
    provider_guard.test_connection_coded().await
}

/// Checks the active model before meeting creation. The probe carries a fixed
/// prompt without workspace material, tools, images or conversation history.
#[command]
pub async fn check_meeting_ai(app: tauri::AppHandle, state: State<'_, AppState>) -> Result<(), UserError> {
    let llm = state.llm.as_ref().ok_or_else(UserError::not_ready)?;
    let (active, model, cli) = {
        let router = llm.lock().map_err(|_| UserError::busy())?;
        (
            router.get_provider().map_err(UserError::from)?,
            router.active_model().to_owned(),
            router.active_provider_type().and_then(ProviderType::cli_agent_kind).is_some(),
        )
    };
    probe_meeting_model(&active, &model, cli, app).await
}

async fn probe_meeting_model(
    active: &TokioMutex<Box<dyn LLMProvider>>,
    model: &str,
    cli: bool,
    app: tauri::AppHandle,
) -> Result<(), UserError> {
    let check = async {
        let provider = active.lock().await;
        if cli {
            // Defer CLI session launch to start_meeting, where the workspace and
            // its source permissions are known.
            return provider.test_connection_coded().await;
        }
        let received = Arc::new(std::sync::atomic::AtomicBool::new(false));
        let sink: TokenSink = {
            let received = Arc::clone(&received);
            Arc::new(move |text| {
                if !text.trim().is_empty() {
                    received.store(true, std::sync::atomic::Ordering::Relaxed);
                }
            })
        };
        provider.stream_completion(
            vec![LLMMessage { role: "user".to_owned(), content: "Reply with OK.".to_owned() }],
            model,
            GenerationParams { max_tokens: Some(24), silent: true, thinking_auto_off: true, ..Default::default() },
            app,
            Some(sink),
        ).await.map_err(UserError::from)?;
        Ok(received.load(std::sync::atomic::Ordering::Relaxed))
    };
    match tokio::time::timeout(std::time::Duration::from_secs(20), check).await {
        Ok(Ok(true)) => Ok(()),
        Ok(Ok(false)) => Err(UserError::because("ai.invalidResponse", "the readiness check received no answer")),
        Ok(Err(error)) => Err(error),
        Err(_) => Err(UserError::because("ai.connectionFailed", "the readiness check timed out")),
    }
}

#[derive(serde::Deserialize)]
pub struct MeetingAiReserveRequest {
    provider: String,
    model: String,
    base_url: Option<String>,
}

fn is_local_provider(kind: &ProviderType) -> bool {
    matches!(kind, ProviderType::Ollama | ProviderType::LmStudio | ProviderType::Custom)
}

fn local_custom_endpoint(value: Option<&str>) -> Option<String> {
    let url = reqwest::Url::parse(value?.trim()).ok()?;
    let host = url.host_str()?;
    let local = host == "localhost"
        || host.trim_matches(['[', ']']).parse::<std::net::IpAddr>().is_ok_and(|ip| ip.is_loopback());
    (local && matches!(url.scheme(), "http" | "https")
        && url.username().is_empty() && url.password().is_none()
        && url.query().is_none() && url.fragment().is_none())
        .then(|| url.as_str().trim_end_matches('/').to_owned())
}

pub(crate) async fn prepare_meeting_ai_reserve(
    state: &AppState,
    request: MeetingAiReserveRequest,
    app: tauri::AppHandle,
) -> Result<crate::state::MeetingAiReserve, UserError> {
    let kind = ProviderType::from_str(request.provider.trim()).map_err(UserError::from)?;
    let model = request.model.trim().to_owned();
    let llm = state.llm.as_ref().ok_or_else(UserError::not_ready)?;
    {
        let current = llm.lock().map_err(|_| UserError::busy())?;
        if model.is_empty() || kind.is_cli_agent()
            || (request.base_url.as_deref().is_none_or(|url| url.trim().is_empty())
                && current.active_provider_type() == Some(&kind) && current.active_model() == model)
        {
            return Err(UserError::because("ai.notConfigured", "choose a different, non-subscription provider/model pair"));
        }
        if !is_local_provider(&kind)
            && current.active_provider_type().is_none_or(|active| is_local_provider(active) || active.is_cli_agent())
        {
            return Err(UserError::because("ai.notConfigured", "choose a local backup model for this meeting"));
        }
    }
    let has_url = request.base_url.as_deref().is_some_and(|url| !url.trim().is_empty());
    let base_url = if kind == ProviderType::Custom || (is_local_provider(&kind) && has_url) {
        Some(local_custom_endpoint(request.base_url.as_deref())
            .ok_or_else(|| UserError::because("ai.notConfigured", "the backup needs a loopback URL without credentials"))?)
    } else {
        None
    };
    let client = if is_local_provider(&kind) {
        let http = reqwest::Client::builder()
            .no_proxy()
            .redirect(reqwest::redirect::Policy::none())
            .connect_timeout(std::time::Duration::from_secs(10))
            .read_timeout(std::time::Duration::from_secs(45))
            .build().map_err(UserError::internal)?;
        let client: Box<dyn LLMProvider> = match kind {
            ProviderType::Ollama => Box::new(crate::llm::ollama::OllamaClient::new(base_url.as_deref()).with_http_client(http)),
            ProviderType::LmStudio => Box::new(crate::llm::openai_compat::create_lm_studio_client(base_url.as_deref()).with_http_client(http)),
            ProviderType::Custom => Box::new(crate::llm::custom::CustomClient::new(crate::llm::custom::CustomConfig {
                base_url: base_url.clone().expect("validated Custom backup URL"),
                auth_type: crate::llm::custom::CustomAuthType::None,
                auth_value: None,
                auth_header: None,
            }).with_http_client(http)),
            _ => unreachable!("checked local provider"),
        };
        client
    } else {
        let credentials = state.credentials.as_ref().ok_or_else(UserError::not_ready)?;
        let api_key = credentials.lock().map_err(|_| UserError::busy())?
            .get_key(kind.as_str()).map_err(UserError::internal)?;
        create_provider(&ProviderConfig {
            provider_type: kind.as_str().to_owned(),
            api_key,
            base_url: None,
            auth_type: None,
            auth_value: None,
            auth_header: None,
            thinking: Default::default(),
            extra_request_json: None,
        }).map_err(crate::llm::coded_setup_error)?
    };
    let provider = Arc::new(TokioMutex::new(client));
    probe_meeting_model(&provider, &model, false, app).await?;
    Ok(crate::state::MeetingAiReserve { provider, model, kind, base_url })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn custom_meeting_reserve_accepts_only_credential_free_loopback_urls() {
        for endpoint in ["http://127.0.0.1:4219/v1", "http://localhost:4219/v1", "https://[::1]:4219/v1"] {
            assert_eq!(local_custom_endpoint(Some(&format!("{endpoint}/"))).as_deref(), Some(endpoint));
        }
        for endpoint in [
            "https://example.com/v1", "http://localhost.example.com/v1",
            "http://user:token@localhost/v1", "http://localhost/v1?token=value",
            "http://localhost/v1#auth", "ftp://localhost/v1", "http://0.0.0.0/v1",
        ] {
            assert!(local_custom_endpoint(Some(endpoint)).is_none(), "{endpoint}");
        }
    }
}

#[command]
pub async fn get_llm_providers() -> Result<String, UserError> {
    let providers = LLMRouter::get_all_providers();
    serde_json::to_string(&providers)
        .map_err(UserError::internal)
}

#[command]
pub async fn list_openrouter_models(
    force_refresh: bool,
    state: State<'_, AppState>,
) -> Result<String, UserError> {
    // Check cache first (unless force refresh)
    if !force_refresh {
        let cache_guard = state
            .openrouter_cache
            .lock()
            .map_err(|_| UserError::busy())?;
        if let Some(ref cache) = *cache_guard {
            if cache.is_valid() {
                log::info!(
                    "OpenRouter models: returning {} cached models",
                    cache.models.len()
                );
                return serde_json::to_string(&cache.models)
                    .map_err(UserError::internal);
            }
        }
    }

    // Get API key from CredentialManager
    let api_key = {
        let cred_mgr = state
            .credentials
            .as_ref()
            .ok_or_else(UserError::not_ready)?;
        let cred = cred_mgr
            .lock()
            .map_err(|_| UserError::busy())?;
        cred.get_key("openrouter")
            .map_err(|e| UserError::because("credentials.readFailed", e))?
            .ok_or_else(|| UserError::new("ai.openRouterKeyMissing"))?
    };

    // Fetch from API
    let models = openrouter_models::fetch_openrouter_models(&api_key).await?;
    let model_count = models.len();

    // Update cache
    {
        let mut cache_guard = state
            .openrouter_cache
            .lock()
            .map_err(|_| UserError::busy())?;
        *cache_guard = Some(openrouter_models::OpenRouterModelCache::new(models.clone()));
    }

    log::info!(
        "OpenRouter models: fetched and cached {} models",
        model_count
    );

    serde_json::to_string(&models).map_err(UserError::internal)
}
