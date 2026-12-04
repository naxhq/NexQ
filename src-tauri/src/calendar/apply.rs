//! Using the calendar when a meeting starts: the event's title, attendees and
//! join link are stored on the meeting.
//!
//! Title precedence: a title the user typed (`user`) is never replaced. A
//! placeholder or detected-call title (`auto`) becomes the event's title, and
//! that title has the source `calendar`: the AI never replaces it either (it
//! only replaces `auto` titles), so the event's own name stays.

use chrono::{DateTime, Utc};
use rusqlite::{params, Connection};

use super::ics::CalendarEvent;
use super::matching;

/// The `title_source` of a title that came from an event.
pub const SOURCE: &str = "calendar";
/// Longest title taken from an event, in characters.
const MAX_TITLE_CHARS: usize = 200;

/// v24: the event a meeting started from, as JSON (title, times, attendees,
/// join link). Meetings from before have none.
pub fn migrate(conn: &Connection) -> rusqlite::Result<()> {
    crate::db::workspace_migrations::add_column_if_missing(conn, "meetings", "calendar_event", "TEXT")
}

/// The event's title as a meeting title: one line, no longer than [`MAX_TITLE_CHARS`]. `None` when it has none.
pub fn title_of(event: &CalendarEvent) -> Option<String> {
    let one_line = event.title.split_whitespace().collect::<Vec<_>>().join(" ");
    if one_line.is_empty() {
        return None;
    }
    Some(one_line.chars().take(MAX_TITLE_CHARS).collect())
}

/// Finds the event a meeting that starts at `at` belongs to and stores it on the
/// meeting. The meeting's title becomes the event's when it is still `auto`.
/// Returns the event and the new title (when the title changed). Best effort:
/// a database that cannot take the change leaves the meeting as it was.
pub fn apply_to_meeting(conn: &Connection, meeting_id: &str, events: &[CalendarEvent], at: DateTime<Utc>) -> Option<(CalendarEvent, Option<String>)> {
    let event = matching::overlapping(events, at)?.clone();
    let json = serde_json::to_string(&event).ok()?;
    if let Err(e) = conn.execute("UPDATE meetings SET calendar_event = ?1 WHERE id = ?2", params![json, meeting_id]) {
        log::debug!("calendar_event not stored for {meeting_id}: {e}");
        return None;
    }
    let mut new_title = None;
    if let Some(title) = title_of(&event) {
        // one statement: a title the user typed meanwhile wins
        let changed = conn
            .execute("UPDATE meetings SET title = ?1, title_source = ?2 WHERE id = ?3 AND title_source = 'auto'", params![title, SOURCE, meeting_id])
            .map(|n| n > 0)
            .unwrap_or(false);
        if changed {
            new_title = Some(title);
        }
    }
    Some((event, new_title))
}

/// The event a meeting started from. `None` for meetings with no event or when the column is missing.
pub fn read_event(conn: &Connection, meeting_id: &str) -> Option<CalendarEvent> {
    let json: Option<String> = conn.query_row("SELECT calendar_event FROM meetings WHERE id = ?1", params![meeting_id], |r| r.get(0)).ok()?;
    serde_json::from_str(&json?).ok()
}

/// The title to offer in the "meeting detected" prompt when the call app shows
/// none: the event that is running or about to start, when its join link is for
/// this call app or names none.
pub fn hint_for_detected_call(events: &[CalendarEvent], app_id: &str, at: DateTime<Utc>) -> Option<String> {
    let event = matching::overlapping(events, at)?;
    match event.join.as_ref().and_then(|j| j.app.as_deref()) {
        Some(app) if app != app_id => None,
        _ => title_of(event),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::calendar::ics::{Attendee, EventShared};
    use crate::calendar::links::JoinLink;
    use crate::meeting_title::{apply_auto_title, is_auto, mark_title_source, AUTO, USER};

    fn at(s: &str) -> DateTime<Utc> {
        DateTime::parse_from_rfc3339(s).unwrap().with_timezone(&Utc)
    }

    fn event(title: &str) -> CalendarEvent {
        CalendarEvent {
            start: at("2026-12-01T14:00:00Z"),
            end: at("2026-12-01T14:30:00Z"),
            all_day: false,
            shared: std::sync::Arc::new(EventShared {
                uid: "e1".into(),
                title: title.into(),
                location: None,
                description: None,
                url: None,
                attendees: vec![
                    Attendee { name: Some("Jane Doe".into()), email: Some("jane@example.com".into()), organizer: true },
                    Attendee { name: None, email: Some("sam@example.com".into()), organizer: false },
                ],
                join: Some(JoinLink { url: "https://us02web.zoom.us/j/81234567890".into(), app: Some("zoom".into()) }),
            }),
        }
    }

    /// A meetings table the way an upgraded database has it.
    fn db() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(
            "CREATE TABLE meetings (id TEXT PRIMARY KEY, title TEXT NOT NULL, start_time TEXT NOT NULL);
             INSERT INTO meetings (id, title, start_time) VALUES ('m1', 'Meeting 2026-12-01 14:02', '2026-12-01T14:02:00Z');",
        )
        .unwrap();
        crate::meeting_title::migrate(&conn).unwrap();
        migrate(&conn).unwrap();
        mark_title_source(&conn, "m1", AUTO);
        conn
    }

    fn title(conn: &Connection) -> (String, String) {
        conn.query_row("SELECT title, title_source FROM meetings WHERE id = 'm1'", [], |r| Ok((r.get(0)?, r.get(1)?))).unwrap()
    }

    #[test]
    fn a_placeholder_title_becomes_the_event_title_and_attendees_are_stored() {
        let conn = db();
        let events = vec![event("Weekly sync")];
        let (found, new_title) = apply_to_meeting(&conn, "m1", &events, at("2026-12-01T14:02:00Z")).unwrap();
        assert_eq!(found.title, "Weekly sync");
        assert_eq!(new_title.as_deref(), Some("Weekly sync"));
        assert_eq!(title(&conn), ("Weekly sync".to_string(), "calendar".to_string()));
        let stored = read_event(&conn, "m1").unwrap();
        assert_eq!(stored.attendees.len(), 2);
        assert_eq!(stored.attendees[0].name.as_deref(), Some("Jane Doe"));
        assert_eq!(stored.join.as_ref().unwrap().app.as_deref(), Some("zoom"));
    }

    #[test]
    fn the_ai_never_replaces_an_event_title_and_a_rename_always_wins() {
        let conn = db();
        apply_to_meeting(&conn, "m1", &[event("Weekly sync")], at("2026-12-01T14:02:00Z")).unwrap();
        assert!(!is_auto(&conn, "m1"), "so the AI title step is skipped");
        assert!(!apply_auto_title(&conn, "m1", "Budget and hiring"));
        assert_eq!(title(&conn).0, "Weekly sync");
        // the user renames: the title is theirs from then on
        conn.execute("UPDATE meetings SET title = 'My name' WHERE id = 'm1'", []).unwrap();
        mark_title_source(&conn, "m1", USER);
        assert_eq!(title(&conn), ("My name".to_string(), "user".to_string()));
    }

    #[test]
    fn a_title_the_user_typed_is_never_replaced_but_the_event_is_still_stored() {
        let conn = db();
        mark_title_source(&conn, "m1", USER);
        conn.execute("UPDATE meetings SET title = 'Typed by me' WHERE id = 'm1'", []).unwrap();
        let (_, new_title) = apply_to_meeting(&conn, "m1", &[event("Weekly sync")], at("2026-12-01T14:02:00Z")).unwrap();
        assert_eq!(new_title, None);
        assert_eq!(title(&conn), ("Typed by me".to_string(), "user".to_string()));
        assert!(read_event(&conn, "m1").is_some(), "attendees are still kept");
    }

    #[test]
    fn an_event_without_a_title_keeps_the_placeholder() {
        let conn = db();
        let (_, new_title) = apply_to_meeting(&conn, "m1", &[event("   ")], at("2026-12-01T14:02:00Z")).unwrap();
        assert_eq!(new_title, None);
        assert_eq!(title(&conn), ("Meeting 2026-12-01 14:02".to_string(), "auto".to_string()));
    }

    #[test]
    fn no_overlapping_event_changes_nothing() {
        let conn = db();
        assert!(apply_to_meeting(&conn, "m1", &[event("Weekly sync")], at("2026-12-01T16:00:00Z")).is_none());
        assert_eq!(title(&conn).1, "auto");
        assert!(read_event(&conn, "m1").is_none());
        assert!(apply_to_meeting(&conn, "m1", &[], at("2026-12-01T14:02:00Z")).is_none());
    }

    #[test]
    fn a_long_multi_line_title_is_cut_to_one_line() {
        let long = format!("Quarterly\nplanning   {}", "x".repeat(400));
        let t = title_of(&event(&long)).unwrap();
        assert!(t.starts_with("Quarterly planning x"));
        assert_eq!(t.chars().count(), MAX_TITLE_CHARS);
    }

    #[test]
    fn old_databases_without_the_column_are_unaffected_and_the_step_is_idempotent() {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch("CREATE TABLE meetings (id TEXT PRIMARY KEY, title TEXT NOT NULL, start_time TEXT NOT NULL); INSERT INTO meetings VALUES ('old', 'Old', 'x');").unwrap();
        // before the step: nothing is found, nothing breaks
        assert!(read_event(&conn, "old").is_none());
        assert!(apply_to_meeting(&conn, "old", &[event("Weekly sync")], at("2026-12-01T14:02:00Z")).is_none());
        migrate(&conn).unwrap();
        migrate(&conn).unwrap();
        assert!(read_event(&conn, "old").is_none());
        let title: String = conn.query_row("SELECT title FROM meetings WHERE id = 'old'", [], |r| r.get(0)).unwrap();
        assert_eq!(title, "Old");
    }

    #[test]
    fn the_detection_prompt_offers_the_event_title_when_the_app_fits() {
        let events = vec![event("Weekly sync")]; // a Zoom link
        let now = at("2026-12-01T14:01:00Z");
        assert_eq!(hint_for_detected_call(&events, "zoom", now).as_deref(), Some("Weekly sync"));
        assert_eq!(hint_for_detected_call(&events, "teams", now), None, "a Zoom event is not the Teams call that was detected");
        let mut no_link = event("Quick chat");
        std::sync::Arc::make_mut(&mut no_link.shared).join = None;
        assert_eq!(hint_for_detected_call(&[no_link], "teams", now).as_deref(), Some("Quick chat"));
    }
}
