//! How long NexQ keeps recordings and transcripts. Nothing is ever removed by
//! default: both periods start at "Forever", for every install (an old
//! `config.json` without the setting reads the same).
//!
//! * An expired **recording** (and its waveform) goes to the system trash, and
//!   the meeting keeps everything else.
//! * An expired **transcript** is deleted with its search and RAG rows; the
//!   meeting stays with its title, summary, notes, action items and chapters,
//!   and says when the transcript was removed. With "delete the whole meeting"
//!   the meeting goes through the same path as the Delete button.
//! * A meeting pinned with "Keep" is never touched.
//!
//! [`engine`] decides and does it (testable on an in-memory database), and
//! [`scheduler`] runs it ~5 minutes after start and then daily, never during a
//! meeting or while a recording is saved.

pub mod engine;
pub mod scheduler;

use std::path::Path;
use std::sync::Mutex;

use rusqlite::{params, Connection};
use serde::{Deserialize, Deserializer, Serialize, Serializer};

use crate::db::workspace_migrations::add_column_if_missing;
use crate::user_error::UserError;

/// How long something is kept. `Forever` removes nothing.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, PartialOrd, Ord)]
pub enum Period {
    /// Longest first, so a greater value is a shorter period.
    #[default]
    Forever,
    Year,
    ThreeMonths,
    Month,
    Week,
    Day,
}

impl Period {
    /// The value kept in `config.json` and sent by the webview.
    pub fn as_str(self) -> &'static str {
        match self {
            Period::Forever => "forever",
            Period::Year => "1y",
            Period::ThreeMonths => "3m",
            Period::Month => "1m",
            Period::Week => "1w",
            Period::Day => "1d",
        }
    }

    /// Anything unknown is `Forever`: a value this build does not understand never removes anything.
    pub fn parse(text: &str) -> Period {
        match text {
            "1y" => Period::Year,
            "3m" => Period::ThreeMonths,
            "1m" => Period::Month,
            "1w" => Period::Week,
            "1d" => Period::Day,
            _ => Period::Forever,
        }
    }

    /// Days after which something is expired; None for `Forever`.
    pub fn days(self) -> Option<i64> {
        match self {
            Period::Forever => None,
            Period::Year => Some(365),
            Period::ThreeMonths => Some(90),
            Period::Month => Some(30),
            Period::Week => Some(7),
            Period::Day => Some(1),
        }
    }

    /// The note on a meeting whose transcript was removed ("Transcript removed after 1 month"). The note is
    /// saved as the code of its text, so the window shows it in the user's language, whatever it was then.
    pub fn transcript_note(self) -> UserError {
        match self {
            Period::Year => UserError::new("retention.transcriptRemoved.year"),
            Period::ThreeMonths => UserError::new("retention.transcriptRemoved.threeMonths"),
            Period::Month => UserError::new("retention.transcriptRemoved.month"),
            Period::Week => UserError::new("retention.transcriptRemoved.week"),
            Period::Day => UserError::new("retention.transcriptRemoved.day"),
            Period::Forever => UserError::new("retention.transcriptRemoved.other"),
        }
    }

    /// The note on a meeting whose recording was moved to the trash ("Recording removed after 1 week").
    pub fn recording_note(self) -> UserError {
        match self {
            Period::Year => UserError::new("retention.recordingRemoved.year"),
            Period::ThreeMonths => UserError::new("retention.recordingRemoved.threeMonths"),
            Period::Month => UserError::new("retention.recordingRemoved.month"),
            Period::Week => UserError::new("retention.recordingRemoved.week"),
            Period::Day => UserError::new("retention.recordingRemoved.day"),
            Period::Forever => UserError::new("retention.recordingRemoved.other"),
        }
    }
}

impl Serialize for Period {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(self.as_str())
    }
}

impl<'de> Deserialize<'de> for Period {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        Ok(match serde_json::Value::deserialize(d)? {
            serde_json::Value::String(s) => Period::parse(&s),
            _ => Period::Forever,
        })
    }
}

/// The three settings, as `config.json` (key `retention`) and the webview have them.
/// A missing key, or one this build cannot read, is "keep everything".
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct RetentionSettings {
    pub audio: Period,
    pub transcripts: Period,
    /// When a transcript expires, delete the whole meeting instead.
    pub delete_meeting: bool,
}

impl RetentionSettings {
    /// The saved value of the `retention` key (None when never saved).
    pub fn from_config(saved: Option<serde_json::Value>) -> Self {
        saved.and_then(|v| serde_json::from_value(v).ok()).unwrap_or_default()
    }

    /// Nothing can expire.
    pub fn keeps_everything(&self) -> bool {
        self.audio == Period::Forever && self.transcripts == Period::Forever
    }
}

/// What a run removed, or what a run with these settings would remove now.
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
pub struct Totals {
    /// Meetings whose recording goes to the trash, with how many files and bytes.
    pub audio_meetings: u32,
    pub audio_files: u32,
    pub audio_bytes: u64,
    /// Meetings whose transcript is deleted (the meeting stays), with the lines and their text size.
    pub transcript_meetings: u32,
    pub transcript_segments: u64,
    pub transcript_bytes: u64,
    /// Meetings deleted whole (their recording and transcript are in the bytes).
    pub deleted_meetings: u32,
    pub deleted_bytes: u64,
    /// Meetings a run could not finish (tried again at the next run). Always 0 in a preview.
    pub failed: u32,
    /// The meetings a run changed (recording trashed, transcript deleted, or the whole meeting
    /// deleted), so an open view of one can reload. Empty in a preview.
    #[serde(default)]
    pub meeting_ids: Vec<String>,
    /// The part of `meeting_ids` that no longer exists (deleted whole).
    #[serde(default)]
    pub deleted_meeting_ids: Vec<String>,
}

impl Totals {
    pub fn is_empty(&self) -> bool {
        self.audio_meetings == 0 && self.transcript_meetings == 0 && self.deleted_meetings == 0
    }
}

/// Moves a file to the system trash (Recycle Bin, Trash). A trait so tests can
/// record instead of touching the machine's bin.
pub trait Trasher {
    fn trash(&self, path: &Path) -> Result<(), String>;
}

/// The real system trash.
pub struct SystemTrash;

impl Trasher for SystemTrash {
    fn trash(&self, path: &Path) -> Result<(), String> {
        trash::delete(path).map_err(|e| e.to_string())
    }
}

/// Whether something keeps a meeting (or every meeting) from being touched right now.
pub trait Busy {
    /// A meeting is live or a recording is being saved: nothing runs.
    fn all(&self) -> bool;
    /// Something else works on this meeting (an import, a re-transcription).
    fn meeting(&self, meeting_id: &str) -> bool;
}

type MeetingBusyHook = fn(&str) -> bool;
static MEETING_BUSY_HOOKS: Mutex<Vec<MeetingBusyHook>> = Mutex::new(Vec::new());

/// A job that works on one meeting (re-transcribe, import) registers here so
/// retention leaves that meeting alone while it runs. `hook(meeting_id)` is true while it does.
pub fn register_meeting_busy_hook(hook: MeetingBusyHook) {
    if let Ok(mut hooks) = MEETING_BUSY_HOOKS.lock() {
        if !hooks.iter().any(|h| *h as usize == hook as usize) {
            hooks.push(hook);
        }
    }
}

/// True when any registered job works on `meeting_id`.
pub fn meeting_has_job(meeting_id: &str) -> bool {
    MEETING_BUSY_HOOKS.lock().map(|hooks| hooks.iter().any(|h| h(meeting_id))).unwrap_or(false)
}

/// Tables that belong to a meeting's transcript besides the segments (rows by
/// `meeting_id`). They go with the transcript; a table that does not exist yet
/// is skipped, so a new one (transcript versions, edits) is one line here.
/// Listed children before parents.
pub(crate) const TRANSCRIPT_TABLES: &[&str] = &["transcript_edits", "transcript_versions"];

/// v21: the "Keep" pin, when the meeting was added to NexQ (age counts from it),
/// and the notes shown on a meeting whose recording or transcript was removed.
/// `added_at` of an existing meeting is its start time.
pub fn migrate(conn: &Connection) -> rusqlite::Result<()> {
    add_column_if_missing(conn, "meetings", "keep_forever", "INTEGER NOT NULL DEFAULT 0")?;
    add_column_if_missing(conn, "meetings", "added_at", "TEXT")?;
    add_column_if_missing(conn, "meetings", "transcript_removed_note", "TEXT")?;
    add_column_if_missing(conn, "meetings", "recording_removed_note", "TEXT")?;
    conn.execute_batch("UPDATE meetings SET added_at = start_time WHERE added_at IS NULL")
}

/// Pins or unpins a meeting. A pinned meeting is never removed or trimmed.
pub fn set_keep_forever(conn: &Connection, meeting_id: &str, keep: bool) -> Result<(), UserError> {
    let rows = conn
        .execute("UPDATE meetings SET keep_forever = ?1 WHERE id = ?2", params![keep as i64, meeting_id])
        .map_err(|e| UserError::because("retention.pinFailed", e))?;
    if rows == 0 {
        return Err(UserError::new("transcript.meetingGone"));
    }
    Ok(())
}

/// The pin and the notes of one meeting.
pub struct MeetingFlags {
    pub keep_forever: bool,
    pub transcript_removed_note: Option<String>,
    pub recording_removed_note: Option<String>,
}

/// None when the columns are not there (the upgrade did not run).
pub fn meeting_flags(conn: &Connection, meeting_id: &str) -> Option<MeetingFlags> {
    conn.query_row(
        "SELECT keep_forever, transcript_removed_note, recording_removed_note FROM meetings WHERE id = ?1",
        params![meeting_id],
        |row| {
            Ok(MeetingFlags {
                keep_forever: row.get::<_, i64>(0)? != 0,
                transcript_removed_note: row.get(1)?,
                recording_removed_note: row.get(2)?,
            })
        },
    )
    .ok()
}

/// The ids of the pinned meetings among `ids` (empty when the column is not there).
pub fn pinned_among(conn: &Connection, ids: &[&str]) -> std::collections::HashSet<String> {
    let Ok(json) = serde_json::to_string(ids) else { return Default::default() };
    let Ok(mut stmt) = conn.prepare("SELECT id FROM meetings WHERE keep_forever = 1 AND id IN (SELECT value FROM json_each(?1))") else {
        return Default::default();
    };
    let Ok(rows) = stmt.query_map(params![json], |row| row.get::<_, String>(0)) else { return Default::default() };
    rows.filter_map(Result::ok).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nothing_saved_or_unreadable_keeps_everything() {
        for saved in [None, Some(serde_json::json!(null)), Some(serde_json::json!("1m")), Some(serde_json::json!({ "audio": 7 })), Some(serde_json::json!({}))] {
            let s = RetentionSettings::from_config(saved);
            assert!(s.keeps_everything(), "{s:?}");
            assert!(!s.delete_meeting);
        }
        // a value from a newer build is not understood, so it keeps
        let s = RetentionSettings::from_config(Some(serde_json::json!({ "audio": "2y", "transcripts": "1m", "deleteMeeting": true })));
        assert_eq!((s.audio, s.transcripts, s.delete_meeting), (Period::Forever, Period::Month, true));
    }

    #[test]
    fn periods_round_trip_and_shorter_is_greater() {
        for p in [Period::Forever, Period::Year, Period::ThreeMonths, Period::Month, Period::Week, Period::Day] {
            assert_eq!(Period::parse(p.as_str()), p);
        }
        assert!(Period::Week > Period::Month && Period::Month > Period::Year && Period::Year > Period::Forever);
        let json = serde_json::to_value(RetentionSettings { audio: Period::Week, transcripts: Period::Forever, delete_meeting: true }).unwrap();
        assert_eq!(json, serde_json::json!({ "audio": "1w", "transcripts": "forever", "deleteMeeting": true }));
    }
}
