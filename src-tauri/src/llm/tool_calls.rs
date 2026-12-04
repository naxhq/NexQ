//! Tool (function) calling for chat: one non-streaming completion that may ask
//! for tools, in the three wire formats NexQ's API and local providers speak.
//!
//! - Anthropic `/v1/messages`: `tool_use` and `tool_result` content blocks.
//! - OpenAI-compatible `/chat/completions` (OpenAI, Groq, OpenRouter, LM Studio,
//!   custom endpoints): `tool_calls` on the assistant message, `tool` messages.
//! - Ollama `/api/chat`: the same shape with object arguments.
//!
//! The request builders and response parsers here are pure (tested from
//! fixtures); each provider client only adds its URL, auth and the HTTP call.
//! The chat's own loop (`workspace_chat::agent`) drives the rounds.

use std::sync::Arc;

use serde_json::{json, Map, Value};

use super::provider::{CancelToken, CompletionStats, GenerationParams, LLMError};

/// The text of the error a provider gives for "this model can't call tools"
/// (the chat then falls back to the plain, searched package).
pub const TOOLS_UNSUPPORTED: &str = "This model can't call tools.";

/// A tool the model may call.
#[derive(Debug, Clone, PartialEq)]
pub struct ToolSpec {
    pub name: String,
    pub description: String,
    /// JSON Schema of the arguments (an object).
    pub parameters: Value,
}

/// One call the model made.
#[derive(Debug, Clone, PartialEq)]
pub struct ToolCall {
    pub id: String,
    pub name: String,
    /// The arguments as an object (`Null` when the model sent something unreadable).
    pub arguments: Value,
}

/// One message of a tool conversation (the system text travels separately).
#[derive(Debug, Clone, PartialEq)]
pub enum ToolMsg {
    /// A plain message: `role` is `user` or `assistant`.
    Text { role: String, content: String },
    /// An assistant turn that called tools (its own words first).
    Assistant { text: String, calls: Vec<ToolCall> },
    /// What one call returned.
    Result { call_id: String, name: String, content: String, is_error: bool },
}

#[derive(Debug, Clone)]
pub struct ToolRequest {
    pub model: String,
    pub system: String,
    pub messages: Vec<ToolMsg>,
    pub tools: Vec<ToolSpec>,
    /// False: the tools stay declared (the history mentions them) but the model
    /// must answer in words now.
    pub allow_tools: bool,
    pub max_tokens: u64,
    pub temperature: Option<f64>,
    /// Ollama `options.num_ctx`.
    pub num_ctx: Option<u64>,
    /// Mark the stable system part for Anthropic's prompt cache.
    pub cache_system: bool,
    pub cancel: Option<Arc<CancelToken>>,
}

/// What one completion returned: words, and the calls it asked for.
#[derive(Debug, Clone, Default)]
pub struct ToolTurn {
    pub text: String,
    pub calls: Vec<ToolCall>,
    pub stats: CompletionStats,
}

/// The request's cancel token as the params the provider helpers take.
pub fn cancel_params(req: &ToolRequest) -> GenerationParams {
    GenerationParams { cancel: req.cancel.clone(), ..Default::default() }
}

// ── errors ───────────────────────────────────────────────────────────────────

/// Does this failure say the model or endpoint has no tool support? A 400, 404
/// or 422 that talks about tools or functions.
pub fn refuses_tools(status: u16, body: &str) -> bool {
    if !matches!(status, 400 | 404 | 422 | 501) {
        return false;
    }
    let b = body.to_lowercase();
    ["tool", "function call", "function_call", "functions"].iter().any(|w| b.contains(w))
}

/// The error for a failed HTTP answer.
pub fn failure(provider: &str, status: u16, body: &str) -> LLMError {
    if refuses_tools(status, body) {
        return LLMError::ProviderError(TOOLS_UNSUPPORTED.to_string());
    }
    let detail: String = body.chars().take(400).collect();
    let message = format!("{provider} request failed ({status}): {detail}");
    if status == 401 || status == 403 {
        LLMError::AuthError(message)
    } else {
        LLMError::ProviderError(message)
    }
}

/// Is this the "no tool support" error?
pub fn is_unsupported(e: &LLMError) -> bool {
    matches!(e, LLMError::ProviderError(m) if m == TOOLS_UNSUPPORTED)
}

fn invalid(what: &str) -> LLMError {
    LLMError::InvalidResponse(what.to_string())
}

/// Arguments that arrive as a JSON string (OpenAI) or an object (Ollama).
fn arguments_of(v: Option<&Value>) -> Value {
    match v {
        Some(Value::String(s)) if s.trim().is_empty() => json!({}),
        Some(Value::String(s)) => serde_json::from_str::<Value>(s).ok().filter(Value::is_object).unwrap_or(Value::Null),
        Some(o @ Value::Object(_)) => o.clone(),
        None | Some(Value::Null) => json!({}),
        _ => Value::Null,
    }
}

// ── Anthropic ────────────────────────────────────────────────────────────────

fn anthropic_tool(t: &ToolSpec) -> Value {
    json!({ "name": t.name, "description": t.description, "input_schema": t.parameters })
}

/// The `/v1/messages` body (not streamed). Tool results and user text that
/// follow each other are one `user` message, as the API requires.
pub fn anthropic_request(req: &ToolRequest) -> Value {
    let mut messages: Vec<Value> = Vec::new();
    // Blocks of the user message being built (tool results, then text).
    let mut pending: Vec<Value> = Vec::new();
    let flush = |pending: &mut Vec<Value>, messages: &mut Vec<Value>| {
        if !pending.is_empty() {
            messages.push(json!({ "role": "user", "content": std::mem::take(pending) }));
        }
    };
    for m in &req.messages {
        match m {
            ToolMsg::Text { role, content } if role != "assistant" => {
                pending.push(json!({ "type": "text", "text": content }));
            }
            ToolMsg::Result { call_id, content, is_error, .. } => {
                let mut block = json!({ "type": "tool_result", "tool_use_id": call_id, "content": content });
                if *is_error {
                    block["is_error"] = json!(true);
                }
                pending.push(block);
            }
            ToolMsg::Text { content, .. } => {
                flush(&mut pending, &mut messages);
                messages.push(json!({ "role": "assistant", "content": content }));
            }
            ToolMsg::Assistant { text, calls } => {
                flush(&mut pending, &mut messages);
                let mut blocks: Vec<Value> = Vec::new();
                if !text.trim().is_empty() {
                    blocks.push(json!({ "type": "text", "text": text }));
                }
                for c in calls {
                    let input = if c.arguments.is_object() { c.arguments.clone() } else { json!({}) };
                    blocks.push(json!({ "type": "tool_use", "id": c.id, "name": c.name, "input": input }));
                }
                messages.push(json!({ "role": "assistant", "content": blocks }));
            }
        }
    }
    flush(&mut pending, &mut messages);
    // plain user text with no blocks around it stays a string for a leaner body
    for m in messages.iter_mut() {
        if m["role"] == "user" {
            if let Some([only]) = m["content"].as_array().map(Vec::as_slice) {
                if only["type"] == "text" {
                    let text = only["text"].clone();
                    m["content"] = text;
                }
            }
        }
    }
    let mut body = json!({ "model": req.model, "max_tokens": req.max_tokens, "messages": messages });
    if !req.system.is_empty() {
        body["system"] = if req.cache_system {
            json!([{ "type": "text", "text": req.system, "cache_control": { "type": "ephemeral" } }])
        } else {
            json!(req.system)
        };
    }
    if !req.tools.is_empty() {
        body["tools"] = Value::Array(req.tools.iter().map(anthropic_tool).collect());
        if !req.allow_tools {
            body["tool_choice"] = json!({ "type": "none" });
        }
    }
    body
}

/// The words, calls and usage of a `/v1/messages` answer.
pub fn anthropic_turn(body: &Value) -> Result<ToolTurn, LLMError> {
    if body.get("type").and_then(Value::as_str) == Some("error") {
        let m = body["error"]["message"].as_str().unwrap_or("Unknown Anthropic error");
        return Err(LLMError::ProviderError(m.to_string()));
    }
    let blocks = body.get("content").and_then(Value::as_array).ok_or_else(|| invalid("no content in the answer"))?;
    let mut text = String::new();
    let mut calls = Vec::new();
    for b in blocks {
        match b.get("type").and_then(Value::as_str) {
            Some("text") => text.push_str(b.get("text").and_then(Value::as_str).unwrap_or("")),
            Some("tool_use") => calls.push(ToolCall {
                id: b.get("id").and_then(Value::as_str).unwrap_or_default().to_string(),
                name: b.get("name").and_then(Value::as_str).unwrap_or_default().to_string(),
                arguments: arguments_of(b.get("input")),
            }),
            _ => {} // thinking and other blocks are not part of the answer
        }
    }
    let u = &body["usage"];
    let n = |k: &str| u.get(k).and_then(Value::as_u64).unwrap_or(0);
    let (input, output) = (n("input_tokens"), n("output_tokens"));
    Ok(ToolTurn {
        text,
        calls,
        stats: CompletionStats {
            prompt_tokens: input,
            completion_tokens: output,
            total_tokens: input + output,
            cache_read_tokens: n("cache_read_input_tokens"),
            cache_write_tokens: n("cache_creation_input_tokens"),
            ..Default::default()
        },
    })
}

// ── OpenAI-compatible ────────────────────────────────────────────────────────

fn openai_tool(t: &ToolSpec) -> Value {
    json!({ "type": "function", "function": { "name": t.name, "description": t.description, "parameters": t.parameters } })
}

fn openai_messages(req: &ToolRequest) -> Vec<Value> {
    let mut out: Vec<Value> = Vec::new();
    if !req.system.is_empty() {
        out.push(json!({ "role": "system", "content": req.system }));
    }
    for m in &req.messages {
        match m {
            ToolMsg::Text { role, content } => out.push(json!({ "role": role, "content": content })),
            ToolMsg::Assistant { text, calls } => {
                let tool_calls: Vec<Value> = calls
                    .iter()
                    .map(|c| {
                        json!({
                            "id": c.id,
                            "type": "function",
                            "function": { "name": c.name, "arguments": if c.arguments.is_object() { c.arguments.to_string() } else { "{}".to_string() } }
                        })
                    })
                    .collect();
                out.push(json!({ "role": "assistant", "content": if text.is_empty() { Value::Null } else { json!(text) }, "tool_calls": tool_calls }));
            }
            ToolMsg::Result { call_id, content, .. } => out.push(json!({ "role": "tool", "tool_call_id": call_id, "content": content })),
        }
    }
    out
}

/// The `/chat/completions` body (not streamed). `extra` is the user's own
/// request JSON, merged last like every other request.
pub fn openai_request(req: &ToolRequest, extra: Option<&Map<String, Value>>) -> Value {
    let mut body = json!({ "model": req.model, "messages": openai_messages(req), "stream": false });
    if let Some(t) = req.temperature {
        body["temperature"] = json!(t);
    }
    body["max_tokens"] = json!(req.max_tokens);
    if !req.tools.is_empty() {
        body["tools"] = Value::Array(req.tools.iter().map(openai_tool).collect());
        body["tool_choice"] = json!(if req.allow_tools { "auto" } else { "none" });
    }
    if let Some(extra) = extra {
        super::thinking::merge_extra_request(&mut body, extra, false);
    }
    body
}

pub fn openai_turn(body: &Value) -> Result<ToolTurn, LLMError> {
    if let Some(e) = body.get("error").filter(|e| !e.is_null()) {
        let m = e.get("message").and_then(Value::as_str).or_else(|| e.as_str()).unwrap_or("Unknown provider error");
        return Err(LLMError::ProviderError(m.to_string()));
    }
    let message = body
        .get("choices")
        .and_then(|c| c.get(0))
        .and_then(|c| c.get("message"))
        .ok_or_else(|| invalid("no message in the answer"))?;
    let text = message.get("content").and_then(Value::as_str).unwrap_or("").to_string();
    let calls = message
        .get("tool_calls")
        .and_then(Value::as_array)
        .map(|arr| {
            arr.iter()
                .enumerate()
                .map(|(i, c)| ToolCall {
                    id: c.get("id").and_then(Value::as_str).filter(|s| !s.is_empty()).map(str::to_string).unwrap_or_else(|| format!("call_{i}")),
                    name: c["function"]["name"].as_str().unwrap_or_default().to_string(),
                    arguments: arguments_of(c["function"].get("arguments")),
                })
                .collect()
        })
        .unwrap_or_default();
    let u = &body["usage"];
    let n = |k: &str| u.get(k).and_then(Value::as_u64).unwrap_or(0);
    let (input, output) = (n("prompt_tokens"), n("completion_tokens"));
    Ok(ToolTurn { text, calls, stats: CompletionStats { prompt_tokens: input, completion_tokens: output, total_tokens: input + output, ..Default::default() } })
}

// ── Ollama ───────────────────────────────────────────────────────────────────

/// The `/api/chat` body (not streamed).
pub fn ollama_request(req: &ToolRequest, extra: Option<&Map<String, Value>>) -> Value {
    let mut messages: Vec<Value> = Vec::new();
    if !req.system.is_empty() {
        messages.push(json!({ "role": "system", "content": req.system }));
    }
    for m in &req.messages {
        match m {
            ToolMsg::Text { role, content } => messages.push(json!({ "role": role, "content": content })),
            ToolMsg::Assistant { text, calls } => {
                let tool_calls: Vec<Value> = calls
                    .iter()
                    .map(|c| json!({ "function": { "name": c.name, "arguments": if c.arguments.is_object() { c.arguments.clone() } else { json!({}) } } }))
                    .collect();
                messages.push(json!({ "role": "assistant", "content": text, "tool_calls": tool_calls }));
            }
            ToolMsg::Result { name, content, .. } => messages.push(json!({ "role": "tool", "tool_name": name, "content": content })),
        }
    }
    let mut body = json!({ "model": req.model, "messages": messages, "stream": false, "keep_alive": "30m" });
    let mut options = Map::new();
    if let Some(t) = req.temperature {
        options.insert("temperature".into(), json!(t));
    }
    options.insert("num_predict".into(), json!(req.max_tokens));
    if let Some(c) = req.num_ctx {
        options.insert("num_ctx".into(), json!(c));
    }
    body["options"] = Value::Object(options);
    // Ollama has no tool_choice: the last round simply declares no tools.
    if !req.tools.is_empty() && req.allow_tools {
        body["tools"] = Value::Array(req.tools.iter().map(openai_tool).collect());
    }
    if let Some(extra) = extra {
        super::thinking::merge_extra_request(&mut body, extra, true);
    }
    body
}

pub fn ollama_turn(body: &Value) -> Result<ToolTurn, LLMError> {
    if let Some(e) = body.get("error").and_then(Value::as_str) {
        return Err(if e.to_lowercase().contains("tool") { LLMError::ProviderError(TOOLS_UNSUPPORTED.to_string()) } else { LLMError::ProviderError(e.to_string()) });
    }
    let message = body.get("message").ok_or_else(|| invalid("no message in the answer"))?;
    let text = message.get("content").and_then(Value::as_str).unwrap_or("").to_string();
    let calls = message
        .get("tool_calls")
        .and_then(Value::as_array)
        .map(|arr| {
            arr.iter()
                .enumerate()
                .map(|(i, c)| ToolCall {
                    id: c.get("id").and_then(Value::as_str).filter(|s| !s.is_empty()).map(str::to_string).unwrap_or_else(|| format!("call_{i}")),
                    name: c["function"]["name"].as_str().unwrap_or_default().to_string(),
                    arguments: arguments_of(c["function"].get("arguments")),
                })
                .collect()
        })
        .unwrap_or_default();
    let n = |k: &str| body.get(k).and_then(Value::as_u64).unwrap_or(0);
    let (input, output) = (n("prompt_eval_count"), n("eval_count"));
    Ok(ToolTurn { text, calls, stats: CompletionStats { prompt_tokens: input, completion_tokens: output, total_tokens: input + output, ..Default::default() } })
}

// ── sending ──────────────────────────────────────────────────────────────────

/// How long one non-streaming round may take (a local model on a CPU is slow).
pub const ROUND_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(300);

/// Send `request` as JSON, giving up the moment the request is cancelled.
/// Returns the status and body text.
pub async fn send_json(request: reqwest::RequestBuilder, body: &Value, cancel: &GenerationParams) -> Result<(u16, String), LLMError> {
    let pending = request.timeout(ROUND_TIMEOUT).header("Content-Type", "application/json").json(body).send();
    let response = super::provider::cancellable(cancel, pending).await?.map_err(|e| {
        if super::provider::is_cancelled(cancel) {
            LLMError::Cancelled
        } else {
            LLMError::HttpError(e)
        }
    })?;
    let status = response.status().as_u16();
    let text = super::provider::cancellable(cancel, response.text()).await?.map_err(LLMError::HttpError)?;
    Ok((status, text))
}

/// Parse a successful body or turn a failed one into its error.
pub fn finish(provider: &str, status: u16, text: &str, parse: fn(&Value) -> Result<ToolTurn, LLMError>) -> Result<ToolTurn, LLMError> {
    if !(200..300).contains(&status) {
        return Err(failure(provider, status, text));
    }
    let body: Value = serde_json::from_str(text).map_err(LLMError::JsonError)?;
    parse(&body)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn spec() -> ToolSpec {
        ToolSpec {
            name: "search".into(),
            description: "Search the meetings.".into(),
            parameters: json!({ "type": "object", "properties": { "query": { "type": "string" } }, "required": ["query"] }),
        }
    }

    fn request() -> ToolRequest {
        ToolRequest {
            model: "m".into(),
            system: "Be brief.".into(),
            messages: vec![
                ToolMsg::Text { role: "user".into(), content: "What was decided?".into() },
                ToolMsg::Assistant {
                    text: "Let me look.".into(),
                    calls: vec![
                        ToolCall { id: "c1".into(), name: "search".into(), arguments: json!({ "query": "budget" }) },
                        ToolCall { id: "c2".into(), name: "list_meetings".into(), arguments: json!({}) },
                    ],
                },
                ToolMsg::Result { call_id: "c1".into(), name: "search".into(), content: "found it".into(), is_error: false },
                ToolMsg::Result { call_id: "c2".into(), name: "list_meetings".into(), content: "nope".into(), is_error: true },
                ToolMsg::Text { role: "user".into(), content: "Answer now.".into() },
            ],
            tools: vec![spec()],
            allow_tools: true,
            max_tokens: 500,
            temperature: None,
            num_ctx: Some(8192),
            cache_system: true,
            cancel: None,
        }
    }

    // ── fixtures: what each provider really answers ──

    const ANTHROPIC_CALL: &str = r#"{"id":"msg_01","type":"message","role":"assistant","model":"claude-sonnet-5-5",
        "content":[{"type":"thinking","thinking":"hm","signature":"x"},{"type":"text","text":"I will search."},
        {"type":"tool_use","id":"toolu_01A","name":"search","input":{"query":"budget funding"}}],
        "stop_reason":"tool_use","usage":{"input_tokens":1200,"output_tokens":55,"cache_read_input_tokens":900,"cache_creation_input_tokens":0}}"#;
    const OPENAI_CALL: &str = r#"{"id":"chatcmpl-1","object":"chat.completion","choices":[{"index":0,"finish_reason":"tool_calls",
        "message":{"role":"assistant","content":null,"tool_calls":[
          {"id":"call_9","type":"function","function":{"name":"read_transcript","arguments":"{\"meeting_id\":\"m1\",\"from_ms\":5000}"}},
          {"id":"","type":"function","function":{"name":"search","arguments":"{\"query\":\"x\"}"}}]}}],
        "usage":{"prompt_tokens":800,"completion_tokens":40,"total_tokens":840}}"#;
    const OPENAI_TEXT: &str = r#"{"choices":[{"message":{"role":"assistant","content":"The budget is 5000 [S1]."},"finish_reason":"stop"}],"usage":{"prompt_tokens":10,"completion_tokens":7}}"#;
    const OLLAMA_CALL: &str = r#"{"model":"qwen3","created_at":"2026-01-01T00:00:00Z","message":{"role":"assistant","content":"",
        "tool_calls":[{"function":{"name":"get_summary","arguments":{"meeting_id":"m2"}}}]},"done":true,"prompt_eval_count":321,"eval_count":12}"#;
    const OLLAMA_TEXT: &str = r#"{"message":{"role":"assistant","content":"It is October."},"done":true,"prompt_eval_count":50,"eval_count":6}"#;

    #[test]
    fn anthropic_body_has_tool_blocks_results_merged_into_one_user_message_and_the_cache_mark() {
        let b = anthropic_request(&request());
        assert_eq!(b["model"], "m");
        assert_eq!(b["max_tokens"], 500);
        assert!(b.get("stream").is_none(), "tool rounds are not streamed");
        assert_eq!(b["system"][0]["cache_control"]["type"], "ephemeral");
        assert_eq!(b["tools"][0]["name"], "search");
        assert_eq!(b["tools"][0]["input_schema"]["type"], "object");
        assert!(b.get("tool_choice").is_none());
        let m = b["messages"].as_array().unwrap();
        let roles: Vec<&str> = m.iter().map(|x| x["role"].as_str().unwrap()).collect();
        assert_eq!(roles, vec!["user", "assistant", "user"], "two results and the following text are one user message");
        assert_eq!(m[0]["content"], "What was decided?");
        assert_eq!(m[1]["content"][0]["type"], "text");
        assert_eq!(m[1]["content"][1]["type"], "tool_use");
        assert_eq!(m[1]["content"][1]["input"]["query"], "budget");
        let last = m[2]["content"].as_array().unwrap();
        assert_eq!(last.iter().map(|b| b["type"].as_str().unwrap()).collect::<Vec<_>>(), vec!["tool_result", "tool_result", "text"]);
        assert_eq!(last[0]["tool_use_id"], "c1");
        assert!(last[0].get("is_error").is_none());
        assert_eq!(last[1]["is_error"], true);
    }

    #[test]
    fn anthropic_last_round_forbids_tools_but_keeps_them_declared() {
        let mut r = request();
        r.allow_tools = false;
        r.cache_system = false;
        let b = anthropic_request(&r);
        assert_eq!(b["tool_choice"]["type"], "none");
        assert!(b["tools"].is_array());
        assert_eq!(b["system"], "Be brief.");
    }

    #[test]
    fn anthropic_answer_gives_text_calls_usage_and_ignores_thinking() {
        let t = anthropic_turn(&serde_json::from_str(ANTHROPIC_CALL).unwrap()).unwrap();
        assert_eq!(t.text, "I will search.");
        assert_eq!(t.calls, vec![ToolCall { id: "toolu_01A".into(), name: "search".into(), arguments: json!({ "query": "budget funding" }) }]);
        assert_eq!((t.stats.prompt_tokens, t.stats.completion_tokens, t.stats.cache_read_tokens), (1200, 55, 900));
        let err = anthropic_turn(&json!({ "type": "error", "error": { "type": "overloaded_error", "message": "Overloaded" } })).unwrap_err();
        assert!(err.to_string().contains("Overloaded"));
        assert!(anthropic_turn(&json!({ "nothing": 1 })).is_err());
    }

    #[test]
    fn openai_body_uses_tool_calls_tool_messages_and_tool_choice() {
        let b = openai_request(&request(), None);
        assert_eq!(b["stream"], false);
        assert_eq!(b["tool_choice"], "auto");
        assert_eq!(b["tools"][0]["type"], "function");
        assert_eq!(b["tools"][0]["function"]["name"], "search");
        let m = b["messages"].as_array().unwrap();
        let roles: Vec<&str> = m.iter().map(|x| x["role"].as_str().unwrap()).collect();
        assert_eq!(roles, vec!["system", "user", "assistant", "tool", "tool", "user"]);
        assert_eq!(m[2]["tool_calls"][0]["id"], "c1");
        assert_eq!(m[2]["tool_calls"][0]["function"]["arguments"], "{\"query\":\"budget\"}", "arguments travel as a JSON string");
        assert_eq!(m[3]["tool_call_id"], "c1");
        let mut r = request();
        r.allow_tools = false;
        assert_eq!(openai_request(&r, None)["tool_choice"], "none");
        // the user's own JSON merges last, but never over the protected keys
        let extra: Map<String, Value> = serde_json::from_str(r#"{"top_p":0.5,"stream":true,"model":"evil"}"#).unwrap();
        let b = openai_request(&request(), Some(&extra));
        assert_eq!((b["top_p"].clone(), b["stream"].clone(), b["model"].clone()), (json!(0.5), json!(false), json!("m")));
    }

    #[test]
    fn openai_answer_parses_calls_with_string_arguments_and_makes_up_missing_ids() {
        let t = openai_turn(&serde_json::from_str(OPENAI_CALL).unwrap()).unwrap();
        assert_eq!(t.text, "");
        assert_eq!(t.calls.len(), 2);
        assert_eq!(t.calls[0], ToolCall { id: "call_9".into(), name: "read_transcript".into(), arguments: json!({ "meeting_id": "m1", "from_ms": 5000 }) });
        assert_eq!(t.calls[1].id, "call_1", "an empty id is replaced");
        assert_eq!((t.stats.prompt_tokens, t.stats.completion_tokens), (800, 40));
        let plain = openai_turn(&serde_json::from_str(OPENAI_TEXT).unwrap()).unwrap();
        assert_eq!((plain.text.as_str(), plain.calls.len(), plain.stats.prompt_tokens), ("The budget is 5000 [S1].", 0, 10));
        let bad = openai_turn(&json!({ "choices": [{ "message": { "tool_calls": [{ "id": "a", "function": { "name": "search", "arguments": "{not json" } }] } }] })).unwrap();
        assert_eq!(bad.calls[0].arguments, Value::Null, "unreadable arguments are not guessed");
        assert!(openai_turn(&json!({ "error": { "message": "bad key" } })).unwrap_err().to_string().contains("bad key"));
    }

    #[test]
    fn ollama_body_has_object_arguments_tool_name_and_options() {
        let b = ollama_request(&request(), None);
        assert_eq!(b["stream"], false);
        assert_eq!(b["options"]["num_ctx"], 8192);
        assert_eq!(b["options"]["num_predict"], 500);
        assert_eq!(b["tools"][0]["function"]["name"], "search");
        let m = b["messages"].as_array().unwrap();
        assert_eq!(m[2]["tool_calls"][0]["function"]["arguments"]["query"], "budget", "Ollama takes the arguments as an object");
        assert_eq!(m[3]["role"], "tool");
        assert_eq!(m[3]["tool_name"], "search");
        let mut r = request();
        r.allow_tools = false;
        assert!(ollama_request(&r, None).get("tools").is_none(), "no tool_choice: the last round declares none");
        // the user's num_ctx in the extra JSON wins, key by key
        let extra: Map<String, Value> = serde_json::from_str(r#"{"options":{"num_ctx":4096}}"#).unwrap();
        let b = ollama_request(&request(), Some(&extra));
        assert_eq!((b["options"]["num_ctx"].clone(), b["options"]["num_predict"].clone()), (json!(4096), json!(500)));
    }

    #[test]
    fn ollama_answer_parses_object_arguments_counts_and_a_missing_tool_support_error() {
        let t = ollama_turn(&serde_json::from_str(OLLAMA_CALL).unwrap()).unwrap();
        assert_eq!(t.calls, vec![ToolCall { id: "call_0".into(), name: "get_summary".into(), arguments: json!({ "meeting_id": "m2" }) }]);
        assert_eq!((t.stats.prompt_tokens, t.stats.completion_tokens), (321, 12));
        let text = ollama_turn(&serde_json::from_str(OLLAMA_TEXT).unwrap()).unwrap();
        assert_eq!((text.text.as_str(), text.calls.len()), ("It is October.", 0));
        let e = ollama_turn(&json!({ "error": "registry.ollama.ai/library/gemma does not support tools" })).unwrap_err();
        assert!(is_unsupported(&e));
    }

    #[test]
    fn a_refusal_about_tools_is_recognised_and_other_failures_are_not() {
        assert!(refuses_tools(400, r#"{"error":"registry.ollama.ai/library/phi3 does not support tools"}"#));
        assert!(refuses_tools(404, "No endpoints found that support tool use."));
        assert!(refuses_tools(400, r#"{"error":{"message":"this model does not support function calling"}}"#));
        assert!(!refuses_tools(500, "tool"), "only client-side refusals count");
        assert!(!refuses_tools(400, "invalid api key"));
        assert!(!refuses_tools(401, "tools"));
        assert!(is_unsupported(&failure("Ollama", 400, "does not support tools")));
        assert!(matches!(failure("OpenAI", 401, "no"), LLMError::AuthError(_)));
        let other = failure("OpenAI", 429, "slow down");
        assert!(!is_unsupported(&other) && other.to_string().contains("429"));
    }

    #[test]
    fn finish_turns_a_failed_status_into_an_error_and_a_good_body_into_a_turn() {
        assert!(finish("OpenAI", 200, OPENAI_TEXT, openai_turn).is_ok());
        assert!(is_unsupported(&finish("Ollama", 400, "does not support tools", ollama_turn).unwrap_err()));
        assert!(matches!(finish("OpenAI", 200, "not json", openai_turn), Err(LLMError::JsonError(_))));
    }
}
