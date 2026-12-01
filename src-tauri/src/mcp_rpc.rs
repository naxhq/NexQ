//! The JSON-RPC 2.0 / MCP plumbing both stdio servers share (`--notes-mcp` and
//! `--mcp`): one message per line, `initialize`, `ping`, `tools/list`,
//! `tools/call`, and the guards around a line that is too long or not JSON.
//! A server only says what its tools are and what each call returns.

use serde_json::{json, Value};
use std::io::{BufRead, Read, Write};

/// MCP revisions the servers speak, newest first.
const SUPPORTED_VERSIONS: [&str; 3] = ["2025-06-18", "2025-03-26", "2024-11-05"];
/// A line longer than this is not read.
const MAX_LINE_BYTES: usize = 4 * 1024 * 1024;

/// What a tool call came to.
#[derive(Debug, Clone, PartialEq)]
pub enum CallOutcome {
    /// The tool's answer.
    Text(String),
    /// The tool ran and failed; the model sees the text (`isError`).
    ToolError(String),
    /// The call is refused as a protocol error (a JSON-RPC error reply).
    Refused { code: i64, message: String },
}

/// One MCP server: its name, its tools and what a call does.
pub trait McpServer {
    /// `serverInfo.name`.
    fn server_name(&self) -> &str;
    /// The `tools/list` array.
    fn tool_list(&self) -> Value;
    /// `None`: no such tool.
    fn call_tool(&self, name: &str, args: &Value) -> Option<CallOutcome>;
}

pub fn error_reply(id: &Value, code: i64, message: &str) -> Value {
    json!({ "jsonrpc": "2.0", "id": id, "error": { "code": code, "message": message } })
}

pub fn ok_reply(id: &Value, result: Value) -> Value {
    json!({ "jsonrpc": "2.0", "id": id, "result": result })
}

pub fn tool_result(text: &str, is_error: bool) -> Value {
    json!({ "content": [{ "type": "text", "text": text }], "isError": is_error })
}

/// The `annotations` of a tool that only reads.
pub fn read_only_annotations() -> Value {
    json!({ "readOnlyHint": true, "destructiveHint": false, "idempotentHint": true, "openWorldHint": false })
}

/// The reply to one message, `None` for a notification.
pub fn handle(message: &Value, server: &dyn McpServer) -> Option<Value> {
    let Some(object) = message.as_object() else {
        return Some(error_reply(&Value::Null, -32600, "Invalid request"));
    };
    let method = object.get("method").and_then(Value::as_str);
    let id = object.get("id").filter(|id| !id.is_null());
    let (Some(method), Some(id)) = (method, id) else {
        // A notification (or a response to a request we never made): no reply.
        return if method.is_some() { None } else { Some(error_reply(&Value::Null, -32600, "Invalid request")) };
    };
    let params = object.get("params").cloned().unwrap_or(Value::Null);
    Some(match method {
        "initialize" => {
            let asked = params["protocolVersion"].as_str().unwrap_or_default();
            let version = SUPPORTED_VERSIONS.iter().find(|v| **v == asked).unwrap_or(&SUPPORTED_VERSIONS[0]);
            ok_reply(
                id,
                json!({
                    "protocolVersion": version,
                    "capabilities": { "tools": { "listChanged": false } },
                    "serverInfo": { "name": server.server_name(), "version": env!("CARGO_PKG_VERSION") },
                }),
            )
        }
        "ping" => ok_reply(id, json!({})),
        "tools/list" => ok_reply(id, json!({ "tools": server.tool_list() })),
        "tools/call" => {
            let name = params["name"].as_str().unwrap_or_default();
            let args = params.get("arguments").cloned().unwrap_or(Value::Null);
            match server.call_tool(name, &args) {
                Some(CallOutcome::Text(text)) => ok_reply(id, tool_result(&text, false)),
                Some(CallOutcome::ToolError(text)) => ok_reply(id, tool_result(&text, true)),
                Some(CallOutcome::Refused { code, message }) => error_reply(id, code, &message),
                None => error_reply(id, -32602, &format!("Unknown tool: {name}")),
            }
        }
        _ => error_reply(id, -32601, "Method not found"),
    })
}

/// Answer the messages on `input` to `output` until `input` ends.
pub fn serve(mut input: impl BufRead, mut output: impl Write, server: &dyn McpServer) -> std::io::Result<()> {
    let mut buf: Vec<u8> = Vec::new();
    loop {
        buf.clear();
        let read = Read::take(&mut input, MAX_LINE_BYTES as u64 + 1).read_until(b'\n', &mut buf)?;
        if read == 0 {
            return Ok(());
        }
        let too_long = buf.len() > MAX_LINE_BYTES && !buf.ends_with(b"\n");
        if too_long {
            // Skip the rest of the line.
            loop {
                buf.clear();
                let n = Read::take(&mut input, MAX_LINE_BYTES as u64).read_until(b'\n', &mut buf)?;
                if n == 0 || buf.ends_with(b"\n") {
                    break;
                }
            }
        }
        let text = String::from_utf8_lossy(&buf).trim().to_string();
        let reply = if too_long {
            Some(error_reply(&Value::Null, -32600, "Request too large"))
        } else if text.is_empty() {
            continue;
        } else {
            match serde_json::from_str::<Value>(&text) {
                Ok(message) => handle(&message, server),
                Err(_) => Some(error_reply(&Value::Null, -32700, "Parse error")),
            }
        };
        if let Some(reply) = reply {
            writeln!(output, "{reply}")?;
            output.flush()?;
        }
    }
}
