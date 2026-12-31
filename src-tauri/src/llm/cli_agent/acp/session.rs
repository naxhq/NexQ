//! `AcpSession`: one persistent, hidden ACP agent process (`agy acp`)
//! behind the same [`SessionHandle`] seam as `ClaudeSession`.
//!
//! Same shape as `session.rs`: three threads own the pipes (stdin writer fed by
//! a channel, stdout reader, stderr reader keeping a short tail for crash
//! reasons) and turns are serialized FIFO by a fair `tokio` mutex around the
//! event receiver. Differences that come from the protocol:
//!
//! - Every stdout line is JSON-RPC. Responses and `session/update`
//!   notifications go to the event channel in order, so a turn sees all its
//!   updates before the `session/prompt` response.
//! - The agent sends requests too. `session/request_permission` is answered
//!   right on the reader thread from the pure policy in [`super::permission`]
//!   (only MCP tools are ever allowed); any other request (`fs/*`,
//!   `terminal/*`, ...) gets a JSON-RPC "Method not found" so the agent never
//!   waits for a reply that never comes.
//! - Fail closed: Antigravity auto-allows some tools without asking (a read or
//!   a write in its working directory, a web search). Each tool call id is
//!   approved, refused or never asked about (answers are cleared per turn). A
//!   call that completes without approval, a never-asked one that runs after
//!   its announcement or fails, a refused one that completes, or an approved
//!   one that carries another tool's name, kills the process and fails the
//!   turn; so does a built-in tool left announced and never asked about.
//! - There is no "append without a model call": `append_context` queues the
//!   text and the next `ask` sends it in front of its prompt.
//! - The system prompt travels in `session/new`'s `_meta` when the agent
//!   advertises it (Antigravity), in the agent's own config when the launch
//!   says so (OpenCode, see [`super::opencode`]), else as an `## Instructions`
//!   block in front of the first prompt.
//! - [`AcpProfile`] (`profile.rs`) holds what differs per agent: OpenCode
//!   enforces NexQ's allow-list in its own config and never asks for the
//!   tools it allows, names MCP tools `<server>_<tool>`, switches models with
//!   `session/set_config_option` and takes images.

use super::permission::{self, PermissionPolicy};
use super::profile::AcpProfile;
use super::protocol::{self as acp, AgentInit, Incoming, RpcError, Update};
use crate::llm::cli_agent::command::{configure_command_with, sandbox_dir};
use crate::llm::cli_agent::manager::{OnDelta, SessionHandle};
use crate::llm::cli_agent::process_tree::ProcessTree;
use crate::llm::cli_agent::protocol::{AgentErrorKind, ImageAttachment, ToolResult, TurnResult};
use crate::llm::cli_agent::session::{
    encode_activity, encode_tool_result, strip_marker, AgentError, SessionTimeouts, THINKING_SIGNAL,
};
use crate::llm::provider::CancelToken;
use async_trait::async_trait;
use serde_json::Value;
use std::collections::{HashMap, HashSet, VecDeque};
use std::io::{BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{mpsc as std_mpsc, Arc, Mutex};
use std::time::{Duration, Instant};
use tokio::sync::{mpsc, Mutex as AsyncMutex, OwnedMutexGuard};

/// Longest stderr line kept for a crash message (OpenCode prints whole objects).
const STDERR_LINE_CHARS: usize = 300;

/// `line` cut to [`STDERR_LINE_CHARS`] characters, with an ellipsis when it was longer.
fn cap_line(line: &str) -> String {
    match line.char_indices().nth(STDERR_LINE_CHARS) {
        Some((end, _)) => format!("{}...", &line[..end]),
        None => line.to_string(),
    }
}

const CLOSE_GRACE: Duration = Duration::from_secs(2);
/// After the agent logs a failed model call, how long it may take to go on
/// (OpenCode retries a call that failed for a passing reason) before the turn
/// ends with that error.
const STREAM_ERROR_GRACE: Duration = Duration::from_secs(25);
/// However often OpenCode retries, a turn that has been failing for this long since
/// its first failed model call ends with that error.
const STREAM_ERROR_MAX: Duration = Duration::from_secs(60);
const STDERR_TAIL_LINES: usize = 20;

/// Env vars removed from the child on top of the Claude ones
/// (`command::STRIPPED_ENV`): an API key or a Vertex/ADC switch in NexQ's
/// environment must never turn a subscription session into paid API billing.
pub const ACP_STRIPPED_ENV: [&str; 8] = [
    "GEMINI_API_KEY",
    "GOOGLE_API_KEY",
    "GOOGLE_GENAI_USE_VERTEXAI",
    "GOOGLE_CLOUD_PROJECT",
    "GOOGLE_APPLICATION_CREDENTIALS",
    "OPENAI_API_KEY",
    "OPENAI_BASE_URL",
    "CODEX_API_KEY",
];

/// Everything needed to start one ACP agent.
#[derive(Clone)]
pub struct AcpLaunch {
    /// The executable (`agy.exe`, see `launch::find_agy`).
    pub program: PathBuf,
    pub args: Vec<String>,
    /// The process cwd and the session's `cwd`: an empty folder of NexQ's.
    pub cwd: PathBuf,
    /// Delete `cwd` (with whatever the agent put in it) when the session ends.
    /// Set for a folder made for this one session.
    pub remove_cwd_on_close: bool,
    /// Model id for `session/set_model`; empty keeps the agent's default.
    pub model: String,
    pub system_prompt: String,
    /// `session/new`'s `mcpServers`: `{name, command, args, env:[{name,value}]}`
    /// (stdio) or `{type, name, url, headers}`, NexQ's `nexq_notes` server
    /// included. They hold secrets: never logged.
    pub mcp_servers: Vec<Value>,
    pub policy: PermissionPolicy,
    /// Extra env vars to remove, beyond [`ACP_STRIPPED_ENV`] and the Claude ones.
    pub env_remove: Vec<String>,
    /// Env vars to set on the child. They may hold the agent's config (the
    /// system prompt) and a password: never logged.
    pub env_set: Vec<(String, String)>,
    /// Keep the provider API keys of NexQ's own environment (OpenCode takes
    /// the keys the user gave it that way); by default they are removed so a
    /// subscription session cannot turn into paid API billing.
    pub keep_provider_env: bool,
    /// What differs for this agent.
    pub profile: AcpProfile,
    /// The system prompt is in the agent's own config (`env_set`), so it does
    /// not go in `_meta` or in front of the first prompt.
    pub prompt_in_config: bool,
    /// Effort level (`low`, `high`, ...) to select after the model, when the
    /// agent offers an `effort` option that has it. `None`: the agent's own.
    pub effort: Option<String>,
    /// A session needs a model picked for it: with none, the agent would use
    /// a default of its own (OpenCode: whatever its first provider offers, a
    /// free cloud model or a key from the environment that bills the user).
    /// NexQ never lets it choose, so the session is refused. A probe has none.
    pub require_model: bool,
}

impl std::fmt::Debug for AcpLaunch {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("AcpLaunch")
            .field("program", &self.program)
            .field("args", &self.args)
            .field("cwd", &self.cwd)
            .field("model", &self.model)
            .field("system_prompt_len", &self.system_prompt.len())
            .field("mcp_servers", &format_args!("<redacted, {}>", self.mcp_servers.len()))
            .field("env_remove", &self.env_remove)
            .field("env_set", &format_args!("<redacted, {}>", self.env_set.len()))
            .field("profile", &self.profile)
            .finish()
    }
}

impl AcpLaunch {
    /// A launch with no MCP servers and a policy that allows nothing.
    pub fn new(program: PathBuf, args: Vec<String>, cwd: PathBuf) -> Self {
        Self {
            program,
            args,
            cwd,
            remove_cwd_on_close: false,
            model: String::new(),
            system_prompt: String::new(),
            mcp_servers: Vec::new(),
            policy: PermissionPolicy::deny_all(),
            env_remove: Vec::new(),
            env_set: Vec::new(),
            keep_provider_env: false,
            profile: AcpProfile::Generic,
            prompt_in_config: false,
            effort: None,
            require_model: false,
        }
    }

    /// The `name` of each MCP server, to recognise `mcp_<server>_<tool>` calls.
    fn server_names(&self) -> Vec<String> {
        self.mcp_servers.iter().filter_map(|s| s["name"].as_str().map(str::to_string)).collect()
    }
}

/// Default timeouts: like Claude's, but the first start may take longer
/// (a cold start can be slow), so `init` is 30 s.
pub fn default_timeouts() -> SessionTimeouts {
    SessionTimeouts { init: Duration::from_secs(30), ..SessionTimeouts::default() }
}

enum Event {
    /// The `update` of a `session/update` notification.
    Update(Value),
    Response { id: u64, result: Result<Value, RpcError> },
    /// Any other line: proves the agent is alive for the inactivity watchdog.
    Tick,
}

/// State shared with the pipe threads and turn drivers.
struct Shared {
    child: Mutex<Option<Child>>,
    tree: Mutex<Option<ProcessTree>>,
    /// `None` once closed; dropping the sender closes the child's stdin.
    stdin_tx: Mutex<Option<std_mpsc::Sender<String>>>,
    alive: AtomicBool,
    /// Set by `close`/drop so in-flight turns report a deliberate shutdown.
    closed: AtomicBool,
    stderr_tail: Mutex<VecDeque<String>>,
    stderr_done: AtomicBool,
    exit_status: Mutex<Option<String>>,
    /// Short name of the agent for messages (`agy`).
    label: String,
    /// `toolCallId` -> what NexQ answered to its permission request, this turn.
    /// A call that is not here was never asked about.
    decisions: Mutex<HashMap<String, Decision>>,
    /// A folder made for this session, deleted with the process.
    owned_dir: Option<PathBuf>,
    /// What differs for this agent.
    profile: AcpProfile,
    /// For a profile whose agent enforces the allow-list itself: the policy,
    /// to tell an allowed MCP call (which it never asks about) from the rest.
    config_policy: Option<Arc<PermissionPolicy>>,
    /// Failed model calls the agent logged on stderr (OpenCode's `stream
    /// error` line), newest last. OpenCode then retries or waits silently, and
    /// the ACP connection says nothing about it. A turn subscribes before its
    /// prompt is sent, so an error that comes at once is not lost.
    stream_errors: tokio::sync::watch::Sender<Option<String>>,
}

impl Shared {
    /// Does the agent's own config approve this call (by the name it
    /// announced it under)? An allowed MCP tool of a config-enforced agent, or
    /// a tool that touches nothing. Never true for the other profiles.
    fn config_approved(&self, name: &str) -> bool {
        if name.is_empty() {
            return false;
        }
        self.profile.inert_tools().contains(&name)
            || (self.profile.config_enforced()
                && self.config_policy.as_ref().is_some_and(|p| p.allows_opencode_call(name)))
    }

    /// Start watching failed model calls for a new turn: what was logged before
    /// it is forgotten, and everything logged from here on reaches the receiver.
    fn watch_stream_errors(&self) -> tokio::sync::watch::Receiver<Option<String>> {
        self.stream_errors.send_modify(|latest| *latest = None);
        self.stream_errors.subscribe()
    }

    fn send_line(&self, line: String) -> bool {
        match self.stdin_tx.lock().unwrap().as_ref() {
            Some(tx) => tx.send(line).is_ok(),
            None => false,
        }
    }

    /// Readable reason for an unexpected exit: exit status + last stderr lines.
    fn crash_reason(&self) -> String {
        if self.closed.load(Ordering::SeqCst) {
            return "session closed".to_string();
        }
        let status = self.exit_status.lock().unwrap().clone().unwrap_or_else(|| "pipe closed".to_string());
        let tail: Vec<String> = self.stderr_tail.lock().unwrap().iter().cloned().collect();
        if tail.is_empty() {
            format!("{} exited unexpectedly ({status})", self.label)
        } else {
            format!("{} exited unexpectedly ({status}): {}", self.label, tail.join(" | "))
        }
    }

    /// The error for a dead process: `Crashed`, unless stderr names a known
    /// cause (not logged in, out of quota), which keeps its own kind.
    fn crash_error(&self) -> AgentError {
        let reason = self.crash_reason();
        match acp::classify_acp_error(None, &reason) {
            AgentErrorKind::NotLoggedIn => AgentError::Cli(AgentErrorKind::NotLoggedIn, reason),
            AgentErrorKind::RateLimited => AgentError::Cli(AgentErrorKind::RateLimited, reason),
            _ => AgentError::Crashed(reason),
        }
    }

    /// End the process and everything it started, and delete its own folder.
    fn kill_process(&self) {
        let child = self.child.lock().unwrap().take();
        let tree = self.tree.lock().unwrap().take();
        match (child, tree) {
            (Some(mut child), Some(tree)) => tree.kill(&mut child),
            (Some(mut child), None) => {
                let _ = child.kill();
                let _ = child.wait();
            }
            (None, _) => return,
        }
        if let Some(dir) = &self.owned_dir {
            let _ = std::fs::remove_dir_all(dir);
        }
    }

    /// What NexQ answered for this tool call, `None` when it was never asked
    /// (and always for an empty id).
    fn decision(&self, tool_call_id: &str) -> Option<Decision> {
        self.decisions.lock().unwrap().get(tool_call_id).cloned()
    }

    /// Record the answer to a permission request. An answer never gets looser:
    /// a call refused once stays refused, and one approved for a tool is not
    /// approved for another.
    fn record_decision(&self, tool_call_id: &str, tool: &str, allowed: bool) {
        let mut decisions = self.decisions.lock().unwrap();
        match decisions.get_mut(tool_call_id) {
            Some(old) => old.allowed = old.allowed && allowed && old.tool == tool,
            None => {
                decisions.insert(tool_call_id.to_string(), Decision { tool: tool.to_string(), allowed });
            }
        }
    }

    /// Forget last turn's answers (the ids belong to one turn).
    fn clear_decisions(&self) {
        self.decisions.lock().unwrap().clear();
    }

    /// Kill an unresponsive process; `reason` becomes its crash reason.
    fn terminate(&self, reason: &str) {
        log::warn!("{} session unresponsive ({reason}); killing it", self.label);
        *self.exit_status.lock().unwrap() = Some(reason.to_string());
        self.alive.store(false, Ordering::SeqCst);
        self.kill_process();
    }
}

/// NexQ's answer to one permission request.
#[derive(Debug, Clone, PartialEq, Eq)]
struct Decision {
    /// The tool name the request carried.
    tool: String,
    allowed: bool,
}

/// Does this tool update break the rules? `decision` is what NexQ answered
/// for the call's id (`None`: never asked); `initial` is the `tool_call`
/// announcement, as opposed to a `tool_call_update`. `Some(reason)` means the
/// agent ran, or is running, something NexQ did not approve.
///
/// What `agy` 1.5.14 sends (checked live): `tool_call` `in_progress`, then
/// `tool_call_update` `pending`, the permission request, then for a refused
/// call `in_progress` and `failed`. So an announcement may be `in_progress`
/// before any answer; after it, an `in_progress` update needs an answer, and
/// `completed` or `failed` never come without one.
fn tool_breach(decision: Option<&Decision>, info: &acp::ToolCallInfo, initial: bool, config_approved: bool) -> Option<String> {
    let status = info.status.as_deref();
    let shown = if !info.name.is_empty() { info.name.clone() } else { info.title.clone() };
    let shown = if shown.is_empty() { "unknown".to_string() } else { shown };
    match decision {
        Some(d) if d.allowed => {
            // Approved for one tool: an update that names another is not it.
            if !info.name.is_empty() && info.name != d.tool && status != Some("pending") {
                return Some(format!("the agent ran {shown} under the approval of {}", d.tool));
            }
            None
        }
        Some(_) => (status == Some("completed")).then(|| format!("the agent ran {shown} after NexQ refused it")),
        // The agent's own config allows this call and it never asks about it.
        None if config_approved => None,
        None => {
            let ran = match status {
                Some("completed" | "failed") => true,
                Some("in_progress") => !initial,
                _ => false,
            };
            ran.then(|| format!("the agent ran {shown} without NexQ's approval"))
        }
    }
}

fn breach_error(profile: AcpProfile, tool: &str) -> AgentError {
    AgentError::Cli(
        AgentErrorKind::Other,
        format!("{} used its own {tool} tool, which NexQ does not allow. The session was closed.", profile.display()),
    )
}

/// A call that was announced, never asked about and is not an MCP tool: the
/// first one's name, for the turn's end.
fn undecided_builtin(
    announced: &HashSet<String>,
    tool_names: &HashMap<String, String>,
    shared: &Shared,
    servers: &[String],
) -> Option<String> {
    let mut ids: Vec<&String> = announced.iter().filter(|id| shared.decision(id).is_none()).collect();
    ids.sort();
    ids.into_iter().find_map(|id| {
        let name = tool_names.get(id).cloned().unwrap_or_default();
        (acp::split_mcp_tool_name(&name, servers).is_none() && !shared.config_approved(&name))
            .then(|| if name.is_empty() { "unknown".to_string() } else { name })
    })
}

enum TurnMsg {
    Delta(String),
    Tool(crate::llm::cli_agent::protocol::ToolUse),
    ToolDone(ToolResult),
    Thinking,
    Done(Result<TurnResult, AgentError>),
}

pub struct AcpSession {
    model: String,
    shared: Arc<Shared>,
    next_id: AtomicU64,
    /// The FIFO turn lock; the holder owns the current turn's events.
    turn: Arc<AsyncMutex<mpsc::UnboundedReceiver<Event>>>,
    session_id: String,
    /// Ids of the modes `session/new` offered (what Antigravity gives, for the record).
    modes: Vec<String>,
    timeouts: SessionTimeouts,
    /// Text from `append_context`, sent in front of the next prompt.
    pending_context: Mutex<Vec<String>>,
    /// The system prompt, until it has gone out in front of the first prompt
    /// (`None` when it travelled in `session/new` or there is none).
    instructions: Mutex<Option<String>>,
    /// MCP server keys, to name `mcp_<server>_<tool>` calls.
    servers: Arc<Vec<String>>,
    agent: AgentInit,
    models: Vec<(String, String)>,
    profile: AcpProfile,
}

impl AcpSession {
    /// Start the agent, `initialize`, open a session (`session/new`) and select
    /// the model, all within 30 s.
    pub async fn spawn(launch: AcpLaunch) -> Result<AcpSession, AgentError> {
        Self::spawn_with_timeouts(launch, default_timeouts()).await
    }

    /// [`spawn`](Self::spawn) with custom hang guards (tests use short ones).
    pub async fn spawn_with_timeouts(
        launch: AcpLaunch,
        timeouts: SessionTimeouts,
    ) -> Result<AcpSession, AgentError> {
        let servers = Arc::new(launch.server_names());
        let policy = Arc::new(launch.policy.clone().with_servers(&servers));
        let spec = StartSpec::from_launch(&launch, policy);
        let (shared, mut events) = tokio::task::spawn_blocking(move || start_process(spec))
            .await
            .map_err(|e| AgentError::Spawn(format!("spawn task failed: {e}")))??;
        let next_id = AtomicU64::new(1);

        let hello = Handshake {
            cwd: &launch.cwd,
            mcp_servers: &launch.mcp_servers,
            system_prompt: &launch.system_prompt,
            model: &launch.model,
            effort: launch.effort.as_deref().unwrap_or(""),
            profile: launch.profile,
            prompt_in_config: launch.prompt_in_config,
            require_model: launch.require_model,
        };
        let opened = tokio::time::timeout(timeouts.init, handshake(&shared, &mut events, &next_id, &hello))
            .await
            .unwrap_or_else(|_| {
                shared.terminate(&format!("no session within {} s", timeouts.init.as_secs()));
                Err(AgentError::Timeout)
            });
        let opened = match opened {
            Ok(o) => o,
            Err(e) => {
                shared.closed.store(true, Ordering::SeqCst);
                shared.stdin_tx.lock().unwrap().take();
                shared.alive.store(false, Ordering::SeqCst);
                shared.kill_process();
                return Err(e);
            }
        };
        log::info!(
            "{} ACP session {} ready (agent {} {}, model {})",
            shared.label, opened.session.session_id, opened.agent.name, opened.agent.version,
            if launch.model.is_empty() { opened.session.current_model.clone().unwrap_or_default() } else { launch.model.clone() }
        );

        let instructions = (!opened.system_prompt_in_meta && !launch.prompt_in_config && !launch.system_prompt.trim().is_empty())
            .then(|| launch.system_prompt.clone());
        Ok(AcpSession {
            model: launch.model,
            shared,
            next_id,
            turn: Arc::new(AsyncMutex::new(events)),
            session_id: opened.session.session_id,
            modes: opened.session.modes,
            timeouts,
            pending_context: Mutex::new(Vec::new()),
            instructions: Mutex::new(instructions),
            servers,
            agent: opened.agent,
            models: opened.session.models,
            profile: launch.profile,
        })
    }

    /// Queue `text` as context: it goes in front of the next `ask`'s prompt (no
    /// model call now). Fails only when the agent is gone.
    pub async fn append_context(&self, text: &str) -> Result<(), AgentError> {
        if !self.is_alive() {
            return Err(self.shared.crash_error());
        }
        if !text.trim().is_empty() {
            self.pending_context.lock().unwrap().push(text.to_string());
        }
        Ok(())
    }

    /// Ask one question; answer text goes to `on_delta` as it streams,
    /// [`THINKING_SIGNAL`] once if the model thinks before its first text, and
    /// tool use as activity tokens. Turns are FIFO per session. When `cancel`
    /// fires, deltas stop at once, `session/cancel` is sent and this returns
    /// `Err(Cancelled)`; the turn is drained in the background until the
    /// agent answers, and only then may the next turn start.
    pub async fn ask(
        &self,
        prompt: &str,
        on_delta: OnDelta,
        cancel: Arc<CancelToken>,
    ) -> Result<TurnResult, AgentError> {
        self.ask_with_images(prompt, &[], on_delta, cancel).await
    }

    /// [`AcpSession::ask`] with `images` sent along as `image` blocks. Refused
    /// (without sending anything) when the agent did not say it takes images.
    pub async fn ask_with_images(
        &self,
        prompt: &str,
        images: &[ImageAttachment],
        on_delta: OnDelta,
        cancel: Arc<CancelToken>,
    ) -> Result<TurnResult, AgentError> {
        if !images.is_empty() && !(self.profile.sends_images() && self.agent.prompt_image) {
            return Err(AgentError::Cli(
                AgentErrorKind::Other,
                format!("{} can't take images in this session", self.profile.display()),
            ));
        }
        let mut rx = self.start_turn(prompt, images, &cancel).await?;
        // Thinking is reported once, and only before any text.
        let mut quiet = false;
        loop {
            tokio::select! {
                biased;
                _ = cancel.cancelled() => return Err(AgentError::Cancelled),
                msg = rx.recv() => match msg {
                    Some(TurnMsg::Thinking) => {
                        if !quiet {
                            quiet = true;
                            on_delta(THINKING_SIGNAL);
                        }
                    }
                    Some(TurnMsg::Delta(text)) => {
                        quiet = true;
                        on_delta(&text);
                    }
                    Some(TurnMsg::Tool(tool)) => {
                        quiet = true;
                        on_delta(&encode_activity(&tool));
                    }
                    Some(TurnMsg::ToolDone(result)) => on_delta(&encode_tool_result(&result)),
                    Some(TurnMsg::Done(result)) => return result,
                    None => return Err(self.shared.crash_error()),
                },
            }
        }
    }

    pub fn is_alive(&self) -> bool {
        if !self.shared.alive.load(Ordering::SeqCst) {
            return false;
        }
        match self.shared.child.lock().unwrap().as_mut() {
            Some(child) => matches!(child.try_wait(), Ok(None)),
            None => false,
        }
    }

    /// Close stdin, give the process 2 s to exit, then kill it (and anything it
    /// started). Idempotent.
    pub async fn close(&self) {
        self.shared.closed.store(true, Ordering::SeqCst);
        self.shared.stdin_tx.lock().unwrap().take();
        let deadline = Instant::now() + CLOSE_GRACE;
        loop {
            let exited = match self.shared.child.lock().unwrap().as_mut() {
                Some(child) => !matches!(child.try_wait(), Ok(None)),
                None => true,
            };
            if exited || Instant::now() >= deadline {
                break;
            }
            tokio::time::sleep(Duration::from_millis(50)).await;
        }
        self.shared.alive.store(false, Ordering::SeqCst);
        self.shared.kill_process();
    }

    /// The model this session was started with (as configured).
    pub fn model(&self) -> &str {
        &self.model
    }

    /// `(id, name)` of the models `session/new` offered.
    pub fn models(&self) -> &[(String, String)] {
        &self.models
    }

    /// The ids of the modes the agent offered in `session/new`.
    pub fn modes(&self) -> &[String] {
        &self.modes
    }

    /// What `initialize` said about the agent.
    pub fn agent(&self) -> &AgentInit {
        &self.agent
    }

    /// Prompt text: the instructions (once), the queued context, then `prompt`.
    fn compose_prompt(&self, prompt: &str) -> String {
        let mut parts: Vec<String> = Vec::new();
        if let Some(instructions) = self.instructions.lock().unwrap().take() {
            parts.push(format!("## Instructions\n\n{instructions}"));
        }
        parts.append(&mut self.pending_context.lock().unwrap());
        parts.push(prompt.to_string());
        parts.join("\n\n")
    }

    /// Take the turn lock (FIFO), send `session/prompt` and spawn the driver
    /// that forwards this turn's events until its response, holding the lock.
    async fn start_turn(
        &self,
        prompt: &str,
        images: &[ImageAttachment],
        cancel: &CancelToken,
    ) -> Result<mpsc::UnboundedReceiver<TurnMsg>, AgentError> {
        let guard = tokio::select! {
            biased;
            _ = cancel.cancelled() => return Err(AgentError::CancelledBeforeSend),
            guard = self.turn.clone().lock_owned() => guard,
        };
        if cancel.is_cancelled() {
            return Err(AgentError::CancelledBeforeSend);
        }
        if !self.is_alive() {
            return Err(self.shared.crash_error());
        }
        let text = self.compose_prompt(prompt);
        // Tool call ids belong to one turn: last turn's answers do not carry over.
        self.shared.clear_decisions();
        // Under the turn lock and before the prompt is sent: an error logged right after it is seen.
        let errors = self.shared.watch_stream_errors();
        let id = self.next_id.fetch_add(1, Ordering::SeqCst);
        let params = acp::prompt_params_with_images(&self.session_id, &text, images);
        if !self.shared.send_line(acp::request(id, "session/prompt", params)) {
            return Err(self.shared.crash_error());
        }
        let (tx, rx) = mpsc::unbounded_channel();
        tokio::spawn(drive_turn(
            guard,
            tx,
            self.shared.clone(),
            self.session_id.clone(),
            id,
            self.timeouts,
            self.servers.clone(),
            errors,
        ));
        Ok(rx)
    }
}

impl Drop for AcpSession {
    fn drop(&mut self) {
        self.shared.closed.store(true, Ordering::SeqCst);
        self.shared.stdin_tx.lock().unwrap().take();
        self.shared.alive.store(false, Ordering::SeqCst);
        self.shared.kill_process();
    }
}

#[async_trait]
impl SessionHandle for AcpSession {
    async fn append_context(&self, text: &str) -> Result<(), AgentError> {
        AcpSession::append_context(self, text).await
    }

    async fn ask(
        &self,
        prompt: &str,
        on_delta: OnDelta,
        cancel: Arc<CancelToken>,
    ) -> Result<TurnResult, AgentError> {
        AcpSession::ask(self, prompt, on_delta, cancel).await
    }

    async fn ask_with_images(
        &self,
        prompt: &str,
        images: &[ImageAttachment],
        on_delta: OnDelta,
        cancel: Arc<CancelToken>,
    ) -> Result<TurnResult, AgentError> {
        AcpSession::ask_with_images(self, prompt, images, on_delta, cancel).await
    }

    fn is_alive(&self) -> bool {
        AcpSession::is_alive(self)
    }

    async fn close(&self) {
        AcpSession::close(self).await
    }

    fn model(&self) -> String {
        AcpSession::model(self).to_string()
    }
}

/// Forward one turn's updates until the `session/prompt` response (or process
/// exit), then release the turn lock. Keeps draining after the receiver is
/// gone (a cancelled `ask`, which also sends `session/cancel`), but at most
/// `timeouts.drain`. No event for `timeouts.inactivity`, or a drain that runs
/// out, kills the process and ends the turn with `Timeout`.
// Every argument is a separate input; a parameter struct would only restate them.
#[allow(clippy::too_many_arguments)]
async fn drive_turn(
    mut events: OwnedMutexGuard<mpsc::UnboundedReceiver<Event>>,
    tx: mpsc::UnboundedSender<TurnMsg>,
    shared: Arc<Shared>,
    session_id: String,
    prompt_id: u64,
    timeouts: SessionTimeouts,
    servers: Arc<Vec<String>>,
    mut errors: tokio::sync::watch::Receiver<Option<String>>,
) {
    let started = Instant::now();
    let mut text = String::new();
    let mut announced: HashSet<String> = HashSet::new();
    let mut tool_names: HashMap<String, String> = HashMap::new();
    let mut finished: HashSet<String> = HashSet::new();
    let mut drain_deadline: Option<tokio::time::Instant> = None;
    // The latest failed model call the agent logged and when it gives up waiting for a
    // retry: the turn ends with it unless the agent goes on.
    let mut failed_call: Option<(tokio::time::Instant, String)> = None;
    // When this run of failures began (cleared when the agent gets going again).
    let mut first_failure: Option<tokio::time::Instant> = None;
    let mut watching = true;
    let outcome = loop {
        let mut wait = match drain_deadline {
            Some(deadline) => timeouts
                .inactivity
                .min(deadline.saturating_duration_since(tokio::time::Instant::now())),
            None => timeouts.inactivity,
        };
        if let Some((deadline, _)) = &failed_call {
            wait = wait.min(deadline.saturating_duration_since(tokio::time::Instant::now()));
        }
        tokio::select! {
            event = tokio::time::timeout(wait, events.recv()) => match event {
                Ok(Some(Event::Update(update))) => match acp::parse_update(&update) {
                    Update::MessageChunk(chunk) => {
                        failed_call = None;
                        first_failure = None;
                        errors.borrow_and_update();
                        // Model text can't carry the activity marker: a tool line
                        // or a source chip only ever comes from a real tool call.
                        let chunk = strip_marker(chunk);
                        if !chunk.is_empty() {
                            text.push_str(&chunk);
                            let _ = tx.send(TurnMsg::Delta(chunk));
                        }
                    }
                    Update::ThoughtChunk => {
                        failed_call = None;
                        first_failure = None;
                        errors.borrow_and_update();
                        let _ = tx.send(TurnMsg::Thinking);
                    }
                    Update::ToolCall(info) | Update::ToolCallUpdate(info) => {
                        failed_call = None;
                        first_failure = None;
                        errors.borrow_and_update();
                        // Later updates may carry no name: keep the first one.
                        if !info.name.is_empty() {
                            tool_names.entry(info.id.clone()).or_insert_with(|| info.name.clone());
                        } else if !info.title.is_empty() {
                            tool_names.entry(info.id.clone()).or_insert_with(|| info.title.clone());
                        }
                        // A tool that ran (or runs) without NexQ's approval: the agent
                        // auto-allowed it. Kill the process (a cancel would only ask
                        // the agent to stop itself).
                        let initial = update["sessionUpdate"].as_str() == Some("tool_call");
                        // By the name it was announced under: OpenCode retitles a call as it runs.
                        let announced_as = tool_names.get(&info.id).cloned().unwrap_or_default();
                        let approved_by_config = shared.config_approved(&announced_as);
                        if let Some(reason) =
                            tool_breach(shared.decision(&info.id).as_ref(), &info, initial, approved_by_config)
                        {
                            let tool = tool_names.get(&info.id).cloned().unwrap_or_else(|| "unknown".to_string());
                            shared.terminate(&reason);
                            break Err(breach_error(shared.profile, &tool));
                        }
                        if announced.insert(info.id.clone()) {
                            let activity = if shared.profile.bare_tool_names() {
                                acp::opencode_tool_use(&info.id, &announced_as, &servers)
                            } else {
                                None
                            };
                            let _ = tx.send(TurnMsg::Tool(
                                activity.unwrap_or_else(|| acp::tool_use_for_activity(&info, &servers)),
                            ));
                        }
                        if info.finished() && finished.insert(info.id.clone()) {
                            let _ = tx.send(TurnMsg::ToolDone(ToolResult {
                                tool_use_id: info.id.clone(),
                                is_error: info.failed(),
                            }));
                        }
                    }
                    Update::Other => {}
                },
                Ok(Some(Event::Response { id, result })) if id == prompt_id => {
                    let outcome = finish_turn(result, std::mem::take(&mut text), started, drain_deadline.is_some());
                    // A turn that went through: no built-in tool may be left that
                    // was announced but never asked about (it ran, or may have).
                    if outcome.is_ok() {
                        if let Some(tool) = undecided_builtin(&announced, &tool_names, &shared, &servers) {
                            shared.terminate(&format!("the agent started {tool} without asking NexQ"));
                            break Err(breach_error(shared.profile, &tool));
                        }
                    }
                    break outcome;
                }
                Ok(Some(_)) => {}
                Ok(None) => break Err(shared.crash_error()),
                Err(_) => {
                    let drained_out = drain_deadline
                        .is_some_and(|deadline| tokio::time::Instant::now() >= deadline);
                    // The agent logged a failed model call and went quiet: say why.
                    if let Some((_, error)) = failed_call.take().filter(|_| !drained_out) {
                        break Err(end_on_failed_call(&shared, &error));
                    }
                    shared.terminate(&if drained_out {
                        format!("cancelled turn did not finish within {} s", timeouts.drain.as_secs())
                    } else {
                        format!("no output for {} s", timeouts.inactivity.as_secs())
                    });
                    break Err(AgentError::Timeout);
                }
            },
            changed = errors.changed(), if watching && drain_deadline.is_none() => {
                if changed.is_err() {
                    watching = false;
                } else if let Some(error) = errors.borrow_and_update().clone() {
                    if super::opencode::is_usage_cap(&error) {
                        // A spent allowance or quota: waiting does not help.
                        break Err(end_on_failed_call(&shared, &error));
                    }
                    // A passing failure: OpenCode retries and logs each failure again, so the
                    // agent gets a fresh grace from the latest one, but not past the overall cap.
                    let now = tokio::time::Instant::now();
                    let began = *first_failure.get_or_insert(now);
                    failed_call = Some(((now + STREAM_ERROR_GRACE).min(began + STREAM_ERROR_MAX), error));
                }
            }
            _ = tx.closed(), if drain_deadline.is_none() => {
                let _ = shared.send_line(acp::notification("session/cancel", acp::cancel_params(&session_id)));
                drain_deadline = Some(tokio::time::Instant::now() + timeouts.drain);
            }
        }
    };
    let _ = tx.send(TurnMsg::Done(outcome));
}

/// End the process and the turn with the agent's own reason for a failed model call.
fn end_on_failed_call(shared: &Shared, error: &str) -> AgentError {
    shared.terminate(&format!("the model call failed: {error}"));
    // A usage cap reads as one whatever words it uses; the rest go by their text.
    let kind = if super::opencode::is_usage_cap(error) {
        AgentErrorKind::RateLimited
    } else {
        acp::classify_acp_error(None, error)
    };
    AgentError::Cli(kind, super::opencode::no_answer_error(shared.profile.display(), error))
}

/// The `session/prompt` response as the turn's outcome.
fn finish_turn(
    result: Result<Value, RpcError>,
    text: String,
    started: Instant,
    cancelled: bool,
) -> Result<TurnResult, AgentError> {
    match result {
        Err(_) if cancelled => Err(AgentError::Cancelled),
        Err(e) => Err(rpc_error(&e)),
        Ok(v) => {
            let end = acp::parse_prompt_end(&v);
            match end.stop_reason.as_str() {
                "cancelled" => Err(AgentError::Cancelled),
                "refusal" => Err(AgentError::Cli(
                    AgentErrorKind::Other,
                    "The model refused to answer this request".to_string(),
                )),
                // `end_turn`, and `max_tokens` / `max_turn_requests`: the text so far is the answer.
                _ => Ok(end.into_turn_result(text, started.elapsed().as_millis() as u64)),
            }
        }
    }
}

fn rpc_error(e: &RpcError) -> AgentError {
    let text = e.text();
    AgentError::Cli(acp::classify_acp_error(Some(e.code), &text), text)
}

// ---- startup ----------------------------------------------------------

struct Handshake<'a> {
    cwd: &'a Path,
    mcp_servers: &'a [Value],
    system_prompt: &'a str,
    /// Empty: keep the agent's default model.
    model: &'a str,
    /// Empty: the model's own default effort.
    effort: &'a str,
    profile: AcpProfile,
    /// The system prompt is in the agent's own config.
    prompt_in_config: bool,
    /// No model was picked for the session: it is refused (the agent would use one of
    /// its own choosing). False for a probe, which only lists models.
    require_model: bool,
}

struct Opened {
    agent: AgentInit,
    session: acp::NewSession,
    /// The system prompt went out in `session/new`'s `_meta`.
    system_prompt_in_meta: bool,
}

/// One request and its response, skipping updates and other lines.
async fn rpc(
    shared: &Shared,
    events: &mut mpsc::UnboundedReceiver<Event>,
    next_id: &AtomicU64,
    method: &str,
    params: Value,
) -> Result<Value, AgentError> {
    let id = next_id.fetch_add(1, Ordering::SeqCst);
    if !shared.send_line(acp::request(id, method, params)) {
        return Err(shared.crash_error());
    }
    loop {
        match events.recv().await {
            Some(Event::Response { id: rid, result }) if rid == id => return result.map_err(|e| rpc_error(&e)),
            Some(_) => {}
            None => return Err(shared.crash_error()),
        }
    }
}

/// `initialize`, `session/new`, the agent's required mode, and the model (and
/// effort) when one was chosen.
async fn handshake(
    shared: &Shared,
    events: &mut mpsc::UnboundedReceiver<Event>,
    next_id: &AtomicU64,
    h: &Handshake<'_>,
) -> Result<Opened, AgentError> {
    let init = rpc(shared, events, next_id, "initialize", acp::initialize_params()).await?;
    let agent = acp::parse_initialize(&init);
    // NexQ's lock-down is written for one release line: the agent itself says which it is.
    if h.profile == AcpProfile::OpenCode {
        super::opencode::check_tested_version(Some(&agent.version))
            .map_err(|message| AgentError::Cli(AgentErrorKind::Outdated, message))?;
    }
    let in_meta = !h.prompt_in_config && agent.system_prompt_append && !h.system_prompt.trim().is_empty();
    let params = acp::session_new_params(h.cwd, h.mcp_servers, in_meta.then_some(h.system_prompt));
    let new = rpc(shared, events, next_id, "session/new", params).await?;
    let mut session = acp::parse_session_new(&new).map_err(|e| AgentError::Cli(AgentErrorKind::Other, e))?;
    log::info!(
        "{} offers modes {:?} (current {:?})",
        shared.label, session.modes, session.current_mode
    );
    match h.profile.required_mode() {
        Some(required) => select_required_mode(shared, events, next_id, &session, h.profile, required).await?,
        None => {
            if let Some(mode) = session.safer_mode() {
                // A refusal is not fatal: the permission policy and the watch over tool
                // calls hold in any mode.
                if let Err(e) =
                    rpc(shared, events, next_id, "session/set_mode", acp::set_mode_params(&session.session_id, &mode)).await
                {
                    log::warn!("{} would not switch to mode {mode}: {e}", shared.label);
                }
            }
        }
    }
    if !h.model.is_empty() && session.current_model.as_deref() != Some(h.model) {
        select_model(shared, events, next_id, &mut session, h).await?;
    } else if h.model.is_empty() && h.require_model {
        return Err(AgentError::Cli(
            AgentErrorKind::NoModel,
            format!(
                "{} has no model picked for NexQ. Pick a model in Settings (sign in first with `opencode auth login` if none is listed).",
                h.profile.display()
            ),
        ));
    }
    if !h.effort.is_empty() {
        select_effort(shared, events, next_id, &session, h.effort).await;
    }
    Ok(Opened { agent, session, system_prompt_in_meta: in_meta })
}

/// Make the agent NexQ defined the session's mode, or refuse the session: one
/// that is not in it is not under NexQ's lock-down.
async fn select_required_mode(
    shared: &Shared,
    events: &mut mpsc::UnboundedReceiver<Event>,
    next_id: &AtomicU64,
    session: &acp::NewSession,
    profile: AcpProfile,
    required: &str,
) -> Result<(), AgentError> {
    if !session.modes.iter().any(|m| m == required) {
        return Err(AgentError::Cli(
            AgentErrorKind::Other,
            format!(
                "{} did not load NexQ's settings (no \"{required}\" agent in {:?}), so the session was not started.",
                profile.display(),
                session.modes
            ),
        ));
    }
    if session.current_mode.as_deref() == Some(required) {
        return Ok(());
    }
    let params = acp::set_config_option_params(&session.session_id, "mode", required);
    rpc(shared, events, next_id, "session/set_config_option", params).await.map(|_| ()).map_err(|e| match e {
        AgentError::Cli(kind, msg) => AgentError::Cli(kind, format!("could not switch {} to NexQ's agent: {msg}", profile.display())),
        other => other,
    })
}

/// Select `h.model`: `session/set_config_option` for an agent that has the
/// `model` option, `session/set_model` for the rest. The result must say the
/// agent is now on it.
async fn select_model(
    shared: &Shared,
    events: &mut mpsc::UnboundedReceiver<Event>,
    next_id: &AtomicU64,
    session: &mut acp::NewSession,
    h: &Handshake<'_>,
) -> Result<(), AgentError> {
    let unavailable = |msg: String| AgentError::Cli(AgentErrorKind::Other, format!("model {} not available: {msg}", h.model));
    if h.profile.uses_config_options() {
        if let Some(option) = session.model_option() {
            if !option.offers(h.model) {
                return Err(unavailable(format!(
                    "{} does not offer it (is its provider signed in? `opencode auth login`)",
                    h.profile.display()
                )));
            }
        }
        let params = acp::set_config_option_params(&session.session_id, "model", h.model);
        let result = rpc(shared, events, next_id, "session/set_config_option", params).await.map_err(|e| match e {
            AgentError::Cli(kind, msg) => AgentError::Cli(kind, format!("model {} not available: {msg}", h.model)),
            other => other,
        })?;
        // The reply lists the options as they are now (the effort levels are the new model's).
        let updated = acp::parse_config_options(&result["configOptions"]);
        if !updated.is_empty() {
            session.config_options = updated;
        }
        let now = session.model_option().and_then(|o| o.current.clone());
        if now.as_deref().is_some_and(|m| m != h.model) {
            return Err(unavailable(format!("the agent stayed on {}", now.unwrap_or_default())));
        }
        session.current_model = Some(h.model.to_string());
        return Ok(());
    }
    rpc(shared, events, next_id, "session/set_model", acp::set_model_params(&session.session_id, h.model))
        .await
        .map_err(|e| match e {
            AgentError::Cli(kind, msg) => AgentError::Cli(kind, format!("model {} not available: {msg}", h.model)),
            other => other,
        })?;
    session.current_model = Some(h.model.to_string());
    Ok(())
}

/// Select `effort` when the session's `effort` option offers it. Never fatal:
/// the model keeps its own default.
async fn select_effort(
    shared: &Shared,
    events: &mut mpsc::UnboundedReceiver<Event>,
    next_id: &AtomicU64,
    session: &acp::NewSession,
    effort: &str,
) {
    let Some(option) = session.effort_option() else { return };
    if !option.offers(effort) || option.current.as_deref() == Some(effort) {
        return;
    }
    let params = acp::set_config_option_params(&session.session_id, "effort", effort);
    if let Err(e) = rpc(shared, events, next_id, "session/set_config_option", params).await {
        log::warn!("{} would not use effort {effort}: {e}", shared.label);
    }
}

/// Start `program`, `initialize`, open a session and return the models it
/// offers (`models.availableModels`, or the `model` config option), then end
/// it. No prompt is sent, so no tokens are used. Also the login check for
/// Antigravity: an agent that is not logged in fails `session/new`
/// (`AgentError::kind() == NotLoggedIn`).
pub async fn probe_models(program: PathBuf, args: Vec<String>) -> Result<Vec<(String, String)>, AgentError> {
    probe_models_with(AcpLaunch::new(program, args, sandbox_dir())).await
}

/// [`probe_models`] for a prepared launch (its environment, profile, working
/// folder; the model, prompt and servers are not used). A launch with
/// `remove_cwd_on_close` has its folder deleted afterwards.
pub async fn probe_models_with(launch: AcpLaunch) -> Result<Vec<(String, String)>, AgentError> {
    let cwd = launch.cwd.clone();
    let spec = StartSpec::from_launch(&launch, Arc::new(PermissionPolicy::deny_all()));
    let (shared, mut events) = tokio::task::spawn_blocking(move || start_process(spec))
        .await
        .map_err(|e| AgentError::Spawn(format!("spawn task failed: {e}")))??;
    let next_id = AtomicU64::new(1);
    let hello = Handshake {
        cwd: &cwd,
        mcp_servers: &[],
        system_prompt: "",
        model: "",
        effort: "",
        profile: launch.profile,
        prompt_in_config: launch.prompt_in_config,
        require_model: false,
    };
    let opened = tokio::time::timeout(
        default_timeouts().init,
        handshake(&shared, &mut events, &next_id, &hello),
    )
    .await
    .unwrap_or(Err(AgentError::Timeout));
    shared.closed.store(true, Ordering::SeqCst);
    shared.stdin_tx.lock().unwrap().take();
    shared.alive.store(false, Ordering::SeqCst);
    shared.kill_process();
    opened.map(|o| o.session.models)
}

type Started = (Arc<Shared>, mpsc::UnboundedReceiver<Event>);

/// What `start_process` needs.
struct StartSpec {
    program: PathBuf,
    args: Vec<String>,
    cwd: PathBuf,
    env_remove: Vec<String>,
    env_set: Vec<(String, String)>,
    keep_provider_env: bool,
    policy: Arc<PermissionPolicy>,
    owned_dir: Option<PathBuf>,
    profile: AcpProfile,
}

impl StartSpec {
    fn from_launch(launch: &AcpLaunch, policy: Arc<PermissionPolicy>) -> Self {
        Self {
            program: launch.program.clone(),
            args: launch.args.clone(),
            cwd: launch.cwd.clone(),
            env_remove: launch.env_remove.clone(),
            env_set: launch.env_set.clone(),
            keep_provider_env: launch.keep_provider_env,
            policy,
            owned_dir: launch.remove_cwd_on_close.then(|| launch.cwd.clone()),
            profile: launch.profile,
        }
    }
}

/// The child's environment: the paid-API key switches removed (unless the
/// agent is meant to use the environment's keys), then `env_remove`, then
/// `env_set` (which wins: a variable both removed and set ends up set).
fn apply_env(cmd: &mut Command, keep_provider_env: bool, env_remove: &[String], env_set: &[(String, String)]) {
    if !keep_provider_env {
        for key in ACP_STRIPPED_ENV {
            cmd.env_remove(key);
        }
    }
    for key in env_remove {
        cmd.env_remove(key);
    }
    for (key, value) in env_set {
        cmd.env(key, value);
    }
}

/// Spawn the child (no shell, no window, stripped env, in a job object) and its
/// three pipe threads. Blocking; run on a blocking thread.
fn start_process(spec: StartSpec) -> Result<Started, AgentError> {
    let StartSpec { program, args, cwd, env_remove, env_set, keep_provider_env, policy, owned_dir, profile } = spec;
    let (program, args, cwd) = (program.as_path(), args.as_slice(), cwd.as_path());
    let mut cmd = Command::new(program);
    cmd.args(args);
    configure_command_with(&mut cmd, cwd, !keep_provider_env);
    apply_env(&mut cmd, keep_provider_env, &env_remove, &env_set);
    // The proxy (manual mode) reaches the agent and its own network calls.
    crate::net::apply_child_proxy_env(&mut cmd);
    cmd.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
    let mut child = cmd.spawn().map_err(|e| {
        if e.kind() == std::io::ErrorKind::NotFound {
            AgentError::Spawn(format!("CLI not installed: {} ({e})", program.display()))
        } else {
            AgentError::Spawn(format!("failed to start {}: {e}", program.display()))
        }
    })?;
    let tree = ProcessTree::adopt(&child);
    let stdin = child.stdin.take().expect("piped stdin");
    let stdout = child.stdout.take().expect("piped stdout");
    let stderr = child.stderr.take().expect("piped stderr");

    let (stdin_tx, stdin_rx) = std_mpsc::channel::<String>();
    let (event_tx, event_rx) = mpsc::unbounded_channel();
    let shared = Arc::new(Shared {
        child: Mutex::new(Some(child)),
        tree: Mutex::new(Some(tree)),
        stdin_tx: Mutex::new(Some(stdin_tx)),
        alive: AtomicBool::new(true),
        closed: AtomicBool::new(false),
        stderr_tail: Mutex::new(VecDeque::new()),
        stderr_done: AtomicBool::new(false),
        exit_status: Mutex::new(None),
        label: label_of(program, args),
        decisions: Mutex::new(HashMap::new()),
        owned_dir,
        profile,
        config_policy: profile.config_enforced().then(|| policy.clone()),
        stream_errors: tokio::sync::watch::channel(None).0,
    });

    // A pipe thread that fails to start must not leave the child running.
    let kill_shared = shared.clone();
    let spawn_thread = move |name: &str, f: Box<dyn FnOnce() + Send>| {
        std::thread::Builder::new().name(name.to_string()).spawn(f).map(|_| ()).map_err(|e| {
            kill_shared.alive.store(false, Ordering::SeqCst);
            kill_shared.kill_process();
            AgentError::Spawn(format!("cannot start {name} thread: {e}"))
        })
    };

    spawn_thread(
        "acp-stdin",
        Box::new(move || {
            let mut stdin = stdin;
            for line in stdin_rx {
                let written = stdin
                    .write_all(line.as_bytes())
                    .and_then(|_| stdin.write_all(b"\n"))
                    .and_then(|_| stdin.flush());
                if let Err(e) = written {
                    log::warn!("acp stdin write failed: {e}");
                    break;
                }
            }
            // Dropping `stdin` here closes the pipe, which ends the process.
        }),
    )?;

    let err_shared = shared.clone();
    spawn_thread(
        "acp-stderr",
        Box::new(move || {
            let _ = for_each_line(stderr, |line| {
                let line = line.trim_end();
                if line.is_empty() {
                    return;
                }
                if err_shared.profile == AcpProfile::OpenCode {
                    if let Some(error) = super::opencode::stream_error(line) {
                        let error = crate::llm::cli_agent::protocol::redact_image_payload(&error).to_string();
                        err_shared.stream_errors.send_modify(|latest| *latest = Some(error));
                    }
                }
                let line = crate::llm::cli_agent::protocol::redact_image_payload(line);
                log::debug!("{} stderr: {line}", err_shared.label);
                let mut tail = err_shared.stderr_tail.lock().unwrap();
                if tail.len() == STDERR_TAIL_LINES {
                    tail.pop_front();
                }
                tail.push_back(cap_line(line));
            });
            err_shared.stderr_done.store(true, Ordering::SeqCst);
        }),
    )?;

    let out_shared = shared.clone();
    spawn_thread(
        "acp-stdout",
        Box::new(move || {
            let read = for_each_line(stdout, |line| {
                if line.trim().is_empty() {
                    return;
                }
                match acp::parse_line(line) {
                    Ok(Incoming::Response { id, result }) => {
                        let _ = event_tx.send(Event::Response { id, result });
                    }
                    Ok(Incoming::Notification { method, params }) => {
                        let event = if method == "session/update" {
                            Event::Update(acp::update_of(&params).clone())
                        } else {
                            Event::Tick
                        };
                        let _ = event_tx.send(event);
                    }
                    Ok(Incoming::Request { id, method, params }) => {
                        answer_request(&out_shared, &policy, &id, &method, &params);
                        let _ = event_tx.send(Event::Tick);
                    }
                    Err(e) => log::warn!("{} stdout: skipping unparseable line ({e})", out_shared.label),
                }
            });
            if let Err(e) = read {
                log::warn!("{} stdout read failed: {e}", out_shared.label);
            }
            // Dead as of stdout EOF, before the bounded wait for the exit status,
            // so `is_alive` never reports a dying session as usable.
            out_shared.alive.store(false, Ordering::SeqCst);
            record_exit(&out_shared);
            // `event_tx` drops here: pending turns see the channel close.
        }),
    )?;

    Ok((shared, event_rx))
}

/// Reply to a request from the agent: permission requests from the policy,
/// everything else "Method not found" (the agent must never wait for us).
fn answer_request(shared: &Shared, policy: &PermissionPolicy, id: &Value, method: &str, params: &Value) {
    let line = if method == "session/request_permission" {
        let (req, mut outcome) = permission::decide_params(params, policy);
        // A request that names no call cannot be matched to what runs: refuse it.
        if req.tool_call_id.is_empty() {
            outcome = permission::decide(&req, &PermissionPolicy::deny_all());
        }
        let allowed = outcome.is_allow(&req);
        if !req.tool_call_id.is_empty() {
            shared.record_decision(&req.tool_call_id, &req.tool_name, allowed);
        }
        log::info!(
            "{} permission: {} ({}) -> {}",
            shared.label,
            req.tool_name,
            req.kind,
            if allowed { "allowed" } else { "refused" }
        );
        acp::response_ok(id, outcome.to_result())
    } else {
        log::warn!("{}: unsupported request {method}", shared.label);
        acp::response_err(id, acp::METHOD_NOT_FOUND, "Method not found")
    };
    shared.send_line(line);
}

/// `agy`: the program's name, or for `node script.js` the script's.
fn label_of(program: &Path, args: &[String]) -> String {
    // Split on both separators so a Windows path names the same file on every OS.
    let stem = |p: &str| {
        let name = p.rsplit(['\\', '/']).next().unwrap_or("");
        let stem = Path::new(name).file_stem().and_then(|s| s.to_str()).unwrap_or("");
        if stem.is_empty() { "agent".to_string() } else { stem.to_string() }
    };
    let program_stem = stem(&program.to_string_lossy());
    if program_stem.eq_ignore_ascii_case("node") {
        if let Some(script) = args.first().filter(|a| !a.starts_with('-')) {
            return stem(script);
        }
    }
    program_stem
}

/// Call `f` with every line of `reader` (without the line ending) until EOF.
/// Invalid UTF-8 is replaced rather than ending the stream.
fn for_each_line(reader: impl Read, mut f: impl FnMut(&str)) -> std::io::Result<()> {
    let mut reader = BufReader::new(reader);
    let mut buf = Vec::new();
    loop {
        buf.clear();
        if reader.read_until(b'\n', &mut buf)? == 0 {
            return Ok(());
        }
        let line = String::from_utf8_lossy(&buf);
        f(line.trim_end_matches(['\r', '\n']));
    }
}

/// After stdout EOF: record the exit status and let stderr finish (both
/// bounded, so a lingering grandchild holding a pipe cannot hang us).
fn record_exit(shared: &Shared) {
    let deadline = Instant::now() + Duration::from_secs(1);
    loop {
        let status = match shared.child.lock().unwrap().as_mut() {
            Some(child) => child.try_wait().ok().flatten(),
            None => break,
        };
        if let Some(status) = status {
            *shared.exit_status.lock().unwrap() = Some(match status.code() {
                Some(code) => format!("exit code {code}"),
                None => "terminated".to_string(),
            });
            break;
        }
        if Instant::now() >= deadline {
            break;
        }
        std::thread::sleep(Duration::from_millis(20));
    }
    let deadline = Instant::now() + Duration::from_millis(500);
    while !shared.stderr_done.load(Ordering::SeqCst) && Instant::now() < deadline {
        std::thread::sleep(Duration::from_millis(10));
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn label_names_the_script_for_node_shims() {
        assert_eq!(label_of(Path::new("C:\\agy\\agy.exe"), &["acp".into()]), "agy");
        assert_eq!(
            label_of(Path::new("C:\\Program Files\\nodejs\\node.exe"), &["C:\\npm\\agent.js".into(), "--acp".into()]),
            "agent"
        );
        assert_eq!(label_of(Path::new("node"), &[]), "node");
    }

    #[test]
    fn launch_debug_hides_mcp_secrets() {
        let mut launch = AcpLaunch::new("agy".into(), vec![], "C:\\w".into());
        launch.mcp_servers = vec![serde_json::json!({"name": "mira", "env": [{"name": "KEY", "value": "hunter2"}]})];
        launch.system_prompt = "secret prompt".into();
        let shown = format!("{launch:?}");
        assert!(!shown.contains("hunter2") && !shown.contains("secret prompt"), "{shown}");
        assert_eq!(launch.server_names(), vec!["mira"]);
    }

    #[test]
    fn the_environment_is_stripped_set_and_kept_as_the_launch_says() {
        let envs = |keep: bool| {
            let mut cmd = Command::new("agent");
            configure_command_with(&mut cmd, &std::env::temp_dir(), !keep);
            apply_env(
                &mut cmd,
                keep,
                &["OPENCODE_CONFIG".to_string(), "OPENCODE_DB".to_string()],
                &[("OPENCODE_DB".to_string(), "C:\\nexq\\db".to_string()), ("XDG_CONFIG_HOME".to_string(), "C:\\nexq\\cfg".to_string())],
            );
            cmd.get_envs()
                .map(|(k, v)| (k.to_string_lossy().into_owned(), v.map(|v| v.to_string_lossy().into_owned())))
                .collect::<HashMap<_, _>>()
        };
        // Antigravity: the paid-API switches are removed (None = removed).
        let stripped = envs(false);
        for key in ["OPENAI_API_KEY", "GEMINI_API_KEY", "ANTHROPIC_API_KEY"] {
            assert_eq!(stripped.get(key), Some(&None), "{key}");
        }
        // OpenCode: the user's own keys stay as they are (neither set nor removed) ...
        let kept = envs(true);
        for key in ["OPENAI_API_KEY", "GEMINI_API_KEY", "ANTHROPIC_API_KEY"] {
            assert!(!kept.contains_key(key), "{key} must be left alone");
        }
        // ... the config variables of the user's are removed, and what NexQ sets is set (and wins).
        assert_eq!(kept.get("OPENCODE_CONFIG"), Some(&None));
        assert_eq!(kept.get("OPENCODE_DB"), Some(&Some("C:\\nexq\\db".to_string())));
        assert_eq!(kept.get("XDG_CONFIG_HOME"), Some(&Some("C:\\nexq\\cfg".to_string())));
    }

    #[test]
    fn stripped_env_covers_paid_key_switches() {
        for key in ["GEMINI_API_KEY", "GOOGLE_API_KEY", "GOOGLE_GENAI_USE_VERTEXAI", "GOOGLE_CLOUD_PROJECT", "GOOGLE_APPLICATION_CREDENTIALS", "OPENAI_API_KEY"] {
            assert!(ACP_STRIPPED_ENV.contains(&key), "{key}");
        }
    }

    fn info(id: &str, name: &str, status: &str) -> acp::ToolCallInfo {
        let mut v = serde_json::json!({"toolCallId": id, "status": status});
        if !name.is_empty() {
            v["name"] = name.into();
        }
        acp::parse_tool_call(&v)
    }

    fn decided(tool: &str, allowed: bool) -> Option<Decision> {
        Some(Decision { tool: tool.into(), allowed })
    }

    #[test]
    fn tool_breach_is_tri_state_per_call() {
        let breach = |d: Option<Decision>, name: &str, status: &str, initial: bool| tool_breach(d.as_ref(), &info("c", name, status), initial, false).is_some();
        // Never asked about: only the announcement (and `pending`) is normal.
        assert!(!breach(None, "run_command", "in_progress", true));
        assert!(!breach(None, "run_command", "pending", false));
        assert!(breach(None, "run_command", "in_progress", false));
        assert!(breach(None, "run_command", "completed", true));
        assert!(breach(None, "run_command", "completed", false));
        assert!(breach(None, "run_command", "failed", false));
        // An update with no id is never an approved call.
        assert!(breach(None, "", "completed", false));
        // Refused: in_progress then failed is what agy does; completed is a breach.
        assert!(!breach(decided("run_command", false), "run_command", "in_progress", false));
        assert!(!breach(decided("run_command", false), "run_command", "failed", false));
        assert!(breach(decided("run_command", false), "run_command", "completed", false));
        // Approved: every status, for the approved tool (or an update with no name) ...
        for status in ["pending", "in_progress", "completed", "failed"] {
            assert!(!breach(decided("mcp_a_x", true), "mcp_a_x", status, false), "{status}");
            assert!(!breach(decided("mcp_a_x", true), "", status, false), "{status}");
        }
        // ... but not under another name.
        assert!(breach(decided("mcp_a_x", true), "run_command", "completed", false));
        assert!(breach(decided("mcp_a_x", true), "run_command", "in_progress", false));
    }

    fn shared_for_tests() -> Shared {
        Shared {
            child: Mutex::new(None),
            tree: Mutex::new(None),
            stdin_tx: Mutex::new(None),
            alive: AtomicBool::new(true),
            closed: AtomicBool::new(false),
            stderr_tail: Mutex::new(VecDeque::new()),
            stderr_done: AtomicBool::new(true),
            exit_status: Mutex::new(None),
            label: "agy".into(),
            decisions: Mutex::new(HashMap::new()),
            owned_dir: None,
            profile: AcpProfile::Generic,
            config_policy: None,
            stream_errors: tokio::sync::watch::channel(None).0,
        }
    }

    #[test]
    fn decisions_only_get_stricter_and_are_cleared_per_turn() {
        let shared = shared_for_tests();
        assert_eq!(shared.decision("c1"), None);
        shared.record_decision("c1", "mcp_a_x", true);
        assert_eq!(shared.decision("c1"), decided("mcp_a_x", true));
        // A second answer for the same id cannot loosen a refusal or change the tool.
        shared.record_decision("c1", "run_command", true);
        assert_eq!(shared.decision("c1").map(|d| d.allowed), Some(false));
        shared.record_decision("c2", "run_command", false);
        shared.record_decision("c2", "run_command", true);
        assert_eq!(shared.decision("c2").map(|d| d.allowed), Some(false));
        shared.clear_decisions();
        assert_eq!(shared.decision("c1"), None);
    }

    #[test]
    fn a_dangling_built_in_is_named_but_an_mcp_call_is_not() {
        let shared = shared_for_tests();
        let servers = vec!["srv".to_string()];
        let announced: HashSet<String> = ["a".to_string(), "b".to_string()].into();
        let names: HashMap<String, String> =
            [("a".to_string(), "mcp_srv_search".to_string()), ("b".to_string(), "write_file".to_string())].into();
        assert_eq!(undecided_builtin(&announced, &names, &shared, &servers).as_deref(), Some("write_file"));
        shared.record_decision("b", "write_file", false);
        assert_eq!(undecided_builtin(&announced, &names, &shared, &servers), None);
    }

    #[test]
    fn finish_turn_maps_stop_reasons_and_errors() {
        let ok = |v: Value| finish_turn(Ok(v), "text".into(), Instant::now(), false);
        let r = ok(serde_json::json!({"stopReason": "end_turn", "usage": {"inputTokens": 5, "outputTokens": 2}})).unwrap();
        assert_eq!((r.text.as_str(), r.input_tokens, r.output_tokens), ("text", 5, 2));
        assert!(ok(serde_json::json!({"stopReason": "max_tokens"})).is_ok());
        assert!(matches!(ok(serde_json::json!({"stopReason": "cancelled"})), Err(AgentError::Cancelled)));
        assert_eq!(ok(serde_json::json!({"stopReason": "refusal"})).unwrap_err().kind(), AgentErrorKind::Other);
        let rpc = RpcError { code: 402, message: "Your prepayment credits are depleted".into(), data: None };
        let e = finish_turn(Err(rpc.clone()), String::new(), Instant::now(), false).unwrap_err();
        assert_eq!(e.kind(), AgentErrorKind::RateLimited);
        // An error after our own cancel is a cancel.
        assert!(matches!(finish_turn(Err(rpc), String::new(), Instant::now(), true), Err(AgentError::Cancelled)));
    }

    // ---- a fake ACP agent behind the channels of a Shared ----------------------------

    type Log = Arc<Mutex<Vec<(String, Value)>>>;

    fn fixture_result(name: &str) -> Value {
        let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("src/llm/cli_agent/acp/testdata").join(name);
        let v: Value = serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap();
        v["result"].clone()
    }

    fn fixture_update(name: &str) -> Value {
        let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("src/llm/cli_agent/acp/testdata").join(name);
        let v: Value = serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap();
        v["params"]["update"].clone()
    }

    /// Answers every request NexQ sends: `reply(method, params)` gives the
    /// `session/update`s to send first and the response. Every request is logged.
    fn fake_agent(
        profile: AcpProfile,
        policy: Option<PermissionPolicy>,
        reply: impl Fn(&str, &Value) -> (Vec<Value>, Result<Value, RpcError>) + Send + 'static,
    ) -> (Arc<Shared>, mpsc::UnboundedReceiver<Event>, Log) {
        fake_agent_with(profile, policy, false, reply)
    }

    /// `fake_agent`, optionally with a real (idle) child process, so that `is_alive` holds.
    fn fake_agent_with(
        profile: AcpProfile,
        policy: Option<PermissionPolicy>,
        with_child: bool,
        reply: impl Fn(&str, &Value) -> (Vec<Value>, Result<Value, RpcError>) + Send + 'static,
    ) -> (Arc<Shared>, mpsc::UnboundedReceiver<Event>, Log) {
        let (stdin_tx, stdin_rx) = std_mpsc::channel::<String>();
        let (event_tx, event_rx) = mpsc::unbounded_channel();
        let mut shared = shared_for_tests();
        shared.stdin_tx = Mutex::new(Some(stdin_tx));
        shared.profile = profile;
        shared.config_policy = policy.filter(|_| profile.config_enforced()).map(Arc::new);
        if with_child {
            #[cfg(windows)]
            let idle = Command::new("ping").args(["-n", "120", "127.0.0.1"]).stdout(Stdio::null()).stderr(Stdio::null()).spawn();
            #[cfg(not(windows))]
            let idle = Command::new("sleep").arg("120").stdout(Stdio::null()).stderr(Stdio::null()).spawn();
            *shared.child.lock().unwrap() = Some(idle.expect("an idle child process"));
        }
        let log: Log = Arc::new(Mutex::new(Vec::new()));
        let thread_log = log.clone();
        std::thread::spawn(move || {
            for line in stdin_rx {
                let v: Value = serde_json::from_str(&line).unwrap();
                let method = v["method"].as_str().unwrap_or_default().to_string();
                let Some(id) = v["id"].as_u64() else { continue };
                thread_log.lock().unwrap().push((method.clone(), v["params"].clone()));
                let (updates, result) = reply(&method, &v["params"]);
                for update in updates {
                    let _ = event_tx.send(Event::Update(update));
                }
                let _ = event_tx.send(Event::Response { id, result });
            }
        });
        (Arc::new(shared), event_rx, log)
    }

    fn methods(log: &Log) -> Vec<String> {
        log.lock().unwrap().iter().map(|(m, _)| m.clone()).collect()
    }

    fn params_of(log: &Log, method: &str, nth: usize) -> Value {
        log.lock().unwrap().iter().filter(|(m, _)| m == method).nth(nth).map(|(_, p)| p.clone()).unwrap_or(Value::Null)
    }

    /// OpenCode as it answers in the fixtures; `session/set_config_option` moves the option it names.
    fn opencode_replies(session_new: &'static str) -> impl Fn(&str, &Value) -> (Vec<Value>, Result<Value, RpcError>) + Send + 'static {
        let options = Arc::new(Mutex::new(fixture_result(session_new)["configOptions"].clone()));
        move |method, params| {
            let result = match method {
                "initialize" => Ok(fixture_result("opencode_initialize.json")),
                "session/new" => Ok(fixture_result(session_new)),
                "session/set_config_option" => {
                    let mut options = options.lock().unwrap();
                    for option in options.as_array_mut().unwrap() {
                        if option["id"] == params["configId"] {
                            option["currentValue"] = params["value"].clone();
                        }
                    }
                    Ok(json!({ "configOptions": options.clone() }))
                }
                _ => Ok(json!({})),
            };
            (Vec::new(), result)
        }
    }

    fn opencode_hello<'a>(cwd: &'a Path, model: &'a str, effort: &'a str, require_model: bool) -> Handshake<'a> {
        Handshake {
            cwd,
            mcp_servers: &[],
            system_prompt: "prompt",
            model,
            effort,
            profile: AcpProfile::OpenCode,
            prompt_in_config: true,
            require_model,
        }
    }

    #[tokio::test]
    async fn an_opencode_session_picks_its_model_and_effort_with_config_options() {
        let (shared, mut events, log) = fake_agent(AcpProfile::OpenCode, None, opencode_replies("opencode_session_new.json"));
        let next_id = AtomicU64::new(1);
        let hello = opencode_hello(Path::new("C:\\w"), "anthropic/claude-sonnet-4-5", "high", false);
        let opened = handshake(&shared, &mut events, &next_id, &hello).await.unwrap();
        assert_eq!(
            methods(&log),
            ["initialize", "session/new", "session/set_config_option", "session/set_config_option"]
        );
        assert_eq!(
            params_of(&log, "session/set_config_option", 0),
            json!({ "sessionId": "ses_4f1c0a5b6ffeKq3", "configId": "model", "value": "anthropic/claude-sonnet-4-5" })
        );
        assert_eq!(
            params_of(&log, "session/set_config_option", 1),
            json!({ "sessionId": "ses_4f1c0a5b6ffeKq3", "configId": "effort", "value": "high" })
        );
        // Not Antigravity's calls, and no `_meta` system prompt: the prompt is in OpenCode's config.
        assert!(!methods(&log).iter().any(|m| m == "session/set_model" || m == "session/set_mode"));
        assert!(params_of(&log, "session/new", 0).get("_meta").is_none());
        assert!(!opened.system_prompt_in_meta);
        assert_eq!(opened.session.current_model.as_deref(), Some("anthropic/claude-sonnet-4-5"));
        assert!(opened.agent.prompt_image);
    }

    #[tokio::test]
    async fn an_opencode_session_outside_the_nexq_agent_is_refused() {
        // `build` and `plan` only: NexQ's config did not load, so nothing locks the session down.
        let (shared, mut events, log) = fake_agent(AcpProfile::OpenCode, None, opencode_replies("opencode_session_new_not_nexq.json"));
        let hello = opencode_hello(Path::new("C:\\w"), "anthropic/claude-sonnet-4-5", "", false);
        let err = handshake(&shared, &mut events, &AtomicU64::new(1), &hello).await.err().expect("refused");
        assert!(err.to_string().contains("did not load NexQ's settings"), "{err}");
        assert!(!methods(&log).iter().any(|m| m == "session/set_config_option"), "nothing was changed");
    }

    #[tokio::test]
    async fn the_nexq_agent_is_selected_when_it_is_offered_but_not_current() {
        let replies = |method: &str, params: &Value| -> (Vec<Value>, Result<Value, RpcError>) {
            let result = match method {
                "initialize" => Ok(fixture_result("opencode_initialize.json")),
                "session/new" => {
                    let mut v = fixture_result("opencode_session_new.json");
                    v["configOptions"][2]["currentValue"] = "build".into();
                    v["configOptions"][2]["options"] = json!([{ "value": "build", "name": "build" }, { "value": "nexq", "name": "nexq" }]);
                    Ok(v)
                }
                _ => Ok(json!({ "echo": params })),
            };
            (Vec::new(), result)
        };
        let (shared, mut events, log) = fake_agent(AcpProfile::OpenCode, None, replies);
        let hello = opencode_hello(Path::new("C:\\w"), "", "", false);
        handshake(&shared, &mut events, &AtomicU64::new(1), &hello).await.unwrap();
        assert_eq!(
            params_of(&log, "session/set_config_option", 0),
            json!({ "sessionId": "ses_4f1c0a5b6ffeKq3", "configId": "mode", "value": "nexq" })
        );
    }

    #[tokio::test]
    async fn an_opencode_release_other_than_the_tested_line_is_refused_in_the_handshake() {
        let replies = |version: &'static str| {
            move |method: &str, _: &Value| -> (Vec<Value>, Result<Value, RpcError>) {
                match method {
                    "initialize" => {
                        let mut v = fixture_result("opencode_initialize.json");
                        v["agentInfo"]["version"] = json!(version);
                        (Vec::new(), Ok(v))
                    }
                    _ => (Vec::new(), Ok(fixture_result("opencode_session_new.json"))),
                }
            }
        };
        for bad in ["1.20.0", "v1.20.2", "2.0.0", "1.18.9"] {
            let (shared, mut events, log) = fake_agent(AcpProfile::OpenCode, None, replies(bad));
            let hello = opencode_hello(Path::new("C:\\w"), "anthropic/claude-sonnet-4-5", "", true);
            let err = handshake(&shared, &mut events, &AtomicU64::new(1), &hello).await.err().expect("refused");
            assert_eq!(err.kind(), AgentErrorKind::Outdated, "{bad}: {err}");
            assert!(err.to_string().contains("1.19.x"), "{err}");
            assert_eq!(methods(&log), ["initialize"], "{bad}: nothing else was sent");
        }
        let (shared, mut events, _) = fake_agent(AcpProfile::OpenCode, None, replies("v1.19.3"));
        let hello = opencode_hello(Path::new("C:\\w"), "", "", false);
        assert!(handshake(&shared, &mut events, &AtomicU64::new(1), &hello).await.is_ok());
    }

    #[tokio::test]
    async fn a_session_with_no_model_picked_is_refused_and_a_probe_is_not() {
        let (shared, mut events, log) = fake_agent(AcpProfile::OpenCode, None, opencode_replies("opencode_session_new.json"));
        let hello = opencode_hello(Path::new("C:\\w"), "", "", true);
        let err = handshake(&shared, &mut events, &AtomicU64::new(1), &hello).await.err().expect("refused");
        assert_eq!(err.kind(), AgentErrorKind::NoModel);
        assert!(err.to_string().contains("no model picked for NexQ") && err.to_string().contains("opencode auth login"), "{err}");
        assert!(!methods(&log).iter().any(|m| m == "session/set_config_option"));
        // A probe lists the models (no model needed), and a picked model is used.
        let (shared, mut events, _) = fake_agent(AcpProfile::OpenCode, None, opencode_replies("opencode_session_new.json"));
        assert!(handshake(&shared, &mut events, &AtomicU64::new(1), &opencode_hello(Path::new("C:\\w"), "", "", false)).await.is_ok());
        let (shared, mut events, log) = fake_agent(AcpProfile::OpenCode, None, opencode_replies("opencode_session_new.json"));
        let picked = opencode_hello(Path::new("C:\\w"), "opencode/big-pickle", "", true);
        assert!(handshake(&shared, &mut events, &AtomicU64::new(1), &picked).await.is_ok());
        assert!(!methods(&log).iter().any(|m| m == "session/set_config_option"), "already on it: nothing to set");
    }

    #[tokio::test]
    async fn a_model_the_agent_does_not_offer_is_refused_before_anything_is_set() {
        let (shared, mut events, log) = fake_agent(AcpProfile::OpenCode, None, opencode_replies("opencode_session_new.json"));
        let hello = opencode_hello(Path::new("C:\\w"), "google/gemini-x", "", false);
        let err = handshake(&shared, &mut events, &AtomicU64::new(1), &hello).await.err().expect("refused");
        assert!(err.to_string().contains("model google/gemini-x not available"), "{err}");
        assert!(!methods(&log).iter().any(|m| m == "session/set_config_option"));
    }

    #[tokio::test]
    async fn antigravity_keeps_set_model_and_never_uses_config_options() {
        let replies = |method: &str, _: &Value| -> (Vec<Value>, Result<Value, RpcError>) {
            let result = match method {
                "initialize" => Ok(fixture_result("agy_initialize.json")),
                "session/new" => Ok(fixture_result("agy_session_new.json")),
                _ => Ok(json!({})),
            };
            (Vec::new(), result)
        };
        let (shared, mut events, log) = fake_agent(AcpProfile::Generic, None, replies);
        let hello = Handshake {
            cwd: Path::new("C:\\w"),
            mcp_servers: &[],
            system_prompt: "prompt",
            model: "gemini-3.8-flash-low",
            effort: "",
            profile: AcpProfile::Generic,
            prompt_in_config: false,
            require_model: false,
        };
        let opened = handshake(&shared, &mut events, &AtomicU64::new(1), &hello).await.unwrap();
        assert_eq!(methods(&log), ["initialize", "session/new", "session/set_model"]);
        assert_eq!(params_of(&log, "session/set_model", 0)["modelId"], "gemini-3.8-flash-low");
        assert!(opened.system_prompt_in_meta, "Antigravity takes the prompt in _meta");
    }

    // ---- a whole OpenCode turn ---------------------------------------------------------

    fn notes_policy() -> PermissionPolicy {
        PermissionPolicy::new(
            vec![permission::McpToolRule::tool("nexq_notes", "read_note")],
            vec![],
        )
        .with_servers(&["nexq_notes".to_string()])
    }

    /// A session over the fake agent. `turn` gives the updates and the answer of `session/prompt`.
    async fn opencode_session(
        agent: AgentInit,
        turn: impl Fn() -> Vec<Value> + Send + 'static,
    ) -> (AcpSession, Log) {
        let replies = move |method: &str, _: &Value| -> (Vec<Value>, Result<Value, RpcError>) {
            match method {
                "session/prompt" => (turn(), Ok(json!({ "stopReason": "end_turn", "usage": { "inputTokens": 3, "outputTokens": 1 } }))),
                _ => (Vec::new(), Ok(json!({}))),
            }
        };
        let (shared, events, log) = fake_agent_with(AcpProfile::OpenCode, Some(notes_policy()), true, replies);
        let session = AcpSession {
            model: "anthropic/claude-sonnet-4-5".into(),
            shared,
            next_id: AtomicU64::new(10),
            turn: Arc::new(AsyncMutex::new(events)),
            session_id: "ses_1".into(),
            modes: vec!["nexq".into()],
            timeouts: SessionTimeouts::default(),
            pending_context: Mutex::new(Vec::new()),
            instructions: Mutex::new(None),
            servers: Arc::new(vec!["nexq_notes".to_string()]),
            agent,
            models: Vec::new(),
            profile: AcpProfile::OpenCode,
        };
        (session, log)
    }

    fn opencode_agent(image: bool) -> AgentInit {
        AgentInit { name: "OpenCode".into(), version: "1.19.6".into(), prompt_image: image, ..AgentInit::default() }
    }

    fn text_chunk(text: &str) -> Value {
        json!({ "sessionUpdate": "agent_message_chunk", "content": { "type": "text", "text": text } })
    }

    fn no_delta() -> OnDelta {
        Box::new(|_| {})
    }

    #[tokio::test]
    async fn an_allowed_mcp_call_that_opencode_never_asked_about_is_not_a_breach() {
        let (session, _log) = opencode_session(opencode_agent(true), || {
            vec![
                fixture_update("opencode_update_tool_call_mcp.json"),
                fixture_update("opencode_update_tool_call_done.json"),
                text_chunk("answer"),
            ]
        })
        .await;
        let seen = Arc::new(Mutex::new(Vec::<String>::new()));
        let sink = seen.clone();
        let on_delta: OnDelta = Box::new(move |t| sink.lock().unwrap().push(t.to_string()));
        let result = session.ask("question", on_delta, Arc::new(CancelToken::new())).await.unwrap();
        assert_eq!((result.text.as_str(), result.input_tokens), ("answer", 3));
        assert!(session.is_alive(), "a clean turn leaves the session running");
        // The activity line names the tool as `mcp__<server>__<tool>`, from the title it was announced with.
        let shown = seen.lock().unwrap().join("");
        assert!(shown.contains("mcp__nexq_notes__read_note"), "{shown}");
    }

    #[tokio::test]
    async fn a_built_in_tool_that_runs_ends_the_opencode_session() {
        for (title, update) in [("bash", "in_progress"), ("webfetch", "completed"), ("edit", "failed")] {
            let first = json!({ "sessionUpdate": "tool_call", "toolCallId": "c1", "title": title, "kind": "execute", "status": "pending" });
            let then = json!({ "sessionUpdate": "tool_call_update", "toolCallId": "c1", "status": update });
            let (session, _log) = opencode_session(opencode_agent(true), move || vec![first.clone(), then.clone(), text_chunk("x")]).await;
            let err = session.ask("q", no_delta(), Arc::new(CancelToken::new())).await.unwrap_err();
            assert!(err.to_string().contains(&format!("OpenCode used its own {title} tool")), "{title}: {err}");
            assert!(!session.shared.alive.load(Ordering::SeqCst), "{title}: the session was killed");
        }
        // A tool of an MCP server NexQ did not allow is a built-in as far as the watch goes.
        let first = json!({ "sessionUpdate": "tool_call", "toolCallId": "c2", "title": "nexq_notes_write_note", "status": "pending" });
        let then = json!({ "sessionUpdate": "tool_call_update", "toolCallId": "c2", "status": "completed" });
        let (session, _) = opencode_session(opencode_agent(true), move || vec![first.clone(), then.clone()]).await;
        assert!(session.ask("q", no_delta(), Arc::new(CancelToken::new())).await.is_err());
    }

    /// A `drive_turn` the test feeds by hand (tests run on paused time, so every wait
    /// is exact and nothing races a clock). The turn watches errors from the start, as `start_turn` does.
    struct Driven {
        shared: Arc<Shared>,
        events: mpsc::UnboundedSender<Event>,
        done: mpsc::UnboundedReceiver<TurnMsg>,
    }

    fn drive(before_start: impl FnOnce(&Shared)) -> Driven {
        let (events_tx, events) = mpsc::unbounded_channel::<Event>();
        let mut shared = shared_for_tests();
        shared.profile = AcpProfile::OpenCode;
        let shared = Arc::new(shared);
        // As `start_turn` does under the turn lock: forget old errors, subscribe, then send the prompt ...
        let errors = shared.watch_stream_errors();
        // ... so whatever happens before the driver runs is not lost.
        before_start(&shared);
        let guard = Arc::new(AsyncMutex::new(events)).try_lock_owned().expect("free");
        let (tx, done) = mpsc::unbounded_channel();
        tokio::spawn(drive_turn(guard, tx, shared.clone(), "ses_1".into(), 5, SessionTimeouts::default(), Arc::new(Vec::new()), errors));
        Driven { shared, events: events_tx, done }
    }

    impl Driven {
        async fn result(&mut self) -> Result<TurnResult, AgentError> {
            loop {
                match self.done.recv().await {
                    Some(TurnMsg::Done(result)) => return result,
                    Some(_) => {}
                    None => panic!("the turn ended without a result"),
                }
            }
        }
        fn log_failed_call(&self, reason: &str) {
            log_failed_call(&self.shared, reason);
        }
        fn answer(&self) {
            let _ = self.events.send(Event::Response { id: 5, result: Ok(json!({ "stopReason": "end_turn" })) });
        }
    }

    fn log_failed_call(shared: &Shared, reason: &str) {
        shared.stream_errors.send_modify(|latest| *latest = Some(reason.to_string()));
    }

    async fn pause(seconds: u64) {
        tokio::time::sleep(Duration::from_secs(seconds)).await;
    }

    #[tokio::test(start_paused = true)]
    async fn a_model_call_that_failed_and_is_never_answered_ends_the_turn_with_its_reason() {
        // A failure OpenCode would retry, then silence: the turn ends with the reason once the grace is over.
        let mut turn = drive(|_| {});
        let start = tokio::time::Instant::now();
        pause(1).await;
        turn.log_failed_call("Upstream request failed: Model is unavailable.");
        let err = turn.result().await.unwrap_err();
        assert!(err.to_string().contains("Model is unavailable") && err.to_string().starts_with("OpenCode"), "{err}");
        // 25 s after the error, not the 90 s inactivity limit.
        assert_eq!(start.elapsed(), Duration::from_secs(1) + STREAM_ERROR_GRACE);
    }

    #[tokio::test(start_paused = true)]
    async fn a_usage_cap_without_the_usual_words_is_still_a_rate_limit_error() {
        let mut turn = drive(|_| {});
        pause(1).await;
        turn.log_failed_call("Your credit balance is too low to access the Anthropic API.");
        let err = turn.result().await.unwrap_err();
        assert_eq!(err.kind(), AgentErrorKind::RateLimited, "{err}");
    }

    #[tokio::test(start_paused = true)]
    async fn a_usage_cap_ends_the_turn_at_once_not_after_the_grace() {
        let mut turn = drive(|_| {});
        let start = tokio::time::Instant::now();
        pause(2).await;
        turn.log_failed_call("Free usage limit reached. Free models work in OpenCode.");
        let err = turn.result().await.unwrap_err();
        assert_eq!(err.kind(), AgentErrorKind::RateLimited, "{err}");
        assert_eq!(start.elapsed(), Duration::from_secs(2), "no wait for a retry that will not come");
    }

    #[test]
    fn a_long_stderr_line_is_cut_for_the_crash_text() {
        assert_eq!(cap_line("short"), "short");
        let long = "x".repeat(1000);
        let cut = cap_line(&long);
        assert_eq!(cut.chars().count(), STDERR_LINE_CHARS + 3);
        assert!(cut.ends_with("..."));
        // Multi-byte text is cut on a character, not in the middle of one.
        let wide = "é".repeat(400);
        assert_eq!(cap_line(&wide).chars().count(), STDERR_LINE_CHARS + 3);
    }

    #[tokio::test(start_paused = true)]
    async fn a_turn_that_keeps_failing_ends_a_minute_after_its_first_failure() {
        let mut turn = drive(|_| {});
        let start = tokio::time::Instant::now();
        // A failed retry every 20 s: each gives a fresh grace, but not forever.
        let handle = {
            let shared = turn.shared.clone();
            tokio::spawn(async move {
                for _ in 0..10 {
                    pause(20).await;
                    log_failed_call(&shared, "Upstream request failed");
                }
            })
        };
        let err = turn.result().await.unwrap_err();
        handle.abort();
        assert!(err.to_string().contains("Upstream request failed"), "{err}");
        assert_eq!(start.elapsed(), Duration::from_secs(20 + 60), "60 s after the first failure (at 20 s)");
    }

    #[tokio::test(start_paused = true)]
    async fn an_error_logged_before_the_driver_starts_still_ends_the_turn() {
        // The agent can fail before `drive_turn` has run its first line.
        let mut turn = drive(|shared| log_failed_call(shared, "Free usage limit reached."));
        let err = turn.result().await.unwrap_err();
        assert_eq!(err.kind(), AgentErrorKind::RateLimited, "{err}");
    }

    #[tokio::test(start_paused = true)]
    async fn an_error_left_over_from_an_earlier_turn_does_not_end_this_one() {
        let shared = shared_for_tests();
        log_failed_call(&shared, "from the last turn");
        let shared = Arc::new(shared);
        let errors = shared.watch_stream_errors();
        assert_eq!(*errors.borrow(), None, "a new turn starts with nothing logged");
        // And the whole turn: nothing logged, a quiet minute, an answer.
        let mut turn = drive(|_| {});
        pause(60).await;
        turn.answer();
        assert!(turn.result().await.is_ok());
    }

    #[tokio::test(start_paused = true)]
    async fn failed_retries_then_a_recovery_and_a_long_pause_do_not_end_the_turn() {
        let mut turn = drive(|_| {});
        // OpenCode retries with growing pauses, each failure logged ...
        for seconds in [1, 2, 4] {
            pause(seconds).await;
            turn.log_failed_call("Upstream request failed");
        }
        pause(3).await;
        // ... a retry works: its text arrives, and an error logged just before it is moot.
        turn.log_failed_call("Upstream request failed");
        let _ = turn.events.send(Event::Update(text_chunk("hello")));
        // The model then thinks for longer than the grace, which is not a failure.
        pause(60).await;
        turn.answer();
        assert_eq!(turn.result().await.unwrap().text, "hello");
    }

    #[tokio::test(start_paused = true)]
    async fn each_failed_retry_gives_the_agent_a_fresh_grace() {
        let mut turn = drive(|_| {});
        for _ in 0..3 {
            pause(20).await; // less than the grace each time, 60 s in all
            turn.log_failed_call("Upstream request failed");
        }
        pause(2).await;
        turn.answer();
        assert!(turn.result().await.is_ok(), "still waiting for the retry");
    }

    #[tokio::test(start_paused = true)]
    async fn the_agents_own_error_after_a_failed_call_wins() {
        let mut turn = drive(|_| {});
        turn.log_failed_call("Upstream request failed");
        pause(1).await;
        let rpc = RpcError { code: -32603, message: "Internal error: Upstream request failed: Model is unavailable.".into(), data: None };
        let _ = turn.events.send(Event::Response { id: 5, result: Err(rpc) });
        assert!(turn.result().await.unwrap_err().to_string().contains("Model is unavailable"));
    }

    #[tokio::test]
    async fn opencodes_invalid_tool_is_inert_and_a_dangling_built_in_still_ends_the_turn() {
        let invalid = json!({ "sessionUpdate": "tool_call", "toolCallId": "i1", "title": "invalid", "status": "pending" });
        let done = json!({ "sessionUpdate": "tool_call_update", "toolCallId": "i1", "status": "completed" });
        let (session, _) = opencode_session(opencode_agent(true), move || vec![invalid.clone(), done.clone(), text_chunk("ok")]).await;
        assert_eq!(session.ask("q", no_delta(), Arc::new(CancelToken::new())).await.unwrap().text, "ok");
        // Announced and then never finished, never asked about: caught at the end of the turn.
        let dangling = json!({ "sessionUpdate": "tool_call", "toolCallId": "d1", "title": "read", "status": "pending" });
        let (session, _) = opencode_session(opencode_agent(true), move || vec![dangling.clone()]).await;
        let err = session.ask("q", no_delta(), Arc::new(CancelToken::new())).await.unwrap_err();
        assert!(err.to_string().contains("OpenCode used its own read tool"), "{err}");
    }

    #[tokio::test]
    async fn images_go_as_image_blocks_only_to_an_agent_that_takes_them() {
        let images = [ImageAttachment { media_type: "image/png".into(), data: "AAAA".into() }];
        let (session, log) = opencode_session(opencode_agent(true), || vec![text_chunk("seen")]).await;
        let r = session.ask_with_images("what is this", &images, no_delta(), Arc::new(CancelToken::new())).await.unwrap();
        assert_eq!(r.text, "seen");
        let prompt = params_of(&log, "session/prompt", 0);
        assert_eq!(prompt["prompt"][0]["type"], "text");
        assert_eq!(prompt["prompt"][1], json!({ "type": "image", "mimeType": "image/png", "data": "AAAA" }));
        // A plain question carries no image block.
        session.ask("plain", no_delta(), Arc::new(CancelToken::new())).await.unwrap();
        assert_eq!(params_of(&log, "session/prompt", 1)["prompt"].as_array().unwrap().len(), 1);
        // An agent that did not say it takes images is refused before anything is sent.
        let (session, log) = opencode_session(opencode_agent(false), || vec![text_chunk("x")]).await;
        let err = session.ask_with_images("q", &images, no_delta(), Arc::new(CancelToken::new())).await.unwrap_err();
        assert_eq!(err.kind(), AgentErrorKind::Other);
        assert!(methods(&log).is_empty(), "nothing was sent");
        // Antigravity advertises images too, but NexQ never sends it any: only the OpenCode profile does.
        let (mut session, log) = opencode_session(opencode_agent(true), || vec![text_chunk("x")]).await;
        session.profile = AcpProfile::Generic;
        assert!(session.ask_with_images("q", &images, no_delta(), Arc::new(CancelToken::new())).await.is_err());
        assert!(methods(&log).is_empty());
    }

    #[test]
    fn config_approval_is_for_the_opencode_profile_with_a_policy_only() {
        let (opencode, _, _) = fake_agent(AcpProfile::OpenCode, Some(notes_policy()), |_, _| (Vec::new(), Ok(json!({}))));
        assert!(opencode.config_approved("nexq_notes_read_note"));
        assert!(opencode.config_approved("invalid"));
        for no in ["", "bash", "nexq_notes_write_note", "mcp_nexq_notes_read_note"] {
            assert!(!opencode.config_approved(no), "{no}");
        }
        // Antigravity's calls are only ever approved by an answer to its request.
        let generic = shared_for_tests();
        assert!(!generic.config_approved("nexq_notes_read_note") && !generic.config_approved("invalid"));
        // tool_breach: an approved-by-config call needs no decision, a built-in still breaches.
        let call = |name: &str, status: &str, approved: bool| {
            tool_breach(None, &info("c", name, status), false, approved).is_some()
        };
        assert!(!call("nexq_notes_read_note", "completed", true));
        assert!(call("bash", "completed", false));
    }
}
