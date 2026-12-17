//! After a meeting whose lines Deepgram named: each line is checked against the voices of the meeting.
//!
//! Live, Deepgram decides who speaks within a second or two, and never takes it back. It is right most of the time,
//! but in four of six measured meetings it also opened a speaker that is no person: short pieces of everyone, in the
//! middle of their sentences, all under one name. The voice model on this PC hears the whole meeting, so afterwards
//! it knows which voices there really are, and each line goes to the one it sounds like. Deepgram still decides where
//! one line ends and the next begins (finer than the voice clips), and its own label counts when the voice is unclear.
//!
//! Measured on six AMI meetings streamed to Deepgram (almost three hours), words under the wrong person: 4.6% before,
//! 2.8% after (3.2% at call quality), and 31 speakers became 26 or 27 (24 real ones). The voice model alone is not as good as both together. During the meeting the
//! same check did not help (too little of each voice yet, and names that keep changing), so it runs only once, at the
//! end.

use std::collections::{BTreeMap, HashMap, HashSet};

use rusqlite::{params, Connection};

use super::cluster::{cosine, normalize, RefineConfig};
use super::memory::{audio_is_in_person, by_user, ensure_row, is_default_name, line_cap_ms, speaker_key};
use super::offline::label_utterances;
use super::pipeline::LabelledUtterance;

/// How much Deepgram's own label counts, next to a voice likeness of 0 to 1 over the same time.
const LABEL_WEIGHT: f32 = 0.2;
/// Shortest time a line's label counts for, in seconds: a one-word line has next to none.
const MIN_LABEL_SECONDS: f32 = 0.3;
/// How much the lines of a label without a known voice must sound like the people they go to. With one of the people of
/// those meetings cut to about 6 s, they kept most of their words at least as often as with Deepgram's labels alone.
const SAME_VOICE: f32 = 0.4;
/// A voice clip tells what Deepgram's label means when at least this share of it lies in one line.
const CLEAR_SHARE: f32 = 0.5;

/// A saved line of the other side.
#[derive(Debug, Clone, PartialEq)]
pub struct Line {
    pub id: String,
    pub start_ms: u64,
    pub end_ms: u64,
    pub tag: String,
    /// The user gave this line its speaker during the meeting: it stays as it is.
    pub by_hand: bool,
}

/// The lines to change, as `(id, new tag)`. `named`: tags of speakers that carry a name.
pub fn plan(lines: &[Line], history: &[LabelledUtterance], named: &HashSet<String>, config: RefineConfig) -> Vec<(String, String)> {
    let found = label_utterances(history, config);
    if found.speakers < 2 {
        return Vec::new(); // one voice, or too little to tell: nothing here is surer than Deepgram
    }
    // The voice of each person, from the clips that are certainly theirs.
    let mut voices: Vec<Vec<f32>> = vec![Vec::new(); found.speakers];
    for (clip, own) in history.iter().zip(&found.own) {
        let (Some(print), Some(person)) = (&clip.embedding, own) else { continue };
        let voice = &mut voices[*person];
        voice.resize(print.len(), 0.0);
        voice.iter_mut().zip(print).for_each(|(v, x)| *v += x * clip.seconds);
    }
    let voices: Vec<Vec<f32>> = voices.iter().map(|v| normalize(v)).collect();

    // Which clips each line shares time with: (clip, seconds, share of the clip's time inside lines).
    let clips: Vec<(&LabelledUtterance, Vec<f32>)> = history
        .iter()
        .filter_map(|u| u.embedding.as_ref().map(|print| (u, voices.iter().map(|v| cosine(v, print)).collect())))
        .collect();
    let overlap = |l: &Line, u: &LabelledUtterance| l.end_ms.min(u.end_ms).saturating_sub(l.start_ms.max(u.start_ms)) as f32 / 1000.0;
    let inside: Vec<f32> = clips.iter().map(|(u, _)| lines.iter().map(|l| overlap(l, u)).sum()).collect();
    let shared: Vec<Vec<(usize, f32, f32)>> = lines
        .iter()
        .map(|l| {
            let seconds = clips.iter().enumerate().map(|(c, (u, _))| (c, overlap(l, u)));
            seconds.filter(|(_, s)| *s > 0.0).map(|(c, s)| (c, s, s / inside[c])).collect()
        })
        .collect();

    // What each of Deepgram's labels means: the share of its clear clips that is each person's.
    let mut meaning: HashMap<&str, Vec<f32>> = HashMap::new();
    for (line, shared) in lines.iter().zip(&shared) {
        for &(c, seconds, share) in shared.iter().filter(|(_, _, share)| *share >= CLEAR_SHARE) {
            debug_assert!(share <= 1.001);
            if let Some(person) = best(&clips[c].1) {
                meaning.entry(line.tag.as_str()).or_insert_with(|| vec![0.0; voices.len()])[person] += seconds;
            }
        }
    }
    for people in meaning.values_mut() {
        let total: f32 = people.iter().sum();
        people.iter_mut().for_each(|s| *s /= total.max(f32::EPSILON));
    }

    let mut person_of: Vec<Option<usize>> = Vec::with_capacity(lines.len());
    // How much the line's own clips sound like the person it goes to (none without a clip), and for how many seconds.
    let mut likeness: Vec<Option<(f32, f32)>> = Vec::with_capacity(lines.len());
    for (line, shared) in lines.iter().zip(&shared) {
        let mut score = vec![0.0f32; voices.len()];
        for &(c, seconds, share) in shared {
            score.iter_mut().zip(&clips[c].1).for_each(|(s, likeness)| *s += seconds * share * likeness);
        }
        if let Some(people) = meaning.get(line.tag.as_str()) {
            let weight = LABEL_WEIGHT * ((line.end_ms.saturating_sub(line.start_ms)) as f32 / 1000.0).max(MIN_LABEL_SECONDS);
            score.iter_mut().zip(people).for_each(|(s, p)| *s += weight * p);
        }
        let person = best(&score).filter(|&p| score[p] > 0.0);
        let heard: f32 = shared.iter().map(|(_, seconds, share)| seconds * share).sum();
        likeness.push(person.filter(|_| heard > 0.0).map(|p| shared.iter().map(|&(c, seconds, share)| seconds * share * clips[c].1[p]).sum::<f32>() / heard).map(|l| (l, heard)));
        person_of.push(person);
    }

    // Each person keeps the tag most of their speech already has, so names and colours stay; one tag each.
    let mut weight: BTreeMap<(usize, &str), u64> = BTreeMap::new();
    for (line, person) in lines.iter().zip(&person_of) {
        if let Some(person) = person {
            *weight.entry((*person, line.tag.as_str())).or_default() += line.end_ms.saturating_sub(line.start_ms).max(1);
        }
    }
    let mut pairs: Vec<((usize, &str), u64)> = weight.into_iter().collect();
    pairs.sort_by(|a, b| b.1.cmp(&a.1).then(a.0.cmp(&b.0)));
    let mut tag_of: HashMap<usize, String> = HashMap::new();
    // A voice the user gave to one tag by hand (most of its time) belongs to it, and that blocks the tag for nobody:
    // two voices joined into one speaker both keep that tag.
    let by_hand = tags_by_hand(lines, &person_of);
    tag_of.extend(by_hand.iter().map(|(person, tag)| (*person, tag.to_string())));
    let mut taken: HashSet<String> = HashSet::new();
    for ((person, tag), _) in pairs {
        if !tag_of.contains_key(&person) && !taken.contains(tag) {
            tag_of.insert(person, tag.to_string());
            taken.insert(tag.to_string());
        }
    }
    taken.extend(by_hand.values().map(|tag| tag.to_string()));
    // A voice Deepgram never told apart gets a number of its own, after all the others.
    let next = lines.iter().map(|l| &l.tag).chain(named).filter_map(|t| t.strip_prefix('S')?.parse::<u32>().ok()).max().unwrap_or(0) + 1;
    let mut without: Vec<usize> = person_of.iter().flatten().copied().filter(|p| !tag_of.contains_key(p)).collect();
    without.sort_unstable();
    without.dedup();
    for (number, person) in (next..).zip(without) {
        tag_of.insert(person, format!("S{number}"));
    }

    // Nobody's voice is known for some labels. Such a label holds leftovers of the others, or a person who spoke too
    // little to tell. It is leftovers when most of it does sound like the people its lines go to.
    let mut sounds_like_others: HashMap<&str, (f32, f32)> = HashMap::new();
    for (line, likeness) in lines.iter().zip(&likeness) {
        if let Some((likeness, seconds)) = likeness {
            let of = sounds_like_others.entry(line.tag.as_str()).or_default();
            of.0 += likeness * seconds;
            of.1 += seconds;
        }
    }
    let leftovers = |tag: &str| sounds_like_others.get(tag).is_some_and(|(sum, seconds)| sum / seconds >= SAME_VOICE);

    lines
        .iter()
        .zip(&person_of)
        .filter(|(line, _)| taken.contains(&line.tag) || leftovers(&line.tag))
        // A speaker with a name and no voice of their own keeps their lines: the user said they exist.
        .filter(|(line, _)| !line.by_hand && (taken.contains(&line.tag) || !named.contains(&line.tag)))
        .filter_map(|(line, person)| {
            let tag = tag_of.get(&(*person)?)?;
            (*tag != line.tag).then(|| (line.id.clone(), tag.clone()))
        })
        .collect()
}

/// The tag each person's voice belongs to because the user gave more than half of its line time to it by hand.
fn tags_by_hand<'a>(lines: &'a [Line], person_of: &[Option<usize>]) -> HashMap<usize, &'a str> {
    let mut total: HashMap<usize, u64> = HashMap::new();
    let mut given: BTreeMap<(usize, &str), u64> = BTreeMap::new();
    for (line, person) in lines.iter().zip(person_of) {
        let Some(person) = person else { continue };
        let ms = line.end_ms.saturating_sub(line.start_ms).max(1);
        *total.entry(*person).or_default() += ms;
        if line.by_hand {
            *given.entry((*person, line.tag.as_str())).or_default() += ms;
        }
    }
    // More than half of a voice's time can only be on one tag.
    given.into_iter().filter(|((person, _), ms)| ms * 2 > total[person]).map(|((person, tag), _)| (person, tag)).collect()
}

fn best(scores: &[f32]) -> Option<usize> {
    scores.iter().enumerate().max_by(|a, b| a.1.total_cmp(b.1).then(b.0.cmp(&a.0))).map(|(i, _)| i)
}

/// What the check needs of a saved meeting.
#[derive(Debug, Default)]
pub struct Saved {
    pub lines: Vec<Line>,
    /// Tags of speakers that carry a name.
    pub named: HashSet<String>,
    in_person: bool,
}

/// Reads the lines of a meeting. `by_hand`: ids of lines the user gave to someone.
pub fn load(conn: &Connection, meeting_id: &str, by_hand: &HashSet<String>) -> rusqlite::Result<Saved> {
    let in_person = audio_is_in_person(conn, meeting_id);
    let mut lines = Vec::new();
    {
        let mut stmt = conn
            .prepare("SELECT id, timestamp_ms, text, speaker_tag FROM transcript_segments WHERE meeting_id = ?1 AND speaker <> 'User' AND timestamp_ms >= 0 ORDER BY timestamp_ms")?;
        let rows = stmt
            .query_map(params![meeting_id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)? as u64, r.get::<_, String>(2)?, r.get::<_, Option<String>>(3)?)))?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        for (i, (id, start_ms, text, tag)) in rows.iter().enumerate() {
            let Some(tag) = tag else { continue };
            // Saved lines have no duration: as in speaker memory, one lasts as long as its words take, or until the next.
            let next = rows.get(i + 1).map_or(u64::MAX, |n| n.1);
            let end_ms = next.min(start_ms + line_cap_ms(text));
            lines.push(Line { id: id.clone(), start_ms: *start_ms, end_ms, tag: tag.clone(), by_hand: by_hand.contains(id) });
        }
    }
    let mut tags: Vec<&String> = lines.iter().map(|l| &l.tag).collect();
    tags.sort_unstable();
    tags.dedup();
    let mut named = HashSet::new();
    for tag in tags {
        if by_user(tag) {
            named.insert(tag.clone()); // made by typing a name
            continue;
        }
        let Some(key) = speaker_key(tag, in_person) else { continue };
        if is_named(conn, meeting_id, &key) {
            named.insert(tag.clone());
        }
    }
    Ok(Saved { lines, named, in_person })
}

/// Saves the new tags of [`plan`], in one step. What changed in the database since [`load`] stays: a line that has
/// another speaker by now is left alone, and so is a speaker who has lines or a name. Returns how many lines moved.
pub fn apply(conn: &Connection, meeting_id: &str, saved: &Saved, moves: &[(String, String)]) -> rusqlite::Result<usize> {
    let old: HashMap<&str, &str> = saved.lines.iter().map(|l| (l.id.as_str(), l.tag.as_str())).collect();
    let tx = conn.unchecked_transaction()?;
    let mut moved = 0;
    let mut left: HashSet<&str> = HashSet::new();
    for (id, tag) in moves {
        let Some(from) = old.get(id.as_str()) else { continue };
        let person = if saved.in_person { speaker_key(tag, true) } else { None };
        let changed = tx.execute(
            "UPDATE transcript_segments SET speaker_tag = ?3, speaker_id = COALESCE(?4, speaker_id) WHERE meeting_id = ?1 AND id = ?2 AND speaker_tag = ?5",
            params![meeting_id, id, tag, person, from],
        )?;
        if changed > 0 {
            left.insert(from);
            moved += changed;
            if let Some(key) = &person {
                ensure_row(&tx, meeting_id, key, true)?; // in person a line shows the name of its speaker's row
            }
        }
    }
    // A speaker left without lines was never a person: their row goes too.
    for tag in left {
        let lines: i64 = tx.query_row("SELECT COUNT(*) FROM transcript_segments WHERE meeting_id = ?1 AND speaker_tag = ?2", params![meeting_id, tag], |r| r.get(0))?;
        let Some(key) = speaker_key(tag, saved.in_person).filter(|_| lines == 0) else { continue };
        if !is_named(&tx, meeting_id, &key) {
            tx.execute("DELETE FROM meeting_speakers WHERE meeting_id = ?1 AND speaker_id = ?2", params![meeting_id, key])?;
        }
    }
    tx.commit()?;
    Ok(moved)
}

/// Whether the saved speaker carries a name the user gave.
fn is_named(conn: &Connection, meeting_id: &str, key: &str) -> bool {
    conn.query_row("SELECT display_name FROM meeting_speakers WHERE meeting_id = ?1 AND speaker_id = ?2", params![meeting_id, key], |r| r.get::<_, String>(0))
        .is_ok_and(|name| !is_default_name(&name))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::migrations;

    /// Three voices at right angles, with a little of `seed` so clips are not identical.
    fn voice(person: usize, seed: usize) -> Vec<f32> {
        let mut v = vec![0.0f32; 8];
        v[person] = 1.0;
        v[4 + seed % 4] = 0.3;
        normalize(&v)
    }

    fn clip(start_ms: u64, person: usize) -> LabelledUtterance {
        let embedding = Some(voice(person, (start_ms / 3_000) as usize));
        LabelledUtterance { start_ms, end_ms: start_ms + 3_000, speaker: None, new_speaker: false, embedding, seconds: 3.0 }
    }

    fn line(i: usize, tag: &str) -> Line {
        Line { id: format!("l{i}"), start_ms: i as u64 * 4_000, end_ms: i as u64 * 4_000 + 3_000, tag: tag.into(), by_hand: false }
    }

    /// One line and one clip every 4 s: `(Deepgram's tag, who really speaks)`.
    fn meeting(turns: &[(&str, usize)]) -> (Vec<Line>, Vec<LabelledUtterance>) {
        (turns.iter().enumerate().map(|(i, (tag, _))| line(i, tag)).collect(), turns.iter().enumerate().map(|(i, (_, p))| clip(i as u64 * 4_000, *p)).collect())
    }

    /// Two people who talk in turn; S3 holds one stray line of each.
    const LEFTOVERS: [(&str, usize); 12] =
        [("S1", 0), ("S2", 1), ("S1", 0), ("S2", 1), ("S3", 0), ("S2", 1), ("S1", 0), ("S3", 1), ("S1", 0), ("S2", 1), ("S1", 0), ("S2", 1)];

    fn moves(list: &[(&str, &str)]) -> Vec<(String, String)> {
        list.iter().map(|(a, b)| (a.to_string(), b.to_string())).collect()
    }

    #[test]
    fn the_lines_of_a_speaker_made_of_leftovers_go_back_to_who_said_them() {
        let (lines, history) = meeting(&LEFTOVERS);
        assert_eq!(plan(&lines, &history, &HashSet::new(), RefineConfig::default()), moves(&[("l4", "S1"), ("l7", "S2")]));
    }

    #[test]
    fn right_labels_are_left_alone() {
        let (lines, history) = meeting(&[("S2", 0), ("S1", 1), ("S2", 0), ("S1", 1), ("S2", 0), ("S1", 1)]);
        assert!(plan(&lines, &history, &HashSet::new(), RefineConfig::default()).is_empty());
    }

    #[test]
    fn a_line_given_to_someone_by_hand_stays() {
        let (mut lines, history) = meeting(&LEFTOVERS);
        lines[4].by_hand = true;
        assert_eq!(plan(&lines, &history, &HashSet::new(), RefineConfig::default()), moves(&[("l7", "S2")]));
    }

    #[test]
    fn a_named_speaker_without_a_voice_of_their_own_keeps_their_lines() {
        let (lines, history) = meeting(&LEFTOVERS);
        let named = HashSet::from(["S3".to_string()]);
        assert!(plan(&lines, &history, &named, RefineConfig::default()).is_empty());
    }

    #[test]
    fn two_people_under_one_label_come_apart() {
        let (lines, history) = meeting(&[("S1", 0), ("S2", 1), ("S1", 0), ("S2", 2), ("S1", 0), ("S2", 1), ("S2", 2), ("S2", 1), ("S1", 0), ("S2", 2), ("S2", 1)]);
        assert_eq!(plan(&lines, &history, &HashSet::new(), RefineConfig::default()), moves(&[("l3", "S3"), ("l6", "S3"), ("l9", "S3")]));
    }

    #[test]
    fn one_voice_or_no_voiceprints_change_nothing() {
        let (lines, history) = meeting(&[("S1", 0), ("S2", 0), ("S1", 0), ("S2", 0)]);
        assert!(plan(&lines, &history, &HashSet::new(), RefineConfig::default()).is_empty());
        assert!(plan(&lines, &[], &HashSet::new(), RefineConfig::default()).is_empty());
    }

    #[test]
    fn a_line_without_a_voice_clip_follows_what_its_label_means() {
        let (mut lines, history) = meeting(&LEFTOVERS);
        lines.push(Line { id: "quiet".into(), start_ms: 100_000, end_ms: 100_200, tag: "S2".into(), by_hand: false });
        let plan = plan(&lines, &history, &HashSet::new(), RefineConfig::default());
        assert!(plan.iter().all(|(id, _)| id != "quiet"));
    }

    /// Speaker 2 was joined into Speaker 1 by hand: S1's own voice (0), the joined voice (1, every line by hand, tagged
    /// S1) and a third speaker S3 (2). `first`, `joined`: how many lines of voice 0 and 1.
    fn joined(first: usize, joined: usize) -> (Vec<Line>, Vec<LabelledUtterance>) {
        let mut turns: Vec<(&str, usize)> = Vec::new();
        for i in 0..first.max(joined) {
            if i < first {
                turns.push(("S1", 0));
            }
            if i < joined {
                turns.push(("S1", 1));
            }
            turns.push(("S3", 2));
        }
        let (mut lines, history) = meeting(&turns);
        for (line, (_, voice)) in lines.iter_mut().zip(&turns) {
            line.by_hand = *voice == 1;
        }
        (lines, history)
    }

    #[test]
    fn two_voices_joined_into_one_speaker_by_hand_both_keep_its_tag() {
        // Either voice may be the one that said more: nobody gets a new number, no line wanders off.
        for (first, second) in [(5, 4), (4, 5), (3, 8), (8, 3)] {
            let (lines, history) = joined(first, second);
            assert!(plan(&lines, &history, &HashSet::new(), RefineConfig::default()).is_empty(), "{first} and {second} lines");
        }
    }

    #[test]
    fn the_voice_given_to_a_tag_by_hand_takes_it_without_blocking_it_for_the_other() {
        let (lines, _) = joined(4, 5);
        let person_of: Vec<Option<usize>> = lines.iter().map(|l| Some(if l.by_hand { 1 } else { 0 })).collect();
        assert_eq!(tags_by_hand(&lines, &person_of), HashMap::from([(1, "S1")]));
        // Less than half of its time by hand: the normal rule decides.
        let mut some = lines.clone();
        some.iter_mut().filter(|l| l.by_hand).take(3).for_each(|l| l.by_hand = false);
        assert!(tags_by_hand(&some, &person_of).is_empty());
    }

    #[test]
    fn without_a_hand_given_tag_the_other_voice_still_gets_a_number_of_its_own() {
        // The same meeting, the user did nothing by hand: the voice that said less is another speaker.
        let (mut lines, history) = joined(4, 5);
        lines.iter_mut().for_each(|l| l.by_hand = false);
        let moved = plan(&lines, &history, &HashSet::new(), RefineConfig::default());
        assert_eq!(moved.len(), 4);
        assert!(moved.iter().all(|(_, tag)| tag == "S4"));
    }

    fn check_meeting(conn: &Connection, history: &[LabelledUtterance], by_hand: &HashSet<String>) -> usize {
        let saved = load(conn, "m", by_hand).unwrap();
        let moves = plan(&saved.lines, history, &saved.named, RefineConfig::default());
        apply(conn, "m", &saved, &moves).unwrap()
    }

    fn db(lines: &[Line], in_person: bool) -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        migrations::run(&conn).unwrap();
        conn.execute("INSERT INTO meetings (id, title, start_time) VALUES ('m', 'T', '2026-01-01T10:00:00Z')", []).unwrap();
        conn.execute("UPDATE meetings SET audio_mode = ?1", [if in_person { "in_person" } else { "online" }]).unwrap();
        for l in lines {
            let id = if in_person { speaker_key(&l.tag, true).unwrap() } else { "them".to_string() };
            conn.execute(
                "INSERT INTO transcript_segments (id, meeting_id, text, speaker, speaker_id, speaker_tag, timestamp_ms, is_final, created_at)
                 VALUES (?1, 'm', 'one two three four five', 'Them', ?2, ?3, ?4, 1, 't')",
                params![l.id, id, l.tag, l.start_ms as i64],
            )
            .unwrap();
        }
        conn
    }

    fn saved(conn: &Connection, id: &str) -> (String, String) {
        conn.query_row("SELECT speaker_tag, speaker_id FROM transcript_segments WHERE id = ?1", [id], |r| Ok((r.get(0)?, r.get(1)?))).unwrap()
    }

    #[test]
    fn a_saved_meeting_is_corrected_and_the_leftover_speaker_disappears() {
        let (lines, history) = meeting(&LEFTOVERS);
        let conn = db(&lines, false);
        for (id, name) in [("them:S1", "Speaker 1"), ("them:S3", "Speaker 3")] {
            conn.execute("INSERT INTO meeting_speakers (meeting_id, speaker_id, display_name, source) VALUES ('m', ?1, ?2, 'remote_tag')", [id, name]).unwrap();
        }
        assert_eq!(check_meeting(&conn, &history, &HashSet::new()), 2);
        assert_eq!(saved(&conn, "l4"), ("S1".into(), "them".into()));
        assert_eq!(saved(&conn, "l7"), ("S2".into(), "them".into()));
        let left: Vec<String> = conn.prepare("SELECT speaker_id FROM meeting_speakers").unwrap().query_map([], |r| r.get(0)).unwrap().map(Result::unwrap).collect();
        assert_eq!(left, ["them:S1"]);
        assert_eq!(check_meeting(&conn, &history, &HashSet::new()), 0, "a second look changes nothing");
    }

    #[test]
    fn a_line_the_user_moved_during_the_meeting_is_not_moved_back() {
        let (lines, history) = meeting(&LEFTOVERS);
        let conn = db(&lines, false);
        conn.execute("UPDATE transcript_segments SET speaker_tag = 'S2' WHERE id = 'l2'", []).unwrap(); // the user: l2 is S2
        check_meeting(&conn, &history, &HashSet::from(["l2".to_string()]));
        assert_eq!(saved(&conn, "l0").0, "S1");
        assert_eq!(saved(&conn, "l2").0, "S2");
    }

    #[test]
    fn a_person_the_user_made_gets_their_other_lines_too() {
        // Deepgram put a third voice under S2; the user gave one of those lines to a new person, X1.
        let (mut lines, history) =
            meeting(&[("S1", 0), ("S2", 1), ("S1", 0), ("S2", 2), ("S1", 0), ("S2", 1), ("S2", 2), ("S2", 1), ("S1", 0), ("S2", 2), ("S2", 1), ("S2", 1)]);
        let by_hand = HashSet::from(["l3".to_string()]);
        lines[3].tag = "X1".into();
        for in_person in [false, true] {
            let conn = db(&lines, in_person);
            assert_eq!(check_meeting(&conn, &history, &by_hand), 2);
            let id = if in_person { "manual_X1" } else { "them" };
            for line in ["l3", "l6", "l9"] {
                assert_eq!(saved(&conn, line), ("X1".into(), id.into()), "{line}");
            }
        }
    }

    #[test]
    fn what_changed_since_the_lines_were_read_stays() {
        let (lines, history) = meeting(&LEFTOVERS);
        let conn = db(&lines, false);
        conn.execute("INSERT INTO meeting_speakers (meeting_id, speaker_id, display_name, source) VALUES ('m', 'them:S3', 'Speaker 3', 'remote_tag')", []).unwrap();
        let saved_then = load(&conn, "m", &HashSet::new()).unwrap();
        let moves = plan(&saved_then.lines, &history, &saved_then.named, RefineConfig::default());
        conn.execute("UPDATE transcript_segments SET speaker_tag = 'S2' WHERE id = 'l4'", []).unwrap();
        conn.execute("UPDATE meeting_speakers SET display_name = 'Erin' WHERE speaker_id = 'them:S3'", []).unwrap();
        assert_eq!(apply(&conn, "m", &saved_then, &moves).unwrap(), 1);
        assert_eq!(saved(&conn, "l4").0, "S2");
        let name: String = conn.query_row("SELECT display_name FROM meeting_speakers WHERE speaker_id = 'them:S3'", [], |r| r.get(0)).unwrap();
        assert_eq!(name, "Erin");
    }

    #[test]
    fn a_line_of_someone_who_said_too_little_stays_when_it_sounds_like_nobody_known() {
        let (mut lines, mut history) = meeting(&[("S1", 0), ("S2", 1), ("S1", 0), ("S2", 1), ("S1", 0), ("S2", 1), ("S1", 0), ("S2", 1)]);
        lines.push(line(8, "S3"));
        // A short clip of a third voice: not enough to be a person, and like neither of the two.
        history.push(LabelledUtterance { seconds: 1.5, end_ms: 33_500, ..clip(32_000, 2) });
        assert!(plan(&lines, &history, &HashSet::new(), RefineConfig::default()).is_empty());
    }

    #[test]
    fn a_new_voice_in_a_meeting_in_person_gets_a_speaker_row() {
        let (lines, history) = meeting(&[("S1", 0), ("S2", 1), ("S1", 0), ("S2", 2), ("S1", 0), ("S2", 1), ("S2", 2), ("S2", 1), ("S1", 0), ("S2", 2), ("S2", 1)]);
        let conn = db(&lines, true);
        assert_eq!(check_meeting(&conn, &history, &HashSet::new()), 3);
        let name: String = conn.query_row("SELECT display_name FROM meeting_speakers WHERE speaker_id = 'speaker_2'", [], |r| r.get(0)).unwrap();
        assert_eq!(name, "Speaker 3");
    }

    #[test]
    fn in_person_lines_change_their_speaker_id_too() {
        let (lines, history) = meeting(&LEFTOVERS);
        let conn = db(&lines, true);
        assert_eq!(check_meeting(&conn, &history, &HashSet::new()), 2);
        assert_eq!(saved(&conn, "l4"), ("S1".into(), speaker_key("S1", true).unwrap()));
    }
}
