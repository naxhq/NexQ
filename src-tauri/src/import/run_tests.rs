use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Duration;

use rusqlite::Connection;

use super::super::cloud::{DeepgramRequest, WhisperRequest};
use super::super::mock_http::{serve, Mock, Reply};
use super::*;
use crate::db::meetings;
use crate::jobs::store::{self, JobKind};

struct FakeHost {
    db: Arc<Mutex<Connection>>,
    dir: PathBuf,
    /// Where the "cloud" is; None: the provider cannot be set up.
    mock: Option<String>,
    saved_audio: Mutex<Vec<(PathBuf, String)>>,
    saved_meetings: Mutex<Vec<String>>,
    audio_fails: bool,
}

impl FakeHost {
    fn new(name: &str, mock: Option<&Mock>) -> Self {
        let dir = std::env::temp_dir().join(format!("nexq-run-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        Self { db: Arc::new(Mutex::new(crate::workspace::test_support::memory_db())), dir, mock: mock.map(|m| m.base.clone()), saved_audio: Mutex::new(Vec::new()), saved_meetings: Mutex::new(Vec::new()), audio_fails: false }
    }
}

impl ImportHost for FakeHost {
    fn db(&self) -> Arc<dyn JobDb> {
        self.db.clone()
    }
    fn runtime(&self) -> Handle {
        Handle::current()
    }
    fn inventory(&self) -> Inventory {
        Inventory::default()
    }
    fn vocabulary(&self, _workspace_id: Option<&str>) -> Vec<String> {
        vec!["NexQ".to_string()]
    }
    fn provider(&self, choice: &ProviderChoice, language: &str, vocabulary: &[String]) -> Result<FileProvider, UserError> {
        let base = self.mock.clone().ok_or_else(|| UserError::new("import.needKey").with("service", "Deepgram"))?;
        match choice.id.as_str() {
            "deepgram" => Ok(FileProvider::Deepgram(DeepgramRequest { base_url: base, api_key: "k".into(), model: "nova-3".into(), language: language.into(), keyterms: vocabulary.to_vec() })),
            _ => Ok(FileProvider::Whisper(WhisperRequest {
                service: "Groq".into(),
                base_url: format!("{base}/v1"),
                api_key: "k".into(),
                model: "m".into(),
                language: None,
                prompt: String::new(),
                retry_base: Duration::from_millis(5),
            })),
        }
    }
    fn recordings_dir(&self) -> PathBuf {
        self.dir.join("recordings")
    }
    fn save_audio(&self, wav: &Path, meeting_id: &str) -> Result<(), String> {
        if self.audio_fails {
            return Err("encoder broke".into());
        }
        // Keep a copy: the real pipeline deletes the WAV once it is encoded.
        let kept = self.dir.join(format!("kept-{meeting_id}.wav"));
        std::fs::copy(wav, &kept).map_err(|e| e.to_string())?;
        self.saved_audio.lock().unwrap().push((kept, meeting_id.to_string()));
        Ok(())
    }
    fn meeting_saved(&self, meeting_id: &str) {
        self.saved_meetings.lock().unwrap().push(meeting_id.to_string());
    }
}

fn write_tone(path: &Path, secs: f64) {
    let spec = hound::WavSpec { channels: 2, sample_rate: 44_100, bits_per_sample: 16, sample_format: hound::SampleFormat::Int };
    let mut w = hound::WavWriter::create(path, spec).unwrap();
    for n in 0..(44_100.0 * secs) as usize {
        let s = ((n as f64 * 0.05).sin() * 8000.0) as i16;
        w.write_sample(s).unwrap();
        w.write_sample(s).unwrap();
    }
    w.finalize().unwrap();
}

fn params(path: &Path, provider: &str) -> serde_json::Value {
    serde_json::to_value(ImportParams {
        source_path: path.to_string_lossy().to_string(),
        title: Some("Planning call".into()),
        start_time: "2026-03-14T15:00:00+00:00".into(),
        duration_ms: Some(3000),
        workspace_id: None,
        language: "en-US".into(),
        provider: ProviderChoice { id: provider.into(), model: None },
    })
    .unwrap()
}

fn job_for(host: &FakeHost, params: serde_json::Value, provider: &str) -> crate::jobs::Job {
    let conn = host.db.lock().unwrap();
    store::migrate(&conn).unwrap();
    store::enqueue(&conn, JobKind::Import, Some(provider), &params).unwrap()
}

/// What a handler was told about its progress.
type Reports = Arc<Mutex<Vec<(f64, String)>>>;

fn ctx(job: crate::jobs::Job) -> (JobCtx, Arc<AtomicBool>, Arc<AtomicBool>, Reports) {
    let cancel = Arc::new(AtomicBool::new(false));
    let live = Arc::new(AtomicBool::new(false));
    let reports = Arc::new(Mutex::new(Vec::new()));
    (JobCtx::for_test(job, cancel.clone(), live.clone(), reports.clone()), cancel, live, reports)
}

const TWO_SPEAKERS: &str = r#"{"results":{"utterances":[
  {"start":0.2,"end":1.4,"transcript":"Shall we start with the budget?","speaker":0},
  {"start":1.6,"end":2.8,"transcript":"Yes, go ahead.","speaker":1}
]}}"#;

fn meeting_count(host: &FakeHost) -> i64 {
    host.db.lock().unwrap().query_row("SELECT COUNT(*) FROM meetings", [], |r| r.get(0)).unwrap()
}

#[tokio::test(flavor = "multi_thread")]
async fn a_recording_becomes_a_past_meeting_with_speakers_and_audio() {
    let mock = serve(|_, _| Reply::json(200, TWO_SPEAKERS)).await;
    let host = Arc::new(FakeHost::new("full", Some(&mock)));
    let file = host.dir.join("planning.wav");
    write_tone(&file, 3.0);
    let job = job_for(&host, params(&file, "deepgram"), "deepgram");
    let (ctx, _, _, reports) = ctx(job);

    let h = host.clone();
    let id = tokio::task::spawn_blocking(move || run_import(h.as_ref(), &ctx)).await.unwrap().unwrap();

    let conn = host.db.lock().unwrap();
    let m = meetings::get_meeting(&conn, &id).unwrap();
    assert_eq!(m.title, "Planning call");
    assert_eq!(m.start_time, "2026-03-14T15:00:00+00:00");
    let lines = m.transcript.as_array().unwrap();
    assert_eq!(lines.len(), 2);
    assert_eq!(lines[0]["text"], "Shall we start with the budget?");
    assert_eq!((lines[0]["speaker_tag"].as_str(), lines[1]["speaker_tag"].as_str()), (Some("S1"), Some("S2")));
    let start = DateTime::parse_from_rfc3339("2026-03-14T15:00:00+00:00").unwrap().timestamp_millis();
    assert_eq!(lines[1]["timestamp_ms"].as_i64().unwrap(), start + 1600);
    assert_eq!(meetings::list_meeting_speakers(&conn, &id).unwrap().len(), 2);

    // The audio: 16 kHz mono and as long as the file, handed on to the recording pipeline.
    let saved = host.saved_audio.lock().unwrap();
    assert_eq!(saved.len(), 1);
    assert_eq!(saved[0].1, id);
    let reader = hound::WavReader::open(&saved[0].0).unwrap();
    assert_eq!((reader.spec().sample_rate, reader.spec().channels), (16_000, 1));
    assert!((reader.len() as i64 - 48_000).abs() <= 8, "{}", reader.len());
    assert_eq!(host.saved_meetings.lock().unwrap().as_slice(), std::slice::from_ref(&id), "indexing is told");

    // Deepgram got the vocabulary and the whole recording once.
    assert_eq!(mock.count(), 1);
    assert!(mock.request(0).target.contains("keyterm=NexQ"));
    let seen = reports.lock().unwrap().clone();
    assert!(seen.iter().any(|(_, p)| p == "job.phaseReadingFile") && seen.iter().any(|(_, p)| p == "job.phaseTranscribing") && seen.iter().any(|(_, p)| p == "job.phaseSavingMeeting"), "{seen:?}");
    assert!(seen.windows(2).all(|w| w[0].0 <= w[1].0 + 1e-9), "progress never goes back: {seen:?}");
    assert_eq!(seen.last().unwrap().0, 1.0);
}

#[tokio::test(flavor = "multi_thread")]
async fn a_whisper_service_gives_one_speaker_and_a_default_title_from_the_file_name() {
    let mock = serve(|_, _| Reply::json(200, r#"{"text":"x","segments":[{"start":0.5,"end":2.0,"text":" Only one voice here."}]}"#)).await;
    let host = Arc::new(FakeHost::new("whisper", Some(&mock)));
    let file = host.dir.join("Voice 014.wav");
    write_tone(&file, 3.0);
    let mut p = params(&file, "groq_whisper");
    p["title"] = serde_json::Value::Null;
    let job = job_for(&host, p, "groq_whisper");
    let (ctx, ..) = ctx(job);
    let h = host.clone();
    let id = tokio::task::spawn_blocking(move || run_import(h.as_ref(), &ctx)).await.unwrap().unwrap();
    let conn = host.db.lock().unwrap();
    assert_eq!(meetings::get_meeting(&conn, &id).unwrap().title, "Voice 014");
    let speakers = meetings::list_meeting_speakers(&conn, &id).unwrap();
    assert_eq!((speakers.len(), speakers[0].display_name.as_str()), (1, "Speaker"));
}

#[tokio::test(flavor = "multi_thread")]
async fn a_failure_in_the_audio_pipeline_keeps_the_meeting_and_its_transcript() {
    let mock = serve(|_, _| Reply::json(200, TWO_SPEAKERS)).await;
    let mut host = FakeHost::new("noaudio", Some(&mock));
    host.audio_fails = true;
    let host = Arc::new(host);
    let file = host.dir.join("a.wav");
    write_tone(&file, 3.0);
    let (ctx, ..) = ctx(job_for(&host, params(&file, "deepgram"), "deepgram"));
    let h = host.clone();
    let id = tokio::task::spawn_blocking(move || run_import(h.as_ref(), &ctx)).await.unwrap().unwrap();
    assert_eq!(meetings::get_meeting(&host.db.lock().unwrap(), &id).unwrap().transcript.as_array().unwrap().len(), 2);
    assert!(!host.recordings_dir().join(format!("{id}.wav")).exists(), "the half-made WAV is not left behind");
}

#[tokio::test(flavor = "multi_thread")]
async fn a_missing_file_a_missing_key_and_silence_each_fail_in_words_and_make_no_meeting() {
    let mock = serve(|_, _| Reply::json(200, r#"{"results":{"utterances":[]}}"#)).await;
    let host = Arc::new(FakeHost::new("failures", Some(&mock)));

    // The file is gone.
    let gone = host.dir.join("gone.wav");
    let (c, ..) = ctx(job_for(&host, params(&gone, "deepgram"), "deepgram"));
    let h = host.clone();
    let err = tokio::task::spawn_blocking(move || run_import(h.as_ref(), &c)).await.unwrap().unwrap_err();
    let JobError::Failed(m) = err else { panic!() };
    assert_eq!(m.code, "import.sourceGone");
    assert!(m.message.starts_with("The file is not there any more"), "{m}");

    // Nothing was heard.
    let quiet = host.dir.join("quiet.wav");
    write_tone(&quiet, 2.0);
    let (c, ..) = ctx(job_for(&host, params(&quiet, "deepgram"), "deepgram"));
    let h = host.clone();
    let JobError::Failed(m) = tokio::task::spawn_blocking(move || run_import(h.as_ref(), &c)).await.unwrap().unwrap_err() else { panic!() };
    assert_eq!(m.code, "import.noSpeech");
    assert!(m.message.starts_with("No speech was found"), "{m}");

    // The provider is not set up: found before the file is read.
    let offline = Arc::new(FakeHost::new("nokey", None));
    let file = offline.dir.join("a.wav");
    write_tone(&file, 1.0);
    let (c, _, _, reports) = ctx(job_for(&offline, params(&file, "deepgram"), "deepgram"));
    let h = offline.clone();
    let JobError::Failed(m) = tokio::task::spawn_blocking(move || run_import(h.as_ref(), &c)).await.unwrap().unwrap_err() else { panic!() };
    assert_eq!(m.code, "import.needKey");
    assert!(reports.lock().unwrap().is_empty(), "nothing was read");

    assert_eq!(meeting_count(&host), 0);
    assert_eq!(meeting_count(&offline), 0);
}

#[tokio::test(flavor = "multi_thread")]
async fn a_file_that_is_not_audio_fails_with_the_decoders_reason() {
    let host = Arc::new(FakeHost::new("junk", Some(&serve(|_, _| Reply::json(200, "{}")).await)));
    let file = host.dir.join("notes.mp3");
    std::fs::write(&file, b"just some text, not sound at all. ".repeat(40)).unwrap();
    let (c, ..) = ctx(job_for(&host, params(&file, "deepgram"), "deepgram"));
    let h = host.clone();
    let JobError::Failed(m) = tokio::task::spawn_blocking(move || run_import(h.as_ref(), &c)).await.unwrap().unwrap_err() else { panic!() };
    assert!(m.code == "import.notRecognized" || m.code == "import.cannotReadFile", "{m}");
    assert_eq!(meeting_count(&host), 0);
}

#[tokio::test(flavor = "multi_thread")]
async fn cancelling_before_the_save_leaves_no_meeting_and_no_audio() {
    let mock = serve(|_, _| Reply::json(200, TWO_SPEAKERS)).await;
    let host = Arc::new(FakeHost::new("cancel", Some(&mock)));
    let file = host.dir.join("a.wav");
    write_tone(&file, 3.0);
    let (c, cancel, ..) = ctx(job_for(&host, params(&file, "deepgram"), "deepgram"));
    cancel.store(true, Ordering::SeqCst);
    let h = host.clone();
    let err = tokio::task::spawn_blocking(move || run_import(h.as_ref(), &c)).await.unwrap().unwrap_err();
    assert_eq!(err, JobError::Cancelled);
    assert_eq!(meeting_count(&host), 0);
    assert_eq!(mock.count(), 0, "cancelled before anything was sent");
    assert!(host.saved_audio.lock().unwrap().is_empty());
}

#[tokio::test(flavor = "multi_thread")]
async fn a_local_job_is_told_to_make_way_when_a_meeting_is_live() {
    let host = Arc::new(FakeHost::new("yield", Some(&serve(|_, _| Reply::json(200, "{}")).await)));
    let file = host.dir.join("a.wav");
    write_tone(&file, 2.0);
    // A local provider: the check sees the live meeting and stops the job with a yield.
    let (c, _, live, _) = ctx(job_for(&host, params(&file, "whisper_cpp"), "whisper_cpp"));
    live.store(true, Ordering::SeqCst);
    let h = host.clone();
    let err = tokio::task::spawn_blocking(move || run_import(h.as_ref(), &c)).await.unwrap().unwrap_err();
    assert_eq!(err, JobError::Yield);
    assert_eq!(meeting_count(&host), 0);
}

#[test]
fn tidy_orders_lines_drops_empty_ones_and_forgets_speakers_the_provider_did_not_give() {
    let line = |start, end, text: &str, speaker| FileSegment { start_ms: start, end_ms: end, text: text.to_string(), speaker };
    let lines = vec![line(5000, 4000, " Later ", Some(2)), line(0, 1000, "First", Some(1)), line(2000, 3000, "   ", Some(1))];
    let kept = tidy(lines.clone(), true);
    assert_eq!(kept.iter().map(|l| (l.start_ms, l.end_ms, l.text.as_str(), l.speaker)).collect::<Vec<_>>(), [(0, 1000, "First", Some(1)), (5000, 5000, "Later", Some(2))]);
    assert!(tidy(lines, false).iter().all(|l| l.speaker.is_none()));
}

#[test]
fn a_job_with_unreadable_settings_says_so() {
    let host = FakeHost::new("badparams", None);
    let job = job_for(&host, serde_json::json!({ "nonsense": true }), "deepgram");
    let (c, ..) = ctx(job);
    let rt = tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap();
    let _guard = rt.enter();
    let JobError::Failed(m) = run_import(&host, &c).unwrap_err() else { panic!() };
    assert_eq!(m.code, "import.jobSettings");
    assert!(m.message.contains("settings could not be read"), "{m}");
}
