//! What a saved recording looks like, shared by the encoder and the decoder.
//!
//! Two layouts exist:
//!
//! * `mixed`: one mono Opus stream (channel mapping family 0). Every meeting
//!   recorded before the split, plus recordings that only ever had one side
//!   (an in-person meeting, a call where nothing played).
//! * `split`: one Ogg Opus file with two uncoupled mono streams (channel
//!   mapping family 1, stream count 2, coupled count 0). Channel 0 is "You"
//!   (the mic after echo cancellation), channel 1 is "Them" (system audio).
//!
//! The container is plain Ogg Opus (RFC 7845), so any player that knows
//! family 1 plays it as a stereo file: "You" left, "Them" right.

/// Sample rate of the intermediate WAV and of everything decoded back.
pub const SAMPLE_RATE: u32 = 16_000;
/// Opus pre-skip, in 48 kHz units. Equals the encoder's lookahead at 16 kHz
/// in VOIP mode (104 samples at 16 kHz).
pub const PRE_SKIP_48K: u16 = 312;
/// Pre-skip in 16 kHz samples.
pub const PRE_SKIP_16K: usize = PRE_SKIP_48K as usize / 3;
/// Bitrate of one side in a split recording.
pub const SIDE_BITRATE_BPS: i32 = 24_000;
/// Bitrate of a mixed (mono) recording.
pub const MIXED_BITRATE_BPS: i32 = 32_000;

/// How the sides are stored in a recording.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RecordingLayout {
    Mixed,
    Split,
}

impl RecordingLayout {
    /// The value kept in `meetings.recording_layout`.
    pub fn as_str(self) -> &'static str {
        match self {
            RecordingLayout::Mixed => "mixed",
            RecordingLayout::Split => "split",
        }
    }

    /// Anything unknown is `mixed`: the safe reading of an old row.
    pub fn from_db(value: &str) -> Self {
        if value == "split" {
            RecordingLayout::Split
        } else {
            RecordingLayout::Mixed
        }
    }
}

/// The OpusHead fields the encoder writes and the decoder needs.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct OpusHead {
    pub channels: u8,
    pub pre_skip: u16,
    pub input_rate: u32,
    pub family: u8,
    pub streams: u8,
    pub coupled: u8,
    /// Output channel -> coded channel (RFC 7845 channel mapping table).
    pub mapping: Vec<u8>,
}

impl OpusHead {
    /// One mono stream, family 0.
    pub fn mixed() -> Self {
        Self {
            channels: 1,
            pre_skip: PRE_SKIP_48K,
            input_rate: SAMPLE_RATE,
            family: 0,
            streams: 1,
            coupled: 0,
            mapping: vec![0],
        }
    }

    /// Two uncoupled mono streams, family 1.
    pub fn split() -> Self {
        Self {
            channels: 2,
            pre_skip: PRE_SKIP_48K,
            input_rate: SAMPLE_RATE,
            family: 1,
            streams: 2,
            coupled: 0,
            mapping: vec![0, 1],
        }
    }

    /// The header packet (RFC 7845 section 5.1).
    pub fn to_bytes(&self) -> Vec<u8> {
        let mut buf = Vec::with_capacity(19 + 2 + self.mapping.len());
        buf.extend_from_slice(b"OpusHead");
        buf.push(1); // version
        buf.push(self.channels);
        buf.extend_from_slice(&self.pre_skip.to_le_bytes());
        buf.extend_from_slice(&self.input_rate.to_le_bytes());
        buf.extend_from_slice(&0i16.to_le_bytes()); // output gain
        buf.push(self.family);
        if self.family != 0 {
            buf.push(self.streams);
            buf.push(self.coupled);
            buf.extend_from_slice(&self.mapping);
        }
        buf
    }

    /// Reads a header packet. Family 0 means 1 or 2 channels, the second
    /// coupled with the first; family 1 (and 255) carry their own table.
    pub fn parse(data: &[u8]) -> Result<Self, String> {
        if data.len() < 19 || &data[..8] != b"OpusHead" {
            return Err("Not an Opus stream (no OpusHead)".to_string());
        }
        if data[8] & 0xF0 != 0 {
            return Err(format!("Unsupported OpusHead version {}", data[8]));
        }
        let channels = data[9];
        let pre_skip = u16::from_le_bytes([data[10], data[11]]);
        let input_rate = u32::from_le_bytes([data[12], data[13], data[14], data[15]]);
        let family = data[18];
        if channels == 0 {
            return Err("OpusHead has no channels".to_string());
        }
        if family == 0 {
            if channels > 2 {
                return Err(format!("Opus family 0 allows 1 or 2 channels, got {channels}"));
            }
            return Ok(Self {
                channels,
                pre_skip,
                input_rate,
                family,
                streams: 1,
                coupled: channels - 1,
                mapping: (0..channels).collect(),
            });
        }
        let table_end = 21 + channels as usize;
        if data.len() < table_end {
            return Err("OpusHead channel mapping table is cut short".to_string());
        }
        let streams = data[19];
        let coupled = data[20];
        let mapping = data[21..table_end].to_vec();
        if streams == 0 || coupled > streams {
            return Err(format!("OpusHead has {streams} streams, {coupled} coupled"));
        }
        Ok(Self { channels, pre_skip, input_rate, family, streams, coupled, mapping })
    }
}

/// The comment header packet (RFC 7845 section 5.2): vendor string only.
pub fn opus_tags(vendor: &str) -> Vec<u8> {
    let vendor = vendor.as_bytes();
    let mut buf = Vec::with_capacity(8 + 4 + vendor.len() + 4);
    buf.extend_from_slice(b"OpusTags");
    buf.extend_from_slice(&(vendor.len() as u32).to_le_bytes());
    buf.extend_from_slice(vendor);
    buf.extend_from_slice(&0u32.to_le_bytes());
    buf
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mixed_head_is_the_classic_nineteen_bytes() {
        let bytes = OpusHead::mixed().to_bytes();
        assert_eq!(bytes.len(), 19);
        assert_eq!(OpusHead::parse(&bytes).unwrap(), OpusHead::mixed());
    }

    #[test]
    fn split_head_declares_two_uncoupled_streams() {
        let bytes = OpusHead::split().to_bytes();
        assert_eq!(bytes.len(), 23);
        assert_eq!(bytes[9], 2, "two channels");
        assert_eq!(bytes[18], 1, "mapping family 1");
        assert_eq!(&bytes[19..], &[2, 0, 0, 1], "2 streams, 0 coupled, mapping 0,1");
        assert_eq!(OpusHead::parse(&bytes).unwrap(), OpusHead::split());
    }

    #[test]
    fn family_zero_stereo_is_one_coupled_stream() {
        let mut bytes = OpusHead::mixed().to_bytes();
        bytes[9] = 2;
        let head = OpusHead::parse(&bytes).unwrap();
        assert_eq!((head.streams, head.coupled, head.mapping), (1, 1, vec![0, 1]));
    }

    #[test]
    fn broken_heads_are_refused() {
        assert!(OpusHead::parse(b"OpusTags....................").is_err());
        let mut cut = OpusHead::split().to_bytes();
        cut.truncate(21);
        assert!(OpusHead::parse(&cut).is_err());
    }

    #[test]
    fn unknown_layouts_read_as_mixed() {
        assert_eq!(RecordingLayout::from_db("split"), RecordingLayout::Split);
        assert_eq!(RecordingLayout::from_db("mixed"), RecordingLayout::Mixed);
        assert_eq!(RecordingLayout::from_db(""), RecordingLayout::Mixed);
    }
}
