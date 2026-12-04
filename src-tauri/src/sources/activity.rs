//! What the user sees while an answer uses sources: short activity lines and
//! the chips shown at the end. Mirrors `SourceActivity` in `src/lib/types.ts`.

use crate::llm::cli_agent::protocol::ToolUse;
use crate::user_error::UserError;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SourceKind {
    Notes,
    Tool,
    /// A message about the sources themselves (e.g. they could not be loaded).
    Notice,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SourceChip {
    pub kind: SourceKind,
    pub label: String,
    /// The full path of a note, so the chip can open it.
    pub path: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SourceActivity {
    pub kind: SourceKind,
    pub label: String,
    pub chip: Option<SourceChip>,
    /// Only the chip is new (the call it belongs to ended well): no activity
    /// line of its own.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub chip_only: bool,
    /// The code of this line's text in `backend.json` and its values, so the window shows `label` (the
    /// English text) in the user's language. `None` for a line made only of names (a server and its tool).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub code: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub params: Option<Map<String, Value>>,
}

impl SourceActivity {
    /// The chip a successful call leaves behind, as an activity of its own.
    pub fn chip_only(chip: SourceChip) -> Self {
        SourceActivity { kind: chip.kind, label: chip.label.clone(), chip: Some(chip), chip_only: true, code: None, params: None }
    }

    /// The text of this line as a message, to put inside another ("{{label}} was not run or failed").
    pub fn text(&self) -> UserError {
        match &self.code {
            Some(code) => UserError { code: code.clone(), params: self.params.clone().unwrap_or_default(), message: self.label.clone() },
            None => UserError::raw(self.label.clone()),
        }
    }

    /// A line made of names only (no text of NexQ's own to translate).
    pub fn plain(kind: SourceKind, label: String, chip: Option<SourceChip>) -> Self {
        SourceActivity { kind, label, chip, chip_only: false, code: None, params: None }
    }

    /// A line whose text is a message of `backend.json`.
    pub fn coded(kind: SourceKind, text: UserError, chip: Option<SourceChip>) -> Self {
        let params = (!text.params.is_empty()).then_some(text.params);
        SourceActivity { kind, label: text.message, chip, chip_only: false, code: Some(text.code).filter(|c| !c.is_empty()), params }
    }
}

/// A line about the sources themselves (no chip), from a message of `backend.json`.
pub fn notice(text: UserError) -> SourceActivity {
    SourceActivity::coded(SourceKind::Notice, text, None)
}

/// What a with-sources session came up without, as one message: servers that did not start (`failed_keys`,
/// named by `server_labels`) and sources left out at build time (`left_out`, each with its reason). `None`
/// when nothing is missing.
pub fn sources_degraded_notice(
    server_labels: &[(String, String)],
    failed_keys: &[String],
    left_out: &[UserError],
) -> Option<UserError> {
    let not_started = (!failed_keys.is_empty()).then(|| {
        let names: Vec<&str> = failed_keys
            .iter()
            .map(|k| {
                server_labels
                    .iter()
                    .find(|(key, _)| key == k)
                    .map(|(_, label)| label.as_str())
                    .unwrap_or(k.as_str())
            })
            .collect();
        match names.split_last() {
            Some((last, rest)) if !rest.is_empty() => {
                UserError::new("sources.notStartedMany").with("rest", rest.join(", ")).with("last", *last)
            }
            _ => UserError::new("sources.notStartedOne").with("name", names.join("")),
        }
    });
    let left = (!left_out.is_empty()).then(|| UserError::new("sources.leftOut").with_errors("list", left_out));
    match (not_started, left) {
        (Some(started), Some(left)) => Some(UserError::new("sources.degradedBoth").with_error("started", &started).with_error("leftOut", &left)),
        (Some(one), None) | (None, Some(one)) => Some(one),
        (None, None) => None,
    }
}

/// One tool use as an activity line, plus the chip it leaves behind.
/// `server_labels` maps an MCP server key to the name the user gave it.
pub fn describe_tool_use(t: &ToolUse, server_labels: &[(String, String)]) -> SourceActivity {
    let text = |field: &str| t.input.get(field).and_then(|v| v.as_str()).unwrap_or("");
    match t.name.as_str() {
        "Grep" => notes_line(UserError::new("sources.activitySearching").with("pattern", text("pattern"))),
        "Glob" => notes_line(UserError::new("sources.activityLooking").with("pattern", text("pattern"))),
        "Read" => {
            let path = text("file_path");
            if path.is_empty() {
                return notes_line(UserError::new("sources.activityReadingNote"));
            }
            let name = file_name(path);
            SourceActivity::coded(
                SourceKind::Notes,
                UserError::new("sources.activityReading").with("name", name),
                Some(SourceChip { kind: SourceKind::Notes, label: name.to_string(), path: Some(path.to_string()) }),
            )
        }
        other => match other.strip_prefix("mcp__").and_then(|r| r.split_once("__")) {
            Some((key, tool)) => {
                let label = server_labels
                    .iter()
                    .find(|(k, _)| k == key)
                    .map(|(_, l)| l.as_str())
                    .unwrap_or(key);
                // The user's name for the server and the tool's own name: nothing of ours to translate.
                let line = format!("{label}: {tool}");
                SourceActivity::plain(
                    SourceKind::Tool,
                    line.clone(),
                    Some(SourceChip { kind: SourceKind::Tool, label: line, path: None }),
                )
            }
            None => SourceActivity::coded(SourceKind::Tool, UserError::new("sources.activityUsing").with("name", other), None),
        },
    }
}

fn notes_line(text: UserError) -> SourceActivity {
    SourceActivity::coded(SourceKind::Notes, text, None)
}

/// Last path component, for `\` and `/` separators alike.
fn file_name(path: &str) -> &str {
    path.rsplit(['\\', '/']).find(|p| !p.is_empty()).unwrap_or(path)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn use_of(name: &str, input: serde_json::Value) -> ToolUse {
        ToolUse { id: String::new(), name: name.into(), input }
    }

    #[test]
    fn describe_tool_use_labels() {
        let labels = vec![("mira".to_string(), "Mira".to_string())];
        let d = describe_tool_use(&use_of("Grep", json!({"pattern": "budget review"})), &labels);
        assert_eq!(d.label, "Searching notes for 'budget review'");
        assert_eq!((d.kind, d.chip), (SourceKind::Notes, None));

        let g = describe_tool_use(&use_of("Glob", json!({"pattern": "**/Dana*.md"})), &labels);
        assert_eq!(g.label, "Looking for notes named '**/Dana*.md'");

        let r = describe_tool_use(&use_of("Read", json!({"file_path": "D:\\V\\People\\Dana.md"})), &labels);
        assert_eq!(r.label, "Reading Dana.md");
        let chip = r.chip.unwrap();
        assert_eq!(chip.kind, SourceKind::Notes);
        assert_eq!(chip.label, "Dana.md");
        assert_eq!(chip.path.as_deref(), Some("D:\\V\\People\\Dana.md"));

        let m = describe_tool_use(&use_of("mcp__mira__person_brief", json!({})), &labels);
        assert_eq!(m.label, "Mira: person_brief");
        assert_eq!(m.chip.unwrap(), SourceChip { kind: SourceKind::Tool, label: "Mira: person_brief".into(), path: None });

        let other = describe_tool_use(&use_of("WebFetch", json!({})), &labels);
        assert_eq!((other.label.as_str(), other.chip), ("Using WebFetch", None));
    }

    #[test]
    fn unknown_server_key_falls_back_to_the_key_and_forward_slashes_work() {
        let m = describe_tool_use(&use_of("mcp__other__x", json!({})), &[]);
        assert_eq!(m.label, "other: x");
        let r = describe_tool_use(&use_of("Read", json!({"file_path": "D:/V/a b.md"})), &[]);
        assert_eq!(r.label, "Reading a b.md");
        let none = describe_tool_use(&use_of("Read", json!({})), &[]);
        assert_eq!((none.label.as_str(), none.chip), ("Reading a note", None));
    }

    #[test]
    fn degraded_notice_names_failed_servers_and_left_out_sources() {
        let labels = vec![("mira".to_string(), "Mira".to_string()), ("wiki".to_string(), "Wiki".to_string())];
        let vault = || UserError::new("sources.folderNotFound").with("label", "Vault");
        let b = || UserError::raw("B: x");
        assert_eq!(sources_degraded_notice(&labels, &[], &[]), None);
        let one = sources_degraded_notice(&labels, &["mira".into()], &[]).unwrap();
        assert_eq!(one.message, "Mira didn't start, so its tools aren't available");
        assert_eq!(one.code, "sources.notStartedOne");
        let two = sources_degraded_notice(&labels, &["mira".into(), "wiki".into()], &[]).unwrap();
        assert_eq!(two.message, "Mira and Wiki didn't start, so their tools aren't available");
        assert_eq!(two.code, "sources.notStartedMany");
        let both = sources_degraded_notice(&labels, &["other".into()], &[vault(), b()]).unwrap();
        assert_eq!(both.message, "other didn't start, so its tools aren't available. Left out: Vault: folder not found; B: x");
        assert_eq!(both.code, "sources.degradedBoth");
        let left = sources_degraded_notice(&labels, &[], &[vault()]).unwrap();
        assert_eq!(left.message, "Left out: Vault: folder not found");
        assert_eq!(left.code, "sources.leftOut");
    }

    #[test]
    fn a_chip_only_activity_carries_the_chip_and_is_marked() {
        let chip = SourceChip { kind: SourceKind::Notes, label: "a.md".into(), path: Some("D:/a.md".into()) };
        let a = SourceActivity::chip_only(chip.clone());
        assert!(a.chip_only && a.chip == Some(chip));
        let v = serde_json::to_value(&a).unwrap();
        assert_eq!(v["chip_only"], true);
        // A normal line doesn't carry the flag.
        let line = describe_tool_use(&use_of("Grep", json!({"pattern": "x"})), &[]);
        assert!(serde_json::to_value(&line).unwrap().get("chip_only").is_none());
    }

    #[test]
    fn a_line_of_our_own_words_carries_its_code_and_a_line_of_names_does_not() {
        let search = serde_json::to_value(describe_tool_use(&use_of("Grep", json!({"pattern": "x"})), &[])).unwrap();
        assert_eq!(search["code"], "sources.activitySearching");
        assert_eq!(search["params"]["pattern"], "x");
        let tool = serde_json::to_value(describe_tool_use(&use_of("mcp__mira__tasks", json!({})), &[("mira".into(), "Mira".into())])).unwrap();
        assert!(tool.get("code").is_none() && tool.get("params").is_none(), "a server name and a tool name have nothing to translate");
    }

    #[test]
    fn serializes_in_snake_case() {
        let a = describe_tool_use(&use_of("Read", json!({"file_path": "a.md"})), &[]);
        let v = serde_json::to_value(&a).unwrap();
        assert_eq!(v["kind"], "notes");
        assert_eq!(v["chip"]["path"], "a.md");
    }
}
