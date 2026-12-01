//! Round-trip tests for the recording encoder and decoder.

use super::*;
use crate::audio::encoder::encode_wav_to_opus;
use std::path::PathBuf;

const RATE: f64 = SAMPLE_RATE as f64;

fn temp_dir(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("nexq-dec-{}-{}", name, std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    dir
}

fn tone(freq: f64, amp: f64, n: usize) -> Vec<i16> {
    (0..n)
        .map(|i| (amp * (2.0 * std::f64::consts::PI * freq * i as f64 / RATE).sin()) as i16)
        .collect()
}

/// Writes a recording WAV with `channels` interleaved.
fn write_wav(path: &Path, channels: &[&[i16]]) {
    let spec = hound::WavSpec {
        channels: channels.len() as u16,
        sample_rate: SAMPLE_RATE,
        bits_per_sample: 16,
        sample_format: hound::SampleFormat::Int,
    };
    let mut w = hound::WavWriter::create(path, spec).unwrap();
    for i in 0..channels[0].len() {
        for c in channels {
            w.write_sample(c[i]).unwrap();
        }
    }
    w.finalize().unwrap();
}

/// Level of `freq` in `samples` (Goertzel), as an amplitude.
fn level_at(samples: &[i16], freq: f64) -> f64 {
    let w = 2.0 * std::f64::consts::PI * freq / RATE;
    let coeff = 2.0 * w.cos();
    let (mut s1, mut s2) = (0.0f64, 0.0f64);
    for &x in samples {
        let s0 = x as f64 + coeff * s1 - s2;
        s2 = s1;
        s1 = s0;
    }
    let power = s1 * s1 + s2 * s2 - coeff * s1 * s2;
    (power.max(0.0).sqrt() * 2.0) / samples.len() as f64
}

fn rms(samples: &[i16]) -> f64 {
    (samples.iter().map(|&s| (s as f64).powi(2)).sum::<f64>() / samples.len().max(1) as f64).sqrt()
}

#[test]
fn split_round_trip_keeps_each_side_on_its_own_channel() {
    let dir = temp_dir("split");
    let n = 16_000 * 6 + 123; // not a whole number of frames
    let you = tone(440.0, 9000.0, n);
    let them = tone(1500.0, 9000.0, n);
    let wav = dir.join("m.wav");
    write_wav(&wav, &[&you, &them]);

    let ogg = dir.join("m.ogg");
    let made = encode_wav_to_opus(&wav, &ogg).unwrap();
    assert_eq!(made.layout, RecordingLayout::Split);
    assert_eq!(made.size, std::fs::metadata(&ogg).unwrap().len());

    // The header says what the player needs: family 1, two uncoupled streams.
    let bytes = std::fs::read(&ogg).unwrap();
    let at = bytes.windows(8).position(|w| w == b"OpusHead").unwrap();
    assert_eq!(&bytes[at + 8..at + 10], &[1, 2], "version 1, 2 channels");
    assert_eq!(&bytes[at + 18..at + 23], &[1, 2, 0, 0, 1], "family 1, 2 streams, 0 coupled, map 0,1");

    let pcm = decode_recording(&ogg).unwrap();
    assert_eq!(pcm.layout, RecordingLayout::Split);
    assert_eq!(pcm.sample_rate, 16_000);
    assert_eq!(pcm.channels.len(), 2);
    assert_eq!(pcm.len(), n, "exact length: lookahead and padding are trimmed");
    let (you_out, them_out) = (pcm.you().unwrap(), pcm.them().unwrap());

    // Skip the first 100 ms: the codec is settling.
    let a = 1600..n - 1600;
    let own_you = level_at(&you_out[a.clone()], 440.0);
    let leak_you = level_at(&you_out[a.clone()], 1500.0);
    let own_them = level_at(&them_out[a.clone()], 1500.0);
    let leak_them = level_at(&them_out[a], 440.0);
    assert!(own_you > 7000.0 && own_them > 7000.0, "tones survive: {own_you} {own_them}");
    assert!(leak_you < own_you / 50.0, "Them leaks into You: {leak_you} vs {own_you}");
    assert!(leak_them < own_them / 50.0, "You leaks into Them: {leak_them} vs {own_them}");
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn a_side_that_is_silent_for_a_while_stays_silent() {
    let dir = temp_dir("silent-part");
    let n = 16_000 * 4;
    let mut you = tone(440.0, 9000.0, n);
    you[16_000 * 2..].iter_mut().for_each(|s| *s = 0); // You stops after 2 s
    let them = tone(1500.0, 9000.0, n);
    let wav = dir.join("m.wav");
    write_wav(&wav, &[&you, &them]);
    let ogg = dir.join("m.ogg");
    encode_wav_to_opus(&wav, &ogg).unwrap();
    let pcm = decode_recording(&ogg).unwrap();
    assert!(rms(&pcm.you().unwrap()[16_000 * 2 + 3200..]) < 50.0, "You is quiet");
    assert!(rms(&pcm.them().unwrap()[16_000 * 2 + 3200..]) > 5000.0, "Them carries on");
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn an_old_mono_wav_becomes_a_mixed_recording() {
    let dir = temp_dir("mono");
    let n = 16_000 * 3;
    let mono = tone(700.0, 8000.0, n);
    let wav = dir.join("old.wav");
    write_wav(&wav, &[&mono]);
    let ogg = dir.join("old.ogg");
    let made = encode_wav_to_opus(&wav, &ogg).unwrap();
    assert_eq!(made.layout, RecordingLayout::Mixed);
    let bytes = std::fs::read(&ogg).unwrap();
    let at = bytes.windows(8).position(|w| w == b"OpusHead").unwrap();
    assert_eq!(bytes[at + 9], 1, "mono");
    assert_eq!(bytes[at + 18], 0, "family 0, as every earlier recording");

    let pcm = decode_recording(&ogg).unwrap();
    assert_eq!((pcm.layout, pcm.channels.len(), pcm.len()), (RecordingLayout::Mixed, 1, n));
    assert!(pcm.you().is_none() && pcm.them().is_none());
    assert!(level_at(&pcm.mixed()[1600..n - 1600], 700.0) > 6500.0);
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn a_two_channel_wav_with_a_dead_second_side_is_stored_as_mono() {
    // In-person meetings write the room to channel 0 only.
    let dir = temp_dir("room");
    let n = 16_000 * 3;
    let room = tone(900.0, 8000.0, n);
    let wav = dir.join("room.wav");
    write_wav(&wav, &[&room, &vec![0i16; n]]);
    let ogg = dir.join("room.ogg");
    let made = encode_wav_to_opus(&wav, &ogg).unwrap();
    assert_eq!(made.layout, RecordingLayout::Mixed);
    let pcm = decode_recording(&ogg).unwrap();
    assert_eq!((pcm.channels.len(), pcm.len()), (1, n));
    assert!(level_at(&pcm.channels[0][1600..n - 1600], 900.0) > 6500.0);
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn a_dead_first_side_still_keeps_the_sides_apart() {
    // The mic gave nothing but Them did: no collapsing, "Them" must stay on channel 1.
    let dir = temp_dir("them-only");
    let n = 16_000 * 3;
    let them = tone(1200.0, 8000.0, n);
    let wav = dir.join("t.wav");
    write_wav(&wav, &[&vec![0i16; n], &them]);
    let ogg = dir.join("t.ogg");
    assert_eq!(encode_wav_to_opus(&wav, &ogg).unwrap().layout, RecordingLayout::Split);
    let pcm = decode_recording(&ogg).unwrap();
    assert!(rms(pcm.you().unwrap()) < 50.0);
    assert!(level_at(&pcm.them().unwrap()[1600..n - 1600], 1200.0) > 6500.0);
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn an_empty_recording_encodes_and_decodes_to_nothing() {
    let dir = temp_dir("empty");
    let wav = dir.join("e.wav");
    write_wav(&wav, &[&[], &[]]);
    let ogg = dir.join("e.ogg");
    encode_wav_to_opus(&wav, &ogg).unwrap();
    assert!(decode_recording(&ogg).unwrap().is_empty());
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn wav_fallback_files_decode_in_both_shapes() {
    let dir = temp_dir("wav");
    let a = tone(300.0, 5000.0, 4000);
    let b = tone(600.0, 5000.0, 4000);
    let two = dir.join("two.wav");
    write_wav(&two, &[&a, &b]);
    let pcm = decode_recording(&two).unwrap();
    assert_eq!((pcm.you().unwrap(), pcm.them().unwrap()), (a.as_slice(), b.as_slice()));
    let one = dir.join("one.wav");
    write_wav(&one, &[&a]);
    let pcm = decode_recording(&one).unwrap();
    assert_eq!((pcm.layout, pcm.mixed()), (RecordingLayout::Mixed, a.clone()));
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn mixed_view_of_a_split_recording_is_the_old_sum() {
    let pcm = RecordingPcm {
        sample_rate: 16_000,
        layout: RecordingLayout::Split,
        channels: vec![vec![1000, 30_000, -30_000], vec![2000, 30_000, -30_000]],
    };
    assert_eq!(pcm.mixed(), vec![3000, 32_767, -32_768]);
}

#[test]
fn a_file_that_is_not_opus_is_refused() {
    let dir = temp_dir("junk");
    let junk = dir.join("junk.ogg");
    std::fs::write(&junk, b"definitely not an ogg file at all").unwrap();
    assert!(decode_recording(&junk).is_err());
    let _ = std::fs::remove_dir_all(&dir);
}

/// Size of a split recording: speech-like bursts on both sides, a minute
/// extrapolated to an hour. Prints the figure.
#[test]
fn split_recording_size_per_hour() {
    let dir = temp_dir("size");
    let n = 16_000 * 60;
    let mut seed = 12345u32;
    let mut rnd = move || {
        seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
        ((seed >> 16) as f64 / 32768.0) - 1.0
    };
    // Voiced bursts (harmonics plus noise) with pauses, different on each side.
    let mut side = |f0: f64, phase: f64| -> Vec<i16> {
        (0..n)
            .map(|i| {
                let t = i as f64 / RATE;
                let on = if (t * 0.7 + phase).sin() > 0.0 { 1.0 } else { 0.0 };
                let mut v = 0.0;
                for h in 1..=8 {
                    v += (2.0 * std::f64::consts::PI * f0 * h as f64 * t).sin() / h as f64;
                }
                ((v * 3000.0 + rnd() * 800.0) * on) as i16
            })
            .collect()
    };
    let (you, them) = (side(120.0, 0.0), side(210.0, 2.0));
    let wav = dir.join("s.wav");
    write_wav(&wav, &[&you, &them]);
    let ogg = dir.join("s.ogg");
    let made = encode_wav_to_opus(&wav, &ogg).unwrap();
    let kbps = made.size as f64 * 8.0 / 60.0 / 1000.0;
    let mb_hour = made.size as f64 * 60.0 / 1_000_000.0;
    println!("split recording: {kbps:.1} kbps, {mb_hour:.1} MB per hour");
    assert!(kbps < 60.0, "{kbps} kbps");
    let _ = std::fs::remove_dir_all(&dir);
}

/// Writes a split and a mixed sample recording to the folder in
/// `NEXQ_SAMPLE_DIR`, for checking playback in a real browser engine:
/// `NEXQ_SAMPLE_DIR=... cargo test --lib write_playback_samples -- --ignored`.
#[test]
#[ignore]
fn write_playback_samples() {
    let dir = PathBuf::from(std::env::var("NEXQ_SAMPLE_DIR").expect("NEXQ_SAMPLE_DIR"));
    std::fs::create_dir_all(&dir).unwrap();
    let n = 16_000 * 4;
    let you = tone(440.0, 8000.0, n);
    let them = tone(1500.0, 8000.0, n);
    write_wav(&dir.join("split.wav"), &[&you, &them]);
    encode_wav_to_opus(&dir.join("split.wav"), &dir.join("split.ogg")).unwrap();
    // The old kind: one mono track holding both added together.
    let sum: Vec<i16> = you.iter().zip(&them).map(|(&a, &b)| a + b).collect();
    write_wav(&dir.join("mixed.wav"), &[&sum]);
    encode_wav_to_opus(&dir.join("mixed.wav"), &dir.join("mixed.ogg")).unwrap();
}
