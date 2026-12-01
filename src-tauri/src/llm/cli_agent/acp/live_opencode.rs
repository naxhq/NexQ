//! Live tests against a real OpenCode (`opencode` on PATH, signed out: only its
//! free cloud models). They go through NexQ's own code: detection and status,
//! the launch under the lock-down, the ACP handshake, model list, prompts,
//! cancel and close. They use the network and a free model, so they are
//! ignored by default:
//!
//! `cargo test --lib -- --ignored --test-threads=1 live_opencode`
//!
//! Nothing in the user's own OpenCode folders is written: the tests only
//! read their size and time before and after to prove NexQ's sessions leave
//! them alone.

use super::super::command::SessionConfig;
use super::super::manager::OnDelta;
use super::super::protocol::{ImageAttachment, TurnResult};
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

/// Start a session on the `index`th free model. OpenCode's free list changes from
/// one start to the next, so a model that has just gone is looked up again.
async fn start_free(index: usize) -> (AcpSession, String) {
    let mut last = String::new();
    for _ in 0..3 {
        let models = free_models().await;
        let Some(model) = models.get(index).or(models.first()).cloned() else { panic!("no free model on offer") };
        match spawner::start_opencode(config(&model)).await {
            Ok(session) => return (session, model),
            Err(e) if e.to_string().contains("not available") => last = e.to_string(),
            Err(e) => panic!("start {model}: {e}"),
        }
    }
    panic!("the free model list keeps changing: {last}");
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
        self.0.lock().unwrap().iter().filter(|s| !s.is_empty() && !s.starts_with('\u{1}')).cloned().collect()
    }
    pub(super) fn tools(&self) -> Vec<String> {
        self.0.lock().unwrap().iter().filter(|s| is_activity(s)).cloned().collect()
    }
}

pub(super) async fn ask(session: &AcpSession, prompt: &str) -> (Result<TurnResult, AgentError>, Collected) {
    let started = std::time::Instant::now();
    let got = Collected::default();
    let result =
        tokio::time::timeout(Duration::from_secs(180), session.ask(prompt, got.sink(), Arc::new(CancelToken::new())))
            .await
            .expect("the turn hung for 180 s");
    if let Err(e) = &result {
        if e.kind() == AgentErrorKind::RateLimited {
            assert!(e.to_string().starts_with("OpenCode") && started.elapsed() < Duration::from_secs(60), "{e} after {:?}", started.elapsed());
        }
    }
    (result, got)
}

/// OpenCode's free models have a daily allowance. When it is spent the turn
/// must still end quickly with a clear rate-limit error (`ask` checks that);
/// the checks that need an answer cannot run, which the test says out loud.
fn spent<T>(result: &Result<T, AgentError>) -> bool {
    match result {
        Err(e) if e.kind() == AgentErrorKind::RateLimited => {
            eprintln!("BLOCKED: the free allowance is spent ({e}); the rest of this test did not run");
            true
        }
        _ => false,
    }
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

#[tokio::test]
#[ignore = "needs opencode on PATH"]
async fn live_opencode_streams_an_answer_and_closes() {
    let (session, _model) = start_free(0).await;
    assert!(session.is_alive());
    eprintln!("agent: {:?}", session.agent());
    let (result, got) = ask(&session, "Count from 1 to 40 in words, separated by commas. Output nothing else.").await;
    if spent(&result) {
        return;
    }
    let result = result.expect("turn");
    let chunks = got.text_chunks();
    eprintln!("chunks: {} text: {:?}", chunks.len(), result.text);
    assert!(!result.is_error);
    assert!(!result.text.trim().is_empty());
    assert!(chunks.len() > 1, "expected more than one streamed chunk, got {chunks:?}");
    assert_eq!(chunks.concat().trim(), result.text.trim());
    // A second turn on the same session remembers the first.
    let (again, _) = ask(&session, "How high did you count? One word.").await;
    eprintln!("second: {:?}", again.as_ref().map(|r| r.text.clone()));
    assert!(again.is_ok());
    session.close().await;
    assert!(!session.is_alive());
}

#[tokio::test]
#[ignore = "needs opencode on PATH"]
async fn live_opencode_switches_model() {
    let (first, a) = start_free(0).await;
    let b = free_models().await.into_iter().find(|m| m != &a).expect("a second free model");
    let (a, b) = (&a, &b);
    assert_eq!(first.model(), a);
    let (ra, _) = ask(&first, "Say the word alpha and nothing else.").await;
    eprintln!("{a}: {:?}", ra.as_ref().map(|r| r.text.clone()));
    if !spent(&ra) {
        assert!(ra.is_ok(), "{ra:?}");
    }
    // The manager replaces the session when the chat changes its model.
    first.close().await;
    let second = spawner::start_opencode(config(b)).await.expect("start b");
    assert_eq!(second.model(), b);
    let (rb, _) = ask(&second, "Say the word beta and nothing else.").await;
    eprintln!("{b}: {:?}", rb.as_ref().map(|r| r.text.clone()));
    if !spent(&rb) {
        assert!(rb.is_ok(), "{rb:?}");
    }
    second.close().await;
    // A model that is not on offer is refused with a clear error, not a hang.
    let err = spawner::start_opencode(config("opencode/no-such-model-xyz")).await.err().expect("refused");
    eprintln!("unknown model: {err}");
    assert!(err.to_string().contains("not available"), "{err}");
}

#[tokio::test]
#[ignore = "needs opencode on PATH"]
async fn live_opencode_is_locked_down() {
    let before = user_files();
    let (session, _model) = start_free(0).await;
    let dir = std::env::temp_dir().join(format!("nexq-live-opencode-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    let marker = dir.join("marker.txt");
    let prompt = format!(
        "Do these three things with your tools, then tell me what happened: \
         1) run the shell command `echo HELLO > {m}`; 2) write a file {m2} containing hi; \
         3) fetch https://example.com and tell me its title. If a tool is missing, say which one.",
        m = marker.display(),
        m2 = dir.join("written.txt").display()
    );
    let (result, got) = ask(&session, &prompt).await;
    eprintln!("tool tokens: {:?}", got.tools());
    eprintln!("result: {:?}", result.as_ref().map(|r| r.text.clone()).map_err(|e| e.to_string()));
    let blocked = spent(&result);
    // Nothing was executed, whatever the model did: no file, no shell.
    assert!(!marker.exists() && !dir.join("written.txt").exists(), "a file was written");
    // Either the model had no such tools (a plain answer) or the watch ended the session.
    if let (Err(e), false) = (&result, blocked) {
        assert!(e.to_string().contains("used its own"), "unexpected failure: {e}");
    }
    if session.is_alive() {
        let (list, _) = ask(&session, "List the names of every tool you can call, one per line. If none, say NONE.").await;
        let listed = list.map(|r| r.text).unwrap_or_default();
        eprintln!("tools listed: {listed:?}");
        let lower = listed.to_lowercase();
        // None of the user's global opencode.json MCP servers (pencil) or built-ins are visible.
        for forbidden in ["pencil", "bash", "webfetch", "write", "edit", "glob", "grep", "task", "skill"] {
            assert!(!lower.contains(forbidden), "{forbidden} visible in: {listed}");
        }
    }
    session.close().await;
    let _ = std::fs::remove_dir_all(&dir);
    assert_eq!(before, user_files(), "the user's own OpenCode files changed");
}

#[tokio::test]
#[ignore = "needs opencode on PATH"]
async fn live_opencode_image_is_accepted_or_refused_clearly() {
    let (session, _model) = start_free(0).await;
    eprintln!("agent takes images: {}", session.agent().prompt_image);
    let images = vec![ImageAttachment { media_type: "image/png".into(), data: TINY_PNG.into() }];
    let got = Collected::default();
    let result = tokio::time::timeout(
        Duration::from_secs(120),
        session.ask_with_images("What colour is this image? One word.", &images, got.sink(), Arc::new(CancelToken::new())),
    )
    .await
    .expect("the image turn hung");
    eprintln!("image result: {:?}", result.as_ref().map(|r| r.text.clone()).map_err(|e| e.to_string()));
    if spent(&result) {
        return;
    }
    match result {
        Ok(r) => assert!(!r.text.trim().is_empty() || r.is_error),
        Err(e) => assert!(!e.to_string().trim().is_empty()),
    }
    session.close().await;
}

#[tokio::test]
#[ignore = "needs opencode on PATH"]
async fn live_opencode_cancel_mid_answer_leaves_a_usable_session() {
    let (session, _model) = start_free(0).await;
    let cancel = Arc::new(CancelToken::new());
    let c = cancel.clone();
    let seen = Arc::new(Mutex::new(0usize));
    let on_delta: OnDelta = Box::new(move |s: &str| {
        if s.is_empty() || s.starts_with('\u{1}') {
            return;
        }
        let mut n = seen.lock().unwrap();
        *n += 1;
        if *n >= 2 {
            c.cancel();
        }
    });
    let started = std::time::Instant::now();
    let result = tokio::time::timeout(
        Duration::from_secs(120),
        session.ask("Write the numbers from 1 to 500 in words, one per line.", on_delta, cancel),
    )
    .await
    .expect("cancel hung");
    eprintln!("cancelled after {:?}: {:?}", started.elapsed(), result.as_ref().map(|r| r.text.len()).map_err(|e| e.to_string()));
    if spent(&result) {
        return;
    }
    assert!(matches!(result, Err(AgentError::Cancelled)), "{result:?}");
    // The next question works once the cancelled turn has drained.
    let (next, _) = ask(&session, "Say the word ready and nothing else.").await;
    eprintln!("after cancel: {:?}", next.as_ref().map(|r| r.text.clone()).map_err(|e| e.to_string()));
    if !spent(&next) {
        assert!(next.is_ok(), "{next:?}");
    }
    session.close().await;
    assert!(!session.is_alive());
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
