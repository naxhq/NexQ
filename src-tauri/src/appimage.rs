//! Running from an AppImage (Linux).
//!
//! The AppImage runtime serves the image over FUSE and starts the app with two descriptors of its
//! own, neither of them close-on-exec:
//!
//! - the read end of a keepalive pipe (descriptor 3): the FUSE server unmounts and exits once
//!   every copy of it is closed;
//! - the mount point (descriptor 1023), to keep the mount busy while the app runs.
//!
//! Every program NexQ started inherited both, among them the NexQ an update relaunches. The new
//! copy then kept the old image alive: its FUSE server and its `/tmp/.mount_*` stayed until
//! logout, one more per update (#230). Helpers NexQ starts (an AI CLI, a terminal) did the same
//! for as long as they ran.

/// Mark every descriptor NexQ inherited above stderr close-on-exec. NexQ keeps them, so its own
/// mount lives as long as it does; what it starts no longer inherits them. Call it at start,
/// before NexQ opens anything of its own (the standard library opens files close-on-exec anyway).
/// Does nothing outside an AppImage.
pub fn keep_runtime_descriptors_to_self() {
    if std::env::var_os("APPIMAGE").is_none() {
        return;
    }
    let Ok(entries) = std::fs::read_dir("/proc/self/fd") else {
        return;
    };
    let fds: Vec<i32> = entries
        .flatten()
        .filter_map(|e| e.file_name().to_str().and_then(|n| n.parse().ok()))
        .filter(|&fd| inherited_from_runtime(fd))
        .collect();
    let marked = fds.into_iter().filter(|&fd| set_cloexec(fd)).count();
    if marked > 0 {
        log::info!("AppImage: {marked} descriptor(s) from the runtime are no longer passed to started programs");
    }
}

/// Everything above stdin, stdout and stderr. (The descriptor `read_dir` itself holds is already
/// closed again by the time the flags are set; `set_cloexec` skips what isn't open.)
fn inherited_from_runtime(fd: i32) -> bool {
    fd > 2
}

/// Wait briefly for WebKitGTK / bwrap child processes of this AppImage process to exit before
/// returning from main, so the AppImage FUSE server does not unmount underneath live `mmap`'d
/// shared libraries (`SIGBUS`). Does nothing outside an AppImage.
pub fn wait_for_webkit_children_before_exit() {
    if std::env::var_os("APPIMAGE").is_none() {
        return;
    }
    let my_pid = std::process::id() as i32;
    // The runtime sets APPDIR to this image's mount point; `$TMPDIR` can move it off `/tmp`.
    let mount = std::env::var("APPDIR").unwrap_or_else(|_| "/tmp/.mount_".to_owned());
    let mut pids = collect_appimage_descendants(my_pid, &read_proc_entries(), &mount);
    if pids.is_empty() {
        return;
    }
    for &pid in &pids {
        if pid > 1 {
            // SAFETY: signaling direct WebKit/bwrap descendants of our own process during exit.
            unsafe { libc::kill(pid, libc::SIGTERM) };
        }
    }
    let start = std::time::Instant::now();
    while !pids.is_empty() && start.elapsed() < std::time::Duration::from_millis(800) {
        std::thread::sleep(std::time::Duration::from_millis(20));
        pids.retain(|&pid| pid_alive(pid));
    }
    if !pids.is_empty() {
        for &pid in &pids {
            if pid > 1 {
                // SAFETY: the same descendants of our own process, still running after SIGTERM.
                unsafe { libc::kill(pid, libc::SIGKILL) };
            }
        }
        let kill_wait = std::time::Instant::now();
        while !pids.is_empty() && kill_wait.elapsed() < std::time::Duration::from_millis(200) {
            std::thread::sleep(std::time::Duration::from_millis(20));
            pids.retain(|&pid| pid_alive(pid));
        }
    }
}

type ProcEntry = (i32, String, char, i32, Option<String>);

fn parse_stat_entry(stat_line: &str) -> Option<(i32, String, char, i32)> {
    let open = stat_line.find('(')?;
    let close = stat_line.rfind(')')?;
    if close <= open {
        return None;
    }
    let pid: i32 = stat_line[..open].trim().parse().ok()?;
    let comm = stat_line[open + 1..close].to_string();
    let rest = stat_line[close + 1..].trim_start();
    let mut fields = rest.split_whitespace();
    let state = fields.next()?.chars().next()?;
    let ppid: i32 = fields.next()?.parse().ok()?;
    Some((pid, comm, state, ppid))
}

fn is_appimage_child(comm: &str, exe_target: Option<&str>, mount: &str) -> bool {
    comm.starts_with("WebKit")
        || comm.starts_with("bwrap")
        || comm.starts_with("xdg-dbus-proxy")
        || exe_target.is_some_and(|p| p.starts_with(mount))
}

fn collect_appimage_descendants(root_pid: i32, entries: &[ProcEntry], mount: &str) -> Vec<i32> {
    let mut tree = std::collections::HashSet::from([root_pid]);
    let mut changed = true;
    while changed {
        changed = false;
        for (pid, _, _, ppid, _) in entries {
            if *pid != root_pid && tree.contains(ppid) && tree.insert(*pid) {
                changed = true;
            }
        }
    }
    entries
        .iter()
        .filter(|(pid, comm, state, _, exe)| {
            *pid != root_pid
                && *state != 'Z'
                && tree.contains(pid)
                && is_appimage_child(comm, exe.as_deref(), mount)
        })
        .map(|(pid, _, _, _, _)| *pid)
        .collect()
}

fn read_proc_entries() -> Vec<ProcEntry> {
    let Ok(entries) = std::fs::read_dir("/proc") else {
        return Vec::new();
    };
    entries
        .flatten()
        .filter_map(|e| {
            let name = e.file_name();
            let pid_str = name.to_str()?;
            if !pid_str.bytes().all(|b| b.is_ascii_digit()) {
                return None;
            }
            let stat = std::fs::read_to_string(e.path().join("stat")).ok()?;
            let (pid, comm, state, ppid) = parse_stat_entry(&stat)?;
            let exe = std::fs::read_link(e.path().join("exe")).ok().map(|p| p.to_string_lossy().into_owned());
            Some((pid, comm, state, ppid, exe))
        })
        .collect()
}

fn pid_alive(pid: i32) -> bool {
    let Ok(stat) = std::fs::read_to_string(format!("/proc/{pid}/stat")) else {
        return false;
    };
    parse_stat_entry(&stat).is_some_and(|(_, _, state, _)| state != 'Z')
}

/// Set close-on-exec on `fd`. False when it isn't open.
fn set_cloexec(fd: i32) -> bool {
    // SAFETY: fcntl on a descriptor number only reads and sets its flags; a closed or invalid one
    // returns -1, which is checked.
    unsafe {
        let flags = libc::fcntl(fd, libc::F_GETFD);
        flags >= 0 && libc::fcntl(fd, libc::F_SETFD, flags | libc::FD_CLOEXEC) >= 0
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::os::fd::AsRawFd;

    #[test]
    fn stdin_stdout_and_stderr_stay_as_they_are() {
        assert!(!inherited_from_runtime(0));
        assert!(!inherited_from_runtime(1));
        assert!(!inherited_from_runtime(2));
        assert!(inherited_from_runtime(3));
        assert!(inherited_from_runtime(1023));
    }

    #[test]
    fn a_marked_descriptor_is_closed_on_exec() {
        // std opens files close-on-exec; clear it to stand in for a runtime descriptor.
        let dir = std::fs::File::open(std::env::temp_dir()).unwrap();
        let fd = dir.as_raw_fd();
        unsafe { libc::fcntl(fd, libc::F_SETFD, 0) };
        assert_eq!(unsafe { libc::fcntl(fd, libc::F_GETFD) } & libc::FD_CLOEXEC, 0);
        assert!(set_cloexec(fd));
        assert_ne!(unsafe { libc::fcntl(fd, libc::F_GETFD) } & libc::FD_CLOEXEC, 0);
        assert!(!set_cloexec(-1));
    }

    #[test]
    fn a_child_no_longer_inherits_a_marked_pipe() {
        let (reader, writer) = std::io::pipe().unwrap();
        let fd = reader.as_raw_fd();
        unsafe { libc::fcntl(fd, libc::F_SETFD, 0) };
        let open_in_child = |fd: i32| {
            std::process::Command::new("sh")
                .arg("-c")
                .arg(format!("[ -e /proc/self/fd/{fd} ]"))
                .status()
                .unwrap()
                .success()
        };
        assert!(open_in_child(fd), "an inherited descriptor reaches the child");
        assert!(set_cloexec(fd));
        assert!(!open_in_child(fd), "a marked one does not");
        drop((reader, writer));
    }

    #[test]
    fn parses_proc_stat_even_with_spaces_and_parens_in_comm() {
        let line = "1234 (WebKitWebProces) S 100 100 100 0 -1 4194304";
        assert_eq!(parse_stat_entry(line), Some((1234, "WebKitWebProces".into(), 'S', 100)));
        let tricky = "5678 (weird (proc) name) R 42 42 42";
        assert_eq!(parse_stat_entry(tricky), Some((5678, "weird (proc) name".into(), 'R', 42)));
    }

    #[test]
    fn collects_webkit_and_bwrap_descendants_skipping_zombies_and_unrelated_apps() {
        let entries = vec![
            (100, "nexq".into(), 'S', 1, Some("/tmp/.mount_NexQ123/usr/bin/nexq".into())),
            (101, "bwrap".into(), 'S', 100, Some("/usr/bin/bwrap".into())),
            (102, "WebKitWebProces".into(), 'S', 101, Some("/tmp/.mount_NexQ123/usr/libexec/WebKitWebProcess".into())),
            (103, "WebKitNetworkPr".into(), 'Z', 101, Some("/tmp/.mount_NexQ123/usr/libexec/WebKitNetworkProcess".into())),
            (104, "xdg-dbus-proxy".into(), 'S', 101, Some("/usr/bin/xdg-dbus-proxy".into())),
            (105, "firefox".into(), 'S', 100, Some("/usr/lib/firefox/firefox".into())),
            (999, "WebKitWebProces".into(), 'S', 50, Some("/tmp/.mount_Other/usr/bin/WebKitWebProcess".into())),
        ];
        assert_eq!(collect_appimage_descendants(100, &entries, "/tmp/.mount_NexQ123"), vec![101, 102, 104]);
    }
}
