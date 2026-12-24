//! The kept voice note on disk, so it survives NexQ closing. There is at most one, under
//! `<data folder>/voice-note/`: `note.wav` (16 kHz mono 16-bit) and `note.json` (where it goes and
//! why it wasn't saved). Each is written to a temporary file and renamed, the JSON last. Audio
//! that can be read is never dropped for what is wrong beside it.
//!
//! The data folder is the one "delete my data" removes. Nothing here holds a key: the target
//! names engines and models only.

use std::fs;
use std::io::{self, Cursor, Write};
use std::path::{Path, PathBuf};
use std::sync::Arc;

use serde::{Deserialize, Serialize};

use super::{auto, Note, NoteTarget, NoteWorkspace};
use crate::user_error::UserError;

const AUDIO: &str = "note.wav";
const AUDIO_TMP: &str = "note.wav.tmp";
const DETAILS: &str = "note.json";
const DETAILS_TMP: &str = "note.json.tmp";

#[derive(Serialize, Deserialize)]
struct Details {
    workspace: NoteWorkspace,
    target: NoteTarget,
    error: UserError,
}

/// What the disk should hold.
pub(super) enum Want {
    /// This note, not saved for this reason.
    Keep(Box<Note>, UserError),
    /// Nothing: the note was saved or discarded, or there is none.
    Gone,
    /// What it holds: a kept note is on its way to being saved again.
    Leave,
}

/// Where the kept note goes.
pub(super) fn dir() -> PathBuf {
    crate::app_paths::data_dir().join("voice-note")
}

/// Brings `dir` in line with `want`. `on_disk`: the audio in `dir` is this note's; it isn't
/// written twice, and only then is it removed. A write that fails is logged, and the note stays
/// in memory only.
pub(super) fn sync(dir: &Path, want: Want, on_disk: &mut bool) {
    match want {
        Want::Keep(note, error) => {
            let written = (|| {
                if !*on_disk {
                    write_audio(dir, &note.samples)?;
                    *on_disk = true;
                }
                write_details(dir, &note, error)
            })();
            if let Err(e) = written {
                log::warn!("Voice note: the kept note couldn't be written to disk: {e}");
            }
        }
        Want::Gone => {
            if std::mem::take(on_disk) {
                remove(dir);
            }
        }
        Want::Leave => {}
    }
}

fn write_audio(dir: &Path, samples: &[i16]) -> io::Result<()> {
    fs::create_dir_all(dir)?;
    // Details of an older note must not end up beside this audio.
    match fs::remove_file(dir.join(DETAILS)) {
        Err(e) if e.kind() != io::ErrorKind::NotFound => return Err(e),
        _ => {}
    }
    replace(&dir.join(AUDIO_TMP), &dir.join(AUDIO), &crate::import::chunking::wav_bytes(samples))
}

fn write_details(dir: &Path, note: &Note, error: UserError) -> io::Result<()> {
    let details = Details { workspace: note.workspace.clone(), target: note.target.clone(), error };
    replace(&dir.join(DETAILS_TMP), &dir.join(DETAILS), &serde_json::to_vec(&details)?)
}

/// `bytes` at `path`, whole or not at all: flushed to `tmp`, then renamed.
fn replace(tmp: &Path, path: &Path, bytes: &[u8]) -> io::Result<()> {
    let mut file = fs::File::create(tmp)?;
    file.write_all(bytes)?;
    file.sync_all()?;
    drop(file);
    fs::rename(tmp, path).inspect_err(|_| {
        let _ = fs::remove_file(tmp);
    })
}

/// The audio first: what a removal cut short leaves behind is details alone, which [`read`] clears.
pub(super) fn remove(dir: &Path) {
    for name in [AUDIO, AUDIO_TMP, DETAILS, DETAILS_TMP] {
        match fs::remove_file(dir.join(name)) {
            Err(e) if e.kind() != io::ErrorKind::NotFound => log::warn!("Voice note: couldn't delete {name}: {e}"),
            _ => {}
        }
    }
    let _ = fs::remove_dir(dir); // only when empty
}

enum Audio {
    Samples(Vec<i16>),
    Missing,
    /// Nothing in it can be read.
    Damaged,
    /// It may be fine (held by another program, another format): left alone.
    Unreadable(String),
}

fn audio_of(path: &Path) -> Audio {
    let bytes = match fs::read(path) {
        Ok(bytes) => bytes,
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Audio::Missing,
        Err(e) => return Audio::Unreadable(e.to_string()),
    };
    let Ok(mut reader) = hound::WavReader::new(Cursor::new(bytes)) else {
        return Audio::Damaged;
    };
    let spec = reader.spec();
    if (spec.channels, spec.sample_rate, spec.bits_per_sample, spec.sample_format) != (1, 16_000, 16, hound::SampleFormat::Int) {
        return Audio::Unreadable("not the format of a voice note".to_string());
    }
    // A file cut short gives what it has.
    let samples: Vec<i16> = reader.samples::<i16>().map_while(Result::ok).collect();
    if samples.is_empty() {
        Audio::Damaged
    } else {
        Audio::Samples(samples)
    }
}

/// The note kept in `dir`, and why it wasn't saved. Clears what can't be used; a note with its
/// details missing or damaged goes to the default workspace.
pub(super) fn read(dir: &Path) -> Option<(Note, UserError)> {
    let (audio, tmp) = (dir.join(AUDIO), dir.join(AUDIO_TMP));
    let _ = fs::remove_file(dir.join(DETAILS_TMP));
    if tmp.exists() {
        match audio_of(&tmp) {
            // Written in full, but NexQ ended before the rename.
            Audio::Samples(_) if !audio.exists() => {
                if let Err(e) = fs::rename(&tmp, &audio) {
                    log::warn!("Voice note: couldn't take back the kept note's audio: {e}");
                }
            }
            Audio::Unreadable(_) => {}
            _ => {
                let _ = fs::remove_file(&tmp);
            }
        }
    }
    let samples = match audio_of(&audio) {
        Audio::Samples(samples) => samples,
        Audio::Unreadable(why) => {
            log::warn!("Voice note: the kept note can't be read, its files are left: {why}");
            return None;
        }
        Audio::Missing => {
            if dir.join(DETAILS).exists() {
                log::warn!("Voice note: the kept note has no audio, its details are deleted");
                remove(dir);
            }
            return None;
        }
        Audio::Damaged => {
            log::warn!("Voice note: the kept note's audio is damaged, it is deleted");
            remove(dir);
            return None;
        }
    };
    let details = fs::read(dir.join(DETAILS)).map_err(|e| e.to_string()).and_then(|bytes| serde_json::from_slice::<Details>(&bytes).map_err(|e| e.to_string()));
    let details = details.unwrap_or_else(|why| {
        log::warn!("Voice note: the kept note's details can't be read, it goes to the default workspace: {why}");
        Details {
            workspace: NoteWorkspace { id: String::new(), name: String::new() },
            target: NoteTarget { workspace_id: String::new(), microphone: String::new(), language: auto(), engine: None, meeting_engine: None },
            error: UserError::new("voiceNote.stopped"),
        }
    });
    Some((Note { samples: Arc::new(samples), workspace: details.workspace, target: details.target }, details.error))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::import::ProviderChoice;

    /// An empty folder of this test's own.
    fn temp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("nexq-kept-note-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        d
    }

    fn note() -> Note {
        let engine = Some(ProviderChoice { id: "parakeet_tdt".into(), model: Some("v3".into()) });
        Note {
            samples: Arc::new(vec![1, -2, 3, i16::MAX, i16::MIN]),
            workspace: NoteWorkspace { id: "w1".into(), name: "Acme".into() },
            target: NoteTarget { workspace_id: "w1".into(), microphone: "USB Mic".into(), language: "de-DE".into(), engine, meeting_engine: None },
        }
    }

    fn keep(dir: &Path, on_disk: &mut bool, code: &str) {
        sync(dir, Want::Keep(Box::new(note()), UserError::new(code)), on_disk);
    }

    #[test]
    fn a_note_written_is_read_back_and_removed() {
        let d = temp("round-trip");
        assert!(read(&d).is_none(), "no folder yet");
        let mut on_disk = false;
        keep(&d, &mut on_disk, "voiceNote.noWords");
        assert!(on_disk);
        let (back, error) = read(&d).expect("the note");
        assert_eq!((back.samples, back.workspace), (note().samples, note().workspace));
        assert_eq!(format!("{:?}", back.target), format!("{:?}", note().target));
        assert_eq!(error.code, "voiceNote.noWords");
        assert!(!d.join(AUDIO_TMP).exists() && !d.join(DETAILS_TMP).exists());

        sync(&d, Want::Gone, &mut on_disk);
        assert!(!on_disk && !d.exists());
        assert!(read(&d).is_none());
    }

    #[test]
    fn a_later_failure_rewrites_the_reason_and_a_retry_leaves_the_files() {
        let d = temp("retry");
        let mut on_disk = false;
        keep(&d, &mut on_disk, "voiceNote.noWords");
        sync(&d, Want::Leave, &mut on_disk);
        assert!(on_disk && read(&d).is_some());
        keep(&d, &mut on_disk, "voiceNote.noWorkspace");
        assert_eq!(read(&d).unwrap().1.code, "voiceNote.noWorkspace");
        remove(&d);
    }

    #[test]
    fn files_that_are_not_this_notes_are_not_removed() {
        let d = temp("not-ours");
        keep(&d, &mut false, "voiceNote.noWords");
        sync(&d, Want::Gone, &mut false);
        assert!(read(&d).is_some());
        remove(&d);
    }

    #[test]
    fn a_disk_that_cannot_be_written_keeps_the_note_in_memory_only() {
        let d = temp("blocked");
        fs::write(&d, b"a file where the folder goes").unwrap();
        let mut on_disk = false;
        keep(&d, &mut on_disk, "voiceNote.noWords");
        assert!(!on_disk);
        fs::remove_file(&d).unwrap();
    }

    #[test]
    fn audio_without_usable_details_is_kept_for_the_default_workspace() {
        let d = temp("no-details");
        keep(&d, &mut false, "voiceNote.noWords");
        for damage in [Some(&b"{ half"[..]), None] {
            match damage {
                Some(bytes) => fs::write(d.join(DETAILS), bytes).unwrap(),
                None => fs::remove_file(d.join(DETAILS)).unwrap(),
            }
            let (back, error) = read(&d).expect("the audio");
            assert_eq!(back.samples, note().samples);
            assert_eq!((back.workspace.id.as_str(), back.target.language.as_str(), error.code.as_str()), ("", "auto", "voiceNote.stopped"));
            assert!(d.join(AUDIO).exists());
        }
        remove(&d);
    }

    #[test]
    fn audio_cut_short_gives_what_it_has() {
        let d = temp("cut");
        keep(&d, &mut false, "voiceNote.noWords");
        let whole = fs::read(d.join(AUDIO)).unwrap();
        fs::write(d.join(AUDIO), &whole[..whole.len() - 3]).unwrap();
        assert_eq!(*read(&d).unwrap().0.samples, note().samples[..3]);
        assert!(d.join(AUDIO).exists());
        remove(&d);
    }

    #[test]
    fn a_file_nothing_can_be_read_from_is_cleared() {
        let empty = crate::import::chunking::wav_bytes(&[]);
        for (name, audio) in [("garbage", Some(&b"not a wav file at all"[..])), ("empty", Some(&empty[..])), ("zero", Some(&b""[..])), ("gone", None)] {
            let d = temp(name);
            keep(&d, &mut false, "voiceNote.noWords");
            match audio {
                Some(bytes) => fs::write(d.join(AUDIO), bytes).unwrap(),
                None => fs::remove_file(d.join(AUDIO)).unwrap(),
            }
            assert!(read(&d).is_none(), "{name}");
            assert!(!d.exists(), "{name}");
        }
    }

    #[test]
    fn audio_of_another_format_is_left_alone() {
        let d = temp("format");
        fs::create_dir_all(&d).unwrap();
        let spec = hound::WavSpec { channels: 2, sample_rate: 48_000, bits_per_sample: 16, sample_format: hound::SampleFormat::Int };
        let mut writer = hound::WavWriter::create(d.join(AUDIO), spec).unwrap();
        writer.write_sample(5i16).unwrap();
        writer.write_sample(6i16).unwrap();
        writer.finalize().unwrap();
        assert!(read(&d).is_none());
        assert!(d.join(AUDIO).exists());
        let _ = fs::remove_dir_all(d);
    }

    #[test]
    fn a_write_cut_short_is_taken_back_if_whole_and_cleared_if_not() {
        // Flushed but not renamed.
        let d = temp("tmp-whole");
        fs::create_dir_all(&d).unwrap();
        fs::write(d.join(AUDIO_TMP), crate::import::chunking::wav_bytes(&[4, 5])).unwrap();
        assert_eq!(*read(&d).unwrap().0.samples, vec![4, 5]);
        assert!(d.join(AUDIO).exists() && !d.join(AUDIO_TMP).exists());
        remove(&d);

        // Half a header.
        let d = temp("tmp-half");
        fs::create_dir_all(&d).unwrap();
        fs::write(d.join(AUDIO_TMP), b"RIFF").unwrap();
        fs::write(d.join(DETAILS_TMP), b"{").unwrap();
        assert!(read(&d).is_none());
        assert!(!d.join(AUDIO_TMP).exists() && !d.join(DETAILS_TMP).exists());
        let _ = fs::remove_dir_all(d);
    }
}
