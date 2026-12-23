//! "Add a meeting from a recording": a file the user recorded elsewhere (a phone,
//! another app, a video call's own recording) becomes a past meeting, with its
//! transcript, speakers, audio, summary and everything else a meeting has.
//!
//! * [`decode`]: reads any audio or video file to 16 kHz mono.
//! * [`chunking`]: cuts the audio into pieces for upload, or into stretches of speech.
//! * [`cloud`] and [`local`]: speech-to-text for a whole file.
//! * [`transcribe`]: picks one of those for a [`FileProvider`].
//! * [`providers`]: which providers can take a file, and the default.
//! * [`meeting`]: the meeting, lines and speakers written to the database.
//! * [`run`]: the job: all of the above in order, with progress, cancel and the
//!   post-meeting hooks. The job runner (`crate::jobs`) calls it.

pub mod chunking;
pub mod cloud;
pub mod decode;
pub mod local;
#[cfg(test)]
mod local_eval;
pub mod meeting;
#[cfg(test)]
pub(crate) mod mock_http;
pub mod providers;
pub mod run;
pub mod transcribe;

use serde::{Deserialize, Serialize};

use crate::jobs::engine::JobError;

/// One line of a transcript as a provider gave it, in time from the start of the file.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FileSegment {
    pub start_ms: u64,
    pub end_ms: u64,
    pub text: String,
    /// 1-based, when the provider tells speakers apart.
    pub speaker: Option<u32>,
}

/// Called between pieces of work: `Err` means stop now (cancelled, or a meeting started).
pub type Check<'a> = &'a (dyn Fn() -> Result<(), JobError> + Sync);

/// A speech-to-text provider and, for the local ones and Deepgram, its model.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ProviderChoice {
    /// `deepgram`, `groq_whisper`, `whisper_api`, `whisper_cpp`, `parakeet_tdt`, `ort_streaming` or `sherpa_onnx`.
    pub id: String,
    pub model: Option<String>,
}

/// What an `import` job needs, kept in the job's `params`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ImportParams {
    pub source_path: String,
    /// What the user typed; empty or missing: the file's name.
    #[serde(default)]
    pub title: Option<String>,
    /// When the recording was made (RFC 3339).
    pub start_time: String,
    #[serde(default)]
    pub duration_ms: Option<u64>,
    #[serde(default)]
    pub workspace_id: Option<String>,
    /// "en-US", "fr-FR"... or "auto".
    #[serde(default = "default_language")]
    pub language: String,
    pub provider: ProviderChoice,
}

fn default_language() -> String {
    "auto".to_string()
}
