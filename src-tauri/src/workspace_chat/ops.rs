//! Search, index status and saving answers: the pieces around the chat that
//! the commands call.

use std::path::Path;

use rusqlite::Connection;

use super::hub::ChatHub;
use super::scope_adapter;
use super::types::*;
use crate::workspace_search::{store as sstore, PassageKind};
#[cfg(test)]
use crate::workspace_search::{search, Passage};

/// Most results one search returns.
#[cfg(test)]
pub const MAX_RESULTS: usize = 50;

/// Search one workspace (its own meetings, its material). Tests only: the app searches through the chat and the live panels.
#[cfg(test)]
pub fn search_workspace(
    conn: &Connection,
    workspace_id: &str,
    query: &str,
    kinds: Option<Vec<String>>,
    limit: usize,
) -> Result<Vec<Passage>, String> {
    let scope = scope_adapter::workspace_search_scope(conn, workspace_id)?;
    let kinds: Vec<PassageKind> = kinds.unwrap_or_default().iter().filter_map(|k| PassageKind::parse(k)).collect();
    search::search(conn, &scope, query, &kinds, limit.clamp(1, MAX_RESULTS))
}

/// What the library page shows about the index of a workspace.
pub fn index_status(conn: &Connection, hub: &ChatHub, workspace_id: &str, meeting_active: bool) -> Result<IndexStatus, String> {
    let scope = scope_adapter::workspace_search_scope(conn, workspace_id)?;
    let json = |v: &[String]| serde_json::to_string(v).unwrap_or_else(|_| "[]".into());
    let meetings = match &scope.meetings {
        crate::workspace_search::MeetingScope::Ids(v) => v.clone(),
        _ => Vec::new(),
    };
    let passages: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM search_passages
             WHERE (kind = 'transcript' AND ref_id IN (SELECT value FROM json_each(?1)))
                OR (kind = 'document' AND ref_id IN (SELECT value FROM json_each(?2)))
                OR (kind = 'folder' AND ref_id IN (SELECT value FROM json_each(?3)))
                OR (kind = 'talking_point' AND ref_id IN (SELECT value FROM json_each(?4)))",
            rusqlite::params![json(&meetings), json(&scope.document_ids), json(&scope.folder_ids), json(&scope.talking_point_ids)],
            |r| r.get(0),
        )
        .map_err(|e| format!("Couldn't read the index: {e}"))?;
    let mut skipped = Vec::new();
    for f in &scope.folder_ids {
        for p in sstore::list_problem_sources(conn, PassageKind::Folder, f).map_err(|e| e.to_string())? {
            skipped.push(SkippedFile { folder_id: f.clone(), path: p.sub_ref, reason: p.error.unwrap_or(p.status) });
        }
    }
    let last: Option<i64> = conn.query_row("SELECT MAX(indexed_at) FROM search_sources", [], |r| r.get(0)).unwrap_or(None);
    // The backlog is read from the database, so it shows from the first moment
    // (also before the indexer thread has started) and until it is done.
    let meetings_all = scope_adapter::home_meetings(conn, workspace_id)?;
    let (m_done, m_total) = scope_adapter::meeting_backlog(conn, &meetings_all);
    let p = hub.progress();
    // A backlog counts as "indexing" only while a pass could still work on it. A pass that
    // finished has recorded every meeting (indexed or failed), so what is left is a missed
    // wake that the status poll restarts, not something to show as "still indexing" for ever.
    let pass_finished = p.total > 0 && p.done >= p.total;
    let (done, total, busy) = if m_done < m_total && !pass_finished {
        (m_done, m_total, true)
    } else {
        (p.done, p.total, p.total > 0 && p.done < p.total)
    };
    let state = match (busy, meeting_active) {
        (true, true) => "paused",
        (true, false) => "indexing",
        _ => "idle",
    };
    Ok(IndexStatus {
        workspace_id: workspace_id.into(),
        state: state.into(),
        done,
        total,
        passages,
        skipped,
        last_indexed_at: last,
        folders: folder_infos(conn, &scope.folder_ids)?,
    })
}

/// For each folder: the files the index holds and when it was last updated.
fn folder_infos(conn: &Connection, folder_ids: &[String]) -> Result<Vec<FolderIndexInfo>, String> {
    let mut out = Vec::new();
    for id in folder_ids {
        let (files, at): (i64, Option<i64>) = conn
            .query_row(
                "SELECT COUNT(*), MAX(indexed_at) FROM search_sources WHERE kind = 'folder' AND ref_id = ?1 AND status = 'ok'",
                [id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .map_err(|e| format!("Couldn't read the index: {e}"))?;
        out.push(FolderIndexInfo { folder_id: id.clone(), files: files.max(0) as usize, indexed_at: at.filter(|_| files > 0) });
    }
    Ok(out)
}

// ── answers into the library and the instructions ───────────────────────────

/// The answer a message holds and the workspace its chat belongs to.
pub fn answer_of(conn: &Connection, message_id: i64) -> Result<(WorkspaceMessage, String), String> {
    let m = super::store::get_message(conn, message_id)?.ok_or_else(|| "That answer no longer exists".to_string())?;
    if m.role != "assistant" {
        return Err("Only an answer can be saved".to_string());
    }
    let chat = super::store::require_chat(conn, &m.chat_id)?;
    Ok((m, chat.chat.workspace_id))
}

/// Why an answer can no longer go to the library or the instructions.
pub const ANSWER_STALE: &str = "This answer used material that is no longer part of this workspace, so it can't be saved. Ask again.";

/// "Save to library": the answer becomes a Markdown document of the chat's
/// workspace. Returns the document id. The document is not left half made: a
/// failed save removes it again.
pub fn save_answer_as_document(
    conn: &Connection,
    context: &mut crate::context::ContextManager,
    message_id: i64,
    title: &str,
    text: &str,
) -> Result<String, String> {
    let (message, workspace_id) = answer_of(conn, message_id)?;
    // The text the person reviewed is what is stored: anything cleaning would change is refused.
    if text.trim().is_empty() {
        return Err("There is nothing to save.".to_string());
    }
    if clean_document_text(text) != text {
        return Err(DOCUMENT_CHANGED.to_string());
    }
    let title = if title.trim().is_empty() { "Chat answer".to_string() } else { title.trim().to_string() };
    let resource = context.add_text(&title, text)?;
    // the check and the inserts are one transaction
    let saved = super::guard::atomically(
        conn,
        |c| super::guard::answer_is_clean(c, &message),
        |c| {
            crate::db::context::add_context_resource(c, &crate::workspace::documents::db_row(&resource)).map_err(|e| e.to_string())?;
            crate::workspace::documents::store_text(c, &resource.id, text, resource.token_count as i64)?;
            crate::workspace::store::add_item(c, &workspace_id, crate::workspace::types::ItemKind::Document, &resource.id, None)
        },
    );
    match saved {
        Ok(()) => Ok(resource.id),
        Err(e) => {
            let _ = context.remove_file(&resource.id);
            Err(match e {
                super::guard::WriteError::Revoked => ANSWER_STALE.to_string(),
                super::guard::WriteError::Failed(m) => m,
            })
        }
    }
}

// ── Text that becomes standing instructions ───────────────────────────────────
//
// What the person reviewed is what is stored. The same rules run in the dialog (TypeScript,
// `workspace/chat/instructionText.ts`); both are checked against
// `src/contracts/vectors/instruction_text.json`. Plain text only: no HTML, no link or image
// targets or titles, no reference definitions, no hidden, control or bidi characters.

/// Most characters (code points) of instruction text added at once.
pub const INSTRUCTION_CAP: usize = 4000;

pub const INSTRUCTION_CHANGED: &str =
    "That text has hidden characters, HTML, link targets or more than 4000 characters, so it can't be added as it is. Review the cleaned text and add it again.";

struct Rules {
    crlf: regex::Regex,
    tags: regex::Regex,
    comment: regex::Regex,
    html: regex::Regex,
    refdef: regex::Regex,
    image: regex::Regex,
    link: regex::Regex,
    reflink: regex::Regex,
    blanks: regex::Regex,
}

fn rules() -> &'static Rules {
    static RULES: std::sync::OnceLock<Rules> = std::sync::OnceLock::new();
    RULES.get_or_init(|| {
        let r = |p: &str| regex::Regex::new(p).expect("fixed pattern");
        Rules {
            crlf: r(r"\r\n?"),
            tags: r(r"\s?\[S\d+(?:\s*,\s*S\d+)*\]"),
            comment: r(r"(?s)<!--.*?-->"),
            html: r(r"</?[a-zA-Z][^>]*>"),
            refdef: r(r"(?m)^[ \t]{0,3}\[[^\]\n]+\]:[ \t]*\S.*$"),
            image: r(r"!\[([^\]]*)\]\([^)]*\)"),
            link: r(r"\[([^\]]+)\]\([^)]*\)"),
            reflink: r(r"\[([^\]]+)\]\[[^\]]*\]"),
            blanks: r(r"\n{3,}"),
        }
    })
}

fn one_pass(raw: &str, cap: usize) -> String {
    let k = rules();
    let t = crate::prompt_data::strip_hidden(&k.crlf.replace_all(raw, "\n"));
    let t = k.tags.replace_all(&t, "");
    let t = k.comment.replace_all(&t, "");
    let t = k.html.replace_all(&t, "");
    let t = k.refdef.replace_all(&t, "");
    let t = k.image.replace_all(&t, "${1}");
    let t = k.link.replace_all(&t, "${1}");
    let t = k.reflink.replace_all(&t, "${1}");
    let t = k.blanks.replace_all(&t, "\n\n");
    t.trim().chars().take(cap).collect::<String>().trim_end().to_string()
}

/// Most characters (code points) of a document saved from an answer.
pub const DOCUMENT_CAP: usize = 100_000;

pub const DOCUMENT_CHANGED: &str =
    "That text has hidden characters or is too long, so it can't be saved as it is. Review the cleaned text and save it again.";

/// A document keeps everything it says (code, `<T>`, links, HTML samples): only hidden characters go,
/// and it is cut at `DOCUMENT_CAP`. It is wrapped as data whenever it is used.
pub fn clean_document_text(raw: &str) -> String {
    crate::prompt_data::strip_hidden(raw).chars().take(DOCUMENT_CAP).collect()
}

/// Plain text up to `cap` characters, applied until nothing changes, so the result is a fixed
/// point (cleaning it again returns it as it is).
pub fn sanitize_plain_text(raw: &str, cap: usize) -> String {
    let mut cur = raw.to_string();
    for _ in 0..8 {
        let next = one_pass(&cur, cap);
        if next == cur {
            return cur;
        }
        cur = next;
    }
    cur
}

/// Plain instruction text (see `sanitize_plain_text`, capped at `INSTRUCTION_CAP`).
pub fn sanitize_instruction_text(raw: &str) -> String {
    sanitize_plain_text(raw, INSTRUCTION_CAP)
}

/// "Add to instructions": the text the person reviewed is appended to the workspace's
/// instructions after a separator, in the same transaction that checks that nothing the answer
/// used has left the workspace. Text that sanitising would change is refused, so what was
/// shown is what is stored. Returns the workspace id.
pub fn add_answer_to_instructions(conn: &Connection, message_id: i64, text: &str) -> Result<String, String> {
    let (message, workspace_id) = answer_of(conn, message_id)?;
    if text.trim().is_empty() {
        return Err("There is nothing to add.".to_string());
    }
    super::guard::atomically(
        conn,
        |c| super::guard::answer_is_clean(c, &message),
        |c| {
            if sanitize_instruction_text(text) != text {
                return Err(INSTRUCTION_CHANGED.to_string());
            }
            let ws = crate::workspace::store::get_workspace(c, &workspace_id)?;
            let stored = super::engine::append_to_instructions(&ws.instructions, text);
            c.execute(
                "UPDATE workspaces SET instructions = ?2, updated_at = ?3 WHERE id = ?1",
                rusqlite::params![workspace_id, stored, crate::db::workspace_migrations::now_ms()],
            )
            .map(|_| ())
            .map_err(|e| format!("Couldn't save the instructions: {e}"))
        },
    )
    .map_err(|e| match e {
        super::guard::WriteError::Revoked => ANSWER_STALE.to_string(),
        super::guard::WriteError::Failed(m) => m,
    })?;
    Ok(workspace_id)
}

/// The database path as a reader would open it (for callers without `ChatDeps`).
pub fn reader(db_path: &Path) -> Result<Connection, String> {
    crate::db::open_reader(db_path).map_err(|e| format!("Couldn't open the database: {e}"))
}

#[cfg(test)]
mod instruction_text_tests {
    use super::*;

    #[derive(serde::Deserialize)]
    struct Vector {
        name: String,
        input: String,
        output: String,
    }

    fn vectors() -> Vec<Vector> {
        let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("..").join("src").join("contracts").join("vectors").join("instruction_text.json");
        let text = std::fs::read_to_string(&path).unwrap_or_else(|e| panic!("{}: {e}", path.display()));
        serde_json::from_str(&text).expect("vectors are JSON")
    }

    #[test]
    fn the_shared_vectors_give_the_same_text_as_the_dialog() {
        let all = vectors();
        assert!(all.len() >= 20);
        for v in all {
            assert_eq!(sanitize_instruction_text(&v.input), v.output, "{}", v.name);
            // what comes out is what goes in: sanitising it again changes nothing
            assert_eq!(sanitize_instruction_text(&v.output), v.output, "{} (second pass)", v.name);
        }
    }

    #[test]
    fn emoji_and_right_to_left_text_are_never_refused() {
        for text in ["family \u{1F468}\u{200D}\u{1F469}\u{200D}\u{1F467} heart \u{2764}\u{FE0F}", "\u{05E9}\u{05DC}\u{05D5}\u{05DD} and \u{0645}\u{0631}\u{062D}\u{0628}\u{0627}"] {
            assert_eq!(sanitize_instruction_text(text), text);
        }
    }
}

#[cfg(test)]
mod document_text_tests {
    use super::*;

    #[test]
    fn a_saved_document_keeps_code_html_and_links_and_loses_only_hidden_characters() {
        let sample = "fn first<T>(x: Vec<T>) -> Option<T> {\n    // <b>bold</b> <!-- note --> [docs](https://example.com/a \"t\")\n    x.into_iter().next()\n}\n`inline`, ```fence```, 10\u{b2}, 3\u{bd}";
        assert_eq!(clean_document_text(sample), sample);
        assert_eq!(clean_document_text("pay\u{202e}\u{200b} now <T>"), "pay now <T>");
        assert_eq!(clean_document_text(&"x".repeat(DOCUMENT_CAP + 5)).chars().count(), DOCUMENT_CAP);
        // instructions stay strict
        assert_ne!(sanitize_instruction_text(sample), sample);
    }
}
