// Deepgram labels every word with a speaker, and one utterance can hold more than one of them.
// Labelling a whole utterance with its dominant speaker mixes the others in (in a measured run
// on AMI and VoxConverse, 6.4% speaker confusion against 3.0% when the lines are cut where the
// word speaker changes). This module cuts a result's words into runs of one speaker, for both
// the live stream and the import of a recording.
//
// Word speakers flicker: a single word in the middle of someone's sentence is far more often a
// wrong label than a real turn. So before cutting, a run that is too small to be a turn and sits
// between two runs of the same speaker is given to that speaker (see `is_fragment`).

/// A run of this many words or fewer is a fragment.
const FRAGMENT_MAX_WORDS: usize = 1;

/// A run shorter than this many seconds (start of its first word to end of its last) is a fragment.
const FRAGMENT_MAX_SECS: f64 = 0.5;

/// What the cut needs of one word.
#[derive(Debug, Clone, Copy)]
pub struct WordSpeaker {
    pub start: Option<f64>,
    pub end: Option<f64>,
    pub speaker: Option<u32>,
}

/// One speaker's words in a row: `lo..hi` indexes the words that were given.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Run {
    pub speaker: Option<u32>,
    pub lo: usize,
    pub hi: usize,
}

/// The runs of `words`: consecutive words of one speaker, after absorbing the fragments.
/// A word without a speaker joins the run before it (a leading one, the run after it). With no
/// speaker on any word the result is one run (or none, for no words).
pub fn speaker_runs(words: &[WordSpeaker]) -> Vec<Run> {
    if words.is_empty() {
        return Vec::new();
    }
    // Fill the gaps: the previous word's speaker, else the first speaker there is.
    let first = words.iter().find_map(|w| w.speaker);
    let mut current = first;
    let speakers: Vec<Option<u32>> = words
        .iter()
        .map(|w| {
            if w.speaker.is_some() {
                current = w.speaker;
            }
            current
        })
        .collect();
    let mut runs: Vec<Run> = Vec::new();
    for (i, speaker) in speakers.iter().enumerate() {
        match runs.last_mut() {
            Some(last) if last.speaker == *speaker => last.hi = i + 1,
            _ => runs.push(Run { speaker: *speaker, lo: i, hi: i + 1 }),
        }
    }
    while let Some(i) = (1..runs.len().saturating_sub(1)).find(|&i| runs[i - 1].speaker == runs[i + 1].speaker && is_fragment(&runs[i], words)) {
        runs[i - 1].hi = runs[i + 1].hi;
        runs.drain(i..=i + 1);
    }
    runs
}

/// The speaker of each word after the fragments are absorbed (see [`speaker_runs`]).
pub fn smoothed_speakers(words: &[WordSpeaker]) -> Vec<Option<u32>> {
    let mut out = vec![None; words.len()];
    for run in speaker_runs(words) {
        out[run.lo..run.hi].fill(run.speaker);
    }
    out
}

/// Whether `texts` (the words as written, one each) read as `transcript` once joined by spaces.
/// When they do not (languages written without spaces, formatting the words do not carry), the
/// words cannot be cut apart and the whole result stays one line.
pub fn words_make_transcript(texts: &[&str], transcript: &str) -> bool {
    let joined = texts.iter().flat_map(|t| t.split_whitespace());
    joined.eq(transcript.split_whitespace())
}

/// Whether `run` is too small to be a turn: at most one word, or under half a second of speech
/// (when the words carry times).
fn is_fragment(run: &Run, words: &[WordSpeaker]) -> bool {
    if run.hi - run.lo <= FRAGMENT_MAX_WORDS {
        return true;
    }
    match (words[run.lo].start, words[run.hi - 1].end) {
        (Some(start), Some(end)) => end - start < FRAGMENT_MAX_SECS,
        _ => false,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Words of 0.3 s each, back to back, one per speaker given.
    fn words(speakers: &[Option<u32>]) -> Vec<WordSpeaker> {
        speakers.iter().enumerate().map(|(i, s)| WordSpeaker { start: Some(i as f64 * 0.3), end: Some(i as f64 * 0.3 + 0.3), speaker: *s }).collect()
    }

    fn ids(runs: &[Run]) -> Vec<(Option<u32>, usize, usize)> {
        runs.iter().map(|r| (r.speaker, r.lo, r.hi)).collect()
    }

    #[test]
    fn two_speakers_make_two_runs() {
        let w = words(&[Some(0), Some(0), Some(0), Some(1), Some(1), Some(1)]);
        assert_eq!(ids(&speaker_runs(&w)), [(Some(0), 0, 3), (Some(1), 3, 6)]);
    }

    #[test]
    fn a_single_word_between_the_same_speaker_is_absorbed() {
        let w = words(&[Some(0), Some(0), Some(0), Some(1), Some(0), Some(0), Some(0)]);
        assert_eq!(ids(&speaker_runs(&w)), [(Some(0), 0, 7)]);
    }

    #[test]
    fn a_short_run_in_time_is_absorbed_even_with_two_words() {
        // Two words in 0.4 s.
        let mut w = words(&[Some(0), Some(0), Some(1), Some(1), Some(0), Some(0)]);
        w[2] = WordSpeaker { start: Some(0.6), end: Some(0.8), speaker: Some(1) };
        w[3] = WordSpeaker { start: Some(0.8), end: Some(1.0), speaker: Some(1) };
        assert_eq!(ids(&speaker_runs(&w)), [(Some(0), 0, 6)]);
    }

    #[test]
    fn a_real_turn_between_the_same_speaker_stays() {
        // Three words, 0.9 s: a turn, not a flicker.
        let w = words(&[Some(0), Some(0), Some(1), Some(1), Some(1), Some(0), Some(0)]);
        assert_eq!(ids(&speaker_runs(&w)).len(), 3);
    }

    #[test]
    fn a_fragment_between_two_different_speakers_stays() {
        let w = words(&[Some(0), Some(0), Some(0), Some(1), Some(2), Some(2), Some(2)]);
        assert_eq!(ids(&speaker_runs(&w)).len(), 3, "nobody to give it to");
    }

    #[test]
    fn words_without_times_are_judged_by_their_count() {
        let w: Vec<WordSpeaker> = [0, 0, 1, 1, 0, 0].iter().map(|s| WordSpeaker { start: None, end: None, speaker: Some(*s) }).collect();
        assert_eq!(speaker_runs(&w).len(), 3, "two words without times are a turn");
    }

    #[test]
    fn words_without_a_speaker_join_the_run_before_them() {
        let w = words(&[None, Some(0), None, Some(0), Some(1), None, Some(1)]);
        assert_eq!(ids(&speaker_runs(&w)), [(Some(0), 0, 4), (Some(1), 4, 7)]);
    }

    #[test]
    fn no_speakers_make_one_run_and_no_words_none() {
        assert_eq!(ids(&speaker_runs(&words(&[None, None, None]))), [(None, 0, 3)]);
        assert!(speaker_runs(&[]).is_empty());
    }

    #[test]
    fn smoothed_speakers_give_every_word_its_runs_speaker() {
        let w = words(&[Some(0), Some(0), Some(1), Some(0), Some(0), Some(2), Some(2), Some(2)]);
        assert_eq!(smoothed_speakers(&w), [Some(0), Some(0), Some(0), Some(0), Some(0), Some(2), Some(2), Some(2)]);
    }

    #[test]
    fn words_must_read_as_the_transcript_to_be_cut() {
        assert!(words_make_transcript(&["Hello,", "world."], "Hello, world."));
        assert!(words_make_transcript(&["Hello,", "world."], "  Hello,  world. "));
        assert!(!words_make_transcript(&["Hello", "world"], "Hello, world."));
        assert!(!words_make_transcript(&["Hello"], "Hello world"));
    }

    #[test]
    fn a_run_made_of_fragments_collapses_in_steps() {
        // A B A B A, one word each: all absorbed into the first speaker.
        let w = words(&[Some(0), Some(1), Some(0), Some(1), Some(0)]);
        assert_eq!(ids(&speaker_runs(&w)), [(Some(0), 0, 5)]);
    }
}
