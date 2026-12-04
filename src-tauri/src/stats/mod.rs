//! Meeting stats: what the Stats view and the quiet line on the launcher home show.
//!
//! One pass over the saved meetings and, for the meetings of the chosen period only, over their
//! lines as the readers see them (`db::transcript`, so edited or hidden lines count the way they
//! read). Dates are the person's own: the caller passes the zone (each meeting's day is worked out with the
//! offset in force at that meeting's time), tests pass a fixed one.
//! Nothing here is a counter for its own sake: hours, when, who talked, how fast each side speaks,
//! how long a turn lasts, how long meetings run, what got done, and what the recordings take on disk.
//!
//! How the sides are counted: You is the mic (`User`), Them is the other side (`Them`, `Interviewer`,
//! and the remote voices that were told apart, which are saved as `Them` with a speaker tag). A line
//! whose speaker was edited counts for the edited speaker. Meetings held in person have one room
//! microphone and no You or Them, so they are left out of every figure about the two sides.
//! Pace is the same estimate for both sides: a line lasts until the next line begins (never more
//! than `MAX_LINE_MS`, never less than `MIN_WORD_MS` a word), and a side needs `MIN_PACE_WORDS`
//! words in a meeting for that meeting to count.

use crate::db::transcript::{text_sql_for, visible_sql_for};
use crate::db::transcript_versions;
use crate::live_common::{base_ms, parse_start_ms, rel_ms};
use crate::user_error::UserError;
use chrono::{DateTime, Datelike, Duration, FixedOffset, NaiveDate, Offset, Timelike, Utc};
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap};

pub const SPARKLINE_WEEKS: usize = 12;
/// The heatmap covers this many weeks, the current one included.
pub const HEATMAP_WEEKS: i64 = 53;
/// Fewer of your words than this in a meeting say nothing about your pace.
const MIN_PACE_WORDS: u64 = 30;
/// A line is taken to last until the next one begins, but never longer than this (a long silence is not speech).
const MAX_LINE_MS: u64 = 20_000;
/// ... and never less than this per word (no one speaks faster than 300 words a minute).
const MIN_WORD_MS: u64 = 200;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Period {
    Month,
    Quarter,
    Year,
}

impl Period {
    pub fn parse(s: &str) -> Result<Period, UserError> {
        match s {
            "month" => Ok(Period::Month),
            "quarter" => Ok(Period::Quarter),
            "year" => Ok(Period::Year),
            other => Err(UserError::internal(format!("Unknown period: {other}"))),
        }
    }

    pub fn as_str(&self) -> &'static str {
        match self {
            Period::Month => "month",
            Period::Quarter => "quarter",
            Period::Year => "year",
        }
    }

    /// The first day of the calendar month, quarter or year that `today` is in.
    pub fn start(&self, today: NaiveDate) -> NaiveDate {
        let month = match self {
            Period::Month => today.month(),
            Period::Quarter => (today.month() - 1) / 3 * 3 + 1,
            Period::Year => 1,
        };
        NaiveDate::from_ymd_opt(today.year(), month, 1).unwrap_or(today)
    }
}

/// "all" or one workspace's id.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Scope(pub Option<String>);

impl Scope {
    pub fn parse(s: &str) -> Scope {
        if s.is_empty() || s == "all" {
            Scope(None)
        } else {
            Scope(Some(s.to_string()))
        }
    }
    fn label(&self) -> String {
        self.0.clone().unwrap_or_else(|| "all".into())
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct WeekTotal {
    /// The Monday of the week, "YYYY-MM-DD".
    pub week_start: String,
    pub seconds: i64,
    pub meetings: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct DayTotal {
    pub date: String,
    pub seconds: i64,
    pub meetings: u32,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct TalkBalance {
    /// Words you said (the mic), the other side said, and lines nobody was matched to.
    pub you_words: u64,
    pub them_words: u64,
    pub other_words: u64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PacePoint {
    pub week_start: String,
    pub wpm: u32,
    /// Your words behind the point.
    pub words: u64,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct FollowThrough {
    pub done: u32,
    pub open: u32,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct RecordingStorage {
    pub count: u32,
    pub bytes: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct MeetingStats {
    pub scope: String,
    pub period: String,
    pub period_start: String,
    pub today: String,
    pub meetings: u32,
    pub seconds: i64,
    /// The last 12 weeks, oldest first, whatever the period is.
    pub weeks: Vec<WeekTotal>,
    /// The Monday the heatmap begins on (53 weeks back); `days` lists only days that had meetings.
    pub heatmap_from: String,
    pub days: Vec<DayTotal>,
    pub talk: TalkBalance,
    pub pace: Vec<PacePoint>,
    pub pace_wpm: Option<u32>,
    pub follow: FollowThrough,
    /// All recordings of the scope, whatever the period: it is disk space.
    pub recordings: RecordingStorage,

    // ---- 3.4.0 additions. Each has a default, so a payload (or a test fixture) from 3.3.0 loads
    // with these empty; the numbers are worked out in `compute` (they are empty until then).
    /// The pace of the other side (Them, and the remote voices Deepgram or this PC told apart),
    /// by the same estimator and 30-word minimum as `pace`, which is yours.
    #[serde(default)]
    pub them_pace: Vec<PacePoint>,
    #[serde(default)]
    pub them_pace_wpm: Option<u32>,
    /// Words per side in each of the last 12 weeks, oldest first, the weeks of `weeks`.
    #[serde(default)]
    pub talk_weeks: Vec<TalkWeek>,
    /// Turn lengths per side and your longest stretch.
    #[serde(default)]
    pub turns: TurnStats,
    /// When meetings start: weekday by hour, only the cells that had meetings.
    #[serde(default)]
    pub when: Vec<WhenCell>,
    /// How long meetings last.
    #[serde(default)]
    pub length: LengthStats,
    /// Online, in person and imported meetings of the period.
    #[serde(default)]
    pub kinds: KindCounts,
}

/// One week of talk: words by You and by Them (your share is `you / (you + them)`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct TalkWeek {
    /// The Monday of the week, "YYYY-MM-DD".
    pub week_start: String,
    pub you_words: u64,
    pub them_words: u64,
}

/// Your longest uninterrupted stretch of speaking, and where it was.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct LongestStretch {
    pub meeting_id: String,
    pub seconds: i64,
}

/// A turn is one run of lines by the same side. Lengths are in seconds, by the same rule as pace
/// (a line lasts until the next begins, never over `MAX_LINE_MS`).
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct TurnStats {
    pub you_turns: u32,
    pub them_turns: u32,
    pub you_avg_seconds: Option<f64>,
    pub them_avg_seconds: Option<f64>,
    pub longest_you: Option<LongestStretch>,
}

/// One cell of the "when you meet" grid.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct WhenCell {
    /// 0 is Monday, 6 is Sunday.
    pub weekday: u8,
    /// The start hour in the person's time zone, 0 to 23 (the view groups before 7:00 as Early and from 21:00 as Late).
    pub hour: u8,
    pub meetings: u32,
    pub seconds: i64,
}

/// Meetings by length, in minutes.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct LengthBuckets {
    pub under_15: u32,
    pub from_15_to_30: u32,
    pub from_30_to_60: u32,
    pub over_60: u32,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct LengthStats {
    pub avg_seconds: Option<i64>,
    pub median_seconds: Option<i64>,
    pub longest_seconds: Option<i64>,
    pub longest_meeting_id: Option<String>,
    pub buckets: LengthBuckets,
}

/// Meetings by how they came to be: online (two sides), in person (the room), imported (from a recording).
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct KindCounts {
    pub online: u32,
    pub in_person: u32,
    pub imported: u32,
}

/// The quiet line on the home: this calendar month of one scope.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct StatsLine {
    pub meetings: u32,
    pub seconds: i64,
    pub open_items: u32,
    /// The scope has any meeting at all (the line stays out of a new workspace's way).
    pub any: bool,
    /// The last 12 weeks, oldest first, for the sparkline of the home card.
    pub weeks: Vec<WeekTotal>,
}

// ---------------------------------------------------------------- reading

#[derive(Clone, Copy, PartialEq, Eq)]
enum Kind {
    Online,
    InPerson,
    Imported,
}

struct MeetingRow {
    id: String,
    date: NaiveDate,
    start_ms: i64,
    seconds: i64,
    has_recording: bool,
    recording_bytes: i64,
    /// 0 is Monday; the hour is 0 to 23. Both are the person's own, at the time of the meeting.
    weekday: u8,
    hour: u8,
    kind: Kind,
}

type RawMeeting = (String, String, Option<String>, Option<i64>, Option<String>, Option<i64>, Option<String>, Option<String>);

fn has_column(conn: &Connection, table: &str, name: &str) -> bool {
    conn.query_row("SELECT COUNT(*) FROM pragma_table_info(?1) WHERE name = ?2", params![table, name], |r| r.get::<_, i64>(0))
        .map(|n| n > 0)
        .unwrap_or(false)
}

/// The person's time zone: the UTC offset in force at a moment. A zone with daylight saving has
/// a different offset in October than in December, and a meeting's day is the one it had then.
pub trait LocalZone {
    fn offset_at(&self, at: DateTime<Utc>) -> FixedOffset;
}

/// One offset all year round (tests, and zones without daylight saving).
impl LocalZone for FixedOffset {
    fn offset_at(&self, _at: DateTime<Utc>) -> FixedOffset {
        *self
    }
}

/// This PC's time zone, with its daylight saving rules.
pub struct SystemZone;

impl LocalZone for SystemZone {
    fn offset_at(&self, at: DateTime<Utc>) -> FixedOffset {
        at.with_timezone(&chrono::Local).offset().fix()
    }
}

fn load_meetings(conn: &Connection, scope: &Scope, tz: &impl LocalZone) -> rusqlite::Result<Vec<MeetingRow>> {
    let filter = scope.0.is_some() && has_column(conn, "meetings", "workspace_id");
    // A database older than these columns has only online meetings that were recorded live.
    let audio_mode = if has_column(conn, "meetings", "audio_mode") { "audio_mode" } else { "NULL" };
    let source = if has_column(conn, "meetings", "source") { "source" } else { "NULL" };
    let sql = format!(
        "SELECT id, start_time, end_time, duration_seconds, recording_path, recording_size, {audio_mode}, {source} FROM meetings{}",
        if filter { " WHERE workspace_id = ?1" } else { "" }
    );
    let mut stmt = conn.prepare(&sql)?;
    let map = |r: &rusqlite::Row| -> rusqlite::Result<RawMeeting> {
        Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?, r.get(6)?, r.get(7)?))
    };
    let rows: Vec<RawMeeting> = if filter {
        stmt.query_map(params![scope.0.as_deref().unwrap_or("")], map)?.collect::<Result<_, _>>()?
    } else {
        stmt.query_map([], map)?.collect::<Result<_, _>>()?
    };
    let mut out = Vec::with_capacity(rows.len());
    for (id, start, end, duration, rec_path, rec_size, audio_mode, source) in rows {
        let Some(start_ms) = parse_start_ms(&start) else { continue };
        let Some(local) = DateTime::from_timestamp_millis(start_ms).map(|d| d.with_timezone(&tz.offset_at(d))) else { continue };
        let seconds = match duration {
            Some(d) if d >= 0 => d,
            _ => end.as_deref().and_then(parse_start_ms).map(|e| ((e - start_ms) / 1000).max(0)).unwrap_or(0),
        };
        let kind = if source.as_deref() == Some("import") {
            Kind::Imported
        } else if audio_mode.as_deref() == Some("in_person") {
            Kind::InPerson
        } else {
            Kind::Online
        };
        out.push(MeetingRow {
            id,
            date: local.date_naive(),
            start_ms,
            seconds,
            has_recording: rec_path.as_deref().is_some_and(|p| !p.is_empty()),
            recording_bytes: rec_size.unwrap_or(0).max(0),
            weekday: local.weekday().num_days_from_monday() as u8,
            hour: local.hour() as u8,
            kind,
        });
    }
    Ok(out)
}

/// (done, open) per meeting.
fn action_items(conn: &Connection) -> rusqlite::Result<HashMap<String, (u32, u32)>> {
    let mut stmt = conn.prepare(
        "SELECT meeting_id,
                SUM(CASE WHEN completed != 0 THEN 1 ELSE 0 END),
                SUM(CASE WHEN completed = 0 OR completed IS NULL THEN 1 ELSE 0 END)
         FROM meeting_action_items GROUP BY meeting_id",
    )?;
    let rows = stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?, r.get::<_, i64>(2)?)))?;
    let mut map = HashMap::new();
    for row in rows {
        let (id, done, open) = row?;
        map.insert(id, (done.max(0) as u32, open.max(0) as u32));
    }
    Ok(map)
}

fn monday_of(d: NaiveDate) -> NaiveDate {
    d - Duration::days(d.weekday().num_days_from_monday() as i64)
}

// ---------------------------------------------------------------- words

fn is_cjk(c: char) -> bool {
    matches!(c as u32,
        // Han
        0x2E80..=0x2FDF | 0x3005 | 0x3007 | 0x3021..=0x3029 | 0x3038..=0x303B | 0x3400..=0x4DBF | 0x4E00..=0x9FFF | 0xF900..=0xFAFF | 0x20000..=0x323AF
        // Hiragana
        | 0x3041..=0x3096 | 0x309D..=0x309F
        // Katakana and the long vowel mark
        | 0x30A1..=0x30FA | 0x30FC..=0x30FF | 0x31F0..=0x31FF | 0xFF66..=0xFF9D
    )
}

/// Words in a line, counted as `useMeetingStats` counts them: every Chinese or Japanese character
/// is a word; elsewhere a word is a run of non-space characters with a letter or digit in it.
pub fn count_words(text: &str) -> u32 {
    if text.is_ascii() {
        // Most lines: no script rules, a word is a run of non-space bytes with a letter or digit in it.
        let mut words = 0u32;
        let mut alnum = false;
        let mut in_token = false;
        for &b in text.as_bytes() {
            if b.is_ascii_whitespace() || b == 0x0B {
                words += (in_token && alnum) as u32;
                in_token = false;
                alnum = false;
            } else {
                in_token = true;
                alnum |= b.is_ascii_alphanumeric();
            }
        }
        return words + (in_token && alnum) as u32;
    }
    let mut words = 0u32;
    let mut in_token = false;
    let mut token_has_alnum = false;
    for c in text.chars() {
        let cjk = is_cjk(c);
        if cjk || c.is_whitespace() {
            if in_token && token_has_alnum {
                words += 1;
            }
            in_token = false;
            token_has_alnum = false;
            if cjk {
                words += 1;
            }
        } else {
            in_token = true;
            if c.is_alphanumeric() {
                token_has_alnum = true;
            }
        }
    }
    if in_token && token_has_alnum {
        words += 1;
    }
    words
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Side {
    You,
    Them,
    Other,
}

fn side_of(speaker: &str) -> Side {
    match speaker {
        "User" => Side::You,
        "Them" | "Interviewer" => Side::Them,
        _ => Side::Other,
    }
}

/// One side's share of a meeting: words, and the words and milliseconds that make its pace.
#[derive(Default, Clone, Copy)]
struct SideTalk {
    words: u64,
    /// Words and milliseconds of speaking in the lines that have a next line to measure against.
    pace_words: u64,
    pace_ms: u64,
}

/// A run of lines by one side. Only the lines with a next line to measure against add time.
struct Turn {
    side: Side,
    ms: u64,
    measured: bool,
}

#[derive(Default)]
struct MeetingTalk {
    you: SideTalk,
    them: SideTalk,
    other_words: u64,
    turns: Vec<Turn>,
}

impl MeetingTalk {
    fn side_mut(&mut self, side: Side) -> Option<&mut SideTalk> {
        match side {
            Side::You => Some(&mut self.you),
            Side::Them => Some(&mut self.them),
            Side::Other => None,
        }
    }
}

/// How long a line lasted: until the next one began, within the limits of speech.
fn line_span_ms(words: u64, at: u64, next: u64) -> u64 {
    let lo = words * MIN_WORD_MS;
    next.saturating_sub(at).clamp(lo, MAX_LINE_MS.max(lo))
}

/// The lines of one meeting: who said how much, how fast each side spoke, and the turns.
fn talk_of_meeting(stmt: &mut rusqlite::Statement, meeting: &MeetingRow) -> rusqlite::Result<MeetingTalk> {
    let rows = stmt.query_map(params![meeting.id], |r| {
        let speaker = r.get_ref(0)?.as_str().map(side_of).unwrap_or(Side::Other);
        let words = r.get_ref(1)?.as_str().map(count_words).unwrap_or(0);
        let ts: i64 = r.get(2)?;
        Ok((ts, speaker, words))
    })?;
    let mut lines: Vec<(i64, Side, u32)> = Vec::new();
    for row in rows {
        lines.push(row?);
    }
    // Providers stamp lines with the clock or with time since the start: both become time since the start.
    let base = base_ms(Some(meeting.start_ms), lines.iter().map(|l| l.0));
    let mut timed: Vec<(u64, Side, u32)> = lines.iter().map(|(ts, side, w)| (rel_ms(*ts, base), *side, *w)).collect();
    timed.sort_by_key(|l| l.0);
    let mut t = MeetingTalk::default();
    let mut run: Option<Turn> = None;
    for (i, (at, side, words)) in timed.iter().enumerate() {
        let w = *words as u64;
        match side {
            Side::Other => t.other_words += w,
            _ => {
                if let Some(s) = t.side_mut(*side) {
                    s.words += w;
                }
            }
        }
        // Somebody else (or nobody we can name) speaking ends the run; so does the other side.
        if run.as_ref().is_some_and(|r| r.side != *side) {
            t.turns.extend(run.take());
        }
        if *side == Side::Other || w == 0 {
            continue;
        }
        let r = run.get_or_insert(Turn { side: *side, ms: 0, measured: false });
        if let Some((next, _, _)) = timed.get(i + 1) {
            let span = line_span_ms(w, *at, *next);
            if let Some(s) = t.side_mut(*side) {
                s.pace_words += w;
                s.pace_ms += span;
            }
            r.ms += span;
            r.measured = true;
        }
    }
    t.turns.extend(run.take());
    Ok(t)
}

// ---------------------------------------------------------------- the numbers

fn wpm(words: u64, ms: u64) -> u32 {
    ((words as f64) * 60_000.0 / ms as f64).round() as u32
}

/// Words and milliseconds per week, and in all, of the meetings that said enough.
#[derive(Default)]
struct PaceAcc {
    by_week: BTreeMap<NaiveDate, (u64, u64)>,
    words: u64,
    ms: u64,
}

impl PaceAcc {
    fn add(&mut self, week: NaiveDate, side: &SideTalk) {
        if side.pace_words >= MIN_PACE_WORDS && side.pace_ms > 0 {
            let e = self.by_week.entry(week).or_insert((0, 0));
            e.0 += side.pace_words;
            e.1 += side.pace_ms;
            self.words += side.pace_words;
            self.ms += side.pace_ms;
        }
    }
    fn points(&self) -> Vec<PacePoint> {
        self.by_week.iter().map(|(week, (words, ms))| PacePoint { week_start: week.to_string(), wpm: wpm(*words, *ms), words: *words }).collect()
    }
    fn overall(&self) -> Option<u32> {
        (self.ms > 0).then(|| wpm(self.words, self.ms))
    }
}

#[derive(Default)]
struct TurnAcc {
    count: u32,
    ms: u64,
}

impl TurnAcc {
    fn avg_seconds(&self) -> Option<f64> {
        (self.count > 0).then(|| ((self.ms as f64 / self.count as f64) / 100.0).round() / 10.0)
    }
}

fn length_stats(in_period: &[&MeetingRow]) -> LengthStats {
    // A meeting with no length on record says nothing about how long meetings last.
    let mut known: Vec<(i64, &MeetingRow)> = in_period.iter().filter(|m| m.seconds > 0).map(|m| (m.seconds, *m)).collect();
    if known.is_empty() {
        return LengthStats::default();
    }
    let mut buckets = LengthBuckets::default();
    for (s, _) in &known {
        match *s {
            s if s < 15 * 60 => buckets.under_15 += 1,
            s if s < 30 * 60 => buckets.from_15_to_30 += 1,
            s if s <= 60 * 60 => buckets.from_30_to_60 += 1,
            _ => buckets.over_60 += 1,
        }
    }
    let total: i64 = known.iter().map(|(s, _)| *s).sum();
    let n = known.len() as i64;
    // the longest, and the earliest of equals (the meetings arrive in start order)
    let mut longest: Option<(i64, &str)> = None;
    for (s, m) in &known {
        if longest.map_or(true, |l| *s > l.0) {
            longest = Some((*s, m.id.as_str()));
        }
    }
    known.sort_by_key(|(s, _)| *s);
    let mid = known.len() / 2;
    let median = if known.len() % 2 == 1 { known[mid].0 } else { (known[mid - 1].0 + known[mid].0) / 2 };
    LengthStats {
        avg_seconds: Some((total as f64 / n as f64).round() as i64),
        median_seconds: Some(median),
        longest_seconds: longest.map(|l| l.0),
        longest_meeting_id: longest.map(|l| l.1.to_string()),
        buckets,
    }
}

/// Everything the Stats view shows. `tz` is the person's time zone, `today` their local date.
pub fn compute(conn: &Connection, scope: &Scope, period: Period, tz: impl LocalZone, today: NaiveDate) -> Result<MeetingStats, UserError> {
    let q = UserError::db_read;
    let mut meetings = load_meetings(conn, scope, &tz).map_err(q)?;
    // One order for every tie ("the longest", "the first"): by start, then id.
    meetings.sort_by(|a, b| a.start_ms.cmp(&b.start_ms).then_with(|| a.id.cmp(&b.id)));
    let period_start = period.start(today);
    let this_monday = monday_of(today);
    let heatmap_from = this_monday - Duration::weeks(HEATMAP_WEEKS - 1);
    let first_week = this_monday - Duration::weeks(SPARKLINE_WEEKS as i64 - 1);

    let mut weeks: Vec<WeekTotal> = (0..SPARKLINE_WEEKS)
        .map(|i| WeekTotal { week_start: (first_week + Duration::weeks(i as i64)).to_string(), seconds: 0, meetings: 0 })
        .collect();
    let mut talk_weeks: Vec<TalkWeek> =
        weeks.iter().map(|w| TalkWeek { week_start: w.week_start.clone(), you_words: 0, them_words: 0 }).collect();
    let mut days: HashMap<NaiveDate, (i64, u32)> = HashMap::new();
    // The meetings of the period, and those of the last 12 weeks (their lines are read once, for both).
    let mut in_period: Vec<&MeetingRow> = Vec::new();
    let mut to_read: Vec<(&MeetingRow, bool, Option<usize>)> = Vec::new();
    let mut recordings = RecordingStorage::default();
    let mut kinds = KindCounts::default();
    let mut when: BTreeMap<(u8, u8), (u32, i64)> = BTreeMap::new();

    for m in &meetings {
        if m.has_recording {
            recordings.count += 1;
            recordings.bytes += m.recording_bytes;
        }
        if m.date > today {
            continue;
        }
        if m.date >= heatmap_from {
            let e = days.entry(m.date).or_insert((0, 0));
            e.0 += m.seconds;
            e.1 += 1;
        }
        let mut week_idx = None;
        if m.date >= first_week {
            let idx = ((monday_of(m.date) - first_week).num_days() / 7) as usize;
            if let Some(w) = weeks.get_mut(idx) {
                w.seconds += m.seconds;
                w.meetings += 1;
                week_idx = Some(idx);
            }
        }
        let counted = m.date >= period_start;
        if counted {
            in_period.push(m);
            match m.kind {
                Kind::Imported => kinds.imported += 1,
                Kind::InPerson => kinds.in_person += 1,
                Kind::Online => kinds.online += 1,
            }
            let e = when.entry((m.weekday, m.hour)).or_insert((0, 0));
            e.0 += 1;
            e.1 += m.seconds;
        }
        // The room's one microphone is neither You nor Them: no figure about the sides reads it.
        if (counted || week_idx.is_some()) && m.kind != Kind::InPerson {
            to_read.push((m, counted, week_idx));
        }
    }

    let items = action_items(conn).map_err(q)?;
    let mut follow = FollowThrough::default();
    for m in &in_period {
        if let Some((done, open)) = items.get(&m.id) {
            follow.done += done;
            follow.open += open;
        }
    }

    // The lines of those meetings, and only those: as the readers see them (edits, hidden lines,
    // the active version, an edited speaker).
    let sql = format!(
        "SELECT {speaker}, {text}, ts.timestamp_ms FROM transcript_segments ts
         WHERE ts.meeting_id = ?1 AND ts.is_final = 1 AND {visible} AND TRIM({text}) != ''",
        speaker = if transcript_versions::present(conn) { "COALESCE(ts.edited_speaker, ts.speaker)" } else { "ts.speaker" },
        text = text_sql_for(conn, "ts"),
        visible = visible_sql_for(conn, "ts"),
    );
    let mut stmt = conn.prepare(&sql).map_err(q)?;
    let mut talk = TalkBalance::default();
    let (mut you_pace, mut them_pace) = (PaceAcc::default(), PaceAcc::default());
    let (mut you_turns, mut them_turns) = (TurnAcc::default(), TurnAcc::default());
    let mut longest_you: Option<(u64, String)> = None;
    for (m, counted, week_idx) in to_read {
        let t = talk_of_meeting(&mut stmt, m).map_err(q)?;
        if let Some(w) = week_idx.and_then(|i| talk_weeks.get_mut(i)) {
            w.you_words += t.you.words;
            w.them_words += t.them.words;
        }
        if !counted {
            continue;
        }
        talk.you_words += t.you.words;
        talk.them_words += t.them.words;
        talk.other_words += t.other_words;
        let week = monday_of(m.date);
        you_pace.add(week, &t.you);
        them_pace.add(week, &t.them);
        for turn in t.turns.iter().filter(|turn| turn.measured) {
            match turn.side {
                Side::You => {
                    you_turns.count += 1;
                    you_turns.ms += turn.ms;
                    if longest_you.as_ref().map_or(true, |l| turn.ms > l.0) {
                        longest_you = Some((turn.ms, m.id.clone()));
                    }
                }
                Side::Them => {
                    them_turns.count += 1;
                    them_turns.ms += turn.ms;
                }
                Side::Other => {}
            }
        }
    }

    let mut day_list: Vec<DayTotal> = days.into_iter().map(|(d, (seconds, meetings))| DayTotal { date: d.to_string(), seconds, meetings }).collect();
    day_list.sort_by(|a, b| a.date.cmp(&b.date));

    Ok(MeetingStats {
        scope: scope.label(),
        period: period.as_str().into(),
        period_start: period_start.to_string(),
        today: today.to_string(),
        meetings: in_period.len() as u32,
        seconds: in_period.iter().map(|m| m.seconds).sum(),
        weeks,
        heatmap_from: heatmap_from.to_string(),
        days: day_list,
        talk,
        pace: you_pace.points(),
        pace_wpm: you_pace.overall(),
        follow,
        recordings,
        them_pace: them_pace.points(),
        them_pace_wpm: them_pace.overall(),
        talk_weeks,
        turns: TurnStats {
            you_turns: you_turns.count,
            them_turns: them_turns.count,
            you_avg_seconds: you_turns.avg_seconds(),
            them_avg_seconds: them_turns.avg_seconds(),
            longest_you: longest_you.map(|(ms, meeting_id)| LongestStretch { meeting_id, seconds: ((ms as f64) / 1000.0).round() as i64 }),
        },
        when: when.into_iter().map(|((weekday, hour), (meetings, seconds))| WhenCell { weekday, hour, meetings, seconds }).collect(),
        length: length_stats(&in_period),
        kinds,
    })
}

/// The home's card: this month's meetings, hours and open action items, and the 12 weeks for the
/// sparkline. No line is read.
pub fn compute_line(conn: &Connection, scope: &Scope, tz: impl LocalZone, today: NaiveDate) -> Result<StatsLine, UserError> {
    let q = UserError::db_read;
    let meetings = load_meetings(conn, scope, &tz).map_err(q)?;
    let start = Period::Month.start(today);
    let first_week = monday_of(today) - Duration::weeks(SPARKLINE_WEEKS as i64 - 1);
    let items = action_items(conn).map_err(q)?;
    let mut weeks: Vec<WeekTotal> = (0..SPARKLINE_WEEKS)
        .map(|i| WeekTotal { week_start: (first_week + Duration::weeks(i as i64)).to_string(), seconds: 0, meetings: 0 })
        .collect();
    let mut line = StatsLine { meetings: 0, seconds: 0, open_items: 0, any: !meetings.is_empty(), weeks: Vec::new() };
    for m in meetings.iter().filter(|m| m.date <= today) {
        if m.date >= first_week {
            let idx = ((monday_of(m.date) - first_week).num_days() / 7) as usize;
            if let Some(w) = weeks.get_mut(idx) {
                w.seconds += m.seconds;
                w.meetings += 1;
            }
        }
        if m.date >= start {
            line.meetings += 1;
            line.seconds += m.seconds;
            line.open_items += items.get(&m.id).map(|i| i.1).unwrap_or(0);
        }
    }
    line.weeks = weeks;
    Ok(line)
}

#[cfg(test)]
mod tests;
