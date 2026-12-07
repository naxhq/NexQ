//! CLI agent providers: drive a locally installed, already-logged-in coding
//! agent CLI as a long-lived streaming process.
//!
//! Claude uses its stream-json protocol (`session.rs`); Antigravity and
//! OpenCode use the Agent Client Protocol (`acp/`, each with its own launch
//! profile); Codex uses `codex app-server` (`codex/`).
//! [`spawner`] picks the session type for a [`CliAgentKind`].

pub mod acp;
pub mod approval;
pub mod codex;
pub mod command;
pub mod context;
pub mod detect;
pub mod manager;
pub mod mcp_check;
pub mod mcp_diagnose;
pub mod mcp_handshake;
pub mod models;
pub mod process_tree;
pub mod protocol;
pub mod provider;
pub mod routing;
pub mod session;
pub mod settings;
pub mod shell_path;
pub mod sources_convert;
pub mod spawner;
pub mod status;
pub mod transcripts;

/// OpenCode switch: while this is false it is not offered (provider list) and
/// cannot be routed to (`create_provider`). On since it was run for real against
/// OpenCode 1.19. The frontend has the twin flag, `OPENCODE_ENABLED` in
/// `src/lib/cliAgents.ts`: flip both together.
pub const OPENCODE_ENABLED: bool = true;

/// Whether OpenCode is switched on in this build (always in tests, which cover
/// its code).
pub fn opencode_enabled() -> bool {
    // Windows only: its program is found and run the Windows way (`acp/opencode.rs`).
    (OPENCODE_ENABLED && cfg!(windows)) || cfg!(test)
}

/// Which CLI agent a session talks to. Serialised as the provider id
/// (`claude_cli`, `antigravity_cli`, `codex_cli`, `opencode_cli`), the string
/// the frontend uses.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord, serde::Serialize, serde::Deserialize)]
pub enum CliAgentKind {
    #[serde(rename = "claude_cli")]
    Claude,
    /// Antigravity CLI (`agy acp`), over the Agent Client Protocol.
    #[serde(rename = "antigravity_cli")]
    Antigravity,
    /// Codex CLI (`codex app-server`).
    #[serde(rename = "codex_cli")]
    Codex,
    /// OpenCode (`opencode acp`), over the Agent Client Protocol.
    #[serde(rename = "opencode_cli")]
    OpenCode,
}

impl CliAgentKind {
    pub const ALL: [CliAgentKind; 4] =
        [CliAgentKind::Claude, CliAgentKind::Antigravity, CliAgentKind::Codex, CliAgentKind::OpenCode];

    /// The provider id (`ProviderType::as_str`).
    pub fn provider_id(self) -> &'static str {
        match self {
            CliAgentKind::Claude => "claude_cli",
            CliAgentKind::Antigravity => "antigravity_cli",
            CliAgentKind::Codex => "codex_cli",
            CliAgentKind::OpenCode => "opencode_cli",
        }
    }

    pub fn from_provider_id(id: &str) -> Option<CliAgentKind> {
        CliAgentKind::ALL.into_iter().find(|k| k.provider_id() == id)
    }

    /// The provider's display name (`ProviderType::display_name`).
    pub fn display_name(self) -> &'static str {
        match self {
            CliAgentKind::Claude => "Claude (subscription)",
            CliAgentKind::Antigravity => "Antigravity (subscription)",
            CliAgentKind::Codex => "Codex (subscription)",
            // Its models come from whatever accounts or keys the user gave OpenCode.
            CliAgentKind::OpenCode => "OpenCode",
        }
    }

    /// What the product is called in messages ("Claude can't read images").
    pub fn short_name(self) -> &'static str {
        match self {
            CliAgentKind::Claude => "Claude",
            CliAgentKind::Antigravity => "Antigravity",
            CliAgentKind::Codex => "Codex",
            CliAgentKind::OpenCode => "OpenCode",
        }
    }

    /// The program's name (`claude`, `agy`, `codex`).
    pub fn binary_name(self) -> &'static str {
        match self {
            CliAgentKind::Claude => "claude",
            CliAgentKind::Antigravity => "agy",
            CliAgentKind::Codex => "codex",
            CliAgentKind::OpenCode => "opencode",
        }
    }

    /// Whether this agent is offered and routable in this build.
    pub fn is_available(self) -> bool {
        self.is_available_with(opencode_enabled())
    }

    /// [`Self::is_available`] for a given state of the OpenCode flag.
    pub fn is_available_with(self, opencode_on: bool) -> bool {
        self != CliAgentKind::OpenCode || opencode_on
    }

    pub fn provider_type(self) -> crate::llm::ProviderType {
        match self {
            CliAgentKind::Claude => crate::llm::ProviderType::ClaudeCli,
            CliAgentKind::Antigravity => crate::llm::ProviderType::AntigravityCli,
            CliAgentKind::Codex => crate::llm::ProviderType::CodexCli,
            CliAgentKind::OpenCode => crate::llm::ProviderType::OpenCodeCli,
        }
    }

    /// Claude and OpenCode sessions take image attachments (OpenCode says so
    /// in `initialize`: `promptCapabilities.image`; the model must read them).
    pub fn supports_images(self) -> bool {
        matches!(self, CliAgentKind::Claude | CliAgentKind::OpenCode)
    }

    /// Only Claude has a thinking toggle (Antigravity encodes it in the model
    /// id, Codex in the effort).
    pub fn supports_thinking_toggle(self) -> bool {
        matches!(self, CliAgentKind::Claude)
    }

    /// Antigravity has one model entry per effort level, so it takes no
    /// separate effort. OpenCode's levels (`variants`) differ per model and
    /// are only known for the model a session is on, so NexQ leaves them at
    /// the model's own default.
    pub fn has_effort_param(self) -> bool {
        !matches!(self, CliAgentKind::Antigravity | CliAgentKind::OpenCode)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn kinds_round_trip_through_their_provider_id() {
        for kind in CliAgentKind::ALL {
            assert_eq!(CliAgentKind::from_provider_id(kind.provider_id()), Some(kind));
            assert_eq!(kind.provider_type().as_str(), kind.provider_id());
            assert_eq!(kind.provider_type().display_name(), kind.display_name());
            assert_eq!(kind.provider_type().cli_agent_kind(), Some(kind));
            let json = serde_json::to_string(&kind).unwrap();
            assert_eq!(json, format!("\"{}\"", kind.provider_id()));
            assert_eq!(serde_json::from_str::<CliAgentKind>(&json).unwrap(), kind);
        }
        assert_eq!(CliAgentKind::from_provider_id("gemini_cli"), None);
        assert_eq!(CliAgentKind::from_provider_id("ollama"), None);
    }

    #[test]
    fn only_claude_and_opencode_take_images_and_only_claude_the_thinking_toggle() {
        assert!(CliAgentKind::Claude.supports_images() && CliAgentKind::Claude.supports_thinking_toggle());
        assert!(CliAgentKind::OpenCode.supports_images() && !CliAgentKind::OpenCode.supports_thinking_toggle());
        for kind in [CliAgentKind::Antigravity, CliAgentKind::Codex] {
            assert!(!kind.supports_images() && !kind.supports_thinking_toggle());
        }
        assert!(!CliAgentKind::Antigravity.has_effort_param() && !CliAgentKind::OpenCode.has_effort_param());
        assert!(CliAgentKind::Codex.has_effort_param() && CliAgentKind::Claude.has_effort_param());
    }

    #[test]
    fn opencode_is_hidden_while_the_flag_is_off() {
        for kind in [CliAgentKind::Claude, CliAgentKind::Antigravity, CliAgentKind::Codex] {
            assert!(kind.is_available_with(false) && kind.is_available_with(true));
        }
        assert!(!CliAgentKind::OpenCode.is_available_with(false));
        assert!(CliAgentKind::OpenCode.is_available_with(true));
        // tests run with it on, so the OpenCode code stays covered
        assert!(opencode_enabled() && CliAgentKind::OpenCode.is_available());
    }

    #[test]
    fn opencode_is_the_fourth_kind() {
        assert_eq!(CliAgentKind::ALL.len(), 4);
        assert_eq!(CliAgentKind::OpenCode.provider_id(), "opencode_cli");
        assert_eq!(CliAgentKind::OpenCode.binary_name(), "opencode");
        assert_eq!(CliAgentKind::from_provider_id("opencode_cli"), Some(CliAgentKind::OpenCode));
        // No vendor name or subscription claim in its display name.
        assert_eq!(CliAgentKind::OpenCode.display_name(), "OpenCode");
    }
}
