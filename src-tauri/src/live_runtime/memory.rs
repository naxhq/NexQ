//! Memory suggestions for a finished meeting: one call per chunk of the
//! transcript (a long meeting is split to fit the budget), proposals merged,
//! stored as `suggested` and never as `saved`.

use crate::ai_runs::AiPurpose;
use crate::live_common::{estimate_tokens, similarity};
use crate::user_error::UserError;
use crate::live_notes::prompts::OutputLanguage;
use crate::live_runtime::llm::Selection;
use crate::live_runtime::{LiveRuntimes, Deps};
use crate::workspace::types::{MemoryCreate, MemoryItem};
use crate::workspace_memory::{suggest_memory, DropWhy, MemLine, MemoryConfig, MemoryInput, Proposal, MAX_SUGGESTIONS};
use serde_json::json;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};

use crate::llm::provider::CancelToken;

/// Suggestion runs in flight, so a deleted or moved meeting, or a switch turned off,
/// can cancel the call that is running instead of waiting for its result to be dropped.
struct RunEntry {
    id: u64,
    meeting: String,
    workspace: String,
    automatic: bool,
    cancel: Arc<CancelToken>,
}

static RUNS: Mutex<Vec<RunEntry>> = Mutex::new(Vec::new());
static NEXT_RUN: AtomicU64 = AtomicU64::new(1);

struct RunGuard(u64);

impl Drop for RunGuard {
    fn drop(&mut self) {
        if let Ok(mut r) = RUNS.lock() {
            r.retain(|e| e.id != self.0);
        }
    }
}

fn register_run(meeting: &str, workspace: &str, automatic: bool, cancel: Arc<CancelToken>) -> RunGuard {
    let id = NEXT_RUN.fetch_add(1, Ordering::SeqCst);
    if let Ok(mut r) = RUNS.lock() {
        r.push(RunEntry { id, meeting: meeting.to_string(), workspace: workspace.to_string(), automatic, cancel });
    }
    RunGuard(id)
}

/// Cancel every run for which `stop(meeting, workspace, automatic)` says so.
pub(crate) fn cancel_runs_where(stop: impl Fn(&str, &str, bool) -> bool) {
    if let Ok(r) = RUNS.lock() {
        for e in r.iter().filter(|e| stop(&e.meeting, &e.workspace, e.automatic)) {
            e.cancel.cancel();
        }
    }
}

/// Register a run (tests drive the central cancel rule with one).
#[cfg(test)]
pub(crate) fn register_test_run(meeting: &str, workspace: &str, automatic: bool) -> (Arc<CancelToken>, impl Drop) {
    let token = Arc::new(CancelToken::new());
    let guard = register_run(meeting, workspace, automatic, token.clone());
    (token, guard)
}

/// The meeting was deleted or moved (or its access changed): its suggestion runs stop.
pub fn cancel_runs_of_meeting(meeting_id: &str) {
    if let Ok(r) = RUNS.lock() {
        for e in r.iter().filter(|e| e.meeting == meeting_id) {
            e.cancel.cancel();
        }
    }
}

/// The workspace's "suggest memory" switch went off (or it was archived or deleted):
/// the runs nobody asked for stop. A person's own request is not touched.
pub fn cancel_automatic_runs_of(workspace_id: &str) {
    if let Ok(r) = RUNS.lock() {
        for e in r.iter().filter(|e| e.automatic && e.workspace == workspace_id) {
            e.cancel.cancel();
        }
    }
}

/// Longest transcript chunk sent in one call (tokens) and most chunks per meeting.
pub const CHUNK_TOKENS: u32 = 10_000;
pub const MAX_CHUNKS: usize = 4;

/// Splits lines into chunks of at most `budget` tokens; a meeting needing more
/// than `max_chunks` keeps its start and end (the middle is dropped).
pub fn chunk_lines(lines: &[MemLine], budget: u32, max_chunks: usize) -> Vec<Vec<MemLine>> {
    let mut chunks: Vec<Vec<MemLine>> = Vec::new();
    let mut cur: Vec<MemLine> = Vec::new();
    let mut used = 0u32;
    for l in lines {
        let t = estimate_tokens(&l.text) + 8;
        if used + t > budget && !cur.is_empty() {
            chunks.push(std::mem::take(&mut cur));
            used = 0;
        }
        used += t;
        cur.push(l.clone());
    }
    if !cur.is_empty() {
        chunks.push(cur);
    }
    if chunks.len() > max_chunks {
        let tail = max_chunks / 2;
        let head = max_chunks - tail;
        let n = chunks.len();
        let mut kept: Vec<Vec<MemLine>> = chunks.drain(..head).collect();
        let mut rest = chunks;
        kept.extend(rest.split_off(rest.len() - tail));
        let _ = n;
        return kept;
    }
    chunks
}

fn merge(all: Vec<Proposal>) -> Vec<Proposal> {
    let mut out: Vec<Proposal> = Vec::new();
    for p in all {
        let both = format!("{}. {}", p.title, p.text);
        if out.iter().any(|o| o.kind == p.kind && similarity(&format!("{}. {}", o.title, o.text), &both) >= 0.8) {
            continue;
        }
        if out.len() < MAX_SUGGESTIONS {
            out.push(p);
        }
    }
    out
}

impl LiveRuntimes {
    /// How the last automatic suggestion run of the workspace ended when it added nothing: it failed, it was skipped
    /// (with the reason) or it read the meeting and found nothing new. None when the last one added suggestions or the
    /// note was dismissed.
    pub fn memory_auto_run(&self, workspace_id: &str) -> Option<AutoRun> {
        auto_run(self.deps(), workspace_id)
    }

    /// The person dismissed the note about an automatic run.
    pub fn dismiss_memory_auto_run(&self, workspace_id: &str) {
        clear_auto_run(self.deps(), workspace_id);
    }

    /// `suggest_memory(workspaceId, meetingId)`: only after the meeting ended.
    pub async fn suggest_memory(&self, workspace_id: &str, meeting_id: &str) -> Result<Vec<MemoryItem>, UserError> {
        suggest(self.deps(), workspace_id, meeting_id, None).await
    }

    /// [`Self::suggest_memory`] for the person's own click: a meeting kept out of AI is read only when
    /// `confirm_private` says the window asked first and they said yes.
    pub async fn suggest_memory_asked(&self, workspace_id: &str, meeting_id: &str, confirm_private: bool) -> Result<Vec<MemoryItem>, UserError> {
        suggest_with(self.deps(), workspace_id, meeting_id, None, confirm_private).await
    }

    /// After a start of the app: the automatic runs that were still waiting out their 30 s when it closed carry on,
    /// the wait counted from the end of their meeting. Every check runs again, so a meeting kept out of AI since
    /// is still not read. A resumed run waits at least [`RESUME_MIN_WAIT`], so the window has told the app which AI
    /// is active before the run picks its model. Needs a Tokio runtime.
    pub fn resume_memory_runs(&self) {
        resume_pending(&Arc::new(self.deps().clone()), RESUME_MIN_WAIT);
    }

    /// [`Self::resume_memory_runs`] with another floor for the wait (tests use none).
    #[cfg(test)]
    pub(crate) fn resume_memory_runs_after(&self, min_wait: std::time::Duration) {
        resume_pending(&Arc::new(self.deps().clone()), min_wait);
    }
}

/// The least a resumed run waits after the app starts: the window sets the active AI provider and model a moment
/// after the app is up, and a run that picked its model before that would use the wrong one.
pub const RESUME_MIN_WAIT: std::time::Duration = std::time::Duration::from_secs(20);

/// `cap`: the most tokens the calls may send (automatic runs follow the notes cap; a person asking is not capped).
pub async fn suggest(deps: &Deps, workspace_id: &str, meeting_id: &str, cap: Option<u64>) -> Result<Vec<MemoryItem>, UserError> {
    suggest_with(deps, workspace_id, meeting_id, cap, false).await
}

/// Whether a meeting kept out of AI may be read for memory: only a person asking (no `cap`) who said yes in the window.
fn private_allowed(cap: Option<u64>, confirm_private: bool) -> bool {
    cap.is_none() && confirm_private
}

/// How a run ended.
#[derive(Debug)]
pub enum RunEnd {
    /// Suggestions were stored (at least one).
    Found(Vec<MemoryItem>),
    /// The AI read the meeting and nothing in it was new or worth keeping.
    NothingNew,
    /// Nothing was sent, and the person is told why (a meeting kept out of AI, no transcript).
    Skipped(UserError),
    /// Consent ended on the way (the switch went off, the meeting was moved or deleted): the result was dropped.
    Stopped,
}

/// [`suggest`] with the person's yes for a meeting kept out of AI. An automatic run (`cap` set) never reads one.
/// A skip (a meeting with no transcript, one kept out of AI) is an error here, so a caller is told why.
pub async fn suggest_with(deps: &Deps, workspace_id: &str, meeting_id: &str, cap: Option<u64>, confirm_private: bool) -> Result<Vec<MemoryItem>, UserError> {
    match run(deps, workspace_id, meeting_id, cap, confirm_private).await? {
        RunEnd::Found(items) => Ok(items),
        RunEnd::Skipped(why) => Err(why),
        RunEnd::NothingNew | RunEnd::Stopped => Ok(Vec::new()),
    }
}

/// An item the model wrote that could not be used because of its shape (not because it was already saved or repeated).
fn bad_drop(why: &DropWhy) -> bool {
    matches!(why, DropWhy::BadKind | DropWhy::Empty | DropWhy::NoSource | DropWhy::SourceOutsideMeeting)
}

/// A factory that found no AI model says so with the app's own sentence: keep its code, so the window translates it.
fn no_ai_or_raw(message: String) -> UserError {
    if message == UserError::new("ai.noProviderSelected").message {
        UserError::new("ai.noProviderSelected")
    } else {
        UserError::from(message)
    }
}

/// One run: reads the meeting in chunks and stores what the model proposes as `suggested`.
async fn run(deps: &Deps, workspace_id: &str, meeting_id: &str, cap: Option<u64>, confirm_private: bool) -> Result<RunEnd, UserError> {
    if (deps.live_meeting)().as_deref() == Some(meeting_id) {
        return Err(UserError::new("live.memoryAfterEnd"));
    }
    // A run nobody asked for (`cap` is set) needs the workspace's switch on when each
    // call is sent and again when its result is saved; a person asking is consent enough.
    let automatic = cap.is_some();
    // A meeting kept out of AI is read by a model only when a person asked and said yes in the window; the
    // automatic run after a meeting never reads one, and says so on the Memory page.
    if deps.db.meeting_ai_private(meeting_id) && !private_allowed(cap, confirm_private) {
        return if automatic { Ok(RunEnd::Skipped(UserError::new("live.memorySkippedPrivate"))) } else { Err(UserError::from(crate::ai_privacy::NEEDS_OK)) };
    }
    // A meeting filed in no workspace has nowhere for memory to go: refused before any call.
    if !deps.db.meeting_is_filed(meeting_id) {
        return Err(UserError::new("live.memoryNotFiled"));
    }
    // The workspace asked about must be the meeting's home, now and again when saving.
    if deps.db.meeting_home(meeting_id).as_deref() != Some(workspace_id) {
        return Err(UserError::new("live.memoryWrongWorkspace"));
    }
    if automatic && !deps.db.suggest_flag(workspace_id) {
        return Ok(RunEnd::Stopped);
    }
    let (lines, len_ms) = deps.db.meeting_lines(meeting_id);
    if lines.is_empty() {
        return Ok(RunEnd::Skipped(UserError::new("live.memorySkippedNoTranscript")));
    }
    let saved = deps.db.saved_memory(workspace_id);
    let settings: crate::live_runtime::settings::MemorySettings =
        deps.db.kv_get(crate::live_runtime::settings::MEMORY_KEY).and_then(|j| serde_json::from_str(&j).ok()).unwrap_or_default();
    let selection = Selection { provider: settings.provider.clone(), model: settings.model.clone(), effort: settings.effort.clone() };
    // resolved again before every chunk: a provider or model that changed applies to the next call
    let slot = crate::live_runtime::llm::SwapLlm::new(deps.factory.clone(), AiPurpose::Memory, meeting_id, selection).map_err(no_ai_or_raw)?;
    let stop = slot.stop_token();
    let _registered = register_run(meeting_id, workspace_id, automatic, stop.clone());
    let mut proposals: Vec<Proposal> = Vec::new();
    let mut last_err: Option<UserError> = None;
    let mut ok_calls = 0;
    let mut readable_calls = 0;
    let mut unusable = 0usize;
    let mut sent: u64 = 0;
    for chunk in chunk_lines(&lines, CHUNK_TOKENS, MAX_CHUNKS) {
        let chunk_tokens: u64 = chunk.iter().map(|l| u64::from(estimate_tokens(&l.text)) + 8).sum();
        if let Some(cap) = cap {
            if sent + chunk_tokens > cap {
                last_err = Some(UserError::new("live.memoryCapReached"));
                break;
            }
        }
        sent += chunk_tokens;
        // Every run needs the meeting to still exist and still be filed here; only a run
        // nobody asked for also needs the workspace's switch.
        if stop.is_cancelled()
            || (automatic && !deps.db.suggest_flag(workspace_id))
            || deps.db.meeting_home(meeting_id).as_deref() != Some(workspace_id)
            || (deps.db.meeting_ai_private(meeting_id) && !private_allowed(cap, confirm_private))
            || deps.deleted.lock().unwrap().contains(meeting_id)
        {
            return Ok(RunEnd::Stopped); // consent ended: nothing more is sent
        }
        let input = MemoryInput {
            lines: chunk,
            meeting_len_ms: len_ms,
            // notes text never enters another prompt
            notes_outline: None,
            saved: saved.clone(),
            language: OutputLanguage::Meeting,
        };
        match suggest_memory(&*slot, &input, &MemoryConfig::default()).await {
            Ok(o) => {
                ok_calls += 1;
                if !o.suggestions.unreadable {
                    readable_calls += 1;
                }
                if o.suggestions.unreadable || !o.suggestions.dropped.is_empty() {
                    // reasons only, never the words of the meeting
                    log::info!(
                        "Memory suggestions for meeting {meeting_id}: {} usable, {} dropped [{}], answer readable: {}",
                        o.suggestions.proposals.len(),
                        o.suggestions.dropped.len(),
                        o.suggestions.dropped.iter().map(|(_, why)| format!("{why:?}")).collect::<Vec<_>>().join(", "),
                        !o.suggestions.unreadable
                    );
                }
                unusable += o.suggestions.dropped.iter().filter(|(_, why)| bad_drop(why)).count();
                proposals.extend(o.suggestions.proposals);
            }
            Err(e) => {
                let no_provider = e.code == "no_provider";
                last_err = Some(if no_provider { UserError::new("ai.noProviderSelected") } else { UserError::because("live.memoryFailed", e.message) });
                if no_provider {
                    break;
                }
            }
        }
    }
    if stop.is_cancelled() {
        return Ok(RunEnd::Stopped); // cancelled because consent ended: the result is dropped
    }
    if ok_calls == 0 {
        return Err(last_err.unwrap_or_else(|| UserError::new("live.memoryFailedPlain")));
    }
    // The model answered, but never in a shape that holds suggestions: shown as a failure, not as "nothing new".
    if readable_calls == 0 {
        return Err(UserError::new("live.memoryUnreadable"));
    }
    if deps.deleted.lock().unwrap().contains(meeting_id) {
        return Ok(RunEnd::Stopped);
    }
    let merged = merge(proposals);
    if merged.is_empty() {
        // Every item the model wrote was thrown away for lacking a kind, a text or a time in the meeting.
        if unusable > 0 {
            return Err(UserError::new("live.memoryUnusable"));
        }
        return Ok(RunEnd::NothingNew);
    }
    let items: Vec<MemoryCreate> = merged
        .into_iter()
        .map(|p| MemoryCreate {
            workspace_id: workspace_id.to_string(),
            kind: p.kind.as_str().to_string(),
            title: p.title,
            text: p.text,
            source_meeting: Some(meeting_id.to_string()),
            source_ms: Some(p.source_ms as i64),
            status: Some("suggested".into()),
            unsupported: p.unsupported,
        })
        .collect();
    // one transaction that re-checks the meeting and its home
    let stored = deps.db.save_suggestions(meeting_id, workspace_id, items, automatic);
    if stored.is_empty() {
        return Ok(RunEnd::Stopped);
    }
    deps.emitter.emit("memory_changed", json!({"workspace_id": workspace_id}));
    Ok(RunEnd::Found(stored))
}

/// How an automatic run that added nothing ended.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AutoKind {
    /// It did not work (a provider error, an answer that could not be read, the token cap).
    #[default]
    Failed,
    /// Nothing was sent, for a reason the person can act on (kept out of AI, no AI model, no transcript).
    Skipped,
    /// It worked, and the meeting held nothing new to remember.
    NothingNew,
}

/// The last automatic suggestion run of a workspace that added nothing, kept so the Memory page can say why
/// (the run happens with nobody looking).
#[derive(Debug, Clone, PartialEq, serde::Serialize, serde::Deserialize)]
pub struct AutoRun {
    pub meeting_id: String,
    /// Older notes saved before skips and quiet runs were kept are failures.
    #[serde(default)]
    pub kind: AutoKind,
    /// What happened, in English.
    pub reason: String,
    /// With `reason`: the code and values of NexQ's own sentence (the window shows it in its own
    /// language; a provider's words stay in a value).
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub reason_code: String,
    #[serde(default, skip_serializing_if = "serde_json::Map::is_empty")]
    pub reason_params: serde_json::Map<String, serde_json::Value>,
    /// When it ended (RFC 3339).
    pub at: String,
}

/// The longest reason kept (a provider can answer with a page of text).
const AUTO_REASON_CHARS: usize = 300;

fn auto_run_key(workspace_id: &str) -> String {
    format!("memory_auto_run:{workspace_id}")
}

/// The last automatic run of this workspace that added nothing, until a later one adds suggestions or the person dismisses it.
pub fn auto_run(deps: &Deps, workspace_id: &str) -> Option<AutoRun> {
    deps.db.kv_get(&auto_run_key(workspace_id)).and_then(|j| serde_json::from_str(&j).ok())
}

fn record_auto_run(deps: &Deps, workspace_id: &str, meeting_id: &str, kind: AutoKind, reason: &UserError) {
    // a provider can answer with a page of text: its words are cut (as a value when the sentence is NexQ's own)
    let cut = |s: &str| -> String { s.trim().chars().take(AUTO_REASON_CHARS).collect() };
    let reason = if reason.code.is_empty() {
        UserError::raw(cut(&reason.message))
    } else {
        reason.params.iter().fold(UserError::new(&reason.code), |e, (k, v)| match v {
            serde_json::Value::String(s) => e.with(k, cut(s)),
            other => e.with(k, other.clone()),
        })
    };
    let note = AutoRun {
        meeting_id: meeting_id.to_string(),
        kind,
        reason: reason.message,
        reason_code: reason.code,
        reason_params: reason.params,
        at: chrono::Utc::now().to_rfc3339(),
    };
    if let Ok(j) = serde_json::to_string(&note) {
        if deps.db.kv_set(&auto_run_key(workspace_id), &j).is_ok() {
            deps.emitter.emit("memory_changed", json!({"workspace_id": workspace_id}));
        }
    }
}

/// Forgets the recorded note (the person dismissed it, or a later automatic run added suggestions).
pub fn clear_auto_run(deps: &Deps, workspace_id: &str) {
    if auto_run(deps, workspace_id).is_some() && deps.db.kv_set(&auto_run_key(workspace_id), "").is_ok() {
        deps.emitter.emit("memory_changed", json!({"workspace_id": workspace_id}));
    }
}

/// What an automatic run does with its end. Every end is in the log; one that added nothing is also kept for the
/// Memory page, so a run that did nothing is never invisible. A failure is a warning in the log.
fn finish_auto_run(deps: &Deps, workspace_id: &str, meeting_id: &str, result: Result<RunEnd, UserError>) {
    match result {
        Ok(RunEnd::Found(items)) => {
            log::info!("Automatic memory suggestions for meeting {meeting_id}: {} suggested", items.len());
            clear_auto_run(deps, workspace_id);
        }
        Ok(RunEnd::NothingNew) => {
            log::info!("Automatic memory suggestions for meeting {meeting_id}: nothing new to remember");
            record_auto_run(deps, workspace_id, meeting_id, AutoKind::NothingNew, &UserError::new("live.memoryNothingNew"));
        }
        Ok(RunEnd::Skipped(why)) => {
            log::info!("Automatic memory suggestions for meeting {meeting_id} were skipped: {why}");
            record_auto_run(deps, workspace_id, meeting_id, AutoKind::Skipped, &why);
        }
        Ok(RunEnd::Stopped) => {
            log::info!("Automatic memory suggestions for meeting {meeting_id} stopped: the switch, the meeting or its place changed");
        }
        // a refusal for a meeting kept out of AI is the person's choice, not a fault
        Err(e) if e.is("privacy.refusal") || e.is("privacy.needsOk") => {
            log::info!("Automatic memory suggestions for meeting {meeting_id} were skipped: the meeting is kept out of AI");
            record_auto_run(deps, workspace_id, meeting_id, AutoKind::Skipped, &UserError::new("live.memorySkippedPrivate"));
        }
        // no AI model is a thing the person can fix, not a fault: said as a skip
        Err(e) if e.is("ai.noProviderSelected") => {
            log::info!("Automatic memory suggestions for meeting {meeting_id} were skipped: {e}");
            record_auto_run(deps, workspace_id, meeting_id, AutoKind::Skipped, &e);
        }
        Err(e) => {
            log::warn!("Automatic memory suggestions failed for meeting {meeting_id}: {e}");
            record_auto_run(deps, workspace_id, meeting_id, AutoKind::Failed, &e);
        }
    }
}

fn pending_key(meeting_id: &str) -> String {
    format!("memory_auto_pending:{meeting_id}")
}

const PENDING_PREFIX: &str = "memory_auto_pending:";

/// A pending run older than this is not resumed (the meeting is long past; the person can ask from it).
const PENDING_MAX_AGE_MS: i64 = 7 * 24 * 3_600_000;

fn now_ms() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

/// One automatic run: waits, then reads the switch and the meeting's place again and runs. The run is remembered
/// until it has an end (see [`auto_suggest_after`]).
fn spawn_auto_run(deps: Arc<Deps>, meeting_id: String, delay: std::time::Duration) {
    tokio::spawn(async move {
        tokio::time::sleep(delay).await;
        let key = pending_key(&meeting_id);
        if let Some(home) = deps.db.meeting_home(&meeting_id) {
            if deps.db.suggest_flag(&home) {
                let cap = deps
                    .db
                    .kv_get(crate::live_runtime::settings::NOTETAKER_KEY)
                    .and_then(|j| serde_json::from_str::<crate::live_runtime::settings::NotetakerSettings>(&j).ok())
                    .map(|n| n.cap)
                    .unwrap_or(crate::live_runtime::settings::DEFAULT_CAP);
                let result = run(&deps, &home, &meeting_id, Some(cap), false).await;
                finish_auto_run(&deps, &home, &meeting_id, result);
            }
        }
        // it has its end (or has nothing to do): no restart needs to carry it on
        if deps.db.kv_get(&key).is_some_and(|v| !v.is_empty()) {
            let _ = deps.db.kv_set(&key, "");
        }
    });
}

/// After a meeting: suggest on its own when the workspace turned it on. The run is remembered until it ends,
/// so quitting NexQ during the wait does not lose it.
pub fn auto_suggest_after(deps: Arc<Deps>, meeting_id: String, delay: std::time::Duration) {
    if let Some(home) = deps.db.meeting_home(&meeting_id) {
        if deps.db.suggest_flag(&home) {
            let _ = deps.db.kv_set(&pending_key(&meeting_id), &now_ms().to_string());
        }
    }
    spawn_auto_run(deps, meeting_id, delay);
}

/// Runs remembered by [`auto_suggest_after`] that never reached an end (NexQ closed first) start again, the wait
/// counted from the end of the meeting (but never shorter than `min_wait` from now); the checks of any run are made again.
pub fn resume_pending(deps: &Arc<Deps>, min_wait: std::time::Duration) {
    for (key, value) in deps.db.kv_prefix(PENDING_PREFIX) {
        let Some(meeting_id) = key.strip_prefix(PENDING_PREFIX) else { continue };
        // "" = already finished
        let Ok(ended_ms) = value.trim().parse::<i64>() else { continue };
        let age = (now_ms() - ended_ms).max(0);
        if age > PENDING_MAX_AGE_MS {
            let _ = deps.db.kv_set(&key, "");
            continue;
        }
        let wait = crate::live_runtime::AUTO_AI_GRACE.saturating_sub(std::time::Duration::from_millis(age as u64)).max(min_wait);
        log::info!("Automatic memory suggestions for meeting {meeting_id} carry on after a restart");
        spawn_auto_run(deps.clone(), meeting_id.to_string(), wait);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn lines(n: usize) -> Vec<MemLine> {
        (0..n).map(|i| MemLine { ms: i as u64 * 1000, speaker: "Them".into(), text: format!("line {i} {}", "word ".repeat(50)) }).collect()
    }

    #[test]
    fn short_meeting_is_one_chunk_long_one_is_split_and_bounded() {
        assert_eq!(chunk_lines(&lines(20), CHUNK_TOKENS, MAX_CHUNKS).len(), 1);
        let long = lines(2_000);
        let chunks = chunk_lines(&long, CHUNK_TOKENS, MAX_CHUNKS);
        assert_eq!(chunks.len(), MAX_CHUNKS);
        assert_eq!(chunks[0][0].ms, 0);
        assert_eq!(chunks.last().unwrap().last().unwrap().ms, 1_999_000);
        for c in &chunks {
            let t: u32 = c.iter().map(|l| estimate_tokens(&l.text) + 8).sum();
            assert!(t <= CHUNK_TOKENS + 100);
        }
        assert!(chunk_lines(&[], 100, 4).is_empty());
    }
}
