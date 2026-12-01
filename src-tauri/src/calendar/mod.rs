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
    pub async fn add(&self, raw: &str) -> Result<CalendarStatus, String> {
        let url = fetch::normalize_url(raw, self.allow_http)?;
        self.ensure_loaded();
        let slot = {
            let state = self.lock();
            if state.feeds.iter().any(|f| f.url == url) {
                return Err("That calendar is already added".to_string());
            }
            (0..MAX_FEEDS).find(|s| state.feeds.iter().all(|f| f.slot != *s)).ok_or_else(|| format!("You can add up to {MAX_FEEDS} calendars. Remove one first"))?
        };
        let (text, validators) = match fetch::fetch(&url, &Validators::default()).await {
            Ok(Fetched::Body { text, validators }) => (text, validators),
            Ok(Fetched::NotModified) => return Err("Couldn't read the calendar".to_string()),
            Err(e) => return Err(e.message().to_string()),
        };
        let now = Utc::now();
        let events = ics::parse_events(&text, now - Duration::days(DAYS_BEFORE), now + Duration::days(DAYS_AFTER))?;
        self.store.set(slot, &url).map_err(|e| format!("Couldn't save the calendar link: {e}"))?;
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
        assert!(service.add(&server.url).await.unwrap_err().contains("already"));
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
        assert!(err.contains("doesn't lead to a calendar"), "{err}");
        let gone = fetch::test_server::serve("", 404).await;
        assert!(service.add(&gone.url).await.unwrap_err().contains("no longer works"));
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
        assert!(err.contains("up to 5"), "{err}");
    }

    #[test]
    fn what_the_settings_page_and_the_home_line_receive_has_the_agreed_shape() {
        let status = CalendarStatus {
            feeds: vec![
                FeedStatus { slot: 0, masked: "calendar.google.com/…cdef".into(), last_updated: Some("2026-12-01T10:42:00+00:00".into()), error: None, events: 12 },
                FeedStatus { slot: 2, masked: "outlook.office365.com".into(), last_updated: None, error: Some("Couldn't reach the calendar".into()), events: 0 },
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
}
