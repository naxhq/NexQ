//! Installation, login and model list of every CLI agent, read without a model
//! call (nothing here uses tokens).
//!
//! - Claude: `claude --version` and `claude auth status` (see `detect.rs`).
//! - Codex: `codex --version`, `codex login status` (ChatGPT = subscription,
//!   API key = not on a subscription, else logged out), plus the email and plan
//!   from the id token's claims. Models from `codex debug models`.
//! - Antigravity: `agy --version`; logged in means `agy acp` opens a session
//!   (`initialize` + `session/new`), which also lists the models. It exposes
//!   no email or plan.
//! - OpenCode: `opencode --version`; the session probe (under NexQ's lock-down,
//!   so none of the user's config loads) lists the models, and who is signed in
//!   comes from them and from the provider names in OpenCode's `auth.json`:
//!   with only its free cloud models on offer and no key, it reads as signed
//!   out (`opencode auth login`).
//!
//! Tokens never leave the CLIs: the only account data read are an email
//! address and a plan name.

use super::acp::opencode::{catalog_models as opencode_catalog, login_from, signed_in_providers, OpenCodeLogin};
use super::acp::{antigravity_args, find_agy, find_opencode, probe_models as acp_probe_models, probe_models_with};
use super::codex::launch::run_probe;
use super::codex::{find_codex, login_status, probe_models as codex_probe_models, CodexLogin, CodexModel};
use super::detect::{
    claude_auth_status, claude_too_old, claude_version, find_claude_binary, find_current_claude, find_npm_claude,
    format_version, is_too_old, parse_claude_version, ClaudeAuthStatus, ClaudeBinaryError, ClaudeLogin, API_BILLED_NOTE,
    MIN_CLAUDE_VERSION,
};
use super::models::{probe_models as claude_probe_models, ClaudeModelInfo};
use super::protocol::AgentErrorKind;
use super::session::AgentError;
use super::CliAgentKind;
use crate::user_error::UserError;
use serde::{Deserialize, Serialize};
use std::path::PathBuf;

/// Installation and login state of one CLI agent. For Claude the fields are
/// those of the old `ClaudeCliStatus`, with `kind` added.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct CliAgentStatus {
    pub kind: CliAgentKind,
    pub installed: bool,
    pub binary_path: Option<String>,
    /// `None` when not installed or the `--version` probe failed.
    pub version: Option<String>,
    /// `None` when not installed or the login probe failed. `login` says how
    /// the account is billed; `auth_method`, `subscription_type` (the plan) and
    /// `email` are filled where the CLI tells.
    pub auth: Option<ClaudeAuthStatus>,
    /// Claude only: not installed, but an npm install (`claude.cmd`) was found:
    /// NexQ needs the native installer's `claude.exe`.
    pub npm_only: bool,
    /// Claude: `Some("2.1.259")` (the oldest Claude Code NexQ can launch) when it
    /// is installed, its version is known and older than that. OpenCode:
    /// `Some("1.19.x")`, the release line NexQ is tested with, when another one is
    /// installed. `None` otherwise, and always for Codex and Antigravity.
    pub required_version: Option<String>,
    /// OpenCode: `Some("1.19.x")`, the release line NexQ is tested with, always (also when
    /// nothing is installed or the installed one fits), so the screens that say what to
    /// install read it from here and the pin lives in one place. `None` for the others.
    #[serde(default)]
    pub tested_release: Option<String>,
}

impl CliAgentStatus {
    fn not_installed(kind: CliAgentKind, npm_only: bool) -> Self {
        Self {
            kind,
            installed: false,
            binary_path: None,
            version: None,
            auth: None,
            npm_only,
            required_version: None,
            tested_release: tested_release_for(kind),
        }
    }
}

/// The release line NexQ is tested with, for the agents that have one (OpenCode).
pub fn tested_release_for(kind: CliAgentKind) -> Option<String> {
    (kind == CliAgentKind::OpenCode).then(super::acp::opencode::tested_line)
}

/// The minimum Claude Code version as the status reports it, when `version`
/// (the `--version` output) names an older one. Unknown or unreadable
/// versions, and the other CLIs, report nothing.
pub fn required_version_for(kind: CliAgentKind, version: Option<&str>) -> Option<String> {
    // OpenCode: the release line its lock-down is written for (`1.19.x`).
    if kind == CliAgentKind::OpenCode {
        return super::acp::opencode::required_release(version);
    }
    if kind != CliAgentKind::Claude {
        return None;
    }
    let found = parse_claude_version(version?)?;
    is_too_old(found).then(|| format_version(MIN_CLAUDE_VERSION))
}

/// Shown where an API-key Codex login would otherwise read as connected.
pub const CODEX_API_KEY_NOTE: &str =
    "This Codex login uses an API key, not your ChatGPT subscription. Run `codex login` and choose Sign in with ChatGPT.";

/// `agy.exe`, `codex` (and the args that go before `app-server`/`--version`):
/// a program NexQ can spawn.
pub fn find_binary(kind: CliAgentKind) -> Option<(PathBuf, Vec<String>)> {
    match kind {
        CliAgentKind::Claude => find_claude_binary().map(|p| (p, Vec::new())),
        CliAgentKind::Antigravity => find_agy().map(|p| (p, Vec::new())),
        CliAgentKind::Codex => find_codex(),
        CliAgentKind::OpenCode => find_opencode().map(|p| (p, Vec::new())),
    }
}

/// The version number in `--version` output: the last whitespace-separated word
/// that starts with a digit, after a leading `v` (`codex-cli 0.171.0` -> `0.171.0`,
/// `1.5.14`, `v1.20.0` -> `1.20.0`).
pub fn parse_version(output: &str) -> Option<String> {
    output
        .lines()
        .map(str::trim)
        .find(|l| !l.is_empty())?
        .split_whitespace()
        .rev()
        .map(|w| w.trim_start_matches(['v', 'V']))
        .find(|w| w.chars().next().is_some_and(|c| c.is_ascii_digit()))
        .map(str::to_string)
}

/// A Codex login as the account block of the status.
pub fn codex_auth(login: &CodexLogin) -> Option<ClaudeAuthStatus> {
    Some(match login {
        CodexLogin::ChatGpt { email, plan } => ClaudeAuthStatus {
            logged_in: true,
            auth_method: "chatgpt".into(),
            subscription_type: Some(plan.clone().unwrap_or_else(|| "ChatGPT".into())),
            email: email.clone(),
            login: ClaudeLogin::Subscription,
        },
        // Codex sessions refuse an API-key login (a ChatGPT login is required),
        // so it reads as not usable: the UI offers the login terminal and
        // Check again. `auth_method` stays "api_key" so the UI can say why.
        CodexLogin::ApiKey => ClaudeAuthStatus {
            logged_in: false,
            auth_method: "api_key".into(),
            subscription_type: None,
            email: None,
            login: ClaudeLogin::LoggedOut,
        },
        CodexLogin::LoggedOut => ClaudeAuthStatus {
            logged_in: false,
            auth_method: String::new(),
            subscription_type: None,
            email: None,
            login: ClaudeLogin::LoggedOut,
        },
        CodexLogin::Unavailable(_) => return None,
    })
}

/// What Antigravity's session probe says about the login: a session opened
/// means signed in; a login error means signed out; anything else (a timeout,
/// a crash) says nothing (`None`).
pub fn antigravity_auth<T>(probe: &Result<T, AgentError>) -> Option<ClaudeAuthStatus> {
    match probe {
        Ok(_) => Some(ClaudeAuthStatus {
            logged_in: true,
            auth_method: "google".into(),
            subscription_type: None,
            email: None,
            login: ClaudeLogin::Subscription,
        }),
        Err(e) if e.kind() == AgentErrorKind::NotLoggedIn => Some(ClaudeAuthStatus {
            logged_in: false,
            auth_method: String::new(),
            subscription_type: None,
            email: None,
            login: ClaudeLogin::LoggedOut,
        }),
        Err(_) => None,
    }
}

/// What OpenCode's session probe says about who is signed in: a model of a
/// provider other than its own free one, or a credential in `auth.json`, means
/// signed in; only free cloud models and no credential means signed out; any
/// other error says nothing (`None`).
pub fn opencode_auth(probe: &Result<Vec<(String, String)>, AgentError>, signed_in: &[String]) -> Option<ClaudeAuthStatus> {
    let login = match probe {
        Ok(models) => login_from(models, signed_in),
        Err(e) if e.kind() == AgentErrorKind::NotLoggedIn => OpenCodeLogin::SignedOut,
        Err(_) => return None,
    };
    Some(match login {
        OpenCodeLogin::SignedIn => ClaudeAuthStatus {
            logged_in: true,
            auth_method: "opencode".into(),
            subscription_type: None,
            email: None,
            login: ClaudeLogin::Subscription,
        },
        OpenCodeLogin::SignedOut => ClaudeAuthStatus {
            logged_in: false,
            auth_method: String::new(),
            subscription_type: None,
            email: None,
            login: ClaudeLogin::LoggedOut,
        },
    })
}

/// Run `probe` only for an OpenCode release line NexQ's lock-down is written
/// for (`version` is the `--version` output): another line is refused with the
/// same message a session gets, and nothing is launched.
async fn probe_if_tested<F, Fut>(version: Option<&str>, probe: F) -> Result<Vec<(String, String)>, AgentError>
where
    F: FnOnce() -> Fut,
    Fut: std::future::Future<Output = Result<Vec<(String, String)>, AgentError>>,
{
    super::acp::opencode::check_tested_version(version).map_err(|m| AgentError::Cli(AgentErrorKind::Outdated, m))?;
    probe().await
}

/// Open an OpenCode session under NexQ's lock-down just to list the models it
/// offers (nothing is sent to a model). Like a session, it needs the release
/// line NexQ is tested with: `version` is the `--version` output, read once by
/// the caller.
pub(super) async fn opencode_probe_for(program: PathBuf, version: Option<&str>) -> Result<Vec<(String, String)>, AgentError> {
    probe_if_tested(version, || async move {
        let launch = super::spawner::opencode_probe_launch(program);
        let cwd = launch.cwd.clone();
        tokio::task::spawn_blocking(move || super::spawner::prepare_opencode_dirs(&cwd))
            .await
            .map_err(|e| AgentError::Spawn(format!("spawn task failed: {e}")))?
            .map_err(|e| AgentError::Spawn(format!("cannot create the session folder: {e}")))?;
        probe_models_with(launch).await
    })
    .await
}

/// [`opencode_probe_for`], reading `--version` itself (the live tests).
#[cfg(test)]
pub(super) async fn opencode_probe(program: PathBuf) -> Result<Vec<(String, String)>, AgentError> {
    let version = version_of(&program, &[]).await;
    opencode_probe_for(program, version.as_deref()).await
}

/// Which OpenCode models read images, from `opencode models --verbose` (nothing is sent to a
/// model). Run in the probe's own environment, so it sees the same providers and none of the
/// user's config, and keeps its sessions in memory. Best effort: when it cannot be run or read
/// the answer is empty and every model "does not say".
pub(super) async fn opencode_image_support(program: &std::path::Path) -> std::collections::HashMap<String, bool> {
    let launch = super::spawner::opencode_probe_launch(program.to_path_buf());
    let mut cmd = tokio::process::Command::new(program);
    cmd.args(["models", "--verbose"]).kill_on_drop(true).current_dir(std::env::temp_dir());
    cmd.stdin(std::process::Stdio::null()).stderr(std::process::Stdio::null());
    // The provider keys stay (OpenCode takes the user's own that way); only its config switches go.
    for key in &launch.env_remove {
        cmd.env_remove(key);
    }
    for (key, value) in &launch.env_set {
        cmd.env(key, value);
    }
    #[cfg(windows)]
    cmd.creation_flags(0x0800_0000);
    let out = match tokio::time::timeout(super::codex::launch::PROBE_TIMEOUT, cmd.output()).await {
        Ok(Ok(out)) if out.status.success() => out,
        _ => return Default::default(),
    };
    super::acp::opencode::parse_image_support(&String::from_utf8_lossy(&out.stdout))
}

/// `--version` of a binary.
pub(super) async fn version_of(program: &std::path::Path, prefix_args: &[String]) -> Option<String> {
    let (ok, stdout, _) = run_probe(program, prefix_args, &["--version"]).await?;
    ok.then(|| parse_version(&stdout)).flatten()
}

/// How long a healthy probed status is reused before the CLI is asked again.
pub const STATUS_REUSE: std::time::Duration = std::time::Duration::from_secs(60);
/// How long a not-installed, logged-out or failed status is reused: the user is
/// probably fixing it right now.
pub const STATUS_REUSE_FAILED: std::time::Duration = std::time::Duration::from_secs(10);

static STATUS_GENERATION: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);

/// Drop every remembered status (login opened, path or settings changed, a
/// fresh check asked for): the next call asks the CLI. A probe that was already
/// running does not put its older answer back.
pub fn forget_statuses() {
    STATUS_GENERATION.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
    for kind in CliAgentKind::ALL {
        if let Ok(mut g) = status_slot(kind).1.lock() {
            *g = None;
        }
    }
}

fn reuse_for(status: &CliAgentStatus) -> std::time::Duration {
    let healthy = status.installed && status.version.is_some() && status.auth.as_ref().is_some_and(|a| a.logged_in);
    if healthy { STATUS_REUSE } else { STATUS_REUSE_FAILED }
}

type Probed = (CliAgentStatus, Option<Vec<ClaudeModelInfo>>);

// A one-off shape; a named alias would not make it clearer.
#[allow(clippy::type_complexity)]
fn status_slot(kind: CliAgentKind) -> &'static (tokio::sync::Mutex<()>, std::sync::Mutex<Option<(std::time::Instant, Probed)>>) {
    use std::sync::OnceLock;
    // A one-off shape; a named alias would not make it clearer.
    #[allow(clippy::type_complexity)]
    static SLOTS: OnceLock<Vec<(tokio::sync::Mutex<()>, std::sync::Mutex<Option<(std::time::Instant, Probed)>>)>> = OnceLock::new();
    let slots = SLOTS
        .get_or_init(|| (0..CliAgentKind::ALL.len()).map(|_| (tokio::sync::Mutex::new(()), std::sync::Mutex::new(None))).collect());
    &slots[match kind {
        CliAgentKind::Claude => 0,
        CliAgentKind::Codex => 1,
        CliAgentKind::Antigravity => 2,
        CliAgentKind::OpenCode => 3,
    }]
}

/// `cli_agent_status`, but a result younger than [`STATUS_REUSE`] is reused
/// (unless `force`), and callers that arrive while a probe runs wait for it
/// instead of starting their own: opening a picker never starts a process per
/// provider per call.
pub async fn cli_agent_status_cached(kind: CliAgentKind, force: bool) -> Probed {
    let (gate, last) = status_slot(kind);
    let fresh = |last: &std::sync::Mutex<Option<(std::time::Instant, Probed)>>| {
        last.lock().ok().and_then(|g| g.as_ref().filter(|(at, p)| at.elapsed() < reuse_for(&p.0)).map(|(_, p)| p.clone()))
    };
    if !force {
        if let Some(p) = fresh(last) {
            return p;
        }
    }
    let _turn = gate.lock().await;
    // a probe that finished while this call waited counts, unless a fresh check was asked for
    if !force {
        if let Some(p) = fresh(last) {
            return p;
        }
    }
    let generation = STATUS_GENERATION.load(std::sync::atomic::Ordering::SeqCst);
    let probed = cli_agent_status(kind).await;
    if generation == STATUS_GENERATION.load(std::sync::atomic::Ordering::SeqCst) {
        if let Ok(mut g) = last.lock() {
            *g = Some((std::time::Instant::now(), probed.clone()));
        }
    }
    probed
}

/// Detect the binary, its version and the login (no model call). The probes
/// run independently, so one failing keeps the other's answer. For Antigravity
/// the login probe also lists the models, which are returned for the caller's
/// catalog.
pub async fn cli_agent_status(kind: CliAgentKind) -> (CliAgentStatus, Option<Vec<ClaudeModelInfo>>) {
    let found = tokio::task::spawn_blocking(move || find_binary(kind)).await.ok().flatten();
    let Some((program, prefix_args)) = found else {
        let npm_only = kind == CliAgentKind::Claude
            && tokio::task::spawn_blocking(find_npm_claude).await.ok().flatten().is_some();
        return (CliAgentStatus::not_installed(kind, npm_only), None);
    };
    let binary_path = Some(program.to_string_lossy().into_owned());
    let (version, auth, models) = match kind {
        CliAgentKind::Claude => {
            let (version, auth) = tokio::join!(claude_version(&program), claude_auth_status(&program));
            (
                version.map_err(|e| log::warn!("Claude CLI version probe failed: {e}")).ok(),
                auth.map_err(|e| log::warn!("Claude CLI auth probe failed: {e}")).ok(),
                None,
            )
        }
        CliAgentKind::Codex => {
            let (version, login) = tokio::join!(version_of(&program, &prefix_args), login_status(&program, &prefix_args));
            if let CodexLogin::Unavailable(why) = &login {
                log::warn!("Codex login probe failed: {why}");
            }
            (version, codex_auth(&login), None)
        }
        CliAgentKind::Antigravity => {
            let (version, probe) =
                tokio::join!(version_of(&program, &prefix_args), acp_probe_models(program.clone(), antigravity_args()));
            let auth = antigravity_auth(&probe);
            if auth.is_none() {
                if let Err(e) = &probe {
                    log::warn!("Antigravity login probe failed: {e}");
                }
            }
            (version, auth, probe.ok().map(|m| acp_models(&m)))
        }
        CliAgentKind::OpenCode => {
            let signed_in = tokio::task::spawn_blocking(signed_in_providers).await.unwrap_or_default();
            // `--version` once: the release gate and the status read the same answer.
            let version = version_of(&program, &prefix_args).await;
            let probe = opencode_probe_for(program.clone(), version.as_deref()).await;
            let auth = opencode_auth(&probe, &signed_in);
            if auth.is_none() {
                if let Err(e) = &probe {
                    log::warn!("OpenCode login probe failed: {e}");
                }
            }
            // Which models read images: asked only once the probe worked (so the version is a tested one).
            let images = match &probe {
                Ok(models) if models.iter().any(|(id, _)| !super::acp::opencode::is_opencode_hosted(id)) => opencode_image_support(&program).await,
                _ => Default::default(),
            };
            (version, auth, probe.ok().map(|m| opencode_catalog(&m, &signed_in, &images)))
        }
    };
    let required_version = required_version_for(kind, version.as_deref());
    let tested_release = tested_release_for(kind);
    (CliAgentStatus { kind, installed: true, binary_path, version, auth, npm_only: false, required_version, tested_release }, models)
}

/// `agy`'s `(id, name)` models as catalog entries: one entry per model id, no
/// effort (it is part of the id).
pub fn acp_models(models: &[(String, String)]) -> Vec<ClaudeModelInfo> {
    models
        .iter()
        .map(|(id, name)| ClaudeModelInfo {
            value: id.clone(),
            resolved_model: id.clone(),
            display_name: name.clone(),
            description: String::new(),
            supports_effort: false,
            effort_levels: Vec::new(),
            default_effort: None,
            takes_images: None,
        })
        .collect()
}

/// Codex's models as catalog entries: its own effort levels per model.
pub fn codex_models(models: &[CodexModel]) -> Vec<ClaudeModelInfo> {
    models
        .iter()
        .map(|m| ClaudeModelInfo {
            value: m.slug.clone(),
            resolved_model: m.slug.clone(),
            display_name: m.display_name.clone(),
            description: String::new(),
            supports_effort: !m.efforts.is_empty(),
            effort_levels: m.efforts.clone(),
            default_effort: Some(m.default_effort.clone()).filter(|e| !e.is_empty()),
            takes_images: None,
        })
        .collect()
}

/// The models the CLI offers (no model call). Antigravity needs a signed-in
/// agent (the list comes with the session).
pub async fn fetch_models(kind: CliAgentKind) -> Result<Vec<ClaudeModelInfo>, UserError> {
    let agent = kind.short_name();
    let not_installed = || UserError::new("cliAgent.notInstalled").with("agent", agent);
    let failed = |reason: String| UserError::because("cliAgent.modelListFailed", reason).with("agent", agent);
    // A Claude that is too old is not launched, not even for the list.
    if kind == CliAgentKind::Claude {
        match tokio::task::spawn_blocking(find_current_claude).await {
            Ok(Err(ClaudeBinaryError::TooOld(message))) => return Err(super::detect::outdated_error(&message)),
            Ok(Ok(program)) => return claude_probe_models(&program).await.map_err(failed),
            _ => return Err(not_installed()),
        }
    }
    let (program, prefix_args) = tokio::task::spawn_blocking(move || find_binary(kind))
        .await
        .ok()
        .flatten()
        .ok_or_else(not_installed)?;
    match kind {
        CliAgentKind::Claude => unreachable!("handled above"),
        CliAgentKind::Codex => codex_probe_models(&program, &prefix_args).await.map(|m| codex_models(&m)).map_err(failed),
        CliAgentKind::Antigravity => acp_probe_models(program, antigravity_args())
            .await
            .map(|m| acp_models(&m))
            .map_err(|e| failed(e.to_string())),
        // The models come with the status call (one probe per check, not one per question).
        CliAgentKind::OpenCode => {
            let (status, models) = cli_agent_status_cached(kind, false).await;
            if let Some(line) = status.required_version {
                return Err(UserError::new("cliAgent.notTested")
                    .with("agent", agent)
                    .with("release", line)
                    .with("command", super::acp::opencode::install_command()));
            }
            models.ok_or_else(|| UserError::new("cliAgent.noModelList"))
        }
    }
}

/// [`probe_kind`], and for OpenCode also "has every tier a model picked for it":
/// without one its sessions are refused, so it is not available yet.
pub async fn probe_kind_for(kind: CliAgentKind, settings: &super::settings::CliSettings) -> Result<(), AgentErrorKind> {
    // The configured models are looked at first: no probe (no process) for what cannot run anyway.
    if kind == CliAgentKind::OpenCode && super::settings::opencode_model_missing(&settings.config(kind), &settings.catalog(kind)) {
        return Err(AgentErrorKind::NoModel);
    }
    probe_kind(kind).await
}

/// No-cost check that the CLI is installed and logged in to a subscription
/// (Claude: or, flagged in the UI, an API account). The health probe's check.
pub async fn probe_kind(kind: CliAgentKind) -> Result<(), AgentErrorKind> {
    let (program, prefix_args) = tokio::task::spawn_blocking(move || find_binary(kind))
        .await
        .ok()
        .flatten()
        .ok_or(AgentErrorKind::NotInstalled)?;
    match kind {
        CliAgentKind::Claude => {
            // Too old to launch: unavailable, so requests don't try it and the
            // probe keeps checking until it is updated.
            let probed = program.clone();
            if tokio::task::spawn_blocking(move || claude_too_old(&probed)).await.ok().flatten().is_some() {
                return Err(AgentErrorKind::Outdated);
            }
            let auth = claude_auth_status(&program).await.map_err(|_| AgentErrorKind::Other)?;
            match auth.login {
                ClaudeLogin::Subscription => Ok(()),
                ClaudeLogin::LoggedOut => Err(AgentErrorKind::NotLoggedIn),
                // Not blocked (the user may want it); Settings and the footer
                // chip flag it, so it never passes for the subscription.
                ClaudeLogin::ApiBilled => {
                    log::warn!("{API_BILLED_NOTE}");
                    Ok(())
                }
            }
        }
        CliAgentKind::Codex => match login_status(&program, &prefix_args).await {
            CodexLogin::ChatGpt { .. } => Ok(()),
            // Sessions refuse an API-key login, so it is not "available".
            CodexLogin::ApiKey => {
                log::warn!("{CODEX_API_KEY_NOTE}");
                Err(AgentErrorKind::NotLoggedIn)
            }
            CodexLogin::LoggedOut => Err(AgentErrorKind::NotLoggedIn),
            CodexLogin::Unavailable(_) => Err(AgentErrorKind::Other),
        },
        CliAgentKind::Antigravity => match acp_probe_models(program, antigravity_args()).await {
            Ok(_) => Ok(()),
            Err(e) => Err(match e.kind() {
                AgentErrorKind::NotLoggedIn => AgentErrorKind::NotLoggedIn,
                AgentErrorKind::NotInstalled => AgentErrorKind::NotInstalled,
                _ => AgentErrorKind::Other,
            }),
        },
        // Signed in when a provider of the user is connected, on the release NexQ is
        // tested with. Read from the status call (one probe per check).
        CliAgentKind::OpenCode => {
            let (status, _) = cli_agent_status_cached(kind, false).await;
            if status.required_version.is_some() {
                return Err(AgentErrorKind::Outdated);
            }
            match status.auth {
                Some(auth) if auth.logged_in => Ok(()),
                Some(_) => Err(AgentErrorKind::NotLoggedIn),
                None => Err(AgentErrorKind::Other),
            }
        }
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn failed_statuses_are_remembered_for_less_time_and_forgetting_clears_them() {
        let bad = CliAgentStatus::not_installed(CliAgentKind::Codex, false);
        assert_eq!(reuse_for(&bad), STATUS_REUSE_FAILED);
        assert!(STATUS_REUSE_FAILED <= std::time::Duration::from_secs(10));
        let mut good = CliAgentStatus::not_installed(CliAgentKind::Codex, false);
        good.installed = true;
        good.version = Some("1.0.0".into());
        good.auth = Some(ClaudeAuthStatus { logged_in: true, auth_method: "x".into(), subscription_type: None, email: None, login: Default::default() });
        assert_eq!(reuse_for(&good), STATUS_REUSE);
        good.auth.as_mut().unwrap().logged_in = false;
        assert_eq!(reuse_for(&good), STATUS_REUSE_FAILED);
        *status_slot(CliAgentKind::Codex).1.lock().unwrap() = Some((std::time::Instant::now(), (bad, None)));
        forget_statuses();
        assert!(status_slot(CliAgentKind::Codex).1.lock().unwrap().is_none());
    }

    use super::*;

    #[test]
    fn versions_are_read_from_the_first_line() {
        assert_eq!(parse_version("codex-cli 0.171.0\n").as_deref(), Some("0.171.0"));
        assert_eq!(parse_version("1.5.14\r\n").as_deref(), Some("1.5.14"));
        assert_eq!(parse_version("\n  \nclaude 2.1.0 (Claude Code)\n").as_deref(), Some("2.1.0"));
        assert_eq!(parse_version("v1.20.0\n").as_deref(), Some("1.20.0"));
        assert_eq!(parse_version("opencode v1.19.6").as_deref(), Some("1.19.6"));
        // ... so a v-prefixed newer release is still reported as needing the tested line.
        let shown = parse_version("v1.20.0");
        assert_eq!(required_version_for(CliAgentKind::OpenCode, shown.as_deref()).as_deref(), Some("1.19.x"));
        assert_eq!(parse_version("no number here"), None);
        assert_eq!(parse_version(""), None);
    }

    #[test]
    fn only_a_known_older_claude_reports_a_required_version() {
        let claude = CliAgentKind::Claude;
        assert_eq!(required_version_for(claude, Some("2.1.206 (Claude Code)")).as_deref(), Some("2.1.259"));
        assert_eq!(required_version_for(claude, Some("2.1.99 (Claude Code)")).as_deref(), Some("2.1.259"));
        assert_eq!(required_version_for(claude, Some("2.1.259 (Claude Code)")), None);
        assert_eq!(required_version_for(claude, Some("2.1.330 (Claude Code)")), None);
        assert_eq!(required_version_for(claude, Some("3.0.0")), None);
        // Unknown or unreadable: nothing is claimed.
        assert_eq!(required_version_for(claude, None), None);
        assert_eq!(required_version_for(claude, Some("garbage")), None);
        // Never for the other CLIs, whatever their version looks like.
        assert_eq!(required_version_for(CliAgentKind::Codex, Some("0.1.0")), None);
        assert_eq!(required_version_for(CliAgentKind::Antigravity, Some("1.5.14")), None);
    }

    #[test]
    fn a_chatgpt_login_is_the_subscription() {
        let a = codex_auth(&CodexLogin::ChatGpt { email: Some("a@b.test".into()), plan: Some("plus".into()) }).unwrap();
        assert_eq!(a.login, ClaudeLogin::Subscription);
        assert!(a.logged_in);
        assert_eq!((a.email.as_deref(), a.subscription_type.as_deref(), a.auth_method.as_str()), (Some("a@b.test"), Some("plus"), "chatgpt"));
        // No claims readable: still the subscription.
        let bare = codex_auth(&CodexLogin::ChatGpt { email: None, plan: None }).unwrap();
        assert_eq!((bare.login, bare.subscription_type.as_deref()), (ClaudeLogin::Subscription, Some("ChatGPT")));
    }

    #[test]
    fn an_api_key_login_is_not_the_subscription() {
        let a = codex_auth(&CodexLogin::ApiKey).unwrap();
        // Sessions refuse it, so it is not usable: not "logged in", not api-billed.
        assert_eq!(a.login, ClaudeLogin::LoggedOut);
        assert!(!a.logged_in);
        assert_eq!(a.auth_method, "api_key");
        assert_eq!(a.email, None);
        let out = codex_auth(&CodexLogin::LoggedOut).unwrap();
        assert_eq!((out.logged_in, out.login), (false, ClaudeLogin::LoggedOut));
        assert!(codex_auth(&CodexLogin::Unavailable("x".into())).is_none());
    }

    #[test]
    fn antigravity_is_signed_in_when_a_session_opens() {
        let ok: Result<Vec<()>, AgentError> = Ok(vec![]);
        assert_eq!(antigravity_auth(&ok).unwrap().login, ClaudeLogin::Subscription);
        let out: Result<Vec<()>, AgentError> =
            Err(AgentError::Cli(AgentErrorKind::NotLoggedIn, "API key is missing".into()));
        let out = antigravity_auth(&out).unwrap();
        assert_eq!((out.logged_in, out.login), (false, ClaudeLogin::LoggedOut));
        // A timeout says nothing about the login.
        let slow: Result<Vec<()>, AgentError> = Err(AgentError::Timeout);
        assert!(antigravity_auth(&slow).is_none());
    }

    #[test]
    fn only_opencode_names_the_release_line_it_is_tested_with() {
        assert_eq!(tested_release_for(CliAgentKind::OpenCode).as_deref(), Some("1.19.x"));
        assert_eq!(tested_release_for(CliAgentKind::Claude), None);
        // Also when it is not installed: the screens that say what to install read it from here.
        assert_eq!(CliAgentStatus::not_installed(CliAgentKind::OpenCode, false).tested_release.as_deref(), Some("1.19.x"));
        assert_eq!(CliAgentStatus::not_installed(CliAgentKind::Codex, false).tested_release, None);
    }

    #[test]
    fn a_newer_opencode_is_reported_as_needing_the_tested_release_line() {
        assert_eq!(required_version_for(CliAgentKind::OpenCode, Some("1.20.1")).as_deref(), Some("1.19.x"));
        assert_eq!(required_version_for(CliAgentKind::OpenCode, Some("1.19.6")), None);
        assert_eq!(required_version_for(CliAgentKind::OpenCode, None), None);
        // Only OpenCode has such a line; Codex and Antigravity report nothing.
        assert_eq!(required_version_for(CliAgentKind::Codex, Some("9.9.9")), None);
    }

    #[tokio::test]
    async fn the_opencode_probe_only_launches_for_the_tested_release_line() {
        use std::sync::atomic::{AtomicUsize, Ordering};
        let launches = AtomicUsize::new(0);
        let probe = || async {
            launches.fetch_add(1, Ordering::SeqCst);
            Ok(vec![("opencode/big-pickle".to_string(), "Big Pickle".to_string())])
        };
        for newer in ["1.20.1", "1.18.9", "2.0.0"] {
            let err = probe_if_tested(Some(newer), probe).await.unwrap_err();
            assert!(err.to_string().contains("hasn't been tested") && err.to_string().contains("1.19.x"), "{newer}: {err}");
            assert_eq!(err.kind(), AgentErrorKind::Outdated, "an untested version is neither a login nor an install problem");
        }
        assert_eq!(launches.load(Ordering::SeqCst), 0, "nothing was launched");
        // The tested line, and a version that can't be read (the handshake then decides), do launch.
        assert!(probe_if_tested(Some("1.19.6"), probe).await.is_ok());
        assert!(probe_if_tested(None, probe).await.is_ok());
        assert_eq!(launches.load(Ordering::SeqCst), 2);
    }

    #[test]
    fn opencode_is_signed_in_with_a_provider_and_signed_out_with_only_free_models() {
        let ok = |ids: &[&str]| -> Result<Vec<(String, String)>, AgentError> {
            Ok(ids.iter().map(|i| (i.to_string(), i.to_string())).collect())
        };
        let free = ok(&["opencode/big-pickle"]);
        let out = opencode_auth(&free, &[]).unwrap();
        assert_eq!((out.logged_in, out.login), (false, ClaudeLogin::LoggedOut));
        // A key in auth.json, or a model of another provider (a key in the environment).
        assert!(opencode_auth(&free, &["anthropic".into()]).unwrap().logged_in);
        let env_key = opencode_auth(&ok(&["opencode/big-pickle", "openai/gpt-x"]), &[]).unwrap();
        assert!(env_key.logged_in && env_key.login == ClaudeLogin::Subscription);
        // An auth error reads as signed out; a timeout or a crash says nothing.
        let no_login: Result<Vec<(String, String)>, AgentError> = Err(AgentError::Cli(AgentErrorKind::NotLoggedIn, "x".into()));
        assert!(!opencode_auth(&no_login, &[]).unwrap().logged_in);
        let slow: Result<Vec<(String, String)>, AgentError> = Err(AgentError::Timeout);
        assert!(opencode_auth(&slow, &[]).is_none());
        // Never a plan or an email: nothing is read of the account.
        assert!(env_key.email.is_none() && env_key.subscription_type.is_none());
    }

    #[test]
    fn model_lists_share_one_shape() {
        let agy = acp_models(&[("gemini-4-neon-high".into(), "Gemini 4 Neon (High)".into())]);
        assert_eq!(agy[0].value, "gemini-4-neon-high");
        assert_eq!(agy[0].display_name, "Gemini 4 Neon (High)");
        assert!(!agy[0].supports_effort && agy[0].effort_levels.is_empty());
        let codex = codex_models(&[CodexModel {
            slug: "gpt-6.2-sol".into(),
            display_name: "GPT-6.2-Sol".into(),
            efforts: vec!["low".into(), "ultra".into()],
            default_effort: "low".into(),
        }]);
        assert_eq!(codex[0].value, "gpt-6.2-sol");
        assert!(codex[0].supports_effort);
        assert_eq!(codex[0].effort_levels, ["low", "ultra"]);
        assert_eq!(codex[0].default_effort.as_deref(), Some("low"));
        // A model that reports no default has none.
        let no_default = codex_models(&[CodexModel {
            slug: "m".into(),
            display_name: "m".into(),
            efforts: vec![],
            default_effort: String::new(),
        }]);
        assert_eq!(no_default[0].default_effort, None);
        assert!(!no_default[0].supports_effort);
    }

    #[test]
    fn the_status_serializes_with_its_kind_as_the_provider_id() {
        let s = CliAgentStatus::not_installed(CliAgentKind::Codex, false);
        let v = serde_json::to_value(&s).unwrap();
        assert_eq!(v["kind"], "codex_cli");
        assert_eq!(v["installed"], false);
        assert!(v["binary_path"].is_null() && v["auth"].is_null());
        let back: CliAgentStatus = serde_json::from_value(v).unwrap();
        assert_eq!(back, s);
    }
}
