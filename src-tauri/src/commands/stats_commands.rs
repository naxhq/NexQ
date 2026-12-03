use rusqlite::Connection;
use tauri::{command, State};

use crate::state::AppState;
use crate::stats::{self, MeetingStats, Period, Scope, StatsLine};

/// Reads on a connection of its own when there is one, so a meeting being saved never waits for it,
/// and on the shared one otherwise. Runs off the async threads: it is a pass over the saved meetings.
async fn read<T: Send + 'static>(state: &AppState, f: impl Fn(&Connection) -> Result<T, String> + Send + 'static) -> Result<T, String> {
    let readers = state.readers.clone();
    let database = state.database.clone();
    tokio::task::spawn_blocking(move || {
        if let Some(Ok(out)) = readers.as_ref().map(|r| r.with(&f)) {
            return out;
        }
        let db = database.ok_or_else(|| "Database not initialized".to_string())?;
        let guard = db.lock().map_err(|e| format!("Failed to lock database: {e}"))?;
        f(guard.connection())
    })
    .await
    .map_err(|e| format!("The stats were interrupted: {e}"))?
}

/// The Stats view: `scope` is "all" or a workspace id, `period` is "month", "quarter" or "year" (calendar, up to today).
#[command]
pub async fn get_meeting_stats(scope: String, period: String, state: State<'_, AppState>) -> Result<MeetingStats, String> {
    let period = Period::parse(&period)?;
    let scope = Scope::parse(&scope);
    read(&state, move |conn| {
        let now = chrono::Local::now();
        stats::compute(conn, &scope, period, stats::SystemZone, now.date_naive())
    })
    .await
}

/// The "This month" card on the home: this month and the last 12 weeks, no lines read.
#[command]
pub async fn get_stats_line(scope: String, state: State<'_, AppState>) -> Result<StatsLine, String> {
    let scope = Scope::parse(&scope);
    read(&state, move |conn| {
        let now = chrono::Local::now();
        stats::compute_line(conn, &scope, stats::SystemZone, now.date_naive())
    })
    .await
}
