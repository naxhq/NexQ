//! Meeting stats: what the Stats view and the quiet line on the launcher home show.
//!
//! One pass over the saved meetings and, for the meetings of the chosen period only, over their
//! lines as the readers see them (`db::transcript`, so edited or hidden lines count the way they
//! read). Dates are the person's own: the caller passes the zone (each meeting's day is worked out with the
//! offset in force at that meeting's time), tests pass a fixed one.
//! Nothing here is a counter for its own sake: hours, when, who talked, how fast you speak, what
//! got done, and what the recordings take on disk.

use crate::db::transcript::{text_sql, visible_sql};
use crate::live_common::{base_ms, parse_start_ms, rel_ms};
use chrono::{DateTime, Datelike, Duration, FixedOffset, NaiveDate, Offset, Utc};
use rusqlite::{params, Connection};
use serde::Serialize;
use std::collections::HashMap;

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
    pub fn parse(s: &str) -> Result<Period, String> {
        match s {
            "month" => Ok(Period::Month),
            "quarter" => Ok(Period::Quarter),
            "year" => Ok(Period::Year),
            other => Err(format!("Unknown period: {other}")),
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

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct WeekTotal {
    /// The Monday of the week, "YYYY-MM-DD".
    pub week_start: String,
    pub seconds: i64,
    pub meetings: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct DayTotal {
    pub date: String,
    pub seconds: i64,
    pub meetings: u32,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize)]
pub struct TalkBalance {
    /// Words you said (the mic), the other side said, and lines nobody was matched to.
    pub you_words: u64,
    pub them_words: u64,
    pub other_words: u64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct PacePoint {
    pub week_start: String,
    pub wpm: u32,
    /// Your words behind the point.
    pub words: u64,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize)]
pub struct FollowThrough {
    pub done: u32,
    pub open: u32,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize)]
pub struct RecordingStorage {
    pub count: u32,
    pub bytes: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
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
}

/// The quiet line on the home: this calendar month of one scope.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct StatsLine {
    pub meetings: u32,
    pub seconds: i64,
    pub open_items: u32,
    /// The scope has any meeting at all (the line stays out of a new workspace's way).
    pub any: bool,
}

// ---------------------------------------------------------------- reading

struct MeetingRow {
    id: String,
    date: NaiveDate,
    start_ms: i64,
    seconds: i64,
    has_recording: bool,
    recording_bytes: i64,
}

type RawMeeting = (String, String, Option<String>, Option<i64>, Option<String>, Option<i64>);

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
    let sql = format!(
        "SELECT id, start_time, end_time, duration_seconds, recording_path, recording_size FROM meetings{}",
        if filter { " WHERE workspace_id = ?1" } else { "" }
    );
    let mut stmt = conn.prepare(&sql)?;
    let map = |r: &rusqlite::Row| -> rusqlite::Result<RawMeeting> { Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?)) };
    let rows: Vec<RawMeeting> = if filter {
        stmt.query_map(params![scope.0.as_deref().unwrap_or("")], map)?.collect::<Result<_, _>>()?
    } else {
        stmt.query_map([], map)?.collect::<Result<_, _>>()?
    };
    let mut out = Vec::with_capacity(rows.len());
    for (id, start, end, duration, rec_path, rec_size) in rows {
        let Some(start_ms) = parse_start_ms(&start) else { continue };
        let Some(local) = DateTime::from_timestamp_millis(start_ms).map(|d| d.with_timezone(&tz.offset_at(d))) else { continue };
        let seconds = match duration {
            Some(d) if d >= 0 => d,
            _ => end.as_deref().and_then(parse_start_ms).map(|e| ((e - start_ms) / 1000).max(0)).unwrap_or(0),
        };
        out.push(MeetingRow {
            id,
            date: local.date_naive(),
            start_ms,
            seconds,
            has_recording: rec_path.as_deref().is_some_and(|p| !p.is_empty()),
            recording_bytes: rec_size.unwrap_or(0).max(0),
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

#[derive(Default)]
struct MeetingTalk {
    you: u64,
    them: u64,
    other: u64,
    /// Your words and milliseconds of speaking in the lines that have a next line to measure against.
    pace_words: u64,
    pace_ms: u64,
}

/// The lines of one meeting: who said how much, and how fast you spoke.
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
    for (i, (at, side, words)) in timed.iter().enumerate() {
        let w = *words as u64;
        match side {
            Side::You => t.you += w,
            Side::Them => t.them += w,
            Side::Other => t.other += w,
        }
        if *side == Side::You && w > 0 {
            if let Some((next, _, _)) = timed.get(i + 1) {
                let lo = w * MIN_WORD_MS;
                let span = (next - at).clamp(lo, MAX_LINE_MS.max(lo));
                t.pace_words += w;
                t.pace_ms += span;
            }
        }
    }
    Ok(t)
}

// ---------------------------------------------------------------- the numbers

/// Everything the Stats view shows. `tz` is the person's time zone, `today` their local date.
pub fn compute(conn: &Connection, scope: &Scope, period: Period, tz: impl LocalZone, today: NaiveDate) -> Result<MeetingStats, String> {
    let q = |e: rusqlite::Error| e.to_string();
    let meetings = load_meetings(conn, scope, &tz).map_err(q)?;
    let period_start = period.start(today);
    let this_monday = monday_of(today);
    let heatmap_from = this_monday - Duration::weeks(HEATMAP_WEEKS - 1);
    let first_week = this_monday - Duration::weeks(SPARKLINE_WEEKS as i64 - 1);

    let mut weeks: Vec<WeekTotal> = (0..SPARKLINE_WEEKS)
        .map(|i| WeekTotal { week_start: (first_week + Duration::weeks(i as i64)).to_string(), seconds: 0, meetings: 0 })
        .collect();
    let mut days: HashMap<NaiveDate, (i64, u32)> = HashMap::new();
    let mut in_period: Vec<&MeetingRow> = Vec::new();
    let mut recordings = RecordingStorage::default();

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
        if m.date >= first_week {
            let idx = ((monday_of(m.date) - first_week).num_days() / 7) as usize;
            if let Some(w) = weeks.get_mut(idx) {
                w.seconds += m.seconds;
                w.meetings += 1;
            }
        }
        if m.date >= period_start {
            in_period.push(m);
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

    // The lines of the meetings in the period, and only those.
    let sql = format!(
        "SELECT ts.speaker, {text}, ts.timestamp_ms FROM transcript_segments ts
         WHERE ts.meeting_id = ?1 AND ts.is_final = 1 AND {visible} AND TRIM({text}) != ''",
        text = text_sql("ts"),
        visible = visible_sql("ts"),
    );
    let mut stmt = conn.prepare(&sql).map_err(q)?;
    let mut talk = TalkBalance::default();
    let mut by_week: std::collections::BTreeMap<NaiveDate, (u64, u64)> = Default::default();
    let (mut all_words, mut all_ms) = (0u64, 0u64);
    for m in &in_period {
        let t = talk_of_meeting(&mut stmt, m).map_err(q)?;
        talk.you_words += t.you;
        talk.them_words += t.them;
        talk.other_words += t.other;
        if t.pace_words >= MIN_PACE_WORDS && t.pace_ms > 0 {
            let e = by_week.entry(monday_of(m.date)).or_insert((0, 0));
            e.0 += t.pace_words;
            e.1 += t.pace_ms;
            all_words += t.pace_words;
            all_ms += t.pace_ms;
        }
    }
    let wpm = |words: u64, ms: u64| ((words as f64) * 60_000.0 / ms as f64).round() as u32;
    let pace: Vec<PacePoint> = by_week.into_iter().map(|(week, (words, ms))| PacePoint { week_start: week.to_string(), wpm: wpm(words, ms), words }).collect();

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
        pace,
        pace_wpm: (all_ms > 0).then(|| wpm(all_words, all_ms)),
        follow,
        recordings,
    })
}

/// The home's line: this month's meetings, hours and open action items. No line is read.
pub fn compute_line(conn: &Connection, scope: &Scope, tz: impl LocalZone, today: NaiveDate) -> Result<StatsLine, String> {
    let q = |e: rusqlite::Error| e.to_string();
    let meetings = load_meetings(conn, scope, &tz).map_err(q)?;
    let start = Period::Month.start(today);
    let items = action_items(conn).map_err(q)?;
    let mut line = StatsLine { meetings: 0, seconds: 0, open_items: 0, any: !meetings.is_empty() };
    for m in meetings.iter().filter(|m| m.date >= start && m.date <= today) {
        line.meetings += 1;
        line.seconds += m.seconds;
        line.open_items += items.get(&m.id).map(|i| i.1).unwrap_or(0);
    }
    Ok(line)
}

#[cfg(test)]
mod tests;
