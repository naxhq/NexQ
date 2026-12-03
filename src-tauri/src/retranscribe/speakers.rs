//! Speakers for a transcript made from one track: a recording from before the
//! two sides were kept apart has no per-side audio, so each new line takes the
//! speaker of the original line it overlaps most in time.

/// A saved line with the time its speech began, in the recording's own time
/// (milliseconds into the audio).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Spoken {
    pub speaker: String,
    pub speaker_id: Option<String>,
    pub speaker_tag: Option<String>,
    pub text: String,
    pub at_ms: i64,
}

/// A saved line as a stretch of time with a speaker.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct OriginalLine {
    pub start_ms: i64,
    pub end_ms: i64,
    pub speaker: String,
    pub speaker_id: Option<String>,
    pub speaker_tag: Option<String>,
}

/// About how long a line of speech lasts: 0.4 s a word, at least 0.8 s, at most 20 s.
fn estimated_ms(text: &str) -> i64 {
    (text.split_whitespace().count() as i64 * 400).clamp(800, 20_000)
}

/// The saved lines (in any order) as stretches of time. A saved line has only its start, so it
/// lasts as long as its words take, and no longer than the start of the next line.
pub fn original_lines(lines: &[Spoken]) -> Vec<OriginalLine> {
    let mut sorted: Vec<&Spoken> = lines.iter().collect();
    sorted.sort_by_key(|l| l.at_ms);
    sorted
        .iter()
        .enumerate()
        .map(|(i, l)| {
            let mut end = l.at_ms + estimated_ms(&l.text);
            if let Some(next) = sorted.get(i + 1) {
                end = end.min(next.at_ms.max(l.at_ms + 1));
            }
            OriginalLine { start_ms: l.at_ms, end_ms: end, speaker: l.speaker.clone(), speaker_id: l.speaker_id.clone(), speaker_tag: l.speaker_tag.clone() }
        })
        .collect()
}

fn overlap(a_start: i64, a_end: i64, b_start: i64, b_end: i64) -> i64 {
    (a_end.min(b_end) - a_start.max(b_start)).max(0)
}

/// The original line a new line `[start_ms, end_ms)` overlaps most. A tie goes to the earlier one; no overlap at all is `None`.
/// A zero-length line (a provider that gives only a start) is matched by the stretch it falls in.
pub fn best_match(start_ms: i64, end_ms: i64, original: &[OriginalLine]) -> Option<&OriginalLine> {
    let end_ms = end_ms.max(start_ms);
    if end_ms == start_ms {
        return original.iter().find(|o| o.start_ms <= start_ms && start_ms < o.end_ms);
    }
    let mut best: Option<(&OriginalLine, i64)> = None;
    for o in original {
        let shared = overlap(start_ms, end_ms, o.start_ms, o.end_ms);
        if shared > 0 && best.is_none_or(|(_, most)| shared > most) {
            best = Some((o, shared));
        }
    }
    best.map(|(o, _)| o)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn spoken(who: &str, at: i64, text: &str) -> Spoken {
        Spoken { speaker: who.to_string(), speaker_id: Some(who.to_lowercase()), speaker_tag: None, text: text.to_string(), at_ms: at }
    }

    #[test]
    fn a_saved_line_lasts_as_long_as_its_words_but_not_into_the_next_line() {
        let lines = original_lines(&[spoken("User", 0, "one two three four five six seven eight nine ten"), spoken("Them", 2_000, "ok"), spoken("User", 60_000, "a")]);
        assert_eq!((lines[0].start_ms, lines[0].end_ms), (0, 2_000), "cut at the next line's start");
        assert_eq!((lines[1].start_ms, lines[1].end_ms), (2_000, 2_800), "at least 0.8 s");
        assert_eq!((lines[2].start_ms, lines[2].end_ms), (60_000, 60_800));
    }

    #[test]
    fn the_longest_overlap_wins_and_a_tie_goes_to_the_earlier_line() {
        let original = original_lines(&[spoken("User", 0, "a b c d e f g h i j"), spoken("Them", 4_000, "a b c d e f g h i j k l")]);
        // [3000, 7000): 1 s with the first, 3 s with the second
        assert_eq!(best_match(3_000, 7_000, &original).unwrap().speaker, "Them");
        // [3000, 5000): 1 s with each
        assert_eq!(best_match(3_000, 5_000, &original).unwrap().speaker, "User");
    }

    #[test]
    fn a_line_with_nothing_overlapping_has_no_match() {
        let original = original_lines(&[spoken("User", 0, "hello")]);
        assert!(best_match(30_000, 32_000, &original).is_none());
        assert!(best_match(0, 1_000, &[]).is_none());
    }

    #[test]
    fn a_line_without_an_end_is_matched_by_where_it_starts() {
        let original = original_lines(&[spoken("User", 0, "one two three"), spoken("Them", 5_000, "four five six")]);
        assert_eq!(best_match(5_500, 5_500, &original).unwrap().speaker, "Them");
        assert!(best_match(3_000, 3_000, &original).is_none(), "in the gap between the two");
    }
}
