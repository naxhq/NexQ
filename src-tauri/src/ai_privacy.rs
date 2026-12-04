//! "Keep out of AI": a meeting the user marked private is never sent to any AI.
//! Not its transcript, its summary or its recap, in a chat, a recap run, a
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

/// What a command says when it refuses to give a private meeting to an AI.
pub const REFUSAL: &str = "This meeting is kept out of AI. Turn off \"Keep out of AI\" for the meeting first.";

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

/// Turns the switch on or off. Turning it on also drops the recap an AI wrote
/// from the transcript (the saved summary and the plain extract stay: they never
/// leave the PC unless the meeting is sent, and a private meeting is not).
pub fn set_private(conn: &Connection, meeting_id: &str, private: bool) -> Result<(), String> {
    let rows = conn
        .execute("UPDATE meetings SET ai_private = ?1 WHERE id = ?2", params![private as i64, meeting_id])
        .map_err(|e| format!("Couldn't change the privacy of this meeting: {e}"))?;
    if rows == 0 {
        return Err("This meeting no longer exists".to_string());
    }
    if private {
        // the table is only there once workspaces ran; no card means nothing to drop
        let _ = conn.execute("DELETE FROM meeting_cards WHERE meeting_id = ?1 AND origin = 'ai'", params![meeting_id]);
    }
    Ok(())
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
    fn making_a_meeting_private_drops_its_ai_recap_and_keeps_the_other_cards() {
        let conn = memory_db();
        meeting(&conn, "a");
        meeting(&conn, "b");
        for (id, origin) in [("a", "ai"), ("b", "summary")] {
            crate::workspace_search::cards::put_card(
                &conn,
                &crate::workspace_search::cards::Card {
                    meeting_id: id.into(),
                    recap: "recap".into(),
                    origin: crate::workspace_search::cards::CardOrigin::parse(origin),
                    source_hash: "h".into(),
                    tokens: 1,
                    updated_at: 0,
                },
            )
            .unwrap();
        }
        set_private(&conn, "a", true).unwrap();
        set_private(&conn, "b", true).unwrap();
        assert!(crate::workspace_search::cards::get_card(&conn, "a").unwrap().is_none(), "the AI recap of a private meeting is gone");
        assert!(crate::workspace_search::cards::get_card(&conn, "b").unwrap().is_some(), "the user's own summary card stays");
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
}
