//! How NexQ starts OpenCode (`opencode acp`) and what it keeps OpenCode from
//! doing. Checked against OpenCode 1.19.6's source (`packages/opencode/src/acp/`,
//! `config/`, `permission/`, `mcp/`, `packages/core/src/global.ts`) and run for
//! real with the ignored tests in `live_opencode.rs` / `live_scripted.rs` (no
//! account of the user's is used: OpenCode itself, and a scripted local model).
//!
//! # Lock-down
//!
//! OpenCode's defaults are permissive (a shell, file edits and web fetches run
//! without asking), and it loads the user's own global and project config:
//! MCP servers, plugins, agents, instructions and skills. A NexQ session
//! gets none of that:
//!
//! 1. **Its own config.** `OPENCODE_CONFIG_CONTENT` defines the agent `nexq`
//!    (NexQ's system prompt, `mode: primary`), makes it the default agent, and
//!    sets `permission` (top level and on the agent) to `"*": "deny"` followed
//!    by `allow` for exactly the MCP tools NexQ allows, as OpenCode names them,
//!    `<server>_<tool>`. A denied tool is not even shown to the model
//!    (`Permission.disabled`). The config's own variable syntax
//!    (`{env:X}`, `{file:X}`) is defused: `{` is written as `\u007b`, so
//!    prompt text can never read a file or an environment variable.
//! 2. **The user's config is not read.** OpenCode takes its global config from
//!    `$XDG_CONFIG_HOME/opencode` and looks for `.opencode` in the home
//!    folder, so `XDG_CONFIG_HOME` and `OPENCODE_TEST_HOME` (the only things
//!    `Global.Path.home` reads) point at empty folders of NexQ's.
//!    `OPENCODE_DISABLE_PROJECT_CONFIG` stops the search for project config,
//!    `AGENTS.md` and `.opencode` up from the working directory, `OPENCODE_PURE`
//!    stops config plugins, `OPENCODE_DISABLE_CLAUDE_CODE` and
//!    `OPENCODE_DISABLE_EXTERNAL_SKILLS` stop `.claude` and `.agents` skills and
//!    prompts. `OPENCODE_CONFIG`, `OPENCODE_CONFIG_DIR`, `OPENCODE_PERMISSION`
//!    and the experimental switches are removed from the child's environment.
//! 3. **Sign-in survives.** Credentials are in `$XDG_DATA_HOME/opencode/auth.json`
//!    (not in the config folder), which NexQ does not touch. Nothing of a meeting
//!    is kept: `OPENCODE_DB` is `:memory:`, so OpenCode's database (its sessions,
//!    the whole conversation) never reaches a disk, neither in the user's OpenCode
//!    history nor in NexQ's folder.
//! 4. **Nothing else changes the setup**: `OPENCODE_DISABLE_AUTOUPDATE`, no
//!    sharing, no snapshots, no LSP or formatters, no title generation (the
//!    `title` agent is disabled: it would send the first message to a second
//!    model call), and the HTTP server OpenCode starts for itself (loopback,
//!    random port: its defaults, and the global config that could change them
//!    is not read) is protected by a random password.
//! 5. **The session watch** (`session.rs`) stays on: a tool that runs and is
//!    not an allowed MCP tool ends the session, and every
//!    `session/request_permission` is answered by the policy, which refuses
//!    everything (OpenCode never asks for what its config allows).
//!
//! Residual: an enterprise-managed config directory and a `wellknown` entry in
//! `auth.json` (`opencode auth login <url>`) can still add remote config; the
//! deny-all permission rules still apply to anything they add.

use super::super::detect::find_on_path;
use super::super::models::ClaudeModelInfo;
use super::permission::PermissionPolicy;
use super::profile::OPENCODE_AGENT;
use serde_json::Value;
use std::collections::HashMap;
use std::path::{Path, PathBuf};

/// The provider id OpenCode gives its own hosted models (OpenCode Zen, and its free
/// cloud models when there is no key for it). NexQ never runs them.
pub const FREE_PROVIDER: &str = "opencode";

/// Said under a model whose provider has no sign-in in `auth.json`: it is on
/// offer because of a key in this PC's environment.
pub const ENV_KEY_NOTE: &str = "Uses a key from this PC's environment. This provider bills you per use.";

/// A config text longer than this goes without the system prompt (which then
/// travels as an `## Instructions` block in front of the first prompt): an
/// environment variable holds 32,767 characters.
pub const MAX_CONFIG_ENV_CHARS: usize = 30_000;

/// NexQ's own OpenCode folder, `%LOCALAPPDATA%\NexQ\agent-opencode`.
pub fn opencode_home_dir() -> PathBuf {
    crate::app_paths::local_root().join("agent-opencode")
}

/// `OPENCODE_DB` value for a database that lives in memory only.
pub const IN_MEMORY_DATABASE: &str = ":memory:";

/// Delete the database files an earlier build kept in `root` (`opencode.db` and its
/// `-wal` / `-shm` files).
pub fn remove_legacy_database(root: &Path) {
    for name in ["opencode.db", "opencode.db-wal", "opencode.db-shm"] {
        let _ = std::fs::remove_file(root.join(name));
    }
}

/// The folders and files OpenCode is pointed at instead of the user's own.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Isolation {
    /// `XDG_CONFIG_HOME`: stays empty, so the user's global `opencode.json`,
    /// agents, plugins and `AGENTS.md` are not found.
    pub config_home: PathBuf,
    /// `OPENCODE_TEST_HOME`: stays empty, so `~/.opencode` and `~/.claude` are not found.
    pub home: PathBuf,
    /// `OPENCODE_DB`: `:memory:`. OpenCode keeps its sessions (the whole conversation,
    /// meeting text included) in a database; in memory nothing of it is ever written
    /// to disk, not in the user's history and not in NexQ's folder.
    pub database: PathBuf,
}

impl Isolation {
    pub fn in_dir(root: &Path) -> Self {
        Self { config_home: root.join("config"), home: root.join("home"), database: PathBuf::from(IN_MEMORY_DATABASE) }
    }

    /// The empty folders have to exist.
    pub fn ensure(&self) {
        for dir in [&self.config_home, &self.home] {
            if let Err(e) = std::fs::create_dir_all(dir) {
                log::warn!("opencode: cannot create {}: {e}", dir.display());
            }
        }
    }
}

/// `opencode acp --print-logs --log-level ERROR --cwd <the session folder>`.
/// Its HTTP server listens on `127.0.0.1` with a random port and no mDNS unless
/// the user's global config says otherwise, and that config is not read (see
/// the module docs); no network flag is passed, which keeps older OpenCode
/// versions working.
///
/// The error log goes to stderr because it is the only place that says a model
/// call failed: with a spent free allowance OpenCode logs the error and then
/// says nothing on the ACP connection at all (see [`stream_error`]).
pub fn opencode_args(cwd: &Path) -> Vec<String> {
    vec![
        "acp".into(),
        "--print-logs".into(),
        "--log-level".into(),
        "ERROR".into(),
        "--cwd".into(),
        cwd.to_string_lossy().into_owned(),
    ]
}

/// The reason in an OpenCode log line that says a model call failed
/// (`... level=ERROR ... message="stream error" ... error.error="AI_APICallError: ..."`),
/// without the error class in front of it. `None` for any other line.
pub fn stream_error(line: &str) -> Option<String> {
    if !line.contains("level=ERROR") || !line.contains("message=\"stream error\"") {
        return None;
    }
    // A background call (title, summary) failing is not the user's turn.
    if line.contains(" small=true") {
        return None;
    }
    const KEY: &str = "error.error=\"";
    let rest = &line[line.find(KEY)? + KEY.len()..];
    // The value runs to its closing quote (a `\"` inside it is part of it).
    let mut end = rest.len();
    let mut escaped = false;
    for (i, c) in rest.char_indices() {
        match (escaped, c) {
            (true, _) => escaped = false,
            (false, '\\') => escaped = true,
            (false, '"') => {
                end = i;
                break;
            }
            _ => {}
        }
    }
    let text = rest[..end].replace("\\\"", "\"");
    // `AI_APICallError: Free usage limit reached.` -> `Free usage limit reached.`
    let text = match text.split_once(": ") {
        Some((class, reason)) if class.ends_with("Error") && !class.contains(' ') => reason,
        _ => text.as_str(),
    };
    let text = text.trim();
    (!text.is_empty()).then(|| text.to_string())
}

/// Seconds a model error says to wait ("try again in 3s", "Please retry in 41.3s",
/// "retry in 250ms", "try again in 1m30s": the first number counts), if it says.
fn retry_after_seconds(error: &str) -> Option<f64> {
    let t = error.to_lowercase();
    let at = ["try again in", "retry in"].iter().filter_map(|p| t.find(p).map(|i| i + p.len())).min()?;
    let rest = t[at..].trim_start();
    let digits: String = rest.chars().take_while(|c| c.is_ascii_digit() || *c == '.').collect();
    let n: f64 = digits.parse().ok()?;
    let unit = rest[digits.len()..].trim_start();
    Some(if unit.starts_with("ms") {
        n / 1000.0
    } else if unit.starts_with('m') {
        n * 60.0
    } else if unit.starts_with('h') {
        n * 3600.0
    } else {
        n
    })
}

/// Is this model error a usage cap (a spent allowance, quota, credits or billing)?
/// Waiting does not help, unlike a rate limit or a passing upstream failure that
/// OpenCode retries. An error that names a short retry (a minute or less) or says
/// "per minute" (TPM, RPM) is a rate limit even when it also mentions billing, a
/// payment method or a quota: providers add those to every limit message.
/// The one classifier for a turn's grace and for the error it ends with.
pub fn is_usage_cap(error: &str) -> bool {
    if retry_after_seconds(error).is_some_and(|s| s <= 60.0) {
        return false;
    }
    let t = error.to_lowercase();
    if ["per minute", "per min", "tpm", "rpm"].iter().any(|p| t.contains(p)) {
        return false;
    }
    ["usage limit", "quota", "credit", "billing", "payment", "allowance", "spend limit"].iter().any(|p| t.contains(p))
}

/// Variables removed from the child: they would point OpenCode at config or
/// permissions of the user's or switch on experimental tools.
pub const OPENCODE_ENV_REMOVE: [&str; 13] = [
    "OPENCODE_CONFIG",
    "OPENCODE_CONFIG_DIR",
    "OPENCODE_PERMISSION",
    "OPENCODE_TUI_CONFIG",
    "OPENCODE_SERVER_USERNAME",
    "OPENCODE_EXPERIMENTAL",
    "OPENCODE_EXPERIMENTAL_CODE_MODE",
    "OPENCODE_EXPERIMENTAL_PLAN_MODE",
    "OPENCODE_EXPERIMENTAL_WORKSPACES",
    "OPENCODE_ENABLE_QUESTION_TOOL",
    "OPENCODE_ENABLE_EXA",
    "OPENCODE_ENABLE_PARALLEL",
    "OPENCODE_WORKSPACE_ID",
];

/// The environment variables set for the child (`config` is the text for
/// `OPENCODE_CONFIG_CONTENT`; `password` guards its loopback HTTP server).
pub fn opencode_env(isolation: &Isolation, config: &str, password: &str) -> Vec<(String, String)> {
    let set = |k: &str, v: &str| (k.to_string(), v.to_string());
    let mut env = vec![
        set("OPENCODE_CONFIG_CONTENT", config),
        set("OPENCODE_DISABLE_PROJECT_CONFIG", "1"),
        set("OPENCODE_DISABLE_AUTOUPDATE", "1"),
        set("OPENCODE_DISABLE_CLAUDE_CODE", "1"),
        set("OPENCODE_DISABLE_EXTERNAL_SKILLS", "1"),
        set("OPENCODE_DISABLE_TERMINAL_TITLE", "1"),
        set("OPENCODE_PURE", "1"),
        set("OPENCODE_SERVER_PASSWORD", password),
        set("OPENCODE_DB", &isolation.database.to_string_lossy()),
        set("OPENCODE_TEST_HOME", &isolation.home.to_string_lossy()),
        set("XDG_CONFIG_HOME", &isolation.config_home.to_string_lossy()),
    ];
    env.extend(google_key_alias(|k| std::env::var(k).ok()));
    env
}

/// OpenCode lists its Google models when `GEMINI_API_KEY` is set, but its Google
/// connection only reads `GOOGLE_GENERATIVE_AI_API_KEY`, so a Google model it
/// offers then fails with "authentication required" (OpenCode 1.19.6). Pass the
/// Gemini key under the name it reads, unless that one is set already.
pub fn google_key_alias(get: impl Fn(&str) -> Option<String>) -> Option<(String, String)> {
    let present = |k: &str| get(k).filter(|v| !v.trim().is_empty());
    if present("GOOGLE_GENERATIVE_AI_API_KEY").is_some() {
        return None;
    }
    present("GEMINI_API_KEY").map(|v| ("GOOGLE_GENERATIVE_AI_API_KEY".to_string(), v))
}

// ---- the config ---------------------------------------------------------

/// JSON for a string, with `{` as `\u007b` so OpenCode's `{env:X}` / `{file:X}`
/// substitution (which runs on the raw config text) finds nothing in it.
fn json_string(s: &str) -> String {
    serde_json::to_string(s).unwrap_or_else(|_| "\"\"".to_string()).replace('{', "\\u007b")
}

/// The `permission` object, rules in order (OpenCode: the last matching rule wins).
fn permission_json(policy: &PermissionPolicy) -> String {
    let rules: Vec<String> =
        policy.opencode_rules().iter().map(|(name, action)| format!("{}:{}", json_string(name), json_string(action))).collect();
    format!("{{{}}}", rules.join(","))
}

/// The text of `OPENCODE_CONFIG_CONTENT` for one session.
///
/// `model` (`provider/model`, empty for none) is the config's default model,
/// so OpenCode never falls back to a default of its own (a free cloud model, or
/// whatever a key in the environment offers).
/// `prompt` is the agent's system prompt; `None` leaves it out.
pub fn config_content(model: &str, prompt: Option<&str>, policy: &PermissionPolicy) -> String {
    let permission = permission_json(policy);
    let mut agent = format!(
        "{{\"mode\":\"primary\",\"description\":\"NexQ meeting assistant\",\"permission\":{permission}"
    );
    if let Some(prompt) = prompt.filter(|p| !p.trim().is_empty()) {
        agent.push_str(&format!(",\"prompt\":{}", json_string(prompt)));
    }
    agent.push('}');
    let mut config = String::from("{\"$schema\":\"https://opencode.ai/config.json\"");
    config.push_str(",\"autoupdate\":false,\"share\":\"disabled\",\"snapshot\":false,\"lsp\":false,\"formatter\":false");
    config.push_str(",\"plugin\":[],\"mcp\":{},\"instructions\":[]");
    config.push_str(&format!(",\"default_agent\":{}", json_string(OPENCODE_AGENT)));
    if !model.is_empty() {
        // The same model for background calls (OpenCode picks a small one of its own otherwise).
        config.push_str(&format!(",\"model\":{},\"small_model\":{}", json_string(model), json_string(model)));
    }
    config.push_str(&format!(",\"permission\":{permission}"));
    config.push_str(&format!(
        ",\"agent\":{{{}:{agent},\"title\":{{\"disable\":true}}}}}}",
        json_string(OPENCODE_AGENT)
    ));
    config
}

// ---- where opencode is --------------------------------------------------

/// Where programs can be: the folders a `PATH` search does not cover.
#[derive(Debug, Clone, Default)]
pub struct Dirs {
    pub home: Option<PathBuf>,
    pub appdata: Option<PathBuf>,
    pub local_appdata: Option<PathBuf>,
    pub scoop: Option<PathBuf>,
}

impl Dirs {
    pub fn current() -> Self {
        let var = |k: &str| std::env::var_os(k).map(PathBuf::from).filter(|p| p.is_absolute());
        Self {
            home: var("USERPROFILE").or_else(|| var("HOME")),
            appdata: var("APPDATA"),
            local_appdata: var("LOCALAPPDATA"),
            scoop: var("SCOOP"),
        }
    }

    /// Places `opencode` is put by installers that may not be on `PATH`, most
    /// likely first: the install script (`~/.opencode/bin`), scoop's app folder
    /// (its `shims` are on `PATH`), bun, the npm and pnpm global folders, mise.
    fn known(&self) -> Vec<PathBuf> {
        let mut out = Vec::new();
        if let Some(home) = &self.home {
            out.push(home.join(".opencode").join("bin").join("opencode.exe"));
        }
        let scoop = self.scoop.clone().or_else(|| self.home.as_ref().map(|h| h.join("scoop")));
        if let Some(scoop) = scoop {
            out.push(scoop.join("apps").join("opencode").join("current").join("opencode.exe"));
        }
        if let Some(home) = &self.home {
            out.push(home.join(".bun").join("bin").join("opencode.exe"));
        }
        if let Some(appdata) = &self.appdata {
            out.push(appdata.join("npm").join("opencode.cmd"));
        }
        if let Some(local) = &self.local_appdata {
            out.push(local.join("pnpm").join("opencode.cmd"));
            out.push(local.join("mise").join("shims").join("opencode.exe"));
            out.push(local.join("Microsoft").join("WinGet").join("Links").join("opencode.exe"));
        }
        out
    }
}

/// Does the file start with `MZ`, a Windows program? (npm's `bin/opencode.exe`
/// is a 479-byte text file until its postinstall step has replaced it.)
fn is_windows_program(path: &Path) -> bool {
    use std::io::Read;
    let mut magic = [0u8; 2];
    std::fs::File::open(path).and_then(|mut f| f.read_exact(&mut magic)).is_ok() && &magic == b"MZ"
}

/// The files a Windows command shim (`opencode.cmd`) in `shim_dir` runs: every
/// quoted word of its text that has `%dp0%` / `%~dp0` (the shim's own folder)
/// in front, with that folder put in. `node.exe` is not a target.
pub fn cmd_shim_targets(text: &str, shim_dir: &Path) -> Vec<PathBuf> {
    let dir = shim_dir.to_string_lossy();
    let dir = dir.trim_end_matches(['\\', '/']);
    text.split('"')
        .skip(1)
        .step_by(2)
        .filter_map(|word| {
            let rest = ["%dp0%", "%~dp0"].iter().find_map(|p| word.strip_prefix(p))?;
            let rest = rest.trim_start_matches(['\\', '/']);
            if rest.is_empty() || rest.eq_ignore_ascii_case("node.exe") {
                return None;
            }
            Some(PathBuf::from(format!("{dir}\\{}", rest.replace('/', "\\"))))
        })
        .collect()
}

/// The path of a scoop `.shim` file (`path = "C:\...\opencode.exe"`).
pub fn scoop_shim_target(text: &str) -> Option<PathBuf> {
    text.lines().find_map(|line| {
        let (key, value) = line.split_once('=')?;
        (key.trim() == "path").then(|| PathBuf::from(value.trim().trim_matches('"')))
    })
}

/// The native programs of OpenCode's platform packages under `node_modules`:
/// what npm's `bin/opencode.exe` is a copy of.
fn platform_packages(node_modules: &Path) -> Vec<PathBuf> {
    let arch = if cfg!(target_arch = "aarch64") { vec!["arm64"] } else { vec!["x64", "x64-baseline"] };
    arch.into_iter()
        .map(|a| node_modules.join(format!("opencode-windows-{a}")).join("bin").join("opencode.exe"))
        .collect()
}

/// The real program for something found on `PATH` or in a known folder: an
/// `.exe` is itself (a scoop shim is followed to the app it starts), an npm
/// `.cmd` shim leads to the package's `bin/opencode.exe` (the native program
/// its postinstall step put there) or, failing that, the platform package's.
/// NexQ never goes through a shell, so nothing else counts.
pub fn resolve_program(found: &Path) -> Option<PathBuf> {
    let ext = found.extension().and_then(|e| e.to_str()).map(str::to_ascii_lowercase);
    match ext.as_deref() {
        Some("exe") => {
            if !found.is_file() {
                return None;
            }
            // scoop: `shims\opencode.exe` has `shims\opencode.shim` beside it naming the app.
            let shim = found.with_extension("shim");
            if let Some(target) = std::fs::read_to_string(&shim).ok().and_then(|t| scoop_shim_target(&t)) {
                if target.is_file() {
                    return Some(target);
                }
            }
            Some(found.to_path_buf())
        }
        Some("cmd") => {
            let dir = found.parent()?;
            let text = std::fs::read_to_string(found).ok()?;
            let mut candidates: Vec<PathBuf> = cmd_shim_targets(&text, dir)
                .into_iter()
                .filter(|p| p.extension().and_then(|e| e.to_str()).is_some_and(|e| e.eq_ignore_ascii_case("exe")))
                .collect();
            // The package next to the shim, whatever the shim says.
            let package = dir.join("node_modules").join("opencode-ai");
            candidates.push(package.join("bin").join("opencode.exe"));
            candidates.extend(platform_packages(&package.join("node_modules")));
            candidates.extend(platform_packages(&dir.join("node_modules")));
            candidates.into_iter().find(|p| p.is_file() && is_windows_program(p))
        }
        _ => None,
    }
}

/// The program to run for `opencode`: the first of `PATH` (`on_path`, in order)
/// and the known install folders that leads to a real program.
pub fn find_opencode_in(on_path: Vec<PathBuf>, dirs: &Dirs) -> Option<PathBuf> {
    on_path.into_iter().chain(dirs.known()).find_map(|p| resolve_program(&p))
}

/// Where `opencode` is, resolved on every call so a new install is found
/// without restarting NexQ.
pub fn find_opencode() -> Option<PathBuf> {
    find_opencode_in(find_on_path("opencode"), &Dirs::current())
}

// ---- tested version -----------------------------------------------------

/// The OpenCode release line NexQ is tested with: 1.19.x. OpenCode changes its
/// ACP messages, config keys and permission rules between minor versions, and
/// NexQ's lock-down depends on them, so another line is refused with a
/// message rather than run without its guards.
pub const TESTED_VERSION: (u64, u64) = (1, 19);

/// The command that installs the release line NexQ is tested with
/// (`npm i -g opencode-ai@1.19`): the one place the pin is written into a command.
pub fn install_command() -> String {
    format!("npm i -g opencode-ai@{}.{}", TESTED_VERSION.0, TESTED_VERSION.1)
}

/// Whether the output of `opencode --version` names a release NexQ is tested
/// with. A version that can't be read is let through (the session's own
/// handshake then tells if something is wrong); a newer or older line is not.
pub fn check_tested_version(version_output: Option<&str>) -> Result<(), String> {
    let Some(text) = version_output else { return Ok(()) };
    let found = text
        .split_whitespace()
        .rev()
        .map(|w| w.trim_start_matches(['v', 'V']))
        .find(|w| w.chars().next().is_some_and(|c| c.is_ascii_digit()))
        .and_then(|w| {
            let mut parts = w.split(|c: char| !c.is_ascii_digit());
            Some((parts.next()?.parse::<u64>().ok()?, parts.next()?.parse::<u64>().ok()?))
        });
    match found {
        Some(v) if v == TESTED_VERSION => Ok(()),
        Some((major, minor)) => Err(format!(
            "OpenCode {major}.{minor} hasn't been tested with NexQ, which works with OpenCode {}.{}.x. Install that version (for example `{}`), then check the connection.",
            TESTED_VERSION.0,
            TESTED_VERSION.1,
            install_command()
        )),
        None => Ok(()),
    }
}

/// `1.19.x` when `version_output` names a release NexQ is not tested with (what
/// the status shows as the version it needs), else `None`.
pub fn required_release(version_output: Option<&str>) -> Option<String> {
    check_tested_version(version_output).err().map(|_| tested_line())
}

/// Is this the error of an OpenCode turn that ended on a spent allowance (a usage cap, not a
/// rate limit that outlasted the grace)? Said by `AcpSession` in `end_on_failed_call`.
pub fn is_cap_turn_error(error: &str) -> bool {
    error.starts_with(&format!("OpenCode {NO_ANSWER}")) && is_usage_cap(error)
}

/// What an agent's turn says when the model call behind it failed: `<agent> <this>: <reason>`.
/// One text for the session that writes it ([`no_answer_error`]), the cap check above and the tests.
pub const NO_ANSWER: &str = "could not get an answer from the model";

/// The error of a turn that ended because the model call failed.
pub fn no_answer_error(agent: &str, reason: &str) -> String {
    format!("{agent} {NO_ANSWER}: {reason}")
}

/// `1.19.x`: the release line NexQ is tested with, as screens name it.
pub fn tested_line() -> String {
    format!("{}.{}.x", TESTED_VERSION.0, TESTED_VERSION.1)
}

// ---- who is signed in ---------------------------------------------------

/// `%USERPROFILE%\.local\share\opencode` (or `$XDG_DATA_HOME/opencode`): where
/// OpenCode keeps `auth.json`. NexQ reads the names of the providers in it and
/// nothing else.
pub fn opencode_data_dir() -> Option<PathBuf> {
    let var = |k: &str| std::env::var_os(k).map(PathBuf::from).filter(|p| p.is_absolute());
    let base = var("XDG_DATA_HOME").or_else(|| var("USERPROFILE").or_else(|| var("HOME")).map(|h| h.join(".local").join("share")))?;
    Some(base.join("opencode"))
}

/// The provider ids that have a credential in `auth.json` text (an object of
/// `provider id -> {type, ...}`). Only the keys are read: no token is parsed
/// into anything or kept.
pub fn auth_providers(auth_json: &str) -> Vec<String> {
    let Ok(Value::Object(map)) = serde_json::from_str::<Value>(auth_json) else {
        return Vec::new();
    };
    let mut ids: Vec<String> = map
        .iter()
        .filter(|(_, v)| v.get("type").and_then(Value::as_str).is_some())
        .map(|(k, _)| k.trim_end_matches('/').to_string())
        .collect();
    ids.sort();
    ids.dedup();
    ids
}

/// The providers signed in to OpenCode on this PC (empty when there is no `auth.json`).
pub fn signed_in_providers() -> Vec<String> {
    opencode_data_dir()
        .and_then(|d| std::fs::read_to_string(d.join("auth.json")).ok())
        .map(|t| auth_providers(&t))
        .unwrap_or_default()
}

/// What the models of a session and `auth.json` say about who is signed in.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum OpenCodeLogin {
    /// A provider other than OpenCode's own hosted one is connected (an
    /// account, an API key in `auth.json`, or a key in the environment).
    SignedIn,
    /// Nothing NexQ can use: OpenCode's own hosted models (free cloud, Zen) are not.
    SignedOut,
}

/// Provider part of a `provider/model` id.
pub fn provider_of(model: &str) -> &str {
    model.split('/').next().unwrap_or(model)
}

/// Is `model` served by OpenCode itself (its free cloud models, or OpenCode Zen)?
pub fn is_opencode_hosted(model: &str) -> bool {
    provider_of(model) == FREE_PROVIDER
}

/// Is `model` one of OpenCode's free cloud models: its own hosted provider
/// without a key for it?
pub fn is_free_cloud_model(model: &str, signed_in: &[String]) -> bool {
    provider_of(model) == FREE_PROVIDER && !signed_in.iter().any(|p| p == FREE_PROVIDER)
}

/// The login the probe shows: connected when any model comes from a provider other
/// than OpenCode's own, or auth.json holds a credential for one. A key for OpenCode
/// itself (Zen) is not a login NexQ can use: it never runs those models.
pub fn login_from(models: &[(String, String)], signed_in: &[String]) -> OpenCodeLogin {
    let other_provider = models.iter().any(|(id, _)| provider_of(id) != FREE_PROVIDER);
    let any_credential = signed_in.iter().any(|p| !p.is_empty() && p != FREE_PROVIDER);
    if other_provider || any_credential {
        OpenCodeLogin::SignedIn
    } else {
        OpenCodeLogin::SignedOut
    }
}

/// The catalog the picker shows: one entry per `provider/model`. OpenCode's own
/// hosted models (the free cloud ones, and the OpenCode Zen ones, whose free tier
/// cannot be told from the paid one) are left out: NexQ never runs them.
/// A model of a provider with no entry in `auth.json` is there because of a key
/// in the environment, and says it bills per use. Nothing is picked for the user.
///
/// `images` says which models read images (see [`parse_image_support`]). A model it does not
/// mention stays "not said", and the Ask box then sends an image anyway, with a note.
pub fn catalog_models(models: &[(String, String)], signed_in: &[String], images: &HashMap<String, bool>) -> Vec<ClaudeModelInfo> {
    models
        .iter()
        .filter(|(id, _)| !is_opencode_hosted(id))
        .map(|(id, name)| {
            let from_environment = !signed_in.iter().any(|p| p == provider_of(id));
            ClaudeModelInfo {
                value: id.clone(),
                resolved_model: id.clone(),
                display_name: name.clone(),
                description: if from_environment { ENV_KEY_NOTE.to_string() } else { String::new() },
                supports_effort: false,
                effort_levels: Vec::new(),
                default_effort: None,
                takes_images: image_support_of(id, images),
            }
        })
        .collect()
}

/// Whether the model `id` reads images. The ACP list may add a variant after the model
/// (`provider/model/high`); `opencode models` names the model alone, so the longest
/// leading part of `id` that it lists is the one that counts.
fn image_support_of(id: &str, images: &HashMap<String, bool>) -> Option<bool> {
    let mut name = id;
    loop {
        if let Some(says) = images.get(name) {
            return Some(*says);
        }
        name = &name[..name.rfind('/')?];
    }
}

/// Which models read images, from `opencode models --verbose`: a line `provider/model`, then that
/// model's metadata as a JSON object, one block after the other. A model whose block has no
/// `capabilities.input.image` is left out (it says nothing), so a block that does not parse
/// never turns into "no".
pub fn parse_image_support(verbose_output: &str) -> HashMap<String, bool> {
    let mut found = HashMap::new();
    let mut id: Option<&str> = None;
    let mut block = String::new();
    for line in verbose_output.lines() {
        let line = line.trim_end_matches('\r');
        if block.is_empty() {
            let t = line.trim();
            if line == "{" {
                block.push_str("{\n");
            } else if !t.is_empty() && !t.starts_with('{') && t.contains('/') && !t.contains(char::is_whitespace) {
                id = Some(t);
            }
            continue;
        }
        block.push_str(line);
        block.push('\n');
        if line == "}" {
            if let (Some(name), Ok(v)) = (id.take(), serde_json::from_str::<Value>(&block)) {
                if let Some(says) = v["capabilities"]["input"]["image"].as_bool() {
                    found.insert(name.to_string(), says);
                }
            }
            block.clear();
        }
    }
    found
}

#[cfg(test)]
mod tests {

    #[test]
    fn a_gemini_key_is_passed_under_the_name_opencodes_google_connection_reads() {
        let env = |pairs: &'static [(&'static str, &'static str)]| move |k: &str| pairs.iter().find(|(n, _)| *n == k).map(|(_, v)| v.to_string());
        assert_eq!(
            google_key_alias(env(&[("GEMINI_API_KEY", "g")])),
            Some(("GOOGLE_GENERATIVE_AI_API_KEY".to_string(), "g".to_string()))
        );
        assert_eq!(google_key_alias(env(&[("GEMINI_API_KEY", "g"), ("GOOGLE_GENERATIVE_AI_API_KEY", "own")])), None);
        assert_eq!(google_key_alias(env(&[("GEMINI_API_KEY", "  ")])), None);
        assert_eq!(google_key_alias(env(&[])), None);
    }
    use super::*;
    use crate::llm::cli_agent::acp::permission::McpToolRule;
    use serde_json::json;

    #[test]
    fn only_the_tested_release_line_passes_the_version_check() {
        for ok in ["1.19.6", "v1.19.3", "1.19.0", "opencode 1.19.12", "1.19.6\r\n"] {
            assert!(check_tested_version(Some(ok)).is_ok(), "{ok:?}");
        }
        for (bad, shown) in [("1.20.1", "1.20"), ("1.18.9", "1.18"), ("2.0.0", "2.0"), ("0.9.1", "0.9"), ("v1.20.0", "1.20"), ("opencode v2.1.0", "2.1")] {
            let message = check_tested_version(Some(bad)).unwrap_err();
            assert!(message.contains(&format!("OpenCode {shown}")), "{message}");
            assert!(message.contains("1.19.x") && message.contains("npm i -g opencode-ai@1.19"), "{message}");
        }
        // unreadable or unknown: the session's own handshake decides
        assert!(check_tested_version(None).is_ok());
        assert!(check_tested_version(Some("")).is_ok());
        assert!(check_tested_version(Some("dev build")).is_ok());
    }

    #[test]
    fn the_install_command_derives_from_the_tested_version() {
        assert_eq!(install_command(), format!("npm i -g opencode-ai@{}.{}", TESTED_VERSION.0, TESTED_VERSION.1));
        assert_eq!(install_command(), "npm i -g opencode-ai@1.19");
        // The refusal for another release says the same command.
        assert!(check_tested_version(Some("1.20.0")).unwrap_err().contains(&install_command()));
        assert!(tested_line().starts_with(&format!("{}.{}", TESTED_VERSION.0, TESTED_VERSION.1)));
    }

    #[test]
    fn a_spent_allowance_or_spend_limit_is_a_cap() {
        for cap in ["You have reached your monthly spend limit.", "Your daily allowance is used up."] {
            assert!(is_usage_cap(cap), "{cap}");
        }
        assert!(is_cap_turn_error(&no_answer_error("OpenCode", "Free usage limit reached.")));
        assert!(!is_cap_turn_error(&no_answer_error("OpenCode", "Upstream request failed: Model is unavailable.")));
        assert!(!is_cap_turn_error("Claude usage limit reached"));
    }

    #[test]
    fn an_untested_release_is_named_as_the_line_that_is_needed() {
        assert_eq!(required_release(Some("1.20.1")).as_deref(), Some("1.19.x"));
        assert_eq!(required_release(Some("1.18.0")).as_deref(), Some("1.19.x"));
        assert_eq!(required_release(Some("1.19.6")), None);
        assert_eq!(required_release(None), None);
    }

    fn policy() -> PermissionPolicy {
        PermissionPolicy::new(
            vec![
                McpToolRule::tool("nexq_notes", "read_note"),
                McpToolRule::tool("nexq_notes", "search_notes"),
                McpToolRule::whole_server("mira"),
            ],
            vec![McpToolRule::tool("mira", "send_mail")],
        )
    }

    // ---- config -----------------------------------------------------------

    #[test]
    fn the_config_denies_everything_then_allows_only_the_allowed_mcp_tools() {
        let text = config_content("anthropic/claude-sonnet-4", Some("You assist in a meeting."), &policy());
        let v: Value = serde_json::from_str(&text).unwrap();
        // The deny-all rule comes first, so every later rule can override it (the last match wins).
        let at = |needle: &str| text.find(needle).unwrap_or_else(|| panic!("{needle} in {text}"));
        assert!(at("\"*\":\"deny\"") < at("\"nexq_notes_read_note\":\"allow\""));
        assert!(at("\"nexq_notes_read_note\":\"allow\"") < at("\"mira_send_mail\":\"deny\""), "denies come last");
        assert!(at("\"mira_*\":\"allow\"") < at("\"mira_send_mail\":\"deny\""));
        let rules = &v["permission"];
        assert_eq!(rules["*"], "deny");
        assert_eq!(rules["nexq_notes_read_note"], "allow");
        assert_eq!(rules["nexq_notes_search_notes"], "allow");
        assert_eq!(rules["mira_*"], "allow");
        assert_eq!(rules["mira_send_mail"], "deny");
        // Not a tool of any server NexQ allows: nothing names bash, edit, webfetch ... (the `*` covers them).
        for builtin in ["bash", "edit", "webfetch", "websearch", "read", "write", "task", "skill", "external_directory"] {
            assert!(rules.get(builtin).is_none(), "{builtin} must only be covered by the deny-all rule");
        }
        // The agent carries the same rules, is the default and is the only primary one.
        assert_eq!(v["default_agent"], "nexq");
        assert_eq!(v["agent"]["nexq"]["permission"], v["permission"]);
        assert_eq!(v["agent"]["nexq"]["mode"], "primary");
        assert_eq!(v["agent"]["nexq"]["prompt"], "You assist in a meeting.");
        assert_eq!(v["model"], "anthropic/claude-sonnet-4");
        // Title generation (a second model call with the first message) is off.
        assert_eq!(v["agent"]["title"]["disable"], true);
    }

    #[test]
    fn the_config_switches_everything_else_off_and_names_no_mcp_server() {
        let v: Value = serde_json::from_str(&config_content("", None, &PermissionPolicy::deny_all())).unwrap();
        assert_eq!(v["autoupdate"], false);
        assert_eq!(v["share"], "disabled");
        assert_eq!(v["snapshot"], false);
        assert_eq!(v["lsp"], false);
        assert_eq!(v["formatter"], false);
        assert_eq!(v["plugin"], json!([]));
        // The user's servers are not here and ours go in `session/new`: no MCP server, no secret, in this text.
        assert_eq!(v["mcp"], json!({}));
        assert_eq!(v["instructions"], json!([]));
        // A policy that allows nothing: the deny-all rule alone, and no model or prompt unless given.
        assert_eq!(v["permission"], json!({"*": "deny"}));
        assert!(v.get("model").is_none());
        assert!(v["agent"]["nexq"].get("prompt").is_none());
    }

    #[test]
    fn variable_syntax_in_the_prompt_cannot_read_files_or_environment_variables() {
        let hostile = "Notes: {file:C:\\Users\\a\\secret.txt} and {env:ANTHROPIC_API_KEY} and \"quotes\"\nnewline";
        let text = config_content("", Some(hostile), &PermissionPolicy::deny_all());
        // OpenCode substitutes in the raw text before it parses JSON: no `{file:` or `{env:` may be in it.
        assert!(!text.contains("{file:") && !text.contains("{env:"), "{text}");
        assert!(!text.contains("{env") && !text.contains("{file"));
        // After parsing, the prompt is the text as it was.
        let v: Value = serde_json::from_str(&text).unwrap();
        assert_eq!(v["agent"]["nexq"]["prompt"], hostile);
    }

    #[test]
    fn a_server_whose_name_starts_with_an_allowed_one_is_not_swept_in() {
        // `mira` is allowed as a whole, `mira_extra` is another server with nothing allowed.
        let p = PermissionPolicy::new(vec![McpToolRule::whole_server("mira")], vec![]).with_servers(&["mira".into(), "mira_extra".into()]);
        let text = config_content("", None, &p);
        let at = |needle: &str| text.find(needle).unwrap_or_else(|| panic!("{needle} in {text}"));
        assert!(at("\"mira_*\":\"allow\"") < at("\"mira_extra_*\":\"deny\""), "{text}");
        // A tool of that other server that is allowed comes after the refusal and wins.
        let both = PermissionPolicy::new(vec![McpToolRule::whole_server("mira"), McpToolRule::tool("mira_extra", "ok")], vec![]);
        let text = config_content("", None, &both);
        assert!(text.find("\"mira_extra_*\":\"deny\"").unwrap() < text.find("\"mira_extra_ok\":\"allow\"").unwrap(), "{text}");
    }

    #[test]
    fn tool_names_are_opencodes_sanitized_ones() {
        let p = PermissionPolicy::new(vec![McpToolRule::tool("my srv", "do.it")], vec![]);
        let v: Value = serde_json::from_str(&config_content("", None, &p)).unwrap();
        assert_eq!(v["permission"]["my_srv_do_it"], "allow");
        assert!(p.allows_opencode_call("my_srv_do_it"));
        assert!(!p.allows_opencode_call("my_srv_other"));
        assert!(!p.allows_opencode_call("bash"));
    }

    #[test]
    fn the_watch_recognises_allowed_calls_by_their_opencode_names() {
        let p = policy().with_servers(&["nexq_notes".into(), "mira".into(), "other".into()]);
        assert!(p.allows_opencode_call("nexq_notes_read_note"));
        assert!(p.allows_opencode_call("mira_kb_search"));
        // Denied, not listed, other servers, built-ins, the empty tool.
        assert!(!p.allows_opencode_call("mira_send_mail"));
        assert!(!p.allows_opencode_call("nexq_notes_write_note"));
        assert!(!p.allows_opencode_call("other_anything"));
        for builtin in ["bash", "read", "edit", "webfetch", "todowrite", "task", "nexq_notes_", ""] {
            assert!(!p.allows_opencode_call(builtin), "{builtin}");
        }
        assert!(!PermissionPolicy::deny_all().allows_opencode_call("nexq_notes_read_note"));
    }

    // ---- environment ------------------------------------------------------

    #[test]
    fn the_environment_isolates_config_and_turns_the_extras_off() {
        let root = Path::new("C:\\Data\\agent-opencode");
        let isolation = Isolation::in_dir(root);
        // Expected paths are joined the way the code joins them, so the test holds on every OS.
        let at = |leaf: &str| root.join(leaf).to_string_lossy().into_owned();
        // The same kind of password the spawner makes.
        let pw = uuid::Uuid::new_v4().to_string();
        let env = opencode_env(&isolation, "{}", &pw);
        let get = |k: &str| env.iter().find(|(key, _)| key == k).map(|(_, v)| v.as_str());
        assert_eq!(get("OPENCODE_CONFIG_CONTENT"), Some("{}"));
        for flag in [
            "OPENCODE_DISABLE_PROJECT_CONFIG",
            "OPENCODE_DISABLE_AUTOUPDATE",
            "OPENCODE_DISABLE_CLAUDE_CODE",
            "OPENCODE_DISABLE_EXTERNAL_SKILLS",
            "OPENCODE_PURE",
        ] {
            assert_eq!(get(flag), Some("1"), "{flag}");
        }
        // Config and home point at NexQ's empty folders; the data folder (auth.json) is not touched.
        assert_eq!(get("XDG_CONFIG_HOME"), Some(at("config").as_str()));
        assert_eq!(get("OPENCODE_TEST_HOME"), Some(at("home").as_str()));
        // The conversation (meeting text included) is kept in memory only: no database file anywhere.
        assert_eq!(get("OPENCODE_DB"), Some(":memory:"));
        assert!(get("XDG_DATA_HOME").is_none() && get("XDG_STATE_HOME").is_none() && get("XDG_CACHE_HOME").is_none());
        assert_eq!(get("OPENCODE_SERVER_PASSWORD"), Some(pw.as_str()));
        // The default plugins are the sign-in plugins of some providers: not switched off.
        assert!(get("OPENCODE_DISABLE_DEFAULT_PLUGINS").is_none());
        for key in ["OPENCODE_CONFIG", "OPENCODE_CONFIG_DIR", "OPENCODE_PERMISSION", "OPENCODE_EXPERIMENTAL"] {
            assert!(OPENCODE_ENV_REMOVE.contains(&key), "{key}");
            assert!(get(key).is_none(), "{key} is removed, not set");
        }
    }

    #[test]
    fn a_database_an_earlier_build_left_is_removed() {
        let root = std::env::temp_dir().join(format!("nexq-oc-legacy-{}", std::process::id()));
        std::fs::create_dir_all(&root).unwrap();
        for name in ["opencode.db", "opencode.db-wal", "opencode.db-shm"] {
            std::fs::write(root.join(name), "x").unwrap();
        }
        std::fs::write(root.join("keep.txt"), "x").unwrap();
        remove_legacy_database(&root);
        assert_eq!(std::fs::read_dir(&root).unwrap().count(), 1);
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn the_isolated_folders_are_created_empty_ones() {
        let root = std::env::temp_dir().join(format!("nexq-oc-iso-{}", std::process::id()));
        let isolation = Isolation::in_dir(&root);
        isolation.ensure();
        assert!(isolation.config_home.is_dir() && isolation.home.is_dir());
        assert_eq!(std::fs::read_dir(&isolation.config_home).unwrap().count(), 0);
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn the_arguments_start_acp_in_the_session_folder_and_nothing_else() {
        let args = opencode_args(Path::new("C:\\Sandbox\\acp-1"));
        assert_eq!(args, ["acp", "--print-logs", "--log-level", "ERROR", "--cwd", "C:\\Sandbox\\acp-1"]);
        // No secret and no config on the command line.
        assert!(args.iter().all(|a| !a.contains("OPENCODE") && !a.contains('{')));
    }

    #[test]
    fn a_failed_model_call_is_read_from_opencodes_error_log() {
        // Lines as OpenCode 1.19.6 prints them.
        let limit = r#"timestamp=2026-12-01T19:20:55.616Z level=ERROR run=d3f02b7e message="stream error" providerID=opencode modelID=big-pickle session.id=ses_1 small=false agent=nexq mode=primary error.error="AI_APICallError: Free usage limit reached. Free models work in OpenCode (https://opencode.ai); subscribe to OpenCode Go to keep going: https://opencode.ai/go""#;
        assert_eq!(
            stream_error(limit).as_deref(),
            Some("Free usage limit reached. Free models work in OpenCode (https://opencode.ai); subscribe to OpenCode Go to keep going: https://opencode.ai/go")
        );
        let upstream = r#"timestamp=x level=ERROR run=1 message="stream error" modelID=m error.error="AI_APICallError: Upstream request failed: say \"hi\"" tail=1"#;
        assert_eq!(stream_error(upstream).as_deref(), Some("Upstream request failed: say \"hi\""));
        // Not a failed call: another message, another level, or no reason.
        assert_eq!(stream_error(r#"level=ERROR message="failed to start mcp" error.error="x""#), None);
        assert_eq!(stream_error(r#"level=INFO message="stream error" error.error="x""#), None);
        assert_eq!(stream_error(r#"level=ERROR message="stream error" error.error="""#), None);
        assert_eq!(stream_error(r#"level=ERROR message="stream error" other=1"#), None);
        assert_eq!(stream_error("  code: -32603,"), None);
    }

    // ---- finding the program ------------------------------------------------

    fn temp(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("nexq-oc-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    const NPM_EXE_SHIM: &str = "@ECHO off\r\nGOTO start\r\n:find_dp0\r\nSET dp0=%~dp0\r\nEXIT /b\r\n:start\r\nSETLOCAL\r\nCALL :find_dp0\r\n\r\n\"%dp0%\\node_modules\\opencode-ai\\bin\\opencode.exe\"   %*\r\n";
    const NPM_NODE_SHIM: &str = "@ECHO off\r\nSET dp0=%~dp0\r\nIF EXIST \"%dp0%\\node.exe\" (\r\n  SET \"_prog=%dp0%\\node.exe\"\r\n) ELSE (\r\n  SET \"_prog=node\"\r\n)\r\nendLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & \"%_prog%\"  \"%dp0%\\node_modules\\opencode-ai\\bin\\opencode\" %*\r\n";

    #[test]
    fn a_shim_names_the_programs_it_runs_and_node_is_not_one() {
        let dir = Path::new("C:\\Users\\a\\AppData\\Roaming\\npm");
        assert_eq!(
            cmd_shim_targets(NPM_EXE_SHIM, dir),
            vec![PathBuf::from("C:\\Users\\a\\AppData\\Roaming\\npm\\node_modules\\opencode-ai\\bin\\opencode.exe")]
        );
        // The older layout: a node script; `node.exe` itself is skipped.
        assert_eq!(
            cmd_shim_targets(NPM_NODE_SHIM, dir),
            vec![PathBuf::from("C:\\Users\\a\\AppData\\Roaming\\npm\\node_modules\\opencode-ai\\bin\\opencode")]
        );
        assert!(cmd_shim_targets("@echo off\r\nnothing here", dir).is_empty());
    }

    #[test]
    fn an_npm_install_resolves_to_the_native_program_the_postinstall_step_left() {
        let npm = temp("npm");
        std::fs::write(npm.join("opencode.cmd"), NPM_EXE_SHIM).unwrap();
        let bin = npm.join("node_modules").join("opencode-ai").join("bin");
        std::fs::create_dir_all(&bin).unwrap();
        // Postinstall ran: the file is a real program.
        std::fs::write(bin.join("opencode.exe"), b"MZ\x90\x00 native").unwrap();
        assert_eq!(resolve_program(&npm.join("opencode.cmd")), Some(bin.join("opencode.exe")));
        // Postinstall did not run (pnpm, --ignore-scripts): a text stub is not a program ...
        std::fs::write(bin.join("opencode.exe"), "echo \"opencode-ai's postinstall script was not run.\"").unwrap();
        assert_eq!(resolve_program(&npm.join("opencode.cmd")), None);
        // ... but the platform package next to it is.
        // (the package name carries the CPU: x64 or arm64, so take it from the code's own list)
        let package_modules = npm.join("node_modules").join("opencode-ai").join("node_modules");
        let platform_exe = platform_packages(&package_modules).remove(0);
        std::fs::create_dir_all(platform_exe.parent().unwrap()).unwrap();
        std::fs::write(&platform_exe, b"MZ native").unwrap();
        assert_eq!(resolve_program(&npm.join("opencode.cmd")), Some(platform_exe));
        // npm never makes a program of the cmd file, and a missing shim is nothing.
        assert_eq!(resolve_program(&npm.join("missing.cmd")), None);
        assert_eq!(resolve_program(&npm.join("opencode")), None);
        let _ = std::fs::remove_dir_all(&npm);
    }

    #[test]
    fn a_scoop_shim_is_followed_to_the_app_and_a_plain_exe_is_itself() {
        let root = temp("scoop");
        let shims = root.join("shims");
        let app = root.join("apps").join("opencode").join("current");
        std::fs::create_dir_all(&shims).unwrap();
        std::fs::create_dir_all(&app).unwrap();
        std::fs::write(shims.join("opencode.exe"), b"MZ shim").unwrap();
        std::fs::write(app.join("opencode.exe"), b"MZ app").unwrap();
        std::fs::write(shims.join("opencode.shim"), format!("path = \"{}\"\r\n", app.join("opencode.exe").display())).unwrap();
        assert_eq!(resolve_program(&shims.join("opencode.exe")), Some(app.join("opencode.exe")));
        // No .shim file (or one that names a missing file): the exe is the program.
        std::fs::remove_file(shims.join("opencode.shim")).unwrap();
        assert_eq!(resolve_program(&shims.join("opencode.exe")), Some(shims.join("opencode.exe")));
        assert_eq!(resolve_program(&app.join("gone.exe")), None);
        assert_eq!(scoop_shim_target("# x\npath = \"C:\\a b\\opencode.exe\"\n"), Some(PathBuf::from("C:\\a b\\opencode.exe")));
        assert_eq!(scoop_shim_target("args = x"), None);
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn the_search_goes_down_path_first_then_the_install_folders() {
        let home = temp("home");
        let dirs = Dirs { home: Some(home.clone()), ..Default::default() };
        // Not on PATH, but in the install script's folder.
        let installed = home.join(".opencode").join("bin");
        std::fs::create_dir_all(&installed).unwrap();
        std::fs::write(installed.join("opencode.exe"), b"MZ").unwrap();
        assert_eq!(find_opencode_in(vec![], &dirs), Some(installed.join("opencode.exe")));
        // PATH wins when it has one; a PATH entry that is no program is skipped.
        let other = temp("path");
        std::fs::write(other.join("opencode.exe"), b"MZ").unwrap();
        assert_eq!(find_opencode_in(vec![other.join("opencode.exe")], &dirs), Some(other.join("opencode.exe")));
        assert_eq!(find_opencode_in(vec![other.join("nothing.exe")], &dirs), Some(installed.join("opencode.exe")));
        assert_eq!(find_opencode_in(vec![], &Dirs::default()), None);
        // The folders an installer may use are all searched.
        let list = Dirs {
            home: Some("C:\\u".into()),
            appdata: Some("C:\\u\\AppData\\Roaming".into()),
            local_appdata: Some("C:\\u\\AppData\\Local".into()),
            scoop: Some("D:\\scoop".into()),
        }
        .known();
        let shown: Vec<String> = list.iter().map(|p| p.to_string_lossy().replace('/', "\\")).collect();
        for want in [
            "C:\\u\\.opencode\\bin\\opencode.exe",
            "D:\\scoop\\apps\\opencode\\current\\opencode.exe",
            "C:\\u\\.bun\\bin\\opencode.exe",
            "C:\\u\\AppData\\Roaming\\npm\\opencode.cmd",
        ] {
            assert!(shown.contains(&want.to_string()), "{want} in {shown:?}");
        }
        let _ = std::fs::remove_dir_all(&home);
        let _ = std::fs::remove_dir_all(&other);
    }

    // ---- sign-in and models ---------------------------------------------------

    #[test]
    fn auth_json_gives_provider_names_only() {
        let text = r#"{"anthropic":{"type":"oauth","refresh":"R3FRESH","access":"4CCESS","expires":1},
            "openai":{"type":"api","key":"sk-secret"},"https://corp.example/":{"type":"wellknown","key":"K","token":"T"},"junk":3}"#;
        let ids = auth_providers(text);
        assert_eq!(ids, vec!["anthropic", "https://corp.example", "openai"]);
        assert!(ids.iter().all(|i| !i.contains("secret") && !i.contains("R3FRESH")));
        assert!(auth_providers("not json").is_empty());
        assert!(auth_providers("[]").is_empty());
        assert!(auth_providers("{}").is_empty());
    }

    fn models(ids: &[&str]) -> Vec<(String, String)> {
        ids.iter().map(|id| (id.to_string(), format!("N {id}"))).collect()
    }

    #[test]
    fn without_a_provider_account_only_free_models_show_and_that_is_signed_out() {
        let only_free = models(&["opencode/big-pickle", "opencode/free-two"]);
        assert_eq!(login_from(&only_free, &[]), OpenCodeLogin::SignedOut);
        // An account or a key in auth.json, or a model of another provider (a key in the environment).
        assert_eq!(login_from(&only_free, &["anthropic".into()]), OpenCodeLogin::SignedIn);
        assert_eq!(login_from(&models(&["opencode/big-pickle", "openai/gpt-x"]), &[]), OpenCodeLogin::SignedIn);
        assert_eq!(login_from(&[], &[]), OpenCodeLogin::SignedOut);
        // A key for OpenCode Zen is not a login NexQ can use (it never runs those models).
        assert_eq!(login_from(&only_free, &["opencode".into()]), OpenCodeLogin::SignedOut);
        assert_eq!(login_from(&only_free, &["opencode".into(), "anthropic".into()]), OpenCodeLogin::SignedIn);
    }

    #[test]
    fn free_cloud_models_are_not_offered_and_an_environment_key_says_it_bills() {
        let list = models(&["opencode/big-pickle", "anthropic/claude-x", "openai/gpt-x"]);
        let catalog = catalog_models(&list, &["anthropic".into()], &HashMap::new());
        let values: Vec<&str> = catalog.iter().map(|m| m.value.as_str()).collect();
        assert_eq!(values, ["anthropic/claude-x", "openai/gpt-x"], "no free model, whatever else is listed");
        // anthropic is signed in (auth.json); openai is there because of a key in the environment.
        assert_eq!(catalog[0].description, "");
        assert_eq!(catalog[1].description, ENV_KEY_NOTE);
        assert!(ENV_KEY_NOTE.contains("per use") && !ENV_KEY_NOTE.contains(char::from_u32(0x2014).unwrap()));
        assert!(catalog.iter().all(|m| !m.supports_effort && m.effort_levels.is_empty()));
        // Only free ones listed and nothing signed in: an empty catalog.
        assert!(catalog_models(&models(&["opencode/big-pickle"]), &[], &HashMap::new()).is_empty());
        // Not even with a key for OpenCode Zen: its free tier cannot be told from the paid one.
        assert!(catalog_models(&models(&["opencode/big-pickle"]), &["opencode".into()], &HashMap::new()).is_empty());
        assert!(is_opencode_hosted("opencode/big-pickle") && !is_opencode_hosted("openai/opencode"));
        assert!(is_free_cloud_model("opencode/x", &[]) && !is_free_cloud_model("opencode/x", &["opencode".into()]));
        assert!(!is_free_cloud_model("openai/opencode", &[]), "only the provider part counts");
    }

    const MODELS_VERBOSE: &str = include_str!("testdata/opencode_models_verbose.txt");

    #[test]
    fn the_models_listing_says_which_models_read_images() {
        let support = parse_image_support(MODELS_VERBOSE);
        assert_eq!(support.get("opencode/deepseek-v4.1-flash-free"), Some(&true));
        assert_eq!(support.get("opencode/beam-free"), Some(&false));
        assert_eq!(support.len(), 2);
        // Windows line endings, noise before the first block and a block that does not parse.
        let crlf = format!("INFO starting\r\n{}", MODELS_VERBOSE.replace('\n', "\r\n"));
        assert_eq!(parse_image_support(&crlf), support);
        let broken = "a/b\n{\n  \"capabilities\": {\n}\nc/d\n{\n  \"capabilities\": {\"input\": {\"image\": true}}\n}\n";
        let found = parse_image_support(broken);
        assert!(!found.contains_key("a/b"), "a block that does not parse says nothing");
        assert_eq!(found.get("c/d"), Some(&true));
        // A block with no image field says nothing: never read as "no".
        assert!(parse_image_support("x/y\n{\n  \"capabilities\": {}\n}\n").is_empty());
        assert!(parse_image_support("").is_empty());
    }

    #[test]
    fn the_catalog_carries_what_each_model_says_about_images_and_nothing_else() {
        let list = models(&["anthropic/claude-x", "openai/gpt-text", "google/gemini-y/high", "other/unknown"]);
        let images: HashMap<String, bool> =
            [("anthropic/claude-x", true), ("openai/gpt-text", false), ("google/gemini-y", true)].iter().map(|(k, v)| (k.to_string(), *v)).collect();
        let catalog = catalog_models(&list, &["anthropic".into(), "openai".into(), "google".into()], &images);
        let says: Vec<Option<bool>> = catalog.iter().map(|m| m.takes_images).collect();
        assert_eq!(says, [Some(true), Some(false), Some(true), None], "a variant counts for its model; a model the listing lacks says nothing");
    }

    #[test]
    fn the_failed_call_text_has_one_source() {
        let text = no_answer_error("OpenCode", "Free usage limit reached.");
        assert_eq!(text, "OpenCode could not get an answer from the model: Free usage limit reached.");
        assert!(is_cap_turn_error(&text));
        assert!(!is_cap_turn_error(&no_answer_error("Antigravity", "Free usage limit reached.")));
    }

    #[test]
    fn the_picked_model_is_also_the_small_model_so_background_calls_stay_on_it() {
        let with = config_content("anthropic/claude-sonnet-4", None, &policy());
        let v: Value = serde_json::from_str(&with).unwrap();
        assert_eq!(v["model"], "anthropic/claude-sonnet-4");
        assert_eq!(v["small_model"], "anthropic/claude-sonnet-4");
        // No model picked: neither is set (the session is refused before anything is sent).
        let without: Value = serde_json::from_str(&config_content("", None, &policy())).unwrap();
        assert!(without.get("model").is_none() && without.get("small_model").is_none());
    }

    #[test]
    fn a_usage_cap_is_told_from_a_passing_failure() {
        for cap in [
            "Free usage limit reached. Free models work in OpenCode.",
            "You exceeded your current quota, please check your plan and billing details.",
            "Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits.",
            "Payment required",
            "Insufficient quota: you have run out of credits",
        ] {
            assert!(is_usage_cap(cap), "{cap}");
        }
        // What the providers really say for a rate limit or an overload: retried, so waited for,
        // even when the same message mentions billing, a payment method or a quota.
        for passing in [
            "Rate limit reached for model `llama-3.3-70b` in organization `org_x` service tier `on_demand` on tokens per minute (TPM): Limit 12000, Used 11000, Requested 3000. Please try again in 3s. Need more tokens? Upgrade to Dev Tier today at https://console.groq.com/settings/billing",
            "Rate limit reached for gpt-4o in organization org-x on requests per min (RPM): Limit 3, Used 3, Requested 1. Please try again in 20s. You can increase your rate limit by adding a payment method to your account at https://platform.openai.com/account/billing.",
            "You exceeded your current quota, please check your plan and billing details. * Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: 15 Please retry in 41.5s.",
            "rate_limit_error: This request would exceed the rate limit for your organization (x) of 40,000 input tokens per minute.",
            "overloaded_error: Overloaded",
            "Upstream request failed: Model is unavailable.",
            "Insufficient capacity, try again later",
            "Service Unavailable",
        ] {
            assert!(!is_usage_cap(passing), "{passing}");
        }
        // A long wait is not short: a quota that resets in an hour is a cap.
        assert!(is_usage_cap("You exceeded your current quota. Please retry in 2h"));
        assert!(is_usage_cap("Quota exhausted, try again in 5m"));
        assert_eq!(retry_after_seconds("Please retry in 41.5s."), Some(41.5));
        assert_eq!(retry_after_seconds("try again in 250ms"), Some(0.25));
        assert_eq!(retry_after_seconds("no hint here"), None);
    }

    #[test]
    fn a_background_call_that_failed_is_not_the_turns_error() {
        let big = r#"level=ERROR message="stream error" providerID=opencode modelID=m session.id=ses_1 small=true agent=title error.error="AI_APICallError: Free usage limit reached.""#;
        assert_eq!(stream_error(big), None);
        assert!(stream_error(&big.replace("small=true", "small=false")).is_some());
    }
}
