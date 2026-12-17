//! "Find speakers": tells the speakers of a saved meeting apart from its
//! recording, on this PC, for a meeting that was recorded, imported or
//! transcribed again without speaker labels.
//!
//! The job reads the recording (the other side of a split recording, the room
//! of an in-person meeting, or the whole track), runs the speech detector and
//! the speaker model over it, groups the voices with hindsight
//! ([`super::offline`]) and puts the result on the transcript lines
//! ([`super::assign`]):
//!
//! * A meeting whose lines have no speakers (or one) gets a **new transcript
//!   version** ("Speakers found on this PC"): a copy of the version it started
//!   from, with the speaker of every line that could be placed clearly. The
//!   version it started from is kept, so the person can go back. The new version
//!   is the one in use when its base was.
//! * A meeting that already has speakers from a speech service (two or more tags)
//!   keeps its tags: only the voice of each tag is worked out, for speaker memory.
//!
//! Never touched: lines of "You", lines the person gave another speaker, lines
//! of a speaker the person named or NexQ matched with a remembered person, and
//! lines the voices do not place clearly. Speaker memory (storing voices and
//! matching them with the people) runs only with its switch on.

use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};

use super::assign::{self, Candidate, Timing};
use super::cluster::RefineConfig;
use super::clips;
use super::memory::{self, Span};
use super::offline::{self, Analysis};
use super::pipeline::{embed_recording, Embed, SegmenterConfig};
use super::review;
use super::voiceprint::{self, Voiceprint};
use crate::audio::recording_decode::RecordingPcm;
use crate::audio::recording_format::RecordingLayout;
use crate::db::transcript_versions::{self, NewVersion, Retag};
use crate::jobs::engine::{query, JobCtx, JobDb, JobError};
use crate::jobs::phase;
use crate::stt::vad::Vad;
use crate::user_error::UserError;

/// The label of the version this job makes.
pub const LABEL_FOUND: &str = "Speakers found on this PC";
/// The id the job is queued and the version is stored under (the speaker model runs on this PC, so the job
/// waits for a live meeting like a local speech engine does).
pub const PROVIDER: &str = "speaker_model";
/// Sent to every window when the job ends with a result (see [`Outcome`]).
pub const EVENT: &str = "speakers_found";

/// Progress of the whole job.
const READ_SHARE: f64 = 0.08;
const ANALYZE_SHARE: f64 = 0.88;

/// Below this peak (of 32 768) a track holds no speech.
const SILENT_PEAK: i32 = 40;
/// A tag whose clips agree with each other less than this (mean cosine to their centroid) is not one voice:
/// no print is stored for it (the lines of a live meeting have a time that is only a guess).
const MIN_COHERENCE: f32 = 0.45;

/// What a `speakers` job needs, kept in the job's `params`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SpeakersParams {
    pub meeting_id: String,
    /// The meeting's title, for the job list.
    #[serde(default)]
    pub title: String,
    /// The version to work from; the meeting's one in use when none.
    #[serde(default)]
    pub base_version_id: Option<String>,
    /// "Recognize people": tells the voices apart when the meeting has no speakers, reads the voice of each
    /// speaker (also of the ones the person named) and the user's own, and leaves the proposals to the review
    /// (`review::build`). Needs speaker memory on.
    #[serde(default)]
    pub recognize: bool,
}

/// How a job ended, for the window.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Kind {
    /// A new transcript version with speakers was made.
    NewVersion,
    /// The lines keep their tags; the voices of the speakers were worked out for speaker memory.
    Voices,
    /// The recording has one voice: nothing to change.
    SingleSpeaker,
    /// Nothing could be placed (or nothing needed to be).
    NothingToChange,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Outcome {
    pub meeting_id: String,
    /// The meeting's title, for the message that says what was found.
    pub title: String,
    pub kind: Kind,
    /// Speakers in the result.
    pub speakers: usize,
    /// Lines that got a speaker.
    pub lines: usize,
    pub version_id: Option<String>,
    /// The new version is the one in use.
    pub active: bool,
    /// The job was "Recognize people" (the window says what it recognized, not what it found).
    pub recognize: bool,
    /// "Recognize people" has a review to show (`getRecognizeReview`).
    pub review_ready: bool,
    /// What "Recognize people" did with voices.
    #[serde(flatten)]
    pub learned: Learned,
}

/// What a "Recognize people" run did with voices (empty for "Find speakers").
#[derive(Debug, Clone, Default, PartialEq, Serialize)]
pub struct Learned {
    /// The user's own voice learned this meeting's voice.
    pub self_updated: bool,
    /// The user's own voice already had this meeting's voice.
    pub self_known: bool,
    /// Why the user's own voice was not learned from this meeting (a code of `backend.json`), when it was not and
    /// there was something to learn from.
    pub self_skipped: Option<String>,
    /// Speakers of the meeting that have no voice.
    pub no_voice: usize,
}

/// What the job needs from the app. The app implements it ([`crate::jobs::runner`]); the tests use their own.
pub trait SpeakersHost: Send + Sync {
    fn db(&self) -> Arc<dyn JobDb>;
    /// The saved recording as one buffer per channel.
    fn decode(&self, path: &Path) -> Result<RecordingPcm, String>;
    /// The speaker model, loaded once for a job.
    fn embedder(&self) -> Result<Box<dyn Embed>, UserError>;
    /// A speech detector.
    fn vad(&self) -> Box<dyn Vad>;
    /// Speaker memory is on ("Recognize people I've named").
    fn memory_on(&self) -> bool;
    /// How many times people were forgotten so far (one person, everyone, or the switch turned off). A job notes it
    /// at its start and writes nothing at its end when it moved: it would bring back what was forgotten.
    fn forget_generation(&self) -> u64;
    /// The job ended with a result (the windows look again).
    fn finished(&self, outcome: &Outcome);
}

// ---------------------------------------------------------------- what the meeting looks like

/// A saved line of the version the job starts from.
#[derive(Debug, Clone, PartialEq)]
pub struct Line {
    pub id: String,
    /// What it reads as (edits applied).
    pub text: String,
    pub speaker: String,
    pub speaker_id: Option<String>,
    pub tag: Option<String>,
    pub timestamp_ms: i64,
    /// The person gave this line another speaker (a side, or another person of the meeting): it is left alone.
    pub edited_speaker: bool,
    /// The person of the meeting it was given to (`them:S8`, `speaker_1`), when it was given to one.
    pub moved_to: Option<String>,
    pub hidden: bool,
}

impl Line {
    /// A line of the other side: not "You".
    pub(crate) fn is_remote(&self) -> bool {
        self.speaker != "User" && self.speaker_id.as_deref() != Some("you")
    }
}

/// A speaker row of the meeting (what the person may have named).
#[derive(Debug, Clone, PartialEq)]
pub struct Row {
    pub display_name: String,
    pub person_id: Option<String>,
}

impl Row {
    /// The person named this speaker, or NexQ matched it with a remembered person: its lines stay.
    fn locked(&self) -> bool {
        !memory::is_default_name(&self.display_name) || self.person_id.is_some()
    }
}

/// Everything the job reads about a meeting before it touches the recording.
#[derive(Debug, Clone)]
pub struct Facts {
    pub recording: Option<PathBuf>,
    pub offset_ms: i64,
    pub start_ms: Option<i64>,
    pub in_person: bool,
    /// The recording keeps the microphone and the other side in two channels.
    pub split: bool,
    pub base_version: String,
    /// The version it starts from is the one in use.
    pub base_active: bool,
    pub timing: Timing,
    pub language: Option<String>,
    pub lines: Vec<Line>,
    /// The meeting's speaker rows by key (`them:S2`, `speaker_1`).
    pub rows: HashMap<String, Row>,
    pub attendees: Vec<String>,
}

/// What the job will do with a meeting.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Mode {
    /// Put speakers on lines that have none.
    Find,
    /// The lines have speakers from a speech service: only work out their voices.
    Voices,
}

impl Facts {
    pub(crate) fn remote(&self) -> impl Iterator<Item = &Line> {
        self.lines.iter().filter(|l| l.is_remote() && !l.hidden)
    }

    /// Two or more distinct tags: a speech service told the speakers apart. (An import or a transcript made
    /// again tags every line "S1" when the engine does not tell speakers apart: that is not a tagged meeting.)
    pub fn mode(&self) -> Mode {
        let tags: HashSet<&str> = self.remote().filter_map(|l| l.tag.as_deref()).collect();
        if tags.len() >= 2 {
            Mode::Voices
        } else {
            Mode::Find
        }
    }

    pub(crate) fn key_of(&self, tag: &str) -> Option<String> {
        memory::speaker_key(tag, self.in_person)
    }

    fn row_of(&self, line: &Line) -> Option<&Row> {
        self.rows.get(&self.key_of(line.tag.as_deref()?)?)
    }

    /// The lines the voices may give a speaker: of the other side, not given another speaker by the person,
    /// not of a speaker the person named (or that was matched with a remembered person).
    pub fn candidates(&self) -> Vec<&Line> {
        self.remote().filter(|l| !l.edited_speaker && !self.row_of(l).is_some_and(Row::locked)).collect()
    }

    /// Tag numbers a new speaker must not take: those of speakers the person named, and of lines they edited.
    pub fn reserved(&self) -> HashSet<u32> {
        let from_rows = self.rows.iter().filter(|(_, r)| r.locked()).filter_map(|(key, _)| number_of_key(key));
        let from_lines = self.lines.iter().filter(|l| l.edited_speaker).filter_map(|l| l.tag.as_deref().and_then(assign::tag_number));
        from_rows.chain(from_lines).collect()
    }

    /// Where a line's speech lay in the audio, in milliseconds. `None` for a line before the recording.
    fn window_of(&self, line: &Line, next_start_ms: Option<i64>) -> Option<(i64, i64)> {
        // Milliseconds since the meeting began, then since the recording began.
        let since_meeting = |ts: i64| crate::live_common::rel_ms(ts, self.start_ms) as i64;
        let (start, end) = match self.timing {
            Timing::Exact => assign::exact_window(since_meeting(line.timestamp_ms) - self.offset_ms, &line.text, next_start_ms.map(|n| since_meeting(n) - self.offset_ms)),
            Timing::Emit => {
                let (s, e) = super::live::window_of(&line.text, since_meeting(line.timestamp_ms) as u64, None);
                (s as i64 - self.offset_ms, e as i64 - self.offset_ms)
            }
        };
        (end > 0).then_some((start, end))
    }

    /// Windows of lines, each ending where the next line of any speaker starts.
    pub(crate) fn windows<'a>(&self, lines: impl Iterator<Item = &'a Line>) -> Vec<(&'a Line, (i64, i64))> {
        let mut starts: Vec<i64> = self.lines.iter().filter(|l| !l.hidden).map(|l| l.timestamp_ms).collect();
        starts.sort_unstable();
        lines
            .filter_map(|l| {
                let next = starts.get(starts.partition_point(|t| *t <= l.timestamp_ms)).copied();
                self.window_of(l, next).map(|w| (l, w))
            })
            .collect()
    }
}

/// The tag number a speaker row's key stands for (`them:S3` is 3, `speaker_2` is 3).
fn number_of_key(key: &str) -> Option<u32> {
    match key.strip_prefix("them:") {
        Some(tag) => assign::tag_number(tag),
        None => key.strip_prefix("speaker_")?.parse::<u32>().ok().map(|n| n + 1),
    }
}

/// Reads the meeting for the job. `base` is the version to start from (the one in use when `None`).
pub fn load_facts(conn: &Connection, meeting_id: &str, base: Option<&str>) -> Result<Facts, UserError> {
    if !transcript_versions::present(conn) {
        return Err(UserError::new("transcript.editsNotReady"));
    }
    let (start_time, recording, offset, audio_mode): (String, Option<String>, Option<i64>, Option<String>) = conn
        .query_row(
            "SELECT start_time, recording_path, recording_offset_ms, audio_mode FROM meetings WHERE id = ?1",
            params![meeting_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
        )
        .map_err(|_| UserError::new("meeting.gone"))?;
    let active = transcript_versions::active_id(conn, meeting_id);
    let base_version = match base {
        Some(id) => id.to_string(),
        None => active.clone().ok_or_else(|| UserError::new("speakers.noTranscript"))?,
    };
    let version = transcript_versions::get(conn, meeting_id, &base_version)
        .map_err(UserError::db_read)?
        .ok_or_else(|| UserError::new("transcript.versionGone"))?;
    let timing = timing_of(&version.source, version.provider.as_deref(), version.model.as_deref());

    let mut stmt = conn
        .prepare(
            &format!(
                "SELECT id, COALESCE(edited_text, text), speaker, speaker_id, speaker_tag, timestamp_ms, {}, hidden, {}
                 FROM transcript_segments
                 WHERE meeting_id = ?1 AND version_id = ?2 AND is_final = 1 AND TRIM(COALESCE(edited_text, text)) != ''
                 ORDER BY timestamp_ms, id",
                // given another speaker by hand: a side, or a person of the meeting
                crate::db::transcript::hand_set_sql(conn, ""),
                // a database not upgraded to step 29 has no column for it
                if transcript_versions::keyed(conn) { "edited_speaker_key" } else { "NULL" }
            ),
        )
        .map_err(UserError::db_read)?;
    let lines = stmt
        .query_map(params![meeting_id, base_version], |r| {
            Ok(Line {
                id: r.get(0)?,
                text: r.get(1)?,
                speaker: r.get(2)?,
                speaker_id: r.get(3)?,
                tag: r.get(4)?,
                timestamp_ms: r.get(5)?,
                edited_speaker: r.get::<_, i64>(6)? != 0,
                hidden: r.get::<_, i64>(7)? != 0,
                moved_to: r.get(8)?,
            })
        })
        .and_then(|rows| rows.collect::<rusqlite::Result<Vec<_>>>())
        .map_err(UserError::db_read)?;

    let mut rows = HashMap::new();
    let mut stmt = conn.prepare("SELECT speaker_id, display_name FROM meeting_speakers WHERE meeting_id = ?1").map_err(UserError::db_read)?;
    let named = stmt
        .query_map(params![meeting_id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
        .and_then(|rows| rows.collect::<rusqlite::Result<Vec<_>>>())
        .map_err(UserError::db_read)?;
    let person_of = |key: &str| -> Option<String> {
        conn.query_row("SELECT person_id FROM meeting_speakers WHERE meeting_id = ?1 AND speaker_id = ?2", params![meeting_id, key], |r| r.get(0)).ok().flatten()
    };
    for (key, display_name) in named {
        let person_id = person_of(&key);
        rows.insert(key, Row { display_name, person_id });
    }

    let attendees = crate::calendar::apply::read_event(conn, meeting_id).map(|e| e.attendees.iter().filter_map(|a| a.name.clone()).collect()).unwrap_or_default();
    let start_ms = crate::live_common::base_ms(
        crate::live_common::parse_start_ms(&start_time),
        lines.iter().map(|l| l.timestamp_ms),
    );
    Ok(Facts {
        recording: recording.map(PathBuf::from),
        offset_ms: offset.unwrap_or(0),
        start_ms,
        in_person: audio_mode.as_deref() == Some("in_person"),
        split: crate::db::meetings::recording_layout(conn, meeting_id) == RecordingLayout::Split,
        base_active: active.as_deref() == Some(base_version.as_str()),
        base_version,
        timing,
        language: version.language,
        lines,
        rows,
        attendees,
    })
}

/// How the times of a version's lines relate to the audio. An import and a transcript made again stamp each line
/// with when its speech began; a meeting that ran live with a local engine stamps the moment the line was handed
/// over. A version this job made keeps what its base was (kept in `model`).
pub fn timing_of(source: &str, provider: Option<&str>, model: Option<&str>) -> Timing {
    if provider == Some(PROVIDER) {
        return if model == Some("emit") { Timing::Emit } else { Timing::Exact };
    }
    if source == "live" {
        Timing::Emit
    } else {
        Timing::Exact
    }
}

fn timing_name(timing: Timing) -> &'static str {
    match timing {
        Timing::Exact => "exact",
        Timing::Emit => "emit",
    }
}

/// Why the job cannot do anything for this meeting now, as a code of `backend.json` (the window shows it in its
/// language). `None` when it can.
pub fn blocked(facts: &Facts, memory_on: bool) -> Option<&'static str> {
    match facts.recording.as_ref() {
        None => return Some("speakers.noRecording"),
        Some(path) if !path.is_file() => return Some("speakers.recordingGone"),
        Some(_) => {}
    }
    match facts.mode() {
        Mode::Voices if !memory_on => Some("speakers.alreadyHasSpeakers"),
        Mode::Voices => None,
        Mode::Find if facts.candidates().is_empty() => Some("speakers.nothingToPlace"),
        Mode::Find => None,
    }
}

// ---------------------------------------------------------------- the recording

/// The track the voices are read from: the other side of a split recording, the room of an in-person meeting
/// (which is stored as one track), or the whole track.
pub fn pick_track(pcm: &RecordingPcm, in_person: bool) -> Result<Vec<f32>, UserError> {
    let samples: Vec<i16> = match (pcm.layout, in_person) {
        (RecordingLayout::Split, false) => pcm.them().map(<[i16]>::to_vec).unwrap_or_default(),
        _ => pcm.mixed(),
    };
    if samples.iter().all(|s| (*s as i32).abs() < SILENT_PEAK) {
        return Err(UserError::new("speakers.noSpeech"));
    }
    Ok(samples.iter().map(|&s| s as f32 / 32768.0).collect())
}

// ---------------------------------------------------------------- writing the result

/// What the voices decided for the lines of a meeting.
#[derive(Debug, Clone, PartialEq)]
pub struct Plan {
    /// The tag of each cluster that got a line.
    pub tags: BTreeMap<usize, String>,
    /// Line id to its new tag and speaker id.
    pub retag: HashMap<String, Retag>,
}

/// Works out what to do from the turns: which lines get which tag. Pure.
pub fn plan_find(facts: &Facts, analysis: &Analysis) -> Plan {
    let wanted: Vec<&Line> = facts.candidates();
    let windows = facts.windows(wanted.into_iter());
    let candidates: Vec<Candidate> = windows
        .iter()
        .map(|(l, (start_ms, end_ms))| Candidate { id: l.id.clone(), start_ms: *start_ms, end_ms: *end_ms, timing: facts.timing })
        .collect();
    let assigned = assign::assign(&candidates, &analysis.turns);
    let tags = assign::allocate_tags(&assigned, &facts.reserved());
    let mut retag = HashMap::new();
    for ((line, _), cluster) in windows.iter().zip(&assigned) {
        let Some(tag) = cluster.and_then(|c| tags.get(&c)) else { continue };
        let speaker_id = if facts.in_person { crate::stt::provider::diarized_speaker_id(tag) } else { line.speaker_id.clone().or_else(|| Some("them".to_string())) };
        retag.insert(line.id.clone(), Retag { tag: tag.clone(), speaker_id });
    }
    // A line that already has this very tag is not a change.
    let lines: HashMap<&str, &Line> = facts.lines.iter().map(|l| (l.id.as_str(), l)).collect();
    retag.retain(|id, r| lines.get(id.as_str()).is_none_or(|l| l.tag.as_deref() != Some(r.tag.as_str()) || (facts.in_person && l.speaker_id != r.speaker_id)));
    Plan { tags, retag }
}

/// The tags that are in use in the new version (the lines that keep their tag and the ones that got one).
fn tags_in_use(facts: &Facts, plan: &Plan) -> HashSet<String> {
    facts
        .lines
        .iter()
        .filter(|l| l.is_remote() && !l.hidden)
        .filter_map(|l| plan.retag.get(&l.id).map(|r| r.tag.clone()).or_else(|| l.tag.clone()))
        .collect()
}

/// Updates the meeting's speaker rows for the new version: a row for each tag in use, and no stale row
/// or voice for a speaker nobody named. Speakers the person named, and the voices stored for them, are not touched.
fn write_speakers(conn: &Connection, facts: &Facts, meeting_id: &str, plan: &Plan) -> rusqlite::Result<()> {
    write_rows(conn, facts, meeting_id, &tags_in_use(facts, plan), false)
}

/// [`write_speakers`] for the tags `in_use` by the version that is now the one read. `lone_is_plain`: a lone
/// speaker of that version is the "Speaker" an imported file gives (not a numbered speaker of a live meeting).
fn write_rows(conn: &Connection, facts: &Facts, meeting_id: &str, in_use: &HashSet<String>, lone_is_plain: bool) -> rusqlite::Result<()> {
    let keys_in_use: HashSet<String> = in_use.iter().filter_map(|t| facts.key_of(t)).collect();
    let many = keys_in_use.len() > 1;
    for (key, row) in &facts.rows {
        if row.locked() || !(key.starts_with("them:") || key.starts_with("speaker_")) {
            continue;
        }
        // The voice stored for a speaker nobody named belongs to the old numbering.
        memory::forget_meeting_print(conn, meeting_id, key)?;
        if keys_in_use.contains(key) {
            // The suggestions made for the old voice are gone with it; a lone "Speaker" is a number now.
            conn.execute(
                "UPDATE meeting_speakers SET suggested_person_id = NULL, match_score = NULL WHERE meeting_id = ?1 AND speaker_id = ?2",
                params![meeting_id, key],
            )?;
            if many && row.display_name.trim() == "Speaker" {
                conn.execute("UPDATE meeting_speakers SET display_name = ?3 WHERE meeting_id = ?1 AND speaker_id = ?2", params![meeting_id, key, memory::default_name_of(key)])?;
            }
            // Back to a version with one speaker: the number the lone "Speaker" was given goes again.
            if lone_is_plain && keys_in_use.len() == 1 && row.display_name.trim() == memory::default_name_of(key) {
                conn.execute("UPDATE meeting_speakers SET display_name = 'Speaker' WHERE meeting_id = ?1 AND speaker_id = ?2", params![meeting_id, key])?;
            }
        } else {
            conn.execute("DELETE FROM meeting_speakers WHERE meeting_id = ?1 AND speaker_id = ?2", params![meeting_id, key])?;
        }
    }
    for key in &keys_in_use {
        memory::ensure_row(conn, meeting_id, key, facts.in_person)?;
    }
    Ok(())
}

/// The version in use changed from `from` to `to`. When either was made by this job, the speaker rows follow
/// the one now read: a row for each speaker it has, no stale row or voice for a speaker nobody named, and the
/// number a lone "Speaker" was given goes again. (Rows the person named, and their voices, are never touched.)
/// Returns whether a row changed. Run it in the transaction that switched the version.
pub fn speakers_follow_version(conn: &Connection, meeting_id: &str, from: Option<&str>, to: &str) -> Result<bool, UserError> {
    let version = |id: &str| transcript_versions::get(conn, meeting_id, id).ok().flatten();
    let made_here = |id: &str| version(id).is_some_and(|v| v.provider.as_deref() == Some(PROVIDER));
    if from == Some(to) || !(from.is_some_and(made_here) || made_here(to)) {
        return Ok(false);
    }
    let lone_is_plain = version(to).is_some_and(|v| v.source == transcript_versions::SOURCE_IMPORT);
    let facts = load_facts(conn, meeting_id, Some(to))?;
    let before = facts.rows.clone();
    let in_use: HashSet<String> = facts.lines.iter().filter(|l| l.is_remote() && !l.hidden).filter_map(|l| l.tag.clone()).collect();
    write_rows(conn, &facts, meeting_id, &in_use, lone_is_plain).map_err(UserError::db_write)?;
    Ok(load_facts(conn, meeting_id, Some(to))?.rows != before)
}

/// Makes the new version and updates the speaker rows, all or nothing. Returns the new version's id.
pub fn write_version(conn: &Connection, facts: &Facts, meeting_id: &str, plan: &Plan) -> Result<String, String> {
    let tx = crate::db::immediate_tx(conn).map_err(|e| format!("Could not save the speakers: {e}"))?;
    let new = NewVersion {
        meeting_id,
        label: LABEL_FOUND,
        provider: Some(PROVIDER),
        model: Some(timing_name(facts.timing)),
        language: facts.language.as_deref(),
    };
    let id = transcript_versions::add_copy(&tx, &new, &facts.base_version, facts.base_active, &plan.retag)?;
    write_speakers(&tx, facts, meeting_id, plan).map_err(|e| format!("Could not save the speakers: {e}"))?;
    tx.commit().map_err(|e| format!("Could not save the speakers: {e}"))?;
    Ok(id)
}

// ---------------------------------------------------------------- speaker memory

/// Stores the voices of the speakers (by their `meeting_speakers` keys) and matches them with the people.
/// Replaces the voices of the meeting's speakers that are in `prints`; the rest stay.
fn remember(conn: &Connection, facts: &Facts, meeting_id: &str, prints: &BTreeMap<String, Voiceprint>) -> rusqlite::Result<bool> {
    if prints.is_empty() {
        return Ok(false);
    }
    memory::store_meeting_prints(conn, meeting_id, prints)?;
    // A name already on a past meeting is never turned into a person here: people come from a rename or a confirm.
    memory::reconcile(conn, meeting_id, &memory::Options { match_speakers: true, learn_names: false, in_person: facts.in_person, attendees: facts.attendees.clone() })
}

/// The voice of each tag of a meeting that keeps its tags, from the utterances that fall inside the lines
/// of that tag. A tag whose clips disagree is left out.
pub fn voices_by_tag(facts: &Facts, analysis: &Analysis) -> BTreeMap<String, Voiceprint> {
    let tagged = facts.remote().filter(|l| l.tag.is_some());
    let spans: Vec<Span> = facts.windows(tagged).into_iter().filter_map(|(l, (s, e))| Some(Span { start_ms: s.max(0) as u64, end_ms: e.max(0) as u64, tag: l.tag.clone()? })).collect();
    let by_tag = voiceprint::centroids_by_speaker(&analysis.utterances, |u| memory::tag_by_overlap(u.start_ms, u.end_ms, &spans));
    by_tag
        .into_iter()
        .filter(|(tag, print)| {
            let mut weighted = 0.0f32;
            let mut seconds = 0.0f32;
            for u in analysis.utterances.iter().filter(|u| u.seconds >= voiceprint::MIN_CLIP_SECONDS && memory::tag_by_overlap(u.start_ms, u.end_ms, &spans).as_deref() == Some(tag.as_str())) {
                if let Some(e) = &u.embedding {
                    weighted += super::cluster::cosine(e, &print.embedding) * u.seconds;
                    seconds += u.seconds;
                }
            }
            seconds > 0.0 && weighted / seconds >= MIN_COHERENCE
        })
        .filter_map(|(tag, print)| facts.key_of(&tag).map(|key| (key, print)))
        .collect()
}

/// The voice of each speaker of the new version (by `meeting_speakers` key).
fn voices_by_cluster(facts: &Facts, analysis: &Analysis, plan: &Plan) -> BTreeMap<String, Voiceprint> {
    voiceprint::centroids_by_speaker(&analysis.utterances, |u| u.speaker.and_then(|c| plan.tags.get(&c).cloned()))
        .into_iter()
        .filter_map(|(tag, print)| facts.key_of(&tag).map(|key| (key, print)))
        .collect()
}

// ---------------------------------------------------------------- the job

fn none_found(meeting_id: &str, kind: Kind) -> Outcome {
    Outcome { meeting_id: meeting_id.to_string(), title: String::new(), kind, speakers: 0, lines: 0, version_id: None, active: false, recognize: false, review_ready: false, learned: Learned::default() }
}

fn db_gone() -> JobError {
    JobError::Failed(UserError::db_not_ready())
}

/// Reads the recording and finds the voices in it. Stops the job (cancelled) when the person asks.
fn read_and_analyze(host: &dyn SpeakersHost, ctx: &JobCtx, facts: &Facts, analyzing: &'static str) -> Result<Analysis, JobError> {
    let recording = facts.recording.clone().ok_or_else(|| JobError::Failed(UserError::new("speakers.noRecording")))?;
    ctx.progress(0.0, phase::READING_RECORDING);
    let pcm = host.decode(&recording).map_err(|e| JobError::Failed(UserError::because("speakers.recordingUnreadable", e)))?;
    ctx.check()?;
    let audio = pick_track(&pcm, facts.in_person).map_err(JobError::Failed)?;
    drop(pcm);
    ctx.progress(READ_SHARE, analyzing);

    let mut embedder = host.embedder().map_err(JobError::Failed)?;
    let analysis = offline::analyze(&audio, host.vad(), embedder.as_mut(), RefineConfig::default(), &|| ctx.check().is_err(), &|f| {
        ctx.progress(READ_SHARE + ANALYZE_SHARE * f.clamp(0.0, 1.0) as f64, analyzing)
    });
    if analysis.stopped {
        ctx.check()?;
        return Err(JobError::Cancelled);
    }
    // The last moment to stop: from here on the result is written.
    ctx.check()?;
    Ok(analysis)
}

/// Runs one `speakers` job to the end. Returns the meeting's id.
pub fn run_speakers(host: &dyn SpeakersHost, ctx: &JobCtx) -> Result<String, JobError> {
    let params: SpeakersParams = serde_json::from_value(ctx.job.params.clone()).map_err(|_| JobError::Failed(UserError::new("speakers.jobSettings")))?;
    let meeting_id = params.meeting_id.as_str();
    ctx.check()?;

    if params.recognize {
        return run_recognize(host, ctx, &params);
    }

    let memory_on = host.memory_on();
    let generation = host.forget_generation();
    let facts = query(host.db().as_ref(), |c| load_facts(c, meeting_id, params.base_version_id.as_deref())).ok_or_else(db_gone)?.map_err(JobError::Failed)?;
    if let Some(code) = blocked(&facts, memory_on) {
        // Nothing to do is not a failure: the person is told what the meeting already has.
        return match code {
            "speakers.nothingToPlace" | "speakers.alreadyHasSpeakers" => {
                host.finished(&Outcome { title: params.title.clone(), ..none_found(meeting_id, Kind::NothingToChange) });
                Ok(meeting_id.to_string())
            }
            other => Err(JobError::Failed(UserError::new(other))),
        };
    }
    let analysis = read_and_analyze(host, ctx, &facts, phase::FINDING_SPEAKERS)?;
    ctx.progress(0.96, phase::SAVING_TRANSCRIPT);

    let outcome = match facts.mode() {
        Mode::Find => {
            let plan = plan_find(&facts, &analysis);
            if plan.tags.is_empty() {
                none_found(meeting_id, Kind::NothingToChange)
            } else if plan.tags.len() < 2 && facts.reserved().is_empty() {
                Outcome { speakers: 1, ..none_found(meeting_id, Kind::SingleSpeaker) }
            } else if plan.retag.is_empty() {
                none_found(meeting_id, Kind::NothingToChange)
            } else {
                let version = query(host.db().as_ref(), |c| write_version(c, &facts, meeting_id, &plan)).ok_or_else(db_gone)?.map_err(|e| JobError::Failed(UserError::from(e)))?;
                if memory_on {
                    let prints = voices_by_cluster(&facts, &analysis, &plan);
                    let done = query(host.db().as_ref(), |c| if writes_allowed(host, generation).is_ok() { remember(c, &facts, meeting_id, &prints) } else { Ok(false) }).ok_or_else(db_gone)?;
                    if let Err(error) = done {
                        log::warn!("Find speakers: could not store or match the voices of {meeting_id}: {error}");
                    }
                }
                Outcome { meeting_id: meeting_id.to_string(), title: String::new(), kind: Kind::NewVersion, speakers: plan.tags.len(), lines: plan.retag.len(), version_id: Some(version), active: facts.base_active, recognize: false, review_ready: false, learned: Learned::default() }
            }
        }
        Mode::Voices => {
            let prints = voices_by_tag(&facts, &analysis);
            if prints.is_empty() {
                none_found(meeting_id, Kind::NothingToChange)
            } else {
                let done = query(host.db().as_ref(), |c| if writes_allowed(host, generation).is_ok() { remember(c, &facts, meeting_id, &prints) } else { Ok(false) }).ok_or_else(db_gone)?;
                if let Err(error) = done {
                    log::warn!("Find speakers: could not store or match the voices of {meeting_id}: {error}");
                }
                Outcome { speakers: prints.len(), ..none_found(meeting_id, Kind::Voices) }
            }
        }
    };
    host.finished(&Outcome { title: params.title.clone(), ..outcome });
    ctx.progress(1.0, phase::DONE);
    Ok(meeting_id.to_string())
}

// ---------------------------------------------------------------- recognize people

/// What a run of "Recognize people" has to do for a meeting now, with the voices already stored for it.
/// Reads the database only (it is also what decides whether the model is needed before the job starts).
pub fn recognize_plan(conn: &Connection, facts: &Facts, meeting_id: &str, except_job: &str) -> rusqlite::Result<(BTreeMap<String, Voiceprint>, review::ReadPlan)> {
    let prints = memory::meeting_prints(conn, meeting_id)?;
    let records = review::voice_records(conn, meeting_id)?;
    let you_has_print = memory::person_has_print_from(conn, memory::YOU_ID, meeting_id)?;
    let plan = review::read_plan(facts, &prints, &records, review::had_speakers_job(conn, meeting_id, except_job), you_has_print);
    Ok((prints, plan))
}

/// Why "Recognize people" cannot run for this meeting now, as a code of `backend.json` (`None` when it can). It can
/// when speaker memory is on and either nothing has to be read, or the recording is there, or voices are already stored
/// (the rest are then reported as "no voice: no recording" in the review).
pub fn recognize_blocked(facts: &Facts, prints: &BTreeMap<String, Voiceprint>, plan: &review::ReadPlan, memory_on: bool) -> Option<&'static str> {
    if !memory_on {
        return Some("speakers.memoryOff");
    }
    if plan.is_empty() || !prints.is_empty() {
        return None;
    }
    match facts.recording.as_ref() {
        None => Some("speakers.noRecording"),
        Some(path) if !path.is_file() => Some("speakers.recordingGone"),
        Some(_) => None,
    }
}

/// One speech detector for the many short stretches of audio a job cuts and reads (the model is loaded once).
#[derive(Clone)]
struct SharedVad(Arc<Mutex<Box<dyn Vad>>>);

impl SharedVad {
    fn new(vad: Box<dyn Vad>) -> Self {
        Self(Arc::new(Mutex::new(vad)))
    }

    fn with<R>(&self, f: impl FnOnce(&mut dyn Vad) -> R) -> R {
        let mut guard = self.0.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        f(guard.as_mut())
    }
}

impl Vad for SharedVad {
    fn push_window(&mut self, window: &[f32]) -> bool {
        self.with(|v| v.push_window(window))
    }
    fn reset(&mut self) {
        self.with(|v| v.reset());
    }
    fn name(&self) -> &'static str {
        "shared"
    }
}

/// The speaker model that adds up the time it takes.
struct TimedEmbed<'a> {
    inner: &'a mut dyn Embed,
    spent: Duration,
}

impl Embed for TimedEmbed<'_> {
    fn embed(&mut self, audio: &[f32]) -> Result<Vec<f32>, String> {
        let started = Instant::now();
        let out = self.inner.embed(audio);
        self.spent += started.elapsed();
        out
    }
}

/// Where the time of a "Recognize people" run went (also logged).
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Timings {
    pub decode: Duration,
    pub model_load: Duration,
    /// Telling voices apart over the whole recording (a meeting without speakers).
    pub separate: Duration,
    /// Speech detection of the clips read for the speakers.
    pub vad: Duration,
    /// The speaker model over those clips.
    pub embed: Duration,
    pub speakers_read: usize,
    /// Seconds of speech the clips held.
    pub speech_seconds: f32,
    pub total: Duration,
}

impl Timings {
    fn log(&self, meeting_id: &str) {
        log::info!(
            "Recognize people {meeting_id}: decode {} ms, model {} ms, separate {} ms, read {} voice(s) ({:.0} s of speech): speech detection {} ms + model {} ms, total {} ms",
            self.decode.as_millis(),
            self.model_load.as_millis(),
            self.separate.as_millis(),
            self.speakers_read,
            self.speech_seconds,
            self.vad.as_millis(),
            self.embed.as_millis(),
            self.total.as_millis()
        );
    }
}

/// The samples of the track a meeting's other voices are read from, without copying it when it is a channel.
fn track_samples(pcm: &RecordingPcm, in_person: bool) -> Result<std::borrow::Cow<'_, [i16]>, UserError> {
    use std::borrow::Cow;
    let samples: Cow<[i16]> = match (pcm.layout, in_person, pcm.channels.as_slice()) {
        (RecordingLayout::Split, false, _) => Cow::Borrowed(pcm.them().unwrap_or_default()),
        (_, _, [only]) => Cow::Borrowed(only.as_slice()),
        _ => Cow::Owned(pcm.mixed()),
    };
    if samples.iter().all(|s| (*s as i32).abs() < SILENT_PEAK) {
        return Err(UserError::new("speakers.noSpeech"));
    }
    Ok(samples)
}

/// What cutting the clean clips of one voice out of a track gave.
struct Clips {
    clips: Vec<(Vec<f32>, f32)>,
    seconds: f32,
    stopped: bool,
}

/// Reads the longest of `intervals` (clean stretches of the track, in ms) until [`clips::CAP_SECONDS`] of speech are
/// in: speech detection cuts each into utterances and the speaker model embeds those of at least
/// [`voiceprint::MIN_CLIP_SECONDS`]. Adds the time spent on the detector to `vad_time` and on the model to `embed_time`.
fn read_clips(track: &[i16], intervals: &[clips::Range], vad: &SharedVad, embedder: &mut dyn Embed, cancelled: &dyn Fn() -> bool, vad_time: &mut Duration, embed_time: &mut Duration) -> Clips {
    let mut out = Clips { clips: Vec::new(), seconds: 0.0, stopped: false };
    for interval in clips::longest_first(intervals) {
        if out.seconds >= clips::CAP_SECONDS {
            break;
        }
        if cancelled() {
            out.stopped = true;
            break;
        }
        let (start, end) = clips::head_for(interval, clips::CAP_SECONDS - out.seconds);
        let (from, to) = (((start * 16) as usize).min(track.len()), ((end * 16) as usize).min(track.len()));
        if to <= from {
            continue;
        }
        let audio: Vec<f32> = track[from..to].iter().map(|&x| x as f32 / 32768.0).collect();
        vad.clone().reset();
        let started = Instant::now();
        let mut timed = TimedEmbed { inner: embedder, spent: Duration::ZERO };
        let utterances = embed_recording(&audio, Box::new(vad.clone()), SegmenterConfig::default(), &mut timed, cancelled);
        *embed_time += timed.spent;
        *vad_time += started.elapsed().saturating_sub(timed.spent);
        for u in utterances {
            if let Some(embedding) = u.embedding.filter(|_| u.seconds >= voiceprint::MIN_CLIP_SECONDS) {
                out.seconds += u.seconds;
                out.clips.push((embedding, u.seconds));
            }
        }
    }
    out.stopped |= cancelled();
    out
}

/// The voiceprint of the clips, or why there is none: too little clean speech, or clips that disagree (the audio
/// holds more than one voice).
fn voice_from(read: &Clips) -> Result<Voiceprint, review::Reason> {
    let Some(print) = voiceprint::centroid(read.clips.iter().map(|(e, s)| (e.as_slice(), *s))) else {
        let seconds = read.seconds.round() as i64;
        return Err(if seconds < 1 { review::Reason::new("speakers.noVoiceNoSpeech") } else { review::Reason::new("speakers.noVoiceTooLittle").with("seconds", seconds) });
    };
    let (mut weighted, mut seconds) = (0.0f32, 0.0f32);
    for (embedding, secs) in &read.clips {
        weighted += super::cluster::cosine(embedding, &print.embedding) * secs;
        seconds += secs;
    }
    if seconds > 0.0 && weighted / seconds < MIN_COHERENCE {
        return Err(review::Reason::new("speakers.noVoiceDisagree"));
    }
    Ok(print)
}

/// How the user's own voice came out of a run.
enum YouRead {
    /// A voice read from the clean speech of the user.
    Heard(Voiceprint),
    /// None, and why.
    NoVoice(review::Reason),
}

/// What a run read, written at the end in one go (a stop leaves the meeting as it was).
#[derive(Default)]
struct Reads {
    /// Voices to store, by speaker key.
    prints: BTreeMap<String, Voiceprint>,
    /// Speakers that got no voice, with the reason (a print stored earlier stays).
    no_voice: Vec<(String, review::Reason)>,
    /// Keys that were worked on and have nothing to say (the "separate voices" step).
    marked: Vec<String>,
    you: Option<YouRead>,
}

/// What learning the user's own voice did in a run.
#[derive(Default)]
struct YouOutcome {
    updated: bool,
    known: bool,
    skipped: Option<String>,
}

/// Whether a job may still write what it read: speaker memory is still on, and nobody forgot people since the job
/// started (`generation`). Call it under the database lock, right before writing.
fn writes_allowed(host: &dyn SpeakersHost, generation: u64) -> Result<(), JobError> {
    if !host.memory_on() {
        return Err(JobError::Failed(UserError::new("speakers.memoryOff")));
    }
    if host.forget_generation() != generation {
        return Err(JobError::Cancelled);
    }
    Ok(())
}

/// Writes what a run read: the voices (with how they were read) and why a speaker has none, and the user's own voice.
/// Only for the speakers of the transcript in use now: the version the run read may not be it any more.
fn store_reads(conn: &Connection, facts: &Facts, meeting_id: &str, reads: &Reads) -> Result<YouOutcome, UserError> {
    let active = load_facts(conn, meeting_id, None)?;
    let live = review::remote_keys(&active);
    let keep = |key: &str| !memory::is_voice_key(key) || live.contains(key);
    write_reads(conn, facts, meeting_id, reads, &keep).map_err(UserError::db_write)
}

fn write_reads(conn: &Connection, facts: &Facts, meeting_id: &str, reads: &Reads, keep: &dyn Fn(&str) -> bool) -> rusqlite::Result<YouOutcome> {
    let tx = conn.unchecked_transaction()?;
    let prints: BTreeMap<String, Voiceprint> = reads.prints.iter().filter(|(k, _)| keep(k)).map(|(k, v)| (k.clone(), v.clone())).collect();
    memory::store_meeting_prints(&tx, meeting_id, &prints)?;
    for key in prints.keys() {
        review::set_voice_record(&tx, meeting_id, key, &review::lines_sig(facts, key), None)?;
    }
    for key in reads.marked.iter().filter(|k| keep(k)) {
        review::set_voice_record(&tx, meeting_id, key, &review::lines_sig(facts, key), None)?;
    }
    for (key, reason) in reads.no_voice.iter().filter(|(k, _)| keep(k)) {
        review::set_voice_record(&tx, meeting_id, key, &review::lines_sig(facts, key), Some(reason))?;
        // The clean read found no usable voice, so a voice stored by an older, guessed read is not kept: the review,
        // the same-voice check and a later "Apply" would all use it as if it were this speaker's.
        memory::drop_meeting_print(&tx, meeting_id, key)?;
    }
    let mut you = YouOutcome::default();
    match &reads.you {
        Some(YouRead::Heard(print)) => match memory::learn_you_print(&tx, meeting_id, print, !facts.split)? {
            memory::YouLearned::Added | memory::YouLearned::Updated => {
                you.updated = true;
                review::set_voice_record(&tx, meeting_id, memory::YOU_ID, &review::lines_sig(facts, memory::YOU_ID), None)?;
            }
            memory::YouLearned::Known => {
                you.known = true;
                review::set_voice_record(&tx, meeting_id, memory::YOU_ID, &review::lines_sig(facts, memory::YOU_ID), None)?;
            }
            memory::YouLearned::Mismatch => {
                let reason = review::Reason::new("speakers.youMismatch");
                you.skipped = Some(reason.code.clone());
                review::set_voice_record(&tx, meeting_id, memory::YOU_ID, &review::lines_sig(facts, memory::YOU_ID), Some(&reason))?;
            }
        },
        Some(YouRead::NoVoice(reason)) => {
            you.skipped = Some(reason.code.clone());
            review::set_voice_record(&tx, meeting_id, memory::YOU_ID, &review::lines_sig(facts, memory::YOU_ID), Some(reason))?;
        }
        None => {}
    }
    tx.commit()?;
    Ok(you)
}

/// Shares of the progress bar of "Recognize people".
const DECODE_END: f64 = 0.04;
const SEPARATE_END: f64 = 0.40;
const READ_END: f64 = 0.90;
const YOU_END: f64 = 0.96;

/// A finished "Recognize people" run: what the window is told, and where the time went.
#[derive(Debug, Clone)]
pub struct RecognizeRun {
    pub outcome: Outcome,
    pub timings: Timings,
}

/// "Recognize people": one pass over a past meeting that
/// 1. tells the voices apart first when the lines have no speakers (and writes the new transcript version),
/// 2. reads the voice of each speaker from clean clips (the longest stretches inside the speaker's own lines and
///    clear of every other speaker, up to 90 s), once: one decode of the recording, one load of the speaker model,
/// 3. learns the user's own voice (the microphone of a split recording, or the user's lines of a mixed one),
/// 4. reports why a speaker has no voice.
///
/// It only proposes: it makes no person, names no speaker and teaches no other person (see [`super::apply`]).
/// Everything is read before anything is written, so a stop leaves the meeting as it was. A voice or a reason already
/// stored is not read again unless the transcript changed ([`review::read_plan`]). Speaker memory must be on.
pub fn recognize(host: &dyn SpeakersHost, ctx: &JobCtx, params: &SpeakersParams) -> Result<RecognizeRun, JobError> {
    let started = Instant::now();
    let meeting_id = params.meeting_id.as_str();
    ctx.check()?;
    if !host.memory_on() {
        return Err(JobError::Failed(UserError::new("speakers.memoryOff")));
    }
    let generation = host.forget_generation();
    let job_id = ctx.job.id.clone();
    let loaded = query(host.db().as_ref(), |c| {
        let facts = load_facts(c, meeting_id, params.base_version_id.as_deref())?;
        let (prints, plan) = recognize_plan(c, &facts, meeting_id, &job_id).map_err(UserError::db_read)?;
        Ok::<_, UserError>((facts, prints, plan))
    });
    let (mut facts, stored, mut plan) = loaded.ok_or_else(db_gone)?.map_err(JobError::Failed)?;
    if let Some(code) = recognize_blocked(&facts, &stored, &plan, true) {
        return Err(JobError::Failed(UserError::new(code)));
    }
    let mut timings = Timings::default();
    let mut outcome = Outcome { recognize: true, review_ready: true, title: params.title.clone(), ..none_found(meeting_id, Kind::NothingToChange) };
    let mut reads = Reads::default();
    let cancelled = || ctx.check().is_err();
    let readable = facts.recording.as_ref().is_some_and(|p| p.is_file());

    if !plan.is_empty() && !readable {
        // No recording: say so for each voice that has none, and go on to the proposals.
        for key in &plan.remote {
            if !stored.contains_key(key) {
                reads.no_voice.push((key.clone(), review::Reason::new("speakers.noVoiceNoRecording")));
            }
        }
        plan = review::ReadPlan::default();
    }

    if !plan.is_empty() {
        let recording = facts.recording.clone().ok_or_else(|| JobError::Failed(UserError::new("speakers.noRecording")))?;
        ctx.progress_step(0.0, phase::READING_RECORDING, 0, 1);
        let t = Instant::now();
        let pcm = host.decode(&recording).map_err(|e| JobError::Failed(UserError::because("speakers.recordingUnreadable", e)))?;
        timings.decode = t.elapsed();
        ctx.check()?;
        ctx.progress_step(DECODE_END, phase::SEPARATING, 0, 1);
        let t = Instant::now();
        let mut model = host.embedder().map_err(JobError::Failed)?;
        let vad = SharedVad::new(host.vad());
        timings.model_load = t.elapsed();
        ctx.check()?;

        // 1. A meeting without speakers: tell the voices apart over the whole recording.
        if plan.separate {
            let t = Instant::now();
            let audio = pick_track(&pcm, facts.in_person).map_err(JobError::Failed)?;
            let analysis = offline::analyze(&audio, Box::new(vad.clone()), model.as_mut(), RefineConfig::default(), &cancelled, &|f| {
                ctx.progress_step(DECODE_END + (SEPARATE_END - DECODE_END) * f.clamp(0.0, 1.0) as f64, phase::SEPARATING, 0, 1)
            });
            drop(audio);
            if analysis.stopped {
                ctx.check()?;
                return Err(JobError::Cancelled);
            }
            ctx.check()?;
            let found = (facts.mode() == Mode::Find).then(|| plan_find(&facts, &analysis)).filter(|p| makes_version(&facts, p));
            let sep_key = review::SEPARATE_KEY;
            match &found {
                Some(found) => {
                    let version = query(host.db().as_ref(), |c| write_version(c, &facts, meeting_id, found)).ok_or_else(db_gone)?.map_err(|e| JobError::Failed(UserError::from(e)))?;
                    let made = query(host.db().as_ref(), |c| load_facts(c, meeting_id, Some(&version))).ok_or_else(db_gone)?.map_err(JobError::Failed)?;
                    outcome = Outcome { kind: Kind::NewVersion, speakers: found.tags.len(), lines: found.retag.len(), version_id: Some(version), active: facts.base_active, ..outcome };
                    // The voices of the new speakers are the clusters' (they hold exactly the speech that was told apart).
                    reads.prints = voices_by_cluster(&made, &analysis, found);
                    reads.marked.push(sep_key.to_string());
                    facts = made;
                }
                None => {
                    outcome.kind = if analysis.speakers > 1 { Kind::NothingToChange } else { Kind::SingleSpeaker };
                    reads.marked.push(sep_key.to_string());
                }
            }
            timings.separate = t.elapsed();
            // The speakers the clusters gave no voice (the ones the user named keep their numbers) are read from their lines.
            let current = query(host.db().as_ref(), |c| memory::meeting_prints(c, meeting_id).unwrap_or_default()).ok_or_else(db_gone)?;
            plan.remote = review::remote_keys(&facts).into_iter().filter(|k| !reads.prints.contains_key(k) && !current.contains_key(k)).collect();
        }

        // 2. The voices of the speakers, from clean clips.
        let windows = review::owner_windows(&facts);
        let track = track_samples(&pcm, facts.in_person).map_err(JobError::Failed)?;
        let total = plan.remote.len();
        for (i, key) in plan.remote.iter().enumerate() {
            ctx.check()?;
            let fraction = SEPARATE_END + (READ_END - SEPARATE_END) * i as f64 / total.max(1) as f64;
            ctx.progress_step(fraction, phase::READING_VOICES, i, total);
            let clean = review::clean_ranges(&facts, &windows, key);
            let mut read = read_clips(&track, &clean, &vad, model.as_mut(), &cancelled, &mut timings.vad, &mut timings.embed);
            if !read.stopped && read.seconds < voiceprint::MIN_SPEAKER_SECONDS {
                // A speaker whose turns all lie next to another speaker's (two tags of one person talking in turns) has
                // no stretch that is clear by the margin: try again right up to the other lines and keep the better read.
                let tight = review::clean_ranges_with(&facts, &windows, key, 0);
                if tight != clean {
                    let second = read_clips(&track, &tight, &vad, model.as_mut(), &cancelled, &mut timings.vad, &mut timings.embed);
                    if second.stopped || second.seconds > read.seconds {
                        read = second;
                    }
                }
            }
            if read.stopped {
                ctx.check()?;
                return Err(JobError::Cancelled);
            }
            timings.speakers_read += 1;
            timings.speech_seconds += read.seconds;
            match voice_from(&read) {
                Ok(print) => {
                    reads.prints.insert(key.clone(), print);
                }
                Err(reason) => reads.no_voice.push((key.clone(), reason)),
            }
        }
        ctx.progress_step(READ_END, phase::READING_VOICES, total, total);

        // 3. The user's own voice.
        if plan.you {
            ctx.check()?;
            let mic: &[i16] = pcm.you().filter(|_| facts.split).unwrap_or(&track[..]);
            let clean = review::clean_ranges(&facts, &windows, memory::YOU_ID);
            let read = if mic.iter().any(|s| (*s as i32).abs() >= SILENT_PEAK) {
                read_clips(mic, &clean, &vad, model.as_mut(), &cancelled, &mut timings.vad, &mut timings.embed)
            } else {
                Clips { clips: Vec::new(), seconds: 0.0, stopped: false }
            };
            if read.stopped {
                ctx.check()?;
                return Err(JobError::Cancelled);
            }
            timings.speech_seconds += read.seconds;
            reads.you = Some(match voice_from(&read) {
                Ok(print) => YouRead::Heard(print),
                Err(reason) if reason.code == "speakers.noVoiceTooLittle" => YouRead::NoVoice(review::Reason::new("speakers.youTooLittle").with("seconds", read.seconds.round() as i64)),
                Err(_) => YouRead::NoVoice(review::Reason::new("speakers.youMismatch")),
            });
        }
        ctx.progress_step(YOU_END, phase::MATCHING, 0, 1);
    }

    // The last moment to stop: from here on the reads are written.
    ctx.check()?;
    // Under the database lock: speaker memory still on and nobody forgot people since the start (the job would bring
    // a forgotten person back, with "You" and the voices). A failed write is a failed job, not a result to review.
    let you = query(host.db().as_ref(), |c| {
        writes_allowed(host, generation)?;
        store_reads(c, &facts, meeting_id, &reads).map_err(|e| {
            log::warn!("Recognize people: could not store the voices of {meeting_id}: {}", e.message);
            JobError::Failed(e)
        })
    })
    .ok_or_else(db_gone)??;
    let (stored_now, no_voice) = query(host.db().as_ref(), |c| {
        let prints = memory::meeting_prints(c, meeting_id).unwrap_or_default();
        let keys = review::remote_keys(&facts);
        (keys.iter().filter(|k| prints.contains_key(*k)).count(), keys.iter().filter(|k| !prints.contains_key(*k)).count())
    })
    .unwrap_or((0, 0));
    if outcome.kind == Kind::NothingToChange && stored_now > 0 {
        outcome.kind = Kind::Voices;
    }
    if outcome.speakers == 0 {
        outcome.speakers = stored_now;
    }
    outcome.learned = Learned { self_updated: you.updated, self_known: you.known, self_skipped: you.skipped, no_voice };
    timings.total = started.elapsed();
    timings.log(meeting_id);
    host.finished(&outcome);
    ctx.progress(1.0, phase::DONE);
    Ok(RecognizeRun { outcome, timings })
}

/// Runs one "Recognize people" job. Returns the meeting's id.
fn run_recognize(host: &dyn SpeakersHost, ctx: &JobCtx, params: &SpeakersParams) -> Result<String, JobError> {
    recognize(host, ctx, params).map(|run| run.outcome.meeting_id)
}

/// Whether "Find speakers" would write a new transcript for this plan (the same rule `run_speakers` follows).
fn makes_version(facts: &Facts, plan: &Plan) -> bool {
    !plan.tags.is_empty() && (plan.tags.len() >= 2 || !facts.reserved().is_empty()) && !plan.retag.is_empty()
}

/// Whether the job would put speakers on lines (and not only work out voices): what the import and
/// "Transcribe again" ask before they queue it on their own.
pub fn would_find(facts: &Facts) -> bool {
    facts.mode() == Mode::Find && !facts.candidates().is_empty() && facts.recording.as_ref().is_some_and(|p| p.is_file())
}

#[cfg(test)]
#[path = "past_tests.rs"]
mod tests;
