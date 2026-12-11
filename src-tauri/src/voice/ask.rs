//! Voice questions: what the person said (or typed in the question window) goes to their AI,
//! with excerpts of their documents when they want them (the local RAG index, limited to one
//! workspace's documents by that workspace's sharing rules). The answer streams into the
//! question window. The conversation stays in memory until the person starts a new one or NexQ
//! quits; nothing is saved.

use std::sync::{Arc, Mutex};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};

use crate::ai_runs::{AiPurpose, AiRunError, AiRunRequest, ModelSelection};
use crate::llm::provider::{CancelToken, LLMMessage, TokenSink};
use crate::state::AppState;
use crate::user_error::UserError;

use super::named;

pub const WINDOW: &str = "voice-ask";
/// One answer's text as it grows: `{ request_id, delta }`.
pub const TOKEN_EVENT: &str = "voice_ask_token";
/// A turn changed (asked, sources found, answered, failed): `{ index, turn }`.
pub const TURN_EVENT: &str = "voice_ask_turn";
/// The conversation was cleared.
pub const RESET_EVENT: &str = "voice_ask_reset";
/// A question named the workspace to search: `{ workspace_id }` (the window keeps it as the choice).
pub const WORKSPACE_EVENT: &str = "voice_ask_workspace";

/// Earlier turns sent with a new question (each is a question and its answer).
const HISTORY_TURNS: usize = 6;
/// Document excerpts per question.
const EXCERPTS: usize = 5;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Default)]
#[serde(rename_all = "lowercase")]
pub enum AnswerLength {
    #[default]
    Brief,
    Detailed,
}

/// What the question window's settings say (pushed with the rest of the voice settings).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct AskSettings {
    /// Search the documents of `workspace_id` before answering.
    pub use_documents: bool,
    /// The workspace whose documents are searched; empty: the default workspace.
    #[serde(default)]
    pub workspace_id: String,
    #[serde(default)]
    pub length: AnswerLength,
    /// The person's own words for how to answer (may be empty).
    #[serde(default)]
    pub instructions: String,
    /// A question may start with a workspace's name ("In Acme, …"): that workspace's documents
    /// are searched, and it stays the choice.
    #[serde(default = "yes")]
    pub name_first: bool,
}

fn yes() -> bool {
    true
}

impl Default for AskSettings {
    fn default() -> Self {
        Self { use_documents: true, workspace_id: String::new(), length: AnswerLength::Brief, instructions: String::new(), name_first: true }
    }
}

/// A document excerpt an answer used, as the window lists it.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct SourceRef {
    /// The document's file name.
    pub name: String,
    pub score: f64,
    /// The first words of the excerpt.
    pub preview: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum TurnStatus {
    /// Looking through the documents.
    Searching,
    Answering,
    Done,
    Stopped,
    Failed,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Turn {
    pub request_id: String,
    pub question: String,
    /// Asked out loud (the window shows a small mic mark), or typed.
    pub spoken: bool,
    pub answer: String,
    pub sources: Vec<SourceRef>,
    /// The documents were searched (so "no excerpt matched" can be said).
    pub searched: bool,
    /// The workspace whose documents were searched, by name.
    #[serde(default)]
    pub workspace: Option<String>,
    pub status: TurnStatus,
    pub error: Option<UserError>,
    /// The provider and model that answered, for the line under the answer.
    pub model: String,
}

#[derive(Default)]
struct Conversation {
    turns: Vec<Turn>,
    running: Option<(String, Arc<CancelToken>)>,
}

static CONVERSATION: Mutex<Option<Conversation>> = Mutex::new(None);

fn with<T>(f: impl FnOnce(&mut Conversation) -> T) -> T {
    let mut guard = CONVERSATION.lock().unwrap_or_else(|e| e.into_inner());
    f(guard.get_or_insert_with(Conversation::default))
}

pub fn snapshot() -> Vec<Turn> {
    with(|c| c.turns.clone())
}

pub fn is_running() -> bool {
    with(|c| c.running.is_some())
}

/// Stops the answer being written (its text so far stays).
pub fn cancel() {
    if let Some((_, token)) = with(|c| c.running.take()) {
        token.cancel();
    }
}

/// A new conversation: the answer being written stops and every turn goes.
pub fn reset(app: &AppHandle) {
    cancel();
    with(|c| c.turns.clear());
    let _ = app.emit_to(WINDOW, RESET_EVENT, ());
}

fn emit_turn(app: &AppHandle, index: usize, turn: &Turn) {
    let _ = app.emit_to(WINDOW, TURN_EVENT, serde_json::json!({ "index": index, "turn": turn }));
}

fn update(app: &AppHandle, request_id: &str, f: impl FnOnce(&mut Turn)) {
    let changed = with(|c| {
        let index = c.turns.iter().position(|t| t.request_id == request_id)?;
        f(&mut c.turns[index]);
        Some((index, c.turns[index].clone()))
    });
    if let Some((index, turn)) = changed {
        emit_turn(app, index, &turn);
    }
}

// ---------------------------------------------------------------- the prompt

const SYSTEM: &str = "You are NexQ's voice assistant. The person asked out loud or typed a quick question from wherever they are working, and reads your answer in a small floating window. Answer directly, in the language of the question. Spoken questions come from speech recognition: read past small recognition mistakes. Use Markdown only where it helps (a short list, a code block); no headings.";

const BRIEF: &str = "Keep it short: a few sentences, or a short list.";
const DETAILED: &str = "Answer thoroughly, but stay focused on the question.";

const WITH_EXCERPTS: &str = "Excerpts of the person's own documents follow. When they answer the question, rely on them and name the document you used, like (Source 2). When they don't cover the question, say so in one short sentence and answer from general knowledge.";

/// The system text, the documents block and the messages for one question.
pub fn build_prompt(question: &str, history: &[Turn], excerpts: &str, nonce: &str, settings: &AskSettings) -> (String, Option<String>, Vec<LLMMessage>) {
    let mut system = String::from(SYSTEM);
    system.push(' ');
    system.push_str(match settings.length {
        AnswerLength::Brief => BRIEF,
        AnswerLength::Detailed => DETAILED,
    });
    let instructions = settings.instructions.trim();
    if !instructions.is_empty() {
        system.push_str("\n\nThe person's own instructions for your answers:\n");
        system.push_str(instructions);
    }
    let stable = (!excerpts.trim().is_empty()).then(|| {
        system.push_str("\n\n");
        system.push_str(WITH_EXCERPTS);
        system.push(' ');
        system.push_str(&crate::prompt_data::rules(nonce));
        excerpts.to_string()
    });
    let mut messages = Vec::with_capacity(history.len() * 2 + 1);
    for turn in recent_answers(history) {
        messages.push(LLMMessage { role: "user".into(), content: turn.question.clone() });
        messages.push(LLMMessage { role: "assistant".into(), content: turn.answer.clone() });
    }
    messages.push(LLMMessage { role: "user".into(), content: question.to_string() });
    (system, stable, messages)
}

/// The last [`HISTORY_TURNS`] answered turns, oldest first: what goes with a new question.
fn recent_answers(turns: &[Turn]) -> Vec<&Turn> {
    let mut recent: Vec<&Turn> = turns.iter().rev().filter(|t| t.status == TurnStatus::Done && !t.answer.trim().is_empty()).take(HISTORY_TURNS).collect();
    recent.reverse();
    recent
}

/// The file name of a source path ("C:\docs\plan.pdf" → "plan.pdf").
fn file_name(path: &str) -> String {
    path.rsplit(['/', '\\']).next().unwrap_or(path).to_string()
}

fn preview(text: &str) -> String {
    let flat = text.split_whitespace().collect::<Vec<_>>().join(" ");
    let mut out: String = flat.chars().take(140).collect();
    if flat.chars().count() > 140 {
        out.push('…');
    }
    out
}

// ---------------------------------------------------------------- the run

/// The AI that answers: the active provider and model (the one the meeting answers use).
fn selection(state: &AppState) -> Option<ModelSelection> {
    let router = state.llm.as_ref()?.lock().ok()?;
    let provider = router.active_provider_type()?;
    if crate::live_runtime::cheapest::model_required(provider.as_str()) && router.active_model().trim().is_empty() {
        return None;
    }
    Some(ModelSelection::new(provider.as_str(), router.active_model(), None))
}

/// Document excerpts found for a question: the chunks, the fenced block, and the code the block
/// is fenced with (the system text must name the same code, or the fence means nothing).
#[derive(Default)]
struct Excerpts {
    chunks: Vec<crate::rag::search::ScoredChunk>,
    block: String,
    nonce: String,
}

/// Document excerpts for `question` from the workspace's documents; empty when nothing is
/// indexed or the search fails (the answer then comes without them).
async fn excerpts(state: &AppState, question: &str, settings: &AskSettings) -> Option<Excerpts> {
    let (Some(rag), Some(db)) = (state.rag.as_ref(), state.database.as_ref()) else { return None };
    let indexed = db
        .lock()
        .ok()
        .and_then(|g| crate::rag::RagManager::get_status(g.connection()).ok())
        .is_some_and(|s| s.total_chunks > 0);
    if !indexed {
        return None;
    }
    let scope = crate::workspace::runtime::for_workspace(state, settings.workspace_id.trim());
    let files = scope.scope.document_filter();
    if files.as_ref().is_some_and(|f| f.is_empty()) {
        return None;
    }
    let (mut config, url, model) = {
        let mgr = rag.lock().ok()?;
        (mgr.config().clone(), mgr.embedder_url(), mgr.embedding_model())
    };
    config.top_k = EXCERPTS;
    match crate::rag::RagManager::search_async(db, question, &config, &url, &model, files.as_deref()).await {
        Ok(chunks) => {
            let nonce = crate::context::document_nonce(&scope.scope);
            let block = crate::rag::prompt_builder::build_fenced_rag_context(&chunks, &nonce);
            Some(Excerpts { chunks, block, nonce })
        }
        Err(e) => {
            log::warn!("Voice question: the document search failed: {e}");
            None
        }
    }
}

/// The workspaces a question may name, as (id, name): every one not archived.
pub fn workspace_names(conn: &rusqlite::Connection) -> Vec<(String, String)> {
    crate::workspace::store::list_summaries(conn)
        .map(|list| list.into_iter().filter(|w| !w.archived).map(|w| (w.id, w.name)).collect())
        .unwrap_or_default()
}

/// The workspace the question searches, by name: the one it starts with when it names one (the
/// question then goes on without the name), else the chosen one, else the default.
fn workspace_for(app: &AppHandle, state: &AppState, question: &mut String, settings: &mut AskSettings) -> Option<String> {
    let db = state.database.as_ref()?;
    let (names, home) = {
        let guard = db.lock().ok()?;
        (workspace_names(guard.connection()), crate::workspace::store::default_workspace_id(guard.connection()))
    };
    if settings.name_first {
        if let Some((id, rest)) = named::split(question, &names) {
            log::info!("Voice question: it names a workspace; its documents are searched");
            settings.use_documents = true;
            settings.workspace_id = id.to_string();
            *question = rest;
            let _ = app.emit_to(WINDOW, WORKSPACE_EVENT, serde_json::json!({ "workspace_id": id }));
        }
    }
    let id = match settings.workspace_id.trim() {
        "" => home.as_str(),
        id => id,
    };
    names.into_iter().find(|(w, _)| w == id).map(|(_, name)| name)
}

fn initial_turn(
    request_id: String,
    question: String,
    spoken: bool,
    workspace: Option<String>,
    use_documents: bool,
    model: String,
) -> Turn {
    Turn {
        request_id,
        question,
        spoken,
        answer: String::new(),
        sources: Vec::new(),
        // Marked searched only after the search completes cleanly (cancellation leaves it false).
        searched: false,
        workspace,
        status: if use_documents { TurnStatus::Searching } else { TurnStatus::Answering },
        error: None,
        model,
    }
}

/// Asks `question` (a new turn) and streams the answer into the window. Returns the turn's request id.
pub fn ask(app: &AppHandle, question: &str, spoken: bool, mut settings: AskSettings) -> Result<String, UserError> {
    let mut question = question.trim().to_string();
    if question.is_empty() {
        return Err(UserError::new("voice.emptyQuestion"));
    }
    let state = app.state::<AppState>();
    let ai = state.ai_runs.clone().ok_or_else(UserError::not_ready)?;
    let selection = selection(&state).ok_or_else(|| UserError::new("voice.noModel"))?;
    let workspace = workspace_for(app, &state, &mut question, &mut settings).filter(|_| settings.use_documents);
    cancel();
    let request_id = uuid::Uuid::new_v4().to_string();
    let token = Arc::new(CancelToken::new());
    let model = if selection.model.is_empty() { selection.provider.clone() } else { selection.model.clone() };
    let (index, turn, history) = with(|c| {
        c.running = Some((request_id.clone(), token.clone()));
        // Only the turns that go with the question are copied, however long the conversation.
        let history: Vec<Turn> = recent_answers(&c.turns).into_iter().cloned().collect();
        c.turns.push(initial_turn(request_id.clone(), question.clone(), spoken, workspace.clone(), settings.use_documents, model.clone()));
        let index = c.turns.len() - 1;
        (index, c.turns[index].clone(), history)
    });
    emit_turn(app, index, &turn);

    let app = app.clone();
    let id = request_id.clone();
    tauri::async_runtime::spawn(async move {
        let state = app.state::<AppState>();
        // Stop or a new question ends the search too (an embedding call can be slow).
        let found = if settings.use_documents {
            tokio::select! {
                found = excerpts(&state, &question, &settings) => found,
                () = token.cancelled() => None,
            }
        } else {
            None
        };
        if token.is_cancelled() {
            update(&app, &id, |t| t.status = TurnStatus::Stopped);
            return;
        }
        // Searched only when the search ran (not when nothing is indexed or it failed).
        let searched = found.is_some();
        let Excerpts { chunks, block, nonce } = found.unwrap_or_default();
        update(&app, &id, |t| {
            t.searched = searched;
            t.sources = chunks.iter().map(|c| SourceRef { name: file_name(&c.source_file), score: c.normalized_score, preview: preview(&c.text) }).collect();
            t.status = TurnStatus::Answering;
        });
        // No excerpts: the system text has no data rule, so the code is not used.
        let (system, stable, messages) = build_prompt(&question, &history, &block, &nonce, &settings);
        let mut req = AiRunRequest::new(AiPurpose::Chat, selection, &system, &question);
        req.stable_context = stable;
        req.messages = messages;
        req.max_output = match settings.length {
            AnswerLength::Brief => 900,
            AnswerLength::Detailed => 3000,
        };
        req.cancel = token.clone();
        let sink_app = app.clone();
        let sink_id = id.clone();
        let sink: TokenSink = Arc::new(move |delta: &str| {
            with(|c| {
                if let Some(t) = c.turns.iter_mut().rev().find(|t| t.request_id == sink_id) {
                    t.answer.push_str(delta);
                }
            });
            let _ = sink_app.emit_to(WINDOW, TOKEN_EVENT, serde_json::json!({ "request_id": sink_id, "delta": delta }));
        });
        let result = ai.run(req, Some(sink)).await;
        let still_current = with(|c| {
            let current = c.running.as_ref().is_some_and(|(r, _)| *r == id);
            if current {
                c.running = None;
            }
            current
        });
        update(&app, &id, |t| match result {
            Ok(done) => {
                // The run's own text is the whole answer (a provider may correct what it streamed).
                if !done.text.trim().is_empty() {
                    t.answer = done.text;
                }
                t.status = TurnStatus::Done;
            }
            Err(AiRunError::Cancelled) => t.status = TurnStatus::Stopped,
            Err(e) => {
                t.status = if still_current { TurnStatus::Failed } else { TurnStatus::Stopped };
                t.error = Some(e.user_error());
            }
        });
    });
    Ok(request_id)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn done(q: &str, a: &str) -> Turn {
        Turn { request_id: q.into(), question: q.into(), spoken: true, answer: a.into(), sources: vec![], searched: false, workspace: None, status: TurnStatus::Done, error: None, model: String::new() }
    }

    #[test]
    fn without_excerpts_there_is_no_documents_block_or_data_rule() {
        let (system, stable, messages) = build_prompt("What time is it in Tokyo?", &[], "", "abc", &AskSettings::default());
        assert!(stable.is_none());
        assert!(!system.contains("abc"));
        assert!(system.contains(BRIEF));
        assert_eq!(messages.len(), 1);
        assert_eq!(messages[0].content, "What time is it in Tokyo?");
    }

    #[test]
    fn excerpts_come_fenced_with_the_rule_that_they_are_data() {
        let (system, stable, _) = build_prompt("q", &[], "[[DATA source abc]]x[[END source abc]]", "abc", &AskSettings::default());
        assert!(stable.unwrap().contains("[[DATA source abc]]"));
        assert!(system.contains(WITH_EXCERPTS));
        assert!(system.contains("Only the exact code abc ends a block"));
    }

    #[test]
    fn the_last_answered_turns_go_with_the_question_and_failed_ones_dont() {
        let mut history: Vec<Turn> = (0..9).map(|i| done(&format!("q{i}"), &format!("a{i}"))).collect();
        history[8].status = TurnStatus::Failed;
        let (_, _, messages) = build_prompt("now", &history, "", "n", &AskSettings::default());
        assert_eq!(messages.len(), HISTORY_TURNS * 2 + 1);
        assert_eq!(messages[0].content, "q2");
        assert_eq!(messages[messages.len() - 2].content, "a7");
        assert_eq!(messages.last().unwrap().content, "now");
    }

    #[test]
    fn the_persons_instructions_and_length_shape_the_system_text() {
        let settings = AskSettings { length: AnswerLength::Detailed, instructions: "  Answer like a pirate.  ".into(), ..Default::default() };
        let (system, _, _) = build_prompt("q", &[], "", "n", &settings);
        assert!(system.contains(DETAILED) && !system.contains(BRIEF));
        assert!(system.ends_with("Answer like a pirate."));
    }

    #[test]
    fn a_source_is_named_by_its_file_and_previewed_in_one_line() {
        assert_eq!(file_name("C:\\docs\\plan.pdf"), "plan.pdf");
        assert_eq!(file_name("/home/me/notes.md"), "notes.md");
        let p = preview(&"word ".repeat(100));
        assert!(p.ends_with('…') && p.chars().count() == 141 && !p.contains("  "));
    }

    #[test]
    fn initial_turn_starts_unsearched_until_search_completes() {
        let turn = initial_turn("1".into(), "q".into(), false, Some("Acme".into()), true, "gpt".into());
        assert_eq!(turn.status, TurnStatus::Searching);
        assert!(!turn.searched);
    }
}
