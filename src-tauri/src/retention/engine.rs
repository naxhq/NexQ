//! Decides what has expired and removes it. Everything works on a plain
//! connection, a trash and a busy check, so it is tested without the app.
//!
//! [`plan`] is the single place that picks meetings. A preview (what the
//! settings dialog shows before saving) and a run use the same plan, so the
//! numbers shown are the numbers removed.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use chrono::{DateTime, Duration, Utc};
use rusqlite::{params, Connection};

use super::{Busy, Period, RetentionSettings, Totals, Trasher, TRANSCRIPT_TABLES};
use crate::user_error::UserError;
use crate::workspace::purge::{purge_transcript_chunks, run_if_table};

/// A file that goes to the trash.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FileInfo {
    pub path: PathBuf,
    pub bytes: u64,
}

/// The recording files of one meeting (never empty in a plan).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AudioItem {
    pub meeting_id: String,
    pub files: Vec<FileInfo>,
}

impl AudioItem {
    fn bytes(&self) -> u64 {
        self.files.iter().map(|f| f.bytes).sum()
    }
}

/// A transcript to delete, the meeting stays.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TranscriptItem {
    pub meeting_id: String,
    pub segments: u64,
    pub bytes: u64,
}

/// A meeting deleted whole: its recording (if any) first goes to the trash.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WholeItem {
    pub meeting_id: String,
    pub audio: Option<AudioItem>,
    pub transcript_bytes: u64,
}

/// What is due. The three lists never share a meeting.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Plan {
    pub audio: Vec<AudioItem>,
    pub transcripts: Vec<TranscriptItem>,
    pub whole: Vec<WholeItem>,
}

impl Plan {
    /// What the plan removes, as numbers.
    pub fn totals(&self) -> Totals {
        let mut t = Totals::default();
        for a in &self.audio {
            t.audio_meetings += 1;
            t.audio_files += a.files.len() as u32;
            t.audio_bytes += a.bytes();
        }
        for x in &self.transcripts {
            t.transcript_meetings += 1;
            t.transcript_segments += x.segments;
            t.transcript_bytes += x.bytes;
        }
        for w in &self.whole {
            t.deleted_meetings += 1;
            t.deleted_bytes += w.transcript_bytes + w.audio.as_ref().map(AudioItem::bytes).unwrap_or(0);
        }
        t
    }
}

/// When the meeting was added to NexQ. `added_at` is set when it is added from
/// outside (an import); a meeting that was recorded here has none and is as old
/// as its start.
const ADDED: &str = "COALESCE(added_at, start_time)";

fn is_older_than(added: &str, days: Option<i64>, now: DateTime<Utc>) -> bool {
    let Some(days) = days else { return false };
    // A date that can't be read never expires.
    DateTime::parse_from_rfc3339(added)
        .map(|t| t.with_timezone(&Utc) <= now - Duration::days(days))
        .unwrap_or(false)
}

/// The path as the database names it, when it is a file inside `root` (symlinks
/// and `..` resolved). Err when it exists but is somewhere else.
fn inside(root: &Path, path: &Path) -> Result<Option<(PathBuf, u64)>, ()> {
    let Ok(real) = std::fs::canonicalize(path) else { return Ok(None) }; // already gone
    if real.starts_with(root) && real != root && real.is_file() {
        let bytes = std::fs::metadata(&real).map(|m| m.len()).unwrap_or(0);
        Ok(Some((real, bytes)))
    } else {
        Err(())
    }
}

/// The recording files of `meeting_id`: the ones the database names plus any
/// `<id>.*` beside them in the recordings folder (waveform, a sides file).
/// None when a named file is outside the folder: that meeting is left alone,
/// whatever the database says (never an auto-exported or imported original).
fn recording_files(root: &Path, dir: &Path, meeting_id: &str, named: &[Option<String>]) -> Option<Vec<FileInfo>> {
    let mut found: BTreeMap<PathBuf, FileInfo> = BTreeMap::new();
    for p in named.iter().flatten().filter(|p| !p.is_empty()) {
        let path = PathBuf::from(p);
        match inside(root, &path) {
            Ok(Some((real, bytes))) => {
                found.insert(real, FileInfo { path, bytes });
            }
            Ok(None) => {}
            Err(()) => {
                log::warn!("Retention leaves meeting {meeting_id} alone: its recording is outside NexQ's recordings folder");
                return None;
            }
        }
    }
    let prefix = format!("{meeting_id}.");
    if let Ok(entries) = std::fs::read_dir(dir) {
        for entry in entries.flatten() {
            if !entry.file_name().to_string_lossy().starts_with(&prefix) {
                continue;
            }
            let path = entry.path();
            if let Ok(Some((real, bytes))) = inside(root, &path) {
                found.entry(real).or_insert(FileInfo { path, bytes });
            }
        }
    }
    Some(found.into_values().collect())
}

/// The lines of a meeting's transcript and the size of their text.
fn transcript_size(conn: &Connection, meeting_id: &str) -> (u64, u64) {
    let (segments, bytes): (i64, i64) = conn
        .query_row(
            "SELECT COUNT(*), COALESCE(SUM(LENGTH(CAST(text AS BLOB))), 0) FROM transcript_segments WHERE meeting_id = ?1",
            params![meeting_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .unwrap_or((0, 0));
    // meetings saved before the segments table keep their text in this column
    let legacy: i64 = conn
        .query_row("SELECT LENGTH(CAST(transcript AS BLOB)) FROM meetings WHERE id = ?1", params![meeting_id], |r| r.get::<_, Option<i64>>(0))
        .ok()
        .flatten()
        .unwrap_or(0);
    let legacy = if legacy > 2 { legacy as u64 } else { 0 };
    (segments.max(0) as u64 + u64::from(legacy > 0 && segments == 0), bytes.max(0) as u64 + legacy)
}

/// What is due at `now` under `settings`. `skip` is true for a meeting that must
/// not be touched right now (live, or working in a job). Pinned meetings are never
/// in it. Err when the meetings can't be read: nothing is then removed.
pub fn plan(conn: &Connection, settings: &RetentionSettings, now: DateTime<Utc>, dir: &Path, skip: &dyn Fn(&str) -> bool) -> Result<Plan, UserError> {
    let mut plan = Plan::default();
    if settings.keeps_everything() {
        return Ok(plan);
    }
    let root = std::fs::canonicalize(dir).ok();
    let rows: Vec<(String, String, Option<String>, Option<String>)> = {
        let mut stmt = conn
            .prepare(&format!(
                "SELECT id, {ADDED}, recording_path, waveform_path FROM meetings WHERE COALESCE(keep_forever, 0) = 0 ORDER BY {ADDED}"
            ))
            .map_err(UserError::db_read)?;
        let mapped = stmt
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))
            .map_err(UserError::db_read)?;
        mapped.filter_map(Result::ok).collect()
    };
    let (audio_days, transcript_days) = (settings.audio.days(), settings.transcripts.days());
    for (id, added, rec, wave) in rows {
        let audio_due = is_older_than(&added, audio_days, now);
        let transcript_due = is_older_than(&added, transcript_days, now);
        if !(audio_due || transcript_due) || skip(&id) {
            continue;
        }
        let files = || -> Option<Vec<FileInfo>> {
            let root = root.as_ref()?;
            recording_files(root, dir, &id, &[rec.clone(), wave.clone()])
        };
        if transcript_due && settings.delete_meeting {
            // The recording goes with the meeting, whatever its own period says. A recording that
            // can't be moved to the trash safely (outside the folder) keeps the meeting too.
            let audio = match files() {
                Some(f) if f.is_empty() => None,
                Some(f) => Some(AudioItem { meeting_id: id.clone(), files: f }),
                None if rec.as_deref().unwrap_or("").is_empty() && wave.as_deref().unwrap_or("").is_empty() => None,
                None => continue,
            };
            plan.whole.push(WholeItem { meeting_id: id.clone(), audio, transcript_bytes: transcript_size(conn, &id).1 });
            continue;
        }
        if audio_due {
            if let Some(f) = files().filter(|f| !f.is_empty()) {
                plan.audio.push(AudioItem { meeting_id: id.clone(), files: f });
            }
        }
        if transcript_due {
            let (segments, bytes) = transcript_size(conn, &id);
            if segments > 0 {
                plan.transcripts.push(TranscriptItem { meeting_id: id.clone(), segments, bytes });
            }
        }
    }
    Ok(plan)
}

/// What these settings would remove now (a dry run).
pub fn preview(conn: &Connection, settings: &RetentionSettings, now: DateTime<Utc>, dir: &Path, skip: &dyn Fn(&str) -> bool) -> Result<Totals, UserError> {
    plan(conn, settings, now, dir, skip).map(|p| p.totals())
}

/// Moves a meeting's recording files to the trash and clears them from the
/// meeting, leaving a note. Nothing is cleared unless every file went.
pub fn apply_audio(conn: &Connection, dir: &Path, trasher: &dyn Trasher, item: &AudioItem, period: Period) -> Result<(), String> {
    let root = std::fs::canonicalize(dir).map_err(|e| format!("The recordings folder can't be read: {e}"))?;
    for file in &item.files {
        match inside(&root, &file.path) {
            Ok(Some(_)) => trasher.trash(&file.path).map_err(|e| format!("Couldn't move {} to the trash: {e}", file.path.display()))?,
            Ok(None) => {} // gone since the plan
            Err(()) => return Err(format!("{} is not in the recordings folder", file.path.display())),
        }
    }
    conn.execute(
        "UPDATE meetings SET recording_path = NULL, recording_size = NULL, waveform_path = NULL, recording_offset_ms = NULL,
                recording_removed_note = ?1 WHERE id = ?2",
        params![period.recording_note().code, item.meeting_id],
    )
    .map_err(|e| format!("Couldn't update the meeting: {e}"))?;
    Ok(())
}

/// Deletes a meeting's transcript with its search and RAG rows (and the tables
/// of [`TRANSCRIPT_TABLES`]); the meeting, its summary, notes, action items and
/// chapters stay, with a note.
pub fn apply_transcript(conn: &Connection, item: &TranscriptItem, period: Period) -> Result<(), String> {
    let id = item.meeting_id.as_str();
    let tx = conn.unchecked_transaction().map_err(|e| format!("Couldn't start: {e}"))?;
    let m = &id as &dyn rusqlite::ToSql;
    tx.execute("DELETE FROM transcript_segments WHERE meeting_id = ?1", params![id]).map_err(|e| format!("Couldn't delete the transcript: {e}"))?;
    for table in TRANSCRIPT_TABLES {
        run_if_table(&tx, table, &format!("DELETE FROM {table} WHERE meeting_id = ?1"), &[m])?;
    }
    crate::db::translation::delete_meeting_translations(&tx, id).map_err(|e| format!("Couldn't delete the translations: {e}"))?;
    // what search and the RAG index hold of it (the meeting's recap card is not the transcript)
    run_if_table(&tx, "search_passages", "DELETE FROM search_passages WHERE kind = 'transcript' AND ref_id = ?1", &[m])?;
    run_if_table(&tx, "search_sources", "DELETE FROM search_sources WHERE kind = 'transcript' AND ref_id = ?1", &[m])?;
    purge_transcript_chunks(&tx, id)?;
    tx.execute(
        "UPDATE meetings SET transcript = '[]', transcript_removed_note = ?1 WHERE id = ?2",
        params![period.transcript_note().code, id],
    )
    .map_err(|e| format!("Couldn't update the meeting: {e}"))?;
    tx.commit().map_err(|e| format!("Couldn't save: {e}"))
}

/// Lends the database connection for one step (and gives it back before the
/// next, so a live meeting's writer is never kept waiting). False when it can't be had.
pub type Lender<'a> = &'a dyn Fn(&mut dyn FnMut(&Connection)) -> bool;

fn with<R>(lender: Lender, f: impl FnOnce(&Connection) -> R) -> Option<R> {
    let mut f = Some(f);
    let mut out = None;
    let got = lender(&mut |conn| {
        if let Some(f) = f.take() {
            out = Some(f(conn));
        }
    });
    if got {
        out
    } else {
        None
    }
}

/// Where and how a run works.
pub struct Env<'a> {
    pub dir: &'a Path,
    pub trasher: &'a dyn Trasher,
    pub busy: &'a dyn Busy,
    pub now: DateTime<Utc>,
}

/// Removes what is due. Nothing runs when the settings keep everything or while
/// a meeting is live or a recording is saving; a meeting with a job of its own is
/// skipped; the check is repeated before every meeting. `delete_meeting` is the
/// application's own Delete path (rows of every table, workspace and chat data), called
/// without the connection lent. A meeting that fails stays for the next run.
pub fn execute(lender: Lender, settings: &RetentionSettings, env: &Env, delete_meeting: &mut dyn FnMut(&str) -> Result<(), String>) -> Totals {
    let mut done = Totals::default();
    if settings.keeps_everything() || env.busy.all() {
        return done;
    }
    let skip = |id: &str| env.busy.meeting(id);
    let planned = match with(lender, |conn| plan(conn, settings, env.now, env.dir, &skip)) {
        Some(Ok(p)) => p,
        Some(Err(e)) => {
            log::warn!("Retention did not run: {e}");
            return done;
        }
        None => return done,
    };
    let stop = |id: &str| env.busy.all() || env.busy.meeting(id);

    for item in &planned.audio {
        if env.busy.all() {
            break;
        }
        if stop(&item.meeting_id) {
            continue;
        }
        match with(lender, |c| apply_audio(c, env.dir, env.trasher, item, settings.audio)) {
            Some(Ok(())) => {
                done.audio_meetings += 1;
                done.audio_files += item.files.len() as u32;
                done.audio_bytes += item.bytes();
                note_meeting(&mut done, &item.meeting_id);
            }
            other => fail(&mut done, "recording", &item.meeting_id, other),
        }
    }
    for item in &planned.transcripts {
        if env.busy.all() {
            break;
        }
        if stop(&item.meeting_id) {
            continue;
        }
        match with(lender, |c| apply_transcript(c, item, settings.transcripts)) {
            Some(Ok(())) => {
                done.transcript_meetings += 1;
                done.transcript_segments += item.segments;
                done.transcript_bytes += item.bytes;
                note_meeting(&mut done, &item.meeting_id);
            }
            other => fail(&mut done, "transcript", &item.meeting_id, other),
        }
    }
    for item in &planned.whole {
        if env.busy.all() {
            break;
        }
        if stop(&item.meeting_id) {
            continue;
        }
        // the recording is recoverable from the trash even though the meeting is gone
        if let Some(audio) = &item.audio {
            match with(lender, |c| apply_audio(c, env.dir, env.trasher, audio, settings.transcripts)) {
                Some(Ok(())) => {}
                other => {
                    fail(&mut done, "recording", &item.meeting_id, other);
                    continue;
                }
            }
        }
        match delete_meeting(&item.meeting_id) {
            Ok(()) => {
                done.deleted_meetings += 1;
                done.deleted_bytes += item.transcript_bytes + item.audio.as_ref().map(AudioItem::bytes).unwrap_or(0);
                note_meeting(&mut done, &item.meeting_id);
                done.deleted_meeting_ids.push(item.meeting_id.clone());
            }
            Err(e) => {
                log::warn!("Retention could not delete meeting {}: {e}", item.meeting_id);
                done.failed += 1;
            }
        }
    }
    log::info!(
        "Retention: {} recordings ({} files, {} bytes) to the trash, {} transcripts ({} lines) deleted, {} meetings deleted, {} failed",
        done.audio_meetings,
        done.audio_files,
        done.audio_bytes,
        done.transcript_meetings,
        done.transcript_segments,
        done.deleted_meetings,
        done.failed
    );
    done
}

fn note_meeting(done: &mut Totals, meeting_id: &str) {
    if !done.meeting_ids.iter().any(|id| id == meeting_id) {
        done.meeting_ids.push(meeting_id.to_string());
    }
}

fn fail(done: &mut Totals, what: &str, meeting_id: &str, result: Option<Result<(), String>>) {
    done.failed += 1;
    match result {
        Some(Err(e)) => log::warn!("Retention could not remove the {what} of meeting {meeting_id}: {e}"),
        _ => log::warn!("Retention could not remove the {what} of meeting {meeting_id}: the database was not available"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::workspace::test_support::memory_db;
    use std::sync::Mutex;

    /// A trash that records what it was given and removes the file, like the real one.
    #[derive(Default)]
    struct MockTrash {
        trashed: Mutex<Vec<PathBuf>>,
        fail_for: Mutex<Option<String>>,
    }

    impl Trasher for MockTrash {
        fn trash(&self, path: &Path) -> Result<(), String> {
            if let Some(name) = self.fail_for.lock().unwrap().as_deref() {
                if path.to_string_lossy().contains(name) {
                    return Err("the bin is full".into());
                }
            }
            std::fs::remove_file(path).map_err(|e| e.to_string())?;
            self.trashed.lock().unwrap().push(path.to_path_buf());
            Ok(())
        }
    }

    impl MockTrash {
        fn names(&self) -> Vec<String> {
            let mut v: Vec<String> = self.trashed.lock().unwrap().iter().map(|p| p.file_name().unwrap().to_string_lossy().into_owned()).collect();
            v.sort();
            v
        }
    }

    #[derive(Default)]
    struct MockBusy {
        all: bool,
        meetings: Vec<String>,
    }

    impl Busy for MockBusy {
        fn all(&self) -> bool {
            self.all
        }
        fn meeting(&self, id: &str) -> bool {
            self.meetings.iter().any(|m| m == id)
        }
    }

    struct Rig {
        conn: Connection,
        root: PathBuf,
        dir: PathBuf,
        now: DateTime<Utc>,
    }

    impl Rig {
        fn new(name: &str) -> Self {
            let root = std::env::temp_dir().join(format!("nexq-retention-{name}-{}", uuid::Uuid::new_v4()));
            let dir = root.join("recordings");
            std::fs::create_dir_all(&dir).unwrap();
            let now = DateTime::parse_from_rfc3339("2026-12-01T12:00:00Z").unwrap().with_timezone(&Utc);
            Rig { conn: memory_db(), root, dir, now }
        }

        /// A meeting added `days` ago with a 10 byte recording and a 3 byte waveform, and 2 lines
        /// of 5 bytes each.
        fn meeting(&self, id: &str, days: i64) {
            let start = (self.now - Duration::days(days)).to_rfc3339();
            self.conn.execute("INSERT INTO meetings (id, title, start_time, summary) VALUES (?1, ?1, ?2, 'A summary')", params![id, start]).unwrap();
            let (rec, wave) = (self.dir.join(format!("{id}.ogg")), self.dir.join(format!("{id}.waveform.json")));
            std::fs::write(&rec, b"0123456789").unwrap();
            std::fs::write(&wave, b"{}\n").unwrap();
            self.conn
                .execute(
                    "UPDATE meetings SET recording_path = ?1, waveform_path = ?2, recording_size = 10, recording_offset_ms = 5 WHERE id = ?3",
                    params![rec.to_string_lossy(), wave.to_string_lossy(), id],
                )
                .unwrap();
            for i in 0..2 {
                self.conn
                    .execute(
                        "INSERT INTO transcript_segments (id, meeting_id, text, speaker, timestamp_ms, is_final, confidence, created_at)
                         VALUES (?1, ?2, 'hello', 'User', ?3, 1, 1.0, ?4)",
                        params![format!("{id}-s{i}"), id, i * 1000, start],
                    )
                    .unwrap();
            }
        }

        fn settings(&self, audio: Period, transcripts: Period, delete: bool) -> RetentionSettings {
            RetentionSettings { audio, transcripts, delete_meeting: delete }
        }

        fn plan(&self, s: &RetentionSettings) -> Plan {
            plan(&self.conn, s, self.now, &self.dir, &|_| false).unwrap()
        }

        fn run(&self, s: &RetentionSettings, trash: &MockTrash, busy: &MockBusy) -> Totals {
            let lender = |f: &mut dyn FnMut(&Connection)| {
                f(&self.conn);
                true
            };
            let env = Env { dir: &self.dir, trasher: trash, busy, now: self.now };
            let mut delete = |id: &str| -> Result<(), String> {
                crate::workspace::purge::purge_meeting(&self.conn, id).map(|_| ())
            };
            execute(&lender, s, &env, &mut delete)
        }

        fn count(&self, sql: &str) -> i64 {
            self.conn.query_row(sql, [], |r| r.get(0)).unwrap()
        }

        fn ids(items: &[AudioItem]) -> Vec<&str> {
            items.iter().map(|a| a.meeting_id.as_str()).collect()
        }
    }

    impl Drop for Rig {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.root);
        }
    }

    const AGES: [(&str, i64); 6] = [("today", 0), ("two_days", 2), ("ten_days", 10), ("forty_days", 40), ("hundred_days", 100), ("old", 400)];

    fn rig_with_ages(name: &str) -> Rig {
        let rig = Rig::new(name);
        for (id, days) in AGES {
            rig.meeting(id, days);
        }
        rig
    }

    #[test]
    fn forever_removes_nothing_even_for_ancient_meetings() {
        let rig = rig_with_ages("forever");
        let s = RetentionSettings::default();
        assert!(s.keeps_everything());
        assert_eq!(rig.plan(&s), Plan::default());
        let trash = MockTrash::default();
        assert!(rig.run(&s, &trash, &MockBusy::default()).is_empty());
        assert!(trash.names().is_empty());
        assert_eq!(rig.count("SELECT COUNT(*) FROM transcript_segments"), 12);
        assert_eq!(rig.count("SELECT COUNT(*) FROM meetings WHERE recording_path IS NOT NULL"), 6);
        // the delete flag alone does nothing either
        assert!(rig.plan(&rig.settings(Period::Forever, Period::Forever, true)).whole.is_empty());
    }

    #[test]
    fn recordings_expire_by_age_for_each_period() {
        let rig = rig_with_ages("ages");
        let due = |p: Period| -> Vec<String> {
            let mut v: Vec<String> = Rig::ids(&rig.plan(&rig.settings(p, Period::Forever, false)).audio).iter().map(|s| s.to_string()).collect();
            v.sort();
            v
        };
        assert_eq!(due(Period::Year), vec!["old"]);
        assert_eq!(due(Period::ThreeMonths), vec!["hundred_days", "old"]);
        assert_eq!(due(Period::Month), vec!["forty_days", "hundred_days", "old"]);
        assert_eq!(due(Period::Week), vec!["forty_days", "hundred_days", "old", "ten_days"]);
        assert_eq!(due(Period::Day), vec!["forty_days", "hundred_days", "old", "ten_days", "two_days"]);
        // today is never due, and audio periods leave transcripts alone
        let p = rig.plan(&rig.settings(Period::Day, Period::Forever, false));
        assert!(p.transcripts.is_empty() && p.whole.is_empty());
    }

    #[test]
    fn a_meeting_exactly_at_the_limit_is_due_and_one_just_inside_is_not() {
        let rig = Rig::new("edge");
        rig.meeting("at_limit", 7);
        rig.meeting("inside", 6);
        let p = rig.plan(&rig.settings(Period::Week, Period::Forever, false));
        assert_eq!(Rig::ids(&p.audio), vec!["at_limit"]);
    }

    #[test]
    fn age_counts_from_when_the_meeting_was_added_not_when_it_started() {
        let rig = Rig::new("added");
        rig.meeting("imported", 400); // recorded long ago ...
        rig.meeting("old_row", 400);
        rig.conn.execute("UPDATE meetings SET added_at = ?1 WHERE id = 'imported'", params![(rig.now - Duration::days(1)).to_rfc3339()]).unwrap(); // ... added yesterday
        let p = rig.plan(&rig.settings(Period::Month, Period::Month, false));
        assert_eq!(Rig::ids(&p.audio), vec!["old_row"], "the imported one is a day old in NexQ");
        assert_eq!(p.transcripts.len(), 1);
    }

    #[test]
    fn pinned_meetings_are_never_touched() {
        let rig = rig_with_ages("pin");
        crate::retention::set_keep_forever(&rig.conn, "old", true).unwrap();
        crate::retention::set_keep_forever(&rig.conn, "hundred_days", true).unwrap();
        for delete in [false, true] {
            let p = rig.plan(&rig.settings(Period::Day, Period::Day, delete));
            let all: Vec<&str> = p.audio.iter().map(|a| a.meeting_id.as_str()).chain(p.transcripts.iter().map(|t| t.meeting_id.as_str())).chain(p.whole.iter().map(|w| w.meeting_id.as_str())).collect();
            assert!(!all.contains(&"old") && !all.contains(&"hundred_days"), "{all:?}");
            assert!(all.contains(&"forty_days"));
        }
        let trash = MockTrash::default();
        rig.run(&rig.settings(Period::Day, Period::Day, true), &trash, &MockBusy::default());
        assert_eq!(rig.count("SELECT COUNT(*) FROM meetings WHERE id IN ('old', 'hundred_days')"), 2);
        assert!(trash.names().iter().all(|n| !n.starts_with("old.") && !n.starts_with("hundred_days.")));
        // unpinning makes it due again
        crate::retention::set_keep_forever(&rig.conn, "old", false).unwrap();
        assert!(Rig::ids(&rig.plan(&rig.settings(Period::Year, Period::Forever, false)).audio).contains(&"old"));
        assert!(crate::retention::set_keep_forever(&rig.conn, "nope", true).is_err());
    }

    #[test]
    fn nothing_runs_while_a_meeting_is_live_or_saving_and_a_busy_meeting_is_skipped() {
        let rig = rig_with_ages("busy");
        let s = rig.settings(Period::Week, Period::Week, false);
        let trash = MockTrash::default();
        let busy_all = MockBusy { all: true, ..Default::default() };
        assert!(rig.run(&s, &trash, &busy_all).is_empty());
        assert!(trash.names().is_empty());
        assert_eq!(rig.count("SELECT COUNT(*) FROM transcript_segments"), 12);

        // a job on one meeting (an import, a re-transcription) leaves only that one alone
        let busy_one = MockBusy { meetings: vec!["old".into()], ..Default::default() };
        let done = rig.run(&s, &trash, &busy_one);
        assert_eq!(done.audio_meetings, 3);
        assert_eq!(done.transcript_meetings, 3);
        // the run says which meetings it changed (each once), so open views can reload
        let mut ids = done.meeting_ids.clone();
        ids.sort();
        assert_eq!(ids, vec!["forty_days", "hundred_days", "ten_days"]);
        assert!(done.deleted_meeting_ids.is_empty(), "no meeting is deleted whole here");
        assert_eq!(rig.count("SELECT COUNT(*) FROM transcript_segments WHERE meeting_id = 'old'"), 2);
        assert!(rig.dir.join("old.ogg").exists());
    }

    #[test]
    fn a_meeting_that_goes_busy_midway_stops_the_run() {
        let rig = rig_with_ages("midway");
        struct Flip(std::cell::Cell<u32>);
        impl Busy for Flip {
            fn all(&self) -> bool {
                // not busy for the first checks, busy after the first removal
                let n = self.0.get();
                self.0.set(n + 1);
                n >= 3
            }
            fn meeting(&self, _: &str) -> bool {
                false
            }
        }
        let trash = MockTrash::default();
        let lender = |f: &mut dyn FnMut(&Connection)| {
            f(&rig.conn);
            true
        };
        let busy = Flip(std::cell::Cell::new(0));
        let env = Env { dir: &rig.dir, trasher: &trash, busy: &busy, now: rig.now };
        let s = rig.settings(Period::Day, Period::Forever, false);
        let done = execute(&lender, &s, &env, &mut |_| Ok(()));
        assert!(done.audio_meetings >= 1 && done.audio_meetings < 5, "{done:?}");
    }

    #[test]
    fn recordings_go_to_the_trash_with_their_waveform_and_the_meeting_keeps_the_rest() {
        let rig = rig_with_ages("audio");
        let trash = MockTrash::default();
        let s = rig.settings(Period::Month, Period::Forever, false);
        let done = rig.run(&s, &trash, &MockBusy::default());
        assert_eq!((done.audio_meetings, done.audio_files, done.audio_bytes), (3, 6, 3 * 13));
        assert_eq!(trash.names(), vec!["forty_days.ogg", "forty_days.waveform.json", "hundred_days.ogg", "hundred_days.waveform.json", "old.ogg", "old.waveform.json"]);
        let (rec, wave, size, note, summary): (Option<String>, Option<String>, Option<i64>, Option<String>, String) = rig
            .conn
            .query_row("SELECT recording_path, waveform_path, recording_size, recording_removed_note, summary FROM meetings WHERE id = 'old'", [], |r| {
                Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?))
            })
            .unwrap();
        assert_eq!((rec, wave, size), (None, None, None));
        assert_eq!(note.as_deref(), Some("retention.recordingRemoved.month"));
        assert_eq!(Period::Month.recording_note().message, "Recording removed after 1 month");
        assert_eq!(summary, "A summary");
        assert_eq!(rig.count("SELECT COUNT(*) FROM transcript_segments"), 12, "transcripts stay");
        assert!(rig.dir.join("ten_days.ogg").exists());
        // a second run finds nothing
        assert!(rig.run(&s, &trash, &MockBusy::default()).is_empty());
    }

    #[test]
    fn a_failed_trash_keeps_the_recording_and_the_meeting_fields_for_the_next_run() {
        let rig = rig_with_ages("trashfail");
        let trash = MockTrash::default();
        *trash.fail_for.lock().unwrap() = Some("old.waveform".into());
        let s = rig.settings(Period::Year, Period::Forever, false);
        let done = rig.run(&s, &trash, &MockBusy::default());
        assert_eq!((done.audio_meetings, done.failed), (0, 1));
        assert!(rig.count("SELECT COUNT(*) FROM meetings WHERE id = 'old' AND recording_path IS NOT NULL") == 1);
        // the bin works again: the waveform that is left is still found and the fields are cleared
        *trash.fail_for.lock().unwrap() = None;
        let done = rig.run(&s, &trash, &MockBusy::default());
        assert_eq!(done.audio_meetings, 1);
        assert!(rig.count("SELECT COUNT(*) FROM meetings WHERE id = 'old' AND recording_path IS NULL") == 1);
    }

    #[test]
    fn files_outside_the_recordings_folder_are_never_moved() {
        let rig = Rig::new("outside");
        rig.meeting("m", 400);
        let exported = rig.root.join("exports");
        std::fs::create_dir_all(&exported).unwrap();
        let copy = exported.join("m.ogg");
        std::fs::write(&copy, b"auto exported").unwrap();
        let sneaky = rig.dir.join("..").join("exports").join("m.ogg");
        rig.conn.execute("UPDATE meetings SET recording_path = ?1", params![sneaky.to_string_lossy()]).unwrap();
        let s = rig.settings(Period::Day, Period::Day, true);
        assert_eq!(rig.plan(&s), Plan::default(), "the recording is not NexQ's to move, so the meeting is left alone");
        let trash = MockTrash::default();
        assert!(rig.run(&s, &trash, &MockBusy::default()).is_empty());
        assert!(copy.exists() && trash.names().is_empty());
        assert_eq!(rig.count("SELECT COUNT(*) FROM meetings"), 1);
    }

    fn index_the_transcript(rig: &Rig, id: &str) {
        let c = &rig.conn;
        c.execute("INSERT INTO search_passages (kind, ref_id, text) VALUES ('transcript', ?1, 'budget talk')", params![id]).unwrap();
        c.execute("INSERT INTO search_passages (kind, ref_id, text) VALUES ('document', ?1, 'a document with the same id')", params![id]).unwrap();
        c.execute("INSERT INTO search_sources (kind, ref_id) VALUES ('transcript', ?1)", params![id]).unwrap();
        let file_id = format!("transcript_{id}_0");
        c.execute("INSERT INTO rag_chunks (chunk_id, file_id, chunk_index, text, token_count, source_type, created_at) VALUES (?1, ?2, 0, 'budget talk', 2, 'transcript', 'now')", params![format!("c-{id}"), file_id]).unwrap();
        c.execute("INSERT INTO rag_embeddings (chunk_id, embedding) VALUES (?1, x'00')", params![format!("c-{id}")]).unwrap();
        c.execute("INSERT INTO meeting_action_items (id, meeting_id, text, timestamp_ms, completed) VALUES (?1, ?2, 'Send notes', 0, 0)", params![format!("a-{id}"), id]).unwrap();
        c.execute("INSERT INTO meeting_topic_sections (id, meeting_id, title, start_ms, end_ms) VALUES (?1, ?2, 'Budget', 0, 1000)", params![format!("t-{id}"), id]).unwrap();
    }

    #[test]
    fn an_expired_transcript_goes_with_its_index_and_the_meeting_stays() {
        let rig = rig_with_ages("transcript");
        for id in ["old", "forty_days"] {
            index_the_transcript(&rig, id);
        }
        // every version of the transcript goes with it (the real table: it is made by the upgrade)
        rig.conn
            .execute_batch(
                "INSERT INTO transcript_versions (id, meeting_id, label, source, created_at, status, is_active) VALUES
                    ('v1', 'old', 'Live', 'live', 'x', 'ready', 1), ('v1b', 'old', 'Again', 'retranscribe', 'y', 'ready', 0),
                    ('v2', 'ten_days', 'Live', 'live', 'x', 'ready', 1);
                 UPDATE transcript_segments SET version_id = 'v1' WHERE meeting_id = 'old' AND id LIKE '%s0';
                 UPDATE transcript_segments SET version_id = 'v1b' WHERE meeting_id = 'old' AND id LIKE '%s1';",
            )
            .unwrap();
        let trash = MockTrash::default();
        let s = rig.settings(Period::Forever, Period::ThreeMonths, false);
        let done = rig.run(&s, &trash, &MockBusy::default());
        assert_eq!((done.transcript_meetings, done.transcript_segments, done.transcript_bytes), (2, 4, 4 * 5));
        assert_eq!((done.audio_meetings, done.deleted_meetings), (0, 0));
        assert!(trash.names().is_empty(), "recordings stay: only the transcript expired");

        assert_eq!(rig.count("SELECT COUNT(*) FROM transcript_segments WHERE meeting_id IN ('old', 'hundred_days')"), 0);
        assert_eq!(rig.count("SELECT COUNT(*) FROM transcript_segments WHERE meeting_id = 'forty_days'"), 2, "younger than 3 months");
        assert_eq!(rig.count("SELECT COUNT(*) FROM search_passages WHERE kind = 'transcript' AND ref_id = 'old'"), 0);
        assert_eq!(rig.count("SELECT COUNT(*) FROM search_passages WHERE kind = 'document' AND ref_id = 'old'"), 1, "only the transcript's rows");
        assert_eq!(rig.count("SELECT COUNT(*) FROM search_passages WHERE ref_id = 'forty_days' AND kind = 'transcript'"), 1);
        assert_eq!(rig.count("SELECT COUNT(*) FROM search_sources WHERE ref_id = 'old'"), 0);
        assert_eq!(rig.count("SELECT COUNT(*) FROM rag_chunks WHERE file_id LIKE 'transcript\\_old\\_%' ESCAPE '\\'"), 0);
        assert_eq!(rig.count("SELECT COUNT(*) FROM rag_embeddings WHERE chunk_id = 'c-old'"), 0);
        assert_eq!(rig.count("SELECT COUNT(*) FROM rag_chunks WHERE chunk_id = 'c-forty_days'"), 1);
        assert_eq!(rig.count("SELECT COUNT(*) FROM transcript_versions WHERE meeting_id = 'old'"), 0, "all versions of an expired transcript go");
        assert_eq!(rig.count("SELECT COUNT(*) FROM transcript_versions WHERE meeting_id = 'ten_days'"), 1);
        // the full text search over the index finds nothing of it any more, only the younger meeting's
        assert_eq!(rig.count("SELECT COUNT(*) FROM search_fts WHERE search_fts MATCH 'budget'"), 1);

        // the meeting stays with what is not the transcript
        let (title, summary, note): (String, String, Option<String>) =
            rig.conn.query_row("SELECT title, summary, transcript_removed_note FROM meetings WHERE id = 'old'", [], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?))).unwrap();
        assert_eq!((title.as_str(), summary.as_str()), ("old", "A summary"));
        assert_eq!(note.as_deref(), Some("retention.transcriptRemoved.threeMonths"));
        assert_eq!(Period::ThreeMonths.transcript_note().message, "Transcript removed after 3 months");
        assert_eq!(rig.count("SELECT COUNT(*) FROM meeting_action_items WHERE meeting_id = 'old'"), 1);
        assert_eq!(rig.count("SELECT COUNT(*) FROM meeting_topic_sections WHERE meeting_id = 'old'"), 1);
        assert!(rig.dir.join("old.ogg").exists());
        // and a second run has nothing left to do
        assert!(rig.run(&s, &trash, &MockBusy::default()).is_empty());
    }

    #[test]
    fn with_the_checkbox_the_whole_meeting_is_deleted_and_its_recording_goes_to_the_trash() {
        let rig = rig_with_ages("whole");
        index_the_transcript(&rig, "old");
        let trash = MockTrash::default();
        let s = rig.settings(Period::Forever, Period::ThreeMonths, true);
        let done = rig.run(&s, &trash, &MockBusy::default());
        assert_eq!((done.deleted_meetings, done.deleted_bytes), (2, 2 * (13 + 10)));
        assert_eq!((done.transcript_meetings, done.audio_meetings), (0, 0));
        let mut deleted = done.deleted_meeting_ids.clone();
        deleted.sort();
        assert_eq!(deleted, vec!["hundred_days", "old"]);
        assert_eq!(done.meeting_ids.len(), 2);
        assert_eq!(rig.count("SELECT COUNT(*) FROM meetings"), 4);
        assert_eq!(rig.count("SELECT COUNT(*) FROM meetings WHERE id IN ('old', 'hundred_days')"), 0);
        assert_eq!(rig.count("SELECT COUNT(*) FROM transcript_segments WHERE meeting_id IN ('old', 'hundred_days')"), 0);
        assert_eq!(rig.count("SELECT COUNT(*) FROM search_passages WHERE kind = 'transcript' AND ref_id = 'old'"), 0);
        assert_eq!(rig.count("SELECT COUNT(*) FROM rag_chunks WHERE chunk_id = 'c-old'"), 0);
        assert_eq!(trash.names(), vec!["hundred_days.ogg", "hundred_days.waveform.json", "old.ogg", "old.waveform.json"]);
        // the others, with their recordings, are untouched
        assert!(rig.dir.join("forty_days.ogg").exists());
    }

    #[test]
    fn a_meeting_whose_recording_cannot_be_trashed_is_not_deleted() {
        let rig = Rig::new("wholefail");
        rig.meeting("old", 400);
        let trash = MockTrash::default();
        *trash.fail_for.lock().unwrap() = Some("old.ogg".into());
        let done = rig.run(&rig.settings(Period::Forever, Period::Month, true), &trash, &MockBusy::default());
        assert_eq!((done.deleted_meetings, done.failed), (0, 1));
        assert_eq!(rig.count("SELECT COUNT(*) FROM meetings"), 1);
        assert!(rig.dir.join("old.ogg").exists());
    }

    #[test]
    fn the_preview_matches_what_a_run_removes() {
        for (audio, transcripts, delete) in [
            (Period::Month, Period::Forever, false),
            (Period::Forever, Period::Week, false),
            (Period::Week, Period::ThreeMonths, false),
            (Period::Day, Period::Month, true),
            (Period::Year, Period::Year, true),
        ] {
            let rig = rig_with_ages("preview");
            crate::retention::set_keep_forever(&rig.conn, "forty_days", true).unwrap();
            let s = rig.settings(audio, transcripts, delete);
            let planned = preview(&rig.conn, &s, rig.now, &rig.dir, &|_| false).unwrap();
            let done = rig.run(&s, &MockTrash::default(), &MockBusy::default());
            // the preview names no meetings; a run lists the ones it changed
            assert!(planned.meeting_ids.is_empty());
            assert_eq!(planned, Totals { meeting_ids: vec![], deleted_meeting_ids: vec![], ..done.clone() }, "{s:?}");
            assert!(done.meeting_ids.len() as u32 <= done.audio_meetings + done.transcript_meetings + done.deleted_meetings, "{s:?}");
            // what is not due is not in either
            assert_eq!(planned.failed, 0);
        }
    }

    #[test]
    fn the_preview_is_a_dry_run() {
        let rig = rig_with_ages("dry");
        let before = (rig.count("SELECT COUNT(*) FROM meetings"), rig.count("SELECT COUNT(*) FROM transcript_segments"));
        let t = preview(&rig.conn, &rig.settings(Period::Day, Period::Day, true), rig.now, &rig.dir, &|_| false).unwrap();
        assert_eq!(t.deleted_meetings, 5);
        assert_eq!(before, (rig.count("SELECT COUNT(*) FROM meetings"), rig.count("SELECT COUNT(*) FROM transcript_segments")));
        assert!(rig.dir.join("old.ogg").exists());
    }

    #[test]
    fn a_date_that_cannot_be_read_never_expires() {
        let rig = Rig::new("baddate");
        rig.meeting("m", 400);
        rig.conn.execute("UPDATE meetings SET start_time = 'yesterday-ish', added_at = NULL", []).unwrap();
        assert_eq!(rig.plan(&rig.settings(Period::Day, Period::Day, true)), Plan::default());
    }

    #[test]
    fn a_database_without_the_new_columns_removes_nothing() {
        let rig = Rig::new("nocolumn");
        rig.meeting("m", 400);
        rig.conn.execute_batch("ALTER TABLE meetings DROP COLUMN keep_forever").unwrap();
        assert!(plan(&rig.conn, &rig.settings(Period::Day, Period::Day, true), rig.now, &rig.dir, &|_| false).is_err());
        assert!(rig.run(&rig.settings(Period::Day, Period::Day, true), &MockTrash::default(), &MockBusy::default()).is_empty());
        assert_eq!(rig.count("SELECT COUNT(*) FROM meetings"), 1);
    }
}
