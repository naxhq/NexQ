//! The `PATH` used to find and run the CLI agents.
//!
//! On macOS an app opened from Finder, the Dock or Launchpad is started by
//! `launchd` with only `/usr/bin:/bin:/usr/sbin:/sbin`: a `claude` installed
//! with Homebrew, npm (nvm) or any tool that puts its folder on the PATH in the
//! shell profile is then not found, and a `claude` that is a script (an npm
//! shim needs `node`) would not start. So on macOS the login shell's `PATH` is
//! read once and its folders are added after this process's own.
//! Elsewhere the process `PATH` is used as it is.

// Only macOS reads the login shell; the helpers stay compiled (and tested) elsewhere.
#![cfg_attr(not(target_os = "macos"), allow(dead_code))]

use std::ffi::{OsStr, OsString};
use std::path::{Path, PathBuf};
use std::time::Duration;

/// How long reading the login shell's `PATH` may take. A shell profile that
/// waits for input (or attaches to tmux) is killed after this.
const SHELL_PATH_TIMEOUT: Duration = Duration::from_secs(5);

/// Printed by the shell around its `PATH`, so whatever its profile writes to
/// stdout is not read as part of it.
const START_MARK: &str = "__NEXQ_SHELL_PATH_START__";
const END_MARK: &str = "__NEXQ_SHELL_PATH_END__";

/// The `PATH` to search for a CLI agent and to give the process it runs.
/// On macOS the first call may run the login shell (see the module docs):
/// call it from a blocking context.
pub fn search_path() -> Option<OsString> {
    let own = std::env::var_os("PATH");
    #[cfg(target_os = "macos")]
    {
        static SHELL: std::sync::OnceLock<Option<OsString>> = std::sync::OnceLock::new();
        let shell = SHELL.get_or_init(|| {
            let found = login_shell_path(&login_shell(), SHELL_PATH_TIMEOUT);
            match &found {
                Some(p) => log::info!("cli_agent: login shell PATH has {} folder(s)", std::env::split_paths(p).count()),
                None => log::warn!("cli_agent: could not read the login shell PATH; using the app's own"),
            }
            found
        });
        merge_paths(own.as_deref(), shell.as_deref())
    }
    #[cfg(not(target_os = "macos"))]
    {
        own
    }
}

/// Reads the login shell's `PATH` in the background at start (macOS), so the
/// first CLI agent lookup or spawn finds it ready instead of waiting for the
/// shell (up to [`SHELL_PATH_TIMEOUT`]) on whatever thread asked first.
pub fn warm_up() {
    #[cfg(target_os = "macos")]
    {
        let _ = std::thread::Builder::new().name("shell-path".into()).spawn(|| {
            let _ = search_path();
        });
    }
}

/// The user's shell: `SHELL` when it names an absolute path, `/bin/zsh` (the
/// macOS default) otherwise.
fn login_shell() -> PathBuf {
    std::env::var_os("SHELL")
        .map(PathBuf::from)
        .filter(|p| p.is_absolute() && p.is_file())
        .unwrap_or_else(|| PathBuf::from("/bin/zsh"))
}

/// The `PATH` an interactive login `shell` sets up, or `None` when the shell
/// can't be run, fails, prints no marked `PATH` or takes longer than `timeout`.
/// `printenv` prints the exported `PATH` joined with `:` in every shell (fish
/// included); stdin is closed and stderr dropped.
#[cfg(unix)]
fn login_shell_path(shell: &Path, timeout: Duration) -> Option<OsString> {
    use std::io::{BufRead, BufReader};
    use std::process::{Command, Stdio};
    use std::time::Instant;

    let script = format!("echo {START_MARK}; /usr/bin/printenv PATH; echo {END_MARK}");
    let mut cmd = Command::new(shell);
    cmd.args(["-l", "-i", "-c", &script]).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null());
    if let Some(home) = std::env::var_os("HOME").filter(|h| Path::new(h).is_absolute()) {
        cmd.current_dir(home);
    }
    let mut child = cmd.spawn().ok()?;
    let stdout = child.stdout.take()?;
    // The reader stops at the end mark, not at the end of the stream: a profile that leaves a background
    // process holding the shell's stdout would keep the stream open long after the shell has printed
    // everything (and long after it has exited).
    let (tx, rx) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        let mut out = String::new();
        for line in BufReader::new(stdout).split(b'\n') {
            let Ok(line) = line else { break };
            let text = String::from_utf8_lossy(&line).into_owned();
            let done = text.trim() == END_MARK;
            out.push_str(&text);
            out.push('\n');
            if done {
                break;
            }
        }
        let _ = tx.send(out);
    });
    let deadline = Instant::now() + timeout;
    let Ok(output) = rx.recv_timeout(timeout) else {
        let _ = child.kill();
        let _ = child.wait();
        return None;
    };
    // The shell has printed its answer. It normally exits at once; one that fails is not trusted. One
    // that lingers (an exit hook of its profile) is killed: the answer is already here.
    let grace = Duration::from_millis(500).min(deadline.saturating_duration_since(Instant::now()));
    let until = Instant::now() + grace;
    let failed = loop {
        match child.try_wait() {
            Ok(Some(status)) => break !status.success(),
            Ok(None) if Instant::now() < until => std::thread::sleep(Duration::from_millis(10)),
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                break false;
            }
        }
    };
    if failed {
        return None;
    }
    parse_marked_path(&output)
}

#[cfg(not(unix))]
fn login_shell_path(_shell: &Path, _timeout: Duration) -> Option<OsString> {
    None
}

/// The line between the start and end marks of the shell's output (see
/// [`login_shell_path`]); `None` when a mark is missing or the line is empty.
fn parse_marked_path(output: &str) -> Option<OsString> {
    let mut lines = output.lines().map(str::trim);
    lines.find(|l| *l == START_MARK)?;
    let path = lines.next()?;
    if path.is_empty() || path == END_MARK || lines.next()? != END_MARK {
        return None;
    }
    Some(OsString::from(path))
}

/// `own`'s folders in order, then those of `shell` that are absolute and not
/// already there. `None` when neither has a folder.
fn merge_paths(own: Option<&OsStr>, shell: Option<&OsStr>) -> Option<OsString> {
    let mut dirs: Vec<PathBuf> = own.map(|p| std::env::split_paths(p).collect()).unwrap_or_default();
    for dir in shell.map(|p| std::env::split_paths(p).collect::<Vec<_>>()).unwrap_or_default() {
        if dir.is_absolute() && !dirs.contains(&dir) {
            dirs.push(dir);
        }
    }
    if dirs.is_empty() {
        return own.map(OsStr::to_os_string);
    }
    std::env::join_paths(dirs).ok().or_else(|| own.map(OsStr::to_os_string))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_marked_line_is_the_path_whatever_the_profile_prints() {
        let out = format!("Welcome!\nnvm: using node 22\n{START_MARK}\n/opt/homebrew/bin:/usr/bin\n{END_MARK}\nbye\n");
        assert_eq!(parse_marked_path(&out), Some(OsString::from("/opt/homebrew/bin:/usr/bin")));
    }

    #[test]
    fn missing_marks_or_an_empty_path_give_nothing() {
        assert_eq!(parse_marked_path("/usr/bin:/bin\n"), None);
        assert_eq!(parse_marked_path(&format!("{START_MARK}\n/usr/bin\n")), None);
        assert_eq!(parse_marked_path(&format!("{START_MARK}\n\n{END_MARK}\n")), None);
        assert_eq!(parse_marked_path(&format!("{START_MARK}\n{END_MARK}\n")), None);
    }

    #[cfg(unix)]
    #[test]
    fn the_shell_folders_come_after_the_apps_own_without_repeats() {
        let merged = merge_paths(
            Some(OsStr::new("/usr/bin:/bin:/usr/sbin:/sbin")),
            Some(OsStr::new("/opt/homebrew/bin:/usr/bin:relative:/Users/me/.nvm/versions/node/v22/bin")),
        );
        assert_eq!(
            merged,
            Some(OsString::from("/usr/bin:/bin:/usr/sbin:/sbin:/opt/homebrew/bin:/Users/me/.nvm/versions/node/v22/bin"))
        );
    }

    #[cfg(unix)]
    #[test]
    fn without_a_shell_path_the_apps_own_is_kept() {
        assert_eq!(merge_paths(Some(OsStr::new("/usr/bin:/bin")), None), Some(OsString::from("/usr/bin:/bin")));
        assert_eq!(merge_paths(None, Some(OsStr::new("/opt/homebrew/bin"))), Some(OsString::from("/opt/homebrew/bin")));
        assert_eq!(merge_paths(None, None), None);
    }

    /// A fake shell: a script that ignores its arguments and runs `body`.
    #[cfg(unix)]
    fn fake_shell(name: &str, body: &str) -> PathBuf {
        use std::os::unix::fs::PermissionsExt;
        let dir = std::env::temp_dir().join(format!("nexq-shell-path-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let shell = dir.join("shell");
        std::fs::write(&shell, format!("#!/bin/sh\n{body}\n")).unwrap();
        std::fs::set_permissions(&shell, std::fs::Permissions::from_mode(0o755)).unwrap();
        shell
    }

    #[cfg(unix)]
    #[test]
    fn the_login_shell_path_is_read_from_its_marked_output() {
        let shell = fake_shell(
            "ok",
            &format!("echo 'profile noise'\necho {START_MARK}\necho /opt/homebrew/bin:/usr/bin\necho {END_MARK}"),
        );
        assert_eq!(
            login_shell_path(&shell, Duration::from_secs(5)),
            Some(OsString::from("/opt/homebrew/bin:/usr/bin"))
        );
    }

    #[cfg(unix)]
    #[test]
    fn a_shell_that_hangs_or_fails_gives_nothing() {
        let slow = fake_shell("slow", "sleep 5");
        let started = std::time::Instant::now();
        assert_eq!(login_shell_path(&slow, Duration::from_millis(200)), None);
        assert!(started.elapsed() < Duration::from_secs(3), "the shell is killed at the timeout");
        let failing = fake_shell("fail", &format!("echo {START_MARK}\necho /usr/bin\necho {END_MARK}\nexit 1"));
        assert_eq!(login_shell_path(&failing, Duration::from_secs(5)), None);
        assert_eq!(login_shell_path(Path::new("/nonexistent/shell"), Duration::from_secs(1)), None);
    }

    /// A profile that leaves a background process holding the shell's stdout must not cost the PATH:
    /// the answer is read up to its end mark, not up to the end of the stream.
    #[cfg(unix)]
    #[test]
    fn a_background_process_holding_stdout_does_not_lose_the_path() {
        let shell = fake_shell(
            "background",
            &format!("sleep 4 &\necho {START_MARK}\necho /opt/homebrew/bin:/usr/bin\necho {END_MARK}"),
        );
        let started = std::time::Instant::now();
        assert_eq!(login_shell_path(&shell, Duration::from_secs(2)), Some(OsString::from("/opt/homebrew/bin:/usr/bin")));
        assert!(started.elapsed() < Duration::from_secs(2), "it did not wait for the background process");
    }
}
