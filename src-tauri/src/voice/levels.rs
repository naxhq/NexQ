//! The loudness the voice windows draw while they listen.
//!
//! The pill and the question window show a moving strip of bars: one bar per slice of time,
//! its height the loudness of that slice. The backend sends the raw loudness (the RMS of the
//! slice, 0..1); the window does the auto-gain (`src/voice/waveform.ts`), so a quiet headset
//! still fills the strip.

/// One level per this many samples of 16 kHz audio: about 30 a second, the rate the strip moves at.
pub const SLICE_SAMPLES: usize = 16_000 / 30;

/// RMS of `samples`, 0..1 (full scale is 1).
pub fn rms(samples: &[i16]) -> f32 {
    if samples.is_empty() {
        return 0.0;
    }
    let sum: f64 = samples.iter().map(|&s| {
        let x = s as f64 / i16::MAX as f64;
        x * x
    }).sum();
    ((sum / samples.len() as f64).sqrt() as f32).min(1.0)
}

/// Cuts the incoming chunks (any length) into slices of [`SLICE_SAMPLES`] and gives the level of
/// each full slice. What is left of a chunk waits for the next one.
#[derive(Default)]
pub struct LevelMeter {
    pending: Vec<i16>,
}

impl LevelMeter {
    pub fn push(&mut self, chunk: &[i16]) -> Vec<f32> {
        self.pending.extend_from_slice(chunk);
        let mut out = Vec::new();
        while self.pending.len() >= SLICE_SAMPLES {
            out.push(rms(&self.pending[..SLICE_SAMPLES]));
            self.pending.drain(..SLICE_SAMPLES);
        }
        out
    }
}

/// Below this RMS the whole take is silence: nothing is sent to a model that would invent words.
pub const SILENT_RMS: f32 = 0.0035;

/// A take shorter than this (ms) is a slip of the key, not speech.
pub const MIN_SPEECH_MS: u64 = 300;

/// Whether a take holds speech worth transcribing (long enough, and some slice louder than
/// silence), told as the take comes in: the take itself needn't be kept to know.
#[derive(Debug, Default)]
pub struct SpeechCheck {
    samples: usize,
    loud: bool,
}

impl SpeechCheck {
    /// `samples` more samples came in, and the meter gave these `levels` for them.
    pub fn add(&mut self, samples: usize, levels: &[f32]) {
        self.samples += samples;
        self.loud |= levels.iter().any(|&l| l > SILENT_RMS);
    }

    pub fn worth_transcribing(&self) -> bool {
        self.samples as u64 * 1000 / 16_000 >= MIN_SPEECH_MS && self.loud
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tone(len: usize, amp: f64) -> Vec<i16> {
        (0..len).map(|n| ((n as f64 * 0.2).sin() * amp) as i16).collect()
    }

    #[test]
    fn silence_is_zero_and_full_scale_is_about_one() {
        assert_eq!(rms(&[]), 0.0);
        assert_eq!(rms(&[0; 100]), 0.0);
        assert!((rms(&[i16::MAX; 100]) - 1.0).abs() < 1e-3);
        // a sine's RMS is its amplitude over the square root of two
        let r = rms(&tone(16_000, 16_384.0));
        assert!((r - 0.3536).abs() < 0.01, "{r}");
    }

    #[test]
    fn the_meter_gives_one_level_per_full_slice_and_keeps_the_rest() {
        let mut m = LevelMeter::default();
        assert!(m.push(&vec![1000; SLICE_SAMPLES - 1]).is_empty());
        assert_eq!(m.push(&[1000; 2]).len(), 1);
        assert_eq!(m.push(&vec![1000; SLICE_SAMPLES * 3]).len(), 3);
    }

    fn worth(samples: &[i16]) -> bool {
        let (mut meter, mut check) = (LevelMeter::default(), SpeechCheck::default());
        // In chunks of the size the microphone gives.
        for chunk in samples.chunks(480) {
            check.add(chunk.len(), &meter.push(chunk));
        }
        check.worth_transcribing()
    }

    #[test]
    fn a_short_or_silent_take_is_not_transcribed() {
        assert!(!worth(&tone(16_000 * 2, 5.0)), "silence");
        assert!(!worth(&tone(16_000 / 10, 8000.0)), "a tap of the key");
        assert!(worth(&tone(16_000, 8000.0)));
    }
}
