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
