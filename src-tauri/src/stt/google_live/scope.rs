//! Which meeting a listener belongs to, and which script a text is written in.

pub(super) fn ethiopic(text: &str) -> bool {
    text.chars().any(|c| matches!(c as u32, 0x1200..=0x137f | 0x1380..=0x139f | 0x2d80..=0x2ddf | 0xab00..=0xab2f | 0x1e7e0..=0x1e7ff))
}

// Count words, not a language label or one stray character. A mixed-script
// word counts on both sides, so a short Ethiopic noise prefix cannot win.
pub(super) fn amharic_text(text: &str) -> bool {
    let mut am = 0;
    let mut other = 0;
    for word in text.split_whitespace() {
        let mut has_am = false;
        let mut has_other = false;
        for c in word.chars().filter(|c| c.is_alphabetic()) {
            if matches!(c as u32, 0x1200..=0x137f | 0x1380..=0x139f | 0x2d80..=0x2ddf | 0xab00..=0xab2f | 0x1e7e0..=0x1e7ff)
            {
                has_am = true;
            } else {
                has_other = true;
            }
        }
        am += usize::from(has_am);
        other += usize::from(has_other);
    }
    am > other
}

/// The meeting a side writes for.
pub(super) struct MeetingScope {
    app: tauri::AppHandle,
    meeting: Option<String>,
}
impl MeetingScope {
    pub(super) fn capture(app: Option<tauri::AppHandle>) -> Option<Self> {
        use tauri::Manager;
        let app = app?;
        let meeting = app
            .state::<crate::state::AppState>()
            .live_meeting
            .lock()
            .ok()
            .and_then(|m| m.as_ref().map(|m| m.id.clone()));
        Some(Self { app, meeting })
    }
    /// False once another meeting took over. Something that can't be read is no reason to stop writing.
    pub(super) fn current(&self) -> bool {
        use tauri::Manager;
        let state = self.app.state::<crate::state::AppState>();
        let Ok(live) = state.live_meeting.lock() else {
            return true;
        };
        self.meeting.is_none() || live.as_ref().map(|m| &m.id) == self.meeting.as_ref()
    }
    /// The words of the workspace the meeting is in right now, and of no other.
    pub(super) fn vocabulary(&self) -> Vec<String> {
        use tauri::Manager;
        let state = self.app.state::<crate::state::AppState>();
        crate::vocabulary::for_live_meeting(&state)
    }
}

pub(super) fn wav(samples: &[i16]) -> Vec<u8> {
    let size = (samples.len() * 2) as u32;
    let mut bytes = Vec::with_capacity(44 + size as usize);
    bytes.extend(b"RIFF");
    bytes.extend((36 + size).to_le_bytes());
    bytes.extend(b"WAVEfmt ");
    bytes.extend(16u32.to_le_bytes());
    bytes.extend(1u16.to_le_bytes());
    bytes.extend(1u16.to_le_bytes());
    bytes.extend(16_000u32.to_le_bytes());
    bytes.extend(32_000u32.to_le_bytes());
    bytes.extend(2u16.to_le_bytes());
    bytes.extend(16u16.to_le_bytes());
    bytes.extend(b"data");
    bytes.extend(size.to_le_bytes());
    for sample in samples {
        bytes.extend(sample.to_le_bytes());
    }
    bytes
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn language_labels_follow_the_majority_of_words() {
        assert!(amharic_text("ምን እናድርግ፧"));
        assert!(!amharic_text("ሰላም what should we do?"));
        assert!(ethiopic("English ሰላም"));
    }

    #[test]
    fn audio_requests_use_mono_pcm16_wav_at_16_khz() {
        let bytes = wav(&[1, -2]);
        assert_eq!(&bytes[..4], b"RIFF");
        assert_eq!(&bytes[8..16], b"WAVEfmt ");
        assert_eq!(&bytes[24..28], &16000u32.to_le_bytes());
        assert_eq!(&bytes[40..44], &4u32.to_le_bytes());
        assert_eq!(&bytes[44..], &[1, 0, 254, 255]);
    }

    #[test]
    fn amharic_question_reaches_intelligence() {
        let mut engine = crate::intelligence::IntelligenceEngine::new();
        engine.set_side_language("Them", "en");
        engine.note_reported_language("Them", "am");
        assert!(!engine
            .push_transcript("ምን እናድርግ፧".into(), "Them".into(), 1000, true)
            .is_empty());
    }
}
