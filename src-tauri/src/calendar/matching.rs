//! Which event a meeting belongs to, and which one comes next.

use chrono::{DateTime, Duration, Utc};

use super::ics::CalendarEvent;

/// A meeting that starts this close to an event's start belongs to it.
pub const START_TOLERANCE_MINUTES: i64 = 15;
/// Blocks longer than this (working hours, "busy") are not meetings.
const LONGEST_MEETING_HOURS: i64 = 8;

fn is_meeting_sized(e: &CalendarEvent) -> bool {
    !e.all_day && e.end - e.start <= Duration::hours(LONGEST_MEETING_HOURS)
}

/// The event a meeting that starts at `at` belongs to: one that starts within 15
/// minutes of `at` (before or after), or one that is running at `at`. When
/// several fit, the one that starts closest to `at`, then the one with a join link.
pub fn overlapping(events: &[CalendarEvent], at: DateTime<Utc>) -> Option<&CalendarEvent> {
    let tolerance = Duration::minutes(START_TOLERANCE_MINUTES);
    events
        .iter()
        .filter(|e| is_meeting_sized(e))
        .filter(|e| {
            let near_start = (e.start - at).abs() <= tolerance;
            let running = e.start <= at && at < e.end;
            near_start || running
        })
        .min_by_key(|e| ((e.start - at).abs(), e.join.is_none()))
}

/// The event to show as "next": the one running now or the first to start in the
/// next 24 hours.
pub fn next_event(events: &[CalendarEvent], now: DateTime<Utc>) -> Option<&CalendarEvent> {
    events
        .iter()
        .filter(|e| is_meeting_sized(e))
        .filter(|e| e.start < now + Duration::hours(24))
        .filter(|e| if e.end > e.start { e.end > now } else { e.start >= now })
        .min_by_key(|e| (e.start, e.title.clone()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::calendar::ics::EventShared;
    use crate::calendar::links::JoinLink;

    fn at(s: &str) -> DateTime<Utc> {
        DateTime::parse_from_rfc3339(s).unwrap().with_timezone(&Utc)
    }

    fn event(title: &str, start: &str, end: &str) -> CalendarEvent {
        CalendarEvent {
            start: at(start),
            end: at(end),
            all_day: false,
            shared: std::sync::Arc::new(EventShared { uid: title.to_string(), title: title.to_string(), location: None, description: None, url: None, attendees: vec![], join: None }),
        }
    }

    #[test]
    fn a_meeting_starting_within_fifteen_minutes_of_the_event_start_matches_it() {
        let events = vec![event("Sync", "2026-12-01T14:00:00Z", "2026-12-01T14:30:00Z")];
        for (now, matches) in [
            ("2026-12-01T13:44:00Z", false),
            ("2026-12-01T13:45:00Z", true),
            ("2026-12-01T14:00:00Z", true),
            ("2026-12-01T14:14:00Z", true),
            ("2026-12-01T14:29:59Z", true), // still running
            ("2026-12-01T14:30:00Z", false),
        ] {
            assert_eq!(overlapping(&events, at(now)).is_some(), matches, "{now}");
        }
    }

    #[test]
    fn a_running_event_matches_even_when_it_started_long_ago() {
        let events = vec![event("Workshop", "2026-12-01T09:00:00Z", "2026-12-01T12:00:00Z")];
        assert_eq!(overlapping(&events, at("2026-12-01T11:00:00Z")).unwrap().title, "Workshop");
    }

    #[test]
    fn the_closest_start_wins_and_a_join_link_breaks_a_tie() {
        let mut with_link = event("B", "2026-12-01T14:05:00Z", "2026-12-01T15:00:00Z");
        std::sync::Arc::make_mut(&mut with_link.shared).join = Some(JoinLink { url: "https://meet.google.com/abc-defg-hij".into(), app: Some("google_meet".into()) });
        let events = vec![
            event("Long block", "2026-12-01T09:00:00Z", "2026-12-01T17:00:00Z"),
            event("A", "2026-12-01T14:05:00Z", "2026-12-01T15:00:00Z"),
            with_link,
            event("Later", "2026-12-01T14:10:00Z", "2026-12-01T15:00:00Z"),
        ];
        assert_eq!(overlapping(&events, at("2026-12-01T14:04:00Z")).unwrap().title, "B");
        assert_eq!(overlapping(&events, at("2026-12-01T14:12:00Z")).unwrap().title, "Later");
    }

    #[test]
    fn all_day_events_and_day_long_blocks_never_match() {
        let mut holiday = event("Holiday", "2026-12-01T00:00:00Z", "2026-12-02T00:00:00Z");
        holiday.all_day = true;
        let block = event("Busy", "2026-12-01T07:00:00Z", "2026-12-01T17:00:00Z");
        assert!(overlapping(&[holiday, block], at("2026-12-01T10:00:00Z")).is_none());
    }

    #[test]
    fn next_is_the_running_event_or_the_first_to_start_within_a_day() {
        let events = vec![
            event("Past", "2026-12-01T08:00:00Z", "2026-12-01T09:00:00Z"),
            event("Running", "2026-12-01T09:30:00Z", "2026-12-01T10:30:00Z"),
            event("Soon", "2026-12-01T11:00:00Z", "2026-12-01T11:30:00Z"),
            event("Tomorrow evening", "2026-12-02T18:00:00Z", "2026-12-02T19:00:00Z"),
        ];
        assert_eq!(next_event(&events, at("2026-12-01T10:00:00Z")).unwrap().title, "Running");
        assert_eq!(next_event(&events, at("2026-12-01T10:45:00Z")).unwrap().title, "Soon");
        assert!(next_event(&events, at("2026-12-01T11:45:00Z")).is_none(), "nothing within the next 24 hours");
        assert_eq!(next_event(&events, at("2026-12-01T20:00:00Z")).unwrap().title, "Tomorrow evening");
    }
}
