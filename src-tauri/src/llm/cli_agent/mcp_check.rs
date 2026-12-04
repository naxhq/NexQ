//! Checking one MCP server and reading its tools, with no model call.
//!
//! With Claude installed, the server is started the way a with-sources session
//! would and the tools are what the CLI reports: the session is primed with an
//! empty `shouldQuery:false` message, which makes the CLI print `system/init`
//! after it connected its MCP servers. That init lists every tool
//! (`mcp__<key>__<tool>`) and each server's status.
//!
//! Without Claude (a PC with only Antigravity or Codex), NexQ connects to the
//! server itself with a minimal MCP client (`mcp_handshake`: `initialize`, then
//! `tools/list`), so the server still gets its tool list and can be used. A
//! failed Check of either kind then starts the server alone to find the cause.

use super::command::SessionConfig;
use super::CliAgentKind;
use super::detect::find_current_claude;
use super::mcp_diagnose::diagnose_start;
use super::mcp_handshake;
use super::session::{AgentError, ClaudeSession, InitInfo, SessionTimeouts};
use crate::sources::config::McpServer;
use crate::sources::launch::single_server_launch;
use crate::user_error::UserError;
use std::time::Duration;

/// `MCP_TIMEOUT` of a Check, in ms. A first `npx` or `uvx` run downloads the
/// server, which takes longer than the 20 s a meeting session allows.
pub const CHECK_MCP_TIMEOUT_MS: u32 = 60_000;
/// How long the Check session may take to come up: `system/init` waits for a
/// hung server up to [`CHECK_MCP_TIMEOUT_MS`] (measured: plus about 0.3 s).
pub const CHECK_INIT_TIMEOUT: Duration = Duration::from_secs(75);

/// System prompt of the check session. It is never answered: no model call.
const CHECK_SYSTEM_PROMPT: &str = "NexQ is checking an MCP server. No answer is needed.";

/// Why a Check did not give a tool list: the reason, and what starting the server alone found.
#[derive(Debug, Clone, PartialEq)]
pub struct CheckFailure {
    pub error: UserError,
    pub cause: Option<UserError>,
}

impl CheckFailure {
    /// The English text: the reason, then the cause.
    pub fn message(&self) -> String {
        match &self.cause {
            Some(cause) => format!("{} {}", self.error.message, cause.message),
            None => self.error.message.clone(),
        }
    }
}

impl From<UserError> for CheckFailure {
    fn from(error: UserError) -> Self {
        Self { error, cause: None }
    }
}

impl std::fmt::Display for CheckFailure {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.message())
    }
}

/// The full names (`mcp__<key>__<tool>`) of server `key`'s tools in `info`, or
/// why the server is not usable: it did not connect (`failed`, `needs-auth`),
/// is still connecting, or is not in the list at all.
pub fn tools_of_server(info: &InitInfo, key: &str) -> Result<Vec<String>, UserError> {
    let status = info.mcp_servers.iter().find(|s| s.name == key).map(|s| s.status.as_str());
    match status {
        Some("connected") => {
            let prefix = format!("mcp__{key}__");
            Ok(info.tools.iter().filter(|t| t.starts_with(&prefix)).cloned().collect())
        }
        Some("failed") => Err(UserError::new("mcpCheck.failedToStart")),
        Some("needs-auth") => Err(UserError::new("mcpCheck.needsAuth")),
        Some("pending") => Err(UserError::new("mcpCheck.pending")),
        Some(other) => Err(UserError::new("mcpCheck.statusOther").with("status", other)),
        None => Err(UserError::new("mcpCheck.notStarted")),
    }
}

/// The launch of a Check: `server` alone, with the longer startup limit.
pub fn check_launch(
    server: &McpServer,
    secret: &dyn Fn(&str) -> Option<String>,
) -> Result<crate::llm::cli_agent::command::SourcesLaunch, UserError> {
    let mut launch = single_server_launch(server, secret)?;
    launch.mcp_startup_timeout_ms = Some(CHECK_MCP_TIMEOUT_MS);
    Ok(launch)
}

/// Start `server` alone and list its tools: through Claude when it is
/// installed, else through NexQ's own MCP client. `secret` looks a saved value up by
/// credential id. Takes up to [`CHECK_INIT_TIMEOUT`] (a hung server holds
/// `system/init` back for [`CHECK_MCP_TIMEOUT_MS`]), then up to
/// [`super::mcp_diagnose::DIAGNOSE_LIMIT`] more to find the cause.
// CheckFailure carries the whole diagnosis, and every caller reads it as is; boxing it would only move the cost.
#[allow(clippy::result_large_err)]
pub async fn list_server_tools(
    server: &McpServer,
    secret: &(dyn Fn(&str) -> Option<String> + Sync),
) -> Result<Vec<String>, CheckFailure> {
    list_server_tools_with_hints(server, secret).await.map(|(names, _)| names)
}

/// [`list_server_tools`] with the server's own hints (`readOnlyHint`,
/// `destructiveHint`) for tools it listed. The hints come from NexQ's own
/// handshake, so a Check through the CLI runs one too; if that fails the
/// hints are simply empty (every tool then asks).
// CheckFailure carries the whole diagnosis, and every caller reads it as is; boxing it would only move the cost.
#[allow(clippy::result_large_err)]
pub async fn list_server_tools_with_hints(
    server: &McpServer,
    secret: &(dyn Fn(&str) -> Option<String> + Sync),
) -> Result<mcp_handshake::Listed, CheckFailure> {
    let launch = check_launch(server, secret)?;
    // A Claude that is too old counts as no Claude here: the Check is about the
    // server, so NexQ's own client answers (Settings says Claude needs an update).
    let bin = tokio::task::spawn_blocking(|| find_current_claude().ok()).await.ok().flatten();
    let bin_was_used = bin.is_some();
    let failure = match bin {
        Some(bin) => {
            let cfg = SessionConfig {
                kind: CliAgentKind::Claude,
                model: "haiku".to_string(),
                effort: None,
                system_prompt: CHECK_SYSTEM_PROMPT.to_string(),
                thinking: false,
                sources: Some(launch),
                approvals: None,
            };
            let timeouts = SessionTimeouts { init: CHECK_INIT_TIMEOUT, ..SessionTimeouts::default() };
            match ClaudeSession::spawn_with_timeouts(bin, cfg, timeouts).await {
                Ok(session) => {
                    let info = session.init_info();
                    session.close().await;
                    tools_of_server(&info, &server.key)
                }
                // Nothing usable left: the statuses say why, no error text to parse.
                Err(AgentError::NoUsableSources { info, .. }) => tools_of_server(&info, &server.key),
                Err(AgentError::Timeout) => Err(UserError::new("mcpCheck.timedOut")),
                // Claude itself is the problem, not the server: no point diagnosing it.
                Err(e) => return Err(UserError::because("mcpCheck.sessionFailed", e).into()),
            }
        }
        // No Claude: NexQ's own MCP client asks the server.
        None => {
            return match mcp_handshake::list_tools_with_hints(server, secret).await {
                Ok(listed) => Ok(listed),
                Err(error) => Err(CheckFailure { error, cause: diagnose_start(server, secret).await }),
            };
        }
    };
    match failure {
        Ok(tools) => {
            // The CLI reports names only; the server's own tools/list carries
            // the read-only and destructive hints workspace chat needs. Best
            // effort: without them a tool simply asks before it runs. Hints
            // count only for tools the CLI listed too.
            let hints = if bin_was_used {
                match tokio::time::timeout(CHECK_INIT_TIMEOUT, mcp_handshake::list_tools_with_hints(server, secret)).await {
                    Ok(Ok((_, hints))) => hints.into_iter().filter(|(name, _)| tools.contains(name)).collect(),
                    _ => Default::default(),
                }
            } else {
                Default::default()
            };
            Ok((tools, hints))
        }
        // The CLI says only "failed", so start the server alone and look.
        Err(error) => Err(CheckFailure { error, cause: diagnose_start(server, secret).await }),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::llm::cli_agent::protocol::McpServerState;

    fn info(tools: &[&str], servers: &[(&str, &str)]) -> InitInfo {
        InitInfo {
            tools: tools.iter().map(|t| t.to_string()).collect(),
            mcp_servers: servers
                .iter()
                .map(|(n, s)| McpServerState { name: n.to_string(), status: s.to_string() })
                .collect(),
        }
    }

    #[test]
    fn tools_of_server_filters_by_key_and_reports_failure() {
        let ok = info(&["Read", "mcp__mira__kb_search", "mcp__other__x"], &[("mira", "connected")]);
        assert_eq!(tools_of_server(&ok, "mira"), Ok(vec!["mcp__mira__kb_search".to_string()]));
        let failed = info(&[], &[("mira", "failed")]);
        assert!(tools_of_server(&failed, "mira").unwrap_err().is("mcpCheck.failedToStart"));
    }

    #[test]
    fn a_check_waits_longer_for_the_server_than_a_meeting_session() {
        let server = McpServer { key: "s".into(), label: "S".into(), ..Default::default() };
        let launch = check_launch(&server, &|_| None).unwrap();
        assert_eq!(launch.mcp_startup_timeout_ms, Some(60_000));
        assert!(CHECK_INIT_TIMEOUT > Duration::from_millis(CHECK_MCP_TIMEOUT_MS as u64));
        // A meeting session keeps the default.
        assert_eq!(single_server_launch(&server, &|_| None).unwrap().mcp_startup_timeout_ms, None);
    }

    #[test]
    fn tools_of_server_other_states() {
        let auth = info(&[], &[("a", "needs-auth")]);
        assert!(tools_of_server(&auth, "a").unwrap_err().message.contains("sign-in"));
        let pending = info(&[], &[("a", "pending")]);
        assert!(tools_of_server(&pending, "a").unwrap_err().message.contains("didn't answer in time"));
        let other = info(&[], &[("a", "disabled")]);
        assert!(tools_of_server(&other, "a").unwrap_err().message.contains("disabled"));
        assert!(tools_of_server(&info(&[], &[]), "a").is_err());
        // A server with no tools is fine: an empty list.
        assert_eq!(tools_of_server(&info(&[], &[("a", "connected")]), "a"), Ok(vec![]));
        // Another server's failure does not matter.
        let mixed = info(&["mcp__a__t"], &[("a", "connected"), ("b", "failed")]);
        assert_eq!(tools_of_server(&mixed, "a"), Ok(vec!["mcp__a__t".to_string()]));
    }

    /// Real `claude.exe` and a real stdio MCP server (a Node script that serves
    /// `get_note` and `delete_note`). Run by hand:
    /// `NEXQ_TEST_MCP_SERVER_JS=<path> cargo test --lib -- --ignored real_cli_lists`.
    #[tokio::test]
    #[ignore = "needs claude.exe, node and NEXQ_TEST_MCP_SERVER_JS"]
    async fn real_cli_lists_the_tools_of_a_stdio_server() {
        use crate::sources::config::{McpTransport, EnvVar};
        let script = std::env::var("NEXQ_TEST_MCP_SERVER_JS").expect("NEXQ_TEST_MCP_SERVER_JS");
        let server = McpServer {
            key: "my-server".into(),
            label: "My Server".into(),
            transport: McpTransport::Stdio { command: "node".into(), args: vec![script] },
            env: vec![EnvVar { name: "API_KEY".into(), value: None, secret: true }],
            ..Default::default()
        };
        let secret = |id: &str| (id == "mcp:my-server:API_KEY").then(|| "s3cret".to_string());
        let started = std::time::Instant::now();
        let tools = list_server_tools(&server, &secret).await.unwrap();
        eprintln!("tools after {:?}: {tools:?}", started.elapsed());
        assert!(tools.contains(&"mcp__my-server__get_note".to_string()), "{tools:?}");

        let broken = McpServer {
            transport: McpTransport::Stdio { command: "no-such-command-xyz".into(), args: vec![] },
            ..server
        };
        let err = list_server_tools(&broken, &secret).await.unwrap_err();
        assert!(err.message().contains("failed"), "{err}");
    }
}
