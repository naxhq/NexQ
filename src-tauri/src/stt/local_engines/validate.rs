// The bundled speech clip, running a model on it, and what that says about the model.
//
// Two uses: checking a model the user adds (does it load and decode speech at all?) and
// timing a model on this PC ("Check speed on this PC"). Both decode the same public clip.

use serde::Serialize;
use std::path::Path;

use crate::user_error::UserError;

/// ~24 s of read English speech: two LibriSpeech test-clean utterances (CC BY 4.0, read from
/// public-domain LibriVox books), joined with 0.3 s of silence. See THIRD_PARTY_NOTICES.md.
static CLIP_WAV: &[u8] = include_bytes!("../../../resources/speed_check_clip.wav");

/// Where the first utterance of the clip ends (the second starts after 0.3 s of silence).
const FIRST_UTTERANCE_SECS: f64 = 6.625;

const SAMPLE_RATE: usize = 16_000;

/// A model keeps up live when it decodes at least twice as fast as the audio plays. A meeting
/// runs one copy per side, so half the CPU for one side is what leaves room for the other.
pub const LIVE_RTF_LIMIT: f64 = 0.5;

/// One model run over one clip.
#[derive(Debug, Clone)]
pub struct ClipRun {
    pub text: String,
    /// Seconds spent loading the model.
    pub load_secs: f64,
    /// Seconds spent decoding the clip (loading not counted).
    pub decode_secs: f64,
    /// Seconds of audio that were decoded.
    pub audio_secs: f64,
}

impl ClipRun {
    /// Real-time factor: decoding time over audio time (below 1 is faster than real time).
    pub fn rtf(&self) -> Result<f64, UserError> {
        if self.audio_secs <= 0.0 || !self.decode_secs.is_finite() {
            return Err(UserError::new("model.speedNoTiming"));
        }
        Ok(self.decode_secs / self.audio_secs)
    }
}

/// The whole bundled clip, 16 kHz mono.
pub fn bundled_clip() -> Vec<i16> {
    let mut reader = hound::WavReader::new(std::io::Cursor::new(CLIP_WAV)).expect("the bundled clip is a valid WAV");
    reader.samples::<i16>().map(|s| s.expect("the bundled clip is readable")).collect()
}

/// The short clip an import is checked with: the first utterance (about 7 s).
pub fn validation_clip() -> Vec<i16> {
    let clip = bundled_clip();
    let end = ((FIRST_UTTERANCE_SECS * SAMPLE_RATE as f64) as usize).min(clip.len());
    with_padding(&clip[..end])
}

/// The clip the speed is measured on: all of it.
pub fn speed_clip() -> Vec<i16> {
    with_padding(&bundled_clip())
}

/// Half a second of silence in front and a second behind, as the sherpa-onnx command line pads
/// its input, so a streaming model sees the end of the last word.
fn with_padding(samples: &[i16]) -> Vec<i16> {
    let mut padded = vec![0i16; SAMPLE_RATE / 2];
    padded.extend_from_slice(samples);
    padded.extend(std::iter::repeat_n(0i16, SAMPLE_RATE));
    padded
}

/// Runs the model at `path` over `samples`: a whisper.cpp `.bin` file, or a folder with an
/// ONNX model our streaming engine runs.
pub fn run_clip(path: &Path, samples: &[i16]) -> Result<ClipRun, String> {
    if path.is_file() {
        crate::stt::whisper_cpp::transcribe_clip(path, "en", samples)
    } else {
        crate::stt::ort_streaming::transcribe_clip(path, "en", samples)
    }
}

/// Decodes the short clip and says whether the model produced text. The caller adds `kind` (what is being
/// added, "NeMo CTC") to the error with `.with("kind", ..)`.
pub fn check_decodes(path: &Path) -> Result<ClipRun, UserError> {
    let run = run_clip(path, &validation_clip()).map_err(|reason| UserError::because("model.importRejected", reason))?;
    if run.text.trim().is_empty() {
        return Err(UserError::new("model.importNoText"));
    }
    Ok(run)
}

/// What "Check speed on this PC" tells the person.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum SpeedVerdict {
    /// Fast enough for a live meeting with a copy on each side.
    KeepsUpLive,
    /// Too slow to follow a meeting as it happens.
    TooSlowForLive,
    /// A Files-only model: it never runs live, so its speed only says how long a file takes.
    FilesOnly,
}

pub fn speed_verdict(rtf: f64, live_capable: bool) -> SpeedVerdict {
    if !live_capable {
        SpeedVerdict::FilesOnly
    } else if rtf <= LIVE_RTF_LIMIT {
        SpeedVerdict::KeepsUpLive
    } else {
        SpeedVerdict::TooSlowForLive
    }
}

/// The answer the settings page shows.
#[derive(Debug, Clone, Serialize)]
pub struct SpeedCheck {
    pub engine: String,
    pub model_id: String,
    /// Decoding time over audio time on this PC.
    pub rtf: f64,
    pub audio_secs: f64,
    pub decode_secs: f64,
    pub load_secs: f64,
    pub live_capable: bool,
    pub verdict: SpeedVerdict,
}

impl SpeedCheck {
    pub fn from_run(engine: &str, model_id: &str, live_capable: bool, run: &ClipRun) -> Result<Self, UserError> {
        let rtf = run.rtf()?;
        Ok(Self {
            engine: engine.to_string(),
            model_id: model_id.to_string(),
            rtf,
            audio_secs: run.audio_secs,
            decode_secs: run.decode_secs,
            load_secs: run.load_secs,
            live_capable,
            verdict: speed_verdict(rtf, live_capable),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn run(decode: f64, audio: f64) -> ClipRun {
        ClipRun { text: "hello".into(), load_secs: 1.0, decode_secs: decode, audio_secs: audio }
    }

    #[test]
    fn the_bundled_clip_is_about_twenty_four_seconds_of_16k_speech() {
        let clip = bundled_clip();
        let secs = clip.len() as f64 / SAMPLE_RATE as f64;
        assert!((23.0..25.0).contains(&secs), "{secs}");
        let loud = clip.iter().filter(|s| s.unsigned_abs() > 1_000).count();
        assert!(loud > clip.len() / 10, "it holds speech, not silence");
    }

    #[test]
    fn the_validation_clip_is_the_first_utterance_with_padding() {
        let short = validation_clip();
        let secs = short.len() as f64 / SAMPLE_RATE as f64;
        assert!((8.0..9.0).contains(&secs), "{secs}");
        assert!(speed_clip().len() > short.len() * 2);
        assert!(short[..SAMPLE_RATE / 2].iter().all(|&s| s == 0), "silence in front");
    }

    /// Loads a downloaded model folder and decodes the bundled clip, as "Check speed on this PC" does,
    /// first the whole clip and then pieces of it of 7, 10, 14 and 18 seconds:
    /// `NEXQ_SMOKE_MODEL_DIR=<folder> NEXQ_REQUIRE_ORT=1 cargo test --lib a_downloaded_model_decodes -- --ignored --nocapture`.
    #[test]
    #[ignore = "needs a downloaded model"]
    fn a_downloaded_model_decodes_the_bundled_clip() {
        let Some(dir) = std::env::var_os("NEXQ_SMOKE_MODEL_DIR") else {
            return;
        };
        let run = run_clip(Path::new(&dir), &speed_clip()).expect("the model decodes the clip");
        println!("whole clip, {} s of speech in {:.2} s (load {:.2} s): {}", run.audio_secs, run.decode_secs, run.load_secs, run.text);
        assert!(!run.text.trim().is_empty());
        let clip = bundled_clip();
        let from = ((FIRST_UTTERANCE_SECS + 0.3) * SAMPLE_RATE as f64) as usize;
        for secs in [7.0, 10.0, 14.0, 18.0] {
            let end = (from + (secs * SAMPLE_RATE as f64) as usize).min(clip.len());
            let run = run_clip(Path::new(&dir), &with_padding(&clip[from..end])).expect("the model decodes the piece");
            println!("second utterance, first {secs} s: {}", run.text);
        }
    }

    #[test]
    fn the_verdict_follows_the_live_limit() {
        assert_eq!(speed_verdict(0.1, true), SpeedVerdict::KeepsUpLive);
        assert_eq!(speed_verdict(0.5, true), SpeedVerdict::KeepsUpLive, "exactly half is still enough");
        assert_eq!(speed_verdict(0.51, true), SpeedVerdict::TooSlowForLive);
        assert_eq!(speed_verdict(3.0, true), SpeedVerdict::TooSlowForLive);
        assert_eq!(speed_verdict(0.1, false), SpeedVerdict::FilesOnly);
        assert_eq!(speed_verdict(9.0, false), SpeedVerdict::FilesOnly);
    }

    #[test]
    fn a_run_becomes_a_speed_check_with_its_measured_rtf() {
        let fast = SpeedCheck::from_run("ort_streaming", "m", true, &run(4.0, 24.0)).unwrap();
        assert!((fast.rtf - 4.0 / 24.0).abs() < 1e-9);
        assert_eq!(fast.verdict, SpeedVerdict::KeepsUpLive);
        let slow = SpeedCheck::from_run("whisper_cpp", "medium", true, &run(30.0, 24.0)).unwrap();
        assert!((slow.rtf - 1.25).abs() < 1e-9);
        assert_eq!(slow.verdict, SpeedVerdict::TooSlowForLive);
        let files = SpeedCheck::from_run("parakeet_tdt", "x", false, &run(2.0, 24.0)).unwrap();
        assert_eq!(files.verdict, SpeedVerdict::FilesOnly);
        assert!(SpeedCheck::from_run("a", "b", true, &run(1.0, 0.0)).is_err());
        assert!(SpeedCheck::from_run("a", "b", true, &run(f64::NAN, 24.0)).is_err());
    }

    #[test]
    fn a_verdict_serializes_the_way_the_page_reads_it() {
        assert_eq!(serde_json::to_string(&SpeedVerdict::KeepsUpLive).unwrap(), "\"keeps_up_live\"");
        assert_eq!(serde_json::to_string(&SpeedVerdict::TooSlowForLive).unwrap(), "\"too_slow_for_live\"");
        assert_eq!(serde_json::to_string(&SpeedVerdict::FilesOnly).unwrap(), "\"files_only\"");
    }
}
