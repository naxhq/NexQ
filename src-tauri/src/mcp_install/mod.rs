//! Adding NexQ's meetings server (`nexq.exe --mcp`) to other AI apps, and
//! taking it out again: Claude Desktop, Claude Code, Cursor, Codex and
//! OpenCode.
//!
//! Rules this module keeps (the UI only calls it from a button that showed the
//! path first):
//! - the file is merged, never replaced: every other entry, comment and the
//!   formatting stay as they were ([`jsonc`] for JSON and JSONC, `toml_edit`
//!   for Codex's TOML);
//! - a file that can't be read as its format is left alone (the error says so
//!   and the UI offers the config to copy);
//! - a timestamped backup is written next to a file before it changes;
//! - installing twice changes nothing the second time; removing takes out
//!   only NexQ's own entry;
//! - Claude Code and Codex are asked through their own command when it
//!   exists (`claude mcp add --scope user`, `codex mcp add`), and their file
//!   is edited directly when it does not.
//!
//! Every path comes from [`Env`] and the CLIs from [`Cli`], so tests run on a
//! temporary folder and never touch a real configuration.

pub mod jsonc;

use serde::Serialize;
use serde_json::{json, Value};
use std::path::{Path, PathBuf};

/// The name the server has in every app's configuration.
pub const SERVER_NAME: &str = "nexq";
/// The argument that makes `nexq.exe` run as the meetings server.
pub const MCP_ARG: &str = "--mcp";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum App {
    ClaudeDesktop,
    ClaudeCode,
    Cursor,
    Codex,
    OpenCode,
}

pub const ALL_APPS: [App; 5] = [App::ClaudeDesktop, App::ClaudeCode, App::Cursor, App::Codex, App::OpenCode];

impl App {
    pub fn id(self) -> &'static str {
        match self {
            App::ClaudeDesktop => "claude_desktop",
            App::ClaudeCode => "claude_code",
            App::Cursor => "cursor",
            App::Codex => "codex",
            App::OpenCode => "opencode",
        }
    }

    pub fn name(self) -> &'static str {
        match self {
            App::ClaudeDesktop => "Claude Desktop",
            App::ClaudeCode => "Claude Code",
            App::Cursor => "Cursor",
            App::Codex => "Codex",
            App::OpenCode => "OpenCode",
        }
    }

    pub fn from_id(id: &str) -> Option<App> {
        ALL_APPS.into_iter().find(|a| a.id() == id)
    }

    fn format(self) -> Format {
        if self == App::Codex {
            Format::Toml
        } else {
            Format::Json
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Format {
    Json,
    Toml,
}

/// Where the apps keep their files.
#[derive(Debug, Clone)]
pub struct Env {
    pub home: PathBuf,
    pub appdata: Option<PathBuf>,
    pub local_appdata: Option<PathBuf>,
    pub xdg_config_home: Option<PathBuf>,
    pub codex_home: Option<PathBuf>,
}

impl Env {
    pub fn current() -> Self {
        let var = |name: &str| std::env::var_os(name).filter(|v| !v.is_empty()).map(PathBuf::from);
        Env {
            home: var("USERPROFILE").or_else(|| var("HOME")).unwrap_or_else(std::env::temp_dir),
            appdata: var("APPDATA"),
            local_appdata: var("LOCALAPPDATA"),
            xdg_config_home: var("XDG_CONFIG_HOME"),
            codex_home: var("CODEX_HOME"),
        }
    }

    /// The private folder of Claude Desktop from the Microsoft Store (MSIX),
    /// `%LOCALAPPDATA%\Packages\Claude_<id>`, when it is installed.
    pub fn claude_desktop_msix(&self) -> Option<PathBuf> {
        let packages = self.local_appdata.clone()?.join("Packages");
        std::fs::read_dir(packages)
            .ok()?
            .filter_map(Result::ok)
            .filter(|e| e.file_name().to_string_lossy().starts_with("Claude_") && e.path().is_dir())
            .map(|e| e.path())
            .min()
    }

    /// Why NexQ doesn't edit `app`'s file here, when it doesn't. The Store
    /// build of Claude Desktop runs from a package whose `%APPDATA%` is
    /// redirected into `LocalCache\Roaming`, and reports disagree on which of
    /// the two files it reads (anthropics/claude-code issue 26073: "Edit Config"
    /// opens the `%APPDATA%` one, which fresh installs ignore; the redirected
    /// one is read by some builds and is empty on others). A write to either
    /// could silently do nothing, so the config is offered to copy instead.
    pub fn manual_only_reason(&self, app: App) -> Option<String> {
        if app != App::ClaudeDesktop {
            return None;
        }
        let package = self.claude_desktop_msix()?;
        Some(format!(
            "Claude Desktop from the Microsoft Store keeps its settings in a private folder ({}) and it isn't clear which config file it reads, so NexQ left it as it is. Copy the config and add it in Claude Desktop under Settings, Developer, Edit Config.",
            package.display()
        ))
    }

    /// The file NexQ's entry lives in for `app`.
    pub fn config_path(&self, app: App) -> PathBuf {
        match app {
            App::ClaudeDesktop => self
                .appdata
                .clone()
                .unwrap_or_else(|| self.home.join("AppData").join("Roaming"))
                .join("Claude")
                .join("claude_desktop_config.json"),
            App::ClaudeCode => self.home.join(".claude.json"),
            App::Cursor => self.home.join(".cursor").join("mcp.json"),
            App::Codex => self.codex_home.clone().unwrap_or_else(|| self.home.join(".codex")).join("config.toml"),
            App::OpenCode => {
                let dir = self.xdg_config_home.clone().unwrap_or_else(|| self.home.join(".config")).join("opencode");
                // The file the user already has (`.jsonc` first), else a new `.json`.
                ["opencode.jsonc", "opencode.json"]
                    .iter()
                    .map(|n| dir.join(n))
                    .find(|p| p.is_file())
                    .unwrap_or_else(|| dir.join("opencode.json"))
            }
        }
    }
}

/// An app's own command line, for the apps that have one for this.
pub trait Cli {
    /// The program (and arguments that go before ours) for `app`, if installed.
    fn find(&self, app: App) -> Option<(PathBuf, Vec<String>)>;
    /// Run it with `args`.
    fn run(&self, program: &(PathBuf, Vec<String>), args: &[String]) -> Result<(), String>;
}

/// The real command lines.
pub struct SystemCli;

impl Cli for SystemCli {
    fn find(&self, app: App) -> Option<(PathBuf, Vec<String>)> {
        use crate::llm::cli_agent::{status::find_binary, CliAgentKind};
        match app {
            App::ClaudeCode => find_binary(CliAgentKind::Claude),
            App::Codex => find_binary(CliAgentKind::Codex),
            _ => None,
        }
    }

    fn run(&self, program: &(PathBuf, Vec<String>), args: &[String]) -> Result<(), String> {
        use std::process::{Command, Stdio};
        use std::time::{Duration, Instant};
        let mut cmd = Command::new(&program.0);
        cmd.args(&program.1).args(args).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
        }
        let mut child = cmd.spawn().map_err(|e| format!("couldn't start {}: {e}", program.0.display()))?;
        let deadline = Instant::now() + Duration::from_secs(30);
        let status = loop {
            match child.try_wait() {
                Ok(Some(s)) => break s,
                Ok(None) if Instant::now() < deadline => std::thread::sleep(Duration::from_millis(50)),
                Ok(None) => {
                    let _ = child.kill();
                    return Err("it didn't finish in 30 seconds".into());
                }
                Err(e) => return Err(e.to_string()),
            }
        };
        if status.success() {
            return Ok(());
        }
        let mut text = String::new();
        for mut pipe in [child.stderr.take().map(|p| Box::new(p) as Box<dyn std::io::Read>), child.stdout.take().map(|p| Box::new(p) as Box<dyn std::io::Read>)].into_iter().flatten() {
            let mut buf = String::new();
            let _ = pipe.read_to_string(&mut buf);
            text.push_str(buf.trim());
            text.push(' ');
        }
        let text = text.trim();
        Err(if text.is_empty() { format!("it stopped with {status}") } else { text.chars().take(300).collect() })
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum EntryState {
    NotInstalled,
    /// NexQ's entry is there and starts this `nexq.exe`.
    Installed,
    /// An entry named `nexq` is there but starts something else (NexQ moved).
    Different,
}

/// What the settings page shows for one app.
#[derive(Debug, Clone, Serialize)]
pub struct AppStatus {
    pub id: &'static str,
    pub name: &'static str,
    /// The file that would change.
    pub path: String,
    pub file_exists: bool,
    pub state: EntryState,
    /// "cli" (the app's own command) or "file" (the file is edited).
    pub method: &'static str,
    /// Why the file can't be changed (not valid JSON/TOML), if so.
    pub problem: Option<String>,
    /// What kind of problem it is, so the page needs no text matching:
    /// `Unparseable` (the file can't be read or isn't valid) or `StoreUnknown`
    /// (the Store build of Claude Desktop, whose live config folder is unknown).
    /// `None` exactly when `problem` is `None`.
    pub problem_kind: Option<ProblemKind>,
}

/// The kind of problem an [`AppStatus`] reports (`problem_kind` on the wire).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, serde::Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ProblemKind {
    /// The app's config file can't be read or isn't valid JSON/TOML: NexQ left it alone.
    Unparseable,
    /// The Store build of Claude Desktop: no live config folder was found, so the config is copied by hand.
    StoreUnknown,
}

/// What an install or remove did.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Change {
    pub changed: bool,
    pub path: String,
    pub backup: Option<String>,
    pub method: &'static str,
}

// ---- reading an entry ----------------------------------------------------

fn same_path(a: &str, b: &str) -> bool {
    let norm = |s: &str| s.replace('/', "\\").to_lowercase();
    norm(a) == norm(b)
}

fn state_of(command: Option<String>, args: Vec<String>, exe: &str) -> EntryState {
    match command {
        None => EntryState::NotInstalled,
        Some(c) if same_path(&c, exe) && args == [MCP_ARG] => EntryState::Installed,
        Some(_) => EntryState::Different,
    }
}

/// The state of NexQ's entry in the file's text. Err: the text can't be read as its format.
fn read_state(app: App, text: &str, exe: &str) -> Result<EntryState, String> {
    match app.format() {
        Format::Toml => {
            let doc: toml_edit::DocumentMut = text.parse().map_err(|e| format!("not valid TOML: {e}"))?;
            let entry = doc.get("mcp_servers").and_then(|s| s.get(SERVER_NAME));
            let command = entry.and_then(|e| e.get("command")).and_then(|c| c.as_str()).map(str::to_string);
            let args = entry
                .and_then(|e| e.get("args"))
                .and_then(|a| a.as_array())
                .map(|a| a.iter().filter_map(|v| v.as_str().map(str::to_string)).collect())
                .unwrap_or_default();
            Ok(state_of(command, args, exe))
        }
        Format::Json => {
            let (command, args) = if app == App::OpenCode {
                let entry = [json_entry(text, &["mcp", "servers", SERVER_NAME])?, json_entry(text, &["mcp", SERVER_NAME])?]
                    .into_iter()
                    .flatten()
                    .next();
                let list: Vec<String> = entry
                    .as_ref()
                    .and_then(|e| e.get("command"))
                    .and_then(|c| c.as_array())
                    .map(|a| a.iter().filter_map(|v| v.as_str().map(str::to_string)).collect())
                    .unwrap_or_default();
                let mut it = list.into_iter();
                (it.next(), it.collect())
            } else {
                let entry = json_entry(text, &["mcpServers", SERVER_NAME])?;
                let command = entry.as_ref().and_then(|e| e.get("command")).and_then(|c| c.as_str()).map(str::to_string);
                let args = entry
                    .as_ref()
                    .and_then(|e| e.get("args"))
                    .and_then(|a| a.as_array())
                    .map(|a| a.iter().filter_map(|v| v.as_str().map(str::to_string)).collect())
                    .unwrap_or_default();
                (command, args)
            };
            Ok(state_of(command, args, exe))
        }
    }
}

fn json_entry(text: &str, path: &[&str]) -> Result<Option<Value>, String> {
    jsonc::get(text, path).map_err(|e| format!("not valid JSON: {e}"))
}

// ---- editing the text ----------------------------------------------------

/// The entry as a JSON app wants it, and where it goes.
fn json_target(app: App, text: &str, exe: &str) -> Result<(Vec<&'static str>, Value), String> {
    Ok(match app {
        App::ClaudeCode => (vec!["mcpServers", SERVER_NAME], json!({ "type": "stdio", "command": exe, "args": [MCP_ARG], "env": {} })),
        App::OpenCode => {
            // The newer layout when the file already uses `mcp.servers`, else the long-standing one.
            let v2 = matches!(json_entry(text, &["mcp", "servers"])?, Some(Value::Object(_)));
            if v2 {
                (vec!["mcp", "servers", SERVER_NAME], json!({ "type": "local", "command": [exe, MCP_ARG] }))
            } else {
                (vec!["mcp", SERVER_NAME], json!({ "type": "local", "command": [exe, MCP_ARG], "enabled": true }))
            }
        }
        _ => (vec!["mcpServers", SERVER_NAME], json!({ "command": exe, "args": [MCP_ARG] })),
    })
}

/// A file that used `\r\n` keeps it where the edit added lines.
fn keep_line_ends(old: &str, new: String) -> String {
    if old.contains("\r\n") {
        new.replace("\r\n", "\n").replace('\n', "\r\n")
    } else {
        new
    }
}

fn add_entry(app: App, text: &str, exe: &str) -> Result<String, String> {
    match app.format() {
        Format::Json => {
            let (path, value) = json_target(app, text, exe)?;
            let new = jsonc::set(text, &path, &value)?;
            Ok(keep_line_ends(text, new))
        }
        Format::Toml => {
            use toml_edit::{value, Array, DocumentMut, Item, Table};
            let mut doc: DocumentMut = text.parse().map_err(|e| format!("not valid TOML: {e}"))?;
            if doc.get("mcp_servers").is_none() {
                let mut t = Table::new();
                t.set_implicit(true);
                doc.insert("mcp_servers", Item::Table(t));
            }
            let servers = doc["mcp_servers"].as_table_mut().ok_or("`mcp_servers` is not a table")?;
            if servers.get(SERVER_NAME).is_none() {
                servers.insert(SERVER_NAME, Item::Table(Table::new()));
            }
            let entry = servers[SERVER_NAME].as_table_mut().ok_or("`mcp_servers.nexq` is not a table")?;
            entry.insert("command", value(exe));
            let mut args = Array::new();
            args.push(MCP_ARG);
            entry.insert("args", value(args));
            Ok(keep_line_ends(text, doc.to_string()))
        }
    }
}

fn drop_entry(app: App, text: &str) -> Result<String, String> {
    match app.format() {
        Format::Json => {
            let paths: Vec<Vec<&str>> = if app == App::OpenCode {
                vec![vec!["mcp", "servers", SERVER_NAME], vec!["mcp", SERVER_NAME]]
            } else {
                vec![vec!["mcpServers", SERVER_NAME]]
            };
            let mut out = text.to_string();
            for path in paths {
                out = jsonc::remove(&out, &path)?;
            }
            Ok(out)
        }
        Format::Toml => {
            let mut doc: toml_edit::DocumentMut = text.parse().map_err(|e| format!("not valid TOML: {e}"))?;
            let Some(servers) = doc.get_mut("mcp_servers").and_then(|s| s.as_table_mut()) else { return Ok(text.to_string()) };
            if servers.remove(SERVER_NAME).is_none() {
                return Ok(text.to_string());
            }
            if servers.is_empty() {
                doc.remove("mcp_servers");
            }
            Ok(keep_line_ends(text, doc.to_string()))
        }
    }
}

// ---- files ---------------------------------------------------------------

fn read_file(path: &Path) -> Result<Option<String>, String> {
    match std::fs::read(path) {
        Ok(bytes) => String::from_utf8(bytes).map(Some).map_err(|_| format!("{} isn't text NexQ can read", path.display())),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(format!("couldn't read {}: {e}", path.display())),
    }
}

/// A copy next to the file, named with the time (`config.json.nexq-backup-20261201-101500`).
fn backup(path: &Path, stamp: &str) -> Result<PathBuf, String> {
    let name = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    let mut target = path.with_file_name(format!("{name}.nexq-backup-{stamp}"));
    let mut n = 1;
    while target.exists() {
        target = path.with_file_name(format!("{name}.nexq-backup-{stamp}-{n}"));
        n += 1;
    }
    std::fs::copy(path, &target).map_err(|e| format!("couldn't back up {}: {e}", path.display()))?;
    Ok(target)
}

/// The file whole or not at all: a temporary file next to it, then a rename.
fn write_file(path: &Path, text: &str) -> Result<(), String> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).map_err(|e| format!("couldn't create {}: {e}", dir.display()))?;
    }
    let name = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    let tmp = path.with_file_name(format!("{name}.nexq-tmp"));
    std::fs::write(&tmp, text).map_err(|e| format!("couldn't write {}: {e}", path.display()))?;
    std::fs::rename(&tmp, path).map_err(|e| {
        let _ = std::fs::remove_file(&tmp);
        format!("couldn't write {}: {e}", path.display())
    })
}

fn exe_str(exe: &Path) -> String {
    exe.to_string_lossy().into_owned()
}

fn unreadable(path: &Path, why: &str) -> String {
    format!("{} can't be changed safely: {why}. NexQ left it as it is. Copy the config and add it yourself.", path.display())
}

/// The current state of every app.
pub fn status_all(env: &Env, cli: &dyn Cli, exe: &Path) -> Vec<AppStatus> {
    ALL_APPS.iter().map(|app| status(*app, env, cli, exe)).collect()
}

pub fn status(app: App, env: &Env, cli: &dyn Cli, exe: &Path) -> AppStatus {
    let path = env.config_path(app);
    if let Some(reason) = env.manual_only_reason(app) {
        return AppStatus {
            id: app.id(),
            name: app.name(),
            path: path.display().to_string(),
            file_exists: path.is_file(),
            state: EntryState::NotInstalled,
            method: "file",
            problem: Some(reason),
            problem_kind: Some(ProblemKind::StoreUnknown),
        };
    }
    let (text, read_problem) = match read_file(&path) {
        Ok(t) => (t, None),
        Err(e) => (None, Some(e)),
    };
    let (state, problem) = match (&text, read_problem) {
        (_, Some(e)) => (EntryState::NotInstalled, Some(e)),
        (None, None) => (EntryState::NotInstalled, None),
        (Some(t), None) => match read_state(app, t, &exe_str(exe)) {
            Ok(s) => (s, None),
            Err(e) => (EntryState::NotInstalled, Some(unreadable(&path, &e))),
        },
    };
    let problem_kind = problem.as_ref().map(|_| ProblemKind::Unparseable);
    AppStatus {
        id: app.id(),
        name: app.name(),
        path: path.display().to_string(),
        file_exists: text.is_some(),
        state,
        method: if cli.find(app).is_some() { "cli" } else { "file" },
        problem,
        problem_kind,
    }
}

/// Add NexQ to `app`. `stamp` names the backup.
pub fn install(app: App, env: &Env, cli: &dyn Cli, exe: &Path, stamp: &str) -> Result<Change, String> {
    change(app, env, cli, exe, stamp, true)
}

/// Take NexQ out of `app`.
pub fn remove(app: App, env: &Env, cli: &dyn Cli, exe: &Path, stamp: &str) -> Result<Change, String> {
    change(app, env, cli, exe, stamp, false)
}

fn change(app: App, env: &Env, cli: &dyn Cli, exe: &Path, stamp: &str, add: bool) -> Result<Change, String> {
    if let Some(reason) = env.manual_only_reason(app) {
        return Err(reason);
    }
    let path = env.config_path(app);
    let exe_s = exe_str(exe);
    let old = read_file(&path)?;
    // The file has to be readable as its format before anything is touched.
    let state = match &old {
        Some(text) => read_state(app, text, &exe_s).map_err(|e| unreadable(&path, &e))?,
        None => EntryState::NotInstalled,
    };
    let program = cli.find(app);
    let method = if program.is_some() { "cli" } else { "file" };
    let done = |changed: bool, backup: Option<PathBuf>| Change {
        changed,
        path: path.display().to_string(),
        backup: backup.map(|b| b.display().to_string()),
        method,
    };

    if add && state == EntryState::Installed {
        return Ok(done(false, None));
    }
    if !add && state == EntryState::NotInstalled {
        return Ok(done(false, None));
    }

    let backed_up = if old.is_some() { Some(backup(&path, stamp)?) } else { None };

    if let Some(program) = program {
        let (name, ours) = (SERVER_NAME.to_string(), exe_s.clone());
        let (remove_args, add_args): (Vec<String>, Vec<String>) = match app {
            App::ClaudeCode => (
                ["mcp", "remove", "--scope", "user", &name].map(String::from).to_vec(),
                ["mcp", "add", "--scope", "user", &name, "--", &ours, MCP_ARG].map(String::from).to_vec(),
            ),
            _ => (
                ["mcp", "remove", &name].map(String::from).to_vec(),
                ["mcp", "add", &name, "--", &ours, MCP_ARG].map(String::from).to_vec(),
            ),
        };
        if state == EntryState::Different || !add {
            cli.run(&program, &remove_args).map_err(|e| format!("{} didn't take the change: {e}", app.name()))?;
        }
        if add {
            cli.run(&program, &add_args).map_err(|e| format!("{} didn't take the change: {e}", app.name()))?;
        }
        // Look at the file again: the command ran, but is the entry what we meant?
        let after = read_file(&path)?.unwrap_or_default();
        let now = read_state(app, &after, &exe_s).map_err(|e| unreadable(&path, &e))?;
        let ok = if add { now == EntryState::Installed } else { now == EntryState::NotInstalled };
        if !ok {
            return Err(format!("{} ran the command, but its file {} doesn't show the change.", app.name(), path.display()));
        }
        return Ok(done(true, backed_up));
    }

    let text = old.unwrap_or_default();
    let new = if add {
        // An entry that starts something else is replaced, wherever in the file it is.
        let base = if state == EntryState::Different { drop_entry(app, &text) } else { Ok(text.clone()) };
        base.and_then(|b| add_entry(app, &b, &exe_s))
    } else {
        drop_entry(app, &text)
    }
    .map_err(|e| unreadable(&path, &e))?;
    if new == text {
        return Ok(done(false, backed_up));
    }
    write_file(&path, &new)?;
    Ok(done(true, backed_up))
}

/// The JSON to copy into any app that takes `mcpServers`.
pub fn copy_config(exe: &Path) -> String {
    let v = json!({ "mcpServers": { SERVER_NAME: { "command": exe_str(exe), "args": [MCP_ARG] } } });
    serde_json::to_string_pretty(&v).unwrap_or_default()
}

#[cfg(test)]
mod tests;
