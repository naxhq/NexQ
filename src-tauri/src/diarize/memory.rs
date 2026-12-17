//! Speaker memory: the people the user has named, their voiceprints, and what
//! runs around a meeting (storing the meeting's voiceprints, matching them with
//! the people, learning from what the user types).
//!
//! Everything here is local. Only voice signatures (512 numbers per sample) are
//! stored, never audio. They are never read by the MCP tools, the chat tools,
//! the exports or any AI call: every one of those selects its own columns, and a
//! test (`tests::nothing_that_leaves_the_pc_names_the_voice_tables`) keeps it so.
//!
//! The functions take a `&Connection`; the caller holds the database lock, which
//! also serialises the two writers that race at the end of a meeting: the pass in
//! [`super::session::finish_meeting`] and the frontend's `saveMeetingSpeakers`.
//! [`reconcile`] is idempotent and runs after each of them, so the result does
//! not depend on which comes first.

use std::collections::{BTreeMap, HashMap, HashSet};

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use super::fusion::tag_for_cluster;
use super::pipeline::LabelledUtterance;
use super::live_names::{LiveOutcome, LivePerson};
use super::voiceprint::{self, calibrated, PersonPrints, StoredPrint, Thresholds, Voiceprint, CALENDAR_BONUS, MAX_REJECT};
use crate::db::meetings::{default_remote_speaker_name, remote_speaker_id};
use crate::stt::provider::diarized_speaker_id;

/// Colors of people: the quiet palette of the remote speakers (src/lib/speakerColors.ts).
pub const PERSON_COLORS: [&str; 8] = ["#f2a46b", "#86b7dc", "#d8b46a", "#c39be0", "#e3909f", "#7fc4b8", "#d79c80", "#9ea9e6"];

/// The id of the person "You": the user's own voice, learned from the microphone of online meetings.
/// It is one fixed person: it cannot be renamed, merged or forgotten alone (only "Forget everyone" removes it).
pub const YOU_ID: &str = "you";
/// The name "You" is saved with (the screens show it in the interface language). The color is the one of the You side.
pub const YOU_NAME: &str = "You";
pub const YOU_COLOR: &str = "#22c55e";

/// Whether `name` is the user's own name for themselves: never a person of its own.
pub fn is_you_name(name: &str) -> bool {
    name.trim().eq_ignore_ascii_case(YOU_NAME)
}

/// Makes sure the person "You" exists.
pub(super) fn ensure_you(conn: &Connection) -> rusqlite::Result<()> {
    let stamp = now();
    conn.execute(
        "INSERT OR IGNORE INTO people (id, name, color, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?4)",
        params![YOU_ID, YOU_NAME, YOU_COLOR, stamp],
    )?;
    Ok(())
}

// ---------------------------------------------------------------- schema

/// v27: people, their voiceprints, the voiceprints of each meeting's speakers,
/// and the links from a meeting's speakers to people. Idempotent.
pub fn migrate(conn: &Connection) -> rusqlite::Result<()> {
    conn.execute_batch(
        "
        CREATE TABLE IF NOT EXISTS people (
            id          TEXT PRIMARY KEY NOT NULL,
            name        TEXT NOT NULL,
            color       TEXT NOT NULL,
            created_at  TEXT NOT NULL,
            updated_at  TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS voiceprints (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            person_id   TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
            embedding   BLOB NOT NULL,
            seconds     REAL NOT NULL,
            meeting_id  TEXT REFERENCES meetings(id) ON DELETE SET NULL,
            kind        TEXT NOT NULL CHECK(kind IN ('positive', 'reject')),
            is_anchor   INTEGER NOT NULL DEFAULT 0,
            created_at  TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_voiceprints_person ON voiceprints(person_id);
        CREATE TABLE IF NOT EXISTS meeting_speaker_prints (
            meeting_id  TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
            speaker_id  TEXT NOT NULL,
            embedding   BLOB NOT NULL,
            seconds     REAL NOT NULL,
            PRIMARY KEY (meeting_id, speaker_id)
        );
        ",
    )?;
    let add = crate::db::workspace_migrations::add_column_if_missing;
    add(conn, "meeting_speakers", "person_id", "TEXT")?;
    add(conn, "meeting_speakers", "suggested_person_id", "TEXT")?;
    add(conn, "meeting_speakers", "match_score", "REAL")
}

/// Removes what speaker memory keeps about a meeting that is being deleted. A
/// voiceprint of a person that was learned from it stays (it is the person's),
/// without the link to the meeting. Safe on a database without the tables.
pub fn forget_meeting(conn: &Connection, meeting_id: &str) -> rusqlite::Result<()> {
    if !table_exists(conn, "meeting_speaker_prints") {
        return Ok(());
    }
    conn.execute("DELETE FROM meeting_speaker_prints WHERE meeting_id = ?1", params![meeting_id])?;
    conn.execute("UPDATE voiceprints SET meeting_id = NULL WHERE meeting_id = ?1", params![meeting_id])?;
    // How its voices were read, and the undo of its review (which holds voiceprints), go with it.
    for table in ["meeting_speaker_voice", "recognize_undo"] {
        if table_exists(conn, table) {
            conn.execute(&format!("DELETE FROM {table} WHERE meeting_id = ?1"), params![meeting_id])?;
        }
    }
    Ok(())
}

/// Drops the undo records of "Recognize people": they hold copies of voiceprints, which "Forget" must remove too.
fn forget_undo_records(conn: &Connection) -> rusqlite::Result<()> {
    if table_exists(conn, "recognize_undo") {
        conn.execute("DELETE FROM recognize_undo", [])?;
    }
    Ok(())
}

/// Drops the undo records of "Recognize people" that name this person (their copies of voices and links).
fn forget_undo_records_of(conn: &Connection, person_id: &str) -> rusqlite::Result<()> {
    if table_exists(conn, "recognize_undo") {
        conn.execute("DELETE FROM recognize_undo WHERE instr(payload, ?1) > 0", params![person_id])?;
    }
    Ok(())
}

pub(super) fn table_exists(conn: &Connection, name: &str) -> bool {
    conn.query_row("SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = ?1", params![name], |r| r.get::<_, i64>(0)).map(|n| n > 0).unwrap_or(false)
}

// ---------------------------------------------------------------- names and keys

/// Whether `name` is one of the placeholders NexQ gives a speaker nobody named
/// ("Speaker 3"), not something the user typed.
pub fn is_default_name(name: &str) -> bool {
    let trimmed = name.trim();
    match trimmed.strip_prefix("Speaker ") {
        Some(n) => !n.is_empty() && n.chars().all(|c| c.is_ascii_digit()),
        // The name a lone speaker gets in an imported file is "Speaker".
        None => trimmed.is_empty() || trimmed == "Speaker",
    }
}

/// The key of a speaker's row in `meeting_speakers` for the diarization tag
/// "S2": `them:S2` in an online meeting, `speaker_1` in person. A person the user
/// made for a line ("X1", see `src/lib/lineSpeaker.ts`) is `them:X1` or `manual_X1`.
pub fn speaker_key(tag: &str, in_person: bool) -> Option<String> {
    if by_user(tag) {
        return Some(if in_person { format!("manual_{tag}") } else { remote_speaker_id(tag) });
    }
    if in_person {
        diarized_speaker_id(tag)
    } else {
        tag.strip_prefix('S').filter(|n| !n.is_empty() && n.chars().all(|c| c.is_ascii_digit()))?;
        Some(remote_speaker_id(tag))
    }
}

/// Whether the user made this speaker, by typing a name for a line during the meeting.
pub(super) fn by_user(tag: &str) -> bool {
    tag.strip_prefix('X').is_some_and(|n| !n.is_empty() && n.chars().all(|c| c.is_ascii_digit()))
}

/// The placeholder name a speaker row gets (and the tag number it stands for).
pub(super) fn default_name_of(key: &str) -> String {
    if let Some(tag) = key.strip_prefix("them:") {
        return default_remote_speaker_name(tag);
    }
    match key.strip_prefix("speaker_").and_then(|n| n.parse::<u32>().ok()) {
        Some(n) => format!("Speaker {}", n + 1),
        None => key.to_string(),
    }
}

pub(super) fn tag_number(key: &str) -> usize {
    let digits: String = key.chars().rev().take_while(|c| c.is_ascii_digit()).collect::<Vec<_>>().into_iter().rev().collect();
    let n: usize = digits.parse().unwrap_or(1);
    if key.starts_with("speaker_") {
        n
    } else {
        n.saturating_sub(1)
    }
}

pub(super) fn now() -> String {
    chrono::Utc::now().to_rfc3339()
}

// ---------------------------------------------------------------- people

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Person {
    pub id: String,
    pub name: String,
    pub color: String,
}

pub(super) fn person_by_id(conn: &Connection, id: &str) -> rusqlite::Result<Option<Person>> {
    conn.query_row("SELECT id, name, color FROM people WHERE id = ?1", params![id], |r| Ok(Person { id: r.get(0)?, name: r.get(1)?, color: r.get(2)? })).optional()
}

pub(super) fn all_people(conn: &Connection) -> rusqlite::Result<Vec<Person>> {
    let mut stmt = conn.prepare("SELECT id, name, color FROM people ORDER BY created_at, id")?;
    let rows = stmt.query_map([], |r| Ok(Person { id: r.get(0)?, name: r.get(1)?, color: r.get(2)? }))?;
    rows.collect()
}

/// A color for a new person named `name`: not the color of another person with
/// that name, and preferably not one of the people already in this meeting, then
/// the least used one.
pub fn pick_color(conn: &Connection, name: &str, meeting_id: Option<&str>) -> rusqlite::Result<String> {
    let same_name: HashSet<String> = all_people(conn)?.into_iter().filter(|p| p.name.eq_ignore_ascii_case(name.trim())).map(|p| p.color).collect();
    let mut in_meeting: HashSet<String> = HashSet::new();
    if let Some(m) = meeting_id {
        let mut stmt = conn.prepare("SELECT p.color FROM meeting_speakers s JOIN people p ON p.id = s.person_id WHERE s.meeting_id = ?1")?;
        for c in stmt.query_map(params![m], |r| r.get::<_, String>(0))? {
            in_meeting.insert(c?);
        }
    }
    // Of the colors that are allowed, the one fewest people have (the first on a tie), so the palette is used evenly.
    let mut used: HashMap<String, usize> = HashMap::new();
    for p in all_people(conn)? {
        *used.entry(p.color).or_insert(0) += 1;
    }
    let free = |avoid: &dyn Fn(&str) -> bool| PERSON_COLORS.iter().filter(|c| !avoid(c)).min_by_key(|c| used.get(**c).copied().unwrap_or(0)).map(|c| c.to_string());
    Ok(free(&|c| same_name.contains(c) || in_meeting.contains(c))
        .or_else(|| free(&|c| same_name.contains(c)))
        .unwrap_or_else(|| PERSON_COLORS[(same_name.len() + in_meeting.len()) % PERSON_COLORS.len()].to_string()))
}

pub fn create_person(conn: &Connection, name: &str, meeting_id: Option<&str>) -> rusqlite::Result<Person> {
    let name = name.trim().to_string();
    let color = pick_color(conn, &name, meeting_id)?;
    let id = Uuid::new_v4().to_string();
    let stamp = now();
    conn.execute("INSERT INTO people (id, name, color, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?4)", params![id, name, color, stamp])?;
    Ok(Person { id, name, color })
}

// ---------------------------------------------------------------- prints

/// Stores the voiceprints of a meeting's speakers (replacing earlier ones).
pub fn store_meeting_prints(conn: &Connection, meeting_id: &str, prints: &BTreeMap<String, Voiceprint>) -> rusqlite::Result<()> {
    for (key, print) in prints {
        conn.execute(
            "INSERT OR REPLACE INTO meeting_speaker_prints (meeting_id, speaker_id, embedding, seconds) VALUES (?1, ?2, ?3, ?4)",
            params![meeting_id, key, voiceprint::to_blob(&print.embedding), print.seconds],
        )?;
    }
    Ok(())
}

/// Forgets the voice stored for one speaker of a meeting.
pub fn forget_meeting_print(conn: &Connection, meeting_id: &str, speaker_id: &str) -> rusqlite::Result<()> {
    drop_meeting_print(conn, meeting_id, speaker_id)?;
    super::review::clear_voice_record(conn, meeting_id, speaker_id)?;
    Ok(())
}

/// Drops the stored voice of one speaker and keeps how it was read (the reason it has none, when there is one).
pub fn drop_meeting_print(conn: &Connection, meeting_id: &str, speaker_id: &str) -> rusqlite::Result<()> {
    conn.execute("DELETE FROM meeting_speaker_prints WHERE meeting_id = ?1 AND speaker_id = ?2", params![meeting_id, speaker_id])?;
    Ok(())
}

pub fn meeting_prints(conn: &Connection, meeting_id: &str) -> rusqlite::Result<BTreeMap<String, Voiceprint>> {
    let mut stmt = conn.prepare("SELECT speaker_id, embedding, seconds FROM meeting_speaker_prints WHERE meeting_id = ?1")?;
    let rows = stmt.query_map(params![meeting_id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, Vec<u8>>(1)?, r.get::<_, f64>(2)?)))?;
    let mut out = BTreeMap::new();
    for row in rows {
        let (key, blob, seconds) = row?;
        if let Some(embedding) = voiceprint::from_blob(&blob) {
            out.insert(key, Voiceprint { embedding, seconds: seconds as f32 });
        }
    }
    Ok(out)
}

pub(super) struct PrintRow {
    pub(super) id: i64,
    pub(super) embedding: Vec<f32>,
    is_anchor: bool,
}

pub(super) fn prints_of(conn: &Connection, person_id: &str, kind: &str) -> rusqlite::Result<Vec<PrintRow>> {
    prints_except(conn, person_id, kind, None)
}

/// The prints of a person, without the ones learned from `except_meeting` (a meeting's own voices say nothing
/// about who else was in it).
pub(super) fn prints_except(conn: &Connection, person_id: &str, kind: &str, except_meeting: Option<&str>) -> rusqlite::Result<Vec<PrintRow>> {
    let mut stmt = conn.prepare(
        "SELECT id, embedding, is_anchor FROM voiceprints WHERE person_id = ?1 AND kind = ?2 AND (?3 IS NULL OR meeting_id IS NULL OR meeting_id <> ?3) ORDER BY id",
    )?;
    let rows = stmt.query_map(params![person_id, kind, except_meeting], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, Vec<u8>>(1)?, r.get::<_, i64>(2)?)))?;
    let mut out = Vec::new();
    for row in rows {
        let (id, blob, anchor) = row?;
        if let Some(embedding) = voiceprint::from_blob(&blob) {
            out.push(PrintRow { id, embedding, is_anchor: anchor != 0 });
        }
    }
    Ok(out)
}

/// Adds a positive print to a person (the same print of the same meeting is
/// not added twice). Past [`voiceprint::MAX_POSITIVE`] the most redundant
/// print that is not an anchor goes.
pub fn add_positive(conn: &Connection, person_id: &str, meeting_id: Option<&str>, print: &Voiceprint) -> rusqlite::Result<Option<i64>> {
    if person_id == YOU_ID {
        return Ok(None); // "You" learns only from `learn_you` and from a speaker the user named "You"
    }
    add_positive_unguarded(conn, person_id, meeting_id, print)
}

/// [`add_positive`] without the guard on "You". Returns the id of the print that was added (`None`: it was already there).
fn add_positive_unguarded(conn: &Connection, person_id: &str, meeting_id: Option<&str>, print: &Voiceprint) -> rusqlite::Result<Option<i64>> {
    let existing = prints_of(conn, person_id, "positive")?;
    if let Some(m) = meeting_id {
        let from_meeting: HashSet<i64> = {
            let mut stmt = conn.prepare("SELECT id FROM voiceprints WHERE person_id = ?1 AND kind = 'positive' AND meeting_id = ?2")?;
            let ids = stmt.query_map(params![person_id, m], |r| r.get::<_, i64>(0))?.collect::<rusqlite::Result<HashSet<i64>>>()?;
            ids
        };
        if existing.iter().any(|p| from_meeting.contains(&p.id) && super::cluster::cosine(&p.embedding, &print.embedding) > 0.999) {
            return Ok(None);
        }
    }
    let stored: Vec<StoredPrint> = existing.iter().map(|p| StoredPrint { id: p.id, embedding: p.embedding.clone(), is_anchor: p.is_anchor }).collect();
    if let Some(evict) = voiceprint::print_to_evict(&stored) {
        conn.execute("DELETE FROM voiceprints WHERE id = ?1", params![evict])?;
    }
    let anchor = existing.len() < voiceprint::ANCHORS;
    conn.execute(
        "INSERT INTO voiceprints (person_id, embedding, seconds, meeting_id, kind, is_anchor, created_at) VALUES (?1, ?2, ?3, ?4, 'positive', ?5, ?6)",
        params![person_id, voiceprint::to_blob(&print.embedding), print.seconds, meeting_id, anchor as i64, now()],
    )?;
    Ok(Some(conn.last_insert_rowid()))
}

/// What teaching a person a voice from one meeting did.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Taught {
    /// A print was added.
    Added,
    /// The print of this meeting was replaced by a newer one of the same voice.
    Updated,
    /// The person already has this meeting's voice.
    Unchanged,
}

/// Teaches a person (also "You") the voice of one speaker of one meeting, once: a print of the same meeting that
/// is the same voice is kept (when it differs a little, as after the recording was read again, it is replaced in
/// place), so running this twice adds nothing.
pub(super) fn teach(conn: &Connection, person_id: &str, meeting_id: &str, print: &Voiceprint) -> rusqlite::Result<Taught> {
    let from_meeting = {
        let mut stmt = conn.prepare("SELECT id, embedding FROM voiceprints WHERE person_id = ?1 AND kind = 'positive' AND meeting_id = ?2")?;
        let rows = stmt.query_map(params![person_id, meeting_id], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, Vec<u8>>(1)?)))?.collect::<rusqlite::Result<Vec<_>>>()?;
        rows
    };
    let best = from_meeting
        .iter()
        .filter_map(|(id, blob)| voiceprint::from_blob(blob).map(|e| (*id, super::cluster::cosine(&e, &print.embedding))))
        .max_by(|a, b| a.1.total_cmp(&b.1));
    match best {
        Some((_, same)) if same > 0.999 => Ok(Taught::Unchanged),
        Some((id, same)) if same >= calibrated::T_SAME => {
            conn.execute("UPDATE voiceprints SET embedding = ?2, seconds = ?3 WHERE id = ?1", params![id, voiceprint::to_blob(&print.embedding), print.seconds])?;
            Ok(Taught::Updated)
        }
        _ => Ok(add_positive_unguarded(conn, person_id, Some(meeting_id), print)?.map_or(Taught::Unchanged, |_| Taught::Added)),
    }
}

/// Adds a reject print ("this voice is not this person"); the oldest goes past [`MAX_REJECT`].
pub fn add_reject(conn: &Connection, person_id: &str, meeting_id: Option<&str>, print: &Voiceprint) -> rusqlite::Result<()> {
    let existing = prints_of(conn, person_id, "reject")?;
    if existing.iter().any(|p| super::cluster::cosine(&p.embedding, &print.embedding) > 0.999) {
        return Ok(());
    }
    if existing.len() >= MAX_REJECT {
        if let Some(oldest) = existing.iter().map(|p| p.id).min() {
            conn.execute("DELETE FROM voiceprints WHERE id = ?1", params![oldest])?;
        }
    }
    conn.execute(
        "INSERT INTO voiceprints (person_id, embedding, seconds, meeting_id, kind, is_anchor, created_at) VALUES (?1, ?2, ?3, ?4, 'reject', 0, ?5)",
        params![person_id, voiceprint::to_blob(&print.embedding), print.seconds, meeting_id, now()],
    )?;
    Ok(())
}

/// The people with at least one positive print, ready for matching. `skip`
/// people are left out, and "You" unless `include_self` (in person: the remote speakers of an online
/// meeting are never the user); a person on the attendee list gets the calendar bonus.
pub(super) fn gallery(conn: &Connection, skip: &HashSet<String>, attendees: &[String], include_self: bool) -> rusqlite::Result<Vec<(Person, PersonPrints)>> {
    gallery_except(conn, skip, attendees, include_self, None)
}

/// [`gallery`] with the positive prints that were learned from `except_meeting` left out (the rejects all stay).
pub(super) fn gallery_except(
    conn: &Connection,
    skip: &HashSet<String>,
    attendees: &[String],
    include_self: bool,
    except_meeting: Option<&str>,
) -> rusqlite::Result<Vec<(Person, PersonPrints)>> {
    let mut out = Vec::new();
    for person in all_people(conn)? {
        if skip.contains(&person.id) || (person.id == YOU_ID && !include_self) {
            continue;
        }
        let positives: Vec<Vec<f32>> = prints_except(conn, &person.id, "positive", except_meeting)?.into_iter().map(|p| p.embedding).collect();
        if positives.is_empty() {
            continue;
        }
        let rejects = prints_of(conn, &person.id, "reject")?.into_iter().map(|p| p.embedding).collect();
        let bonus = if attendees.iter().any(|a| names_match(&person.name, a)) { CALENDAR_BONUS } else { 0.0 };
        out.push((person.clone(), PersonPrints { id: person.id, positives, rejects, bonus }));
    }
    Ok(out)
}

/// A person's name against an attendee's: equal, or one is the first name of the other (case does not matter).
pub fn names_match(person: &str, attendee: &str) -> bool {
    let (p, a) = (person.trim().to_lowercase(), attendee.trim().to_lowercase());
    if p.is_empty() || a.is_empty() {
        return false;
    }
    let first = |s: &str| s.split_whitespace().next().unwrap_or("").to_string();
    p == a || first(&a) == p || first(&p) == a
}

// ---------------------------------------------------------------- meeting rows

#[derive(Debug, Clone)]
pub(super) struct Row {
    pub(super) id: String,
    pub(super) display_name: String,
    pub(super) person_id: Option<String>,
    pub(super) suggested_person_id: Option<String>,
    /// Set when NexQ matched the speaker with the person; a person the user chose has none.
    pub(super) match_score: Option<f64>,
    pub(super) color: Option<String>,
    /// How long the speaker talked, as the meeting's screen worked it out (0 when unknown).
    pub(super) talk_time_ms: i64,
}

pub(super) fn rows_of(conn: &Connection, meeting_id: &str) -> rusqlite::Result<HashMap<String, Row>> {
    let mut stmt = conn.prepare("SELECT id, speaker_id, display_name, person_id, suggested_person_id, match_score, color, COALESCE(talk_time_ms, 0) FROM meeting_speakers WHERE meeting_id = ?1")?;
    let rows = stmt.query_map(params![meeting_id], |r| {
        Ok((
            r.get::<_, String>(1)?,
            Row { id: r.get(0)?, display_name: r.get(2)?, person_id: r.get(3)?, suggested_person_id: r.get(4)?, match_score: r.get(5)?, color: r.get(6)?, talk_time_ms: r.get(7)? },
        ))
    })?;
    rows.collect()
}

/// A row for `key` with the placeholder name, when the meeting has none yet.
pub(super) fn ensure_row(conn: &Connection, meeting_id: &str, key: &str, in_person: bool) -> rusqlite::Result<()> {
    let exists: i64 = conn.query_row("SELECT COUNT(*) FROM meeting_speakers WHERE meeting_id = ?1 AND speaker_id = ?2", params![meeting_id, key], |r| r.get(0))?;
    if exists > 0 {
        return Ok(());
    }
    let color = crate::diarize::memory::PERSON_COLORS[tag_number(key) % PERSON_COLORS.len()];
    conn.execute(
        "INSERT INTO meeting_speakers (id, meeting_id, speaker_id, display_name, source, color) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![Uuid::new_v4().to_string(), meeting_id, key, default_name_of(key), if in_person { "diarization" } else { "remote_tag" }, color],
    )?;
    Ok(())
}

// ---------------------------------------------------------------- candidates and renames

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Candidate {
    pub person_id: String,
    pub name: String,
    pub color: String,
    /// How alike this speaker's voice is to the person's prints (none when either is missing).
    pub similarity: Option<f32>,
    pub last_meeting_title: Option<String>,
    pub last_meeting_date: Option<String>,
    pub meetings: i64,
}

/// The people named `name` (any case), best match first.
pub fn candidates_for_name(conn: &Connection, name: &str, speaker: Option<&Voiceprint>, except_meeting: Option<&str>) -> rusqlite::Result<Vec<Candidate>> {
    let wanted = name.trim();
    if wanted.is_empty() {
        return Ok(Vec::new());
    }
    let mut out = Vec::new();
    for person in all_people(conn)?.into_iter().filter(|p| p.id != YOU_ID && p.name.trim().eq_ignore_ascii_case(wanted)) {
        let positives: Vec<Vec<f32>> = prints_of(conn, &person.id, "positive")?.into_iter().map(|p| p.embedding).collect();
        let similarity = speaker.and_then(|s| voiceprint::similarity(&s.embedding, &positives));
        let meetings: i64 = conn.query_row("SELECT COUNT(DISTINCT meeting_id) FROM meeting_speakers WHERE person_id = ?1", params![person.id], |r| r.get(0))?;
        let last: Option<(String, String)> = conn
            .query_row(
                "SELECT m.title, m.start_time FROM meeting_speakers s JOIN meetings m ON m.id = s.meeting_id
                 WHERE s.person_id = ?1 AND (?2 IS NULL OR s.meeting_id <> ?2) ORDER BY m.start_time DESC LIMIT 1",
                params![person.id, except_meeting],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()?;
        out.push(Candidate {
            person_id: person.id,
            name: person.name,
            color: person.color,
            similarity,
            last_meeting_title: last.as_ref().map(|l| l.0.clone()),
            last_meeting_date: last.map(|l| l.1),
            meetings,
        });
    }
    out.sort_by(|a, b| b.similarity.unwrap_or(-1.0).total_cmp(&a.similarity.unwrap_or(-1.0)));
    Ok(out)
}

/// The one candidate to link without asking: the only one with that name, and
/// the voice is as alike as [`calibrated::T_SAME`] asks.
pub fn recommended(candidates: &[Candidate]) -> Option<&Candidate> {
    match candidates {
        [only] if only.similarity.is_some_and(|s| s >= calibrated::T_SAME) => Some(only),
        _ => None,
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct Resolution {
    /// Speaker memory is on.
    pub enabled: bool,
    /// This speaker has a voiceprint to learn from.
    pub has_print: bool,
    /// The name could be a person's (not a "Speaker 2" placeholder, not "You"): a speaker without a voiceprint
    /// can then be offered "Find this voice".
    pub can_learn: bool,
    pub candidates: Vec<Candidate>,
    /// The person to link without asking, if the backend recommends one.
    pub auto_link: Option<String>,
    /// This name is the one the speaker was renamed away from: a person of this name was rejected for this very
    /// voice in this meeting. Naming it again takes that back and links the person (see [`restorable`]); nothing is asked.
    pub restores: bool,
}

/// What renaming `speaker_id` to `name` would do with people. With the setting
/// off, or without a voiceprint, nothing is asked.
pub fn resolve_person_for_name(conn: &Connection, enabled: bool, meeting_id: &str, speaker_id: &str, name: &str) -> rusqlite::Result<Resolution> {
    if !enabled || is_default_name(name) || is_you_name(name) {
        return Ok(Resolution { enabled, has_print: false, can_learn: false, candidates: Vec::new(), auto_link: None, restores: false });
    }
    let print = meeting_prints(conn, meeting_id)?.remove(speaker_id);
    let candidates = candidates_for_name(conn, name, print.as_ref(), Some(meeting_id))?;
    let restored = match print.as_ref() {
        Some(print) => restorable(conn, meeting_id, print, name)?,
        None => None,
    };
    let auto_link = restored.as_ref().map(|p| p.id.clone()).or_else(|| recommended(&candidates).map(|c| c.person_id.clone()));
    Ok(Resolution { enabled, has_print: print.is_some(), can_learn: true, candidates, auto_link, restores: restored.is_some() })
}

/// How a rename teaches speaker memory.
#[derive(Debug, Clone, Deserialize, PartialEq)]
#[serde(tag = "kind", content = "person_id", rename_all = "snake_case")]
pub enum Choice {
    /// Create, link the recommended one, or leave the choice for later.
    Auto,
    /// This person.
    Person(String),
    /// A new person.
    New,
    /// Only rename.
    Skip,
}

#[derive(Debug, Clone, Serialize, Default, PartialEq)]
pub struct RenameOutcome {
    pub person_id: Option<String>,
    pub created: bool,
    /// The name matches several people (or one the voice does not fit) and nothing was chosen.
    pub needs_choice: bool,
}

/// Takes back the "this voice is not `person`" a rename or a rejected suggestion taught from this meeting.
fn clear_rejects_from(conn: &Connection, person_id: &str, meeting_id: &str, print: &Voiceprint) -> rusqlite::Result<()> {
    let same: Vec<i64> = {
        let mut stmt = conn.prepare("SELECT id, embedding FROM voiceprints WHERE person_id = ?1 AND kind = 'reject' AND meeting_id = ?2")?;
        let rows = stmt.query_map(params![person_id, meeting_id], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, Vec<u8>>(1)?)))?.collect::<rusqlite::Result<Vec<_>>>()?;
        rows.into_iter()
            .filter(|(_, blob)| voiceprint::from_blob(blob).is_some_and(|e| super::cluster::cosine(&e, &print.embedding) > 0.999))
            .map(|(id, _)| id)
            .collect()
    };
    for id in same {
        conn.execute("DELETE FROM voiceprints WHERE id = ?1", params![id])?;
    }
    Ok(())
}

/// The person named `name` who was rejected for exactly this voice in this meeting: typing the name again is the user
/// going back on the rename that taught that reject. (The same name for another voice, or a reject from another
/// meeting, is not this.)
fn restorable(conn: &Connection, meeting_id: &str, print: &Voiceprint, name: &str) -> rusqlite::Result<Option<Person>> {
    let wanted = name.trim();
    for person in all_people(conn)?.into_iter().filter(|p| p.id != YOU_ID && p.name.trim().eq_ignore_ascii_case(wanted)) {
        let mut stmt = conn.prepare("SELECT embedding FROM voiceprints WHERE person_id = ?1 AND kind = 'reject' AND meeting_id = ?2")?;
        let blobs = stmt.query_map(params![person.id, meeting_id], |r| r.get::<_, Vec<u8>>(0))?.collect::<rusqlite::Result<Vec<_>>>()?;
        if blobs.iter().any(|b| voiceprint::from_blob(b).is_some_and(|e| super::cluster::cosine(&e, &print.embedding) > 0.999)) {
            return Ok(Some(person));
        }
    }
    Ok(None)
}

/// Links `speaker_id` to `person` and learns the voice. A speaker that was auto
/// named as somebody else teaches that person a reject print.
pub(super) fn link(conn: &Connection, meeting_id: &str, speaker_id: &str, person: &Person, set_name: bool) -> rusqlite::Result<Option<Taught>> {
    let print = meeting_prints(conn, meeting_id)?.remove(speaker_id);
    let row = rows_of(conn, meeting_id)?.remove(speaker_id);
    if let (Some(old), Some(print)) = (row.as_ref().and_then(|r| r.person_id.as_deref()), print.as_ref()) {
        if old != person.id && person_by_id(conn, old)?.is_some() {
            add_reject(conn, old, Some(meeting_id), print)?;
        }
    }
    if set_name {
        conn.execute("UPDATE meeting_speakers SET display_name = ?3 WHERE meeting_id = ?1 AND speaker_id = ?2", params![meeting_id, speaker_id, person.name])?;
    }
    conn.execute(
        "UPDATE meeting_speakers SET person_id = ?3, suggested_person_id = NULL, color = ?4 WHERE meeting_id = ?1 AND speaker_id = ?2",
        params![meeting_id, speaker_id, person.id, person.color],
    )?;
    let mut taught = None;
    if let Some(print) = print {
        // This voice is this person: a reject of the same voice from this meeting no longer holds.
        clear_rejects_from(conn, &person.id, meeting_id, &print)?;
        // Once per meeting: a voice of the same meeting that is nearly this one is replaced, not added again.
        // "You" learns only from the user's own microphone or lines ([`learn_you_print`]), never from a speaker.
        if person.id != YOU_ID {
            taught = Some(teach(conn, &person.id, meeting_id, &print)?);
        }
    }
    Ok(taught)
}

/// The speaker is no longer the person it was linked to (the user typed another
/// name): the link and any suggestion end, and, when `teach` (speaker memory is on),
/// the old person learns that this voice is not theirs. With it off nothing is stored.
fn unlink(conn: &Connection, meeting_id: &str, speaker_id: &str, teach: bool) -> rusqlite::Result<()> {
    let row = rows_of(conn, meeting_id)?.remove(speaker_id);
    if let Some(old) = row.as_ref().and_then(|r| r.person_id.clone()).filter(|_| teach) {
        if let Some(print) = meeting_prints(conn, meeting_id)?.remove(speaker_id) {
            if person_by_id(conn, &old)?.is_some() {
                add_reject(conn, &old, Some(meeting_id), &print)?;
            }
        }
    }
    conn.execute(
        "UPDATE meeting_speakers SET person_id = NULL, suggested_person_id = NULL, match_score = NULL, color = NULL WHERE meeting_id = ?1 AND speaker_id = ?2",
        params![meeting_id, speaker_id],
    )?;
    Ok(())
}

/// Renames a speaker and, with speaker memory on, teaches it. With the setting
/// off this is exactly the plain rename (plus ending a link the new name
/// contradicts, which only touches the link columns).
pub fn rename_and_learn(conn: &Connection, enabled: bool, meeting_id: &str, speaker_id: &str, new_name: &str, choice: &Choice) -> Result<RenameOutcome, crate::db::DatabaseError> {
    // (A database whose speaker memory step did not run has no link columns or tables: a plain rename.)
    let enabled = enabled && table_exists(conn, "meeting_speaker_prints") && table_has_column(conn, "meeting_speakers", "person_id");
    let before = rows_of(conn, meeting_id).ok().and_then(|mut rows| rows.remove(speaker_id));
    crate::db::meetings::rename_speaker(conn, meeting_id, speaker_id, new_name)?;
    let linked_name = match before.as_ref().and_then(|r| r.person_id.as_deref()) {
        Some(id) => person_by_id(conn, id)?.map(|p| p.name),
        None => None,
    };
    let same_as_linked = linked_name.as_deref().is_some_and(|n| n.eq_ignore_ascii_case(new_name.trim()));
    if before.as_ref().is_some_and(|r| r.person_id.is_some()) && !same_as_linked {
        unlink(conn, meeting_id, speaker_id, enabled)?;
    } else if before.as_ref().is_some_and(|r| r.suggested_person_id.is_some()) && !is_default_name(new_name) {
        conn.execute("UPDATE meeting_speakers SET suggested_person_id = NULL, match_score = NULL WHERE meeting_id = ?1 AND speaker_id = ?2", params![meeting_id, speaker_id])?;
    }
    if enabled && !same_as_linked && !is_default_name(new_name) && !is_you_name(new_name) && !matches!(choice, Choice::New) {
        // Going back to the name a speaker was renamed away from takes that correction back: the person is linked
        // again and the reject the rename taught (for this meeting and voice) goes, whatever the choice was.
        if let Some(print) = meeting_prints(conn, meeting_id)?.remove(speaker_id) {
            let person = restorable(conn, meeting_id, &print, new_name)?;
            if let Some(person) = person.filter(|p| !matches!(choice, Choice::Person(id) if *id != p.id)) {
                link(conn, meeting_id, speaker_id, &person, false)?;
                return Ok(RenameOutcome { person_id: Some(person.id), ..Default::default() });
            }
        }
    }
    if !enabled || is_default_name(new_name) || is_you_name(new_name) || same_as_linked || *choice == Choice::Skip {
        return Ok(RenameOutcome { person_id: if same_as_linked { before.and_then(|r| r.person_id) } else { None }, ..Default::default() });
    }
    learn(conn, meeting_id, speaker_id, new_name, choice).map_err(Into::into)
}

/// The learning half of a rename: creates or links the person. Needs a voiceprint.
fn learn(conn: &Connection, meeting_id: &str, speaker_id: &str, name: &str, choice: &Choice) -> rusqlite::Result<RenameOutcome> {
    if is_you_name(name) {
        return Ok(RenameOutcome::default()); // a speaker the user calls "You" is not a new person
    }
    let Some(print) = meeting_prints(conn, meeting_id)?.remove(speaker_id) else {
        return Ok(RenameOutcome::default());
    };
    let candidates = candidates_for_name(conn, name, Some(&print), Some(meeting_id))?;
    let (person, created) = match choice {
        Choice::Skip => return Ok(RenameOutcome::default()),
        Choice::Person(id) => match person_by_id(conn, id)? {
            Some(p) => (p, false),
            None => return Ok(RenameOutcome::default()),
        },
        Choice::New => (create_person(conn, name, Some(meeting_id))?, true),
        Choice::Auto if candidates.is_empty() => (create_person(conn, name, Some(meeting_id))?, true),
        Choice::Auto => match recommended(&candidates) {
            Some(c) => (Person { id: c.person_id.clone(), name: c.name.clone(), color: c.color.clone() }, false),
            None => return Ok(RenameOutcome { needs_choice: true, ..Default::default() }),
        },
    };
    link(conn, meeting_id, speaker_id, &person, false)?;
    Ok(RenameOutcome { person_id: Some(person.id), created, needs_choice: false })
}

/// The user accepts "John?": the speaker is John, and the voice teaches him. With speaker memory off
/// nothing is shown to accept and nothing is stored.
pub fn confirm_suggestion(conn: &Connection, enabled: bool, meeting_id: &str, speaker_id: &str) -> rusqlite::Result<Option<Person>> {
    if !enabled {
        return Ok(None);
    }
    let Some(row) = rows_of(conn, meeting_id)?.remove(speaker_id) else { return Ok(None) };
    let Some(person) = row.suggested_person_id.as_deref().map(|id| person_by_id(conn, id)).transpose()?.flatten() else { return Ok(None) };
    if is_default_name(&row.display_name) {
        link(conn, meeting_id, speaker_id, &person, true)?;
    } else {
        // The user named the speaker meanwhile; the person is still John, the name stays.
        link(conn, meeting_id, speaker_id, &person, false)?;
    }
    conn.execute("UPDATE meeting_speakers SET match_score = NULL WHERE meeting_id = ?1 AND speaker_id = ?2", params![meeting_id, speaker_id])?;
    Ok(Some(person))
}

/// The user rejects "John?": this voice is not John, and no suggestion remains. With speaker memory
/// off nothing is shown to reject and nothing is stored.
pub fn reject_suggestion(conn: &Connection, enabled: bool, meeting_id: &str, speaker_id: &str) -> rusqlite::Result<bool> {
    if !enabled {
        return Ok(false);
    }
    let Some(row) = rows_of(conn, meeting_id)?.remove(speaker_id) else { return Ok(false) };
    let Some(person_id) = row.suggested_person_id else { return Ok(false) };
    if let Some(print) = meeting_prints(conn, meeting_id)?.remove(speaker_id) {
        if person_by_id(conn, &person_id)?.is_some() {
            add_reject(conn, &person_id, Some(meeting_id), &print)?;
        }
    }
    conn.execute("UPDATE meeting_speakers SET suggested_person_id = NULL, match_score = NULL WHERE meeting_id = ?1 AND speaker_id = ?2", params![meeting_id, speaker_id])?;
    Ok(true)
}

// ---------------------------------------------------------------- reconcile

#[derive(Debug, Clone, Default)]
pub struct Options {
    /// Match the speakers nobody named with the people (once, after the meeting).
    pub match_speakers: bool,
    /// Turn the names the user typed in this meeting into people (and teach them the voice). Only the pass
    /// that follows the meeting the names were typed in does; a pass over a past meeting (Find speakers,
    /// Match voices) never does: a name already on the meeting is not a new yes, and a person the user
    /// forgot must not come back from it.
    pub learn_names: bool,
    pub in_person: bool,
    /// Names on the meeting's calendar event.
    pub attendees: Vec<String>,
}

/// Brings a meeting's speakers and the people in line, whatever order the
/// writers came in. Idempotent. Returns whether any speaker row changed.
///
/// 1. With `learn_names`: a speaker the user named (typed name, no person yet)
///    with a voiceprint is linked to the person of that name, or a new person is
///    made; with several people of that name it stays unlinked and the Speakers
///    tab asks.
/// 2. With `match_speakers`, speakers nobody named are matched with people
///    one to one: HIGH names the speaker, MID suggests the name.
pub fn reconcile(conn: &Connection, meeting_id: &str, options: &Options) -> rusqlite::Result<bool> {
    reconcile_skipping(conn, meeting_id, options, &HashSet::new())
}

/// [`reconcile`] that leaves the speakers in `skip` alone when matching (the ones the user named while the
/// meeting was live: the row may not be saved yet, and a name typed on screen is not a placeholder).
pub fn reconcile_skipping(conn: &Connection, meeting_id: &str, options: &Options, skip: &HashSet<String>) -> rusqlite::Result<bool> {
    let tx = conn.unchecked_transaction()?;
    let prints = meeting_prints(&tx, meeting_id)?;
    if prints.is_empty() {
        return Ok(false);
    }
    let mut changed = false;

    // 1. Names the user typed.
    let rows = rows_of(&tx, meeting_id)?;
    for key in prints.keys().filter(|_| options.learn_names) {
        let Some(row) = rows.get(key) else { continue };
        if row.person_id.is_some() || is_default_name(&row.display_name) {
            continue;
        }
        let outcome = learn(&tx, meeting_id, key, &row.display_name, &Choice::Auto)?;
        if outcome.person_id.is_some() {
            changed = true;
        }
    }

    // 2. Matching.
    if options.match_speakers {
        let rows = rows_of(&tx, meeting_id)?;
        // A person who is already on one of the speakers (or offered for one) is not offered for another.
        let taken: HashSet<String> = rows.values().flat_map(|r| [r.person_id.clone(), r.suggested_person_id.clone()]).flatten().collect();
        let open: Vec<&String> = prints
            .keys()
            .filter(|key| !skip.contains(*key))
            .filter(|key| match rows.get(*key) {
                Some(r) => r.person_id.is_none() && r.suggested_person_id.is_none() && is_default_name(&r.display_name),
                None => true,
            })
            .collect();
        let people = gallery(&tx, &taken, &options.attendees, options.in_person)?;
        let speakers: Vec<Vec<f32>> = open.iter().map(|k| prints[*k].embedding.clone()).collect();
        let gallery_prints: Vec<PersonPrints> = people.iter().map(|(_, p)| p.clone()).collect();
        for m in voiceprint::assign(&speakers, &gallery_prints, Thresholds::shipped()) {
            let key = open[m.speaker];
            let person = &people[m.person].0;
            ensure_row(&tx, meeting_id, key, options.in_person)?;
            match m.band {
                voiceprint::Band::High => {
                    tx.execute(
                        "UPDATE meeting_speakers SET display_name = ?3, person_id = ?4, match_score = ?5, suggested_person_id = NULL, color = ?6 WHERE meeting_id = ?1 AND speaker_id = ?2",
                        params![meeting_id, key, person.name, person.id, m.score, person.color],
                    )?;
                }
                voiceprint::Band::Mid => {
                    tx.execute(
                        "UPDATE meeting_speakers SET suggested_person_id = ?3, match_score = ?4 WHERE meeting_id = ?1 AND speaker_id = ?2",
                        params![meeting_id, key, person.id, m.score],
                    )?;
                }
            }
            changed = true;
        }
    }
    tx.commit()?;
    Ok(changed)
}

/// Whether a person (also "You") has a positive voiceprint learned from this meeting.
pub fn person_has_print_from(conn: &Connection, person_id: &str, meeting_id: &str) -> rusqlite::Result<bool> {
    let n: i64 = conn.query_row("SELECT COUNT(*) FROM voiceprints WHERE person_id = ?1 AND meeting_id = ?2 AND kind = 'positive'", params![person_id, meeting_id], |r| r.get(0))?;
    Ok(n > 0)
}

/// How many positive voiceprints a person (also "You") has.
pub fn positive_print_count(conn: &Connection, person_id: &str) -> rusqlite::Result<i64> {
    conn.query_row("SELECT COUNT(*) FROM voiceprints WHERE person_id = ?1 AND kind = 'positive'", params![person_id], |r| r.get(0))
}

/// Whether a key of `meeting_speakers` is a speaker told apart by voice (not the fixed "you" and "them").
pub(super) fn is_voice_key(key: &str) -> bool {
    key.starts_with("them:") || key.starts_with("speaker_")
}

/// What learning the user's own voice from a meeting did.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum YouLearned {
    /// A voice of this meeting was added.
    Added,
    /// The voice of this meeting was replaced by a newer one of the same sound.
    Updated,
    /// You already had this very voice.
    Known,
    /// A mixed recording: what was heard under the user's lines does not sound like the voice already known,
    /// so it was not added (another voice may be in those lines).
    Mismatch,
}

/// How like the user's earlier voice (the mean of the best three cosines, see [`voiceprint::similarity`]) a voice read
/// from the user's lines of a MIXED recording must be: the lines are placed by estimated times, and the other side
/// may be heard in them. The microphone of a split recording is the user alone and is not checked.
pub const YOU_MIXED_GUARD: f32 = calibrated::T_SAME;

/// Teaches the user's own voice the voice `print` read from `meeting_id`: once per meeting (a nearly identical
/// voice of the same meeting is replaced in place). With `guarded` (a mixed recording) and a voice already known
/// from other meetings, it must be at least [`YOU_MIXED_GUARD`] like it.
pub fn learn_you_print(conn: &Connection, meeting_id: &str, print: &Voiceprint, guarded: bool) -> rusqlite::Result<YouLearned> {
    ensure_you(conn)?;
    if guarded {
        let earlier: Vec<Vec<f32>> = prints_except(conn, YOU_ID, "positive", Some(meeting_id))?.into_iter().map(|p| p.embedding).collect();
        if voiceprint::similarity(&print.embedding, &earlier).is_some_and(|s| s < YOU_MIXED_GUARD) {
            return Ok(YouLearned::Mismatch);
        }
    }
    Ok(match teach(conn, YOU_ID, meeting_id, print)? {
        Taught::Added => YouLearned::Added,
        Taught::Updated => YouLearned::Updated,
        Taught::Unchanged => YouLearned::Known,
    })
}

// ---------------------------------------------------------------- the pass after a meeting

/// Where the speaker of each utterance comes from.
pub enum Source<'a> {
    /// The local worker named them; `merges` are the `(from, into)` pairs that were applied to the saved lines.
    Local { merges: &'a [(usize, usize)] },
    /// Deepgram named the saved lines; the worker only collected voiceprints.
    Deepgram,
}

/// A saved line's place in time, with Deepgram's tag.
#[derive(Debug, Clone, PartialEq)]
pub struct Span {
    pub start_ms: u64,
    pub end_ms: u64,
    pub tag: String,
}

/// Longest a line is taken to last from its text: words at 2 per second (slow
/// speech) and a second to spare. A line also ends where the next one starts.
pub(super) fn line_cap_ms(text: &str) -> u64 {
    let words = text.split_whitespace().count() as u64;
    words * 500 + 1_000
}

/// The time spans of the saved remote lines that carry a tag. Saved lines have
/// no duration: one lasts until the next remote line starts, or the time its
/// words take, whichever is shorter. `lines` are `(timestamp_ms, text, tag)`.
pub fn spans_of(lines: &[(i64, String, Option<String>)]) -> Vec<Span> {
    let mut sorted: Vec<&(i64, String, Option<String>)> = lines.iter().filter(|l| l.0 >= 0).collect();
    sorted.sort_by_key(|l| l.0);
    let mut out = Vec::new();
    for (i, (ts, text, tag)) in sorted.iter().map(|l| (l.0 as u64, &l.1, &l.2)).enumerate() {
        let Some(tag) = tag else { continue };
        let next = sorted.get(i + 1).map(|n| n.0 as u64).unwrap_or(u64::MAX);
        out.push(Span { start_ms: ts, end_ms: next.min(ts + line_cap_ms(text)), tag: tag.clone() });
    }
    out
}

/// The tag of the span that overlaps `[start_ms, end_ms]` most, when at least
/// half of the utterance lies inside spans of that tag.
pub fn tag_by_overlap(start_ms: u64, end_ms: u64, spans: &[Span]) -> Option<String> {
    let len = end_ms.saturating_sub(start_ms);
    if len == 0 {
        return None;
    }
    let mut by_tag: BTreeMap<&str, u64> = BTreeMap::new();
    for s in spans {
        let overlap = s.end_ms.min(end_ms).saturating_sub(s.start_ms.max(start_ms));
        if overlap > 0 {
            *by_tag.entry(s.tag.as_str()).or_default() += overlap;
        }
    }
    by_tag.into_iter().max_by_key(|(_, ms)| *ms).filter(|(_, ms)| *ms * 2 >= len).map(|(tag, _)| tag.to_string())
}

/// One voiceprint per speaker of the meeting, keyed by `meeting_speakers` row key.
pub fn meeting_centroids(history: &[LabelledUtterance], source: &Source, spans: &[Span], in_person: bool) -> BTreeMap<String, Voiceprint> {
    match source {
        Source::Local { merges } => {
            let merged_into: HashMap<usize, usize> = merges.iter().copied().collect();
            let by_cluster = voiceprint::centroids_by_speaker(history, |u| u.speaker.map(|c| merged_into.get(&c).copied().unwrap_or(c)));
            by_cluster.into_iter().filter_map(|(cluster, v)| speaker_key(&tag_for_cluster(cluster), in_person).map(|k| (k, v))).collect()
        }
        Source::Deepgram => {
            let by_tag = voiceprint::centroids_by_speaker(history, |u| tag_by_overlap(u.start_ms, u.end_ms, spans));
            by_tag.into_iter().filter_map(|(tag, v)| speaker_key(&tag, in_person).map(|k| (k, v))).collect()
        }
    }
}

pub(super) fn audio_is_in_person(conn: &Connection, meeting_id: &str) -> bool {
    conn.query_row("SELECT audio_mode FROM meetings WHERE id = ?1", params![meeting_id], |r| r.get::<_, String>(0)).map(|m| m == "in_person").unwrap_or(false)
}

fn remote_lines(conn: &Connection, meeting_id: &str) -> rusqlite::Result<Vec<(i64, String, Option<String>)>> {
    let mut stmt = conn.prepare("SELECT timestamp_ms, text, speaker_tag FROM transcript_segments WHERE meeting_id = ?1 AND speaker <> 'User' ORDER BY timestamp_ms")?;
    let rows = stmt.query_map(params![meeting_id], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?, r.get::<_, Option<String>>(2)?)))?;
    rows.collect()
}

/// After a meeting, with speaker memory on: stores the voiceprint of each
/// speaker (from `history`), then brings the speakers and the people in line
/// ([`reconcile`], with matching). Returns whether a speaker row changed.
pub fn process_meeting(conn: &Connection, meeting_id: &str, history: &[LabelledUtterance], source: &Source) -> rusqlite::Result<bool> {
    process_meeting_with(conn, meeting_id, history, source, &LiveOutcome::default())
}

/// [`process_meeting`] for a meeting whose speakers were also matched while it was live: what the user
/// decided on screen (accepted or rejected "John?", typed a name) is stored right after the voiceprints, so it
/// wins over the match of the whole meeting, which decides for every speaker the user did not touch.
pub fn process_meeting_with(conn: &Connection, meeting_id: &str, history: &[LabelledUtterance], source: &Source, live: &LiveOutcome) -> rusqlite::Result<bool> {
    let in_person = audio_is_in_person(conn, meeting_id);
    let spans = match source {
        Source::Deepgram => spans_of(&remote_lines(conn, meeting_id)?),
        Source::Local { .. } => Vec::new(),
    };
    let prints = meeting_centroids(history, source, &spans, in_person);
    store_meeting_prints(conn, meeting_id, &prints)?;
    let live = match source {
        Source::Local { merges } => remap_live(live, merges, in_person),
        Source::Deepgram => live.clone(),
    };
    let mut changed = apply_live_decisions(conn, meeting_id, &live, in_person)?;
    let attendees: Vec<String> = crate::calendar::apply::read_event(conn, meeting_id)
        .map(|e| e.attendees.iter().filter_map(|a| a.name.clone()).collect())
        .unwrap_or_default();
    let skip: HashSet<String> = live.typed.iter().cloned().collect();
    changed |= reconcile_skipping(conn, meeting_id, &Options { match_speakers: true, learn_names: true, in_person, attendees }, &skip)?;
    Ok(changed)
}

/// The keys of live decisions after the meeting's merges: a speaker that was merged into another is the other one now.
fn remap_live(live: &LiveOutcome, merges: &[(usize, usize)], in_person: bool) -> LiveOutcome {
    if merges.is_empty() {
        return live.clone();
    }
    let merged_into: HashMap<usize, usize> = merges.iter().copied().collect();
    let map = |key: &String| -> String {
        // A person the user made (`X1`) is no live speaker: no merge is about them.
        if super::joins::tag_of_key(key).is_some_and(|tag| tag.starts_with('X')) {
            return key.clone();
        }
        let cluster = tag_number(key);
        match merged_into.get(&cluster).and_then(|into| speaker_key(&tag_for_cluster(*into), in_person)) {
            Some(mapped) => mapped,
            None => key.clone(),
        }
    };
    LiveOutcome {
        confirmed: live.confirmed.iter().map(|(k, p)| (map(k), p.clone())).collect(),
        rejected: live.rejected.iter().map(|(k, p)| (map(k), p.clone())).collect(),
        typed: live.typed.iter().map(map).collect(),
    }
}

/// Stores what the user decided on screen during the meeting. Only these are explicit actions: a match that
/// was merely shown stores nothing (no person, no print).
/// - accepted "John?": the speaker is that person (the voice teaches them), unless the person is gone;
/// - rejected: this voice is not that person (a reject print), unless the voice has no print.
fn apply_live_decisions(conn: &Connection, meeting_id: &str, live: &LiveOutcome, in_person: bool) -> rusqlite::Result<bool> {
    let mut changed = false;
    for (key, person_id) in &live.confirmed {
        let Some(person) = person_by_id(conn, person_id)? else { continue };
        ensure_row(conn, meeting_id, key, in_person)?;
        let row = rows_of(conn, meeting_id)?.remove(key);
        // A name the user typed meanwhile stays; the person is still the person.
        let default_named = row.as_ref().is_none_or(|r| is_default_name(&r.display_name));
        link(conn, meeting_id, key, &person, default_named)?;
        changed = true;
    }
    for (key, person_id) in &live.rejected {
        if live.confirmed.iter().any(|(k, p)| k == key && p == person_id) {
            continue;
        }
        if person_by_id(conn, person_id)?.is_none() {
            continue;
        }
        if let Some(print) = meeting_prints(conn, meeting_id)?.remove(key) {
            add_reject(conn, person_id, Some(meeting_id), &print)?;
        }
    }
    Ok(changed)
}

// ---------------------------------------------------------------- your own voice

/// How long after a remote voice (and before it) the microphone is not taken to be only the user.
pub const OTHER_VOICE_PAD_MS: u64 = 600;

/// The utterances of the microphone that no remote voice overlaps (with [`OTHER_VOICE_PAD_MS`] of room on
/// both sides). Without echo cancellation (or with speakers instead of headphones) the microphone also
/// carries the remote voices, so only the time when the remote side is silent is surely the user.
pub fn clean_self_clips<'a>(you: &'a [LabelledUtterance], remote_speech: &[(u64, u64)]) -> Vec<(&'a [f32], f32)> {
    you.iter()
        .filter(|u| {
            let (start, end) = (u.start_ms.saturating_sub(OTHER_VOICE_PAD_MS), u.end_ms + OTHER_VOICE_PAD_MS);
            !remote_speech.iter().any(|&(s, e)| s < end && e > start)
        })
        .filter_map(|u| u.embedding.as_deref().map(|e| (e, u.seconds)))
        .collect()
}

/// After an online meeting: learns the user's own voice from the microphone. `you` are the utterances of the
/// microphone (with voiceprints), `remote_speech` the time spans in which the remote side spoke. Needs 10 s
/// of clean speech; adds one positive print to the person "You" (the same cap and anchors as everyone).
/// Never from an in-person meeting. Returns whether a print was added.
pub fn learn_you(conn: &Connection, meeting_id: &str, you: &[LabelledUtterance], remote_speech: &[(u64, u64)]) -> rusqlite::Result<bool> {
    if audio_is_in_person(conn, meeting_id) {
        return Ok(false);
    }
    let Some(print) = voiceprint::centroid(clean_self_clips(you, remote_speech)) else { return Ok(false) };
    ensure_you(conn)?;
    add_positive_unguarded(conn, YOU_ID, Some(meeting_id), &print)?;
    Ok(true)
}

/// The people for the live matcher of a meeting that is starting: everyone with a positive print.
pub fn live_gallery(conn: &Connection, meeting_id: &str, in_person: bool) -> rusqlite::Result<Vec<LivePerson>> {
    let attendees: Vec<String> = crate::calendar::apply::read_event(conn, meeting_id)
        .map(|e| e.attendees.iter().filter_map(|a| a.name.clone()).collect())
        .unwrap_or_default();
    Ok(gallery(conn, &HashSet::new(), &attendees, in_person)?
        .into_iter()
        .map(|(person, prints)| LivePerson { is_self: person.id == YOU_ID, id: person.id, name: person.name, color: person.color, prints })
        .collect())
}

/// After the frontend saved the meeting's speakers: names typed in the overlay
/// are resolved to people (no matching: that ran after the meeting).
pub fn after_speakers_saved(conn: &Connection, meeting_id: &str) -> rusqlite::Result<bool> {
    let in_person = audio_is_in_person(conn, meeting_id);
    reconcile(conn, meeting_id, &Options { match_speakers: false, learn_names: true, in_person, attendees: Vec::new() })
}

// ---------------------------------------------------------------- the speakers table, saved

/// What `save_meeting_speakers` must keep of the rows it replaces: the links
/// (the frontend does not know them), and the name a match gave when the
/// frontend still shows the placeholder.
#[derive(Debug, Clone)]
pub struct Kept {
    pub display_name: String,
    pub person_id: Option<String>,
    pub suggested_person_id: Option<String>,
    pub match_score: Option<f64>,
}

pub fn kept_rows(conn: &Connection, meeting_id: &str) -> rusqlite::Result<HashMap<String, (String, Kept)>> {
    if !table_has_column(conn, "meeting_speakers", "person_id") {
        return Ok(HashMap::new());
    }
    let mut stmt = conn.prepare("SELECT speaker_id, id, display_name, person_id, suggested_person_id, match_score FROM meeting_speakers WHERE meeting_id = ?1")?;
    let rows = stmt.query_map(params![meeting_id], |r| {
        Ok((
            r.get::<_, String>(0)?,
            (r.get::<_, String>(1)?, Kept { display_name: r.get(2)?, person_id: r.get(3)?, suggested_person_id: r.get(4)?, match_score: r.get(5)? }),
        ))
    })?;
    rows.collect()
}

pub(super) fn table_has_column(conn: &Connection, table: &str, column: &str) -> bool {
    conn.prepare(&format!("PRAGMA table_info({table})")).and_then(|mut s| s.query_map([], |r| r.get::<_, String>(1))?.collect::<rusqlite::Result<Vec<_>>>()).map(|cols| cols.iter().any(|c| c == column)).unwrap_or(false)
}

/// The link fields and name an incoming row (`name` for `key`, no links) ends up with.
/// - the name a match gave stays while the frontend shows the placeholder;
/// - a different name the user typed ends the link (and the old person learns a reject, see [`finish_saved_links`]).
pub fn merged_row(incoming_name: &str, kept: Option<&Kept>) -> (String, Option<String>, Option<String>, Option<f64>) {
    let Some(kept) = kept else { return (incoming_name.to_string(), None, None, None) };
    if is_default_name(incoming_name) {
        // The frontend knows the placeholder only: whatever a match set stays.
        let name = if kept.person_id.is_some() || kept.suggested_person_id.is_some() { kept.display_name.clone() } else { incoming_name.to_string() };
        return (name, kept.person_id.clone(), kept.suggested_person_id.clone(), kept.match_score);
    }
    if kept.person_id.is_some() && !kept.display_name.eq_ignore_ascii_case(incoming_name.trim()) {
        // The user named the speaker something else than the person it was linked to.
        return (incoming_name.to_string(), None, None, None);
    }
    (incoming_name.to_string(), kept.person_id.clone(), None, kept.match_score.filter(|_| kept.person_id.is_some()))
}

/// After the replacing save: speakers whose link ended because the user typed another name teach the old person a reject.
pub fn finish_saved_links(conn: &Connection, meeting_id: &str, before: &HashMap<String, (String, Kept)>, teach: bool) -> rusqlite::Result<()> {
    if before.is_empty() {
        return Ok(()); // nothing was linked (or the database has no link columns)
    }
    // The saved rows carry the frontend's color: a linked speaker keeps the color of its person.
    conn.execute(
        "UPDATE meeting_speakers SET color = (SELECT color FROM people WHERE id = meeting_speakers.person_id) WHERE meeting_id = ?1 AND person_id IS NOT NULL",
        params![meeting_id],
    )?;
    if !teach {
        return Ok(()); // speaker memory is off: the link ended and nothing is stored
    }
    let now = rows_of(conn, meeting_id)?;
    for (key, (_, kept)) in before {
        let Some(old) = kept.person_id.as_deref() else { continue };
        let still = now.get(key).and_then(|r| r.person_id.as_deref()) == Some(old);
        if !still {
            if let Some(print) = meeting_prints(conn, meeting_id)?.remove(key) {
                if person_by_id(conn, old)?.is_some() {
                    add_reject(conn, old, Some(meeting_id), &print)?;
                }
            }
        }
    }
    Ok(())
}

// ---------------------------------------------------------------- what the screens show

#[derive(Debug, Clone, Serialize)]
pub struct PersonRef {
    pub id: String,
    pub name: String,
    pub color: String,
    /// The user's own voice ("You").
    pub is_self: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct SpeakerPeople {
    pub speaker_id: String,
    pub person: Option<PersonRef>,
    /// "John?": a possible person for the speaker, with the score.
    pub suggested: Option<PersonRef>,
    pub match_score: Option<f64>,
    /// The speaker was named by the user with a name several people share (or one the voice does
    /// not fit): the people to choose from. Empty when nothing is pending.
    pub pending: Vec<Candidate>,
}

/// The people behind a meeting's speakers, for the Speakers tab and the transcript. With speaker memory
/// off the linked person still shows (its name and color are already in the meeting) but no "John?" and
/// no question about a shared name is offered.
pub fn meeting_people(conn: &Connection, enabled: bool, meeting_id: &str) -> rusqlite::Result<Vec<SpeakerPeople>> {
    if !table_has_column(conn, "meeting_speakers", "person_id") {
        return Ok(Vec::new());
    }
    let prints = meeting_prints(conn, meeting_id)?;
    let mut out = Vec::new();
    let mut rows: Vec<(String, Row)> = rows_of(conn, meeting_id)?.into_iter().collect();
    rows.sort_by(|a, b| a.0.cmp(&b.0));
    for (key, row) in rows {
        let person = row.person_id.as_deref().map(|id| person_by_id(conn, id)).transpose()?.flatten();
        let suggested = row.suggested_person_id.as_deref().filter(|_| enabled).map(|id| person_by_id(conn, id)).transpose()?.flatten();
        let score: Option<f64> = conn.query_row("SELECT match_score FROM meeting_speakers WHERE id = ?1", params![row.id], |r| r.get(0))?;
        let mut pending = Vec::new();
        if enabled && person.is_none() && !is_default_name(&row.display_name) {
            if let Some(print) = prints.get(&key) {
                let candidates = candidates_for_name(conn, &row.display_name, Some(print), Some(meeting_id))?;
                if !candidates.is_empty() {
                    pending = candidates;
                }
            }
        }
        let to_ref = |p: Person| PersonRef { is_self: p.id == YOU_ID, id: p.id, name: p.name, color: p.color };
        out.push(SpeakerPeople { speaker_id: key, person: person.map(to_ref), suggested: suggested.map(to_ref), match_score: score, pending });
    }
    Ok(out)
}

// ---------------------------------------------------------------- the People page

/// The numbers behind a person's voice confidence (see [`voiceprint::confidence`]).
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct ConfidenceParts {
    /// Positive prints.
    pub samples: usize,
    /// Seconds of speech that count (each print at most 60 s).
    pub seconds: f32,
    /// 0 to 100: how well the prints agree with each other; none under two prints.
    pub agreement: Option<f32>,
}

#[derive(Debug, Clone, Serialize)]
pub struct PersonInfo {
    pub id: String,
    pub name: String,
    pub color: String,
    /// The user's own voice: listed first, learned from the microphone of online meetings, not renamable,
    /// mergeable or forgettable alone.
    pub is_self: bool,
    /// 2, 3... for people who share a name with an earlier person; none for the first.
    pub suffix: Option<u32>,
    /// Meetings the person was in. For "You": the meetings the user's voice was learned from, and the ones where
    /// the user spoke (lines of "User").
    pub meetings: i64,
    /// Start time of the last meeting the person was in.
    pub last_heard: Option<String>,
    pub positive_prints: i64,
    pub seconds: f64,
    /// 0 to 100: how well NexQ knows the voice (see [`voiceprint::confidence`]).
    pub confidence: u8,
    pub confidence_parts: ConfidenceParts,
    /// When the person was added.
    pub created_at: Option<String>,
}

/// The ids of the meetings the user's own voice belongs to: where a voice of the user was learned, and where the
/// user spoke (a visible line of "User"). "You" is never written to `meeting_speakers.person_id`.
fn you_meeting_ids(conn: &Connection) -> rusqlite::Result<Vec<String>> {
    let mut stmt = conn.prepare(
        "SELECT m.id FROM meetings m
         WHERE m.id IN (SELECT meeting_id FROM voiceprints WHERE person_id = ?1 AND kind = 'positive' AND meeting_id IS NOT NULL)
            OR m.id IN (SELECT meeting_id FROM transcript_segments WHERE speaker = 'User' AND hidden = 0)
         ORDER BY m.start_time DESC",
    )?;
    let rows = stmt.query_map(params![YOU_ID], |r| r.get::<_, String>(0))?;
    rows.collect()
}

/// A person's positive prints with their seconds, for the confidence.
fn positive_prints_with_seconds(conn: &Connection, person_id: &str) -> rusqlite::Result<Vec<(Vec<f32>, f32)>> {
    let mut stmt = conn.prepare("SELECT embedding, seconds FROM voiceprints WHERE person_id = ?1 AND kind = 'positive' ORDER BY id")?;
    let rows = stmt.query_map(params![person_id], |r| Ok((r.get::<_, Vec<u8>>(0)?, r.get::<_, f64>(1)?)))?;
    let mut out = Vec::new();
    for row in rows {
        let (blob, seconds) = row?;
        if let Some(embedding) = voiceprint::from_blob(&blob) {
            out.push((embedding, seconds as f32));
        }
    }
    Ok(out)
}

/// How well NexQ knows a person's voice.
pub fn person_confidence(conn: &Connection, person_id: &str) -> rusqlite::Result<voiceprint::Confidence> {
    let prints = positive_prints_with_seconds(conn, person_id)?;
    let borrowed: Vec<(&[f32], f32)> = prints.iter().map(|(e, s)| (e.as_slice(), *s)).collect();
    Ok(voiceprint::confidence(&borrowed))
}

pub fn list_people(conn: &Connection) -> rusqlite::Result<Vec<PersonInfo>> {
    let mut seen: HashMap<String, u32> = HashMap::new();
    let mut out = Vec::new();
    let mut people: Vec<(Person, Option<String>)> = {
        let mut stmt = conn.prepare("SELECT id, name, color, created_at FROM people ORDER BY created_at, id")?;
        let rows = stmt.query_map([], |r| Ok((Person { id: r.get(0)?, name: r.get(1)?, color: r.get(2)? }, r.get::<_, Option<String>>(3)?)))?;
        rows.collect::<rusqlite::Result<Vec<_>>>()?
    };
    people.sort_by_key(|(p, _)| p.id != YOU_ID); // "You" first (a stable sort keeps the rest in order)
    for (p, created_at) in people {
        let nth = if p.id == YOU_ID { 1 } else { *seen.entry(p.name.trim().to_lowercase()).and_modify(|n| *n += 1).or_insert(1) };
        let (meetings, last): (i64, Option<String>) = if p.id == YOU_ID {
            let ids = you_meeting_ids(conn)?;
            let last = match ids.first() {
                Some(id) => conn.query_row("SELECT start_time FROM meetings WHERE id = ?1", params![id], |r| r.get(0)).optional()?,
                None => None,
            };
            (ids.len() as i64, last)
        } else {
            conn.query_row(
                "SELECT COUNT(DISTINCT s.meeting_id), MAX(m.start_time) FROM meeting_speakers s JOIN meetings m ON m.id = s.meeting_id WHERE s.person_id = ?1",
                params![p.id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )?
        };
        let (positive_prints, seconds): (i64, f64) =
            conn.query_row("SELECT COUNT(*), COALESCE(SUM(seconds), 0) FROM voiceprints WHERE person_id = ?1 AND kind = 'positive'", params![p.id], |r| Ok((r.get(0)?, r.get(1)?)))?;
        let confidence = person_confidence(conn, &p.id)?;
        out.push(PersonInfo {
            suffix: (nth > 1).then_some(nth),
            is_self: p.id == YOU_ID,
            id: p.id,
            name: p.name,
            color: p.color,
            meetings,
            last_heard: last,
            positive_prints,
            seconds,
            confidence: confidence.percent,
            confidence_parts: ConfidenceParts { samples: confidence.samples, seconds: confidence.seconds, agreement: confidence.agreement },
            created_at,
        });
    }
    Ok(out)
}

#[derive(Debug, Clone, Serialize)]
pub struct PersonMeeting {
    pub meeting_id: String,
    pub title: String,
    pub start_time: String,
    pub duration_ms: Option<i64>,
    /// The person's name in that meeting ("Speaker 2", "Lucia").
    pub speaker_label: Option<String>,
    /// How long the person talked in that meeting.
    pub talk_ms: Option<i64>,
    /// A voice of this person was learned from this meeting.
    pub voice_learned: bool,
}

/// The meetings of a person. For "You": the meetings the user's voice was learned from, and the ones where the user
/// spoke.
pub fn person_meetings(conn: &Connection, person_id: &str) -> rusqlite::Result<Vec<PersonMeeting>> {
    let learned = |meeting_id: &str| person_has_print_from(conn, person_id, meeting_id);
    let seconds_to_ms = |s: Option<i64>| s.map(|s| s * 1000);
    let mut out = Vec::new();
    if person_id == YOU_ID {
        for id in you_meeting_ids(conn)? {
            let (title, start_time, duration): (String, String, Option<i64>) =
                conn.query_row("SELECT title, start_time, duration_seconds FROM meetings WHERE id = ?1", params![id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?;
            let row: Option<(String, i64)> = conn
                .query_row("SELECT display_name, COALESCE(talk_time_ms, 0) FROM meeting_speakers WHERE meeting_id = ?1 AND speaker_id = ?2", params![id, YOU_ID], |r| Ok((r.get(0)?, r.get(1)?)))
                .optional()?;
            out.push(PersonMeeting {
                voice_learned: learned(&id)?,
                meeting_id: id,
                title,
                start_time,
                duration_ms: seconds_to_ms(duration),
                speaker_label: Some(row.as_ref().map(|r| r.0.clone()).unwrap_or_else(|| YOU_NAME.to_string())),
                talk_ms: row.map(|r| r.1).filter(|t| *t > 0),
            });
        }
        return Ok(out);
    }
    let mut stmt = conn.prepare(
        "SELECT m.id, m.title, m.start_time, m.duration_seconds, MIN(s.display_name), MAX(COALESCE(s.talk_time_ms, 0))
         FROM meeting_speakers s JOIN meetings m ON m.id = s.meeting_id WHERE s.person_id = ?1 GROUP BY m.id ORDER BY m.start_time DESC",
    )?;
    let rows = stmt
        .query_map(params![person_id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?, r.get::<_, Option<i64>>(3)?, r.get::<_, Option<String>>(4)?, r.get::<_, i64>(5)?)))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    for (id, title, start_time, duration, label, talk) in rows {
        out.push(PersonMeeting { voice_learned: learned(&id)?, meeting_id: id, title, start_time, duration_ms: seconds_to_ms(duration), speaker_label: label, talk_ms: Some(talk).filter(|t| *t > 0) });
    }
    Ok(out)
}

/// Renames a person, and the meeting speakers linked to them.
pub fn rename_person(conn: &Connection, person_id: &str, name: &str) -> rusqlite::Result<bool> {
    let name = name.trim();
    if name.is_empty() || person_id == YOU_ID || is_you_name(name) {
        return Ok(false); // "You" keeps its name, and nobody else takes it
    }
    let tx = conn.unchecked_transaction()?;
    let changed = tx.execute("UPDATE people SET name = ?2, updated_at = ?3 WHERE id = ?1", params![person_id, name, now()])?;
    tx.execute("UPDATE meeting_speakers SET display_name = ?2 WHERE person_id = ?1", params![person_id, name])?;
    tx.commit()?;
    Ok(changed > 0)
}

/// Merges `from` into `into`: the prints and the links move (the meetings of `from` take
/// the name and color of `into`), `from` goes.
pub fn merge_people(conn: &Connection, from: &str, into: &str) -> rusqlite::Result<bool> {
    if from == into || from == YOU_ID || into == YOU_ID || person_by_id(conn, from)?.is_none() || person_by_id(conn, into)?.is_none() {
        return Ok(false);
    }
    let tx = conn.unchecked_transaction()?;
    let moving: Vec<(Vec<u8>, f64, Option<String>)> = {
        let mut stmt = tx.prepare("SELECT embedding, seconds, meeting_id FROM voiceprints WHERE person_id = ?1 AND kind = 'positive' ORDER BY id")?;
        let rows = stmt.query_map(params![from], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?.collect::<rusqlite::Result<Vec<_>>>()?;
        rows
    };
    for (blob, seconds, meeting) in moving {
        if let Some(embedding) = voiceprint::from_blob(&blob) {
            add_positive(&tx, into, meeting.as_deref(), &Voiceprint { embedding, seconds: seconds as f32 })?;
        }
    }
    // The meetings of `from` now say who they are: the name and the color of `into`.
    let target = person_by_id(&tx, into)?.expect("checked above");
    tx.execute("UPDATE meeting_speakers SET person_id = ?2, display_name = ?3, color = ?4 WHERE person_id = ?1", params![from, into, target.name, target.color])?;
    tx.execute("UPDATE meeting_speakers SET suggested_person_id = ?2 WHERE suggested_person_id = ?1", params![from, into])?;
    tx.execute("DELETE FROM voiceprints WHERE person_id = ?1", params![from])?;
    forget_undo_records_of(&tx, from)?; // an undo would bring `from` back, or give a voice to a person that is gone
    tx.execute("DELETE FROM people WHERE id = ?1", params![from])?;
    tx.commit()?;
    Ok(true)
}

/// Forgets one person: the person and their prints go, the links end. Names
/// already written to meetings stay.
pub fn forget_person(conn: &Connection, person_id: &str) -> rusqlite::Result<bool> {
    if person_id == YOU_ID {
        return Ok(false); // only "Forget everyone" removes the user's own voice
    }
    let tx = conn.unchecked_transaction()?;
    tx.execute("DELETE FROM voiceprints WHERE person_id = ?1", params![person_id])?;
    tx.execute("UPDATE meeting_speakers SET person_id = NULL, match_score = NULL, color = NULL WHERE person_id = ?1", params![person_id])?;
    tx.execute("UPDATE meeting_speakers SET suggested_person_id = NULL, match_score = NULL WHERE suggested_person_id = ?1", params![person_id])?;
    forget_undo_records(&tx)?; // an undo would bring the person's voice back
    let gone = tx.execute("DELETE FROM people WHERE id = ?1", params![person_id])?;
    tx.commit()?;
    Ok(gone > 0)
}

/// Forgets everyone: every person, voiceprint and per-meeting voiceprint, and
/// every link. Names already written to meetings stay.
pub fn forget_everyone(conn: &Connection) -> rusqlite::Result<()> {
    let tx = conn.unchecked_transaction()?;
    tx.execute("DELETE FROM voiceprints", [])?;
    tx.execute("DELETE FROM meeting_speaker_prints", [])?;
    if table_exists(&tx, "meeting_speaker_voice") {
        tx.execute("DELETE FROM meeting_speaker_voice", [])?;
    }
    forget_undo_records(&tx)?;
    tx.execute("DELETE FROM people", [])?;
    tx.execute("UPDATE meeting_speakers SET color = NULL WHERE person_id IS NOT NULL", [])?;
    tx.execute("UPDATE meeting_speakers SET person_id = NULL, suggested_person_id = NULL, match_score = NULL WHERE person_id IS NOT NULL OR suggested_person_id IS NOT NULL OR match_score IS NOT NULL", [])?;
    tx.commit()
}

#[cfg(test)]
mod tests;
