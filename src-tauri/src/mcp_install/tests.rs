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
    fn run(&self, _: &(PathBuf, Vec<String>), _: &[String]) -> Result<(), String> {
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
        assert!(err.contains("Copy the config"), "{err}");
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

    fn run(&self, _: &(PathBuf, Vec<String>), args: &[String]) -> Result<(), String> {
        self.calls.borrow_mut().push(args.to_vec());
        if self.fail {
            return Err("boom".into());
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
    assert!(err.contains("boom"), "{err}");
    assert_eq!(sb.text(App::ClaudeCode), "{ \"a\": 1 }");
    assert_eq!(sb.backups(App::ClaudeCode).len(), 1);

    // A command that succeeds but writes nothing.
    struct Silent;
    impl Cli for Silent {
        fn find(&self, app: App) -> Option<(PathBuf, Vec<String>)> {
            (app == App::ClaudeCode).then(|| (PathBuf::from("x"), Vec::new()))
        }
        fn run(&self, _: &(PathBuf, Vec<String>), _: &[String]) -> Result<(), String> {
            Ok(())
        }
    }
    assert!(install(App::ClaudeCode, &sb.env, &Silent, &exe(), "T2").unwrap_err().contains("doesn't show the change"));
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

#[test]
fn claude_desktop_from_the_store_is_copy_only() {
    let sb = Sandbox::new("msix");
    // not installed from the Store: edited as before
    assert!(sb.env.manual_only_reason(App::ClaudeDesktop).is_none());
    let packages = sb.dir.join("local").join("Packages");
    std::fs::create_dir_all(packages.join("Microsoft.Other_abc")).unwrap();
    assert!(sb.env.manual_only_reason(App::ClaudeDesktop).is_none(), "another package is not Claude");

    std::fs::create_dir_all(packages.join("Claude_pzs8sxrjxfjjc")).unwrap();
    let reason = sb.env.manual_only_reason(App::ClaudeDesktop).unwrap();
    assert!(reason.contains("Microsoft Store") && reason.contains("Copy the config"), "{reason}");
    assert!(sb.env.manual_only_reason(App::Cursor).is_none(), "only Claude Desktop is affected");

    // status says why, and install and remove touch nothing
    let st = status(App::ClaudeDesktop, &sb.env, &NoCli, &exe());
    assert_eq!(st.state, EntryState::NotInstalled);
    assert_eq!(st.problem.as_deref(), Some(reason.as_str()));
    assert_eq!(st.problem_kind, Some(ProblemKind::StoreUnknown));
    assert_eq!(serde_json::to_value(&st).unwrap()["problem_kind"], "store_unknown");
    assert!(install(App::ClaudeDesktop, &sb.env, &NoCli, &exe(), "T1").is_err());
    assert!(remove(App::ClaudeDesktop, &sb.env, &NoCli, &exe(), "T2").is_err());
    assert!(!sb.path(App::ClaudeDesktop).exists(), "no file was created");
    // the other apps still install
    assert!(install(App::Cursor, &sb.env, &NoCli, &exe(), "T3").unwrap().changed);
}
