//! Decode time per tagged inference thread, for the ignored live latency test
//! (`tests/live_latency.rs`). Off unless the test enables it; the cost when off
//! is one atomic load per decode.
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Instant;

static ENABLED: AtomicBool = AtomicBool::new(false);
/// Per thread name: total decode ns, decode count, longest decode ns.
type ThreadStats = HashMap<String, (u64, u64, u64)>;
static STATS: Mutex<Option<ThreadStats>> = Mutex::new(None);

pub fn enable() {
    ENABLED.store(true, Ordering::SeqCst);
}

/// Runs `f`, adding its wall time to the counter of the current thread's name.
pub fn timed<T>(f: impl FnOnce() -> T) -> T {
    if !ENABLED.load(Ordering::Relaxed) {
        return f();
    }
    let t = Instant::now();
    let r = f();
    let ns = t.elapsed().as_nanos() as u64;
    let name = std::thread::current().name().unwrap_or("?").to_string();
    if let Ok(mut g) = STATS.lock() {
        let e = g.get_or_insert_with(HashMap::new).entry(name).or_insert((0, 0, 0));
        e.0 += ns;
        e.1 += 1;
        e.2 = e.2.max(ns);
    }
    r
}

/// (total ns, decode count, longest decode ns) per thread name.
pub fn snapshot() -> HashMap<String, (u64, u64, u64)> {
    STATS.lock().ok().and_then(|g| g.clone()).unwrap_or_default()
}

/// Suffix for inference thread names (set by the test before each provider starts).
pub fn tag() -> String {
    std::env::var("NEXQ_LAT_TAG").unwrap_or_default()
}
