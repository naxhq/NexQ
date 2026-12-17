use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;

use super::*;
use crate::diarize::pipeline::test_support::{silence, tone, LevelVad, ToneEmbedder};
use crate::jobs::store::{self, JobKind};

const START: &str = "2026-03-14T15:00:00+00:00";

fn start_ms() -> i64 {
    crate::live_common::parse_start_ms(START).unwrap()
}

/// Two voices that take turns, 7 s each, three times each: A (200 Hz) and B (500 Hz).
/// Seconds into the audio where each stretch begins.
const A1: i64 = 500;
const B1: i64 = 9_000;
const A2: i64 = 17_500;
const B2: i64 = 26_000;

fn two_voice_audio() -> Vec<i16> {
    let parts = [silence(0.5), tone(200.0, 7.0), silence(1.5), tone(500.0, 7.0), silence(1.5), tone(200.0, 7.0), silence(1.5), tone(500.0, 7.0), silence(1.0)];
    parts.concat().iter().map(|x| (x * 32767.0) as i16).collect()
}

fn mixed(samples: Vec<i16>) -> RecordingPcm {
    RecordingPcm { sample_rate: 16_000, layout: RecordingLayout::Mixed, channels: vec![samples] }
}

struct FakeHost {
    db: Arc<Mutex<Connection>>,
    pcm: RecordingPcm,
    memory: AtomicBool,
    /// How many times people were forgotten (the job notes it at its start).
    forgotten: std::sync::atomic::AtomicU64,
    /// While the model loads (the job is running): the switch is turned off / people are forgotten.
    switch_off_during: bool,
    forget_during: bool,
    /// The meeting is deleted while the job listens.
    delete_meeting_during: bool,
    /// Set by the host's analysis, as a user cancelling in the middle of it would.
    cancel_during: Option<Arc<AtomicBool>>,
    finished: Mutex<Vec<Outcome>>,
    decoded: Mutex<usize>,
}

impl FakeHost {
    fn new(pcm: RecordingPcm, memory: bool) -> Self {
        Self { db: Arc::new(Mutex::new(crate::workspace::test_support::memory_db())), pcm, memory: AtomicBool::new(memory), forgotten: Default::default(), switch_off_during: false, forget_during: false, delete_meeting_during: false, cancel_during: None, finished: Mutex::new(Vec::new()), decoded: Mutex::new(0) }
    }
}

impl SpeakersHost for FakeHost {
    fn db(&self) -> Arc<dyn JobDb> {
        self.db.clone()
    }
    fn decode(&self, _path: &Path) -> Result<RecordingPcm, String> {
        *self.decoded.lock().unwrap() += 1;
        Ok(self.pcm.clone())
    }
    fn embedder(&self) -> Result<Box<dyn Embed>, UserError> {
        if let Some(flag) = &self.cancel_during {
            flag.store(true, Ordering::SeqCst);
        }
        if self.switch_off_during {
            self.memory.store(false, Ordering::SeqCst);
        }
        if self.forget_during {
            self.forgotten.fetch_add(1, Ordering::SeqCst);
        }
        if self.delete_meeting_during {
            self.db.lock().unwrap().execute("DELETE FROM meetings WHERE id = 'm1'", []).unwrap();
        }
        Ok(Box::new(ToneEmbedder))
    }
    fn vad(&self) -> Box<dyn Vad> {
        Box::new(LevelVad)
    }
    fn memory_on(&self) -> bool {
        self.memory.load(Ordering::SeqCst)
    }
    fn forget_generation(&self) -> u64 {
        self.forgotten.load(Ordering::SeqCst)
    }
    fn finished(&self, outcome: &Outcome) {
        self.finished.lock().unwrap().push(outcome.clone());
    }
}

/// A saved line: (id, text, speaker, tag, seconds-into-audio stamp in ms, source of stamp is the meeting's).
struct L(&'static str, &'static str, &'static str, Option<&'static str>, i64);

const WORDS: &str = "this is what the person said at that time in the meeting today";

fn meeting(host: &FakeHost, dir: &str, source: &str, mode: &str, lines: &[L]) -> String {
    let dir = std::env::temp_dir().join(format!("nexq-past-{dir}-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    let file = dir.join("m1.ogg");
    std::fs::write(&file, b"x").unwrap();
    let conn = host.db.lock().unwrap();
    conn.execute(
        "INSERT INTO meetings (id, title, start_time, recording_path, recording_offset_ms, audio_mode) VALUES ('m1', 'Planning', ?1, ?2, 0, ?3)",
        params![START, file.to_string_lossy().to_string(), mode],
    )
    .unwrap();
    let version = transcript_versions::create_initial(&conn, "m1", source).unwrap().unwrap();
    for L(id, text, speaker, tag, at) in lines {
        let speaker_id = if *speaker == "User" { "you".to_string() } else if mode == "in_person" { tag.and_then(crate::stt::provider::diarized_speaker_id).unwrap_or("speaker_0".into()) } else { "them".to_string() };
        conn.execute(
            "INSERT INTO transcript_segments (id, meeting_id, text, speaker, speaker_id, speaker_tag, timestamp_ms, is_final, created_at, version_id)
             VALUES (?1, 'm1', ?2, ?3, ?4, ?5, ?6, 1, 't', ?7)",
            params![id, format!("{text} {WORDS}"), speaker, speaker_id, tag, start_ms() + at, version],
        )
        .unwrap();
    }
    version
}

fn row(host: &FakeHost, key: &str, name: &str) {
    host.db
        .lock()
        .unwrap()
        .execute("INSERT INTO meeting_speakers (id, meeting_id, speaker_id, display_name, source) VALUES (?1, 'm1', ?2, ?3, 'remote_tag')", params![format!("row-{key}"), key, name])
        .unwrap();
}

fn job_ctx(host: &FakeHost, cancel: Arc<AtomicBool>, base: Option<&str>) -> JobCtx {
    let params = serde_json::to_value(SpeakersParams { meeting_id: "m1".into(), title: "Planning".into(), base_version_id: base.map(str::to_string), recognize: false }).unwrap();
    let job = store::enqueue(&host.db.lock().unwrap(), JobKind::Speakers, Some(PROVIDER), &params).unwrap();
    JobCtx::for_test(job, cancel, Arc::new(AtomicBool::new(false)), Arc::new(Mutex::new(Vec::new())))
}

fn run(host: &FakeHost) -> Result<String, JobError> {
    run_speakers(host, &job_ctx(host, Arc::new(AtomicBool::new(false)), None))
}

fn versions(host: &FakeHost) -> Vec<transcript_versions::Version> {
    transcript_versions::list(&host.db.lock().unwrap(), "m1").unwrap()
}

fn new_version(host: &FakeHost) -> transcript_versions::Version {
    versions(host).into_iter().find(|v| v.provider.as_deref() == Some(PROVIDER)).expect("a version was made")
}

/// (id, speaker, tag) of the lines of a version, in time order.
fn tags(host: &FakeHost, version: &str) -> Vec<(String, String, Option<String>)> {
    let conn = host.db.lock().unwrap();
    let mut stmt = conn.prepare("SELECT id, speaker, speaker_tag FROM transcript_segments WHERE version_id = ?1 ORDER BY timestamp_ms, id").unwrap();
    stmt.query_map(params![version], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?))).unwrap().collect::<Result<_, _>>().unwrap()
}

fn tag_list(host: &FakeHost, version: &str) -> Vec<Option<String>> {
    tags(host, version).into_iter().map(|t| t.2).collect()
}

fn s(tag: &str) -> Option<String> {
    Some(tag.to_string())
}

fn four_lines(tag: Option<&'static str>) -> Vec<L> {
    vec![L("a1", "A one", "Them", tag, A1), L("b1", "B one", "Them", tag, B1), L("a2", "A two", "Them", tag, A2), L("b2", "B two", "Them", tag, B2)]
}

fn prints(host: &FakeHost) -> Vec<String> {
    memory::meeting_prints(&host.db.lock().unwrap(), "m1").unwrap().into_keys().collect()
}

fn names(host: &FakeHost) -> Vec<(String, String)> {
    let conn = host.db.lock().unwrap();
    let mut stmt = conn.prepare("SELECT speaker_id, display_name FROM meeting_speakers WHERE meeting_id = 'm1' ORDER BY speaker_id").unwrap();
    stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?))).unwrap().collect::<Result<_, _>>().unwrap()
}

// ---------------------------------------------------------------- finding speakers

#[test]
fn an_import_with_one_speaker_gets_two_and_the_old_transcript_is_kept() {
    let host = FakeHost::new(mixed(two_voice_audio()), false);
    let base = meeting(&host, "import", "import", "online", &four_lines(Some("S1")));
    row(&host, "them:S1", "Speaker");
    transcript_versions::mark_imported(&host.db.lock().unwrap(), "m1").unwrap();
    assert_eq!(run(&host), Ok("m1".to_string()));

    let all = versions(&host);
    assert_eq!(all.len(), 2);
    let found = new_version(&host);
    assert_eq!(found.label, LABEL_FOUND);
    assert!(found.is_active, "it was made from the version in use, so it is the one in use");
    assert_eq!(tag_list(&host, &found.id), [s("S1"), s("S2"), s("S1"), s("S2")]);
    // Going back: the first transcript is as it was.
    assert_eq!(tag_list(&host, &base), [s("S1"), s("S1"), s("S1"), s("S1")]);
    transcript_versions::set_active(&host.db.lock().unwrap(), "m1", &base).unwrap();
    assert_eq!(transcript_versions::active_id(&host.db.lock().unwrap(), "m1"), Some(base.clone()));
    // The rows follow the version in use: back to the first transcript the lone "Speaker" is as it was and the
    // empty row of the second speaker is gone; forward again, the two speakers are back.
    assert_eq!(names(&host), [("them:S1".into(), "Speaker".into())]);
    transcript_versions::set_active(&host.db.lock().unwrap(), "m1", &found.id).unwrap();
    assert_eq!(names(&host), [("them:S1".into(), "Speaker 1".into()), ("them:S2".into(), "Speaker 2".into())]);
    let outcome = host.finished.lock().unwrap().pop().unwrap();
    assert_eq!((outcome.kind, outcome.speakers, outcome.lines), (Kind::NewVersion, 2, 2));
}

#[test]
fn going_back_to_the_first_transcript_keeps_what_the_person_named() {
    let host = FakeHost::new(mixed(two_voice_audio()), false);
    let base = meeting(&host, "revert-named", "import", "online", &four_lines(Some("S1")));
    row(&host, "them:S1", "Speaker");
    run(&host).unwrap();
    let found = new_version(&host);
    // The person names the second speaker in the new transcript.
    host.db.lock().unwrap().execute("UPDATE meeting_speakers SET display_name = 'Dana' WHERE speaker_id = 'them:S2'", []).unwrap();
    transcript_versions::set_active(&host.db.lock().unwrap(), "m1", &base).unwrap();
    assert_eq!(names(&host), [("them:S1".into(), "Speaker".into()), ("them:S2".into(), "Dana".into())], "a named speaker is never dropped");
    // A switch between versions this job did not make leaves the rows alone.
    let other = transcript_versions::add_copy(
        &host.db.lock().unwrap(),
        &NewVersion { meeting_id: "m1", label: "Again", provider: Some("whisper"), model: None, language: None },
        &base,
        false,
        &HashMap::new(),
    )
    .unwrap();
    transcript_versions::set_active(&host.db.lock().unwrap(), "m1", &other).unwrap();
    host.db.lock().unwrap().execute("UPDATE meeting_speakers SET display_name = 'Speaker 1' WHERE speaker_id = 'them:S1'", []).unwrap();
    transcript_versions::set_active(&host.db.lock().unwrap(), "m1", &base).unwrap();
    assert_eq!(names(&host)[0], ("them:S1".into(), "Speaker 1".into()));
    let _ = found;
}

#[test]
fn going_back_leaves_a_numbered_lone_speaker_of_a_live_meeting_as_it_was() {
    let host = FakeHost::new(mixed(two_voice_audio()), false);
    let base = meeting(&host, "revert-live", "live", "online", &four_lines(Some("S1")));
    row(&host, "them:S1", "Speaker 1");
    run(&host).unwrap();
    assert_eq!(names(&host).len(), 2);
    transcript_versions::set_active(&host.db.lock().unwrap(), "m1", &base).unwrap();
    assert_eq!(names(&host), [("them:S1".into(), "Speaker 1".into())], "the empty second row goes; the name was never 'Speaker'");
}

#[test]
fn memory_stores_voices_and_names_remembered_people_only_when_it_is_on() {
    for on in [false, true] {
        let host = FakeHost::new(mixed(two_voice_audio()), on);
        meeting(&host, "memory", "import", "online", &four_lines(Some("S1")));
        // A remembered person whose voice is A's: the same vector the tone embedder gives 200 Hz.
        let ana = {
            let conn = host.db.lock().unwrap();
            let person = memory::create_person(&conn, "Ana", None).unwrap();
            let angle = 80.0f32.to_radians();
            memory::add_positive(&conn, &person.id, None, &Voiceprint { embedding: vec![angle.cos(), angle.sin(), 0.0, 0.0], seconds: 30.0 }).unwrap();
            person
        };
        run(&host).unwrap();
        if on {
            assert_eq!(prints(&host), ["them:S1", "them:S2"]);
            assert_eq!(names(&host), [("them:S1".into(), "Ana".into()), ("them:S2".into(), "Speaker 2".into())], "A is Ana, B stays a number");
            let linked: Option<String> = host.db.lock().unwrap().query_row("SELECT person_id FROM meeting_speakers WHERE speaker_id = 'them:S1'", [], |r| r.get(0)).unwrap();
            assert_eq!(linked, Some(ana.id));
        } else {
            assert!(prints(&host).is_empty(), "nothing is stored with the switch off");
            assert_eq!(names(&host), [("them:S1".into(), "Speaker 1".into()), ("them:S2".into(), "Speaker 2".into())]);
        }
    }
}

#[test]
fn lines_of_you_and_lines_the_person_gave_another_speaker_are_never_touched() {
    let host = FakeHost::new(mixed(two_voice_audio()), false);
    let mut lines = four_lines(None);
    lines.push(L("you", "You say something", "User", None, B1 + 500));
    lines.push(L("b3", "B three", "Them", None, B2 + 3_000));
    let base = meeting(&host, "mine", "import", "online", &lines);
    // The person gave b1 to somebody else and fixed the text of a2.
    host.db.lock().unwrap().execute("UPDATE transcript_segments SET edited_speaker = 'Dana' WHERE id = 'b1'", []).unwrap();
    host.db.lock().unwrap().execute("UPDATE transcript_segments SET edited_text = 'fixed text' WHERE id = 'a2'", []).unwrap();
    host.db.lock().unwrap().execute("UPDATE transcript_segments SET hidden = 1 WHERE id = 'b3'", []).unwrap();
    run(&host).unwrap();
    let found = new_version(&host);
    let conn = host.db.lock().unwrap();
    let get = |id: &str| -> (Option<String>, Option<String>, Option<String>, i64) {
        conn.query_row(
            "SELECT speaker_tag, edited_speaker, edited_text, hidden FROM transcript_segments WHERE version_id = ?1 AND timestamp_ms = (SELECT timestamp_ms FROM transcript_segments WHERE id = ?2)",
            params![found.id, id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
        )
        .unwrap()
    };
    assert_eq!(get("you").0, None, "the user's own line");
    let (tag, edited, _, _) = get("b1");
    assert_eq!((tag, edited), (None, Some("Dana".to_string())), "the person's choice stays, and carries over");
    assert_eq!(get("a2").2.as_deref(), Some("fixed text"), "text edits carry over");
    assert_eq!(get("b3").3, 1, "hidden lines stay hidden");
    assert_eq!(get("b2").0, s("S2"));
    assert_eq!(get("a1").0, Some("S1".to_string()));
    // Nothing of the first version moved.
    drop(conn);
    assert!(tag_list(&host, &base).iter().all(Option::is_none));
}

#[test]
fn a_line_the_person_gave_to_another_person_of_the_meeting_is_left_alone_and_carries_over() {
    let host = FakeHost::new(mixed(two_voice_audio()), false);
    let base = meeting(&host, "given", "import", "online", &four_lines(None));
    // The person gave b1 to the speaker "them:S1".
    host.db.lock().unwrap().execute("UPDATE transcript_segments SET edited_speaker_key = 'them:S1' WHERE id = 'b1'", []).unwrap();
    {
        let conn = host.db.lock().unwrap();
        let facts = load_facts(&conn, "m1", Some(&base)).unwrap();
        let ids: Vec<&str> = facts.candidates().iter().map(|l| l.id.as_str()).collect();
        assert!(!ids.contains(&"b1") && ids.contains(&"b2"), "{ids:?}");
        assert!(facts.lines.iter().find(|l| l.id == "b1").unwrap().edited_speaker, "it counts as set by hand");
    }
    run(&host).unwrap();
    let found = new_version(&host);
    let conn = host.db.lock().unwrap();
    let get = |id: &str| -> (Option<String>, Option<String>) {
        conn.query_row(
            "SELECT speaker_tag, edited_speaker_key FROM transcript_segments WHERE version_id = ?1 AND timestamp_ms = (SELECT timestamp_ms FROM transcript_segments WHERE id = ?2)",
            params![found.id, id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .unwrap()
    };
    assert_eq!(get("b1"), (None, s("them:S1")), "no voice put a speaker on it, and the person's choice carried over");
    assert!(get("b2").0.is_some(), "the lines nobody touched were still told apart");
    assert_eq!(get("b2").1, None);
}

#[test]
fn a_speaker_the_person_named_keeps_its_lines_and_its_number() {
    let host = FakeHost::new(mixed(two_voice_audio()), false);
    // A live meeting with a local engine: nothing tagged except what the person named Alice (S1).
    let lines = vec![L("al", "Alice says", "Them", Some("S1"), 30_000), L("a1", "A one", "Them", None, A1 + 8_000), L("b1", "B one", "Them", None, B1 + 8_000)];
    meeting(&host, "named", "import", "online", &lines);
    row(&host, "them:S1", "Alice");
    run(&host).unwrap();
    let found = new_version(&host);
    let by_id: HashMap<String, Option<String>> = tags(&host, &found.id).into_iter().map(|t| (t.0, t.2)).collect();
    // Alice's line is not moved, and her S1 is not taken by a new speaker.
    let alice_tag: Option<String> = host.db.lock().unwrap().query_row("SELECT speaker_tag FROM transcript_segments WHERE version_id = ?1 AND text LIKE 'Alice says%'", params![found.id], |r| r.get(0)).unwrap();
    assert_eq!(alice_tag, s("S1"));
    assert!(by_id.values().filter_map(|t| t.as_deref()).all(|t| t == "S1" || t == "S2" || t == "S3"));
    let new_tags: Vec<String> = tags(&host, &found.id).into_iter().filter(|t| t.2.as_deref() != Some("S1")).filter_map(|t| t.2).collect();
    assert!(!new_tags.is_empty() && new_tags.iter().all(|t| t != "S1"));
    assert_eq!(names(&host).iter().find(|n| n.0 == "them:S1").unwrap().1, "Alice");
}

#[test]
fn when_every_line_belongs_to_a_named_speaker_nothing_is_made() {
    let host = FakeHost::new(mixed(two_voice_audio()), false);
    meeting(&host, "allnamed", "import", "online", &four_lines(Some("S1")));
    row(&host, "them:S1", "Alice");
    assert_eq!(run(&host), Ok("m1".to_string()));
    assert_eq!(versions(&host).len(), 1, "no empty version");
    assert_eq!(*host.decoded.lock().unwrap(), 0, "the recording is not even read");
    assert_eq!(host.finished.lock().unwrap().last().unwrap().kind, Kind::NothingToChange);
}

#[test]
fn one_voice_in_the_recording_makes_no_new_version() {
    let one: Vec<i16> = [silence(0.5), tone(200.0, 7.0), silence(2.0), tone(200.0, 7.0), silence(1.0)].concat().iter().map(|x| (x * 32767.0) as i16).collect();
    let host = FakeHost::new(mixed(one), false);
    meeting(&host, "one", "import", "online", &[L("a", "A", "Them", Some("S1"), A1), L("b", "B", "Them", Some("S1"), 10_000)]);
    run(&host).unwrap();
    assert_eq!(versions(&host).len(), 1);
    assert_eq!(host.finished.lock().unwrap().last().unwrap().kind, Kind::SingleSpeaker);
}

#[test]
fn a_live_meeting_with_a_local_engine_is_placed_by_estimated_windows_and_unclear_lines_stay() {
    let host = FakeHost::new(mixed(two_voice_audio()), false);
    // Stamps are when each line was handed over: a pause after the speech ended (A's first stretch ends at 7.5 s).
    let lines = vec![
        L("a1", "short", "Them", None, A1 + 7_000 + 700 + 200),
        L("b1", "short", "Them", None, B1 + 7_000 + 700 + 200),
        // Handed over in the silence long after the speech: its estimated window holds no speech.
        L("far", "short", "Them", None, 60_000),
    ];
    // "short words": a line of few words has a window of 1 s before its stamp.
    let base = meeting(&host, "live", "live", "online", &lines);
    host.db.lock().unwrap().execute("UPDATE transcript_segments SET text = 'ok yes' WHERE version_id = ?1", params![base]).unwrap();
    run(&host).unwrap();
    let found = new_version(&host);
    let t = tag_list(&host, &found.id);
    assert_eq!(t[0], s("S1"));
    assert_eq!(t[1], s("S2"));
    assert_eq!(t[2], None, "no clear speech under it: unchanged");
}

#[test]
fn an_in_person_meeting_uses_the_room_and_sets_the_speaker_ids() {
    // The room is stored as one track on channel 0 of a recording that has a second, silent channel.
    let pcm = RecordingPcm { sample_rate: 16_000, layout: RecordingLayout::Mixed, channels: vec![two_voice_audio()] };
    let host = FakeHost::new(pcm, false);
    meeting(&host, "room", "import", "in_person", &four_lines(None));
    run(&host).unwrap();
    let found = new_version(&host);
    let conn = host.db.lock().unwrap();
    let ids: Vec<(Option<String>, Option<String>)> = {
        let mut stmt = conn.prepare("SELECT speaker_tag, speaker_id FROM transcript_segments WHERE version_id = ?1 ORDER BY timestamp_ms").unwrap();
        stmt.query_map(params![found.id], |r| Ok((r.get(0)?, r.get(1)?))).unwrap().collect::<Result<_, _>>().unwrap()
    };
    assert_eq!(ids[0], (s("S1"), Some("speaker_0".to_string())));
    assert_eq!(ids[1], (s("S2"), Some("speaker_1".to_string())));
    drop(conn);
    assert_eq!(names(&host), [("speaker_0".into(), "Speaker 1".into()), ("speaker_1".into(), "Speaker 2".into())]);
}

// ---------------------------------------------------------------- a meeting that has speakers

#[test]
fn a_meeting_that_has_speakers_from_a_service_keeps_them_and_only_stores_voices_with_memory_on() {
    let tagged = vec![L("a1", "A one", "Them", Some("S1"), A1), L("b1", "B one", "Them", Some("S2"), B1), L("a2", "A two", "Them", Some("S1"), A2), L("b2", "B two", "Them", Some("S2"), B2)];
    // Memory off: nothing to do, and nothing is read.
    let off = FakeHost::new(mixed(two_voice_audio()), false);
    meeting(&off, "dg-off", "import", "online", &tagged);
    run(&off).unwrap();
    assert_eq!((versions(&off).len(), *off.decoded.lock().unwrap(), prints(&off).len()), (1, 0, 0));
    assert_eq!(off.finished.lock().unwrap().last().unwrap().kind, Kind::NothingToChange);
    // Memory on: the tags stand, no version is made, each tag has a voice.
    let on = FakeHost::new(mixed(two_voice_audio()), true);
    let base = meeting(&on, "dg-on", "import", "online", &tagged);
    run(&on).unwrap();
    assert_eq!(versions(&on).len(), 1, "no new version");
    assert_eq!(tag_list(&on, &base), [s("S1"), s("S2"), s("S1"), s("S2")]);
    assert_eq!(prints(&on), ["them:S1", "them:S2"]);
    assert_eq!(on.finished.lock().unwrap().last().unwrap().kind, Kind::Voices);
}

#[test]
fn voices_of_a_tagged_meeting_are_matched_with_remembered_people() {
    let tagged = vec![L("a1", "A one", "Them", Some("S1"), A1), L("b1", "B one", "Them", Some("S2"), B1), L("a2", "A two", "Them", Some("S1"), A2), L("b2", "B two", "Them", Some("S2"), B2)];
    let host = FakeHost::new(mixed(two_voice_audio()), true);
    meeting(&host, "dg-match", "import", "online", &tagged);
    {
        let conn = host.db.lock().unwrap();
        let bo = memory::create_person(&conn, "Bo", None).unwrap();
        let angle = 200.0f32.to_radians();
        memory::add_positive(&conn, &bo.id, None, &Voiceprint { embedding: vec![angle.cos(), angle.sin(), 0.0, 0.0], seconds: 30.0 }).unwrap();
    }
    run(&host).unwrap();
    assert_eq!(names(&host).iter().find(|n| n.0 == "them:S2").map(|n| n.1.as_str()), Some("Bo"));
}

#[test]
fn find_speakers_never_makes_people_from_a_named_speaker_of_the_meeting() {
    let host = FakeHost::new(mixed(two_voice_audio()), true);
    // As in `a_speaker_the_person_named_keeps_its_lines_and_its_number`: Alice is S1, the rest has no speaker.
    let lines = vec![L("al", "Alice says", "Them", Some("S1"), 30_000), L("a1", "A one", "Them", None, A1 + 8_000), L("b1", "B one", "Them", None, B1 + 8_000)];
    meeting(&host, "find-forgotten", "import", "online", &lines);
    row(&host, "them:S1", "Alice");
    memory::forget_everyone(&host.db.lock().unwrap()).unwrap();
    run(&host).unwrap();
    assert!(!prints(&host).is_empty(), "the pass ran and stored voices");
    assert_eq!(people_and_prints(&host), (0, 0), "the name Alice makes nobody");
}

/// Rows the person named, no people: what a meeting looks like after "Forget everyone" (the names stay on it).
fn named_after_forgetting(host: &FakeHost) {
    row(host, "them:S1", "Alice");
    row(host, "them:S2", "Bob");
    memory::forget_everyone(&host.db.lock().unwrap()).unwrap();
}

fn people_and_prints(host: &FakeHost) -> (usize, i64) {
    let people = memory::list_people(&host.db.lock().unwrap()).unwrap();
    (people.len(), people.iter().map(|p| p.positive_prints).sum())
}

#[test]
fn match_voices_never_makes_people_from_the_names_on_the_meeting() {
    let tagged = vec![L("a1", "A one", "Them", Some("S1"), A1), L("b1", "B one", "Them", Some("S2"), B1), L("a2", "A two", "Them", Some("S1"), A2), L("b2", "B two", "Them", Some("S2"), B2)];
    let host = FakeHost::new(mixed(two_voice_audio()), true);
    meeting(&host, "dg-forgotten", "import", "online", &tagged);
    named_after_forgetting(&host);
    run(&host).unwrap();
    assert_eq!(prints(&host), ["them:S1", "them:S2"], "the voices are stored for this meeting");
    assert_eq!(people_and_prints(&host), (0, 0), "but nobody is remembered again, and no voice teaches a person");
    assert_eq!(names(&host), [("them:S1".into(), "Alice".into()), ("them:S2".into(), "Bob".into())], "the names stay");
}

// ---------------------------------------------------------------- stopping and refusing

#[test]
fn a_cancelled_job_makes_nothing() {
    let cancel = Arc::new(AtomicBool::new(false));
    let mut host = FakeHost::new(mixed(two_voice_audio()), true);
    host.cancel_during = Some(cancel.clone());
    meeting(&host, "cancel", "import", "online", &four_lines(Some("S1")));
    let ctx = job_ctx(&host, cancel, None);
    assert_eq!(run_speakers(&host, &ctx), Err(JobError::Cancelled));
    assert_eq!(versions(&host).len(), 1);
    assert!(prints(&host).is_empty());
    assert!(host.finished.lock().unwrap().is_empty());
}

#[test]
fn a_meeting_without_its_recording_says_why() {
    let host = FakeHost::new(mixed(two_voice_audio()), false);
    meeting(&host, "gone", "import", "online", &four_lines(Some("S1")));
    host.db.lock().unwrap().execute("UPDATE meetings SET recording_path = '/no/such/file.ogg'", []).unwrap();
    match run(&host) {
        Err(JobError::Failed(e)) => assert_eq!(e.code, "speakers.recordingGone"),
        other => panic!("{other:?}"),
    }
    host.db.lock().unwrap().execute("UPDATE meetings SET recording_path = NULL", []).unwrap();
    match run(&host) {
        Err(JobError::Failed(e)) => assert_eq!(e.code, "speakers.noRecording"),
        other => panic!("{other:?}"),
    }
}

#[test]
fn the_track_is_the_other_side_of_a_split_recording_and_the_room_of_an_in_person_one() {
    let them = two_voice_audio();
    let split = RecordingPcm { sample_rate: 16_000, layout: RecordingLayout::Split, channels: vec![vec![9_000; them.len()], them.clone()] };
    let track = pick_track(&split, false).unwrap();
    assert_eq!(track.len(), them.len());
    assert!(track[100].abs() < 0.01 && track.iter().any(|x| x.abs() > 0.2), "channel 1, not the constant channel 0");
    // In person the room is channel 0 of a recording that has a silent channel 1.
    let room = RecordingPcm { sample_rate: 16_000, layout: RecordingLayout::Split, channels: vec![them.clone(), vec![0; them.len()]] };
    assert!(pick_track(&room, true).unwrap().iter().any(|x| x.abs() > 0.2));
    assert_eq!(pick_track(&room, false).unwrap_err().code, "speakers.noSpeech", "online, a silent other side has nothing to tell apart");
    assert!(pick_track(&mixed(them), false).is_ok());
}

#[test]
fn a_version_this_job_made_remembers_how_its_times_relate_to_the_audio() {
    assert_eq!(timing_of("live", None, None), Timing::Emit);
    assert_eq!(timing_of("import", None, None), Timing::Exact);
    assert_eq!(timing_of("retranscribe", Some("whisper_cpp"), None), Timing::Exact);
    assert_eq!(timing_of("retranscribe", Some(PROVIDER), Some("emit")), Timing::Emit);
    assert_eq!(timing_of("retranscribe", Some(PROVIDER), Some("exact")), Timing::Exact);
}

#[test]
fn the_job_is_queued_as_a_local_one_so_it_waits_for_a_live_meeting() {
    use crate::jobs::store::{is_local_live_engine, is_local_provider};
    assert!(is_local_provider(Some(PROVIDER)));
    assert!(!is_local_live_engine(Some(PROVIDER)), "it is not a speech engine that shares the PC with the live labeller");
    assert_eq!(JobKind::from_db("speakers"), Some(JobKind::Speakers));
}

// ---------------------------------------------------------------- recognize people

fn recognize_ctx(host: &FakeHost, cancel: Arc<AtomicBool>) -> JobCtx {
    let params = serde_json::to_value(SpeakersParams { meeting_id: "m1".into(), title: "Planning".into(), base_version_id: None, recognize: true }).unwrap();
    let job = store::enqueue(&host.db.lock().unwrap(), JobKind::Speakers, Some(PROVIDER), &params).unwrap();
    JobCtx::for_test(job, cancel, Arc::new(AtomicBool::new(false)), Arc::new(Mutex::new(Vec::new())))
}

fn recognize(host: &FakeHost) -> Result<String, JobError> {
    run_speakers(host, &recognize_ctx(host, Arc::new(AtomicBool::new(false))))
}

fn last_outcome(host: &FakeHost) -> Outcome {
    host.finished.lock().unwrap().last().cloned().expect("the job ended with a result")
}

fn tagged_lines() -> Vec<L> {
    vec![L("a1", "A one", "Them", Some("S1"), A1), L("b1", "B one", "Them", Some("S2"), B1), L("a2", "A two", "Them", Some("S1"), A2), L("b2", "B two", "Them", Some("S2"), B2)]
}

/// A person whose voice is the one the tone embedder gives `angle` (80 degrees is the 200 Hz voice A, 200 is B).
fn person_at(host: &FakeHost, name: &str, angle: f32) -> memory::Person {
    let conn = host.db.lock().unwrap();
    let person = memory::create_person(&conn, name, None).unwrap();
    let a = angle.to_radians();
    memory::add_positive(&conn, &person.id, None, &Voiceprint { embedding: vec![a.cos(), a.sin(), 0.0, 0.0], seconds: 30.0 }).unwrap();
    person
}

fn put_print(host: &FakeHost, key: &str, angle: f32) {
    let a = angle.to_radians();
    memory::store_meeting_prints(&host.db.lock().unwrap(), "m1", &BTreeMap::from([(key.to_string(), Voiceprint { embedding: vec![a.cos(), a.sin(), 0.0, 0.0], seconds: 30.0 })])).unwrap();
}

fn linked(host: &FakeHost, key: &str) -> (Option<String>, Option<String>) {
    host.db
        .lock()
        .unwrap()
        .query_row("SELECT person_id, suggested_person_id FROM meeting_speakers WHERE meeting_id = 'm1' AND speaker_id = ?1", params![key], |r| Ok((r.get(0)?, r.get(1)?)))
        .unwrap()
}

#[test]
fn old_job_settings_without_the_recognize_flag_still_read() {
    let old: SpeakersParams = serde_json::from_str(r#"{"meeting_id":"m1","title":"T"}"#).unwrap();
    assert!(!old.recognize);
}

/// Enough words for a line to last until the next one starts (the window is about 13 s).
const TALK: &str = "alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho sigma tau upsilon";

/// The two voices take turns, every line long enough to cover its whole turn.
fn talky_lines() -> Vec<L> {
    vec![L("a1", TALK, "Them", Some("S1"), A1), L("b1", TALK, "Them", Some("S2"), B1), L("a2", TALK, "Them", Some("S1"), A2), L("b2", TALK, "Them", Some("S2"), B2)]
}

fn people_count(host: &FakeHost) -> i64 {
    host.db.lock().unwrap().query_row("SELECT COUNT(*) FROM people", [], |r| r.get(0)).unwrap()
}

fn print_count(host: &FakeHost) -> i64 {
    let conn = host.db.lock().unwrap();
    let ids: Vec<String> = conn.prepare("SELECT id FROM people").unwrap().query_map([], |r| r.get(0)).unwrap().collect::<Result<_, _>>().unwrap();
    ids.iter().map(|id| memory::positive_print_count(&conn, id).unwrap()).sum()
}

/// The reason a speaker has no voice, as the job recorded it.
fn no_voice_reason(host: &FakeHost, key: &str) -> Option<String> {
    review::voice_records(&host.db.lock().unwrap(), "m1").unwrap().get(key).and_then(|r| r.reason.as_ref().map(|r| r.code.clone()))
}

#[test]
fn recognize_works_out_the_voices_of_an_import_and_only_proposes() {
    let host = FakeHost::new(mixed(two_voice_audio()), true);
    meeting(&host, "rec-import", "import", "online", &four_lines(Some("S1")));
    let _ana = person_at(&host, "Ana", 80.0);
    let before = (people_count(&host), print_count(&host));
    recognize(&host).unwrap();
    assert_eq!(prints(&host), ["them:S1", "them:S2"]);
    assert_eq!(linked(&host, "them:S1"), (None, None), "the job proposes: nobody is linked or suggested");
    assert_eq!((people_count(&host), print_count(&host)), before, "no person was made and nobody was taught");
    let out = last_outcome(&host);
    assert!(out.recognize && out.review_ready);
    assert_eq!(out.kind, Kind::NewVersion);
    assert_eq!(versions(&host).len(), 2, "the speakers were found, as Find speakers does");
}

#[test]
fn recognize_with_the_switch_off_stores_nothing_and_reads_nothing() {
    let host = FakeHost::new(mixed(two_voice_audio()), false);
    meeting(&host, "rec-off", "import", "online", &four_lines(Some("S1")));
    match recognize(&host) {
        Err(JobError::Failed(e)) => assert_eq!(e.code, "speakers.memoryOff"),
        other => panic!("{other:?}"),
    }
    assert!(prints(&host).is_empty());
    assert_eq!((versions(&host).len(), *host.decoded.lock().unwrap()), (1, 0));
    assert!(host.finished.lock().unwrap().is_empty());
}

#[test]
fn recognize_never_names_links_or_teaches_anybody_and_a_second_run_reads_nothing() {
    let host = FakeHost::new(mixed(two_voice_audio()), true);
    meeting(&host, "rec-named", "import", "online", &talky_lines());
    row(&host, "them:S1", "Alice");
    row(&host, "them:S2", "Speaker 2");
    person_at(&host, "Ana", 80.0);
    person_at(&host, "Bo", 200.0);
    let before = (people_count(&host), print_count(&host));
    recognize(&host).unwrap();
    assert_eq!(prints(&host), ["them:S1", "them:S2"], "Alice's voice is stored too");
    assert_eq!(names(&host), [("them:S1".into(), "Alice".into()), ("them:S2".into(), "Speaker 2".into())], "no speaker was renamed");
    assert_eq!((linked(&host, "them:S1"), linked(&host, "them:S2")), ((None, None), (None, None)));
    assert_eq!((people_count(&host), print_count(&host)), before, "Alice is not a person yet; Ana and Bo learned nothing");
    assert_eq!(versions(&host).len(), 1, "the lines keep their speakers");
    assert_eq!(no_voice_reason(&host, "them:S1"), None, "a voice was read: no reason");

    // Again: every voice is stored and recorded, so the recording is not read again.
    let decoded = *host.decoded.lock().unwrap();
    recognize(&host).unwrap();
    assert_eq!(*host.decoded.lock().unwrap(), decoded);
    assert_eq!((people_count(&host), print_count(&host)), before);
}

#[test]
fn a_speaker_with_too_little_clean_speech_gets_no_voice_and_a_reason() {
    // B talks for 2 s only, each time.
    let parts = [silence(0.5), tone(200.0, 7.0), silence(1.5), tone(500.0, 2.0), silence(1.5), tone(200.0, 7.0), silence(1.5), tone(500.0, 2.0), silence(1.0)];
    let audio: Vec<i16> = parts.concat().iter().map(|x| (x * 32767.0) as i16).collect();
    let host = FakeHost::new(mixed(audio), true);
    let lines = vec![L("a1", TALK, "Them", Some("S1"), 500), L("b1", "B", "Them", Some("S2"), 9_000), L("a2", TALK, "Them", Some("S1"), 12_500), L("b2", "B", "Them", Some("S2"), 21_000)];
    meeting(&host, "rec-short", "import", "online", &lines);
    recognize(&host).unwrap();
    assert_eq!(prints(&host), ["them:S1"]);
    assert_eq!(no_voice_reason(&host, "them:S2").as_deref(), Some("speakers.noVoiceTooLittle"));
    assert_eq!(last_outcome(&host).learned.no_voice, 1);
    // The reason is kept: the next run does not read the recording for it again.
    let decoded = *host.decoded.lock().unwrap();
    recognize(&host).unwrap();
    assert_eq!(*host.decoded.lock().unwrap(), decoded);
}

#[test]
fn an_old_guessed_voice_is_dropped_when_the_clean_read_finds_no_voice_for_it() {
    let parts = [silence(0.5), tone(200.0, 7.0), silence(1.5), tone(500.0, 2.0), silence(1.5), tone(200.0, 7.0), silence(1.5), tone(500.0, 2.0), silence(1.0)];
    let audio: Vec<i16> = parts.concat().iter().map(|x| (x * 32767.0) as i16).collect();
    let host = FakeHost::new(mixed(audio), true);
    let lines = vec![L("a1", TALK, "Them", Some("S1"), 500), L("b1", "B", "Them", Some("S2"), 9_000), L("a2", TALK, "Them", Some("S1"), 12_500), L("b2", "B", "Them", Some("S2"), 21_000)];
    meeting(&host, "rec-old", "import", "online", &lines);
    // An earlier read (from guessed line windows) left a voice for S2; its record is not of the current lines.
    put_print(&host, "them:S2", 80.0);
    review::set_voice_record(&host.db.lock().unwrap(), "m1", "them:S2", "an older transcript", None).unwrap();
    recognize(&host).unwrap();
    assert_eq!(prints(&host), ["them:S1"], "the old voice is gone, it is not shown as this speaker's");
    assert_eq!(no_voice_reason(&host, "them:S2").as_deref(), Some("speakers.noVoiceTooLittle"));
}

/// An online meeting recorded in two channels: the other side on the right (the voices A and B), the user on the left
/// after they stopped, for as long as `mic_seconds`.
fn split_recording(mic_seconds: f32) -> RecordingPcm {
    let to_i16 = |x: &[f32]| -> Vec<i16> { x.iter().map(|v| (v * 32767.0) as i16).collect() };
    let them = two_voice_audio();
    let them_len = them.len();
    let mic_tone = to_i16(&tone(300.0, mic_seconds));
    let mut mic = vec![0i16; them_len];
    mic.extend(&mic_tone);
    let mut them = them;
    them.extend(vec![0i16; mic_tone.len()]);
    RecordingPcm { sample_rate: 16_000, layout: RecordingLayout::Split, channels: vec![mic, them] }
}

/// The meeting was recorded in two channels (the microphone and the other side).
fn mark_split(host: &FakeHost) {
    host.db.lock().unwrap().execute("UPDATE meetings SET recording_layout = 'split'", []).unwrap();
}

fn you_prints(host: &FakeHost) -> i64 {
    memory::positive_print_count(&host.db.lock().unwrap(), memory::YOU_ID).unwrap()
}

#[test]
fn recognize_learns_the_users_own_voice_from_the_microphone_of_an_online_meeting_once() {
    let host = FakeHost::new(split_recording(20.0), true);
    let mut lines = talky_lines();
    lines.push(L("u1", TALK, "User", None, 47_000));
    meeting(&host, "rec-mic", "live", "online", &lines);
    mark_split(&host);
    put_print(&host, "them:S1", 80.0);
    put_print(&host, "them:S2", 200.0);
    recognize(&host).unwrap();
    let out = last_outcome(&host);
    assert!(out.learned.self_updated, "{:?}", out.learned);
    assert_eq!(you_prints(&host), 1);
    // The second run finds the voice already learned from this meeting and does not read the recording again.
    let decoded = *host.decoded.lock().unwrap();
    recognize(&host).unwrap();
    assert_eq!((you_prints(&host), *host.decoded.lock().unwrap()), (1, decoded));
}

#[test]
fn recognize_says_why_the_users_own_voice_was_not_learned() {
    // Two channels but only 4 s of the user, and those are inside the other side's last turn: too little.
    let short = FakeHost::new(split_recording(4.0), true);
    let mut lines = talky_lines();
    lines.push(L("u1", TALK, "User", None, 47_000));
    meeting(&short, "rec-shortmic", "live", "online", &lines);
    mark_split(&short);
    put_print(&short, "them:S1", 80.0);
    put_print(&short, "them:S2", 200.0);
    recognize(&short).unwrap();
    let out = last_outcome(&short);
    assert!(!out.learned.self_updated);
    assert_eq!(out.learned.self_skipped.as_deref(), Some("speakers.youTooLittle"));
    assert_eq!(you_prints(&short), 0);
}

#[test]
fn recognize_learns_the_users_voice_from_the_user_lines_of_a_mixed_recording() {
    // One channel: the user's lines are where the 300 Hz voice talks, after the other side stopped.
    let mut samples = two_voice_audio();
    samples.extend(tone(300.0, 20.0).iter().map(|x| (x * 32767.0) as i16));
    let host = FakeHost::new(mixed(samples), true);
    let mut lines = talky_lines();
    lines.push(L("u1", TALK, "User", None, 47_000));
    meeting(&host, "rec-mixed-you", "live", "online", &lines);
    put_print(&host, "them:S1", 80.0);
    put_print(&host, "them:S2", 200.0);
    recognize(&host).unwrap();
    assert!(last_outcome(&host).learned.self_updated, "{:?}", last_outcome(&host).learned);
    assert_eq!(you_prints(&host), 1);
}

/// A meeting the user speaks in, whose job reads the voices of both sides and the user's own.
fn you_and_them(host: &FakeHost, dir: &str) {
    let mut lines = talky_lines();
    lines.push(L("u1", TALK, "User", None, 47_000));
    meeting(host, dir, "live", "online", &lines);
    mark_split(host);
}

#[test]
fn people_forgotten_while_a_recognize_job_runs_do_not_come_back() {
    let mut host = FakeHost::new(split_recording(20.0), true);
    host.forget_during = true;
    you_and_them(&host, "rec-forget");
    assert!(matches!(recognize(&host), Err(JobError::Cancelled)));
    assert_eq!((people_count(&host), you_prints(&host), prints(&host).len()), (0, 0, 0), "no You, no voice, no record was written");
    assert!(host.finished.lock().unwrap().is_empty(), "no result for the windows to review");
}

#[test]
fn turning_speaker_memory_off_while_a_recognize_job_runs_stops_its_writes() {
    let mut host = FakeHost::new(split_recording(20.0), true);
    host.switch_off_during = true;
    you_and_them(&host, "rec-off-during");
    match recognize(&host) {
        Err(JobError::Failed(e)) => assert_eq!(e.code, "speakers.memoryOff"),
        other => panic!("{other:?}"),
    }
    assert_eq!((people_count(&host), you_prints(&host), prints(&host).len()), (0, 0, 0));
}

#[test]
fn a_recognize_job_that_cannot_store_what_it_read_fails_instead_of_offering_a_review() {
    let mut host = FakeHost::new(split_recording(20.0), true);
    host.delete_meeting_during = true;
    you_and_them(&host, "rec-store-fails");
    let result = recognize(&host);
    assert!(matches!(result, Err(JobError::Failed(_))), "{result:?}");
    assert!(host.finished.lock().unwrap().is_empty(), "no result with review_ready for the windows");
}

#[test]
fn a_job_writes_only_the_speakers_of_the_transcript_in_use() {
    let host = FakeHost::new(mixed(two_voice_audio()), true);
    meeting(&host, "rec-active-keys", "import", "online", &tagged_lines());
    let conn = host.db.lock().unwrap();
    let facts = load_facts(&conn, "m1", None).unwrap();
    let print = |a: f32| Voiceprint { embedding: vec![a.cos(), a.sin(), 0.0, 0.0], seconds: 30.0 };
    let reads = Reads { prints: BTreeMap::from([("them:S1".to_string(), print(0.2)), ("them:S9".to_string(), print(1.0))]), no_voice: vec![("them:S8".to_string(), review::Reason::new("speakers.noVoiceTooLittle"))], ..Default::default() };
    store_reads(&conn, &facts, "m1", &reads).unwrap();
    assert_eq!(memory::meeting_prints(&conn, "m1").unwrap().keys().cloned().collect::<Vec<_>>(), ["them:S1"]);
    let records = review::voice_records(&conn, "m1").unwrap();
    assert!(records.contains_key("them:S1") && !records.contains_key("them:S9") && !records.contains_key("them:S8"));
}

#[test]
fn recognize_with_every_voice_stored_only_needs_no_recording() {
    let host = FakeHost::new(mixed(two_voice_audio()), true);
    meeting(&host, "rec-stored", "import", "online", &tagged_lines());
    put_print(&host, "them:S1", 80.0);
    put_print(&host, "them:S2", 200.0);
    host.db.lock().unwrap().execute("UPDATE meetings SET recording_path = NULL", []).unwrap();
    recognize(&host).unwrap();
    assert_eq!(*host.decoded.lock().unwrap(), 0, "the recording is not read");
    assert!(last_outcome(&host).review_ready);
}

#[test]
fn recognize_without_stored_voices_and_without_a_recording_says_why() {
    let host = FakeHost::new(mixed(two_voice_audio()), true);
    meeting(&host, "rec-gone", "import", "online", &tagged_lines());
    host.db.lock().unwrap().execute("UPDATE meetings SET recording_path = NULL", []).unwrap();
    match recognize(&host) {
        Err(JobError::Failed(e)) => assert_eq!(e.code, "speakers.noRecording"),
        other => panic!("{other:?}"),
    }
}

#[test]
fn a_speaker_whose_voice_is_missing_when_the_recording_is_gone_says_so() {
    let host = FakeHost::new(mixed(two_voice_audio()), true);
    meeting(&host, "rec-half", "import", "online", &tagged_lines());
    put_print(&host, "them:S1", 80.0);
    host.db.lock().unwrap().execute("UPDATE meetings SET recording_path = NULL", []).unwrap();
    recognize(&host).unwrap();
    assert_eq!(no_voice_reason(&host, "them:S2").as_deref(), Some("speakers.noVoiceNoRecording"));
}

#[test]
fn a_cancelled_recognize_makes_nothing() {
    let cancel = Arc::new(AtomicBool::new(false));
    let mut host = FakeHost::new(mixed(two_voice_audio()), true);
    host.cancel_during = Some(cancel.clone());
    meeting(&host, "rec-cancel", "import", "online", &four_lines(Some("S1")));
    assert_eq!(run_speakers(&host, &recognize_ctx(&host, cancel)), Err(JobError::Cancelled));
    assert_eq!(versions(&host).len(), 1);
    assert!(prints(&host).is_empty());
    assert!(review::voice_records(&host.db.lock().unwrap(), "m1").unwrap().is_empty());
}

#[test]
fn a_recognize_stopped_while_listening_to_the_microphone_writes_nothing_and_reports_nothing() {
    let cancel = Arc::new(AtomicBool::new(false));
    let mut host = FakeHost::new(split_recording(20.0), true);
    host.cancel_during = Some(cancel.clone());
    let mut lines = talky_lines();
    lines.push(L("u1", TALK, "User", None, 47_000));
    meeting(&host, "rec-stop-mic", "live", "online", &lines);
    mark_split(&host);
    // Every voice is stored: the only listening this run does is to the microphone.
    put_print(&host, "them:S1", 80.0);
    put_print(&host, "them:S2", 200.0);
    let before = (people_count(&host), print_count(&host));
    assert_eq!(run_speakers(&host, &recognize_ctx(&host, cancel)), Err(JobError::Cancelled));
    assert_eq!((people_count(&host), print_count(&host)), before, "no person and no voice was added");
    assert_eq!(you_prints(&host), 0);
    assert!(host.finished.lock().unwrap().is_empty());
}

#[test]
fn the_phases_of_a_recognize_run_name_the_step_and_count_the_voices() {
    let host = FakeHost::new(mixed(two_voice_audio()), true);
    meeting(&host, "rec-phases", "import", "online", &talky_lines());
    let reports = Arc::new(Mutex::new(Vec::new()));
    let params = serde_json::to_value(SpeakersParams { meeting_id: "m1".into(), title: "Planning".into(), base_version_id: None, recognize: true }).unwrap();
    let job = store::enqueue(&host.db.lock().unwrap(), JobKind::Speakers, Some(PROVIDER), &params).unwrap();
    let ctx = JobCtx::for_test(job, Arc::new(AtomicBool::new(false)), Arc::new(AtomicBool::new(false)), reports.clone());
    run_speakers(&host, &ctx).unwrap();
    let phases: Vec<String> = reports.lock().unwrap().iter().map(|(_, p)| p.clone()).collect();
    assert!(phases.iter().any(|p| p == &format!("{}|0|2", phase::READING_VOICES)), "{phases:?}");
    assert!(phases.iter().any(|p| p == &format!("{}|2|2", phase::READING_VOICES)), "{phases:?}");
    assert!(phases.iter().any(|p| p.starts_with(phase::MATCHING)), "{phases:?}");
}
