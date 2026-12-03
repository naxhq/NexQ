use super::catalog::{self, Msg};
use std::time::Instant;

/// Format elapsed time as "MM:SS" or "H:MM:SS".
pub fn format_elapsed(start: Instant) -> String {
    let secs = start.elapsed().as_secs();
    let h = secs / 3600;
    let m = (secs % 3600) / 60;
    let s = secs % 60;
    if h > 0 {
        format!("{}:{:02}:{:02}", h, m, s)
    } else {
        format!("{:02}:{:02}", m, s)
    }
}

fn elapsed_text(meeting_start: Option<Instant>) -> String {
    meeting_start.map(format_elapsed).unwrap_or_else(|| "00:00".to_string())
}

/// Build tooltip text based on current state.
pub fn build_tooltip(
    state: super::TrayState,
    meeting_start: Option<Instant>,
    is_muted: bool,
    custom_text: Option<&str>,
) -> String {
    use super::TrayState;

    match state {
        TrayState::Idle => match custom_text {
            Some(text) => catalog::fmt(Msg::TipIdleWithText, &[("text", text)]),
            None => catalog::text(Msg::TipIdle),
        },
        TrayState::Recording => {
            let elapsed = elapsed_text(meeting_start);
            if is_muted {
                catalog::fmt(Msg::TipRecordingMicMuted, &[("elapsed", &elapsed)])
            } else {
                catalog::fmt(Msg::TipRecording, &[("elapsed", &elapsed)])
            }
        }
        TrayState::Muted => catalog::fmt(Msg::TipRecordingMicMuted, &[("elapsed", &elapsed_text(meeting_start))]),
        TrayState::Stealth => {
            catalog::fmt(Msg::TipRecordingOverlayHidden, &[("elapsed", &elapsed_text(meeting_start))])
        }
        TrayState::AiProcessing => catalog::text(Msg::TipAiProcessing),
        TrayState::Indexing => match custom_text {
            Some(text) => catalog::fmt(Msg::TipIndexingWithText, &[("text", text)]),
            None => catalog::text(Msg::TipIndexing),
        },
    }
}
