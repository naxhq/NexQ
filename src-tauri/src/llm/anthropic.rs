// Sub-PRD 5: Anthropic Messages API client

use futures::StreamExt;
use serde::Deserialize;
use serde_json::json;
use std::time::Instant;

use super::images;
use super::provider::{
    CompletionStats, GenerationParams, LLMError, LLMMessage, LLMProvider, ModelInfo,
    cancellable, check_cancelled, is_cancelled, emit_end_with_stats, emit_error, emit_token, fail_stream, TokenSink,
};
use super::stream_parser::{stream_error, LineBuffer, SSEParser};
use super::thinking::{self, RequestOptions, Sent, ThinkingSetting};
use crate::user_error::UserError;

/// `anthropic-version` sent with every request.
const API_VERSION: &str = "2023-06-01";

/// Output budget when the caller sets none. Current models think before they
/// answer, and thinking counts toward `max_tokens`.
const DEFAULT_MAX_TOKENS: u64 = 16_000;

pub struct AnthropicClient {
    api_key: String,
    base_url: String,
    client: reqwest::Client,
    options: RequestOptions,
}

/// The `/v1/messages` request body. `with_thinking` false leaves out the
/// thinking fields (the retry after a model refused them). Returns the body
/// and whether thinking fields are in it.
pub(crate) fn build_messages_body(
    messages: &[LLMMessage],
    model: &str,
    params: &GenerationParams,
    thinking: ThinkingSetting,
    with_thinking: bool,
) -> (serde_json::Value, bool) {
    // Anthropic requires system message to be separate
    let mut system_content: Option<String> = None;
    let mut api_messages: Vec<serde_json::Value> = Vec::new();

    for msg in messages {
        if msg.role == "system" {
            system_content = Some(msg.content.clone());
        } else {
            api_messages.push(json!({
                "role": msg.role,
                "content": msg.content
            }));
        }
    }

    images::attach_anthropic(&mut api_messages, &params.images);

    let max_tokens = params.max_tokens.unwrap_or(DEFAULT_MAX_TOKENS);
    // No `temperature`: current Claude models reject sampling parameters
    // with a 400, so `params.temperature` is not sent.
    let mut body = json!({
        "model": model,
        "max_tokens": max_tokens,
        "messages": api_messages,
        "stream": true
    });

    if let Some(system) = &system_content {
        if params.cache_system {
            // The stable part (instructions, context) is cached: a chat or a
            // notes run that repeats it reads it back at a fraction of the price.
            body["system"] = json!([{
                "type": "text",
                "text": system,
                "cache_control": { "type": "ephemeral" }
            }]);
        } else {
            body["system"] = json!(system);
        }
    }

    let sent = with_thinking && thinking::apply_anthropic(&mut body, model, thinking);
    (body, sent)
}

/// One page of `GET /v1/models`.
#[derive(Deserialize)]
struct ModelPage {
    data: Vec<ApiModel>,
    #[serde(default)]
    has_more: bool,
    last_id: Option<String>,
}

#[derive(Deserialize)]
struct ApiModel {
    id: String,
    display_name: Option<String>,
    max_input_tokens: Option<u64>,
    lifecycle: Option<String>,
}

/// Models that can still be called: retired ones fail every request.
fn usable_models(models: Vec<ApiModel>) -> impl Iterator<Item = ModelInfo> {
    models
        .into_iter()
        .filter(|m| m.lifecycle.as_deref() != Some("retired"))
        .map(ModelInfo::from)
}

impl From<ApiModel> for ModelInfo {
    fn from(m: ApiModel) -> Self {
        ModelInfo {
            name: m.display_name.unwrap_or_else(|| m.id.clone()),
            id: m.id,
            provider: "anthropic".to_string(),
            context_window: m.max_input_tokens,
        }
    }
}

impl AnthropicClient {
    pub fn new(api_key: &str, base_url: Option<&str>) -> Self {
        Self {
            api_key: api_key.to_string(),
            base_url: base_url
                .unwrap_or("https://api.anthropic.com")
                .to_string(),
            client: crate::net::client(),
            options: RequestOptions::default(),
        }
    }

    /// Applies the user's thinking setting.
    pub fn with_options(mut self, options: RequestOptions) -> Self {
        self.options = options;
        self
    }

    /// Current models, for a base URL that has no Models API (a proxy).
    fn fallback_models() -> Vec<ModelInfo> {
        [
            ("claude-opus-5-6", "Claude Opus 5.6", 1_000_000),
            ("claude-opus-5-5", "Claude Opus 5.5", 1_000_000),
            ("claude-sonnet-5-5", "Claude Sonnet 5.5", 1_000_000),
            ("claude-haiku-5-5", "Claude Haiku 5.5", 1_000_000),
            ("claude-haiku-4-5", "Claude Haiku 4.5", 200_000),
        ]
        .into_iter()
        .map(|(id, name, context)| ModelInfo {
            id: id.to_string(),
            name: name.to_string(),
            provider: "anthropic".to_string(),
            context_window: Some(context),
        })
        .collect()
    }

    /// `GET /v1/models` request for the page after `after_id`.
    fn models_request(&self, limit: u32, after_id: Option<&str>) -> reqwest::RequestBuilder {
        let mut url = format!("{}/v1/models?limit={limit}", self.base_url);
        if let Some(id) = after_id {
            url.push_str("&after_id=");
            url.push_str(id);
        }
        self.client
            .get(url)
            .header("x-api-key", &self.api_key)
            .header("anthropic-version", API_VERSION)
    }

    /// The models this API key can use, newest first. `None` when the base URL
    /// has no Models API.
    async fn fetch_models(&self) -> Result<Option<Vec<ModelInfo>>, LLMError> {
        let mut models = Vec::new();
        let mut after_id: Option<String> = None;
        loop {
            let response = self.models_request(1000, after_id.as_deref()).send().await?;
            let status = response.status();
            if status.as_u16() == 404 {
                return Ok(None);
            }
            if !status.is_success() {
                let body = response.text().await.unwrap_or_default();
                let message = format!("Anthropic model list failed ({status}): {body}");
                return Err(if status.as_u16() == 401 || status.as_u16() == 403 {
                    LLMError::AuthError(message)
                } else {
                    LLMError::ProviderError(message)
                });
            }
            let page: ModelPage = response.json().await?;
            models.extend(usable_models(page.data));
            match page.last_id {
                Some(last) if page.has_more => after_id = Some(last),
                _ => return Ok(Some(models)),
            }
        }
    }

    /// Parse Anthropic-specific SSE event types.
    /// Anthropic SSE has "event:" lines followed by "data:" lines.
    fn parse_anthropic_sse(chunk: &str) -> Vec<AnthropicEvent> {
        let mut events = Vec::new();
        let mut current_event_type: Option<String> = None;

        for line in chunk.lines() {
            let line = line.trim();
            if line.is_empty() {
                current_event_type = None;
                continue;
            }

            if let Some(event_type) = line.strip_prefix("event:") {
                current_event_type = Some(event_type.trim().to_string());
                continue;
            }

            if let Some(data) = line.strip_prefix("data:") {
                let data = data.trim();
                if data.is_empty() {
                    continue;
                }
                if let Ok(val) = serde_json::from_str::<serde_json::Value>(data) {
                    let event_type = current_event_type
                        .clone()
                        .or_else(|| val.get("type").and_then(|t| t.as_str()).map(|s| s.to_string()))
                        .unwrap_or_default();

                    events.push(AnthropicEvent {
                        event_type,
                        data: val,
                    });
                }
                current_event_type = None;
            }
        }

        events
    }
}

struct AnthropicEvent {
    event_type: String,
    data: serde_json::Value,
}

/// A safety classifier stopping the response: a 200 stream whose `message_delta`
/// says `stop_reason: "refusal"`. `Some` holds the category, which can be null.
fn refusal(event: &AnthropicEvent) -> Option<Option<&str>> {
    let delta = event.data.get("delta")?;
    if event.event_type != "message_delta" || delta.get("stop_reason")?.as_str()? != "refusal" {
        return None;
    }
    Some(delta.get("stop_details").and_then(|d| d.get("category")).and_then(|c| c.as_str()))
}

#[async_trait::async_trait]
impl LLMProvider for AnthropicClient {
    fn provider_name(&self) -> &str {
        "anthropic"
    }

    async fn tool_completion(&self, req: &super::tool_calls::ToolRequest) -> Result<super::tool_calls::ToolTurn, LLMError> {
        use super::tool_calls as tc;
        let body = tc::anthropic_request(req);
        let request = self
            .client
            .post(format!("{}/v1/messages", self.base_url))
            .header("x-api-key", &self.api_key)
            .header("anthropic-version", API_VERSION);
        let (status, text) = tc::send_json(request, &body, &tc::cancel_params(req)).await?;
        tc::finish("Anthropic", status, &text, tc::anthropic_turn)
    }

    async fn list_models(&self) -> Result<Vec<ModelInfo>, LLMError> {
        Ok(self.fetch_models().await?.unwrap_or_else(Self::fallback_models))
    }

    async fn test_connection(&self) -> Result<bool, LLMError> {
        // Listing models checks the key without spending tokens.
        let response = self.models_request(1, None).send().await?;
        Ok(response.status().is_success())
    }

    async fn stream_completion(
        &self,
        messages: Vec<LLMMessage>,
        model: &str,
        params: GenerationParams,
        app_handle: tauri::AppHandle,
        sink: Option<TokenSink>,
    ) -> Result<CompletionStats, LLMError> {
        let url = format!("{}/v1/messages", self.base_url);
        let start = Instant::now();

        let setting = thinking::resolve(&params, self.options.thinking);

        // NOTE: llm_stream_start is emitted by IntelligenceEngine::generate_assist()
        // with the correct mode. Do NOT emit it here — it would overwrite the mode.

        let (_, would_send) = build_messages_body(&messages, model, &params, setting, true);
        let send_thinking = would_send && thinking::should_send("anthropic", &self.base_url, model, setting);
        let sent = thinking::send_with_fallback("anthropic", &self.base_url, model, send_thinking, &params, |with_thinking| {
            let (body, _) = build_messages_body(&messages, model, &params, setting, with_thinking);
            let request = self
                .client
                .post(&url)
                .header("x-api-key", &self.api_key)
                .header("anthropic-version", API_VERSION)
                .header("Content-Type", "application/json")
                .json(&body)
                .send();
            let (params, app_handle) = (&params, &app_handle);
            async move {
                cancellable(params, request).await?.map_err(|e| {
                    if is_cancelled(params) {
                        return LLMError::Cancelled;
                    }
                    emit_error(app_handle, params, &super::provider::error_text(&e));
                    LLMError::HttpError(e)
                })
            }
        })
        .await?;

        let response = match sent {
            Sent::Ok(response) => response,
            Sent::Failed { status, body } => {
                let err_msg = format!("Anthropic request failed ({}): {}", status, body);
                check_cancelled(&params)?;
                emit_error(&app_handle, &params, &err_msg);

                if status.as_u16() == 401 || status.as_u16() == 403 {
                    return Err(LLMError::AuthError(err_msg));
                }
                return Err(LLMError::ProviderError(err_msg));
            }
        };

        let mut stream = response.bytes_stream();
        let mut line_buffer = LineBuffer::new();
        let mut token_count: u64 = 0;
        let mut input_tokens: u64 = 0;
        let mut output_tokens: u64 = 0;
        let mut cache_read_tokens: u64 = 0;
        let mut cache_write_tokens: u64 = 0;

        while let Some(chunk_result) = cancellable(&params, stream.next()).await? {
            check_cancelled(&params)?;
            let chunk = chunk_result.map_err(|e| {
                if is_cancelled(&params) {
                    return LLMError::Cancelled;
                }
                emit_error(&app_handle, &params, &super::provider::error_text(&e));
                LLMError::HttpError(e)
            })?;

            let chunk_str = String::from_utf8_lossy(&chunk);
            let lines = line_buffer.push(&chunk_str);

            for line in lines {
                let events = Self::parse_anthropic_sse(&line);
                for event in events {
                    match event.event_type.as_str() {
                        "message_start" => {
                            // Extract input token count from usage
                            if let Some(usage) = event.data.get("message").and_then(|m| m.get("usage")) {
                                if let Some(it) = usage.get("input_tokens").and_then(|v| v.as_u64()) {
                                    input_tokens = it;
                                }
                                cache_read_tokens = usage
                                    .get("cache_read_input_tokens")
                                    .and_then(|v| v.as_u64())
                                    .unwrap_or(0);
                                cache_write_tokens = usage
                                    .get("cache_creation_input_tokens")
                                    .and_then(|v| v.as_u64())
                                    .unwrap_or(0);
                            }
                        }
                        "content_block_delta" => {
                            if let Some(token) = SSEParser::extract_anthropic_token(&event.data) {
                                if !token.is_empty() {
                                    token_count += 1;
                                    check_cancelled(&params)?;
                                    emit_token(&app_handle, &params, &token, sink.as_ref());
                                }
                            }
                        }
                        "message_delta" => {
                            if let Some(category) = refusal(&event) {
                                log::warn!(
                                    "Anthropic stopped the response with a refusal (category: {})",
                                    category.unwrap_or("none")
                                );
                                check_cancelled(&params)?;
                                let err_msg = UserError::new("ai.safetyStopped").message;
                                emit_error(&app_handle, &params, &err_msg);
                                return Err(LLMError::ProviderError(err_msg));
                            }
                            // Extract output token count
                            if let Some(usage) = event.data.get("usage") {
                                if let Some(ot) = usage.get("output_tokens").and_then(|v| v.as_u64()) {
                                    output_tokens = ot;
                                }
                            }
                        }
                        "message_stop" | "content_block_start" | "content_block_stop" | "ping" => {
                            // No action needed for these event types
                        }
                        "error" => {
                            let err_msg = event
                                .data
                                .get("error")
                                .and_then(|e| e.get("message"))
                                .and_then(|m| m.as_str())
                                .unwrap_or("Unknown Anthropic error")
                                .to_string();
                            emit_error(&app_handle, &params, &err_msg);
                            return Err(LLMError::ProviderError(err_msg));
                        }
                        _ => {}
                    }
                }
            }
        }

        // Flush remaining buffer
        if let Some(remaining) = line_buffer.flush() {
            let events = Self::parse_anthropic_sse(&remaining);
            for event in events {
                if let Some(reason) = stream_error(&event.data) {
                    return Err(fail_stream(&app_handle, &params, reason));
                }
                if event.event_type == "content_block_delta" {
                    if let Some(token) = SSEParser::extract_anthropic_token(&event.data) {
                        if !token.is_empty() {
                            token_count += 1;
                            check_cancelled(&params)?;
                            emit_token(&app_handle, &params, &token, sink.as_ref());
                        }
                    }
                }
            }
        }

        let latency_ms = start.elapsed().as_millis() as u64;

        // Use API-reported counts if available
        if output_tokens == 0 {
            output_tokens = token_count;
        }
        let total = input_tokens + output_tokens;

        let stats = CompletionStats {
            prompt_tokens: input_tokens,
            completion_tokens: output_tokens,
            total_tokens: total,
            latency_ms,
            cache_read_tokens,
            cache_write_tokens,
        };

        check_cancelled(&params)?;
        emit_end_with_stats(&app_handle, &params, &stats);

        Ok(stats)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn model_page_lists_callable_models_with_their_names() {
        let page: ModelPage = serde_json::from_str(
            r#"{
                "data": [
                    {"type": "model", "id": "claude-opus-5-5", "display_name": "Claude Opus 5.5",
                     "max_input_tokens": 1000000, "lifecycle": "active"},
                    {"type": "model", "id": "claude-old", "display_name": "Old", "lifecycle": "retired"},
                    {"type": "model", "id": "claude-haiku-4-5-20251001", "lifecycle": "deprecated"}
                ],
                "has_more": false, "first_id": "claude-opus-5-5", "last_id": "claude-haiku-4-5-20251001"
            }"#,
        )
        .unwrap();
        assert!(!page.has_more);
        let models: Vec<ModelInfo> = usable_models(page.data).collect();
        let ids: Vec<&str> = models.iter().map(|m| m.id.as_str()).collect();
        assert_eq!(ids, ["claude-opus-5-5", "claude-haiku-4-5-20251001"]);
        assert_eq!(models[0].name, "Claude Opus 5.5");
        assert_eq!(models[0].context_window, Some(1_000_000));
        assert_eq!(models[1].name, "claude-haiku-4-5-20251001"); // no display name
    }

    #[test]
    fn a_refusal_stop_reason_is_found_with_or_without_a_category() {
        let refusal_in = |data: &str| {
            AnthropicClient::parse_anthropic_sse(&format!("data: {data}"))
                .iter()
                .find_map(|e| refusal(e).map(|c| c.map(str::to_string)))
        };
        assert_eq!(
            refusal_in(r#"{"type":"message_delta","delta":{"stop_reason":"refusal","stop_details":{"type":"refusal","category":"cyber"}},"usage":{"output_tokens":3}}"#),
            Some(Some("cyber".to_string()))
        );
        assert_eq!(
            refusal_in(r#"{"type":"message_delta","delta":{"stop_reason":"refusal","stop_details":{"type":"refusal","category":null}}}"#),
            Some(None)
        );
        assert_eq!(refusal_in(r#"{"type":"message_delta","delta":{"stop_reason":"refusal"}}"#), Some(None));
        assert_eq!(refusal_in(r#"{"type":"message_delta","delta":{"stop_reason":"end_turn","stop_details":null}}"#), None);
        assert_eq!(refusal_in(r#"{"type":"content_block_delta","delta":{"type":"text_delta","text":"refusal"}}"#), None);
    }

    #[test]
    fn fallback_lists_only_current_models() {
        let ids: Vec<String> = AnthropicClient::fallback_models().into_iter().map(|m| m.id).collect();
        assert_eq!(ids[0], "claude-opus-5-6");
        assert!(ids.contains(&"claude-opus-5-5".to_string()));
        assert!(ids.iter().all(|id| !id.starts_with("claude-3")));
    }
}

#[cfg(test)]
mod thinking_tests {
    use super::*;
    use crate::llm::thinking::ThinkingSetting::*;

    fn body(model: &str, setting: ThinkingSetting, with: bool) -> (serde_json::Value, bool) {
        let messages = vec![
            LLMMessage { role: "system".into(), content: "sys".into() },
            LLMMessage { role: "user".into(), content: "hi".into() },
        ];
        build_messages_body(&messages, model, &GenerationParams::default(), setting, with)
    }

    #[test]
    fn auto_sends_exactly_the_old_body() {
        let (b, sent) = body("claude-sonnet-5-5", Auto, true);
        assert!(!sent);
        assert!(b.get("thinking").is_none());
        assert!(b.get("output_config").is_none());
        assert_eq!(b["system"], "sys");
        assert_eq!(b["max_tokens"], DEFAULT_MAX_TOKENS);
        assert_eq!(b["messages"].as_array().unwrap().len(), 1);
    }

    #[test]
    fn off_low_high_use_documented_thinking_and_effort() {
        assert_eq!(body("claude-sonnet-5-5", Off, true).0["thinking"]["type"], "between_tools");
        assert_eq!(body("claude-opus-5-5", Off, true).0["output_config"]["effort"], "low");
        assert_eq!(body("claude-opus-4-8", Off, true).0["thinking"]["type"], "disabled");
        let (off, sent) = body("claude-opus-5-6", Off, true);
        assert!(sent);
        assert_eq!(off["output_config"]["effort"], "low");
        assert!(off.get("thinking").is_none());
        let (low, sent) = body("claude-sonnet-5-5", Low, true);
        assert!(sent);
        assert_eq!(low["thinking"]["type"], "adaptive");
        assert_eq!(low["output_config"]["effort"], "low");
        assert_eq!(body("claude-opus-5-5", High, true).0["output_config"]["effort"], "high");
    }

    #[test]
    fn the_retry_body_has_no_thinking_fields() {
        let (b, sent) = body("claude-sonnet-5-5", High, false);
        assert!(!sent);
        assert!(b.get("thinking").is_none());
        assert!(b.get("output_config").is_none());
    }

    #[test]
    fn images_go_in_the_user_message_and_plain_text_stays_a_string() {
        let messages = vec![
            LLMMessage { role: "system".into(), content: "sys".into() },
            LLMMessage { role: "user".into(), content: "hi".into() },
        ];
        let build = |n: usize| {
            let params = images::params_with_images(n);
            build_messages_body(&messages, "claude-sonnet-5-5", &params, ThinkingSetting::Auto, true).0
        };
        assert_eq!(build(0)["messages"][0]["content"], "hi");
        for n in [1, 3] {
            let b = build(n);
            assert_eq!(b["system"], "sys");
            let blocks = b["messages"][0]["content"].as_array().unwrap();
            assert_eq!(blocks.len(), n + 1);
            assert_eq!(blocks[0]["source"]["data"], "AAAA");
            assert_eq!(blocks[n], json!({ "type": "text", "text": "hi" }));
        }
    }

    #[test]
    fn cache_system_marks_the_stable_system_block_for_the_prompt_cache() {
        let messages = vec![
            LLMMessage { role: "system".into(), content: "stable".into() },
            LLMMessage { role: "user".into(), content: "hi".into() },
        ];
        let params = GenerationParams { cache_system: true, ..Default::default() };
        let (b, _) = build_messages_body(&messages, "claude-sonnet-5-5", &params, ThinkingSetting::Auto, true);
        assert_eq!(b["system"][0]["text"], "stable");
        assert_eq!(b["system"][0]["type"], "text");
        assert_eq!(b["system"][0]["cache_control"]["type"], "ephemeral");
        // Live answers (the default) keep the exact old body: a plain string.
        let (live, _) = build_messages_body(&messages, "claude-sonnet-5-5", &GenerationParams::default(), ThinkingSetting::Auto, true);
        assert_eq!(live["system"], "stable");
        assert!(!live.to_string().contains("cache_control"));
    }
}
