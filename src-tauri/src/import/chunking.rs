//! Cutting decoded audio into pieces for the providers that take pieces.
//!
//! * [`split_for_upload`]: pieces under a size limit for the Whisper-style APIs.
//!   Pieces touch end to end (no gap, no overlap), each cut is made at the
//!   quietest moment near the limit so no word is split, and a piece's text
//!   keeps continuous time by adding the piece's start to its own timestamps.
//! * [`speech_spans`]: the stretches with speech, for the local engines that
//!   are driven a stretch at a time, so a line can be dated by where it starts.

use crate::audio::recording_format::SAMPLE_RATE;
use crate::stt::vad::{Vad, WINDOW};

/// 16 kHz mono 16-bit: bytes per second of audio.
pub const BYTES_PER_SECOND: usize = SAMPLE_RATE as usize * 2;
/// A WAV file's header.
pub const WAV_HEADER: usize = 44;

/// A stretch of the audio, in samples.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Span {
    pub start: usize,
    pub end: usize,
}

impl Span {
    pub fn len(&self) -> usize {
        self.end - self.start
    }

    pub fn is_empty(&self) -> bool {
        self.end <= self.start
    }

    pub fn start_ms(&self) -> u64 {
        samples_to_ms(self.start)
    }

    pub fn end_ms(&self) -> u64 {
        samples_to_ms(self.end)
    }
}

pub fn samples_to_ms(samples: usize) -> u64 {
    samples as u64 * 1000 / SAMPLE_RATE as u64
}

/// A 16 kHz mono 16-bit WAV file's bytes.
pub fn wav_bytes(samples: &[i16]) -> Vec<u8> {
    let data_len = (samples.len() * 2) as u32;
    let mut buf = Vec::with_capacity(WAV_HEADER + samples.len() * 2);
    buf.extend_from_slice(b"RIFF");
    buf.extend_from_slice(&(36 + data_len).to_le_bytes());
    buf.extend_from_slice(b"WAVEfmt ");
    buf.extend_from_slice(&16u32.to_le_bytes());
    buf.extend_from_slice(&1u16.to_le_bytes()); // PCM
    buf.extend_from_slice(&1u16.to_le_bytes()); // mono
    buf.extend_from_slice(&SAMPLE_RATE.to_le_bytes());
    buf.extend_from_slice(&(SAMPLE_RATE * 2).to_le_bytes());
    buf.extend_from_slice(&2u16.to_le_bytes());
    buf.extend_from_slice(&16u16.to_le_bytes());
    buf.extend_from_slice(b"data");
    buf.extend_from_slice(&data_len.to_le_bytes());
    for &s in samples {
        buf.extend_from_slice(&s.to_le_bytes());
    }
    buf
}

/// RMS of a slice, 0 for an empty one.
pub fn rms(samples: &[i16]) -> f64 {
    if samples.is_empty() {
        return 0.0;
    }
    (samples.iter().map(|&s| (s as f64).powi(2)).sum::<f64>() / samples.len() as f64).sqrt()
}

/// The start of the quietest 100 ms stretch in `from..to` (by RMS, in 10 ms steps).
pub(crate) fn quietest_point(samples: &[i16], from: usize, to: usize) -> usize {
    let window = SAMPLE_RATE as usize / 10;
    let step = SAMPLE_RATE as usize / 100;
    let mut best = (f64::MAX, to);
    let mut at = from;
    while at + window <= to {
        let level = rms(&samples[at..at + window]);
        if level < best.0 {
            best = (level, at + window / 2);
        }
        at += step;
    }
    best.1
}

/// Pieces of at most `max_bytes` as WAV files, touching end to end. Each cut is at the
/// quietest moment in the last tenth of what fits. A file that fits whole is one piece.
pub fn split_for_upload(samples: &[i16], max_bytes: usize) -> Vec<Span> {
    let max_samples = max_bytes.saturating_sub(WAV_HEADER) / 2;
    if max_samples == 0 || samples.is_empty() {
        return Vec::new();
    }
    let mut spans = Vec::new();
    let mut start = 0;
    while start < samples.len() {
        let hard_end = (start + max_samples).min(samples.len());
        if hard_end == samples.len() {
            spans.push(Span { start, end: hard_end });
            break;
        }
        let look_from = hard_end.saturating_sub(max_samples / 10).max(start + 1);
        let cut = quietest_point(samples, look_from, hard_end).clamp(start + 1, hard_end);
        spans.push(Span { start, end: cut });
        start = cut;
    }
    spans
}

/// Per-window speech decisions of the whole audio.
pub fn speech_windows(samples: &[i16], vad: &mut dyn Vad) -> Vec<bool> {
    let mut flags = Vec::with_capacity(samples.len() / WINDOW + 1);
    let mut window = [0f32; WINDOW];
    for chunk in samples.as_chunks::<WINDOW>().0 {
        for (w, &s) in window.iter_mut().zip(chunk) {
            *w = s as f32 / 32768.0;
        }
        flags.push(vad.push_window(&window));
    }
    flags
}

/// How long a pause may be inside one span, and the longest a span may be, in seconds.
pub const MERGE_GAP_SECS: f64 = 1.2;
pub const MAX_SPAN_SECS: f64 = 25.0;
/// Quiet kept on each side of speech, in seconds.
pub const PAD_SECS: f64 = 0.25;

/// The stretches of speech: a pause shorter than [`MERGE_GAP_SECS`] stays inside one
/// stretch, one longer than [`MAX_SPAN_SECS`] is cut at its quietest point, and each
/// is padded by [`PAD_SECS`] (never into the one before or after).
pub fn speech_spans(samples: &[i16], flags: &[bool]) -> Vec<Span> {
    let window = WINDOW;
    let gap = (MERGE_GAP_SECS * SAMPLE_RATE as f64) as usize / window;
    let pad = (PAD_SECS * SAMPLE_RATE as f64) as usize;
    let max_len = (MAX_SPAN_SECS * SAMPLE_RATE as f64) as usize;

    // Runs of speech windows, joined across short pauses.
    let mut runs: Vec<(usize, usize)> = Vec::new();
    let mut current: Option<(usize, usize)> = None; // first window, one past the last speech window
    for (i, &speech) in flags.iter().enumerate() {
        if speech {
            current = Some(match current {
                Some((first, _)) => (first, i + 1),
                None => (i, i + 1),
            });
        } else if let Some((first, last)) = current {
            if i - last >= gap {
                runs.push((first * window, last * window));
                current = None;
            }
        }
    }
    if let Some((first, last)) = current {
        runs.push((first * window, last * window));
    }

    let mut spans: Vec<Span> = Vec::new();
    for (start, end) in runs {
        let mut from = start;
        while end - from > max_len {
            let cut = quietest_point(samples, (from + max_len * 3 / 4).min(end), (from + max_len).min(end));
            spans.push(Span { start: from, end: cut });
            from = cut;
        }
        spans.push(Span { start: from, end });
    }

    // Pad, without crossing a neighbour.
    let count = spans.len();
    for k in 0..count {
        let floor = if k == 0 { 0 } else { spans[k - 1].end };
        let ceiling = if k + 1 == count { samples.len() } else { spans[k + 1].start };
        let left = spans[k].start.saturating_sub(pad).max(floor);
        let right = (spans[k].end + pad).min(ceiling);
        spans[k] = Span { start: left, end: right };
    }
    spans
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Speech where the sample is loud, as a stand-in for a detector.
    struct Loud;
    impl Vad for Loud {
        fn push_window(&mut self, window: &[f32]) -> bool {
            window.iter().map(|s| s.abs()).fold(0.0, f32::max) > 0.05
        }
        fn reset(&mut self) {}
        fn name(&self) -> &'static str {
            "loud"
        }
    }

    fn tone(secs: f64, amplitude: f64) -> Vec<i16> {
        (0..(SAMPLE_RATE as f64 * secs) as usize).map(|n| ((n as f64 * 0.3).sin() * amplitude) as i16).collect()
    }

    fn silence(secs: f64) -> Vec<i16> {
        vec![0; (SAMPLE_RATE as f64 * secs) as usize]
    }

    #[test]
    fn a_wav_has_the_right_header_and_length() {
        let bytes = wav_bytes(&[1, -2, 3]);
        assert_eq!(bytes.len(), WAV_HEADER + 6);
        assert_eq!(&bytes[..4], b"RIFF");
        assert_eq!(&bytes[8..12], b"WAVE");
        assert_eq!(u32::from_le_bytes(bytes[40..44].try_into().unwrap()), 6);
        let reader = hound::WavReader::new(std::io::Cursor::new(bytes)).unwrap();
        assert_eq!((reader.spec().sample_rate, reader.spec().channels), (16_000, 1));
        assert_eq!(reader.into_samples::<i16>().map(|s| s.unwrap()).collect::<Vec<_>>(), vec![1, -2, 3]);
    }

    #[test]
    fn audio_that_fits_is_one_piece() {
        let samples = tone(10.0, 3000.0);
        let spans = split_for_upload(&samples, 25 * 1024 * 1024);
        assert_eq!(spans, vec![Span { start: 0, end: samples.len() }]);
        assert!(split_for_upload(&[], 1000).is_empty());
    }

    #[test]
    fn pieces_stay_under_the_limit_touch_end_to_end_and_cover_everything() {
        // 95 s of audio, 20 s limits: five pieces.
        let samples = tone(95.0, 3000.0);
        let limit = WAV_HEADER + 20 * BYTES_PER_SECOND;
        let spans = split_for_upload(&samples, limit);
        assert_eq!(spans.len(), 5);
        assert_eq!(spans.first().unwrap().start, 0);
        assert_eq!(spans.last().unwrap().end, samples.len());
        for pair in spans.windows(2) {
            assert_eq!(pair[0].end, pair[1].start, "no gap and no overlap, so timestamps stay continuous");
        }
        for span in &spans {
            assert!(wav_bytes(&samples[span.start..span.end]).len() <= limit, "{span:?}");
            assert!(!span.is_empty());
        }
    }

    #[test]
    fn a_cut_lands_in_a_quiet_moment_not_in_a_word() {
        // Speech everywhere except half a second of quiet at 18.0-18.5 s; the limit is 20 s,
        // so the cut should fall in that gap rather than at 20.0 s.
        let mut samples = tone(18.0, 6000.0);
        samples.extend(silence(0.5));
        samples.extend(tone(21.5, 6000.0));
        let limit = WAV_HEADER + 20 * BYTES_PER_SECOND;
        let spans = split_for_upload(&samples, limit);
        let cut = spans[0].end as f64 / SAMPLE_RATE as f64;
        assert!((18.0..18.5).contains(&cut), "cut at {cut} s");
    }

    #[test]
    fn timestamps_across_pieces_are_continuous() {
        let samples = tone(50.0, 3000.0);
        let spans = split_for_upload(&samples, WAV_HEADER + 20 * BYTES_PER_SECOND);
        // A line 3 s into each piece lands 3 s after that piece's start in the whole.
        let at: Vec<u64> = spans.iter().map(|s| s.start_ms() + 3000).collect();
        for (i, span) in spans.iter().enumerate() {
            assert_eq!(at[i], samples_to_ms(span.start) + 3000);
            if i > 0 {
                assert_eq!(span.start_ms(), spans[i - 1].end_ms());
            }
        }
    }

    #[test]
    fn speech_spans_join_short_pauses_and_split_on_long_ones() {
        let mut samples = silence(1.0);
        samples.extend(tone(2.0, 8000.0));
        samples.extend(silence(0.6)); // short: stays one span
        samples.extend(tone(2.0, 8000.0));
        samples.extend(silence(3.0)); // long: a new span
        samples.extend(tone(1.5, 8000.0));
        samples.extend(silence(1.0));
        let flags = speech_windows(&samples, &mut Loud);
        let spans = speech_spans(&samples, &flags);
        assert_eq!(spans.len(), 2, "{spans:?}");
        let secs = |n: usize| n as f64 / SAMPLE_RATE as f64;
        assert!((secs(spans[0].start) - 0.75).abs() < 0.1, "padded start {}", secs(spans[0].start));
        assert!((secs(spans[0].end) - 5.85).abs() < 0.15, "padded end {}", secs(spans[0].end));
        assert!(spans[0].end <= spans[1].start);
        assert!((secs(spans[1].start) - 8.35).abs() < 0.15);
    }

    #[test]
    fn a_long_stretch_of_speech_is_cut_into_spans_of_at_most_25_seconds() {
        let samples = tone(70.0, 8000.0);
        let flags = speech_windows(&samples, &mut Loud);
        let spans = speech_spans(&samples, &flags);
        assert!(spans.len() >= 3, "{spans:?}");
        for span in &spans {
            assert!(span.len() as f64 / SAMPLE_RATE as f64 <= MAX_SPAN_SECS + 2.0 * PAD_SECS + 0.1, "{span:?}");
        }
        let covered: usize = spans.iter().map(Span::len).sum();
        assert!(covered >= samples.len() - SAMPLE_RATE as usize / 10, "the whole of it is covered");
    }

    #[test]
    fn no_speech_gives_no_spans() {
        let samples = silence(5.0);
        let flags = speech_windows(&samples, &mut Loud);
        assert!(speech_spans(&samples, &flags).is_empty());
    }
}
