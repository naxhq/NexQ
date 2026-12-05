//! Putting speaker turns on saved transcript lines, for meetings whose lines
//! carry no speaker (an import with an engine that does not tell speakers
//! apart, a live meeting with a local engine).
//!
//! A line is assigned only when the turns say so clearly; every other line is
//! left as it is. Times here are milliseconds of audio.
//!
//! Two kinds of line time exist:
//! * [`Timing::Exact`]: the line's time is when its speech began in the audio
//!   (an import, or a transcript made again from the recording). The line has no
//!   saved end: it lasts as long as its words take, and not past the next line.
//! * [`Timing::Emit`]: the live local engines stamp the moment they handed the
//!   line over, which is after the speech. The window of audio is estimated the
//!   way the live labeller does ([`crate::diarize::live::window_of`]), so it is
//!   less sure and a clearer overlap is required.

use std::collections::{BTreeMap, HashMap, HashSet};

use super::offline::Turn;

/// How the time of a saved line relates to its audio.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Timing {
    Exact,
    Emit,
}

/// A line to place: where its speech most likely was.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Candidate {
    pub id: String,
    pub start_ms: i64,
    pub end_ms: i64,
    pub timing: Timing,
}

/// A line's speech is taken to last this long per word (2.5 words a second), at least [`MIN_LINE_MS`], at most [`MAX_LINE_MS`].
const WORD_MS: i64 = 400;
const MIN_LINE_MS: i64 = 800;
const MAX_LINE_MS: i64 = 20_000;

/// How long a line of `text` lasts when nothing else says.
pub fn estimated_ms(text: &str) -> i64 {
    (text.split_whitespace().count() as i64 * WORD_MS).clamp(MIN_LINE_MS, MAX_LINE_MS)
}

/// The window of a line whose time is when its speech began: its words take about [`estimated_ms`], and the
/// next line (`next_start_ms`) ends it sooner.
pub fn exact_window(at_ms: i64, text: &str, next_start_ms: Option<i64>) -> (i64, i64) {
    let mut end = at_ms + estimated_ms(text);
    if let Some(next) = next_start_ms {
        end = end.min(next.max(at_ms + 1));
    }
    (at_ms, end)
}

/// What a line needs to be assigned.
#[derive(Debug, Clone, Copy)]
struct Bar {
    /// Most speech of one speaker inside the window, at least (ms), or half the window when that is less.
    min_ms: i64,
    /// Share of the line's turn overlap that one speaker holds.
    share: f64,
    /// Share of the window that speaker's speech covers.
    cover: f64,
}

fn bar(timing: Timing) -> Bar {
    match timing {
        Timing::Exact => Bar { min_ms: 300, share: 0.6, cover: 0.0 },
        Timing::Emit => Bar { min_ms: 500, share: 0.75, cover: 0.3 },
    }
}

/// Milliseconds of each speaker inside `[start_ms, end_ms)`. `turns` are in time order.
fn overlaps(turns: &[Turn], start_ms: i64, end_ms: i64) -> BTreeMap<usize, i64> {
    let mut out = BTreeMap::new();
    if end_ms <= start_ms {
        return out;
    }
    let from = turns.partition_point(|t| (t.end_ms as i64) <= start_ms);
    for t in &turns[from..] {
        if t.start_ms as i64 >= end_ms {
            // Turns are in order of start: nothing later can overlap.
            break;
        }
        let ms = (t.end_ms as i64).min(end_ms) - (t.start_ms as i64).max(start_ms);
        if ms > 0 {
            *out.entry(t.speaker).or_insert(0) += ms;
        }
    }
    out
}

/// The speaker of each candidate, or `None` when the turns are not clear about it.
pub fn assign(candidates: &[Candidate], turns: &[Turn]) -> Vec<Option<usize>> {
    candidates
        .iter()
        .map(|c| {
            let window = c.end_ms - c.start_ms;
            if window <= 0 {
                return None;
            }
            let by_speaker = overlaps(turns, c.start_ms, c.end_ms);
            let total: i64 = by_speaker.values().sum();
            // The most speech wins; a tie goes to the speaker who began first (the lower number).
            let (speaker, best) = by_speaker.iter().max_by(|a, b| a.1.cmp(b.1).then(b.0.cmp(a.0))).map(|(s, ms)| (*s, *ms))?;
            let bar = bar(c.timing);
            let enough = best >= bar.min_ms.min(window / 2).max(1);
            let clear = best as f64 >= bar.share * total as f64 && best as f64 >= bar.cover * window as f64;
            (enough && clear).then_some(speaker)
        })
        .collect()
}

/// The number of a tag ("S3" is 3).
pub fn tag_number(tag: &str) -> Option<u32> {
    tag.strip_prefix('S')?.parse().ok().filter(|n| *n > 0)
}

/// A tag for each cluster that got a line, in the order the clusters first appear in `assigned` (the lines in
/// time order): "S1", "S2"... skipping the numbers in `reserved` (speakers the user named keep theirs).
pub fn allocate_tags(assigned: &[Option<usize>], reserved: &HashSet<u32>) -> BTreeMap<usize, String> {
    let mut tags = BTreeMap::new();
    let mut next = 1u32;
    for cluster in assigned.iter().flatten() {
        if tags.contains_key(cluster) {
            continue;
        }
        while reserved.contains(&next) {
            next += 1;
        }
        tags.insert(*cluster, format!("S{next}"));
        next += 1;
    }
    tags
}

/// The same as a map from a line's id to its cluster (only the assigned ones).
pub fn by_line(candidates: &[Candidate], assigned: &[Option<usize>]) -> HashMap<String, usize> {
    candidates.iter().zip(assigned).filter_map(|(c, a)| a.map(|s| (c.id.clone(), s))).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn turn(start_ms: u64, end_ms: u64, speaker: usize) -> Turn {
        Turn { start_ms, end_ms, speaker }
    }

    fn cand(id: &str, start_ms: i64, end_ms: i64, timing: Timing) -> Candidate {
        Candidate { id: id.into(), start_ms, end_ms, timing }
    }

    #[test]
    fn a_line_inside_one_speakers_turn_gets_that_speaker() {
        let turns = [turn(0, 5_000, 0), turn(5_500, 9_000, 1)];
        let got = assign(&[cand("a", 500, 4_000, Timing::Exact), cand("b", 6_000, 8_500, Timing::Exact)], &turns);
        assert_eq!(got, vec![Some(0), Some(1)]);
    }

    #[test]
    fn a_line_across_two_speakers_goes_to_the_one_with_most_speech_when_it_is_clear() {
        let turns = [turn(0, 1_000, 0), turn(1_000, 5_000, 1)];
        // 1 s against 3 s: 75% is clear for an exact line.
        assert_eq!(assign(&[cand("a", 0, 4_000, Timing::Exact)], &turns), vec![Some(1)]);
        // An even split is not.
        assert_eq!(assign(&[cand("a", 0, 2_000, Timing::Exact)], &[turn(0, 1_000, 0), turn(1_000, 2_000, 1)]), vec![None]);
    }

    #[test]
    fn an_estimated_window_needs_a_clearer_answer_than_an_exact_one() {
        // 2 s of speaker 1 and 1 s of speaker 0 inside a 3 s window: 67% of the speech.
        let turns = [turn(0, 1_000, 0), turn(1_000, 3_000, 1)];
        assert_eq!(assign(&[cand("a", 0, 3_000, Timing::Exact)], &turns), vec![Some(1)]);
        assert_eq!(assign(&[cand("a", 0, 3_000, Timing::Emit)], &turns), vec![None], "below 75%");
        // Clear on both counts.
        assert_eq!(assign(&[cand("a", 0, 3_000, Timing::Emit)], &[turn(0, 3_000, 1)]), vec![Some(1)]);
    }

    #[test]
    fn little_speech_in_a_long_estimated_window_is_not_enough() {
        // 600 ms of one speaker in an 8 s window: not a line that was said there.
        assert_eq!(assign(&[cand("a", 0, 8_000, Timing::Emit)], &[turn(0, 600, 1)]), vec![None]);
        // The same sliver is enough for a short exact line.
        assert_eq!(assign(&[cand("a", 0, 800, Timing::Exact)], &[turn(0, 600, 1)]), vec![Some(1)]);
    }

    #[test]
    fn a_line_with_no_speech_under_it_is_left_alone() {
        let turns = [turn(10_000, 12_000, 0)];
        assert_eq!(assign(&[cand("a", 0, 3_000, Timing::Exact)], &turns), vec![None]);
        assert_eq!(assign(&[cand("a", 0, 3_000, Timing::Exact)], &[]), vec![None]);
        assert_eq!(assign(&[cand("a", 5_000, 5_000, Timing::Exact)], &turns), vec![None], "an empty window");
    }

    #[test]
    fn a_tie_goes_to_the_speaker_who_began_first_only_when_it_is_clear_at_all() {
        // Equal halves fail the share bar, so a tie is never assigned.
        let turns = [turn(0, 1_000, 3), turn(1_000, 2_000, 2)];
        assert_eq!(assign(&[cand("a", 0, 2_000, Timing::Exact)], &turns), vec![None]);
    }

    #[test]
    fn a_line_lasts_as_long_as_its_words_but_not_into_the_next_line() {
        assert_eq!(exact_window(1_000, "one two three four five", Some(10_000)), (1_000, 3_000));
        assert_eq!(exact_window(1_000, "one two three four five", Some(1_500)), (1_000, 1_500));
        assert_eq!(exact_window(1_000, "ok", None), (1_000, 1_800), "at least 0.8 s");
        assert_eq!(exact_window(0, &"word ".repeat(100), None).1, 20_000, "at most 20 s");
    }

    #[test]
    fn clusters_get_tags_in_order_of_appearance_and_skip_the_reserved() {
        let assigned = [None, Some(2), Some(0), Some(2), Some(1)];
        let tags = allocate_tags(&assigned, &HashSet::new());
        assert_eq!(tags, BTreeMap::from([(2, "S1".to_string()), (0, "S2".to_string()), (1, "S3".to_string())]));
        let tags = allocate_tags(&assigned, &HashSet::from([1, 3]));
        assert_eq!(tags, BTreeMap::from([(2, "S2".to_string()), (0, "S4".to_string()), (1, "S5".to_string())]));
        assert!(allocate_tags(&[None, None], &HashSet::new()).is_empty());
    }

    #[test]
    fn tag_numbers_read_back() {
        assert_eq!((tag_number("S3"), tag_number("S0"), tag_number("them"), tag_number("S")), (Some(3), None, None, None));
    }

    #[test]
    fn by_line_keeps_only_the_assigned() {
        let c = [cand("a", 0, 1, Timing::Exact), cand("b", 0, 1, Timing::Exact)];
        let m = by_line(&c, &[Some(1), None]);
        assert_eq!(m.len(), 1);
        assert_eq!(m["a"], 1);
    }
}
