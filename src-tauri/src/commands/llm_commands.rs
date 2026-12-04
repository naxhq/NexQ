use std::sync::Arc;
use crate::user_error::UserError;
use tauri::{command, State};
use tokio::sync::Mutex as TokioMutex;

use crate::llm::provider::LLMProvider;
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
        let temp = create_provider(&config).map_err(|e| UserError::because("ai.providerSetupFailed", e))?;
        return Ok(Arc::new(TokioMutex::new(temp)));
    }

    let router = llm
        .lock()
        .map_err(|e| format!("Failed to lock LLM router: {}", e))?;
    router
        .get_provider()
        .map_err(|e| UserError::because("ai.noActiveProvider", e))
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
        .map_err(|e| format!("Failed to lock LLM router: {}", e))?;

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
        .map_err(|e| UserError::because("ai.setProviderFailed", e))?;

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
        .map_err(|e| UserError::because("ai.listModelsFailed", e))?;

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
        .map_err(|e| format!("Failed to lock LLM router: {}", e))?;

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
    provider_guard
        .test_connection()
        .await
        .map_err(|e| UserError::because("ai.connectionTestFailed", e))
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
