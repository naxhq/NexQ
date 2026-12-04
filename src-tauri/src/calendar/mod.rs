//! Calendar from an ICS link (no sign-in): the user pastes the secret address
//! Google or Outlook gives for a calendar, and NexQ reads it every 15 minutes.
//!
//! - The links are secrets. Each is kept in the OS credential store under a
//!   reserved name (`calendar_feed_0`, `calendar_feed_1`, ...) that only this
//!   module reads and writes: never in `config.json`, never sent to the
//!   webview (only a masked form), never logged.
//! - Only the fetch of the user's own link leaves the machine, through the
//!   proxy-aware client. Nothing is sent about meetings.
//! - A meeting that starts near an event takes its title and attendees
//!   ([`apply`]); the home screen shows the next event with a Join button.

pub mod apply;
pub mod fetch;
pub mod ics;
pub mod links;
pub mod matching;
pub mod tz;

use crate::user_error::UserError;
use std::sync::{Mutex, OnceLock};

use chrono::{DateTime, Duration, Utc};
use serde::Serialize;
use tauri::{AppHandle, Emitter};

use self::fetch::{FetchError, Fetched, Validators};
pub use self::ics::{Attendee, CalendarEvent, EventShared};

/// How many calendars can be added.
pub const MAX_FEEDS: usize = 5;
/// Credential names of the links: this prefix and the slot number.
pub const FEED_KEY_PREFIX: &str = "calendar_feed_";
/// How often the calendars are read.
pub const REFRESH_EVERY: std::time::Duration = std::time::Duration::from_secs(15 * 60);
/// The days kept: from a day ago (an event still running) to a week ahead.
const DAYS_BEFORE: i64 = 1;
const DAYS_AFTER: i64 = 7;
/// Sent to every window when the events or the status changed.
pub const UPDATED_EVENT: &str = "calendar_updated";

pub fn feed_key(slot: usize) -> String {
    format!("{FEED_KEY_PREFIX}{slot}")
}

/// Where the links are kept (the credential store in the app; a fake in tests).
pub trait UrlStore: Send + Sync {
    fn get(&self, slot: usize) -> Result<Option<String>, String>;
    fn set(&self, slot: usize, url: &str) -> Result<(), String>;
    fn delete(&self, slot: usize) -> Result<(), String>;
}

pub struct CredentialUrlStore;

impl UrlStore for CredentialUrlStore {
    fn get(&self, slot: usize) -> Result<Option<String>, String> {
        crate::credentials::CredentialManager::new().get_key(&feed_key(slot))
    }
    fn set(&self, slot: usize, url: &str) -> Result<(), String> {
        crate::credentials::CredentialManager::new().store_key(&feed_key(slot), url)
    }
    fn delete(&self, slot: usize) -> Result<(), String> {
        crate::credentials::CredentialManager::new().delete_key(&feed_key(slot))
    }
}

/// One calendar link and what was read from it.
struct Feed {
    slot: usize,
    url: String,
    validators: Validators,
    /// The last file read, so a 304 (or a later window) needs no download.
    body: Option<String>,
    events: Vec<CalendarEvent>,
    last_ok: Option<DateTime<Utc>>,
    error: Option<&'static str>,
}

/// What the settings page shows for one calendar (mirrors `CalendarFeedStatus` in types.ts).
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct FeedStatus {
    pub slot: usize,
    /// The link without its secret.
    pub masked: String,
    pub last_updated: Option<String>,
    pub error: Option<String>,
    /// The code of `error` in `backend.json` (and its values), so the window shows it in its own language.
    pub error_code: Option<String>,
    pub error_params: Option<serde_json::Map<String, serde_json::Value>>,
    pub events: usize,
}

/// Mirrors `CalendarStatus` in types.ts.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct CalendarStatus {
    pub feeds: Vec<FeedStatus>,
    pub max_feeds: usize,
}

/// The event shown as "Next" on the home screen (mirrors `NextCalendarEvent` in types.ts).
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct NextEvent {
    pub id: String,
    pub title: String,
    pub start: String,
    pub end: String,
    pub in_progress: bool,
    pub has_join: bool,
    pub join_app: Option<String>,
    pub join_app_name: Option<String>,
}

pub struct Service {
    store: Box<dyn UrlStore>,
    allow_http: bool,
    state: Mutex<State>,
    /// One refresh at a time.
    refreshing: tokio::sync::Mutex<()>,
}

#[derive(Default)]
struct State {
    loaded: bool,
    feeds: Vec<Feed>,
}

impl Service {
    pub fn new(store: Box<dyn UrlStore>, allow_http: bool) -> Self {
        Self { store, allow_http, state: Mutex::new(State::default()), refreshing: tokio::sync::Mutex::new(()) }
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Reads the saved links once.
    fn ensure_loaded(&self) {
        let mut state = self.lock();
        if state.loaded {
            return;
        }
        for slot in 0..MAX_FEEDS {
            match self.store.get(slot) {
                Ok(Some(url)) if !url.trim().is_empty() => state.feeds.push(Feed {
                    slot,
                    url,
                    validators: Validators::default(),
                    body: None,
                    events: Vec::new(),
                    last_ok: None,
                    error: None,
                }),
                Ok(_) => {}
                Err(e) => log::warn!("Calendar: couldn't read saved link {slot}: {e}"),
            }
        }
        state.loaded = true;
    }

    pub fn status(&self) -> CalendarStatus {
        self.ensure_loaded();
        let state = self.lock();
        CalendarStatus {
            feeds: state
                .feeds
                .iter()
                .map(|f| FeedStatus {
                    slot: f.slot,
                    masked: fetch::mask_url(&f.url),
                    last_updated: f.last_ok.map(|t| t.to_rfc3339()),
                    error: f.error.map(str::to_string),
                    error_code: f.error.map(|m| UserError::from(m).code).filter(|c| !c.is_empty()),
                    error_params: f.error.map(|m| UserError::from(m).params).filter(|p| !p.is_empty()),
                    events: f.events.len(),
                })
                .collect(),
            max_feeds: MAX_FEEDS,
        }
    }

    /// Every event of every calendar, in time order.
    pub fn events(&self) -> Vec<CalendarEvent> {
        self.ensure_loaded();
        let state = self.lock();
        let mut all: Vec<CalendarEvent> = state.feeds.iter().flat_map(|f| f.events.iter().cloned()).collect();
        all.sort_by(|a, b| a.start.cmp(&b.start).then_with(|| a.title.cmp(&b.title)));
        all.dedup_by(|a, b| a.uid == b.uid && a.start == b.start);
        all
    }

    pub fn has_feeds(&self) -> bool {
        self.ensure_loaded();
        !self.lock().feeds.is_empty()
    }

    pub fn next_event(&self, now: DateTime<Utc>) -> Option<NextEvent> {
        let events = self.events();
        let event = matching::next_event(&events, now)?;
        Some(NextEvent {
            id: event.key(),
            title: event.title.clone(),
            start: event.start.to_rfc3339(),
            end: event.end.to_rfc3339(),
            in_progress: event.start <= now,
            has_join: event.join.is_some(),
            join_app: event.join.as_ref().and_then(|j| j.app.clone()),
            join_app_name: event.join.as_ref().and_then(|j| j.app.as_deref()).and_then(links::app_name).map(str::to_string),
        })
    }

    /// The https link that joins the event `id`, if it has one. Only links read
    /// from the user's calendars are ever opened.
    pub fn join_url(&self, id: &str) -> Option<String> {
        self.events().into_iter().find(|e| e.key() == id).and_then(|e| e.join.as_ref().map(|j| j.url.clone()))
    }

    /// Adds a calendar: the link is read first, so one that is wrong is refused
    /// with a sentence and nothing is saved.
    pub async fn add(&self, raw: &str) -> Result<CalendarStatus, UserError> {
        let url = fetch::normalize_url(raw, self.allow_http)?;
        self.ensure_loaded();
        let slot = {
            let state = self.lock();
            if state.feeds.iter().any(|f| f.url == url) {
                return Err(UserError::from("That calendar is already added"));
            }
            (0..MAX_FEEDS).find(|s| state.feeds.iter().all(|f| f.slot != *s)).ok_or_else(|| UserError::new("calendar.tooMany").with("max", MAX_FEEDS))?
        };
        let (text, validators) = match fetch::fetch(&url, &Validators::default()).await {
            Ok(Fetched::Body { text, validators }) => (text, validators),
            Ok(Fetched::NotModified) => return Err(UserError::from("Couldn't read the calendar")),
            Err(e) => return Err(UserError::from(e.message())),
        };
        let now = Utc::now();
        let events = ics::parse_events(&text, now - Duration::days(DAYS_BEFORE), now + Duration::days(DAYS_AFTER))?;
        // The text starts as `user_error.rs` knows it, so it keeps its code.
        self.store.set(slot, &url).map_err(|e| UserError::from(format!("Couldn't save the calendar link: {e}")))?;
        {
            let mut state = self.lock();
            state.feeds.push(Feed { slot, url, validators, body: Some(text), events, last_ok: Some(now), error: None });
            state.feeds.sort_by_key(|f| f.slot);
        }
        Ok(self.status())
    }

    pub fn remove(&self, slot: usize) -> Result<CalendarStatus, String> {
        self.ensure_loaded();
        self.store.delete(slot).map_err(|e| format!("Couldn't remove the calendar link: {e}"))?;
        self.lock().feeds.retain(|f| f.slot != slot);
        Ok(self.status())
    }

    /// Reads every calendar once. A failure is kept as the calendar's status and
    /// its old events stay.
    pub async fn refresh(&self) {
        let _one_at_a_time = self.refreshing.lock().await;
        self.ensure_loaded();
        let jobs: Vec<(usize, String, Validators, Option<String>)> =
            self.lock().feeds.iter().map(|f| (f.slot, f.url.clone(), f.validators.clone(), f.body.clone())).collect();
        for (slot, url, validators, cached) in jobs {
            let now = Utc::now();
            let fetched = fetch::fetch(&url, &validators).await;
            let window = (now - Duration::days(DAYS_BEFORE), now + Duration::days(DAYS_AFTER));
            let result: Result<(String, Option<Validators>, Vec<CalendarEvent>), &'static str> = (|| {
                let (text, validators) = match fetched {
                    Ok(Fetched::Body { text, validators }) => (text, Some(validators)),
                    Ok(Fetched::NotModified) => (cached.ok_or(FetchError::Unreachable.message())?, None),
                    Err(e) => return Err(e.message()),
                };
                let events = ics::parse_events(&text, window.0, window.1).map_err(|_| "That link doesn't lead to a calendar")?;
                Ok((text, validators, events))
            })();
            let mut state = self.lock();
            let Some(feed) = state.feeds.iter_mut().find(|f| f.slot == slot && f.url == url) else { continue };
            match result {
                Ok((text, validators, events)) => {
                    if let Some(v) = validators {
                        feed.validators = v;
                    }
                    feed.body = Some(text);
                    feed.events = events;
                    feed.last_ok = Some(now);
                    feed.error = None;
                }
                Err(message) => feed.error = Some(message),
            }
        }
    }
}

/// The app's calendars.
pub fn service() -> &'static Service {
    static SERVICE: OnceLock<Service> = OnceLock::new();
    SERVICE.get_or_init(|| Service::new(Box::new(CredentialUrlStore), false))
}

/// Starts reading the calendars: a few seconds after start, then every 15 minutes.
/// Does nothing while no calendar is added.
pub fn start(app: &AppHandle) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(std::time::Duration::from_secs(5)).await;
        loop {
            if service().has_feeds() {
                service().refresh().await;
                let _ = app.emit(UPDATED_EVENT, ());
            }
            tokio::time::sleep(REFRESH_EVERY).await;
        }
    });
}

/// Called when a meeting starts: takes the title and attendees of the event the
/// meeting belongs to. Returns the meeting's new title when it changed.
pub fn apply_on_start(conn: &rusqlite::Connection, meeting_id: &str) -> Option<String> {
    let service = service();
    if !service.has_feeds() {
        return None;
    }
    apply::apply_to_meeting(conn, meeting_id, &service.events(), Utc::now()).and_then(|(_, title)| title)
}

/// The title of the event that fits a call just detected in `app_id`, for the prompt.
pub fn hint_for_detected_call(app_id: &str) -> Option<String> {
    let service = service();
    if !service.has_feeds() {
        return None;
    }
    apply::hint_for_detected_call(&service.events(), app_id, Utc::now())
}

/// True when `name` is the credential name of a calendar link (after the same
/// folding every credential read applies, see `CredentialManager`).
pub fn is_feed_key(name: &str) -> bool {
    let folded = |s: &str| s.trim().to_lowercase();
    let prefix = FEED_KEY_PREFIX;
    [folded(name), name.trim().to_uppercase().to_lowercase(), name.trim().to_lowercase().to_uppercase().to_lowercase()]
        .iter()
        .any(|n| n.starts_with(prefix))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashMap;
    use std::sync::Arc;

    #[derive(Default, Clone)]
    struct FakeStore(Arc<Mutex<HashMap<usize, String>>>);

    impl UrlStore for FakeStore {
        fn get(&self, slot: usize) -> Result<Option<String>, String> {
            Ok(self.0.lock().unwrap().get(&slot).cloned())
        }
        fn set(&self, slot: usize, url: &str) -> Result<(), String> {
            self.0.lock().unwrap().insert(slot, url.to_string());
            Ok(())
        }
        fn delete(&self, slot: usize) -> Result<(), String> {
            self.0.lock().unwrap().remove(&slot);
            Ok(())
        }
    }

    fn calendar_text() -> &'static str {
        let start = Utc::now() + Duration::hours(2);
        let end = start + Duration::hours(1);
        let text = format!(
            "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:e1\r\nDTSTART:{}\r\nDTEND:{}\r\nSUMMARY:Planning\r\nLOCATION:https://meet.google.com/abc-defg-hij\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n",
            start.format("%Y%m%dT%H%M%SZ"),
            end.format("%Y%m%dT%H%M%SZ")
        );
        Box::leak(text.into_boxed_str())
    }

    #[tokio::test]
    async fn adding_a_calendar_reads_it_keeps_the_link_in_the_store_and_shows_only_a_masked_form() {
        let server = fetch::test_server::serve(calendar_text(), 200).await;
        let store = FakeStore::default();
        let service = Service::new(Box::new(store.clone()), true);
        assert!(!service.has_feeds());

        let status = service.add(&server.url).await.unwrap();
        assert_eq!(status.feeds.len(), 1);
        assert_eq!(status.feeds[0].events, 1);
        assert!(status.feeds[0].last_updated.is_some() && status.feeds[0].error.is_none());
        assert_eq!(store.0.lock().unwrap().get(&0), Some(&server.url), "the link is in the store");
        let shown = serde_json::to_string(&status).unwrap();
        assert!(!shown.contains("cal.ics"), "the status holds no link: {shown}");

        let next = service.next_event(Utc::now()).unwrap();
        assert_eq!(next.title, "Planning");
        assert!(!next.in_progress && next.has_join);
        assert_eq!(next.join_app.as_deref(), Some("google_meet"));
        assert_eq!(service.join_url(&next.id).as_deref(), Some("https://meet.google.com/abc-defg-hij"));
        assert_eq!(service.join_url("nope@1"), None, "only links of known events are ever opened");

        // a second add of the same link is refused, and removing forgets the link
        assert!(service.add(&server.url).await.unwrap_err().is("calendar.alreadyAdded"));
        let status = service.remove(0).unwrap();
        assert!(status.feeds.is_empty());
        assert!(store.0.lock().unwrap().is_empty());
        assert!(service.events().is_empty());
    }

    #[tokio::test]
    async fn the_second_refresh_sends_the_etag_and_keeps_the_events_on_a_304() {
        let server = fetch::test_server::serve(calendar_text(), 200).await;
        let service = Service::new(Box::new(FakeStore::default()), true);
        service.add(&server.url).await.unwrap();
        service.refresh().await;
        service.refresh().await;
        assert_eq!(server.requests.load(std::sync::atomic::Ordering::SeqCst), 3);
        assert_eq!(server.full_downloads.load(std::sync::atomic::Ordering::SeqCst), 1, "only the first request moved a calendar");
        assert_eq!(service.events().len(), 1);
        assert!(service.status().feeds[0].error.is_none());
    }

    #[tokio::test]
    async fn a_calendar_that_stops_answering_keeps_its_events_and_says_so_quietly() {
        let server = fetch::test_server::serve(calendar_text(), 200).await;
        let store = FakeStore::default();
        let service = Service::new(Box::new(store.clone()), true);
        service.add(&server.url).await.unwrap();
        // the same link, now on a port nobody listens on
        let closed = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap().local_addr().unwrap().port();
        {
            let mut state = service.lock();
            state.feeds[0].url = format!("http://127.0.0.1:{closed}/cal.ics");
            state.feeds[0].validators = Validators::default();
        }
        service.refresh().await;
        let status = service.status();
        assert_eq!(status.feeds[0].error.as_deref(), Some("Couldn't reach the calendar"));
        assert!(status.feeds[0].last_updated.is_some(), "the last good read is still shown");
        assert_eq!(service.events().len(), 1, "old events stay");
    }

    #[tokio::test]
    async fn a_link_that_is_not_a_calendar_or_is_revoked_is_refused_and_not_saved() {
        let html = fetch::test_server::serve("<html>sign in</html>", 200).await;
        let store = FakeStore::default();
        let service = Service::new(Box::new(store.clone()), true);
        let err = service.add(&html.url).await.unwrap_err();
        assert!(err.message.contains("doesn't lead to a calendar"), "{}", err.message);
        let gone = fetch::test_server::serve("", 404).await;
        assert!(service.add(&gone.url).await.unwrap_err().message.contains("no longer works"));
        assert!(service.add("http://example.com/x.ics").await.is_err(), "plain http is refused outside tests");
        assert!(store.0.lock().unwrap().is_empty());
    }

    #[tokio::test]
    async fn links_saved_by_an_earlier_run_load_at_the_first_use() {
        let store = FakeStore::default();
        store.set(2, "https://calendar.google.com/calendar/ical/a/private-0123456789abcdef/basic.ics").unwrap();
        let service = Service::new(Box::new(store), false);
        assert!(service.has_feeds());
        let status = service.status();
        assert_eq!(status.feeds[0].slot, 2);
        assert_eq!(status.feeds[0].masked, "calendar.google.com/…cdef");
    }

    #[tokio::test]
    async fn at_most_five_calendars() {
        let store = FakeStore::default();
        for slot in 0..MAX_FEEDS {
            store.set(slot, &format!("https://example.com/{slot}.ics")).unwrap();
        }
        let service = Service::new(Box::new(store), false);
        let err = service.add("https://example.com/sixth.ics").await.unwrap_err();
        assert!(err.is("calendar.tooMany"), "{}", err.message);
        assert!(err.message.contains("up to 5"), "{}", err.message);
    }

    #[test]
    fn what_the_settings_page_and_the_home_line_receive_has_the_agreed_shape() {
        let status = CalendarStatus {
            feeds: vec![
                FeedStatus { slot: 0, masked: "calendar.google.com/…cdef".into(), last_updated: Some("2026-12-01T10:42:00+00:00".into()), error: None, error_code: None, error_params: None, events: 12 },
                FeedStatus { slot: 2, masked: "outlook.office365.com".into(), last_updated: None, error: Some("Couldn't reach the calendar".into()), error_code: None, error_params: None, events: 0 },
            ],
            max_feeds: MAX_FEEDS,
        };
        crate::assert_contract!("get_calendar_status_result", status);
        let next = NextEvent {
            id: "e1@1796133600".into(),
            title: "Weekly sync".into(),
            start: "2026-12-01T14:00:00+00:00".into(),
            end: "2026-12-01T14:30:00+00:00".into(),
            in_progress: false,
            has_join: true,
            join_app: Some("zoom".into()),
            join_app_name: Some("Zoom".into()),
        };
        crate::assert_contract!("get_next_calendar_event_result", Some(next));
    }

    #[test]
    fn the_links_never_go_through_the_settings_files_or_the_log() {
        let sources = [include_str!("mod.rs"), include_str!("apply.rs"), include_str!("fetch.rs"), include_str!("ics.rs"), include_str!("../commands/calendar_commands.rs")];
        for source in sources {
            let code: String = source.split("#[cfg(test)]").next().unwrap_or(source).lines().filter(|l| !l.trim_start().starts_with("//")).collect::<Vec<_>>().join("
");
            for banned in ["config.json", "StoreExt", "nexq-settings", "plugin_store"] {
                assert!(!code.contains(banned), "calendar code mentions {banned}");
            }
            // no log line prints a link
            for line in code.lines().filter(|l| l.contains("log::")) {
                assert!(!line.contains("{url}") && !line.contains("url)") && !line.contains(", url"), "a log line may print a link: {line}");
            }
        }
    }

    #[test]
    fn the_credential_names_are_reserved_in_every_spelling() {
        assert!(is_feed_key("calendar_feed_0"));
        assert!(is_feed_key(" CALENDAR_FEED_3 "));
        assert!(is_feed_key("calendar_feed_"));
        assert!(!is_feed_key("deepgram"));
        assert!(!is_feed_key("calendar"));
        assert_eq!(feed_key(4), "calendar_feed_4");
    }

    /// A calendar relative to today, in a zone that never changes its clock (Asia/Kolkata, UTC+5:30):
    /// a daily 10:00 series that began three days ago, with one day removed (EXDATE) and one
    /// moved to 16:00 (RECURRENCE-ID), so the expected times stay exact whenever the test runs.
    fn series_calendar() -> &'static str {
        let day = |k: i64| (Utc::now().date_naive() + Duration::days(k)).format("%Y%m%d").to_string();
        let (start, skipped, moved) = (day(-3), day(2), day(4));
        let text = format!(
            "BEGIN:VCALENDAR\r\nVERSION:2.0\r\n\
BEGIN:VEVENT\r\nUID:daily\r\nDTSTART;TZID=Asia/Kolkata:{start}T100000\r\nDTEND;TZID=Asia/Kolkata:{start}T103000\r\nRRULE:FREQ=DAILY\r\nEXDATE;TZID=Asia/Kolkata:{skipped}T100000\r\nSUMMARY:Standup\r\nEND:VEVENT\r\n\
BEGIN:VEVENT\r\nUID:daily\r\nRECURRENCE-ID;TZID=Asia/Kolkata:{moved}T100000\r\nDTSTART;TZID=Asia/Kolkata:{moved}T160000\r\nDTEND;TZID=Asia/Kolkata:{moved}T163000\r\nSUMMARY:Standup (moved)\r\nEND:VEVENT\r\n\
END:VCALENDAR\r\n"
        );
        Box::leak(text.into_boxed_str())
    }

    #[tokio::test]
    async fn a_repeating_calendar_in_another_time_zone_with_a_removed_and_a_moved_day_is_read_from_a_local_server() {
        let server = fetch::test_server::serve(series_calendar(), 200).await;
        let service = Service::new(Box::new(FakeStore::default()), true);
        let status = service.add(&server.url).await.unwrap();
        let now = Utc::now();

        // Expected: 10:00 in Kolkata is 04:30 UTC. The 2nd day ahead is gone and the 4th is at 16:00 (10:30 UTC).
        let mut expected: Vec<(DateTime<Utc>, String)> = Vec::new();
        for k in -3..=9 {
            if k == 2 {
                continue;
            }
            let (hour, minute, title) = if k == 4 { (10, 30, "Standup (moved)") } else { (4, 30, "Standup") };
            let start = (now.date_naive() + Duration::days(k)).and_hms_opt(hour, minute, 0).unwrap().and_utc();
            if start < now + Duration::days(DAYS_AFTER) && start + Duration::minutes(30) > now - Duration::days(DAYS_BEFORE) {
                expected.push((start, title.to_string()));
            }
        }
        let got: Vec<(DateTime<Utc>, String)> = service.events().iter().map(|e| (e.start, e.title.clone())).collect();
        assert_eq!(got, expected);
        assert_eq!(status.feeds[0].events, expected.len());
        assert!(!got.iter().any(|(s, _)| s.date_naive() == (now + Duration::days(2)).date_naive()), "the EXDATE day is not offered");
        assert!(got.iter().any(|(_, t)| t == "Standup (moved)"), "the moved day is at its new time");

        // Reading it again (the server answers 304) changes nothing.
        service.refresh().await;
        assert_eq!(service.events().len(), expected.len());
        assert_eq!(server.full_downloads.load(std::sync::atomic::Ordering::SeqCst), 1);
    }

    /// Collects what the app would write to its log: its own lines up to debug, everything else up to info (the
    /// most the app logs, in diagnostic mode).
    struct Capture;
    static CAPTURED: Mutex<Vec<String>> = Mutex::new(Vec::new());
    impl log::Log for Capture {
        fn enabled(&self, m: &log::Metadata) -> bool {
            m.level() <= if m.target().starts_with("nexq_lib") { log::Level::Debug } else { log::Level::Info }
        }
        fn log(&self, r: &log::Record) {
            if self.enabled(r.metadata()) {
                CAPTURED.lock().unwrap().push(format!("{} {}", r.target(), r.args()));
            }
        }
        fn flush(&self) {}
    }

    const PROBE: &str = "NEXQ_CALENDAR_LOG_PROBE";
    const PROBE_TEST: &str = "calendar::tests::the_calendar_link_is_in_no_log_line_and_no_error_text_when_it_works_or_fails";

    /// A process has one logger, and the logging tests need that to themselves. So this test runs itself again in a
    /// process of its own (with `NEXQ_CALENDAR_LOG_PROBE` set), where it installs a logger that records every line.
    #[test]
    fn the_calendar_link_is_in_no_log_line_and_no_error_text_when_it_works_or_fails() {
        if std::env::var_os(PROBE).is_some() {
            let _ = log::set_logger(&Capture);
            log::set_max_level(log::LevelFilter::Debug);
            tokio::runtime::Builder::new_multi_thread().enable_all().build().unwrap().block_on(link_stays_out_of_logs_and_errors());
            return;
        }
        let out = std::process::Command::new(std::env::current_exe().unwrap())
            .args([PROBE_TEST, "--exact", "--nocapture", "--test-threads=1"])
            .env(PROBE, "1")
            .output()
            .unwrap();
        let text = format!("{}{}", String::from_utf8_lossy(&out.stdout), String::from_utf8_lossy(&out.stderr));
        assert!(out.status.success(), "the probe failed:\n{text}");
        assert!(text.contains("1 passed"), "the probe did not run:\n{text}");
    }

    async fn link_stays_out_of_logs_and_errors() {
        let secret = "private-zq7x91Kd0secretToken";
        let secret_url = |server: &fetch::test_server::Server| server.url.replace("/cal.ics", &format!("/{secret}/basic.ics"));
        let mut shown = String::new();

        let ok = fetch::test_server::serve(calendar_text(), 200).await;
        let service = Service::new(Box::new(FakeStore::default()), true);
        let status = service.add(&secret_url(&ok)).await.unwrap();
        shown.push_str(&serde_json::to_string(&status).unwrap());
        service.refresh().await; // answered with 304

        // a revoked link, a page that is not a calendar
        let gone = fetch::test_server::serve("", 404).await;
        shown.push_str(&serde_json::to_string(&service.add(&secret_url(&gone)).await.unwrap_err()).unwrap());
        let busy = fetch::test_server::serve("", 503).await;
        shown.push_str(&serde_json::to_string(&service.add(&secret_url(&busy)).await.unwrap_err()).unwrap());
        let html = fetch::test_server::serve("<html>sign in</html>", 200).await;
        shown.push_str(&serde_json::to_string(&service.add(&secret_url(&html)).await.unwrap_err()).unwrap());

        // the saved link stops answering: the refresh logs and shows the failure
        let closed = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap().local_addr().unwrap().port();
        {
            let mut state = service.lock();
            state.feeds[0].url = format!("http://127.0.0.1:{closed}/{secret}/basic.ics");
            state.feeds[0].validators = Validators::default();
        }
        service.refresh().await;
        shown.push_str(&serde_json::to_string(&service.status()).unwrap());

        let logs = CAPTURED.lock().unwrap().clone();
        assert!(logs.iter().any(|l| l.contains("Calendar:")), "the calendar logs something to look at: {logs:?}");
        for line in &logs {
            assert!(!line.contains(secret), "a log line holds the link: {line}");
            assert!(!line.contains("basic.ics") && !line.contains("http://127.0.0.1"), "a log line holds an address: {line}");
        }
        assert!(!shown.contains(secret) && !shown.contains("basic.ics"), "an error or the status shows the link: {shown}");
    }
}
