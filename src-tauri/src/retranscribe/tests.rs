use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;

use rusqlite::{params, Connection};

use super::*;
use crate::import::FileSegment;
use crate::jobs::store::{self, JobKind};

const YOU: i16 = 1000;
const THEM: i16 = 2000;

/// A recording and a speech-to-text that answers by what it is handed: a buffer of 1000s is the
/// microphone, of 2000s the system audio, of 3000s both (one track).
struct FakeHost {
    db: Arc<Mutex<Connection>>,
    pcm: Mutex<Result<RecordingPcm, String>>,
    answers: Vec<(i16, Transcribed)>,
    /// (provider named by the choice, amplitude of the buffer), in call order.
    calls: Mutex<Vec<(String, i16)>>,
    saved: Mutex<Vec<String>>,
}

impl FakeHost {
    fn new(pcm: RecordingPcm, answers: Vec<(i16, Transcribed)>) -> Self {
        Self { db: Arc::new(Mutex::new(crate::workspace::test_support::memory_db())), pcm: Mutex::new(Ok(pcm)), answers, calls: Mutex::new(Vec::new()), saved: Mutex::new(Vec::new()) }
    }
}

impl RetranscribeHost for FakeHost {
    fn db(&self) -> Arc<dyn JobDb> {
        self.db.clone()
    }
    fn runtime(&self) -> Handle {
        unreachable!("the fake does not use a runtime")
    }
    fn vocabulary(&self, _workspace_id: Option<&str>) -> Vec<String> {
        Vec::new()
    }
    fn provider(&self, choice: &ProviderChoice, _language: &str, _vocabulary: &[String]) -> Result<FileProvider, UserError> {
        if choice.id == "no_key" {
            return Err(UserError::new("import.needKey").with("service", "Deepgram"));
        }
        Ok(FileProvider::WhisperCpp { model_path: PathBuf::from(&choice.id) })
    }
    fn decode(&self, _path: &Path) -> Result<RecordingPcm, String> {
        self.pcm.lock().unwrap().clone()
    }
    fn transcribe(&self, provider: &FileProvider, samples: &[i16], _language: &str, _vocabulary: &[String], check: Check<'_>, progress: &(dyn Fn(f64) + Sync)) -> Result<Transcribed, JobError> {
        check()?;
        let FileProvider::WhisperCpp { model_path } = provider else { panic!("unexpected provider") };
        self.calls.lock().unwrap().push((model_path.to_string_lossy().to_string(), samples[0]));
        progress(1.0);
        Ok(self.answers.iter().find(|(a, _)| *a == samples[0]).map(|(_, t)| t.clone()).unwrap_or(Transcribed { lines: vec![], diarized: false }))
    }
    fn version_saved(&self, meeting_id: &str, _version_id: &str) {
        self.saved.lock().unwrap().push(meeting_id.to_string());
    }
}

fn line(start: u64, end: u64, text: &str, speaker: Option<u32>) -> FileSegment {
    FileSegment { start_ms: start, end_ms: end, text: text.to_string(), speaker }
}

fn said(lines: Vec<FileSegment>) -> Transcribed {
    Transcribed { lines, diarized: false }
}

fn split(you: i16, them: i16, len: usize) -> RecordingPcm {
    RecordingPcm { sample_rate: 16_000, layout: RecordingLayout::Split, channels: vec![vec![you; len], vec![them; len]] }
}

fn one_track(len: usize) -> RecordingPcm {
    RecordingPcm { sample_rate: 16_000, layout: RecordingLayout::Mixed, channels: vec![vec![YOU + THEM; len]] }
}

fn choice(id: &str) -> ProviderChoice {
    ProviderChoice { id: id.to_string(), model: None }
}

const START: &str = "2026-03-14T15:00:00+00:00";
fn start_ms() -> i64 {
    crate::live_common::parse_start_ms(START).unwrap()
}

/// A meeting whose recording is a real file (the job checks it is there) and whose live transcript has `original`
/// lines: (id, text, speaker, seconds into the audio).
fn meeting(host: &FakeHost, dir: &Path, recorded: bool, offset_ms: i64, original: &[(&str, &str, &str, i64)]) -> PathBuf {
    let file = dir.join("m1.ogg");
    if recorded {
        std::fs::write(&file, b"x").unwrap();
    }
    let conn = host.db.lock().unwrap();
    conn.execute(
        "INSERT INTO meetings (id, title, start_time, recording_path, recording_offset_ms) VALUES ('m1', 'Planning', ?1, ?2, ?3)",
        params![START, recorded.then(|| file.to_string_lossy().to_string()), offset_ms],
    )
    .unwrap();
    let version = transcript_versions::create_initial(&conn, "m1", "live").unwrap().unwrap();
    for (id, text, speaker, at_s) in original {
        let tag = (*speaker == "Them").then_some("S2");
        conn.execute(
            "INSERT INTO transcript_segments (id, meeting_id, text, speaker, speaker_id, speaker_tag, timestamp_ms, is_final, created_at, version_id)
             VALUES (?1, 'm1', ?2, ?3, ?4, ?5, ?6, 1, 't', ?7)",
            params![id, text, speaker, speaker.to_lowercase(), tag, start_ms() + offset_ms + at_s * 1000, version],
        )
        .unwrap();
    }
    file
}

fn temp(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("nexq-retr-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    dir
}

type Reports = Arc<Mutex<Vec<(f64, String)>>>;

fn ctx_for(host: &FakeHost, you: &str, them: &str, cancel: Arc<AtomicBool>) -> (JobCtx, Reports) {
    let params = serde_json::to_value(RetranscribeParams { meeting_id: "m1".into(), title: "Planning".into(), language: "en-US".into(), you: choice(you), them: choice(them) }).unwrap();
    let job = {
        let conn = host.db.lock().unwrap();
        store::enqueue(&conn, JobKind::Retranscribe, Some(them), &params).unwrap()
    };
    let reports = Arc::new(Mutex::new(Vec::new()));
    (JobCtx::for_test(job, cancel, Arc::new(AtomicBool::new(false)), reports.clone()), reports)
}

fn run(host: &FakeHost, you: &str, them: &str) -> Result<String, JobError> {
    let (ctx, _) = ctx_for(host, you, them, Arc::new(AtomicBool::new(false)));
    run_retranscribe(host, &ctx)
}

fn versions(host: &FakeHost) -> Vec<transcript_versions::Version> {
    transcript_versions::list(&host.db.lock().unwrap(), "m1").unwrap()
}

fn lines_of(host: &FakeHost, version: &str) -> Vec<transcript_versions::VersionLine> {
    transcript_versions::lines_of(&host.db.lock().unwrap(), "m1", version).unwrap()
}

#[test]
fn a_split_recording_is_transcribed_per_side_each_with_its_own_provider() {
    let host = FakeHost::new(
        split(YOU, THEM, 16_000),
        vec![(YOU, said(vec![line(500, 1500, "I think so", None)])), (THEM, said(vec![line(2000, 3000, "Agreed then", None), line(4000, 5000, "Next topic", None)]))],
    );
    meeting(&host, &temp("split"), true, 2_000, &[("o1", "old words", "User", 1)]);
    assert_eq!(run(&host, "deepgram", "whisper_cpp"), Ok("m1".to_string()));

    assert_eq!(*host.calls.lock().unwrap(), [("deepgram".to_string(), YOU), ("whisper_cpp".to_string(), THEM)], "the microphone with its provider, then the system audio with its own");
    let all = versions(&host);
    assert_eq!(all.len(), 2);
    let new = all.iter().find(|v| v.source == "retranscribe").unwrap();
    assert!(!new.is_active, "the meeting keeps using its transcript until the user switches");
    assert!(all.iter().find(|v| v.source == "live").unwrap().is_active);
    assert_eq!(new.label, "Transcribed again · Deepgram (You), whisper.cpp (Them)");
    assert_eq!(new.provider.as_deref(), Some("whisper_cpp"));
    assert_eq!(new.language.as_deref(), Some("en-US"));

    let lines = lines_of(&host, &new.id);
    let read: Vec<(&str, &str, i64)> = lines.iter().map(|l| (l.speaker.as_str(), l.text.as_str(), l.timestamp_ms - start_ms())).collect();
    // the recording starts 2 s into the meeting: every line is shifted by that offset
    assert_eq!(read, [("User", "I think so", 2_500), ("Them", "Agreed then", 4_000), ("Them", "Next topic", 6_000)]);
    assert_eq!(*host.saved.lock().unwrap(), ["m1"]);
}

#[test]
fn the_same_provider_is_used_for_both_sides_by_default_and_the_label_says_so() {
    let host = FakeHost::new(split(YOU, THEM, 16_000), vec![(YOU, said(vec![line(0, 900, "Hello", None)])), (THEM, said(vec![line(1000, 2000, "Hi", None)]))]);
    meeting(&host, &temp("same"), true, 0, &[]);
    run(&host, "groq_whisper", "groq_whisper").unwrap();
    let new = versions(&host).into_iter().find(|v| v.source == "retranscribe").unwrap();
    assert_eq!(new.label, "Transcribed again · Groq Whisper");
}

#[test]
fn a_provider_that_tells_speakers_apart_gives_the_them_lines_numbered_speakers() {
    let diarized = Transcribed { lines: vec![line(0, 900, "One", Some(1)), line(1000, 1900, "Two", Some(2))], diarized: true };
    let host = FakeHost::new(split(YOU, THEM, 16_000), vec![(THEM, diarized)]);
    meeting(&host, &temp("diar"), true, 0, &[]);
    run(&host, "deepgram", "deepgram").unwrap();
    let new = versions(&host).into_iter().find(|v| v.source == "retranscribe").unwrap();
    let tags: Vec<Option<String>> = lines_of(&host, &new.id).into_iter().map(|l| l.speaker_tag).collect();
    assert_eq!(tags, [Some("S1".to_string()), Some("S2".to_string())]);
}

#[test]
fn a_silent_side_is_not_sent_to_a_provider() {
    // in-person: everything is on the microphone, the other channel is empty
    let host = FakeHost::new(split(YOU, 0, 16_000), vec![(YOU, said(vec![line(0, 900, "All of it", None)]))]);
    meeting(&host, &temp("silent"), true, 0, &[]);
    run(&host, "whisper_cpp", "whisper_cpp").unwrap();
    assert_eq!(*host.calls.lock().unwrap(), [("whisper_cpp".to_string(), YOU)]);
}

#[test]
fn an_old_one_track_recording_is_one_stream_and_each_line_takes_the_speaker_it_overlaps_most() {
    let original = [
        ("a", "so let us start the review of the plan", "User", 0),
        ("b", "yes I have the numbers here for everyone to see today", "Them", 4),
        ("c", "great", "User", 12),
    ];
    let new = said(vec![
        line(200, 3_800, "So let's start the review of the plan", None), // inside the first
        line(3_500, 9_000, "Yes, I have the numbers here", None),      // 0.5 s with the first, 4.4 s with the second
        line(40_000, 41_000, "A line with nothing near it", None),     // no original line there
    ]);
    let host = FakeHost::new(one_track(16_000), vec![(YOU + THEM, new)]);
    meeting(&host, &temp("mixed"), true, 0, &original);
    // the user picked two providers; one track uses the "Them" one
    run(&host, "deepgram", "whisper_cpp").unwrap();

    assert_eq!(host.calls.lock().unwrap().len(), 1, "one stream");
    assert_eq!(host.calls.lock().unwrap()[0].0, "whisper_cpp");
    let version = versions(&host).into_iter().find(|v| v.source == "retranscribe").unwrap();
    assert_eq!(version.label, "Speakers matched by time");
    let lines = lines_of(&host, &version.id);
    let speakers: Vec<(&str, Option<&str>)> = lines.iter().map(|l| (l.speaker.as_str(), l.speaker_tag.as_deref())).collect();
    assert_eq!(speakers, [("User", None), ("Them", Some("S2")), ("Unknown", None)]);
}

#[test]
fn matching_by_time_follows_the_recording_offset() {
    // the recording starts 10 s into the meeting; the original line stands at meeting second 10 + 1
    let host = FakeHost::new(one_track(16_000), vec![(YOU + THEM, said(vec![line(1_000, 2_000, "Hello there", None)]))]);
    meeting(&host, &temp("offset"), true, 10_000, &[("a", "hello", "Them", 1)]);
    run(&host, "whisper_cpp", "whisper_cpp").unwrap();
    let version = versions(&host).into_iter().find(|v| v.source == "retranscribe").unwrap();
    assert_eq!(lines_of(&host, &version.id)[0].speaker, "Them");
}

#[test]
fn without_a_recording_it_stops_with_a_reason_and_makes_no_version() {
    let host = FakeHost::new(split(YOU, THEM, 16_000), vec![]);
    meeting(&host, &temp("gone"), false, 0, &[]);
    let err = run(&host, "whisper_cpp", "whisper_cpp").unwrap_err();
    assert!(matches!(&err, JobError::Failed(m) if m.code == "retranscribe.recordingGone" && m.message.contains("recording of this meeting is gone")), "{err:?}");
    assert_eq!(versions(&host).len(), 1);

    // the file was deleted from disk after the meeting was saved
    let host = FakeHost::new(split(YOU, THEM, 16_000), vec![]);
    let file = meeting(&host, &temp("deleted"), true, 0, &[]);
    std::fs::remove_file(file).unwrap();
    assert!(matches!(run(&host, "whisper_cpp", "whisper_cpp"), Err(JobError::Failed(m)) if m.message.contains("gone")));
}

#[test]
fn a_provider_that_is_not_set_up_is_said_before_the_recording_is_read() {
    let host = FakeHost::new(split(YOU, THEM, 16_000), vec![]);
    meeting(&host, &temp("nokey"), true, 0, &[]);
    *host.pcm.lock().unwrap() = Err("must not be read".to_string());
    assert_eq!(run(&host, "no_key", "no_key"), Err(JobError::Failed(UserError::new("import.needKey").with("service", "Deepgram"))));
}

#[test]
fn a_recording_without_speech_fails_and_leaves_the_meeting_alone() {
    let host = FakeHost::new(split(YOU, THEM, 16_000), vec![(YOU, said(vec![])), (THEM, said(vec![line(0, 100, "   ", None)]))]);
    meeting(&host, &temp("nospeech"), true, 0, &[]);
    assert!(matches!(run(&host, "whisper_cpp", "whisper_cpp"), Err(JobError::Failed(m)) if m.message.contains("No speech")));
    assert_eq!(versions(&host).len(), 1);
}

#[test]
fn cancelling_before_the_work_starts_saves_nothing() {
    let host = FakeHost::new(split(YOU, THEM, 16_000), vec![(THEM, said(vec![line(0, 900, "x", None)]))]);
    meeting(&host, &temp("cancel"), true, 0, &[]);
    let cancel = Arc::new(AtomicBool::new(false));
    let (ctx, _) = ctx_for(&host, "whisper_cpp", "whisper_cpp", cancel.clone());
    cancel.store(true, Ordering::SeqCst);
    assert_eq!(run_retranscribe(&host, &ctx), Err(JobError::Cancelled));
    assert_eq!(versions(&host).len(), 1);
}

#[test]
fn progress_only_moves_forward_and_ends_done() {
    let host = FakeHost::new(split(YOU, THEM, 16_000), vec![(YOU, said(vec![line(0, 900, "a", None)])), (THEM, said(vec![line(1000, 1900, "b", None)]))]);
    meeting(&host, &temp("progress"), true, 0, &[]);
    let (ctx, reports) = ctx_for(&host, "whisper_cpp", "whisper_cpp", Arc::new(AtomicBool::new(false)));
    run_retranscribe(&host, &ctx).unwrap();
    let seen = reports.lock().unwrap();
    assert!(seen.windows(2).all(|w| w[0].0 <= w[1].0 + 1e-9), "{seen:?}");
    assert_eq!(seen.last().unwrap(), &(1.0, "job.phaseDone".to_string()));
}

#[test]
fn the_new_version_does_not_change_what_the_rest_of_the_app_reads_until_it_is_switched_to() {
    let host = FakeHost::new(split(YOU, THEM, 16_000), vec![(THEM, said(vec![line(0, 900, "brand new words", None)]))]);
    meeting(&host, &temp("read"), true, 0, &[("o1", "the original words", "Them", 1)]);
    run(&host, "whisper_cpp", "whisper_cpp").unwrap();
    let conn = host.db.lock().unwrap();
    let read = |conn: &Connection| -> Vec<String> { crate::db::transcript::final_lines(conn, "m1").unwrap().into_iter().map(|l| l.text).collect() };
    assert_eq!(read(&conn), ["the original words"]);
    let new = transcript_versions::list(&conn, "m1").unwrap().into_iter().find(|v| v.source == "retranscribe").unwrap();
    transcript_versions::set_active(&conn, "m1", &new.id).unwrap();
    assert_eq!(read(&conn), ["brand new words"], "after switching, every reader sees the new transcript");
}
