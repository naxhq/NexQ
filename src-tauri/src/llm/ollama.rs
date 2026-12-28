// Sub-PRD 5: Ollama NDJSON streaming client

use futures::StreamExt;
use serde_json::json;
use std::time::{Duration, Instant};

use super::images::{self, ImageSupport};
use super::provider::{
    CompletionStats, GenerationParams, LLMError, LLMMessage, LLMProvider, ModelInfo,
    cancellable, check_cancelled, is_cancelled, emit_end_with_usage, emit_error, emit_thinking, emit_token,
    StreamUsage, TokenSink,
};
use super::stream_parser::NDJSONParser;
use super::thinking::{self, RequestOptions, Sent, ThinkingSetting};

const CHAT_CONNECT_TIMEOUT: Duration = Duration::from_secs(10);
// A local model can take much longer than an ordinary API to load or start thinking.
const CHAT_READ_TIMEOUT: Duration = Duration::from_secs(300);

/// The context size each local model was last asked for by a background run
/// (`ai_runs`), by `(server, model)`. A server reloads a model whenever the
/// `num_ctx` of a request differs from the loaded one, so live answers on the
/// same model ask for the same size once a background run has set it. Only
/// grows; reading it is one short lock (no await, no I/O), so a live answer
/// pays nothing for it.
fn shared_contexts() -> &'static std::sync::Mutex<std::collections::HashMap<(String, String), u64>> {
    static CONTEXTS: std::sync::OnceLock<std::sync::Mutex<std::collections::HashMap<(String, String), u64>>> =
        std::sync::OnceLock::new();
    CONTEXTS.get_or_init(Default::default)
}

/// A server address as the registry knows it (`http://localhost:11434`).
pub fn server_key(base_url: &str) -> String {
    let url = base_url.trim().trim_end_matches('/').to_lowercase();
    if url.is_empty() { "http://localhost:11434".to_string() } else { url }
}

/// A background run asked `model` on `base_url` for `ctx` tokens: later
/// requests on it ask for at least that.
pub fn publish_context(base_url: &str, model: &str, ctx: u64) {
    let mut map = shared_contexts().lock().unwrap();
    let slot = map.entry((server_key(base_url), model.to_string())).or_insert(0);
    *slot = (*slot).max(ctx);
}

/// What a request that names no `num_ctx` should ask for: the size a background
/// run last set on this model, if any (else nothing, as before).
pub fn shared_context(base_url: &str, model: &str) -> Option<u64> {
    shared_contexts().lock().unwrap().get(&(server_key(base_url), model.to_string())).copied()
}

/// `params` with the shared context filled in when it names none. A user's own
/// `options.num_ctx` (extra request JSON) is merged last and still wins.
pub(crate) fn with_shared_context(mut params: GenerationParams, base_url: &str, model: &str) -> GenerationParams {
    if params.num_ctx.is_none() {
        params.num_ctx = shared_context(base_url, model);
    }
    params
}

pub struct OllamaClient {
    base_url: String,
    client: reqwest::Client,
    chat_client: Result<reqwest::Client, reqwest::Error>,
    options: RequestOptions,
}

enum ChatEvent<'a> {
    Thinking,
    Text(&'a str),
}

#[derive(Default)]
struct ChatProgress {
    first_token_ms: Option<u64>,
    saw_thinking: bool,
    loading: bool,
    /// The stream ended with Ollama's own `done` line.
    done: bool,
    text_chunks: u64,
    prompt_tokens: u64,
    completion_tokens: u64,
}

impl ChatProgress {
    fn is_empty(&self) -> bool {
        self.first_token_ms.is_none() && !self.saw_thinking && !self.loading
    }

    /// No visible text arrived and Ollama either stopped without `done` or sent nothing:
    /// asking again is safe because the UI has not shown any answer yet.
    fn needs_retry(&self) -> bool {
        self.first_token_ms.is_none() && (!self.done || self.is_empty())
    }

    /// A reply that stopped after some text was shown is an error, not a result.
    fn finished(self) -> Result<Self, LLMError> {
        if self.done {
            Ok(self)
        } else {
            Err(cut_off_error())
        }
    }

    fn record(
        &mut self,
        data: &serde_json::Value,
        start: Instant,
        emit: &mut impl FnMut(ChatEvent<'_>),
    ) -> Result<bool, LLMError> {
        if !data.is_object() {
            return Err(LLMError::InvalidResponse("Expected an Ollama chat object".into()));
        }
        if let Some(error) = data["error"].as_str() {
            return Err(LLMError::ProviderError(error.to_owned()));
        }
        if !self.saw_thinking && data["message"]["thinking"].as_str().is_some_and(|text| !text.trim().is_empty()) {
            self.saw_thinking = true;
            emit(ChatEvent::Thinking);
        }
        self.loading |= data["done_reason"].as_str() == Some("load");
        if let Some(text) = data["message"]["content"].as_str().filter(|text| !text.is_empty()) {
            if !text.trim().is_empty() {
                self.first_token_ms.get_or_insert_with(|| start.elapsed().as_millis() as u64);
            }
            self.text_chunks += 1;
            emit(ChatEvent::Text(text));
        }
        if NDJSONParser::is_ollama_done(data) {
            self.done = true;
            self.prompt_tokens = data["prompt_eval_count"].as_u64().unwrap_or_default();
            self.completion_tokens = data["eval_count"].as_u64().unwrap_or_default();
            return Ok(true);
        }
        Ok(false)
    }
}

async fn read_chat_stream(
    response: reqwest::Response,
    params: &GenerationParams,
    start: Instant,
    emit: &mut (impl FnMut(ChatEvent<'_>) + Send),
) -> Result<ChatProgress, LLMError> {
    let mut stream = response.bytes_stream();
    let mut progress = ChatProgress::default();
    let mut pending = Vec::new();
    while let Some(chunk) = cancellable(params, stream.next()).await? {
        check_cancelled(params)?;
        pending.extend_from_slice(&chunk?);
        let mut consumed = 0;
        for line in pending.split_inclusive(|&byte| byte == b'\n') {
            if !line.ends_with(b"\n") {
                break;
            }
            consumed += line.len();
            if !line.iter().all(u8::is_ascii_whitespace)
                && progress.record(&serde_json::from_slice(line)?, start, emit)?
            {
                return Ok(progress);
            }
        }
        pending.drain(..consumed);
    }
    if !pending.iter().all(u8::is_ascii_whitespace) {
        progress.record(&serde_json::from_slice(&pending)?, start, emit)?;
    }
    Ok(progress)
}

fn cut_off_error() -> LLMError {
    LLMError::InvalidResponse("Ollama ended the reply before it finished".into())
}

/// Reads the first reply. When Ollama stopped before any text (an empty reply, or a
/// stream that ended without `done`), asks once more through the same streaming path,
/// so the read-inactivity timeout applies between chunks.
async fn finish_chat(
    response: reqwest::Response,
    chat: &reqwest::Client,
    url: &str,
    body: serde_json::Value,
    params: &GenerationParams,
    start: Instant,
    emit: &mut (impl FnMut(ChatEvent<'_>) + Send),
) -> Result<ChatProgress, LLMError> {
    let progress = read_chat_stream(response, params, start, emit).await?;
    if !progress.needs_retry() {
        return progress.finished();
    }
    retry_chat(chat, url, body, params, start, emit).await
}

async fn retry_chat(
    chat: &reqwest::Client,
    url: &str,
    mut body: serde_json::Value,
    params: &GenerationParams,
    start: Instant,
    emit: &mut (impl FnMut(ChatEvent<'_>) + Send),
) -> Result<ChatProgress, LLMError> {
    body["stream"] = json!(true);
    let response = cancellable(params, chat.post(url).json(&body).send()).await??;
    let response = response.error_for_status()?;
    let progress = read_chat_stream(response, params, start, emit).await?;
    if progress.needs_retry() {
        return Err(LLMError::InvalidResponse("Ollama ended the reply without any text twice".into()));
    }
    progress.finished()
}

/// The `/api/chat` request body. `with_thinking` false leaves out `think`
/// (the retry after a model refused it). Returns the body and whether `think` is in it.
pub(crate) fn build_chat_body(
    messages: &[LLMMessage],
    model: &str,
    params: &GenerationParams,
    thinking: ThinkingSetting,
    extra: Option<&serde_json::Map<String, serde_json::Value>>,
    with_thinking: bool,
) -> (serde_json::Value, bool) {
    let mut msgs: Vec<serde_json::Value> = messages
        .iter()
        .map(|m| json!({ "role": m.role, "content": m.content }))
        .collect();
    images::attach_ollama(&mut msgs, &params.images);

    let mut body = json!({
        "model": model,
        "messages": msgs,
        "stream": true,
        // Ollama unloads idle models after 5 min by default; questions in a meeting
        // are often further apart, and reloading from disk on CPU-only machines
        // adds many seconds before the first token.
        "keep_alive": "30m"
    });

    // Apply per-request generation params via Ollama's "options" object
    let mut options = serde_json::Map::new();
    if let Some(temp) = params.temperature {
        options.insert("temperature".to_string(), json!(temp));
    }
    if let Some(max_tok) = params.max_tokens {
        options.insert("num_predict".to_string(), json!(max_tok));
    }
    // Only `ai_runs` asks for a window; live answers keep the server's own.
    if let Some(num_ctx) = params.num_ctx {
        options.insert("num_ctx".to_string(), json!(num_ctx));
    }
    if !options.is_empty() {
        body["options"] = serde_json::Value::Object(options);
    }

    let mut sent = false;
    if with_thinking {
        if let Some(think) = thinking::ollama_think(model, thinking) {
            body["think"] = think;
            sent = true;
        }
    }
    if let Some(extra) = extra {
        thinking::merge_extra_request(&mut body, extra, true);
    }
    (body, sent)
}

impl OllamaClient {
    pub fn new(base_url: Option<&str>) -> Self {
        Self {
            base_url: base_url.unwrap_or("http://localhost:11434").to_string(),
            client: crate::net::client(),
            chat_client: crate::net::builder()
                .connect_timeout(CHAT_CONNECT_TIMEOUT)
                .read_timeout(CHAT_READ_TIMEOUT)
                .build(),
            options: RequestOptions::default(),
        }
    }

    /// Applies the user's thinking setting and extra request JSON.
    pub fn with_options(mut self, options: RequestOptions) -> Self {
        self.options = options;
        self
    }
}

#[async_trait::async_trait]
impl LLMProvider for OllamaClient {
    fn provider_name(&self) -> &str {
        "ollama"
    }

    async fn image_support(&self, model: &str) -> ImageSupport {
        let request = self.client.post(format!("{}/api/show", self.base_url)).json(&json!({ "model": model }));
        let Ok(response) = request.timeout(Duration::from_secs(5)).send().await else { return ImageSupport::Unknown };
        match response.json::<serde_json::Value>().await {
            Ok(body) => images::support_from_ollama_show(&body),
            Err(_) => ImageSupport::Unknown,
        }
    }

    async fn tool_completion(&self, req: &super::tool_calls::ToolRequest) -> Result<super::tool_calls::ToolTurn, LLMError> {
        use super::tool_calls as tc;
        let mut req = req.clone();
        // Same context size as the other runs on this model: no reload between them.
        if req.num_ctx.is_none() {
            req.num_ctx = shared_context(&self.base_url, &req.model);
        }
        let body = tc::ollama_request(&req, self.options.extra_request().as_ref());
        let request = self.client.post(format!("{}/api/chat", self.base_url));
        let (status, text) = tc::send_json(request, &body, &tc::cancel_params(&req)).await.map_err(|e| match e {
            LLMError::HttpError(e) => LLMError::ConnectionFailed(format!("Failed to connect to Ollama: {}", super::provider::error_text(&e))),
            other => other,
        })?;
        tc::finish("Ollama", status, &text, tc::ollama_turn)
    }

    async fn list_models(&self) -> Result<Vec<ModelInfo>, LLMError> {
        let url = format!("{}/api/tags", self.base_url);
        let response = self.client.get(&url).send().await?;

        if !response.status().is_success() {
            let status = response.status();
            let body = response.text().await.unwrap_or_default();
            return Err(LLMError::ConnectionFailed(format!(
                "Ollama not reachable ({}): {}",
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
                        let model_name = m
                            .get("model")
                            .and_then(|n| n.as_str())
                            .unwrap_or(&name)
                            .to_string();
                        Some(ModelInfo {
                            id: name.clone(),
                            name: model_name,
                            provider: "ollama".to_string(),
                            context_window: m
                                .get("details")
                                .and_then(|d| d.get("context_length"))
                                .and_then(|v| v.as_u64())
                                .or_else(|| {
                                    // Fallback: estimate from model name
                                    let name_lower = name.to_lowercase();
                                    if name_lower.contains("llama3") {
                                        Some(8192)
                                    } else if name_lower.contains("mistral")
                                        || name_lower.contains("mixtral")
                                    {
                                        Some(32768)
                                    } else if name_lower.contains("gemma") {
                                        Some(8192)
                                    } else if name_lower.contains("phi") {
                                        Some(4096)
                                    } else if name_lower.contains("qwen") {
                                        Some(32768)
                                    } else {
                                        Some(4096) // Safe default
                                    }
                                }),
                        })
                    })
                    .collect()
            })
            .unwrap_or_default();

        Ok(models)
    }

    async fn test_connection(&self) -> Result<bool, LLMError> {
        let url = format!("{}/api/tags", self.base_url);
        match self.client.get(&url).send().await {
            Ok(response) => Ok(response.status().is_success()),
            Err(_) => Ok(false),
        }
    }

    async fn stream_completion(
        &self,
        mut messages: Vec<LLMMessage>,
        model: &str,
        params: GenerationParams,
        app_handle: tauri::AppHandle,
        sink: Option<TokenSink>,
    ) -> Result<CompletionStats, LLMError> {
        // Same context size as the background runs on this model: no reload between them.
        let params = with_shared_context(params, &self.base_url, model);
        let url = format!("{}/api/chat", self.base_url);
        let start = Instant::now();

        let setting = thinking::resolve(&params, self.options.thinking);
        thinking::apply_prompt_hint(&mut messages, model, setting);
        let extra = self.options.extra_request();

        // NOTE: llm_stream_start is emitted by IntelligenceEngine::generate_assist()
        // with the correct mode. Do NOT emit it here — it would overwrite the mode.

        let chat = self.chat_client.as_ref().map_err(|error| {
            LLMError::ConnectionFailed(format!("Failed to configure Ollama chat: {}", super::provider::error_text(error)))
        })?;
        let send_thinking = thinking::should_send("ollama", &self.base_url, model, setting);
        let sent = thinking::send_with_fallback("ollama", &self.base_url, model, send_thinking, &params, |with_thinking| {
            let (body, _) = build_chat_body(&messages, model, &params, setting, extra.as_ref(), with_thinking);
            let request = chat.post(&url).json(&body).send();
            let params = &params;
            async move { Ok(cancellable(params, request).await??) }
        }).await;

        let mut emit = |event: ChatEvent<'_>| match event {
            ChatEvent::Thinking => emit_thinking(&app_handle, &params),
            ChatEvent::Text(text) => emit_token(&app_handle, &params, text, sink.as_ref()),
        };
        let progress = async {
            let response = match sent? {
                Sent::Ok(response) => response,
                Sent::Failed { status, body } => {
                    return Err(LLMError::ProviderError(format!("Ollama completion failed ({status}): {body}")));
                }
            };
            let with_thinking = thinking::should_send("ollama", &self.base_url, model, setting);
            let (body, _) = build_chat_body(&messages, model, &params, setting, extra.as_ref(), with_thinking);
            finish_chat(response, chat, &url, body, &params, start, &mut emit).await
        }.await.inspect_err(|error| {
            if !matches!(error, LLMError::Cancelled) && !is_cancelled(&params) {
                emit_error(&app_handle, &params, &error.detail());
            }
        })?;
        let completion_tokens = if progress.completion_tokens == 0 { progress.text_chunks } else { progress.completion_tokens };
        let stats = CompletionStats {
            prompt_tokens: progress.prompt_tokens,
            completion_tokens,
            total_tokens: progress.prompt_tokens + completion_tokens,
            latency_ms: start.elapsed().as_millis() as u64,
            ..Default::default()
        };
        check_cancelled(&params)?;
        let usage = StreamUsage::from_stats(&stats).map(|mut usage| {
            usage.first_token_ms = progress.first_token_ms;
            usage
        });
        emit_end_with_usage(&app_handle, &params, stats.total_tokens, stats.latency_ms, usage);
        Ok(stats)
    }
}

#[cfg(test)]
mod thinking_tests {
    use super::*;
    use crate::llm::thinking::{parse_extra_request, ThinkingSetting::*};

    #[test]
    fn thinking_and_loading_are_not_empty_replies() {
        let start = Instant::now() - Duration::from_secs(30);
        let mut thinking_events = 0;
        let mut emit = |event: ChatEvent<'_>| {
            if matches!(event, ChatEvent::Thinking) {
                thinking_events += 1;
            }
        };
        let mut progress = ChatProgress::default();
        progress.record(&json!({"message":{"thinking":"working"}}), start, &mut emit).unwrap();
        progress.record(&json!({"message":{"thinking":"still working"}}), start, &mut emit).unwrap();
        assert!(progress.first_token_ms.is_none());
        assert!(!progress.is_empty());
        progress.record(&json!({"message":{"content":"Hello"},"done":true}), start, &mut emit).unwrap();
        assert!(progress.first_token_ms.unwrap() >= 30_000);
        assert_eq!(thinking_events, 1);

        let mut load = ChatProgress::default();
        assert!(load.record(&json!({"done":true,"done_reason":"load"}), start, &mut |_| {}).unwrap());
        assert!(!load.is_empty());
        assert!(load.first_token_ms.is_none());
    }

    /// Serves one canned HTTP reply per request and returns the request bodies it saw.
    fn fake_chat_server(replies: Vec<&'static str>) -> (String, tokio::task::JoinHandle<Vec<serde_json::Value>>) {
        use tokio::io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader};
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        listener.set_nonblocking(true).unwrap();
        let url = format!("http://{}/api/chat", listener.local_addr().unwrap());
        let server = tokio::spawn(async move {
            let listener = tokio::net::TcpListener::from_std(listener).unwrap();
            let mut requests = Vec::new();
            for reply in replies {
                let (socket, _) = listener.accept().await.unwrap();
                let mut socket = BufReader::new(socket);
                let mut header = String::new();
                assert!(socket.read_line(&mut header).await.unwrap() > 0);
                assert!(header.starts_with("POST /api/chat "));
                let mut length = None;
                loop {
                    header.clear();
                    assert!(socket.read_line(&mut header).await.unwrap() > 0);
                    if header == "\r\n" {
                        break;
                    }
                    if let Some((name, value)) = header.split_once(':') {
                        if name.eq_ignore_ascii_case("content-length") {
                            length = Some(value.trim().parse::<usize>().unwrap());
                        }
                    }
                }
                let mut request = vec![0; length.unwrap()];
                socket.read_exact(&mut request).await.unwrap();
                requests.push(serde_json::from_slice(&request).unwrap());
                socket.get_mut().write_all(format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{reply}",
                    reply.len(),
                ).as_bytes()).await.unwrap();
            }
            requests
        });
        (url, server)
    }

    /// Sends the first request and runs the reply through `finish_chat`.
    async fn chat_through(
        replies: Vec<&'static str>,
    ) -> (Result<ChatProgress, LLMError>, String, Vec<serde_json::Value>) {
        let (url, server) = fake_chat_server(replies);
        let client = OllamaClient::new(None);
        let chat = client.chat_client.as_ref().unwrap();
        let params = GenerationParams::default();
        let (body, _) = build_chat_body(&user(), "test-model", &params, Auto, None, false);
        let start = Instant::now();
        let mut answer = String::new();
        let mut emit = |event: ChatEvent<'_>| {
            if let ChatEvent::Text(text) = event {
                answer.push_str(text);
            }
        };
        let response = chat.post(&url).json(&body).send().await.unwrap();
        let result = finish_chat(response, chat, &url, body, &params, start, &mut emit).await;
        let requests = server.await.unwrap();
        (result, answer, requests)
    }

    const TEXT_REPLY: &str = "{\"message\":{\"content\":\"OK\"}}\n{\"done\":true,\"prompt_eval_count\":17,\"eval_count\":2}\n";

    #[tokio::test]
    async fn an_empty_stream_retries_the_same_chat_with_streaming() {
        let (result, answer, requests) = chat_through(vec!["{\"done\":true}\n", TEXT_REPLY]).await;
        let recovered = result.unwrap();
        assert_eq!(answer, "OK");
        assert_eq!((recovered.prompt_tokens, recovered.completion_tokens), (17, 2));
        assert!(recovered.first_token_ms.is_some());
        assert_eq!(requests.len(), 2);
        assert!(requests.iter().all(|body| body["stream"] == true));
        assert_eq!(requests[0], requests[1]);
    }

    #[tokio::test]
    async fn a_stream_cut_after_thinking_only_is_retried() {
        let cut = "{\"message\":{\"thinking\":\"hmm\"}}\n{\"message\":{\"thinking\":\"still\"}}\n";
        let (result, answer, requests) = chat_through(vec![cut, TEXT_REPLY]).await;
        assert!(result.unwrap().done);
        assert_eq!(answer, "OK");
        assert_eq!(requests.len(), 2);
    }

    #[tokio::test]
    async fn a_stream_cut_after_visible_text_is_an_error_without_retry() {
        let cut = "{\"message\":{\"content\":\"Half an ans\"}}\n";
        let (result, answer, requests) = chat_through(vec![cut]).await;
        assert!(matches!(&result, Err(LLMError::InvalidResponse(m)) if m.contains("before it finished")));
        assert_eq!(answer, "Half an ans");
        assert_eq!(requests.len(), 1);
    }

    #[tokio::test]
    async fn thinking_only_reply_that_is_done_is_not_retried() {
        let reply = "{\"message\":{\"thinking\":\"hmm\"}}\n{\"done\":true,\"done_reason\":\"length\"}\n";
        let (result, answer, requests) = chat_through(vec![reply]).await;
        let progress = result.unwrap();
        assert!(progress.done && progress.first_token_ms.is_none());
        assert!(answer.is_empty());
        assert_eq!(requests.len(), 1);
    }

    #[tokio::test]
    async fn two_replies_without_text_are_an_error() {
        let (result, _, requests) = chat_through(vec!["{\"done\":true}\n", ""]).await;
        assert!(matches!(&result, Err(LLMError::InvalidResponse(m)) if m.contains("twice")));
        assert_eq!(requests.len(), 2);
    }

    /// Opt-in: needs a running Ollama and a model, e.g.
    /// `NEXQ_OLLAMA_TEST_MODEL=llama3.2 cargo test --lib live_ollama_chat -- --ignored --nocapture`
    #[tokio::test]
    #[ignore = "needs a running Ollama and NEXQ_OLLAMA_TEST_MODEL; can take minutes on slow machines"]
    async fn live_ollama_chat_streams_visible_text() {
        let Ok(model) = std::env::var("NEXQ_OLLAMA_TEST_MODEL") else {
            eprintln!("NEXQ_OLLAMA_TEST_MODEL is not set, skipping");
            return;
        };
        let client = OllamaClient::new(None);
        let reachable = client.client.get(format!("{}/api/tags", client.base_url))
            .timeout(Duration::from_secs(3)).send().await.is_ok();
        if !reachable {
            eprintln!("Ollama is not reachable at {}, skipping", client.base_url);
            return;
        }
        let chat = client.chat_client.as_ref().unwrap();
        let url = format!("{}/api/chat", client.base_url);
        let params = GenerationParams::default();
        let messages = vec![LLMMessage { role: "user".into(), content: "Reply with the single word OK.".into() }];
        // Auto sends no `think` (the model's own default); High sends `think: true`.
        for setting in [Auto, High] {
            let (body, sent) = build_chat_body(&messages, &model, &params, setting, None, true);
            let start = Instant::now();
            let mut answer = String::new();
            let mut thinking_events = 0;
            let mut emit = |event: ChatEvent<'_>| match event {
                ChatEvent::Thinking => thinking_events += 1,
                ChatEvent::Text(text) => answer.push_str(text),
            };
            let response = chat.post(&url).json(&body).send().await.unwrap();
            let result = finish_chat(response, chat, &url, body, &params, start, &mut emit).await;
            eprintln!(
                "{setting:?} (think sent: {sent}): elapsed {:?}, thinking events {thinking_events}, answer {answer:?}",
                start.elapsed(),
            );
            let progress = result.unwrap();
            assert!(!answer.trim().is_empty(), "no visible text arrived with {setting:?}");
            assert!(progress.first_token_ms.is_some());
            assert!(progress.done);
        }
    }

    /// Opt-in: a real vision model reads a picture through NexQ's Ollama request.
    #[tokio::test]
    #[ignore = "needs NEXQ_OLLAMA_TEST_URL, NEXQ_VISION_TEST_MODEL, NEXQ_TEST_IMAGE and NEXQ_TEST_CODE"]
    async fn live_ollama_reads_a_picture() {
        let var = |name: &str| std::env::var(name).unwrap_or_else(|_| panic!("{name}"));
        let model = var("NEXQ_VISION_TEST_MODEL");
        let client = OllamaClient::new(Some(&var("NEXQ_OLLAMA_TEST_URL")));
        eprintln!("image support: {:?}", client.image_support(&model).await);
        let (params, code) = images::live_image();
        let messages = vec![LLMMessage { role: "user".into(), content: "What text is written in this image?".into() }];
        let (body, _) = build_chat_body(&messages, &model, &params, Auto, None, true);
        let chat = client.chat_client.as_ref().unwrap();
        let url = format!("{}/api/chat", client.base_url);
        let mut answer = String::new();
        let mut emit = |event: ChatEvent<'_>| if let ChatEvent::Text(text) = event { answer.push_str(text) };
        let response = chat.post(&url).json(&body).send().await.unwrap();
        finish_chat(response, chat, &url, body, &params, Instant::now(), &mut emit).await.unwrap();
        eprintln!("{answer:?}");
        assert!(answer.to_uppercase().contains(&code), "expected {code} in {answer:?}");
    }

    #[test]
    fn images_go_in_the_message_and_plain_text_has_no_images_field() {
        let message = |n: usize| {
            build_chat_body(&user(), "m", &images::params_with_images(n), Auto, None, true).0["messages"][0].clone()
        };
        assert_eq!(message(0), json!({ "role": "user", "content": "hi" }));
        assert_eq!(message(1), json!({ "role": "user", "content": "hi", "images": ["AAAA"] }));
        assert_eq!(message(3)["images"].as_array().unwrap().len(), 3);
    }

    /// What the background check of the AI says when Ollama is not running.
    #[tokio::test]
    async fn the_meeting_check_names_a_server_that_is_not_running() {
        let client = OllamaClient::new(Some("http://127.0.0.1:1"));
        let chat = client.chat_client.as_ref().unwrap();
        let params = crate::commands::llm_commands::meeting_check_params();
        let (body, _) = build_chat_body(
            &crate::commands::llm_commands::meeting_check_messages(), "qwen3:0.6b", &params, Off, None, true,
        );
        let error = chat.post(format!("{}/api/chat", client.base_url)).json(&body).send().await.unwrap_err();
        let shown = crate::commands::llm_commands::meeting_check_error(
            LLMError::HttpError(error), &crate::llm::ProviderType::Ollama,
        );
        eprintln!("code {} / message {}", shown.code, shown.message);
        assert_eq!(shown.code, "ai.localServerDown");
    }

    /// Opt-in: the background check's own request against a running Ollama, e.g.
    /// `NEXQ_OLLAMA_TEST_MODEL=qwen3:0.6b cargo test --lib live_meeting_check -- --ignored --nocapture`
    #[tokio::test]
    #[ignore = "needs a running Ollama and NEXQ_OLLAMA_TEST_MODEL; a cold model can take minutes to load"]
    async fn live_meeting_check_loads_the_model_and_answers() {
        let Ok(model) = std::env::var("NEXQ_OLLAMA_TEST_MODEL") else {
            eprintln!("NEXQ_OLLAMA_TEST_MODEL is not set, skipping");
            return;
        };
        let client = OllamaClient::new(None);
        let reachable = client.client.get(format!("{}/api/tags", client.base_url))
            .timeout(Duration::from_secs(3)).send().await.is_ok();
        if !reachable {
            eprintln!("Ollama is not reachable at {}, skipping", client.base_url);
            return;
        }
        // The same steps as `stream_completion`, minus the window events.
        let params = with_shared_context(crate::commands::llm_commands::meeting_check_params(), &client.base_url, &model);
        let mut messages = crate::commands::llm_commands::meeting_check_messages();
        let setting = thinking::resolve(&params, client.options.thinking);
        thinking::apply_prompt_hint(&mut messages, &model, setting);
        let send_thinking = thinking::should_send("ollama", &client.base_url, &model, setting);
        let (body, _) = build_chat_body(&messages, &model, &params, setting, client.options.extra_request().as_ref(), send_thinking);
        let chat = client.chat_client.as_ref().unwrap();
        let url = format!("{}/api/chat", client.base_url);
        let start = Instant::now();
        let mut answer = String::new();
        let mut thinking_events = 0;
        let mut emit = |event: ChatEvent<'_>| match event {
            ChatEvent::Thinking => thinking_events += 1,
            ChatEvent::Text(text) => answer.push_str(text),
        };
        let response = chat.post(&url).json(&body).send().await.unwrap();
        let progress = finish_chat(response, chat, &url, body, &params, start, &mut emit).await.unwrap();
        eprintln!(
            "meeting check on {model}: elapsed {:?}, thinking events {thinking_events}, done {}, answer {answer:?}",
            start.elapsed(), progress.done,
        );
        assert!(progress.done);
    }

    #[test]
    fn an_error_record_is_not_an_empty_reply() {
        let result = ChatProgress::default().record(
            &json!({"error":"model unavailable"}), Instant::now(), &mut |_| {},
        );
        assert!(matches!(result, Err(LLMError::ProviderError(_))));
    }

    fn user() -> Vec<LLMMessage> {
        vec![LLMMessage { role: "user".into(), content: "hi".into() }]
    }

    fn body(model: &str, setting: ThinkingSetting, extra: Option<&str>, with: bool) -> (serde_json::Value, bool) {
        let extra = parse_extra_request(extra);
        let params = GenerationParams { temperature: Some(0.3), ..Default::default() };
        build_chat_body(&user(), model, &params, setting, extra.as_ref(), with)
    }

    #[test]
    fn auto_sends_no_think_field() {
        let (b, sent) = body("qwen3:8b", Auto, None, true);
        assert!(!sent);
        assert!(b.get("think").is_none());
        // Everything else is what it always was.
        assert_eq!(b["stream"], true);
        assert_eq!(b["keep_alive"], "30m");
        assert_eq!(b["options"]["temperature"], 0.3);
    }

    #[test]
    fn off_low_high_set_think() {
        assert_eq!(body("qwen3:8b", Off, None, true).0["think"], false);
        assert_eq!(body("qwen3:8b", Low, None, true).0["think"], true);
        assert_eq!(body("qwen3:8b", High, None, true).0["think"], true);
        assert_eq!(body("gpt-oss:20b", Off, None, true).0["think"], "low");
        assert_eq!(body("gpt-oss:20b", High, None, true).0["think"], "high");
    }

    #[test]
    fn the_retry_body_has_no_think() {
        let (b, sent) = body("llama3.2", Off, None, false);
        assert!(!sent);
        assert!(b.get("think").is_none());
    }

    #[test]
    fn extra_json_merges_last_with_options_merged_and_protected_keys_kept() {
        let extra = r#"{"options":{"num_ctx":8192},"think":true,"model":"x","stream":false,"messages":[]}"#;
        let (b, _) = body("qwen3:8b", Off, Some(extra), true);
        assert_eq!(b["model"], "qwen3:8b");
        assert_eq!(b["stream"], true);
        assert_eq!(b["messages"][0]["content"], "hi");
        assert_eq!(b["options"]["num_ctx"], 8192);
        assert_eq!(b["options"]["temperature"], 0.3, "options are merged, not replaced");
        assert_eq!(b["think"], true, "the user's JSON has the last word");
    }

    #[test]
    fn num_ctx_is_sent_only_when_a_run_asks_for_it() {
        let (live, _) = build_chat_body(&user(), "m", &GenerationParams::default(), ThinkingSetting::Auto, None, true);
        assert!(live.get("options").is_none(), "live answers send no options of their own");
        let params = GenerationParams { num_ctx: Some(16384), temperature: Some(0.1), ..Default::default() };
        let (b, _) = build_chat_body(&user(), "m", &params, ThinkingSetting::Auto, None, true);
        assert_eq!(b["options"]["num_ctx"], 16384);
        assert_eq!(b["options"]["temperature"], 0.1);
        // The user's own extra JSON still wins.
        let extra: serde_json::Map<String, serde_json::Value> =
            serde_json::from_str(r#"{"options":{"num_ctx":4096}}"#).unwrap();
        let (b, _) = build_chat_body(&user(), "m", &params, ThinkingSetting::Auto, Some(&extra), true);
        assert_eq!(b["options"]["num_ctx"], 4096);
    }

    #[test]
    fn live_requests_follow_the_context_a_background_run_set_and_never_invent_one() {
        let base = "http://ctx-test-host:11434/";
        let plain = GenerationParams::default();
        // Nothing published: a live request is exactly as before.
        assert_eq!(with_shared_context(plain.clone(), base, "m").num_ctx, None);
        publish_context(base, "m", 16384);
        publish_context("HTTP://CTX-TEST-HOST:11434", "m", 8192); // another spelling, a smaller size
        assert_eq!(with_shared_context(plain.clone(), base, "m").num_ctx, Some(16384), "only grows");
        // Another model or server is its own.
        assert_eq!(with_shared_context(plain.clone(), base, "other").num_ctx, None);
        assert_eq!(with_shared_context(plain.clone(), "http://elsewhere:11434", "m").num_ctx, None);
        // A request that names its own size keeps it.
        let own = GenerationParams { num_ctx: Some(4096), ..Default::default() };
        assert_eq!(with_shared_context(own, base, "m").num_ctx, Some(4096));
        // The size reaches the body (and the user's extra JSON still wins over it).
        let params = with_shared_context(plain, base, "m");
        let (body, _) = build_chat_body(&user(), "m", &params, ThinkingSetting::Auto, None, true);
        assert_eq!(body["options"]["num_ctx"], 16384);
        publish_context(base, "grow", 4096);
        publish_context(base, "grow", 32768);
        assert_eq!(shared_context(base, "grow"), Some(32768));
    }
}
