//! Agent Client Protocol client for Antigravity CLI (`agy acp`) and OpenCode
//! (`opencode acp`) sessions.
//!
//! - [`protocol`]: JSON-RPC message building and parsing (pure).
//! - [`permission`]: the pure policy that answers `session/request_permission`.
//! - [`profile`]: what differs per agent ([`AcpProfile`]).
//! - [`launch`]: Antigravity's launch arguments and where `agy` lives.
//! - [`opencode`]: OpenCode's launch, lock-down config, binary lookup and sign-in check.
//! - [`session`]: [`AcpSession`], a `SessionHandle` over a long-lived agent process.
//!
//! Antigravity verified against `agy acp` 1.5.14 (live probes, lines saved in
//! `testdata/`); OpenCode against the source of 1.19.6 and fixtures built
//! from it (no live session was run on the user's accounts).

pub mod launch;
pub mod opencode;
pub mod permission;
pub mod profile;
pub mod protocol;
pub mod session;

pub use launch::{agy_home_dir, antigravity_args, find_agy};
pub use opencode::find_opencode;
pub use permission::{decide, McpToolRule, Outcome, PermissionPolicy, PermissionRequest};
pub use profile::AcpProfile;
pub use protocol::models_from_session_new;
pub use session::{probe_models, probe_models_with, AcpLaunch, AcpSession, ACP_STRIPPED_ENV};
