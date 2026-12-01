use serde::{Deserialize, Serialize};
use std::path::Path;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WaveformData {
    pub sample_rate: u32,   // peaks per minute
    pub duration_ms: u64,
    pub peaks: Vec<[f32; 2]>, // [min, max] normalized to -1.0..1.0
}

/// Extract waveform peaks from a recording WAV.
/// Resolution: ~50 peaks per second (3000 per minute).
/// Uses RMS-weighted peaks for better visual representation of loudness.
///
/// The WAV has 1 channel (recordings from before the split) or 2 (You, Them).
/// The waveform is of the two added together, which is what the single track
/// of the old recordings held and what the player plays. Streams the file.
pub fn extract_peaks(wav_path: &Path) -> Result<WaveformData, String> {
    let mut reader = hound::WavReader::open(wav_path)
        .map_err(|e| format!("Failed to open WAV: {}", e))?;

    let spec = reader.spec();
    let sample_rate = spec.sample_rate;
    let channels = spec.channels.max(1) as usize;
    let mut samples = reader.samples::<i16>();
    // The next frame, both channels added. None at the end (a torn last
    // frame is dropped); a read error ends the waveform too, like the file.
    let mut next = || -> Option<i32> {
        let mut sum = 0i32;
        for _ in 0..channels {
            sum += samples.next()?.ok()? as i32;
        }
        Some(sum.clamp(-32768, 32767))
    };

    // ~50 peaks per second = 3000 per minute
    let peaks_per_second: f64 = 50.0;
    let samples_per_peak = ((sample_rate as f64 / peaks_per_second) as usize).max(1);

    let mut peaks: Vec<[f32; 2]> = Vec::new();
    let mut frames: u64 = 0;
    let mut done = false;
    while !done {
        // Compute RMS for this chunk (represents perceived loudness)
        let mut sum_sq: f64 = 0.0;
        let mut count = 0usize;
        while count < samples_per_peak {
            match next() {
                Some(v) => {
                    let normalized = v as f32 / i16::MAX as f32;
                    sum_sq += (normalized as f64) * (normalized as f64);
                    count += 1;
                }
                None => {
                    done = true;
                    break;
                }
            }
        }
        if count == 0 {
            break;
        }
        frames += count as u64;
        let rms = (sum_sq / count as f64).sqrt() as f32;

        // Use RMS as the peak magnitude — gives a smoother, more accurate
        // representation of loudness than raw min/max which clips with gain.
        // Scale up by 2.5x so the waveform isn't too small for speech audio.
        let rms_scaled = (rms * 2.5).min(1.0);

        peaks.push([-rms_scaled, rms_scaled]);
    }

    if frames == 0 {
        return Ok(WaveformData {
            sample_rate: 3000,
            duration_ms: 0,
            peaks: vec![],
        });
    }

    Ok(WaveformData {
        sample_rate: 3000,
        duration_ms: frames * 1000 / sample_rate as u64,
        peaks,
    })
}

/// Max-pool `peaks` down to at most `target` values.
/// Returns the input unchanged when it already fits.
pub fn downsample_peaks(peaks: &[f32], target: usize) -> Vec<f32> {
    if peaks.len() <= target {
        return peaks.to_vec();
    }
    if target == 0 {
        return Vec::new();
    }
    let len = peaks.len();
    (0..target)
        .map(|i| {
            let start = i * len / target;
            let end = ((i + 1) * len / target).max(start + 1).min(len);
            peaks[start..end].iter().cloned().fold(0.0_f32, f32::max)
        })
        .collect()
}

/// Cap a waveform at `target` peaks (max-pooling the magnitude of each
/// `[min, max]` pair) so large recordings don't ship ~87k peaks over IPC.
pub fn downsample_waveform(data: WaveformData, target: usize) -> WaveformData {
    if data.peaks.len() <= target {
        return data;
    }
    let magnitudes: Vec<f32> = data
        .peaks
        .iter()
        .map(|p| p[0].abs().max(p[1].abs()))
        .collect();
    let peaks: Vec<[f32; 2]> = downsample_peaks(&magnitudes, target)
        .into_iter()
        .map(|m| [-m, m])
        .collect();
    WaveformData { peaks, ..data }
}

/// Write waveform data to a JSON file.
pub fn write_waveform_json(data: &WaveformData, output_path: &Path) -> Result<(), String> {
    let json = serde_json::to_string(data)
        .map_err(|e| format!("Failed to serialize waveform: {}", e))?;
    std::fs::write(output_path, json)
        .map_err(|e| format!("Failed to write waveform file: {}", e))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn downsample_keeps_max_per_bucket() {
        assert_eq!(downsample_peaks(&[0.1, 0.9, 0.2, 0.3], 2), vec![0.9, 0.3]);
    }

    #[test]
    fn downsample_noop_when_short() {
        assert_eq!(downsample_peaks(&[0.1, 0.5, 0.2], 10), vec![0.1, 0.5, 0.2]);
    }

    #[test]
    fn downsample_output_len_matches_target() {
        let peaks = vec![0.5_f32; 87_000];
        assert_eq!(downsample_peaks(&peaks, 4000).len(), 4000);
    }

    #[test]
    fn downsample_waveform_caps_pairs_and_keeps_duration() {
        let data = WaveformData {
            sample_rate: 3000,
            duration_ms: 60_000,
            peaks: vec![[-0.1, 0.1], [-0.9, 0.9], [-0.2, 0.2], [-0.3, 0.3]],
        };
        let out = downsample_waveform(data, 2);
        assert_eq!(out.duration_ms, 60_000);
        assert_eq!(out.peaks, vec![[-0.9, 0.9], [-0.3, 0.3]]);
    }

    fn write_wav(path: &Path, channels: u16, samples: &[i16]) {
        let spec = hound::WavSpec {
            channels,
            sample_rate: 16_000,
            bits_per_sample: 16,
            sample_format: hound::SampleFormat::Int,
        };
        let mut w = hound::WavWriter::create(path, spec).unwrap();
        for &s in samples {
            w.write_sample(s).unwrap();
        }
        w.finalize().unwrap();
    }

    #[test]
    fn a_two_channel_wav_gives_the_waveform_of_both_sides_added() {
        let dir = std::env::temp_dir().join(format!("nexq-wave-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        // One second: You at 1000, Them at 2000, interleaved; the old single
        // track held the sum, 3000.
        let stereo: Vec<i16> = (0..16_000).flat_map(|_| [1000i16, 2000]).collect();
        let mono: Vec<i16> = vec![3000; 16_000];
        let (two, one) = (dir.join("two.wav"), dir.join("one.wav"));
        write_wav(&two, 2, &stereo);
        write_wav(&one, 1, &mono);
        let (a, b) = (extract_peaks(&two).unwrap(), extract_peaks(&one).unwrap());
        assert_eq!(a.duration_ms, 1000, "duration counts frames, not samples");
        assert_eq!(a.duration_ms, b.duration_ms);
        assert_eq!(a.peaks, b.peaks);
        assert_eq!(a.peaks.len(), 50);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn an_empty_wav_has_no_peaks() {
        let dir = std::env::temp_dir().join(format!("nexq-wave-empty-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let wav = dir.join("e.wav");
        write_wav(&wav, 2, &[]);
        let data = extract_peaks(&wav).unwrap();
        assert_eq!((data.duration_ms, data.peaks.len()), (0, 0));
        let _ = std::fs::remove_dir_all(&dir);
    }
}
