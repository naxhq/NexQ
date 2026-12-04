//! The tools NexQ's own answer loop offers a model that can call tools: look
//! further into the chat's meetings and library than the starting package did.
//!
//! Everything here is read-only and scoped to the chat. Every call re-reads the
//! chat's scope from the database, so a meeting kept out of AI (or taken out of
//! the chat) is unreachable the moment it changes, whatever the model asks for.
//! What a call returns is data: wrapped under the chat's marker token like every
//! other retrieved text, and each source it shows gets a `[S#]` label the answer
//! can cite. What a call read is reported back (`reads`) so the access guard can
//! watch it, and as context items so the context graphic counts it.

use std::collections::HashMap;

use rusqlite::Connection;
use serde_json::{json, Value};

use super::files::{mmss, transcript_lines};
use super::scope_adapter::{self, ChatScope, HomeMeeting};
use super::steps::short;
use super::store;
use super::types::ChatStep;
use crate::llm::tool_calls::{ToolCall, ToolSpec};
use crate::workspace_search::cjk::estimate_tokens;
use crate::workspace_search::context_plan::{clean_line, Citation, ContextItem};
use crate::workspace_search::search::search;
use crate::workspace_search::PassageKind;

/// Calls of one round that run; the rest are told to ask again.
pub const MAX_CALLS_PER_ROUND: usize = 4;
/// Most tokens one `read_transcript` or `read_file` call returns.
pub const READ_TOKENS: usize = 4_000;
/// Search hits returned.
pub const SEARCH_HITS: usize = 8;
/// Longest passage shown for a search hit (tokens).
pub const SNIPPET_TOKENS: usize = 220;
/// Meetings one `list_meetings` call lists.
pub const LIST_MAX: usize = 40;
/// Below this many tokens of room a call is refused: the answer is due.
pub const MIN_ROOM: usize = 200;
const WRAP: usize = 24;

/// The tools, as a model sees them.
pub fn specs() -> Vec<ToolSpec> {
    let obj = |props: Value, required: &[&str]| json!({ "type": "object", "properties": props, "required": required });
    vec![
        ToolSpec {
            name: "list_meetings".into(),
            description: "List this chat's meetings (id, date, length, title, a short summary), newest first. Use a filter to narrow by words in the title or by date such as 2026-03.".into(),
            parameters: obj(json!({ "filter": { "type": "string", "description": "Words of the title, or a date such as 2026-03. Optional." } }), &[]),
        },
        ToolSpec {
            name: "search".into(),
            description: "Search the meetings, documents and folders of this chat by meaning-bearing words. Returns the best passages with [S#] labels you can cite. Try synonyms, names and related words.".into(),
            parameters: obj(
                json!({
                    "query": { "type": "string", "description": "Words to look for." },
                    "kinds": { "type": "array", "items": { "type": "string", "enum": ["transcript", "document", "folder", "talking_point"] }, "description": "Limit to these kinds. Optional." }
                }),
                &["query"],
            ),
        },
        ToolSpec {
            name: "read_transcript".into(),
            description: "Read one meeting's transcript, whole or a time range in milliseconds. Long transcripts come in parts: use the from_ms it suggests to continue.".into(),
            parameters: obj(
                json!({
                    "meeting_id": { "type": "string", "description": "A meeting id from list_meetings or a search result." },
                    "from_ms": { "type": "integer", "description": "Start of the range. Optional." },
                    "to_ms": { "type": "integer", "description": "End of the range. Optional." }
                }),
                &["meeting_id"],
            ),
        },
        ToolSpec {
            name: "read_file".into(),
            description: "Read a library document, note or folder file by the ref a search result gave (for example r3). Long files come in parts.".into(),
            parameters: obj(
                json!({
                    "ref": { "type": "string", "description": "The ref of a search result." },
                    "part": { "type": "integer", "description": "Which part to read, from 1. Optional." }
                }),
                &["ref"],
            ),
        },
        ToolSpec {
            name: "get_summary".into(),
            description: "Get the summary of one meeting.".into(),
            parameters: obj(json!({ "meeting_id": { "type": "string", "description": "A meeting id." } }), &["meeting_id"]),
        },
    ]
}

/// What a call gives back.
#[derive(Debug, Clone)]
pub struct ToolOutput {
    /// What the model sees (data blocks, or a plain sentence for an error).
    pub content: String,
    pub is_error: bool,
    /// The step it makes (id and status are the loop's).
    pub step: ChatStep,
    /// `(kind, id)` of every source it showed the model.
    pub reads: Vec<(String, String)>,
    pub items: Vec<ContextItem>,
    pub citations: Vec<Citation>,
}

impl ToolOutput {
    /// A call refused because a limit was reached (room, calls in one step): it tells the model so,
    /// and shows as "limit reached" rather than as something that didn't work.
    pub fn limit(kind: &str, target: &str, message: &str) -> ToolOutput {
        let mut out = ToolOutput::error(kind, target, message);
        out.step.status = "limit".into();
        out
    }

    fn error(kind: &str, target: &str, message: &str) -> ToolOutput {
        ToolOutput {
            content: message.to_string(),
            is_error: true,
            step: ChatStep { id: String::new(), kind: kind.into(), target: short(target), count: None, tokens: 0, status: "failed".into() },
            reads: vec![],
            items: vec![],
            citations: vec![],
        }
    }
}

/// The state of one answer's tool use: the labels handed out, the refs issued
/// and how much room is left.
pub struct ToolBox {
    chat_id: String,
    nonce: String,
    /// `kind|ref|sub|start` to its label, for everything cited so far.
    known: HashMap<String, String>,
    next: usize,
    /// `r1` to `(kind, ref_id, sub_ref)`: what `read_file` may open.
    refs: HashMap<String, (String, String, Option<String>)>,
    /// Tokens the tools may still add.
    pub remaining: usize,
    /// Tokens the tools added so far.
    pub spent: usize,
}

fn key(kind: &str, ref_id: &str, sub: &Option<String>, start: Option<i64>) -> String {
    format!("{kind}|{ref_id}|{}|{}", sub.as_deref().unwrap_or(""), start.map(|s| s.to_string()).unwrap_or_default())
}

fn layer_of(kind: &str) -> &'static str {
    match kind {
        "transcript" | "meeting" => "meetings",
        "folder" => "folders",
        "talking_point" => "talking_points",
        _ => "documents",
    }
}

fn str_arg<'a>(args: &'a Value, name: &str) -> Option<&'a str> {
    args.get(name).and_then(Value::as_str).map(str::trim).filter(|s| !s.is_empty())
}

fn int_arg(args: &Value, name: &str) -> Option<i64> {
    args.get(name).and_then(|v| v.as_i64().or_else(|| v.as_f64().map(|f| f as i64)))
}

fn date_of(ms: Option<i64>) -> String {
    ms.and_then(chrono::DateTime::from_timestamp_millis).map(|d| d.format("%Y-%m-%d").to_string()).unwrap_or_default()
}

/// `text` cut to about `max` tokens on a line or word edge, with an ellipsis.
fn cut_tokens(text: &str, max: usize) -> String {
    if estimate_tokens(text) <= max {
        return text.trim().to_string();
    }
    let mut keep: Vec<char> = text.chars().take(max * 4).collect();
    loop {
        let s: String = keep.iter().collect();
        if estimate_tokens(&s) <= max || keep.len() <= 8 {
            return format!("{}…", s.trim_end());
        }
        let n = keep.len() * 9 / 10;
        keep.truncate(n);
    }
}

/// `line` in pieces that each estimate at most `budget` tokens, cut by the token estimate and not by a fixed number
/// of characters (a line of CJK text holds more tokens per character than a line of Latin text).
fn chunk_by_tokens(line: &str, budget: usize) -> Vec<String> {
    let budget = budget.max(1);
    let chars: Vec<char> = line.chars().collect();
    let mut out = Vec::new();
    let mut i = 0;
    while i < chars.len() {
        // Latin text holds up to 4 characters per token: start there and shrink until the estimate fits
        let mut n = (budget * 4).min(chars.len() - i).max(1);
        loop {
            let piece: String = chars[i..i + n].iter().collect();
            if n == 1 || estimate_tokens(&piece) <= budget {
                out.push(piece);
                i += n;
                break;
            }
            n = (n * 9 / 10).min(n - 1).max(1);
        }
    }
    out
}

/// `text` in parts of at most `max` tokens, on line edges where it can.
pub fn split_parts(text: &str, max: usize) -> Vec<String> {
    let mut parts: Vec<String> = Vec::new();
    let mut cur = String::new();
    let mut cur_tokens = 0usize;
    for line in text.split('\n') {
        let t = estimate_tokens(line) + 1;
        let pieces: Vec<String> = if t > max {
            // a single huge line: cut it by tokens (each piece, with its line break, fits in `max`)
            chunk_by_tokens(line, max.saturating_sub(1))
        } else {
            vec![line.to_string()]
        };
        for piece in pieces {
            let pt = estimate_tokens(&piece) + 1;
            if cur_tokens + pt > max && !cur.is_empty() {
                parts.push(std::mem::take(&mut cur));
                cur_tokens = 0;
            }
            cur.push_str(&piece);
            cur.push('\n');
            cur_tokens += pt;
        }
    }
    if !cur.trim().is_empty() {
        parts.push(cur);
    }
    parts
}

impl ToolBox {
    /// `known`: the citations the starting package already handed out (a source
    /// found again keeps its label). `room`: tokens the tools may add in all.
    pub fn new(chat_id: &str, nonce: &str, known: &[Citation], room: usize) -> ToolBox {
        let mut map = HashMap::new();
        let mut next = 1usize;
        for c in known {
            map.insert(key(&c.kind, &c.ref_id, &c.sub_ref, c.start_ms), c.label.clone());
            if let Some(n) = c.label.strip_prefix('S').and_then(|n| n.parse::<usize>().ok()) {
                next = next.max(n + 1);
            }
        }
        ToolBox { chat_id: chat_id.to_string(), nonce: nonce.to_string(), known: map, next, refs: HashMap::new(), remaining: room, spent: 0 }
    }

    /// Is there room for another call?
    pub fn has_room(&self) -> bool {
        self.remaining >= MIN_ROOM
    }

    fn label_for(&mut self, kind: &str, ref_id: &str, sub: &Option<String>, title: &str, start: Option<i64>, out: &mut Vec<Citation>) -> String {
        let k = key(kind, ref_id, sub, start);
        if let Some(l) = self.known.get(&k) {
            return l.clone();
        }
        let label = format!("S{}", self.next);
        self.next += 1;
        self.known.insert(k, label.clone());
        out.push(Citation { label: label.clone(), kind: kind.into(), ref_id: ref_id.into(), sub_ref: sub.clone(), title: title.into(), start_ms: start, end_ms: None });
        label
    }

    fn block(&self, label: &str, kind: &str, title: &str, when: &str, extra: &str, text: &str) -> String {
        let when = if when.is_empty() { String::new() } else { format!(" {when}") };
        crate::prompt_data::wrap_block(&self.nonce, label, &format!(" {kind} \"{}\"{when}{extra}", clean_line(title)), text.trim())
    }

    /// Room for a block of at most `want` tokens, or `None` when the answer is due.
    fn room_for(&self, want: usize) -> Option<usize> {
        let room = self.remaining.saturating_sub(WRAP);
        (room >= MIN_ROOM).then_some(want.min(room))
    }

    fn account(&mut self, content: &str) -> usize {
        let t = estimate_tokens(content);
        self.remaining = self.remaining.saturating_sub(t);
        self.spent += t;
        t
    }

    /// Run one call against the chat's scope as it is now.
    pub fn exec(&mut self, conn: &Connection, call: &ToolCall) -> ToolOutput {
        let args = &call.arguments;
        let (row, scope) = match store::require_chat(conn, &self.chat_id).and_then(|row| scope_adapter::chat_scope(conn, &row).map(|s| (row, s))) {
            Ok(t) => t,
            Err(_) => return ToolOutput::error("tool", &call.name, "This chat's sources could not be read right now."),
        };
        let _ = row;
        if !args.is_object() {
            return ToolOutput::error("tool", &call.name, "The arguments were not a JSON object. Call the tool again with the arguments it describes.");
        }
        match call.name.as_str() {
            "list_meetings" => self.list_meetings(conn, &scope, args),
            "search" => self.search(conn, &scope, args),
            "read_transcript" => self.read_transcript(conn, &scope, args),
            "read_file" => self.read_file(conn, &scope, args),
            "get_summary" => self.get_summary(conn, &scope, args),
            other => ToolOutput::error("tool", other, &format!("There is no tool named {other}. The tools are list_meetings, search, read_transcript, read_file and get_summary.")),
        }
    }

    fn out_of_room(&self, kind: &str, target: &str) -> ToolOutput {
        ToolOutput::limit(kind, target, "There is no room left in this answer for more reading. Answer now with what you have.")
    }

    // Every argument is a separate input; a parameter struct would only restate them.
    #[allow(clippy::too_many_arguments)]
    fn finish(&mut self, kind: &str, target: &str, count: Option<usize>, content: String, reads: Vec<(String, String)>, items: Vec<ContextItem>, citations: Vec<Citation>) -> ToolOutput {
        let tokens = self.account(&content);
        ToolOutput {
            content,
            is_error: false,
            step: ChatStep { id: String::new(), kind: kind.into(), target: short(target), count, tokens, status: "done".into() },
            reads,
            items,
            citations,
        }
    }

    // Every argument is a separate input; a parameter struct would only restate them.
    #[allow(clippy::too_many_arguments)]
    fn item(&self, kind: &str, ref_id: &str, sub: &Option<String>, title: &str, start: Option<i64>, tokens: usize, label: &str, text: &str) -> ContextItem {
        ContextItem {
            layer: layer_of(kind).into(),
            kind: kind.into(),
            ref_id: ref_id.into(),
            sub_ref: sub.clone(),
            title: title.into(),
            start_ms: start,
            tokens,
            relevance: Some(0.8),
            citation: Some(label.into()),
            why: None,
            text: text.chars().take(600).collect(),
        }
    }

    // ── list_meetings ──

    fn list_meetings(&mut self, conn: &Connection, scope: &ChatScope, args: &Value) -> ToolOutput {
        let filter = str_arg(args, "filter").map(str::to_lowercase);
        let Some(room) = self.room_for(1_500) else { return self.out_of_room("list", "") };
        let cards = cards_of(conn);
        let matching: Vec<&HomeMeeting> = scope
            .meetings
            .iter()
            .filter(|m| match &filter {
                Some(f) => m.title.to_lowercase().contains(f.as_str()) || date_of(m.started_ms).contains(f.as_str()),
                None => true,
            })
            .collect();
        let mut lines: Vec<String> = Vec::new();
        let mut reads: Vec<(String, String)> = Vec::new();
        for m in matching.iter().take(LIST_MAX) {
            let extract = cards.get(&m.id).map(|c| short_extract(c, 110)).unwrap_or_default();
            let mins = m.duration_s.map(|s| format!("{} min", (s + 30) / 60)).unwrap_or_default();
            lines.push(format!("id={} | {} | {} | {} | {}", m.id, date_of(m.started_ms), mins, clean_line(&m.title), extract));
            reads.push(("meeting".into(), m.id.clone()));
        }
        let mut text = lines.join("\n");
        if matching.len() > LIST_MAX {
            text.push_str(&format!("\n({} more match: narrow the filter.)", matching.len() - LIST_MAX));
        }
        if matching.is_empty() {
            text = "No meetings match.".into();
        }
        let text = cut_tokens(&text, room);
        let content = self.block("list", "meetings", "Meetings of this chat", "", "", &text);
        let target = filter.clone().unwrap_or_default();
        self.finish("list", &target, Some(matching.len()), content, reads, vec![], vec![])
    }

    // ── search ──

    fn search(&mut self, conn: &Connection, scope: &ChatScope, args: &Value) -> ToolOutput {
        let Some(query) = str_arg(args, "query") else {
            return ToolOutput::error("search", "", "The search needs a query: the words to look for.");
        };
        let kinds: Vec<PassageKind> = args
            .get("kinds")
            .and_then(Value::as_array)
            .map(|a| a.iter().filter_map(|k| k.as_str().and_then(PassageKind::parse)).collect())
            .unwrap_or_default();
        let Some(room) = self.room_for(SEARCH_HITS * (SNIPPET_TOKENS + WRAP)) else { return self.out_of_room("search", query) };
        let hits = match search(conn, &scope.search, query, &kinds, SEARCH_HITS) {
            Ok(h) => h,
            Err(_) => return ToolOutput::error("search", query, "The search could not run right now."),
        };
        if hits.is_empty() {
            return self.finish("search", query, Some(0), "No matches. Try other words: synonyms, names, related terms.".into(), vec![], vec![], vec![]);
        }
        let mut blocks: Vec<String> = Vec::new();
        let (mut reads, mut items, mut cites) = (Vec::new(), Vec::new(), Vec::new());
        let mut used = 0usize;
        let known_meetings: Vec<&str> = scope.meetings.iter().map(|m| m.id.as_str()).collect();
        for p in &hits {
            // never trust the search with a meeting outside the chat
            if p.kind == "transcript" && !known_meetings.contains(&p.ref_id.as_str()) {
                continue;
            }
            let snippet = cut_tokens(&p.text, SNIPPET_TOKENS);
            let t = estimate_tokens(&snippet) + WRAP;
            if used + t > room {
                break;
            }
            used += t;
            let label = self.label_for(&p.kind, &p.ref_id, &p.sub_ref, &p.title, p.start_ms, &mut cites);
            let when = match (p.kind.as_str(), p.start_ms) {
                ("transcript", Some(ms)) => {
                    let date = scope.meetings.iter().find(|m| m.id == p.ref_id).map(|m| date_of(m.started_ms)).unwrap_or_default();
                    format!("{date} {}", mmss(ms))
                }
                _ => String::new(),
            };
            let extra = if p.kind == "transcript" {
                format!(" id={}", p.ref_id)
            } else {
                let handle = self.handle_for(&p.kind, &p.ref_id, &p.sub_ref);
                format!(" ref={handle}")
            };
            blocks.push(self.block(&label, &p.kind, &p.title, when.trim(), &extra, &snippet));
            items.push(self.item(&p.kind, &p.ref_id, &p.sub_ref, &p.title, p.start_ms, t, &label, &snippet));
            reads.push((p.kind.clone(), p.ref_id.clone()));
        }
        let count = blocks.len();
        let content = blocks.join("\n\n");
        let mut out = self.finish("search", query, Some(count), content, reads, vec![], cites);
        // the tokens of the whole call, split over the items it made
        let per = if items.is_empty() { 0 } else { out.step.tokens / items.len() };
        for it in items.iter_mut() {
            it.tokens = per.max(1);
        }
        out.items = items;
        out
    }

    fn handle_for(&mut self, kind: &str, ref_id: &str, sub: &Option<String>) -> String {
        if let Some((h, _)) = self.refs.iter().find(|(_, v)| v.0 == kind && v.1 == ref_id && &v.2 == sub) {
            return h.clone();
        }
        let h = format!("r{}", self.refs.len() + 1);
        self.refs.insert(h.clone(), (kind.to_string(), ref_id.to_string(), sub.clone()));
        h
    }

    // ── read_transcript ──

    fn read_transcript(&mut self, conn: &Connection, scope: &ChatScope, args: &Value) -> ToolOutput {
        let Some(id) = str_arg(args, "meeting_id") else {
            return ToolOutput::error("transcript", "", "read_transcript needs a meeting_id.");
        };
        let Some(m) = scope.meetings.iter().find(|m| m.id == id) else {
            return ToolOutput::error("transcript", id, "That meeting is not part of this chat. Use list_meetings or search for the meetings you can read.");
        };
        let Some(room) = self.room_for(READ_TOKENS) else { return self.out_of_room("transcript", &m.title) };
        let lines = transcript_lines(conn, &m.id, m.started_ms);
        if lines.is_empty() {
            return ToolOutput::error("transcript", &m.title, "This meeting has no transcript.");
        }
        let (from, to) = (int_arg(args, "from_ms").unwrap_or(0).max(0), int_arg(args, "to_ms").unwrap_or(i64::MAX));
        let last_ms = lines.last().map(|l| l.2).unwrap_or(0);
        let selected: Vec<&(String, String, i64)> = lines.iter().filter(|l| l.2 >= from && l.2 <= to).collect();
        if selected.is_empty() {
            return ToolOutput::error("transcript", &m.title, &format!("No lines in that range. The transcript runs from 0 to {last_ms} ms."));
        }
        let mut text = String::new();
        let mut used = 0usize;
        let mut next: Option<i64> = None;
        for (speaker, line, ms) in &selected {
            let mut l = format!("[{}] {}: {}\n", mmss(*ms), clean_line(speaker), line.trim().replace('\n', " "));
            let mut t = estimate_tokens(&l);
            if t > room {
                // one line longer than the room (a long one-line CJK transcript): clamp it by tokens, never past the room
                l = format!("{}\n", cut_tokens(&l, room.saturating_sub(2).max(1)));
                t = estimate_tokens(&l);
            }
            if used + t > room && used > 0 {
                next = Some(*ms);
                break;
            }
            used += t;
            text.push_str(&l);
        }
        if let Some(ms) = next {
            text.push_str(&format!("(The transcript continues: call read_transcript again with from_ms={ms}.)\n"));
        }
        let start = selected.first().map(|l| l.2).unwrap_or(0);
        let mut cites = Vec::new();
        let label = self.label_for("transcript", &m.id, &None, &m.title, Some(start), &mut cites);
        let when = format!("{} {}", date_of(m.started_ms), mmss(start));
        let content = self.block(&label, "transcript", &m.title, when.trim(), "", &text);
        let reads = vec![("meeting".to_string(), m.id.clone())];
        let mut out = self.finish("transcript", &m.title, None, content, reads, vec![], cites);
        out.items = vec![self.item("transcript", &m.id, &None, &m.title, Some(start), out.step.tokens, &label, &text)];
        out
    }

    // ── read_file ──

    fn read_file(&mut self, conn: &Connection, scope: &ChatScope, args: &Value) -> ToolOutput {
        let Some(handle) = str_arg(args, "ref") else {
            return ToolOutput::error("file", "", "read_file needs the ref of a search result.");
        };
        let Some((kind, ref_id, sub)) = self.refs.get(handle).cloned() else {
            return ToolOutput::error("file", handle, "That ref is not one a search result gave. Search first, then read a result by its ref.");
        };
        let in_scope = match kind.as_str() {
            "document" => scope.eff.document_ids.contains(&ref_id),
            "folder" => scope.folder_ids.contains(&ref_id),
            "talking_point" => scope.eff.talking_point_ids.contains(&ref_id),
            _ => false,
        };
        if !in_scope {
            return ToolOutput::error("file", handle, "That file is no longer part of this chat.");
        }
        let title = title_of(conn, &kind, &ref_id, &sub);
        let Some(room) = self.room_for(READ_TOKENS) else { return self.out_of_room("file", &title) };
        let Some(text) = scope_adapter::indexed_text(conn, &kind, &ref_id, sub.as_deref()) else {
            return ToolOutput::error("file", &title, "That file has no readable text in the index.");
        };
        let parts = split_parts(&text, room);
        let part = int_arg(args, "part").unwrap_or(1).max(1) as usize;
        let Some(body) = parts.get(part - 1) else {
            return ToolOutput::error("file", &title, &format!("This file has {} part(s); there is no part {part}.", parts.len()));
        };
        let mut shown = body.clone();
        if part < parts.len() {
            shown.push_str(&format!("(Part {part} of {}: call read_file again with part={}.)\n", parts.len(), part + 1));
        }
        let mut cites = Vec::new();
        let label = self.label_for(&kind, &ref_id, &sub, &title, None, &mut cites);
        let content = self.block(&label, &kind, &title, "", "", &shown);
        let reads = vec![(kind.clone(), ref_id.clone())];
        let mut out = self.finish("file", &title, None, content, reads, vec![], cites);
        out.items = vec![self.item(&kind, &ref_id, &sub, &title, None, out.step.tokens, &label, &shown)];
        out
    }

    // ── get_summary ──

    fn get_summary(&mut self, conn: &Connection, scope: &ChatScope, args: &Value) -> ToolOutput {
        let Some(id) = str_arg(args, "meeting_id") else {
            return ToolOutput::error("summary", "", "get_summary needs a meeting_id.");
        };
        let Some(m) = scope.meetings.iter().find(|m| m.id == id) else {
            return ToolOutput::error("summary", id, "That meeting is not part of this chat. Use list_meetings or search for the meetings you can read.");
        };
        let Some(room) = self.room_for(1_500) else { return self.out_of_room("summary", &m.title) };
        // the saved card is the summary, or a short extract of the transcript when there is none
        let card: Option<(String, bool)> = conn
            .query_row("SELECT recap, origin FROM meeting_cards WHERE meeting_id = ?1", [&m.id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
            .ok()
            .filter(|(t, _)| !t.trim().is_empty())
            .map(|(t, origin)| (t, origin == "extract"))
            .or_else(|| {
                conn.query_row("SELECT summary FROM meetings WHERE id = ?1", [&m.id], |r| r.get::<_, Option<String>>(0)).ok().flatten().filter(|t| !t.trim().is_empty()).map(|t| (t, false))
            });
        let Some((text, is_extract)) = card else {
            return ToolOutput::error("summary", &m.title, "This meeting has no summary. Read its transcript instead.");
        };
        let kind = if is_extract { "extract" } else { "summary" };
        let text = cut_tokens(&text, room);
        let mut cites = Vec::new();
        let label = self.label_for("meeting", &m.id, &None, &m.title, None, &mut cites);
        let note = if is_extract { "This meeting has no summary. This is a short extract of its transcript (title, date, key terms, a few lines); read the transcript for detail.\n" } else { "" };
        let content = format!("{note}{}", self.block(&label, "meeting", &m.title, &date_of(m.started_ms), "", &text));
        let reads = vec![("meeting".to_string(), m.id.clone())];
        let mut out = self.finish(kind, &m.title, None, content, reads, vec![], cites);
        out.items = vec![self.item("meeting", &m.id, &None, &m.title, None, out.step.tokens, &label, &text)];
        out
    }
}

/// The saved recap of every meeting (id to text).
fn cards_of(conn: &Connection) -> HashMap<String, String> {
    let mut map = HashMap::new();
    if let Ok(mut stmt) = conn.prepare("SELECT meeting_id, recap FROM meeting_cards") {
        if let Ok(rows) = stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))) {
            for (k, v) in rows.flatten() {
                map.insert(k, v);
            }
        }
    }
    map
}

fn short_extract(text: &str, chars: usize) -> String {
    let flat: String = text.split_whitespace().collect::<Vec<_>>().join(" ");
    let flat = clean_line(&flat);
    if flat.chars().count() <= chars {
        flat
    } else {
        format!("{}…", flat.chars().take(chars).collect::<String>())
    }
}

/// A source's name as the index knows it.
fn title_of(conn: &Connection, kind: &str, ref_id: &str, sub: &Option<String>) -> String {
    conn.query_row(
        "SELECT MIN(title) FROM search_passages WHERE kind = ?1 AND ref_id = ?2 AND sub_ref IS ?3",
        rusqlite::params![kind, ref_id, sub],
        |r| r.get::<_, Option<String>>(0),
    )
    .ok()
    .flatten()
    .filter(|t| !t.trim().is_empty())
    .unwrap_or_else(|| ref_id.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn long_text_is_split_into_parts_that_fit() {
        let text = (0..200).map(|i| format!("line {i} with a few words in it")).collect::<Vec<_>>().join("\n");
        let parts = split_parts(&text, 120);
        assert!(parts.len() > 3);
        assert!(parts.iter().all(|p| estimate_tokens(p) <= 140));
        assert_eq!(parts.concat().matches("line ").count(), 200, "nothing is lost");
        let huge = "word ".repeat(5_000);
        assert!(split_parts(&huge, 200).iter().all(|p| estimate_tokens(p) <= 260));
    }

    #[test]
    fn a_one_line_cjk_file_is_split_into_parts_that_never_pass_the_room() {
        let cjk = "会议记录内容很长".repeat(2_000); // one line, no breaks
        for max in [50usize, 120, 400] {
            let parts = split_parts(&cjk, max);
            assert!(parts.len() > 1);
            assert!(parts.iter().all(|p| estimate_tokens(p) <= max), "max {max}: {:?}", parts.iter().map(|p| estimate_tokens(p)).max());
            assert_eq!(parts.concat().replace('\n', "").chars().count(), cjk.chars().count(), "nothing is lost");
        }
    }

    #[test]
    fn a_text_cut_by_tokens_stays_inside_the_room_for_cjk_too() {
        let cjk = "会议记录内容很长".repeat(500);
        for max in [10usize, 60, 300] {
            let cut = cut_tokens(&cjk, max);
            assert!(estimate_tokens(&cut) <= max + 1, "max {max}");
        }
    }

    #[test]
    fn every_tool_has_a_schema_with_required_arguments() {
        let names: Vec<String> = specs().into_iter().map(|t| t.name).collect();
        assert_eq!(names, vec!["list_meetings", "search", "read_transcript", "read_file", "get_summary"]);
        for t in specs() {
            assert_eq!(t.parameters["type"], "object");
        }
    }

    #[test]
    fn a_label_found_again_keeps_its_number_and_new_ones_continue_after_the_plans() {
        let known = vec![Citation { label: "S3".into(), kind: "transcript".into(), ref_id: "m1".into(), sub_ref: None, title: "T".into(), start_ms: Some(5000), end_ms: None }];
        let mut tb = ToolBox::new("c", &crate::prompt_data::new_nonce(), &known, 10_000);
        let mut cites = Vec::new();
        assert_eq!(tb.label_for("transcript", "m1", &None, "T", Some(5000), &mut cites), "S3");
        assert!(cites.is_empty());
        assert_eq!(tb.label_for("transcript", "m1", &None, "T", Some(9000), &mut cites), "S4");
        assert_eq!(tb.label_for("document", "d1", &None, "D", None, &mut cites), "S5");
        assert_eq!(cites.len(), 2);
    }
}
