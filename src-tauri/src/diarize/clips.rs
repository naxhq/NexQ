//! Clean clips: the stretches of a recording that surely carry one speaker's voice.
//!
//! A saved line has no end time, only a window estimated from its text (see `past::Facts::windows`), and the
//! windows of two speakers that take turns quickly touch or overlap. A voiceprint cut from a window that also
//! holds the next speaker's first words blends two voices (on the owner's meetings, people of one meeting
//! agreed at cosine 0.78 to 0.94 with each other and 0.1 to 0.5 across meetings). So a clip is kept only when
//! it lies inside the speaker's own windows and outside every other window (the other speakers', and on a
//! track that also holds the user's microphone, the user's) with a margin on both sides.
//!
//! Pure: milliseconds in, milliseconds out. The job cuts the audio with them.

/// A stretch of the recording, `(start_ms, end_ms)`.
pub type Range = (u64, u64);

/// Room left on both sides of every other speaker's window.
pub const PAD_MS: u64 = 600;
/// The same for the user's own microphone, which carries the room's voices late and with echo.
pub const YOU_PAD_MS: u64 = 1000;
/// A clip shorter than this (1.2 s) says too little about who is talking (`voiceprint::MIN_CLIP_SECONDS`).
pub const MIN_CLIP_MS: u64 = 1_200;
/// Seconds of speech read per speaker: the longest clean clips up to this much. A voice is known from far
/// less (the print needs 10 s); more only costs time.
pub const CAP_SECONDS: f32 = 90.0;
/// Gap between two of one speaker's windows that still counts as one stretch (consecutive lines abut).
const JOIN_GAP_MS: u64 = 250;
/// The sample the review offers to play: at least 3 s, at most 8 s.
pub const SAMPLE_MIN_MS: u64 = 3_000;
pub const SAMPLE_MAX_MS: u64 = 8_000;

/// The union of `ranges` (empty ones dropped), in time order; ranges closer than `gap` are joined.
pub fn union(ranges: &[Range], gap: u64) -> Vec<Range> {
    let mut sorted: Vec<Range> = ranges.iter().copied().filter(|(s, e)| e > s).collect();
    sorted.sort_unstable();
    let mut out: Vec<Range> = Vec::new();
    for (s, e) in sorted {
        match out.last_mut() {
            Some(last) if s <= last.1 + gap => last.1 = last.1.max(e),
            _ => out.push((s, e)),
        }
    }
    out
}

/// The parts of `own` that no range of `others` (grown by `pad_ms` on both sides) touches, of at least
/// `min_ms`, in time order.
pub fn clean_intervals(own: &[Range], others: &[Range], pad_ms: u64, min_ms: u64) -> Vec<Range> {
    let blocked: Vec<Range> = union(&others.iter().map(|(s, e)| (s.saturating_sub(pad_ms), e + pad_ms)).collect::<Vec<_>>(), 0);
    let mut out = Vec::new();
    for (start, end) in union(own, JOIN_GAP_MS) {
        let mut cursor = start;
        for &(bs, be) in blocked.iter().filter(|(bs, be)| *bs < end && *be > start) {
            if bs > cursor {
                out.push((cursor, bs.min(end)));
            }
            cursor = cursor.max(be);
            if cursor >= end {
                break;
            }
        }
        if cursor < end {
            out.push((cursor, end));
        }
    }
    out.retain(|(s, e)| e - s >= min_ms);
    out
}

/// The intervals longest first (the earlier one on a tie): the order to read them in until the cap is reached.
pub fn longest_first(intervals: &[Range]) -> Vec<Range> {
    let mut sorted = intervals.to_vec();
    sorted.sort_by(|a, b| (b.1 - b.0).cmp(&(a.1 - a.0)).then(a.0.cmp(&b.0)));
    sorted
}

/// The most of `interval` worth reading when `still_needed_s` seconds of speech are wanted: the interval's
/// start for up to a quarter more than that (the speech is not the whole window) plus two seconds.
pub fn head_for(interval: Range, still_needed_s: f32) -> Range {
    let wanted = (still_needed_s.max(0.0) * 1.25 * 1000.0) as u64 + 2_000;
    (interval.0, interval.1.min(interval.0 + wanted))
}

/// A sample to play for a speaker: the middle of the longest clean interval, 3 to 8 s long. `None` when none
/// is as long as 3 s.
pub fn sample_of(intervals: &[Range]) -> Option<Range> {
    let (start, end) = intervals.iter().copied().filter(|(s, e)| e - s >= SAMPLE_MIN_MS).max_by(|a, b| (a.1 - a.0).cmp(&(b.1 - b.0)).then(b.0.cmp(&a.0)))?;
    let len = (end - start).min(SAMPLE_MAX_MS);
    let from = start + ((end - start) - len) / 2;
    Some((from, from + len))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn windows_of_one_speaker_that_abut_are_one_stretch() {
        assert_eq!(union(&[(1000, 2000), (2000, 3500), (5000, 6000)], JOIN_GAP_MS), vec![(1000, 3500), (5000, 6000)]);
        assert_eq!(union(&[(3000, 3000), (10, 5)], 0), Vec::<Range>::new(), "empty ranges are dropped");
        assert_eq!(union(&[(5000, 6000), (1000, 2000)], 0), vec![(1000, 2000), (5000, 6000)], "sorted");
    }

    #[test]
    fn another_speakers_window_cuts_a_margin_out_of_both_sides() {
        // A speaks 0 to 10 s; B's window is 4 to 5 s: A keeps 0 to 3.4 s and 5.6 to 10 s.
        let clean = clean_intervals(&[(0, 10_000)], &[(4_000, 5_000)], PAD_MS, MIN_CLIP_MS);
        assert_eq!(clean, vec![(0, 3_400), (5_600, 10_000)]);
    }

    #[test]
    fn a_window_that_touches_the_next_speakers_loses_the_margin_at_that_edge() {
        // A: 0 to 5 s. B starts right where A ends, so A's last 0.6 s are not clean.
        let clean = clean_intervals(&[(0, 5_000)], &[(5_000, 9_000)], PAD_MS, MIN_CLIP_MS);
        assert_eq!(clean, vec![(0, 4_400)]);
    }

    #[test]
    fn a_stretch_inside_another_window_is_gone_and_short_pieces_are_dropped() {
        assert!(clean_intervals(&[(2_000, 3_000)], &[(0, 9_000)], PAD_MS, MIN_CLIP_MS).is_empty());
        // 0 to 2.5 s with B at 2 s: only 0 to 1.4 s is left, which is above 1.2 s; with B at 1.5 s it is 0.9 s.
        assert_eq!(clean_intervals(&[(0, 2_500)], &[(2_000, 2_300)], PAD_MS, MIN_CLIP_MS), vec![(0, 1_400)]);
        assert!(clean_intervals(&[(0, 2_500)], &[(1_500, 2_300)], PAD_MS, MIN_CLIP_MS).is_empty());
    }

    #[test]
    fn several_other_windows_leave_the_gaps_between_them() {
        let clean = clean_intervals(&[(0, 30_000)], &[(5_000, 6_000), (6_500, 8_000), (20_000, 21_000)], PAD_MS, MIN_CLIP_MS);
        // The first two others are within 1.2 s of each other: one blocked stretch 4.4 s to 8.6 s.
        assert_eq!(clean, vec![(0, 4_400), (8_600, 19_400), (21_600, 30_000)]);
    }

    #[test]
    fn without_other_windows_the_speakers_own_stretch_is_kept_whole() {
        assert_eq!(clean_intervals(&[(1_000, 9_000)], &[], PAD_MS, MIN_CLIP_MS), vec![(1_000, 9_000)]);
    }

    #[test]
    fn the_longest_clips_come_first() {
        assert_eq!(longest_first(&[(0, 2_000), (5_000, 12_000), (20_000, 23_000), (30_000, 33_000)]), vec![(5_000, 12_000), (20_000, 23_000), (30_000, 33_000), (0, 2_000)]);
    }

    #[test]
    fn a_long_interval_is_read_only_as_far_as_the_cap_needs() {
        // Five minutes clean, 20 s still wanted: 20 * 1.25 + 2 = 27 s from the start.
        assert_eq!(head_for((0, 300_000), 20.0), (0, 27_000));
        assert_eq!(head_for((10_000, 14_000), 20.0), (10_000, 14_000), "a short one is read whole");
    }

    #[test]
    fn the_sample_is_the_middle_of_the_longest_clean_stretch() {
        assert_eq!(sample_of(&[(0, 2_000), (10_000, 14_000), (20_000, 40_000)]), Some((26_000, 34_000)), "8 s from the middle of 20 s");
        assert_eq!(sample_of(&[(10_000, 14_000)]), Some((10_000, 14_000)));
        assert_eq!(sample_of(&[(0, 2_900), (5_000, 7_000)]), None, "nothing of 3 s");
    }
}
