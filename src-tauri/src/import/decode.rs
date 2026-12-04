//! Reads the audio of any file the user adds as a meeting: 16 kHz mono 16-bit,
//! the form every speech-to-text provider here takes.
//!
//! Symphonia opens the container and decodes WAV, MP3, AAC/M4A, ALAC, FLAC and
//! Ogg Vorbis; a video file (MP4, MKV, WebM) gives its first audio track. Opus
//! (Ogg, WebM, MKV) is decoded with the libopus NexQ already links, straight to
//! 16 kHz. Whatever comes out is mixed down to mono and resampled with
//! `audio::resampler`, chunk by chunk, so an hour of 48 kHz stereo never sits in
//! memory at its own size.

use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::Path;

use libopus_sys::{opus_multistream_decode, opus_multistream_decoder_create, opus_multistream_decoder_destroy, OpusMSDecoder, OPUS_OK};
use serde::Serialize;
use symphonia::core::audio::SampleBuffer;
use symphonia::core::codecs::{CodecParameters, DecoderOptions, CODEC_TYPE_NULL, CODEC_TYPE_OPUS};
use symphonia::core::errors::Error as SymError;
use symphonia::core::formats::{FormatOptions, FormatReader};
use symphonia::core::io::MediaSourceStream;
use symphonia::core::meta::{MetadataOptions, MetadataRevision, StandardTagKey};
use symphonia::core::probe::Hint;

use crate::audio::recording_format::{OpusHead, SAMPLE_RATE};
use crate::audio::resampler::StreamResampler;
use crate::user_error::UserError;

/// What NexQ reads, for the message when it can not read a file (a list: the sentence around it is the catalog's).
pub const SUPPORTED_FORMATS: &str = "WAV, MP3, AAC/M4A, ALAC, FLAC, Ogg Vorbis, Opus, MP4, MKV, WebM";

/// Extensions the file picker and the drop target accept as media (audio or video).
pub const MEDIA_EXTENSIONS: &[&str] = &[
    "wav", "wave", "mp3", "m4a", "m4b", "aac", "alac", "flac", "ogg", "oga", "opus", "weba", "webm", "mkv", "mka", "mp4", "m4v", "mov", "caf",
    "wma", "amr", "3gp",
];

/// Longest file taken in. Its 16 kHz samples are held in memory (115 MB an hour).
pub const MAX_DURATION_SECS: u64 = 6 * 3600;

/// 120 ms at 16 kHz: the longest Opus frame.
const MAX_OPUS_FRAME: usize = 1920;

/// Why a file could not be read.
#[derive(Debug, Clone, PartialEq)]
pub enum DecodeError {
    /// The user cancelled.
    Cancelled,
    /// A reason to show (a coded message the window translates).
    Failed(UserError),
}

impl From<DecodeError> for UserError {
    fn from(e: DecodeError) -> Self {
        match e {
            DecodeError::Cancelled => UserError::raw("Cancelled"),
            DecodeError::Failed(m) => m,
        }
    }
}

/// What the dialog shows about a file before it is added.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct MediaInfo {
    pub path: String,
    pub file_name: String,
    pub size_bytes: u64,
    /// Not always known up front (some streams do not say).
    pub duration_ms: Option<u64>,
    /// "MP3", "M4A", "WAV"...
    pub format: String,
    /// "MP3", "AAC", "Opus", "FLAC"...
    pub codec: String,
    pub sample_rate: Option<u32>,
    pub channels: Option<u32>,
    pub has_video: bool,
    /// When it was recorded (RFC 3339, UTC): the file's own date, else its modified time.
    pub recorded_at: String,
    /// Where `recorded_at` came from: "metadata" or "file".
    pub recorded_at_source: String,
}

/// A decoded file: 16 kHz mono.
#[derive(Debug, Clone)]
pub struct DecodedAudio {
    pub samples: Vec<i16>,
    pub duration_ms: u64,
}

/// How far the decoding is. `None` when the file does not say how long it is.
pub type OnProgress<'a> = &'a mut dyn FnMut(Option<f64>) -> bool;

fn unsupported_codec(name: &str) -> DecodeError {
    // `describe_codec` says "an unknown" or "an unrecognized" for a codec it has no name for.
    if name.starts_with("an ") {
        DecodeError::Failed(UserError::new("import.codecUnknown").with("formats", SUPPORTED_FORMATS))
    } else {
        DecodeError::Failed(UserError::new("import.codecUnsupported").with("codec", name).with("formats", SUPPORTED_FORMATS))
    }
}

fn codec_name(codec: symphonia::core::codecs::CodecType) -> String {
    if codec == CODEC_TYPE_OPUS {
        return "Opus".to_string();
    }
    match symphonia::default::get_codecs().get_codec(codec) {
        Some(d) => d.short_name.to_string(),
        None => "an unknown".to_string(),
    }
}

/// Pretty name of the codec a track carries, also for the ones we cannot decode.
fn describe_codec(params: &CodecParameters) -> String {
    if params.codec == CODEC_TYPE_NULL {
        "an unrecognized".to_string()
    } else {
        match codec_name(params.codec).as_str() {
            "mp3" => "MP3".to_string(),
            "aac" => "AAC".to_string(),
            "alac" => "ALAC".to_string(),
            "flac" => "FLAC".to_string(),
            "vorbis" => "Vorbis".to_string(),
            "wav" | "pcm_s16le" | "pcm_s24le" | "pcm_f32le" | "pcm_u8" => "WAV (PCM)".to_string(),
            other if other.starts_with("pcm") => "PCM".to_string(),
            other => other.to_string(),
        }
    }
}

fn format_name(path: &Path) -> String {
    path.extension()
        .map(|e| e.to_string_lossy().to_uppercase())
        .filter(|e| !e.is_empty())
        .unwrap_or_else(|| "Audio".to_string())
}

struct Opened {
    format: Box<dyn FormatReader>,
    /// Tags from before the stream (ID3) and from the container.
    tags_date: Option<chrono::DateTime<chrono::Utc>>,
}

fn open(path: &Path) -> Result<Opened, DecodeError> {
    let file = File::open(path).map_err(|e| DecodeError::Failed(UserError::because("import.cannotReadFile", e)))?;
    let stream = MediaSourceStream::new(Box::new(file), Default::default());
    let mut hint = Hint::new();
    if let Some(ext) = path.extension().and_then(|e| e.to_str()) {
        hint.with_extension(ext);
    }
    let mut probed = symphonia::default::get_probe()
        .format(&hint, stream, &FormatOptions { enable_gapless: true, ..FormatOptions::default() }, &MetadataOptions::default())
        .map_err(|e| match e {
            SymError::Unsupported(_) => DecodeError::Failed(UserError::new("import.notRecognized").with("formats", SUPPORTED_FORMATS)),
            other => DecodeError::Failed(UserError::because("import.cannotReadFile", other)),
        })?;
    let mut tags_date = None;
    if let Some(meta) = probed.metadata.get() {
        if let Some(rev) = meta.current() {
            tags_date = date_of_tags(rev);
        }
    }
    if tags_date.is_none() {
        if let Some(rev) = probed.format.metadata().current() {
            tags_date = date_of_tags(rev);
        }
    }
    Ok(Opened { format: probed.format, tags_date })
}

/// The recording date a file's tags give, when they give a whole day (a bare year says too little).
fn date_of_tags(rev: &MetadataRevision) -> Option<chrono::DateTime<chrono::Utc>> {
    rev.tags()
        .iter()
        .filter(|t| matches!(t.std_key, Some(StandardTagKey::Date | StandardTagKey::OriginalDate | StandardTagKey::ReleaseDate)) || t.key.eq_ignore_ascii_case("creation_time"))
        .find_map(|t| parse_tag_date(&t.value.to_string()))
}

/// "2024-03-05", "2024-03-05T09:30:00Z", "2024-03-05 09:30:00" or "20240305" as a moment.
pub fn parse_tag_date(text: &str) -> Option<chrono::DateTime<chrono::Utc>> {
    use chrono::{Local, NaiveDate, NaiveDateTime, TimeZone, Utc};
    let text = text.trim();
    if let Ok(t) = chrono::DateTime::parse_from_rfc3339(text) {
        return plausible(t.with_timezone(&Utc));
    }
    for fmt in ["%Y-%m-%d %H:%M:%S", "%Y-%m-%dT%H:%M:%S", "%Y-%m-%dT%H:%M"] {
        if let Ok(naive) = NaiveDateTime::parse_from_str(text, fmt) {
            return Local.from_local_datetime(&naive).single().and_then(|t| plausible(t.with_timezone(&Utc)));
        }
    }
    for fmt in ["%Y-%m-%d", "%Y%m%d", "%Y/%m/%d"] {
        if let Ok(day) = NaiveDate::parse_from_str(text, fmt) {
            // A date without a time: midday, so any time zone keeps the day.
            let noon = day.and_hms_opt(12, 0, 0)?;
            return Local.from_local_datetime(&noon).single().and_then(|t| plausible(t.with_timezone(&Utc)));
        }
    }
    None
}

/// A date from a tag counts when it is after 1990 and not in the future.
fn plausible(t: chrono::DateTime<chrono::Utc>) -> Option<chrono::DateTime<chrono::Utc>> {
    (t.timestamp() > 631_152_000 && t <= chrono::Utc::now() + chrono::Duration::days(1)).then_some(t)
}

/// The creation time in an MP4/M4A/MOV `moov/mvhd` box (phones write it), when there is one.
pub fn mp4_creation_time(path: &Path) -> Option<chrono::DateTime<chrono::Utc>> {
    let mut file = File::open(path).ok()?;
    let len = file.metadata().ok()?.len();
    let mut pos = 0u64;
    let mut header = [0u8; 16];
    // Top-level boxes until `moov`, then its children until `mvhd`.
    let mut end = len;
    let mut inside_moov = false;
    for _ in 0..4096 {
        if pos + 8 > end {
            return None;
        }
        file.seek(SeekFrom::Start(pos)).ok()?;
        file.read_exact(&mut header[..8]).ok()?;
        let mut size = u32::from_be_bytes([header[0], header[1], header[2], header[3]]) as u64;
        let kind = [header[4], header[5], header[6], header[7]];
        let mut body = pos + 8;
        if size == 1 {
            file.read_exact(&mut header[8..16]).ok()?;
            size = u64::from_be_bytes(header[8..16].try_into().ok()?);
            body += 8;
        } else if size == 0 {
            size = end - pos;
        }
        if size < 8 {
            return None;
        }
        match (&kind, inside_moov) {
            (b"moov", false) => {
                inside_moov = true;
                end = (pos + size).min(len);
                pos = body;
                continue;
            }
            (b"mvhd", true) => {
                let mut buf = [0u8; 12];
                file.seek(SeekFrom::Start(body)).ok()?;
                file.read_exact(&mut buf).ok()?;
                // Version 0 keeps the creation time in 4 bytes after the version and flags, version 1 in 8.
                let secs = if buf[0] == 1 {
                    u64::from_be_bytes(buf[4..12].try_into().ok()?)
                } else {
                    u32::from_be_bytes([buf[4], buf[5], buf[6], buf[7]]) as u64
                };
                // Seconds since 1904-01-01; zero means "not set".
                let unix = secs.checked_sub(2_082_844_800)? as i64;
                return chrono::DateTime::from_timestamp(unix, 0).and_then(plausible);
            }
            _ => {}
        }
        pos += size;
    }
    None
}

/// When the file was recorded: the container's own date, else the day in its tags, else when it was last modified.
fn recorded_at(path: &Path, tags_date: Option<chrono::DateTime<chrono::Utc>>) -> (chrono::DateTime<chrono::Utc>, &'static str) {
    if let Some(t) = mp4_creation_time(path).or(tags_date) {
        return (t, "metadata");
    }
    let modified = std::fs::metadata(path)
        .and_then(|m| m.modified())
        .ok()
        .map(chrono::DateTime::<chrono::Utc>::from)
        .unwrap_or_else(chrono::Utc::now);
    (modified, "file")
}

/// The first track that carries audio the file declares (sample rate known), and whether there is video too.
fn pick_track(format: &dyn FormatReader) -> Result<(u32, CodecParameters, bool), DecodeError> {
    let tracks = format.tracks();
    let audio = tracks
        .iter()
        .find(|t| t.codec_params.sample_rate.is_some() || t.codec_params.channels.is_some())
        .ok_or_else(|| DecodeError::Failed(UserError::new("import.noAudioTrack")))?;
    let has_video = tracks.len() > 1;
    Ok((audio.id, audio.codec_params.clone(), has_video))
}

/// Reads what the dialog shows about a file, without decoding it.
pub fn probe(path: &Path) -> Result<MediaInfo, DecodeError> {
    let meta = std::fs::metadata(path).map_err(|e| DecodeError::Failed(UserError::because("import.cannotReadFile", e)))?;
    if !meta.is_file() {
        return Err(DecodeError::Failed(UserError::new("import.notAFile")));
    }
    let opened = open(path)?;
    let (_, params, has_video) = pick_track(opened.format.as_ref())?;
    let supported = params.codec == CODEC_TYPE_OPUS || (params.codec != CODEC_TYPE_NULL && symphonia::default::get_codecs().get_codec(params.codec).is_some());
    if !supported {
        return Err(unsupported_codec(&describe_codec(&params)));
    }
    let duration_ms = match (params.n_frames, params.sample_rate) {
        (Some(frames), Some(rate)) if rate > 0 => Some(frames * 1000 / rate as u64),
        _ => None,
    };
    let (when, source) = recorded_at(path, opened.tags_date);
    Ok(MediaInfo {
        path: path.to_string_lossy().to_string(),
        file_name: path.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default(),
        size_bytes: meta.len(),
        duration_ms,
        format: format_name(path),
        codec: describe_codec(&params),
        sample_rate: params.sample_rate,
        channels: params.channels.map(|c| c.count() as u32),
        has_video,
        recorded_at: when.to_rfc3339(),
        recorded_at_source: source.to_string(),
    })
}

/// Opus through libopus, packet by packet, at 16 kHz.
struct OpusPackets {
    decoder: *mut OpusMSDecoder,
    channels: usize,
    skip: usize,
    initial_skip: usize,
    frame: Vec<i16>,
}

impl OpusPackets {
    fn new(extra_data: &[u8]) -> Result<Self, DecodeError> {
        let head = OpusHead::parse(extra_data).map_err(|e| DecodeError::Failed(UserError::because("import.opusUnreadable", e)))?;
        let mut error = 0i32;
        let decoder = unsafe {
            opus_multistream_decoder_create(SAMPLE_RATE as i32, head.channels as i32, head.streams as i32, head.coupled as i32, head.mapping.as_ptr(), &mut error)
        };
        if decoder.is_null() || error != OPUS_OK as i32 {
            return Err(DecodeError::Failed(UserError::because("import.opusDecoder", format!("error {error}"))));
        }
        Ok(Self {
            decoder,
            channels: head.channels as usize,
            // Pre-skip is counted at 48 kHz.
            skip: head.pre_skip as usize / 3 * head.channels as usize,
            initial_skip: head.pre_skip as usize / 3 * head.channels as usize,
            frame: vec![0i16; MAX_OPUS_FRAME * head.channels as usize],
        })
    }

    /// The encoder delay skipped at the start, in samples per channel.
    fn pre_skip_samples(&self) -> usize {
        self.initial_skip / self.channels.max(1)
    }

    /// One packet's interleaved samples (after the pre-skip at the start).
    fn decode(&mut self, packet: &[u8]) -> Result<Vec<i16>, DecodeError> {
        let got = unsafe { opus_multistream_decode(self.decoder, packet.as_ptr(), packet.len() as i32, self.frame.as_mut_ptr(), MAX_OPUS_FRAME as i32, 0) };
        if got < 0 {
            return Err(DecodeError::Failed(UserError::because("import.opusDecoder", format!("error {got}"))));
        }
        let mut out = self.frame[..got as usize * self.channels].to_vec();
        if self.skip > 0 {
            let cut = self.skip.min(out.len());
            out.drain(..cut);
            self.skip -= cut;
        }
        Ok(out)
    }
}

impl Drop for OpusPackets {
    fn drop(&mut self) {
        if !self.decoder.is_null() {
            unsafe { opus_multistream_decoder_destroy(self.decoder) };
        }
    }
}

/// Where decoded audio goes: mixed to mono at 16 kHz as it arrives.
struct Sink {
    resampler: StreamResampler,
    out: Vec<i16>,
    limit: usize,
}

impl Sink {
    /// `expected`: samples at 16 kHz the file should give (from the length it states; 0 when
    /// unknown). The buffer is reserved once, with a second to spare, so an hour of audio is
    /// not copied again and again as it grows.
    fn new(from_rate: u32, channels: u16, expected: usize) -> Self {
        let limit = MAX_DURATION_SECS as usize * SAMPLE_RATE as usize;
        Self { resampler: StreamResampler::new(from_rate, SAMPLE_RATE, channels), out: Vec::with_capacity(expected.saturating_add(SAMPLE_RATE as usize).min(limit)), limit }
    }

    fn push(&mut self, interleaved: &[i16]) -> Result<(), DecodeError> {
        let converted = self.resampler.process(interleaved);
        self.out.extend_from_slice(&converted);
        if self.out.len() > self.limit {
            return Err(DecodeError::Failed(UserError::new("import.tooLong").with("hours", MAX_DURATION_SECS / 3600)));
        }
        Ok(())
    }
}

/// Decodes the audio of `path` to 16 kHz mono. `on_progress` is called as it goes and
/// returns false to cancel.
pub fn decode_file(path: &Path, on_progress: OnProgress<'_>) -> Result<DecodedAudio, DecodeError> {
    let mut opened = open(path)?;
    let (track_id, params, _) = pick_track(opened.format.as_ref())?;
    let total_frames = params.n_frames;
    let source_rate = params.sample_rate.unwrap_or(SAMPLE_RATE);
    let is_opus = params.codec == CODEC_TYPE_OPUS;
    // 16 kHz samples the file says it holds: the buffer is reserved for them up front.
    let expected = total_frames.map_or(0, |n| (n as u128 * SAMPLE_RATE as u128 / source_rate.max(1) as u128).min(usize::MAX as u128) as usize);

    let mut symphonia_decoder = None;
    let mut opus = None;
    let mut sink;
    if is_opus {
        let extra = params.extra_data.as_deref().ok_or_else(|| DecodeError::Failed(UserError::new("import.opusNoHeader")))?;
        let packets = OpusPackets::new(extra)?;
        sink = Sink::new(SAMPLE_RATE, packets.channels as u16, expected);
        opus = Some(packets);
    } else {
        if params.codec == CODEC_TYPE_NULL {
            return Err(unsupported_codec(&describe_codec(&params)));
        }
        let decoder = symphonia::default::get_codecs()
            .make(&params, &DecoderOptions::default())
            .map_err(|_| unsupported_codec(&describe_codec(&params)))?;
        symphonia_decoder = Some(decoder);
        sink = Sink::new(source_rate, 1, expected); // replaced on the first packet, when the channel count is known
    }

    // Ogg Opus says how many samples it holds (48 kHz, counted from the start of the encoder's
    // delay), so the padding at the end is cut off and the file has the length it was made with.
    // Other containers keep what decodes: they are at most one frame (20 ms) longer.
    let is_ogg = path.extension().and_then(|e| e.to_str()).is_some_and(|e| matches!(e.to_ascii_lowercase().as_str(), "ogg" | "opus" | "oga"));
    let opus_limit = match (is_opus && is_ogg, opus.as_ref(), total_frames) {
        (true, Some(packets), Some(n)) => Some(((n as u128 * SAMPLE_RATE as u128 / source_rate.max(1) as u128) as usize).saturating_sub(packets.pre_skip_samples())),
        _ => None,
    };
    let mut channels_known = is_opus;
    let mut sample_buf: Option<SampleBuffer<i16>> = None;
    let mut last_report = -1i64;
    loop {
        let packet = match opened.format.next_packet() {
            Ok(p) => p,
            Err(SymError::IoError(e)) if e.kind() == std::io::ErrorKind::UnexpectedEof => break,
            Err(SymError::ResetRequired) => break,
            Err(e) => {
                // A file cut short ends where it ends: keep what was read.
                if sink.out.is_empty() {
                    return Err(DecodeError::Failed(UserError::because("import.cannotReadFile", e)));
                }
                log::warn!("import: the file ended with an error after {} samples: {e}", sink.out.len());
                break;
            }
        };
        if packet.track_id() != track_id {
            continue;
        }
        if let Some(opus) = opus.as_mut() {
            let samples = match opus.decode(packet.buf()) {
                Ok(s) => s,
                Err(_) => continue, // a damaged packet: skip it
            };
            sink.push(&samples)?;
        } else if let Some(decoder) = symphonia_decoder.as_mut() {
            match decoder.decode(&packet) {
                Ok(decoded) => {
                    if !channels_known {
                        sink = Sink::new(decoded.spec().rate, decoded.spec().channels.count() as u16, expected);
                        channels_known = true;
                    }
                    let buf = sample_buf.get_or_insert_with(|| SampleBuffer::<i16>::new(decoded.capacity() as u64, *decoded.spec()));
                    if (buf.capacity() as u64) < decoded.frames() as u64 * decoded.spec().channels.count() as u64 {
                        *buf = SampleBuffer::<i16>::new(decoded.capacity() as u64, *decoded.spec());
                    }
                    buf.copy_interleaved_ref(decoded);
                    sink.push(buf.samples())?;
                }
                Err(SymError::DecodeError(_)) | Err(SymError::IoError(_)) => continue, // a damaged packet
                Err(e) => return Err(DecodeError::Failed(UserError::because("import.decodeFailed", e))),
            }
        }

        let fraction = total_frames.filter(|&n| n > 0).map(|n| (packet.ts() as f64 / n as f64).clamp(0.0, 1.0));
        let step = fraction.map(|f| (f * 100.0) as i64).unwrap_or(-2);
        if step != last_report {
            last_report = step;
            if !on_progress(fraction) {
                return Err(DecodeError::Cancelled);
            }
        }
    }

    if let Some(limit) = opus_limit {
        sink.out.truncate(limit.max(1));
    }
    let duration_ms = sink.out.len() as u64 * 1000 / SAMPLE_RATE as u64;
    if sink.out.is_empty() {
        return Err(DecodeError::Failed(UserError::new("import.noSound")));
    }
    Ok(DecodedAudio { samples: sink.out, duration_ms })
}

/// A path's extension is one of [`MEDIA_EXTENSIONS`].
pub fn is_media_path(path: &str) -> bool {
    Path::new(path)
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| MEDIA_EXTENSIONS.contains(&e.to_ascii_lowercase().as_str()))
        .unwrap_or(false)
}

#[cfg(test)]
#[path = "decode_tests.rs"]
mod tests;
