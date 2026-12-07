//! Offline jobs: work on audio the app already has, run one after another in
//! the background, whose state survives a restart.
//!
//! Adding a meeting from a recording is the first kind (`import`);
//! re-transcribing a saved meeting plugs in as another [`JobKind`] with its
//! own handler, with nothing else to change: the queue, the progress events,
//! cancel, retry and the wait during a live meeting are shared.
//!
//! * [`store`]: the `jobs` table (migration step 22), the states and the rules
//!   for moving between them, and the pure choice of what runs next.
//! * [`engine`]: runs queued jobs one at a time through a handler, with no
//!   knowledge of Tauri, so every rule is tested.
//! * [`runner`]: the app's engine: events, the live-meeting check, the import
//!   handler, and the commands' helpers.

pub mod engine;
pub mod runner;
pub mod store;

pub use store::{Job, JobKind, JobStatus};

/// What a running job reports as its phase: the code of a text in `backend.json`, so the window shows it in the
/// user's language (`JobView::phase_code`). A handler passes one of these to `JobCtx::progress`.
pub mod phase {
    pub const READING_FILE: &str = "job.phaseReadingFile";
    pub const READING_RECORDING: &str = "job.phaseReadingRecording";
    pub const TRANSCRIBING: &str = "job.phaseTranscribing";
    pub const FINDING_SPEAKERS: &str = "job.phaseFindingSpeakers";
    pub const RECOGNIZING_PEOPLE: &str = "job.phaseRecognizing";
    /// The steps of "Recognize people" (the window shows them as `separate`, `read` and `match`).
    pub const SEPARATING: &str = "job.phaseSeparating";
    pub const READING_VOICES: &str = "job.phaseReadingVoices";
    pub const MATCHING: &str = "job.phaseMatching";
    pub const SAVING_MEETING: &str = "job.phaseSavingMeeting";
    pub const SAVING_TRANSCRIPT: &str = "job.phaseSavingTranscript";
    pub const DONE: &str = "job.phaseDone";
    /// Why a queued job has not started.
    pub const WAITING_FOR_MEETING: &str = "job.waitingForMeeting";

    #[cfg(test)]
    #[test]
    fn every_phase_has_its_text() {
        let empty = serde_json::Map::new();
        for code in [READING_FILE, READING_RECORDING, TRANSCRIBING, FINDING_SPEAKERS, RECOGNIZING_PEOPLE, SEPARATING, READING_VOICES, MATCHING, SAVING_MEETING, SAVING_TRANSCRIPT, DONE, WAITING_FOR_MEETING] {
            assert!(crate::user_error::english(code, &empty).is_some(), "{code} is not in en/backend.json");
        }
    }
}
