//! Frees models that stay loaded outside meetings once nobody has used them for a while.
//!
//! The live speech models are not managed here: each side loads its model when a meeting
//! starts and drops it when the meeting ends (the sessions live inside the inference thread,
//! see `stt::ort_streaming::ModelProbe`). What stays loaded between meetings is whatever a
//! feature loaded lazily and kept: the OPUS-MT translation model today, and the models of
//! background jobs (import, re-transcription) that register themselves through
//! [`IdleUnloadManager::register`] and hold a [`JobLease`] while they run.
//!
//! Nothing is ever unloaded during a meeting or while a job holds a lease; the countdown
//! starts again when the meeting or the job ends.

use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

/// Minutes of idleness that free a model when the setting is missing or unreadable.
pub const DEFAULT_IDLE_MINUTES: u32 = 10;

/// How long a model may sit unused before it is freed.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum IdleTimeout {
    Minutes(u32),
    Never,
}

impl IdleTimeout {
    /// The saved setting is a number of minutes: 5, 10 or 30, or 0 for "Never". A config
    /// from before the setting existed, or any other value, means the default (10).
    pub fn from_setting(saved: Option<i64>) -> Self {
        match saved {
            Some(0) => IdleTimeout::Never,
            Some(5) => IdleTimeout::Minutes(5),
            Some(10) => IdleTimeout::Minutes(10),
            Some(30) => IdleTimeout::Minutes(30),
            _ => IdleTimeout::Minutes(DEFAULT_IDLE_MINUTES),
        }
    }

    pub fn as_setting(self) -> u32 {
        match self {
            IdleTimeout::Never => 0,
            IdleTimeout::Minutes(m) => m,
        }
    }

    fn as_millis(self) -> Option<u64> {
        match self {
            IdleTimeout::Never => None,
            IdleTimeout::Minutes(m) => Some(m as u64 * 60_000),
        }
    }
}

/// Source of time; a fake one stands in for it in tests.
pub trait Clock: Send + Sync {
    /// Milliseconds since an arbitrary start.
    fn now_ms(&self) -> u64;
}

pub struct SystemClock {
    start: Instant,
}

impl SystemClock {
    pub fn new() -> Self {
        Self { start: Instant::now() }
    }
}

impl Default for SystemClock {
    fn default() -> Self {
        Self::new()
    }
}

impl Clock for SystemClock {
    fn now_ms(&self) -> u64 {
        self.start.elapsed().as_millis() as u64
    }
}

/// A model that can be freed and reloads itself on the next use.
pub trait IdleResource: Send + Sync {
    /// Whether the model is in memory right now.
    fn is_loaded(&self) -> bool;
    /// Frees the model. It loads again the next time it is used.
    fn unload(&self);
}

struct Entry {
    name: String,
    resource: Arc<dyn IdleResource>,
    last_used_ms: u64,
}

/// Held while a background job runs; no model is freed meanwhile. Dropping it starts the
/// idle countdown again.
pub struct JobLease {
    jobs: Arc<AtomicUsize>,
    last_busy_ms: Arc<AtomicU64>,
    clock: Arc<dyn Clock>,
}

impl Drop for JobLease {
    fn drop(&mut self) {
        self.last_busy_ms.store(self.clock.now_ms(), Ordering::SeqCst);
        self.jobs.fetch_sub(1, Ordering::SeqCst);
    }
}

pub struct IdleUnloadManager {
    clock: Arc<dyn Clock>,
    meeting_active: Arc<AtomicBool>,
    jobs: Arc<AtomicUsize>,
    /// The last time a meeting or a job was seen running (or ended).
    last_busy_ms: Arc<AtomicU64>,
    timeout: Mutex<IdleTimeout>,
    entries: Mutex<Vec<Entry>>,
}

impl IdleUnloadManager {
    pub fn new(clock: Arc<dyn Clock>, meeting_active: Arc<AtomicBool>) -> Self {
        let now = clock.now_ms();
        Self {
            clock,
            meeting_active,
            jobs: Arc::new(AtomicUsize::new(0)),
            last_busy_ms: Arc::new(AtomicU64::new(now)),
            timeout: Mutex::new(IdleTimeout::Minutes(DEFAULT_IDLE_MINUTES)),
            entries: Mutex::new(Vec::new()),
        }
    }

    pub fn set_timeout(&self, timeout: IdleTimeout) {
        if let Ok(mut current) = self.timeout.lock() {
            *current = timeout;
        }
    }

    pub fn timeout(&self) -> IdleTimeout {
        self.timeout.lock().map(|t| *t).unwrap_or(IdleTimeout::Minutes(DEFAULT_IDLE_MINUTES))
    }

    /// Starts managing `resource` under `name`; a resource already registered under that
    /// name is replaced (and so released).
    pub fn register(&self, name: &str, resource: Arc<dyn IdleResource>) {
        let now = self.clock.now_ms();
        let Ok(mut entries) = self.entries.lock() else { return };
        entries.retain(|e| e.name != name);
        entries.push(Entry { name: name.to_string(), resource, last_used_ms: now });
    }

    pub fn unregister(&self, name: &str) {
        if let Ok(mut entries) = self.entries.lock() {
            entries.retain(|e| e.name != name);
        }
    }

    /// The model `name` was just used (or just loaded).
    pub fn touch(&self, name: &str) {
        let now = self.clock.now_ms();
        if let Ok(mut entries) = self.entries.lock() {
            if let Some(entry) = entries.iter_mut().find(|e| e.name == name) {
                entry.last_used_ms = now;
            }
        }
    }

    /// A background job (import, re-transcription, a speed check) starts: no model is freed
    /// until the lease is dropped.
    pub fn job_lease(&self) -> JobLease {
        self.jobs.fetch_add(1, Ordering::SeqCst);
        self.last_busy_ms.store(self.clock.now_ms(), Ordering::SeqCst);
        JobLease { jobs: Arc::clone(&self.jobs), last_busy_ms: Arc::clone(&self.last_busy_ms), clock: Arc::clone(&self.clock) }
    }

    /// Whether a meeting or a job is running.
    pub fn is_busy(&self) -> bool {
        self.meeting_active.load(Ordering::SeqCst) || self.jobs.load(Ordering::SeqCst) > 0
    }

    /// Frees every loaded model that has been idle longer than the timeout. Called on a
    /// timer. Returns the names that were freed.
    pub fn tick(&self) -> Vec<String> {
        let now = self.clock.now_ms();
        if self.is_busy() {
            // Idleness is counted from the end of the meeting or job.
            self.last_busy_ms.store(now, Ordering::SeqCst);
            return Vec::new();
        }
        let Some(limit) = self.timeout().as_millis() else { return Vec::new() };
        let busy_until = self.last_busy_ms.load(Ordering::SeqCst);

        // Decide under the lock, free outside it: unloading can wait on a model in use.
        let due: Vec<(String, Arc<dyn IdleResource>)> = {
            let Ok(entries) = self.entries.lock() else { return Vec::new() };
            entries
                .iter()
                .filter(|e| now.saturating_sub(e.last_used_ms.max(busy_until)) >= limit && e.resource.is_loaded())
                .map(|e| (e.name.clone(), Arc::clone(&e.resource)))
                .collect()
        };

        let mut freed = Vec::new();
        for (name, resource) in due {
            // A meeting may have started while an earlier model was being freed.
            if self.is_busy() {
                break;
            }
            resource.unload();
            log::info!("Freed idle model '{name}'");
            freed.push(name);
        }
        freed
    }
}

/// How often the timer checks.
pub const TICK_EVERY: Duration = Duration::from_secs(15);

/// Runs [`IdleUnloadManager::tick`] every [`TICK_EVERY`] for as long as the app lives.
pub fn spawn_timer(manager: Arc<IdleUnloadManager>) {
    tauri::async_runtime::spawn(async move {
        let mut interval = tokio::time::interval(TICK_EVERY);
        loop {
            interval.tick().await;
            let manager = Arc::clone(&manager);
            // Freeing a model can wait for one that is mid-use: off the async threads.
            let _ = tokio::task::spawn_blocking(move || manager.tick()).await;
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[derive(Default)]
    struct FakeClock(AtomicU64);

    impl FakeClock {
        fn advance_minutes(&self, minutes: u64) {
            self.0.fetch_add(minutes * 60_000, Ordering::SeqCst);
        }
    }

    impl Clock for FakeClock {
        fn now_ms(&self) -> u64 {
            self.0.load(Ordering::SeqCst)
        }
    }

    struct FakeModel {
        loaded: AtomicBool,
        unloads: AtomicUsize,
    }

    impl FakeModel {
        fn loaded() -> Arc<Self> {
            Arc::new(Self { loaded: AtomicBool::new(true), unloads: AtomicUsize::new(0) })
        }
    }

    impl IdleResource for FakeModel {
        fn is_loaded(&self) -> bool {
            self.loaded.load(Ordering::SeqCst)
        }
        fn unload(&self) {
            self.loaded.store(false, Ordering::SeqCst);
            self.unloads.fetch_add(1, Ordering::SeqCst);
        }
    }

    struct Rig {
        clock: Arc<FakeClock>,
        meeting: Arc<AtomicBool>,
        manager: IdleUnloadManager,
        model: Arc<FakeModel>,
    }

    fn rig() -> Rig {
        let clock = Arc::new(FakeClock::default());
        let meeting = Arc::new(AtomicBool::new(false));
        let manager = IdleUnloadManager::new(clock.clone(), meeting.clone());
        let model = FakeModel::loaded();
        manager.register("opus-mt", model.clone());
        Rig { clock, meeting, manager, model }
    }

    #[test]
    fn a_missing_or_odd_setting_means_ten_minutes() {
        assert_eq!(IdleTimeout::from_setting(None), IdleTimeout::Minutes(10));
        assert_eq!(IdleTimeout::from_setting(Some(7)), IdleTimeout::Minutes(10));
        assert_eq!(IdleTimeout::from_setting(Some(-1)), IdleTimeout::Minutes(10));
        assert_eq!(IdleTimeout::from_setting(Some(5)), IdleTimeout::Minutes(5));
        assert_eq!(IdleTimeout::from_setting(Some(30)), IdleTimeout::Minutes(30));
        assert_eq!(IdleTimeout::from_setting(Some(0)), IdleTimeout::Never);
        assert_eq!(IdleTimeout::from_setting(Some(0)).as_setting(), 0);
        assert_eq!(IdleTimeout::from_setting(None).as_setting(), 10);
    }

    #[test]
    fn a_new_manager_waits_ten_minutes() {
        let rig = rig();
        assert_eq!(rig.manager.timeout(), IdleTimeout::Minutes(10));
        rig.clock.advance_minutes(9);
        assert!(rig.manager.tick().is_empty());
        assert!(rig.model.is_loaded());
        rig.clock.advance_minutes(1);
        assert_eq!(rig.manager.tick(), vec!["opus-mt".to_string()]);
        assert!(!rig.model.is_loaded());
        // Already freed: nothing to do on the next tick.
        rig.clock.advance_minutes(60);
        assert!(rig.manager.tick().is_empty());
        assert_eq!(rig.model.unloads.load(Ordering::SeqCst), 1);
    }

    #[test]
    fn using_the_model_restarts_the_countdown() {
        let rig = rig();
        rig.clock.advance_minutes(8);
        rig.manager.touch("opus-mt");
        rig.clock.advance_minutes(8);
        assert!(rig.manager.tick().is_empty(), "16 minutes since loading, 8 since the last use");
        rig.clock.advance_minutes(2);
        assert_eq!(rig.manager.tick().len(), 1);
    }

    #[test]
    fn each_timeout_is_honoured_and_never_keeps_the_model() {
        for (timeout, minutes) in [(IdleTimeout::Minutes(5), 5), (IdleTimeout::Minutes(30), 30)] {
            let rig = rig();
            rig.manager.set_timeout(timeout);
            rig.clock.advance_minutes(minutes - 1);
            assert!(rig.manager.tick().is_empty(), "{timeout:?}");
            rig.clock.advance_minutes(1);
            assert_eq!(rig.manager.tick().len(), 1, "{timeout:?}");
        }
        let rig = rig();
        rig.manager.set_timeout(IdleTimeout::Never);
        rig.clock.advance_minutes(24 * 60);
        assert!(rig.manager.tick().is_empty());
        assert!(rig.model.is_loaded());
    }

    #[test]
    fn nothing_is_freed_during_a_meeting_and_the_countdown_starts_when_it_ends() {
        let rig = rig();
        rig.meeting.store(true, Ordering::SeqCst);
        // A two-hour meeting, with the timer ticking along.
        for _ in 0..8 {
            rig.clock.advance_minutes(15);
            assert!(rig.manager.tick().is_empty());
        }
        assert!(rig.model.is_loaded());
        rig.meeting.store(false, Ordering::SeqCst);
        rig.clock.advance_minutes(9);
        assert!(rig.manager.tick().is_empty(), "9 minutes after the meeting");
        rig.clock.advance_minutes(1);
        assert_eq!(rig.manager.tick().len(), 1);
    }

    #[test]
    fn nothing_is_freed_while_a_job_runs_and_the_countdown_starts_when_it_ends() {
        let rig = rig();
        let lease = rig.manager.job_lease();
        assert!(rig.manager.is_busy());
        rig.clock.advance_minutes(45);
        assert!(rig.manager.tick().is_empty());
        let second = rig.manager.job_lease();
        drop(lease);
        rig.clock.advance_minutes(45);
        assert!(rig.manager.tick().is_empty(), "one job is still running");
        drop(second);
        assert!(!rig.manager.is_busy());
        rig.clock.advance_minutes(9);
        assert!(rig.manager.tick().is_empty(), "9 minutes after the last job ended");
        rig.clock.advance_minutes(1);
        assert_eq!(rig.manager.tick().len(), 1);
    }

    #[test]
    fn a_job_ending_between_ticks_still_gets_its_full_countdown() {
        let rig = rig();
        let lease = rig.manager.job_lease();
        rig.clock.advance_minutes(30);
        drop(lease); // ends without a tick having seen it
        rig.clock.advance_minutes(5);
        assert!(rig.manager.tick().is_empty());
    }

    #[test]
    fn models_are_independent_and_re_registering_replaces() {
        let rig = rig();
        let other = FakeModel::loaded();
        rig.manager.register("import-job", other.clone());
        rig.clock.advance_minutes(6);
        rig.manager.touch("import-job");
        rig.clock.advance_minutes(5);
        assert_eq!(rig.manager.tick(), vec!["opus-mt".to_string()]);
        assert!(other.is_loaded());
        // A model that is not loaded is left alone.
        let idle_empty = Arc::new(FakeModel { loaded: AtomicBool::new(false), unloads: AtomicUsize::new(0) });
        rig.manager.register("empty", idle_empty.clone());
        rig.clock.advance_minutes(60);
        rig.manager.tick();
        assert_eq!(idle_empty.unloads.load(Ordering::SeqCst), 0);
        // Registering again under the same name replaces the earlier resource.
        let replacement = FakeModel::loaded();
        rig.manager.register("import-job", replacement.clone());
        rig.clock.advance_minutes(60);
        rig.manager.tick();
        assert_eq!(replacement.unloads.load(Ordering::SeqCst), 1);
    }

    #[test]
    fn a_meeting_that_starts_while_freeing_stops_the_rest() {
        struct StartsMeeting {
            meeting: Arc<AtomicBool>,
            loaded: AtomicBool,
        }
        impl IdleResource for StartsMeeting {
            fn is_loaded(&self) -> bool {
                self.loaded.load(Ordering::SeqCst)
            }
            fn unload(&self) {
                self.loaded.store(false, Ordering::SeqCst);
                self.meeting.store(true, Ordering::SeqCst);
            }
        }
        let clock = Arc::new(FakeClock::default());
        let meeting = Arc::new(AtomicBool::new(false));
        let manager = IdleUnloadManager::new(clock.clone(), meeting.clone());
        manager.register("a", Arc::new(StartsMeeting { meeting: meeting.clone(), loaded: AtomicBool::new(true) }));
        let second = FakeModel::loaded();
        manager.register("b", second.clone());
        clock.advance_minutes(11);
        assert_eq!(manager.tick(), vec!["a".to_string()]);
        assert!(second.is_loaded(), "the meeting began, so the second model stays");
    }
}
