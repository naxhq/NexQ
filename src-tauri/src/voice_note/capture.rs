//! One take of the microphone for a voice note: 16 kHz mono, kept in memory until it is
//! transcribed, its loudness reported as it comes (the note window draws it). Nothing here writes
//! it to disk; a speech engine may need a short-lived temporary file (see `voice_note`).
//!
//! The take has its own input stream, apart from a meeting's capture: the two can run at once,
//! and a meeting's mute or device change doesn't touch it.

use std::sync::mpsc as std_mpsc;
use std::thread::JoinHandle;
use std::time::Duration;

use tokio::sync::mpsc;

use crate::audio::{AudioChunk, AudioSource};

/// Longest note: past this the controller stops the take and saves what it has.
pub const MAX_TAKE_SECS: u64 = 10 * 60;
const MAX_SAMPLES: usize = MAX_TAKE_SECS as usize * 16_000;

/// One level per this many samples: about 30 a second, the rate the window's bars move at.
const SLICE_SAMPLES: usize = 16_000 / 30;
/// Below this RMS the whole take is silence: nothing is sent to a model that would invent words.
const SILENT_RMS: f32 = 0.0035;
/// A take shorter than this (ms) is a slip of the key, not speech.
const MIN_SPEECH_MS: u64 = 300;

/// How often the recording thread looks for audio.
const POLL: Duration = Duration::from_millis(15);

/// What the recording thread is told.
enum Control {
    /// `true`: give the take; `false`: throw it away.
    Stop(bool),
    /// Where else the audio goes (a live session), `None`: nowhere.
    Tap(Option<Tap>),
}

/// Takes a copy of the audio. Unbounded, so sending never waits for whoever reads it.
pub type Tap = std_mpsc::Sender<Vec<i16>>;

/// What a finished take gives.
pub struct Recorded {
    pub samples: Vec<i16>,
    /// The take holds speech (not a tap of the key or silence).
    pub speech: bool,
}

pub struct Take {
    control: std_mpsc::Sender<Control>,
    thread: Option<JoinHandle<Recorded>>,
}

impl Take {
    /// Opens `device` ("" or "default": the system's input) and starts recording. `on_level` gets
    /// the loudness (0..1) about 30 times a second. Fails at once when the microphone can't be
    /// opened. Blocking (up to a few seconds while the device opens): call from a blocking thread.
    pub fn start(device: &str, on_level: impl Fn(f32) + Send + 'static) -> Result<Take, String> {
        let device = if device.trim().is_empty() { "default".to_string() } else { device.to_string() };
        let (control_tx, control_rx) = std_mpsc::channel::<Control>();
        let (opened_tx, opened_rx) = std_mpsc::channel::<Result<(), String>>();
        let thread = std::thread::Builder::new()
            .name("nexq-voice-note".into())
            .spawn(move || {
                let (tx, mut rx) = mpsc::channel::<AudioChunk>(256);
                // The stream lives on this thread (a cpal stream is not Send on every platform).
                let stream = match crate::audio::mic_capture::start_mic_capture(&device, tx, AudioSource::Mic) {
                    Ok(s) => {
                        let _ = opened_tx.send(Ok(()));
                        s
                    }
                    Err(e) => {
                        let _ = opened_tx.send(Err(e));
                        return Recorded { samples: Vec::new(), speech: false };
                    }
                };
                let mut take = Recording::default();
                let keep = loop {
                    while let Ok(chunk) = rx.try_recv() {
                        for level in take.push(&chunk.pcm_data) {
                            on_level(level);
                        }
                    }
                    match control_rx.recv_timeout(POLL) {
                        Err(std_mpsc::RecvTimeoutError::Timeout) => continue,
                        Ok(Control::Tap(tap)) => take.set_tap(tap),
                        Ok(Control::Stop(keep)) => break keep,
                        Err(std_mpsc::RecvTimeoutError::Disconnected) => break false,
                    }
                };
                drop(stream);
                if !keep {
                    return Recorded { samples: Vec::new(), speech: false };
                }
                // The last words: what the callback sent before the stream closed.
                while let Ok(chunk) = rx.try_recv() {
                    take.push(&chunk.pcm_data);
                }
                take.finish()
            })
            .map_err(|e| format!("couldn't start the recording thread: {e}"))?;
        match opened_rx.recv_timeout(Duration::from_secs(5)) {
            Ok(Ok(())) => Ok(Take { control: control_tx, thread: Some(thread) }),
            Ok(Err(e)) => {
                let _ = thread.join();
                Err(e)
            }
            Err(_) => {
                let _ = control_tx.send(Control::Stop(false));
                Err("the microphone did not open in time".to_string())
            }
        }
    }

    /// Sends the audio to `tap` as well: what is recorded so far, then each chunk as it comes.
    /// The recording thread does both, so nothing is missed or sent twice. The tap before it is
    /// dropped, and so is this one when the take ends.
    pub fn tap(&self, tap: Option<Tap>) {
        let _ = self.control.send(Control::Tap(tap));
    }

    /// Stops recording and gives the take (blocking: call from a blocking thread).
    pub fn finish(mut self) -> Recorded {
        let _ = self.control.send(Control::Stop(true));
        self.thread.take().and_then(|t| t.join().ok()).unwrap_or(Recorded { samples: Vec::new(), speech: false })
    }
}

impl Drop for Take {
    /// A take dropped without `finish` (cancelled) stops its stream; the audio goes with it.
    fn drop(&mut self) {
        let _ = self.control.send(Control::Stop(false));
    }
}

/// The audio of a take as it comes: the samples (up to the cap), the levels of its slices, and
/// whether it holds speech.
#[derive(Default)]
struct Recording {
    samples: Vec<i16>,
    /// Samples not yet measured (less than a slice).
    pending: Vec<i16>,
    loud: bool,
    tap: Option<Tap>,
}

impl Recording {
    /// Keeps `pcm` and gives the level of each full slice it completes.
    fn push(&mut self, pcm: &[i16]) -> Vec<f32> {
        let room = MAX_SAMPLES.saturating_sub(self.samples.len());
        let kept = &pcm[..pcm.len().min(room)];
        self.samples.extend_from_slice(kept);
        if let (Some(tap), false) = (&self.tap, kept.is_empty()) {
            let _ = tap.send(kept.to_vec()); // a session that ended is no one's loss
        }
        self.pending.extend_from_slice(pcm);
        let mut levels = Vec::new();
        while self.pending.len() >= SLICE_SAMPLES {
            levels.push(rms(&self.pending[..SLICE_SAMPLES]));
            self.pending.drain(..SLICE_SAMPLES);
        }
        self.loud |= levels.iter().any(|&l| l > SILENT_RMS);
        levels
    }

    fn set_tap(&mut self, tap: Option<Tap>) {
        if let (Some(tap), false) = (&tap, self.samples.is_empty()) {
            let _ = tap.send(self.samples.clone());
        }
        self.tap = tap;
    }

    fn finish(self) -> Recorded {
        let long_enough = self.samples.len() as u64 * 1000 / 16_000 >= MIN_SPEECH_MS;
        Recorded { speech: long_enough && self.loud, samples: self.samples }
    }
}

/// RMS of `samples`, 0..1 (full scale is 1).
fn rms(samples: &[i16]) -> f32 {
    if samples.is_empty() {
        return 0.0;
    }
    let sum: f64 = samples
        .iter()
        .map(|&s| {
            let x = s as f64 / i16::MAX as f64;
            x * x
        })
        .sum();
    ((sum / samples.len() as f64).sqrt() as f32).min(1.0)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tone(len: usize, amp: f64) -> Vec<i16> {
        (0..len).map(|n| ((n as f64 * 0.2).sin() * amp) as i16).collect()
    }

    fn recorded(samples: &[i16]) -> Recorded {
        let mut take = Recording::default();
        // In chunks of the size the microphone gives.
        for chunk in samples.chunks(480) {
            take.push(chunk);
        }
        take.finish()
    }

    #[test]
    fn silence_is_zero_and_full_scale_is_about_one() {
        assert_eq!(rms(&[]), 0.0);
        assert_eq!(rms(&[0; 100]), 0.0);
        assert!((rms(&[i16::MAX; 100]) - 1.0).abs() < 1e-3);
        let r = rms(&tone(16_000, 16_384.0));
        assert!((r - 0.3536).abs() < 0.01, "{r}");
    }

    #[test]
    fn a_level_comes_for_each_full_slice() {
        let mut take = Recording::default();
        assert!(take.push(&vec![1000; SLICE_SAMPLES - 1]).is_empty());
        assert_eq!(take.push(&[1000; 2]).len(), 1);
        assert_eq!(take.push(&vec![1000; SLICE_SAMPLES * 3]).len(), 3);
    }

    #[test]
    fn a_short_or_silent_take_holds_no_speech() {
        assert!(!recorded(&tone(16_000 * 2, 5.0)).speech, "silence");
        assert!(!recorded(&tone(16_000 / 10, 8000.0)).speech, "a tap of the key");
        let heard = recorded(&tone(16_000, 8000.0));
        assert!(heard.speech);
        assert_eq!(heard.samples.len(), 16_000);
    }

    #[test]
    fn a_tap_gets_the_take_from_its_start_and_nothing_twice() {
        let audio = tone(48_000, 8000.0);
        let mut take = Recording::default();
        take.push(&audio[..16_000]);
        let (tap, heard) = std_mpsc::channel();
        take.set_tap(Some(tap));
        take.push(&audio[16_000..32_000]);
        // Another tap (the engine changed): the first one ends, the new one hears it all.
        let (tap, again) = std_mpsc::channel();
        take.set_tap(Some(tap));
        take.push(&audio[32_000..]);
        assert_eq!(heard.iter().flatten().collect::<Vec<_>>(), audio[..32_000]);
        assert_eq!(take.finish().samples, audio);
        assert_eq!(again.iter().flatten().collect::<Vec<_>>(), audio, "and it ends with the take");
    }

    #[test]
    fn the_samples_stop_at_the_cap() {
        let mut take = Recording { samples: vec![0; MAX_SAMPLES - 10], ..Default::default() };
        let (tap, heard) = std_mpsc::channel();
        take.tap = Some(tap);
        take.push(&[1; 100]);
        take.push(&[1; 100]);
        assert_eq!(take.samples.len(), MAX_SAMPLES);
        drop(take);
        assert_eq!(heard.iter().flatten().count(), 10, "the tap stops at the cap too");
    }
}
