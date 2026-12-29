//! Ownership is fixed before a recognizer can produce output. Never infer the
//! recipient from the foreground meeting when a result finally arrives.
use super::AppState;
use crate::user_error::UserError;
use serde::Serialize;
use std::sync::atomic::{AtomicU64, Ordering};

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub(crate) struct SpeechOwner {
    pub meeting_id: String,
    // Native streams get a new generation on every device restart. Browser
    // recognition has its own lifecycle, independent of native device swaps.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub capture_id: Option<u64>,
}

#[derive(Clone, Serialize)]
pub(crate) struct SpeechEvent<'a, T> {
    #[serde(flatten)]
    owner: &'a SpeechOwner,
    #[serde(flatten)]
    payload: T,
}

impl SpeechOwner {
    pub fn browser(meeting_id: String) -> Self {
        Self {
            meeting_id,
            capture_id: None,
        }
    }

    pub fn event<T: Serialize>(&self, payload: T) -> SpeechEvent<'_, T> {
        SpeechEvent {
            owner: self,
            payload,
        }
    }

    pub fn current(&self, state: &AppState) -> bool {
        state.live_meeting.lock().is_ok_and(|live| {
            live.as_ref().is_some_and(|m| {
                m.id == self.meeting_id
                    && match self.capture_id {
                        Some(id) => m.capture == Some(id),
                        None => true,
                    }
            })
        })
    }

    // Lock the destination before validating. start_meeting clears the engine
    // under this same lock, so an old writer can never follow that reset.
    pub fn with_engine<T>(
        &self,
        state: &AppState,
        apply: impl FnOnce(&mut crate::intelligence::IntelligenceEngine) -> T,
    ) -> Result<T, UserError> {
        let intel = state
            .intelligence
            .as_ref()
            .ok_or_else(UserError::not_ready)?;
        let mut engine = intel.lock().map_err(|_| UserError::busy())?;
        if !self.current(state) {
            return Err(UserError::new("ai.cancelled"));
        }
        Ok(apply(&mut engine))
    }
}

impl AppState {
    pub(crate) fn require_meeting(&self, id: &str) -> Result<(), UserError> {
        if self
            .live_meeting
            .lock()
            .map_err(|_| UserError::busy())?
            .as_ref()
            .is_some_and(|m| m.id == id)
        {
            Ok(())
        } else {
            Err(UserError::new("ai.cancelled"))
        }
    }

    pub(crate) fn begin_capture(&self, id: &str) -> Result<SpeechOwner, UserError> {
        static NEXT: AtomicU64 = AtomicU64::new(1);
        let mut live = self.live_meeting.lock().map_err(|_| UserError::busy())?;
        let m = live
            .as_mut()
            .filter(|m| m.id == id)
            .ok_or_else(|| UserError::new("ai.cancelled"))?;
        m.capture = Some(NEXT.fetch_add(1, Ordering::Relaxed));
        Ok(SpeechOwner {
            meeting_id: m.id.clone(),
            capture_id: m.capture,
        })
    }

    pub(crate) fn capture_owner(&self) -> Option<SpeechOwner> {
        let live = self.live_meeting.lock().ok()?;
        let m = live.as_ref()?;
        Some(SpeechOwner {
            meeting_id: m.id.clone(),
            capture_id: Some(m.capture?),
        })
    }

    pub(crate) fn finish_capture(&self, owner: &SpeechOwner) {
        if let Ok(mut live) = self.live_meeting.lock() {
            if let Some(m) = live.as_mut().filter(|m| m.id == owner.meeting_id && m.capture == owner.capture_id) {
                m.capture = None;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::state::LiveMeeting;

    #[test]
    fn browser_and_native_events_keep_their_original_meeting() {
        let state = AppState::new();
        let open = |id: &str| {
            *state.live_meeting.lock().unwrap() = Some(LiveMeeting {
                id: id.into(), start_ms: 0, capture: None,
            });
        };
        open("a");
        let browser = SpeechOwner::browser("a".into());
        let first = state.begin_capture("a").unwrap();
        let second = state.begin_capture("a").unwrap();
        assert!(second.capture_id > first.capture_id);
        assert!(!first.current(&state));
        state.finish_capture(&first);
        assert!(second.current(&state));
        assert!(browser.current(&state));
        let line = serde_json::json!({"segment": {"text": "hello"}});
        let event = serde_json::to_value(second.event(&line)).unwrap();
        assert_eq!(event["meeting_id"], "a");
        assert_eq!(event["capture_id"], second.capture_id.unwrap());
        assert_eq!(event["segment"], line["segment"]);
        assert!(serde_json::to_value(browser.event(&line)).unwrap().get("capture_id").is_none());
        open("b");
        assert!(!browser.current(&state));
        assert!(!second.current(&state));
        assert!(state.begin_capture("a").is_err());
        assert!(state.capture_owner().is_none());
    }
}
