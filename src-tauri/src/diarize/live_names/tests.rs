use super::*;

/// A voiceprint at `angle` degrees: the score of two prints is the cosine of the angle between them.
/// T_HI 0.70 is about 45.6 degrees, T_MID 0.55 about 56.6.
fn at(angle: f32) -> Vec<f32> {
    let a = angle.to_radians();
    vec![a.cos(), a.sin(), 0.0, 0.0]
}

fn person(id: &str, angle: f32) -> LivePerson {
    LivePerson {
        id: id.into(),
        name: id.to_string(),
        color: "#aaaaaa".into(),
        is_self: false,
        prints: PersonPrints { id: id.into(), positives: vec![at(angle)], rejects: Vec::new(), bonus: 0.0 },
    }
}

fn names_with(people: Vec<LivePerson>) -> LiveNames {
    let mut n = LiveNames::new(false, false);
    n.set_people(people);
    n
}

/// `secs` seconds of speech of cluster `cluster` at `angle`, in equal clips of 3 s or less.
fn speak(n: &mut LiveNames, cluster: usize, angle: f32, secs: f32) {
    let clips = (secs / 3.0).ceil() as usize;
    let each = secs / clips as f32;
    for _ in 0..clips {
        n.add_utterance(&LabelledUtterance { start_ms: 0, end_ms: (each * 1000.0) as u64, speaker: Some(cluster), new_speaker: false, embedding: Some(at(angle)), seconds: each });
    }
}

fn check(n: &mut LiveNames) -> Vec<LiveEvent> {
    n.evaluate()
}

#[test]
fn a_speaker_is_not_named_before_ten_seconds_of_clean_speech() {
    let mut n = names_with(vec![person("alice", 0.0)]);
    speak(&mut n, 0, 0.0, 9.0);
    assert!(!n.due());
    assert!(check(&mut n).is_empty());
    speak(&mut n, 0, 0.0, 3.0);
    assert!(n.due());
    let events = check(&mut n);
    assert_eq!(events.len(), 1);
    assert_eq!((events[0].speaker_id.as_str(), events[0].band), ("them:S1", "high"));
    assert_eq!(events[0].person.as_ref().map(|p| p.id.as_str()), Some("alice"));
}

#[test]
fn clips_under_one_and_a_fifth_seconds_do_not_count() {
    let mut n = names_with(vec![person("alice", 0.0)]);
    for _ in 0..40 {
        n.add_utterance(&LabelledUtterance { start_ms: 0, end_ms: 1_000, speaker: Some(0), new_speaker: false, embedding: Some(at(0.0)), seconds: 1.1 });
    }
    assert!(!n.due(), "44 s of clips that are too short");
    assert!(check(&mut n).is_empty());
}

#[test]
fn the_bands_are_the_ones_of_the_pass_after_the_meeting() {
    // 40 degrees: 0.77 (HIGH). 50 degrees: 0.64 (MID). 62 degrees: 0.47 (nothing).
    for (angle, band) in [(40.0, Some("high")), (50.0, Some("mid")), (62.0, None)] {
        let mut n = names_with(vec![person("alice", 0.0)]);
        speak(&mut n, 0, angle, 12.0);
        let events = check(&mut n);
        assert_eq!(events.first().map(|e| e.band), band, "{angle} degrees");
    }
}

#[test]
fn the_calendar_bonus_counts_like_after_the_meeting() {
    // 47.5 degrees scores 0.676: MID alone, HIGH with the 0.03 bonus.
    let mut alice = person("alice", 0.0);
    let mut plain = names_with(vec![alice.clone()]);
    speak(&mut plain, 0, 47.5, 12.0);
    assert_eq!(check(&mut plain)[0].band, "mid");
    alice.prints.bonus = voiceprint::CALENDAR_BONUS;
    let mut booked = names_with(vec![alice]);
    speak(&mut booked, 0, 47.5, 12.0);
    assert_eq!(check(&mut booked)[0].band, "high");
}

#[test]
fn a_person_goes_to_one_speaker_the_closer_one() {
    let mut n = names_with(vec![person("alice", 0.0)]);
    speak(&mut n, 0, 30.0, 12.0);
    speak(&mut n, 1, 10.0, 12.0);
    let events = check(&mut n);
    assert_eq!(events.len(), 1);
    assert_eq!(events[0].speaker_id, "them:S2", "the speaker closer to Alice gets the name");
}

#[test]
fn a_rejected_person_is_not_offered_again_for_that_voice() {
    let mut n = names_with(vec![person("alice", 0.0)]);
    speak(&mut n, 0, 50.0, 12.0);
    assert_eq!(check(&mut n)[0].band, "mid");
    n.reject("them:S1", "alice");
    assert!(n.shown("them:S1").is_none());
    speak(&mut n, 0, 50.0, 12.0);
    assert!(check(&mut n).is_empty(), "the same voice is not suggested as Alice again");
    assert_eq!(n.outcome().rejected, vec![("them:S1".to_string(), "alice".to_string())]);
}

#[test]
fn a_confirmed_name_is_locked_and_its_person_is_not_offered_elsewhere() {
    let mut n = names_with(vec![person("alice", 0.0)]);
    speak(&mut n, 0, 50.0, 12.0);
    check(&mut n);
    n.confirm("them:S1", "alice");
    speak(&mut n, 0, 80.0, 30.0);
    speak(&mut n, 1, 0.0, 12.0);
    let events = check(&mut n);
    assert!(events.is_empty(), "S1 is locked, S2 would be Alice but Alice is taken: {events:?}");
    assert_eq!(n.outcome().confirmed, vec![("them:S1".to_string(), "alice".to_string())]);
}

#[test]
fn a_name_the_user_typed_is_never_touched_and_its_person_is_not_given_to_another_speaker() {
    let mut n = names_with(vec![person("alice", 0.0)]);
    n.named("them:S1", "Alice");
    speak(&mut n, 0, 0.0, 30.0);
    speak(&mut n, 1, 0.0, 12.0);
    assert!(check(&mut n).is_empty(), "S1 is the user's; S2 may not take the Alice the user already placed");
    assert_eq!(n.outcome().typed, vec!["them:S1".to_string()]);
}

#[test]
fn typing_another_name_over_a_shown_match_is_remembered_as_a_reject_for_the_old_person() {
    let mut n = names_with(vec![person("alice", 0.0)]);
    speak(&mut n, 0, 0.0, 12.0);
    check(&mut n);
    n.named("them:S1", "Bob");
    assert_eq!(n.outcome().rejected, vec![("them:S1".to_string(), "alice".to_string())]);
    // The same name as the match is not a rejection.
    let mut same = names_with(vec![person("alice", 0.0)]);
    speak(&mut same, 0, 0.0, 12.0);
    check(&mut same);
    same.named("them:S1", "alice");
    assert!(same.outcome().rejected.is_empty());
}

#[test]
fn a_shown_high_name_flips_only_when_another_person_clearly_wins_twice_in_a_row() {
    let mut n = names_with(vec![person("alice", 0.0), person("bob", 80.0)]);
    speak(&mut n, 0, 0.0, 10.0);
    assert_eq!(check(&mut n)[0].person.as_ref().unwrap().id, "alice");
    // 30 s of a voice like Bob's: the running centroid is at 62.8 degrees, Bob 0.96 against Alice 0.46.
    speak(&mut n, 0, 80.0, 30.0);
    assert!(check(&mut n).is_empty(), "one check is not enough");
    assert_eq!(n.shown("them:S1").unwrap().0, "alice");
    speak(&mut n, 0, 80.0, 10.0);
    let events = check(&mut n);
    assert_eq!(events.len(), 1, "the second check in a row flips it");
    assert_eq!((events[0].band, events[0].person.as_ref().unwrap().id.as_str()), ("high", "bob"));
}

#[test]
fn a_challenger_that_does_not_clearly_win_never_flips_a_high_name() {
    let mut n = names_with(vec![person("alice", 0.0), person("bob", 30.0)]);
    speak(&mut n, 0, 14.0, 10.0);
    // Alice scores 0.97 and Bob 0.96: Bob does not beat her by the margin, however many checks pass.
    assert_eq!(check(&mut n)[0].person.as_ref().unwrap().id, "alice");
    for _ in 0..4 {
        speak(&mut n, 0, 16.0, 10.0);
        assert!(check(&mut n).is_empty());
    }
    assert_eq!(n.shown("them:S1").unwrap().0, "alice");
}

#[test]
fn a_shown_high_name_is_never_taken_away() {
    let mut n = names_with(vec![person("alice", 0.0)]);
    speak(&mut n, 0, 0.0, 10.0);
    check(&mut n);
    speak(&mut n, 0, 90.0, 300.0);
    for _ in 0..3 {
        assert!(check(&mut n).is_empty());
    }
    assert_eq!(n.shown("them:S1").unwrap().0, "alice");
}

#[test]
fn a_suggestion_becomes_a_name_at_once_when_the_same_person_is_now_a_clear_match() {
    let mut n = names_with(vec![person("alice", 0.0)]);
    speak(&mut n, 0, 50.0, 10.0);
    assert_eq!(check(&mut n)[0].band, "mid");
    speak(&mut n, 0, 0.0, 40.0);
    let events = check(&mut n);
    assert_eq!((events[0].band, events[0].person.as_ref().unwrap().id.as_str()), ("high", "alice"));
}

#[test]
fn a_suggestion_ends_after_two_checks_that_no_longer_find_the_person() {
    let mut n = names_with(vec![person("alice", 0.0)]);
    speak(&mut n, 0, 50.0, 10.0);
    check(&mut n);
    speak(&mut n, 0, 90.0, 60.0);
    assert!(check(&mut n).is_empty());
    speak(&mut n, 0, 90.0, 10.0);
    let events = check(&mut n);
    assert_eq!(events.len(), 1);
    assert_eq!(events[0].band, "none");
}

#[test]
fn the_users_own_voice_is_matched_in_person_and_never_in_an_online_meeting() {
    let mut you = person("you", 0.0);
    you.is_self = true;
    let mut online = names_with(vec![you.clone()]);
    speak(&mut online, 0, 0.0, 12.0);
    assert!(check(&mut online).is_empty(), "online, You is the mic: the remote speakers are never You");
    let mut room = LiveNames::new(true, false);
    room.set_people(vec![you]);
    speak(&mut room, 2, 0.0, 12.0);
    let events = check(&mut room);
    assert_eq!(events.len(), 1);
    assert_eq!(events[0].speaker_id, "speaker_2", "the in-person key of the diarized speaker");
    assert!(events[0].person.as_ref().unwrap().is_self);
}

#[test]
fn with_deepgram_naming_an_utterance_belongs_to_the_tag_of_its_line() {
    let mut n = LiveNames::new(false, true);
    n.set_people(vec![person("alice", 0.0)]);
    let clip = |start: u64| LabelledUtterance { start_ms: start, end_ms: start + 3_000, speaker: Some(0), new_speaker: false, embedding: Some(at(0.0)), seconds: 3.0 };
    for i in 0..4 {
        n.add_utterance(&clip(i * 3_000));
    }
    assert!(!n.due(), "no line has arrived: nobody knows who spoke");
    n.add_line("S2", 0, 12_000);
    assert!(n.due());
    let events = n.evaluate();
    assert_eq!(events[0].speaker_id, "them:S2", "Deepgram's tag names the speaker, not the local cluster");
}

#[test]
fn an_utterance_no_line_covers_is_dropped() {
    let mut n = LiveNames::new(false, true);
    n.set_people(vec![person("alice", 0.0)]);
    for i in 0..4 {
        n.add_utterance(&LabelledUtterance { start_ms: i * 3_000, end_ms: i * 3_000 + 3_000, speaker: Some(0), new_speaker: false, embedding: Some(at(0.0)), seconds: 3.0 });
    }
    n.add_line("S1", 100_000, 105_000);
    assert!(!n.due());
}

#[test]
fn nothing_is_matched_without_people() {
    let mut n = names_with(Vec::new());
    speak(&mut n, 0, 0.0, 30.0);
    assert!(check(&mut n).is_empty());
}
