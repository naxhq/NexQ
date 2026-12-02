//! The `import` job: read the file, transcribe it, save the meeting and its audio.
//!
//! What happens after the meeting is saved (the AI title, the summary, the
//! export) is the launcher's one post-meeting flow (`src/lib/postMeeting.ts`), which
//! starts when the job reports `done`; indexing for search is started here, as
//! when any meeting ends.

use std::path::{Path, PathBuf};
use std::sync::Arc;

use chrono::{DateTime, Utc};
use tokio::runtime::Handle;

use super::decode::{self, DecodeError};
use super::meeting::{create_imported_meeting, NewImport};
use super::providers::{self, Inventory};
use super::transcribe::{transcribe, FileProvider};
use super::{FileSegment, ImportParams, ProviderChoice};
use crate::jobs::engine::{query, JobCtx, JobDb, JobError};

/// Where the job's progress goes, as a share of the whole.
const READ_SHARE: f64 = 0.10;
const TRANSCRIBE_SHARE: f64 = 0.82;
const SAVING_AT: f64 = 0.94;

/// What the job needs from the app. The app implements it (`crate::jobs::runner`); the tests use their own.
pub trait ImportHost: Send + Sync {
    fn db(&self) -> Arc<dyn JobDb>;
    fn runtime(&self) -> Handle;
    fn inventory(&self) -> Inventory;
    /// The names and terms of the workspace (and the global list), for the providers that take them.
    fn vocabulary(&self, workspace_id: Option<&str>) -> Vec<String>;
    /// The provider to run: the app resolves the choice from what is set up.
    fn provider(&self, choice: &ProviderChoice, language: &str, vocabulary: &[String]) -> Result<FileProvider, String> {
        providers::resolve(&self.inventory(), choice, language, vocabulary)
    }
    fn recordings_dir(&self) -> PathBuf;
    /// Turns the WAV into the meeting's recording: waveform, Opus file, database row.
    fn save_audio(&self, wav: &Path, meeting_id: &str) -> Result<(), String>;
    /// The meeting is saved: search indexing and recaps, as when any meeting ends.
    fn meeting_saved(&self, meeting_id: &str);
}

fn bad_settings() -> JobError {
    JobError::Failed("This job's settings could not be read. Add the recording again.".to_string())
}

/// Lines in time order, empty ones gone, each ending no earlier than it starts. Without
/// provider speakers they all belong to one.
fn tidy(mut lines: Vec<FileSegment>, keep_speakers: bool) -> Vec<FileSegment> {
    lines.retain(|l| !l.text.trim().is_empty());
    for line in &mut lines {
        line.text = line.text.trim().to_string();
        line.end_ms = line.end_ms.max(line.start_ms);
        if !keep_speakers {
            line.speaker = None;
        }
    }
    lines.sort_by_key(|l| l.start_ms);
    lines
}

/// Writes 16 kHz mono PCM as a WAV file, streaming (an hour is 115 MB).
fn write_wav(path: &Path, samples: &[i16]) -> Result<(), String> {
    let spec = hound::WavSpec { channels: 1, sample_rate: 16_000, bits_per_sample: 16, sample_format: hound::SampleFormat::Int };
    let mut writer = hound::WavWriter::create(path, spec).map_err(|e| format!("Could not write the audio: {e}"))?;
    for &s in samples {
        writer.write_sample(s).map_err(|e| format!("Could not write the audio: {e}"))?;
    }
    writer.finalize().map_err(|e| format!("Could not write the audio: {e}"))
}

/// Runs one import job to the end. Returns the new meeting's id.
pub fn run_import(host: &dyn ImportHost, ctx: &JobCtx) -> Result<String, JobError> {
    let params: ImportParams = serde_json::from_value(ctx.job.params.clone()).map_err(|_| bad_settings())?;
    let path = PathBuf::from(&params.source_path);
    if !path.is_file() {
        return Err(JobError::Failed(format!("The file is not there any more: {}", path.display())));
    }
    ctx.check()?;

    // The provider first: a missing key or model is found before an hour of audio is read.
    let vocabulary = host.vocabulary(params.workspace_id.as_deref());
    let provider = host.provider(&params.provider, &params.language, &vocabulary).map_err(JobError::Failed)?;

    ctx.progress(0.0, "Reading the file");
    let decoded = decode::decode_file(&path, &mut |fraction| {
        if let Some(f) = fraction {
            ctx.progress(f * READ_SHARE, "Reading the file");
        }
        ctx.check().is_ok()
    })
    .map_err(|e| match e {
        // The check that stopped the read says why: cancelled, or a meeting started.
        DecodeError::Cancelled => ctx.check().err().unwrap_or(JobError::Cancelled),
        DecodeError::Failed(message) => JobError::Failed(message),
    })?;
    ctx.progress(READ_SHARE, "Reading the file");

    let phase = if provider.sends_audio_away() { "Transcribing in the cloud" } else { "Transcribing" };
    ctx.progress(READ_SHARE, phase);
    let transcribed = transcribe(&host.runtime(), &provider, &decoded.samples, &params.language, &vocabulary, &|| ctx.check(), &|f| {
        ctx.progress(READ_SHARE + f.clamp(0.0, 1.0) * TRANSCRIBE_SHARE, phase)
    })?;
    let lines = tidy(transcribed.lines, transcribed.diarized);
    if lines.is_empty() {
        return Err(JobError::Failed("No speech was found in this recording. If it is quiet or in another language, try the language or the provider again.".to_string()));
    }

    // The last moment to stop: from here on the meeting is made.
    ctx.check()?;
    ctx.progress(SAVING_AT, "Saving the meeting");
    let start_time = DateTime::parse_from_rfc3339(&params.start_time).map(|t| t.with_timezone(&Utc)).unwrap_or_else(|_| Utc::now());
    let stem = path.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
    let new = NewImport { title: params.title.as_deref(), file_stem: &stem, start_time, duration_ms: decoded.duration_ms, workspace_id: params.workspace_id.as_deref(), workspaces: crate::workspace::available() };
    let meeting_id = query(host.db().as_ref(), |conn| create_imported_meeting(conn, &new, &lines))
        .ok_or_else(|| JobError::Failed("The meetings file is not open.".to_string()))?
        .map_err(JobError::Failed)?;

    // The audio, so the meeting plays back like any other. A failure here keeps the transcript.
    let wav = host.recordings_dir().join(format!("{meeting_id}.wav"));
    let audio = std::fs::create_dir_all(host.recordings_dir()).map_err(|e| e.to_string()).and_then(|_| write_wav(&wav, &decoded.samples)).and_then(|_| host.save_audio(&wav, &meeting_id));
    if let Err(e) = audio {
        log::warn!("import: the audio of meeting {meeting_id} was not saved: {e}");
        let _ = std::fs::remove_file(&wav);
    }
    // TODO(retention): set the meeting's "added to NexQ" time to now once that column exists,
    // so an imported recording's age counts from the import and not from when it was recorded.
    host.meeting_saved(&meeting_id);
    ctx.progress(1.0, "Done");
    Ok(meeting_id)
}

#[cfg(test)]
#[path = "run_tests.rs"]
mod tests;
