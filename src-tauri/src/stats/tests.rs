use super::*;
use crate::workspace::test_support::{memory_db, new_ws};
use chrono::FixedOffset;

fn utc() -> FixedOffset {
    FixedOffset::east_opt(0).unwrap()
}

/// A Wednesday: its week begins Monday 2026-11-30.
fn today() -> NaiveDate {
    NaiveDate::from_ymd_opt(2026, 12, 2).unwrap()
}

fn meeting(c: &Connection, id: &str, ws: &str, start: &str, secs: Option<i64>) {
    c.execute(
        "INSERT INTO meetings (id, title, start_time, duration_seconds, workspace_id) VALUES (?1, 't', ?2, ?3, ?4)",
        params![id, start, secs, ws],
    )
    .unwrap();
}

fn line(c: &Connection, meeting_id: &str, n: &str, speaker: &str, words: usize, ts: i64) {
    let text = (0..words).map(|i| format!("w{i}")).collect::<Vec<_>>().join(" ");
    c.execute(
        "INSERT INTO transcript_segments (id, meeting_id, text, speaker, timestamp_ms, is_final, created_at) VALUES (?1, ?2, ?3, ?4, ?5, 1, 't')",
        params![format!("{meeting_id}-{n}"), meeting_id, text, speaker, ts],
    )
    .unwrap();
}

fn action(c: &Connection, meeting_id: &str, n: &str, done: bool) {
    c.execute(
        "INSERT INTO meeting_action_items (id, meeting_id, text, timestamp_ms, completed) VALUES (?1, ?2, 'x', 0, ?3)",
        params![format!("{meeting_id}-{n}"), meeting_id, done as i32],
    )
    .unwrap();
}

fn stats(c: &Connection, scope: &str, period: Period) -> MeetingStats {
    compute(c, &Scope::parse(scope), period, utc(), today()).unwrap()
}

/// The fixture most tests read: four meetings in different periods, two workspaces.
fn fixture() -> (Connection, String) {
    let c = memory_db();
    let w = new_ws(&c, "Work", false, false);
    // this month, general: 1 h, you 70 words (two lines of 40 and 30), them 30
    meeting(&c, "m1", "general", "2026-12-01T10:00:00Z", Some(3600));
    line(&c, "m1", "a", "User", 40, 0);
    line(&c, "m1", "b", "Them", 10, 20_000);
    line(&c, "m1", "c", "User", 30, 40_000);
    line(&c, "m1", "d", "Them", 20, 60_000);
    action(&c, "m1", "1", true);
    action(&c, "m1", "2", true);
    action(&c, "m1", "3", false);
    // earlier this quarter, general, with a split recording
    meeting(&c, "m2", "general", "2026-11-05T09:00:00Z", Some(1800));
    c.execute("UPDATE meetings SET recording_path = 'm2.ogg', recording_size = 5000, recording_layout = 'split' WHERE id = 'm2'", []).unwrap();
    action(&c, "m2", "1", false);
    // earlier this year: no duration, an end time, a recording whose size was never kept
    meeting(&c, "m3", "general", "2026-08-10T09:00:00Z", None);
    c.execute("UPDATE meetings SET end_time = '2026-08-10T09:45:00Z', recording_path = 'm3.ogg' WHERE id = 'm3'", []).unwrap();
    action(&c, "m3", "1", true);
    // this month, in the other workspace
    meeting(&c, "m4", &w, "2026-12-01T15:00:00Z", Some(600));
    // not counted: tomorrow, and a start nobody can read
    meeting(&c, "m5", "general", "2026-12-03T09:00:00Z", Some(999));
    meeting(&c, "m6", "general", "garbage", Some(999));
    (c, w)
}

#[test]
fn an_empty_database_gives_zeros_and_a_full_grid() {
    let c = memory_db();
    for scope in ["all", "general"] {
        let s = stats(&c, scope, Period::Month);
        assert_eq!((s.meetings, s.seconds), (0, 0));
        assert_eq!(s.weeks.len(), SPARKLINE_WEEKS);
        assert_eq!(s.weeks.last().unwrap().week_start, "2026-11-30");
        assert!(s.weeks.iter().all(|w| w.seconds == 0 && w.meetings == 0));
        assert!(s.days.is_empty() && s.pace.is_empty() && s.pace_wpm.is_none());
        assert_eq!(s.talk, TalkBalance::default());
        assert_eq!(s.follow, FollowThrough::default());
        assert_eq!(s.recordings, RecordingStorage::default());
    }
    let line = compute_line(&c, &Scope::parse("all"), utc(), today()).unwrap();
    assert_eq!((line.meetings, line.seconds, line.open_items, line.any), (0, 0, 0, false));
}

#[test]
fn hours_and_meetings_follow_the_period_and_the_scope() {
    let (c, w) = fixture();
    let month = stats(&c, "all", Period::Month);
    assert_eq!((month.meetings, month.seconds), (2, 4200));
    assert_eq!(month.period_start, "2026-12-01");
    let quarter = stats(&c, "all", Period::Quarter);
    assert_eq!((quarter.meetings, quarter.seconds), (3, 6000));
    assert_eq!(quarter.period_start, "2026-10-01");
    let year = stats(&c, "all", Period::Year);
    assert_eq!((year.meetings, year.seconds), (4, 6000 + 2700), "an end time stands in for a missing duration");
    assert_eq!(year.period_start, "2026-01-01");
    // this workspace
    let work = stats(&c, &w, Period::Year);
    assert_eq!((work.meetings, work.seconds), (1, 600));
    assert_eq!(work.scope, w);
    let general = stats(&c, "general", Period::Month);
    assert_eq!((general.meetings, general.seconds), (1, 3600));
}

#[test]
fn the_weeks_and_the_heatmap_do_not_depend_on_the_period() {
    let (c, _) = fixture();
    for p in [Period::Month, Period::Quarter, Period::Year] {
        let s = stats(&c, "all", p);
        assert_eq!(s.weeks.first().unwrap().week_start, "2026-09-14");
        let last = s.weeks.last().unwrap();
        assert_eq!((last.week_start.as_str(), last.seconds, last.meetings), ("2026-11-30", 4200, 2));
        let nov = s.weeks.iter().find(|w| w.week_start == "2026-11-02").unwrap();
        assert_eq!((nov.seconds, nov.meetings), (1800, 1));
        assert_eq!(s.weeks.iter().map(|w| w.meetings).sum::<u32>(), 3, "August is older than 12 weeks");
        assert_eq!(s.heatmap_from, "2025-12-01");
        let dates: Vec<&str> = s.days.iter().map(|d| d.date.as_str()).collect();
        assert_eq!(dates, ["2026-08-10", "2026-11-05", "2026-12-01"], "sorted, only days with meetings");
        assert_eq!(s.days[2].seconds, 4200);
        assert_eq!(s.days[2].meetings, 2);
    }
}

#[test]
fn talk_balance_and_pace_come_from_the_lines_of_the_period() {
    let (c, _) = fixture();
    let month = stats(&c, "all", Period::Month);
    assert_eq!((month.talk.you_words, month.talk.them_words, month.talk.other_words), (70, 30, 0));
    // your two lines last 20 s each (the next line comes 20 s later): 70 words in 40 s
    assert_eq!(month.pace_wpm, Some(105));
    assert_eq!(month.pace.len(), 1);
    assert_eq!((month.pace[0].week_start.as_str(), month.pace[0].wpm, month.pace[0].words), ("2026-11-30", 105, 70));
    // a broader period holds the same lines (the other meetings have none)
    assert_eq!(stats(&c, "all", Period::Year).talk, month.talk);
    // the other workspace has no lines
    let (c2, w) = fixture();
    let s = stats(&c2, &w, Period::Month);
    assert_eq!(s.talk, TalkBalance::default());
    assert!(s.pace_wpm.is_none());
}

#[test]
fn lines_stamped_with_the_clock_or_with_time_since_the_start_read_the_same() {
    let c = memory_db();
    let start = 1_796_119_200_000i64; // 2026-12-01T10:00:00Z
    meeting(&c, "m1", "general", "2026-12-01T10:00:00Z", Some(3600));
    // You stamp the clock, Them stamp time since the start: one meeting, same shape as the fixture
    line(&c, "m1", "a", "User", 40, start);
    line(&c, "m1", "b", "Them", 10, 20_000);
    line(&c, "m1", "c", "User", 30, start + 40_000);
    line(&c, "m1", "d", "Them", 20, 60_000);
    let s = stats(&c, "all", Period::Month);
    assert_eq!(s.pace_wpm, Some(105));
    assert_eq!((s.talk.you_words, s.talk.them_words), (70, 30));
}

#[test]
fn a_meeting_with_too_little_of_you_says_nothing_about_your_pace() {
    let c = memory_db();
    meeting(&c, "m1", "general", "2026-12-01T10:00:00Z", Some(600));
    line(&c, "m1", "a", "User", 10, 0);
    line(&c, "m1", "b", "Them", 50, 5_000);
    let s = stats(&c, "all", Period::Month);
    assert_eq!(s.talk.you_words, 10);
    assert!(s.pace.is_empty() && s.pace_wpm.is_none());
    // the last line has nothing after it to measure against: it adds words to the balance, not to the pace
    meeting(&c, "m2", "general", "2026-12-01T11:00:00Z", Some(600));
    line(&c, "m2", "a", "Them", 5, 0);
    line(&c, "m2", "b", "User", 200, 5_000);
    assert!(stats(&c, "all", Period::Month).pace.is_empty());
}

#[test]
fn speakers_other_than_you_and_them_are_counted_apart() {
    let c = memory_db();
    meeting(&c, "m1", "general", "2026-12-01T10:00:00Z", Some(600));
    line(&c, "m1", "a", "Interviewer", 12, 0);
    line(&c, "m1", "b", "Unknown", 7, 1000);
    line(&c, "m1", "c", "Them", 3, 2000);
    let t = stats(&c, "all", Period::Month).talk;
    assert_eq!((t.you_words, t.them_words, t.other_words), (0, 15, 7));
    // partial lines and blank lines are not counted
    c.execute("INSERT INTO transcript_segments (id, meeting_id, text, speaker, timestamp_ms, is_final, created_at) VALUES ('p', 'm1', 'one two three', 'User', 3000, 0, 't')", []).unwrap();
    c.execute("INSERT INTO transcript_segments (id, meeting_id, text, speaker, timestamp_ms, is_final, created_at) VALUES ('q', 'm1', '   ', 'User', 4000, 1, 't')", []).unwrap();
    assert_eq!(stats(&c, "all", Period::Month).talk, t);
}

#[test]
fn follow_through_counts_the_action_items_of_the_period() {
    let (c, _) = fixture();
    assert_eq!(stats(&c, "all", Period::Month).follow, FollowThrough { done: 2, open: 1 });
    assert_eq!(stats(&c, "all", Period::Quarter).follow, FollowThrough { done: 2, open: 2 });
    assert_eq!(stats(&c, "all", Period::Year).follow, FollowThrough { done: 3, open: 2 });
    // a null completed counts as open
    c.execute("INSERT INTO meeting_action_items (id, meeting_id, text, timestamp_ms, completed) VALUES ('n', 'm1', 'x', 0, NULL)", []).unwrap();
    assert_eq!(stats(&c, "all", Period::Month).follow, FollowThrough { done: 2, open: 2 });
}

#[test]
fn recordings_are_counted_whole_split_or_not_and_missing_ones_add_no_bytes() {
    let (c, w) = fixture();
    // the split recording of m2 and the one of m3 with no kept size; none of the others
    let all = stats(&c, "all", Period::Month).recordings;
    assert_eq!((all.count, all.bytes), (2, 5000), "storage is not limited to the period");
    // a recording the retention settings removed has no path and no size
    c.execute("UPDATE meetings SET recording_path = NULL, recording_size = NULL WHERE id = 'm2'", []).unwrap();
    let after = stats(&c, "all", Period::Month).recordings;
    assert_eq!((after.count, after.bytes), (1, 0));
    // scope narrows it
    assert_eq!(stats(&c, &w, Period::Month).recordings, RecordingStorage::default());
    // a negative or absent size never subtracts
    c.execute("UPDATE meetings SET recording_size = -5 WHERE id = 'm3'", []).unwrap();
    assert_eq!(stats(&c, "all", Period::Month).recordings.bytes, 0);
}

#[test]
fn the_home_line_is_this_month_and_counts_open_items_only() {
    let (c, w) = fixture();
    let all = compute_line(&c, &Scope::parse("all"), utc(), today()).unwrap();
    assert_eq!((all.meetings, all.seconds, all.open_items, all.any), (2, 4200, 1, true));
    let ws = compute_line(&c, &Scope::parse(&w), utc(), today()).unwrap();
    assert_eq!((ws.meetings, ws.seconds, ws.open_items), (1, 600, 0));
    // a workspace with meetings, none this month: the line knows there is history
    c.execute("UPDATE meetings SET start_time = '2026-06-01T10:00:00Z' WHERE id = 'm4'", []).unwrap();
    let quiet = compute_line(&c, &Scope::parse(&w), utc(), today()).unwrap();
    assert_eq!((quiet.meetings, quiet.any), (0, true));
}

#[test]
fn days_are_the_persons_own() {
    let c = memory_db();
    // 23:30 UTC on Nov 30 is already December 1 at +02:00: this month, and the Tuesday of its week
    meeting(&c, "m1", "general", "2026-11-30T23:30:00Z", Some(600));
    let east = FixedOffset::east_opt(2 * 3600).unwrap();
    let s = compute(&c, &Scope::parse("all"), Period::Month, east, today()).unwrap();
    assert_eq!(s.meetings, 1);
    assert_eq!(s.days[0].date, "2026-12-01");
    assert_eq!(compute(&c, &Scope::parse("all"), Period::Month, utc(), today()).unwrap().meetings, 0);
}

/// New York with its daylight saving rule (US, since 2007): UTC-4 from the second Sunday of March
/// at 07:00 UTC until the first Sunday of November at 06:00 UTC, else UTC-5.
struct NewYork;

impl LocalZone for NewYork {
    fn offset_at(&self, at: DateTime<Utc>) -> FixedOffset {
        let year = at.year();
        let sunday = |month: u32, nth: u32| {
            let first = NaiveDate::from_ymd_opt(year, month, 1).unwrap();
            let to_sunday = (7 - first.weekday().num_days_from_sunday()) % 7;
            first + Duration::days(to_sunday as i64 + 7 * (nth as i64 - 1))
        };
        let begins = sunday(3, 2).and_hms_opt(7, 0, 0).unwrap().and_utc();
        let ends = sunday(11, 1).and_hms_opt(6, 0, 0).unwrap().and_utc();
        let hours = if at >= begins && at < ends { -4 } else { -5 };
        FixedOffset::east_opt(hours * 3600).unwrap()
    }
}

#[test]
fn a_meeting_keeps_the_day_it_had_when_daylight_saving_has_since_ended() {
    let c = memory_db();
    // 00:30 EDT on October 1 is 04:30 UTC. The zone is on standard time now (December, UTC-5), but the
    // meeting was held at UTC-4: it belongs to October 1 (this quarter), not to September 30.
    meeting(&c, "m1", "general", "2026-10-01T04:30:00Z", Some(600));
    // 23:30 EST on November 30 is 04:30 UTC on December 1: this month, on the day it was held.
    meeting(&c, "m2", "general", "2026-12-01T04:30:00Z", Some(600));
    let quarter = compute(&c, &Scope::parse("all"), Period::Quarter, NewYork, today()).unwrap();
    assert_eq!(quarter.meetings, 2);
    assert_eq!(quarter.days.iter().map(|d| d.date.as_str()).collect::<Vec<_>>(), vec!["2026-10-01", "2026-11-30"]);
    // one offset for the whole year (today's) would put the first on September 30, outside the quarter
    let fixed = FixedOffset::east_opt(-5 * 3600).unwrap();
    assert_eq!(compute(&c, &Scope::parse("all"), Period::Quarter, fixed, today()).unwrap().meetings, 1);
    let line = compute_line(&c, &Scope::parse("all"), NewYork, today()).unwrap();
    assert_eq!(line.meetings, 0, "neither is in December in New York");
}

#[test]
fn words_are_counted_as_the_meeting_view_counts_them() {
    assert_eq!(count_words(""), 0);
    assert_eq!(count_words("Hello, world - it's 3"), 4, "a dash alone is not a word");
    assert_eq!(count_words("你好世界"), 4, "every Chinese character is a word");
    assert_eq!(count_words("こんにちは"), 5);
    assert_eq!(count_words("Hello世界"), 3);
    assert_eq!(count_words("서울 에서 만나요"), 3, "Korean is counted by spaces");
    assert_eq!(count_words("  many   spaces\there\n"), 3);
    assert_eq!(count_words("a - b ... c1"), 3, "the ASCII path agrees with the general one");
    assert_eq!(count_words("a - b ... c1 \u{e9}"), 4);
}

#[test]
fn unknown_periods_are_refused() {
    assert!(Period::parse("decade").is_err());
    assert_eq!(Period::parse("quarter").unwrap(), Period::Quarter);
    assert_eq!(Period::Quarter.start(NaiveDate::from_ymd_opt(2026, 5, 20).unwrap()).to_string(), "2026-04-01");
}

/// 1000 meetings of 150 lines in the last year: one aggregation is quick enough to run when the
/// Stats view opens, during a meeting included (it reads on its own connection).
#[test]
fn a_thousand_meetings_are_read_quickly() {
    let c = memory_db();
    let tx = c.unchecked_transaction().unwrap();
    {
        let mut m = tx.prepare("INSERT INTO meetings (id, title, start_time, duration_seconds, workspace_id, recording_path, recording_size) VALUES (?1, 't', ?2, 2400, 'general', 'x.ogg', 1000000)").unwrap();
        let mut l = tx.prepare("INSERT INTO transcript_segments (id, meeting_id, text, speaker, timestamp_ms, is_final, created_at) VALUES (?1, ?2, ?3, ?4, ?5, 1, 't')").unwrap();
        let mut a = tx.prepare("INSERT INTO meeting_action_items (id, meeting_id, text, timestamp_ms, completed) VALUES (?1, ?2, 'x', 0, ?3)").unwrap();
        for i in 0..1000 {
            let id = format!("m{i}");
            let day = today() - Duration::days((i % 330) as i64);
            m.execute(params![id, format!("{day}T09:00:00Z")]).unwrap();
            for j in 0..150 {
                let speaker = if j % 3 == 0 { "User" } else { "Them" };
                l.execute(params![format!("{id}-{j}"), id, "so we will look at the numbers again before the next review", speaker, j as i64 * 9000]).unwrap();
            }
            for k in 0..3 {
                a.execute(params![format!("{id}-a{k}"), id, k % 2]).unwrap();
            }
        }
    }
    tx.commit().unwrap();
    // the budget is for an optimised build; unoptimised test builds get room, and the check still catches a loop gone quadratic
    let budget = if cfg!(debug_assertions) { std::time::Duration::from_millis(1500) } else { std::time::Duration::from_millis(100) };
    let started = std::time::Instant::now();
    let s = compute(&c, &Scope::parse("all"), Period::Year, utc(), today()).unwrap();
    let took = started.elapsed();
    println!("stats for 1000 meetings x 150 lines: {took:?}");
    assert!(took < budget, "took {took:?}, budget {budget:?}");
    assert_eq!(s.meetings, 1000);
    assert!(s.talk.you_words > 0 && s.talk.them_words > 0 && s.pace_wpm.is_some());
    // the 3.4.0 figures come out of the same pass
    assert!(s.them_pace_wpm.is_some() && s.turns.you_turns > 0 && s.turns.longest_you.is_some() && !s.when.is_empty());
    assert!(s.length.avg_seconds.is_some() && s.kinds.online == 1000 && s.talk_weeks.iter().any(|w| w.you_words > 0));
    // the real zone, looked up for each meeting, is no slower in any way that matters
    let started = std::time::Instant::now();
    compute(&c, &Scope::parse("all"), Period::Year, SystemZone, today()).unwrap();
    let took = started.elapsed();
    println!("stats for 1000 meetings in the system zone: {took:?}");
    assert!(took < budget, "took {took:?} in the system zone, budget {budget:?}");
    let started = std::time::Instant::now();
    compute_line(&c, &Scope::parse("all"), utc(), today()).unwrap();
    assert!(started.elapsed() < std::time::Duration::from_millis(50), "the home line reads no lines");
}

// ---- 3.4.0 shape: new fields with defaults, and the contract with the webview

/// What the 3.3.0 backend answered: none of the 3.4.0 fields.
const STATS_3_3_0: &str = r#"{
  "scope":"all","period":"month","period_start":"2026-12-01","today":"2026-12-02","meetings":1,"seconds":3600,
  "weeks":[{"week_start":"2026-11-30","seconds":3600,"meetings":1}],"heatmap_from":"2025-12-01",
  "days":[{"date":"2026-12-01","seconds":3600,"meetings":1}],
  "talk":{"you_words":70,"them_words":30,"other_words":0},
  "pace":[{"week_start":"2026-11-30","wpm":120,"words":70}],"pace_wpm":120,
  "follow":{"done":2,"open":1},"recordings":{"count":0,"bytes":0}
}"#;

#[test]
fn a_report_from_3_3_0_loads_with_the_new_fields_empty() {
    let report: MeetingStats = serde_json::from_str(STATS_3_3_0).expect("a 3.3.0 report still loads");
    assert_eq!(report.meetings, 1);
    assert_eq!(report.pace_wpm, Some(120), "what was there is kept");
    assert!(report.them_pace.is_empty() && report.them_pace_wpm.is_none() && report.talk_weeks.is_empty() && report.when.is_empty());
    assert_eq!(report.turns, TurnStats::default());
    assert_eq!(report.length, LengthStats::default());
    assert_eq!(report.kinds, KindCounts::default());
    assert!(report.turns.longest_you.is_none() && report.length.longest_meeting_id.is_none());
}

#[test]
fn compute_sends_every_new_key_so_the_webview_never_reads_a_missing_one() {
    let (c, _) = fixture();
    let report = stats(&c, "all", Period::Month);
    let json = serde_json::to_value(&report).unwrap();
    for key in ["them_pace", "them_pace_wpm", "talk_weeks", "turns", "when", "length", "kinds"] {
        assert!(json.get(key).is_some(), "`{key}` is missing from the report");
    }
    for key in ["you_turns", "them_turns", "you_avg_seconds", "them_avg_seconds", "longest_you"] {
        assert!(json["turns"].get(key).is_some(), "turns.{key}");
    }
    for key in ["avg_seconds", "median_seconds", "longest_seconds", "longest_meeting_id", "buckets"] {
        assert!(json["length"].get(key).is_some(), "length.{key}");
    }
    for key in ["under_15", "from_15_to_30", "from_30_to_60", "over_60"] {
        assert!(json["length"]["buckets"].get(key).is_some(), "length.buckets.{key}");
    }
    for key in ["online", "in_person", "imported"] {
        assert!(json["kinds"].get(key).is_some(), "kinds.{key}");
    }
    // a report survives its own round trip
    let back: MeetingStats = serde_json::from_value(json).unwrap();
    assert_eq!(back, report);
}

#[test]
fn the_stats_result_fits_the_webview_type() {
    let (c, _) = fixture();
    // a meeting with both sides speaking, so every list of the report has an element to check
    two_sided_meeting(&c, "m7", "2026-12-02T09:00:00Z");
    set_kind(&c, "m7", "online", "import");
    crate::assert_contract!("get_meeting_stats_result", stats(&c, "all", Period::Month));
}

// ---- 3.4.0 figures: each one has its test, and so does the empty period

/// Lines of one meeting: (speaker, words, ms since the start).
fn lines(c: &Connection, meeting_id: &str, spec: &[(&str, usize, i64)]) {
    for (i, (speaker, words, ts)) in spec.iter().enumerate() {
        line(c, meeting_id, &format!("l{i}"), speaker, *words, *ts);
    }
}

fn set_kind(c: &Connection, id: &str, audio_mode: &str, source: &str) {
    c.execute("UPDATE meetings SET audio_mode = ?2, source = ?3 WHERE id = ?1", params![id, audio_mode, source]).unwrap();
}

/// 105 wpm for you (70 words in 40 s), 135 for them (90 words in 40 s).
fn two_sided_meeting(c: &Connection, id: &str, start: &str) {
    meeting(c, id, "general", start, Some(3600));
    lines(c, id, &[("User", 40, 0), ("Them", 50, 20_000), ("User", 30, 40_000), ("Them", 40, 60_000), ("User", 10, 80_000)]);
}

#[test]
fn them_pace_is_worked_out_like_yours() {
    let c = memory_db();
    two_sided_meeting(&c, "m1", "2026-12-01T10:00:00Z");
    let s = stats(&c, "all", Period::Month);
    assert_eq!(s.pace_wpm, Some(105));
    assert_eq!(s.them_pace_wpm, Some(135), "90 words over 40 s; the last line of the meeting has no next line to measure against");
    assert_eq!(s.them_pace.len(), 1);
    assert_eq!((s.them_pace[0].week_start.as_str(), s.them_pace[0].wpm, s.them_pace[0].words), ("2026-11-30", 135, 90));
    // the other side's lines are Them's whatever they are called: the interviewer counts too
    c.execute("UPDATE transcript_segments SET speaker = 'Interviewer' WHERE speaker = 'Them'", []).unwrap();
    assert_eq!(stats(&c, "all", Period::Month).them_pace_wpm, Some(135));
}

#[test]
fn a_meeting_with_too_little_of_them_says_nothing_about_their_pace() {
    let c = memory_db();
    meeting(&c, "m1", "general", "2026-12-01T10:00:00Z", Some(600));
    lines(&c, "m1", &[("Them", 29, 0), ("User", 60, 20_000), ("Them", 10, 40_000)]);
    let s = stats(&c, "all", Period::Month);
    assert_eq!(s.talk.them_words, 39);
    assert!(s.them_pace.is_empty() && s.them_pace_wpm.is_none(), "29 measured words are under the 30-word minimum (the last 10 have no next line)");
    assert_eq!(s.pace_wpm, Some(180), "you had 60 measured words over 20 s");
    // exactly 30 is enough
    meeting(&c, "m2", "general", "2026-12-01T11:00:00Z", Some(600));
    lines(&c, "m2", &[("Them", 30, 0), ("User", 5, 20_000)]);
    assert_eq!(stats(&c, "all", Period::Month).them_pace_wpm, Some(90));
}

#[test]
fn remote_voices_that_were_told_apart_count_as_them() {
    let c = memory_db();
    meeting(&c, "m1", "general", "2026-12-01T10:00:00Z", Some(600));
    lines(&c, "m1", &[("User", 5, 0), ("Them", 40, 10_000), ("Them", 40, 30_000), ("User", 5, 50_000)]);
    // Deepgram or this PC told two voices apart: still the speaker "Them", with a tag
    c.execute("UPDATE transcript_segments SET speaker_id = 'them', speaker_tag = 'S1' WHERE id = 'm1-l1'", []).unwrap();
    c.execute("UPDATE transcript_segments SET speaker_id = 'them', speaker_tag = 'S2' WHERE id = 'm1-l2'", []).unwrap();
    let s = stats(&c, "all", Period::Month);
    assert_eq!(s.talk.them_words, 80);
    assert_eq!(s.talk.other_words, 0);
    assert_eq!(s.them_pace_wpm, Some(120), "80 words in 20 s + 20 s");
    assert_eq!(s.turns.them_turns, 1, "two voices of the other side in a row are one turn of Them");
}

#[test]
fn edited_and_hidden_lines_count_the_way_they_read() {
    let c = memory_db();
    meeting(&c, "m1", "general", "2026-12-01T10:00:00Z", Some(600));
    lines(&c, "m1", &[("User", 40, 0), ("Them", 40, 20_000), ("Them", 40, 40_000), ("User", 40, 60_000), ("Them", 5, 80_000)]);
    let before = stats(&c, "all", Period::Month);
    assert_eq!((before.talk.you_words, before.talk.them_words), (80, 85));
    // the second line is hidden, the third is cut to three words, the fourth was Them all along
    c.execute("UPDATE transcript_segments SET hidden = 1 WHERE id = 'm1-l1'", []).unwrap();
    c.execute("UPDATE transcript_segments SET edited_text = 'only three words' WHERE id = 'm1-l2'", []).unwrap();
    c.execute("UPDATE transcript_segments SET edited_speaker = 'Them' WHERE id = 'm1-l3'", []).unwrap();
    let after = stats(&c, "all", Period::Month);
    assert_eq!((after.talk.you_words, after.talk.them_words), (40, 3 + 40 + 5));
    // your one line now has the next line 40 s away (the hidden one is gone): it lasts 20 s at most, so 40 words in 20 s
    assert_eq!(after.pace_wpm, Some(120));
    assert_eq!((after.turns.you_turns, after.turns.them_turns), (1, 1), "the cut line and the line moved to Them are one run of Them");
    // a line whose edit empties it is not read at all
    c.execute("UPDATE transcript_segments SET edited_text = '' WHERE id = 'm1-l2'", []).unwrap();
    assert_eq!(stats(&c, "all", Period::Month).talk.them_words, 45);
}

#[test]
fn talk_over_twelve_weeks_does_not_depend_on_the_period() {
    let c = memory_db();
    // this week
    meeting(&c, "m1", "general", "2026-12-01T10:00:00Z", Some(600));
    lines(&c, "m1", &[("User", 30, 0), ("Them", 70, 20_000)]);
    // early November: outside the month, inside the 12 weeks
    meeting(&c, "m2", "general", "2026-11-05T09:00:00Z", Some(600));
    lines(&c, "m2", &[("User", 50, 0), ("Them", 50, 20_000)]);
    // August: outside the 12 weeks
    meeting(&c, "m3", "general", "2026-08-10T09:00:00Z", Some(600));
    lines(&c, "m3", &[("User", 500, 0), ("Them", 500, 20_000)]);
    for p in [Period::Month, Period::Quarter, Period::Year] {
        let s = stats(&c, "all", p);
        assert_eq!(s.talk_weeks.len(), SPARKLINE_WEEKS);
        assert_eq!(s.talk_weeks.iter().map(|w| w.week_start.as_str()).collect::<Vec<_>>(), s.weeks.iter().map(|w| w.week_start.as_str()).collect::<Vec<_>>());
        let last = s.talk_weeks.last().unwrap();
        assert_eq!((last.week_start.as_str(), last.you_words, last.them_words), ("2026-11-30", 30, 70));
        let nov = s.talk_weeks.iter().find(|w| w.week_start == "2026-11-02").unwrap();
        assert_eq!((nov.you_words, nov.them_words), (50, 50));
        assert_eq!(s.talk_weeks.iter().map(|w| w.you_words + w.them_words).sum::<u64>(), 200, "August is older than 12 weeks");
    }
    // the totals still follow the period
    assert_eq!(stats(&c, "all", Period::Month).talk.you_words, 30);
    assert_eq!(stats(&c, "all", Period::Quarter).talk.you_words, 80);
    assert_eq!(stats(&c, "all", Period::Year).talk.you_words, 580);
}

#[test]
fn turns_are_runs_of_one_side_measured_like_pace() {
    let c = memory_db();
    meeting(&c, "m1", "general", "2026-12-01T10:00:00Z", Some(600));
    // you 10 s + 15 s; them 5 s + 20 s (the cap); your last line has nothing after it
    lines(&c, "m1", &[("User", 10, 0), ("User", 10, 10_000), ("Them", 10, 25_000), ("Them", 10, 30_000), ("User", 10, 60_000)]);
    meeting(&c, "m2", "general", "2026-12-01T11:00:00Z", Some(600));
    lines(&c, "m2", &[("User", 10, 0), ("Them", 10, 4_000), ("User", 10, 10_000)]);
    let t = stats(&c, "all", Period::Month).turns;
    assert_eq!((t.you_turns, t.them_turns), (2, 2), "a turn of one unmeasured line is not counted");
    assert_eq!(t.you_avg_seconds, Some(14.5), "25 s and 4 s");
    assert_eq!(t.them_avg_seconds, Some(15.5), "25 s and 6 s");
    let longest = t.longest_you.expect("a longest stretch");
    assert_eq!((longest.meeting_id.as_str(), longest.seconds), ("m1", 25));
    // a longer stretch in another meeting moves the link
    meeting(&c, "m3", "general", "2026-12-02T09:00:00Z", Some(600));
    lines(&c, "m3", &[("User", 10, 0), ("User", 10, 18_000), ("User", 10, 40_000), ("Them", 10, 70_000)]);
    let longest = stats(&c, "all", Period::Month).turns.longest_you.unwrap();
    assert_eq!((longest.meeting_id.as_str(), longest.seconds), ("m3", 58), "18 s + 20 s (capped) + 20 s (capped)");
}

#[test]
fn somebody_else_speaking_ends_a_turn_and_adds_none() {
    let c = memory_db();
    meeting(&c, "m1", "general", "2026-12-01T10:00:00Z", Some(600));
    lines(&c, "m1", &[("User", 10, 0), ("Unknown", 5, 4_000), ("User", 10, 8_000), ("Them", 3, 12_000)]);
    let t = stats(&c, "all", Period::Month).turns;
    assert_eq!((t.you_turns, t.them_turns), (2, 0));
    assert_eq!(t.you_avg_seconds, Some(4.0));
    assert_eq!(t.them_avg_seconds, None);
}

#[test]
fn the_sides_are_not_read_in_a_meeting_held_in_person() {
    let c = memory_db();
    two_sided_meeting(&c, "m1", "2026-12-01T10:00:00Z");
    two_sided_meeting(&c, "m2", "2026-12-01T12:00:00Z");
    set_kind(&c, "m2", "in_person", "live");
    let s = stats(&c, "all", Period::Month);
    assert_eq!(s.meetings, 2, "it is still a meeting, with its hours");
    assert_eq!((s.talk.you_words, s.talk.them_words), (80, 90), "the room has no You and no Them: only the online meeting is read");
    assert_eq!((s.turns.you_turns, s.turns.them_turns), (2, 2));
    assert_eq!(s.talk_weeks.last().unwrap().you_words, 80);
}

#[test]
fn when_you_meet_is_by_weekday_and_start_hour_in_your_own_zone() {
    let c = memory_db();
    meeting(&c, "m1", "general", "2026-12-01T10:15:00Z", Some(3600)); // Tuesday
    meeting(&c, "m2", "general", "2026-12-01T10:45:00Z", Some(1800)); // Tuesday, same hour
    meeting(&c, "m3", "general", "2026-11-30T05:30:00Z", Some(900)); // Monday, early
    meeting(&c, "m4", "general", "2026-11-29T22:10:00Z", Some(600)); // Sunday, late
    meeting(&c, "m5", "general", "2026-12-03T10:00:00Z", Some(600)); // tomorrow: not counted
    let cells = |tz: FixedOffset| -> Vec<(u8, u8, u32, i64)> {
        compute(&c, &Scope::parse("all"), Period::Quarter, tz, today()).unwrap().when.iter().map(|w| (w.weekday, w.hour, w.meetings, w.seconds)).collect()
    };
    assert_eq!(cells(utc()), vec![(0, 5, 1, 900), (1, 10, 2, 5400), (6, 22, 1, 600)], "sorted by weekday, then hour");
    // two hours east: the Sunday night meeting is Monday just after midnight
    let east = FixedOffset::east_opt(2 * 3600).unwrap();
    assert_eq!(cells(east), vec![(0, 0, 1, 600), (0, 7, 1, 900), (1, 12, 2, 5400)]);
    // only the period: the month holds the two Tuesday meetings
    let month = stats(&c, "all", Period::Month).when;
    assert_eq!(month.iter().map(|w| (w.weekday, w.hour, w.meetings)).collect::<Vec<_>>(), vec![(1, 10, 2)]);
}

#[test]
fn meeting_length_is_the_average_the_median_the_longest_and_four_buckets() {
    let c = memory_db();
    // 10 min, exactly 15, just under 30, exactly 30, exactly 60, just over 60; one with no length on record
    for (i, secs) in [600, 900, 1799, 1800, 3600, 3601].into_iter().enumerate() {
        meeting(&c, &format!("m{i}"), "general", &format!("2026-12-01T{:02}:00:00Z", 8 + i), Some(secs));
    }
    meeting(&c, "unknown", "general", "2026-12-01T20:00:00Z", None);
    let l = stats(&c, "all", Period::Month).length;
    assert_eq!(l.avg_seconds, Some(2050), "12300 s over the six meetings with a length");
    assert_eq!(l.median_seconds, Some(1799), "the middle two are 1799 and 1800");
    assert_eq!((l.longest_seconds, l.longest_meeting_id.as_deref()), (Some(3601), Some("m5")));
    assert_eq!((l.buckets.under_15, l.buckets.from_15_to_30, l.buckets.from_30_to_60, l.buckets.over_60), (1, 2, 2, 1));
    // an odd count: the middle one
    c.execute("DELETE FROM meetings WHERE id = 'm0'", []).unwrap();
    assert_eq!(stats(&c, "all", Period::Month).length.median_seconds, Some(1800));
    // equal longest: the earlier meeting
    meeting(&c, "twin", "general", "2026-12-02T08:00:00Z", Some(3601));
    assert_eq!(stats(&c, "all", Period::Month).length.longest_meeting_id.as_deref(), Some("m5"));
    // the period and the scope narrow it
    meeting(&c, "old", "general", "2026-08-10T09:00:00Z", Some(7200));
    assert_eq!(stats(&c, "all", Period::Month).length.longest_seconds, Some(3601));
    assert_eq!(stats(&c, "all", Period::Year).length.longest_seconds, Some(7200));
}

#[test]
fn kinds_are_online_in_person_and_imported() {
    let c = memory_db();
    for id in ["a", "b", "c", "d", "e"] {
        meeting(&c, id, "general", "2026-12-01T10:00:00Z", Some(600));
    }
    set_kind(&c, "b", "in_person", "live");
    set_kind(&c, "c", "online", "import");
    set_kind(&c, "d", "in_person", "import"); // an imported recording is imported, whatever mode it was filed under
    meeting(&c, "old", "general", "2026-08-10T09:00:00Z", Some(600));
    set_kind(&c, "old", "in_person", "live");
    let k = stats(&c, "all", Period::Month).kinds;
    assert_eq!((k.online, k.in_person, k.imported), (2, 1, 2));
    let year = stats(&c, "all", Period::Year).kinds;
    assert_eq!((year.online, year.in_person, year.imported), (2, 2, 2));
}

#[test]
fn a_database_without_the_kind_columns_counts_every_meeting_online() {
    let c = memory_db();
    meeting(&c, "a", "general", "2026-12-01T10:00:00Z", Some(600));
    c.execute_batch("ALTER TABLE meetings DROP COLUMN source; ALTER TABLE meetings DROP COLUMN audio_mode;").unwrap();
    let s = stats(&c, "all", Period::Month);
    assert_eq!((s.kinds.online, s.kinds.in_person, s.kinds.imported), (1, 0, 0));
}

#[test]
fn a_period_with_nothing_in_it_has_empty_figures_and_the_year_still_has_its_weeks() {
    let c = memory_db();
    meeting(&c, "m1", "general", "2026-08-10T09:00:00Z", Some(600));
    lines(&c, "m1", &[("User", 50, 0), ("Them", 50, 20_000)]);
    let s = stats(&c, "all", Period::Month);
    assert_eq!(s.meetings, 0);
    assert!(s.them_pace.is_empty() && s.them_pace_wpm.is_none() && s.pace.is_empty() && s.pace_wpm.is_none());
    assert_eq!(s.turns, TurnStats::default());
    assert!(s.when.is_empty());
    assert_eq!(s.length, LengthStats::default());
    assert_eq!(s.kinds, KindCounts::default());
    assert_eq!(s.talk_weeks.len(), SPARKLINE_WEEKS, "the weeks are always there, with nothing in them");
    assert!(s.talk_weeks.iter().all(|w| w.you_words == 0 && w.them_words == 0));
    // an empty database, any scope
    let empty = memory_db();
    for scope in ["all", "general"] {
        let s = stats(&empty, scope, Period::Year);
        assert_eq!((s.turns.clone(), s.length.clone(), s.kinds.clone()), (TurnStats::default(), LengthStats::default(), KindCounts::default()));
        assert!(s.when.is_empty() && s.them_pace.is_empty());
        assert_eq!(s.talk_weeks.len(), SPARKLINE_WEEKS);
    }
}

#[test]
fn the_home_card_carries_the_twelve_weeks_for_its_sparkline() {
    let (c, _) = fixture();
    let card = compute_line(&c, &Scope::parse("all"), utc(), today()).unwrap();
    assert_eq!(card.weeks.len(), SPARKLINE_WEEKS);
    assert_eq!(card.weeks.first().unwrap().week_start, "2026-09-14");
    let last = card.weeks.last().unwrap();
    assert_eq!((last.week_start.as_str(), last.seconds, last.meetings), ("2026-11-30", 4200, 2));
    assert_eq!(card.weeks.iter().map(|w| w.meetings).sum::<u32>(), 3, "August is older than 12 weeks and tomorrow is not counted");
    let empty = compute_line(&memory_db(), &Scope::parse("all"), utc(), today()).unwrap();
    assert_eq!(empty.weeks.len(), SPARKLINE_WEEKS);
    assert!(!empty.any);
}

#[test]
fn a_line_given_to_another_person_of_the_other_side_is_still_them() {
    let c = memory_db();
    meeting(&c, "m1", "general", "2026-12-01T10:00:00Z", Some(600));
    lines(&c, "m1", &[("User", 40, 0), ("Them", 40, 20_000), ("Them", 40, 40_000), ("User", 40, 60_000)]);
    let before = stats(&c, "all", Period::Month);
    c.execute("UPDATE transcript_segments SET speaker_id = 'them', speaker_tag = 'S9' WHERE id = 'm1-l1'", []).unwrap();
    c.execute("UPDATE transcript_segments SET edited_speaker_key = 'them:S8' WHERE id = 'm1-l1'", []).unwrap();
    let after = stats(&c, "all", Period::Month);
    assert_eq!((after.talk.you_words, after.talk.them_words, after.talk.other_words), (before.talk.you_words, before.talk.them_words, 0));
    assert_eq!(after.turns.them_turns, before.turns.them_turns);
}
