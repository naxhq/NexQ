//! "Keep out of AI": a meeting the user marked private is never sent to any AI.
//! Not its transcript, its summary or its extract, in a chat, an automatic summary, a
//! suggestion, the brief, or another AI app that reads the meetings.
//!
//! One column on `meetings` (`ai_private`, v25) holds the switch. Every path
//! that can hand a meeting to a model asks this module, or filters on the
//! column in its own query (the other AI apps' server does). The plain keyword
//! search the app shows on the user's own screen is local and may still find a
//! private meeting; it only marks it.

use std::collections::HashSet;

use rusqlite::{params, Connection};

/// v25: the switch. Meetings from before are not private.
pub fn migrate(conn: &Connection) -> rusqlite::Result<()> {
    crate::db::workspace_migrations::add_column_if_missing(conn, "meetings", "ai_private", "INTEGER NOT NULL DEFAULT 0")
}

/// Whether the meeting is kept out of AI. A database without the column has no
/// private meetings.
pub fn is_private(conn: &Connection, meeting_id: &str) -> bool {
    conn.query_row("SELECT ai_private FROM meetings WHERE id = ?1", params![meeting_id], |r| r.get::<_, i64>(0)).map(|v| v != 0).unwrap_or(false)
}

/// [`is_private`] for a command that holds only the app state (false when the database is not there).
pub fn state_is_private(state: &crate::state::AppState, meeting_id: &str) -> bool {
    let Some(db) = state.database.as_ref() else { return false };
    let Ok(guard) = db.lock() else { return false };
    is_private(guard.connection(), meeting_id)
}

/// A summary written without anyone looking (after a meeting, from a row's menu) never goes to a model for a
/// meeting kept out of AI: the Summary tab of that meeting asks first and is the only way. `unattended` is the
/// command's own "background" flag.
pub fn refuses_unattended_summary(conn: &Connection, unattended: bool, meeting_id: &str) -> bool {
    unattended && is_private(conn, meeting_id)
}

/// [`refuses_unattended_summary`] for a command that holds only the app state.
pub fn state_refuses_unattended_summary(state: &crate::state::AppState, unattended: bool, meeting_id: &str) -> bool {
    unattended && state_is_private(state, meeting_id)
}

/// What a command says when something started on its own (not by the person) would send a private meeting out.
pub const NEEDS_OK: &str = "This meeting is kept out of AI, so NexQ did not send it. NexQ sends it to an AI or cloud service only after you say yes in its own window.";

/// An action the person starts that sends a private meeting to an AI or a cloud service (a question about
/// the meeting, a translation or a transcript made again with a cloud provider). The window asks first and
/// passes `confirmed`; a call without it (a background path) is refused. Not private: never refused.
pub fn refuses_unconfirmed(conn: &Connection, confirmed: bool, meeting_id: &str) -> bool {
    !confirmed && is_private(conn, meeting_id)
}

/// [`refuses_unconfirmed`] for a command that holds only the app state.
pub fn state_refuses_unconfirmed(state: &crate::state::AppState, confirmed: bool, meeting_id: &str) -> bool {
    !confirmed && state_is_private(state, meeting_id)
}

/// What a command says when it refuses to give a private meeting to an AI.
pub const REFUSAL: &str = "This meeting is kept out of AI. Turn off \"Keep out of AI\" for the meeting first.";

/// What the switch says while the meeting is still running: a meeting is kept out of AI after it ends, so the notes,
/// the brief and Assist never run on a private meeting.
pub const LIVE_REFUSAL: &str = "You can keep a meeting out of AI after it ends.";

/// [`LIVE_REFUSAL`] applies when the meeting is the one running now and the switch is being turned on.
pub fn state_refuses_private_while_live(state: &crate::state::AppState, meeting_id: &str, private: bool) -> bool {
    private && state.live_meeting.lock().map(|m| m.as_ref().is_some_and(|m| m.id == meeting_id)).unwrap_or(true)
}

/// The ids of every private meeting (empty when the column is not there).
pub fn private_ids(conn: &Connection) -> HashSet<String> {
    let Ok(mut stmt) = conn.prepare("SELECT id FROM meetings WHERE ai_private = 1") else { return HashSet::new() };
    let Ok(rows) = stmt.query_map([], |r| r.get::<_, String>(0)) else { return HashSet::new() };
    rows.filter_map(Result::ok).collect()
}

/// The private meetings among `ids`.
pub fn private_among(conn: &Connection, ids: &[&str]) -> HashSet<String> {
    if ids.is_empty() {
        return HashSet::new();
    }
    let Ok(json) = serde_json::to_string(ids) else { return HashSet::new() };
    let Ok(mut stmt) = conn.prepare("SELECT id FROM meetings WHERE ai_private = 1 AND id IN (SELECT value FROM json_each(?1))") else {
        return HashSet::new();
    };
    let Ok(rows) = stmt.query_map(params![json], |r| r.get::<_, String>(0)) else { return HashSet::new() };
    rows.filter_map(Result::ok).collect()
}

/// Marks the private meetings of a list (one indexed query).
pub(crate) fn fill_flags(conn: &Connection, items: &mut [crate::db::meetings::MeetingSummary]) {
    if items.is_empty() {
        return;
    }
    let ids: Vec<&str> = items.iter().map(|m| m.id.as_str()).collect();
    let private = private_among(conn, &ids);
    if private.is_empty() {
        return;
    }
    for item in items {
        item.ai_private = private.contains(&item.id);
    }
}

/// Turns the switch on or off. A private meeting is never sent to a model; its saved
/// summary and plain extract stay on the PC, and a context never includes them.
pub fn set_private(conn: &Connection, meeting_id: &str, private: bool) -> Result<(), crate::user_error::UserError> {
    let rows = conn
        .execute("UPDATE meetings SET ai_private = ?1 WHERE id = ?2", params![private as i64, meeting_id])
        .map_err(crate::user_error::UserError::db_write)?;
    if rows == 0 {
        return Err(crate::user_error::UserError::new("meeting.gone"));
    }
    Ok(())
}

/// An app state with a real (temporary) meetings file holding the meetings "open" and "secret" (kept out of AI),
/// for the tests of the commands that must refuse "secret" without the person's yes.
#[cfg(test)]
pub(crate) fn test_state_with_meetings() -> crate::state::AppState {
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::sync::{Arc, Mutex};
    static NEXT: AtomicUsize = AtomicUsize::new(0);
    let dir = std::env::temp_dir().join(format!("nexq-ai-privacy-{}-{}", std::process::id(), NEXT.fetch_add(1, Ordering::SeqCst)));
    let db = crate::db::DatabaseManager::new(dir).expect("a temporary meetings file");
    for id in ["open", "secret"] {
        db.connection().execute("INSERT INTO meetings (id, title, start_time) VALUES (?1, ?1, '2026-01-01T10:00:00Z')", params![id]).unwrap();
    }
    set_private(db.connection(), "secret", true).unwrap();
    let mut state = crate::state::AppState::new();
    state.database = Some(Arc::new(Mutex::new(db)));
    state
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::workspace::test_support::memory_db;

    fn meeting(conn: &Connection, id: &str) {
        conn.execute("INSERT INTO meetings (id, title, start_time) VALUES (?1, ?1, '2026-01-01T10:00:00Z')", params![id]).unwrap();
    }

    #[test]
    fn the_switch_is_off_until_set_and_can_be_turned_back_off() {
        let conn = memory_db();
        meeting(&conn, "a");
        meeting(&conn, "b");
        assert!(!is_private(&conn, "a"));
        set_private(&conn, "a", true).unwrap();
        assert!(is_private(&conn, "a") && !is_private(&conn, "b"));
        assert_eq!(private_ids(&conn), HashSet::from(["a".to_string()]));
        assert_eq!(private_among(&conn, &["a", "b"]), HashSet::from(["a".to_string()]));
        set_private(&conn, "a", false).unwrap();
        assert!(private_ids(&conn).is_empty());
        assert!(set_private(&conn, "ghost", true).is_err());
    }

    #[test]
    fn a_database_without_the_column_has_no_private_meetings() {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch("CREATE TABLE meetings (id TEXT PRIMARY KEY, title TEXT);").unwrap();
        assert!(!is_private(&conn, "a"));
        assert!(private_ids(&conn).is_empty());
        assert!(private_among(&conn, &["a"]).is_empty());
        migrate(&conn).unwrap();
        migrate(&conn).unwrap();
        conn.execute("INSERT INTO meetings (id, title) VALUES ('a', 'A')", []).unwrap();
        assert!(!is_private(&conn, "a"), "added meetings start out not private");
    }

    #[test]
    fn an_action_that_sends_a_private_meeting_out_needs_the_ok_of_the_person() {
        let conn = memory_db();
        meeting(&conn, "open");
        meeting(&conn, "secret");
        set_private(&conn, "secret", true).unwrap();
        assert!(refuses_unconfirmed(&conn, false, "secret"), "a background call is refused");
        assert!(!refuses_unconfirmed(&conn, true, "secret"), "the window asked and the person said yes");
        assert!(!refuses_unconfirmed(&conn, false, "open"), "a meeting that is not private never needs it");
        assert!(!refuses_unconfirmed(&conn, false, "ghost"));
        set_private(&conn, "secret", false).unwrap();
        assert!(!refuses_unconfirmed(&conn, false, "secret"));
    }

    #[test]
    fn the_state_checks_that_ask_meeting_and_the_others_use_follow_the_same_rule() {
        let state = test_state_with_meetings();
        assert!(state_refuses_unconfirmed(&state, false, "secret"));
        assert!(!state_refuses_unconfirmed(&state, true, "secret"));
        assert!(!state_refuses_unconfirmed(&state, false, "open"));
        assert!(!state_refuses_unconfirmed(&crate::state::AppState::new(), false, "secret"), "no meetings file: nothing is private");
    }

    #[test]
    fn a_meeting_cannot_be_marked_private_while_it_is_live_but_can_be_afterwards() {
        let state = test_state_with_meetings();
        assert!(!state_refuses_private_while_live(&state, "open", true), "nothing is live");
        *state.live_meeting.lock().unwrap() = Some(crate::state::LiveMeeting {
            id: "open".into(), start_ms: 0, candidate_context: None,
        });
        assert!(state_refuses_private_while_live(&state, "open", true), "the live meeting");
        assert!(!state_refuses_private_while_live(&state, "open", false), "turning it off is always allowed");
        assert!(!state_refuses_private_while_live(&state, "secret", true), "another meeting, not live");
        *state.live_meeting.lock().unwrap() = None;
        assert!(!state_refuses_private_while_live(&state, "open", true), "after it ends");
    }

    #[test]
    fn a_summary_written_without_a_view_is_refused_for_a_private_meeting_only() {
        let conn = memory_db();
        meeting(&conn, "open");
        meeting(&conn, "secret");
        set_private(&conn, "secret", true).unwrap();
        assert!(refuses_unattended_summary(&conn, true, "secret"));
        assert!(!refuses_unattended_summary(&conn, true, "open"));
        // the Summary tab of the meeting itself (asks first, runs with a view) is not the unattended path
        assert!(!refuses_unattended_summary(&conn, false, "secret"));
        assert!(!refuses_unattended_summary(&conn, true, "ghost"));
    }
}
