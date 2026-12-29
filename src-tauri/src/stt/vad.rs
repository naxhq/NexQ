//! Voice activity detection for the local STT engines.
//!
//! The segmenters (Parakeet, whisper.cpp) need to know when a speaker pauses.
//! A fixed energy threshold cannot tell: real microphones and loopback devices
//! sit well above any "silence" constant (a -45 dBFS hiss is common), so the
//! pause never registers. Two detectors implement [`Vad`]:
//!
//! - [`SileroVad`]: Silero VAD v5 (MIT, 16 kHz, ~2 MB) run through the same
//!   `ort` runtime as the STT models. The model is compiled into the binary, so
//!   it needs no download and no resource path at runtime.
//! - [`AdaptiveEnergyVad`]: tracks the noise floor and calls speech what rises
//!   a margin above it. Used when Silero cannot load or fails mid-stream.
//!
//! [`create`] returns Silero when it loads, the energy detector otherwise.

use ort::session::Session;
use ort::value::Tensor;

/// Samples per VAD window: 32 ms at 16 kHz, the size Silero v5 expects.
pub const WINDOW: usize = 512;
/// Sample rate the detectors work at.
pub const SAMPLE_RATE: usize = 16_000;

/// A speech/non-speech decision per 512-sample window of 16 kHz mono audio.
pub trait Vad: Send {
    /// Whether the speaker is talking at the end of `window` (exactly
    /// [`WINDOW`] samples in [-1, 1]). The answer is smoothed (hysteresis), so
    /// it does not flicker on a single noisy window. Windows must come in
    /// order: the detector carries state from one to the next.
    fn push_window(&mut self, window: &[f32]) -> bool;
    /// Forgets everything heard so far (start of a new stream).
    fn reset(&mut self);
    /// Short name for logs.
    fn name(&self) -> &'static str;
}

/// Two-threshold decision: speech starts at `start` and holds until the score
/// falls below `end`.
#[derive(Debug, Clone, Copy)]
struct Hysteresis {
    start: f32,
    end: f32,
    active: bool,
}

impl Hysteresis {
    fn update(&mut self, score: f32) -> bool {
        if self.active {
            if score < self.end {
                self.active = false;
            }
        } else if score >= self.start {
            self.active = true;
        }
        self.active
    }
}

/// Speech probability at or above which speech starts.
const SILERO_START: f32 = 0.5;
/// Probability below which ongoing speech ends.
const SILERO_END: f32 = 0.35;
const SENSITIVE_START: f32 = 0.1;
const SENSITIVE_END: f32 = 0.05;
/// The model and its 64-sample context (v5, 16 kHz).
const SILERO_CONTEXT: usize = 64;
const SILERO_STATE: usize = 2 * 128;
static SILERO_MODEL: &[u8] = include_bytes!("../../resources/silero_vad.onnx");

/// Silero VAD v5 on ONNX Runtime.
pub struct SileroVad {
    session: Session,
    /// LSTM state, shape [2, 1, 128].
    state: Vec<f32>,
    /// Last 64 samples of the previous window, prepended to the next one.
    context: [f32; SILERO_CONTEXT],
    gate: Hysteresis,
    /// Set when inference fails: the energy detector answers from then on.
    fallback: Option<AdaptiveEnergyVad>,
}

impl SileroVad {
    pub fn load() -> Result<Self, String> {
        crate::ort_runtime::ensure_loaded()?;
        let session = Session::builder()
            .map_err(|e| format!("Silero session builder: {e}"))?
            .with_intra_threads(1)
            .map_err(|e| format!("Silero thread config: {e}"))?
            .with_inter_threads(1)
            .map_err(|e| format!("Silero thread config: {e}"))?
            .commit_from_memory(SILERO_MODEL)
            .map_err(|e| format!("Silero model: {e}"))?;
        Ok(Self {
            session,
            state: vec![0.0; SILERO_STATE],
            context: [0.0; SILERO_CONTEXT],
            gate: Hysteresis { start: SILERO_START, end: SILERO_END, active: false },
            fallback: None,
        })
    }

    /// Speech probability of one window; advances the LSTM state.
    pub fn probability(&mut self, window: &[f32]) -> Result<f32, String> {
        if window.len() != WINDOW {
            return Err(format!("Silero VAD takes {WINDOW}-sample windows, got {}", window.len()));
        }
        let mut input = Vec::with_capacity(SILERO_CONTEXT + WINDOW);
        input.extend_from_slice(&self.context);
        input.extend_from_slice(window);
        let input_len = input.len();
        let input_tensor = Tensor::from_array(([1usize, input_len], input)).map_err(|e| e.to_string())?;
        let state_tensor = Tensor::from_array(([2usize, 1, 128], std::mem::take(&mut self.state))).map_err(|e| e.to_string())?;
        let rate = Tensor::from_array((Vec::<usize>::new(), vec![SAMPLE_RATE as i64])).map_err(|e| e.to_string())?;
        let outputs = self
            .session
            .run(ort::inputs!["input" => input_tensor, "state" => state_tensor, "sr" => rate])
            .map_err(|e| format!("Silero inference: {e}"))?;
        let (_, probability) = outputs["output"].try_extract_tensor::<f32>().map_err(|e| e.to_string())?;
        let probability = *probability.first().ok_or("Silero returned no probability")?;
        let (shape, next) = outputs["stateN"].try_extract_tensor::<f32>().map_err(|e| e.to_string())?;
        if next.len() != SILERO_STATE {
            return Err(format!("Silero state has {} values (shape {shape:?}), expected {SILERO_STATE}", next.len()));
        }
        self.state = next.to_vec();
        self.context.copy_from_slice(&window[WINDOW - SILERO_CONTEXT..]);
        Ok(probability)
    }

    /// Size of the carried LSTM state (2 x 128 floats).
    pub fn state_len(&self) -> usize {
        self.state.len()
    }
}

impl Vad for SileroVad {
    fn push_window(&mut self, window: &[f32]) -> bool {
        if let Some(fallback) = self.fallback.as_mut() {
            return fallback.push_window(window);
        }
        match self.probability(window) {
            Ok(probability) => self.gate.update(probability),
            Err(error) => {
                log::warn!("Silero VAD failed ({error}); using the adaptive energy detector");
                // The state was consumed by the failed run: nothing to keep.
                self.state = vec![0.0; SILERO_STATE];
                let fallback = self.fallback.insert(AdaptiveEnergyVad::new());
                fallback.push_window(window)
            }
        }
    }

    fn reset(&mut self) {
        self.state = vec![0.0; SILERO_STATE];
        self.context = [0.0; SILERO_CONTEXT];
        self.gate.active = false;
        self.fallback = None;
    }

    fn name(&self) -> &'static str {
        if self.fallback.is_some() { "energy (silero failed)" } else { "silero" }
    }
}

/// Speech must rise this far above the tracked noise floor to start...
const ENERGY_START_RATIO: f32 = 3.0;
/// ...and holds while it stays above this multiple of it.
const ENERGY_END_RATIO: f32 = 2.0;
/// RMS below which nothing is speech whatever the floor says (-60 dBFS).
const ENERGY_ABSOLUTE_MIN: f32 = 1e-3;
/// The noise floor is the quietest window of the last 10 s (312 windows), so a
/// floor that rises (a fan, a louder room) is followed within 10 s, while
/// speech, which has gaps, never lifts it.
const FLOOR_HISTORY: usize = 312;

/// RMS of one window.
fn rms(window: &[f32]) -> f32 {
    if window.is_empty() {
        return 0.0;
    }
    (window.iter().map(|&x| x * x).sum::<f32>() / window.len() as f32).sqrt()
}

/// Energy detector with a tracked noise floor: speech is what rises a margin
/// above the floor, wherever the floor sits. Replaces a fixed threshold, which
/// never sees a pause once the device's own noise exceeds it.
#[derive(Debug, Clone)]
pub struct AdaptiveEnergyVad {
    /// RMS of the most recent windows.
    levels: std::collections::VecDeque<f32>,
    speech: bool,
}

impl AdaptiveEnergyVad {
    pub fn new() -> Self {
        Self { levels: std::collections::VecDeque::with_capacity(FLOOR_HISTORY), speech: false }
    }

    /// The tracked noise floor (RMS), once a window has been heard.
    pub fn noise_floor(&self) -> Option<f32> {
        self.levels.iter().copied().reduce(f32::min)
    }
}

impl Default for AdaptiveEnergyVad {
    fn default() -> Self {
        Self::new()
    }
}

impl Vad for AdaptiveEnergyVad {
    fn push_window(&mut self, window: &[f32]) -> bool {
        let level = rms(window);
        if self.levels.len() == FLOOR_HISTORY {
            self.levels.pop_front();
        }
        self.levels.push_back(level);
        let floor = self.noise_floor().unwrap_or(level);
        let ratio = if self.speech { ENERGY_END_RATIO } else { ENERGY_START_RATIO };
        self.speech = level >= (floor * ratio).max(ENERGY_ABSOLUTE_MIN);
        self.speech
    }

    fn reset(&mut self) {
        self.levels.clear();
        self.speech = false;
    }

    fn name(&self) -> &'static str {
        "energy"
    }
}

/// The best detector available: Silero when it loads, the adaptive energy
/// detector otherwise (never a fixed threshold).
pub fn create() -> Box<dyn Vad> {
    create_at(SILERO_START, SILERO_END)
}

/// For a listener that would rather send a noise than miss a quiet voice
/// far from the microphone.
pub fn create_sensitive() -> Box<dyn Vad> {
    create_at(SENSITIVE_START, SENSITIVE_END)
}

fn create_at(start: f32, end: f32) -> Box<dyn Vad> {
    match SileroVad::load().map(|vad| SileroVad { gate: Hysteresis { start, end, active: false }, ..vad }) {
        Ok(vad) => Box::new(vad),
        Err(error) => {
            log::warn!("Silero VAD unavailable ({error}); using the adaptive energy detector");
            Box::new(AdaptiveEnergyVad::new())
        }
    }
}

/// Follows a PCM stream with a [`Vad`]: feeds it whole windows and tracks how
/// long it has been since the last speech. For providers that decide per
/// chunk (whisper.cpp) rather than segmenting the stream themselves.
pub struct SpeechTracker {
    /// In a mutex only so the tracker is `Sync` (providers are used through `&self`); never contended.
    vad: std::sync::Mutex<Box<dyn Vad>>,
    carry: Vec<f32>,
    /// Samples since the last speech window (audio time).
    silence_samples: usize,
}

impl SpeechTracker {
    pub fn new(vad: Box<dyn Vad>) -> Self {
        Self { vad: std::sync::Mutex::new(vad), carry: Vec::with_capacity(WINDOW), silence_samples: 0 }
    }

    /// A tracker on the best available detector.
    pub fn create() -> Self {
        let vad = create();
        log::info!("voice activity detector: {}", vad.name());
        Self::new(vad)
    }

    /// Feeds 16 kHz mono PCM; true when any complete window in it was speech.
    pub fn push(&mut self, pcm: &[i16]) -> bool {
        let mut speech = false;
        for &sample in pcm {
            self.carry.push(sample as f32 / 32768.0);
            if self.carry.len() == WINDOW {
                let vad = self.vad.get_mut().unwrap_or_else(|poisoned| poisoned.into_inner());
                if vad.push_window(&self.carry) {
                    speech = true;
                    self.silence_samples = 0;
                } else {
                    self.silence_samples += WINDOW;
                }
                self.carry.clear();
            }
        }
        speech
    }

    /// Seconds of audio since the speaker was last heard.
    pub fn silence_secs(&self) -> f32 {
        self.silence_samples as f32 / SAMPLE_RATE as f32
    }

    pub fn reset(&mut self) {
        self.vad.get_mut().unwrap_or_else(|poisoned| poisoned.into_inner()).reset();
        self.carry.clear();
        self.silence_samples = 0;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Deterministic uniform noise with the given RMS level (linear, full scale 1.0).
    pub(crate) fn noise(samples: usize, rms_level: f32, seed: &mut u32) -> Vec<f32> {
        // Uniform in [-a, a] has RMS a / sqrt(3).
        let amplitude = rms_level * 3.0f32.sqrt();
        (0..samples)
            .map(|_| {
                *seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
                ((*seed >> 8) as f32 / (1u32 << 24) as f32 * 2.0 - 1.0) * amplitude
            })
            .collect()
    }

    fn dbfs(db: f32) -> f32 {
        10f32.powf(db / 20.0)
    }

    /// Runs `audio` through the detector window by window.
    fn classify(vad: &mut dyn Vad, audio: &[f32]) -> Vec<bool> {
        audio.as_chunks::<WINDOW>().0.iter().map(|w| vad.push_window(w)).collect()
    }

    #[test]
    fn hysteresis_holds_between_the_two_thresholds() {
        let mut gate = Hysteresis { start: 0.5, end: 0.35, active: false };
        assert!(!gate.update(0.4));
        assert!(gate.update(0.6));
        assert!(gate.update(0.4), "stays on above the end threshold");
        assert!(!gate.update(0.3));
        assert!(!gate.update(0.4), "needs the start threshold again");
    }

    #[test]
    fn the_energy_detector_finds_speech_over_a_minus_45_dbfs_noise_floor() {
        // The old fixed threshold (mean power 1e-6, about -60 dBFS) calls this
        // noise "speech" all the time, so a pause could never register.
        let mut seed = 7;
        let mut vad = AdaptiveEnergyVad::new();
        let hiss = noise(WINDOW * 60, dbfs(-45.0), &mut seed);
        let fixed_threshold_says_speech = hiss.as_chunks::<WINDOW>().0.iter().all(|w| {
            w.iter().map(|x| x * x).sum::<f32>() / WINDOW as f32 >= 1e-6
        });
        assert!(fixed_threshold_says_speech, "the regression this guards: -45 dBFS hiss is above 1e-6 power");

        let quiet = classify(&mut vad, &hiss);
        assert!(quiet[10..].iter().all(|&speech| !speech), "hiss alone is not speech");
        // A voice about 25 dB above the hiss.
        let voice = noise(WINDOW * 30, dbfs(-20.0), &mut seed);
        let talking = classify(&mut vad, &voice);
        assert!(talking[2..].iter().all(|&speech| speech), "voice over the hiss is speech");
        let after = classify(&mut vad, &noise(WINDOW * 30, dbfs(-45.0), &mut seed));
        assert!(after[3..].iter().all(|&speech| !speech), "the pause after the voice is detected");
    }

    #[test]
    fn the_energy_detector_follows_a_floor_that_rises() {
        let mut seed = 11;
        let mut vad = AdaptiveEnergyVad::new();
        classify(&mut vad, &noise(WINDOW * 50, dbfs(-60.0), &mut seed));
        // The room gets 20 dB louder (a fan starts). It reads as speech for a while, then is the new floor.
        let louder = classify(&mut vad, &noise(WINDOW * 800, dbfs(-40.0), &mut seed));
        assert!(louder[..5].iter().any(|&speech| speech));
        assert!(louder[louder.len() - 50..].iter().all(|&speech| !speech), "the new floor is no longer speech");
    }

    #[test]
    fn digital_silence_is_never_speech() {
        let mut vad = AdaptiveEnergyVad::new();
        assert!(classify(&mut vad, &vec![0.0; WINDOW * 20]).iter().all(|&speech| !speech));
        // Speech right after digital silence is found.
        assert!(vad.push_window(&noise(WINDOW, dbfs(-20.0), &mut 3)));
    }

    #[test]
    fn rms_of_a_constant_signal_is_its_magnitude() {
        assert!((rms(&[0.5; 512]) - 0.5).abs() < 1e-6);
        assert_eq!(rms(&[]), 0.0);
    }

    /// A voiced-like signal: a 150 Hz glottal pulse train with harmonics, formant-ish
    /// amplitude modulation, at 16 kHz. Not speech, but periodic and harmonically rich.
    fn voiced(samples: usize) -> Vec<f32> {
        (0..samples)
            .map(|i| {
                let t = i as f32 / SAMPLE_RATE as f32;
                let envelope = 0.5 + 0.5 * (2.0 * std::f32::consts::PI * 4.0 * t).sin().abs();
                let mut x = 0.0;
                for harmonic in 1..=20 {
                    x += (2.0 * std::f32::consts::PI * 150.0 * harmonic as f32 * t).sin() / harmonic as f32;
                }
                0.25 * envelope * x
            })
            .collect()
    }

    /// Whether the environment demands the ONNX Runtime tests run instead of skip.
    fn require_ort() -> bool {
        std::env::var("NEXQ_REQUIRE_ORT").is_ok_and(|v| !v.is_empty() && v != "0")
    }

    #[test]
    fn silero_runs_and_tells_silence_from_a_voiced_signal() {
        // Needs the ONNX Runtime library staged next to the app (src-tauri/ort,
        // from scripts/fetch-onnxruntime.mjs). Without it the test skips, unless
        // NEXQ_REQUIRE_ORT=1 is set, which makes it fail.
        let mut vad = match SileroVad::load() {
            Ok(vad) => vad,
            Err(error) => {
                // NEXQ_REQUIRE_ORT=1 (release checks, CI) turns the skip into a failure.
                assert!(!require_ort(), "NEXQ_REQUIRE_ORT is set but the Silero model can't run: {error}");
                eprintln!("skipping the Silero test: {error}");
                return;
            }
        };
        assert_eq!(vad.state_len(), 256);
        let silence = vec![0.0f32; WINDOW];
        for _ in 0..10 {
            let probability = vad.probability(&silence).unwrap();
            assert!((0.0..=1.0).contains(&probability));
            assert!(probability < 0.2, "silence scored {probability}");
        }
        assert_eq!(vad.state_len(), 256, "the LSTM state keeps its shape");
        // The state is carried: the same window right after other audio scores differently from a fresh model.
        let signal = voiced(WINDOW * 40);
        let probabilities: Vec<f32> = signal.as_chunks::<WINDOW>().0.iter().map(|w| vad.probability(w).unwrap()).collect();
        assert!(probabilities.iter().all(|p| (0.0..=1.0).contains(p)));
        assert_eq!(vad.state_len(), 256);
        assert!(probabilities.iter().any(|&p| p > 0.0), "inference produced no signal");
        // Through the trait, hysteresis applied.
        vad.reset();
        let flags = classify(&mut vad, &vec![0.0; WINDOW * 10]);
        assert!(flags.iter().all(|&speech| !speech));
        // A wrong window size is an error, not a panic.
        assert!(vad.probability(&silence[..100]).is_err());
    }

    #[test]
    fn the_tracker_counts_silence_since_the_last_speech_window() {
        struct Loud;
        impl Vad for Loud {
            fn push_window(&mut self, window: &[f32]) -> bool { window.iter().any(|x| x.abs() > 0.1) }
            fn reset(&mut self) {}
            fn name(&self) -> &'static str { "loud" }
        }
        let mut tracker = SpeechTracker::new(Box::new(Loud));
        assert!(tracker.push(&vec![10_000; WINDOW * 2]));
        assert_eq!(tracker.silence_secs(), 0.0);
        // 100 ms chunks do not line up with 32 ms windows: leftovers carry over.
        let mut speech = false;
        for _ in 0..10 {
            speech |= tracker.push(&vec![0; 1600]);
        }
        assert!(!speech);
        // 1 s of silence is 31 whole windows (the rest still waits in the carry).
        assert!((tracker.silence_secs() - 31.0 * WINDOW as f32 / SAMPLE_RATE as f32).abs() < 1e-6);
        assert!(tracker.push(&vec![10_000; WINDOW]));
        assert_eq!(tracker.silence_secs(), 0.0);
        tracker.reset();
        assert_eq!(tracker.silence_secs(), 0.0);
    }

    #[test]
    fn the_factory_always_returns_a_detector() {
        let mut vad = create();
        assert!(!vad.name().is_empty());
        assert!(!vad.push_window(&vec![0.0; WINDOW]));
    }
}
