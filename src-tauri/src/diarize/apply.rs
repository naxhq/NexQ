//! "Recognize people": what the user decided in the review, applied, and taken back.
//!
//! This is the only place where "Recognize people" creates people, names speakers and teaches other people's
//! voices, and it does so only for the speakers the user confirmed. Everything is one transaction, and the state
//! it started from (the meeting's speaker rows, voices and lines it touches, and the voiceprints of the people it
//! touches) is stored with an undo id, so [`undo`] puts it all back, including merged lines and the removed
//! speaker row.

use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use uuid::Uuid;

use super::memory::{self, Person, Taught, YOU_ID};
use super::review;
use super::voiceprint::{self, Voiceprint};
use crate::jobs::store::{self as jobs_store, JobKind, JobStatus};
use crate::user_error::UserError;

/// What the user decided for one speaker of the review.
#[derive(Debug, Clone, Deserialize, PartialEq)]
pub struct ReviewDecision {
    pub speaker_id: String,
    #[serde(flatten)]
    pub action: Action,
}

#[derive(Debug, Clone, Deserialize, PartialEq)]
#[serde(tag = "action", rename_all = "snake_case")]
pub enum Action {
    /// The speaker is this person: link, rename to the person, teach this meeting's voice.
    Person { person_id: String },
    /// The speaker is somebody new, with this name: a person is made (also when the name exists: the user said it is
    /// somebody else), linked, and taught.
    New { name: String },
    /// The speaker is the other speaker of this meeting: its lines go to that one, the voices are combined.
    MergeSpeaker { into_speaker_id: String },
    /// Nothing changes.
    Skip,
}

/// What applying did.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct Applied {
    /// Takes it all back (`undo`). Empty when nothing was changed.
    pub undo_id: String,
    /// Speakers that got a person's name.
    pub renamed: usize,
    /// People made.
    pub created: usize,
    /// Voices taught to people (also "You").
    pub learned: usize,
    /// Speakers merged into another.
    pub merged: usize,
}

// ---------------------------------------------------------------- what is kept to undo

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
struct PrintSnap {
    id: i64,
    person_id: String,
    embedding: Vec<f32>,
    seconds: f64,
    meeting_id: Option<String>,
    kind: String,
    is_anchor: i64,
    created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
struct RowSnap {
    id: String,
    speaker_id: String,
    display_name: String,
    source: String,
    color: Option<String>,
    segment_count: i64,
    word_count: i64,
    talk_time_ms: i64,
    person_id: Option<String>,
    suggested_person_id: Option<String>,
    match_score: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
struct MeetingPrintSnap {
    speaker_id: String,
    embedding: Vec<f32>,
    seconds: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
struct VoiceSnap {
    speaker_id: String,
    method: String,
    lines_sig: String,
    reason_code: Option<String>,
    reason_params: Option<String>,
    created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
struct LineSnap {
    id: String,
    speaker_id: Option<String>,
    speaker_tag: Option<String>,
}

/// A line the user gave to a speaker by hand, as it was before a merge moved it with the speaker.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
struct KeySnap {
    id: String,
    key: String,
}

/// The state before an apply, as far as it changed.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
struct UndoPayload {
    created_people: Vec<String>,
    added_prints: Vec<i64>,
    removed_prints: Vec<PrintSnap>,
    changed_prints: Vec<PrintSnap>,
    rows: Vec<RowSnap>,
    meeting_prints: Vec<MeetingPrintSnap>,
    voices: Vec<VoiceSnap>,
    lines: Vec<LineSnap>,
    /// Lines given to a merged speaker by hand: they went with it (the key they hold was theirs before).
    #[serde(default)]
    keys: Vec<KeySnap>,
    /// The people whose voices the apply looked at (to read them again for `check`).
    #[serde(default)]
    people: Vec<String>,
    /// What the meeting looked like when the apply ended ([`checksum`]): an undo only goes on when it is still so.
    #[serde(default)]
    check: String,
}

fn print_snaps(conn: &Connection, people: &HashSet<String>) -> rusqlite::Result<BTreeMap<i64, PrintSnap>> {
    let mut stmt = conn.prepare("SELECT id, person_id, embedding, seconds, meeting_id, kind, is_anchor, created_at FROM voiceprints WHERE person_id = ?1")?;
    let mut out = BTreeMap::new();
    for person in people {
        let rows = stmt.query_map(params![person], |r| {
            Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?, r.get::<_, Vec<u8>>(2)?, r.get::<_, f64>(3)?, r.get::<_, Option<String>>(4)?, r.get::<_, String>(5)?, r.get::<_, i64>(6)?, r.get::<_, String>(7)?))
        })?;
        for row in rows {
            let (id, person_id, blob, seconds, meeting_id, kind, is_anchor, created_at) = row?;
            if let Some(embedding) = voiceprint::from_blob(&blob) {
                out.insert(id, PrintSnap { id, person_id, embedding, seconds, meeting_id, kind, is_anchor, created_at });
            }
        }
    }
    Ok(out)
}

fn insert_print(conn: &Connection, p: &PrintSnap) -> rusqlite::Result<()> {
    conn.execute(
        "INSERT OR REPLACE INTO voiceprints (id, person_id, embedding, seconds, meeting_id, kind, is_anchor, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        params![p.id, p.person_id, voiceprint::to_blob(&p.embedding), p.seconds, p.meeting_id, p.kind, p.is_anchor, p.created_at],
    )?;
    Ok(())
}

fn row_snaps(conn: &Connection, meeting_id: &str) -> rusqlite::Result<Vec<RowSnap>> {
    let mut stmt = conn.prepare(
        "SELECT id, speaker_id, display_name, source, color, COALESCE(segment_count, 0), COALESCE(word_count, 0), COALESCE(talk_time_ms, 0), person_id, suggested_person_id, match_score
         FROM meeting_speakers WHERE meeting_id = ?1 ORDER BY speaker_id",
    )?;
    let rows = stmt.query_map(params![meeting_id], |r| {
        Ok(RowSnap {
            id: r.get(0)?,
            speaker_id: r.get(1)?,
            display_name: r.get(2)?,
            source: r.get(3)?,
            color: r.get(4)?,
            segment_count: r.get(5)?,
            word_count: r.get(6)?,
            talk_time_ms: r.get(7)?,
            person_id: r.get(8)?,
            suggested_person_id: r.get(9)?,
            match_score: r.get(10)?,
        })
    })?;
    rows.collect()
}

fn voice_snaps(conn: &Connection, meeting_id: &str) -> rusqlite::Result<Vec<VoiceSnap>> {
    let mut stmt = conn.prepare("SELECT speaker_id, method, lines_sig, reason_code, reason_params, created_at FROM meeting_speaker_voice WHERE meeting_id = ?1 ORDER BY speaker_id")?;
    let rows = stmt.query_map(params![meeting_id], |r| {
        Ok(VoiceSnap { speaker_id: r.get(0)?, method: r.get(1)?, lines_sig: r.get(2)?, reason_code: r.get(3)?, reason_params: r.get(4)?, created_at: r.get(5)? })
    })?;
    rows.collect()
}

// ---------------------------------------------------------------- applying

/// The diarization tag of a speaker key: `them:S3` and `speaker_2` are both "S3", and `manual_X1` (a person the user
/// made for a line, in person) is "X1".
fn tag_of_key(key: &str) -> Option<String> {
    if let Some(tag) = key.strip_prefix("manual_") {
        return Some(tag.to_string());
    }
    match key.strip_prefix("them:") {
        Some(tag) => Some(tag.to_string()),
        None => key.strip_prefix("speaker_")?.parse::<u32>().ok().map(|n| format!("S{}", n + 1)),
    }
}

/// Whether `key` is a speaker of the meeting (a row, or a voice).
fn speaker_exists(conn: &Connection, meeting_id: &str, key: &str) -> rusqlite::Result<bool> {
    let n: i64 = conn.query_row(
        "SELECT (SELECT COUNT(*) FROM meeting_speakers WHERE meeting_id = ?1 AND speaker_id = ?2) + (SELECT COUNT(*) FROM meeting_speaker_prints WHERE meeting_id = ?1 AND speaker_id = ?2)",
        params![meeting_id, key],
        |r| r.get(0),
    )?;
    Ok(n > 0)
}

/// Retags the lines of `from` to `into` in the transcript in use (the other versions are left as they are; lines the
/// user gave another speaker, and the user's own, are left too). The lines as they were go to `undo`: the first state
/// of a line only, so that a line merged twice (A into B, then B into C) goes back to A.
fn retag_lines(conn: &Connection, meeting_id: &str, from: &str, into: &str, in_person: bool, undo: &mut UndoPayload) -> rusqlite::Result<()> {
    let (Some(from_tag), Some(into_tag)) = (tag_of_key(from), tag_of_key(into)) else { return Ok(()) };
    let Some(version) = crate::db::transcript_versions::active_id(conn, meeting_id) else { return Ok(()) };
    let lines: Vec<LineSnap> = {
        let mut stmt = conn.prepare(&format!(
            "SELECT id, speaker_id, speaker_tag FROM transcript_segments
             WHERE meeting_id = ?1 AND version_id = ?3 AND speaker_tag = ?2 AND NOT {} AND speaker <> 'User' AND COALESCE(speaker_id, '') <> 'you'",
            crate::db::transcript::hand_set_sql(conn, "")
        ))?;
        let rows = stmt.query_map(params![meeting_id, from_tag, version], |r| Ok(LineSnap { id: r.get(0)?, speaker_id: r.get(1)?, speaker_tag: r.get(2)? }))?;
        rows.collect::<rusqlite::Result<Vec<_>>>()?
    };
    for line in &lines {
        let speaker_id = in_person.then_some(into);
        conn.execute("UPDATE transcript_segments SET speaker_tag = ?2, speaker_id = COALESCE(?3, speaker_id) WHERE id = ?1", params![line.id, into_tag, speaker_id])?;
    }
    let known: HashSet<String> = undo.lines.iter().map(|l| l.id.clone()).collect();
    undo.lines.extend(lines.into_iter().filter(|l| !known.contains(&l.id)));
    // A line the user gave to `from` by hand is a line of `from`: when the two become one person, it goes with them
    // (the line itself, and what it was saved with, are not touched).
    let given: Vec<String> = if crate::db::transcript_versions::keyed(conn) {
        let mut stmt = conn.prepare("SELECT id FROM transcript_segments WHERE meeting_id = ?1 AND version_id = ?3 AND edited_speaker_key = ?2")?;
        let rows = stmt.query_map(params![meeting_id, from, version], |r| r.get::<_, String>(0))?;
        rows.collect::<rusqlite::Result<Vec<_>>>()?
    } else {
        Vec::new()
    };
    let known: HashSet<String> = undo.keys.iter().map(|k| k.id.clone()).collect();
    for id in given {
        conn.execute("UPDATE transcript_segments SET edited_speaker_key = ?2 WHERE id = ?1", params![id, into])?;
        if !known.contains(&id) {
            undo.keys.push(KeySnap { id, key: from.to_string() });
        }
    }
    Ok(())
}

/// Merges speaker `from` into `into` in a saved meeting: the lines of `from` are retagged to `into`, the row of
/// `from` goes (its talk adds to `into`'s), and the two voices become one (seconds-weighted).
fn merge_speaker(conn: &Connection, meeting_id: &str, from: &str, into: &str, in_person: bool, undo: &mut UndoPayload) -> rusqlite::Result<()> {
    let prints = memory::meeting_prints(conn, meeting_id)?;
    let combined = match (prints.get(from), prints.get(into)) {
        (Some(a), Some(b)) => Some(voiceprint::merge_prints(b, a)),
        (Some(only), None) | (None, Some(only)) => Some(only.clone()),
        (None, None) => None,
    };
    memory::forget_meeting_print(conn, meeting_id, from)?;
    if let Some(print) = combined {
        memory::store_meeting_prints(conn, meeting_id, &BTreeMap::from([(into.to_string(), print)]))?;
    }
    retag_lines(conn, meeting_id, from, into, in_person, undo)?;
    let gone: Option<(i64, i64, i64)> = conn
        .query_row(
            "SELECT COALESCE(segment_count, 0), COALESCE(word_count, 0), COALESCE(talk_time_ms, 0) FROM meeting_speakers WHERE meeting_id = ?1 AND speaker_id = ?2",
            params![meeting_id, from],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()?;
    if let Some((segments, words, talk)) = gone {
        let into_has_row: i64 = conn.query_row("SELECT COUNT(*) FROM meeting_speakers WHERE meeting_id = ?1 AND speaker_id = ?2", params![meeting_id, into], |r| r.get(0))?;
        if into_has_row > 0 {
            conn.execute(
                "UPDATE meeting_speakers SET segment_count = COALESCE(segment_count, 0) + ?3, word_count = COALESCE(word_count, 0) + ?4, talk_time_ms = COALESCE(talk_time_ms, 0) + ?5 WHERE meeting_id = ?1 AND speaker_id = ?2",
                params![meeting_id, into, segments, words, talk],
            )?;
            conn.execute("DELETE FROM meeting_speakers WHERE meeting_id = ?1 AND speaker_id = ?2", params![meeting_id, from])?;
        } else {
            // `into` has a voice and no row: the row of `from` (its name and person) becomes the row of `into`.
            conn.execute("UPDATE meeting_speakers SET speaker_id = ?3 WHERE meeting_id = ?1 AND speaker_id = ?2", params![meeting_id, from, into])?;
            let name: String = conn.query_row("SELECT display_name FROM meeting_speakers WHERE meeting_id = ?1 AND speaker_id = ?2", params![meeting_id, into], |r| r.get(0))?;
            if memory::is_default_name(&name) {
                conn.execute("UPDATE meeting_speakers SET display_name = ?3 WHERE meeting_id = ?1 AND speaker_id = ?2", params![meeting_id, into, memory::default_name_of(into)])?;
            }
        }
    }
    // The merged voice was read from this very transcript: a later run need not read it again.
    if let Ok(facts) = super::past::load_facts(conn, meeting_id, None) {
        review::set_voice_record(conn, meeting_id, into, &review::lines_sig(&facts, into), None)?;
    }
    Ok(())
}

/// Applies the user's decisions for the speakers of a past meeting, all or nothing. Merges come first (so a person
/// learns the combined voice), then the names. Returns what was done, with the id that takes it back.
///
/// Refused while a speakers job is queued or running for the meeting. The check is made inside the transaction, and
/// a job is queued under the same database lock, so the two cannot overlap.
pub fn apply(conn: &Connection, meeting_id: &str, decisions: &[ReviewDecision]) -> Result<Applied, UserError> {
    if !review::ready(conn) {
        return Err(UserError::new("speakers.reviewNotReady"));
    }
    let in_person = memory::audio_is_in_person(conn, meeting_id);
    let tx = conn.unchecked_transaction().map_err(UserError::db_write)?;
    if speakers_job_open(&tx, meeting_id) {
        return Err(UserError::new("speakers.alreadyRunning"));
    }
    let result = apply_in(&tx, meeting_id, decisions, in_person).map_err(UserError::db_write)?;
    tx.commit().map_err(UserError::db_write)?;
    Ok(result)
}

fn apply_in(conn: &Connection, meeting_id: &str, decisions: &[ReviewDecision], in_person: bool) -> rusqlite::Result<Applied> {
    let people_before: HashSet<String> = memory::all_people(conn)?.into_iter().map(|p| p.id).collect();
    let rows_before = row_snaps(conn, meeting_id)?;
    // The people whose voices may change: the ones chosen, and the ones the speakers are linked to now (a speaker
    // renamed to somebody else teaches the old person that this voice is not theirs).
    let mut touched: HashSet<String> = rows_before.iter().filter_map(|r| r.person_id.clone()).collect();
    for d in decisions {
        if let Action::Person { person_id } = &d.action {
            touched.insert(person_id.clone());
        }
    }
    touched.insert(YOU_ID.to_string());
    let prints_before = print_snaps(conn, &touched)?;
    let mut undo = UndoPayload {
        rows: rows_before.clone(),
        meeting_prints: memory::meeting_prints(conn, meeting_id)?.into_iter().map(|(k, v)| MeetingPrintSnap { speaker_id: k, embedding: v.embedding, seconds: v.seconds as f64 }).collect(),
        voices: voice_snaps(conn, meeting_id)?,
        ..Default::default()
    };
    // A speaker whose lines were all given to others by hand has nobody left to name: its decisions are ignored.
    let emptied = super::past::load_facts(conn, meeting_id, None).map(|f| review::emptied_by_moves(&f)).unwrap_or_default();
    let names_before: HashMap<String, String> = rows_before.iter().map(|r| (r.speaker_id.clone(), r.display_name.clone())).collect();
    let mut applied = Applied::default();

    // 1. Merges, in the order given. A speaker already merged away is skipped; a target merged away is followed.
    let mut merged_into: HashMap<String, String> = HashMap::new();
    for d in decisions {
        let Action::MergeSpeaker { into_speaker_id } = &d.action else { continue };
        let from = d.speaker_id.as_str();
        let mut into = into_speaker_id.as_str();
        let mut hops = 0;
        while let Some(next) = merged_into.get(into) {
            into = next;
            hops += 1;
            if hops > 16 {
                break;
            }
        }
        if emptied.contains(from) || emptied.contains(into) || from == into || from == YOU_ID || into == YOU_ID || merged_into.contains_key(from) || !speaker_exists(conn, meeting_id, from)? || !speaker_exists(conn, meeting_id, into)? {
            continue;
        }
        merge_speaker(conn, meeting_id, from, into, in_person, &mut undo)?;
        merged_into.insert(from.to_string(), into.to_string());
        applied.merged += 1;
    }

    // 2. Names.
    let mut linked = 0usize;
    for d in decisions {
        let key = d.speaker_id.as_str();
        if emptied.contains(key) || merged_into.contains_key(key) || key == YOU_ID || !speaker_exists(conn, meeting_id, key)? {
            continue;
        }
        let person: Option<(Person, bool)> = match &d.action {
            Action::Person { person_id } => memory::person_by_id(conn, person_id)?.map(|p| (p, false)),
            Action::New { name } => {
                let name = name.trim();
                if name.is_empty() {
                    None
                } else if memory::is_you_name(name) {
                    memory::ensure_you(conn)?;
                    memory::person_by_id(conn, YOU_ID)?.map(|p| (p, false))
                } else {
                    Some((memory::create_person(conn, name, Some(meeting_id))?, true))
                }
            }
            Action::MergeSpeaker { .. } | Action::Skip => None,
        };
        let Some((person, created)) = person else { continue };
        memory::ensure_row(conn, meeting_id, key, in_person)?;
        if created {
            applied.created += 1;
        }
        let taught = memory::link(conn, meeting_id, key, &person, true)?;
        // The user confirmed it: it is no longer a match NexQ made on its own.
        conn.execute("UPDATE meeting_speakers SET match_score = NULL WHERE meeting_id = ?1 AND speaker_id = ?2", params![meeting_id, key])?;
        linked += 1;
        if names_before.get(key).is_none_or(|n| *n != person.name) {
            applied.renamed += 1;
        }
        if matches!(taught, Some(Taught::Added | Taught::Updated)) {
            applied.learned += 1;
        }
    }

    if linked + applied.merged == 0 {
        return Ok(applied);
    }

    // What changed in the voiceprints.
    undo.created_people = memory::all_people(conn)?.into_iter().map(|p| p.id).filter(|id| !people_before.contains(id)).collect();
    let mut after_people = touched.clone();
    after_people.extend(undo.created_people.iter().cloned());
    let prints_after = print_snaps(conn, &after_people)?;
    for (id, before) in &prints_before {
        match prints_after.get(id) {
            None => undo.removed_prints.push(before.clone()),
            Some(after) if after != before => undo.changed_prints.push(before.clone()),
            Some(_) => {}
        }
    }
    undo.added_prints = prints_after.keys().filter(|id| !prints_before.contains_key(id)).copied().collect();

    let id = Uuid::new_v4().to_string();
    // Only the newest apply of a meeting can be taken back: an older one would put back what this one changed.
    conn.execute("DELETE FROM recognize_undo WHERE meeting_id = ?1", params![meeting_id])?;
    undo.people = after_people.iter().cloned().collect::<BTreeSet<_>>().into_iter().collect();
    undo.check = checksum(conn, meeting_id, &undo)?;
    let payload = serde_json::to_string(&undo).map_err(|e| rusqlite::Error::ToSqlConversionFailure(Box::new(e)))?;
    conn.execute("DELETE FROM recognize_undo WHERE created_at < ?1", params![(chrono::Utc::now() - chrono::Duration::days(14)).to_rfc3339()])?;
    conn.execute("INSERT INTO recognize_undo (id, meeting_id, payload, created_at) VALUES (?1, ?2, ?3, ?4)", params![id, meeting_id, payload, memory::now()])?;
    applied.undo_id = id;
    Ok(applied)
}

/// A speakers job is queued or running for the meeting (its result is not final yet).
pub fn speakers_job_open(conn: &Connection, meeting_id: &str) -> bool {
    jobs_store::list_open(conn)
        .map(|jobs| jobs.iter().any(|j| j.kind == JobKind::Speakers && j.meeting_id.as_deref() == Some(meeting_id) && matches!(j.status, JobStatus::Queued | JobStatus::Running)))
        .unwrap_or(false)
}

/// A fingerprint of everything an apply touched, as it is now: the speaker rows, the voices and the lines of the
/// meeting, the voices the apply added, replaced or removed, and the people it made (their name, voices and links to
/// other meetings). When it differs from the one taken at the end of the apply, something changed since.
fn checksum(conn: &Connection, meeting_id: &str, undo: &UndoPayload) -> rusqlite::Result<String> {
    let mut h = Sha256::new();
    let mut put = |tag: &str, bytes: &[u8]| {
        h.update(tag.as_bytes());
        h.update((bytes.len() as u64).to_le_bytes());
        h.update(bytes);
    };
    put("rows", serde_json::to_string(&row_snaps(conn, meeting_id)?).unwrap_or_default().as_bytes());
    for (key, print) in memory::meeting_prints(conn, meeting_id)? {
        put("mp", key.as_bytes());
        put("mpe", &voiceprint::to_blob(&print.embedding));
        put("mps", &(print.seconds as f64).to_le_bytes());
    }
    {
        let key = if crate::db::transcript_versions::keyed(conn) { "COALESCE(edited_speaker_key, '')" } else { "''" };
        let mut stmt = conn.prepare(&format!(
            "SELECT id, COALESCE(speaker_id, ''), COALESCE(speaker_tag, ''), edited_speaker IS NOT NULL, {key} FROM transcript_segments WHERE meeting_id = ?1 ORDER BY id"
        ))?;
        let rows = stmt.query_map(params![meeting_id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?, r.get::<_, i64>(3)?, r.get::<_, String>(4)?)))?;
        for row in rows {
            let (id, speaker_id, tag, edited, key) = row?;
            put("line", format!("{id}|{speaker_id}|{tag}|{edited}|{key}").as_bytes());
        }
    }
    let watched: BTreeSet<i64> = undo.added_prints.iter().copied().chain(undo.changed_prints.iter().chain(&undo.removed_prints).map(|p| p.id)).collect();
    let people: HashSet<String> = undo.people.iter().cloned().collect();
    let now = print_snaps(conn, &people)?;
    for id in &watched {
        match now.get(id) {
            Some(p) => {
                put("pr", format!("{id}|{}|{}|{:?}", p.person_id, p.seconds, p.meeting_id).as_bytes());
                put("pre", &voiceprint::to_blob(&p.embedding));
            }
            None => put("pr-gone", id.to_string().as_bytes()),
        }
    }
    let mut created = undo.created_people.clone();
    created.sort();
    for id in &created {
        let name: Option<String> = conn.query_row("SELECT name FROM people WHERE id = ?1", params![id], |r| r.get(0)).optional()?;
        put("cp", format!("{id}|{name:?}").as_bytes());
        let prints: Vec<i64> = {
            let mut stmt = conn.prepare("SELECT id FROM voiceprints WHERE person_id = ?1 ORDER BY id")?;
            let rows = stmt.query_map(params![id], |r| r.get::<_, i64>(0))?;
            rows.collect::<rusqlite::Result<Vec<_>>>()?
        };
        put("cpp", format!("{prints:?}").as_bytes());
        let elsewhere: i64 = conn.query_row(
            "SELECT COUNT(*) FROM meeting_speakers WHERE meeting_id <> ?1 AND (person_id = ?2 OR suggested_person_id = ?2)",
            params![meeting_id, id],
            |r| r.get(0),
        )?;
        put("cpl", elsewhere.to_string().as_bytes());
    }
    Ok(h.finalize().iter().map(|b| format!("{b:02x}")).collect())
}

// ---------------------------------------------------------------- taking it back

/// Puts back everything an [`apply`] changed: the people it made go (with their voices), the voices it added go,
/// the ones it replaced or evicted return, the speaker rows, the meeting's voices and the lines come back as they
/// were (a merged speaker is back). Returns whether there was something to undo (an id is used once).
///
/// Only the newest apply of a meeting can be undone (`Ok(false)` for an older id), and only while the meeting is as the
/// apply left it (`speakers.undoStale` otherwise: the undo would take back later changes too).
pub fn undo(conn: &Connection, meeting_id: &str, undo_id: &str) -> Result<bool, UserError> {
    if !review::ready(conn) {
        return Err(UserError::new("speakers.reviewNotReady"));
    }
    let payload: Option<String> = conn
        .query_row("SELECT payload FROM recognize_undo WHERE id = ?1 AND meeting_id = ?2", params![undo_id, meeting_id], |r| r.get(0))
        .optional()
        .map_err(UserError::db_read)?;
    let Some(payload) = payload else { return Ok(false) };
    let undo: UndoPayload = serde_json::from_str(&payload).map_err(|e| UserError::because("speakers.undoUnreadable", e))?;
    let tx = conn.unchecked_transaction().map_err(UserError::db_write)?;
    if speakers_job_open(&tx, meeting_id) {
        return Err(UserError::new("speakers.alreadyRunning"));
    }
    if undo.check.is_empty() || checksum(&tx, meeting_id, &undo).map_err(UserError::db_read)? != undo.check {
        return Err(UserError::new("speakers.undoStale"));
    }
    undo_in(&tx, meeting_id, &undo).map_err(UserError::db_write)?;
    tx.execute("DELETE FROM recognize_undo WHERE id = ?1", params![undo_id]).map_err(UserError::db_write)?;
    tx.commit().map_err(UserError::db_write)?;
    Ok(true)
}

fn undo_in(conn: &Connection, meeting_id: &str, undo: &UndoPayload) -> rusqlite::Result<()> {
    for id in &undo.added_prints {
        conn.execute("DELETE FROM voiceprints WHERE id = ?1", params![id])?;
    }
    for snap in undo.removed_prints.iter().chain(&undo.changed_prints) {
        // A person forgotten since has nothing to give the voice back to.
        if memory::person_by_id(conn, &snap.person_id)?.is_some() {
            insert_print(conn, snap)?;
        }
    }
    for id in &undo.created_people {
        conn.execute("DELETE FROM voiceprints WHERE person_id = ?1", params![id])?;
        conn.execute("UPDATE meeting_speakers SET person_id = NULL, match_score = NULL, color = NULL WHERE person_id = ?1", params![id])?;
        conn.execute("UPDATE meeting_speakers SET suggested_person_id = NULL, match_score = NULL WHERE suggested_person_id = ?1", params![id])?;
        conn.execute("DELETE FROM people WHERE id = ?1", params![id])?;
    }
    // The speaker rows of the meeting.
    let keep: HashSet<&str> = undo.rows.iter().map(|r| r.id.as_str()).collect();
    let current: Vec<String> = {
        let mut stmt = conn.prepare("SELECT id FROM meeting_speakers WHERE meeting_id = ?1")?;
        let rows = stmt.query_map(params![meeting_id], |r| r.get::<_, String>(0))?;
        rows.collect::<rusqlite::Result<Vec<_>>>()?
    };
    for id in current.iter().filter(|id| !keep.contains(id.as_str())) {
        conn.execute("DELETE FROM meeting_speakers WHERE id = ?1", params![id])?;
    }
    let exists = |id: &Option<String>| -> rusqlite::Result<Option<String>> {
        match id {
            Some(id) => Ok(memory::person_by_id(conn, id)?.map(|p| p.id)),
            None => Ok(None),
        }
    };
    for r in &undo.rows {
        let (person_id, suggested) = (exists(&r.person_id)?, exists(&r.suggested_person_id)?);
        let updated = conn.execute(
            "UPDATE meeting_speakers SET speaker_id = ?2, display_name = ?3, source = ?4, color = ?5, segment_count = ?6, word_count = ?7, talk_time_ms = ?8, person_id = ?9, suggested_person_id = ?10, match_score = ?11 WHERE id = ?1",
            params![r.id, r.speaker_id, r.display_name, r.source, r.color, r.segment_count, r.word_count, r.talk_time_ms, person_id, suggested, r.match_score],
        )?;
        if updated == 0 {
            conn.execute(
                "INSERT INTO meeting_speakers (id, meeting_id, speaker_id, display_name, source, color, segment_count, word_count, talk_time_ms, person_id, suggested_person_id, match_score)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
                params![r.id, meeting_id, r.speaker_id, r.display_name, r.source, r.color, r.segment_count, r.word_count, r.talk_time_ms, person_id, suggested, r.match_score],
            )?;
        }
    }
    // The meeting's voices and how they were read.
    conn.execute("DELETE FROM meeting_speaker_prints WHERE meeting_id = ?1", params![meeting_id])?;
    let prints: BTreeMap<String, Voiceprint> = undo.meeting_prints.iter().map(|p| (p.speaker_id.clone(), Voiceprint { embedding: p.embedding.clone(), seconds: p.seconds as f32 })).collect();
    memory::store_meeting_prints(conn, meeting_id, &prints)?;
    conn.execute("DELETE FROM meeting_speaker_voice WHERE meeting_id = ?1", params![meeting_id])?;
    for v in &undo.voices {
        conn.execute(
            "INSERT INTO meeting_speaker_voice (meeting_id, speaker_id, method, lines_sig, reason_code, reason_params, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![meeting_id, v.speaker_id, v.method, v.lines_sig, v.reason_code, v.reason_params, v.created_at],
        )?;
    }
    for line in &undo.lines {
        conn.execute("UPDATE transcript_segments SET speaker_id = ?2, speaker_tag = ?3 WHERE id = ?1", params![line.id, line.speaker_id, line.speaker_tag])?;
    }
    for line in undo.keys.iter().filter(|_| crate::db::transcript_versions::keyed(conn)) {
        conn.execute("UPDATE transcript_segments SET edited_speaker_key = ?2 WHERE id = ?1", params![line.id, line.key])?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::tag_of_key;

    #[test]
    fn every_kind_of_speaker_key_has_its_tag() {
        for (key, tag) in [("them:S3", "S3"), ("speaker_2", "S3"), ("them:X1", "X1"), ("manual_X1", "X1")] {
            assert_eq!(tag_of_key(key).as_deref(), Some(tag), "{key}");
        }
        assert_eq!(tag_of_key("room"), None);
    }
}
