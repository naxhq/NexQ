//! Time zones for calendar events.
//!
//! A `TZID` is, in order of trust: an IANA name (Google writes these), a zone
//! the file defines itself in a `VTIMEZONE` block (Outlook does), a Windows zone
//! name (Outlook when it leaves the block out) or something unknown, which
//! reads as the computer's own zone.

use std::collections::HashMap;

use chrono::{DateTime, Datelike, Duration, LocalResult, NaiveDate, NaiveDateTime, NaiveTime, TimeZone, Utc, Weekday};
use chrono_tz::Tz;

/// A zone an event's wall-clock time is read in.
#[derive(Debug, Clone)]
pub enum Zone {
    Utc,
    /// The computer's own zone: floating times, all-day events and unknown names.
    Local,
    Iana(Tz),
    /// A zone described by the file's own `VTIMEZONE` block.
    Custom(VTimeZone),
}

impl Zone {
    /// The UTC instant of a wall-clock time in this zone. A time that happens
    /// twice (clocks going back) is the first one; a time that never happens
    /// (clocks going forward) is read with the offset before the change.
    pub fn to_utc(&self, naive: NaiveDateTime) -> DateTime<Utc> {
        match self {
            Zone::Utc => Utc.from_utc_datetime(&naive),
            Zone::Local => match chrono::Local.from_local_datetime(&naive) {
                LocalResult::Single(t) => t.with_timezone(&Utc),
                LocalResult::Ambiguous(first, _) => first.with_timezone(&Utc),
                LocalResult::None => {
                    // inside a gap: read it an hour earlier, then move it forward again
                    let earlier = naive - Duration::hours(1);
                    match chrono::Local.from_local_datetime(&earlier) {
                        LocalResult::Single(t) | LocalResult::Ambiguous(t, _) => t.with_timezone(&Utc) + Duration::hours(1),
                        LocalResult::None => Utc.from_utc_datetime(&naive),
                    }
                }
            },
            Zone::Iana(tz) => match tz.from_local_datetime(&naive) {
                LocalResult::Single(t) => t.with_timezone(&Utc),
                LocalResult::Ambiguous(first, _) => first.with_timezone(&Utc),
                LocalResult::None => {
                    let earlier = naive - Duration::hours(1);
                    match tz.from_local_datetime(&earlier) {
                        LocalResult::Single(t) | LocalResult::Ambiguous(t, _) => t.with_timezone(&Utc) + Duration::hours(1),
                        LocalResult::None => Utc.from_utc_datetime(&naive),
                    }
                }
            },
            Zone::Custom(z) => z.to_utc(naive),
        }
    }

    /// The wall-clock time in this zone at a UTC instant.
    pub fn from_utc(&self, instant: DateTime<Utc>) -> NaiveDateTime {
        match self {
            Zone::Utc => instant.naive_utc(),
            Zone::Local => instant.with_timezone(&chrono::Local).naive_local(),
            Zone::Iana(tz) => instant.with_timezone(tz).naive_local(),
            Zone::Custom(z) => instant.naive_utc() + Duration::seconds(i64::from(z.offset_at_instant(instant))),
        }
    }
}

/// Zones by name, built from the file's `VTIMEZONE` blocks.
#[derive(Debug, Default)]
pub struct Zones {
    custom: HashMap<String, VTimeZone>,
}

impl Zones {
    pub fn add(&mut self, id: &str, zone: VTimeZone) {
        self.custom.insert(id.trim().to_string(), zone);
    }

    pub fn resolve(&self, tzid: &str) -> Zone {
        let id = tzid.trim().trim_matches('"');
        if id.is_empty() {
            return Zone::Local;
        }
        if id.eq_ignore_ascii_case("utc") || id.eq_ignore_ascii_case("gmt") || id.eq_ignore_ascii_case("z") {
            return Zone::Utc;
        }
        if let Ok(tz) = id.parse::<Tz>() {
            return Zone::Iana(tz);
        }
        if let Some(z) = self.custom.get(id) {
            return Zone::Custom(z.clone());
        }
        if let Some(iana) = windows_zone(id) {
            if let Ok(tz) = iana.parse::<Tz>() {
                return Zone::Iana(tz);
            }
        }
        // "/mozilla.org/20050126_1/Europe/Berlin": the IANA name is the tail
        let parts: Vec<&str> = id.split('/').collect();
        for start in 0..parts.len() {
            if let Ok(tz) = parts[start..].join("/").parse::<Tz>() {
                return Zone::Iana(tz);
            }
        }
        Zone::Local
    }
}

/// One `STANDARD` or `DAYLIGHT` block: from `onset` on, the zone is `to` seconds from UTC.
#[derive(Debug, Clone)]
struct Observance {
    /// First onset, in wall-clock time of the offset before the change.
    onset: NaiveDateTime,
    from: i32,
    to: i32,
    rule: Option<YearlyRule>,
    rdates: Vec<NaiveDateTime>,
}

#[derive(Debug, Clone)]
struct YearlyRule {
    month: u32,
    /// 1..=4 first to fourth, -1 last.
    nth: i32,
    weekday: Weekday,
    until: Option<NaiveDateTime>,
}

/// A zone defined by the file itself.
#[derive(Debug, Clone, Default)]
pub struct VTimeZone {
    observances: Vec<Observance>,
}

impl VTimeZone {
    /// Adds a `STANDARD` or `DAYLIGHT` block. `None` when it cannot be read.
    pub fn add_observance(&mut self, dtstart: &str, from: &str, to: &str, rrule: Option<&str>, rdates: &[String]) -> Option<()> {
        let onset = parse_naive(dtstart)?;
        let obs = Observance {
            onset,
            from: parse_offset(from)?,
            to: parse_offset(to)?,
            rule: rrule.and_then(parse_yearly_rule),
            rdates: rdates.iter().flat_map(|v| v.split(',')).filter_map(parse_naive).collect(),
        };
        self.observances.push(obs);
        Some(())
    }

    pub fn is_empty(&self) -> bool {
        self.observances.is_empty()
    }

    /// The offset in effect at a UTC instant.
    fn offset_at_instant(&self, instant: DateTime<Utc>) -> i32 {
        let year = instant.year();
        let mut best: Option<(DateTime<Utc>, i32)> = None;
        for obs in &self.observances {
            for local in obs.onsets(year - 1, year + 1) {
                // an onset is written in the wall-clock time before the change
                let at = Utc.from_utc_datetime(&(local - Duration::seconds(i64::from(obs.from))));
                if at <= instant && best.is_none_or(|(b, _)| at > b) {
                    best = Some((at, obs.to));
                }
            }
        }
        if let Some((_, offset)) = best {
            return offset;
        }
        // before every onset: the offset the earliest one changed from
        self.observances.iter().min_by_key(|o| o.onset).map(|o| o.from).unwrap_or(0)
    }

    fn to_utc(&self, naive: NaiveDateTime) -> DateTime<Utc> {
        if self.observances.is_empty() {
            return Utc.from_utc_datetime(&naive);
        }
        // the offsets this zone uses; the right one is the one that is in effect at the instant it gives
        let mut offsets: Vec<i32> = self.observances.iter().flat_map(|o| [o.to, o.from]).collect();
        offsets.sort_unstable();
        offsets.dedup();
        let mut found: Vec<DateTime<Utc>> = Vec::new();
        for offset in offsets {
            let at = Utc.from_utc_datetime(&(naive - Duration::seconds(i64::from(offset))));
            if self.offset_at_instant(at) == offset {
                found.push(at);
            }
        }
        if let Some(first) = found.into_iter().min() {
            return first;
        }
        // a time that never happens: the offset from a day earlier
        let probe = Utc.from_utc_datetime(&(naive - Duration::days(1)));
        let offset = self.offset_at_instant(probe);
        Utc.from_utc_datetime(&(naive - Duration::seconds(i64::from(offset))))
    }
}

impl Observance {
    /// Every onset (wall-clock) in the years `first..=last`.
    fn onsets(&self, first: i32, last: i32) -> Vec<NaiveDateTime> {
        let mut out = Vec::new();
        match &self.rule {
            None => out.push(self.onset),
            Some(rule) => {
                for year in first.max(self.onset.year())..=last {
                    let Some(date) = nth_weekday(year, rule.month, rule.nth, rule.weekday) else { continue };
                    let at = date.and_time(self.onset.time());
                    if at < self.onset {
                        continue;
                    }
                    if rule.until.is_some_and(|u| at > u) {
                        continue;
                    }
                    out.push(at);
                }
            }
        }
        out.extend(self.rdates.iter().copied());
        out
    }
}

fn nth_weekday(year: i32, month: u32, nth: i32, weekday: Weekday) -> Option<NaiveDate> {
    if nth > 0 {
        let first = NaiveDate::from_ymd_opt(year, month, 1)?;
        let shift = (7 + weekday.num_days_from_monday() as i64 - first.weekday().num_days_from_monday() as i64) % 7;
        let date = first + Duration::days(shift + 7 * i64::from(nth - 1));
        (date.month() == month).then_some(date)
    } else {
        let next = if month == 12 { NaiveDate::from_ymd_opt(year + 1, 1, 1)? } else { NaiveDate::from_ymd_opt(year, month + 1, 1)? };
        let last = next - Duration::days(1);
        let back = (7 + last.weekday().num_days_from_monday() as i64 - weekday.num_days_from_monday() as i64) % 7;
        Some(last - Duration::days(back + 7 * i64::from(-nth - 1)))
    }
}

fn parse_yearly_rule(rule: &str) -> Option<YearlyRule> {
    let mut month = None;
    let mut byday = None;
    let mut until = None;
    let mut yearly = false;
    for part in rule.split(';') {
        let (key, value) = part.split_once('=')?;
        match key.trim().to_ascii_uppercase().as_str() {
            "FREQ" => yearly = value.trim().eq_ignore_ascii_case("YEARLY"),
            "BYMONTH" => month = value.trim().parse::<u32>().ok(),
            "BYDAY" => byday = Some(value.trim().to_string()),
            "UNTIL" => until = parse_naive(value.trim()),
            _ => {}
        }
    }
    if !yearly {
        return None;
    }
    let byday = byday?;
    let split = byday.len().checked_sub(2)?;
    if !byday.is_char_boundary(split) {
        return None;
    }
    let (n, day) = byday.split_at(split);
    let nth = if n.is_empty() { 1 } else { n.parse::<i32>().ok()? };
    if nth == 0 || !(-5..=5).contains(&nth) {
        return None;
    }
    let weekday = match day.to_ascii_uppercase().as_str() {
        "MO" => Weekday::Mon,
        "TU" => Weekday::Tue,
        "WE" => Weekday::Wed,
        "TH" => Weekday::Thu,
        "FR" => Weekday::Fri,
        "SA" => Weekday::Sat,
        "SU" => Weekday::Sun,
        _ => return None,
    };
    Some(YearlyRule { month: month?, nth, weekday, until })
}

/// `+0100`, `-0500`, `+013000` as seconds.
pub fn parse_offset(value: &str) -> Option<i32> {
    let v = value.trim();
    let (sign, digits) = match v.as_bytes().first()? {
        b'+' => (1, &v[1..]),
        b'-' => (-1, &v[1..]),
        _ => (1, v),
    };
    if !(digits.len() == 4 || digits.len() == 6) || !digits.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    let hours: i32 = digits[0..2].parse().ok()?;
    let minutes: i32 = digits[2..4].parse().ok()?;
    let seconds: i32 = if digits.len() == 6 { digits[4..6].parse().ok()? } else { 0 };
    Some(sign * (hours * 3600 + minutes * 60 + seconds))
}

/// `20261201T093000` or `20261201T093000Z` as a wall-clock time (the `Z` is not applied).
pub fn parse_naive(value: &str) -> Option<NaiveDateTime> {
    let v = value.trim().trim_end_matches(['Z', 'z']);
    if v.len() == 8 {
        return NaiveDate::parse_from_str(v, "%Y%m%d").ok().map(|d| d.and_time(NaiveTime::MIN));
    }
    NaiveDateTime::parse_from_str(v, "%Y%m%dT%H%M%S").ok().or_else(|| NaiveDateTime::parse_from_str(v, "%Y%m%dT%H%M").ok())
}

/// The IANA zone a Windows zone name stands for (the names Outlook writes).
pub fn windows_zone(name: &str) -> Option<&'static str> {
    let wanted = name.trim();
    WINDOWS_ZONES.iter().find(|(w, _)| w.eq_ignore_ascii_case(wanted)).map(|(_, iana)| *iana)
}

const WINDOWS_ZONES: &[(&str, &str)] = &[
    ("Dateline Standard Time", "Etc/GMT+12"),
    ("UTC-11", "Etc/GMT+11"),
    ("Hawaiian Standard Time", "Pacific/Honolulu"),
    ("Alaskan Standard Time", "America/Anchorage"),
    ("Pacific Standard Time", "America/Los_Angeles"),
    ("Pacific Standard Time (Mexico)", "America/Tijuana"),
    ("US Mountain Standard Time", "America/Phoenix"),
    ("Mountain Standard Time", "America/Denver"),
    ("Mountain Standard Time (Mexico)", "America/Chihuahua"),
    ("Central America Standard Time", "America/Guatemala"),
    ("Central Standard Time", "America/Chicago"),
    ("Central Standard Time (Mexico)", "America/Mexico_City"),
    ("Canada Central Standard Time", "America/Regina"),
    ("SA Pacific Standard Time", "America/Bogota"),
    ("Eastern Standard Time", "America/New_York"),
    ("US Eastern Standard Time", "America/Indiana/Indianapolis"),
    ("Venezuela Standard Time", "America/Caracas"),
    ("Atlantic Standard Time", "America/Halifax"),
    ("SA Western Standard Time", "America/La_Paz"),
    ("Central Brazilian Standard Time", "America/Cuiaba"),
    ("Pacific SA Standard Time", "America/Santiago"),
    ("Newfoundland Standard Time", "America/St_Johns"),
    ("E. South America Standard Time", "America/Sao_Paulo"),
    ("Argentina Standard Time", "America/Argentina/Buenos_Aires"),
    ("SA Eastern Standard Time", "America/Cayenne"),
    ("Greenland Standard Time", "America/Godthab"),
    ("Mid-Atlantic Standard Time", "Etc/GMT+2"),
    ("Azores Standard Time", "Atlantic/Azores"),
    ("Cape Verde Standard Time", "Atlantic/Cape_Verde"),
    ("UTC", "Etc/UTC"),
    ("GMT Standard Time", "Europe/London"),
    ("Greenwich Standard Time", "Atlantic/Reykjavik"),
    ("Morocco Standard Time", "Africa/Casablanca"),
    ("W. Europe Standard Time", "Europe/Berlin"),
    ("Central Europe Standard Time", "Europe/Budapest"),
    ("Romance Standard Time", "Europe/Paris"),
    ("Central European Standard Time", "Europe/Warsaw"),
    ("W. Central Africa Standard Time", "Africa/Lagos"),
    ("Namibia Standard Time", "Africa/Windhoek"),
    ("GTB Standard Time", "Europe/Bucharest"),
    ("Middle East Standard Time", "Asia/Beirut"),
    ("Egypt Standard Time", "Africa/Cairo"),
    ("Syria Standard Time", "Asia/Damascus"),
    ("E. Europe Standard Time", "Europe/Chisinau"),
    ("South Africa Standard Time", "Africa/Johannesburg"),
    ("FLE Standard Time", "Europe/Kiev"),
    ("Israel Standard Time", "Asia/Jerusalem"),
    ("Turkey Standard Time", "Europe/Istanbul"),
    ("Arabic Standard Time", "Asia/Baghdad"),
    ("Arab Standard Time", "Asia/Riyadh"),
    ("Belarus Standard Time", "Europe/Minsk"),
    ("Russian Standard Time", "Europe/Moscow"),
    ("E. Africa Standard Time", "Africa/Nairobi"),
    ("Iran Standard Time", "Asia/Tehran"),
    ("Arabian Standard Time", "Asia/Dubai"),
    ("Azerbaijan Standard Time", "Asia/Baku"),
    ("Georgian Standard Time", "Asia/Tbilisi"),
    ("Caucasus Standard Time", "Asia/Yerevan"),
    ("Afghanistan Standard Time", "Asia/Kabul"),
    ("West Asia Standard Time", "Asia/Tashkent"),
    ("Pakistan Standard Time", "Asia/Karachi"),
    ("India Standard Time", "Asia/Kolkata"),
    ("Sri Lanka Standard Time", "Asia/Colombo"),
    ("Nepal Standard Time", "Asia/Kathmandu"),
    ("Central Asia Standard Time", "Asia/Almaty"),
    ("Bangladesh Standard Time", "Asia/Dhaka"),
    ("Myanmar Standard Time", "Asia/Yangon"),
    ("SE Asia Standard Time", "Asia/Bangkok"),
    ("China Standard Time", "Asia/Shanghai"),
    ("Singapore Standard Time", "Asia/Singapore"),
    ("W. Australia Standard Time", "Australia/Perth"),
    ("Taipei Standard Time", "Asia/Taipei"),
    ("Tokyo Standard Time", "Asia/Tokyo"),
    ("Korea Standard Time", "Asia/Seoul"),
    ("Cen. Australia Standard Time", "Australia/Adelaide"),
    ("AUS Central Standard Time", "Australia/Darwin"),
    ("E. Australia Standard Time", "Australia/Brisbane"),
    ("AUS Eastern Standard Time", "Australia/Sydney"),
    ("West Pacific Standard Time", "Pacific/Port_Moresby"),
    ("Tasmania Standard Time", "Australia/Hobart"),
    ("Central Pacific Standard Time", "Pacific/Guadalcanal"),
    ("New Zealand Standard Time", "Pacific/Auckland"),
    ("Tonga Standard Time", "Pacific/Tongatapu"),
    ("Samoa Standard Time", "Pacific/Apia"),
];

#[cfg(test)]
mod tests {
    use super::*;

    fn at(s: &str) -> NaiveDateTime {
        parse_naive(s).unwrap()
    }

    fn eastern_block() -> VTimeZone {
        let mut z = VTimeZone::default();
        z.add_observance("16011104T020000", "-0400", "-0500", Some("FREQ=YEARLY;BYDAY=1SU;BYMONTH=11"), &[]).unwrap();
        z.add_observance("16010311T020000", "-0500", "-0400", Some("FREQ=YEARLY;BYDAY=2SU;BYMONTH=3"), &[]).unwrap();
        z
    }

    #[test]
    fn a_zone_from_the_file_follows_its_daylight_saving_rules() {
        let zone = Zone::Custom(eastern_block());
        // 2026: clocks go forward on 8 March and back on 1 November
        assert_eq!(zone.to_utc(at("20260115T090000")).to_rfc3339(), "2026-01-15T14:00:00+00:00");
        assert_eq!(zone.to_utc(at("20260715T090000")).to_rfc3339(), "2026-07-15T13:00:00+00:00");
        assert_eq!(zone.to_utc(at("20260307T120000")).to_rfc3339(), "2026-03-07T17:00:00+00:00");
        assert_eq!(zone.to_utc(at("20260309T120000")).to_rfc3339(), "2026-03-09T16:00:00+00:00");
        assert_eq!(zone.to_utc(at("20261031T120000")).to_rfc3339(), "2026-10-31T16:00:00+00:00");
        assert_eq!(zone.to_utc(at("20261102T120000")).to_rfc3339(), "2026-11-02T17:00:00+00:00");
    }

    #[test]
    fn a_zone_from_the_file_matches_the_iana_zone_it_describes() {
        let custom = Zone::Custom(eastern_block());
        let iana = Zone::Iana("America/New_York".parse().unwrap());
        for day in ["20260301T100000", "20260308T100000", "20260308T030000", "20261101T010000", "20261101T030000", "20270314T100000", "20271107T120000"] {
            assert_eq!(custom.to_utc(at(day)), iana.to_utc(at(day)), "{day}");
        }
    }

    #[test]
    fn a_time_that_never_happens_is_read_with_the_offset_before_the_change() {
        let zone = Zone::Custom(eastern_block());
        // 02:30 on 8 March 2026 does not exist: 02:30 at -05:00 is 07:30 UTC
        assert_eq!(zone.to_utc(at("20260308T023000")).to_rfc3339(), "2026-03-08T07:30:00+00:00");
    }

    #[test]
    fn names_resolve_from_iana_then_the_file_then_windows_then_the_tail() {
        let mut zones = Zones::default();
        zones.add("Customized Time Zone", eastern_block());
        assert!(matches!(zones.resolve("Europe/Berlin"), Zone::Iana(_)));
        assert!(matches!(zones.resolve("Customized Time Zone"), Zone::Custom(_)));
        match zones.resolve("W. Europe Standard Time") {
            Zone::Iana(tz) => assert_eq!(tz.name(), "Europe/Berlin"),
            other => panic!("{other:?}"),
        }
        assert!(matches!(zones.resolve("/mozilla.org/20050126_1/Europe/Berlin"), Zone::Iana(_)));
        assert!(matches!(zones.resolve("UTC"), Zone::Utc));
        assert!(matches!(zones.resolve("Nowhere Standard Time"), Zone::Local));
    }

    #[test]
    fn offsets_and_rules_parse() {
        assert_eq!(parse_offset("-0500"), Some(-18000));
        assert_eq!(parse_offset("+0530"), Some(19800));
        assert_eq!(parse_offset("+013000"), Some(5400));
        assert_eq!(parse_offset("bad"), None);
        let r = parse_yearly_rule("FREQ=YEARLY;BYDAY=-1SU;BYMONTH=10").unwrap();
        assert_eq!((r.month, r.nth, r.weekday), (10, -1, Weekday::Sun));
        assert_eq!(nth_weekday(2026, 10, -1, Weekday::Sun), NaiveDate::from_ymd_opt(2026, 10, 25));
        assert!(parse_yearly_rule("FREQ=DAILY").is_none());
    }
}
