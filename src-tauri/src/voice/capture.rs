//! One take of the microphone for dictation or a voice question: 16 kHz mono, with its loudness
//! reported as it comes. Never written to disk.
//!
//! Where the take goes depends on the engine:
//! - An engine on this PC that takes audio as it comes (Parakeet and the other ONNX models) gets
//!   it live, through a [`LiveClip`] attached to the take: the model loads while the person
//!   starts speaking and decodes as they go. The take then keeps nothing of the audio.
//! - Any other engine gets the whole take at the end: the samples are kept until then.
//!
//! The take has its own input stream, apart from a meeting's capture: the two can run at once
//! (asking a question during a call), and a meeting's mute or device change doesn't touch it.

use std::sync::mpsc as std_mpsc;
use std::sync::{Arc, Mutex};
use std::thread::JoinHandle;
use std::time::Duration;

use tokio::sync::mpsc;

use super::levels::{LevelMeter, SpeechCheck};
use crate::audio::{AudioChunk, AudioSource};
use crate::stt::ort_streaming::LiveClip;

/// Longest take: past this the samples are no longer kept (the controller stops the take).
pub const MAX_TAKE_SECS: u64 = 5 * 60;
const MAX_SAMPLES: usize = MAX_TAKE_SECS as usize * 16_000;

/// How often the recording thread looks for audio: the strip moves at 30 levels a second.
const POLL: Duration = Duration::from_millis(15);

/// Recording threads running: one at most (a new take waits for the last one to close its stream).
static TAKE_THREADS: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
/// Longest wait for the last take's thread (it ends within a poll of being stopped).
const ONE_TAKE_WAIT: Duration = Duration::from_millis(500);

/// Ends with the recording thread, however it ends.
struct TakeThread;

impl Drop for TakeThread {
    fn drop(&mut self) {
        TAKE_THREADS.fetch_sub(1, std::sync::atomic::Ordering::SeqCst);
    }
}

pub struct Take {
    stop: std_mpsc::Sender<()>,
    thread: Option<JoinHandle<Recorded>>,
    live: Arc<Mutex<Option<LiveClip>>>,
}

/// What a finished take gives.
pub struct Recorded {
    /// The audio, when no live clip took it.
    pub samples: Vec<i16>,
    /// The live clip that took the audio, ready to give its text.
    pub live: Option<LiveClip>,
    /// The take holds speech (not a tap of the key or silence).
    pub speech: bool,
}

/// Where the audio of the take goes: to the live clip when one is attached, else into `samples`.
struct Destination {
    samples: Vec<i16>,
    /// Samples the take had when it was capped (what comes after is dropped).
    total: usize,
}

impl Destination {
    fn put(&mut self, live: &Mutex<Option<LiveClip>>, pcm: &[i16]) {
        let room = MAX_SAMPLES.saturating_sub(self.total);
        let pcm = &pcm[..pcm.len().min(room)];
        self.total += pcm.len();
        let mut live = live.lock().unwrap_or_else(|e| e.into_inner());
        match live.as_mut() {
            Some(clip) => {
                // What came before the clip was attached goes first, then the kept samples are freed.
                if !self.samples.is_empty() {
                    clip.push(&std::mem::take(&mut self.samples));
                }
                clip.push(pcm);
            }
            None => self.samples.extend_from_slice(pcm),
        }
    }
}

impl Take {
    /// Opens `device` ("" or "default": the system's input) and starts recording. `on_level` gets
    /// the loudness about 30 times a second. Fails at once when the microphone can't be opened.
    pub fn start(device: &str, on_level: impl Fn(f32) + Send + 'static) -> Result<Take, String> {
        let device = if device.trim().is_empty() { "default".to_string() } else { device.to_string() };
        let (stop_tx, stop_rx) = std_mpsc::channel::<()>();
        let (opened_tx, opened_rx) = std_mpsc::channel::<Result<(), String>>();
        let live: Arc<Mutex<Option<LiveClip>>> = Arc::new(Mutex::new(None));
        let thread_live = Arc::clone(&live);
        // The last take's thread closes its microphone stream first.
        let waited = std::time::Instant::now();
        while TAKE_THREADS.load(std::sync::atomic::Ordering::SeqCst) > 0 && waited.elapsed() < ONE_TAKE_WAIT {
            std::thread::sleep(Duration::from_millis(2));
        }
        TAKE_THREADS.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
        let counted = TakeThread;
        let thread = std::thread::Builder::new()
            .name("nexq-voice-take".into())
            .spawn(move || {
                let _counted = counted;
                let (tx, mut rx) = mpsc::channel::<AudioChunk>(256);
                // The stream lives on this thread (a cpal stream is not Send on every platform).
                let stream = match crate::audio::mic_capture::start_mic_capture(&device, tx, AudioSource::Mic) {
                    Ok(s) => {
                        let _ = opened_tx.send(Ok(()));
                        s
                    }
                    Err(e) => {
                        let _ = opened_tx.send(Err(e));
                        return Recorded { samples: Vec::new(), live: None, speech: false };
                    }
                };
                let mut out = Destination { samples: Vec::new(), total: 0 };
                let mut meter = LevelMeter::default();
                let mut speech = SpeechCheck::default();
                loop {
                    while let Ok(chunk) = rx.try_recv() {
                        let levels = meter.push(&chunk.pcm_data);
                        for &level in &levels {
                            on_level(level);
                        }
                        speech.add(chunk.pcm_data.len(), &levels);
                        out.put(&thread_live, &chunk.pcm_data);
                    }
                    match stop_rx.recv_timeout(POLL) {
                        Err(std_mpsc::RecvTimeoutError::Timeout) => continue,
                        // Stopped (or the take was dropped).
                        Ok(()) | Err(std_mpsc::RecvTimeoutError::Disconnected) => break,
                    }
                }
                drop(stream);
                // The last words: what the callback sent before the stream closed.
                while let Ok(chunk) = rx.try_recv() {
                    speech.add(chunk.pcm_data.len(), &meter.push(&chunk.pcm_data));
                    out.put(&thread_live, &chunk.pcm_data);
                }
                // A clip attached after the last chunk hasn't had the take yet.
                out.put(&thread_live, &[]);
                let live = thread_live.lock().unwrap_or_else(|e| e.into_inner()).take();
                Recorded { samples: out.samples, live, speech: speech.worth_transcribing() }
            })
            .map_err(|e| format!("couldn't start the recording thread: {e}"))?;
        match opened_rx.recv_timeout(Duration::from_secs(5)) {
            Ok(Ok(())) => Ok(Take { stop: stop_tx, thread: Some(thread), live }),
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

    /// From now on the audio goes to `clip` as it comes (what was recorded so far, first).
    pub fn attach(&self, clip: LiveClip) {
        *self.live.lock().unwrap_or_else(|e| e.into_inner()) = Some(clip);
    }

    /// Stops recording and gives the take (blocking: call from a blocking thread).
    pub fn finish(mut self) -> Recorded {
        let _ = self.stop.send(());
        self.thread.take().and_then(|t| t.join().ok()).unwrap_or(Recorded { samples: Vec::new(), live: None, speech: false })
    }
}

impl Drop for Take {
    /// A take dropped without `finish` (cancelled) stops its stream; the audio and the live clip
    /// (with its model) go with it.
    fn drop(&mut self) {
        let _ = self.stop.send(());
    }
}
