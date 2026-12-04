//! Types of the workspace chat: they mirror `src/lib/types.ts` (snake_case).

use crate::workspace_search::Notice;
use serde::{Deserialize, Deserializer, Serialize};

/// Looks a value up by name (a saved secret, a request id).
pub type StrLookup = std::sync::Arc<dyn Fn(&str) -> Option<String> + Send + Sync>;
/// Emits an app event: (name, payload).
pub type EventEmitter = std::sync::Arc<dyn Fn(&str, serde_json::Value) + Send + Sync>;

fn clearable<'de, D, T>(d: D) -> Result<Option<Option<T>>, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    Option::<T>::deserialize(d).map(Some)
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct WorkspaceChat {
    pub id: String,
    pub workspace_id: String,
    pub title: String,
    pub provider: Option<String>,
    pub model: Option<String>,
    pub effort: Option<String>,
    pub depth: String,
    pub include_meetings: bool,
    pub condensed_upto: Option<i64>,
    pub message_count: i64,
    pub created_at: i64,
    pub updated_at: i64,
}

/// `null` clears a selection, a missing key leaves it alone.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct WorkspaceChatPatch {
    pub title: Option<String>,
    #[serde(deserialize_with = "clearable")]
    pub provider: Option<Option<String>>,
    #[serde(deserialize_with = "clearable")]
    pub model: Option<Option<String>>,
    #[serde(deserialize_with = "clearable")]
    pub effort: Option<Option<String>>,
    pub depth: Option<String>,
    pub include_meetings: Option<bool>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct WorkspaceCitation {
    /// "S1" without brackets.
    pub tag: String,
    pub kind: String,
    pub ref_id: String,
    pub sub_ref: Option<String>,
    pub title: String,
    pub start_ms: Option<i64>,
    pub snippet: String,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct ContextBar {
    pub id: String,
    /// What the UI needs to open the item: its kind (meeting, document, folder,
    /// talking_point, memory, instructions, conversation), its id and, for a
    /// file of a folder, the path inside the folder.
    #[serde(default)]
    pub kind: String,
    #[serde(default)]
    pub ref_id: String,
    #[serde(default)]
    pub sub_ref: Option<String>,
    pub layer: String,
    pub title: String,
    pub tokens: usize,
    pub relevance: f32,
    pub pinned: bool,
    pub included: bool,
    /// Meeting summaries only: "recent" (one of the newest ten) or "matched" (the question's words are in its
    /// transcript).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub why: Option<String>,
}

/// What one layer (meetings, documents, folders) holds in scope, next to what the bars send of it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ContextLayerInfo {
    /// meetings, documents (documents, notes and talking points) or folders.
    pub layer: String,
    /// Tokens of everything of the layer that is in scope and indexed.
    pub available: usize,
    /// How many sources that is (for a folder: its files).
    pub sources: usize,
    /// Part of it is searched for each question, so the bars depend on the question.
    pub searched: bool,
}

/// The budget of each depth for the chat's model.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct DepthBudgets {
    pub lean: usize,
    pub balanced: usize,
    pub deep: usize,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Default)]
pub struct ContextReport {
    pub strategy: String,
    pub depth: String,
    pub budget: usize,
    pub window: usize,
    pub used: usize,
    pub bars: Vec<ContextBar>,
    pub omitted: usize,
    pub notices: Vec<Notice>,
    pub estimate: bool,
    /// Available against sent, per layer (absent from reports saved by older versions).
    #[serde(default)]
    pub layers: Vec<ContextLayerInfo>,
    /// The budget of every depth for this model (absent from reports saved by older versions).
    #[serde(default)]
    pub depth_budgets: Option<DepthBudgets>,
    /// Meetings kept out of AI: never in this context, listed so the graphic can say so.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub private_meetings: Vec<PrivateMeeting>,
    /// What the answer looked up on its own (searches, transcripts it read, tools it called), in order.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub steps: Vec<ChatStep>,
    /// How this answer finds its material: "agent" (a subscription agent opens the meetings and
    /// folders itself), "tools" (the model asks for more while it answers), "rewrite" (search words
    /// were added to the question) or "plain" (everything fits, or the question's own words are
    /// searched). Absent from reports saved by older versions and from the library's own estimate.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mode: Option<String>,
}

/// One thing an answer did to find its material: a search, a transcript or file it opened, a tool it
/// called. Shown as a collapsible trace under the answer; saved with its context report.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ChatStep {
    /// Unique within the answer; a step is sent again with the same id when it finishes.
    pub id: String,
    /// search, transcript, summary, list, file, document, tool or rewrite.
    pub kind: String,
    /// What it was about, on one short line: the words searched, a meeting's title, a file name, a tool.
    pub target: String,
    /// How many hits or items came back (a search, a list).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub count: Option<usize>,
    /// Tokens it added to the answer (0 when not known).
    #[serde(default)]
    pub tokens: usize,
    /// running, done, failed, or limit (refused because the answer reached a limit: its room, or too many calls at once).
    pub status: String,
}

/// A meeting kept out of AI (`ContextReport.private_meetings`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PrivateMeeting {
    pub id: String,
    pub title: String,
}

/// What a new chat would be drawn against: the default model's window and the budget of
/// a depth for it (the same rule as [`ContextReport`], before any chat exists).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ContextBudget {
    pub depth: String,
    pub budget: usize,
    pub window: usize,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct WorkspaceMessage {
    pub id: i64,
    pub chat_id: String,
    pub role: String,
    pub content: String,
    pub model: Option<String>,
    pub citations: Vec<WorkspaceCitation>,
    pub context: Option<ContextReport>,
    pub input_tokens: i64,
    pub output_tokens: i64,
    pub created_at: i64,
}

/// `list_chat_meeting_prefs`: the explicit choice for one meeting.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct MeetingPref {
    pub meeting_id: String,
    pub included: bool,
}

/// `list_chat_item_prefs`: a pinned or excluded item of one chat. `kind` is
/// meeting, document, folder or talking_point; `pref` is "pin" or "exclude".
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ItemPref {
    pub kind: String,
    pub ref_id: String,
    pub pref: String,
    /// The item's name (a document's name, a meeting's title ...), empty when it is gone.
    #[serde(default)]
    pub title: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SkippedFile {
    /// The folder the file is in (the library row to open).
    #[serde(default)]
    pub folder_id: String,
    pub path: String,
    pub reason: String,
    /// With `reason`: the code and values of NexQ's own sentence (the window shows it in its own language).
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub reason_code: String,
    #[serde(default, skip_serializing_if = "serde_json::Map::is_empty")]
    pub reason_params: serde_json::Map<String, serde_json::Value>,
}

/// What the index holds of one Library folder: how many of its files, and when it was last brought up to date.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct FolderIndexInfo {
    pub folder_id: String,
    /// Files indexed (not the ones skipped or that failed).
    pub files: usize,
    pub indexed_at: Option<i64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct IndexStatus {
    pub workspace_id: String,
    /// idle, indexing or paused.
    pub state: String,
    pub done: usize,
    pub total: usize,
    pub passages: i64,
    pub skipped: Vec<SkippedFile>,
    pub last_indexed_at: Option<i64>,
    /// Each folder of the workspace: its indexed files and when it was last updated.
    #[serde(default)]
    pub folders: Vec<FolderIndexInfo>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct IndexProgressEvent {
    pub workspace_id: String,
    pub done: usize,
    pub total: usize,
    pub current: Option<String>,
    pub skipped: usize,
}

// ── the events of one answer: the emitting code builds these, the contract fixtures too ──

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatStartEvent {
    pub chat_id: String,
    pub request_id: String,
    pub model: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatTokenEvent {
    pub chat_id: String,
    pub request_id: String,
    pub token: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatContextEvent {
    pub chat_id: String,
    pub request_id: String,
    pub report: ContextReport,
}

/// `workspace_chat_step`: a step of the running answer began or ended (same `step.id`).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatStepEvent {
    pub chat_id: String,
    pub request_id: String,
    pub step: ChatStep,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatEndEvent {
    pub chat_id: String,
    pub request_id: String,
    pub message: WorkspaceMessage,
    pub cancelled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatErrorEvent {
    pub chat_id: String,
    pub request_id: String,
    pub error: String,
    /// Set when `error` is a coded message (`UserError`): the window shows it in its own language.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub code: String,
    #[serde(default, skip_serializing_if = "serde_json::Map::is_empty")]
    pub params: serde_json::Map<String, serde_json::Value>,
    pub error_kind: String,
    /// With `access_changed`: "deleted" or "moved".
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error_detail: Option<String>,
}
