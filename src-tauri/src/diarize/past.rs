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
use std::sync::Arc;

use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};

use super::assign::{self, Candidate, Timing};
use super::memory::{self, LearnKind, PersonResult, Span};
use super::offline::Analysis;
use super::voiceprint::{self, Voiceprint};
use crate::audio::recording_decode::RecordingPcm;
use crate::audio::recording_format::RecordingLayout;
use crate::db::transcript_versions::{self, NewVersion, Retag};
use crate::jobs::engine::{query, JobCtx, JobDb, JobError};
use crate::jobs::phase;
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
    /// "Recognize people": the same pass, but it always works out the voices of the speakers (also of the
    /// ones the person named) and matches them with the people. Needs speaker memory on.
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
    /// Speakers a remembered person was matched with (named), by "Recognize people".
    pub recognized: usize,
    /// Speakers a remembered person was suggested for ("Alice?"), by "Recognize people".
    pub suggested: usize,
    /// What "Recognize people" learned from the speakers the person named.
    #[serde(flatten)]
    pub learned: Learned,
}

/// What a "Recognize people" run did with people (empty for "Find speakers").
#[derive(Debug, Clone, Default, PartialEq, Serialize)]
pub struct Learned {
    /// Who was learned, matched, suggested or needs a choice.
    pub people: Vec<PersonResult>,
    /// The user's own voice learned this meeting's voice.
    pub self_updated: bool,
    /// The user's own voice already had this meeting's voice.
    pub self_known: bool,
    /// Speakers the person named that have too little speech (or no voice) to learn from.
    pub unheard: usize,
    /// What the run added, to take it back (only when it added something).
    pub undo: Option<Undo>,
}

/// The people and voiceprints a run added.
#[derive(Debug, Clone, Default, PartialEq, Serialize)]
pub struct Undo {
    pub created_people: Vec<String>,
    pub added_prints: Vec<i64>,
}

/// What the job needs from the app. The app implements it ([`crate::jobs::runner`]); the tests use their own.
pub trait SpeakersHost: Send + Sync {
    fn db(&self) -> Arc<dyn JobDb>;
    /// The saved recording as one buffer per channel.
    fn decode(&self, path: &Path) -> Result<RecordingPcm, String>;
    /// Voice activity detection, the speaker model and the clustering over one track (16 kHz mono).
    fn analyze(&self, audio: &[f32], cancelled: &dyn Fn() -> bool, progress: &dyn Fn(f32)) -> Result<Analysis, UserError>;
    /// Speaker memory is on ("Recognize people I've named").
    fn memory_on(&self) -> bool;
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
    /// The person gave this line another speaker.
    pub edited_speaker: bool,
    pub hidden: bool,
}

impl Line {
    /// A line of the other side: not "You".
    fn is_remote(&self) -> bool {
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
    fn remote(&self) -> impl Iterator<Item = &Line> {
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

    fn key_of(&self, tag: &str) -> Option<String> {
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
    fn windows<'a>(&self, lines: impl Iterator<Item = &'a Line>) -> Vec<(&'a Line, (i64, i64))> {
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
            "SELECT id, COALESCE(edited_text, text), speaker, speaker_id, speaker_tag, timestamp_ms, edited_speaker IS NOT NULL, hidden
             FROM transcript_segments
             WHERE meeting_id = ?1 AND version_id = ?2 AND is_final = 1 AND TRIM(COALESCE(edited_text, text)) != ''
             ORDER BY timestamp_ms, id",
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
    Outcome { meeting_id: meeting_id.to_string(), title: String::new(), kind, speakers: 0, lines: 0, version_id: None, active: false, recognize: false, recognized: 0, suggested: 0, learned: Learned::default() }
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

    let analysis = host
        .analyze(&audio, &|| ctx.check().is_err(), &|f| ctx.progress(READ_SHARE + ANALYZE_SHARE * f.clamp(0.0, 1.0) as f64, analyzing))
        .map_err(JobError::Failed)?;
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
                    let done = query(host.db().as_ref(), |c| remember(c, &facts, meeting_id, &prints)).ok_or_else(db_gone)?;
                    if let Err(error) = done {
                        log::warn!("Find speakers: could not store or match the voices of {meeting_id}: {error}");
                    }
                }
                Outcome { meeting_id: meeting_id.to_string(), title: String::new(), kind: Kind::NewVersion, speakers: plan.tags.len(), lines: plan.retag.len(), version_id: Some(version), active: facts.base_active, recognize: false, recognized: 0, suggested: 0, learned: Learned::default() }
            }
        }
        Mode::Voices => {
            let prints = voices_by_tag(&facts, &analysis);
            if prints.is_empty() {
                none_found(meeting_id, Kind::NothingToChange)
            } else {
                let done = query(host.db().as_ref(), |c| remember(c, &facts, meeting_id, &prints)).ok_or_else(db_gone)?;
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

/// The links of a meeting's speaker rows: (person, person offered with "Alice?").
type Links = HashMap<String, (Option<String>, Option<String>)>;

fn links_of(conn: &Connection, meeting_id: &str) -> rusqlite::Result<Links> {
    let mut stmt = conn.prepare("SELECT speaker_id, person_id, suggested_person_id FROM meeting_speakers WHERE meeting_id = ?1")?;
    let rows = stmt.query_map(params![meeting_id], |r| Ok((r.get::<_, String>(0)?, (r.get(1)?, r.get(2)?))))?;
    rows.collect()
}

/// What matching added since `before`: the people speakers were matched with (named) or offered for ("Alice?").
fn new_matches(conn: &Connection, before: &Links, after: &Links) -> Vec<PersonResult> {
    let mut keys: Vec<&String> = after.keys().collect();
    keys.sort();
    let mut out = Vec::new();
    for key in keys {
        let (person, suggestion) = &after[key];
        let old = before.get(key);
        let (id, kind) = if person.is_some() && !old.is_some_and(|o| o.0.is_some()) {
            (person, LearnKind::Matched)
        } else if person.is_none() && suggestion.is_some() && !old.is_some_and(|o| o.1.is_some()) {
            (suggestion, LearnKind::Suggested)
        } else {
            continue;
        };
        let Some(id) = id.as_deref() else { continue };
        let name = memory::person_by_id(conn, id).ok().flatten().map(|p| p.name).unwrap_or_default();
        out.push(PersonResult { person_id: Some(id.to_string()), name, kind });
    }
    out
}

/// Whether the recording must be read: some speaker of the meeting has no voice stored yet (or the lines
/// name no speaker at all). A meeting recorded with speaker memory on has them all, and is only matched.
pub fn needs_analysis(facts: &Facts, prints: &BTreeMap<String, Voiceprint>) -> bool {
    let keys: HashSet<String> = facts.remote().filter_map(|l| l.tag.as_deref().and_then(|t| facts.key_of(t))).collect();
    keys.is_empty() || !keys.iter().all(|k| prints.contains_key(k))
}

/// Why "Recognize people" cannot run for this meeting now, as a code of `backend.json` (`None` when it can).
/// `prints` are the voices already stored for the meeting.
pub fn recognize_blocked(facts: &Facts, prints: &BTreeMap<String, Voiceprint>, memory_on: bool) -> Option<&'static str> {
    if !memory_on {
        return Some("speakers.memoryOff");
    }
    if !needs_analysis(facts, prints) {
        return None;
    }
    match facts.recording.as_ref() {
        None => Some("speakers.noRecording"),
        Some(path) if !path.is_file() => Some("speakers.recordingGone"),
        Some(_) => None,
    }
}

/// Whether "Find speakers" would write a new transcript for this plan (the same rule `run_speakers` follows).
fn makes_version(facts: &Facts, plan: &Plan) -> bool {
    !plan.tags.is_empty() && (plan.tags.len() >= 2 || !facts.reserved().is_empty()) && !plan.retag.is_empty()
}

/// Stores the voices the meeting has none of yet, teaches the people the speakers the person named, then matches
/// the speakers nobody named with the people. A voice already stored is kept, a speaker the person named is never
/// given another name, and a name on the meeting teaches a person (made when there is none) only here, on the
/// person's own request. Running it again adds nothing (see [`memory::learn_named_speakers`]).
fn store_and_match(conn: &Connection, facts: &Facts, meeting_id: &str, prints: &BTreeMap<String, Voiceprint>) -> rusqlite::Result<Learned> {
    let stored = memory::meeting_prints(conn, meeting_id)?;
    let fresh: BTreeMap<String, Voiceprint> = prints.iter().filter(|(key, _)| !stored.contains_key(*key)).map(|(k, v)| (k.clone(), v.clone())).collect();
    memory::store_meeting_prints(conn, meeting_id, &fresh)?;
    // First the names the person typed (they link their speakers), so the matching below only sees what is left.
    let report = memory::learn_named_speakers(conn, meeting_id)?;
    let before = links_of(conn, meeting_id)?;
    memory::reconcile(conn, meeting_id, &memory::Options { match_speakers: true, learn_names: false, in_person: facts.in_person, attendees: facts.attendees.clone() })?;
    let mut people = report.people;
    people.extend(new_matches(conn, &before, &links_of(conn, meeting_id)?));
    Ok(Learned { people, self_updated: report.self_updated, self_known: report.self_known, unheard: report.unheard, undo: None })
}

/// What listening to the microphone of the meeting found.
enum Mic {
    /// Nothing to learn from here: no microphone channel, in person, recording gone, or it could not be read.
    Skip,
    /// The user's voice already has this meeting's.
    Known,
    /// The microphone's voices, and when the other side spoke (in the time of the recording).
    Heard { utterances: Vec<super::pipeline::LabelledUtterance>, remote_speech: Vec<(u64, u64)> },
}

/// An online meeting recorded in two channels has the user on the microphone. Reads that channel, as at the end of a
/// live meeting, to learn the user's own voice from it (only the time the other side is silent counts). It only
/// reads: nothing is written here, so a stop in the middle leaves the meeting as it was (see [`learn_self`]).
/// `from` and `to` are where this step lies on the progress bar. Never fails the job but for a stop.
fn listen_to_mic(host: &dyn SpeakersHost, ctx: &JobCtx, facts: &Facts, meeting_id: &str, (from, to): (f64, f64)) -> Result<Mic, JobError> {
    if facts.in_person || facts.lines.iter().all(Line::is_remote) {
        return Ok(Mic::Skip);
    }
    let Some(path) = facts.recording.as_ref().filter(|p| p.is_file()) else { return Ok(Mic::Skip) };
    let known = query(host.db().as_ref(), |c| memory::person_has_print_from(c, memory::YOU_ID, meeting_id)).ok_or_else(db_gone)?.unwrap_or(false);
    if known {
        return Ok(Mic::Known);
    }
    ctx.check()?;
    let skip = |what: &str, error: &dyn std::fmt::Display| -> Result<Mic, JobError> {
        log::warn!("Recognize people: could not learn your voice from the microphone of {meeting_id} ({what}): {error}");
        Ok(Mic::Skip)
    };
    let pcm = match host.decode(path) {
        Ok(pcm) => pcm,
        Err(e) => return skip("reading the recording", &e),
    };
    let Some(you) = pcm.you().filter(|s| s.iter().any(|x| (*x as i32).abs() >= SILENT_PEAK)) else { return Ok(Mic::Skip) };
    let audio: Vec<f32> = you.iter().map(|&s| s as f32 / 32768.0).collect();
    drop(pcm);
    let analysis = match host.analyze(&audio, &|| ctx.check().is_err(), &|f| ctx.progress(from + (to - from) * f.clamp(0.0, 1.0) as f64, phase::RECOGNIZING_PEOPLE)) {
        Ok(analysis) => analysis,
        Err(e) => return skip("listening", &e),
    };
    if analysis.stopped {
        ctx.check()?;
        return Err(JobError::Cancelled);
    }
    ctx.check()?;
    // When the other side spoke (the microphone also carries them without echo cancelling).
    let remote_speech = facts.windows(facts.remote()).into_iter().map(|(_, (s, e))| (s.max(0) as u64, e.max(0) as u64)).collect();
    Ok(Mic::Heard { utterances: analysis.utterances, remote_speech })
}

/// Teaches the user's own voice what [`listen_to_mic`] heard. Returns whether a voice was learned.
fn learn_self(conn: &Connection, meeting_id: &str, mic: &Mic) -> rusqlite::Result<bool> {
    match mic {
        Mic::Heard { utterances, remote_speech } => memory::learn_you(conn, meeting_id, utterances, remote_speech),
        Mic::Skip | Mic::Known => Ok(false),
    }
}

/// "Recognize people": works out the voice of every speaker of a past meeting that has none stored (also the
/// speakers the person named), teaches the people the speakers the person named (and the user's own voice: the
/// speaker named "You", or the microphone of an online meeting), and matches the speakers nobody named with the
/// people. With every voice already stored (a meeting recorded with speaker memory on) it does not read the
/// recording for them. Everything is read before anything is written, so a stop leaves the meeting as it was.
/// Speaker memory must be on.
fn run_recognize(host: &dyn SpeakersHost, ctx: &JobCtx, params: &SpeakersParams) -> Result<String, JobError> {
    let meeting_id = params.meeting_id.as_str();
    ctx.check()?;
    let fail = |code: &str| JobError::Failed(UserError::new(code));
    let memory_on = host.memory_on();
    if !memory_on {
        return Err(fail("speakers.memoryOff"));
    }
    let loaded = query(host.db().as_ref(), |c| {
        let facts = load_facts(c, meeting_id, params.base_version_id.as_deref())?;
        let stored = memory::meeting_prints(c, meeting_id).map_err(UserError::db_read)?;
        Ok::<_, UserError>((facts, stored))
    });
    let (facts, stored) = loaded.ok_or_else(db_gone)?.map_err(JobError::Failed)?;
    if let Some(code) = recognize_blocked(&facts, &stored, memory_on) {
        return Err(fail(code));
    }
    let warn = |error: rusqlite::Error| {
        log::warn!("Recognize people: could not store or match the voices of {meeting_id}: {error}");
        Learned::default()
    };
    // The voices stored for the meeting before this run: the prints it adds are told apart from them (for Undo).
    let prints_before = query(host.db().as_ref(), memory::snapshot).and_then(Result::ok).map(|(_, prints)| prints);

    let mut outcome = Outcome { recognize: true, title: params.title.clone(), ..none_found(meeting_id, Kind::NothingToChange) };
    let mut learned: Learned;
    let mic;
    if !needs_analysis(&facts, &stored) {
        ctx.progress(0.05, phase::RECOGNIZING_PEOPLE);
        mic = listen_to_mic(host, ctx, &facts, meeting_id, (0.05, 0.9))?;
        ctx.progress(0.92, phase::RECOGNIZING_PEOPLE);
        learned = query(host.db().as_ref(), |c| store_and_match(c, &facts, meeting_id, &BTreeMap::new())).ok_or_else(db_gone)?.unwrap_or_else(warn);
        outcome = Outcome { kind: Kind::Voices, speakers: stored.len(), ..outcome };
    } else {
        let analysis = read_and_analyze(host, ctx, &facts, phase::RECOGNIZING_PEOPLE)?;
        mic = listen_to_mic(host, ctx, &facts, meeting_id, (READ_SHARE + ANALYZE_SHARE, 0.98))?;
        ctx.progress(0.98, phase::SAVING_TRANSCRIPT);
        let plan = (facts.mode() == Mode::Find).then(|| plan_find(&facts, &analysis)).filter(|plan| makes_version(&facts, plan));
        let prints = match &plan {
            Some(plan) => {
                let version = query(host.db().as_ref(), |c| write_version(c, &facts, meeting_id, plan)).ok_or_else(db_gone)?.map_err(|e| JobError::Failed(UserError::from(e)))?;
                // Every speaker of the new version, the ones the person named too; the new voices from their clusters.
                let made = query(host.db().as_ref(), |c| load_facts(c, meeting_id, Some(&version))).ok_or_else(db_gone)?.map_err(JobError::Failed)?;
                let mut prints = voices_by_tag(&made, &analysis);
                prints.extend(voices_by_cluster(&facts, &analysis, plan));
                outcome = Outcome { kind: Kind::NewVersion, speakers: plan.tags.len(), lines: plan.retag.len(), version_id: Some(version), active: facts.base_active, ..outcome };
                prints
            }
            None => voices_by_tag(&facts, &analysis),
        };
        // The speaker rows may have changed with the new version: what the person named is read again.
        learned = query(host.db().as_ref(), |c| store_and_match(c, &facts, meeting_id, &prints)).ok_or_else(db_gone)?.unwrap_or_else(warn);
        if outcome.kind == Kind::NothingToChange && !prints.is_empty() {
            outcome.kind = Kind::Voices;
            outcome.speakers = prints.len();
        }
    }

    match mic {
        Mic::Known => learned.self_known = true,
        Mic::Heard { .. } => {
            if query(host.db().as_ref(), |c| learn_self(c, meeting_id, &mic)).ok_or_else(db_gone)?.unwrap_or_else(|e| {
                log::warn!("Recognize people: could not save your voice from the microphone of {meeting_id}: {e}");
                false
            }) {
                learned.self_updated = true;
            }
        }
        Mic::Skip => {}
    }
    // Undo takes back the people this run made (only those) and the voice prints it added to this meeting.
    let mut created_people: Vec<String> = learned.people.iter().filter(|p| p.kind == LearnKind::New).filter_map(|p| p.person_id.clone()).collect();
    created_people.sort();
    created_people.dedup();
    let mut added_prints: Vec<i64> = match (prints_before, query(host.db().as_ref(), memory::snapshot)) {
        (Some(before), Some(Ok((_, after)))) => after.difference(&before).copied().collect(),
        _ => Vec::new(),
    };
    added_prints.sort_unstable();
    if !created_people.is_empty() || !added_prints.is_empty() {
        learned.undo = Some(Undo { created_people, added_prints });
    }
    outcome.recognized = learned.people.iter().filter(|p| p.kind == LearnKind::Matched).count();
    outcome.suggested = learned.people.iter().filter(|p| p.kind == LearnKind::Suggested).count();
    outcome.learned = learned;
    host.finished(&outcome);
    ctx.progress(1.0, phase::DONE);
    Ok(meeting_id.to_string())
}

/// Whether the job would put speakers on lines (and not only work out voices): what the import and
/// "Transcribe again" ask before they queue it on their own.
pub fn would_find(facts: &Facts) -> bool {
    facts.mode() == Mode::Find && !facts.candidates().is_empty() && facts.recording.as_ref().is_some_and(|p| p.is_file())
}

#[cfg(test)]
#[path = "past_tests.rs"]
mod tests;
