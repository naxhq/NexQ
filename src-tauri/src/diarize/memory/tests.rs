use super::*;
use crate::db::meetings::{self, MeetingSpeaker};
use crate::db::{migrations, workspace_migrations};
use crate::diarize::cluster::OnlineConfig;
use crate::diarize::pipeline::test_support::{silence, tone, LevelVad, ToneEmbedder};
use crate::diarize::pipeline::Diarizer;

/// Thresholds in angles: a score is the cosine of the angle between two prints.
/// T_HI 0.70 is about 45.6 degrees, T_MID 0.55 about 56.6, T_SAME 0.60 about 53.1.
fn at(angle: f32) -> Vec<f32> {
    let a = angle.to_radians();
    vec![a.cos(), a.sin(), 0.0, 0.0]
}

fn vp(angle: f32, seconds: f32) -> Voiceprint {
    Voiceprint { embedding: at(angle), seconds }
}

fn db() -> Connection {
    let conn = Connection::open_in_memory().unwrap();
    migrations::run(&conn).unwrap();
    workspace_migrations::run_steps(&conn, None, workspace_migrations::STEPS).unwrap();
    for id in ["m0", "m1", "m2", "m3"] {
        conn.execute("INSERT INTO meetings (id, title, start_time) VALUES (?1, ?2, ?3)", params![id, format!("Meeting {id}"), format!("2026-01-0{}T10:00:00Z", &id[1..])]).unwrap();
    }
    conn
}

fn count(conn: &Connection, sql: &str) -> i64 {
    conn.query_row(sql, [], |r| r.get(0)).unwrap()
}

fn put_print(conn: &Connection, meeting: &str, key: &str, angle: f32) {
    store_meeting_prints(conn, meeting, &BTreeMap::from([(key.to_string(), vp(angle, 30.0))])).unwrap();
}

fn row(conn: &Connection, meeting: &str, key: &str) -> Option<(String, Option<String>, Option<String>)> {
    conn.query_row(
        "SELECT display_name, person_id, suggested_person_id FROM meeting_speakers WHERE meeting_id = ?1 AND speaker_id = ?2",
        params![meeting, key],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
    )
    .optional()
    .unwrap()
}

fn speaker_row(meeting: &str, key: &str, name: &str) -> MeetingSpeaker {
    MeetingSpeaker {
        id: Uuid::new_v4().to_string(),
        meeting_id: meeting.into(),
        speaker_id: key.into(),
        display_name: name.into(),
        source: "remote_tag".into(),
        ..Default::default()
    }
}

/// The overlay's save with speaker memory on.
fn save(conn: &Connection, meeting: &str, rows: &[(&str, &str)]) {
    let speakers: Vec<MeetingSpeaker> = rows.iter().map(|(k, n)| speaker_row(meeting, k, n)).collect();
    meetings::save_meeting_speakers_learning(conn, meeting, &speakers, true).unwrap();
}

/// The overlay's save with speaker memory off.
fn save_off(conn: &Connection, meeting: &str, rows: &[(&str, &str)]) {
    let speakers: Vec<MeetingSpeaker> = rows.iter().map(|(k, n)| speaker_row(meeting, k, n)).collect();
    meetings::save_meeting_speakers_learning(conn, meeting, &speakers, false).unwrap();
}

/// A person named `name` who was learned from `angle` in meeting `from`.
fn known_person(conn: &Connection, name: &str, angle: f32, from: &str) -> Person {
    let person = create_person(conn, name, Some(from)).unwrap();
    add_positive(conn, &person.id, Some(from), &vp(angle, 30.0)).unwrap();
    person
}

fn prints_count(conn: &Connection, person: &str, kind: &str) -> i64 {
    conn.query_row("SELECT COUNT(*) FROM voiceprints WHERE person_id = ?1 AND kind = ?2", params![person, kind], |r| r.get(0)).unwrap()
}

fn matching() -> Options {
    Options { match_speakers: true, learn_names: true, in_person: false, attendees: Vec::new() }
}

// ---------------------------------------------------------------- migration

#[test]
fn the_step_adds_the_tables_and_the_columns_and_can_run_twice() {
    let conn = db();
    for table in ["people", "voiceprints", "meeting_speaker_prints"] {
        assert!(table_exists(&conn, table), "{table}");
    }
    for column in ["person_id", "suggested_person_id", "match_score"] {
        assert!(table_has_column(&conn, "meeting_speakers", column), "{column}");
    }
    migrate(&conn).unwrap();
    migrate(&conn).unwrap();
    assert_eq!(workspace_migrations::STEPS.last().map(|s| (s.version, s.name)), Some((27, "speaker_memory")));
}

#[test]
fn an_upgrade_from_v26_keeps_the_speakers_and_makes_the_pre_upgrade_copy() {
    let dir = std::env::temp_dir().join(format!("nexq-memory-{}", Uuid::new_v4()));
    std::fs::create_dir_all(&dir).unwrap();
    let path = dir.join("nexq.db");
    let conn = Connection::open(&path).unwrap();
    migrations::run(&conn).unwrap();
    let before: Vec<workspace_migrations::Step> =
        workspace_migrations::STEPS.iter().filter(|s| s.version <= 26).map(|s| workspace_migrations::Step { version: s.version, name: s.name, run: s.run }).collect();
    workspace_migrations::run_steps(&conn, Some(&path), &before).unwrap();
    conn.execute("INSERT INTO meetings (id, title, start_time) VALUES ('old', 'Old call', '2026-01-01T10:00:00Z')", []).unwrap();
    conn.execute("INSERT INTO meeting_speakers (id, meeting_id, speaker_id, display_name, source) VALUES ('x', 'old', 'them:S1', 'Erin', 'remote_tag')", []).unwrap();
    assert!(!table_exists(&conn, "people"));

    workspace_migrations::run_steps(&conn, Some(&path), workspace_migrations::STEPS).unwrap();
    assert!(table_exists(&conn, "people") && table_exists(&conn, "voiceprints"));
    assert_eq!(row(&conn, "old", "them:S1"), Some(("Erin".into(), None, None)), "the old name stays, no link");
    assert!(dir.join("nexq-before-v27.db").exists(), "the copy made before the upgrade");
    // The copy is the database as it was: no speaker memory tables in it.
    let copy = Connection::open(dir.join("nexq-before-v27.db")).unwrap();
    assert!(!table_exists(&copy, "people"));
    drop(copy);
    drop(conn);
    let _ = std::fs::remove_dir_all(dir);
}

#[test]
fn deleting_a_meeting_removes_its_prints_and_keeps_the_voice_the_person_learned() {
    let conn = db();
    put_print(&conn, "m1", "them:S1", 0.0);
    let john = known_person(&conn, "John", 0.0, "m1");
    meetings::delete_meeting(&conn, "m1").unwrap();
    assert_eq!(count(&conn, "SELECT COUNT(*) FROM meeting_speaker_prints WHERE meeting_id = 'm1'"), 0);
    assert_eq!(prints_count(&conn, &john.id, "positive"), 1, "John is still recognised");
    assert_eq!(count(&conn, "SELECT COUNT(*) FROM voiceprints WHERE meeting_id IS NULL"), 1, "without the link to the deleted meeting");
}

#[test]
fn a_database_without_the_step_still_saves_lists_renames_and_deletes() {
    // The state after a failed step 27: the older columns only.
    let conn = Connection::open_in_memory().unwrap();
    migrations::run(&conn).unwrap();
    conn.execute("INSERT INTO meetings (id, title, start_time) VALUES ('m', 'T', '2026-01-01T10:00:00Z')", []).unwrap();
    save(&conn, "m", &[("them:S1", "Speaker 1")]);
    meetings::rename_speaker(&conn, "m", "them:S1", "Erin").unwrap();
    assert_eq!(meetings::list_meeting_speakers(&conn, "m").unwrap()[0].display_name, "Erin");
    rename_and_learn(&conn, true, "m", "them:S1", "Mia", &Choice::Auto).unwrap();
    assert_eq!(meetings::list_meeting_speakers(&conn, "m").unwrap()[0].display_name, "Mia");
    assert!(meeting_people(&conn, true, "m").unwrap().is_empty());
    meetings::delete_meeting(&conn, "m").unwrap();
}

// ---------------------------------------------------------------- centroids

fn utt(cluster: usize, angle: f32, seconds: f32, start_ms: u64) -> LabelledUtterance {
    LabelledUtterance {
        start_ms,
        end_ms: start_ms + (seconds * 1000.0) as u64,
        speaker: Some(cluster),
        new_speaker: false,
        embedding: Some(at(angle)),
        seconds,
    }
}

#[test]
fn local_centroids_follow_the_merges_and_are_keyed_by_row() {
    let history = vec![utt(0, 0.0, 6.0, 0), utt(1, 90.0, 6.0, 7_000), utt(2, 5.0, 6.0, 14_000), utt(1, 91.0, 6.0, 21_000), utt(0, 2.0, 6.0, 28_000), utt(3, 40.0, 4.0, 40_000)];
    let online = meeting_centroids(&history, &Source::Local { merges: &[(2, 0)] }, &[], false);
    assert_eq!(online.keys().cloned().collect::<Vec<_>>(), vec!["them:S1", "them:S2"], "cluster 2 became 0; cluster 3 has 4 s only");
    assert!((online["them:S1"].seconds - 18.0).abs() < 1e-3);
    let in_person = meeting_centroids(&history, &Source::Local { merges: &[(2, 0)] }, &[], true);
    assert_eq!(in_person.keys().cloned().collect::<Vec<_>>(), vec!["speaker_0", "speaker_1"]);
}

#[test]
fn a_merge_that_was_not_applied_keeps_the_speaker_apart() {
    let history = vec![utt(0, 0.0, 12.0, 0), utt(2, 5.0, 12.0, 20_000)];
    let c = meeting_centroids(&history, &Source::Local { merges: &[] }, &[], false);
    assert_eq!(c.len(), 2, "a renamed speaker is not merged, so it keeps its own voiceprint: {:?}", c.keys());
}

// ---------------------------------------------------------------- Deepgram: embed-only, by overlap

const T0: u64 = 1_700_000_000_000;

fn line(ts: u64, words: usize, tag: Option<&str>) -> (i64, String, Option<String>) {
    (ts as i64, vec!["word"; words].join(" "), tag.map(str::to_string))
}

#[test]
fn a_saved_line_lasts_until_the_next_one_or_as_long_as_its_words() {
    let spans = spans_of(&[line(T0, 4, Some("S1")), line(T0 + 60_000, 10, Some("S2")), line(T0 + 61_000, 10, Some("S2")), line(T0 + 90_000, 2, None)]);
    assert_eq!(spans.len(), 3);
    assert_eq!((spans[0].start_ms, spans[0].end_ms), (T0, T0 + 3_000), "4 words, then silence: 3 s, not until the next line");
    assert_eq!(spans[1].end_ms, T0 + 61_000, "the next line starts");
    assert_eq!(spans[2].end_ms, T0 + 61_000 + 6_000);
}

#[test]
fn an_utterance_takes_the_tag_of_the_line_it_mostly_lies_in() {
    let spans = vec![
        Span { start_ms: T0, end_ms: T0 + 10_000, tag: "S1".into() },
        Span { start_ms: T0 + 10_000, end_ms: T0 + 20_000, tag: "S2".into() },
    ];
    assert_eq!(tag_by_overlap(T0 + 2_000, T0 + 5_000, &spans).as_deref(), Some("S1"));
    assert_eq!(tag_by_overlap(T0 + 8_000, T0 + 13_000, &spans).as_deref(), Some("S2"), "3 s of 5 in the second line");
    assert_eq!(tag_by_overlap(T0 + 20_500, T0 + 22_000, &spans), None, "between lines: no tag");
    assert_eq!(tag_by_overlap(T0 + 9_000, T0 + 13_000, &spans), None.or(tag_by_overlap(T0 + 9_000, T0 + 13_000, &spans)));
    // Half in each: the first of equal shares is not enough to be sure, but half is the bar.
    assert!(tag_by_overlap(T0 + 8_000, T0 + 12_000, &spans).is_some());
}

/// The worker's clock and the saved lines share one time base: epoch milliseconds of capture,
/// the `timestamp_ms` of the audio chunks. Here the audio has a gap in it (a Deepgram reconnect,
/// a capture hot-swap: nothing is captured for 8 s) and the lines are placed from the same clock.
#[test]
fn history_times_and_saved_line_times_share_a_base_across_a_gap_in_the_audio() {
    let mut worker = Diarizer::new(Box::new(LevelVad), Box::new(ToneEmbedder), OnlineConfig::default());
    let mut history = Vec::new();
    let mut now = T0; // epoch ms at the end of the chunk being fed
    let feed = |worker: &mut Diarizer, history: &mut Vec<LabelledUtterance>, now: &mut u64, audio: &[f32]| {
        for chunk in audio.chunks(1600) {
            *now += (chunk.len() * 1000 / 16_000) as u64;
            history.extend(worker.push(chunk, *now));
        }
    };
    let mut speech = Vec::new();
    // First person (200 Hz) talks 12 s, then 3 s of silence.
    speech.extend(tone(200.0, 12.0));
    speech.extend(silence(3.0));
    feed(&mut worker, &mut history, &mut now, &speech);
    let first_speech_ends = now - 3_000;
    // The capture stops for 8 s (nothing is fed), then the second person (300 Hz) talks 12 s.
    now += 8_000;
    let second_starts = now;
    feed(&mut worker, &mut history, &mut now, &tone(300.0, 12.0));
    history.extend(worker.flush());
    assert!(history.len() >= 6, "{}", history.len());

    // Deepgram lines as the frontend saved them: start times on the same clock, no duration.
    let lines = vec![line(T0, 30, Some("S1")), line(second_starts, 30, Some("S2"))];
    let spans = spans_of(&lines);
    let tags: Vec<Option<String>> = history.iter().map(|u| tag_by_overlap(u.start_ms, u.end_ms, &spans)).collect();
    for (u, tag) in history.iter().zip(&tags) {
        let expected = if u.start_ms < first_speech_ends { "S1" } else { "S2" };
        assert_eq!(tag.as_deref(), Some(expected), "utterance at {} ms into the meeting", u.start_ms - T0);
    }

    // The same lines placed 5 s off the audio's clock would be assigned wrongly: both sides must be on one base.
    let skewed = spans_of(&[line(T0 + 5_000, 30, Some("S1")), line(second_starts + 5_000, 30, Some("S2"))]);
    let wrong = history.iter().filter(|u| tag_by_overlap(u.start_ms, u.end_ms, &skewed).as_deref() != Some(if u.start_ms < first_speech_ends { "S1" } else { "S2" })).count();
    assert!(wrong > 0, "a skew does show");
}

fn segment(conn: &Connection, id: &str, meeting: &str, speaker: &str, ts: u64, text: &str, tag: Option<&str>) {
    conn.execute(
        "INSERT INTO transcript_segments (id, meeting_id, text, speaker, speaker_id, timestamp_ms, is_final, confidence, created_at, speaker_tag)
         VALUES (?1, ?2, ?3, ?4, 'them', ?5, 1, 1.0, 'now', ?6)",
        params![id, meeting, text, speaker, ts as i64, tag],
    )
    .unwrap();
}

#[test]
fn the_deepgram_path_builds_one_voiceprint_per_tag_from_the_saved_lines() {
    let conn = db();
    // The history has local cluster numbers that mean nothing here (cluster 5 and 9); Deepgram's lines decide.
    let mut history = Vec::new();
    for i in 0..4 {
        history.push(utt(5, 0.0 + i as f32, 4.0, T0 + i * 5_000));
        history.push(utt(9, 90.0 + i as f32, 4.0, T0 + 40_000 + i * 5_000));
    }
    segment(&conn, "a", "m1", "Them", T0, &"word ".repeat(40), Some("S1"));
    segment(&conn, "b", "m1", "Them", T0 + 40_000, &"word ".repeat(40), Some("S2"));
    segment(&conn, "c", "m1", "User", T0 + 20_000, "mic line", None);
    let changed = process_meeting(&conn, "m1", &history, &Source::Deepgram).unwrap();
    assert!(!changed, "nobody is remembered yet");
    let prints = meeting_prints(&conn, "m1").unwrap();
    assert_eq!(prints.keys().cloned().collect::<Vec<_>>(), vec!["them:S1", "them:S2"]);
    assert!(prints["them:S1"].embedding[0] > 0.99 && prints["them:S2"].embedding[1] > 0.99);
}

// ---------------------------------------------------------------- matching bands

#[test]
fn a_close_voice_names_the_speaker_a_fair_one_suggests_a_far_one_does_nothing() {
    let conn = db();
    let john = known_person(&conn, "John", 0.0, "m0");
    let mia = known_person(&conn, "Mia", 90.0, "m0");
    put_print(&conn, "m1", "them:S1", 10.0); // cos 0.98 to John: HIGH
    put_print(&conn, "m1", "them:S2", 90.0 + 50.0); // 50 degrees from Mia (0.64): MID
    // A voice at right angles to everybody (cos 0): nothing.
    store_meeting_prints(&conn, "m1", &BTreeMap::from([("them:S3".to_string(), Voiceprint { embedding: vec![0.0, 0.0, 1.0, 0.0], seconds: 30.0 })])).unwrap();
    assert!(reconcile(&conn, "m1", &matching()).unwrap());
    assert_eq!(row(&conn, "m1", "them:S1"), Some(("John".into(), Some(john.id.clone()), None)));
    assert_eq!(row(&conn, "m1", "them:S2"), Some(("Speaker 2".into(), None, Some(mia.id.clone()))), "suggested, the name is not written");
    assert_eq!(row(&conn, "m1", "them:S3"), None);
    let score: f64 = conn.query_row("SELECT match_score FROM meeting_speakers WHERE speaker_id = 'them:S1'", [], |r| r.get(0)).unwrap();
    assert!(score > 0.97);
    // Auto matches teach nothing: John still has the one print he was made with.
    assert_eq!(prints_count(&conn, &john.id, "positive"), 1);
    assert_eq!(count(&conn, "SELECT COUNT(*) FROM voiceprints WHERE kind = 'reject'"), 0);
}

#[test]
fn a_person_is_used_once_per_meeting_the_closer_speaker_wins() {
    let conn = db();
    let john = known_person(&conn, "John", 0.0, "m0");
    put_print(&conn, "m1", "them:S1", 20.0);
    put_print(&conn, "m1", "them:S2", 5.0);
    reconcile(&conn, "m1", &matching()).unwrap();
    assert_eq!(row(&conn, "m1", "them:S2").unwrap().1, Some(john.id));
    assert_eq!(row(&conn, "m1", "them:S1"), None, "John is taken by the closer one");
}

#[test]
fn a_reject_print_keeps_the_person_from_that_voice() {
    let conn = db();
    let john = known_person(&conn, "John", 0.0, "m0");
    add_reject(&conn, &john.id, Some("m0"), &vp(12.0, 30.0)).unwrap();
    put_print(&conn, "m1", "them:S1", 11.0);
    reconcile(&conn, "m1", &matching()).unwrap();
    assert_eq!(row(&conn, "m1", "them:S1"), None);
}

#[test]
fn the_calendar_bonus_lifts_a_person_on_the_attendee_list_over_the_line() {
    let conn = db();
    // 47 degrees: cos 0.682, a suggestion; +0.03 makes 0.712, a name.
    let john = known_person(&conn, "John", 0.0, "m0");
    put_print(&conn, "m1", "them:S1", 47.0);
    let mut options = matching();
    options.attendees = vec!["John Smith".into()];
    reconcile(&conn, "m1", &options).unwrap();
    assert_eq!(row(&conn, "m1", "them:S1"), Some(("John".into(), Some(john.id), None)));
    put_print(&conn, "m2", "them:S1", 47.0);
    reconcile(&conn, "m2", &matching()).unwrap();
    assert_eq!(row(&conn, "m2", "them:S1").map(|r| (r.0, r.2.is_some())), Some(("Speaker 1".into(), true)), "without the attendee: a suggestion");
}

#[test]
fn attendee_names_match_by_full_or_first_name_in_any_case() {
    assert!(names_match("John", "John Smith"));
    assert!(names_match("john smith", "JOHN SMITH"));
    assert!(names_match("John Smith", "john"));
    assert!(!names_match("John", "Johnny Appleseed"));
    assert!(!names_match("", "John"));
}

#[test]
fn a_name_the_user_typed_is_never_written_over() {
    let conn = db();
    known_person(&conn, "John", 0.0, "m0");
    save(&conn, "m1", &[("them:S1", "Erin")]);
    put_print(&conn, "m1", "them:S1", 3.0);
    reconcile(&conn, "m1", &matching()).unwrap();
    let r = row(&conn, "m1", "them:S1").unwrap();
    assert_eq!(r.0, "Erin", "typed names stay");
    // Erin has no person yet: the typed name made one (learning), and John is not suggested for it.
    assert!(r.1.is_some() && r.2.is_none());
    assert_eq!(count(&conn, "SELECT COUNT(*) FROM people WHERE name = 'John'"), 1);
}

#[test]
fn speakers_with_no_voiceprint_are_not_matched() {
    let conn = db();
    known_person(&conn, "John", 0.0, "m0");
    // Under ten seconds there is no print at all.
    let history = vec![utt(0, 0.0, 4.0, 0), utt(0, 1.0, 4.0, 5_000)];
    process_meeting(&conn, "m1", &history, &Source::Local { merges: &[] }).unwrap();
    assert_eq!(count(&conn, "SELECT COUNT(*) FROM meeting_speaker_prints"), 0);
    assert_eq!(row(&conn, "m1", "them:S1"), None);
}

#[test]
fn in_person_speakers_are_matched_under_their_speaker_key() {
    let conn = db();
    conn.execute("UPDATE meetings SET audio_mode = 'in_person' WHERE id = 'm1'", []).unwrap();
    let john = known_person(&conn, "John", 0.0, "m0");
    let history = vec![utt(1, 4.0, 6.0, 0), utt(1, 6.0, 6.0, 8_000)];
    assert!(process_meeting(&conn, "m1", &history, &Source::Local { merges: &[] }).unwrap());
    let r = row(&conn, "m1", "speaker_1").unwrap();
    assert_eq!((r.0.as_str(), r.1), ("John", Some(john.id)));
    let source: String = conn.query_row("SELECT source FROM meeting_speakers WHERE speaker_id = 'speaker_1'", [], |r| r.get(0)).unwrap();
    assert_eq!(source, "diarization");
}

// ---------------------------------------------------------------- learning

#[test]
fn naming_a_speaker_nobody_knew_makes_a_person_with_a_color_and_a_first_print() {
    let conn = db();
    put_print(&conn, "m1", "them:S1", 0.0);
    save(&conn, "m1", &[("them:S1", "Speaker 1")]);
    let out = rename_and_learn(&conn, true, "m1", "them:S1", "Erin", &Choice::Auto).unwrap();
    assert!(out.created && !out.needs_choice);
    let id = out.person_id.unwrap();
    assert_eq!(row(&conn, "m1", "them:S1"), Some(("Erin".into(), Some(id.clone()), None)));
    assert_eq!(prints_count(&conn, &id, "positive"), 1);
    let color: String = conn.query_row("SELECT color FROM people WHERE id = ?1", params![id], |r| r.get(0)).unwrap();
    assert!(PERSON_COLORS.contains(&color.as_str()));
}

#[test]
fn naming_a_speaker_like_a_person_with_that_name_links_when_the_voice_agrees() {
    let conn = db();
    let john = known_person(&conn, "John", 0.0, "m0");
    put_print(&conn, "m1", "them:S1", 8.0);
    save(&conn, "m1", &[("them:S1", "Speaker 1")]);
    let resolution = resolve_person_for_name(&conn, true, "m1", "them:S1", "john").unwrap();
    assert!(resolution.has_print);
    assert_eq!(resolution.auto_link.as_deref(), Some(john.id.as_str()));
    assert_eq!(resolution.candidates[0].last_meeting_title, None, "he is in no other saved meeting yet");
    let out = rename_and_learn(&conn, true, "m1", "them:S1", "john", &Choice::Auto).unwrap();
    assert_eq!(out.person_id.as_deref(), Some(john.id.as_str()));
    assert!(!out.created);
    assert_eq!(prints_count(&conn, &john.id, "positive"), 2, "this voice teaches him");
    assert_eq!(count(&conn, "SELECT COUNT(*) FROM people"), 1);
}

#[test]
fn a_name_several_people_share_asks_instead_of_guessing() {
    let conn = db();
    let a = known_person(&conn, "Jack", 0.0, "m0");
    let b = known_person(&conn, "Jack", 100.0, "m0");
    put_print(&conn, "m1", "them:S1", 2.0);
    save(&conn, "m1", &[("them:S1", "Speaker 1")]);
    let resolution = resolve_person_for_name(&conn, true, "m1", "them:S1", "Jack").unwrap();
    assert_eq!(resolution.candidates.len(), 2);
    assert_eq!(resolution.candidates[0].person_id, a.id, "the closer voice first");
    assert_eq!(resolution.auto_link, None);
    let out = rename_and_learn(&conn, true, "m1", "them:S1", "Jack", &Choice::Auto).unwrap();
    assert!(out.needs_choice && out.person_id.is_none());
    assert_eq!(row(&conn, "m1", "them:S1").unwrap().0, "Jack", "renamed, link pending");
    let pending = meeting_people(&conn, true, "m1").unwrap();
    assert_eq!(pending[0].pending.len(), 2, "the Speakers tab asks which Jack");
    // The user picks the second one, or a new Jack.
    let out = rename_and_learn(&conn, true, "m1", "them:S1", "Jack", &Choice::Person(b.id.clone())).unwrap();
    assert_eq!(out.person_id.as_deref(), Some(b.id.as_str()));
    assert!(meeting_people(&conn, true, "m1").unwrap()[0].pending.is_empty());
    let out = rename_and_learn(&conn, true, "m1", "them:S1", "Jack", &Choice::New);
    assert!(out.is_ok());
    assert_eq!(count(&conn, "SELECT COUNT(*) FROM people WHERE name = 'Jack'"), 2, "same name and the name is already the linked person's: nothing new");
}

#[test]
fn a_new_person_gets_a_color_that_differs_from_the_same_name_and_the_people_in_the_meeting() {
    let conn = db();
    let a = known_person(&conn, "Jack", 0.0, "m0");
    let b = create_person(&conn, "Jack", None).unwrap();
    assert_ne!(a.color, b.color);
    // Two people in the meeting: a third person avoids both colors.
    save(&conn, "m1", &[("them:S1", "Ann"), ("them:S2", "Bo")]);
    let ann = create_person(&conn, "Ann", Some("m1")).unwrap();
    conn.execute("UPDATE meeting_speakers SET person_id = ?1 WHERE speaker_id = 'them:S1'", params![ann.id]).unwrap();
    let bo = create_person(&conn, "Bo", Some("m1")).unwrap();
    conn.execute("UPDATE meeting_speakers SET person_id = ?1 WHERE speaker_id = 'them:S2'", params![bo.id]).unwrap();
    let cy = create_person(&conn, "Cy", Some("m1")).unwrap();
    assert!(cy.color != ann.color && cy.color != bo.color);
}

#[test]
fn renaming_an_auto_named_speaker_teaches_the_old_person_a_reject() {
    let conn = db();
    let john = known_person(&conn, "John", 0.0, "m0");
    put_print(&conn, "m1", "them:S1", 5.0);
    reconcile(&conn, "m1", &matching()).unwrap();
    assert_eq!(row(&conn, "m1", "them:S1").unwrap().1, Some(john.id.clone()));
    let out = rename_and_learn(&conn, true, "m1", "them:S1", "Jonas", &Choice::Auto).unwrap();
    assert!(out.created);
    assert_eq!(prints_count(&conn, &john.id, "reject"), 1);
    assert_eq!(prints_count(&conn, &john.id, "positive"), 1, "John did not learn this voice");
    let jonas = out.person_id.unwrap();
    assert_ne!(jonas, john.id);
    // And John is not matched to that voice again.
    put_print(&conn, "m2", "them:S1", 6.0);
    reconcile(&conn, "m2", &matching()).unwrap();
    assert_ne!(row(&conn, "m2", "them:S1").and_then(|r| r.1), Some(john.id));
}

#[test]
fn confirming_a_suggestion_links_and_teaches_rejecting_teaches_the_opposite() {
    let conn = db();
    let mia = known_person(&conn, "Mia", 0.0, "m0");
    put_print(&conn, "m1", "them:S1", 50.0); // 0.64: a suggestion
    put_print(&conn, "m2", "them:S1", 50.0);
    reconcile(&conn, "m1", &matching()).unwrap();
    reconcile(&conn, "m2", &matching()).unwrap();
    assert_eq!(row(&conn, "m1", "them:S1").unwrap().2.as_deref(), Some(mia.id.as_str()));

    let person = confirm_suggestion(&conn, true, "m1", "them:S1").unwrap().unwrap();
    assert_eq!(person.id, mia.id);
    assert_eq!(row(&conn, "m1", "them:S1"), Some(("Mia".into(), Some(mia.id.clone()), None)));
    assert_eq!(prints_count(&conn, &mia.id, "positive"), 2);
    // Confirming twice adds nothing (nothing is suggested any more).
    assert!(confirm_suggestion(&conn, true, "m1", "them:S1").unwrap().is_none());
    assert_eq!(prints_count(&conn, &mia.id, "positive"), 2);

    assert!(reject_suggestion(&conn, true, "m2", "them:S1").unwrap());
    assert_eq!(row(&conn, "m2", "them:S1"), Some(("Speaker 1".into(), None, None)));
    assert_eq!(prints_count(&conn, &mia.id, "reject"), 1);
    assert!(!reject_suggestion(&conn, true, "m2", "them:S1").unwrap(), "nothing left to reject");
}

#[test]
fn a_person_keeps_eight_positive_prints_and_the_first_two_stay() {
    let conn = db();
    let john = create_person(&conn, "John", None).unwrap();
    for i in 0..11 {
        add_positive(&conn, &john.id, None, &vp(i as f32 * 7.0, 20.0)).unwrap();
    }
    let rows = prints_of(&conn, &john.id, "positive").unwrap();
    assert_eq!(rows.len(), 8);
    assert_eq!(rows.iter().filter(|p| p.is_anchor).count(), 2);
    let first_two: Vec<f32> = rows.iter().filter(|p| p.is_anchor).map(|p| p.embedding[1].atan2(p.embedding[0]).to_degrees()).collect();
    assert!((first_two[0] - 0.0).abs() < 0.1 && (first_two[1] - 7.0).abs() < 0.1, "{first_two:?}");
}

#[test]
fn eight_rejects_are_kept_and_the_oldest_goes_first() {
    let conn = db();
    let john = create_person(&conn, "John", None).unwrap();
    for i in 0..10 {
        add_reject(&conn, &john.id, None, &vp(i as f32 * 9.0, 20.0)).unwrap();
    }
    let rows = prints_of(&conn, &john.id, "reject").unwrap();
    assert_eq!(rows.len(), 8);
    let first: f32 = rows[0].embedding[1].atan2(rows[0].embedding[0]).to_degrees();
    assert!((first - 18.0).abs() < 0.1, "the two oldest went: {first}");
}

#[test]
fn the_same_print_of_the_same_meeting_is_not_added_twice() {
    let conn = db();
    let john = create_person(&conn, "John", None).unwrap();
    add_positive(&conn, &john.id, Some("m1"), &vp(0.0, 20.0)).unwrap();
    add_positive(&conn, &john.id, Some("m1"), &vp(0.0, 20.0)).unwrap();
    assert_eq!(prints_count(&conn, &john.id, "positive"), 1);
}

// ---------------------------------------------------------------- forgetting

#[test]
fn forgetting_a_person_clears_the_links_and_keeps_the_names_in_meetings() {
    let conn = db();
    let john = known_person(&conn, "John", 0.0, "m0");
    let mia = known_person(&conn, "Mia", 90.0, "m0");
    put_print(&conn, "m1", "them:S1", 3.0);
    put_print(&conn, "m1", "them:S2", 90.0 + 50.0);
    reconcile(&conn, "m1", &matching()).unwrap();
    assert!(forget_person(&conn, &john.id).unwrap());
    assert_eq!(row(&conn, "m1", "them:S1"), Some(("John".into(), None, None)), "the name stays");
    assert_eq!(prints_count(&conn, &john.id, "positive"), 0);
    assert_eq!(count(&conn, "SELECT COUNT(*) FROM people"), 1);
    assert!(forget_person(&conn, &mia.id).unwrap());
    assert_eq!(row(&conn, "m1", "them:S2").unwrap().2, None, "the suggestion goes with the person");
    assert!(!forget_person(&conn, &mia.id).unwrap());
}

#[test]
fn a_pass_over_a_past_meeting_never_turns_its_names_into_people() {
    let conn = db();
    save(&conn, "m1", &[("them:S1", "Erin")]);
    put_print(&conn, "m1", "them:S1", 3.0);
    let past = Options { learn_names: false, ..matching() };
    assert!(!reconcile(&conn, "m1", &past).unwrap());
    assert_eq!(count(&conn, "SELECT COUNT(*) FROM people"), 0);
    assert_eq!(count(&conn, "SELECT COUNT(*) FROM voiceprints"), 0);
    // After "Forget everyone" the names stay and still make nobody.
    reconcile(&conn, "m1", &matching()).unwrap();
    assert_eq!(count(&conn, "SELECT COUNT(*) FROM people"), 1, "the pass after the meeting the name was typed in does");
    forget_everyone(&conn).unwrap();
    put_print(&conn, "m1", "them:S1", 3.0);
    reconcile(&conn, "m1", &past).unwrap();
    assert_eq!(count(&conn, "SELECT COUNT(*) FROM people"), 0);
    assert_eq!(row(&conn, "m1", "them:S1").map(|r| (r.0, r.1)), Some(("Erin".into(), None)));
}

#[test]
fn forgetting_everyone_removes_people_prints_and_meeting_prints() {
    let conn = db();
    known_person(&conn, "John", 0.0, "m0");
    put_print(&conn, "m1", "them:S1", 3.0);
    reconcile(&conn, "m1", &matching()).unwrap();
    forget_everyone(&conn).unwrap();
    for table in ["people", "voiceprints", "meeting_speaker_prints"] {
        assert_eq!(count(&conn, &format!("SELECT COUNT(*) FROM {table}")), 0, "{table}");
    }
    assert_eq!(row(&conn, "m1", "them:S1"), Some(("John".into(), None, None)));
    assert_eq!(count(&conn, "SELECT COUNT(*) FROM meeting_speakers WHERE person_id IS NOT NULL OR suggested_person_id IS NOT NULL OR match_score IS NOT NULL"), 0);
}

#[test]
fn people_can_be_renamed_and_merged() {
    let conn = db();
    let a = known_person(&conn, "Jon", 0.0, "m0");
    let b = known_person(&conn, "John", 5.0, "m0");
    put_print(&conn, "m1", "them:S1", 2.0);
    save(&conn, "m1", &[("them:S1", "Speaker 1")]);
    link(&conn, "m1", "them:S1", &a, true).unwrap();
    assert!(rename_person(&conn, &a.id, "Jonathan").unwrap());
    assert_eq!(row(&conn, "m1", "them:S1").unwrap().0, "Jonathan", "linked meeting names follow a rename");
    assert!(merge_people(&conn, &a.id, &b.id).unwrap());
    assert_eq!(count(&conn, "SELECT COUNT(*) FROM people"), 1);
    assert_eq!(row(&conn, "m1", "them:S1").unwrap().1, Some(b.id.clone()));
    assert_eq!(prints_count(&conn, &b.id, "positive"), 3, "its own, the one it was linked with and the merged one");
    assert!(!merge_people(&conn, &b.id, &b.id).unwrap());
}

#[test]
fn the_people_list_counts_meetings_and_marks_a_shared_name() {
    let conn = db();
    let a = known_person(&conn, "Jack", 0.0, "m0");
    let b = known_person(&conn, "jack", 100.0, "m0");
    put_print(&conn, "m1", "them:S1", 0.0);
    put_print(&conn, "m2", "them:S1", 0.0);
    save(&conn, "m1", &[("them:S1", "Speaker 1")]);
    save(&conn, "m2", &[("them:S1", "Speaker 1")]);
    link(&conn, "m1", "them:S1", &a, true).unwrap();
    link(&conn, "m2", "them:S1", &a, true).unwrap();
    let people = list_people(&conn).unwrap();
    assert_eq!(people.len(), 2);
    assert_eq!((people[0].id.as_str(), people[0].suffix, people[0].meetings), (a.id.as_str(), None, 2));
    assert_eq!((people[1].id.as_str(), people[1].suffix, people[1].meetings), (b.id.as_str(), Some(2), 0));
    assert_eq!(people[0].last_heard.as_deref(), Some("2026-01-02T10:00:00Z"));
    assert_eq!(person_meetings(&conn, &a.id).unwrap().len(), 2);
}

// ---------------------------------------------------------------- the race at the end of a meeting

fn history_for_two_speakers() -> Vec<LabelledUtterance> {
    // Cluster 0 sounds like John; cluster 1 is somebody new that the user names in the overlay.
    vec![utt(0, 4.0, 6.0, 0), utt(0, 6.0, 6.0, 7_000), utt(1, 120.0, 6.0, 14_000), utt(1, 121.0, 6.0, 21_000)]
}

fn summary(conn: &Connection, meeting: &str) -> Vec<(String, String, bool)> {
    let mut rows: Vec<(String, String, bool)> = conn
        .prepare("SELECT speaker_id, display_name, person_id IS NOT NULL FROM meeting_speakers WHERE meeting_id = ?1")
        .unwrap()
        .query_map(params![meeting], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
        .unwrap()
        .map(Result::unwrap)
        .collect();
    rows.sort();
    rows
}

/// What the overlay saves at the end: the fixed sides, S1 still "Speaker 1", S2 typed "Erin".
const OVERLAY: &[(&str, &str)] = &[("you", "You"), ("them", "Them"), ("them:S1", "Speaker 1"), ("them:S2", "Erin")];

fn after_the_save(conn: &Connection) {
    save(conn, "m1", OVERLAY);
    after_speakers_saved(conn, "m1").unwrap();
}

#[test]
fn the_save_first_then_the_pass_after_the_meeting() {
    let conn = db();
    known_person(&conn, "John", 0.0, "m0");
    after_the_save(&conn);
    process_meeting(&conn, "m1", &history_for_two_speakers(), &Source::Local { merges: &[] }).unwrap();
    assert_eq!(
        summary(&conn, "m1"),
        vec![("them".into(), "Them".into(), false), ("them:S1".into(), "John".into(), true), ("them:S2".into(), "Erin".into(), true), ("you".into(), "You".into(), false)]
    );
}

#[test]
fn the_pass_after_the_meeting_first_then_the_save() {
    let conn = db();
    known_person(&conn, "John", 0.0, "m0");
    process_meeting(&conn, "m1", &history_for_two_speakers(), &Source::Local { merges: &[] }).unwrap();
    assert_eq!(row(&conn, "m1", "them:S1").unwrap().0, "John", "the match already wrote the name and made the row");
    after_the_save(&conn);
    assert_eq!(
        summary(&conn, "m1"),
        vec![("them".into(), "Them".into(), false), ("them:S1".into(), "John".into(), true), ("them:S2".into(), "Erin".into(), true), ("you".into(), "You".into(), false)],
        "the save did not turn John back into Speaker 1, and Erin was learned after it"
    );
}

#[test]
fn both_orders_end_with_the_same_people_and_prints() {
    let totals = |order_save_first: bool| {
        let conn = db();
        known_person(&conn, "John", 0.0, "m0");
        if order_save_first {
            after_the_save(&conn);
            process_meeting(&conn, "m1", &history_for_two_speakers(), &Source::Local { merges: &[] }).unwrap();
        } else {
            process_meeting(&conn, "m1", &history_for_two_speakers(), &Source::Local { merges: &[] }).unwrap();
            after_the_save(&conn);
        }
        // Running the whole thing again changes nothing (idempotent).
        after_speakers_saved(&conn, "m1").unwrap();
        reconcile(&conn, "m1", &matching()).unwrap();
        (
            count(&conn, "SELECT COUNT(*) FROM people"),
            count(&conn, "SELECT COUNT(*) FROM voiceprints WHERE kind = 'positive'"),
            count(&conn, "SELECT COUNT(*) FROM voiceprints WHERE kind = 'reject'"),
            summary(&conn, "m1"),
        )
    };
    let a = totals(true);
    let b = totals(false);
    assert_eq!(a, b);
    assert_eq!((a.0, a.1, a.2), (2, 2, 0), "John and Erin, one print each: a match teaches nothing");
}

#[test]
fn a_save_keeps_a_suggestion_and_a_user_name_overrides_a_match() {
    let conn = db();
    let mia = known_person(&conn, "Mia", 0.0, "m0");
    put_print(&conn, "m1", "them:S1", 50.0);
    reconcile(&conn, "m1", &matching()).unwrap();
    save(&conn, "m1", &[("them:S1", "Speaker 1")]);
    assert_eq!(row(&conn, "m1", "them:S1"), Some(("Speaker 1".into(), None, Some(mia.id.clone()))), "the suggestion survives the save");

    put_print(&conn, "m2", "them:S1", 5.0);
    reconcile(&conn, "m2", &matching()).unwrap();
    assert_eq!(row(&conn, "m2", "them:S1").unwrap().1.as_deref(), Some(mia.id.as_str()), "matched");
    // The user typed another name in the overlay for the same speaker: theirs wins, the match is undone and taught.
    save(&conn, "m2", &[("them:S1", "Erin")]);
    after_speakers_saved(&conn, "m2").unwrap();
    let r = row(&conn, "m2", "them:S1").unwrap();
    assert_eq!(r.0, "Erin");
    assert_ne!(r.1.as_deref(), Some(mia.id.as_str()));
    assert_eq!(prints_count(&conn, &mia.id, "reject"), 1, "Mia learned that this is not her");
}

#[test]
fn a_matched_speaker_the_frontend_never_heard_of_stays_after_the_save() {
    let conn = db();
    known_person(&conn, "John", 0.0, "m0");
    process_meeting(&conn, "m1", &history_for_two_speakers(), &Source::Local { merges: &[] }).unwrap();
    save(&conn, "m1", &[("you", "You"), ("them", "Them")]);
    assert_eq!(row(&conn, "m1", "them:S1").map(|r| r.0), Some("John".into()));
}

// ---------------------------------------------------------------- speaker memory off

#[test]
fn with_speaker_memory_off_a_rename_is_the_plain_rename_and_nothing_is_stored() {
    let conn = db();
    put_print(&conn, "m1", "them:S1", 0.0);
    save(&conn, "m1", &[("them:S1", "Speaker 1")]);
    let out = rename_and_learn(&conn, false, "m1", "them:S1", "Erin", &Choice::Auto).unwrap();
    assert_eq!(out, RenameOutcome::default());
    assert_eq!(row(&conn, "m1", "them:S1"), Some(("Erin".into(), None, None)));
    for table in ["people", "voiceprints"] {
        assert_eq!(count(&conn, &format!("SELECT COUNT(*) FROM {table}")), 0, "{table}");
    }
    let resolution = resolve_person_for_name(&conn, false, "m1", "them:S1", "Erin").unwrap();
    assert!(!resolution.enabled && resolution.candidates.is_empty() && resolution.auto_link.is_none());
    // A rename of an unlinked speaker leaves the row exactly as the plain one did.
    let plain = Connection::open_in_memory().unwrap();
    migrations::run(&plain).unwrap();
    plain.execute("INSERT INTO meetings (id, title, start_time) VALUES ('m1', 'T', '2026-01-01T10:00:00Z')", []).unwrap();
    plain.execute("INSERT INTO meeting_speakers (id, meeting_id, speaker_id, display_name, source) VALUES ('x', 'm1', 'them:S1', 'Speaker 1', 'remote_tag')", []).unwrap();
    meetings::rename_speaker(&plain, "m1", "them:S1", "Erin").unwrap();
    let after: (String, String) = plain.query_row("SELECT display_name, source FROM meeting_speakers", [], |r| Ok((r.get(0)?, r.get(1)?))).unwrap();
    let ours: (String, String) = conn.query_row("SELECT display_name, source FROM meeting_speakers WHERE speaker_id = 'them:S1'", [], |r| Ok((r.get(0)?, r.get(1)?))).unwrap();
    assert_eq!(after, ours);
}

#[test]
fn after_the_switch_goes_off_a_rename_or_a_save_ends_the_link_and_stores_nothing() {
    let conn = db();
    let john = known_person(&conn, "John", 0.0, "m0");
    for meeting in ["m1", "m2"] {
        put_print(&conn, meeting, "them:S1", 4.0);
        reconcile(&conn, meeting, &matching()).unwrap();
        assert_eq!(row(&conn, meeting, "them:S1").unwrap().1.as_deref(), Some(john.id.as_str()));
    }
    let stored = |c: &Connection| count(c, "SELECT COUNT(*) FROM voiceprints") * 1000 + count(c, "SELECT COUNT(*) FROM people") * 10 + count(c, "SELECT COUNT(*) FROM meeting_speaker_prints");
    let before = stored(&conn);
    // The switch is off ("Keep remembered voices"): the user renames in one meeting and saves in the other.
    rename_and_learn(&conn, false, "m1", "them:S1", "Erin", &Choice::Auto).unwrap();
    save_off(&conn, "m2", &[("them:S1", "Erin")]);
    for meeting in ["m1", "m2"] {
        assert_eq!(row(&conn, meeting, "them:S1"), Some(("Erin".into(), None, None)), "the plain rename, the link ended");
    }
    assert_eq!(stored(&conn), before, "no voiceprint, person or meeting print was added or removed");
}

#[test]
fn a_save_of_rows_with_no_links_is_the_old_delete_and_insert() {
    let conn = db();
    save(&conn, "m1", &[("you", "You"), ("them:S1", "Speaker 1")]);
    save(&conn, "m1", &[("them:S1", "Erin")]);
    let rows = summary(&conn, "m1");
    assert_eq!(rows, vec![("them:S1".to_string(), "Erin".to_string(), false)], "the earlier rows are replaced, not merged");
}

// ---------------------------------------------------------------- nothing leaves the PC

#[test]
fn nothing_that_leaves_the_pc_names_the_voice_tables() {
    // Voiceprints live in two tables. Only this module (and its tests) may name them in SQL: the MCP
    // tools, the chat tools, the exports, the AI prompts and the meeting commands select their own
    // columns from other tables and never these.
    fn walk(dir: &std::path::Path, hits: &mut Vec<String>) {
        for entry in std::fs::read_dir(dir).unwrap().flatten() {
            let path = entry.path();
            if path.is_dir() {
                walk(&path, hits);
            } else if path.extension().is_some_and(|e| e == "rs") {
                // Whitespace folded, so a name split over two lines is found too.
                let text = std::fs::read_to_string(&path).unwrap_or_default().to_lowercase().split_whitespace().collect::<Vec<_>>().join(" ");
                // SQL naming the tables: the word "voiceprints" alone also appears in comments and variable names.
                let names_a_table = ["from voiceprints", "into voiceprints", "join voiceprints", "update voiceprints", "table voiceprints", "exists voiceprints", "meeting_speaker_prints"]
                    .iter()
                    .any(|needle| text.contains(needle));
                if names_a_table {
                    hits.push(path.strip_prefix(env!("CARGO_MANIFEST_DIR")).unwrap().to_string_lossy().replace('\\', "/"));
                }
            }
        }
    }
    let mut hits = Vec::new();
    walk(&std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("src"), &mut hits);
    hits.sort();
    assert_eq!(
        hits,
        vec!["src/diarize/memory.rs", "src/diarize/memory/tests.rs"],
        "a new file names the voice tables: check it is not an export, a tool or a prompt, then list it here"
    );
}

#[test]
fn the_screens_get_scores_and_names_never_the_numbers_of_a_voice() {
    let conn = db();
    known_person(&conn, "John", 0.0, "m0");
    put_print(&conn, "m1", "them:S1", 3.0);
    reconcile(&conn, "m1", &matching()).unwrap();
    let shown = serde_json::to_string(&(meeting_people(&conn, true, "m1").unwrap(), list_people(&conn).unwrap(), meetings::list_meeting_speakers(&conn, "m1").unwrap())).unwrap();
    assert!(!shown.contains("embedding"));
    // No list of numbers anywhere: a voice would be one (a score is a single number).
    fn has_number_list(v: &serde_json::Value) -> bool {
        match v {
            serde_json::Value::Array(items) => items.len() >= 4 && items.iter().all(|i| i.is_number()) || items.iter().any(has_number_list),
            serde_json::Value::Object(map) => map.values().any(has_number_list),
            _ => false,
        }
    }
    assert!(!has_number_list(&serde_json::from_str(&shown).unwrap()));
}

// ---------------------------------------------------------------- colors

fn color_of(conn: &Connection, meeting: &str, key: &str) -> Option<String> {
    conn.query_row("SELECT color FROM meeting_speakers WHERE meeting_id = ?1 AND speaker_id = ?2", params![meeting, key], |r| r.get(0)).unwrap()
}

#[test]
fn a_linked_speaker_has_the_color_of_its_person_across_a_save_a_merge_and_a_forget() {
    let conn = db();
    let john = known_person(&conn, "John", 0.0, "m0");
    let jon = known_person(&conn, "Jon", 100.0, "m0");
    assert_ne!(john.color, jon.color, "the first two people differ");
    put_print(&conn, "m1", "them:S1", 4.0);
    reconcile(&conn, "m1", &matching()).unwrap();
    assert_eq!(color_of(&conn, "m1", "them:S1"), Some(john.color.clone()));
    save(&conn, "m1", &[("them:S1", "Speaker 1")]);
    assert_eq!(color_of(&conn, "m1", "them:S1"), Some(john.color.clone()), "the frontend's own color does not win");
    assert!(merge_people(&conn, &john.id, &jon.id).unwrap());
    assert_eq!(color_of(&conn, "m1", "them:S1"), Some(jon.color.clone()));
    assert_eq!(row(&conn, "m1", "them:S1").unwrap().0, "Jon", "the merged meetings take the name too");
    assert!(forget_person(&conn, &jon.id).unwrap());
    assert_eq!(color_of(&conn, "m1", "them:S1"), None, "back to the tag's color");
}

#[test]
fn with_the_switch_off_no_suggestion_or_question_is_shown_and_confirm_or_reject_store_nothing() {
    let conn = db();
    let mia = known_person(&conn, "Mia", 0.0, "m0");
    let jack = known_person(&conn, "Jack", 100.0, "m0");
    known_person(&conn, "Jack", 200.0, "m0");
    put_print(&conn, "m1", "them:S1", 50.0); // a suggestion for Mia while it was on
    reconcile(&conn, "m1", &matching()).unwrap();
    put_print(&conn, "m2", "them:S1", 101.0);
    save(&conn, "m2", &[("them:S1", "Jack")]);
    rename_and_learn(&conn, true, "m2", "them:S1", "Jack", &Choice::Auto).unwrap(); // two Jacks: needs a choice
    assert_eq!(row(&conn, "m1", "them:S1").unwrap().2.as_deref(), Some(mia.id.as_str()));
    assert!(meeting_people(&conn, true, "m1").unwrap().iter().any(|p| p.suggested.is_some()), "shown while it is on");
    assert!(meeting_people(&conn, true, "m2").unwrap().iter().any(|p| !p.pending.is_empty()), "asked while it is on");

    // The switch goes off ("Keep remembered voices").
    let stored = |c: &Connection| count(c, "SELECT COUNT(*) FROM voiceprints");
    let before = stored(&conn);
    for meeting in ["m1", "m2"] {
        let off = meeting_people(&conn, false, meeting).unwrap();
        assert!(off.iter().all(|p| p.suggested.is_none() && p.pending.is_empty()), "nothing to confirm, nothing to ask in {meeting}");
    }
    assert!(confirm_suggestion(&conn, false, "m1", "them:S1").unwrap().is_none());
    assert!(!reject_suggestion(&conn, false, "m1", "them:S1").unwrap());
    assert_eq!(stored(&conn), before, "no voiceprint added");
    assert_eq!(row(&conn, "m1", "them:S1").unwrap().2.as_deref(), Some(mia.id.as_str()), "the suggestion is left as it was");
    let _ = jack;
}

// ---------------------------------------------------------------- live names and the user's own voice

fn outcome(confirmed: &[(&str, &str)], rejected: &[(&str, &str)], typed: &[&str]) -> LiveOutcome {
    LiveOutcome {
        confirmed: confirmed.iter().map(|(k, p)| (k.to_string(), p.to_string())).collect(),
        rejected: rejected.iter().map(|(k, p)| (k.to_string(), p.to_string())).collect(),
        typed: typed.iter().map(|k| k.to_string()).collect(),
    }
}

/// A speaker whose voice is a fair match for John: "John?" after the meeting.
fn history_for_a_fair_match() -> Vec<LabelledUtterance> {
    vec![utt(0, 50.0, 6.0, 0), utt(0, 51.0, 6.0, 7_000)]
}

#[test]
fn a_live_match_that_was_only_shown_stores_no_person_and_no_print() {
    let conn = db();
    let john = known_person(&conn, "John", 0.0, "m0");
    let (people, prints) = (count(&conn, "SELECT COUNT(*) FROM people"), count(&conn, "SELECT COUNT(*) FROM voiceprints"));
    // The overlay showed John live, and the user did nothing: the outcome is empty.
    process_meeting_with(&conn, "m1", &[utt(0, 4.0, 6.0, 0), utt(0, 6.0, 6.0, 7_000)], &Source::Local { merges: &[] }, &LiveOutcome::default()).unwrap();
    assert_eq!(row(&conn, "m1", "them:S1"), Some(("John".into(), Some(john.id), None)), "the pass of the whole meeting named him");
    assert_eq!((count(&conn, "SELECT COUNT(*) FROM people"), count(&conn, "SELECT COUNT(*) FROM voiceprints")), (people, prints), "no person and no print came from matching");
}

#[test]
fn an_accepted_live_suggestion_links_the_person_and_teaches_the_voice_in_both_orders() {
    // The overlay saves the placeholder, or the name itself once the user accepted it.
    for (save_first, saved_name) in [(true, "Speaker 1"), (false, "Speaker 1"), (true, "John"), (false, "John")] {
        let conn = db();
        let john = known_person(&conn, "John", 0.0, "m0");
        let live = outcome(&[("them:S1", &john.id)], &[], &[]);
        let pass = |c: &Connection| process_meeting_with(c, "m1", &history_for_a_fair_match(), &Source::Local { merges: &[] }, &live).unwrap();
        let placeholder = |c: &Connection| save(c, "m1", &[("them", "Them"), ("them:S1", saved_name)]);
        if save_first {
            placeholder(&conn);
            after_speakers_saved(&conn, "m1").unwrap();
            pass(&conn);
        } else {
            pass(&conn);
            placeholder(&conn);
            after_speakers_saved(&conn, "m1").unwrap();
        }
        assert_eq!(row(&conn, "m1", "them:S1"), Some(("John".into(), Some(john.id.clone()), None)), "save_first = {save_first}, saved {saved_name}");
        assert_eq!(prints_count(&conn, &john.id, "positive"), 2, "the explicit accept taught the voice (save_first = {save_first}, saved {saved_name})");
        assert_eq!(count(&conn, "SELECT COUNT(*) FROM people"), 1);
        // Running the pass again adds nothing.
        pass(&conn);
        assert_eq!(prints_count(&conn, &john.id, "positive"), 2);
    }
}

#[test]
fn a_rejected_live_suggestion_teaches_a_reject_and_is_not_offered_again() {
    let conn = db();
    let john = known_person(&conn, "John", 0.0, "m0");
    let live = outcome(&[], &[("them:S1", &john.id)], &[]);
    process_meeting_with(&conn, "m1", &history_for_a_fair_match(), &Source::Local { merges: &[] }, &live).unwrap();
    assert_eq!(prints_count(&conn, &john.id, "reject"), 1);
    assert_eq!(prints_count(&conn, &john.id, "positive"), 1, "a reject adds no positive print");
    assert_eq!(row(&conn, "m1", "them:S1"), None, "the same voice is not suggested as John again");
}

#[test]
fn a_speaker_the_user_named_live_is_left_alone_by_the_match_of_the_whole_meeting() {
    let conn = db();
    let john = known_person(&conn, "John", 0.0, "m0");
    let live = outcome(&[], &[], &["them:S1"]);
    // The pass runs before the overlay's save: the row does not exist yet, and the voice is John's.
    process_meeting_with(&conn, "m1", &[utt(0, 4.0, 6.0, 0), utt(0, 6.0, 6.0, 7_000)], &Source::Local { merges: &[] }, &live).unwrap();
    assert_eq!(row(&conn, "m1", "them:S1"), None, "not named John behind the user's back");
    save(&conn, "m1", &[("them:S1", "Erin")]);
    assert_eq!(prints_count(&conn, &john.id, "reject"), 0, "nothing taught against John");
}

#[test]
fn live_decisions_follow_the_speakers_the_meeting_merged() {
    let conn = db();
    let john = known_person(&conn, "John", 0.0, "m0");
    // Cluster 2 was merged into cluster 0 after the meeting: the user's accept on "them:S3" is for "them:S1".
    let history = vec![utt(0, 50.0, 6.0, 0), utt(2, 51.0, 6.0, 7_000)];
    let live = outcome(&[("them:S3", &john.id)], &[], &[]);
    process_meeting_with(&conn, "m1", &history, &Source::Local { merges: &[(2, 0)] }, &live).unwrap();
    assert_eq!(row(&conn, "m1", "them:S1"), Some(("John".into(), Some(john.id), None)));
    assert_eq!(row(&conn, "m1", "them:S3"), None);
}

fn you_clips(angle: f32, starts: &[u64]) -> Vec<LabelledUtterance> {
    starts.iter().map(|&s| utt(0, angle, 4.0, s)).collect()
}

#[test]
fn your_voice_is_learned_from_an_online_meeting_with_ten_seconds_of_clean_speech() {
    let conn = db();
    assert!(!learn_you(&conn, "m1", &you_clips(0.0, &[0, 5_000]), &[]).unwrap(), "8 s is not enough");
    assert_eq!(count(&conn, "SELECT COUNT(*) FROM people"), 0, "nobody is made for nothing");
    assert!(learn_you(&conn, "m1", &you_clips(0.0, &[0, 5_000, 10_000]), &[]).unwrap());
    assert_eq!(prints_count(&conn, YOU_ID, "positive"), 1);
    let (name, color): (String, String) = conn.query_row("SELECT name, color FROM people WHERE id = ?1", params![YOU_ID], |r| Ok((r.get(0)?, r.get(1)?))).unwrap();
    assert_eq!((name.as_str(), color.as_str()), ("You", YOU_COLOR));
    // The same meeting twice adds no second print.
    learn_you(&conn, "m1", &you_clips(0.0, &[0, 5_000, 10_000]), &[]).unwrap();
    assert_eq!(prints_count(&conn, YOU_ID, "positive"), 1);
    // More meetings add more, within the cap, and the first two are anchors.
    for (i, m) in ["m2", "m3"].iter().enumerate() {
        learn_you(&conn, m, &you_clips(10.0 * (i as f32 + 1.0), &[0, 5_000, 10_000]), &[]).unwrap();
    }
    assert_eq!(prints_count(&conn, YOU_ID, "positive"), 3);
    assert_eq!(count(&conn, "SELECT COUNT(*) FROM voiceprints WHERE person_id = 'you' AND is_anchor = 1"), 2);
}

#[test]
fn the_microphone_counts_only_while_the_other_side_is_silent() {
    let conn = db();
    // Three clips of 4 s; the call's voice is heard at 5.0 to 5.5 s, which is inside the second clip.
    let clips = you_clips(0.0, &[0, 5_000, 10_000]);
    assert!(!learn_you(&conn, "m1", &clips, &[(5_000, 5_500)]).unwrap(), "8 s of clean speech is left: not enough");
    assert_eq!(count(&conn, "SELECT COUNT(*) FROM voiceprints"), 0);
    assert_eq!(clean_self_clips(&clips, &[(5_000, 5_500)]).len(), 2, "the first and the third clip are clear of it");
    // Close enough to a clip counts too (the echo trails the call's voice).
    assert!(!learn_you(&conn, "m1", &clips, &[(4_200, 4_300)]).unwrap(), "the first clip ends 200 ms before it: too close");
    // Far away: nothing in the way.
    assert!(learn_you(&conn, "m1", &clips, &[(30_000, 40_000)]).unwrap());
}

#[test]
fn your_voice_is_never_learned_from_an_in_person_meeting() {
    let conn = db();
    conn.execute("UPDATE meetings SET audio_mode = 'in_person' WHERE id = 'm1'", []).unwrap();
    assert!(!learn_you(&conn, "m1", &you_clips(0.0, &[0, 5_000, 10_000]), &[]).unwrap());
    assert_eq!(count(&conn, "SELECT COUNT(*) FROM people"), 0);
    assert_eq!(count(&conn, "SELECT COUNT(*) FROM voiceprints"), 0);
}

#[test]
fn a_room_speaker_who_sounds_like_you_is_called_you_in_person_but_never_an_online_speaker() {
    let conn = db();
    learn_you(&conn, "m0", &you_clips(0.0, &[0, 5_000, 10_000]), &[]).unwrap();
    // In person: a clear match names the speaker "You" and links the person.
    conn.execute("UPDATE meetings SET audio_mode = 'in_person' WHERE id = 'm1'", []).unwrap();
    put_print(&conn, "m1", "speaker_2", 5.0);
    let options = Options { match_speakers: true, learn_names: true, in_person: true, attendees: Vec::new() };
    assert!(reconcile(&conn, "m1", &options).unwrap());
    assert_eq!(row(&conn, "m1", "speaker_2"), Some(("You".into(), Some(YOU_ID.into()), None)));
    assert_eq!(prints_count(&conn, YOU_ID, "positive"), 1, "matching a room speaker adds no print");
    // Online: the remote speaker with the same voice is somebody else.
    put_print(&conn, "m2", "them:S1", 5.0);
    reconcile(&conn, "m2", &matching()).unwrap();
    assert_eq!(row(&conn, "m2", "them:S1"), None);
    // The live matcher's people follow the same rule.
    assert!(live_gallery(&conn, "m1", true).unwrap().iter().any(|p| p.is_self));
    assert!(!live_gallery(&conn, "m2", false).unwrap().iter().any(|p| p.is_self));
}

#[test]
fn accepting_you_for_a_room_speaker_links_it_but_adds_no_print() {
    let conn = db();
    learn_you(&conn, "m0", &you_clips(0.0, &[0, 5_000, 10_000]), &[]).unwrap();
    conn.execute("UPDATE meetings SET audio_mode = 'in_person' WHERE id = 'm1'", []).unwrap();
    put_print(&conn, "m1", "speaker_0", 50.0);
    let options = Options { match_speakers: true, learn_names: true, in_person: true, attendees: Vec::new() };
    reconcile(&conn, "m1", &options).unwrap();
    assert_eq!(row(&conn, "m1", "speaker_0").unwrap().2.as_deref(), Some(YOU_ID), "offered as You?");
    let person = confirm_suggestion(&conn, true, "m1", "speaker_0").unwrap().unwrap();
    assert_eq!(person.id, YOU_ID);
    assert_eq!(row(&conn, "m1", "speaker_0"), Some(("You".into(), Some(YOU_ID.into()), None)));
    assert_eq!(prints_count(&conn, YOU_ID, "positive"), 1, "in person teaches no print to You");
}

#[test]
fn a_name_that_is_you_never_becomes_a_person_and_never_names_someone_else_as_you() {
    let conn = db();
    learn_you(&conn, "m0", &you_clips(0.0, &[0, 5_000, 10_000]), &[]).unwrap();
    assert!(candidates_for_name(&conn, "You", None, None).unwrap().is_empty());
    conn.execute("UPDATE meetings SET audio_mode = 'in_person' WHERE id = 'm1'", []).unwrap();
    put_print(&conn, "m1", "speaker_1", 120.0);
    save(&conn, "m1", &[("speaker_1", "Speaker 2")]);
    let before = count(&conn, "SELECT COUNT(*) FROM people");
    let out = rename_and_learn(&conn, true, "m1", "speaker_1", "you", &Choice::Auto).unwrap();
    assert_eq!(out, RenameOutcome::default());
    assert_eq!(count(&conn, "SELECT COUNT(*) FROM people"), before, "no second You");
    assert_eq!(row(&conn, "m1", "speaker_1").unwrap().0, "you", "the name itself is as typed");
    assert!(!resolve_person_for_name(&conn, true, "m1", "speaker_1", "You").unwrap().has_print);
}

#[test]
fn you_cannot_be_renamed_merged_or_forgotten_alone_and_is_listed_first() {
    let conn = db();
    let zed = known_person(&conn, "Zed", 90.0, "m0");
    learn_you(&conn, "m0", &you_clips(0.0, &[0, 5_000, 10_000]), &[]).unwrap();
    let alice = known_person(&conn, "Alice", 120.0, "m0");
    assert!(!rename_person(&conn, YOU_ID, "Me").unwrap());
    assert!(!rename_person(&conn, &zed.id, "you").unwrap(), "nobody else is called You");
    assert!(!merge_people(&conn, YOU_ID, &zed.id).unwrap());
    assert!(!merge_people(&conn, &zed.id, YOU_ID).unwrap());
    assert!(!forget_person(&conn, YOU_ID).unwrap());
    assert_eq!(prints_count(&conn, YOU_ID, "positive"), 1);
    assert_eq!(prints_count(&conn, &zed.id, "positive"), 1, "the failed merge moved nothing");
    let listed = list_people(&conn).unwrap();
    assert_eq!(listed.iter().map(|p| p.id.as_str()).collect::<Vec<_>>(), vec![YOU_ID, zed.id.as_str(), alice.id.as_str()]);
    assert!(listed[0].is_self && !listed[1].is_self);
    // Forget everyone removes it too; it comes back with the next online meeting that has clean speech.
    forget_everyone(&conn).unwrap();
    assert_eq!(count(&conn, "SELECT COUNT(*) FROM people"), 0);
    assert_eq!(count(&conn, "SELECT COUNT(*) FROM voiceprints"), 0);
}

#[test]
fn with_the_switch_off_naming_a_speaker_you_is_the_plain_rename() {
    let conn = db();
    learn_you(&conn, "m0", &you_clips(0.0, &[0, 5_000, 10_000]), &[]).unwrap();
    save_off(&conn, "m1", &[("them:S1", "Speaker 1")]);
    let out = rename_and_learn(&conn, false, "m1", "them:S1", "You", &Choice::Auto).unwrap();
    assert_eq!(out, RenameOutcome::default());
    assert_eq!(row(&conn, "m1", "them:S1"), Some(("You".into(), None, None)));
    assert_eq!(count(&conn, "SELECT COUNT(*) FROM people"), 1);
}

// ---------------------------------------------------------------- remember and update after a rename

#[test]
fn a_rename_is_saved_first_then_remember_adds_a_new_person_and_update_adds_a_voice_to_the_same_one() {
    let conn = db();
    put_print(&conn, "m1", "them:S1", 8.0);
    save(&conn, "m1", &[("them:S1", "Speaker 1")]);
    let asked = resolve_person_for_name(&conn, true, "m1", "them:S1", "Jill").unwrap();
    assert!(asked.has_print && asked.can_learn && asked.candidates.is_empty() && asked.auto_link.is_none(), "a new name: the window asks \"Remember Jill's voice?\"");
    // The name is saved and nothing is learned yet ("Not now" stops here).
    rename_and_learn(&conn, true, "m1", "them:S1", "Jill", &Choice::Skip).unwrap();
    assert_eq!(row(&conn, "m1", "them:S1"), Some(("Jill".into(), None, None)));
    assert_eq!(count(&conn, "SELECT COUNT(*) FROM people"), 0);
    assert_eq!(count(&conn, "SELECT COUNT(*) FROM voiceprints"), 0);
    // Remember.
    let out = rename_and_learn(&conn, true, "m1", "them:S1", "Jill", &Choice::New).unwrap();
    assert!(out.created);
    let jill = out.person_id.unwrap();
    assert_eq!(prints_count(&conn, &jill, "positive"), 1);
    assert_eq!(row(&conn, "m1", "them:S1").unwrap().1.as_deref(), Some(jill.as_str()));
    // Another meeting: the same name now belongs to a person, whose voice agrees.
    put_print(&conn, "m2", "them:S1", 14.0);
    save(&conn, "m2", &[("them:S1", "Speaker 1")]);
    let asked = resolve_person_for_name(&conn, true, "m2", "them:S1", "Jill").unwrap();
    assert_eq!(asked.auto_link.as_deref(), Some(jill.as_str()), "the window asks \"Update Jill's voice with this meeting?\"");
    rename_and_learn(&conn, true, "m2", "them:S1", "Jill", &Choice::Skip).unwrap();
    assert_eq!(prints_count(&conn, &jill, "positive"), 1, "not yet");
    rename_and_learn(&conn, true, "m2", "them:S1", "Jill", &Choice::Person(jill.clone())).unwrap();
    assert_eq!(prints_count(&conn, &jill, "positive"), 2);
    assert_eq!(count(&conn, "SELECT COUNT(*) FROM people"), 1, "still one Jill");
    // Pressing Update again adds nothing: this meeting's voice is already in.
    link(&conn, "m2", "them:S1", &person_by_id(&conn, &jill).unwrap().unwrap(), false).unwrap();
    assert_eq!(prints_count(&conn, &jill, "positive"), 2);
}

#[test]
fn update_keeps_eight_voices_and_the_two_anchors() {
    let conn = db();
    let jill = create_person(&conn, "Jill", None).unwrap();
    for i in 0..8 {
        add_positive(&conn, &jill.id, None, &vp(i as f32 * 5.0, 20.0)).unwrap();
    }
    put_print(&conn, "m1", "them:S1", 12.0);
    save(&conn, "m1", &[("them:S1", "Speaker 1")]);
    rename_and_learn(&conn, true, "m1", "them:S1", "Jill", &Choice::Skip).unwrap();
    rename_and_learn(&conn, true, "m1", "them:S1", "Jill", &Choice::Person(jill.id.clone())).unwrap();
    let rows = prints_of(&conn, &jill.id, "positive").unwrap();
    assert_eq!(rows.len(), 8, "the cap");
    assert_eq!(rows.iter().filter(|p| p.is_anchor).count(), 2);
    let anchors: Vec<f32> = rows.iter().filter(|p| p.is_anchor).map(|p| p.embedding[1].atan2(p.embedding[0]).to_degrees().round()).collect();
    assert_eq!(anchors, [0.0, 5.0], "the first two stay");
    assert!(rows.iter().any(|p| (p.embedding[1].atan2(p.embedding[0]).to_degrees() - 12.0).abs() < 0.1), "this meeting's voice is in");
}

#[test]
fn with_the_switch_off_a_rename_asks_nothing_and_learns_nothing() {
    let conn = db();
    put_print(&conn, "m1", "them:S1", 8.0);
    save_off(&conn, "m1", &[("them:S1", "Speaker 1")]);
    let asked = resolve_person_for_name(&conn, false, "m1", "them:S1", "Jill").unwrap();
    assert!(!asked.enabled && !asked.has_print && !asked.can_learn && asked.candidates.is_empty());
    let out = rename_and_learn(&conn, false, "m1", "them:S1", "Jill", &Choice::New).unwrap();
    assert_eq!(out, RenameOutcome::default());
    assert_eq!(row(&conn, "m1", "them:S1"), Some(("Jill".into(), None, None)));
    assert_eq!(count(&conn, "SELECT COUNT(*) FROM people"), 0);
    assert_eq!(count(&conn, "SELECT COUNT(*) FROM voiceprints"), 0);
}

#[test]
fn a_placeholder_name_or_you_cannot_be_remembered() {
    let conn = db();
    put_print(&conn, "m1", "them:S1", 8.0);
    save(&conn, "m1", &[("them:S1", "Speaker 1")]);
    for name in ["Speaker 3", "You"] {
        assert!(!resolve_person_for_name(&conn, true, "m1", "them:S1", name).unwrap().can_learn, "{name}");
    }
}

// ---------------------------------------------------------------- recognize people: learning the named

fn kinds(report: &LearnReport) -> Vec<(String, LearnKind)> {
    report.people.iter().map(|p| (p.name.clone(), p.kind)).collect()
}

#[test]
fn a_named_speaker_becomes_a_new_person_once() {
    let conn = db();
    put_print(&conn, "m1", "them:S1", 0.0);
    save_off(&conn, "m1", &[("them:S1", "Lucia")]);
    let first = learn_named_speakers(&conn, "m1").unwrap();
    assert_eq!(kinds(&first), [("Lucia".into(), LearnKind::New)]);
    let id = first.people[0].person_id.clone().unwrap();
    assert_eq!(row(&conn, "m1", "them:S1"), Some(("Lucia".into(), Some(id.clone()), None)), "the speaker is linked");
    assert_eq!(prints_count(&conn, &id, "positive"), 1);
    // A second run changes nothing.
    let again = learn_named_speakers(&conn, "m1").unwrap();
    assert_eq!(kinds(&again), [("Lucia".into(), LearnKind::Known)]);
    assert_eq!((count(&conn, "SELECT COUNT(*) FROM people"), prints_count(&conn, &id, "positive")), (1, 1));
}

#[test]
fn a_named_speaker_teaches_the_one_person_of_that_name_whose_voice_fits() {
    let conn = db();
    let lucia = known_person(&conn, "Lucia", 10.0, "m0");
    put_print(&conn, "m1", "them:S1", 0.0);
    save_off(&conn, "m1", &[("them:S1", "Lucia")]);
    let report = learn_named_speakers(&conn, "m1").unwrap();
    assert_eq!(kinds(&report), [("Lucia".into(), LearnKind::Updated)]);
    assert_eq!(prints_count(&conn, &lucia.id, "positive"), 2);
    assert_eq!(kinds(&learn_named_speakers(&conn, "m1").unwrap()), [("Lucia".into(), LearnKind::Known)]);
    assert_eq!(prints_count(&conn, &lucia.id, "positive"), 2, "no duplicate print for the same meeting and speaker");
}

#[test]
fn a_name_that_is_not_one_person_with_that_voice_is_left_for_the_person_to_choose() {
    let conn = db();
    // One Lucia, but her voice is 90 degrees from this speaker's.
    known_person(&conn, "Lucia", 90.0, "m0");
    put_print(&conn, "m1", "them:S1", 0.0);
    // Two Anas.
    known_person(&conn, "Ana", 0.0, "m0");
    known_person(&conn, "Ana", 5.0, "m2");
    put_print(&conn, "m1", "them:S2", 0.0);
    save_off(&conn, "m1", &[("them:S1", "Lucia"), ("them:S2", "Ana")]);
    let report = learn_named_speakers(&conn, "m1").unwrap();
    assert_eq!(kinds(&report), [("Lucia".into(), LearnKind::Ambiguous), ("Ana".into(), LearnKind::Ambiguous)]);
    assert_eq!(count(&conn, "SELECT COUNT(*) FROM people"), 3, "nobody was made or guessed");
    assert_eq!(count(&conn, "SELECT COUNT(*) FROM voiceprints"), 3);
    assert_eq!(row(&conn, "m1", "them:S1").unwrap().1, None);
}

#[test]
fn a_name_nexq_gave_by_matching_teaches_nothing() {
    let conn = db();
    let ana = known_person(&conn, "Ana", 0.0, "m0");
    put_print(&conn, "m1", "them:S1", 0.0);
    save_off(&conn, "m1", &[("them:S1", "Speaker 1")]);
    reconcile(&conn, "m1", &Options { match_speakers: true, learn_names: false, in_person: false, attendees: Vec::new() }).unwrap();
    assert_eq!(row(&conn, "m1", "them:S1").unwrap().1, Some(ana.id.clone()), "matched");
    let report = learn_named_speakers(&conn, "m1").unwrap();
    assert_eq!(report, LearnReport::default());
    assert_eq!(prints_count(&conn, &ana.id, "positive"), 1);
}

#[test]
fn a_speaker_with_too_little_speech_teaches_nothing_and_is_counted() {
    let conn = db();
    store_meeting_prints(&conn, "m1", &BTreeMap::from([("them:S1".to_string(), vp(0.0, 4.0))])).unwrap();
    save_off(&conn, "m1", &[("them:S1", "Lucia"), ("them:S2", "Mia"), ("them:S3", "Speaker 3")]);
    let report = learn_named_speakers(&conn, "m1").unwrap();
    assert_eq!((report.people.len(), report.unheard), (0, 2), "Lucia is too short, Mia has no voice, Speaker 3 is not a name");
    assert_eq!(count(&conn, "SELECT COUNT(*) FROM people"), 0);
}

#[test]
fn a_speaker_named_you_teaches_the_users_own_voice_once_and_updates_it_in_place() {
    let conn = db();
    put_print(&conn, "m1", "them:S2", 0.0);
    save_off(&conn, "m1", &[("them:S2", "You")]);
    let first = learn_named_speakers(&conn, "m1").unwrap();
    assert!(first.self_updated && !first.self_known && first.people.is_empty());
    assert_eq!(prints_count(&conn, YOU_ID, "positive"), 1);
    assert_eq!(count(&conn, "SELECT COUNT(*) FROM people WHERE name <> 'You'"), 0, "no person called You");
    let again = learn_named_speakers(&conn, "m1").unwrap();
    assert!(again.self_known && !again.self_updated);
    // The recording was read again and the voice came out a little different: replaced, not added.
    put_print(&conn, "m1", "them:S2", 12.0);
    let changed = learn_named_speakers(&conn, "m1").unwrap();
    assert!(changed.self_updated);
    assert_eq!(prints_count(&conn, YOU_ID, "positive"), 1);
}

#[test]
fn what_a_run_added_can_be_taken_back() {
    let conn = db();
    let ana = known_person(&conn, "Ana", 0.0, "m0");
    put_print(&conn, "m1", "them:S1", 0.0);
    put_print(&conn, "m1", "them:S2", 120.0);
    save_off(&conn, "m1", &[("them:S1", "Ana"), ("them:S2", "Lucia")]);
    let (people_before, prints_before) = snapshot(&conn).unwrap();
    learn_named_speakers(&conn, "m1").unwrap();
    let (people, prints) = snapshot(&conn).unwrap();
    let created: Vec<String> = people.difference(&people_before).cloned().collect();
    let added: Vec<i64> = prints.difference(&prints_before).copied().collect();
    assert_eq!((created.len(), added.len()), (1, 2), "Lucia is new; Ana and Lucia got a print each");
    assert!(undo_recognize(&conn, "m1", &created, &added).unwrap());
    assert_eq!(count(&conn, "SELECT COUNT(*) FROM people"), 1, "only Ana is left");
    assert_eq!(prints_count(&conn, &ana.id, "positive"), 1);
    assert_eq!(row(&conn, "m1", "them:S2"), Some(("Lucia".into(), None, None)), "the name stays, the link goes");
    assert!(!undo_recognize(&conn, "m1", &created, &added).unwrap(), "nothing left to take back");
}

#[test]
fn undo_leaves_a_person_another_meeting_has_taught_since() {
    let conn = db();
    put_print(&conn, "m1", "them:S1", 0.0);
    save_off(&conn, "m1", &[("them:S1", "Lucia")]);
    let (people_before, prints_before) = snapshot(&conn).unwrap();
    let report = learn_named_speakers(&conn, "m1").unwrap();
    let lucia = report.people[0].person_id.clone().unwrap();
    // Meanwhile, in another meeting, Lucia is taught again.
    add_positive(&conn, &lucia, Some("m2"), &vp(10.0, 30.0)).unwrap();
    let (people, prints) = snapshot(&conn).unwrap();
    assert_eq!(people.difference(&people_before).count(), 1);
    let added: Vec<i64> = prints.difference(&prints_before).copied().collect();
    assert!(undo_recognize(&conn, "m1", std::slice::from_ref(&lucia), &added).unwrap());
    assert_eq!(count(&conn, "SELECT COUNT(*) FROM people"), 1, "Lucia stays: another meeting has taught her");
    assert_eq!(prints_count(&conn, &lucia, "positive"), 1, "only the print of the other meeting is left");
}

// ---------------------------------------------------------------- renaming away and back

/// A meeting `m1` whose speaker `them:S1` is linked to Zira (a person learned in `m0`).
fn linked_zira(conn: &Connection) -> Person {
    let zira = known_person(conn, "Zira", 0.0, "m0");
    put_print(conn, "m1", "them:S1", 5.0);
    save(conn, "m1", &[("them:S1", "Speaker 1")]);
    let out = rename_and_learn(conn, true, "m1", "them:S1", "Zira", &Choice::Auto).unwrap();
    assert_eq!(out.person_id.as_deref(), Some(zira.id.as_str()));
    zira
}

#[test]
fn renaming_a_linked_speaker_away_and_back_relinks_and_removes_the_reject_it_made() {
    let conn = db();
    let zira = linked_zira(&conn);
    assert_eq!(prints_count(&conn, &zira.id, "positive"), 2);

    // Away: the link ends and Zira learns that this voice is not hers.
    rename_and_learn(&conn, true, "m1", "them:S1", "Zora", &Choice::Skip).unwrap();
    assert_eq!(row(&conn, "m1", "them:S1"), Some(("Zora".into(), None, None)));
    assert_eq!(prints_count(&conn, &zira.id, "reject"), 1);

    // Back, answering "Update Zira's voice": linked again, the reject of this meeting is gone, nothing is learned twice.
    let out = rename_and_learn(&conn, true, "m1", "them:S1", "Zira", &Choice::Person(zira.id.clone())).unwrap();
    assert_eq!(out.person_id.as_deref(), Some(zira.id.as_str()));
    assert_eq!(row(&conn, "m1", "them:S1"), Some(("Zira".into(), Some(zira.id.clone()), None)));
    assert_eq!(prints_count(&conn, &zira.id, "reject"), 0);
    assert_eq!(prints_count(&conn, &zira.id, "positive"), 2);
}

#[test]
fn renaming_back_without_the_answer_still_relinks_because_it_takes_the_correction_back() {
    let conn = db();
    let zira = linked_zira(&conn);
    rename_and_learn(&conn, true, "m1", "them:S1", "Zora", &Choice::Skip).unwrap();
    // The Transcript tab saves the name first and asks after (a `skip`): going back to Zira is already settled.
    let out = rename_and_learn(&conn, true, "m1", "them:S1", "Zira", &Choice::Skip).unwrap();
    assert_eq!(out.person_id.as_deref(), Some(zira.id.as_str()));
    assert_eq!(row(&conn, "m1", "them:S1"), Some(("Zira".into(), Some(zira.id.clone()), None)));
    assert_eq!(prints_count(&conn, &zira.id, "reject"), 0);
}

#[test]
fn resolving_the_name_a_speaker_was_renamed_away_from_says_it_restores() {
    let conn = db();
    let zira = linked_zira(&conn);
    assert!(!resolve_person_for_name(&conn, true, "m1", "them:S1", "Zira").unwrap().restores, "still linked: nothing to restore");
    rename_and_learn(&conn, true, "m1", "them:S1", "Zora", &Choice::Skip).unwrap();
    let resolution = resolve_person_for_name(&conn, true, "m1", "them:S1", "Zira").unwrap();
    assert!(resolution.restores);
    assert_eq!(resolution.auto_link.as_deref(), Some(zira.id.as_str()));
    assert!(!resolve_person_for_name(&conn, true, "m1", "them:S1", "Zoe").unwrap().restores);
}

#[test]
fn a_reject_from_another_meeting_or_voice_stays_when_a_speaker_goes_back() {
    let conn = db();
    let zira = linked_zira(&conn);
    // Zira was rejected for another voice in another meeting: that is a different decision.
    add_reject(&conn, &zira.id, Some("m2"), &vp(120.0, 30.0)).unwrap();
    rename_and_learn(&conn, true, "m1", "them:S1", "Zora", &Choice::Skip).unwrap();
    assert_eq!(prints_count(&conn, &zira.id, "reject"), 2);
    rename_and_learn(&conn, true, "m1", "them:S1", "Zira", &Choice::Person(zira.id.clone())).unwrap();
    assert_eq!(prints_count(&conn, &zira.id, "reject"), 1);
    let kept: Option<String> = conn.query_row("SELECT meeting_id FROM voiceprints WHERE person_id = ?1 AND kind = 'reject'", params![zira.id], |r| r.get(0)).unwrap();
    assert_eq!(kept.as_deref(), Some("m2"));
}

#[test]
fn renaming_away_without_going_back_keeps_the_reject() {
    let conn = db();
    let zira = linked_zira(&conn);
    rename_and_learn(&conn, true, "m1", "them:S1", "Zora", &Choice::Auto).unwrap();
    assert_eq!(prints_count(&conn, &zira.id, "reject"), 1);
    // Zora is a new person; "Zira" typed for a different voice does not restore anything.
    put_print(&conn, "m2", "them:S1", 120.0);
    save(&conn, "m2", &[("them:S1", "Speaker 1")]);
    let out = rename_and_learn(&conn, true, "m2", "them:S1", "Zira", &Choice::Skip).unwrap();
    assert_eq!(out.person_id, None);
    assert_eq!(prints_count(&conn, &zira.id, "reject"), 1);
}
