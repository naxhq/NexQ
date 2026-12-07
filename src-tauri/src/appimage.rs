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
}
