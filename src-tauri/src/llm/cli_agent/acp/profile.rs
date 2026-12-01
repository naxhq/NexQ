//! What differs between the ACP agents NexQ drives: a small profile layer on
//! top of the one client in `session.rs`.
//!
//! - **Antigravity** (`agy acp`): asks `session/request_permission` for every
//!   tool it runs (a few it auto-allows, which the session's watch catches),
//!   names MCP tools `mcp_<server>_<tool>`, lists models in `models`, takes the
//!   system prompt in `session/new`'s `_meta`, and switches model with
//!   `session/set_model`.
//! - **OpenCode** (`opencode acp`): its own config decides what runs. NexQ
//!   hands it a config in which everything is denied but the MCP tools NexQ
//!   allows, so those run WITHOUT a permission request (the request path stays
//!   as a second wall that refuses everything). It names MCP tools
//!   `<server>_<tool>`, lists models, effort and modes in `configOptions`,
//!   switches them with `session/set_config_option`, and takes images.

/// Which agent an ACP session talks to.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum AcpProfile {
    /// Antigravity, and the behaviour every unknown ACP agent gets.
    #[default]
    Generic,
    OpenCode,
}

impl AcpProfile {
    /// The agent runs the tools its own config allows without asking: a call
    /// of an MCP tool the policy allows needs no `session/request_permission`
    /// answer (any other call that runs without NexQ's approval still ends
    /// the session).
    pub fn config_enforced(self) -> bool {
        matches!(self, AcpProfile::OpenCode)
    }

    /// MCP tools are named `<server>_<tool>` (sanitized) instead of `mcp_<server>_<tool>`.
    pub fn bare_tool_names(self) -> bool {
        matches!(self, AcpProfile::OpenCode)
    }

    /// Tool names the agent runs itself that read and write nothing (OpenCode's
    /// `invalid` answers a call of an unknown tool with an error text).
    pub fn inert_tools(self) -> &'static [&'static str] {
        match self {
            AcpProfile::OpenCode => &["invalid"],
            AcpProfile::Generic => &[],
        }
    }

    /// The mode a session must run in. OpenCode: the `nexq` agent of NexQ's
    /// config; a session that cannot be put there is refused, because it
    /// would not be under NexQ's lock-down.
    pub fn required_mode(self) -> Option<&'static str> {
        match self {
            AcpProfile::OpenCode => Some(OPENCODE_AGENT),
            AcpProfile::Generic => None,
        }
    }

    /// Models, effort and modes switch with `session/set_config_option`
    /// instead of `session/set_model` / `session/set_mode`.
    pub fn uses_config_options(self) -> bool {
        matches!(self, AcpProfile::OpenCode)
    }

    /// NexQ sends image blocks to this agent (when it also says it takes them).
    /// Antigravity advertises image input too, but its sessions have never
    /// carried images and stay as they were.
    pub fn sends_images(self) -> bool {
        matches!(self, AcpProfile::OpenCode)
    }

    /// Name shown in messages.
    pub fn display(self) -> &'static str {
        match self {
            AcpProfile::OpenCode => "OpenCode",
            AcpProfile::Generic => "Antigravity",
        }
    }
}

/// The OpenCode agent NexQ defines in its config (system prompt, deny-all
/// permissions) and makes the default.
pub const OPENCODE_AGENT: &str = "nexq";

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_opencode_is_config_enforced_and_needs_its_agent() {
        assert!(AcpProfile::OpenCode.config_enforced() && AcpProfile::OpenCode.bare_tool_names());
        assert_eq!(AcpProfile::OpenCode.required_mode(), Some("nexq"));
        assert!(AcpProfile::OpenCode.uses_config_options());
        assert!(AcpProfile::OpenCode.sends_images() && !AcpProfile::Generic.sends_images());
        assert!(!AcpProfile::Generic.config_enforced() && !AcpProfile::Generic.bare_tool_names());
        assert_eq!(AcpProfile::Generic.required_mode(), None);
        assert!(AcpProfile::Generic.inert_tools().is_empty());
        assert_eq!(AcpProfile::default(), AcpProfile::Generic);
    }
}
