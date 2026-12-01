//! Reads a saved recording back to PCM, one buffer per side.
//!
//! For features that work on a side at a time (re-transcribing "You" and
//! "Them" separately, telling speakers apart on one track). Handles every
//! recording NexQ has written:
//!
//! * Ogg Opus `split` (2 channels): "You" on channel 0, "Them" on channel 1.
//! * Ogg Opus `mixed` (1 channel), including every file from before the split.
//! * The intermediate WAV (1 or 2 channels), kept when Opus encoding failed.
//!
//! Output is 16 kHz mono 16-bit per channel: libopus decodes straight to
//! 16 kHz, so nothing needs resampling. Pre-skip and end padding are trimmed
//! with the granule positions, so a decoded side has the length of the meeting.

use std::fs::File;
use std::io::BufReader;
use std::path::Path;

use libopus_sys::{
    opus_multistream_decode, opus_multistream_decoder_create, opus_multistream_decoder_destroy,
    OpusMSDecoder, OPUS_OK,
};
use ogg::reading::PacketReader;

use super::recording_format::{OpusHead, RecordingLayout, SAMPLE_RATE};

/// 120 ms at 16 kHz: the longest Opus frame.
const MAX_FRAME_SAMPLES: usize = 1920;

/// A recording as PCM.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RecordingPcm {
    /// Always 16 000.
    pub sample_rate: u32,
    /// `split` when there are two channels, else `mixed`.
    pub layout: RecordingLayout,
    /// One buffer per channel, all the same length. `split`: 0 is "You",
    /// 1 is "Them".
    pub channels: Vec<Vec<i16>>,
}

impl RecordingPcm {
    /// "You" (mic) of a split recording.
    pub fn you(&self) -> Option<&[i16]> {
        (self.layout == RecordingLayout::Split).then(|| self.channels[0].as_slice())
    }

    /// "Them" (system audio) of a split recording.
    pub fn them(&self) -> Option<&[i16]> {
        (self.layout == RecordingLayout::Split).then(|| self.channels[1].as_slice())
    }

    /// Everything as one track: the file itself when `mixed`, else both sides
    /// added (the same sum the original single track held).
    pub fn mixed(&self) -> Vec<i16> {
        match self.channels.as_slice() {
            [only] => only.clone(),
            [you, them, ..] => you
                .iter()
                .zip(them)
                .map(|(&a, &b)| (a as i32 + b as i32).clamp(-32768, 32767) as i16)
                .collect(),
            [] => Vec::new(),
        }
    }

    /// Length in samples per channel.
    pub fn len(&self) -> usize {
        self.channels.first().map_or(0, Vec::len)
    }

    pub fn is_empty(&self) -> bool {
        self.len() == 0
    }
}

struct DecoderGuard(*mut OpusMSDecoder);

impl Drop for DecoderGuard {
    fn drop(&mut self) {
        if !self.0.is_null() {
            unsafe { opus_multistream_decoder_destroy(self.0) };
        }
    }
}

/// Decodes a recording file (`.ogg` or `.wav`) to per-channel PCM.
pub fn decode_recording(path: &Path) -> Result<RecordingPcm, String> {
    let is_wav = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.eq_ignore_ascii_case("wav"))
        .unwrap_or(false);
    if is_wav {
        decode_wav(path)
    } else {
        decode_opus(path)
    }
}

fn layout_of(channels: usize) -> RecordingLayout {
    if channels == 2 {
        RecordingLayout::Split
    } else {
        RecordingLayout::Mixed
    }
}

fn decode_wav(path: &Path) -> Result<RecordingPcm, String> {
    let mut reader = hound::WavReader::open(path).map_err(|e| format!("Failed to open WAV: {}", e))?;
    let spec = reader.spec();
    if spec.sample_rate != SAMPLE_RATE || !(1..=2).contains(&spec.channels) {
        return Err(format!(
            "Unsupported WAV ({} Hz, {} channels)",
            spec.sample_rate, spec.channels
        ));
    }
    let n = spec.channels as usize;
    let mut channels = vec![Vec::new(); n];
    for (i, sample) in reader.samples::<i16>().enumerate() {
        channels[i % n].push(sample.map_err(|e| format!("Failed to read WAV samples: {}", e))?);
    }
    // A torn last frame leaves the channels one sample apart: cut to the shortest.
    let len = channels.iter().map(Vec::len).min().unwrap_or(0);
    channels.iter_mut().for_each(|c| c.truncate(len));
    Ok(RecordingPcm { sample_rate: SAMPLE_RATE, layout: layout_of(n), channels })
}

fn decode_opus(path: &Path) -> Result<RecordingPcm, String> {
    let file = File::open(path).map_err(|e| format!("Failed to open recording: {}", e))?;
    let mut packets = PacketReader::new(BufReader::new(file));
    let read_err = |e: ogg::OggReadError| format!("Failed to read Ogg: {}", e);

    let head_packet = packets
        .read_packet()
        .map_err(read_err)?
        .ok_or_else(|| "Empty recording file".to_string())?;
    let head = OpusHead::parse(&head_packet.data)?;
    // Second packet: OpusTags, nothing we need.
    packets
        .read_packet()
        .map_err(read_err)?
        .ok_or_else(|| "Recording has no audio".to_string())?;

    let channels = head.channels as usize;
    let mut error: i32 = 0;
    let decoder = unsafe {
        opus_multistream_decoder_create(
            SAMPLE_RATE as i32,
            channels as i32,
            head.streams as i32,
            head.coupled as i32,
            head.mapping.as_ptr(),
            &mut error,
        )
    };
    if decoder.is_null() || error != OPUS_OK as i32 {
        return Err(format!("Failed to create Opus decoder (error {})", error));
    }
    let _guard = DecoderGuard(decoder);

    let mut out: Vec<Vec<i16>> = vec![Vec::new(); channels];
    let mut frame = vec![0i16; MAX_FRAME_SAMPLES * channels];
    let mut final_granule: Option<u64> = None;
    while let Some(packet) = packets.read_packet().map_err(read_err)? {
        let got = unsafe {
            opus_multistream_decode(
                decoder,
                packet.data.as_ptr(),
                packet.data.len() as i32,
                frame.as_mut_ptr(),
                MAX_FRAME_SAMPLES as i32,
                0,
            )
        };
        if got < 0 {
            return Err(format!("Opus decode error: {}", got));
        }
        for i in 0..got as usize {
            for (c, side) in out.iter_mut().enumerate() {
                side.push(frame[i * channels + c]);
            }
        }
        if packet.last_in_stream() && packet.absgp_page() != u64::MAX {
            final_granule = Some(packet.absgp_page());
        }
    }

    // Drop the encoder's lookahead at the start and the padding at the end.
    // A file cut short by a crash has no final granule: keep what decoded.
    let skip = head.pre_skip as usize / 3;
    let keep = final_granule
        .map(|g| (g.saturating_sub(head.pre_skip as u64) / 3) as usize)
        .unwrap_or(usize::MAX);
    for side in &mut out {
        let from = skip.min(side.len());
        side.drain(..from);
        side.truncate(keep);
    }

    Ok(RecordingPcm { sample_rate: SAMPLE_RATE, layout: layout_of(channels), channels: out })
}

#[cfg(test)]
#[path = "recording_decode_tests.rs"]
mod tests;
