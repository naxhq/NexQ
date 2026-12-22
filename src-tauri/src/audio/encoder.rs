// Opus encoding: the post-meeting recording file.
//
// Encodes the intermediate 16 kHz 16-bit WAV to Ogg Opus, playable by
// WebView2 (Chromium) through a plain <audio> element.
//
// * 2-channel WAV (channel 0 "You", channel 1 "Them") with sound on both ->
//   `split`: ONE file, two uncoupled mono Opus streams (channel mapping
//   family 1, 2 streams, 0 coupled), 24 kbps each, built with the libopus
//   multistream encoder.
// * 1-channel WAV (recordings from before the split) or a 2-channel WAV whose
//   channel 1 is digital silence from start to end (in-person meetings, which
//   write the room to channel 0 only, and calls where nothing ever played) ->
//   `mixed`: one mono stream, family 0, 32 kbps. Nothing is lost: the silent
//   side carries no information, and "split" would only promise a Them side
//   that does not exist.

use hound::{WavReader, WavSpec};
use ogg::writing::{PacketWriteEndInfo, PacketWriter};
use std::fs::File;
use std::io::{BufReader, BufWriter, Write};
use std::path::Path;

use libopus_sys::{
    opus_multistream_encode, opus_multistream_encoder_create, opus_multistream_encoder_ctl,
    opus_multistream_encoder_destroy, OpusMSEncoder, OPUS_APPLICATION_VOIP, OPUS_OK,
    OPUS_SET_BITRATE_REQUEST,
};

use super::recording_format::{
    opus_tags, OpusHead, RecordingLayout, MIXED_BITRATE_BPS, PRE_SKIP_16K, PRE_SKIP_48K,
    SAMPLE_RATE, SIDE_BITRATE_BPS,
};

/// 60 ms frame at 16 kHz.
const FRAME_SAMPLES: usize = 960;
/// One 16 kHz sample is three samples of Ogg Opus granule position (48 kHz).
const GRANULE_PER_SAMPLE: u64 = 3;
/// Generous upper bound for one multistream packet.
const MAX_PACKET_BYTES: usize = 8000;

/// What `encode_wav_to_opus` made.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct EncodedRecording {
    pub size: u64,
    pub layout: RecordingLayout,
}

struct EncoderGuard(*mut OpusMSEncoder);

impl Drop for EncoderGuard {
    fn drop(&mut self) {
        if !self.0.is_null() {
            unsafe { opus_multistream_encoder_destroy(self.0) };
        }
    }
}

/// Whether channel 1 of a 2-channel WAV has any sound in it.
fn second_channel_has_signal(wav_path: &Path) -> Result<bool, String> {
    let mut reader = WavReader::open(wav_path).map_err(|e| format!("Failed to open WAV: {}", e))?;
    for (i, sample) in reader.samples::<i16>().enumerate() {
        let sample = sample.map_err(|e| format!("Failed to read WAV samples: {}", e))?;
        if i % 2 == 1 && sample != 0 {
            return Ok(true);
        }
    }
    Ok(false)
}

fn check_spec(spec: WavSpec) -> Result<(), String> {
    if spec.channels != 1 && spec.channels != 2 {
        return Err(format!("Expected a 1 or 2 channel WAV, got {} channels", spec.channels));
    }
    if spec.sample_rate != SAMPLE_RATE {
        return Err(format!("Expected {} Hz WAV, got {} Hz", SAMPLE_RATE, spec.sample_rate));
    }
    Ok(())
}

/// Encode the recording WAV (16 kHz, 1 or 2 channels) to an Ogg Opus file.
///
/// Streams the WAV, so an hour-long recording never sits in memory. The final
/// granule position is exact (RFC 7845), so decoders trim the encoder's
/// lookahead and padding and the file keeps the WAV's length to the sample.
pub fn encode_wav_to_opus(wav_path: &Path, opus_path: &Path) -> Result<EncodedRecording, String> {
    let reader = WavReader::open(wav_path).map_err(|e| format!("Failed to open WAV: {}", e))?;
    let spec = reader.spec();
    check_spec(spec)?;
    let wav_channels = spec.channels as usize;

    let layout = if wav_channels == 2 && second_channel_has_signal(wav_path)? {
        RecordingLayout::Split
    } else {
        RecordingLayout::Mixed
    };
    let out_file = File::create(opus_path).map_err(|e| format!("Failed to create output file: {}", e))?;
    let total_per_channel = write_opus(reader.into_samples::<i16>().map(|s| s.map_err(|e| format!("Failed to read WAV samples: {}", e))), wav_channels, layout, BufWriter::new(out_file))?;

    let size = std::fs::metadata(opus_path)
        .map_err(|e| format!("Failed to stat output file: {}", e))?
        .len();
    log::info!(
        "Encoded {:.1}s ({} layout) -> {} bytes OGG/Opus: {}",
        total_per_channel as f64 / SAMPLE_RATE as f64,
        layout.as_str(),
        size,
        opus_path.display()
    );
    Ok(EncodedRecording { size, layout })
}

/// Encodes interleaved 16 kHz samples (`wav_channels`: 1 or 2) as Ogg Opus into `out`, in the
/// given layout. Returns the samples per channel it took in.
fn write_opus<W: Write>(mut samples: impl Iterator<Item = Result<i16, String>>, wav_channels: usize, layout: RecordingLayout, out: W) -> Result<u64, String> {
    let (head, coded_channels, bitrate) = match layout {
        RecordingLayout::Split => (OpusHead::split(), 2usize, 2 * SIDE_BITRATE_BPS),
        RecordingLayout::Mixed => (OpusHead::mixed(), 1usize, MIXED_BITRATE_BPS),
    };

    // ── Encoder ──────────────────────────────────────────────────────────────
    let mut error: i32 = 0;
    let mapping: Vec<u8> = head.mapping.clone();
    let encoder = unsafe {
        opus_multistream_encoder_create(
            SAMPLE_RATE as i32,
            coded_channels as i32,
            head.streams as i32,
            head.coupled as i32,
            mapping.as_ptr(),
            OPUS_APPLICATION_VOIP as i32,
            &mut error,
        )
    };
    if encoder.is_null() || error != OPUS_OK as i32 {
        return Err(format!("Failed to create Opus encoder (error {})", error));
    }
    let _guard = EncoderGuard(encoder);
    // The total is shared evenly by the uncoupled streams.
    let rc = unsafe { opus_multistream_encoder_ctl(encoder, OPUS_SET_BITRATE_REQUEST as i32, bitrate) };
    if rc != OPUS_OK as i32 {
        return Err(format!("Failed to set Opus bitrate (error {})", rc));
    }

    // ── Output headers ───────────────────────────────────────────────────────
    let mut pkt_writer = PacketWriter::new(out);
    let serial: u32 = 0x4e455851; // "NEXQ"
    pkt_writer
        .write_packet(head.to_bytes(), serial, PacketWriteEndInfo::EndPage, 0)
        .map_err(|e| format!("Failed to write OpusHead: {}", e))?;
    pkt_writer
        .write_packet(opus_tags("NexQ Encoder"), serial, PacketWriteEndInfo::EndPage, 0)
        .map_err(|e| format!("Failed to write OpusTags: {}", e))?;

    // ── Encode ───────────────────────────────────────────────────────────────
    let mut frame = vec![0i16; FRAME_SAMPLES * coded_channels];
    let mut packet = vec![0u8; MAX_PACKET_BYTES];
    let mut total_per_channel: u64 = 0; // input samples per channel
    let mut encoded_per_channel: u64 = 0; // samples handed to the encoder
    let mut pending: Option<(Vec<u8>, u64)> = None;

    loop {
        // Fill one frame: whole sample frames only, zero padded at the end.
        frame.iter_mut().for_each(|s| *s = 0);
        let mut filled = 0usize; // sample frames read
        'fill: while filled < FRAME_SAMPLES {
            let mut first = 0i16;
            for c in 0..wav_channels {
                match samples.next() {
                    Some(Ok(s)) if c == 0 => first = s,
                    Some(Ok(s)) => {
                        if coded_channels == 2 {
                            frame[filled * 2 + 1] = s;
                        }
                    }
                    Some(Err(e)) => return Err(e),
                    None => break 'fill, // end, or a torn last frame: dropped
                }
            }
            frame[filled * coded_channels] = first;
            filled += 1;
        }
        total_per_channel += filled as u64;

        let len = unsafe {
            opus_multistream_encode(
                encoder,
                frame.as_ptr(),
                FRAME_SAMPLES as i32,
                packet.as_mut_ptr(),
                MAX_PACKET_BYTES as i32,
            )
        };
        if len < 0 {
            return Err(format!("Opus encode error at sample {}: {}", encoded_per_channel, len));
        }
        encoded_per_channel += FRAME_SAMPLES as u64;
        let granule = encoded_per_channel * GRANULE_PER_SAMPLE;

        if let Some((data, gp)) = pending.replace((packet[..len as usize].to_vec(), granule)) {
            pkt_writer
                .write_packet(data, serial, PacketWriteEndInfo::NormalPacket, gp)
                .map_err(|e| format!("Failed to write OGG packet: {}", e))?;
        }
        // Past the end of the input, keep going until the encoder's lookahead
        // has been flushed out too.
        if filled < FRAME_SAMPLES && encoded_per_channel >= total_per_channel + PRE_SKIP_16K as u64 {
            break;
        }
    }

    // The last packet ends the stream; its granule position is the exact
    // length (pre-skip + samples), so the decoder drops the padding.
    let (data, gp) = pending.expect("at least one frame is always encoded");
    let exact = PRE_SKIP_48K as u64 + total_per_channel * GRANULE_PER_SAMPLE;
    pkt_writer
        .write_packet(data, serial, PacketWriteEndInfo::EndStream, exact.min(gp))
        .map_err(|e| format!("Failed to write OGG packet: {}", e))?;
    pkt_writer
        .into_inner()
        .flush()
        .map_err(|e| format!("Failed to flush output: {}", e))?;
    Ok(total_per_channel)
}

/// Encodes mono 16 kHz samples as an Ogg Opus file in memory (32 kbps speech, about a tenth of the
/// WAV's size). For uploads: a file of any length goes up as a few MB.
pub fn encode_mono_samples_to_opus(samples: &[i16]) -> Result<Vec<u8>, String> {
    encode_mono_stream_to_opus(samples.iter().map(|s| Ok(*s)))
}

/// The same for samples that are still coming: each is encoded as `samples` gives it.
pub fn encode_mono_stream_to_opus(samples: impl Iterator<Item = Result<i16, String>>) -> Result<Vec<u8>, String> {
    let mut out = Vec::new();
    write_opus(samples, 1, RecordingLayout::Mixed, &mut out)?;
    Ok(out)
}

/// Channel count of a recording WAV (1 for the old mono files).
pub fn wav_channels(wav_path: &Path) -> Result<u16, String> {
    let reader = BufReader::new(File::open(wav_path).map_err(|e| format!("Failed to open WAV: {}", e))?);
    WavReader::new(reader)
        .map(|r| r.spec().channels)
        .map_err(|e| format!("Failed to read WAV header: {}", e))
}
