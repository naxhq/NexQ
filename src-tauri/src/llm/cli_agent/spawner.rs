//! `CliSpawner`: starts the session of whichever CLI agent
//! [`SessionConfig::kind`] names. The binary is looked up on every spawn, so
//! a fresh install is picked up without restarting NexQ.
//!
//! - Claude: `claude.exe` and its stream-json protocol (`ClaudeSession`).
//! - Antigravity: `agy acp` (`AcpSession`). It is given no folder of the user's:
//!   its cwd is a new empty folder under NexQ's agent sandbox, deleted with the
//!   session, and the notes come through NexQ's `nexq_notes` MCP server (one of
//!   the `mcpServers` of `session/new`). Its data lives in NexQ's own
//!   `--gemini-dir`, so none of the user's MCP servers or plugins load.
//! - OpenCode: `opencode acp` (`AcpSession` with the OpenCode profile). Same
//!   empty per-session folder; everything it may do is decided by a config
//!   NexQ hands it (deny-all plus the allowed MCP tools), and the user's own
//!   config, plugins and history are not read (see `acp/opencode.rs`).
//! - Codex: `codex app-server` (`CodexSession`). Effort is passed as resolved
//!   by the manager (clamped to the model's own levels); the MCP servers
//!   (`nexq_notes` included) go in the thread's config so their secrets stay
//!   off the command line. The shell tool is always off.
//!
//! What each kind turns off of the user's own setup is documented in
//! `acp/launch.rs`, `codex/launch.rs` and `command.rs`.

use super::acp::opencode::{
    config_content, opencode_args, opencode_env, opencode_home_dir, remove_legacy_database,
    Isolation, MAX_CONFIG_ENV_CHARS, OPENCODE_ENV_REMOVE,
};
use super::acp::{
    antigravity_args, find_agy, find_opencode, session::default_timeouts as acp_timeouts, AcpLaunch, AcpProfile, AcpSession,
};
use super::codex::{find_codex, CodexLaunch, CodexSession};
use super::command::{sandbox_dir, SessionConfig};
use super::detect::{find_current_claude, ClaudeBinaryError};
use super::manager::{SessionHandle, SessionSpawner, SOURCES_INIT_TIMEOUT};
use super::session::{AgentError, ClaudeSession, SessionTimeouts};
use super::sources_convert::{acp_sources, adapt_system_prompt, codex_sources};
use super::CliAgentKind;
use async_trait::async_trait;
use std::sync::Arc;

/// The spawner the app uses.
pub struct CliSpawner;

#[async_trait]
impl SessionSpawner for CliSpawner {
    async fn spawn(&self, cfg: SessionConfig) -> Result<Arc<dyn SessionHandle>, AgentError> {
        match cfg.kind {
            CliAgentKind::Claude => spawn_claude(cfg).await,
            CliAgentKind::Antigravity => spawn_antigravity(cfg).await,
            CliAgentKind::Codex => spawn_codex(cfg).await,
            CliAgentKind::OpenCode => spawn_opencode(cfg).await,
        }
    }
}

async fn spawn_claude(cfg: SessionConfig) -> Result<Arc<dyn SessionHandle>, AgentError> {
    let bin = claude_binary_for_spawn(tokio::task::spawn_blocking(find_current_claude).await.ok())?;
    let timeouts = if cfg.sources.is_some() {
        SessionTimeouts { init: SOURCES_INIT_TIMEOUT, ..SessionTimeouts::default() }
    } else {
        SessionTimeouts::default()
    };
    Ok(Arc::new(ClaudeSession::spawn_with_timeouts(bin, cfg, timeouts).await?))
}

/// The binary of a Claude session, or why none is started: missing, or too old
/// (no process is launched for it, see `detect::MIN_CLAUDE_VERSION`).
fn claude_binary_for_spawn(found: Option<Result<std::path::PathBuf, ClaudeBinaryError>>) -> Result<std::path::PathBuf, AgentError> {
    match found {
        Some(Ok(bin)) => Ok(bin),
        Some(Err(ClaudeBinaryError::TooOld(message))) => Err(AgentError::Spawn(message)),
        Some(Err(ClaudeBinaryError::NotFound)) | None => {
            Err(AgentError::Spawn("Claude CLI not installed: claude.exe not found".into()))
        }
    }
}

/// A new empty working folder for one Antigravity session, `acp-<id>` in the
/// agent sandbox. Antigravity may write there (it auto-allows that), so it is
/// never shared and is deleted when the session ends.
pub fn session_dir() -> std::path::PathBuf {
    sandbox_dir().join(format!("acp-{}", uuid::Uuid::new_v4()))
}

/// Delete session folders a crash left behind (older than a day).
pub fn remove_stale_session_dirs() {
    let Ok(entries) = std::fs::read_dir(sandbox_dir()) else { return };
    let cutoff = std::time::SystemTime::now() - std::time::Duration::from_secs(24 * 3600);
    for entry in entries.flatten() {
        let is_ours = entry.file_name().to_string_lossy().starts_with("acp-");
        let old = entry.metadata().and_then(|m| m.modified()).map(|t| t < cutoff).unwrap_or(false);
        if is_ours && old {
            let _ = std::fs::remove_dir_all(entry.path());
        }
    }
}

/// The launch of an Antigravity session (everything but the binary).
pub fn antigravity_launch(program: std::path::PathBuf, cfg: &SessionConfig) -> AcpLaunch {
    let effective = super::approval::launch_sources(cfg.kind, cfg.sources.as_ref(), cfg.approvals.as_ref());
    let sources = acp_sources(effective.as_ref());
    let has_notes = effective.as_ref().is_some_and(|s| !s.add_dirs.is_empty());
    let mut launch = AcpLaunch::new(program, antigravity_args(), session_dir());
    launch.remove_cwd_on_close = true;
    launch.model = cfg.model.clone();
    launch.system_prompt = adapt_system_prompt(&cfg.system_prompt, has_notes);
    launch.mcp_servers = sources.mcp_servers;
    launch.policy = sources.policy;
    launch
}

async fn spawn_antigravity(cfg: SessionConfig) -> Result<Arc<dyn SessionHandle>, AgentError> {
    let program = tokio::task::spawn_blocking(find_agy)
        .await
        .ok()
        .flatten()
        .ok_or_else(|| AgentError::Spawn("Antigravity CLI not installed: agy.exe not found".into()))?;
    let launch = antigravity_launch(program, &cfg);
    // The folder is created here: agy takes it as its working directory.
    let cwd = launch.cwd.clone();
    tokio::task::spawn_blocking(move || {
        remove_stale_session_dirs();
        std::fs::create_dir_all(&cwd)
    })
    .await
    .map_err(|e| AgentError::Spawn(format!("spawn task failed: {e}")))?
    .map_err(|e| AgentError::Spawn(format!("cannot create the session folder: {e}")))?;
    let mut timeouts = acp_timeouts();
    if cfg.sources.is_some() {
        timeouts.init = SOURCES_INIT_TIMEOUT;
    }
    Ok(Arc::new(AcpSession::spawn_with_timeouts(launch, timeouts).await?))
}

/// `XDG_CONFIG_HOME` is pointed at an empty folder for OpenCode (so the user's
/// global config is not read), and its MCP servers inherit that. A server of
/// the user's keeps the value it would have had.
fn keep_config_home(servers: &mut [serde_json::Value]) {
    let Some(original) = std::env::var("XDG_CONFIG_HOME").ok().filter(|v| !v.is_empty()) else { return };
    for server in servers {
        if server.get("command").is_none() {
            continue;
        }
        if let Some(env) = server.get_mut("env").and_then(|e| e.as_array_mut()) {
            if !env.iter().any(|e| e["name"] == "XDG_CONFIG_HOME") {
                env.push(serde_json::json!({ "name": "XDG_CONFIG_HOME", "value": original }));
            }
        }
    }
}

/// The launch of an OpenCode session (everything but the binary).
///
/// The config, environment and arguments are what `acp/opencode.rs` describes;
/// the policy is the same one the other ACP sessions use (the notes server and
/// the MCP tools the user allowed), written out as OpenCode's own permission
/// rules too.
pub fn opencode_launch(program: std::path::PathBuf, cfg: &SessionConfig) -> AcpLaunch {
    let effective = super::approval::launch_sources(cfg.kind, cfg.sources.as_ref(), cfg.approvals.as_ref());
    let sources = acp_sources(effective.as_ref());
    let has_notes = effective.as_ref().is_some_and(|s| !s.add_dirs.is_empty());
    let cwd = session_dir();
    let mut mcp_servers = sources.mcp_servers;
    keep_config_home(&mut mcp_servers);
    let names: Vec<String> = mcp_servers.iter().filter_map(|s| s["name"].as_str().map(str::to_string)).collect();
    let policy = sources.policy.with_servers(&names);
    let system_prompt = adapt_system_prompt(&cfg.system_prompt, has_notes);
    // The prompt goes in the config unless that would not fit an environment variable.
    let mut config = config_content(&cfg.model, Some(&system_prompt), &policy);
    let prompt_in_config = config.chars().count() <= MAX_CONFIG_ENV_CHARS;
    if !prompt_in_config {
        config = config_content(&cfg.model, None, &policy);
    }
    let isolation = Isolation::in_dir(&opencode_home_dir());
    let mut launch = AcpLaunch::new(program, opencode_args(&cwd), cwd);
    launch.remove_cwd_on_close = true;
    launch.model = cfg.model.clone();
    launch.effort = cfg.effort.clone();
    launch.system_prompt = system_prompt;
    launch.prompt_in_config = prompt_in_config;
    launch.mcp_servers = mcp_servers;
    launch.policy = policy;
    launch.profile = AcpProfile::OpenCode;
    launch.keep_provider_env = true;
    launch.env_remove = OPENCODE_ENV_REMOVE.iter().map(|k| k.to_string()).collect();
    launch.env_set = opencode_env(&isolation, &config, &uuid::Uuid::new_v4().to_string());
    // Its own default is whatever its first provider offers (a free cloud model, or a
    // key from the environment that bills the user): a session runs the model NexQ picked.
    launch.require_model = true;
    launch
}

/// A launch that opens a session only to read its models and the sign-in
/// (no model, no servers, nothing allowed), under the same lock-down.
pub fn opencode_probe_launch(program: std::path::PathBuf) -> AcpLaunch {
    let mut cfg = SessionConfig {
        kind: CliAgentKind::OpenCode,
        model: String::new(),
        effort: None,
        system_prompt: String::new(),
        thinking: false,
        sources: None,
        approvals: None,
    };
    cfg.system_prompt.clear();
    // A probe only lists models: it needs no model of its own.
    let mut launch = opencode_launch(program, &cfg);
    launch.require_model = false;
    launch
}

/// Create what an OpenCode launch needs on disk: NexQ's empty config and home
/// folders and the session's working folder.
pub fn prepare_opencode_dirs(cwd: &std::path::Path) -> std::io::Result<()> {
    remove_stale_session_dirs();
    // A database an earlier build kept: sessions live in memory now.
    remove_legacy_database(&opencode_home_dir());
    Isolation::in_dir(&opencode_home_dir()).ensure();
    std::fs::create_dir_all(cwd)
}

/// A model NexQ runs OpenCode with: one that is picked, and not one OpenCode serves
/// itself (the free cloud ones, OpenCode Zen), whatever was saved before the model
/// list was known. Checked before anything starts: no process, no MCP server.
fn refuse_model(model: &str) -> Result<(), AgentError> {
    use super::protocol::AgentErrorKind::NoModel;
    if model.is_empty() {
        return Err(AgentError::Cli(
            NoModel,
            "OpenCode has no model picked for NexQ. Pick a model in Settings (sign in first with `opencode auth login` if none is listed).".into(),
        ));
    }
    if super::acp::opencode::is_opencode_hosted(model) {
        return Err(AgentError::Cli(
            NoModel,
            format!("NexQ doesn't run OpenCode's own hosted models ({model}). Pick a model of a provider you signed in to."),
        ));
    }
    Ok(())
}

async fn spawn_opencode(cfg: SessionConfig) -> Result<Arc<dyn SessionHandle>, AgentError> {
    Ok(Arc::new(start_opencode(cfg).await?))
}

/// Find OpenCode, check its release line, launch it under NexQ's lock-down and
/// open the session (what the live tests drive, too).
pub(super) async fn start_opencode(cfg: SessionConfig) -> Result<AcpSession, AgentError> {
    refuse_model(&cfg.model)?;
    let program = tokio::task::spawn_blocking(find_opencode)
        .await
        .ok()
        .flatten()
        .ok_or_else(|| AgentError::Spawn("OpenCode CLI not installed: opencode not found".into()))?;
    // NexQ's lock-down is written for one release line: refuse another with a clear message.
    let version = super::status::version_of(&program, &[]).await;
    super::acp::opencode::check_tested_version(version.as_deref())
        .map_err(|message| AgentError::Cli(super::protocol::AgentErrorKind::Outdated, message))?;
    let launch = opencode_launch(program, &cfg);
    let cwd = launch.cwd.clone();
    tokio::task::spawn_blocking(move || prepare_opencode_dirs(&cwd))
        .await
        .map_err(|e| AgentError::Spawn(format!("spawn task failed: {e}")))?
        .map_err(|e| AgentError::Spawn(format!("cannot create the session folder: {e}")))?;
    // A first start loads OpenCode's model list and may start MCP servers: give it a little longer.
    let mut timeouts = acp_timeouts();
    timeouts.init = if cfg.sources.is_some() { SOURCES_INIT_TIMEOUT } else { std::time::Duration::from_secs(45) };
    AcpSession::spawn_with_timeouts(launch, timeouts).await
}

/// The launch of a Codex session (everything but the binary).
pub fn codex_launch(program: std::path::PathBuf, prefix_args: Vec<String>, cfg: &SessionConfig) -> CodexLaunch {
    let effective = super::approval::launch_sources(cfg.kind, cfg.sources.as_ref(), cfg.approvals.as_ref());
    let sources = codex_sources(effective.as_ref());
    let mut launch = CodexLaunch::new(program, prefix_args, sandbox_dir(), cfg.model.clone());
    launch.effort = cfg.effort.clone();
    launch.system_prompt = adapt_system_prompt(&cfg.system_prompt, sources.has_notes);
    launch.mcp_servers = sources.mcp_servers;
    launch.has_notes = sources.has_notes;
    launch.policy = sources.policy;
    launch
}

async fn spawn_codex(cfg: SessionConfig) -> Result<Arc<dyn SessionHandle>, AgentError> {
    let (program, prefix_args) = tokio::task::spawn_blocking(find_codex)
        .await
        .ok()
        .flatten()
        .ok_or_else(|| AgentError::Spawn("Codex CLI not installed: codex not found".into()))?;
    Ok(Arc::new(CodexSession::spawn(codex_launch(program, prefix_args, &cfg)).await?))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::llm::cli_agent::command::SourcesLaunch;
    use serde_json::json;
    use std::path::PathBuf;

    fn cfg(kind: CliAgentKind, sources: Option<SourcesLaunch>) -> SessionConfig {
        SessionConfig {
            kind,
            model: "some-model".into(),
            effort: Some("medium".into()),
            system_prompt: "sp".into(),
            thinking: true,
            sources,
            approvals: None,
        }
    }

    fn sources() -> SourcesLaunch {
        SourcesLaunch {
            add_dirs: vec![PathBuf::from("C:\\Notes")],
            mcp_config_json: Some(
                json!({ "mcpServers": { "mira": { "command": "node", "args": ["s.js"], "env": { "K": "s3cret" } } } }).to_string(),
            ),
            allowed_tools: vec!["mcp__mira__kb_search".into()],
            ..Default::default()
        }
    }

    #[test]
    fn an_antigravity_session_gets_the_acp_form_of_its_sources() {
        let launch = antigravity_launch(PathBuf::from("C:\\agy\\agy.exe"), &cfg(CliAgentKind::Antigravity, Some(sources())));
        assert_eq!(launch.args, antigravity_args());
        assert!(launch.args.contains(&"--gemini-dir".to_string()), "its own data folder, not the user's");
        assert_eq!(launch.model, "some-model");
        assert!(launch.system_prompt.starts_with("sp"));
        // An empty folder of its own, not the shared sandbox, and none of the user's folders.
        assert!(launch.cwd.starts_with(sandbox_dir()) && launch.cwd != sandbox_dir(), "{:?}", launch.cwd);
        assert!(launch.cwd.file_name().unwrap().to_string_lossy().starts_with("acp-"));
        assert!(launch.remove_cwd_on_close);
        assert_ne!(launch.cwd, session_dir(), "a new folder per session");
        let names: Vec<&str> = launch.mcp_servers.iter().map(|s| s["name"].as_str().unwrap()).collect();
        assert_eq!(names, ["mira", "nexq_notes"]);
        assert_eq!(launch.mcp_servers[0]["env"][0]["value"], "s3cret");
        assert_eq!(launch.mcp_servers[1]["args"], json!(["--notes-mcp"]));
        assert!(!format!("{launch:?}").contains("s3cret"));
        // A plain session has no servers and a policy that allows nothing.
        let plain = antigravity_launch(PathBuf::from("agy.exe"), &cfg(CliAgentKind::Antigravity, None));
        assert!(plain.mcp_servers.is_empty());
        assert_eq!(plain.policy, crate::llm::cli_agent::acp::PermissionPolicy::deny_all());
    }

    fn env_of<'a>(launch: &'a AcpLaunch, key: &str) -> Option<&'a str> {
        launch.env_set.iter().find(|(k, _)| k == key).map(|(_, v)| v.as_str())
    }

    #[test]
    fn an_opencode_session_is_locked_down_to_the_allowed_mcp_tools() {
        let launch = opencode_launch(PathBuf::from("C:\\oc\\opencode.exe"), &cfg(CliAgentKind::OpenCode, Some(sources())));
        // The agent NexQ defines, deny-all permissions, then exactly the allowed tools as OpenCode names them.
        let config: serde_json::Value = serde_json::from_str(env_of(&launch, "OPENCODE_CONFIG_CONTENT").unwrap()).unwrap();
        assert_eq!(config["default_agent"], "nexq");
        assert_eq!(config["permission"]["*"], "deny");
        assert_eq!(config["permission"]["mira_kb_search"], "allow");
        assert_eq!(config["permission"]["nexq_notes_read_note"], "allow");
        assert_eq!(config["permission"]["nexq_notes_list_notes"], "allow");
        assert_eq!(config["permission"]["nexq_notes_search_notes"], "allow");
        assert_eq!(config["permission"].as_object().unwrap().len(), 5, "{config}");
        assert_eq!(config["agent"]["nexq"]["permission"], config["permission"]);
        assert!(config["agent"]["nexq"]["prompt"].as_str().unwrap().starts_with("sp"));
        assert_eq!(config["model"], "some-model");
        assert!(launch.prompt_in_config);
        // The user's own config, plugins, skills and history are not read.
        for flag in ["OPENCODE_DISABLE_PROJECT_CONFIG", "OPENCODE_DISABLE_AUTOUPDATE", "OPENCODE_DISABLE_CLAUDE_CODE", "OPENCODE_PURE"] {
            assert_eq!(env_of(&launch, flag), Some("1"), "{flag}");
        }
        let ends_in = |key: &str, tail: &str| std::path::Path::new(env_of(&launch, key).unwrap()).ends_with(std::path::Path::new("agent-opencode").join(tail));
        assert!(ends_in("XDG_CONFIG_HOME", "config"));
        assert!(ends_in("OPENCODE_TEST_HOME", "home"));
        assert_eq!(env_of(&launch, "OPENCODE_DB"), Some(":memory:"), "no database file: nothing of the meeting is kept");
        assert!(env_of(&launch, "XDG_DATA_HOME").is_none(), "auth.json stays where the user signed in");
        assert!(launch.env_remove.contains(&"OPENCODE_CONFIG".to_string()) && launch.env_remove.contains(&"OPENCODE_PERMISSION".to_string()));
        // An empty folder of its own, deleted with the session, and `--cwd` says the same.
        assert!(launch.cwd.starts_with(sandbox_dir()) && launch.cwd.file_name().unwrap().to_string_lossy().starts_with("acp-"));
        assert!(launch.remove_cwd_on_close);
        assert_eq!(launch.args, opencode_args(&launch.cwd));
        assert!(launch.args.windows(2).any(|w| w == ["--cwd", launch.cwd.to_string_lossy().as_ref()]));
        // MCP servers travel in session/new (with their secrets), never in the config text or the arguments.
        let names: Vec<&str> = launch.mcp_servers.iter().map(|s| s["name"].as_str().unwrap()).collect();
        assert_eq!(names, ["mira", "nexq_notes"]);
        assert_eq!(launch.mcp_servers[0]["env"][0]["value"], "s3cret");
        assert!(!env_of(&launch, "OPENCODE_CONFIG_CONTENT").unwrap().contains("s3cret"));
        assert!(launch.args.iter().all(|a| !a.contains("s3cret")));
        assert!(!format!("{launch:?}").contains("s3cret") && !format!("{launch:?}").contains("default_agent"), "Debug hides the config and the secret");
        // Provider keys of the environment are the user's own for OpenCode; the policy is the shared one.
        assert!(launch.keep_provider_env);
        assert_eq!(launch.profile, AcpProfile::OpenCode);
        assert!(launch.policy.allows_opencode_call("mira_kb_search") && !launch.policy.allows_opencode_call("bash"));
        // A plain session allows no tool at all.
        let plain = opencode_launch(PathBuf::from("opencode.exe"), &cfg(CliAgentKind::OpenCode, None));
        let config: serde_json::Value = serde_json::from_str(env_of(&plain, "OPENCODE_CONFIG_CONTENT").unwrap()).unwrap();
        assert_eq!(config["permission"], json!({ "*": "deny" }));
        assert!(plain.mcp_servers.is_empty());
        // Every session gets its own folder and its own server password.
        assert_ne!(plain.cwd, launch.cwd);
        assert_ne!(env_of(&plain, "OPENCODE_SERVER_PASSWORD"), env_of(&launch, "OPENCODE_SERVER_PASSWORD"));
    }

    #[test]
    fn a_saved_free_zen_or_empty_model_is_refused_before_anything_starts() {
        for hosted in ["opencode/big-pickle", "opencode/gpt-5-nano"] {
            let err = refuse_model(hosted).unwrap_err();
            assert_eq!(err.kind(), crate::llm::cli_agent::protocol::AgentErrorKind::NoModel, "{hosted}");
            assert!(err.to_string().contains("doesn't run OpenCode's own hosted models"), "{err}");
        }
        assert!(refuse_model("anthropic/claude-x").is_ok());
        // No model picked: refused here too, so no session/new is sent and no MCP server starts.
        let err = refuse_model("").unwrap_err();
        assert_eq!(err.kind(), crate::llm::cli_agent::protocol::AgentErrorKind::NoModel);
        assert!(err.to_string().contains("no model picked for NexQ"), "{err}");
    }

    #[test]
    fn a_session_must_have_a_model_picked_but_a_probe_need_not() {
        let mut no_model = cfg(CliAgentKind::OpenCode, None);
        no_model.model = String::new();
        let none = opencode_launch(PathBuf::from("opencode.exe"), &no_model);
        assert!(none.require_model);
        let config = env_of(&none, "OPENCODE_CONFIG_CONTENT").unwrap();
        assert!(!config.contains("\"model\"") && !config.contains("small_model"), "no model in the config unless one was picked");
        // The picked model is the small model too: background calls never reach another one.
        let mut picked = cfg(CliAgentKind::OpenCode, None);
        picked.model = "anthropic/claude-x".into();
        let launch = opencode_launch(PathBuf::from("opencode.exe"), &picked);
        let v: serde_json::Value = serde_json::from_str(env_of(&launch, "OPENCODE_CONFIG_CONTENT").unwrap()).unwrap();
        assert_eq!((v["model"].as_str(), v["small_model"].as_str()), (Some("anthropic/claude-x"), Some("anthropic/claude-x")));
        assert!(!opencode_probe_launch(PathBuf::from("opencode.exe")).require_model);
    }

    #[test]
    fn a_prompt_too_big_for_an_environment_variable_goes_in_front_of_the_first_message_instead() {
        let mut big = cfg(CliAgentKind::OpenCode, None);
        big.system_prompt = "x".repeat(40_000);
        let launch = opencode_launch(PathBuf::from("opencode.exe"), &big);
        assert!(!launch.prompt_in_config);
        let text = env_of(&launch, "OPENCODE_CONFIG_CONTENT").unwrap();
        assert!(text.chars().count() < 2_000 && !text.contains("xxxx"));
        assert!(launch.system_prompt.len() >= 40_000, "kept for the Instructions block");
    }

    #[test]
    fn the_users_own_config_home_reaches_their_mcp_servers_unchanged() {
        let mut servers = vec![
            json!({ "name": "mira", "command": "node", "args": [], "env": [{ "name": "K", "value": "v" }] }),
            json!({ "type": "http", "name": "web", "url": "https://x", "headers": [] }),
        ];
        // Only when NexQ itself has one: the empty folder OpenCode is given is not theirs.
        std::env::set_var("XDG_CONFIG_HOME", "C:\\Users\\a\\xdg");
        keep_config_home(&mut servers);
        std::env::remove_var("XDG_CONFIG_HOME");
        assert_eq!(servers[0]["env"][1], json!({ "name": "XDG_CONFIG_HOME", "value": "C:\\Users\\a\\xdg" }));
        assert!(servers[1].get("env").is_none(), "an http server has no environment");
    }

    #[test]
    fn a_codex_session_gets_the_codex_form_of_its_sources() {
        let launch = codex_launch(PathBuf::from("codex.exe"), vec!["x.js".into()], &cfg(CliAgentKind::Codex, Some(sources())));
        assert_eq!(launch.prefix_args, vec!["x.js"]);
        assert_eq!((launch.model.as_str(), launch.effort.as_deref()), ("some-model", Some("medium")));
        assert_eq!(launch.cwd, sandbox_dir());
        assert!(launch.has_notes);
        assert_eq!(launch.mcp_servers["mira"]["env"]["K"], "s3cret");
        assert_eq!(launch.mcp_servers["mira"]["enabled_tools"], json!(["kb_search"]));
        assert_eq!(launch.mcp_servers["nexq_notes"]["args"], json!(["--notes-mcp"]));
        assert!(launch.policy.allowed_tools.contains("mcp__mira__kb_search"));
        assert!(launch.policy.allowed_tools.contains("mcp__nexq_notes__read_note"));
        // Nothing of a secret is on the command line, and the shell is off.
        let args = crate::llm::cli_agent::codex::launch::build_args(&launch, &[]);
        assert!(args.iter().all(|a| !a.contains("s3cret")));
        assert!(args.windows(2).any(|w| w[0] == "--disable" && w[1] == "shell_tool"));
        // A plain session: no notes and no servers; the shell is still off.
        let plain = codex_launch(PathBuf::from("codex.exe"), vec![], &cfg(CliAgentKind::Codex, None));
        assert!(!plain.has_notes && plain.mcp_servers.is_empty());
        let args = crate::llm::cli_agent::codex::launch::build_args(&plain, &[]);
        assert!(args.windows(2).any(|w| w[0] == "--disable" && w[1] == "shell_tool"));
    }

    #[test]
    fn a_claude_that_is_too_old_is_refused_with_its_versions_and_reads_as_outdated() {
        use crate::llm::cli_agent::detect::outdated_message;
        use crate::llm::cli_agent::protocol::AgentErrorKind;
        let refusal = outdated_message((2, 1, 206));
        let err = claude_binary_for_spawn(Some(Err(ClaudeBinaryError::TooOld(refusal.clone())))).unwrap_err();
        assert_eq!(err.kind(), AgentErrorKind::Outdated);
        assert!(err.to_string().contains("Claude Code 2.1.206 is too old for NexQ. Update it to 2.1.259 or newer."), "{err}");
        // Missing stays not installed; a usable binary passes.
        let missing = claude_binary_for_spawn(Some(Err(ClaudeBinaryError::NotFound))).unwrap_err();
        assert_eq!(missing.kind(), AgentErrorKind::NotInstalled);
        assert_eq!(claude_binary_for_spawn(None).unwrap_err().kind(), AgentErrorKind::NotInstalled);
        assert_eq!(claude_binary_for_spawn(Some(Ok(PathBuf::from("claude.exe")))), Ok(PathBuf::from("claude.exe")));
    }

    #[test]
    fn session_folders_are_new_and_stale_ones_are_cleaned_up() {
        let a = session_dir();
        std::fs::create_dir_all(&a).unwrap();
        // A fresh folder survives the cleanup; it is not touched.
        remove_stale_session_dirs();
        assert!(a.is_dir());
        let _ = std::fs::remove_dir_all(&a);
    }
}
