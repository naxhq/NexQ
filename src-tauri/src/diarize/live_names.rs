//! Names during the meeting ("Recognize people I've named", live).
//!
//! The after-meeting pass names speakers once the meeting is over. This module does it while people
//! talk: a speaker who has 10 seconds of clean speech (clips of 1.2 s or more) is matched with the
//! people the user has named, with the same bands, the same one-to-one rule, the same reject handling
//! and the same calendar bonus as the pass after the meeting (`voiceprint.rs`). It checks again every
//! 10 seconds of new speech.
//!
//! It is pure: no thread, no database, no model. The worker (`live.rs`) feeds it each utterance with
//! its voiceprint and sends what it answers to the overlay. Nothing here writes a person or a print:
//! the overlay shows the name as a match (not as a name the user typed), and what the user decides
//! (confirm, reject, typing a name) is kept in [`LiveOutcome`] for the pass after the meeting to store.
//!
//! The rules:
//! - A name the user typed is never touched, and the person it names is not offered to another speaker.
//! - A shown HIGH name changes only when another person is HIGH and beats it by [`FLIP_MARGIN`] on
//!   [`FLIP_CHECKS`] checks in a row. It is never taken away.
//! - A "John?" suggestion changes (or ends) after the same two checks in a row.
//! - Two speakers never show the same person.
//! - A rejected "John?" is not offered again for that voice during the meeting.

use std::collections::{BTreeMap, BTreeSet};

use serde::Serialize;

use super::cluster::normalize;
use super::fusion::tag_for_cluster;
use super::memory::{speaker_key, tag_by_overlap, Span};
use super::pipeline::LabelledUtterance;
use super::voiceprint::{self, Band, PersonPrints, Thresholds, MIN_CLIP_SECONDS, MIN_SPEAKER_SECONDS};

/// A speaker is matched again after this much more clean speech.
pub const CHECK_EVERY_SECONDS: f32 = 10.0;
/// A person who replaces a shown HIGH name must score this much higher than the shown one.
pub const FLIP_MARGIN: f32 = 0.05;
/// Checks in a row that must agree before a shown name changes.
pub const FLIP_CHECKS: u32 = 2;
/// Utterances waiting for the line that says who spoke them (Deepgram naming): the oldest go first past this.
const MAX_PENDING: usize = 400;
/// A waiting utterance that no line covers this long after it ended is dropped.
const PENDING_GIVE_UP_MS: u64 = 4_000;

/// A person the user has named, as the live matcher needs to know them.
#[derive(Debug, Clone)]
pub struct LivePerson {
    pub id: String,
    pub name: String,
    pub color: String,
    /// The user's own voice ("You"): matched in in-person meetings only.
    pub is_self: bool,
    pub prints: PersonPrints,
}

/// Who a live match names, as the overlay gets it.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct LivePersonRef {
    pub id: String,
    pub name: String,
    pub color: String,
    pub is_self: bool,
}

/// What the overlay is told when a speaker's match changes.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct LiveEvent {
    /// The key of the speaker in the meeting's speaker list (`them:S2`, `speaker_1`).
    pub speaker_id: String,
    /// `high` (name the speaker), `mid` ("John?") or `none` (the match ended).
    pub band: &'static str,
    pub person: Option<LivePersonRef>,
    pub score: Option<f32>,
}

/// What the user decided about live matches: kept for the pass after the meeting, which stores it.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct LiveOutcome {
    /// `(speaker key, person id)`: the user accepted "John?".
    pub confirmed: Vec<(String, String)>,
    /// `(speaker key, person id)`: the user said this voice is not that person (a rejected "John?", or a
    /// name typed over a shown match).
    pub rejected: Vec<(String, String)>,
    /// Speakers the user named themselves.
    pub typed: Vec<String>,
}

/// What a speaker's match can change to: a person and band, or nothing (a suggestion ended).
type Target = Option<(usize, Band)>;

/// One speaker of a check: its key, the best person for it now (index, band, score) and the score of the person shown.
type Found = (String, Option<(usize, Band, f32)>, Option<f32>);

#[derive(Debug, Clone, Copy)]
struct Shown {
    person: usize,
    band: Band,
}

#[derive(Debug, Default)]
struct Speaker {
    /// Seconds-weighted sum of the clean clips' normalised embeddings.
    sum: Vec<f32>,
    seconds: f32,
    /// Seconds of speech at the last check; none before the first.
    checked_at: Option<f32>,
    shown: Option<Shown>,
    /// Accepted by the user: never changes again.
    locked: bool,
    /// The user named this speaker.
    typed: Option<String>,
    streak: Option<(Target, u32)>,
    /// This voice (as it sounded when the user said so) is not this person.
    rejected: Vec<(usize, Vec<f32>)>,
}

impl Speaker {
    fn add(&mut self, embedding: &[f32], seconds: f32) {
        if self.sum.is_empty() {
            self.sum = vec![0.0; embedding.len()];
        }
        if embedding.len() != self.sum.len() {
            return;
        }
        for (acc, x) in self.sum.iter_mut().zip(normalize(embedding)) {
            *acc += x * seconds;
        }
        self.seconds += seconds;
    }

    fn centroid(&self) -> Vec<f32> {
        normalize(&self.sum)
    }

    fn due(&self) -> bool {
        self.typed.is_none()
            && !self.locked
            && self.seconds >= MIN_SPEAKER_SECONDS
            && self.checked_at.is_none_or(|at| self.seconds >= at + CHECK_EVERY_SECONDS)
    }

    fn eligible(&self) -> bool {
        self.typed.is_none() && !self.locked && self.seconds >= MIN_SPEAKER_SECONDS
    }
}

struct Pending {
    start_ms: u64,
    end_ms: u64,
    seconds: f32,
    embedding: Vec<f32>,
}

/// The live matcher of one meeting.
pub struct LiveNames {
    in_person: bool,
    /// Deepgram names the lines: utterances are given to speakers by the tag of the line they lie in.
    by_tags: bool,
    thresholds: Thresholds,
    people: Vec<LivePerson>,
    people_loaded: bool,
    speakers: BTreeMap<String, Speaker>,
    pending: Vec<Pending>,
    spans: Vec<Span>,
    confirmed: BTreeMap<String, String>,
    rejected: BTreeSet<(String, String)>,
    typed: BTreeSet<String>,
}

impl LiveNames {
    /// `by_tags`: the lines carry Deepgram's tags (embed-only mode), else the local clusters name the speakers.
    pub fn new(in_person: bool, by_tags: bool) -> Self {
        Self {
            in_person,
            by_tags,
            thresholds: Thresholds::shipped(),
            people: Vec::new(),
            people_loaded: false,
            speakers: BTreeMap::new(),
            pending: Vec::new(),
            spans: Vec::new(),
            confirmed: BTreeMap::new(),
            rejected: BTreeSet::new(),
            typed: BTreeSet::new(),
        }
    }

    /// The people to match with; sets the matcher ready (it is given them once, at the first check).
    pub fn set_people(&mut self, people: Vec<LivePerson>) {
        self.people = people;
        self.people_loaded = true;
    }

    pub fn people_loaded(&self) -> bool {
        self.people_loaded
    }

    fn key_for_cluster(&self, cluster: usize) -> Option<String> {
        speaker_key(&tag_for_cluster(cluster), self.in_person)
    }

    /// Takes in an utterance with its voiceprint (utterances under [`MIN_CLIP_SECONDS`] say too little and are skipped).
    pub fn add_utterance(&mut self, u: &LabelledUtterance) {
        let Some(embedding) = u.embedding.as_deref() else { return };
        if u.seconds < MIN_CLIP_SECONDS {
            return;
        }
        if self.by_tags {
            if self.pending.len() >= MAX_PENDING {
                self.pending.remove(0);
            }
            self.pending.push(Pending { start_ms: u.start_ms, end_ms: u.end_ms, seconds: u.seconds, embedding: embedding.to_vec() });
            return;
        }
        let Some(key) = u.speaker.and_then(|c| self.key_for_cluster(c)) else { return };
        self.speakers.entry(key).or_default().add(embedding, u.seconds);
    }

    /// A final line of the remote side carries Deepgram's `tag` over `[start_ms, end_ms]`.
    pub fn add_line(&mut self, tag: &str, start_ms: u64, end_ms: u64) {
        if !self.by_tags {
            return;
        }
        self.spans.push(Span { start_ms, end_ms, tag: tag.to_string() });
        if self.spans.len() > 600 {
            self.spans.drain(..100);
        }
    }

    /// Gives the waiting utterances to the speakers whose line they lie in (Deepgram naming).
    fn resolve_pending(&mut self) {
        if self.pending.is_empty() {
            return;
        }
        let latest = self.spans.iter().map(|s| s.end_ms).max();
        let mut keep = Vec::new();
        for p in std::mem::take(&mut self.pending) {
            let Some(latest) = latest else {
                keep.push(p);
                continue;
            };
            if latest < p.end_ms {
                keep.push(p); // the line it lies in has not arrived
                continue;
            }
            match tag_by_overlap(p.start_ms, p.end_ms, &self.spans).and_then(|tag| speaker_key(&tag, self.in_person)) {
                Some(key) => self.speakers.entry(key).or_default().add(&p.embedding, p.seconds),
                None if latest > p.end_ms + PENDING_GIVE_UP_MS => {}
                None => keep.push(p),
            }
        }
        self.pending = keep;
    }

    /// Whether some speaker has enough new speech for a check.
    pub fn due(&mut self) -> bool {
        self.resolve_pending();
        self.speakers.values().any(Speaker::due)
    }

    fn person_ref(&self, idx: usize) -> LivePersonRef {
        let p = &self.people[idx];
        LivePersonRef { id: p.id.clone(), name: p.name.clone(), color: p.color.clone(), is_self: p.is_self }
    }

    /// The people a speaker may be offered: not You in an online meeting, nobody the user already placed on another speaker.
    fn candidate_people(&self) -> Vec<usize> {
        let typed_names: Vec<String> = self.speakers.values().filter_map(|s| s.typed.as_deref()).map(|n| n.trim().to_lowercase()).collect();
        let locked: Vec<&str> = self.confirmed.values().map(String::as_str).collect();
        (0..self.people.len())
            .filter(|&i| {
                let p = &self.people[i];
                (self.in_person || !p.is_self) && !locked.contains(&p.id.as_str()) && !typed_names.contains(&p.name.trim().to_lowercase())
            })
            .collect()
    }

    /// Checks the speakers that are due and returns what changed on screen.
    pub fn evaluate(&mut self) -> Vec<LiveEvent> {
        self.resolve_pending();
        if !self.speakers.values().any(Speaker::due) {
            return Vec::new();
        }
        let candidates = self.candidate_people();
        let keys: Vec<String> = self.speakers.iter().filter(|(_, s)| s.eligible()).map(|(k, _)| k.clone()).collect();
        let centroids: Vec<Vec<f32>> = keys.iter().map(|k| self.speakers[k].centroid()).collect();
        let score_of = |s: usize, c: usize| -> Option<f32> {
            let person = candidates[c];
            let extra: Vec<Vec<f32>> = self.speakers[&keys[s]].rejected.iter().filter(|(p, _)| *p == person).map(|(_, e)| e.clone()).collect();
            voiceprint::score_with(&centroids[s], &self.people[person].prints, &extra)
        };
        let matches = voiceprint::assign_scored(keys.len(), candidates.len(), self.thresholds, score_of);
        // The score of a shown person for the speaker now (for the margin a replacement must beat).
        let shown_scores: Vec<Option<f32>> = keys
            .iter()
            .enumerate()
            .map(|(s, k)| {
                let shown = self.speakers[k].shown?;
                let c = candidates.iter().position(|&p| p == shown.person)?;
                score_of(s, c)
            })
            .collect();
        let found: Vec<Found> = keys
            .iter()
            .enumerate()
            .map(|(s, k)| {
                let m = matches.iter().find(|m| m.speaker == s).map(|m| (candidates[m.person], m.band, m.score));
                (k.clone(), m, shown_scores[s])
            })
            .collect();

        let mut events = Vec::new();
        for (key, found, shown_score) in found {
            if !self.speakers[&key].due() {
                continue;
            }
            if let Some(event) = self.apply(&key, found, shown_score) {
                events.push(event);
            }
            let seconds = self.speakers[&key].seconds;
            if let Some(s) = self.speakers.get_mut(&key) {
                s.checked_at = Some(seconds);
            }
        }
        events
    }

    /// Moves one speaker's shown match toward what this check found. Returns the change, if any.
    fn apply(&mut self, key: &str, found: Option<(usize, Band, f32)>, shown_score: Option<f32>) -> Option<LiveEvent> {
        let current = self.speakers[key].shown;
        let target: Target = found.map(|(p, b, _)| (p, b));
        let score = found.map(|(_, _, s)| s);
        // (change now, a check was counted toward a change)
        let (change, counted) = match (current, target) {
            (None, None) => (false, false),
            (None, Some(_)) => (true, false),
            // The same person, now sure enough to be named.
            (Some(c), Some((p, band))) if c.person == p => (band == Band::High && c.band == Band::Mid, false),
            // Another person for a shown name: HIGH, and clearly better, twice in a row.
            (Some(c), Some((_, band))) if c.band == Band::High => {
                let clear = band == Band::High && score.is_some_and(|new| shown_score.is_none_or(|old| new >= old + FLIP_MARGIN));
                if clear {
                    (self.streak(key, target), true)
                } else {
                    (false, false)
                }
            }
            // A suggestion changes to another person, or ends, after two checks in a row.
            (Some(_), Some(_)) => (self.streak(key, target), true),
            (Some(c), None) if c.band == Band::Mid => (self.streak(key, None), true),
            // A shown name is never taken away.
            (Some(_), None) => (false, false),
        };
        if !change {
            if !counted {
                self.speakers.get_mut(key)?.streak = None;
            }
            return None;
        }
        self.speakers.get_mut(key)?.streak = None;
        match target {
            Some((person, band)) => {
                // Two speakers never show the same person: wait until the other lets go.
                if self.speakers.iter().any(|(k, s)| k != key && s.shown.is_some_and(|sh| sh.person == person)) {
                    return None;
                }
                self.speakers.get_mut(key)?.shown = Some(Shown { person, band });
                Some(LiveEvent {
                    speaker_id: key.to_string(),
                    band: if band == Band::High { "high" } else { "mid" },
                    person: Some(self.person_ref(person)),
                    score,
                })
            }
            None => {
                self.speakers.get_mut(key)?.shown = None;
                Some(LiveEvent { speaker_id: key.to_string(), band: "none", person: None, score: None })
            }
        }
    }

    /// Counts a check that points at `target`; true on the [`FLIP_CHECKS`]th in a row.
    fn streak(&mut self, key: &str, target: Target) -> bool {
        let Some(s) = self.speakers.get_mut(key) else { return false };
        let count = match s.streak {
            Some((t, n)) if t == target => n + 1,
            _ => 1,
        };
        s.streak = Some((target, count));
        count >= FLIP_CHECKS
    }

    // ---- what the user does

    /// The user typed a name for the speaker. The matcher leaves it alone from now on, and the person with
    /// that name is not offered to another speaker. A match that was shown for a different person teaches
    /// that person a reject once the meeting is over.
    pub fn named(&mut self, key: &str, name: &str) {
        let shown = self.speakers.get(key).and_then(|s| s.shown);
        if let Some(shown) = shown {
            let person = &self.people[shown.person];
            if !person.name.trim().eq_ignore_ascii_case(name.trim()) {
                self.rejected.insert((key.to_string(), person.id.clone()));
            }
        }
        self.confirmed.remove(key);
        let s = self.speakers.entry(key.to_string()).or_default();
        s.typed = Some(name.trim().to_string());
        s.shown = None;
        s.locked = false;
        s.streak = None;
        self.typed.insert(key.to_string());
    }

    /// The user accepted "John?" (or a shown name): it is locked for the rest of the meeting.
    pub fn confirm(&mut self, key: &str, person_id: &str) {
        self.rejected.remove(&(key.to_string(), person_id.to_string()));
        self.confirmed.insert(key.to_string(), person_id.to_string());
        let idx = self.people.iter().position(|p| p.id == person_id);
        let s = self.speakers.entry(key.to_string()).or_default();
        s.locked = true;
        s.streak = None;
        if let Some(person) = idx {
            s.shown = Some(Shown { person, band: Band::High });
        }
    }

    /// The user said this voice is not `person_id`: it is not offered again for this voice.
    pub fn reject(&mut self, key: &str, person_id: &str) {
        self.rejected.insert((key.to_string(), person_id.to_string()));
        if self.confirmed.get(key).is_some_and(|p| p == person_id) {
            self.confirmed.remove(key);
        }
        let idx = self.people.iter().position(|p| p.id == person_id);
        let s = self.speakers.entry(key.to_string()).or_default();
        s.locked = false;
        s.streak = None;
        if let Some(person) = idx {
            if !s.sum.is_empty() {
                let centroid = normalize(&s.sum);
                s.rejected.push((person, centroid));
            }
            if s.shown.is_some_and(|sh| sh.person == person) {
                s.shown = None;
            }
        }
    }

    pub fn outcome(&self) -> LiveOutcome {
        LiveOutcome {
            confirmed: self.confirmed.iter().map(|(k, p)| (k.clone(), p.clone())).collect(),
            rejected: self.rejected.iter().cloned().collect(),
            typed: self.typed.iter().cloned().collect(),
        }
    }

    /// The person shown for a speaker, for tests and logs: `(person id, band)`.
    #[cfg(test)]
    pub fn shown(&self, key: &str) -> Option<(String, &'static str)> {
        self.speakers.get(key).and_then(|s| s.shown).map(|s| (self.people[s.person].id.clone(), if s.band == Band::High { "high" } else { "mid" }))
    }
}

#[cfg(test)]
mod tests;
