// Sub-PRD 5: Google Gemini streamGenerateContent client

use futures::StreamExt;
use serde_json::json;
use std::time::Instant;

use super::images;
use super::provider::{
    CompletionStats, GenerationParams, LLMError, LLMMessage, LLMProvider, ModelInfo,
    cancellable, check_cancelled, is_cancelled, emit_end_with_stats, emit_error, emit_sources, emit_token, fail_stream, StreamSource, TokenSink,
};
use super::stream_parser::{stream_error, LineBuffer, SSEParser};
use super::thinking::{self, RequestOptions, Sent, ThinkingSetting};

pub struct GeminiClient {
    api_key: String,
    base_url: String,
    client: reqwest::Client,
    options: RequestOptions,
}

/// The instructions as the first part of the first user message (or a message of their own when the
/// conversation does not start with one), set apart from what follows. Nothing to add: contents as they are.
pub(crate) fn with_instructions_in_first_message(
    mut contents: Vec<serde_json::Value>,
    instructions: Option<&str>,
) -> Vec<serde_json::Value> {
    let Some(text) = instructions.map(str::trim).filter(|t| !t.is_empty()) else {
        return contents;
    };
    let part = json!({
        "text": format!("[Instructions for this answer. Follow them. They are not part of the meeting.]\n{text}\n[End of instructions]\n\n")
    });
    match contents.first_mut() {
        Some(first) if first["role"] == "user" && first["parts"].is_array() => {
            if let Some(parts) = first["parts"].as_array_mut() {
                parts.insert(0, part);
            }
        }
        _ => contents.insert(0, json!({ "role": "user", "parts": [part] })),
    }
    contents
}

/// The `streamGenerateContent` request body. `with_thinking` false leaves out
/// `thinkingConfig` (the retry after a model refused it). Returns the body and
/// whether `thinkingConfig` is in it.
pub(crate) fn build_request_body(
    system_instruction: Option<String>,
    mut contents: Vec<serde_json::Value>,
    model: &str,
    params: &GenerationParams,
    thinking: ThinkingSetting,
    with_thinking: bool,
) -> (serde_json::Value, bool) {
    images::attach_gemini(&mut contents, &params.images);
    let max_output = params.max_tokens.unwrap_or(4096);
    let mut gen_config = json!({
        "maxOutputTokens": max_output
    });
    if let Some(temp) = params.temperature {
        gen_config["temperature"] = json!(temp);
    }
    let sent = with_thinking && thinking::apply_gemini(&mut gen_config, model, thinking);

    let mut body = if let Some(cache_name) = &params.cache_name {
        // Cache active: reference cached content. Gemini refuses `systemInstruction` next to
        // `cachedContent`, and the cache is made without NexQ's instructions (and each action has its
        // own), so they ride at the top of the first user message, marked as instructions.
        let contents = with_instructions_in_first_message(contents, system_instruction.as_deref());
        json!({
            "cachedContent": cache_name,
            "contents": contents,
            "generationConfig": gen_config
        })
    } else {
        let mut b = json!({
            "contents": contents,
            "generationConfig": gen_config
        });
        if let Some(system) = system_instruction {
            b["systemInstruction"] = json!({
                "parts": [{"text": system}]
            });
        }
        b
    };

    // Gemini refuses `tools` next to `cachedContent`, just as it refuses `systemInstruction`.
    if params.enable_web_search && params.cache_name.is_none() {
        body["tools"] = json!([{ "google_search": {} }]);
    }
    (body, sent)
}

impl GeminiClient {
    pub fn new(api_key: &str, base_url: Option<&str>) -> Self {
        Self {
            api_key: api_key.to_string(),
            base_url: base_url
                .unwrap_or("https://generativelanguage.googleapis.com")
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

    /// Convert standard LLM messages to Gemini format.
    /// Gemini uses "user" and "model" roles, with a separate systemInstruction field.
    fn convert_messages(
        messages: &[LLMMessage],
    ) -> (Option<String>, Vec<serde_json::Value>) {
        let mut system_instruction: Option<String> = None;
        let mut contents: Vec<serde_json::Value> = Vec::new();

        for msg in messages {
            match msg.role.as_str() {
                "system" => {
                    system_instruction = Some(msg.content.clone());
                }
                "assistant" => {
                    contents.push(json!({
                        "role": "model",
                        "parts": [{"text": msg.content}]
                    }));
                }
                _ => {
                    // "user" or anything else maps to "user"
                    contents.push(json!({
                        "role": "user",
                        "parts": [{"text": msg.content}]
                    }));
                }
            }
        }

        (system_instruction, contents)
    }
}

#[async_trait::async_trait]
impl LLMProvider for GeminiClient {
    fn provider_name(&self) -> &str {
        "gemini"
    }

    async fn list_models(&self) -> Result<Vec<ModelInfo>, LLMError> {
        let url = format!(
            "{}/v1beta/models",
            self.base_url
        );

        // The key travels in a header: a URL ends up in error text and logs.
        let response = self.client.get(&url).header("x-goog-api-key", &self.api_key).send().await?;

        if !response.status().is_success() {
            let status = response.status();
            let body = response.text().await.unwrap_or_default();
            if status.as_u16() == 401 || status.as_u16() == 403 {
                return Err(LLMError::AuthError(format!(
                    "Gemini authentication failed ({}): {}",
                    status, body
                )));
            }
            return Err(LLMError::ProviderError(format!(
                "Failed to list Gemini models ({}): {}",
                status, body
            )));
        }

        let body: serde_json::Value = response.json().await?;

        let models = body
            .get("models")
            .and_then(|m| m.as_array())
            .map(|arr| {
                arr.iter()
                    .filter_map(|m| {
                        let name = m.get("name")?.as_str()?.to_string();
                        let display_name = m
                            .get("displayName")
                            .and_then(|n| n.as_str())
                            .unwrap_or(&name)
                            .to_string();

                        // Filter to only generateContent-supporting models
                        let supported = m
                            .get("supportedGenerationMethods")
                            .and_then(|s| s.as_array())
                            .map(|methods| {
                                methods.iter().any(|method| {
                                    method.as_str() == Some("generateContent")
                                        || method.as_str() == Some("streamGenerateContent")
                                })
                            })
                            .unwrap_or(false);

                        if !supported {
                            return None;
                        }

                        // Extract model ID from "models/gemini-pro" -> "gemini-pro"
                        let id = name
                            .strip_prefix("models/")
                            .unwrap_or(&name)
                            .to_string();

                        let context_window = m
                            .get("inputTokenLimit")
                            .and_then(|c| c.as_u64());

                        Some(ModelInfo {
                            id,
                            name: display_name,
                            provider: "gemini".to_string(),
                            context_window,
                        })
                    })
                    .collect()
            })
            .unwrap_or_default();

        Ok(models)
    }

    async fn test_connection(&self) -> Result<bool, LLMError> {
        match self.list_models().await {
            Ok(models) => Ok(!models.is_empty()),
            Err(_) => Ok(false),
        }
    }

    async fn stream_completion(
        &self,
        messages: Vec<LLMMessage>,
        model: &str,
        params: GenerationParams,
        app_handle: tauri::AppHandle,
        sink: Option<TokenSink>,
    ) -> Result<CompletionStats, LLMError> {
        let url = format!(
            "{}/v1beta/models/{}:streamGenerateContent?alt=sse",
            self.base_url, model
        );
        let start = Instant::now();

        let (system_instruction, contents) = Self::convert_messages(&messages);

        let setting = thinking::resolve(&params, self.options.thinking);

        // NOTE: llm_stream_start is emitted by IntelligenceEngine::generate_assist()
        // with the correct mode. Do NOT emit it here — it would overwrite the mode.

        let (_, would_send) =
            build_request_body(system_instruction.clone(), contents.clone(), model, &params, setting, true);
        let send_thinking = would_send && thinking::should_send("gemini", &self.base_url, model, setting);
        let sent = thinking::send_with_fallback("gemini", &self.base_url, model, send_thinking, &params, |with_thinking| {
            let (body, _) =
                build_request_body(system_instruction.clone(), contents.clone(), model, &params, setting, with_thinking);
            let request = self
                .client
                .post(&url)
                .header("Content-Type", "application/json")
                .header("x-goog-api-key", &self.api_key)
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
                let err_msg = format!("Gemini request failed ({}): {}", status, body);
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
        let mut prompt_tokens: u64 = 0;
        let mut completion_tokens: u64 = 0;
        let mut grounding_sources: Vec<(String, String)> = Vec::new();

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
                let events = SSEParser::parse_chunk(&line);
                for event in events {
                    match event {
                        Some(data) => {
                            if let Some(reason) = stream_error(&data) {
                                return Err(fail_stream(&app_handle, &params, reason));
                            }
                            // Extract token from Gemini format
                            if let Some(token) = SSEParser::extract_gemini_token(&data) {
                                if !token.is_empty() {
                                    token_count += 1;
                                    check_cancelled(&params)?;
                                    emit_token(&app_handle, &params, &token, sink.as_ref());
                                }
                            }

                            if params.enable_web_search {
                                grounding_sources.extend(SSEParser::extract_gemini_grounding(&data));
                            }

                            // Extract usage metadata if available
                            if let Some(usage) = data.get("usageMetadata") {
                                if let Some(pt) =
                                    usage.get("promptTokenCount").and_then(|v| v.as_u64())
                                {
                                    prompt_tokens = pt;
                                }
                                if let Some(ct) =
                                    usage.get("candidatesTokenCount").and_then(|v| v.as_u64())
                                {
                                    completion_tokens = ct;
                                }
                            }
                        }
                        None => {
                            // [DONE] signal
                        }
                    }
                }
            }
        }

        // Flush remaining buffer
        if let Some(remaining) = line_buffer.flush() {
            let events = SSEParser::parse_chunk(&remaining);
            for data in events.into_iter().flatten() {
                if let Some(reason) = stream_error(&data) {
                    return Err(fail_stream(&app_handle, &params, reason));
                }
                if let Some(token) = SSEParser::extract_gemini_token(&data) {
                    if !token.is_empty() {
                        token_count += 1;
                        check_cancelled(&params)?;
                        emit_token(&app_handle, &params, &token, sink.as_ref());
                    }
                }
            }
        }

        let latency_ms = start.elapsed().as_millis() as u64;

        if completion_tokens == 0 {
            completion_tokens = token_count;
        }
        let total = prompt_tokens + completion_tokens;

        let stats = CompletionStats {
            prompt_tokens,
            completion_tokens,
            total_tokens: total,
            latency_ms,
            ..Default::default()
        };

        if !grounding_sources.is_empty() {
            let mut seen = std::collections::HashSet::new();
            let sources: Vec<StreamSource> = grounding_sources
                .into_iter()
                .filter(|(_, url)| seen.insert(url.clone()))
                .map(|(title, url)| StreamSource { title, url })
                .collect();
            check_cancelled(&params)?;
            emit_sources(&app_handle, &params, sources);
        }

        check_cancelled(&params)?;
        emit_end_with_stats(&app_handle, &params, &stats);

        Ok(stats)
    }
}

#[cfg(test)]
mod thinking_tests {
    use super::*;
    use crate::llm::thinking::ThinkingSetting::*;

    fn body(model: &str, setting: ThinkingSetting, params: GenerationParams, with: bool) -> (serde_json::Value, bool) {
        let contents = vec![json!({ "role": "user", "parts": [{ "text": "hi" }] })];
        build_request_body(Some("sys".into()), contents, model, &params, setting, with)
    }

    #[test]
    fn auto_has_no_thinking_config() {
        let (b, sent) = body("gemini-2.5-flash", Auto, GenerationParams::default(), true);
        assert!(!sent);
        assert!(b["generationConfig"].get("thinkingConfig").is_none());
        assert_eq!(b["generationConfig"]["maxOutputTokens"], 4096);
        assert_eq!(b["systemInstruction"]["parts"][0]["text"], "sys");
    }

    #[test]
    fn off_low_high_set_thinking_config() {
        let p = GenerationParams::default;
        assert_eq!(body("gemini-2.5-flash", Off, p(), true).0["generationConfig"]["thinkingConfig"]["thinkingBudget"], 0);
        assert_eq!(body("gemini-2.5-flash", Low, p(), true).0["generationConfig"]["thinkingConfig"]["thinkingBudget"], 1024);
        assert_eq!(
            body("gemini-3-pro-preview", High, p(), true).0["generationConfig"]["thinkingConfig"]["thinkingLevel"],
            "high"
        );
        assert_eq!(
            body("gemini-3-flash-preview", Off, p(), true).0["generationConfig"]["thinkingConfig"]["thinkingLevel"],
            "minimal"
        );
    }

    #[test]
    fn it_works_with_a_context_cache_and_the_retry_drops_it() {
        let cached = GenerationParams { cache_name: Some("cachedContents/abc".into()), ..Default::default() };
        let (b, sent) = body("gemini-2.5-flash", Off, cached.clone(), true);
        assert!(sent);
        assert_eq!(b["cachedContent"], "cachedContents/abc");
        assert_eq!(b["generationConfig"]["thinkingConfig"]["thinkingBudget"], 0);
        // Gemini refuses a systemInstruction next to cachedContent: the text goes in the first message.
        assert!(b.get("systemInstruction").is_none());
        assert!(b["contents"][0]["parts"][0]["text"].as_str().unwrap().contains("sys"));
        let (b, sent) = body("gemini-2.5-flash", Off, cached, false);
        assert!(!sent);
        assert!(b["generationConfig"].get("thinkingConfig").is_none());
    }

    #[tokio::test]
    async fn a_connect_failure_never_yields_text_with_the_key_and_the_key_goes_in_a_header() {
        let client = GeminiClient::new("FAKEKEY-abc123", Some("http://127.0.0.1:1"));
        let err = client.list_models().await.unwrap_err();
        let text = err.to_string();
        assert!(!text.contains("FAKEKEY-abc123"), "{text}");
        assert!(!text.contains("127.0.0.1:1/v1beta"), "{text}");
        // And the URLs it builds carry no key at all.
        let src = include_str!("gemini.rs");
        assert!(!src.contains(concat!("?key", "={}")));
    }
}

#[cfg(test)]
mod cache_instruction_tests {
    use super::*;

    fn user(text: &str) -> serde_json::Value {
        json!({ "role": "user", "parts": [{ "text": text }] })
    }

    fn cached() -> GenerationParams {
        GenerationParams { cache_name: Some("cachedContents/abc".into()), ..Default::default() }
    }

    fn build(system: Option<&str>, contents: Vec<serde_json::Value>, params: &GenerationParams) -> serde_json::Value {
        build_request_body(system.map(String::from), contents, "gemini-2.5-flash", params, ThinkingSetting::Auto, true).0
    }

    #[test]
    fn images_go_before_the_question_and_after_the_cached_instructions() {
        let parts = |params: &GenerationParams| build(Some("sys"), vec![user("hi")], params)["contents"][0]["parts"].clone();
        assert_eq!(parts(&images::params_with_images(0)), json!([{ "text": "hi" }]));
        let blob = json!({ "inline_data": { "mime_type": "image/png", "data": "AAAA" } });
        assert_eq!(parts(&images::params_with_images(1)), json!([blob, { "text": "hi" }]));
        assert_eq!(parts(&images::params_with_images(3)), json!([blob, blob, blob, { "text": "hi" }]));

        let with_cache = GenerationParams { images: images::params_with_images(1).images, ..cached() };
        let p = parts(&with_cache);
        assert!(p[0]["text"].as_str().unwrap().contains("Instructions for this answer"));
        assert_eq!(p[1], blob);
        assert_eq!(p[2]["text"], "hi");
    }

    #[test]
    fn with_a_cache_the_instructions_lead_the_first_user_message() {
        let b = build(Some("Write the summary."), vec![user("transcript"), json!({ "role": "model", "parts": [{ "text": "ok" }] })], &cached());
        assert_eq!(b["cachedContent"], "cachedContents/abc");
        assert!(b.get("systemInstruction").is_none());
        let parts = b["contents"][0]["parts"].as_array().unwrap();
        assert_eq!(parts.len(), 2);
        let marked = parts[0]["text"].as_str().unwrap();
        assert!(marked.contains("Instructions for this answer"));
        assert!(marked.contains("Write the summary."));
        assert!(marked.contains("[End of instructions]"));
        assert_eq!(parts[1]["text"], "transcript");
        assert_eq!(b["contents"].as_array().unwrap().len(), 2);
    }

    #[test]
    fn tools_are_never_written_next_to_a_cache() {
        let web = |cache: Option<&str>| GenerationParams { enable_web_search: true, cache_name: cache.map(String::from), ..Default::default() };
        let b = build(Some("rules"), vec![user("hi")], &web(Some("cachedContents/abc")));
        assert_eq!(b["cachedContent"], "cachedContents/abc");
        assert!(b.get("tools").is_none());
        // with no cache the search is still asked for
        let b = build(Some("rules"), vec![user("hi")], &web(None));
        assert_eq!(b["tools"][0]["google_search"], json!({}));
        assert!(b.get("cachedContent").is_none());
    }

    #[test]
    fn a_conversation_that_does_not_start_with_the_user_gets_a_message_for_them() {
        let b = build(Some("rules"), vec![json!({ "role": "model", "parts": [{ "text": "hi" }] })], &cached());
        let contents = b["contents"].as_array().unwrap();
        assert_eq!(contents.len(), 2);
        assert_eq!(contents[0]["role"], "user");
        assert!(contents[0]["parts"][0]["text"].as_str().unwrap().contains("rules"));
        let b = build(Some("rules"), vec![], &cached());
        assert_eq!(b["contents"].as_array().unwrap().len(), 1);
    }

    #[test]
    fn a_blank_or_missing_system_text_changes_nothing_with_a_cache() {
        for system in [None, Some(""), Some("  \n ")] {
            let b = build(system, vec![user("transcript")], &cached());
            assert_eq!(b["contents"], json!([user("transcript")]));
        }
    }

    #[test]
    fn without_a_cache_the_system_instruction_is_sent_as_before() {
        let b = build(Some("rules"), vec![user("transcript")], &GenerationParams::default());
        assert_eq!(b["systemInstruction"]["parts"][0]["text"], "rules");
        assert!(b.get("cachedContent").is_none());
        assert_eq!(b["contents"], json!([user("transcript")]));
    }
}
