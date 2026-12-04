//! Reads a calendar file (iCalendar, as Google's "secret address" and Outlook's
//! "publish calendar" links serve it) into the events in a window of time.
//!
//! Repeating events are expanded for the window: weekly series, `EXDATE`
//! exceptions and moved or renamed single occurrences (`RECURRENCE-ID`). Times
//! are read in the zone the file names (see [`super::tz`]) and kept in UTC.

use std::collections::{HashMap, HashSet};
use std::ops::Deref;
use std::panic::{catch_unwind, AssertUnwindSafe};
use std::sync::Arc;
use std::time::{Duration as StdDuration, Instant};

use chrono::{DateTime, Datelike, Duration, NaiveDate, NaiveDateTime, NaiveTime, TimeZone, Utc};
use icalendar::parser::{self, Component, Property};
use rrule::{RRuleSet, Tz as RTz};
use serde::{Deserialize, Serialize};

use super::links::{self, JoinLink};
use super::tz::{parse_naive, VTimeZone, Zone, Zones};

/// Most occurrences one repeating event may contribute to a window.
const MAX_OCCURRENCES: u16 = 2000;
/// Longest text kept of each field of an event, in characters. A feed is
/// remote text: without these one event could hold megabytes in every field.
const MAX_UID: usize = 500;
const MAX_TITLE: usize = 500;
const MAX_LOCATION: usize = 1000;
const MAX_DESCRIPTION: usize = 2000;
/// A link (the `URL` field or a join link); a join link cut short would not work, so a longer one is left out.
const MAX_LINK: usize = 2000;
/// Join links looked at in the fields that name one outright.
const MAX_EXPLICIT_LINKS: usize = 5;
/// A person's name, and an email address.
const MAX_ATTENDEE_FIELD: usize = 320;
/// Size, as counted by [`CalendarEvent::approx_bytes`], all the occurrences one
/// read of a feed may hand out. Each occurrence is charged the size of the
/// event, though occurrences of one event share their text in memory, because
/// that is what a copy of the list (to the screen, to the database) costs.
const MAX_OUTPUT_BYTES: usize = 32 * 1024 * 1024;
/// A feed is remote, untrusted text: these keep a hostile one from hanging or
/// crashing the app. Real calendars stay far below all of them.
const MAX_FEED_BYTES: usize = 10 * 1024 * 1024;
const MAX_EVENTS: usize = 20_000;
/// Components of any kind (events, alarms, zones) in one feed.
const MAX_COMPONENTS: usize = 100_000;
const MAX_NESTING: usize = 8;
/// Longest an event may last; a longer one is skipped.
const MAX_EVENT_DAYS: i64 = 366;
/// Occurrences all repeating events of one feed may contribute in one read.
const MAX_OCCURRENCES_PER_READ: usize = 50_000;
/// Time one feed may take to expand its repeating events.
const READ_TIME_BUDGET: StdDuration = StdDuration::from_millis(1500);
const MAX_ATTENDEES: usize = 200;
/// `EXDATE` and `RDATE` values kept per event.
const MAX_DATE_LIST: usize = 5000;
/// Repeat rule parts with lists (`BYDAY=...`) may hold this many entries.
const MAX_RULE_LIST: usize = 100;
const MAX_INTERVAL: u32 = 1000;
const MAX_COUNT: u32 = 100_000;
/// Times of day one repeat rule may give a day (`BYHOUR` x `BYMINUTE` x `BYSECOND`).
const MAX_TIMES_PER_DAY: usize = 4;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Attendee {
    pub name: Option<String>,
    pub email: Option<String>,
    #[serde(default)]
    pub organizer: bool,
}

/// What every occurrence of one event has in common. A repeating event shares
/// one of these between all its occurrences, so a long text is held once.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct EventShared {
    pub uid: String,
    /// Empty when the event has no title.
    pub title: String,
    pub location: Option<String>,
    pub description: Option<String>,
    pub url: Option<String>,
    pub attendees: Vec<Attendee>,
    pub join: Option<JoinLink>,
}

impl EventShared {
    /// Bytes of text this holds.
    fn text_bytes(&self) -> usize {
        let opt = |s: &Option<String>| s.as_ref().map_or(0, String::len);
        let people: usize = self.attendees.iter().map(|a| a.name.as_ref().map_or(0, String::len) + a.email.as_ref().map_or(0, String::len) + std::mem::size_of::<Attendee>()).sum();
        let join = self.join.as_ref().map_or(0, |j| j.url.len() + j.app.as_ref().map_or(0, String::len));
        self.uid.len() + self.title.len() + opt(&self.location) + opt(&self.description) + opt(&self.url) + people + join
    }
}

/// One occurrence of an event. The text fields (`title`, `attendees`...) read
/// through to the [`EventShared`] it shares with the other occurrences.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct CalendarEvent {
    pub start: DateTime<Utc>,
    pub end: DateTime<Utc>,
    pub all_day: bool,
    #[serde(flatten)]
    pub shared: Arc<EventShared>,
}

impl Deref for CalendarEvent {
    type Target = EventShared;

    fn deref(&self) -> &EventShared {
        &self.shared
    }
}

impl CalendarEvent {
    /// What a copy of this event holds, in bytes (an estimate, never zero).
    pub fn approx_bytes(&self) -> usize {
        std::mem::size_of::<Self>() + std::mem::size_of::<EventShared>() + self.shared.text_bytes()
    }

    /// Names this occurrence (a repeating event has one uid for all of them).
    pub fn key(&self) -> String {
        format!("{}@{}", self.uid, self.start.timestamp())
    }
}

/// A moment in a file: a day, or a wall-clock time in a zone.
enum When {
    Day(NaiveDate),
    Time(NaiveDateTime, Zone),
}

impl When {
    fn instant(&self) -> DateTime<Utc> {
        match self {
            When::Day(d) => Zone::Local.to_utc(d.and_time(NaiveTime::MIN)),
            When::Time(t, z) => z.to_utc(*t),
        }
    }
}

/// One `VEVENT`, as written.
struct Raw {
    uid: String,
    start: When,
    /// How long it lasts: days for an all-day event, exact time otherwise.
    length: Length,
    rrule: Option<String>,
    exdates: Vec<When>,
    rdates: Vec<When>,
    recurrence_id: Option<When>,
    cancelled: bool,
    shared: Arc<EventShared>,
}

#[derive(Clone, Copy)]
enum Length {
    Days(i64),
    Time(Duration),
}

impl Raw {
    fn all_day(&self) -> bool {
        matches!(self.start, When::Day(_))
    }
}

/// What one read of a feed may still spend on repeating events.
struct Budget {
    occurrences: usize,
    /// What the occurrences handed out may still add up to ([`CalendarEvent::approx_bytes`]).
    bytes: usize,
    deadline: Instant,
}

impl Budget {
    fn new() -> Self {
        Budget { occurrences: MAX_OCCURRENCES_PER_READ, bytes: MAX_OUTPUT_BYTES, deadline: Instant::now() + READ_TIME_BUDGET }
    }

    /// The work limits (occurrences, bytes) are used up.
    fn spent(&self) -> bool {
        self.occurrences == 0 || self.bytes == 0
    }

    /// The expansion has had its time. Only a repeating event can run long, and the clock starts when the
    /// expansion starts, so a slow machine that spent a while reading the file does not lose the feed.
    fn late(&self) -> bool {
        Instant::now() >= self.deadline
    }

    fn start_clock(&mut self) {
        self.deadline = Instant::now() + READ_TIME_BUDGET;
    }

    /// Charges one occurrence handed out.
    fn charge(&mut self, event: &CalendarEvent) {
        self.bytes = self.bytes.saturating_sub(event.approx_bytes());
    }
}

/// The events of a calendar file that overlap `from..to`, in time order.
///
/// The file comes from the internet: its size, shape and numbers are limited,
/// and a panic in here is caught so one bad feed can't stop the others.
pub fn parse_events(text: &str, from: DateTime<Utc>, to: DateTime<Utc>) -> Result<Vec<CalendarEvent>, String> {
    catch_unwind(AssertUnwindSafe(|| parse_events_inner(text, from, to, Budget::new())))
        .unwrap_or_else(|_| Err("Couldn't read the calendar".to_string()))
}

/// Refuses a file too large, with too many events, or nested too deep to be a calendar.
fn check_shape(unfolded: &str) -> Result<(), String> {
    // Runs on the same unfolded text the parser reads, so a
    // folded BEGIN line can't slip past. The property name is matched the
    // way a lenient parser might: up to `:` or `;`, trimmed, any case.
    let (mut depth, mut components, mut events) = (0usize, 0usize, 0usize);
    for line in unfolded.lines() {
        let Some(cut) = line.find([':', ';']) else { continue };
        let name = line[..cut].trim();
        let value = line[cut + 1..].trim();
        if name.eq_ignore_ascii_case("BEGIN") {
            depth += 1;
            components += 1;
            if value.len() >= 6 && value.as_bytes()[..6].eq_ignore_ascii_case(b"VEVENT") {
                events += 1;
            }
            if depth > MAX_NESTING || components > MAX_COMPONENTS || events > MAX_EVENTS {
                return Err("The calendar file is too large".to_string());
            }
        } else if name.eq_ignore_ascii_case("END") {
            depth = depth.saturating_sub(1);
        }
    }
    Ok(())
}

fn parse_events_inner(text: &str, from: DateTime<Utc>, to: DateTime<Utc>, mut budget: Budget) -> Result<Vec<CalendarEvent>, String> {
    if text.len() > MAX_FEED_BYTES {
        return Err("The calendar file is too large".to_string());
    }
    let normalized = normalize(text);
    if !normalized.to_ascii_uppercase().contains("BEGIN:VCALENDAR") {
        return Err("That link doesn't lead to a calendar".to_string());
    }
    let unfolded = parser::unfold(&normalized);
    check_shape(&unfolded)?;
    let calendar = parser::read_calendar(&unfolded).map_err(|_| "Couldn't read the calendar".to_string())?;

    let mut zones = Zones::default();
    for component in &calendar.components {
        if component.name.as_str().eq_ignore_ascii_case("VTIMEZONE") {
            if let Some((id, zone)) = read_timezone(component) {
                zones.add(&id, zone);
            }
        }
    }

    let mut masters: Vec<Raw> = Vec::new();
    let mut overrides: HashMap<String, Vec<Raw>> = HashMap::new();
    for component in &calendar.components {
        if !component.name.as_str().eq_ignore_ascii_case("VEVENT") {
            continue;
        }
        let Some(raw) = read_event(component, &zones) else { continue };
        if raw.recurrence_id.is_some() {
            overrides.entry(raw.uid.clone()).or_default().push(raw);
        } else {
            masters.push(raw);
        }
    }

    let mut events: Vec<CalendarEvent> = Vec::new();
    let mut emitted: HashSet<(String, DateTime<Utc>)> = HashSet::new();
    fn push(events: &mut Vec<CalendarEvent>, emitted: &mut HashSet<(String, DateTime<Utc>)>, budget: &mut Budget, e: Option<CalendarEvent>) {
        if let Some(e) = e {
            if budget.bytes == 0 {
                return;
            }
            budget.charge(&e);
            emitted.insert((e.uid.clone(), e.start));
            events.push(e);
        }
    }
    budget.start_clock();
    for (n, master) in masters.iter().enumerate() {
        // Out of time cuts off only repeating events (a single event costs next to nothing), and never before the
        // first one: a slow machine must not drop every event of a valid feed. What was read so far is kept.
        if budget.spent() || (n > 0 && master.rrule.is_some() && budget.late()) {
            log::warn!("A calendar has more repeating events than can be read; the rest are left out");
            break;
        }
        let mut taken: HashSet<DateTime<Utc>> = HashSet::new();
        let own_overrides = overrides.get(&master.uid);
        // the original time of each moved or cancelled occurrence
        let by_original: HashMap<DateTime<Utc>, &Raw> =
            own_overrides.map(|list| list.iter().filter_map(|o| o.recurrence_id.as_ref().map(|r| (r.instant(), o))).collect()).unwrap_or_default();
        for start in occurrences(master, from, to, &mut budget) {
            if budget.bytes == 0 {
                log::warn!("A calendar has more events than can be read; the rest are left out");
                break;
            }
            match by_original.get(&start) {
                Some(over) => {
                    taken.insert(start);
                    if !over.cancelled {
                        push(&mut events, &mut emitted, &mut budget, to_event(over, over.start.instant()));
                    }
                }
                None => {
                    if !master.cancelled {
                        push(&mut events, &mut emitted, &mut budget, to_event(master, start));
                    }
                }
            }
        }
        // an override whose original date is outside the window (or was never a
        // date of the series) still shows where it was moved to
        if let Some(list) = own_overrides {
            for over in list {
                let original = over.recurrence_id.as_ref().map(When::instant);
                if original.is_some_and(|o| taken.contains(&o)) || over.cancelled {
                    continue;
                }
                if !emitted.contains(&(over.uid.clone(), over.start.instant())) {
                    push(&mut events, &mut emitted, &mut budget, to_event(over, over.start.instant()));
                }
            }
        }
    }
    // overrides of a series this file does not hold
    let known: HashSet<&str> = masters.iter().map(|m| m.uid.as_str()).collect();
    for (uid, list) in &overrides {
        if known.contains(uid.as_str()) {
            continue;
        }
        for over in list.iter().filter(|o| !o.cancelled) {
            push(&mut events, &mut emitted, &mut budget, to_event(over, over.start.instant()));
        }
    }

    events.retain(|e| if e.end > e.start { e.end > from && e.start < to } else { e.start >= from && e.start < to });
    events.sort_by(|a, b| a.start.cmp(&b.start).then_with(|| a.title.cmp(&b.title)));
    events.dedup_by(|a, b| a.uid == b.uid && a.start == b.start);
    Ok(events)
}

fn normalize(text: &str) -> String {
    let text = text.trim_start_matches('\u{feff}');
    let mut out = String::with_capacity(text.len() + text.len() / 40);
    for line in text.lines() {
        out.push_str(line);
        out.push_str("\r\n");
    }
    out
}

// ---------------------------------------------------------------- reading

fn find<'a, 'b>(c: &'b Component<'a>, name: &str) -> Option<&'b Property<'a>> {
    c.properties.iter().find(|p| p.name.as_str().eq_ignore_ascii_case(name))
}

fn all<'a, 'b>(c: &'b Component<'a>, name: &'b str) -> impl Iterator<Item = &'b Property<'a>> {
    c.properties.iter().filter(move |p| p.name.as_str().eq_ignore_ascii_case(name))
}

fn param(p: &Property<'_>, key: &str) -> Option<String> {
    p.params
        .iter()
        .find(|q| q.key.as_str().eq_ignore_ascii_case(key))
        .and_then(|q| q.val.as_ref())
        .map(|v| v.as_str().trim().trim_matches('"').to_string())
}

fn unescape(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    let mut chars = value.chars();
    while let Some(c) = chars.next() {
        if c != '\\' {
            out.push(c);
            continue;
        }
        match chars.next() {
            Some('n') | Some('N') => out.push('\n'),
            Some(other) => out.push(other),
            None => out.push('\\'),
        }
    }
    out
}

fn text_of(c: &Component<'_>, name: &str) -> Option<String> {
    let value = unescape(find(c, name)?.val.as_str());
    let trimmed = value.trim();
    (!trimmed.is_empty()).then(|| trimmed.to_string())
}

fn single_line(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// `text` cut to `max` characters, on a character boundary. Reads at most
/// `max + 1` characters, however long the text is.
fn cap_chars(mut text: String, max: usize) -> String {
    if let Some((cut, _)) = text.char_indices().nth(max) {
        text.truncate(cut);
    }
    text
}

fn read_when(p: &Property<'_>, zones: &Zones) -> Option<When> {
    let value = p.val.as_str().trim();
    let is_date = param(p, "VALUE").is_some_and(|v| v.eq_ignore_ascii_case("DATE")) || (value.len() == 8 && value.bytes().all(|b| b.is_ascii_digit()));
    if is_date {
        return NaiveDate::parse_from_str(value, "%Y%m%d").ok().map(When::Day);
    }
    let naive = parse_naive(value)?;
    if value.ends_with(['Z', 'z']) {
        return Some(When::Time(naive, Zone::Utc));
    }
    Some(When::Time(naive, match param(p, "TZID") {
        Some(id) => zones.resolve(&id),
        None => Zone::Local,
    }))
}

/// `DTSTART`-style properties with several values (`EXDATE`, `RDATE`).
fn read_when_list(c: &Component<'_>, name: &str, zones: &Zones) -> Vec<When> {
    let mut out = Vec::new();
    for p in all(c, name) {
        for part in p.val.as_str().split(',') {
            if out.len() >= MAX_DATE_LIST {
                return out;
            }
            if part.contains('/') {
                continue; // an RDATE period
            }
            let single = Property { name: p.name.clone(), val: part.trim().into(), params: p.params.clone() };
            if let Some(w) = read_when(&single, zones) {
                out.push(w);
            }
        }
    }
    out
}

/// `P1DT2H30M`, `PT45M`, `P1W` and `-PT15M` as a length of time. A length of
/// more than a year (or one too big to calculate with) is `None`.
fn parse_duration(value: &str) -> Option<Duration> {
    let v = value.trim();
    let (negative, v) = match v.strip_prefix('-') {
        Some(rest) => (true, rest),
        None => (false, v.strip_prefix('+').unwrap_or(v)),
    };
    let v = v.strip_prefix('P')?;
    let longest = Duration::try_days(MAX_EVENT_DAYS)?;
    let mut total = Duration::zero();
    let mut number = String::new();
    let mut in_time = false;
    for ch in v.chars() {
        match ch {
            'T' => in_time = true,
            '0'..='9' => {
                number.push(ch);
                if number.len() > 18 {
                    return None;
                }
            }
            unit => {
                let n: i64 = number.parse().ok()?;
                number.clear();
                let part = match (unit, in_time) {
                    ('W', false) => Duration::try_weeks(n)?,
                    ('D', false) => Duration::try_days(n)?,
                    ('H', true) => Duration::try_hours(n)?,
                    ('M', true) => Duration::try_minutes(n)?,
                    ('S', true) => Duration::try_seconds(n)?,
                    _ => return None,
                };
                total = total.checked_add(&part).filter(|t| *t <= longest)?;
            }
        }
    }
    if !number.is_empty() {
        return None;
    }
    Some(if negative { -total } else { total })
}

fn read_timezone(c: &Component<'_>) -> Option<(String, VTimeZone)> {
    let id = find(c, "TZID")?.val.as_str().trim().trim_matches('"').to_string();
    let mut zone = VTimeZone::default();
    for part in &c.components {
        let kind = part.name.as_str();
        if !kind.eq_ignore_ascii_case("STANDARD") && !kind.eq_ignore_ascii_case("DAYLIGHT") {
            continue;
        }
        let (Some(start), Some(from), Some(to)) = (find(part, "DTSTART"), find(part, "TZOFFSETFROM"), find(part, "TZOFFSETTO")) else { continue };
        let rule = find(part, "RRULE").map(|p| p.val.as_str().to_string());
        let rdates: Vec<String> = all(part, "RDATE").map(|p| p.val.as_str().to_string()).collect();
        let _ = zone.add_observance(start.val.as_str(), from.val.as_str(), to.val.as_str(), rule.as_deref(), &rdates);
    }
    (!zone.is_empty()).then_some((id, zone))
}

fn read_attendee(p: &Property<'_>, organizer: bool) -> Option<Attendee> {
    if let Some(kind) = param(p, "CUTYPE") {
        if kind.eq_ignore_ascii_case("RESOURCE") || kind.eq_ignore_ascii_case("ROOM") {
            return None;
        }
    }
    let value = p.val.as_str().trim();
    let email = value.get(..7).filter(|s| s.eq_ignore_ascii_case("mailto:")).map(|_| cap_chars(value[7..].trim().to_string(), MAX_ATTENDEE_FIELD)).filter(|e| !e.is_empty());
    let name = param(p, "CN").map(|n| cap_chars(single_line(&n), MAX_ATTENDEE_FIELD)).filter(|n| !n.is_empty());
    if email.is_none() && name.is_none() {
        return None;
    }
    Some(Attendee { name, email, organizer })
}

fn read_event(c: &Component<'_>, zones: &Zones) -> Option<Raw> {
    let start = read_when(find(c, "DTSTART")?, zones)?;
    let longest = Duration::try_days(MAX_EVENT_DAYS)?;
    let length = match (find(c, "DTEND").and_then(|p| read_when(p, zones)), find(c, "DURATION")) {
        (Some(end), _) => match (&start, &end) {
            (When::Day(a), When::Day(b)) => Length::Days(b.signed_duration_since(*a).num_days().max(1)),
            (When::Day(_), _) => Length::Days(1),
            _ => Length::Time(end.instant().signed_duration_since(start.instant()).max(Duration::zero())),
        },
        // a DURATION that can't be read, or is too long, drops the event
        (None, Some(p)) => {
            let d = parse_duration(p.val.as_str())?;
            match start {
                When::Day(_) => Length::Days(d.num_days().max(1)),
                _ => Length::Time(d.max(Duration::zero())),
            }
        }
        (None, None) => match start {
            When::Day(_) => Length::Days(1),
            _ => Length::Time(Duration::zero()),
        },
    };
    let too_long = match length {
        Length::Days(n) => n > MAX_EVENT_DAYS,
        Length::Time(d) => d > longest,
    };
    if too_long {
        return None;
    }
    let uid = text_of(c, "UID").map(|u| cap_chars(u, MAX_UID)).unwrap_or_else(|| format!("event-{}", start.instant().timestamp()));
    let cancelled = text_of(c, "STATUS").is_some_and(|s| s.eq_ignore_ascii_case("CANCELLED"));

    let mut attendees: Vec<Attendee> = Vec::new();
    if let Some(a) = find(c, "ORGANIZER").and_then(|p| read_attendee(p, true)) {
        attendees.push(a);
    }
    for p in all(c, "ATTENDEE") {
        if attendees.len() >= MAX_ATTENDEES {
            break;
        }
        let Some(a) = read_attendee(p, false) else { continue };
        let duplicate = attendees.iter().any(|x| match (&x.email, &a.email) {
            (Some(e1), Some(e2)) => e1.eq_ignore_ascii_case(e2),
            _ => x.name.is_some() && x.name == a.name,
        });
        if !duplicate {
            attendees.push(a);
        }
    }

    let mut explicit_links = Vec::new();
    for name in ["X-GOOGLE-CONFERENCE", "X-MICROSOFT-SKYPETEAMSMEETINGURL", "X-MICROSOFT-ONLINEMEETINGEXTERNALLINK", "CONFERENCE"] {
        for p in all(c, name) {
            let link = p.val.as_str().trim();
            if explicit_links.len() < MAX_EXPLICIT_LINKS && link.chars().count() <= MAX_LINK {
                explicit_links.push(link.to_string());
            }
        }
    }

    let description = text_of(c, "DESCRIPTION");
    let location = text_of(c, "LOCATION").map(|l| single_line(&l));
    let url = text_of(c, "URL");
    // the link is looked for in the whole text, whatever is kept of it; one too
    // long to keep whole is left out (cut short it would not open the call)
    let join = links::find_join_link(&explicit_links, location.as_deref(), url.as_deref(), description.as_deref()).filter(|j| j.url.chars().count() <= MAX_LINK);
    let description = description.map(|d| cap_chars(d, MAX_DESCRIPTION));
    let location = location.map(|l| cap_chars(l, MAX_LOCATION));
    let url = url.map(|u| cap_chars(u, MAX_LINK));

    let rrule = find(c, "RRULE").map(|p| p.val.as_str().trim().to_string()).filter(|r| !r.is_empty());
    Some(Raw {
        uid: uid.clone(),
        start,
        length,
        rrule,
        exdates: read_when_list(c, "EXDATE", zones),
        rdates: read_when_list(c, "RDATE", zones),
        recurrence_id: find(c, "RECURRENCE-ID").and_then(|p| read_when(p, zones)),
        cancelled,
        shared: Arc::new(EventShared {
            uid,
            title: cap_chars(text_of(c, "SUMMARY").map(|t| single_line(&t)).unwrap_or_default(), MAX_TITLE),
            location,
            description,
            url,
            attendees,
            join,
        }),
    })
}

/// The event for one start, or `None` when its end can't be calculated.
fn to_event(raw: &Raw, start: DateTime<Utc>) -> Option<CalendarEvent> {
    let end = match raw.length {
        Length::Days(n) => {
            let local = start.with_timezone(&chrono::Local).date_naive().checked_add_signed(Duration::try_days(n)?)?;
            Zone::Local.to_utc(local.and_time(NaiveTime::MIN))
        }
        Length::Time(d) => start.checked_add_signed(d)?,
    };
    Some(CalendarEvent { start, end, all_day: raw.all_day(), shared: Arc::clone(&raw.shared) })
}

// ---------------------------------------------------------------- repeating events

/// `t` moved by `d`, or `t` itself when that can't be calculated.
fn shifted(t: DateTime<Utc>, d: Duration) -> DateTime<Utc> {
    t.checked_add_signed(d).unwrap_or(t)
}

/// Start instants of the occurrences of `raw` that can overlap `from..to`.
fn occurrences(raw: &Raw, from: DateTime<Utc>, to: DateTime<Utc>, budget: &mut Budget) -> Vec<DateTime<Utc>> {
    let first = raw.start.instant();
    let extent = match raw.length {
        Length::Days(n) => Duration::try_days(n),
        Length::Time(d) => Some(d),
    };
    let Some(extent) = extent else { return Vec::new() };
    let day = Duration::days(1);
    let (near_from, near_to) = (shifted(from, -day), shifted(to, day));
    let near = |s: DateTime<Utc>| s.checked_add_signed(extent).is_some_and(|end| end > near_from) && s < near_to;

    let mut starts: Vec<DateTime<Utc>> = Vec::new();
    match &raw.rrule {
        None => starts.push(first),
        Some(rule) => match expand_rule(raw, rule, shifted(from, -(extent + Duration::days(2))), shifted(to, Duration::days(2))) {
            Ok(list) => starts.extend(list),
            Err(e) => {
                log::debug!("A repeating event could not be expanded: {e}");
                starts.push(first);
            }
        },
    }
    for extra in &raw.rdates {
        starts.push(extra.instant());
    }
    budget.occurrences = budget.occurrences.saturating_sub(starts.len());

    let excluded: HashSet<DateTime<Utc>> = raw.exdates.iter().map(When::instant).collect();
    let excluded_days: HashSet<NaiveDate> = raw.exdates.iter().filter_map(|w| if let When::Day(d) = w { Some(*d) } else { None }).collect();
    let wall_zone = match &raw.start {
        When::Day(_) => Zone::Local,
        When::Time(_, z) => z.clone(),
    };
    starts.sort();
    starts.dedup();
    starts
        .into_iter()
        .filter(|s| near(*s))
        .filter(|s| {
            if excluded.contains(s) {
                return false;
            }
            // an EXDATE written as a day removes that day's occurrence of a timed event too
            !excluded_days.contains(&wall_zone.from_utc(*s).date())
        })
        .collect()
}

/// The start instants a repeat rule gives. Rules run on the wall-clock time of
/// the event's zone (a 9:00 meeting stays at 9:00 over a clock change); the
/// crate sees those wall-clock times as UTC and each result is turned back
/// into an instant through the real zone.
fn expand_rule(raw: &Raw, rule: &str, from: DateTime<Utc>, to: DateTime<Utc>) -> Result<Vec<DateTime<Utc>>, String> {
    let (zone, wall_start) = match &raw.start {
        When::Day(d) => (Zone::Local, d.and_time(NaiveTime::MIN)),
        When::Time(t, z) => (z.clone(), *t),
    };
    let rule = rewrite_rule(rule, &zone)?;
    let (wall_from, wall_to) = (zone.from_utc(from), zone.from_utc(to));
    let wall_start = if rule.counted { wall_start } else { start_near(wall_start, wall_from, &rule) };
    let text = format!("DTSTART:{}Z\nRRULE:{}", wall_start.format("%Y%m%dT%H%M%S"), rule.text);
    let set: RRuleSet = text.parse().map_err(|e| format!("{e}"))?;
    let utc = |t: NaiveDateTime| RTz::UTC.from_utc_datetime(&t);
    let set = set.after(utc(wall_from)).before(utc(wall_to));
    let result = set.all(MAX_OCCURRENCES);
    Ok(result.dates.iter().map(|d| zone.to_utc(d.naive_utc())).collect())
}

/// A start for a rule with no `COUNT` that gives the same occurrences from
/// `from` on as the real start does, but is close to `from` (a series that began
/// in the year 1 would otherwise be walked day by day). It moves by whole
/// repeat periods (`INTERVAL` days, weeks or years) so the pattern keeps its
/// phase, and stays more than a period short of `from` so every period near
/// the window is complete.
fn start_near(start: NaiveDateTime, from: NaiveDateTime, rule: &ParsedRule) -> NaiveDateTime {
    let interval = i64::from(rule.interval);
    let moved = match rule.freq {
        Freq::Daily | Freq::Weekly => {
            let period = if rule.freq == Freq::Daily { interval } else { 7 * interval };
            let behind = from.date().signed_duration_since(start.date()).num_days() - 2 * period - 2;
            if behind < period {
                return start;
            }
            let days = behind / period * period;
            Duration::try_days(days).and_then(|d| start.checked_add_signed(d))
        }
        // months and years: whole years of `INTERVAL`, so the month count stays a multiple of it
        Freq::Monthly | Freq::Yearly => {
            let behind = i64::from(from.year()) - i64::from(start.year()) - 2;
            if behind < interval {
                return start;
            }
            let year = i64::from(start.year()) + behind / interval * interval;
            i32::try_from(year).ok().and_then(|y| start.date().with_year(y)).map(|d| d.and_time(start.time()))
        }
    };
    moved.unwrap_or(start)
}

#[derive(Clone, Copy, PartialEq)]
enum Freq {
    Daily,
    Weekly,
    Monthly,
    Yearly,
}

/// A repeat rule rebuilt from the parts we accept.
struct ParsedRule {
    text: String,
    freq: Freq,
    interval: u32,
    counted: bool,
}

/// Number of entries of a rule part such as `BYDAY=MO,WE`.
fn list_len(value: &str) -> usize {
    value.split(',').filter(|v| !v.trim().is_empty()).count()
}

/// The rule written again from the parts we accept, with `UNTIL` as a
/// wall-clock time written like the crate wants (with a `Z`). It is an error
/// for repeats too frequent to be meetings (more than a few times a day) or
/// out of bounds. Any other part (`BYYEARDAY`, `BYWEEKNO`...) is left out.
fn rewrite_rule(rule: &str, zone: &Zone) -> Result<ParsedRule, String> {
    let mut parts: Vec<String> = Vec::new();
    let mut seen: HashSet<String> = HashSet::new();
    let (mut freq, mut interval, mut counted) = (None, 1u32, false);
    let mut times_per_day = 1usize;
    if rule.len() > 1000 {
        return Err("rule too long".to_string());
    }
    for part in rule.split(';').map(str::trim).filter(|p| !p.is_empty()) {
        let Some((key, value)) = part.split_once('=') else { return Err("bad rule".to_string()) };
        let key = key.trim().to_ascii_uppercase();
        let value = value.trim();
        if !seen.insert(key.clone()) {
            continue;
        }
        match key.as_str() {
            "FREQ" => {
                let name = value.to_ascii_uppercase();
                freq = Some(match name.as_str() {
                    "DAILY" => Freq::Daily,
                    "WEEKLY" => Freq::Weekly,
                    "MONTHLY" => Freq::Monthly,
                    "YEARLY" => Freq::Yearly,
                    _ => return Err(format!("repeat every {name} is not a meeting")),
                });
                parts.push(format!("FREQ={name}"));
            }
            "INTERVAL" => {
                interval = value.parse().map_err(|_| "bad interval".to_string())?;
                if interval == 0 || interval > MAX_INTERVAL {
                    return Err("interval out of bounds".to_string());
                }
                parts.push(format!("INTERVAL={interval}"));
            }
            "COUNT" => {
                let count: u32 = value.parse().map_err(|_| "bad count".to_string())?;
                if count > MAX_COUNT {
                    return Err("count out of bounds".to_string());
                }
                counted = true;
                parts.push(format!("COUNT={count}"));
            }
            "UNTIL" => {
                let wall = if value.len() == 8 {
                    NaiveDate::parse_from_str(value, "%Y%m%d").map_err(|e| e.to_string())?.and_hms_opt(23, 59, 59).ok_or("bad date")?
                } else if value.ends_with(['Z', 'z']) {
                    let instant = Utc.from_utc_datetime(&parse_naive(value).ok_or("bad until")?);
                    zone.from_utc(instant)
                } else {
                    parse_naive(value).ok_or("bad until")?
                };
                parts.push(format!("UNTIL={}Z", wall.format("%Y%m%dT%H%M%S")));
            }
            "BYDAY" | "BYMONTHDAY" | "BYMONTH" | "BYSETPOS" | "WKST" => {
                if list_len(value) > MAX_RULE_LIST || !value.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b',' | b'-' | b'+')) {
                    return Err(format!("{key} out of bounds"));
                }
                parts.push(format!("{key}={value}"));
            }
            "BYHOUR" | "BYMINUTE" | "BYSECOND" => {
                if !value.bytes().all(|b| b.is_ascii_digit() || b == b',') || value.len() > 400 {
                    return Err(format!("{key} out of bounds"));
                }
                times_per_day = times_per_day.saturating_mul(list_len(value).max(1));
                if times_per_day > MAX_TIMES_PER_DAY {
                    return Err("repeats too often to be a meeting".to_string());
                }
                parts.push(format!("{key}={value}"));
            }
            _ => {}
        }
    }
    let freq = freq.ok_or("a rule needs FREQ")?;
    Ok(ParsedRule { text: parts.join(";"), freq, interval, counted })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn utc(s: &str) -> DateTime<Utc> {
        DateTime::parse_from_rfc3339(s).unwrap().with_timezone(&Utc)
    }

    fn parse(text: &str, from: &str, to: &str) -> Vec<CalendarEvent> {
        parse_events(text, utc(from), utc(to)).unwrap()
    }

    fn wrap(body: &str) -> String {
        format!("BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//test//EN\r\n{body}END:VCALENDAR\r\n")
    }

    // What Google Calendar's "secret address in iCal format" serves: IANA zones, UTC stamps.
    const GOOGLE: &str = "BEGIN:VCALENDAR\r\nPRODID:-//Google Inc//Google Calendar 70.9054//EN\r\nVERSION:2.0\r\nCALSCALE:GREGORIAN\r\nMETHOD:PUBLISH\r\nX-WR-CALNAME:Work\r\nX-WR-TIMEZONE:Europe/Berlin\r\n\
BEGIN:VEVENT\r\nDTSTART:20261203T130000Z\r\nDTEND:20261203T140000Z\r\nDTSTAMP:20261201T080000Z\r\nUID:single-1@google.com\r\nATTENDEE;CUTYPE=INDIVIDUAL;ROLE=REQ-PARTICIPANT;PARTSTAT=ACCEPTED;CN=Jane Doe;X-NUM-GUESTS=0:mailto:jane@example.com\r\n\
ATTENDEE;CUTYPE=INDIVIDUAL;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;CN=Sam Lee;X-NUM-GUESTS=0:mailto:sam@example.com\r\nATTENDEE;CUTYPE=RESOURCE;CN=Room 4B:mailto:room4b@resource.calendar.google.com\r\n\
ORGANIZER;CN=Jane Doe:mailto:jane@example.com\r\nDESCRIPTION:Roadmap review\\nJoin: https://us02web.zoom.us/j/81234567890?pwd=abc\\n\\nNotes: https://docs.example.com/roa\r\n dmap\r\n\
LOCATION:Zoom\\, Conference Room\r\nSTATUS:CONFIRMED\r\nSUMMARY:Roadmap review\r\nEND:VEVENT\r\n\
BEGIN:VEVENT\r\nDTSTART;VALUE=DATE:20261204\r\nDTEND;VALUE=DATE:20261205\r\nUID:holiday-1@google.com\r\nSUMMARY:Company holiday\r\nEND:VEVENT\r\n\
BEGIN:VEVENT\r\nDTSTART;TZID=Europe/Berlin:20261207T100000\r\nDTEND;TZID=Europe/Berlin:20261207T103000\r\nUID:meet-1@google.com\r\nX-GOOGLE-CONFERENCE:https://meet.google.com/abc-defg-hij\r\nSUMMARY:Standup\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n";

    #[test]
    fn a_google_export_gives_titles_times_attendees_and_the_join_link() {
        let events = parse(GOOGLE, "2026-12-02T00:00:00Z", "2026-12-09T00:00:00Z");
        assert_eq!(events.len(), 3);
        let review = &events[0];
        assert_eq!(review.title, "Roadmap review");
        assert_eq!(review.start, utc("2026-12-03T13:00:00Z"));
        assert_eq!(review.end, utc("2026-12-03T14:00:00Z"));
        assert!(!review.all_day);
        assert_eq!(review.location.as_deref(), Some("Zoom, Conference Room"));
        let names: Vec<_> = review.attendees.iter().map(|a| (a.name.as_deref().unwrap(), a.email.as_deref().unwrap(), a.organizer)).collect();
        assert_eq!(names, vec![("Jane Doe", "jane@example.com", true), ("Sam Lee", "sam@example.com", false)], "a room is not a person and the organizer is listed once");
        let join = review.join.as_ref().unwrap();
        assert_eq!(join.url, "https://us02web.zoom.us/j/81234567890?pwd=abc");
        assert_eq!(join.app.as_deref(), Some("zoom"));
        assert!(review.description.as_deref().unwrap().contains("https://docs.example.com/roadmap"), "folded lines are joined");

        let holiday = &events[1];
        assert!(holiday.all_day);
        assert_eq!(holiday.title, "Company holiday");
        assert!(holiday.end > holiday.start);

        let standup = &events[2];
        assert_eq!(standup.start, utc("2026-12-07T09:00:00Z"), "10:00 in Berlin in December");
        assert_eq!(standup.end, utc("2026-12-07T09:30:00Z"));
        assert_eq!(standup.join.as_ref().unwrap().app.as_deref(), Some("google_meet"));
    }

    // What Outlook's "publish calendar" serves: Windows zone names with their own VTIMEZONE blocks.
    const OUTLOOK: &str = "BEGIN:VCALENDAR\r\nMETHOD:PUBLISH\r\nPRODID:Microsoft Exchange Server 2010\r\nVERSION:2.0\r\nX-WR-CALNAME:Calendar\r\n\
BEGIN:VTIMEZONE\r\nTZID:Eastern Standard Time\r\nBEGIN:STANDARD\r\nDTSTART:16010101T020000\r\nTZOFFSETFROM:-0400\r\nTZOFFSETTO:-0500\r\nRRULE:FREQ=YEARLY;INTERVAL=1;BYDAY=1SU;BYMONTH=11\r\nEND:STANDARD\r\n\
BEGIN:DAYLIGHT\r\nDTSTART:16010101T020000\r\nTZOFFSETFROM:-0500\r\nTZOFFSETTO:-0400\r\nRRULE:FREQ=YEARLY;INTERVAL=1;BYDAY=2SU;BYMONTH=3\r\nEND:DAYLIGHT\r\nEND:VTIMEZONE\r\n\
BEGIN:VEVENT\r\nDESCRIPTION:Join the meeting now\\nhttps://teams.microsoft.com/l/meetup-join/19%3ameeting_abc%40thread.v2/0?context=%7b%22Tid%22%3a%22t%22%7d\r\nSUMMARY:Budget review\r\n\
DTSTART;TZID=Eastern Standard Time:20260707T140000\r\nDTEND;TZID=Eastern Standard Time:20260707T150000\r\nUID:040000008200E00074C5B7101A82E008000000001\r\n\
ORGANIZER;CN=\"Pat Kim\":mailto:pat@contoso.com\r\nATTENDEE;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE;CN=\"Alex Roy\":mailto:alex@contoso.com\r\nLOCATION:Microsoft Teams Meeting\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n";

    #[test]
    fn an_outlook_export_reads_its_own_zone_and_finds_the_teams_link() {
        let events = parse(OUTLOOK, "2026-07-06T00:00:00Z", "2026-07-09T00:00:00Z");
        assert_eq!(events.len(), 1);
        let e = &events[0];
        assert_eq!(e.start, utc("2026-07-07T18:00:00Z"), "14:00 Eastern daylight time is UTC-4");
        assert_eq!(e.end, utc("2026-07-07T19:00:00Z"));
        assert_eq!(e.title, "Budget review");
        assert_eq!(e.join.as_ref().unwrap().app.as_deref(), Some("teams"));
        assert_eq!(e.attendees.iter().map(|a| a.name.as_deref().unwrap()).collect::<Vec<_>>(), vec!["Pat Kim", "Alex Roy"]);
        assert!(e.attendees[0].organizer);
    }

    #[test]
    fn a_windows_zone_name_without_a_block_still_resolves() {
        let ics = wrap("BEGIN:VEVENT\r\nUID:w1\r\nDTSTART;TZID=W. Europe Standard Time:20261201T090000\r\nDTEND;TZID=W. Europe Standard Time:20261201T100000\r\nSUMMARY:Planning\r\nEND:VEVENT\r\n");
        let events = parse(&ics, "2026-12-01T00:00:00Z", "2026-12-02T00:00:00Z");
        assert_eq!(events[0].start, utc("2026-12-01T08:00:00Z"));
    }

    #[test]
    fn all_day_events_span_whole_days_and_events_without_an_end_get_a_length() {
        let ics = wrap("BEGIN:VEVENT\r\nUID:a1\r\nDTSTART;VALUE=DATE:20261208\r\nDTEND;VALUE=DATE:20261211\r\nSUMMARY:Offsite\r\nEND:VEVENT\r\n\
BEGIN:VEVENT\r\nUID:a2\r\nDTSTART;VALUE=DATE:20261208\r\nSUMMARY:Birthday\r\nEND:VEVENT\r\n\
BEGIN:VEVENT\r\nUID:a3\r\nDTSTART:20261208T090000Z\r\nDURATION:PT1H30M\r\nSUMMARY:Call\r\nEND:VEVENT\r\n");
        let events = parse(&ics, "2026-12-01T00:00:00Z", "2026-12-20T00:00:00Z");
        let offsite = events.iter().find(|e| e.title == "Offsite").unwrap();
        assert!(offsite.all_day);
        assert_eq!(offsite.end - offsite.start, Duration::days(3));
        let birthday = events.iter().find(|e| e.title == "Birthday").unwrap();
        assert_eq!(birthday.end - birthday.start, Duration::days(1));
        let call = events.iter().find(|e| e.title == "Call").unwrap();
        assert_eq!(call.end - call.start, Duration::minutes(90));
    }

    const WEEKLY: &str = "BEGIN:VEVENT\r\nUID:weekly-1\r\nDTSTART;TZID=Europe/Berlin:20261102T100000\r\nDTEND;TZID=Europe/Berlin:20261102T103000\r\nRRULE:FREQ=WEEKLY;BYDAY=MO\r\n\
EXDATE;TZID=Europe/Berlin:20261116T100000\r\nSUMMARY:Weekly sync\r\nEND:VEVENT\r\n\
BEGIN:VEVENT\r\nUID:weekly-1\r\nRECURRENCE-ID;TZID=Europe/Berlin:20261123T100000\r\nDTSTART;TZID=Europe/Berlin:20261124T150000\r\nDTEND;TZID=Europe/Berlin:20261124T153000\r\nSUMMARY:Weekly sync (moved)\r\nEND:VEVENT\r\n\
BEGIN:VEVENT\r\nUID:weekly-1\r\nRECURRENCE-ID;TZID=Europe/Berlin:20261130T100000\r\nDTSTART;TZID=Europe/Berlin:20261130T100000\r\nDTEND;TZID=Europe/Berlin:20261130T103000\r\nSUMMARY:Weekly sync: year end\r\nEND:VEVENT\r\n";

    #[test]
    fn a_weekly_series_skips_an_exdate_and_takes_overridden_instances() {
        let events = parse(&wrap(WEEKLY), "2026-11-02T00:00:00Z", "2026-12-15T00:00:00Z");
        let list: Vec<(String, String)> = events.iter().map(|e| (e.start.format("%Y-%m-%d %H:%M").to_string(), e.title.clone())).collect();
        assert_eq!(
            list,
            vec![
                ("2026-11-02 09:00".to_string(), "Weekly sync".to_string()),
                ("2026-11-09 09:00".to_string(), "Weekly sync".to_string()),
                // 16 November is an EXDATE
                ("2026-11-24 14:00".to_string(), "Weekly sync (moved)".to_string()),
                ("2026-11-30 09:00".to_string(), "Weekly sync: year end".to_string()),
                ("2026-12-07 09:00".to_string(), "Weekly sync".to_string()),
                ("2026-12-14 09:00".to_string(), "Weekly sync".to_string()),
            ]
        );
    }

    #[test]
    fn a_series_keeps_its_wall_clock_time_over_a_clock_change() {
        let ics = wrap("BEGIN:VEVENT\r\nUID:dst\r\nDTSTART;TZID=Europe/Berlin:20261019T100000\r\nDTEND;TZID=Europe/Berlin:20261019T110000\r\nRRULE:FREQ=WEEKLY;BYDAY=MO;COUNT=4\r\nSUMMARY:Sync\r\nEND:VEVENT\r\n");
        let events = parse(&ics, "2026-10-01T00:00:00Z", "2026-12-01T00:00:00Z");
        let starts: Vec<String> = events.iter().map(|e| e.start.format("%m-%d %H:%M").to_string()).collect();
        // clocks go back on 25 October: 10:00 is 08:00 UTC before and 09:00 UTC after
        assert_eq!(starts, vec!["10-19 08:00", "10-26 09:00", "11-02 09:00", "11-09 09:00"]);
    }

    #[test]
    fn until_count_interval_and_a_cancelled_instance_are_respected() {
        let ics = wrap("BEGIN:VEVENT\r\nUID:u\r\nDTSTART:20261201T150000Z\r\nDTEND:20261201T153000Z\r\nRRULE:FREQ=DAILY;UNTIL=20261204T150000Z\r\nSUMMARY:Daily\r\nEND:VEVENT\r\n\
BEGIN:VEVENT\r\nUID:i\r\nDTSTART:20261201T120000Z\r\nDTEND:20261201T130000Z\r\nRRULE:FREQ=WEEKLY;INTERVAL=2\r\nSUMMARY:Biweekly\r\nEND:VEVENT\r\n\
BEGIN:VEVENT\r\nUID:u\r\nRECURRENCE-ID:20261203T150000Z\r\nDTSTART:20261203T150000Z\r\nDTEND:20261203T153000Z\r\nSTATUS:CANCELLED\r\nSUMMARY:Daily\r\nEND:VEVENT\r\n");
        let events = parse(&ics, "2026-12-01T00:00:00Z", "2026-12-20T00:00:00Z");
        let daily: Vec<String> = events.iter().filter(|e| e.title == "Daily").map(|e| e.start.format("%d").to_string()).collect();
        assert_eq!(daily, vec!["01", "02", "04"], "until is inclusive and the cancelled 3rd is gone");
        let biweekly: Vec<String> = events.iter().filter(|e| e.title == "Biweekly").map(|e| e.start.format("%d").to_string()).collect();
        assert_eq!(biweekly, vec!["01", "15"]);
    }

    #[test]
    fn a_series_that_started_long_ago_reaches_the_window() {
        let ics = wrap("BEGIN:VEVENT\r\nUID:old\r\nDTSTART;TZID=America/New_York:20150105T093000\r\nDTEND;TZID=America/New_York:20150105T100000\r\nRRULE:FREQ=WEEKLY;BYDAY=MO,WE\r\nSUMMARY:Old series\r\nEND:VEVENT\r\n");
        let events = parse(&ics, "2026-12-01T00:00:00Z", "2026-12-08T00:00:00Z");
        let starts: Vec<String> = events.iter().map(|e| e.start.format("%m-%d %H:%M").to_string()).collect();
        assert_eq!(starts, vec!["12-02 14:30", "12-07 14:30"]);
    }

    #[test]
    fn a_running_event_that_began_before_the_window_is_included() {
        let ics = wrap("BEGIN:VEVENT\r\nUID:r\r\nDTSTART:20261201T090000Z\r\nDTEND:20261201T120000Z\r\nSUMMARY:Workshop\r\nEND:VEVENT\r\n");
        assert_eq!(parse(&ics, "2026-12-01T10:00:00Z", "2026-12-02T00:00:00Z").len(), 1);
        assert!(parse(&ics, "2026-12-01T12:00:00Z", "2026-12-02T00:00:00Z").is_empty());
    }

    #[test]
    fn bad_input_is_an_error_and_odd_events_are_skipped() {
        assert!(parse_events("<html>sign in</html>", Utc::now(), Utc::now()).is_err());
        assert!(parse_events("", Utc::now(), Utc::now()).is_err());
        let ics = wrap("BEGIN:VEVENT\r\nUID:x\r\nSUMMARY:No start\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nUID:y\r\nDTSTART:20261201T100000Z\r\nDTEND:20261201T110000Z\r\nRRULE:FREQ=SECONDLY\r\nSUMMARY:Spam\r\nEND:VEVENT\r\n");
        let events = parse(&ics, "2026-12-01T00:00:00Z", "2026-12-02T00:00:00Z");
        assert_eq!(events.len(), 1, "an event with no start is skipped; a rule too frequent to be a meeting falls back to the first date");
        assert_eq!(events[0].title, "Spam");
    }

    #[test]
    fn line_endings_and_a_byte_order_mark_do_not_matter() {
        let ics = format!("\u{feff}{}", wrap("BEGIN:VEVENT\r\nUID:l\r\nDTSTART:20261201T100000Z\r\nDTEND:20261201T110000Z\r\nSUMMARY:LF only\r\nEND:VEVENT\r\n").replace("\r\n", "\n"));
        assert_eq!(parse(&ics, "2026-12-01T00:00:00Z", "2026-12-02T00:00:00Z")[0].title, "LF only");
    }

    #[test]
    fn durations_parse() {
        assert_eq!(parse_duration("PT1H30M"), Some(Duration::minutes(90)));
        assert_eq!(parse_duration("P1DT2H"), Some(Duration::hours(26)));
        assert_eq!(parse_duration("P1W"), Some(Duration::weeks(1)));
        assert_eq!(parse_duration("-PT15M"), Some(Duration::minutes(-15)));
        assert_eq!(parse_duration("1H"), None);
        assert_eq!(parse_duration("PT5"), None);
    }

    // ---- hostile feeds: they come from the internet and must neither hang nor crash

    /// The real limit is for release builds; a debug build on a busy machine gets room (as the stats tests do).
    fn quick_limit() -> StdDuration {
        if cfg!(debug_assertions) { StdDuration::from_secs(12) } else { StdDuration::from_secs(2) }
    }

    fn quick<T>(f: impl FnOnce() -> T) -> T {
        let t = Instant::now();
        let out = f();
        assert!(t.elapsed() < quick_limit(), "took {:?}", t.elapsed());
        out
    }

    fn event(body: &str) -> String {
        format!("BEGIN:VEVENT\r\nUID:e{}\r\n{body}END:VEVENT\r\n", body.len())
    }

    #[test]
    fn huge_durations_are_read_as_nothing_instead_of_overflowing() {
        for d in ["P99999999W", "P9999999999999999999D", "PT99999999999999999H", "P367D", "P100000000DT100000000H", "PT9223372036854775807S"] {
            assert_eq!(parse_duration(d), None, "{d}");
        }
        assert_eq!(parse_duration("P365D"), Some(Duration::days(365)));
        let body: String = ["P99999999W", "P9999999999999999999D", "PT99999999999999999H"]
            .iter()
            .map(|d| event(&format!("DTSTART:20261201T100000Z\r\nDURATION:{d}\r\nSUMMARY:Huge\r\n")))
            .chain([event("DTSTART:20261201T100000Z\r\nDURATION:PT1H\r\nSUMMARY:Fine\r\n")])
            .collect();
        let events = quick(|| parse(&wrap(&body), "2026-12-01T00:00:00Z", "2026-12-02T00:00:00Z"));
        assert_eq!(events.iter().map(|e| e.title.as_str()).collect::<Vec<_>>(), vec!["Fine"], "an event longer than a year is skipped");
    }

    #[test]
    fn an_event_ending_beyond_a_year_is_skipped() {
        let ics = wrap(&event("DTSTART;VALUE=DATE:20260101\r\nDTEND;VALUE=DATE:99991231\r\nSUMMARY:Forever\r\n"));
        assert!(quick(|| parse(&ics, "2026-12-01T00:00:00Z", "2026-12-02T00:00:00Z")).is_empty());
    }

    #[test]
    fn dates_at_the_ends_of_the_calendar_do_not_overflow() {
        let body = [
            event("DTSTART:99991231T235959Z\r\nDURATION:P366D\r\nRRULE:FREQ=DAILY\r\nEXDATE:99991231T235959Z\r\nSUMMARY:Last day\r\n"),
            event("DTSTART:00010101T000000Z\r\nDTEND:99991231T235959Z\r\nSUMMARY:All of time\r\n"),
            event("DTSTART;VALUE=DATE:99991231\r\nDURATION:P366D\r\nRRULE:FREQ=YEARLY\r\nSUMMARY:Last year\r\n"),
            event("DTSTART:00010101T000000Z\r\nRRULE:FREQ=YEARLY;UNTIL=99991231T000000Z\r\nSUMMARY:First year\r\n"),
            event("DTSTART;VALUE=DATE:00010101\r\nDURATION:P1D\r\nRRULE:FREQ=WEEKLY;INTERVAL=1000\r\nRDATE:99991231T235959Z\r\nSUMMARY:Edge\r\n"),
        ]
        .concat();
        for (from, to) in [("2026-12-01T00:00:00Z", "2026-12-02T00:00:00Z"), ("9999-12-01T00:00:00Z", "9999-12-31T00:00:00Z"), ("0001-01-01T00:00:00Z", "0001-02-01T00:00:00Z")] {
            quick(|| parse_events(&wrap(&body), utc(from), utc(to)).unwrap());
        }
    }

    #[test]
    fn a_rule_with_a_time_of_day_for_every_second_is_not_expanded() {
        let list = (0..60).map(|n| n.to_string()).collect::<Vec<_>>().join(",");
        let ics = wrap(&event(&format!("DTSTART:19000101T000000Z\r\nDTEND:19000101T000100Z\r\nRRULE:FREQ=DAILY;BYSECOND={list};BYMINUTE={list}\r\nSUMMARY:Spam\r\n")));
        let events = quick(|| parse(&ics, "2026-12-01T00:00:00Z", "2026-12-08T00:00:00Z"));
        assert!(events.is_empty(), "it falls back to its first date, long gone");
    }

    #[test]
    fn a_few_times_a_day_is_still_a_meeting_and_unknown_rule_parts_are_dropped() {
        let ics = wrap(&event("DTSTART:20261201T090000Z\r\nDTEND:20261201T093000Z\r\nRRULE:FREQ=DAILY;BYHOUR=9,15;BYMINUTE=0;BYYEARDAY=1,2,3;X-JUNK=1\r\nSUMMARY:Twice\r\n"));
        let events = quick(|| parse(&ics, "2026-12-01T00:00:00Z", "2026-12-03T00:00:00Z"));
        let starts: Vec<String> = events.iter().map(|e| e.start.format("%d %H:%M").to_string()).collect();
        assert_eq!(starts, vec!["01 09:00", "01 15:00", "02 09:00", "02 15:00"]);
    }

    #[test]
    fn a_series_from_the_year_one_is_read_without_walking_every_day() {
        let rules = ["DAILY", "DAILY;INTERVAL=3", "WEEKLY;BYDAY=MO,WE", "WEEKLY;INTERVAL=2", "MONTHLY;BYMONTHDAY=1,15", "MONTHLY;INTERVAL=5", "YEARLY;BYMONTH=12;BYMONTHDAY=2", "YEARLY;BYDAY=MO,TU,WE,TH,FR,SA,SU"];
        let body: String = rules.iter().map(|r| event(&format!("DTSTART:00010102T100000Z\r\nDTEND:00010102T110000Z\r\nRRULE:FREQ={r}\r\nSUMMARY:{r}\r\n"))).collect();
        let events = quick(|| parse(&wrap(&body), "2026-12-01T00:00:00Z", "2026-12-31T00:00:00Z"));
        for rule in ["DAILY", "WEEKLY;BYDAY=MO,WE", "MONTHLY;BYMONTHDAY=1,15", "YEARLY;BYMONTH=12;BYMONTHDAY=2"] {
            assert!(events.iter().any(|e| e.title == rule), "{rule} reaches December 2026");
        }
        // the phase of a series is kept: every third day counted from 2 January of year 1
        let every_third: Vec<u32> = events.iter().filter(|e| e.title == "DAILY;INTERVAL=3").map(|e| e.start.format("%d").to_string().parse().unwrap()).collect();
        let first = NaiveDate::from_ymd_opt(1, 1, 2).unwrap();
        let expected: Vec<u32> = (1..=30u32).filter(|d| (NaiveDate::from_ymd_opt(2026, 12, *d).unwrap() - first).num_days() % 3 == 0).collect();
        assert_eq!(every_third, expected);
    }

    #[test]
    fn a_start_moved_close_to_the_window_gives_what_the_real_start_gives() {
        let series = |r: &str| event(&format!("DTSTART:20000103T100000Z\r\nDTEND:20000103T110000Z\r\nRRULE:{r}\r\nSUMMARY:S\r\n"));
        for r in ["FREQ=DAILY;INTERVAL=4", "FREQ=WEEKLY;INTERVAL=3;BYDAY=MO,TU,SA", "FREQ=MONTHLY;INTERVAL=7;BYMONTHDAY=3,31", "FREQ=YEARLY;INTERVAL=3;BYMONTH=12;BYMONTHDAY=5"] {
            let moved = parse(&wrap(&series(r)), "2026-01-01T00:00:00Z", "2030-01-01T00:00:00Z");
            // a COUNT can't skip ahead, so this one walks every period from the real start
            let walked = parse(&wrap(&series(&format!("{r};COUNT=100000"))), "2026-01-01T00:00:00Z", "2030-01-01T00:00:00Z");
            assert!(!moved.is_empty(), "{r}");
            assert_eq!(moved.iter().map(|e| e.start).collect::<Vec<_>>(), walked.iter().map(|e| e.start).collect::<Vec<_>>(), "{r}");
        }
    }

    #[test]
    fn a_huge_count_or_interval_or_list_is_refused() {
        let long_list = format!("FREQ=WEEKLY;BYDAY={}", "MO,".repeat(500));
        let many_parts = format!("FREQ=DAILY;{}", "BYMONTH=1;".repeat(1000));
        for r in ["FREQ=DAILY;COUNT=99999999", "FREQ=DAILY;INTERVAL=0", "FREQ=DAILY;INTERVAL=4000000000", long_list.as_str(), many_parts.as_str()] {
            let ics = wrap(&event(&format!("DTSTART:20261201T100000Z\r\nDTEND:20261201T110000Z\r\nRRULE:{r}\r\nSUMMARY:S\r\n")));
            let events = quick(|| parse(&ics, "2026-12-01T00:00:00Z", "2027-12-01T00:00:00Z"));
            assert_eq!(events.len(), 1, "{}: a refused rule leaves the first date", &r[..r.len().min(40)]);
        }
    }

    #[test]
    fn a_count_from_the_year_one_is_bounded() {
        let ics = wrap(&event("DTSTART:00010101T100000Z\r\nDTEND:00010101T110000Z\r\nRRULE:FREQ=DAILY;COUNT=100000\r\nSUMMARY:S\r\n"));
        quick(|| parse(&ics, "2026-12-01T00:00:00Z", "2026-12-31T00:00:00Z"));
    }

    #[test]
    fn a_feed_of_a_hundred_thousand_events_is_refused() {
        let one = "BEGIN:VEVENT\r\nUID:x\r\nDTSTART:20261201T100000Z\r\nEND:VEVENT\r\n";
        let ics = wrap(&one.repeat(100_000));
        assert!(quick(|| parse_events(&ics, utc("2026-12-01T00:00:00Z"), utc("2026-12-02T00:00:00Z"))).is_err());
    }

    #[test]
    fn a_big_but_plausible_feed_is_read_quickly() {
        let body: String = (0..MAX_EVENTS)
            .map(|i| format!("BEGIN:VEVENT\r\nUID:e{i}\r\nDTSTART:2026120{d}T100000Z\r\nDTEND:2026120{d}T110000Z\r\nSUMMARY:E{i}\r\nEND:VEVENT\r\n", d = i % 9 + 1))
            .collect();
        let events = quick(|| parse(&wrap(&body), "2026-12-01T00:00:00Z", "2026-12-10T00:00:00Z"));
        assert_eq!(events.len(), MAX_EVENTS);
    }

    #[test]
    fn a_slow_machine_still_gets_the_events_of_a_valid_feed() {
        // The time for repeating events is already over before the first one: single events and the first series are still read.
        let ics = wrap("BEGIN:VEVENT\r\nUID:r1\r\nDTSTART:20261201T100000Z\r\nDTEND:20261201T110000Z\r\nRRULE:FREQ=DAILY\r\nSUMMARY:Series one\r\nEND:VEVENT\r\n\
BEGIN:VEVENT\r\nUID:s1\r\nDTSTART:20261203T100000Z\r\nDTEND:20261203T110000Z\r\nSUMMARY:Single\r\nEND:VEVENT\r\n\
BEGIN:VEVENT\r\nUID:r2\r\nDTSTART:20261201T120000Z\r\nDTEND:20261201T130000Z\r\nRRULE:FREQ=DAILY\r\nSUMMARY:Series two\r\nEND:VEVENT\r\n");
        let late = Budget { deadline: Instant::now() - StdDuration::from_secs(60), ..Budget::new() };
        let events = parse_events_inner(&ics, utc("2026-12-01T00:00:00Z"), utc("2026-12-08T00:00:00Z"), late).unwrap();
        assert!(events.iter().any(|e| e.title == "Series one"), "the first series is read");
        assert!(events.iter().any(|e| e.title == "Single"), "a single event is never cut by the clock");
        // (start_clock gives the expansion its full time, whatever happened before it)
        let mut b = Budget::new();
        b.deadline = Instant::now() - StdDuration::from_secs(60);
        b.start_clock();
        assert!(!b.late());
    }

    #[test]
    fn a_feed_over_the_size_limit_is_refused() {
        let ics = wrap(&format!("BEGIN:VEVENT\r\nUID:big\r\nDTSTART:20261201T100000Z\r\nDESCRIPTION:{}\r\nEND:VEVENT\r\n", "a".repeat(MAX_FEED_BYTES)));
        assert!(quick(|| parse_events(&ics, utc("2026-12-01T00:00:00Z"), utc("2026-12-02T00:00:00Z"))).is_err());
    }

    #[test]
    fn components_nested_without_end_do_not_overflow_the_stack() {
        let ics = format!("BEGIN:VCALENDAR\r\n{}", "BEGIN:X\r\n".repeat(50_000));
        assert!(quick(|| parse_events(&ics, utc("2026-12-01T00:00:00Z"), utc("2026-12-02T00:00:00Z"))).is_err());
    }

    #[test]
    fn folded_or_spaced_begin_lines_still_count_toward_the_nesting_limit() {
        // Line folding splits "BEGIN:" so a check on the raw text would miss it.
        let folded = format!("BEGIN:VCALENDAR\r\n{}", "BEG\r\n IN:X\r\n".repeat(50_000));
        assert!(quick(|| parse_events(&folded, utc("2026-12-01T00:00:00Z"), utc("2026-12-02T00:00:00Z"))).is_err());
        let spaced = format!("BEGIN:VCALENDAR\r\n{}", "begin ;X=1:X\r\n".repeat(50_000));
        assert!(quick(|| parse_events(&spaced, utc("2026-12-01T00:00:00Z"), utc("2026-12-02T00:00:00Z"))).is_err());
    }

    #[test]
    fn many_repeating_events_stop_at_the_budget() {
        let body: String = (0..5000).map(|i| event(&format!("DTSTART:20200101T100000Z\r\nDTEND:20200101T110000Z\r\nRRULE:FREQ=DAILY;BYHOUR=10,11,12,13\r\nSUMMARY:E{i}\r\n"))).collect();
        let events = quick(|| parse(&wrap(&body), "2020-01-01T00:00:00Z", "2026-12-31T00:00:00Z"));
        // 2000 per event at most, and the read gives up after 50,000 in all
        assert!(events.len() <= MAX_OCCURRENCES_PER_READ + MAX_OCCURRENCES as usize, "got {}", events.len());
    }

    #[test]
    fn thousands_of_overrides_and_attendees_are_cheap() {
        let overrides: String = (0..5000)
            .map(|i| format!("BEGIN:VEVENT\r\nUID:s\r\nRECURRENCE-ID:20261201T100000Z\r\nDTSTART:2026120{d}T120000Z\r\nDTEND:2026120{d}T130000Z\r\nSUMMARY:O{i}\r\nEND:VEVENT\r\n", d = i % 9 + 1))
            .collect();
        let attendees: String = (0..20_000).map(|i| format!("ATTENDEE;CN=P{i}:mailto:p{i}@example.com\r\n")).collect();
        let master = format!("BEGIN:VEVENT\r\nUID:s\r\nDTSTART:20261101T100000Z\r\nDTEND:20261101T110000Z\r\nRRULE:FREQ=DAILY\r\n{attendees}SUMMARY:M\r\nEND:VEVENT\r\n");
        let events = quick(|| parse(&wrap(&format!("{master}{overrides}")), "2026-11-01T00:00:00Z", "2027-01-01T00:00:00Z"));
        assert!(!events.is_empty());
        assert!(events.iter().all(|e| e.attendees.len() <= MAX_ATTENDEES));
    }

    #[test]
    fn long_fields_are_cut_and_repeats_share_them_within_the_output_budget() {
        let big = "x".repeat(1024 * 1024);
        // a series with a megabyte in every text field (a ~6 MB feed), repeating daily for years
        let body: String = (0..1)
            .map(|i| {
                format!(
                    "BEGIN:VEVENT\r\nUID:big{i}\r\nDTSTART:20200101T100000Z\r\nDTEND:20200101T110000Z\r\nRRULE:FREQ=DAILY\r\nSUMMARY:{big}\r\nLOCATION:{big}\r\nDESCRIPTION:{big}\r\nURL:https://example.com/{big}\r\nATTENDEE;CN={big}:mailto:{big}@example.com\r\nEND:VEVENT\r\n"
                )
            })
            .collect();
        let feed = wrap(&body);
        assert!(feed.len() < MAX_FEED_BYTES, "the feed itself is within the size limit");
        let started = Instant::now();
        let events = parse(&feed, "2020-01-01T00:00:00Z", "2030-01-01T00:00:00Z");
        assert!(started.elapsed() < StdDuration::from_secs(if cfg!(debug_assertions) { 30 } else { 10 }), "took {:?}", started.elapsed());
        assert!(!events.is_empty());
        let total: usize = events.iter().map(CalendarEvent::approx_bytes).sum();
        let largest = events.iter().map(CalendarEvent::approx_bytes).max().unwrap();
        assert!(total <= MAX_OUTPUT_BYTES + largest, "{total} bytes handed out");

        let e = &events[0];
        assert_eq!(e.title.chars().count(), MAX_TITLE);
        assert_eq!(e.location.as_deref().unwrap().chars().count(), MAX_LOCATION);
        assert_eq!(e.description.as_deref().unwrap().chars().count(), MAX_DESCRIPTION);
        assert_eq!(e.url.as_deref().unwrap().chars().count(), MAX_LINK);
        let a = &e.attendees[0];
        assert_eq!(a.name.as_deref().unwrap().chars().count(), MAX_ATTENDEE_FIELD);
        assert_eq!(a.email.as_deref().unwrap().chars().count(), MAX_ATTENDEE_FIELD);
        // occurrences of one series hold one copy of the text
        let same: Vec<_> = events.iter().filter(|x| x.uid == e.uid).collect();
        assert!(same.len() > 1);
        assert!(same.iter().all(|x| Arc::ptr_eq(&x.shared, &same[0].shared)));
    }

    #[test]
    fn the_output_budget_stops_the_expansion() {
        // every occurrence is charged what a copy of it holds, so a heavy event stops early
        let desc = "d".repeat(MAX_DESCRIPTION);
        let people: String = (0..MAX_ATTENDEES).map(|i| format!("ATTENDEE;CN=Person Number {i}:mailto:person{i}@example.com\r\n")).collect();
        let body: String = (0..40)
            .map(|i| format!("BEGIN:VEVENT\r\nUID:h{i}\r\nDTSTART:20200101T100000Z\r\nDTEND:20200101T110000Z\r\nRRULE:FREQ=DAILY\r\nSUMMARY:Heavy {i}\r\nDESCRIPTION:{desc}\r\n{people}END:VEVENT\r\n"))
            .collect();
        let events = quick(|| parse(&wrap(&body), "2020-01-01T00:00:00Z", "2030-01-01T00:00:00Z"));
        let total: usize = events.iter().map(CalendarEvent::approx_bytes).sum();
        let largest = events.iter().map(CalendarEvent::approx_bytes).max().unwrap();
        assert!(total <= MAX_OUTPUT_BYTES + largest, "{total} bytes handed out");
        assert!(events.len() < 40 * MAX_OCCURRENCES as usize, "got {}", events.len());
    }

    #[test]
    fn fields_are_cut_on_a_character_boundary() {
        for unit in ["\u{1F600}", "\u{4F60}", "e\u{301}"] {
            let text = unit.repeat(5000);
            let cut = cap_chars(text.clone(), 7);
            assert_eq!(cut.chars().count(), 7);
            assert!(text.starts_with(&cut));
        }
        assert_eq!(cap_chars("short".to_string(), 7), "short");
        assert_eq!(cap_chars("exactly".to_string(), 7), "exactly");

        // and through a feed: emoji and CJK in every capped field
        let emoji = "\u{1F600}".repeat(5000);
        let cjk = "\u{4F60}\u{597D}".repeat(5000);
        let body = event(&format!(
            "DTSTART:20261201T100000Z\r\nDTEND:20261201T110000Z\r\nSUMMARY:{emoji}\r\nLOCATION:{cjk}\r\nDESCRIPTION:{emoji}\r\nURL:https://example.com/{cjk}\r\nATTENDEE;CN={cjk}:mailto:{emoji}\r\n"
        ));
        let events = parse(&wrap(&body), "2026-12-01T00:00:00Z", "2026-12-02T00:00:00Z");
        let e = &events[0];
        assert_eq!(e.title.chars().count(), MAX_TITLE);
        assert_eq!(e.location.as_deref().unwrap().chars().count(), MAX_LOCATION);
        assert_eq!(e.description.as_deref().unwrap().chars().count(), MAX_DESCRIPTION);
        assert_eq!(e.url.as_deref().unwrap().chars().count(), MAX_LINK);
    }

    #[test]
    fn an_event_keeps_its_json_shape() {
        let events = parse(GOOGLE, "2026-12-02T00:00:00Z", "2026-12-09T00:00:00Z");
        let json = serde_json::to_value(&events[0]).unwrap();
        assert_eq!(json["title"], "Roadmap review");
        assert_eq!(json["uid"], "single-1@google.com");
        assert!(json.get("shared").is_none(), "the sharing is not visible outside");
        let back: CalendarEvent = serde_json::from_value(json).unwrap();
        assert_eq!(back, events[0]);
    }
}
