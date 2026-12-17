//! "Recognize people", the part the user decides on: what the job found out about each speaker of a past
//! meeting, and the proposal for it.
//!
//! The job (`past::run_recognize`) only reads voices: it stores each speaker's voiceprint, records why a speaker
//! has none, and learns the user's own voice. It never creates a person, never names a speaker and never teaches
//! another person. [`build`] then works the proposals out from the database alone (no audio, fast): who each
//! voice sounds like (the two best people, from the prints of OTHER meetings, with a percentage and a verdict),
//! people whose name is the speaker's name, and speakers of the meeting that sound like one voice. Applying the
//! user's decisions (and taking them back) is in `apply.rs`.
//!
//! Two small tables belong here (migration step 28): `meeting_speaker_voice`, one row per speaker (and the
//! user's own voice, and the "separate" step) saying how its voice was read and, when no voice was kept, why,
//! so a later run does not read the whole recording again for nothing; and `recognize_undo`.

use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};

use rusqlite::{params, Connection};
use serde::Serialize;
use serde_json::{Map, Value};

use super::clips::{self, Range};
use super::memory::{self, Person, PERSON_COLORS, YOU_COLOR, YOU_ID};
use super::past::{self, Facts};
use super::voiceprint::{self, calibrated, PersonPrints, Verdict, Voiceprint};
use crate::user_error::UserError;

/// The way voices are read now: clean clips cut around the other speakers (see `clips.rs`). Bump it when the
/// reading improves: every meeting is then read once more by the next "Recognize people".
pub const METHOD_CLEAN: &str = "clean1";
/// The key under which the "separate voices" step of a meeting without speakers is remembered.
pub const SEPARATE_KEY: &str = "_separate";

// ---------------------------------------------------------------- schema

/// v28: how each voice of a meeting was read (and why none was kept), and the undo of "Recognize people".
/// Idempotent.
pub fn migrate(conn: &Connection) -> rusqlite::Result<()> {
    conn.execute_batch(
        "
        CREATE TABLE IF NOT EXISTS meeting_speaker_voice (
            meeting_id    TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
            speaker_id    TEXT NOT NULL,
            method        TEXT NOT NULL,
            lines_sig     TEXT NOT NULL,
            reason_code   TEXT,
            reason_params TEXT,
            created_at    TEXT NOT NULL,
            PRIMARY KEY (meeting_id, speaker_id)
        );
        CREATE TABLE IF NOT EXISTS recognize_undo (
            id          TEXT PRIMARY KEY NOT NULL,
            meeting_id  TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
            payload     TEXT NOT NULL,
            created_at  TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_recognize_undo_meeting ON recognize_undo(meeting_id);
        ",
    )
}

// ---------------------------------------------------------------- why a voice is missing

/// A message of `backend.json` with its parameters: what the screen says in the user's language.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Reason {
    pub code: String,
    pub params: Map<String, Value>,
}

impl Reason {
    pub fn new(code: &str) -> Self {
        Self { code: code.to_string(), params: Map::new() }
    }

    pub fn with(mut self, key: &str, value: impl Into<Value>) -> Self {
        self.params.insert(key.to_string(), value.into());
        self
    }
}

/// How one voice of a meeting was read.
#[derive(Debug, Clone, PartialEq)]
pub struct VoiceRecord {
    pub method: String,
    /// What the transcript looked like when it was read: a later change makes it worth reading again.
    pub lines_sig: String,
    /// Why no voice was kept (none when one was).
    pub reason: Option<Reason>,
}

/// The records of a meeting by speaker key. Empty on a database without the table.
pub fn voice_records(conn: &Connection, meeting_id: &str) -> rusqlite::Result<HashMap<String, VoiceRecord>> {
    if !memory::table_exists(conn, "meeting_speaker_voice") {
        return Ok(HashMap::new());
    }
    let mut stmt = conn.prepare("SELECT speaker_id, method, lines_sig, reason_code, reason_params FROM meeting_speaker_voice WHERE meeting_id = ?1")?;
    let rows = stmt.query_map(params![meeting_id], |r| {
        let params: Option<String> = r.get(4)?;
        let reason = r.get::<_, Option<String>>(3)?.map(|code| Reason {
            code,
            params: params.and_then(|p| serde_json::from_str::<Map<String, Value>>(&p).ok()).unwrap_or_default(),
        });
        Ok((r.get::<_, String>(0)?, VoiceRecord { method: r.get(1)?, lines_sig: r.get(2)?, reason }))
    })?;
    rows.collect()
}

/// Both tables of v28 are there (a meetings file whose step 28 failed has neither or one).
pub fn ready(conn: &Connection) -> bool {
    memory::table_exists(conn, "meeting_speaker_voice") && memory::table_exists(conn, "recognize_undo")
}

pub fn set_voice_record(conn: &Connection, meeting_id: &str, speaker_id: &str, lines_sig: &str, reason: Option<&Reason>) -> rusqlite::Result<()> {
    if !memory::table_exists(conn, "meeting_speaker_voice") {
        return Ok(());
    }
    conn.execute(
        "INSERT OR REPLACE INTO meeting_speaker_voice (meeting_id, speaker_id, method, lines_sig, reason_code, reason_params, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![
            meeting_id,
            speaker_id,
            METHOD_CLEAN,
            lines_sig,
            reason.map(|r| r.code.clone()),
            reason.filter(|r| !r.params.is_empty()).and_then(|r| serde_json::to_string(&r.params).ok()),
            memory::now()
        ],
    )?;
    Ok(())
}

pub fn clear_voice_record(conn: &Connection, meeting_id: &str, speaker_id: &str) -> rusqlite::Result<()> {
    if memory::table_exists(conn, "meeting_speaker_voice") {
        conn.execute("DELETE FROM meeting_speaker_voice WHERE meeting_id = ?1 AND speaker_id = ?2", params![meeting_id, speaker_id])?;
    }
    Ok(())
}

/// The transcript as far as one speaker's voice depends on it: the version, how many lines the speaker has and
/// how long they are. `key` is a speaker key, [`YOU_ID`] (the user's lines) or [`SEPARATE_KEY`] (every remote line).
pub fn lines_sig(facts: &Facts, key: &str) -> String {
    let (mut n, mut chars) = (0usize, 0usize);
    for l in facts.lines.iter().filter(|l| !l.hidden) {
        let mine = match key {
            YOU_ID => !l.is_remote(),
            SEPARATE_KEY => l.is_remote(),
            _ => l.is_remote() && l.tag.as_deref().and_then(|t| facts.key_of(t)).as_deref() == Some(key),
        };
        if mine {
            n += 1;
            chars += l.text.len();
        }
    }
    format!("{}:{n}:{chars}", facts.base_version)
}

// ---------------------------------------------------------------- what the job has to read

/// What a "Recognize people" run still has to do for a meeting.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct ReadPlan {
    /// The meeting has no speakers yet: tell the voices apart first.
    pub separate: bool,
    /// Speaker keys whose voice is to be read (no print, no reason, or read the old way).
    pub remote: Vec<String>,
    /// The user's own voice is to be learned from this meeting.
    pub you: bool,
}

impl ReadPlan {
    pub fn is_empty(&self) -> bool {
        !self.separate && self.remote.is_empty() && !self.you
    }
}

/// The speaker keys the lines of a meeting stand for.
pub fn remote_keys(facts: &Facts) -> BTreeSet<String> {
    facts.remote().filter_map(|l| l.tag.as_deref().and_then(|t| facts.key_of(t))).collect()
}

/// The speaker keys whose lines were all taken away by hand: some line was saved under the key and then given
/// to another person (or side), and no visible line of the other side reads as the key now. Such a voice has no
/// one left to be named: it is not offered, and a decision for it is ignored (saving would teach its stored voice
/// to a person for lines that are no longer theirs). A key with no line saved under it (a print on a meeting
/// whose lines carry no tags) is not here.
pub fn emptied_by_moves(facts: &Facts) -> BTreeSet<String> {
    let mut moved_away: BTreeSet<String> = BTreeSet::new();
    let mut read_as: HashSet<String> = HashSet::new();
    for l in facts.lines.iter().filter(|l| l.is_remote()) {
        let own = l.tag.as_deref().and_then(|t| facts.key_of(t));
        let by_hand = l.edited_speaker || l.moved_to.is_some();
        if by_hand {
            if let Some(own) = own {
                moved_away.insert(own);
            }
        }
        if l.hidden {
            continue;
        }
        let reads = match (&l.moved_to, l.edited_speaker) {
            (Some(to), _) => Some(to.clone()),
            (None, true) => None,
            (None, false) => own_key(facts, l),
        };
        read_as.extend(reads);
    }
    moved_away.into_iter().filter(|k| !read_as.contains(k)).collect()
}

fn own_key(facts: &Facts, l: &past::Line) -> Option<String> {
    l.tag.as_deref().and_then(|t| facts.key_of(t))
}

/// What to read. A voice is read when it has no print and no recorded reason, when its transcript changed
/// since it was read, or when the way voices are read changed ([`METHOD_CLEAN`]). A print with no record is
/// kept when it came from the meeting itself (a voice read while the meeting ran is from exact audio); one
/// that an earlier "Recognize people" run stored (`had_job`) was cut from guessed line windows and is read again.
/// `you_has_print`: the user's voice already has a print from this meeting.
pub fn read_plan(facts: &Facts, prints: &BTreeMap<String, Voiceprint>, records: &HashMap<String, VoiceRecord>, had_job: bool, you_has_print: bool) -> ReadPlan {
    let stale = |key: &str| match records.get(key) {
        Some(r) => r.method != METHOD_CLEAN || r.lines_sig != lines_sig(facts, key),
        None => !prints.contains_key(key) || had_job,
    };
    let separate = facts.mode() == past::Mode::Find && !facts.candidates().is_empty() && stale(SEPARATE_KEY);
    let remote = if separate { Vec::new() } else { remote_keys(facts).into_iter().filter(|k| stale(k)).collect() };
    let you = !facts.in_person && !you_has_print && facts.lines.iter().any(|l| !l.is_remote() && !l.hidden) && stale(YOU_ID);
    ReadPlan { separate, remote, you }
}

/// Whether an earlier job already worked on this meeting (not counting `except_job`, the one running now).
pub fn had_speakers_job(conn: &Connection, meeting_id: &str, except_job: &str) -> bool {
    conn.query_row(
        "SELECT COUNT(*) FROM jobs WHERE kind = 'speakers' AND meeting_id = ?1 AND id <> ?2 AND status IN ('done', 'failed', 'cancelled', 'interrupted')",
        params![meeting_id, except_job],
        |r| r.get::<_, i64>(0),
    )
    .map(|n| n > 0)
    .unwrap_or(false)
}

// ---------------------------------------------------------------- the review

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Status {
    /// Named, and the voice does not say otherwise.
    Confirmed,
    /// One person leads.
    Clear,
    /// Two people are about equally likely.
    Close,
    /// Nobody sounds like this voice.
    None,
    /// The user's own voice.
    You,
    /// No voice was kept for this speaker.
    NoVoice,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Candidate {
    pub person_id: String,
    pub name: String,
    /// The name as the lists show it: with a number when another person has the same name.
    pub label: String,
    pub color: String,
    pub score: f32,
    pub pct: u8,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct NameMatch {
    pub person_id: String,
    pub label: String,
    /// How much the voice sounds like this person (none when either has no voice).
    pub pct: Option<u8>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct Clip {
    pub start_ms: u64,
    pub end_ms: u64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ReviewSpeaker {
    pub speaker_id: String,
    pub label: String,
    pub color: String,
    pub talk_ms: u64,
    pub person_id: Option<String>,
    pub status: Status,
    pub reason: Option<Reason>,
    pub candidates: Vec<Candidate>,
    pub name_matches: Vec<NameMatch>,
    pub clip: Option<Clip>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct SameVoice {
    pub a: String,
    pub b: String,
    pub score: f32,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct RecognizeReview {
    pub meeting_id: String,
    pub speakers: Vec<ReviewSpeaker>,
    pub same_voice: Vec<SameVoice>,
}

/// The names of people as the lists show them: "Alex", "Alex · 2" for a second person of that name (as Settings shows them).
pub fn labels_of(people: &[Person]) -> HashMap<String, String> {
    let mut seen: HashMap<String, u32> = HashMap::new();
    let mut out = HashMap::new();
    for p in people.iter().filter(|p| p.id != YOU_ID) {
        let nth = *seen.entry(p.name.trim().to_lowercase()).and_modify(|n| *n += 1).or_insert(1);
        out.insert(p.id.clone(), if nth > 1 { format!("{} · {nth}", p.name) } else { p.name.clone() });
    }
    if let Some(you) = people.iter().find(|p| p.id == YOU_ID) {
        out.insert(you.id.clone(), you.name.clone());
    }
    out
}

/// Where each line of a meeting lies in the recording, with the speaker key it belongs to (the user's lines:
/// [`YOU_ID`]; a line with no speaker, or one the user gave to someone else: empty, it is "somebody else").
pub fn owner_windows(facts: &Facts) -> Vec<(String, Range)> {
    facts
        .windows(facts.lines.iter().filter(|l| !l.hidden))
        .into_iter()
        .map(|(line, (start, end))| {
            let owner = if !line.is_remote() {
                YOU_ID.to_string()
            } else if line.edited_speaker {
                String::new()
            } else {
                line.tag.as_deref().and_then(|t| facts.key_of(t)).unwrap_or_default()
            };
            (owner, (start.max(0) as u64, end.max(0) as u64))
        })
        .collect()
}

/// The stretches of the recording that carry only `key`'s voice. The microphone's side ([`YOU_ID`]) must be
/// clear of every remote voice (without echo cancelling the microphone carries them too); a remote speaker
/// must be clear of every other speaker, and of the user's lines unless the recording keeps the user on a
/// channel of its own (a split recording read on the other side's channel).
pub fn clean_ranges(facts: &Facts, windows: &[(String, Range)], key: &str) -> Vec<Range> {
    clean_ranges_with(facts, windows, key, if key == YOU_ID { clips::YOU_PAD_MS } else { clips::PAD_MS })
}

/// [`clean_ranges`] with the distance kept from the other speakers' lines given (0: right up to them, the second try
/// for a speaker whose turns all lie next to another speaker's).
pub fn clean_ranges_with(facts: &Facts, windows: &[(String, Range)], key: &str, pad: u64) -> Vec<Range> {
    let own: Vec<Range> = windows.iter().filter(|(o, _)| o == key).map(|(_, r)| *r).collect();
    let others: Vec<Range> = windows
        .iter()
        .filter(|(o, _)| o != key)
        .filter(|(o, _)| key == YOU_ID || o != YOU_ID || !facts.split)
        .map(|(_, r)| *r)
        .collect();
    // The microphone hears the room late and with echo: it keeps a second away from the remote voices (see above).
    clips::clean_intervals(&own, &others, pad, clips::MIN_CLIP_MS)
}

fn no_voice_reason(record: Option<&VoiceRecord>) -> Reason {
    record.and_then(|r| r.reason.clone()).unwrap_or_else(|| Reason::new("speakers.noVoiceNotRead"))
}

/// What "Recognize people" proposes for a past meeting. Reads the database only.
pub fn build(conn: &Connection, meeting_id: &str) -> Result<RecognizeReview, UserError> {
    if !ready(conn) {
        return Err(UserError::new("speakers.reviewNotReady"));
    }
    let facts = past::load_facts(conn, meeting_id, None)?;
    let rows = memory::rows_of(conn, meeting_id).map_err(UserError::db_read)?;
    let prints = memory::meeting_prints(conn, meeting_id).map_err(UserError::db_read)?;
    let records = voice_records(conn, meeting_id).map_err(UserError::db_read)?;
    let people = memory::all_people(conn).map_err(UserError::db_read)?;
    let by_id: HashMap<&str, &Person> = people.iter().map(|p| (p.id.as_str(), p)).collect();
    let labels = labels_of(&people);
    // Who each voice is compared with: the prints of other meetings only (the meeting's own were taught from it).
    let gallery = memory::gallery_except(conn, &HashSet::new(), &facts.attendees, facts.in_person, Some(meeting_id)).map_err(UserError::db_read)?;
    let gallery_prints: Vec<PersonPrints> = gallery.iter().map(|(_, p)| p.clone()).collect();
    let windows = owner_windows(&facts);

    let mut keys: BTreeSet<String> = remote_keys(&facts);
    keys.extend(rows.keys().filter(|k| memory::is_voice_key(k) && prints.contains_key(*k)).cloned());
    keys.extend(prints.keys().cloned());
    // A speaker whose lines were all given to others is not offered (its stored print is of those lines).
    for key in emptied_by_moves(&facts) {
        keys.remove(&key);
    }

    let mut speakers = Vec::new();
    for key in &keys {
        let row = rows.get(key);
        let person = row.and_then(|r| r.person_id.as_deref()).and_then(|id| by_id.get(id).copied());
        let label = row.map(|r| r.display_name.clone()).unwrap_or_else(|| memory::default_name_of(key));
        let own_ms: u64 = windows.iter().filter(|(o, _)| o == key).map(|(_, (s, e))| e - s).sum();
        let talk_ms = row.map(|r| r.talk_time_ms.max(0) as u64).filter(|t| *t > 0).unwrap_or(own_ms);
        let color = row.and_then(|r| r.color.clone()).or_else(|| person.map(|p| p.color.clone())).unwrap_or_else(|| PERSON_COLORS[memory::tag_number(key) % PERSON_COLORS.len()].to_string());
        let clip = clips::sample_of(&clean_ranges(&facts, &windows, key)).map(|(start_ms, end_ms)| Clip { start_ms, end_ms });
        let print = prints.get(key);

        let mut candidates = Vec::new();
        let mut status = Status::NoVoice;
        let mut reason = Some(no_voice_reason(records.get(key)));
        if let Some(print) = print {
            reason = None;
            let ranked = voiceprint::rank(&print.embedding, &gallery_prints, &[], 2);
            let verdict = voiceprint::verdict(ranked.first().map(|r| r.1), ranked.get(1).map(|r| r.1));
            candidates = ranked
                .iter()
                .filter(|(_, score)| *score >= calibrated::T_MID)
                .map(|(i, score)| {
                    let p = &gallery[*i].0;
                    Candidate { person_id: p.id.clone(), name: p.name.clone(), label: labels.get(&p.id).cloned().unwrap_or_else(|| p.name.clone()), color: p.color.clone(), score: *score, pct: voiceprint::pct_of(*score) }
                })
                .collect();
            status = match verdict {
                Verdict::Clear => Status::Clear,
                Verdict::Close => Status::Close,
                Verdict::None => Status::None,
            };
            // A speaker the user named (the person chosen by the user, not matched by NexQ) is "confirmed" unless the
            // voice clearly says it is somebody else. A person who has no voice from other meetings cannot be judged.
            if let (Some(row), Some(person)) = (row, person) {
                let user_chose = row.match_score.is_none();
                let known_elsewhere = gallery.iter().any(|(p, _)| p.id == person.id);
                // The named person must lead: when somebody else is about as likely (or likelier), the review shows "close".
                let leads = candidates.first().is_some_and(|c| c.person_id == person.id);
                if user_chose && (leads || !known_elsewhere || status == Status::None) {
                    status = Status::Confirmed;
                }
            }
        } else if let (Some(row), Some(person)) = (row, person) {
            // Named, and no voice to check it with.
            if row.match_score.is_none() {
                status = Status::Confirmed;
                reason = None;
                let _ = person;
            }
        }

        let name_matches = if memory::is_default_name(&label) || memory::is_you_name(&label) {
            Vec::new()
        } else {
            let mut found: Vec<NameMatch> = people
                .iter()
                .filter(|p| p.id != YOU_ID && Some(p.id.as_str()) != person.map(|p| p.id.as_str()) && memory::names_match(&p.name, &label))
                .map(|p| {
                    let pct = print.and_then(|pr| gallery.iter().position(|(g, _)| g.id == p.id).and_then(|i| voiceprint::score(&pr.embedding, &gallery_prints[i]))).map(voiceprint::pct_of);
                    NameMatch { person_id: p.id.clone(), label: labels.get(&p.id).cloned().unwrap_or_else(|| p.name.clone()), pct }
                })
                .collect();
            found.sort_by(|a, b| b.pct.cmp(&a.pct).then(a.label.cmp(&b.label)));
            found
        };

        speakers.push(ReviewSpeaker { speaker_id: key.clone(), label, color, talk_ms, person_id: person.map(|p| p.id.clone()), status, reason, candidates, name_matches, clip });
    }

    // The user's own voice: the mic of a split recording, or the user's lines of a mixed one.
    let has_you_lines = facts.lines.iter().any(|l| !l.is_remote() && !l.hidden);
    if !facts.in_person && (has_you_lines || rows.contains_key(YOU_ID)) {
        let row = rows.get(YOU_ID);
        let own_ms: u64 = windows.iter().filter(|(o, _)| o == YOU_ID).map(|(_, (s, e))| e - s).sum();
        let learned = memory::person_has_print_from(conn, YOU_ID, meeting_id).unwrap_or(false);
        let clip = clips::sample_of(&clean_ranges(&facts, &windows, YOU_ID)).map(|(start_ms, end_ms)| Clip { start_ms, end_ms });
        speakers.push(ReviewSpeaker {
            speaker_id: YOU_ID.to_string(),
            label: row.map(|r| r.display_name.clone()).unwrap_or_else(|| memory::YOU_NAME.to_string()),
            color: row.and_then(|r| r.color.clone()).unwrap_or_else(|| YOU_COLOR.to_string()),
            talk_ms: row.map(|r| r.talk_time_ms.max(0) as u64).filter(|t| *t > 0).unwrap_or(own_ms),
            person_id: by_id.contains_key(YOU_ID).then(|| YOU_ID.to_string()),
            status: Status::You,
            reason: if learned { None } else { records.get(YOU_ID).and_then(|r| r.reason.clone()) },
            candidates: Vec::new(),
            name_matches: Vec::new(),
            clip,
        });
    }
    speakers.sort_by(|a, b| b.talk_ms.cmp(&a.talk_ms).then(a.speaker_id.cmp(&b.speaker_id)));

    // One voice split in two inside this meeting.
    let with_prints: Vec<(&String, &Voiceprint)> = keys.iter().filter_map(|k| prints.get(k).map(|p| (k, p))).collect();
    let embeddings: Vec<Vec<f32>> = with_prints.iter().map(|(_, p)| p.embedding.clone()).collect();
    let same_voice = voiceprint::same_voice_pairs(&embeddings).into_iter().map(|p| SameVoice { a: with_prints[p.a].0.clone(), b: with_prints[p.b].0.clone(), score: p.score }).collect();

    Ok(RecognizeReview { meeting_id: meeting_id.to_string(), speakers, same_voice })
}
