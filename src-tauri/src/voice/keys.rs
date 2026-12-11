//! What a press or release of a voice shortcut means: the one place that decides it, without
//! time or windows, so the tests can walk every case.
//!
//! - **Tap** (`toggle`): a press starts listening, the next press stops it.
//! - **Hold** (`hold`): hold the key to talk, let go to stop. A quick tap (shorter than
//!   [`HOLD_MIN`]) keeps listening hands-free until the next press.
//!
//! A held key repeats its press (the global-shortcut plugin sends `Pressed` again and again);
//! presses that come before the release, close together, are that repeat and change nothing.
//! A press long after the last one counts again even without a release in between, so a
//! release the desktop never sent can't leave the key dead.

use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};

/// A press shorter than this, in hold mode, is a tap: listening carries on hands-free.
pub const HOLD_MIN: Duration = Duration::from_millis(300);

/// Presses closer together than this, with no release between them, are the key's auto-repeat.
/// The first repeat comes after the desktop's repeat delay, which users can set long (KDE's
/// default is 600 ms, Windows goes to 1 s, macOS's longest is near 2 s): this stays above all of them.
pub const REPEAT_WINDOW: Duration = Duration::from_millis(2500);

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum Trigger {
    #[default]
    Toggle,
    Hold,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum KeyEvent {
    Press,
    Release,
}

/// What the feature is doing when the key moves.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Activity {
    Idle,
    Listening,
    /// Transcribing or answering: the key waits for that to finish.
    Busy,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Decision {
    Start,
    Stop,
    Ignore,
}

#[derive(Debug, Default)]
pub struct KeyGate {
    /// The key is down (a press with no release yet).
    down: bool,
    last_press: Option<Instant>,
    /// When the press that started this take went down (hold mode).
    started_at: Option<Instant>,
    /// Hold mode: the take was a tap and goes on hands-free.
    hands_free: bool,
}

impl KeyGate {
    pub fn decide(&mut self, trigger: Trigger, event: KeyEvent, activity: Activity, now: Instant) -> Decision {
        match event {
            KeyEvent::Press => {
                let repeat = self.down && self.last_press.is_some_and(|t| now.duration_since(t) < REPEAT_WINDOW);
                self.last_press = Some(now);
                self.down = true;
                if repeat {
                    return Decision::Ignore;
                }
                match (activity, trigger) {
                    (Activity::Busy, _) => Decision::Ignore,
                    (Activity::Idle, _) => {
                        self.started_at = Some(now);
                        self.hands_free = false;
                        Decision::Start
                    }
                    (Activity::Listening, Trigger::Toggle) => Decision::Stop,
                    // Hold: a press while listening is the end of a hands-free take (or a take whose release was lost).
                    (Activity::Listening, Trigger::Hold) => Decision::Stop,
                }
            }
            KeyEvent::Release => {
                self.down = false;
                if trigger != Trigger::Hold || activity != Activity::Listening || self.hands_free {
                    return Decision::Ignore;
                }
                match self.started_at {
                    Some(t) if now.duration_since(t) >= HOLD_MIN => Decision::Stop,
                    Some(_) => {
                        self.hands_free = true;
                        Decision::Ignore
                    }
                    None => Decision::Ignore,
                }
            }
        }
    }

    /// The key is down (pressed, its release not come yet).
    pub fn is_down(&self) -> bool {
        self.down
    }

    /// The take ended another way (cancelled, the window closed, the time cap).
    pub fn reset(&mut self) {
        self.started_at = None;
        self.hands_free = false;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use Activity::*;
    use Decision::*;
    use KeyEvent::*;

    fn ms(base: Instant, n: u64) -> Instant {
        base + Duration::from_millis(n)
    }

    #[test]
    fn tap_mode_starts_then_stops_and_ignores_the_release() {
        let t = Instant::now();
        let mut g = KeyGate::default();
        assert_eq!(g.decide(Trigger::Toggle, Press, Idle, t), Start);
        assert_eq!(g.decide(Trigger::Toggle, Release, Listening, ms(t, 80)), Ignore);
        assert_eq!(g.decide(Trigger::Toggle, Press, Listening, ms(t, 3000)), Stop);
    }

    #[test]
    fn a_held_key_repeating_its_press_changes_nothing() {
        let t = Instant::now();
        let mut g = KeyGate::default();
        assert_eq!(g.decide(Trigger::Toggle, Press, Idle, t), Start);
        for n in 1..20 {
            assert_eq!(g.decide(Trigger::Toggle, Press, Listening, ms(t, n * 40)), Ignore);
        }
    }

    #[test]
    fn a_long_repeat_delay_does_not_end_a_held_take() {
        let t = Instant::now();
        let mut g = KeyGate::default();
        assert_eq!(g.decide(Trigger::Hold, Press, Idle, t), Start);
        // the desktop's first repeat comes late (a long repeat delay), then quickly
        assert_eq!(g.decide(Trigger::Hold, Press, Listening, ms(t, 1800)), Ignore);
        assert_eq!(g.decide(Trigger::Hold, Press, Listening, ms(t, 1830)), Ignore);
        assert_eq!(g.decide(Trigger::Hold, Release, Listening, ms(t, 4000)), Stop);
    }

    #[test]
    fn a_lost_release_does_not_leave_the_key_dead() {
        let t = Instant::now();
        let mut g = KeyGate::default();
        assert_eq!(g.decide(Trigger::Toggle, Press, Idle, t), Start);
        // no release came; the next real press is seconds later
        assert_eq!(g.decide(Trigger::Toggle, Press, Listening, ms(t, 4000)), Stop);
    }

    #[test]
    fn hold_mode_stops_when_the_key_is_let_go() {
        let t = Instant::now();
        let mut g = KeyGate::default();
        assert_eq!(g.decide(Trigger::Hold, Press, Idle, t), Start);
        assert_eq!(g.decide(Trigger::Hold, Release, Listening, ms(t, 2500)), Stop);
    }

    #[test]
    fn a_quick_tap_in_hold_mode_goes_on_hands_free_until_the_next_press() {
        let t = Instant::now();
        let mut g = KeyGate::default();
        assert_eq!(g.decide(Trigger::Hold, Press, Idle, t), Start);
        assert_eq!(g.decide(Trigger::Hold, Release, Listening, ms(t, 120)), Ignore);
        // its own release doesn't end it either
        assert_eq!(g.decide(Trigger::Hold, Press, Listening, ms(t, 5000)), Stop);
        assert_eq!(g.decide(Trigger::Hold, Release, Busy, ms(t, 5100)), Ignore);
    }

    #[test]
    fn the_key_waits_while_the_take_is_transcribed() {
        let t = Instant::now();
        let mut g = KeyGate::default();
        assert_eq!(g.decide(Trigger::Toggle, Press, Busy, t), Ignore);
        assert_eq!(g.decide(Trigger::Toggle, Release, Busy, ms(t, 50)), Ignore);
        assert_eq!(g.decide(Trigger::Toggle, Press, Idle, ms(t, 900)), Start);
    }
}
