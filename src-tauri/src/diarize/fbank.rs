//! Kaldi-compatible 80-bin log-mel features for the speaker model.
//!
//! The CAM++ models were trained on `torchaudio.compliance.kaldi.fbank`
//! (25 ms Povey window, 10 ms shift, DC removal, 0.97 pre-emphasis, mel
//! triangles built in the mel domain from 20 Hz) followed by a per-utterance
//! mean subtraction ("global-mean" in the model metadata). The ASR extractor
//! in `stt::fbank` is tuned for other models (Hann window, triangles in the
//! linear-Hz domain), so the speaker model gets its own, with the same FFT
//! crate. Input is 16 kHz mono in [-1, 1]; it is scaled to the int16 range
//! first, as the model's `normalize_samples = 1` asks.

use rustfft::num_complex::Complex;
use rustfft::FftPlanner;
use std::sync::Arc;

const SAMPLE_RATE: f32 = 16_000.0;
const FRAME_LENGTH: usize = 400;
const FRAME_SHIFT: usize = 160;
const FFT_SIZE: usize = 512;
const PRE_EMPHASIS: f32 = 0.97;
const LOW_FREQ: f32 = 20.0;
const EPSILON: f32 = 1.192_092_9e-7;
/// Samples the model's training pipeline sees: int16 scale.
const INT16_SCALE: f32 = 32768.0;

pub const NUM_MELS: usize = 80;

fn mel(freq: f32) -> f32 {
    1127.0 * (1.0 + freq / 700.0).ln()
}

/// Triangular mel weights, `NUM_MELS` rows of `FFT_SIZE / 2` bins (the
/// Nyquist bin carries no weight, as in Kaldi).
fn mel_banks() -> Vec<Vec<f32>> {
    let bins = FFT_SIZE / 2;
    let fft_bin_width = SAMPLE_RATE / FFT_SIZE as f32;
    let mel_low = mel(LOW_FREQ);
    let mel_high = mel(SAMPLE_RATE / 2.0);
    let delta = (mel_high - mel_low) / (NUM_MELS + 1) as f32;
    (0..NUM_MELS)
        .map(|bin| {
            let left = mel_low + bin as f32 * delta;
            let center = mel_low + (bin + 1) as f32 * delta;
            let right = mel_low + (bin + 2) as f32 * delta;
            (0..bins)
                .map(|i| {
                    let m = mel(fft_bin_width * i as f32);
                    let up = (m - left) / (center - left);
                    let down = (right - m) / (right - center);
                    up.min(down).max(0.0)
                })
                .collect()
        })
        .collect()
}

/// Whole-utterance feature extractor (not streaming: an utterance is short).
pub struct SpeakerFbank {
    window: Vec<f32>,
    banks: Vec<Vec<f32>>,
    fft: Arc<dyn rustfft::Fft<f32>>,
}

impl SpeakerFbank {
    pub fn new() -> Self {
        // Povey window: a Hann window raised to 0.85.
        let window = (0..FRAME_LENGTH)
            .map(|i| {
                let hann = 0.5 - 0.5 * (2.0 * std::f32::consts::PI * i as f32 / (FRAME_LENGTH - 1) as f32).cos();
                hann.powf(0.85)
            })
            .collect();
        let fft = FftPlanner::new().plan_fft_forward(FFT_SIZE);
        Self { window, banks: mel_banks(), fft }
    }

    /// Number of frames `samples` samples give (snip-edges framing).
    pub fn frame_count(samples: usize) -> usize {
        if samples < FRAME_LENGTH {
            0
        } else {
            1 + (samples - FRAME_LENGTH) / FRAME_SHIFT
        }
    }

    /// Log-mel features of `audio` (16 kHz, [-1, 1]) with the mean over time
    /// subtracted, `frames * NUM_MELS` values row by row. Empty when the audio
    /// is shorter than one frame.
    pub fn features(&self, audio: &[f32]) -> Vec<f32> {
        let frames = Self::frame_count(audio.len());
        let mut out = Vec::with_capacity(frames * NUM_MELS);
        let mut buffer = vec![Complex::new(0.0f32, 0.0); FFT_SIZE];
        let mut frame = [0.0f32; FRAME_LENGTH];
        for f in 0..frames {
            let start = f * FRAME_SHIFT;
            for (dst, src) in frame.iter_mut().zip(&audio[start..start + FRAME_LENGTH]) {
                *dst = src * INT16_SCALE;
            }
            let mean = frame.iter().sum::<f32>() / FRAME_LENGTH as f32;
            for v in frame.iter_mut() {
                *v -= mean;
            }
            // Pre-emphasis from the end so each sample sees the original
            // previous one; the first sample's predecessor is itself.
            for i in (1..FRAME_LENGTH).rev() {
                frame[i] -= PRE_EMPHASIS * frame[i - 1];
            }
            frame[0] -= PRE_EMPHASIS * frame[0];
            for (i, slot) in buffer.iter_mut().enumerate() {
                *slot = if i < FRAME_LENGTH { Complex::new(frame[i] * self.window[i], 0.0) } else { Complex::new(0.0, 0.0) };
            }
            self.fft.process(&mut buffer);
            let power: Vec<f32> = buffer[..FFT_SIZE / 2].iter().map(|c| c.norm_sqr()).collect();
            for bank in &self.banks {
                let energy: f32 = bank.iter().zip(&power).map(|(w, p)| w * p).sum();
                out.push(energy.max(EPSILON).ln());
            }
        }
        if frames > 0 {
            for m in 0..NUM_MELS {
                let mean = (0..frames).map(|f| out[f * NUM_MELS + m]).sum::<f32>() / frames as f32;
                for f in 0..frames {
                    out[f * NUM_MELS + m] -= mean;
                }
            }
        }
        out
    }
}

impl Default for SpeakerFbank {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tone(freq: f32, samples: usize) -> Vec<f32> {
        (0..samples).map(|i| 0.5 * (2.0 * std::f32::consts::PI * freq * i as f32 / SAMPLE_RATE).sin()).collect()
    }

    #[test]
    fn frame_count_follows_snip_edges_framing() {
        assert_eq!(SpeakerFbank::frame_count(399), 0);
        assert_eq!(SpeakerFbank::frame_count(400), 1);
        assert_eq!(SpeakerFbank::frame_count(560), 2);
        assert_eq!(SpeakerFbank::frame_count(16_000), 98);
    }

    #[test]
    fn features_have_the_expected_shape_and_zero_mean() {
        let fbank = SpeakerFbank::new();
        let features = fbank.features(&tone(440.0, 16_000));
        assert_eq!(features.len(), 98 * NUM_MELS);
        for m in 0..NUM_MELS {
            let mean = (0..98).map(|f| features[f * NUM_MELS + m]).sum::<f32>() / 98.0;
            assert!(mean.abs() < 1e-3, "bin {m} mean {mean}");
        }
        assert!(features.iter().all(|v| v.is_finite()));
    }

    #[test]
    fn too_short_audio_gives_no_features() {
        assert!(SpeakerFbank::new().features(&tone(440.0, 300)).is_empty());
    }

    #[test]
    fn a_tone_lands_in_the_matching_mel_bin() {
        let fbank = SpeakerFbank::new();
        let mut audio = tone(300.0, 8_000);
        audio.extend(tone(3_000.0, 8_000));
        let features = fbank.features(&audio);
        let argmax = |frame: usize| {
            (0..NUM_MELS).max_by(|&a, &b| features[frame * NUM_MELS + a].total_cmp(&features[frame * NUM_MELS + b])).unwrap()
        };
        assert!(argmax(10) < argmax(80), "low tone then high tone: {} vs {}", argmax(10), argmax(80));
    }
}
