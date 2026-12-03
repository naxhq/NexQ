//! "Transcribe again": a saved meeting's recording goes through speech-to-text
//! once more, with another provider or model, and the result is kept as a new
//! transcript version beside the old one (`db::transcript_versions`). Nothing of
//! the meeting is changed until the user switches to the new version.
//!
//! * A recording with the two sides on separate channels (`split`): "You" and
//!   "Them" are transcribed one at a time, each with its own provider.
//! * An older recording (`mixed`, one track): transcribed as one stream; each new
//!   line gets the speaker of the original line it overlaps most in time
//!   ([`speakers`]), else "Unknown".
//!
//! The job runner (`crate::jobs`) calls [`run_retranscribe`].

pub mod speakers;

use std::path::{Path, PathBuf};
use std::sync::Arc;

use serde::{Deserialize, Serialize};
use tokio::runtime::Handle;

use crate::audio::recording_decode::RecordingPcm;
use crate::audio::recording_format::RecordingLayout;
use crate::db::transcript_versions::{self, NewLine, NewVersion};
use crate::import::transcribe::{FileProvider, Transcribed};
use crate::import::{Check, ProviderChoice};
use crate::jobs::engine::{query, JobCtx, JobDb, JobError};

/// The label of a version whose speakers were matched by time.
pub const LABEL_MATCHED: &str = "Speakers matched by time";

/// Where the job's progress goes, as a share of the whole.
const READ_SHARE: f64 = 0.08;
const TRANSCRIBE_SHARE: f64 = 0.88;

/// Below this peak (of 32 768) a channel holds no speech: it is skipped, not sent to a model that would invent words.
const SILENT_PEAK: i32 = 40;

/// What a `retranscribe` job needs, kept in the job's `params`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RetranscribeParams {
    pub meeting_id: String,
    /// The meeting's title, for the job list.
    #[serde(default)]
    pub title: String,
    /// "en-US", "fr-FR"... or "auto".
    #[serde(default = "default_language")]
    pub language: String,
    /// "You" (the microphone). Same as `them` unless the user chose another.
    pub you: ProviderChoice,
    /// "Them" (system audio); the one provider of a recording with one track.
    pub them: ProviderChoice,
}

fn default_language() -> String {
    "auto".to_string()
}

/// What the job needs from the app. The app implements it (`crate::jobs::runner`); the tests use their own.
pub trait RetranscribeHost: Send + Sync {
    fn db(&self) -> Arc<dyn JobDb>;
    fn runtime(&self) -> Handle;
    /// The names and terms of the workspace (and the global list), for the providers that take them.
    fn vocabulary(&self, workspace_id: Option<&str>) -> Vec<String>;
    /// The provider to run: the app resolves the choice from what is set up.
    fn provider(&self, choice: &ProviderChoice, language: &str, vocabulary: &[String]) -> Result<FileProvider, String>;
    /// The saved recording as one buffer per channel.
    fn decode(&self, path: &Path) -> Result<RecordingPcm, String>;
    /// Speech-to-text of one buffer (16 kHz mono).
    fn transcribe(&self, provider: &FileProvider, samples: &[i16], language: &str, vocabulary: &[String], check: Check<'_>, progress: &(dyn Fn(f64) + Sync)) -> Result<Transcribed, JobError>;
    /// A new version is saved (the meeting list and the open meeting look again).
    fn version_saved(&self, meeting_id: &str);
}

/// What the job reads about the meeting.
struct Facts {
    start_time: String,
    recording: Option<PathBuf>,
    offset_ms: i64,
    workspace_id: Option<String>,
    original: Vec<speakers::OriginalLine>,
}

fn load_facts(conn: &rusqlite::Connection, meeting_id: &str) -> Result<Facts, String> {
    let (start_time, recording, offset, workspace): (String, Option<String>, Option<i64>, Option<String>) = conn
        .query_row(
            "SELECT start_time, recording_path, recording_offset_ms, workspace_id FROM meetings WHERE id = ?1",
            rusqlite::params![meeting_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
        )
        .map_err(|_| "This meeting is not there any more.".to_string())?;
    let lines = crate::db::transcript::final_lines(conn, meeting_id).map_err(|e| format!("Could not read the transcript: {e}"))?;
    let start = crate::live_common::parse_start_ms(&start_time);
    let base = crate::live_common::base_ms(start, lines.iter().map(|l| l.timestamp_ms));
    let offset_ms = offset.unwrap_or(0);
    let original = speakers::original_lines(
        &lines.iter().map(|l| speakers::Spoken { speaker: l.speaker.clone(), speaker_id: l.speaker_id.clone(), speaker_tag: l.speaker_tag.clone(), text: l.text.clone(), at_ms: crate::live_common::rel_ms(l.timestamp_ms, base) as i64 - offset_ms }).collect::<Vec<_>>(),
    );
    Ok(Facts { start_time, recording: recording.map(PathBuf::from), offset_ms, workspace_id: workspace, original })
}

fn is_silent(samples: &[i16]) -> bool {
    samples.iter().all(|s| (*s as i32).abs() < SILENT_PEAK)
}

/// The lines of one side as new transcript lines. `Them` lines carry the provider's speaker
/// ("S1", "S2") when it told them apart.
fn new_lines(side: Side, out: &Transcribed, base_ms: i64, offset_ms: i64) -> Vec<NewLine> {
    out.lines
        .iter()
        .filter(|l| !l.text.trim().is_empty())
        .map(|l| {
            let (speaker, id, tag) = match side {
                Side::You => ("User", "you", None),
                Side::Them => ("Them", "them", out.diarized.then(|| format!("S{}", l.speaker.unwrap_or(1).max(1)))),
            };
            NewLine { speaker: speaker.to_string(), speaker_id: Some(id.to_string()), speaker_tag: tag, text: l.text.trim().to_string(), timestamp_ms: base_ms + offset_ms + l.start_ms as i64, confidence: 0.9 }
        })
        .collect()
}

/// The lines of a recording with one track: each takes the speaker of the original line it overlaps
/// most in time, else "Unknown".
fn matched_lines(out: &Transcribed, original: &[speakers::OriginalLine], base_ms: i64, offset_ms: i64) -> Vec<NewLine> {
    out.lines
        .iter()
        .filter(|l| !l.text.trim().is_empty())
        .map(|l| {
            let who = speakers::best_match(l.start_ms as i64, l.end_ms.max(l.start_ms) as i64, original);
            NewLine {
                speaker: who.map_or("Unknown", |o| o.speaker.as_str()).to_string(),
                speaker_id: Some(who.and_then(|o| o.speaker_id.clone()).unwrap_or_else(|| "unknown".to_string())),
                speaker_tag: who.and_then(|o| o.speaker_tag.clone()),
                text: l.text.trim().to_string(),
                timestamp_ms: base_ms + offset_ms + l.start_ms as i64,
                confidence: 0.9,
            }
        })
        .collect()
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Side {
    You,
    Them,
}

/// The name of a provider for a version label.
pub fn provider_name(choice: &ProviderChoice) -> String {
    use crate::import::providers as p;
    let base = match choice.id.as_str() {
        p::DEEPGRAM => "Deepgram",
        p::GROQ => "Groq Whisper",
        p::OPENAI => "OpenAI Whisper",
        p::WHISPER_CPP => "whisper.cpp",
        p::PARAKEET => "Parakeet",
        p::ORT => "NexQ engine",
        p::SHERPA => "sherpa-onnx",
        other => other,
    };
    match choice.model.as_deref().filter(|m| !m.is_empty()) {
        Some(model) => format!("{base} {model}"),
        None => base.to_string(),
    }
}

/// The label of a transcript made by the user's choice.
pub fn label_for(layout: RecordingLayout, you: &ProviderChoice, them: &ProviderChoice) -> String {
    if layout == RecordingLayout::Mixed {
        return LABEL_MATCHED.to_string();
    }
    if you == them {
        format!("Transcribed again · {}", provider_name(them))
    } else {
        format!("Transcribed again · {} (You), {} (Them)", provider_name(you), provider_name(them))
    }
}

fn bad_settings() -> JobError {
    JobError::Failed("This job's settings could not be read. Start it again from the meeting.".to_string())
}

/// Runs one `retranscribe` job to the end. Returns the meeting's id.
pub fn run_retranscribe(host: &dyn RetranscribeHost, ctx: &JobCtx) -> Result<String, JobError> {
    let params: RetranscribeParams = serde_json::from_value(ctx.job.params.clone()).map_err(|_| bad_settings())?;
    ctx.check()?;

    let facts = query(host.db().as_ref(), |c| load_facts(c, &params.meeting_id)).ok_or_else(|| JobError::Failed("The meetings file is not open.".to_string()))?.map_err(JobError::Failed)?;
    let recording = facts.recording.clone().filter(|p| p.is_file()).ok_or_else(|| JobError::Failed("The recording of this meeting is gone, so its transcript can not be made again.".to_string()))?;

    // The providers first: a missing key or model is found before an hour of audio is read.
    let vocabulary = host.vocabulary(facts.workspace_id.as_deref());
    let them_provider = host.provider(&params.them, &params.language, &vocabulary).map_err(JobError::Failed)?;

    ctx.progress(0.0, "Reading the recording");
    let pcm = host.decode(&recording).map_err(JobError::Failed)?;
    ctx.check()?;
    if pcm.is_empty() {
        return Err(JobError::Failed("The recording is empty.".to_string()));
    }
    ctx.progress(READ_SHARE, "Reading the recording");

    let start_ms = crate::live_common::parse_start_ms(&facts.start_time).unwrap_or(0);
    let uploads = |p: &FileProvider| p.sends_audio_away();
    let phase = |p: &FileProvider| if uploads(p) { "Transcribing in the cloud" } else { "Transcribing" };

    let (lines, label) = match (pcm.you(), pcm.them()) {
        (Some(you_samples), Some(them_samples)) => {
            let you_provider = host.provider(&params.you, &params.language, &vocabulary).map_err(JobError::Failed)?;
            // Weights of the two sides in the progress bar: by how much audio each has to go through.
            let sides: Vec<(Side, &[i16], &FileProvider)> = [(Side::You, you_samples, &you_provider), (Side::Them, them_samples, &them_provider)]
                .into_iter()
                .filter(|(_, samples, _)| !is_silent(samples))
                .collect();
            let total: f64 = sides.iter().map(|(_, s, _)| s.len() as f64).sum::<f64>().max(1.0);
            let mut done = 0.0;
            let mut lines: Vec<NewLine> = Vec::new();
            for (side, samples, provider) in sides {
                ctx.check()?;
                let from = READ_SHARE + TRANSCRIBE_SHARE * (done / total);
                let span = TRANSCRIBE_SHARE * (samples.len() as f64 / total);
                let name = phase(provider);
                ctx.progress(from, name);
                let out = host.transcribe(provider, samples, &params.language, &vocabulary, &|| ctx.check(), &|f| ctx.progress(from + f.clamp(0.0, 1.0) * span, name))?;
                lines.extend(new_lines(side, &out, start_ms, facts.offset_ms));
                done += samples.len() as f64;
            }
            (lines, label_for(RecordingLayout::Split, &params.you, &params.them))
        }
        _ => {
            // One track: one stream, then the speakers come from the transcript it replaces.
            let samples = pcm.mixed();
            let name = phase(&them_provider);
            ctx.progress(READ_SHARE, name);
            let out = host.transcribe(&them_provider, &samples, &params.language, &vocabulary, &|| ctx.check(), &|f| ctx.progress(READ_SHARE + f.clamp(0.0, 1.0) * TRANSCRIBE_SHARE, name))?;
            (matched_lines(&out, &facts.original, start_ms, facts.offset_ms), label_for(RecordingLayout::Mixed, &params.you, &params.them))
        }
    };

    let mut lines = lines;
    lines.sort_by_key(|l| l.timestamp_ms);
    if lines.is_empty() {
        return Err(JobError::Failed("No speech was found in this recording. If it is quiet or in another language, try the language or the provider again.".to_string()));
    }

    // The last moment to stop: from here on the version is made.
    ctx.check()?;
    ctx.progress(0.97, "Saving the transcript");
    let language = (params.language != "auto").then_some(params.language.as_str());
    let new = NewVersion { meeting_id: &params.meeting_id, label: &label, provider: Some(&params.them.id), model: params.them.model.as_deref(), language };
    query(host.db().as_ref(), |c| transcript_versions::add_retranscribed(c, &new, &lines))
        .ok_or_else(|| JobError::Failed("The meetings file is not open.".to_string()))?
        .map_err(JobError::Failed)?;
    host.version_saved(&params.meeting_id);
    ctx.progress(1.0, "Done");
    Ok(params.meeting_id)
}

#[cfg(test)]
mod tests;
