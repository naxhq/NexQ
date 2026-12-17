//! Local speaker diarization ("Tell speakers apart on this PC").
//!
//! A speaker embedding model (3D-Speaker CAM++, ONNX, run on our own ONNX
//! Runtime) turns each utterance of the remote side into a voiceprint;
//! clustering groups the voiceprints into people. Live, an incremental
//! clusterer names speakers as they talk; after the meeting, the whole
//! recording is clustered again with hindsight. Deepgram's own speaker
//! numbers, when it diarizes too, are mapped onto the local people. When only
//! Deepgram names the lines, they are checked against the voices after the
//! meeting ([`voice_check`]).

pub mod apply;
pub mod assign;
pub mod clips;
pub mod cluster;
pub mod embedder;
#[cfg(test)]
mod eval;
#[cfg(test)]
mod eval_fusion;
#[cfg(test)]
mod eval_memory;
pub mod fbank;
pub mod fusion;
pub mod joins;
pub mod live;
pub mod live_names;
pub mod memory;
pub mod offline;
pub mod past;
pub mod pipeline;
pub mod post;
pub mod review;
pub mod session;
pub mod timeline;
#[cfg(test)]
mod validate_real;
pub mod voiceprint;
pub mod voice_check;
