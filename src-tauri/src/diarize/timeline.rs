//! Who spoke when, as the transcript sees it.
//!
//! The worker thread appends one entry per utterance; the transcript task asks
//! who spoke during a line. Both sides share a [`Timeline`] behind a mutex
//! (held for microseconds: no model runs under it).

/// Nearest labelled speech this close to a line (ms) answers for an
/// unlabelled stretch: a short "yeah" between two sentences of one person.
pub const NEAREST_WITHIN_MS: u64 = 2_500;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Entry {
    pub start_ms: u64,
    pub end_ms: u64,
    /// Cluster index; None for clips too short to say.
    pub speaker: Option<usize>,
}

#[derive(Debug, Default)]
pub struct Timeline {
    entries: Vec<Entry>,
    /// Every utterance that ended before this time (epoch ms) is in `entries`.
    settled_ms: u64,
    speakers: usize,
}

fn overlap_ms(a: (u64, u64), b: (u64, u64)) -> u64 {
    a.1.min(b.1).saturating_sub(a.0.max(b.0))
}

impl Timeline {
    pub fn push(&mut self, entry: Entry) {
        if let Some(s) = entry.speaker {
            self.speakers = self.speakers.max(s + 1);
        }
        self.entries.push(entry);
    }

    pub fn set_settled(&mut self, ms: u64) {
        self.settled_ms = self.settled_ms.max(ms);
    }

    pub fn settled_ms(&self) -> u64 {
        self.settled_ms
    }

    /// People told apart so far.
    pub fn speaker_count(&self) -> usize {
        self.speakers
    }

    pub fn entries(&self) -> &[Entry] {
        &self.entries
    }

    /// Milliseconds of each speaker inside `[start_ms, end_ms]`, largest first
    /// (ties go to the lower index).
    pub fn overlaps(&self, start_ms: u64, end_ms: u64) -> Vec<(usize, u64)> {
        let mut totals: Vec<(usize, u64)> = Vec::new();
        for e in self.entries.iter().rev() {
            if e.end_ms + 60_000 < start_ms {
                break; // entries are in time order: nothing earlier can overlap
            }
            let Some(speaker) = e.speaker else { continue };
            let ms = overlap_ms((e.start_ms, e.end_ms), (start_ms, end_ms));
            if ms == 0 {
                continue;
            }
            match totals.iter_mut().find(|(s, _)| *s == speaker) {
                Some((_, total)) => *total += ms,
                None => totals.push((speaker, ms)),
            }
        }
        totals.sort_by(|a, b| b.1.cmp(&a.1).then(a.0.cmp(&b.0)));
        totals
    }

    /// Who spoke most during `[start_ms, end_ms]`; failing that, the nearest
    /// labelled speech within [`NEAREST_WITHIN_MS`].
    pub fn speaker_for(&self, start_ms: u64, end_ms: u64) -> Option<usize> {
        if let Some(&(speaker, _)) = self.overlaps(start_ms, end_ms).first() {
            return Some(speaker);
        }
        let distance = |e: &Entry| {
            if e.end_ms < start_ms {
                start_ms - e.end_ms
            } else {
                e.start_ms.saturating_sub(end_ms)
            }
        };
        self.entries
            .iter()
            .filter(|e| e.speaker.is_some())
            .map(|e| (distance(e), e))
            .filter(|(d, _)| *d <= NEAREST_WITHIN_MS)
            .min_by_key(|(d, e)| (*d, std::cmp::Reverse(e.end_ms)))
            .and_then(|(_, e)| e.speaker)
    }
}

/// Gives each unlabelled entry the label of its nearest labelled neighbour
/// within [`NEAREST_WITHIN_MS`] (the same rule `speaker_for` applies per line).
pub fn fill_unlabelled(entries: &mut [Entry]) {
    let labelled: Vec<Entry> = entries.iter().copied().filter(|e| e.speaker.is_some()).collect();
    for entry in entries.iter_mut().filter(|e| e.speaker.is_none()) {
        let nearest = labelled
            .iter()
            .map(|l| {
                let d = if l.end_ms <= entry.start_ms { entry.start_ms - l.end_ms } else { l.start_ms.saturating_sub(entry.end_ms) };
                (d, l)
            })
            .filter(|(d, _)| *d <= NEAREST_WITHIN_MS)
            .min_by_key(|(d, _)| *d);
        entry.speaker = nearest.and_then(|(_, l)| l.speaker);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn e(start_ms: u64, end_ms: u64, speaker: Option<usize>) -> Entry {
        Entry { start_ms, end_ms, speaker }
    }

    fn timeline(entries: &[Entry]) -> Timeline {
        let mut t = Timeline::default();
        for entry in entries {
            t.push(*entry);
        }
        t
    }

    #[test]
    fn the_speaker_with_most_overlap_wins() {
        let t = timeline(&[e(0, 3_000, Some(0)), e(3_200, 9_000, Some(1))]);
        assert_eq!(t.speaker_for(2_000, 8_000), Some(1), "1 s of speaker 0 against 4.8 s of speaker 1");
        assert_eq!(t.speaker_for(0, 2_900), Some(0));
        assert_eq!(t.speaker_count(), 2);
    }

    #[test]
    fn an_unlabelled_stretch_takes_the_nearest_labelled_speech() {
        let t = timeline(&[e(0, 3_000, Some(0)), e(3_100, 3_600, None), e(10_000, 12_000, Some(1))]);
        assert_eq!(t.speaker_for(3_100, 3_600), Some(0), "0.1 s after speaker 0, 6.4 s before speaker 1");
        assert_eq!(t.speaker_for(6_000, 7_000), None, "3 s from either side is too far");
    }

    #[test]
    fn nothing_known_gives_none() {
        assert_eq!(Timeline::default().speaker_for(0, 1_000), None);
    }

    #[test]
    fn fill_unlabelled_follows_the_same_rule() {
        let mut entries = vec![e(0, 3_000, Some(0)), e(3_100, 3_600, None), e(20_000, 20_300, None)];
        fill_unlabelled(&mut entries);
        assert_eq!(entries[1].speaker, Some(0));
        assert_eq!(entries[2].speaker, None);
    }

    #[test]
    fn a_long_history_is_scanned_from_the_end() {
        let mut t = Timeline::default();
        for i in 0..50_000u64 {
            t.push(e(i * 1_000, i * 1_000 + 800, Some((i % 3) as usize)));
        }
        let started = std::time::Instant::now();
        for _ in 0..1_000 {
            assert!(t.speaker_for(49_000_000, 49_000_800).is_some());
        }
        assert!(started.elapsed().as_millis() < 500, "{:?}", started.elapsed());
    }

    #[test]
    fn settled_time_only_moves_forward() {
        let mut t = Timeline::default();
        t.set_settled(5_000);
        t.set_settled(3_000);
        assert_eq!(t.settled_ms(), 5_000);
    }
}
