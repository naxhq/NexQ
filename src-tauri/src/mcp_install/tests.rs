//! Installer tests. Every path is inside a temporary folder; nothing here can
//! reach a real configuration.

use super::*;
use std::cell::RefCell;

struct Sandbox {
    dir: PathBuf,
    env: Env,
}

impl Sandbox {
    fn new(tag: &str) -> Self {
        let dir = std::env::temp_dir().join(format!("nexq-install-{tag}-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let env = Env {
            home: dir.join("home"),
            appdata: Some(dir.join("appdata")),
            local_appdata: Some(dir.join("local")),
            xdg_config_home: None,
            codex_home: None,
        };
        Sandbox { dir, env }
    }

    fn path(&self, app: App) -> PathBuf {
        self.env.config_path(app)
    }

    fn put(&self, app: App, text: &str) {
        let p = self.path(app);
        std::fs::create_dir_all(p.parent().unwrap()).unwrap();
        std::fs::write(p, text).unwrap();
    }

    fn text(&self, app: App) -> String {
        std::fs::read_to_string(self.path(app)).unwrap()
    }

    fn backups(&self, app: App) -> Vec<PathBuf> {
        let p = self.path(app);
        let prefix = format!("{}.nexq-backup-", p.file_name().unwrap().to_string_lossy());
        match std::fs::read_dir(p.parent().unwrap()) {
            Ok(rd) => rd
                .filter_map(|e| e.ok().map(|e| e.path()))
                .filter(|f| f.file_name().is_some_and(|n| n.to_string_lossy().starts_with(&prefix)))
                .collect(),
            Err(_) => Vec::new(),
        }
    }
}

impl Drop for Sandbox {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.dir);
    }
}

/// No CLI anywhere: every app is edited as a file.
struct NoCli;

impl Cli for NoCli {
    fn find(&self, _: App) -> Option<(PathBuf, Vec<String>)> {
        None
    }
    fn run(&self, _: &(PathBuf, Vec<String>), _: &[String]) -> Result<(), CliFailed> {
        panic!("no CLI should run")
    }
}

const EXE: &str = "C:\\Program Files\\NexQ\\nexq.exe";

fn exe() -> PathBuf {
    PathBuf::from(EXE)
}

fn json_of(text: &str) -> Value {
    jsonc::parse(text).unwrap().unwrap()
}

#[test]
fn the_files_are_where_each_app_keeps_them() {
    let sb = Sandbox::new("paths");
    assert!(sb.path(App::ClaudeDesktop).ends_with("appdata/Claude/claude_desktop_config.json") || sb.path(App::ClaudeDesktop).ends_with("appdata\\Claude\\claude_desktop_config.json"));
    assert_eq!(sb.path(App::ClaudeCode), sb.env.home.join(".claude.json"));
    assert_eq!(sb.path(App::Cursor), sb.env.home.join(".cursor").join("mcp.json"));
    assert_eq!(sb.path(App::Codex), sb.env.home.join(".codex").join("config.toml"));
    assert_eq!(sb.path(App::OpenCode), sb.env.home.join(".config").join("opencode").join("opencode.json"));
    // An existing .jsonc is the one used.
    sb.put(App::OpenCode, "{}");
    std::fs::write(sb.env.home.join(".config").join("opencode").join("opencode.jsonc"), "{}").unwrap();
    assert!(sb.path(App::OpenCode).ends_with("opencode.jsonc"));
}

#[test]
fn json_apps_get_a_merged_entry_a_backup_and_nothing_else_changes() {
    for app in [App::ClaudeDesktop, App::Cursor, App::ClaudeCode] {
        let sb = Sandbox::new("json");
        let original = "{\n  \"theme\": \"dark\",\n  \"mcpServers\": {\n    \"github\": { \"command\": \"gh-mcp\", \"args\": [\"--x\"] }\n  }\n}\n";
        sb.put(app, original);
        let change = install(app, &sb.env, &NoCli, &exe(), "T1").unwrap();
        assert!(change.changed, "{app:?}");
        let v = json_of(&sb.text(app));
        assert_eq!(v["theme"], "dark");
        assert_eq!(v["mcpServers"]["github"]["command"], "gh-mcp");
        assert_eq!(v["mcpServers"]["nexq"]["command"], EXE);
        assert_eq!(v["mcpServers"]["nexq"]["args"], json!(["--mcp"]));
        // The backup is the file as it was.
        let backups = sb.backups(app);
        assert_eq!(backups.len(), 1, "{app:?}");
        assert_eq!(std::fs::read_to_string(&backups[0]).unwrap(), original);
        assert!(backups[0].to_string_lossy().contains("nexq-backup-T1"));
        assert_eq!(status(app, &sb.env, &NoCli, &exe()).state, EntryState::Installed);
    }
}

#[test]
fn installing_twice_changes_and_backs_up_nothing_the_second_time() {
    let sb = Sandbox::new("twice");
    sb.put(App::Cursor, "{ \"mcpServers\": {} }");
    assert!(install(App::Cursor, &sb.env, &NoCli, &exe(), "T1").unwrap().changed);
    let after_first = sb.text(App::Cursor);
    let again = install(App::Cursor, &sb.env, &NoCli, &exe(), "T2").unwrap();
    assert!(!again.changed && again.backup.is_none());
    assert_eq!(sb.text(App::Cursor), after_first);
    assert_eq!(sb.backups(App::Cursor).len(), 1);
}

#[test]
fn a_missing_file_is_created_without_a_backup_and_remove_undoes_it() {
    let sb = Sandbox::new("create");
    assert!(!sb.path(App::ClaudeDesktop).exists());
    let st = status(App::ClaudeDesktop, &sb.env, &NoCli, &exe());
    assert!(!st.file_exists && st.state == EntryState::NotInstalled && st.problem.is_none());
    assert_eq!(st.problem_kind, None);
    assert!(serde_json::to_value(&st).unwrap()["problem_kind"].is_null());
    let change = install(App::ClaudeDesktop, &sb.env, &NoCli, &exe(), "T1").unwrap();
    assert!(change.changed && change.backup.is_none());
    assert_eq!(json_of(&sb.text(App::ClaudeDesktop))["mcpServers"]["nexq"]["command"], EXE);
    let removed = remove(App::ClaudeDesktop, &sb.env, &NoCli, &exe(), "T2").unwrap();
    assert!(removed.changed);
    assert_eq!(json_of(&sb.text(App::ClaudeDesktop)), json!({ "mcpServers": {} }));
    assert_eq!(status(App::ClaudeDesktop, &sb.env, &NoCli, &exe()).state, EntryState::NotInstalled);
}

#[test]
fn remove_takes_out_only_nexq_and_is_a_no_op_when_it_is_not_there() {
    let sb = Sandbox::new("remove");
    sb.put(App::Cursor, "{ \"mcpServers\": { \"a\": { \"command\": \"a\" } } }");
    let none = remove(App::Cursor, &sb.env, &NoCli, &exe(), "T0").unwrap();
    assert!(!none.changed && none.backup.is_none());
    install(App::Cursor, &sb.env, &NoCli, &exe(), "T1").unwrap();
    let removed = remove(App::Cursor, &sb.env, &NoCli, &exe(), "T2").unwrap();
    assert!(removed.changed && removed.backup.is_some());
    assert_eq!(json_of(&sb.text(App::Cursor)), json!({ "mcpServers": { "a": { "command": "a" } } }));
}

#[test]
fn an_unreadable_file_is_refused_and_left_alone() {
    for app in [App::ClaudeDesktop, App::Cursor, App::ClaudeCode, App::OpenCode] {
        let sb = Sandbox::new("bad");
        let broken = "{ \"mcpServers\": { \"a\": ";
        sb.put(app, broken);
        let err = install(app, &sb.env, &NoCli, &exe(), "T1").unwrap_err();
        assert!(err.is("mcp.unreadable") && err.message.contains("Copy the config"), "{err}");
        assert_eq!(sb.text(app), broken);
        assert!(sb.backups(app).is_empty());
        assert!(remove(app, &sb.env, &NoCli, &exe(), "T2").is_err());
        let st = status(app, &sb.env, &NoCli, &exe());
        assert!(st.problem.is_some());
        assert_eq!(st.problem_kind, Some(ProblemKind::Unparseable));
        assert_eq!(serde_json::to_value(&st).unwrap()["problem_kind"], "unparseable");
    }
    let sb = Sandbox::new("badtoml");
    sb.put(App::Codex, "[mcp_servers\ncommand = ");
    assert!(install(App::Codex, &sb.env, &NoCli, &exe(), "T1").is_err());
    assert_eq!(sb.text(App::Codex), "[mcp_servers\ncommand = ");
    assert!(sb.backups(App::Codex).is_empty());
}

#[test]
fn opencode_jsonc_keeps_comments_and_other_servers() {
    let sb = Sandbox::new("opencode");
    let original = "// my opencode\n{\n  \"$schema\": \"https://opencode.ai/config.json\",\n  \"mcp\": {\n    // docs\n    \"docs\": { \"type\": \"remote\", \"url\": \"https://x.example/mcp\" },\n  },\n}\n";
    let dir = sb.env.home.join(".config").join("opencode");
    std::fs::create_dir_all(&dir).unwrap();
    std::fs::write(dir.join("opencode.jsonc"), original).unwrap();
    install(App::OpenCode, &sb.env, &NoCli, &exe(), "T1").unwrap();
    let text = sb.text(App::OpenCode);
    assert!(text.starts_with("// my opencode\n{"), "{text}");
    assert!(text.contains("// docs"), "{text}");
    let v = json_of(&text);
    assert_eq!(v["mcp"]["docs"]["url"], "https://x.example/mcp");
    assert_eq!(v["mcp"]["nexq"]["type"], "local");
    assert_eq!(v["mcp"]["nexq"]["command"], json!([EXE, "--mcp"]));
    assert_eq!(status(App::OpenCode, &sb.env, &NoCli, &exe()).state, EntryState::Installed);
    // The file is still opencode.jsonc, and no .json was made next to it.
    assert!(!dir.join("opencode.json").exists());
    remove(App::OpenCode, &sb.env, &NoCli, &exe(), "T2").unwrap();
    let back = sb.text(App::OpenCode);
    assert!(back.contains("// my opencode") && back.contains("// docs"), "{back}");
    assert!(json_of(&back)["mcp"].get("nexq").is_none());
}

#[test]
fn opencode_uses_the_servers_layout_when_the_file_has_it() {
    let sb = Sandbox::new("opencode2");
    sb.put(App::OpenCode, "{ \"mcp\": { \"servers\": { \"x\": { \"type\": \"local\", \"command\": [\"x\"] } } } }");
    install(App::OpenCode, &sb.env, &NoCli, &exe(), "T1").unwrap();
    let v = json_of(&sb.text(App::OpenCode));
    assert_eq!(v["mcp"]["servers"]["nexq"]["command"], json!([EXE, "--mcp"]));
    assert!(v["mcp"].get("nexq").is_none());
    assert_eq!(status(App::OpenCode, &sb.env, &NoCli, &exe()).state, EntryState::Installed);
    remove(App::OpenCode, &sb.env, &NoCli, &exe(), "T2").unwrap();
    assert!(json_of(&sb.text(App::OpenCode))["mcp"]["servers"].get("nexq").is_none());
}

#[test]
fn codex_toml_keeps_comments_and_other_servers() {
    let sb = Sandbox::new("codex");
    let original = "# my codex\nmodel = \"gpt-x\"\n\n[mcp_servers.docs]\ncommand = \"docs-mcp\" # keep\nargs = [\"--a\"]\n";
    sb.put(App::Codex, original);
    install(App::Codex, &sb.env, &NoCli, &exe(), "T1").unwrap();
    let text = sb.text(App::Codex);
    assert!(text.starts_with("# my codex\nmodel = \"gpt-x\""), "{text}");
    assert!(text.contains("command = \"docs-mcp\" # keep"), "{text}");
    let doc: toml_edit::DocumentMut = text.parse().unwrap();
    assert_eq!(doc["mcp_servers"]["nexq"]["command"].as_str(), Some(EXE));
    assert_eq!(doc["mcp_servers"]["nexq"]["args"].as_array().unwrap().len(), 1);
    assert_eq!(doc["mcp_servers"]["docs"]["command"].as_str(), Some("docs-mcp"));
    assert_eq!(std::fs::read_to_string(&sb.backups(App::Codex)[0]).unwrap(), original);
    // Twice: nothing changes.
    assert!(!install(App::Codex, &sb.env, &NoCli, &exe(), "T2").unwrap().changed);
    assert_eq!(sb.text(App::Codex), text);
    assert_eq!(status(App::Codex, &sb.env, &NoCli, &exe()).state, EntryState::Installed);
    // Remove puts the file back as it was.
    remove(App::Codex, &sb.env, &NoCli, &exe(), "T3").unwrap();
    assert_eq!(sb.text(App::Codex), original);
}

#[test]
fn codex_toml_is_created_and_removed_when_it_did_not_exist() {
    let sb = Sandbox::new("codex2");
    let c = install(App::Codex, &sb.env, &NoCli, &exe(), "T1").unwrap();
    assert!(c.changed && c.backup.is_none());
    assert!(sb.text(App::Codex).contains("[mcp_servers.nexq]"), "{}", sb.text(App::Codex));
    remove(App::Codex, &sb.env, &NoCli, &exe(), "T2").unwrap();
    assert!(!sb.text(App::Codex).contains("nexq"));
}

#[test]
fn an_entry_that_starts_another_nexq_is_reported_and_replaced() {
    let sb = Sandbox::new("different");
    sb.put(App::Cursor, "{ \"mcpServers\": { \"nexq\": { \"command\": \"D:\\\\old\\\\nexq.exe\", \"args\": [\"--mcp\"] } } }");
    assert_eq!(status(App::Cursor, &sb.env, &NoCli, &exe()).state, EntryState::Different);
    install(App::Cursor, &sb.env, &NoCli, &exe(), "T1").unwrap();
    assert_eq!(json_of(&sb.text(App::Cursor))["mcpServers"]["nexq"]["command"], EXE);
    assert_eq!(status(App::Cursor, &sb.env, &NoCli, &exe()).state, EntryState::Installed);
}

#[test]
fn a_crlf_file_stays_crlf() {
    let sb = Sandbox::new("crlf");
    sb.put(App::Cursor, "{\r\n  \"mcpServers\": {\r\n    \"a\": 1\r\n  }\r\n}\r\n");
    install(App::Cursor, &sb.env, &NoCli, &exe(), "T1").unwrap();
    let text = sb.text(App::Cursor);
    assert!(!text.replace("\r\n", "").contains('\n'), "{text:?}");
}

// ---- the apps' own commands ----------------------------------------------

/// A pretend CLI: records what it was asked and edits the app's file the way the real one does.
struct FakeCli {
    app: App,
    path: PathBuf,
    calls: RefCell<Vec<Vec<String>>>,
    fail: bool,
}

impl FakeCli {
    fn new(app: App, path: PathBuf) -> Self {
        FakeCli { app, path, calls: RefCell::new(Vec::new()), fail: false }
    }
}

impl Cli for FakeCli {
    fn find(&self, app: App) -> Option<(PathBuf, Vec<String>)> {
        (app == self.app).then(|| (PathBuf::from("fake-cli"), Vec::new()))
    }

    fn run(&self, _: &(PathBuf, Vec<String>), args: &[String]) -> Result<(), CliFailed> {
        self.calls.borrow_mut().push(args.to_vec());
        if self.fail {
            return Err(CliFailed::Output("boom".into()));
        }
        let old = std::fs::read_to_string(&self.path).unwrap_or_default();
        let adding = args.get(1).map(String::as_str) == Some("add");
        let new = if adding {
            let command = args[args.iter().position(|a| a == "--").unwrap() + 1].clone();
            if self.app == App::Codex {
                let mut doc: toml_edit::DocumentMut = old.parse().unwrap();
                doc["mcp_servers"]["nexq"]["command"] = toml_edit::value(command);
                doc["mcp_servers"]["nexq"]["args"] = toml_edit::value(toml_edit::Array::from_iter(["--mcp"]));
                doc.to_string()
            } else {
                jsonc::set(&old, &["mcpServers", "nexq"], &json!({ "type": "stdio", "command": command, "args": ["--mcp"] })).unwrap()
            }
        } else if self.app == App::Codex {
            let mut doc: toml_edit::DocumentMut = old.parse().unwrap();
            doc["mcp_servers"].as_table_mut().unwrap().remove("nexq");
            doc.to_string()
        } else {
            jsonc::remove(&old, &["mcpServers", "nexq"]).unwrap()
        };
        std::fs::create_dir_all(self.path.parent().unwrap()).unwrap();
        std::fs::write(&self.path, new).unwrap();
        Ok(())
    }
}

#[test]
fn claude_code_uses_its_own_command_with_user_scope_and_backs_up_first() {
    let sb = Sandbox::new("cc");
    let original = "{ \"numStartups\": 3, \"mcpServers\": { \"a\": { \"command\": \"a\" } } }";
    sb.put(App::ClaudeCode, original);
    let cli = FakeCli::new(App::ClaudeCode, sb.path(App::ClaudeCode));
    assert_eq!(status(App::ClaudeCode, &sb.env, &cli, &exe()).method, "cli");
    let c = install(App::ClaudeCode, &sb.env, &cli, &exe(), "T1").unwrap();
    assert!(c.changed && c.method == "cli");
    assert_eq!(cli.calls.borrow().as_slice(), [["mcp", "add", "--scope", "user", "nexq", "--", EXE, "--mcp"].map(String::from).to_vec()]);
    assert_eq!(std::fs::read_to_string(&sb.backups(App::ClaudeCode)[0]).unwrap(), original);
    // Already there: the command is not run again.
    assert!(!install(App::ClaudeCode, &sb.env, &cli, &exe(), "T2").unwrap().changed);
    assert_eq!(cli.calls.borrow().len(), 1);
    let r = remove(App::ClaudeCode, &sb.env, &cli, &exe(), "T3").unwrap();
    assert!(r.changed);
    assert_eq!(cli.calls.borrow().last().unwrap(), &["mcp", "remove", "--scope", "user", "nexq"].map(String::from).to_vec());
    assert_eq!(json_of(&sb.text(App::ClaudeCode))["mcpServers"], json!({ "a": { "command": "a" } }));
}

#[test]
fn codex_uses_its_own_command_and_a_moved_entry_is_removed_first() {
    let sb = Sandbox::new("cx");
    sb.put(App::Codex, "[mcp_servers.nexq]\ncommand = \"D:\\\\old\\\\nexq.exe\"\nargs = [\"--mcp\"]\n");
    let cli = FakeCli::new(App::Codex, sb.path(App::Codex));
    install(App::Codex, &sb.env, &cli, &exe(), "T1").unwrap();
    let calls = cli.calls.borrow();
    assert_eq!(calls[0], ["mcp", "remove", "nexq"].map(String::from).to_vec());
    assert_eq!(calls[1], ["mcp", "add", "nexq", "--", EXE, "--mcp"].map(String::from).to_vec());
    drop(calls);
    assert_eq!(status(App::Codex, &sb.env, &cli, &exe()).state, EntryState::Installed);
}

#[test]
fn a_failing_cli_or_one_that_changes_nothing_is_an_error_and_the_backup_is_kept() {
    let sb = Sandbox::new("clifail");
    sb.put(App::ClaudeCode, "{ \"a\": 1 }");
    let mut cli = FakeCli::new(App::ClaudeCode, sb.path(App::ClaudeCode));
    cli.fail = true;
    let err = install(App::ClaudeCode, &sb.env, &cli, &exe(), "T1").unwrap_err();
    assert!(err.is("mcp.appRejected") && err.message.contains("boom"), "{err}");
    assert_eq!(sb.text(App::ClaudeCode), "{ \"a\": 1 }");
    assert_eq!(sb.backups(App::ClaudeCode).len(), 1);

    // A command that succeeds but writes nothing.
    struct Silent;
    impl Cli for Silent {
        fn find(&self, app: App) -> Option<(PathBuf, Vec<String>)> {
            (app == App::ClaudeCode).then(|| (PathBuf::from("x"), Vec::new()))
        }
        fn run(&self, _: &(PathBuf, Vec<String>), _: &[String]) -> Result<(), CliFailed> {
            Ok(())
        }
    }
    assert!(install(App::ClaudeCode, &sb.env, &Silent, &exe(), "T2").unwrap_err().is("mcp.noChange"));
}

#[test]
fn an_unreadable_file_stops_before_the_cli_runs() {
    let sb = Sandbox::new("clibad");
    sb.put(App::Codex, "[broken");
    let cli = FakeCli::new(App::Codex, sb.path(App::Codex));
    assert!(install(App::Codex, &sb.env, &cli, &exe(), "T1").is_err());
    assert!(cli.calls.borrow().is_empty());
}

#[test]
fn copy_config_is_the_standard_mcp_servers_json() {
    let v = json_of(&copy_config(&exe()));
    assert_eq!(v["mcpServers"]["nexq"]["command"], EXE);
    assert_eq!(v["mcpServers"]["nexq"]["args"], json!(["--mcp"]));
}

#[test]
fn app_ids_round_trip() {
    for app in ALL_APPS {
        assert_eq!(App::from_id(app.id()), Some(app));
    }
    assert_eq!(App::from_id("vim"), None);
}

// ---- Claude Desktop from the Microsoft Store -----------------------------

const PACKAGE: &str = "Claude_pzs8sxrjxfjjc";

impl Sandbox {
    fn local(&self) -> PathBuf {
        self.dir.join("local")
    }

    /// The Store package folder, as installed.
    fn store_package(&self) -> PathBuf {
        let p = self.local().join("Packages").join(PACKAGE);
        std::fs::create_dir_all(&p).unwrap();
        p
    }

    /// Candidate A, with Claude's runtime files (`Local State`, `logs\main.log`) in it.
    fn claude_data(&self, folder: &str) -> PathBuf {
        let p = self.local().join("Claude-Data").join(folder);
        self.live(&p);
        p
    }

    /// Candidate B.
    fn package_roaming(&self) -> PathBuf {
        let p = self.store_package().join("LocalCache").join("Roaming").join("Claude");
        self.live(&p);
        p
    }

    /// Candidate C.
    fn roaming(&self) -> PathBuf {
        let p = self.dir.join("appdata").join("Claude");
        self.live(&p);
        p
    }

    /// Claude's own files, as a Claude that has run there leaves them.
    fn live(&self, dir: &Path) {
        std::fs::create_dir_all(dir.join("logs")).unwrap();
        std::fs::write(dir.join("Local State"), "{}").unwrap();
        std::fs::write(dir.join("logs").join("main.log"), "started\n").unwrap();
    }
}

fn place(sb: &Sandbox) -> ClaudeDesktopPlace {
    sb.env.claude_desktop_place()
}

fn config_in(dir: &Path) -> PathBuf {
    dir.join("claude_desktop_config.json")
}

/// A directory junction (no administrator rights needed), or false when the shell can't make one.
#[cfg(windows)]
fn junction(link: &Path, target: &Path) -> bool {
    std::fs::create_dir_all(link.parent().unwrap()).unwrap();
    std::process::Command::new("cmd")
        .args(["/C", "mklink", "/J"])
        .arg(link)
        .arg(target)
        .output()
        .map(|o| o.status.success())
        .unwrap_or(false)
}

#[test]
fn package_names_must_look_like_a_claude_package_family_name() {
    assert!(is_claude_package_name("Claude_pzs8sxrjxfjjc"));
    for bad in ["Claude_", "Claude_PZS8", "claude_pzs8", "Claude_pzs8-x", "Claude_pzs8 x", "ClaudeX_pzs8", "Claude_..", "Claude_a\\b", "Microsoft.Claude_abc"] {
        assert!(!is_claude_package_name(bad), "{bad}");
    }
}

#[test]
fn only_claude_desktop_counts_as_the_running_app_not_claude_code() {
    assert!(is_claude_desktop_exe("C:\\Program Files\\WindowsApps\\Claude_1.2.3.0_x64__pzs8sxrjxfjjc\\app\\claude.exe"));
    assert!(is_claude_desktop_exe("C:\\Users\\a\\AppData\\Local\\AnthropicClaude\\app-0.9.0\\Claude.exe"));
    assert!(!is_claude_desktop_exe("C:\\Users\\a\\.local\\bin\\claude.exe"));
    assert!(!is_claude_desktop_exe("C:\\Users\\a\\AppData\\Roaming\\npm\\claude.exe"));
    assert!(!is_claude_desktop_exe("C:\\Program Files\\WindowsApps\\Claude_1.2.3.0_x64__pzs8sxrjxfjjc\\app\\other.exe"));
}

#[test]
fn a_regular_install_keeps_using_appdata_claude_with_no_runtime_check() {
    let sb = Sandbox::new("regular");
    // Another Store app's package is not Claude's.
    std::fs::create_dir_all(sb.local().join("Packages").join("Microsoft.Other_abc")).unwrap();
    assert_eq!(place(&sb), ClaudeDesktopPlace::Regular(sb.dir.join("appdata").join("Claude")));
    assert!(sb.env.manual_only_reason(App::ClaudeDesktop).is_none());
    assert_eq!(sb.path(App::ClaudeDesktop), config_in(&sb.dir.join("appdata").join("Claude")));
    // Neither the file nor Claude's files have to exist: the config is created, as before.
    assert!(install(App::ClaudeDesktop, &sb.env, &NoCli, &exe(), "T1").unwrap().changed);
    assert!(sb.path(App::ClaudeDesktop).is_file());
    assert!(remove(App::ClaudeDesktop, &sb.env, &NoCli, &exe(), "T2").unwrap().changed);
}

#[test]
fn the_store_build_writes_where_claude_keeps_its_data_candidate_a() {
    let sb = Sandbox::new("store-a");
    sb.store_package();
    // Folder names compare without letter case (this one is as the user's disk shows it, lowercase).
    let dir = sb.claude_data("claude_pzs8sxrjxfjjc");
    let original = "{\n  \"preferences\": { \"theme\": \"dark\" }\n}\n";
    std::fs::write(config_in(&dir), original).unwrap();

    assert!(matches!(place(&sb), ClaudeDesktopPlace::Store { which: StoreFolder::ClaudeData, .. }));
    assert_eq!(sb.path(App::ClaudeDesktop), config_in(&dir));
    let st = status(App::ClaudeDesktop, &sb.env, &NoCli, &exe());
    assert_eq!((st.problem.as_ref(), st.problem_kind), (None, None));
    assert_eq!(st.state, EntryState::NotInstalled);
    assert!(st.file_exists);

    let change = install(App::ClaudeDesktop, &sb.env, &NoCli, &exe(), "T1").unwrap();
    assert!(change.changed && change.backup.is_some(), "{change:?}");
    let v = json_of(&sb.text(App::ClaudeDesktop));
    assert_eq!(v["preferences"]["theme"], "dark", "Claude's own settings stay");
    assert_eq!(v["mcpServers"]["nexq"]["args"][0], MCP_ARG);
    assert_eq!(sb.backups(App::ClaudeDesktop).len(), 1);
    assert_eq!(std::fs::read_to_string(change.backup.unwrap()).unwrap(), original);

    // Twice: nothing changes. Remove: NexQ's entry goes and Claude's settings stay.
    assert!(!install(App::ClaudeDesktop, &sb.env, &NoCli, &exe(), "T2").unwrap().changed);
    assert!(remove(App::ClaudeDesktop, &sb.env, &NoCli, &exe(), "T3").unwrap().changed);
    let after = json_of(&sb.text(App::ClaudeDesktop));
    assert!(after.get("mcpServers").is_none_or(|m| m.get("nexq").is_none()));
    assert_eq!(after["preferences"]["theme"], "dark");
    // Nothing was created in the other candidates.
    assert!(!sb.dir.join("appdata").join("Claude").exists());
    assert!(!sb.local().join("Packages").join(PACKAGE).join("LocalCache").exists());
}

#[test]
fn the_package_roaming_folder_is_candidate_b() {
    let sb = Sandbox::new("store-b");
    let dir = sb.package_roaming();
    assert!(matches!(place(&sb), ClaudeDesktopPlace::Store { which: StoreFolder::PackageRoaming, .. }));
    assert_eq!(sb.path(App::ClaudeDesktop), config_in(&dir));
    assert!(install(App::ClaudeDesktop, &sb.env, &NoCli, &exe(), "T1").unwrap().changed);
    assert!(config_in(&dir).is_file());
    assert!(!sb.dir.join("appdata").join("Claude").exists(), "C was not touched");
}

#[test]
fn appdata_claude_is_candidate_c_when_it_holds_claudes_files() {
    let sb = Sandbox::new("store-c");
    sb.store_package();
    let dir = sb.roaming();
    assert!(matches!(place(&sb), ClaudeDesktopPlace::Store { which: StoreFolder::Roaming, .. }));
    assert!(install(App::ClaudeDesktop, &sb.env, &NoCli, &exe(), "T1").unwrap().changed);
    assert!(config_in(&dir).is_file());
}

#[test]
fn the_first_live_candidate_wins_and_a_folder_without_runtime_files_is_skipped() {
    let sb = Sandbox::new("store-order");
    sb.store_package();
    // A exists but Claude has not run there (only an old config): not live.
    let a = sb.local().join("Claude-Data").join(PACKAGE);
    std::fs::create_dir_all(&a).unwrap();
    std::fs::write(config_in(&a), "{}").unwrap();
    let b = sb.package_roaming();
    let c = sb.roaming();
    assert_eq!(place(&sb), ClaudeDesktopPlace::Store { dir: b.clone(), which: StoreFolder::PackageRoaming });
    // Now A is live as well: A wins over B and C.
    sb.live(&a);
    assert!(matches!(place(&sb), ClaudeDesktopPlace::Store { which: StoreFolder::ClaudeData, .. }));
    // Only `logs\main.log` is enough, and only `Local State` is enough.
    std::fs::remove_file(a.join("Local State")).unwrap();
    assert!(matches!(place(&sb), ClaudeDesktopPlace::Store { which: StoreFolder::ClaudeData, .. }));
    std::fs::remove_file(a.join("logs").join("main.log")).unwrap();
    assert_eq!(place(&sb), ClaudeDesktopPlace::Store { dir: b.clone(), which: StoreFolder::PackageRoaming });
    std::fs::remove_dir_all(&b).unwrap();
    assert_eq!(place(&sb), ClaudeDesktopPlace::Store { dir: c, which: StoreFolder::Roaming });
}

#[test]
fn a_store_build_with_no_live_folder_is_copy_only_and_nothing_is_written() {
    let sb = Sandbox::new("store-none");
    sb.store_package();
    // Empty candidates: folders with no Claude files do not count.
    std::fs::create_dir_all(sb.local().join("Claude-Data").join(PACKAGE)).unwrap();
    std::fs::create_dir_all(sb.dir.join("appdata").join("Claude")).unwrap();
    assert!(matches!(place(&sb), ClaudeDesktopPlace::StoreUnknown { .. }));

    let reason = sb.env.manual_only_reason(App::ClaudeDesktop).unwrap();
    assert!(reason.is("mcp.storeUnknown") && reason.message.contains("Microsoft Store") && reason.message.contains("Copy the config"), "{reason}");
    assert!(sb.env.manual_only_reason(App::Cursor).is_none(), "only Claude Desktop is affected");
    let st = status(App::ClaudeDesktop, &sb.env, &NoCli, &exe());
    assert_eq!(st.state, EntryState::NotInstalled);
    assert_eq!(st.problem.as_deref(), Some(reason.message.as_str()));
    assert_eq!(st.problem_code.as_deref(), Some("mcp.storeUnknown"));
    assert_eq!(st.problem_kind, Some(ProblemKind::StoreUnknown));
    assert_eq!(serde_json::to_value(&st).unwrap()["problem_kind"], "store_unknown");
    assert!(install(App::ClaudeDesktop, &sb.env, &NoCli, &exe(), "T1").is_err());
    assert!(remove(App::ClaudeDesktop, &sb.env, &NoCli, &exe(), "T2").is_err());
    assert!(!sb.path(App::ClaudeDesktop).exists(), "no file was created");
    assert!(!sb.local().join("Claude-Data").join(PACKAGE).join("claude_desktop_config.json").exists());
    // The other apps still install.
    assert!(install(App::Cursor, &sb.env, &NoCli, &exe(), "T3").unwrap().changed);
}

#[test]
fn a_package_with_a_name_that_only_looks_like_claude_is_not_the_store_build() {
    let sb = Sandbox::new("store-name");
    std::fs::create_dir_all(sb.local().join("Packages").join("Claude_PZS8SXRJXFJJC")).unwrap();
    std::fs::create_dir_all(sb.local().join("Packages").join("Claude_x-y")).unwrap();
    assert!(matches!(place(&sb), ClaudeDesktopPlace::Regular(_)));
}

#[cfg(windows)]
#[test]
fn a_junction_is_never_followed_into_or_through() {
    // The live folder is really somewhere else (here: a real folder with Claude's files); a junction
    // named like Claude's candidate points at it. It must not be trusted.
    let elsewhere = Sandbox::new("junction-target");
    let outside = elsewhere.dir.join("victim");
    elsewhere.live(&outside);

    // Candidate A is a junction.
    let sb = Sandbox::new("junction-a");
    sb.store_package();
    if !junction(&sb.local().join("Claude-Data").join(PACKAGE), &outside) {
        eprintln!("mklink /J is not available here, skipping");
        return;
    }
    assert!(matches!(place(&sb), ClaudeDesktopPlace::StoreUnknown { .. }), "{:?}", place(&sb));
    assert!(install(App::ClaudeDesktop, &sb.env, &NoCli, &exe(), "T1").is_err());
    assert!(!config_in(&outside).exists(), "nothing was written through the junction");

    // A junction in the middle of candidate B's path (LocalCache).
    let sb = Sandbox::new("junction-b");
    let pkg = sb.store_package();
    let real = elsewhere.dir.join("cache");
    elsewhere.live(&real.join("Roaming").join("Claude"));
    assert!(junction(&pkg.join("LocalCache"), &real));
    assert!(matches!(place(&sb), ClaudeDesktopPlace::StoreUnknown { .. }));
    assert!(!config_in(&real.join("Roaming").join("Claude")).exists());

    // Candidate C is a junction, B and A are absent: still not used.
    let sb = Sandbox::new("junction-c");
    sb.store_package();
    assert!(junction(&sb.dir.join("appdata").join("Claude"), &outside));
    assert!(matches!(place(&sb), ClaudeDesktopPlace::StoreUnknown { .. }));

    // The package folder itself is a junction: it is not a Store install at all, so the regular rules apply.
    let sb = Sandbox::new("junction-pkg");
    assert!(junction(&sb.local().join("Packages").join(PACKAGE), &outside));
    assert!(sb.env.claude_desktop_msix().is_none());
    assert!(matches!(place(&sb), ClaudeDesktopPlace::Regular(_)));

    // A live candidate beside a rejected one is still found (the rejected one is skipped, not fatal).
    let sb = Sandbox::new("junction-skip");
    sb.store_package();
    assert!(junction(&sb.local().join("Claude-Data").join(PACKAGE), &outside));
    let b = sb.package_roaming();
    assert_eq!(place(&sb), ClaudeDesktopPlace::Store { dir: b, which: StoreFolder::PackageRoaming });
}

/// Read-only look at this PC's real Claude Desktop (nothing is written):
/// `cargo test --lib live_claude_desktop -- --ignored --nocapture`.
#[test]
#[ignore = "reads the real folders of the PC it runs on"]
fn live_claude_desktop_on_this_pc() {
    let env = Env::current();
    let st = status(App::ClaudeDesktop, &env, &SystemCli, &exe());
    println!("place: {:?}", env.claude_desktop_place());
    println!("path: {}", st.path);
    println!("file_exists: {}  state: {:?}  method: {}", st.file_exists, st.state, st.method);
    println!("problem: {:?}  problem_kind: {:?}  app_running: {}", st.problem, st.problem_kind, st.app_running);
}

#[test]
fn status_says_when_claude_desktop_is_running() {
    struct Running;
    impl Cli for Running {
        fn is_running(&self, app: App) -> bool {
            app == App::ClaudeDesktop
        }
        fn find(&self, _: App) -> Option<(PathBuf, Vec<String>)> {
            None
        }
        fn run(&self, _: &(PathBuf, Vec<String>), _: &[String]) -> Result<(), CliFailed> {
            unreachable!()
        }
    }
    let sb = Sandbox::new("running");
    sb.store_package();
    sb.claude_data(PACKAGE);
    assert!(status(App::ClaudeDesktop, &sb.env, &Running, &exe()).app_running);
    assert!(!status(App::Cursor, &sb.env, &Running, &exe()).app_running);
    assert!(!status(App::ClaudeDesktop, &sb.env, &NoCli, &exe()).app_running);
    // Also reported when the config can only be copied.
    let none = Sandbox::new("running-none");
    none.store_package();
    assert!(status(App::ClaudeDesktop, &none.env, &Running, &exe()).app_running);
}

