//! Ending a meeting when the call it was started from ends.
//!
//! Only a meeting started from a detected call is linked ([`AutoEnd::link`]);
//! a manual or in-person meeting never is. A pure state machine with the
//! clock passed in, like [`super::rules::Tracker`]:
//!
//! ```text
//! following ── call gone ──> gone ── END_GRACE ──> counting ── END_COUNTDOWN ──> end
//!     ^                        │                       │
//!     └──── call is back ──────┴───────────────────────┘ (countdown cancelled)
//! ```
//!
//! A different call (another app, or another title) taking over ends the
//! meeting at once instead, and its app's policy then applies to it.

use std::time::{Duration, Instant};

use super::rules::{DetectedMeeting, END_GRACE};

/// How long the "Call ended" countdown runs before the meeting ends.
pub const END_COUNTDOWN: Duration = Duration::from_secs(30);

#[derive(Debug, Clone, PartialEq)]
pub enum AutoEndEvent {
    /// The call is gone: the meeting ends in [`END_COUNTDOWN`] unless it comes
    /// back or the user keeps going.
    Countdown { meeting_id: String, call: DetectedMeeting },
    /// The countdown stopped (the call is back, auto-end was turned off, or
    /// the meeting ended by itself).
    Cancelled,
    /// Time is up: end the meeting.
    EndNow,
    /// Another call took over: end the meeting and offer the new call.
    NewCall(DetectedMeeting),
}

#[derive(Debug, Clone, Copy, PartialEq)]
enum Phase {
    /// The call is on the line.
    Following,
    /// Not seen since this time (grace for rejoins and device switches).
    Gone(Instant),
    /// Countdown running since this time.
    Counting(Instant),
}

#[derive(Debug)]
struct Link {
    meeting_id: String,
    call: DetectedMeeting,
    /// "Keep going": never auto-end this meeting.
    kept: bool,
}

#[derive(Debug)]
pub struct AutoEnd {
    link: Option<Link>,
    phase: Phase,
}

impl Default for AutoEnd {
    fn default() -> Self {
        Self { link: None, phase: Phase::Following }
    }
}

/// A title as compared between samples: case, spaces and a leading unread
/// count ("(2) ") do not make a different call.
fn norm_title(title: &str) -> String {
    let t = title.trim();
    let t = match t.strip_prefix('(').and_then(|r| r.split_once(')')) {
        Some((n, rest)) if !n.is_empty() && n.chars().all(|c| c.is_ascii_digit()) => rest.trim(),
        _ => t,
    };
    t.to_lowercase()
}

/// Whether `seen` is the call `linked` is about: the same app, and the same
/// title when both show one (a title can appear after the window opens).
fn same_call(linked: &DetectedMeeting, seen: &DetectedMeeting) -> bool {
    linked.app == seen.app
        && match (&linked.title, &seen.title) {
            (Some(a), Some(b)) => norm_title(a) == norm_title(b),
            _ => true,
        }
}

impl AutoEnd {
    /// A meeting was started from `call`: follow the call.
    pub fn link(&mut self, meeting_id: String, call: DetectedMeeting) {
        self.link = Some(Link { meeting_id, call, kept: false });
        self.phase = Phase::Following;
    }

    /// Stop following (the meeting ended). Whether a countdown was running.
    pub fn unlink(&mut self) -> bool {
        let counting = self.is_counting();
        self.link = None;
        self.phase = Phase::Following;
        counting
    }

    /// "Keep going": this meeting never auto-ends. Whether there was one to keep.
    pub fn keep_going(&mut self) -> bool {
        self.phase = Phase::Following;
        match &mut self.link {
            Some(link) => {
                link.kept = true;
                true
            }
            None => false,
        }
    }

    pub fn is_counting(&self) -> bool {
        matches!(self.phase, Phase::Counting(_))
    }

    /// Whether a meeting is linked.
    pub fn is_linked(&self) -> bool {
        self.link.is_some()
    }

    /// Time left of a running countdown.
    pub fn remaining(&self, now: Instant) -> Option<Duration> {
        match self.phase {
            Phase::Counting(since) => Some(END_COUNTDOWN.saturating_sub(now.duration_since(since))),
            _ => None,
        }
    }

    /// One detection sample. `seen` lists every call on the line now;
    /// `auto_end_on` is the setting (and detection being on at all);
    /// `meeting_active` whether NexQ is recording.
    pub fn tick(&mut self, now: Instant, seen: &[DetectedMeeting], auto_end_on: bool, meeting_active: bool) -> Vec<AutoEndEvent> {
        let counting = self.is_counting();
        let cancel = |counting: bool| if counting { vec![AutoEndEvent::Cancelled] } else { Vec::new() };
        let Some(link) = self.link.as_mut() else { return Vec::new() };

        // Ended by someone else (the Stop button, the tray, Undo): nothing left to follow.
        if !meeting_active {
            self.link = None;
            self.phase = Phase::Following;
            return cancel(counting);
        }
        if link.kept || !auto_end_on {
            self.phase = Phase::Following;
            return cancel(counting);
        }

        if let Some(call) = seen.iter().find(|s| same_call(&link.call, s)) {
            if link.call.title.is_none() {
                link.call.title = call.title.clone();
            }
            self.phase = Phase::Following;
            return cancel(counting);
        }

        // The call is not on the line: gone, or another call took its place.
        let other = seen.first().cloned();
        match self.phase {
            Phase::Following => {
                self.phase = Phase::Gone(now);
                Vec::new()
            }
            Phase::Gone(since) if now.duration_since(since) >= END_GRACE => match other {
                Some(call) => self.take_over(call),
                None => {
                    self.phase = Phase::Counting(now);
                    vec![AutoEndEvent::Countdown { meeting_id: link.meeting_id.clone(), call: link.call.clone() }]
                }
            },
            Phase::Gone(_) => Vec::new(),
            Phase::Counting(since) => match other {
                Some(call) => self.take_over(call),
                None if now.duration_since(since) >= END_COUNTDOWN => {
                    self.link = None;
                    self.phase = Phase::Following;
                    vec![AutoEndEvent::EndNow]
                }
                None => Vec::new(),
            },
        }
    }

    fn take_over(&mut self, call: DetectedMeeting) -> Vec<AutoEndEvent> {
        self.link = None;
        self.phase = Phase::Following;
        vec![AutoEndEvent::NewCall(call)]
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::meeting_detect::rules::RULES;

    fn call(app: &str, title: Option<&str>) -> DetectedMeeting {
        let rule = RULES.iter().find(|r| r.id == app).unwrap();
        DetectedMeeting::new(rule, title.map(String::from))
    }

    struct Clock(Instant);
    impl Clock {
        fn at(&self, secs: u64) -> Instant {
            self.0 + Duration::from_secs(secs)
        }
    }

    fn linked(title: Option<&str>) -> (AutoEnd, Clock) {
        let mut ae = AutoEnd::default();
        ae.link("m1".into(), call("zoom", title));
        (ae, Clock(Instant::now()))
    }

    #[test]
    fn counts_down_after_the_grace_and_ends_the_meeting() {
        let (mut ae, t) = linked(Some("Standup"));
        let on = [call("zoom", Some("Standup"))];
        assert!(ae.tick(t.at(0), &on, true, true).is_empty());
        // The call is gone: nothing until the grace has passed.
        assert!(ae.tick(t.at(3), &[], true, true).is_empty());
        assert!(ae.tick(t.at(12), &[], true, true).is_empty());
        assert_eq!(
            ae.tick(t.at(13), &[], true, true),
            vec![AutoEndEvent::Countdown { meeting_id: "m1".into(), call: call("zoom", Some("Standup")) }]
        );
        assert!(ae.is_counting());
        assert_eq!(ae.remaining(t.at(23)), Some(Duration::from_secs(20)));
        assert!(ae.tick(t.at(42), &[], true, true).is_empty());
        assert_eq!(ae.tick(t.at(43), &[], true, true), vec![AutoEndEvent::EndNow]);
        assert!(!ae.is_linked());
        assert!(ae.tick(t.at(60), &[], true, true).is_empty());
    }

    #[test]
    fn the_call_coming_back_cancels_the_countdown_and_the_next_gap_starts_over() {
        let (mut ae, t) = linked(None);
        ae.tick(t.at(0), &[], true, true);
        assert!(matches!(ae.tick(t.at(10), &[], true, true)[..], [AutoEndEvent::Countdown { .. }]));
        assert_eq!(ae.tick(t.at(25), &[call("zoom", None)], true, true), vec![AutoEndEvent::Cancelled]);
        assert!(!ae.is_counting());
        // Gone again: a full grace and a full countdown, not what was left.
        assert!(ae.tick(t.at(26), &[], true, true).is_empty());
        assert!(ae.tick(t.at(35), &[], true, true).is_empty());
        assert!(matches!(ae.tick(t.at(36), &[], true, true)[..], [AutoEndEvent::Countdown { .. }]));
        assert_eq!(ae.remaining(t.at(36)), Some(END_COUNTDOWN));
    }

    #[test]
    fn a_short_drop_is_not_the_end() {
        let (mut ae, t) = linked(None);
        assert!(ae.tick(t.at(0), &[], true, true).is_empty());
        assert!(ae.tick(t.at(6), &[call("zoom", None)], true, true).is_empty());
        assert!(ae.tick(t.at(7), &[], true, true).is_empty());
        assert!(ae.tick(t.at(16), &[], true, true).is_empty()); // 9 s since the new drop
    }

    #[test]
    fn keep_going_turns_auto_end_off_for_that_meeting_only() {
        let (mut ae, t) = linked(None);
        ae.tick(t.at(0), &[], true, true);
        ae.tick(t.at(10), &[], true, true);
        assert!(ae.is_counting());
        assert!(ae.keep_going());
        assert!(!ae.is_counting());
        assert!(ae.tick(t.at(11), &[], true, true).is_empty());
        assert!(ae.tick(t.at(500), &[], true, true).is_empty());
        // The next meeting follows its call again.
        ae.link("m2".into(), call("zoom", None));
        ae.tick(t.at(600), &[], true, true);
        assert!(matches!(ae.tick(t.at(610), &[], true, true)[..], [AutoEndEvent::Countdown { .. }]));
    }

    #[test]
    fn another_app_during_the_countdown_ends_the_meeting_and_hands_over_the_new_call() {
        let (mut ae, t) = linked(None);
        ae.tick(t.at(0), &[], true, true);
        ae.tick(t.at(10), &[], true, true);
        let meet = call("google_meet", Some("Planning"));
        assert_eq!(ae.tick(t.at(20), std::slice::from_ref(&meet), true, true), vec![AutoEndEvent::NewCall(meet)]);
        assert!(!ae.is_linked());
    }

    #[test]
    fn the_same_app_with_a_new_title_is_a_new_call() {
        let (mut ae, t) = linked(Some("Standup"));
        ae.tick(t.at(0), &[], true, true);
        assert!(matches!(ae.tick(t.at(10), &[], true, true)[..], [AutoEndEvent::Countdown { .. }]));
        let next = call("zoom", Some("Retro"));
        assert_eq!(ae.tick(t.at(15), std::slice::from_ref(&next), true, true), vec![AutoEndEvent::NewCall(next)]);
    }

    #[test]
    fn a_new_call_that_is_there_once_the_grace_runs_out_skips_the_countdown() {
        let (mut ae, t) = linked(Some("Standup"));
        let next = call("teams", Some("Retro"));
        assert!(ae.tick(t.at(0), std::slice::from_ref(&next), true, true).is_empty());
        assert!(ae.tick(t.at(9), std::slice::from_ref(&next), true, true).is_empty());
        assert_eq!(ae.tick(t.at(10), std::slice::from_ref(&next), true, true), vec![AutoEndEvent::NewCall(next)]);
    }

    #[test]
    fn the_linked_call_among_several_is_still_the_call() {
        let (mut ae, t) = linked(Some("Standup"));
        let both = [call("slack", None), call("zoom", Some("Standup"))];
        for s in [0, 20, 40] {
            assert!(ae.tick(t.at(s), &both, true, true).is_empty());
        }
    }

    #[test]
    fn a_title_that_shows_up_later_or_differs_in_case_or_count_is_the_same_call() {
        let (mut ae, t) = linked(None);
        assert!(ae.tick(t.at(0), &[call("zoom", Some("Standup"))], true, true).is_empty());
        // Now the title is known, and it changes in ways that are not a new call.
        for (s, title) in [(20, "(2) STANDUP"), (40, " standup ")] {
            assert!(ae.tick(t.at(s), &[call("zoom", Some(title))], true, true).is_empty(), "{title}");
        }
        assert!(!ae.is_counting());
    }

    #[test]
    fn only_a_linked_meeting_is_ever_ended() {
        // A manual or in-person meeting is never linked.
        let mut ae = AutoEnd::default();
        let t = Clock(Instant::now());
        for s in [0, 20, 100] {
            assert!(ae.tick(t.at(s), &[], true, true).is_empty());
        }
    }

    #[test]
    fn turning_the_setting_off_cancels_the_countdown() {
        let (mut ae, t) = linked(None);
        ae.tick(t.at(0), &[], true, true);
        ae.tick(t.at(10), &[], true, true);
        assert_eq!(ae.tick(t.at(12), &[], false, true), vec![AutoEndEvent::Cancelled]);
        assert!(ae.tick(t.at(100), &[], false, true).is_empty());
        // Still linked: turned back on, the call is still gone, so it starts over.
        ae.tick(t.at(101), &[], true, true);
        assert!(matches!(ae.tick(t.at(111), &[], true, true)[..], [AutoEndEvent::Countdown { .. }]));
    }

    #[test]
    fn a_meeting_ended_by_someone_else_stops_the_following() {
        let (mut ae, t) = linked(None);
        ae.tick(t.at(0), &[], true, true);
        ae.tick(t.at(10), &[], true, true);
        assert_eq!(ae.tick(t.at(15), &[], true, false), vec![AutoEndEvent::Cancelled]);
        assert!(!ae.is_linked());
        let (mut ae, t) = linked(None);
        assert!(ae.tick(t.at(0), &[call("zoom", None)], true, false).is_empty());
        assert!(!ae.is_linked());
    }
}
