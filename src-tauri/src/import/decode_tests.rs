use std::path::{Path, PathBuf};

use super::*;

fn fixture(name: &str) -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("src/import/fixtures").join(name)
}

fn temp_dir(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("nexq-import-{name}-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    dir
}

fn rms(samples: &[i16]) -> f64 {
    (samples.iter().map(|&s| (s as f64).powi(2)).sum::<f64>() / samples.len().max(1) as f64).sqrt()
}

fn tone(freq: f64, rate: u32, seconds: f64, amplitude: f64) -> Vec<f64> {
    (0..(rate as f64 * seconds) as usize).map(|n| (2.0 * std::f64::consts::PI * freq * n as f64 / rate as f64).sin() * amplitude).collect()
}

fn write_wav_i16(path: &Path, rate: u32, channels: u16, frames: &[Vec<f64>]) {
    let spec = hound::WavSpec { channels, sample_rate: rate, bits_per_sample: 16, sample_format: hound::SampleFormat::Int };
    let mut w = hound::WavWriter::create(path, spec).unwrap();
    for i in 0..frames[0].len() {
        for ch in frames {
            w.write_sample(ch[i].round() as i16).unwrap();
        }
    }
    w.finalize().unwrap();
}

fn decode(path: &Path) -> DecodedAudio {
    decode_file(path, &mut |_| true).unwrap_or_else(|e| panic!("{}: {e:?}", path.display()))
}

#[test]
fn a_16k_mono_wav_comes_back_unchanged() {
    let dir = temp_dir("wav16");
    let path = dir.join("a.wav");
    let samples = tone(300.0, 16_000, 1.0, 8000.0);
    write_wav_i16(&path, 16_000, 1, std::slice::from_ref(&samples));
    let out = decode(&path);
    assert_eq!(out.samples.len(), 16_000);
    assert_eq!(out.duration_ms, 1000);
    let worst = out.samples.iter().zip(&samples).map(|(&a, &b)| (a as f64 - b).abs()).fold(0.0, f64::max);
    assert!(worst <= 1.0, "same rate and one channel: nothing changes, off by {worst}");
}

#[test]
fn a_stereo_44k_wav_is_mixed_down_and_resampled_to_16k() {
    let dir = temp_dir("wavstereo");
    let path = dir.join("s.wav");
    let both = tone(440.0, 44_100, 2.0, 10_000.0);
    write_wav_i16(&path, 44_100, 2, &[both.clone(), both.clone()]);
    let out = decode(&path);
    let expected = 32_000i64;
    assert!((out.samples.len() as i64 - expected).abs() <= 8, "length {}", out.samples.len());
    let level = rms(&out.samples[4000..28_000]);
    assert!((level - 10_000.0 / 2f64.sqrt()).abs() < 400.0, "the same sound on both channels keeps its level: {level}");
}

#[test]
fn a_sound_on_one_channel_only_is_halved_by_the_mix_not_lost() {
    let dir = temp_dir("wavone");
    let path = dir.join("one.wav");
    let t = tone(500.0, 48_000, 1.5, 12_000.0);
    write_wav_i16(&path, 48_000, 2, &[t.clone(), vec![0.0; t.len()]]);
    let out = decode(&path);
    let level = rms(&out.samples[2000..20_000]);
    let expected = 12_000.0 / 2f64.sqrt() / 2.0;
    assert!((level - expected).abs() < 300.0, "{level} vs {expected}");
}

#[test]
fn resampling_48k_gives_one_third_of_the_samples() {
    let dir = temp_dir("wav48");
    let path = dir.join("r.wav");
    write_wav_i16(&path, 48_000, 1, &[tone(200.0, 48_000, 3.0, 9000.0)]);
    let out = decode(&path);
    assert!((out.samples.len() as i64 - 48_000).abs() <= 4);
}

#[test]
fn other_wav_sample_formats_decode_too() {
    let dir = temp_dir("wavformats");
    let t = tone(400.0, 16_000, 1.0, 0.5);
    // 24-bit integer
    let p24 = dir.join("a24.wav");
    let mut w = hound::WavWriter::create(&p24, hound::WavSpec { channels: 1, sample_rate: 16_000, bits_per_sample: 24, sample_format: hound::SampleFormat::Int }).unwrap();
    for s in &t {
        w.write_sample((s * 8_388_607.0) as i32).unwrap();
    }
    w.finalize().unwrap();
    // 32-bit float
    let pf = dir.join("f32.wav");
    let mut w = hound::WavWriter::create(&pf, hound::WavSpec { channels: 1, sample_rate: 16_000, bits_per_sample: 32, sample_format: hound::SampleFormat::Float }).unwrap();
    for s in &t {
        w.write_sample(*s as f32).unwrap();
    }
    w.finalize().unwrap();
    // 8-bit
    let p8 = dir.join("u8.wav");
    let mut w = hound::WavWriter::create(&p8, hound::WavSpec { channels: 1, sample_rate: 16_000, bits_per_sample: 8, sample_format: hound::SampleFormat::Int }).unwrap();
    for s in &t {
        w.write_sample((s * 127.0) as i8).unwrap();
    }
    w.finalize().unwrap();
    for p in [&p24, &pf, &p8] {
        let out = decode(p);
        assert_eq!(out.samples.len(), 16_000, "{}", p.display());
        let level = rms(&out.samples);
        assert!((level - 0.5 / 2f64.sqrt() * 32768.0).abs() < 900.0, "{}: {level}", p.display());
    }
}

fn nexq_opus(dir: &Path, name: &str, left: &[f64], right: Option<&[f64]>) -> PathBuf {
    let wav = dir.join(format!("{name}.wav"));
    match right {
        Some(r) => write_wav_i16(&wav, 16_000, 2, &[left.to_vec(), r.to_vec()]),
        None => write_wav_i16(&wav, 16_000, 1, &[left.to_vec()]),
    }
    let ogg = dir.join(format!("{name}.ogg"));
    crate::audio::encoder::encode_wav_to_opus(&wav, &ogg).unwrap();
    ogg
}

#[test]
fn nexq_opus_recordings_decode_with_their_exact_length() {
    let dir = temp_dir("opusmixed");
    let t = tone(350.0, 16_000, 2.0, 9000.0);
    let ogg = nexq_opus(&dir, "mixed", &t, None);
    let out = decode(&ogg);
    assert!((out.samples.len() as i64 - 32_000).abs() <= 2, "{}", out.samples.len());
    let level = rms(&out.samples[2000..30_000]);
    assert!((level - 9000.0 / 2f64.sqrt()).abs() < 700.0, "{level}");
}

#[test]
fn a_split_opus_recording_is_mixed_down_from_both_sides() {
    let dir = temp_dir("opussplit");
    let you = tone(300.0, 16_000, 2.0, 8000.0);
    let them = tone(900.0, 16_000, 2.0, 8000.0);
    let ogg = nexq_opus(&dir, "split", &you, Some(&them));
    let out = decode(&ogg);
    assert!((out.samples.len() as i64 - 32_000).abs() <= 2);
    // Average of two uncorrelated tones: power is the sum of two quarter powers.
    let level = rms(&out.samples[2000..30_000]);
    let expected = (2.0 * (8000.0f64 / 2.0).powi(2) / 2.0).sqrt();
    assert!((level - expected).abs() < 700.0, "{level} vs {expected}");
}

#[test]
fn every_fixture_format_decodes_to_the_same_second_and_a_half() {
    // 440 Hz at amplitude 0.5 for 1.5 s, in each container and codec.
    let expected_rms = 0.5 / 2f64.sqrt() * 32768.0;
    let mut table = Vec::new();
    for name in ["tone.mp3", "tone.m4a", "tone.vorbis.ogg", "tone.opus.mkv", "tone.webm", "tone.flac", "tone.video.mp4"] {
        let out = decode(&fixture(name));
        let mid = &out.samples[4000..out.samples.len() - 4000];
        table.push((name, out.duration_ms, rms(mid)));
    }
    for (name, ms, level) in &table {
        // ffmpeg made the MP3 by spreading the mono tone over two channels at -3 dB each.
        let expected = if *name == "tone.mp3" { expected_rms * std::f64::consts::FRAC_1_SQRT_2 } else { expected_rms };
        assert!((*ms as i64 - 1500).abs() <= 120, "{name}: {ms} ms: {table:?}");
        assert!((level - expected).abs() < expected * 0.2, "{name}: level {level} vs {expected}: {table:?}");
    }
}

#[test]
fn a_video_file_gives_its_audio_and_says_it_has_video() {
    let info = probe(&fixture("tone.video.mp4")).unwrap();
    assert!(info.has_video);
    assert_eq!(info.codec, "AAC");
    assert!(info.duration_ms.is_some());
    let audio_only = probe(&fixture("tone.m4a")).unwrap();
    assert!(!audio_only.has_video);
}

#[test]
fn probe_reports_format_codec_duration_and_size() {
    let info = probe(&fixture("tone.mp3")).unwrap();
    assert_eq!((info.format.as_str(), info.codec.as_str()), ("MP3", "MP3"));
    assert!((info.duration_ms.unwrap() as i64 - 1500).abs() <= 100, "{:?}", info.duration_ms);
    assert_eq!(info.sample_rate, Some(44_100));
    assert_eq!(info.channels, Some(2));
    assert!(info.size_bytes > 1000);
    let opus = probe(&fixture("tone.webm")).unwrap();
    assert_eq!(opus.codec, "Opus");
    let flac = probe(&fixture("tone.flac")).unwrap();
    assert_eq!(flac.codec, "FLAC");
}

#[test]
fn the_recording_date_is_the_files_own_when_it_has_one_else_when_it_was_saved() {
    let phone = probe(&fixture("tone.m4a")).unwrap();
    assert_eq!(phone.recorded_at_source, "metadata");
    let when = chrono::DateTime::parse_from_rfc3339(&phone.recorded_at).unwrap();
    assert_eq!(when.format("%Y-%m-%d %H:%M").to_string(), "2024-03-05 09:30");

    let dir = temp_dir("mtime");
    let path = dir.join("plain.wav");
    write_wav_i16(&path, 16_000, 1, &[tone(300.0, 16_000, 0.5, 5000.0)]);
    let plain = probe(&path).unwrap();
    assert_eq!(plain.recorded_at_source, "file");
    let modified = chrono::DateTime::<chrono::Utc>::from(std::fs::metadata(&path).unwrap().modified().unwrap());
    let given = chrono::DateTime::parse_from_rfc3339(&plain.recorded_at).unwrap();
    assert!((given.timestamp() - modified.timestamp()).abs() <= 1);
}

#[test]
fn a_codec_nexq_cannot_read_is_named_with_what_it_can() {
    let err = probe(&fixture("tone.ac3.mkv")).and_then(|_| decode_file(&fixture("tone.ac3.mkv"), &mut |_| true).map(|_| MediaInfo::empty())).unwrap_err();
    let DecodeError::Failed(message) = err else { panic!("expected a failure") };
    let message = message.message;
    assert!(message.contains("can not read") || message.contains("does not recognize"), "{message}");
    assert!(message.contains("MP3") && message.contains("Opus") && message.contains("FLAC"), "lists what it reads: {message}");
}

#[test]
fn a_file_that_is_not_audio_is_refused_in_words() {
    let dir = temp_dir("junk");
    let path = dir.join("notes.mp3");
    std::fs::write(&path, b"this is plain text, not an mp3 at all, just words repeated. ".repeat(50)).unwrap();
    let DecodeError::Failed(message) = probe(&path).unwrap_err() else { panic!() };
    let message = message.message;
    assert!(message.contains("does not recognize") || message.contains("Could not read"), "{message}");
    assert!(decode_file(&path, &mut |_| true).is_err());
    assert!(probe(&dir.join("missing.mp3")).is_err());
}

#[test]
fn a_cut_short_file_keeps_what_it_has() {
    let dir = temp_dir("cut");
    let full = std::fs::read(fixture("tone.mp3")).unwrap();
    let path = dir.join("cut.mp3");
    std::fs::write(&path, &full[..full.len() * 2 / 3]).unwrap();
    let out = decode(&path);
    assert!(out.duration_ms > 600 && out.duration_ms < 1400, "{} ms", out.duration_ms);
}

#[test]
fn an_empty_recording_says_there_is_no_sound() {
    let dir = temp_dir("empty");
    let path = dir.join("empty.wav");
    write_wav_i16(&path, 16_000, 1, &[Vec::new()]);
    let DecodeError::Failed(message) = decode_file(&path, &mut |_| true).unwrap_err() else { panic!() };
    let message = message.message;
    assert!(message.contains("no sound"), "{message}");
}

#[test]
fn decoding_can_be_cancelled_and_reports_progress_on_the_way() {
    let dir = temp_dir("cancel");
    let path = dir.join("long.wav");
    write_wav_i16(&path, 16_000, 1, &[tone(300.0, 16_000, 20.0, 5000.0)]);
    let mut seen = Vec::new();
    let out = decode_file(&path, &mut |p| {
        seen.push(p);
        true
    })
    .unwrap();
    assert!(out.duration_ms >= 19_900);
    assert!(seen.len() > 3, "progress arrives while it works: {}", seen.len());
    assert!(seen.windows(2).all(|w| w[0] <= w[1]), "never backwards");
    let mut calls = 0;
    let err = decode_file(&path, &mut |_| {
        calls += 1;
        calls < 3
    })
    .unwrap_err();
    assert_eq!(err, DecodeError::Cancelled);
}

#[test]
fn tag_dates_are_read_in_the_forms_files_use_and_a_bare_year_is_ignored() {
    let utc = |s: &str| parse_tag_date(s).map(|t| t.to_rfc3339());
    assert_eq!(utc("2024-03-05T09:30:00Z").as_deref(), Some("2024-03-05T09:30:00+00:00"));
    assert_eq!(utc("2024-03-05T09:30:00+02:00").as_deref(), Some("2024-03-05T07:30:00+00:00"));
    let day = parse_tag_date("2024-03-05").unwrap().with_timezone(&chrono::Local);
    assert_eq!(day.format("%Y-%m-%d %H").to_string(), "2024-03-05 12");
    assert!(parse_tag_date("20240305").is_some());
    assert!(parse_tag_date("2024").is_none(), "a year alone says too little");
    assert!(parse_tag_date("").is_none());
    assert!(parse_tag_date("1970-01-01").is_none(), "an unset date is not a date");
    assert!(parse_tag_date("2999-01-01").is_none(), "nor one in the future");
}

fn boxed(kind: &[u8; 4], body: &[u8]) -> Vec<u8> {
    let mut out = ((body.len() + 8) as u32).to_be_bytes().to_vec();
    out.extend_from_slice(kind);
    out.extend_from_slice(body);
    out
}

#[test]
fn the_creation_time_of_an_mp4_mvhd_box_is_read_for_both_versions() {
    let dir = temp_dir("mvhd");
    // 2023-06-01 10:00:00 UTC
    let unix = 1_685_613_600u64;
    let mac = unix + 2_082_844_800;
    let mut v0 = vec![0u8, 0, 0, 0];
    v0.extend_from_slice(&(mac as u32).to_be_bytes());
    v0.extend_from_slice(&[0u8; 20]);
    let file0 = [boxed(b"ftyp", b"M4A \0\0\0\0"), boxed(b"moov", &boxed(b"mvhd", &v0))].concat();
    let p0 = dir.join("v0.m4a");
    std::fs::write(&p0, file0).unwrap();
    assert_eq!(mp4_creation_time(&p0).unwrap().timestamp() as u64, unix);

    let mut v1 = vec![1u8, 0, 0, 0];
    v1.extend_from_slice(&mac.to_be_bytes());
    v1.extend_from_slice(&[0u8; 30]);
    let file1 = [boxed(b"ftyp", b"M4A \0\0\0\0"), boxed(b"free", &[0u8; 5]), boxed(b"moov", &boxed(b"mvhd", &v1))].concat();
    let p1 = dir.join("v1.m4a");
    std::fs::write(&p1, file1).unwrap();
    assert_eq!(mp4_creation_time(&p1).unwrap().timestamp() as u64, unix);

    // Zero means "not set"; a file that is not an MP4 gives nothing.
    let mut unset = vec![0u8, 0, 0, 0, 0, 0, 0, 0];
    unset.extend_from_slice(&[0u8; 20]);
    let p2 = dir.join("unset.m4a");
    std::fs::write(&p2, [boxed(b"ftyp", b"M4A \0\0\0\0"), boxed(b"moov", &boxed(b"mvhd", &unset))].concat()).unwrap();
    assert!(mp4_creation_time(&p2).is_none());
    assert!(mp4_creation_time(&fixture("tone.mp3")).is_none());
}

#[test]
fn media_paths_are_recognized_by_extension_whatever_the_case() {
    assert!(is_media_path("C:/Users/me/Recording 12.M4A"));
    assert!(is_media_path("/tmp/call.mkv"));
    assert!(is_media_path("a.webm"));
    assert!(!is_media_path("notes.pdf"));
    assert!(!is_media_path("report.docx"));
    assert!(!is_media_path("noextension"));
}

impl MediaInfo {
    fn empty() -> Self {
        Self {
            path: String::new(),
            file_name: String::new(),
            size_bytes: 0,
            duration_ms: None,
            format: String::new(),
            codec: String::new(),
            sample_rate: None,
            channels: None,
            has_video: false,
            recorded_at: String::new(),
            recorded_at_source: String::new(),
        }
    }
}

#[test]
fn the_buffer_is_reserved_from_the_length_the_file_states() {
    // 3 s of 44.1 kHz stereo: the 16 kHz buffer is sized up front, so it never has to grow.
    let dir = temp_dir("reserve");
    let path = dir.join("a.wav");
    let channel = tone(440.0, 44_100, 3.0, 4000.0);
    write_wav_i16(&path, 44_100, 2, &[channel.clone(), channel]);
    let decoded = decode(&path);
    assert!(decoded.samples.capacity() >= 48_000, "capacity {}", decoded.samples.capacity());
    assert!(decoded.samples.capacity() <= 48_000 + 16_000 + 2_000, "reserved about the length plus a second: {}", decoded.samples.capacity());
    assert_eq!(Sink::new(16_000, 1, 32_000).out.capacity() >= 32_000, true);
    assert_eq!(Sink::new(16_000, 1, 0).out.capacity() >= 16_000, true, "a second for a file that does not say");
    let _ = std::fs::remove_dir_all(&dir);
}
