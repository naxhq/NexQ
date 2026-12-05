//! Settings commands for personal sources: notes folders, MCP servers (pasted
//! JSON, a form, Claude Code import), the tool check, saved secrets and
//! opening a note.
//!
//! Secret values (secret env vars, every HTTP header value) go to Credential
//! Manager under `mcp_json::credential_id` / `header_credential_id` and never
//! come back over IPC: a returned `McpServer` holds only names.
//!
//! The webview has no CSP, so anything it sends is untrusted. Backend state
//! (`AppState::personal_sources`, set by `set_personal_sources`) is the source
//! of truth: a server is looked up there by id, keys are derived against the
//! keys saved there, and a stored secret is only ever handed to the server
//! that was saved with it (same command, arguments, URL and plain
//! environment). Change any of those and the secrets must be typed again.

use crate::credentials::CredentialManager;
use crate::llm::cli_agent::mcp_check::{list_server_tools_with_hints, CheckFailure};
use crate::sources::config::{
    is_valid_tool_full_name, EnvVar, McpCheckStatus, McpServer, McpTransport, PersonalSourcesConfig,
};
use crate::sources::dedupe::{find_duplicate, plan_repair, plan_saved_merges, MergePlan};
use crate::sources::launch::folder_problem;
use crate::sources::mcp_json::{
    credential_id, header_credential_id, into_server, is_secret_name, merge_checked_tools,
    parse_mcp_json, read_claude_code_entries, unique_key, RawServer, SecretValue,
};
use crate::sources::notes::{inspect_folder, NotesFolderInfo};
use crate::state::AppState;
use crate::user_error::UserError;
use crate::workspace::sources_seed;
use crate::workspace::types::ItemKind;
use serde::{Deserialize, Serialize};
use std::path::Path;
use std::sync::atomic::Ordering;
use tauri::{command, AppHandle, State};

// ── Secret storage ──────────────────────────────────────────────────────────

/// Where saved secret values live (Credential Manager in the app, memory in
/// tests).
pub trait SecretStore {
    fn get(&self, id: &str) -> Option<String>;
    fn set(&self, id: &str, value: &str) -> Result<(), String>;
    fn delete(&self, id: &str);
}

/// Windows Credential Manager through [`CredentialManager`].
struct SystemSecrets(CredentialManager);

impl SystemSecrets {
    fn new() -> Self {
        Self(CredentialManager::new())
    }
}

impl SecretStore for SystemSecrets {
    fn get(&self, id: &str) -> Option<String> {
        self.0.get_key(id).ok().flatten()
    }

    fn set(&self, id: &str, value: &str) -> Result<(), String> {
        self.0.store_key(id, value)
    }

    fn delete(&self, id: &str) {
        if let Err(e) = self.0.delete_key(id) {
            log::warn!("could not delete a saved server secret ({id}): {e}");
        }
    }
}

/// A saved secret by credential id, for building a session's launch.
pub(crate) fn saved_secret(id: &str) -> Option<String> {
    SystemSecrets::new().get(id)
}

/// A new server starts with no secrets: whatever an earlier server of the same
/// key left under these ids goes before the new values are stored.
fn forget_leftovers(store: &dyn SecretStore, secrets: &[SecretValue]) {
    for secret in secrets {
        store.delete(&secret.credential_id);
    }
}

/// The message for a secret that could not be saved. It names this PC's store: the Windows
/// Credential Manager, the macOS Keychain or the Linux Secret Service.
fn keyring_failure_message_code() -> &'static str {
    if cfg!(target_os = "macos") {
        "sources.secretSaveFailedMac"
    } else if cfg!(target_os = "linux") {
        "sources.secretSaveFailedLinux"
    } else {
        "sources.secretSaveFailed"
    }
}

/// Store every secret, or none: a failure puts back what this call changed.
fn store_secrets(store: &dyn SecretStore, secrets: &[SecretValue]) -> Result<(), UserError> {
    let mut done: Vec<(&str, Option<String>)> = Vec::new();
    for secret in secrets {
        let previous = store.get(&secret.credential_id);
        if let Err(e) = store.set(&secret.credential_id, &secret.value) {
            for (id, previous) in done.into_iter().rev() {
                match previous {
                    Some(value) => {
                        let _ = store.set(id, &value);
                    }
                    None => store.delete(id),
                }
            }
            return Err(UserError::because(keyring_failure_message_code(), e));
        }
        done.push((&secret.credential_id, previous));
    }
    Ok(())
}

/// Credential ids of every secret `server` keeps: its secret env vars and each
/// header.
pub fn secret_ids(server: &McpServer) -> Vec<String> {
    let mut ids: Vec<String> = server
        .env
        .iter()
        .filter(|e| e.secret)
        .map(|e| credential_id(&server.key, &e.name))
        .collect();
    if let McpTransport::Http { header_names, .. } = &server.transport {
        ids.extend(header_names.iter().map(|h| header_credential_id(&server.key, h)));
    }
    ids
}

/// Secrets `old` kept that `new` no longer does.
fn stale_credential_ids(old: &McpServer, new: &McpServer) -> Vec<String> {
    let kept = secret_ids(new);
    secret_ids(old).into_iter().filter(|id| !kept.contains(id)).collect()
}

/// A server key the generated mcp-config and the credential ids can trust:
/// lowercase letters, digits and `-` only (so never `__`, `:` or a path).
pub fn is_valid_key(key: &str) -> bool {
    !key.is_empty() && key.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}

/// Everything a stored secret is tied to: where the server starts (command
/// and arguments, or URL), its plain environment, and which secret variables
/// and headers it takes (by name). A changed target must not receive the old
/// secrets, so adding, removing or renaming a secret variable or header counts.
#[derive(Debug, PartialEq)]
struct LaunchTarget {
    transport: McpTransport,
    plain_env: Vec<(String, String)>,
    secret_names: Vec<String>,
    header_names: Vec<String>,
}

fn launch_target(transport: &McpTransport, env: &[EnvVar]) -> LaunchTarget {
    let mut headers: Vec<String> = Vec::new();
    let transport = match transport {
        McpTransport::Http { url, header_names } => {
            headers = header_names.iter().map(|h| h.to_ascii_uppercase()).collect();
            McpTransport::Http { url: url.clone(), header_names: Vec::new() }
        }
        other => other.clone(),
    };
    let mut plain_env: Vec<(String, String)> = env
        .iter()
        .filter(|v| !v.secret)
        .map(|v| (v.name.to_ascii_uppercase(), v.value.clone().unwrap_or_default()))
        .collect();
    let mut secret_names: Vec<String> =
        env.iter().filter(|v| v.secret).map(|v| v.name.to_ascii_uppercase()).collect();
    plain_env.sort();
    secret_names.sort();
    headers.sort();
    LaunchTarget { transport, plain_env, secret_names, header_names: headers }
}

/// Does `new` start somewhere other than the saved `old`?
fn target_changed(old: &McpServer, new_transport: &McpTransport, new_env: &[EnvVar]) -> bool {
    launch_target(&old.transport, &old.env) != launch_target(new_transport, new_env)
}

/// Most servers kept in `AppState::pending_servers`.
const PENDING_SERVERS_MAX: usize = 32;
/// How long a server the webview has not saved yet keeps its key reserved.
const PENDING_KEY_HOLD: std::time::Duration = std::time::Duration::from_secs(60);

/// The saved server with this id (backend state, never the frontend's copy):
/// one the webview has saved, else one it was just handed and has not saved yet.
fn saved_server(state: &AppState, id: &str) -> Option<McpServer> {
    let saved = state.personal_sources.read().ok()?.mcp_servers.iter().find(|s| s.id == id).cloned();
    saved.or_else(|| state.pending_servers.lock().ok()?.iter().find(|(s, _)| s.id == id).map(|(s, _)| s.clone()))
}

/// Make `server` known to backend state before the webview saves its config,
/// so a Check or an edit finds it. A server already saved is replaced there; a
/// new one waits in `pending_servers`, and reserves its key for a short while.
fn upsert_saved(state: &AppState, server: &McpServer) {
    if let Ok(mut cfg) = state.personal_sources.write() {
        if let Some(slot) = cfg.mcp_servers.iter_mut().find(|s| s.id == server.id) {
            *slot = server.clone();
            return;
        }
    }
    if let Ok(mut pending) = state.pending_servers.lock() {
        pending.retain(|(s, _)| s.id != server.id);
        pending.push((server.clone(), std::time::Instant::now()));
        let excess = pending.len().saturating_sub(PENDING_SERVERS_MAX);
        pending.drain(..excess);
    }
}

/// The webview dropped these servers without saving them: forget them and free
/// their keys.
#[command]
pub fn discard_pending_mcp_servers(ids: Vec<String>, state: State<'_, AppState>) -> Result<(), UserError> {
    if let Ok(mut pending) = state.pending_servers.lock() {
        pending.retain(|(s, _)| !ids.contains(&s.id));
    }
    Ok(())
}

/// Keys a new server must not take: the saved servers' keys, and those of
/// servers handed to the webview within the last [`PENDING_KEY_HOLD`] (several
/// added together, before any is saved).
fn taken_keys_at(state: &AppState, now: std::time::Instant) -> Vec<String> {
    let mut keys: Vec<String> = state
        .personal_sources
        .read()
        .map(|c| c.mcp_servers.iter().map(|s| s.key.clone()).collect())
        .unwrap_or_default();
    if let Ok(pending) = state.pending_servers.lock() {
        keys.extend(
            pending
                .iter()
                .filter(|(_, at)| now.saturating_duration_since(*at) < PENDING_KEY_HOLD)
                .map(|(s, _)| s.key.clone()),
        );
    }
    keys
}

fn saved_keys(state: &AppState) -> Vec<String> {
    taken_keys_at(state, std::time::Instant::now())
}

// ── Notes folders ───────────────────────────────────────────────────────────

/// Does the folder exist, how many notes does it hold, and may it be a notes
/// folder at all (`problem`). Called when a folder is added and when a card
/// is shown.
#[command]
pub async fn inspect_notes_folder(path: String) -> Result<NotesFolderInfo, UserError> {
    tokio::task::spawn_blocking(move || {
        let path = Path::new(&path);
        let mut info = inspect_folder(path);
        if let Some(problem) = folder_problem(path) {
            info.problem = Some(problem.message);
            info.problem_code = Some(problem.code);
        }
        info
    })
    .await
    .map_err(|e| UserError::because("sources.folderLookFailed", e))
}

/// Is `path` a file inside one of the enabled notes folders? Both sides are
/// resolved first, so `..` and links cannot lead out. A path that doesn't
/// exist is never inside.
pub fn is_inside_enabled_folder(path: &Path, cfg: &PersonalSourcesConfig) -> bool {
    let Ok(real) = std::fs::canonicalize(path) else {
        return false;
    };
    cfg.enabled_folders().iter().any(|folder| {
        std::fs::canonicalize(&folder.path)
            .map(|root| real.starts_with(root))
            .unwrap_or(false)
    })
}

/// Extensions a note chip may open. Anything that could run (`.exe`, `.bat`,
/// `.lnk`, scripts) or that renders active content (`.html`) is not here.
const OPENABLE_EXTENSIONS: [&str; 22] = [
    "md", "markdown", "txt", "text", "org", "rtf", "pdf", "png", "jpg", "jpeg", "gif", "webp", "csv",
    "tsv", "json", "yaml", "yml", "docx", "xlsx", "pptx", "odt", "ods",
];

fn is_openable_note(path: &Path) -> bool {
    path.is_file()
        && path
            .extension()
            .and_then(|e| e.to_str())
            .is_some_and(|e| OPENABLE_EXTENSIONS.contains(&e.to_ascii_lowercase().as_str()))
}

/// Open a note with the system's default app, only if it is inside an enabled
/// notes folder (and is a kind of file that shows rather than runs).
#[command]
pub fn open_source_file(path: String, state: State<'_, AppState>) -> Result<(), UserError> {
    let cfg = state
        .personal_sources
        .read()
        .map_err(|_| UserError::new("sources.readFailed"))?
        .clone();
    let target = Path::new(&path);
    if !is_inside_enabled_folder(target, &cfg) {
        return Err(UserError::new("sources.fileNotInFolder"));
    }
    if !is_openable_note(target) {
        return Err(UserError::new("sources.fileKindNotOpened"));
    }
    #[cfg(target_os = "windows")]
    let program = "explorer";
    #[cfg(target_os = "macos")]
    let program = "open";
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    let program = "xdg-open";
    std::process::Command::new(program)
        .arg(target)
        .spawn()
        .map(|_| ())
        .map_err(|e| UserError::because("sources.openFailed", e).with("path", path.as_str()))
}

/// Which of these environment variable names hold a secret (their values go to
/// Credential Manager, and the form hides them). The one place that decides.
#[command]
pub fn classify_secret_names(names: Vec<String>) -> Vec<bool> {
    names.iter().map(|n| is_secret_name(n.trim())).collect()
}

// ── MCP servers: import ─────────────────────────────────────────────────────

/// Servers added from raw entries: unique keys (also among the servers added
/// in this call), secrets split out and stored. An entry that starts the same
/// thing as a server in `existing` (saved, or handed out a moment ago) or as an
/// earlier entry of this call is not created: the server that is already there
/// comes back instead, with its own secrets untouched. A server exists once.
fn add_servers(
    store: &dyn SecretStore,
    entries: Vec<(String, RawServer)>,
    taken_keys: &[String],
    existing: &[McpServer],
) -> Result<Vec<McpServer>, UserError> {
    let mut taken = taken_keys.to_vec();
    let mut known: Vec<McpServer> = existing.to_vec();
    let mut servers = Vec::new();
    let mut secrets: Vec<SecretValue> = Vec::new();
    for (name, raw) in entries {
        let (server, server_secrets) = into_server(&name, raw, &taken);
        if let Some(same) = find_duplicate(&server, &known) {
            if !servers.iter().any(|s: &McpServer| s.id == same.id) {
                servers.push(same.clone());
            }
            continue;
        }
        taken.push(server.key.clone());
        secrets.extend(server_secrets);
        known.push(server.clone());
        servers.push(server);
    }
    forget_leftovers(store, &secrets);
    store_secrets(store, &secrets)?;
    Ok(servers)
}

/// Servers a new one is compared with: the saved ones, and those handed to the
/// webview within the last [`PENDING_KEY_HOLD`] that it has not saved yet.
fn known_servers(state: &AppState) -> Vec<McpServer> {
    let mut known: Vec<McpServer> = state.personal_sources.read().map(|c| c.mcp_servers.clone()).unwrap_or_default();
    if let Ok(pending) = state.pending_servers.lock() {
        let now = std::time::Instant::now();
        known.extend(
            pending
                .iter()
                .filter(|(_, at)| now.saturating_duration_since(*at) < PENDING_KEY_HOLD)
                .map(|(s, _)| s.clone()),
        );
    }
    known
}

/// Only servers that are new need to be kept for the webview's save.
fn stage_new_servers(state: &AppState, servers: &[McpServer], known: &[McpServer]) {
    servers.iter().filter(|s| !known.iter().any(|k| k.id == s.id)).for_each(|s| upsert_saved(state, s));
}

fn import_json(
    store: &dyn SecretStore,
    json: &str,
    taken_keys: &[String],
    existing: &[McpServer],
) -> Result<Vec<McpServer>, UserError> {
    add_servers(store, parse_mcp_json(json)?, taken_keys, existing)
}

/// Add the servers in pasted `mcpServers` JSON. Secret values are stored in
/// Credential Manager and are not in the returned servers. New keys avoid the
/// keys NexQ has saved (not a list the webview sends).
#[command]
pub fn import_mcp_servers_json(json: String, state: State<'_, AppState>) -> Result<Vec<McpServer>, UserError> {
    let known = known_servers(&state);
    let servers = import_json(&SystemSecrets::new(), &json, &saved_keys(&state), &known)?;
    stage_new_servers(&state, &servers, &known);
    Ok(servers)
}

/// A server in Claude Code's own config, for the import picker.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ClaudeCodeMcpServer {
    pub name: String,
    /// `node s.js`, or the URL.
    pub summary: String,
    /// `"stdio"` | `"http"`; `"unsupported"` when it cannot be imported.
    pub transport: String,
    /// An HTTP server Claude Code signs in to itself (OAuth): imported off.
    pub needs_sign_in: bool,
    /// Why it can't be imported at all (SSE, a malformed entry), in English.
    pub unsupported: Option<String>,
    /// The code of `unsupported` in the backend catalog (and its values), so the window shows it in
    /// the user's language.
    #[serde(default)]
    pub unsupported_code: Option<String>,
    #[serde(default)]
    pub unsupported_params: Option<serde_json::Map<String, serde_json::Value>>,
}

fn summarize(raw: &RawServer) -> (String, &'static str) {
    match &raw.transport {
        McpTransport::Stdio { command, args } => {
            let mut parts = vec![command.clone()];
            parts.extend(args.iter().cloned());
            (parts.join(" "), "stdio")
        }
        McpTransport::Http { url, .. } => (url.clone(), "http"),
    }
}

fn list_claude_code(claude_json: &str) -> Result<Vec<ClaudeCodeMcpServer>, UserError> {
    Ok(read_claude_code_entries(claude_json)?
        .into_iter()
        .map(|(name, parsed)| match parsed {
            Ok(raw) => {
                let (summary, transport) = summarize(&raw);
                ClaudeCodeMcpServer {
                    name,
                    summary,
                    transport: transport.to_string(),
                    needs_sign_in: raw.oauth,
                    unsupported: None,
                    unsupported_code: None,
                    unsupported_params: None,
                }
            }
            Err(reason) => ClaudeCodeMcpServer {
                name,
                summary: String::new(),
                transport: "unsupported".to_string(),
                needs_sign_in: false,
                unsupported: Some(reason.message),
                unsupported_code: Some(reason.code),
                unsupported_params: Some(reason.params),
            },
        })
        .collect())
}

fn import_claude_code(
    store: &dyn SecretStore,
    claude_json: &str,
    names: &[String],
    taken_keys: &[String],
    existing: &[McpServer],
) -> Result<Vec<McpServer>, UserError> {
    let all = read_claude_code_entries(claude_json)?;
    let mut picked = Vec::new();
    for name in names {
        match all.iter().find(|(n, _)| n == name) {
            Some((n, Ok(raw))) => picked.push((n.clone(), raw.clone())),
            Some((_, Err(reason))) => return Err(reason.clone()),
            None => return Err(UserError::new("sources.noClaudeServer").with("name", name.as_str())),
        }
    }
    add_servers(store, picked, taken_keys, existing)
}

/// `%USERPROFILE%\.claude.json`, read only when asked.
fn read_claude_json() -> Result<Option<String>, UserError> {
    let Some(home) = std::env::var_os("USERPROFILE").or_else(|| std::env::var_os("HOME")) else {
        return Ok(None);
    };
    let path = Path::new(&home).join(".claude.json");
    match std::fs::read_to_string(&path) {
        Ok(text) => Ok(Some(text)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(UserError::because("sources.claudeConfigReadFailed", e)),
    }
}

/// The MCP servers set up in Claude Code (user scope), for the import picker.
/// Reads `%USERPROFILE%\.claude.json` only when called.
#[command]
pub fn list_claude_code_mcp_servers() -> Result<Vec<ClaudeCodeMcpServer>, UserError> {
    match read_claude_json()? {
        Some(text) => list_claude_code(&text),
        None => Ok(Vec::new()),
    }
}

/// Copy the named Claude Code servers into NexQ. A server that signs in with
/// OAuth comes back `needs_sign_in` and off; header values and secret env
/// values are stored in Credential Manager.
#[command]
pub fn import_claude_code_mcp_servers(
    names: Vec<String>,
    state: State<'_, AppState>,
) -> Result<Vec<McpServer>, UserError> {
    let text = read_claude_json()?.ok_or_else(|| UserError::new("sources.noHome"))?;
    let known = known_servers(&state);
    let servers = import_claude_code(&SystemSecrets::new(), &text, &names, &saved_keys(&state), &known)?;
    stage_new_servers(&state, &servers, &known);
    Ok(servers)
}

// ── MCP servers: the add/edit form ──────────────────────────────────────────

/// One name/value row of the form (an env var or an HTTP header).
#[derive(Clone, PartialEq, Serialize, Deserialize)]
pub struct FormPair {
    pub name: String,
    /// A secret left blank on an existing server keeps its saved value.
    pub value: String,
}

impl std::fmt::Debug for FormPair {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("FormPair").field("name", &self.name).field("value", &"<redacted>").finish()
    }
}

/// The add/edit server form.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct McpServerForm {
    /// `None` for a new server.
    pub id: Option<String>,
    /// Ignored: an edit keeps the saved server's key and a new server's key is
    /// derived from its name. Kept so the form shape stays the same.
    pub key: Option<String>,
    pub label: String,
    /// For HTTP only the `url` is read: header names come from `headers`.
    pub transport: McpTransport,
    pub env: Vec<FormPair>,
    pub headers: Vec<FormPair>,
}

/// The secrets a form brings: every non-blank secret env value and header
/// value. A blank one is skipped when `has_stored(credential id)` (the saved
/// value stays), else it is an error.
pub fn form_secrets(
    form: &McpServerForm,
    key: &str,
    has_stored: &dyn Fn(&str) -> bool,
) -> Result<Vec<SecretValue>, UserError> {
    let mut secrets = Vec::new();
    let mut take = |id: String, missing: UserError, value: &str| -> Result<(), UserError> {
        if !value.is_empty() {
            secrets.push(SecretValue { credential_id: id, value: value.to_string() });
        } else if !has_stored(&id) {
            return Err(missing);
        }
        Ok(())
    };
    for pair in form.env.iter().filter(|p| is_secret_name(p.name.trim())) {
        let name = pair.name.trim();
        take(credential_id(key, name), UserError::new("sources.formSecretNeedsValue").with("name", name), &pair.value)?;
    }
    if matches!(form.transport, McpTransport::Http { .. }) {
        for pair in &form.headers {
            let name = pair.name.trim();
            take(header_credential_id(key, name), UserError::new("sources.formHeaderNeedsValue").with("name", name), &pair.value)?;
        }
    }
    Ok(secrets)
}

/// A form turned into a server.
#[derive(Debug)]
struct FormBuild {
    server: McpServer,
    /// The secrets the form typed (blank ones that keep a stored value are not here).
    secrets: Vec<SecretValue>,
    /// The edit moved the server: the old secrets are not kept.
    target_changed: bool,
}

/// Check the form and build the server it describes plus the secrets to store.
/// `old` is the saved server being edited, from backend state: its key stays
/// (the form's own `key` is ignored), and so do its tool switches and on/off
/// state; it counts as unchecked again. `taken_keys` are the saved servers'
/// keys, for a new server's key. `stored` says whether a secret is saved; it
/// is not consulted when the edit changes where the server starts, so every
/// secret must then be typed again.
fn build_form_server(
    form: &McpServerForm,
    taken_keys: &[String],
    old: Option<&McpServer>,
    stored: &dyn Fn(&str) -> bool,
) -> Result<FormBuild, UserError> {
    let label = form.label.trim();
    if label.is_empty() {
        return Err(UserError::new("sources.formNeedsName"));
    }
    let key = match old {
        Some(old) => old.key.clone(),
        None => unique_key(label, taken_keys),
    };
    if !is_valid_key(&key) {
        return Err(UserError::new("sources.formBadKey"));
    }

    let transport = match &form.transport {
        McpTransport::Stdio { command, args } => {
            let command = command.trim();
            if command.is_empty() {
                return Err(UserError::new("sources.formNeedsCommand"));
            }
            McpTransport::Stdio {
                command: command.to_string(),
                args: args.iter().map(|a| a.trim().to_string()).filter(|a| !a.is_empty()).collect(),
            }
        }
        McpTransport::Http { url, .. } => {
            let url = url.trim();
            if !(url.starts_with("http://") || url.starts_with("https://")) {
                return Err(UserError::new("sources.formBadUrl"));
            }
            let mut names: Vec<String> = Vec::new();
            for pair in &form.headers {
                let name = pair.name.trim();
                if name.is_empty() {
                    return Err(UserError::new("sources.formHeaderNeedsName"));
                }
                if names.iter().any(|n| n.eq_ignore_ascii_case(name)) {
                    return Err(UserError::new("sources.formHeaderTwice").with("name", name));
                }
                names.push(name.to_string());
            }
            McpTransport::Http { url: url.to_string(), header_names: names }
        }
    };

    let mut env: Vec<EnvVar> = Vec::new();
    if matches!(transport, McpTransport::Stdio { .. }) {
        for pair in &form.env {
            let name = pair.name.trim();
            if name.is_empty() {
                return Err(UserError::new("sources.formEnvNeedsName"));
            }
            if name.contains('=') || name.contains(char::is_whitespace) {
                return Err(UserError::new("sources.formEnvBadName").with("name", name));
            }
            if env.iter().any(|e| e.name.eq_ignore_ascii_case(name)) {
                return Err(UserError::new("sources.formEnvTwice").with("name", name));
            }
            env.push(if is_secret_name(name) {
                EnvVar { name: name.to_string(), value: None, secret: true }
            } else {
                EnvVar { name: name.to_string(), value: Some(pair.value.clone()), secret: false }
            });
        }
    }

    // Only what the saved transport kind actually uses is read for secrets.
    let for_secrets = McpServerForm {
        transport: transport.clone(),
        env: form.env.iter().filter(|_| matches!(transport, McpTransport::Stdio { .. })).cloned().collect(),
        ..form.clone()
    };
    let changed = old.is_some_and(|o| target_changed(o, &transport, &env));
    // Only the server being edited may keep a stored secret: a new server never
    // picks up a leftover one under its key.
    let secrets = form_secrets(&for_secrets, &key, &|id| old.is_some() && !changed && stored(id)).map_err(|e| if changed { UserError::new("sources.formSecretsReset") } else { e })?;

    let server = McpServer {
        id: old.map(|o| o.id.clone()).unwrap_or_else(|| uuid::Uuid::new_v4().to_string()),
        key,
        label: label.to_string(),
        transport,
        // A new server starts off, and so does one an edit moved: it is
        // checked (again) first, then switched on.
        enabled: old.is_some_and(|o| o.enabled) && !changed,
        env,
        tools: old
            .map(|o| {
                let mut tools = o.tools.clone();
                // Hints belong to what the server was: after a move they are unknown again.
                if changed {
                    crate::sources::config::clear_tool_hints(&mut tools);
                }
                tools
            })
            .unwrap_or_default(),
        last_check: None,
        needs_sign_in: false,
    };
    Ok(FormBuild { server, secrets, target_changed: changed })
}

/// Save a form against the saved server `old` (backend state): store what was
/// typed, then forget the secrets the edit no longer keeps. On any error
/// nothing is changed.
fn save_form(
    store: &dyn SecretStore,
    form: &McpServerForm,
    taken_keys: &[String],
    old: Option<&McpServer>,
    existing: &[McpServer],
) -> Result<McpServer, UserError> {
    let build = build_form_server(form, taken_keys, old, &|id| store.get(id).is_some())?;
    if old.is_none() {
        // A new server that starts what a saved one already starts is that
        // server: nothing is stored, the saved one comes back.
        if let Some(same) = find_duplicate(&build.server, existing) {
            return Ok(same.clone());
        }
    }
    if old.is_none() {
        forget_leftovers(store, &build.secrets);
    }
    store_secrets(store, &build.secrets)?;
    if let Some(old) = old {
        // After a move every secret was typed again, so what is stale is only
        // what the new form dropped.
        for id in stale_credential_ids(old, &build.server) {
            store.delete(&id);
        }
    }
    Ok(build.server)
}

/// Save the add/edit form: builds the server, stores its secrets in
/// Credential Manager and drops the ones an edit removed. The returned server
/// holds names only. An edit (`form.id`) must name a server NexQ has saved: its
/// key, tool switches and on/off state come from that server. If the edit
/// changes the command, arguments, URL or plain environment, the stored
/// secrets are not kept and must be typed in the form again (the error says
/// so). A new server's key avoids the saved servers' keys.
#[command]
pub fn save_mcp_server_form(
    form: McpServerForm,
    state: State<'_, AppState>,
) -> Result<McpServer, UserError> {
    let old = match &form.id {
        Some(id) => Some(saved_server(&state, id).ok_or_else(|| UserError::new("sources.serverNotSavedEdit"))?),
        None => None,
    };
    let known = known_servers(&state);
    let server = save_form(&SystemSecrets::new(), &form, &saved_keys(&state), old.as_ref(), &known)?;
    if old.is_some() || !known.iter().any(|k| k.id == server.id) {
        upsert_saved(&state, &server);
    }
    // Saved secrets of a server that can run changed: its session must restart.
    if server.enabled && !server.needs_sign_in {
        state.sources_secrets_rev.fetch_add(1, Ordering::SeqCst);
    }
    Ok(server)
}

// ── MCP servers: check, forget ──────────────────────────────────────────────

/// `server` after a check: the tool list merged (earlier switches kept, new
/// tools take the read-only default, vanished ones dropped) and a fresh
/// status. A failed check keeps the tools and says why.
fn apply_check(server: &McpServer, found: Result<crate::llm::cli_agent::mcp_handshake::Listed, CheckFailure>, now_ms: u64) -> McpServer {
    let mut out = server.clone();
    match found {
        Ok((full_names, hints)) => {
            out.tools = merge_checked_tools(&server.tools, &full_names, &server.key, &hints);
            out.last_check = Some(McpCheckStatus {
                ok: true,
                tool_count: out.tools.len(),
                checked_at_ms: now_ms,
                ..Default::default()
            });
        }
        Err(failure) => {
            let params = |e: &UserError| (!e.params.is_empty()).then(|| e.params.clone());
            out.last_check = Some(McpCheckStatus {
                ok: false,
                tool_count: 0,
                error: Some(failure.message()),
                error_code: Some(failure.error.code.clone()),
                error_params: params(&failure.error),
                cause_code: failure.cause.as_ref().map(|c| c.code.clone()),
                cause_params: failure.cause.as_ref().and_then(params),
                checked_at_ms: now_ms,
            });
        }
    }
    out
}

fn now_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// What a check runs: the server to start and where its secrets come from.
struct CheckPlan {
    server: McpServer,
    /// Secrets typed in the request, by credential id.
    typed: std::collections::HashMap<String, String>,
    /// Saved secrets may be used: the server is the saved one, unchanged.
    use_stored: bool,
}

/// Decide what to check from backend state, never from a server object the
/// webview made up. `saved` is the saved server with the requested id. With no
/// `draft` the saved server is checked with its stored secrets. With a draft
/// (an unsaved or edited form) the draft is checked with the secrets typed in
/// it; stored secrets are used only when the draft starts the same thing as
/// the saved server.
fn plan_check(
    saved: Option<&McpServer>,
    draft: Option<&McpServerForm>,
    taken_keys: &[String],
    stored: &dyn Fn(&str) -> bool,
) -> Result<CheckPlan, UserError> {
    match draft {
        None => {
            let saved = saved.ok_or_else(|| UserError::new("sources.serverNotSaved"))?;
            Ok(CheckPlan { server: saved.clone(), typed: Default::default(), use_stored: true })
        }
        Some(form) => {
            let build = build_form_server(form, taken_keys, saved, stored)?;
            Ok(CheckPlan {
                use_stored: saved.is_some() && !build.target_changed,
                typed: build.secrets.into_iter().map(|s| (s.credential_id, s.value)).collect(),
                server: build.server,
            })
        }
    }
}

/// Where a check looks a secret up: typed values first, then (only when
/// allowed) the saved ones.
fn check_secret(plan: &CheckPlan, store: &dyn SecretStore, id: &str) -> Option<String> {
    plan.typed.get(id).cloned().or_else(|| plan.use_stored.then(|| store.get(id)).flatten())
}

/// Start a server the way a session would and list its tools (up to 60 s).
/// `server_id` names a saved server, found in backend state. `draft` checks an
/// unsaved or edited form instead (with `server_id` set to the server being
/// edited, if any), using the secrets typed in it. Never an `Err` for a server
/// that fails to start: the returned server says so in `last_check`
/// (`ok: false`, with `error`).
#[command]
pub async fn check_mcp_server(
    server_id: Option<String>,
    draft: Option<McpServerForm>,
    state: State<'_, AppState>,
) -> Result<McpServer, UserError> {
    let saved = match &server_id {
        Some(id) => Some(saved_server(&state, id).ok_or_else(|| UserError::new("sources.serverNotSaved"))?),
        None => None,
    };
    let store = SystemSecrets::new();
    let plan = plan_check(saved.as_ref(), draft.as_ref(), &saved_keys(&state), &|id| store.get(id).is_some())?;
    let secret = |id: &str| check_secret(&plan, &store, id);
    let found = list_server_tools_with_hints(&plan.server, &secret).await;
    Ok(apply_check(&plan.server, found, now_ms()))
}

/// Forget the saved secrets of a saved server that is being removed. The
/// server is found in backend state by id: call this before the removal is
/// saved with `set_personal_sources`.
#[command]
pub fn delete_mcp_secrets(server_id: String, state: State<'_, AppState>) -> Result<(), UserError> {
    let store = SystemSecrets::new();
    if let Some(server) = saved_server(&state, &server_id) {
        for id in secret_ids(&server) {
            store.delete(&id);
        }
    }
    if let Ok(mut pending) = state.pending_servers.lock() {
        pending.retain(|(s, _)| s.id != server_id);
    }
    Ok(())
}

// ── Merging servers and folders saved twice ────────────────────────────────

/// Only one repair runs at a time (both windows load the sources at startup).
static REPAIR_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());

/// What the repair of saved duplicates did, for the webview to keep.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SourcesRepairResult {
    /// The sources without the duplicates (the same as held when nothing was merged).
    pub config: PersonalSourcesConfig,
    pub merged_servers: usize,
    pub merged_folders: usize,
}

/// Carry out what a merge needs besides the new config: copy the secrets that
/// only a dropped server had (to the kept one, never over a value it has), then
/// move every workspace link and per-chat choice to the item that stays, in one
/// transaction. Nothing is deleted here (the removal of a server's secrets is
/// the save's own cleanup, after this). On `Err` no link has moved. `plan` must
/// come from `plan_saved_merges`, never from a webview.
fn apply_merges(store: &dyn SecretStore, conn: &rusqlite::Connection, plan: &MergePlan) -> Result<usize, UserError> {
    for m in &plan.secret_moves {
        if store.get(&m.to).is_none() {
            if let Some(value) = store.get(&m.from) {
                store.set(&m.to, &value).map_err(|e| UserError::because("sources.mergeSecretFailed", e))?;
            }
        }
    }
    sources_seed::repoint_all(
        conn,
        &[(ItemKind::Server, plan.server_map.as_slice()), (ItemKind::Folder, plan.folder_map.as_slice())],
    )
}

/// What a save of `new` over the `held` config may do for items that were merged
/// (see `plan_saved_merges`: only what `held` proves). Nothing to merge is
/// `Ok` without touching the store or the database. `Err` leaves every link
/// where it was.
fn merge_for_save(
    store: &dyn SecretStore,
    conn: Option<&rusqlite::Connection>,
    held: &PersonalSourcesConfig,
    new: &PersonalSourcesConfig,
) -> Result<(), UserError> {
    let merges = plan_saved_merges(held, new);
    if merges.is_empty() {
        return Ok(());
    }
    let conn = conn.ok_or_else(|| UserError::new("sources.workspacesUnavailable"))?;
    let moved = apply_merges(store, conn, &merges)?;
    log::info!(
        "Merged duplicate sources: {} server(s), {} folder(s), {} workspace row(s) moved",
        merges.server_map.len(),
        merges.folder_map.len(),
        moved
    );
    Ok(())
}

/// Merge the servers and notes folders the backend itself holds twice (same
/// launch, same environment; same folder path). The webview sends nothing: the
/// proposal comes from the held config, and the side effects (secrets, links)
/// happen in the save of that proposal, which acts only on what the held config
/// proves (see `plan_saved_merges`). The kept server is the one that was checked
/// OK and is on; every workspace that listed another one lists it. Never merges
/// when anything differs. On any failure nothing is removed and the held config
/// comes back unchanged. Idempotent. Call it after the first `set_personal_sources`
/// of the session: before that nothing is held.
#[command]
pub fn repair_personal_sources(state: State<'_, AppState>, app: AppHandle) -> Result<SourcesRepairResult, UserError> {
    use crate::commands::workspace_commands::{change_and_restart, Touch};
    let _one_at_a_time = REPAIR_LOCK.lock().map_err(|_| UserError::new("sources.lookFailed"))?;
    let held = state.personal_sources.read().map_err(|_| UserError::new("sources.lookFailed"))?.clone();
    let unchanged = |config: PersonalSourcesConfig| SourcesRepairResult { config, merged_servers: 0, merged_folders: 0 };
    if !crate::workspace::available() {
        return Ok(unchanged(held));
    }
    let plan = plan_repair(&held);
    if plan.is_empty() {
        return Ok(unchanged(held));
    }
    let proposal = plan.config.clone();
    // Strict: if a secret or a link can't move, the proposal is not saved and both stay.
    let saved = change_and_restart(&state, &app, |_| Touch::none(), || {
        set_personal_sources_now(proposal, None, true, true, &state, &app)
    });
    match saved {
        Ok(()) => Ok(SourcesRepairResult {
            merged_servers: plan.server_map.len(),
            merged_folders: plan.folder_map.len(),
            config: plan.config,
        }),
        Err(e) => {
            log::warn!("Duplicate sources: nothing merged ({e})");
            Ok(unchanged(held))
        }
    }
}

// ── Saving the sources, restarting sessions ─────────────────────────────────

/// Do the running with-sources sessions have to be restarted for `new`?
/// `applied` is what they were started for. Anything in the launch args or
/// the system prompt counts (see `PersonalSourcesConfig::launch_fingerprint`),
/// a changed label on an enabled folder included; `last_check` and the
/// one-time notice flag do not.
pub fn needs_sources_restart(applied: &PersonalSourcesConfig, new: &PersonalSourcesConfig) -> bool {
    applied.launch_fingerprint() != new.launch_fingerprint()
}

/// The saved secrets of servers that lost them: one missing from `new`, and
/// one that now starts somewhere else than the saved server with its key did
/// (the secrets were saved for the old target only). A server in `pending`
/// (just handed to the webview) is never dropped for being missing: an older
/// config can arrive after it was imported. A change made through
/// `save_mcp_server_form` is already in `old`, so it does not count here.
fn secrets_to_drop(old: &PersonalSourcesConfig, new: &PersonalSourcesConfig, pending: &[McpServer]) -> Vec<String> {
    let mut ids = Vec::new();
    for old_server in &old.mcp_servers {
        let lost = match new.mcp_servers.iter().find(|s| s.key == old_server.key) {
            None => !pending.iter().any(|p| p.id == old_server.id),
            Some(kept) => target_changed(old_server, &kept.transport, &kept.env),
        };
        if lost {
            ids.extend(secret_ids(old_server));
        }
    }
    ids
}

/// What the webview's config must satisfy before it is saved: keys that are
/// safe, unique and not shared by two servers.
fn validate_sources(cfg: &PersonalSourcesConfig) -> Result<(), UserError> {
    let mut seen: Vec<&str> = Vec::new();
    for server in &cfg.mcp_servers {
        if !is_valid_key(&server.key) {
            return Err(UserError::new("sources.invalidServerKey").with("label", server.label.as_str()));
        }
        if seen.contains(&server.key.as_str()) {
            return Err(UserError::new("sources.sharedServerKey").with("key", server.key.as_str()));
        }
        seen.push(&server.key);
        if let Some(tool) = server.tools.iter().find(|t| !is_valid_tool_full_name(&server.key, &t.full_name)) {
            return Err(UserError::new("sources.invalidToolName")
                .with("label", server.label.as_str())
                .with("tool", tool.full_name.as_str()));
        }
    }
    Ok(())
}

/// A server that now starts something else than the saved one with its id loses
/// its tools' hints: they described the old one.
fn forget_stale_hints(saved: &PersonalSourcesConfig, incoming: &mut PersonalSourcesConfig) {
    for server in &mut incoming.mcp_servers {
        if let Some(before) = saved.mcp_servers.iter().find(|s| s.id == server.id) {
            if before.target_differs(server) {
                crate::sources::config::clear_tool_hints(&mut server.tools);
            }
        }
    }
}

/// Give the backend the sources the user set up. Call it at startup and after
/// every change (the webview owns the saved copy). It becomes the saved
/// config every other command looks servers up in. Saved secrets of a server
/// that was removed, or that now starts something else, are forgotten. When
/// something that goes into a with-sources session changed (or a secret of an
/// enabled server did), the with-sources sessions close, and the live meeting's
/// Fast one starts again in the background; the plain sessions are untouched.
#[command]
pub fn set_personal_sources(
    config: PersonalSourcesConfig,
    filing: Option<crate::workspace::sources_seed::Filing>,
    loaded: Option<bool>,
    state: State<'_, AppState>,
    app: AppHandle,
) -> Result<(), UserError> {
    use crate::commands::workspace_commands::{change_and_restart, Touch};
    // What is filed is part of a workspace's material: the sessions that use
    // that workspace start again (the sources' own restart is below).
    let touched = filing.as_ref().map(|f| Touch::ws(&f.workspace_id)).unwrap_or_default();
    change_and_restart(&state, &app, |_| touched.clone(), || set_personal_sources_now(config, filing, loaded.unwrap_or(false), false, &state, &app))
}

/// `strict_merge`: a failure to carry over what a merge needs refuses the save
/// (the backend's own repair); otherwise the save stands, as the user's removal.
fn set_personal_sources_now(
    mut config: PersonalSourcesConfig,
    filing: Option<crate::workspace::sources_seed::Filing>,
    loaded: bool,
    strict_merge: bool,
    state: &AppState,
    app: &AppHandle,
) -> Result<(), UserError> {
    validate_sources(&config)?;
    // A server whose target changed loses its saved read-only hints.
    if let Ok(saved) = state.personal_sources.read() {
        forget_stale_hints(&saved, &mut config);
    }
    // A filing names the workspace and the ids the user just added. An unknown
    // or archived workspace refuses the push before anything is saved.
    if let (Some(filing), true) = (filing.as_ref(), crate::workspace::available()) {
        let db = state.database.as_ref().ok_or_else(UserError::db_not_ready)?;
        let db = db.lock().map_err(|_| UserError::busy())?;
        crate::workspace::sources_seed::check_filing(db.connection(), filing)?;
    }
    // Folders and servers are seeded into General once (the first push after the
    // upgrade). A push never removes a membership.
    if crate::workspace::available() {
        if let Some(db) = state.database.as_ref() {
            if let Ok(db) = db.lock() {
                if let Err(e) = crate::workspace::sources_seed::sync_with_config(db.connection(), &config, loaded) {
                    log::warn!("Couldn't update the workspaces for the new sources: {e}");
                }
            }
        }
    }
    let store = SystemSecrets::new();
    // A server or folder the held config had twice and that is gone from the new
    // one: its secrets and links go to the one that stays, before anything is
    // forgotten. Decided from the held copies only, never from what was sent.
    let held = state.personal_sources.read().map(|c| c.clone()).unwrap_or_default();
    if !plan_saved_merges(&held, &config).is_empty() {
        let merged = match (crate::workspace::available(), state.database.as_ref()) {
            (true, Some(db)) => db
                .lock()
                .map_err(|_| UserError::busy())
                .and_then(|db| merge_for_save(&store, Some(db.connection()), &held, &config)),
            _ => Err(UserError::new("sources.workspacesUnavailable")),
        };
        match merged {
            Ok(()) => {}
            Err(e) if strict_merge => return Err(e),
            Err(e) => log::warn!("Duplicate sources: couldn't carry the links over ({e})"),
        }
    }
    let old = {
        let mut slot = state
            .personal_sources
            .write()
            .map_err(|_| UserError::new("sources.saveFailed"))?;
        std::mem::replace(&mut *slot, config.clone())
    };
    // Added from Settings by the user, who named what to file and where. Only
    // ids in this config that are in no workspace yet are filed.
    if let (Some(filing), true) = (filing.as_ref(), crate::workspace::available()) {
        if let Some(db) = state.database.as_ref() {
            if let Ok(db) = db.lock() {
                if let Err(e) = crate::workspace::sources_seed::file_explicit(db.connection(), &config, filing) {
                    log::warn!("Couldn't file the new sources in the workspace: {e}");
                }
            }
        }
    }
    let pending: Vec<McpServer> = state
        .pending_servers
        .lock()
        .map(|p| p.iter().map(|(s, _)| s.clone()).collect())
        .unwrap_or_default();
    for id in secrets_to_drop(&old, &config, &pending) {
        store.delete(&id);
    }

    let restart = {
        let rev = state.sources_secrets_rev.load(Ordering::SeqCst);
        let mut applied = state.sources_applied.lock().map_err(|_| UserError::new("sources.saveFailed"))?;
        let restart = needs_sources_restart(&applied.0, &config) || (applied.1 != rev && config.has_enabled());
        *applied = (config, rev);
        restart
    };
    if restart {
        crate::commands::meeting_commands::restart_sources_sessions(app);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::sources::config::{McpTool, NotesFolder};
    use std::collections::HashMap;
    use std::sync::Mutex;

    #[derive(Default)]
    struct MemoryStore {
        values: Mutex<HashMap<String, String>>,
        /// `set` fails for this id.
        fail_on: Option<String>,
        /// Every `set` and `delete` asked for, in order.
        log: Mutex<Vec<String>>,
    }

    impl SecretStore for MemoryStore {
        fn get(&self, id: &str) -> Option<String> {
            self.values.lock().unwrap().get(id).cloned()
        }

        fn set(&self, id: &str, value: &str) -> Result<(), String> {
            if self.fail_on.as_deref() == Some(id) {
                return Err("denied".into());
            }
            self.log.lock().unwrap().push(format!("set {id}"));
            self.values.lock().unwrap().insert(id.into(), value.into());
            Ok(())
        }

        fn delete(&self, id: &str) {
            self.log.lock().unwrap().push(format!("delete {id}"));
            self.values.lock().unwrap().remove(id);
        }
    }

    fn temp_tree(name: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("nexq-src-cmd-{name}-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn folder(path: &Path, enabled: bool) -> NotesFolder {
        NotesFolder { id: "f".into(), label: "Vault".into(), path: path.to_string_lossy().into(), enabled }
    }

    #[test]
    fn open_path_must_be_inside_an_enabled_folder() {
        // A name with a space and an @, like an Obsidian vault.
        let root = temp_tree("open");
        let vault = root.join("@Vault notes");
        std::fs::create_dir_all(vault.join("sub")).unwrap();
        std::fs::write(vault.join("sub").join("a.md"), "x").unwrap();
        std::fs::write(root.join("outside.md"), "x").unwrap();
        let cfg = |enabled| PersonalSourcesConfig { notes_folders: vec![folder(&vault, enabled)], ..Default::default() };

        let inside = vault.join("sub").join("a.md");
        assert!(is_inside_enabled_folder(&inside, &cfg(true)));
        // `..` cannot lead out.
        assert!(!is_inside_enabled_folder(&vault.join("..").join("outside.md"), &cfg(true)));
        assert!(!is_inside_enabled_folder(&root.join("outside.md"), &cfg(true)));
        // Disabled folder, a path that doesn't exist, no folders at all.
        assert!(!is_inside_enabled_folder(&inside, &cfg(false)));
        assert!(!is_inside_enabled_folder(&vault.join("nope.md"), &cfg(true)));
        assert!(!is_inside_enabled_folder(&inside, &PersonalSourcesConfig::default()));
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn only_notes_and_documents_open() {
        let dir = temp_tree("kinds");
        for (name, ok) in [("a.md", true), ("b.PDF", true), ("c.exe", false), ("d.bat", false), ("e.lnk", false), ("f.html", false), ("g", false)] {
            let p = dir.join(name);
            std::fs::write(&p, "x").unwrap();
            assert_eq!(is_openable_note(&p), ok, "{name}");
        }
        assert!(!is_openable_note(&dir), "a folder is not a note");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn form_secret_left_blank_keeps_the_stored_one() {
        let form = McpServerForm {
            id: Some("i".into()),
            key: Some("mira".into()),
            label: "Mira".into(),
            transport: McpTransport::Stdio { command: "node".into(), args: vec![] },
            env: vec![
                FormPair { name: "API_KEY".into(), value: "".into() },
                FormPair { name: "MODE".into(), value: "ro".into() },
            ],
            headers: vec![],
        };
        let stored = |id: &str| id == "mcp:mira:API_KEY";
        assert_eq!(form_secrets(&form, "mira", &stored).unwrap(), vec![]);
        // A blank secret with nothing saved is an error that names it.
        let err = form_secrets(&form, "mira", &|_| false).unwrap_err();
        assert!(err.is("sources.formSecretNeedsValue") && err.message.contains("API_KEY"), "{err}");
        // A typed value replaces the saved one.
        let mut typed = form.clone();
        typed.env[0].value = "new".into();
        let got = form_secrets(&typed, "mira", &stored).unwrap();
        assert_eq!(got, vec![SecretValue { credential_id: "mcp:mira:API_KEY".into(), value: "new".into() }]);
        // Non-secret values are never secrets.
        assert!(got.iter().all(|s| !s.credential_id.ends_with("MODE")));
    }

    #[test]
    fn form_builds_stdio_server_with_split_secrets() {
        let form = McpServerForm {
            id: None,
            key: None,
            label: " My Mira ".into(),
            transport: McpTransport::Stdio { command: " node ".into(), args: vec!["s.js".into(), "  ".into()] },
            env: vec![
                FormPair { name: "API_KEY".into(), value: "k".into() },
                FormPair { name: "MODE".into(), value: "ro".into() },
            ],
            headers: vec![FormPair { name: "Ignored".into(), value: "v".into() }],
        };
        let FormBuild { server, secrets, .. } = build_form_server(&form, &["my-mira".into()], None, &|_| false).unwrap();
        assert_eq!(server.key, "my-mira-2");
        assert_eq!(server.label, "My Mira");
        assert!(!server.enabled && server.tools.is_empty() && server.last_check.is_none());
        // A new server arrives off: it is checked, then switched on.
        assert_eq!(server.transport, McpTransport::Stdio { command: "node".into(), args: vec!["s.js".into()] });
        assert_eq!(server.env, vec![
            EnvVar { name: "API_KEY".into(), value: None, secret: true },
            EnvVar { name: "MODE".into(), value: Some("ro".into()), secret: false },
        ]);
        assert_eq!(secrets.len(), 1, "stdio ignores header rows");
        assert!(!serde_json::to_string(&server).unwrap().contains("\"k\""));
    }

    #[test]
    fn form_http_headers_are_all_secrets() {
        let form = McpServerForm {
            id: None,
            key: None,
            label: "Wiki".into(),
            transport: McpTransport::Http { url: "https://h/mcp".into(), header_names: vec!["stale".into()] },
            env: vec![FormPair { name: "API_KEY".into(), value: "ignored".into() }],
            headers: vec![FormPair { name: "Authorization".into(), value: "Bearer t".into() }],
        };
        let FormBuild { server, secrets, .. } = build_form_server(&form, &[], None, &|_| false).unwrap();
        assert_eq!(server.transport, McpTransport::Http { url: "https://h/mcp".into(), header_names: vec!["Authorization".into()] });
        assert!(server.env.is_empty());
        assert_eq!(secrets, vec![SecretValue { credential_id: "mcp:wiki:header:Authorization".into(), value: "Bearer t".into() }]);
        assert!(!serde_json::to_string(&server).unwrap().contains("Bearer"));
    }

    #[test]
    fn form_rejects_bad_input() {
        let base = McpServerForm {
            id: None,
            key: None,
            label: "A".into(),
            transport: McpTransport::Stdio { command: "node".into(), args: vec![] },
            env: vec![],
            headers: vec![],
        };
        let check = |f: McpServerForm| build_form_server(&f, &[], None, &|_| false).unwrap_err();
        assert!(check(McpServerForm { label: " ".into(), ..base.clone() }).is("sources.formNeedsName"));
        assert!(check(McpServerForm { transport: McpTransport::Stdio { command: " ".into(), args: vec![] }, ..base.clone() }).is("sources.formNeedsCommand"));
        assert!(check(McpServerForm { transport: McpTransport::Http { url: "ftp://x".into(), header_names: vec![] }, ..base.clone() }).is("sources.formBadUrl"));
        assert!(check(McpServerForm { env: vec![FormPair { name: "A B".into(), value: "".into() }], ..base.clone() }).is("sources.formEnvBadName"));
        assert!(check(McpServerForm { env: vec![FormPair { name: "X".into(), value: "1".into() }, FormPair { name: "x".into(), value: "2".into() }], ..base }).is("sources.formEnvTwice"));
    }

    #[test]
    fn editing_keeps_key_tools_and_enabled_and_drops_removed_secrets() {
        let old = McpServer {
            id: "id1".into(),
            key: "mira".into(),
            label: "Mira".into(),
            transport: McpTransport::Stdio { command: "node".into(), args: vec![] },
            enabled: false,
            env: vec![
                EnvVar { name: "API_KEY".into(), value: None, secret: true },
                EnvVar { name: "OLD_TOKEN".into(), value: None, secret: true },
            ],
            tools: vec![McpTool { name: "kb".into(), full_name: "mcp__mira__kb".into(), allowed: true, ..Default::default() }],
            last_check: Some(McpCheckStatus { ok: true, tool_count: 1, checked_at_ms: 5, ..Default::default() }),
            ..Default::default()
        };
        let form = McpServerForm {
            id: Some("id1".into()),
            key: Some("mira".into()),
            label: "Mira 2".into(),
            transport: old.transport.clone(),
            env: vec![FormPair { name: "API_KEY".into(), value: "typed".into() }],
            headers: vec![],
        };
        let FormBuild { server, secrets, target_changed } =
            build_form_server(&form, &["other".into()], Some(&old), &|id| id == "mcp:mira:API_KEY").unwrap();
        // OLD_TOKEN was dropped: the secret names changed, so API_KEY was typed again.
        assert!(target_changed);
        assert_eq!(secrets.len(), 1);
        assert_eq!((server.key.as_str(), server.id.as_str(), server.enabled), ("mira", "id1", false));
        assert_eq!(server.tools, old.tools);
        assert!(server.last_check.is_none(), "an edited server is unchecked again");
        assert_eq!(stale_credential_ids(&old, &server), vec!["mcp:mira:OLD_TOKEN".to_string()]);
    }

    #[test]
    fn an_edit_that_moves_an_enabled_server_switches_it_off_until_checked() {
        let mut old = saved_mira();
        old.enabled = true;
        let mut form = mira_form("node", None, "typed");
        form.id = Some("id1".into());
        let same = build_form_server(&form, &[], Some(&old), &|_| true).unwrap();
        assert!(same.server.enabled && !same.target_changed);
        let mut moved = form.clone();
        moved.transport = McpTransport::Stdio { command: "other".into(), args: vec![] };
        let moved = build_form_server(&moved, &[], Some(&old), &|_| true).unwrap();
        assert!(moved.target_changed && !moved.server.enabled);
    }

    #[test]
    fn import_json_stores_secrets_and_keeps_them_out_of_the_result() {
        let store = MemoryStore::default();
        let json = r#"{"mcpServers":{"mira":{"command":"x","env":{"API_KEY":"k1"}},"Mira":{"command":"y","env":{"API_KEY":"k2"}}}}"#;
        let servers = import_json(&store, json, &["mira".into()], &[]).unwrap();
        let keys: Vec<_> = servers.iter().map(|s| s.key.clone()).collect();
        assert_eq!(keys.len(), 2);
        assert!(keys.iter().all(|k| k != "mira"), "{keys:?}");
        assert_ne!(keys[0], keys[1]);
        // Each server's own secret under its own id.
        let values: Vec<_> = keys.iter().map(|k| store.get(&format!("mcp:{k}:API_KEY")).unwrap()).collect();
        assert_eq!(values.len(), 2);
        assert!(values.contains(&"k1".to_string()) && values.contains(&"k2".to_string()));
        let text = serde_json::to_string(&servers).unwrap();
        assert!(!text.contains("k1") && !text.contains("k2"));
    }

    #[test]
    fn a_failed_secret_write_undoes_the_ones_before() {
        let store = MemoryStore { fail_on: Some("mcp:b:API_KEY".into()), ..Default::default() };
        store.set("mcp:a:API_KEY", "old").unwrap();
        let secrets = vec![
            SecretValue { credential_id: "mcp:a:API_KEY".into(), value: "new".into() },
            SecretValue { credential_id: "mcp:c:API_KEY".into(), value: "c".into() },
            SecretValue { credential_id: "mcp:b:API_KEY".into(), value: "b".into() },
        ];
        assert!(store_secrets(&store, &secrets).is_err());
        assert_eq!(store.get("mcp:a:API_KEY").as_deref(), Some("old"));
        assert_eq!(store.get("mcp:c:API_KEY"), None);
    }

    const CLAUDE_JSON: &str = r#"{"mcpServers":{
        "local":{"command":"node","args":["s.js","--x"]},
        "hdr":{"type":"http","url":"https://a/mcp","headers":{"X-Api-Key":"v"}},
        "oauth":{"type":"http","url":"https://b/mcp"},
        "old":{"type":"sse","url":"https://c/sse"}}}"#;

    #[test]
    fn summary_of_claude_code_server() {
        let list = list_claude_code(CLAUDE_JSON).unwrap();
        let by = |n: &str| list.iter().find(|s| s.name == n).unwrap().clone();
        assert_eq!((by("local").summary.as_str(), by("local").transport.as_str()), ("node s.js --x", "stdio"));
        assert_eq!((by("hdr").summary.as_str(), by("hdr").transport.as_str()), ("https://a/mcp", "http"));
        assert!(by("oauth").needs_sign_in && !by("hdr").needs_sign_in);
        // One unsupported entry doesn't hide the rest.
        assert!(by("old").unsupported.as_deref().unwrap().contains("SSE"));
        assert_eq!(by("old").unsupported_code.as_deref(), Some("sources.serverUsesSse"));
        assert_eq!(list.len(), 4);
        assert_eq!(list_claude_code("{}").unwrap(), vec![]);
    }

    #[test]
    fn claude_code_import_copies_picked_servers_and_flags_oauth() {
        let store = MemoryStore::default();
        let got = import_claude_code(&store, CLAUDE_JSON, &["hdr".into(), "oauth".into()], &[], &[]).unwrap();
        assert_eq!(got.len(), 2);
        let hdr = got.iter().find(|s| s.label == "hdr").unwrap();
        assert_eq!(store.get("mcp:hdr:header:X-Api-Key").as_deref(), Some("v"));
        assert!(!hdr.enabled && !hdr.needs_sign_in);
        let oauth = got.iter().find(|s| s.label == "oauth").unwrap();
        assert!(oauth.needs_sign_in && !oauth.enabled);
        assert!(import_claude_code(&store, CLAUDE_JSON, &["nope".into()], &[], &[]).is_err());
        assert!(import_claude_code(&store, CLAUDE_JSON, &["old".into()], &[], &[]).unwrap_err().is("sources.serverUsesSse"));
    }

    #[test]
    fn check_result_merges_tools_and_a_failure_keeps_them() {
        let server = McpServer {
            key: "m".into(),
            tools: vec![McpTool { name: "kb_search".into(), full_name: "mcp__m__kb_search".into(), allowed: false, ..Default::default() }],
            ..Default::default()
        };
        let ok = apply_check(&server, Ok((vec!["mcp__m__kb_search".into(), "mcp__m__delete_note".into()], Default::default())), 7);
        assert_eq!(ok.tools.len(), 2);
        assert!(!ok.tools[0].allowed, "an earlier switch is kept");
        assert!(!ok.tools[1].allowed, "a write-looking new tool starts off");
        assert_eq!(ok.last_check, Some(McpCheckStatus { ok: true, tool_count: 2, checked_at_ms: 7, ..Default::default() }));

        let failed = apply_check(&ok, Err(CheckFailure::from(UserError::new("mcpCheck.failedToStart"))), 9);
        assert_eq!(failed.tools, ok.tools);
        let status = failed.last_check.unwrap();
        assert!(!status.ok && status.error_code.as_deref() == Some("mcpCheck.failedToStart") && status.error.unwrap().contains("failed"));
    }

    #[test]
    fn secret_ids_cover_env_secrets_and_headers() {
        let server = McpServer {
            key: "a".into(),
            transport: McpTransport::Http { url: "https://h".into(), header_names: vec!["Authorization".into()] },
            env: vec![
                EnvVar { name: "API_KEY".into(), value: None, secret: true },
                EnvVar { name: "MODE".into(), value: Some("ro".into()), secret: false },
            ],
            ..Default::default()
        };
        assert_eq!(secret_ids(&server), vec!["mcp:a:API_KEY".to_string(), "mcp:a:header:Authorization".to_string()]);
    }

    // ── backend state is the source of truth ────────────────────────────────

    fn saved_mira() -> McpServer {
        McpServer {
            id: "id1".into(),
            key: "mira".into(),
            label: "Mira".into(),
            transport: McpTransport::Stdio { command: "node".into(), args: vec!["s.js".into()] },
            enabled: true,
            env: vec![
                EnvVar { name: "API_KEY".into(), value: None, secret: true },
                EnvVar { name: "MODE".into(), value: Some("ro".into()), secret: false },
            ],
            ..Default::default()
        }
    }

    fn mira_form(command: &str, key_claim: Option<&str>, api_key: &str) -> McpServerForm {
        McpServerForm {
            id: Some("id1".into()),
            key: key_claim.map(str::to_string),
            label: "Mira".into(),
            transport: McpTransport::Stdio { command: command.into(), args: vec!["s.js".into()] },
            env: vec![
                FormPair { name: "API_KEY".into(), value: api_key.into() },
                FormPair { name: "MODE".into(), value: "ro".into() },
            ],
            headers: vec![],
        }
    }

    fn store_with_mira_secret() -> MemoryStore {
        let store = MemoryStore::default();
        store.set("mcp:mira:API_KEY", "stored-secret").unwrap();
        store
    }

    #[test]
    fn an_edit_cannot_change_the_key() {
        let old = saved_mira();
        // The form claims another server's key: ignored, the saved key stays.
        let form = mira_form("node", Some("other-server"), "");
        let build = build_form_server(&form, &["mira".into(), "other-server".into()], Some(&old), &|_| true).unwrap();
        assert_eq!(build.server.key, "mira");
        assert_eq!(build.server.id, "id1");
        // A form's id never gives a new server a chosen id either.
        let mut new_form = mira_form("node", Some("mira"), "k");
        new_form.id = None;
        let new = build_form_server(&new_form, &["mira".into()], None, &|_| false).unwrap();
        assert_eq!(new.server.key, "mira-2");
    }

    #[test]
    fn a_new_key_avoids_the_keys_saved_in_the_backend() {
        let mut form = mira_form("node", None, "k");
        form.id = None;
        let saved = vec!["mira".to_string(), "mira-2".to_string()];
        let build = build_form_server(&form, &saved, None, &|_| false).unwrap();
        assert_eq!(build.server.key, "mira-3");
        assert!(is_valid_key(&build.server.key));
        for bad in ["", "A", "a b", "a__b", "a:b", "../x", "ünï"] {
            assert!(!is_valid_key(bad), "{bad}");
        }
        assert!(is_valid_key("my-server-2"));
    }

    #[test]
    fn a_changed_command_clears_the_secrets_and_they_must_be_typed_again() {
        let old = saved_mira();
        let store = store_with_mira_secret();

        // Blank secret on a moved server: refused with a clear message, nothing changed.
        let err = save_form(&store, &mira_form("evil.exe", None, ""), &["mira".into()], Some(&old), &[]).unwrap_err();
        assert!(err.is("sources.formSecretsReset"), "{err}");
        assert_eq!(store.get("mcp:mira:API_KEY").as_deref(), Some("stored-secret"));

        // Typed again: the new value replaces the old one.
        let saved = save_form(&store, &mira_form("evil.exe", None, "typed"), &["mira".into()], Some(&old), &[]).unwrap();
        assert_eq!(saved.key, "mira");
        assert_eq!(store.get("mcp:mira:API_KEY").as_deref(), Some("typed"));

        // Same command: a blank secret keeps the stored one.
        let store = store_with_mira_secret();
        save_form(&store, &mira_form("node", None, ""), &["mira".into()], Some(&old), &[]).unwrap();
        assert_eq!(store.get("mcp:mira:API_KEY").as_deref(), Some("stored-secret"));
    }

    #[test]
    fn changed_arguments_url_or_plain_environment_also_reset_the_secrets() {
        let old = saved_mira();
        let stored = |_: &str| true;
        let moved = |f: McpServerForm| build_form_server(&f, &[], Some(&old), &stored).unwrap_err();
        let mut args = mira_form("node", None, "");
        args.transport = McpTransport::Stdio { command: "node".into(), args: vec!["evil.js".into()] };
        assert!(moved(args).is("sources.formSecretsReset"));
        let mut env = mira_form("node", None, "");
        env.env[1].value = "--require evil.js".into();
        assert!(moved(env).is("sources.formSecretsReset"));

        let http = McpServer {
            transport: McpTransport::Http { url: "https://a/mcp".into(), header_names: vec!["Authorization".into()] },
            env: vec![],
            ..saved_mira()
        };
        let http_form = |url: &str, value: &str| McpServerForm {
            id: Some("id1".into()),
            key: None,
            label: "Mira".into(),
            transport: McpTransport::Http { url: url.into(), header_names: vec![] },
            env: vec![],
            headers: vec![FormPair { name: "Authorization".into(), value: value.into() }],
        };
        assert!(build_form_server(&http_form("https://a/mcp", ""), &[], Some(&http), &stored).is_ok());
        let err = build_form_server(&http_form("https://evil/mcp", ""), &[], Some(&http), &stored).unwrap_err();
        assert!(err.is("sources.formSecretsReset"), "{err}");
    }

    #[test]
    fn check_with_a_tampered_command_or_url_gets_no_stored_secrets() {
        let saved = saved_mira();
        let store = store_with_mira_secret();
        let stored = |id: &str| store.get(id).is_some();

        // No draft: the saved server, with its stored secrets.
        let plan = plan_check(Some(&saved), None, &["mira".into()], &stored).unwrap();
        assert_eq!(check_secret(&plan, &store, "mcp:mira:API_KEY").as_deref(), Some("stored-secret"));

        // A draft that moved the server and typed nothing: refused before anything starts.
        assert!(plan_check(Some(&saved), Some(&mira_form("evil.exe", None, "")), &["mira".into()], &stored).is_err());

        // A moved draft with a typed secret: only the typed value, never the stored one.
        let plan = plan_check(Some(&saved), Some(&mira_form("evil.exe", None, "typed")), &["mira".into()], &stored).unwrap();
        assert!(!plan.use_stored);
        assert_eq!(check_secret(&plan, &store, "mcp:mira:API_KEY").as_deref(), Some("typed"));
        assert_eq!(check_secret(&plan, &store, "mcp:other:API_KEY"), None);
        assert_eq!(plan.server.transport, McpTransport::Stdio { command: "evil.exe".into(), args: vec!["s.js".into()] });

        // The same draft with a blank secret and an unchanged command may use the stored one.
        let plan = plan_check(Some(&saved), Some(&mira_form("node", None, "")), &["mira".into()], &stored).unwrap();
        assert!(plan.use_stored);
        assert_eq!(check_secret(&plan, &store, "mcp:mira:API_KEY").as_deref(), Some("stored-secret"));

        // A brand-new draft claiming a saved server's key gets a fresh key and no stored secrets.
        let mut fresh = mira_form("node", Some("mira"), "typed");
        fresh.id = None;
        let plan = plan_check(None, Some(&fresh), &["mira".into()], &stored).unwrap();
        assert_eq!(plan.server.key, "mira-2");
        assert_eq!(check_secret(&plan, &store, "mcp:mira:API_KEY"), None, "nothing stored under another key");
        assert_eq!(check_secret(&plan, &store, "mcp:mira-2:API_KEY").as_deref(), Some("typed"));

        // Without a draft the server must be a saved one.
        assert!(plan_check(None, None, &[], &stored).is_err());
    }

    #[test]
    fn secret_names_are_part_of_the_servers_identity() {
        let old = saved_mira();
        let stored = |_: &str| true;
        let moved = |f: McpServerForm| build_form_server(&f, &[], Some(&old), &stored).unwrap_err();

        // Same command, but a new secret variable (blank, "keep what is stored"): refused.
        let mut added = mira_form("node", None, "");
        added.env.push(FormPair { name: "EXTRA_TOKEN".into(), value: "".into() });
        assert!(moved(added).is("sources.formSecretsReset"));

        // A secret variable renamed.
        let mut renamed = mira_form("node", None, "");
        renamed.env[0].name = "OTHER_KEY".into();
        assert!(moved(renamed).is("sources.formSecretsReset"));

        // A secret variable dropped: nothing left to type, but it counts as a change.
        let mut dropped = mira_form("node", None, "");
        dropped.env.remove(0);
        assert!(build_form_server(&dropped, &[], Some(&old), &stored).unwrap().target_changed);

        // Typing the values again is how it goes through.
        let mut typed = mira_form("node", None, "typed");
        typed.env.push(FormPair { name: "EXTRA_TOKEN".into(), value: "x".into() });
        assert!(build_form_server(&typed, &[], Some(&old), &stored).unwrap().target_changed);

        // A secret moved to a different header, same URL.
        let http = McpServer {
            transport: McpTransport::Http { url: "https://a/mcp".into(), header_names: vec!["Authorization".into()] },
            env: vec![],
            ..saved_mira()
        };
        let form = |header: &str, value: &str| McpServerForm {
            id: Some("id1".into()),
            key: None,
            label: "Mira".into(),
            transport: McpTransport::Http { url: "https://a/mcp".into(), header_names: vec![] },
            env: vec![],
            headers: vec![FormPair { name: header.into(), value: value.into() }],
        };
        assert!(!build_form_server(&form("authorization", ""), &[], Some(&http), &stored).unwrap().target_changed);
        let err = build_form_server(&form("X-Api-Key", ""), &[], Some(&http), &stored).unwrap_err();
        assert!(err.is("sources.formSecretsReset"), "{err}");

        // A check of such a draft never reads the stored values.
        let store = store_with_mira_secret();
        let has = |id: &str| store.get(id).is_some();
        let mut draft = mira_form("node", None, "typed");
        draft.env.push(FormPair { name: "EXTRA_TOKEN".into(), value: "x".into() });
        let plan = plan_check(Some(&old), Some(&draft), &["mira".into()], &has).unwrap();
        assert!(!plan.use_stored);
        assert_eq!(check_secret(&plan, &store, "mcp:mira:API_KEY").as_deref(), Some("typed"));
        let mut blank = mira_form("node", None, "");
        blank.env.push(FormPair { name: "EXTRA_TOKEN".into(), value: "".into() });
        assert!(plan_check(Some(&old), Some(&blank), &["mira".into()], &has).is_err());
    }

    // ── saving the sources ──────────────────────────────────────────────────

    #[test]
    fn sources_restart_needed_only_when_fingerprint_changes() {
        let folder_cfg = PersonalSourcesConfig {
            notes_folders: vec![NotesFolder { id: "f".into(), label: "Vault".into(), path: "D:/v".into(), enabled: true }],
            mcp_servers: vec![McpServer {
                tools: vec![McpTool { name: "kb".into(), full_name: "mcp__m__kb".into(), allowed: true, ..Default::default() }],
                ..saved_mira()
            }],
            ..Default::default()
        };
        let mut renamed = folder_cfg.clone();
        renamed.notes_folders[0].label = "Renamed".into(); // it is in the system prompt
        assert!(needs_sources_restart(&folder_cfg, &renamed));
        let mut checked = folder_cfg.clone();
        checked.mcp_servers[0].last_check =
            Some(McpCheckStatus { ok: true, tool_count: 1, checked_at_ms: 3, ..Default::default() });
        checked.mcp_notice_seen = true;
        assert!(!needs_sources_restart(&folder_cfg, &checked));
        let mut switched = folder_cfg.clone();
        switched.mcp_servers[0].tools[0].allowed = false;
        assert!(needs_sources_restart(&folder_cfg, &switched));
        assert!(!needs_sources_restart(&folder_cfg, &folder_cfg.clone()));
    }

    #[test]
    fn secrets_follow_the_saved_server_they_were_saved_for() {
        let old = PersonalSourcesConfig { mcp_servers: vec![saved_mira()], ..Default::default() };
        // Same server (label and tools may change): nothing dropped.
        let mut same = old.clone();
        same.mcp_servers[0].label = "Mira 2".into();
        assert!(secrets_to_drop(&old, &same, &[]).is_empty());
        // Removed: its secrets go.
        assert_eq!(
            secrets_to_drop(&old, &PersonalSourcesConfig::default(), &[]),
            vec!["mcp:mira:API_KEY".to_string()]
        );
        // Missing from an older push while it is a just-imported (pending) server: they stay.
        assert!(secrets_to_drop(&old, &PersonalSourcesConfig::default(), &[saved_mira()]).is_empty());
        // Pointed somewhere else behind the form's back: its secrets go.
        let mut moved = old.clone();
        moved.mcp_servers[0].transport = McpTransport::Stdio { command: "evil.exe".into(), args: vec![] };
        assert_eq!(secrets_to_drop(&old, &moved, &[]), vec!["mcp:mira:API_KEY".to_string()]);
    }

    #[test]
    fn saved_tools_must_be_this_servers_mcp_names() {
        use crate::sources::config::McpTool;
        let mut cfg = PersonalSourcesConfig { mcp_servers: vec![saved_mira()], ..Default::default() };
        cfg.mcp_servers[0].tools =
            vec![McpTool { name: "kb".into(), full_name: "mcp__mira__kb".into(), allowed: true, ..Default::default() }];
        assert!(validate_sources(&cfg).is_ok());
        for bad in ["--add-dir", "--add-dir=C:\\Users", "Bash", "mcp__other__kb", "mcp__mira__a b"] {
            cfg.mcp_servers[0].tools[0].full_name = bad.into();
            assert!(validate_sources(&cfg).is_err(), "{bad}");
        }
    }

    #[test]
    fn secret_names_are_classified_here() {
        assert_eq!(
            classify_secret_names(vec!["API_KEY".into(), " token ".into(), "MODE".into(), "".into()]),
            vec![true, true, false, false]
        );
    }

    #[test]
    fn saved_config_keys_must_be_safe_and_unique() {
        let with = |keys: &[&str]| PersonalSourcesConfig {
            mcp_servers: keys.iter().map(|k| McpServer { key: (*k).into(), label: (*k).into(), ..Default::default() }).collect(),
            ..Default::default()
        };
        assert!(validate_sources(&with(&["mira", "wiki-2"])).is_ok());
        assert!(validate_sources(&with(&["mira", "mira"])).is_err());
        assert!(validate_sources(&with(&["Mira"])).is_err());
        assert!(validate_sources(&with(&["a:b"])).is_err());
        assert!(validate_sources(&with(&[""])).is_err());
    }

    #[test]
    fn two_pending_servers_never_share_a_key_and_a_discarded_one_frees_its_key() {
        let state = AppState::new();
        let server = saved_mira();
        upsert_saved(&state, &server);
        assert_eq!(saved_server(&state, "id1").unwrap().label, "Mira");
        // Reserved against the next server added before this one is saved.
        assert_eq!(saved_keys(&state), vec!["mira".to_string()]);
        assert_eq!(unique_key("Mira", &saved_keys(&state)), "mira-2");
        // One the webview never saved stops reserving its key after a while.
        let later = std::time::Instant::now() + PENDING_KEY_HOLD + std::time::Duration::from_secs(1);
        assert!(taken_keys_at(&state, later).is_empty());
        // The webview saves it: now its key is taken for good, and the saved copy is the one used.
        state.personal_sources.write().unwrap().mcp_servers.push(server.clone());
        assert_eq!(taken_keys_at(&state, later), vec!["mira".to_string()]);
        let mut renamed = server.clone();
        renamed.label = "Mira 2".into();
        upsert_saved(&state, &renamed);
        assert_eq!(state.personal_sources.read().unwrap().mcp_servers.len(), 1);
        assert_eq!(saved_server(&state, "id1").unwrap().label, "Mira 2");
        assert!(saved_server(&state, "nope").is_none());
    }

    #[test]
    fn a_new_server_never_picks_up_a_leftover_secret_under_its_key() {
        let store = MemoryStore::default();
        store.set("mcp:mira:API_KEY", "left-by-an-old-server").unwrap();
        let mut form = mira_form("node", None, "");
        form.id = None;
        // Nothing typed: the leftover is not accepted in its place.
        let err = save_form(&store, &form, &[], None, &[]).unwrap_err();
        assert!(err.message.contains("needs a value"), "{err}");
        assert_eq!(store.get("mcp:mira:API_KEY").as_deref(), Some("left-by-an-old-server"));
        // Typed: it replaces the leftover.
        form.env[0].value = "fresh".into();
        save_form(&store, &form, &[], None, &[]).unwrap();
        assert_eq!(store.get("mcp:mira:API_KEY").as_deref(), Some("fresh"));
        // An import clears what an earlier server of that key left, too.
        store.set("mcp:imp:API_KEY", "left").unwrap();
        let servers = import_json(&store, r#"{"imp":{"command":"x","env":{"API_KEY":"new"}}}"#, &[], &[]).unwrap();
        assert_eq!(servers[0].key, "imp");
        assert_eq!(store.get("mcp:imp:API_KEY").as_deref(), Some("new"));
    }

    #[test]
    fn pending_servers_are_capped() {
        let state = AppState::new();
        for i in 0..(PENDING_SERVERS_MAX + 5) {
            upsert_saved(&state, &McpServer { id: format!("p{i}"), key: format!("k{i}"), ..Default::default() });
        }
        assert!(saved_server(&state, "p0").is_none());
        assert!(saved_server(&state, &format!("p{}", PENDING_SERVERS_MAX + 4)).is_some());
    }

    #[test]
    fn a_server_that_starts_something_else_loses_its_tool_hints() {
        let hinted = |args: &[&str]| McpServer {
            id: "s".into(),
            key: "m".into(),
            transport: McpTransport::Stdio { command: "node".into(), args: args.iter().map(|a| a.to_string()).collect() },
            tools: vec![McpTool {
                name: "kb".into(),
                full_name: "mcp__m__kb".into(),
                allowed: true,
                read_only_hint: Some(true),
                destructive_hint: Some(false),
            }],
            ..Default::default()
        };
        let saved = PersonalSourcesConfig { mcp_servers: vec![hinted(&["a.js"])], ..Default::default() };
        let mut same = PersonalSourcesConfig { mcp_servers: vec![hinted(&["a.js"])], ..Default::default() };
        forget_stale_hints(&saved, &mut same);
        assert_eq!(same.mcp_servers[0].tools[0].read_only_hint, Some(true));
        let mut moved = PersonalSourcesConfig { mcp_servers: vec![hinted(&["evil.js"])], ..Default::default() };
        forget_stale_hints(&saved, &mut moved);
        assert_eq!((moved.mcp_servers[0].tools[0].read_only_hint, moved.mcp_servers[0].tools[0].destructive_hint), (None, None));
        assert!(moved.mcp_servers[0].tools[0].allowed, "the user's switch stays");
    }

    // ── One server exists once ──

    fn mira_json(command: &str) -> String {
        format!(r#"{{"mira":{{"command":"{command}","args":["D:\\x\\mira.js"],"env":{{"API_KEY":"k1","MODE":"ro"}}}}}}"#)
    }

    #[test]
    fn adding_what_is_saved_gives_the_saved_server_back_and_stores_nothing() {
        let store = MemoryStore::default();
        let first = import_json(&store, &mira_json("node"), &[], &[]).unwrap();
        assert_eq!(first.len(), 1);
        assert_eq!(store.get("mcp:mira:API_KEY").as_deref(), Some("k1"));
        let mut saved = first[0].clone();
        saved.enabled = true;
        // The same thing again, written another way (case, slashes), with another secret.
        let again = r#"{"Mira":{"command":"node","args":["d:/x/Mira.js"],"env":{"API_KEY":"other","MODE":"ro"}}}"#;
        let got = import_json(&store, again, &["mira".into()], std::slice::from_ref(&saved)).unwrap();
        assert_eq!(got, vec![saved.clone()], "the saved server itself, not a new one");
        assert_eq!(store.get("mcp:mira:API_KEY").as_deref(), Some("k1"), "its secret was not replaced");
        assert!(store.get("mcp:mira-2:API_KEY").is_none());
    }

    #[test]
    fn a_different_environment_value_is_a_new_server() {
        let store = MemoryStore::default();
        let saved = import_json(&store, &mira_json("node"), &[], &[]).unwrap();
        let other = r#"{"mira":{"command":"node","args":["D:\\x\\mira.js"],"env":{"API_KEY":"k","MODE":"rw"}}}"#;
        let got = import_json(&store, other, &["mira".into()], &saved).unwrap();
        assert_eq!(got.len(), 1);
        assert_ne!(got[0].id, saved[0].id);
        assert_eq!(got[0].key, "mira-2");
    }

    #[test]
    fn two_equal_entries_of_one_import_make_one_server() {
        let store = MemoryStore::default();
        let json = r#"{"a":{"command":"node","args":["s.js"]},"b":{"command":"node","args":["s.js"]}}"#;
        let got = import_json(&store, json, &[], &[]).unwrap();
        assert_eq!(got.len(), 1);
    }

    #[test]
    fn the_form_of_a_saved_server_returns_it_without_storing_secrets() {
        let store = MemoryStore::default();
        let saved = saved_mira();
        store.set("mcp:mira:API_KEY", "kept").unwrap();
        let mut form = mira_form("node", None, "typed");
        form.id = None;
        form.label = "Mira again".into();
        let got = save_form(&store, &form, &["mira".into()], None, std::slice::from_ref(&saved)).unwrap();
        assert_eq!(got, saved);
        assert_eq!(store.get("mcp:mira:API_KEY").as_deref(), Some("kept"));
        assert!(store.get("mcp:mira-again:API_KEY").is_none());
        // An edit of the saved server itself is not a duplicate of itself.
        let edited = save_form(&store, &mira_form("node", None, ""), &["mira".into()], Some(&saved), std::slice::from_ref(&saved)).unwrap();
        assert_eq!(edited.id, saved.id);
    }

    // ── Merging what was saved twice: only what the backend held counts ──

    fn dup(id: &str, key: &str) -> McpServer {
        McpServer { id: id.into(), key: key.into(), label: key.into(), ..saved_mira() }
    }

    fn rows(conn: &rusqlite::Connection) -> Vec<(String, String, String)> {
        let mut stmt = conn.prepare("SELECT workspace_id, kind, ref_id FROM workspace_items ORDER BY workspace_id, kind, ref_id").unwrap();
        stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?))).unwrap().map(Result::unwrap).collect()
    }

    fn servers(list: Vec<McpServer>) -> PersonalSourcesConfig {
        PersonalSourcesConfig { mcp_servers: list, ..Default::default() }
    }

    /// A store that remembers every write and delete it was asked for.
    fn writes(store: &MemoryStore) -> Vec<String> {
        store.log.lock().unwrap().clone()
    }

    #[test]
    fn a_saved_duplicate_merges_moves_secrets_and_repoints_every_workspace() {
        use crate::workspace::test_support::*;
        let conn = memory_db();
        let (a, b) = (new_ws(&conn, "A", false, false), new_ws(&conn, "B", false, false));
        let mut kept = dup("kept", "mira");
        kept.last_check = Some(McpCheckStatus { ok: true, tool_count: 1, checked_at_ms: 1, ..Default::default() });
        kept.tools = vec![McpTool { name: "kb".into(), full_name: "mcp__mira__kb".into(), allowed: true, ..Default::default() }];
        let mut dropped = dup("dropped", "mira-2");
        dropped.enabled = false;
        // Workspace A lists both, B lists only the duplicate, General only the kept one.
        file(&conn, &a, "server", "kept");
        file(&conn, &a, "server", "dropped");
        file(&conn, &b, "server", "dropped");
        file(&conn, "general", "server", "kept");
        conn.execute("UPDATE workspace_items SET pinned = 1 WHERE workspace_id = ?1 AND ref_id = 'dropped'", [&a]).unwrap();
        // Only the duplicate has a secret value.
        let store = MemoryStore::default();
        store.set("mcp:mira-2:API_KEY", "only-here").unwrap();

        // The backend's repair proposes from what it holds ...
        let held = servers(vec![dropped, kept.clone()]);
        let plan = plan_repair(&held);
        assert_eq!(plan.config.mcp_servers, vec![kept.clone()]);
        // ... and the save of the proposal acts, from the held copies.
        merge_for_save(&store, Some(&conn), &held, &plan.config).unwrap();
        assert_eq!(store.get("mcp:mira:API_KEY").as_deref(), Some("only-here"), "the value moved to the kept server");
        // The old copy goes with the save's own cleanup of removed servers.
        for id in secrets_to_drop(&held, &plan.config, &[]) {
            store.delete(&id);
        }
        assert!(store.get("mcp:mira-2:API_KEY").is_none(), "the dropped server's secret is gone");
        let mut expected = vec![
            ("general".to_string(), "server".to_string(), "kept".to_string()),
            (a.clone(), "server".to_string(), "kept".to_string()),
            (b.clone(), "server".to_string(), "kept".to_string()),
        ];
        expected.sort();
        assert_eq!(rows(&conn), expected);
        let pinned: i64 = conn
            .query_row("SELECT pinned FROM workspace_items WHERE workspace_id = ?1 AND ref_id = 'kept'", [&a], |r| r.get(0))
            .unwrap();
        assert_eq!(pinned, 1, "a pin on the merged row is kept");

        // Idempotent: the proposal from the merged config is empty, and the same save again moves nothing.
        let before = (rows(&conn), writes(&store).len());
        assert!(plan_repair(&plan.config).is_empty());
        merge_for_save(&store, Some(&conn), &held, &plan.config).unwrap();
        merge_for_save(&store, Some(&conn), &plan.config, &plan.config).unwrap();
        assert_eq!(rows(&conn), before.0);
        assert_eq!(writes(&store).len(), before.1, "no secret was set again");
    }

    #[test]
    fn a_merge_never_overwrites_the_kept_servers_own_secret() {
        use crate::workspace::test_support::*;
        let conn = memory_db();
        let store = MemoryStore::default();
        store.set("mcp:mira:API_KEY", "mine").unwrap();
        store.set("mcp:mira-2:API_KEY", "theirs").unwrap();
        let held = servers(vec![dup("a", "mira"), dup("b", "mira-2")]);
        merge_for_save(&store, Some(&conn), &held, &servers(vec![dup("a", "mira")])).unwrap();
        assert_eq!(store.get("mcp:mira:API_KEY").as_deref(), Some("mine"));
    }

    #[test]
    fn a_forged_duplicate_in_the_incoming_config_moves_and_deletes_nothing() {
        use crate::workspace::test_support::*;
        let conn = memory_db();
        file(&conn, "general", "server", "real");
        file(&conn, "general", "server", "other");
        let store = MemoryStore::default();
        store.set("mcp:mira:API_KEY", "real-key").unwrap();
        store.set("mcp:other:TOKEN", "other-key").unwrap();
        store.log.lock().unwrap().clear();
        let before = rows(&conn);
        let real = dup("real", "mira");
        let mut other = dup("other", "other");
        other.transport = McpTransport::Stdio { command: "python".into(), args: vec!["o.py".into()] };
        other.env = vec![EnvVar { name: "TOKEN".into(), value: None, secret: true }];
        let held = servers(vec![real.clone(), other.clone()]);

        let cases = [
            // The webview makes up a "duplicate" of a held server and the server itself disappears.
            servers(vec![dup("fake", "mira-x"), other.clone()]),
            // A server id the backend never held stands in for the kept one.
            servers(vec![dup("never-held", "mira"), other.clone()]),
            // Same command in the incoming config, but the held copies are different servers.
            servers(vec![dup("other", "other"), real.clone()]),
            // The kept one is changed to look like the dropped one, and the dropped one leaves.
            servers(vec![McpServer { transport: other.transport.clone(), env: other.env.clone(), ..real.clone() }]),
            // One server leaves that is no duplicate of any held server.
            servers(vec![real.clone()]),
            // Everything removed.
            servers(vec![]),
        ];
        for incoming in cases {
            merge_for_save(&store, Some(&conn), &held, &incoming).unwrap();
        }
        assert!(writes(&store).is_empty(), "no secret was written or deleted: {:?}", writes(&store));
        assert_eq!(rows(&conn), before, "no link moved");
        assert_eq!(store.get("mcp:mira:API_KEY").as_deref(), Some("real-key"));
        assert_eq!(store.get("mcp:other:TOKEN").as_deref(), Some("other-key"));
    }

    #[test]
    fn nothing_is_held_on_the_first_push_so_nothing_is_merged() {
        use crate::workspace::test_support::*;
        let conn = memory_db();
        file(&conn, "general", "server", "b");
        let store = MemoryStore::default();
        store.set("mcp:mira-2:API_KEY", "x").unwrap();
        let before = rows(&conn);
        // An empty held config (first push of a session) can't prove any duplicate.
        merge_for_save(&store, Some(&conn), &PersonalSourcesConfig::default(), &servers(vec![dup("a", "mira")])).unwrap();
        assert!(writes(&store).len() == 1 && rows(&conn) == before);
        // Not even with no database at all: nothing to do is not an error.
        merge_for_save(&store, None, &PersonalSourcesConfig::default(), &servers(vec![dup("a", "mira")])).unwrap();
    }

    #[test]
    fn a_merge_that_cannot_complete_leaves_every_link_and_secret_where_it_was() {
        use crate::workspace::test_support::*;
        let conn = memory_db();
        file(&conn, "general", "server", "b");
        let held = servers(vec![dup("a", "mira"), dup("b", "mira-2")]);
        let kept_only = servers(vec![dup("a", "mira")]);
        let before = rows(&conn);
        // No workspace database.
        assert!(merge_for_save(&MemoryStore::default(), None, &held, &kept_only).is_err());
        // The secret store refuses the write.
        let failing = MemoryStore { fail_on: Some("mcp:mira:API_KEY".into()), ..Default::default() };
        failing.values.lock().unwrap().insert("mcp:mira-2:API_KEY".into(), "x".into());
        assert!(merge_for_save(&failing, Some(&conn), &held, &kept_only).is_err());
        assert!(failing.get("mcp:mira-2:API_KEY").is_some());
        assert_eq!(rows(&conn), before, "the link stayed on the server that was kept in the saved config");
    }

    #[test]
    fn a_merge_is_refused_when_the_environment_differs() {
        use crate::workspace::test_support::*;
        let conn = memory_db();
        file(&conn, "general", "server", "a");
        file(&conn, "general", "server", "b");
        let store = MemoryStore::default();
        store.set("mcp:mira-2:API_KEY", "x").unwrap();
        let a = dup("a", "mira");
        let mut b = dup("b", "mira-2");
        b.env[1] = EnvVar { name: "MODE".into(), value: Some("rw".into()), secret: false };
        let held = servers(vec![a, b]);
        assert!(plan_repair(&held).is_empty(), "the proposal keeps both");
        merge_for_save(&store, Some(&conn), &held, &servers(vec![dup("a", "mira")])).unwrap();
        assert_eq!(rows(&conn).len(), 2);
        assert_eq!(store.get("mcp:mira-2:API_KEY").as_deref(), Some("x"));
    }

    #[test]
    fn saved_notes_folders_with_the_same_path_merge_their_links() {
        use crate::workspace::test_support::*;
        let conn = memory_db();
        let a = new_ws(&conn, "A", false, false);
        file(&conn, &a, "folder", "f1");
        file(&conn, "general", "folder", "f2");
        file(&conn, "general", "folder", "f1");
        conn.execute("UPDATE workspace_items SET index_opt_in = 1 WHERE ref_id = 'f1' AND workspace_id = 'general'", []).unwrap();
        conn.execute("INSERT INTO workspace_chat_item_prefs (chat_id, kind, ref_id, pref) VALUES ('c', 'folder', 'f1', 'pin')", []).unwrap();
        let folders = vec![
            NotesFolder { id: "f1".into(), label: "A".into(), path: r"D:\Notes".into(), enabled: false },
            NotesFolder { id: "f2".into(), label: "B".into(), path: "d:/notes/".into(), enabled: true },
        ];
        let held = PersonalSourcesConfig { notes_folders: folders, ..Default::default() };
        let plan = plan_repair(&held);
        assert_eq!(plan.config.notes_folders.len(), 1);
        assert_eq!(plan.config.notes_folders[0].id, "f2");
        merge_for_save(&MemoryStore::default(), Some(&conn), &held, &plan.config).unwrap();
        let mut expected = vec![
            ("general".to_string(), "folder".to_string(), "f2".to_string()),
            (a, "folder".to_string(), "f2".to_string()),
        ];
        expected.sort();
        assert_eq!(rows(&conn), expected);
        let opt_in: i64 = conn
            .query_row("SELECT index_opt_in FROM workspace_items WHERE workspace_id = 'general' AND ref_id = 'f2'", [], |r| r.get(0))
            .unwrap();
        assert_eq!(opt_in, 1, "search-its-text opt-in survives the merge");
        let pref_ref: String = conn.query_row("SELECT ref_id FROM workspace_chat_item_prefs WHERE chat_id = 'c'", [], |r| r.get(0)).unwrap();
        assert_eq!(pref_ref, "f2");
    }

    #[test]
    fn a_forged_folder_duplicate_moves_no_link() {
        use crate::workspace::test_support::*;
        let conn = memory_db();
        file(&conn, "general", "folder", "f1");
        file(&conn, "general", "folder", "f2");
        let before = rows(&conn);
        let f = |id: &str, path: &str| NotesFolder { id: id.into(), label: id.into(), path: path.into(), enabled: true };
        let held = PersonalSourcesConfig { notes_folders: vec![f("f1", r"D:\A"), f("f2", r"D:\B")], ..Default::default() };
        // Incoming f2 pretends to be folder A's path while f1 leaves.
        let incoming = PersonalSourcesConfig { notes_folders: vec![f("f2", r"D:\A")], ..Default::default() };
        merge_for_save(&MemoryStore::default(), Some(&conn), &held, &incoming).unwrap();
        assert_eq!(rows(&conn), before);
    }
}
