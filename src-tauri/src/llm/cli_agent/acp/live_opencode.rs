//! Live tests against a real OpenCode (`opencode` on PATH). They go through NexQ's
//! own code: detection and status, the launch under the lock-down, what OpenCode
//! itself resolves under NexQ's environment, and the refusal of a model NexQ does
//! not run. They need no model call, so they work whatever the state of OpenCode's
//! free allowance (NexQ never runs those models). Sessions that talk to a model are
//! in `live_scripted.rs`, against a scripted one. Ignored by default:
//!
//! `cargo test --lib -- --ignored --test-threads=1 live_opencode`
//!
//! One opt-in test does call a real, paid model (pay per use, a few tokens) and
//! is named so the command above never selects it:
//!
//! `NEXQ_TEST_OPENCODE_MODEL=anthropic/claude-haiku-4-5 cargo test --lib -- --ignored paid_opencode_real_model`
//!
//! Without the variable it uses the cheapest Google Flash model (needs `GEMINI_API_KEY`).
//!
//! Nothing in the user's own OpenCode folders is written: the tests only
//! read their size and time before and after to prove NexQ's sessions leave
//! them alone.

use super::super::command::SessionConfig;
use super::super::manager::OnDelta;
use super::super::protocol::TurnResult;
use super::super::session::{is_activity, AgentError};
use super::super::status::{cli_agent_status, fetch_models, probe_kind};
use super::super::{spawner, CliAgentKind};
use super::opencode::{self, is_free_cloud_model, signed_in_providers};
use super::AcpSession;
use crate::llm::cli_agent::protocol::AgentErrorKind;
use crate::llm::provider::CancelToken;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Duration;

/// A red 1x1 PNG.
pub(super) const TINY_PNG: &str = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

pub(super) fn config(model: &str) -> SessionConfig {
    SessionConfig {
        kind: CliAgentKind::OpenCode,
        model: model.to_string(),
        effort: None,
        system_prompt: "You are a short, direct assistant in a test.".to_string(),
        thinking: false,
        sources: None,
        approvals: None,
    }
}

/// The free cloud models OpenCode itself lists on this PC (NexQ does not offer them,
/// so they are read from the raw probe).
async fn free_models() -> Vec<String> {
    let program = super::find_opencode().expect("opencode is installed");
    let listed = super::super::status::opencode_probe(program).await.expect("probe");
    let signed_in = signed_in_providers();
    listed.into_iter().map(|(id, _)| id).filter(|m| is_free_cloud_model(m, &signed_in)).collect()
}

/// Collects what a turn streams.
#[derive(Clone, Default)]
pub(super) struct Collected(Arc<Mutex<Vec<String>>>);

impl Collected {
    pub(super) fn sink(&self) -> OnDelta {
        let inner = self.0.clone();
        Box::new(move |s: &str| inner.lock().unwrap().push(s.to_string()))
    }
    pub(super) fn text_chunks(&self) -> Vec<String> {
        self.0.lock().unwrap().iter().filter(|s| !s.is_empty() && !is_activity(s) && !s.starts_with('\u{1}')).cloned().collect()
    }
    pub(super) fn tools(&self) -> Vec<String> {
        self.0.lock().unwrap().iter().filter(|s| is_activity(s)).cloned().collect()
    }
}

pub(super) async fn ask(session: &AcpSession, prompt: &str) -> (Result<TurnResult, AgentError>, Collected) {
    let got = Collected::default();
    let result =
        tokio::time::timeout(Duration::from_secs(180), session.ask(prompt, got.sink(), Arc::new(CancelToken::new())))
            .await
            .expect("the turn hung for 180 s");
    (result, got)
}

type FileState = (PathBuf, Option<(u64, std::time::SystemTime)>);

/// Size and modified time of the user's own OpenCode files: they must not change
/// because of a NexQ session.
pub(super) fn user_files() -> Vec<FileState> {
    let home = PathBuf::from(std::env::var_os("USERPROFILE").expect("USERPROFILE"));
    [".local/share/opencode/opencode.db", ".config/opencode/opencode.json"]
        .iter()
        .map(|p| {
            let path = home.join(p);
            let meta = std::fs::metadata(&path).ok().map(|m| (m.len(), m.modified().unwrap()));
            (path, meta)
        })
        .collect()
}

#[tokio::test]
#[ignore = "needs opencode on PATH"]
async fn live_opencode_detect_version_models_and_signed_out() {
    let before = user_files();
    let program = super::find_opencode().expect("opencode is installed");
    let raw = super::super::status::opencode_probe(program).await;
    eprintln!("raw probe: {raw:?}");
    eprintln!("signed in providers (auth.json): {:?}", signed_in_providers());
    let (status, models) = cli_agent_status(CliAgentKind::OpenCode).await;
    eprintln!("status: {status:?}");
    assert!(status.installed, "{status:?}");
    let version = status.version.clone().expect("a version");
    opencode::check_tested_version(Some(&version)).unwrap_or_else(|e| panic!("{e}"));
    // (f) Not signed in: the status says so, whatever the state of the user's global database.
    let auth = status.auth.clone().expect("an auth status (the probe must work under NexQ's isolation)");
    assert!(!auth.logged_in, "signed out expected: {auth:?}");
    assert_eq!(probe_kind(CliAgentKind::OpenCode).await, Err(AgentErrorKind::NotLoggedIn));
    // (b) the models: OpenCode lists free cloud ones, and NexQ offers none of them.
    let models = models.expect("a catalog");
    assert!(models.is_empty(), "free cloud models must not be offered: {models:?}");
    assert!(fetch_models(CliAgentKind::OpenCode).await.expect("fetch_models").is_empty());
    assert!(!free_models().await.is_empty());
    assert_eq!(before, user_files(), "the user's own OpenCode files changed");
}

/// A model NexQ does not run (OpenCode's own hosted ones, or none at all) is refused before
/// anything starts: no process, no session folder, no MCP server.
#[tokio::test]
#[ignore = "needs opencode on PATH"]
async fn live_opencode_refuses_a_hosted_or_empty_model_before_spawning_anything() {
    let sandbox = super::super::command::sandbox_dir();
    let session_folders = || -> usize {
        std::fs::read_dir(&sandbox).map(|rd| rd.flatten().filter(|e| e.file_name().to_string_lossy().starts_with("acp-")).count()).unwrap_or(0)
    };
    let before = session_folders();
    let started = std::time::Instant::now();
    for model in ["opencode/big-pickle", "opencode/gpt-5-nano", ""] {
        let err = spawner::start_opencode(config(model)).await.err().expect("refused");
        eprintln!("{model:?}: {err}");
        assert_eq!(err.kind(), AgentErrorKind::NoModel, "{model}: {err}");
    }
    assert!(started.elapsed() < Duration::from_secs(1), "refused at once, not after a start: {:?}", started.elapsed());
    assert_eq!(session_folders(), before, "no session folder was made");
}

/// `opencode debug <args>` under exactly the environment of a NexQ session.
fn debug_output(args: &[&str]) -> serde_json::Value {
    let program = super::find_opencode().expect("opencode is installed");
    let launch = spawner::opencode_launch(program.clone(), &config("opencode/big-pickle"));
    spawner::prepare_opencode_dirs(&launch.cwd).expect("dirs");
    let mut cmd = std::process::Command::new(program);
    cmd.arg("debug").args(args).current_dir(&launch.cwd);
    for key in &launch.env_remove {
        cmd.env_remove(key);
    }
    for (key, value) in &launch.env_set {
        cmd.env(key, value);
    }
    let out = cmd.output().expect("run opencode debug");
    let _ = std::fs::remove_dir_all(&launch.cwd);
    assert!(out.status.success(), "{}", String::from_utf8_lossy(&out.stderr));
    serde_json::from_slice(&out.stdout).unwrap_or_else(|e| panic!("{e}: {}", String::from_utf8_lossy(&out.stdout)))
}

/// What OpenCode itself resolves under NexQ's environment: nothing of the user's
/// global `opencode.json` (its `pencil` MCP server), every tool off. Needs no
/// model call, so it works with the free allowance spent.
#[test]
#[ignore = "needs opencode on PATH"]
fn live_opencode_resolved_config_is_locked_down() {
    let before = user_files();
    let config = debug_output(&["config"]);
    eprintln!("mcp: {} plugin: {} skills: {}", config["mcp"], config["plugin"], config["skills"]);
    assert_eq!(config["mcp"], serde_json::json!({}), "the user's MCP servers must not load");
    assert_eq!(config["plugin"], serde_json::json!([]));
    assert!(config["skills"].is_null());
    assert_eq!(config["permission"]["*"], "deny");
    let agent = debug_output(&["agent", "nexq"]);
    assert_eq!(agent["mode"], "primary");
    // Every built-in tool is off for the agent, and nothing the user's config defines is on.
    let tools = agent["tools"].as_object().expect("tools");
    assert!(tools.values().all(|v| v == false), "{tools:?}");
    for must_be_off in ["bash", "edit", "write", "webfetch", "websearch", "task", "skill"] {
        assert_eq!(tools.get(must_be_off), Some(&serde_json::json!(false)), "{must_be_off}");
    }
    assert!(!tools.keys().any(|k| k.contains("pencil")));
    // The last rule that matches anything is the deny-all one (the last match wins).
    let rules = agent["permission"].as_array().expect("permission rules");
    let last_wildcard = rules.iter().rev().find(|r| r["permission"] == "*").expect("a wildcard rule");
    assert_eq!(last_wildcard["action"], "deny");
    let after = rules.iter().skip_while(|r| !std::ptr::eq(*r, last_wildcard)).skip(1);
    for r in after {
        assert_eq!(r["permission"], "external_directory", "only its own tool-output folder may follow the deny-all rule: {r}");
        assert!(r["pattern"].as_str().unwrap_or_default().contains("tool-output"), "{r}");
    }
    assert_eq!(before, user_files(), "the user's own OpenCode files changed");
}

/// A real cloud model answering through OpenCode (pay per use). The model is
/// `NEXQ_TEST_OPENCODE_MODEL` if set (a provider OpenCode is signed in to),
/// otherwise the cheapest Google Flash model a `GEMINI_API_KEY` gives.
#[tokio::test]
#[ignore = "pay per use: needs opencode on PATH and a provider account"]
async fn paid_opencode_real_model() {
    let before = user_files();
    let catalog = fetch_models(CliAgentKind::OpenCode).await.expect("fetch_models");
    let ids: Vec<String> = catalog.into_iter().map(|m| m.value).collect();
    let model = match std::env::var("NEXQ_TEST_OPENCODE_MODEL") {
        Ok(m) => {
            assert!(ids.contains(&m), "{m} is not offered: {ids:?}");
            m
        }
        Err(_) => {
            let google: Vec<&String> = ids.iter().filter(|m| m.starts_with("google/")).collect();
            google
                .iter()
                .find(|m| m.contains("flash-lite"))
                .or(google.iter().find(|m| m.contains("flash")))
                .map(|m| m.to_string())
                .unwrap_or_else(|| panic!("no google flash model in {ids:?}"))
        }
    };
    eprintln!("model: {model}");
    let started = std::time::Instant::now();
    let session = spawner::start_opencode(config(&model)).await.expect("start");
    eprintln!("ready after {:?}", started.elapsed());
    let asked = std::time::Instant::now();
    let (result, got) = ask(&session, "Count from 1 to 30 in words, separated by commas. Output nothing else.").await;
    let result = result.expect("turn");
    let chunks = got.text_chunks();
    eprintln!("answer after {:?}, chunks: {} text: {:?}", asked.elapsed(), chunks.len(), result.text);
    assert!(!result.is_error);
    assert!(result.text.to_lowercase().contains("thirty"), "{:?}", result.text);
    // A short answer may arrive in one chunk; live_scripted.rs checks several.
    assert!(!chunks.is_empty(), "no text reached the callback");
    assert!(got.tools().is_empty(), "no tools expected: {:?}", got.tools());
    let (again, _) = ask(&session, "What was the last number? One word.").await;
    eprintln!("second: {:?}", again.as_ref().map(|r| r.text.clone()));
    assert!(again.expect("second turn").text.to_lowercase().contains("thirty"));
    session.close().await;
    assert!(!session.is_alive());
    assert_eq!(before, user_files(), "the user's own OpenCode files changed");
}
