// Sub-PRD 5: SSE parser + NDJSON parser utilities

use serde_json::Value;

/// Longest part of a server's error quoted in an error message.
pub const ERROR_DETAIL_MAX_CHARS: usize = 300;

/// The reason, when a stream event reports a failure: some servers accept the
/// request with a 200 and send `{"error": "..."}` or
/// `{"error": {"message": "..."}}` in place of the answer. An empty `error`
/// (`null`, `""`, `{}`), which some servers put in every event, is none.
pub fn stream_error(data: &Value) -> Option<String> {
    let error = data.get("error")?;
    let reason = match error {
        Value::Null | Value::Bool(false) => return None,
        Value::String(text) => text.clone(),
        Value::Object(fields) if fields.is_empty() => return None,
        _ => match error.get("message").and_then(|m| m.as_str()) {
            Some(message) if !message.trim().is_empty() => message.to_string(),
            _ => error.to_string(),
        },
    };
    let reason = reason.trim();
    (!reason.is_empty()).then(|| reason.chars().take(ERROR_DETAIL_MAX_CHARS).collect())
}

/// Parses Server-Sent Events (SSE) format.
/// SSE lines look like: "data: {json...}" or "data: [DONE]"
pub struct SSEParser;

impl SSEParser {
    /// Parse a raw SSE chunk into individual data lines.
    /// Returns a list of parsed JSON values. Returns None for "[DONE]" signals.
    pub fn parse_chunk(chunk: &str) -> Vec<Option<Value>> {
        let mut results = Vec::new();

        for line in chunk.lines() {
            let line = line.trim();
            if line.is_empty() || line.starts_with(':') {
                // Empty line (event boundary) or comment
                continue;
            }

            if let Some(data) = line.strip_prefix("data:") {
                let data = data.trim();
                if data == "[DONE]" {
                    results.push(None);
                    continue;
                }
                if data.is_empty() {
                    continue;
                }
                match serde_json::from_str::<Value>(data) {
                    Ok(val) => results.push(Some(val)),
                    Err(_) => {
                        // Not valid JSON yet, might be a partial line - skip
                    }
                }
            }
        }

        results
    }

    /// Extract token text from an OpenAI-compatible SSE data object.
    /// Path: choices[0].delta.content
    pub fn extract_openai_token(data: &Value) -> Option<String> {
        data.get("choices")
            .and_then(|c| c.get(0))
            .and_then(|choice| choice.get("delta"))
            .and_then(|delta| delta.get("content"))
            .and_then(|content| content.as_str())
            .map(|s| s.to_string())
    }

    /// The answer text in one line of an OpenAI-compatible stream, or the
    /// reason when the line reports a failure.
    pub fn openai_text(line: &str) -> Result<Vec<String>, String> {
        let mut tokens = Vec::new();
        for data in Self::parse_chunk(line).into_iter().flatten() {
            if let Some(reason) = stream_error(&data) {
                return Err(reason);
            }
            tokens.extend(Self::extract_openai_token(&data).filter(|t| !t.is_empty()));
        }
        Ok(tokens)
    }

    /// Extract token text from an Anthropic SSE content_block_delta event.
    /// Path: delta.text
    pub fn extract_anthropic_token(data: &Value) -> Option<String> {
        data.get("delta")
            .and_then(|delta| delta.get("text"))
            .and_then(|text| text.as_str())
            .map(|s| s.to_string())
    }

    /// Extract web search grounding sources from a Gemini SSE data object, if present.
    /// Path: candidates[0].groundingMetadata.groundingChunks[].web.{uri,title}
    pub fn extract_gemini_grounding(data: &Value) -> Vec<(String, String)> {
        data.get("candidates")
            .and_then(|c| c.get(0))
            .and_then(|candidate| candidate.get("groundingMetadata"))
            .and_then(|gm| gm.get("groundingChunks"))
            .and_then(|chunks| chunks.as_array())
            .map(|chunks| {
                chunks
                    .iter()
                    .filter_map(|chunk| {
                        let web = chunk.get("web")?;
                        let uri = web.get("uri")?.as_str()?.to_string();
                        let title = web
                            .get("title")
                            .and_then(|t| t.as_str())
                            .unwrap_or(&uri)
                            .to_string();
                        Some((title, uri))
                    })
                    .collect()
            })
            .unwrap_or_default()
    }

    /// Extract token text from a Gemini SSE data object.
    /// Path: candidates[0].content.parts[0].text
    pub fn extract_gemini_token(data: &Value) -> Option<String> {
        data.get("candidates")
            .and_then(|c| c.get(0))
            .and_then(|candidate| candidate.get("content"))
            .and_then(|content| content.get("parts"))
            .and_then(|parts| parts.get(0))
            .and_then(|part| part.get("text"))
            .and_then(|text| text.as_str())
            .map(|s| s.to_string())
    }
}

/// Parses Newline-Delimited JSON (NDJSON) format.
/// Each line is a separate JSON object.
pub struct NDJSONParser;

impl NDJSONParser {
    /// Parse a raw NDJSON chunk into JSON values.
    /// Each non-empty line should be a valid JSON object.
    pub fn parse_chunk(chunk: &str) -> Vec<Value> {
        let mut results = Vec::new();

        for line in chunk.lines() {
            let line = line.trim();
            if line.is_empty() {
                continue;
            }
            match serde_json::from_str::<Value>(line) {
                Ok(val) => results.push(val),
                Err(_) => {
                    // Partial line or invalid JSON - skip
                }
            }
        }

        results
    }

    /// Extract token text from an Ollama NDJSON object.
    /// Path: message.content
    pub fn extract_ollama_token(data: &Value) -> Option<String> {
        data.get("message")
            .and_then(|msg| msg.get("content"))
            .and_then(|content| content.as_str())
            .map(|s| s.to_string())
    }

    /// Check if an Ollama NDJSON object indicates the stream is done.
    /// Field: done == true
    pub fn is_ollama_done(data: &Value) -> bool {
        data.get("done")
            .and_then(|d| d.as_bool())
            .unwrap_or(false)
    }
}

/// A line buffer for incremental SSE/NDJSON parsing from byte streams.
/// Accumulates bytes until complete lines are available.
pub struct LineBuffer {
    buffer: String,
}

impl Default for LineBuffer {
    fn default() -> Self {
        Self::new()
    }
}

impl LineBuffer {
    pub fn new() -> Self {
        Self {
            buffer: String::new(),
        }
    }

    /// Push new bytes into the buffer and extract complete lines.
    pub fn push(&mut self, data: &str) -> Vec<String> {
        self.buffer.push_str(data);
        let mut lines = Vec::new();

        while let Some(pos) = self.buffer.find('\n') {
            let line = self.buffer[..pos].to_string();
            self.buffer = self.buffer[pos + 1..].to_string();
            lines.push(line);
        }

        lines
    }

    /// Get any remaining data in the buffer (for final flush).
    pub fn flush(&mut self) -> Option<String> {
        if self.buffer.is_empty() {
            None
        } else {
            Some(std::mem::take(&mut self.buffer))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn an_error_event_gives_its_reason() {
        for (event, reason) in [
            (json!({ "error": "model runner stopped" }), "model runner stopped"),
            (json!({ "error": { "message": " no images ", "code": 400 } }), "no images"),
            // Gemini, and Anthropic's `error` event.
            (json!({ "error": { "code": 503, "message": "The model is overloaded.", "status": "UNAVAILABLE" } }), "The model is overloaded."),
            (json!({ "type": "error", "error": { "type": "overloaded_error", "message": "Overloaded" } }), "Overloaded"),
            // No message: the error as it came.
            (json!({ "error": { "code": 500 } }), r#"{"code":500}"#),
            (json!({ "error": true }), "true"),
        ] {
            assert_eq!(stream_error(&event).as_deref(), Some(reason), "{event}");
        }
        let long = stream_error(&json!({ "error": "é".repeat(1000) })).unwrap();
        assert_eq!(long.chars().count(), ERROR_DETAIL_MAX_CHARS);
    }

    #[test]
    fn an_empty_error_field_is_no_error() {
        for error in [json!(null), json!(false), json!(""), json!("  "), json!({})] {
            assert_eq!(stream_error(&json!({ "error": error, "choices": [] })), None, "{error}");
        }
        assert_eq!(stream_error(&json!({ "choices": [] })), None);
    }

    #[test]
    fn an_openai_line_gives_its_text_or_the_error() {
        let text = r#"data: {"choices":[{"delta":{"content":"Hi"}}],"error":null}"#;
        assert_eq!(SSEParser::openai_text(text), Ok(vec!["Hi".to_string()]));
        // OpenRouter puts the error next to an empty last piece of text.
        let failed = r#"data: {"error":{"code":502,"message":"Provider disconnected"},"choices":[{"delta":{"content":""},"finish_reason":"error"}]}"#;
        assert_eq!(SSEParser::openai_text(failed), Err("Provider disconnected".to_string()));
        for quiet in ["data: [DONE]", ": keep-alive", "", r#"data: {"choices":[{"delta":{"role":"assistant"}}]}"#, r#"data: {"choices":[{"delta":{"content":""}}]}"#] {
            assert_eq!(SSEParser::openai_text(quiet), Ok(vec![]), "{quiet}");
        }
    }
}
