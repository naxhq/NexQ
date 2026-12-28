use std::sync::Arc;
use crate::user_error::UserError;
use tauri::{command, State};
use tokio::sync::Mutex as TokioMutex;

use crate::llm::provider::{GenerationParams, LLMError, LLMMessage, LLMProvider, ThinkingSetting};
use crate::llm::{create_provider, LLMRouter, ProviderConfig, ProviderType};
use crate::llm::images::ImageSupport;
use crate::llm::openrouter_models;
use crate::state::AppState;

/// What the background check of the AI found when it did not fail.
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "snake_case")]
pub enum MeetingAiCheck {
    /// The AI answered the test request (a local model is now loaded).
    Ready,
    /// Nothing to check: no AI is set up, or no model is picked.
    Skipped,
}

/// How long the check waits for the AI. A local model can take minutes to load into memory on a slow
/// computer, and giving up would cancel that load, so local servers get a long wait; an online AI
/// that has not answered in a minute is stuck.
fn meeting_check_limit(provider: &ProviderType) -> std::time::Duration {
    let secs = match provider {
        ProviderType::Ollama | ProviderType::LmStudio | ProviderType::Custom => 300,
        _ => 60,
    };
    std::time::Duration::from_secs(secs)
}

/// The fixed test request: a few tokens, no thinking, no meeting material.
pub(crate) fn meeting_check_params() -> GenerationParams {
    GenerationParams {
        max_tokens: Some(64),
        silent: true,
        // Explicit Off: a user's own thinking budget could exceed `max_tokens` and fail the request.
        thinking: ThinkingSetting::Off,
        ..Default::default()
    }
}

pub(crate) fn meeting_check_messages() -> Vec<LLMMessage> {
    vec![LLMMessage { role: "user".into(), content: "Reply with OK.".into() }]
}

/// The result of a check that ran for at most `limit`. A model that answers with no visible text
/// (a thinking model that spent its few tokens thinking) still answered: only a failure or a
/// timeout is a problem, and a timeout is "slow to load", not "broken".
async fn judge_meeting_check<F>(limit: std::time::Duration, check: F) -> Result<(), UserError>
where
    F: std::future::Future<Output = Result<(), UserError>>,
{
    match tokio::time::timeout(limit, check).await {
        Ok(result) => result,
        Err(_) => Err(UserError::new("ai.meetingCheckSlow")),
    }
}

/// The failure of the test request as a message for the user. A local server that cannot be reached is
/// named plainly (the provider's own text for it is a bare "error sending request"); anything else
/// the server said (an unknown model, a refused key) keeps its own words.
pub(crate) fn meeting_check_error(error: LLMError, provider: &ProviderType) -> UserError {
    let unreachable = matches!(error, LLMError::HttpError(_) | LLMError::ConnectionFailed(_));
    if unreachable && matches!(provider, ProviderType::Ollama | ProviderType::LmStudio) {
        return UserError::new("ai.localServerDown").with("provider", provider.display_name());
    }
    UserError::from(error)
}

/// A CLI agent has no cheap request: it checks the connection, because its sessions start later,
/// after the workspace and the source permissions are resolved.
async fn probe_cli_connection(provider: &dyn LLMProvider) -> Result<(), UserError> {
    match provider.test_connection_coded().await? {
        true => Ok(()),
        false => Err(UserError::new("ai.meetingCheckNoAnswer")),
    }
}

/// Check the selected AI in the background when a meeting starts. Sends a fixed three-word prompt
/// (never meeting material), which also loads a local model into memory so the first real answer is
/// fast. `Skipped` when no AI or model is set up. A failure carries the AI's own error; a wait that
/// ran out is `ai.meetingCheckSlow`.
#[command]
pub async fn check_meeting_ai(app: tauri::AppHandle, state: State<'_, AppState>) -> Result<MeetingAiCheck, UserError> {
    let router = state.llm.as_ref().ok_or_else(UserError::not_ready)?;
    let (active, model, provider_type) = {
        let router = router.lock().map_err(|_| UserError::busy())?;
        let (Ok(active), Some(provider_type)) = (router.get_provider(), router.active_provider_type().cloned()) else {
            return Ok(MeetingAiCheck::Skipped);
        };
        let model = router.active_model().to_owned();
        if !super::intelligence_commands::model_ready(&model, Some(&provider_type)) {
            return Ok(MeetingAiCheck::Skipped);
        }
        (active, model, provider_type)
    };
    let check = async {
        let provider = active.lock().await;
        if provider_type.is_cli_agent() {
            return probe_cli_connection(provider.as_ref()).await;
        }
        provider
            .stream_completion(meeting_check_messages(), &model, meeting_check_params(), app, None)
            .await
            .map(|_| ())
            .map_err(|error| meeting_check_error(error, &provider_type))
    };
    judge_meeting_check(meeting_check_limit(&provider_type), check).await?;
    Ok(MeetingAiCheck::Ready)
}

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

/// Whether `model` reads images, asked from the provider's server (Ollama and
/// custom endpoints say; the others answer `unknown`). `provider` is a JSON
/// config, as for [`list_models`].
#[command]
pub async fn get_image_support(
    provider: String,
    model: String,
    state: State<'_, AppState>,
) -> Result<ImageSupport, UserError> {
    let llm = state.llm.as_ref().ok_or_else(UserError::not_ready)?;
    let provider_arc = resolve_provider(llm, &provider)?;
    let provider_guard = provider_arc.lock().await;
    Ok(provider_guard.image_support(&model).await)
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

#[cfg(test)]
mod meeting_check_tests {
    use super::*;
    use crate::llm::provider::{CompletionStats, LLMError, ModelInfo, TokenSink};
    use std::time::Duration;

    /// A CLI-style provider whose connection check answers as told. Its request path is not used.
    struct FakeCli(Result<bool, &'static str>);

    #[async_trait::async_trait]
    impl LLMProvider for FakeCli {
        fn provider_name(&self) -> &str { "fake" }
        async fn list_models(&self) -> Result<Vec<ModelInfo>, LLMError> { Ok(vec![]) }
        async fn test_connection(&self) -> Result<bool, LLMError> { unreachable!("the coded check is used") }
        async fn test_connection_coded(&self) -> Result<bool, UserError> {
            self.0.map_err(UserError::new)
        }
        async fn stream_completion(
            &self,
            _messages: Vec<LLMMessage>,
            _model: &str,
            _params: GenerationParams,
            _app_handle: tauri::AppHandle,
            _sink: Option<TokenSink>,
        ) -> Result<CompletionStats, LLMError> {
            unreachable!("the CLI check never sends a request")
        }
    }

    #[tokio::test(start_paused = true)]
    async fn an_answer_in_time_is_ready() {
        let check = async { tokio::time::sleep(Duration::from_secs(5)).await; Ok(()) };
        assert!(judge_meeting_check(Duration::from_secs(60), check).await.is_ok());
    }

    #[tokio::test(start_paused = true)]
    async fn a_wait_that_runs_out_is_slow_not_broken() {
        let check = async { std::future::pending::<()>().await; Ok(()) };
        let error = judge_meeting_check(Duration::from_secs(60), check).await.unwrap_err();
        assert_eq!(error.code, "ai.meetingCheckSlow");
    }

    #[tokio::test(start_paused = true)]
    async fn a_failure_keeps_the_ais_own_error() {
        let check = async { Err(UserError::because("ai.connectionFailed", "refused")) };
        let error = judge_meeting_check(Duration::from_secs(60), check).await.unwrap_err();
        assert_eq!(error.code, "ai.connectionFailed");
    }

    #[tokio::test(start_paused = true)]
    async fn a_reply_with_no_visible_text_still_counts_as_an_answer() {
        // The request finished without an error: a thinking model that spent its few tokens thinking.
        let check = async { Ok::<(), UserError>(()) };
        assert!(judge_meeting_check(Duration::from_secs(60), check).await.is_ok());
    }

    #[tokio::test]
    async fn a_cli_check_uses_the_connection_not_a_request() {
        assert!(probe_cli_connection(&FakeCli(Ok(true))).await.is_ok());
        assert_eq!(probe_cli_connection(&FakeCli(Ok(false))).await.unwrap_err().code, "ai.meetingCheckNoAnswer");
        assert_eq!(probe_cli_connection(&FakeCli(Err("ai.authFailed"))).await.unwrap_err().code, "ai.authFailed");
    }

    #[test]
    fn a_local_server_that_is_down_is_named_plainly_and_other_errors_keep_their_words() {
        let down = meeting_check_error(LLMError::ConnectionFailed("refused".into()), &ProviderType::Ollama);
        assert_eq!(down.code, "ai.localServerDown");
        assert!(down.message.contains("Ollama"), "{}", down.message);
        let lm_studio = meeting_check_error(LLMError::ConnectionFailed("refused".into()), &ProviderType::LmStudio);
        assert!(lm_studio.message.contains("LM Studio"), "{}", lm_studio.message);
        // The server answered: its own words (an unknown model) are the useful part.
        let missing = meeting_check_error(LLMError::ProviderError("model 'x' not found".into()), &ProviderType::Ollama);
        assert_eq!(missing.code, "ai.providerError");
        // An online provider has no "server" to start.
        let online = meeting_check_error(LLMError::ConnectionFailed("timed out".into()), &ProviderType::Openai);
        assert_eq!(online.code, "ai.connectionFailed");
    }

    #[test]
    fn local_models_get_time_to_load_and_online_ones_do_not() {
        assert!(meeting_check_limit(&ProviderType::Ollama) >= Duration::from_secs(240));
        assert!(meeting_check_limit(&ProviderType::LmStudio) >= Duration::from_secs(240));
        assert!(meeting_check_limit(&ProviderType::Openai) <= Duration::from_secs(90));
    }

    #[test]
    fn the_request_carries_no_meeting_material() {
        let messages = meeting_check_messages();
        assert_eq!(messages.len(), 1);
        assert_eq!(messages[0].content, "Reply with OK.");
        let params = meeting_check_params();
        assert!(params.silent);
        assert_eq!(params.max_tokens, Some(64));
        assert_eq!(params.thinking, ThinkingSetting::Off);
    }
}
