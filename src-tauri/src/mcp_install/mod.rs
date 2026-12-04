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

use crate::user_error::UserError;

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

    /// The Store (MSIX) package of Claude Desktop, `%LOCALAPPDATA%\Packages\Claude_<id>`, when it is
    /// installed. The name has to look like a package family name (`Claude_` and lowercase letters or
    /// digits) and the folder must be a real folder, not a junction or link, so nothing outside the
    /// package is reached through a name that only looks like Claude's.
    pub fn claude_desktop_msix(&self) -> Option<PathBuf> {
        let packages = self.local_appdata.clone()?.join("Packages");
        std::fs::read_dir(&packages)
            .ok()?
            .filter_map(Result::ok)
            .filter(|e| is_claude_package_name(&e.file_name().to_string_lossy()) && is_real_dir(&e.path()))
            .map(|e| e.path())
            .min()
    }

    /// `%APPDATA%` as the app sees it.
    fn roaming(&self) -> PathBuf {
        self.appdata.clone().unwrap_or_else(|| self.home.join("AppData").join("Roaming"))
    }

    /// Where Claude Desktop keeps its settings on this PC.
    ///
    /// The regular installer uses `%APPDATA%\Claude`. The Store build runs from a package whose
    /// `%APPDATA%` is redirected, and the folder it really reads has differed between builds
    /// (anthropics/claude-code issue 26073), so the candidates are tried in order and the first one
    /// that holds Claude's own runtime files (`Local State` or `logs\main.log`) is the live one:
    ///  A. `%LOCALAPPDATA%\Claude-Data\<package>` (the package's name, any letter case)
    ///  B. `%LOCALAPPDATA%\Packages\<package>\LocalCache\Roaming\Claude`
    ///  C. `%APPDATA%\Claude`
    /// A candidate that is a junction or link at any step below its root is skipped. When none is
    /// live the config is not written; the page offers it to copy instead.
    pub fn claude_desktop_place(&self) -> ClaudeDesktopPlace {
        let Some(package) = self.claude_desktop_msix() else {
            return ClaudeDesktopPlace::Regular(self.roaming().join("Claude"));
        };
        let name = package.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
        let candidates = [
            (StoreFolder::ClaudeData, self.local_appdata.as_ref().and_then(|root| real_dir_under(root, &["Claude-Data", &name]))),
            (StoreFolder::PackageRoaming, real_dir_under(&package, &["LocalCache", "Roaming", "Claude"])),
            (StoreFolder::Roaming, real_dir_under(&self.roaming(), &["Claude"])),
        ];
        for (which, dir) in candidates {
            if let Some(dir) = dir.filter(|d| has_runtime_files(d)) {
                return ClaudeDesktopPlace::Store { dir, which };
            }
        }
        ClaudeDesktopPlace::StoreUnknown { package }
    }

    /// Why NexQ doesn't edit `app`'s file here, when it doesn't: the Store build of Claude Desktop is
    /// installed and none of the places it could keep its settings is live.
    pub fn manual_only_reason(&self, app: App) -> Option<UserError> {
        if app != App::ClaudeDesktop {
            return None;
        }
        let ClaudeDesktopPlace::StoreUnknown { package } = self.claude_desktop_place() else {
            return None;
        };
        Some(UserError::new("mcp.storeUnknown").with("package", package.display().to_string()))
    }

    /// The file NexQ's entry lives in for `app`.
    pub fn config_path(&self, app: App) -> PathBuf {
        match app {
            App::ClaudeDesktop => match self.claude_desktop_place() {
                ClaudeDesktopPlace::Store { dir, .. } | ClaudeDesktopPlace::Regular(dir) => dir,
                // Never written (see `manual_only_reason`); shown as the place it would have been.
                ClaudeDesktopPlace::StoreUnknown { .. } => self.roaming().join("Claude"),
            }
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

/// Where Claude Desktop keeps its settings ([`Env::claude_desktop_place`]).
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ClaudeDesktopPlace {
    /// The regular installer: `%APPDATA%\Claude`.
    Regular(PathBuf),
    /// The Store build, and the live folder found among the candidates.
    Store { dir: PathBuf, which: StoreFolder },
    /// The Store build, and none of the candidates holds Claude's runtime files.
    StoreUnknown { package: PathBuf },
}

/// Which of the Store build's candidate folders is the live one.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum StoreFolder {
    /// `%LOCALAPPDATA%\Claude-Data\<package>`
    ClaudeData,
    /// `%LOCALAPPDATA%\Packages\<package>\LocalCache\Roaming\Claude`
    PackageRoaming,
    /// `%APPDATA%\Claude`
    Roaming,
}

/// `Claude_` and lowercase letters or digits: a Store package family name for Claude, nothing else.
pub fn is_claude_package_name(name: &str) -> bool {
    name.strip_prefix("Claude_").is_some_and(|id| !id.is_empty() && id.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit()))
}

/// A junction, a symbolic link or any other reparse point: it can point anywhere.
fn is_link(path: &Path) -> bool {
    let Ok(meta) = std::fs::symlink_metadata(path) else { return false };
    if meta.file_type().is_symlink() {
        return true;
    }
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x400;
        if meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0 {
            return true;
        }
    }
    false
}

/// A folder that is what it says: it exists, is a folder, and is not a link.
fn is_real_dir(path: &Path) -> bool {
    !is_link(path) && path.is_dir()
}

/// `root` plus `parts`, each looked up ignoring letter case, when every step is a real folder.
/// A link at any step (a junction in the middle of the path) gives `None`.
fn real_dir_under(root: &Path, parts: &[&str]) -> Option<PathBuf> {
    let mut dir = root.to_path_buf();
    for part in parts {
        let found = std::fs::read_dir(&dir).ok()?.filter_map(Result::ok).find(|e| e.file_name().to_string_lossy().eq_ignore_ascii_case(part))?;
        dir = found.path();
        if !is_real_dir(&dir) {
            return None;
        }
    }
    Some(dir)
}

/// Claude's own files, the ones only a Claude that has run there leaves behind.
fn has_runtime_files(dir: &Path) -> bool {
    let real_file = |p: PathBuf| !is_link(&p) && p.is_file();
    real_file(dir.join("Local State")) || real_file(dir.join("logs").join("main.log"))
}

/// Whether an executable path is Claude Desktop (the Store build or the regular installer) and not
/// Claude Code, whose program is also called `claude.exe`.
pub fn is_claude_desktop_exe(path: &str) -> bool {
    let p = path.replace('/', "\\").to_lowercase();
    p.ends_with("\\claude.exe") && (p.contains("\\windowsapps\\claude_") || p.contains("\\anthropicclaude\\"))
}

/// An app's own command line, for the apps that have one for this.
pub trait Cli {
    /// Whether `app` is running right now (its window or its tray icon). Only Claude Desktop is asked.
    fn is_running(&self, _app: App) -> bool {
        false
    }
    /// The program (and arguments that go before ours) for `app`, if installed.
    fn find(&self, app: App) -> Option<(PathBuf, Vec<String>)>;
    /// Run it with `args`.
    fn run(&self, program: &(PathBuf, Vec<String>), args: &[String]) -> Result<(), CliFailed>;
}

/// Why an app's own command did not do what was asked.
#[derive(Debug, Clone, PartialEq)]
pub enum CliFailed {
    /// The program would not start (the system's reason).
    Start(String),
    /// It did not finish in time.
    Timeout,
    /// It stopped and said this.
    Output(String),
    /// It stopped with this status and said nothing.
    Exit(String),
}

impl CliFailed {
    fn for_app(self, app: App) -> UserError {
        let name = app.name();
        match self {
            CliFailed::Start(reason) => UserError::because("mcp.appStartFailed", reason).with("app", name),
            CliFailed::Timeout => UserError::new("mcp.appTimedOut").with("app", name),
            CliFailed::Output(reason) => UserError::because("mcp.appRejected", reason).with("app", name),
            CliFailed::Exit(status) => UserError::because("mcp.appStopped", status).with("app", name),
        }
    }
}

/// The real command lines.
pub struct SystemCli;

impl Cli for SystemCli {
    #[cfg(windows)]
    fn is_running(&self, app: App) -> bool {
        use crate::audio::process_loopback::{list_processes, process_exe_path};
        app == App::ClaudeDesktop
            && list_processes().into_iter().filter(|p| p.exe == "claude.exe").any(|p| process_exe_path(p.pid).is_some_and(|path| is_claude_desktop_exe(&path)))
    }

    fn find(&self, app: App) -> Option<(PathBuf, Vec<String>)> {
        use crate::llm::cli_agent::{status::find_binary, CliAgentKind};
        match app {
            App::ClaudeCode => find_binary(CliAgentKind::Claude),
            App::Codex => find_binary(CliAgentKind::Codex),
            _ => None,
        }
    }

    fn run(&self, program: &(PathBuf, Vec<String>), args: &[String]) -> Result<(), CliFailed> {
        use std::process::{Command, Stdio};
        use std::time::{Duration, Instant};
        let mut cmd = Command::new(&program.0);
        cmd.args(&program.1).args(args).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
        }
        let mut child = cmd.spawn().map_err(|e| CliFailed::Start(format!("{}: {e}", program.0.display())))?;
        let deadline = Instant::now() + Duration::from_secs(30);
        let status = loop {
            match child.try_wait() {
                Ok(Some(s)) => break s,
                Ok(None) if Instant::now() < deadline => std::thread::sleep(Duration::from_millis(50)),
                Ok(None) => {
                    let _ = child.kill();
                    return Err(CliFailed::Timeout);
                }
                Err(e) => return Err(CliFailed::Output(e.to_string())),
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
        Err(if text.is_empty() { CliFailed::Exit(status.to_string()) } else { CliFailed::Output(text.chars().take(300).collect()) })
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
    /// The code of `problem` in `backend.json` (and its values), so the page shows it in the user's language.
    pub problem_code: Option<String>,
    pub problem_params: Option<serde_json::Map<String, Value>>,
    /// What kind of problem it is, so the page needs no text matching:
    /// `Unparseable` (the file can't be read or isn't valid) or `StoreUnknown`
    /// (the Store build of Claude Desktop, whose live config folder is unknown).
    /// `None` exactly when `problem` is `None`.
    pub problem_kind: Option<ProblemKind>,
    /// The app is running now (only Claude Desktop is asked): it reads its file at start, so the
    /// confirm step asks to quit it, tray icon too, and open it again.
    pub app_running: bool,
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

fn read_file(path: &Path) -> Result<Option<String>, UserError> {
    match std::fs::read(path) {
        Ok(bytes) => String::from_utf8(bytes).map(Some).map_err(|_| UserError::new("mcp.notText").with("path", path.display().to_string())),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(UserError::because("mcp.readFailed", e).with("path", path.display().to_string())),
    }
}

/// A copy next to the file, named with the time (`config.json.nexq-backup-20261201-101500`).
fn backup(path: &Path, stamp: &str) -> Result<PathBuf, UserError> {
    let name = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    let mut target = path.with_file_name(format!("{name}.nexq-backup-{stamp}"));
    let mut n = 1;
    while target.exists() {
        target = path.with_file_name(format!("{name}.nexq-backup-{stamp}-{n}"));
        n += 1;
    }
    std::fs::copy(path, &target).map_err(|e| UserError::because("mcp.backupFailed", e).with("path", path.display().to_string()))?;
    Ok(target)
}

/// The file whole or not at all: a temporary file next to it, then a rename.
fn write_file(path: &Path, text: &str) -> Result<(), UserError> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).map_err(|e| UserError::because("mcp.createFolderFailed", e).with("path", dir.display().to_string()))?;
    }
    let name = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    let tmp = path.with_file_name(format!("{name}.nexq-tmp"));
    std::fs::write(&tmp, text).map_err(|e| UserError::because("mcp.writeFailed", e).with("path", path.display().to_string()))?;
    std::fs::rename(&tmp, path).map_err(|e| {
        let _ = std::fs::remove_file(&tmp);
        UserError::because("mcp.writeFailed", e).with("path", path.display().to_string())
    })
}

fn exe_str(exe: &Path) -> String {
    exe.to_string_lossy().into_owned()
}

/// The file can't be read as its format (`why` is the parser's own diagnostic).
fn unreadable(path: &Path, why: &str) -> UserError {
    UserError::because("mcp.unreadable", why).with("path", path.display().to_string())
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
            problem: Some(reason.message.clone()),
            problem_code: Some(reason.code.clone()),
            problem_params: Some(reason.params.clone()).filter(|p| !p.is_empty()),
            problem_kind: Some(ProblemKind::StoreUnknown),
            app_running: cli.is_running(app),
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
    let problem_code = problem.as_ref().map(|e| e.code.clone());
    let problem_params = problem.as_ref().map(|e| e.params.clone()).filter(|p| !p.is_empty());
    AppStatus {
        id: app.id(),
        name: app.name(),
        path: path.display().to_string(),
        file_exists: text.is_some(),
        state,
        method: if cli.find(app).is_some() { "cli" } else { "file" },
        problem: problem.map(|e| e.message),
        problem_code,
        problem_params,
        problem_kind,
        app_running: cli.is_running(app),
    }
}

/// Add NexQ to `app`. `stamp` names the backup.
pub fn install(app: App, env: &Env, cli: &dyn Cli, exe: &Path, stamp: &str) -> Result<Change, UserError> {
    change(app, env, cli, exe, stamp, true)
}

/// Take NexQ out of `app`.
pub fn remove(app: App, env: &Env, cli: &dyn Cli, exe: &Path, stamp: &str) -> Result<Change, UserError> {
    change(app, env, cli, exe, stamp, false)
}

fn change(app: App, env: &Env, cli: &dyn Cli, exe: &Path, stamp: &str, add: bool) -> Result<Change, UserError> {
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
            cli.run(&program, &remove_args).map_err(|e| e.for_app(app))?;
        }
        if add {
            cli.run(&program, &add_args).map_err(|e| e.for_app(app))?;
        }
        // Look at the file again: the command ran, but is the entry what we meant?
        let after = read_file(&path)?.unwrap_or_default();
        let now = read_state(app, &after, &exe_s).map_err(|e| unreadable(&path, &e))?;
        let ok = if add { now == EntryState::Installed } else { now == EntryState::NotInstalled };
        if !ok {
            return Err(UserError::new("mcp.noChange").with("app", app.name()).with("path", path.display().to_string()));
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
