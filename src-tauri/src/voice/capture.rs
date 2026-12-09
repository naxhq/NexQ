//! One take of the microphone for dictation or a voice question: 16 kHz mono, kept in memory
//! (never written to disk), with its loudness reported as it comes.
//!
//! The take has its own input stream, apart from a meeting's capture: the two can run at once
//! (asking a question during a call), and a meeting's mute or device change doesn't touch it.

use std::sync::mpsc as std_mpsc;
use std::thread::JoinHandle;
use std::time::Duration;

use tokio::sync::mpsc;

use super::levels::LevelMeter;
use crate::audio::{AudioChunk, AudioSource};

/// Longest take: past this the samples are no longer kept (the controller stops the take).
pub const MAX_TAKE_SECS: u64 = 5 * 60;
const MAX_SAMPLES: usize = MAX_TAKE_SECS as usize * 16_000;

pub struct Take {
    stop: std_mpsc::Sender<()>,
    thread: Option<JoinHandle<Vec<i16>>>,
}

impl Take {
    /// Opens `device` ("" or "default": the system's input) and starts recording. `on_level` gets
    /// the loudness about 30 times a second. Fails at once when the microphone can't be opened.
    pub fn start(device: &str, on_level: impl Fn(f32) + Send + 'static) -> Result<Take, String> {
        let device = if device.trim().is_empty() { "default".to_string() } else { device.to_string() };
        let (stop_tx, stop_rx) = std_mpsc::channel::<()>();
        let (opened_tx, opened_rx) = std_mpsc::channel::<Result<(), String>>();
        let thread = std::thread::Builder::new()
            .name("nexq-voice-take".into())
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
                        return Vec::new();
                    }
                };
                let mut samples: Vec<i16> = Vec::with_capacity(16_000 * 30);
                let mut meter = LevelMeter::default();
                let keep = |samples: &mut Vec<i16>, pcm: &[i16]| {
                    let room = MAX_SAMPLES.saturating_sub(samples.len());
                    samples.extend_from_slice(&pcm[..pcm.len().min(room)]);
                };
                loop {
                    while let Ok(chunk) = rx.try_recv() {
                        for level in meter.push(&chunk.pcm_data) {
                            on_level(level);
                        }
                        keep(&mut samples, &chunk.pcm_data);
                    }
                    match stop_rx.recv_timeout(Duration::from_millis(15)) {
                        Err(std_mpsc::RecvTimeoutError::Timeout) => continue,
                        // Stopped (or the take was dropped).
                        Ok(()) | Err(std_mpsc::RecvTimeoutError::Disconnected) => break,
                    }
                }
                drop(stream);
                // The last words: what the callback sent before the stream closed.
                while let Ok(chunk) = rx.try_recv() {
                    keep(&mut samples, &chunk.pcm_data);
                }
                samples
            })
            .map_err(|e| format!("couldn't start the recording thread: {e}"))?;
        match opened_rx.recv_timeout(Duration::from_secs(5)) {
            Ok(Ok(())) => Ok(Take { stop: stop_tx, thread: Some(thread) }),
            Ok(Err(e)) => {
                let _ = thread.join();
                Err(e)
            }
            Err(_) => {
                let _ = stop_tx.send(());
                Err("the microphone did not open in time".to_string())
            }
        }
    }

    /// Stops recording and gives the take (blocking: call from a blocking thread).
    pub fn finish(mut self) -> Vec<i16> {
        let _ = self.stop.send(());
        self.thread.take().and_then(|t| t.join().ok()).unwrap_or_default()
    }
}

impl Drop for Take {
    /// A take dropped without `finish` (cancelled) stops its stream; the samples go with it.
    fn drop(&mut self) {
        let _ = self.stop.send(());
    }
}
