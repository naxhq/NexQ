//! How many CPU threads a local speech engine session gets.
//!
//! Two local sessions (You and Them) decode at the same time. With 4 threads
//! each they fight over the same cores and the slower tail latencies grow
//! (measured: partial spacing p95 1.3-1.4 s at 4 threads, 0.9-1.0 s at 2).

use std::sync::atomic::{AtomicUsize, Ordering};

/// Local engine sessions (providers) that exist right now.
static LIVE_LOCAL_SESSIONS: AtomicUsize = AtomicUsize::new(0);

/// Held by a local provider for as long as it exists; counts it as a live local session.
#[derive(Debug)]
pub struct LocalSession(());

impl LocalSession {
    pub fn register() -> Self {
        LIVE_LOCAL_SESSIONS.fetch_add(1, Ordering::SeqCst);
        Self(())
    }
}

impl Drop for LocalSession {
    fn drop(&mut self) {
        LIVE_LOCAL_SESSIONS.fetch_sub(1, Ordering::SeqCst);
    }
}

/// Threads for a session that starts now. Read when a stream starts, when both
/// sides' providers already exist.
pub fn session_threads() -> usize {
    let live = LIVE_LOCAL_SESSIONS.load(Ordering::SeqCst);
    let cpus = std::thread::available_parallelism().map(|n| n.get()).unwrap_or(4);
    threads_for(live, cpus, std::env::var("NEXQ_ORT_THREADS").ok().as_deref())
}

/// The decision itself: `NEXQ_ORT_THREADS` wins; otherwise 4 threads for a
/// lone session and 2 each when two or more run; never more than the CPUs.
pub fn threads_for(live_sessions: usize, logical_cpus: usize, override_value: Option<&str>) -> usize {
    if let Some(n) = override_value.and_then(|v| v.trim().parse::<usize>().ok()).filter(|n| *n > 0) {
        return n;
    }
    let wanted = if live_sessions >= 2 { 2 } else { 4 };
    wanted.min(logical_cpus.max(1))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_lone_local_session_gets_four_threads() {
        assert_eq!(threads_for(1, 16, None), 4);
        assert_eq!(threads_for(0, 16, None), 4);
    }

    #[test]
    fn two_local_sessions_get_two_threads_each() {
        assert_eq!(threads_for(2, 16, None), 2);
        assert_eq!(threads_for(2, 4, None), 2);
    }

    #[test]
    fn never_more_threads_than_cpus() {
        assert_eq!(threads_for(1, 2, None), 2);
        assert_eq!(threads_for(2, 1, None), 1);
        assert_eq!(threads_for(1, 0, None), 1);
    }

    #[test]
    fn the_env_override_wins_unless_it_is_not_a_positive_number() {
        assert_eq!(threads_for(2, 4, Some("6")), 6);
        assert_eq!(threads_for(2, 4, Some(" 3 ")), 3);
        assert_eq!(threads_for(2, 4, Some("0")), 2);
        assert_eq!(threads_for(2, 4, Some("many")), 2);
    }

    #[test]
    fn a_provider_counts_while_it_exists() {
        // Other tests may create providers at the same time, so only bounds are checked.
        let a = LocalSession::register();
        let b = LocalSession::register();
        assert!(LIVE_LOCAL_SESSIONS.load(Ordering::SeqCst) >= 2);
        drop((a, b));
    }
}
