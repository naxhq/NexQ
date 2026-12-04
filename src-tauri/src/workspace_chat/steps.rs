//! The steps of an answer (see [`ChatStep`]): what a subscription agent did on
//! its own (a search, a transcript it opened, a tool it called), read from the
//! tool uses its stream shows, and the small helpers the chat's own loop uses.

use super::types::ChatStep;
use crate::llm::cli_agent::protocol::ToolUse;

/// Longest target shown (a search, a title, a file name).
pub const TARGET_CHARS: usize = 80;

/// `s` on one line, at most [`TARGET_CHARS`] characters.
pub fn short(s: &str) -> String {
    let flat: String = s.split_whitespace().collect::<Vec<_>>().join(" ");
    if flat.chars().count() <= TARGET_CHARS {
        flat
    } else {
        format!("{}…", flat.chars().take(TARGET_CHARS - 1).collect::<String>())
    }
}

/// Last path component, for `\` and `/` alike.
pub fn file_name(path: &str) -> &str {
    path.rsplit(['\\', '/']).find(|p| !p.is_empty()).unwrap_or(path)
}

pub fn step(id: &str, kind: &str, target: &str, status: &str) -> ChatStep {
    ChatStep { id: id.to_string(), kind: kind.to_string(), target: short(target), count: None, tokens: 0, status: status.to_string() }
}

/// One tool use of a CLI agent as a (running) step. Never carries a path or the
/// call's arguments beyond the one short line (the words searched, a file name).
/// `server_labels` maps an MCP server key to the name the user gave it.
pub fn step_of_tool_use(t: &ToolUse, server_labels: &[(String, String)], fallback_id: &str) -> ChatStep {
    let text = |field: &str| t.input.get(field).and_then(|v| v.as_str()).unwrap_or("");
    let id = if t.id.is_empty() { fallback_id } else { t.id.as_str() };
    let (kind, target) = match t.name.as_str() {
        "Grep" => ("search", text("pattern").to_string()),
        "Glob" => ("search", text("pattern").to_string()),
        "Read" => ("file", file_name(text("file_path")).to_string()),
        other => match other.strip_prefix("mcp__").and_then(|r| r.split_once("__")) {
            // NexQ's own read-only notes server (Antigravity and Codex read folders through it)
            Some((key, tool)) if key == crate::notes_mcp::SERVER_KEY => match tool {
                "search_notes" => ("search", text("query").to_string()),
                "read_note" => ("file", file_name(text("path")).to_string()),
                _ => ("list", text("folder").to_string()),
            },
            Some((key, tool)) => {
                let label = server_labels.iter().find(|(k, _)| k == key).map(|(_, l)| l.as_str()).unwrap_or(key);
                ("tool", format!("{label}: {tool}"))
            }
            None => ("tool", other.to_string()),
        },
    };
    step(id, kind, &target, "running")
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn use_of(name: &str, input: serde_json::Value) -> ToolUse {
        ToolUse { id: "t1".into(), name: name.into(), input }
    }

    #[test]
    fn a_cli_agents_tool_uses_become_short_steps() {
        let labels = vec![("mira".to_string(), "Mira".to_string())];
        let g = step_of_tool_use(&use_of("Grep", json!({ "pattern": "budget|funding" })), &labels, "x");
        assert_eq!((g.id.as_str(), g.kind.as_str(), g.target.as_str(), g.status.as_str()), ("t1", "search", "budget|funding", "running"));
        let r = step_of_tool_use(&use_of("Read", json!({ "file_path": "C:\\Users\\me\\AppData\\chat-transcripts\\1-abc\\meeting-003.md" })), &labels, "x");
        assert_eq!((r.kind.as_str(), r.target.as_str()), ("file", "meeting-003.md"), "a file name, never its folder");
        let m = step_of_tool_use(&use_of("mcp__mira__calendar", json!({})), &labels, "x");
        assert_eq!((m.kind.as_str(), m.target.as_str()), ("tool", "Mira: calendar"));
        let notes = step_of_tool_use(&use_of("mcp__nexq_notes__search_notes", json!({ "query": "kestrel" })), &[], "x");
        assert_eq!((notes.kind.as_str(), notes.target.as_str()), ("search", "kestrel"));
        let note = step_of_tool_use(&use_of("mcp__nexq_notes__read_note", json!({ "path": "Vault/falcon.md" })), &[], "x");
        assert_eq!((note.kind.as_str(), note.target.as_str()), ("file", "falcon.md"));
        let other = step_of_tool_use(&use_of("WebFetch", json!({})), &[], "x");
        assert_eq!((other.kind.as_str(), other.target.as_str()), ("tool", "WebFetch"));
    }

    #[test]
    fn a_tool_use_without_an_id_gets_the_fallback_and_long_targets_are_cut() {
        let t = ToolUse { id: String::new(), name: "Grep".into(), input: json!({ "pattern": "x".repeat(300) }) };
        let s = step_of_tool_use(&t, &[], "tool-7");
        assert_eq!(s.id, "tool-7");
        assert!(s.target.chars().count() <= TARGET_CHARS && s.target.ends_with('…'));
        assert_eq!(short("a\n  b\tc"), "a b c");
    }
}
