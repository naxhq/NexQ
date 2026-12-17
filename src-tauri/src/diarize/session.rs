//! Tying local diarization to a meeting: starting the worker with the capture,
//! and the pass after the meeting.

use std::path::PathBuf;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;
use std::time::Duration;

use tauri::{AppHandle, Emitter, Manager};

use super::cluster::{OnlineConfig, RefineConfig};
use super::live::{LiveDiarizer, NamesHook};
use super::live_names::{LiveEvent, LiveNames, LiveOutcome};
use super::memory;
use super::post;
use super::voice_check;
use crate::state::AppState;
use crate::stt::local_engines::model_registry::{SPEAKER_ENGINE, SPEAKER_MODEL_ID};

/// A meeting's id and its speaker worker.
pub type MeetingDiarizer = (String, Arc<LiveDiarizer>);

/// What the pass after a meeting does with the voices of the other side.
#[derive(Debug, PartialEq, Eq)]
struct Steps {
    /// Merge live speakers of this PC that were one person.
    merge: bool,
    /// Check each of Deepgram's lines by voice (they are not merged by local cluster numbers).
    check_lines: bool,
    /// Learn the voices, for speaker memory.
    remember: bool,
}

impl Steps {
    /// `after_switch`: the engine changed during the meeting. "S2" before and after it are not the same person then, so
    /// nothing is merged, moved or learned.
    fn of(embed_only: bool, after_switch: bool, heard: bool, memory_on: bool) -> Self {
        let usable = heard && !after_switch;
        Self { merge: usable && !embed_only, check_lines: usable && embed_only, remember: usable && memory_on }
    }
}

/// How long the pass after the meeting waits for the worker to label the last utterance.
const FINISH_WAIT: Duration = Duration::from_secs(15);

/// How long the pass after the meeting waits for the windows to have saved it (they report within about 10 s).
const SAVE_WAIT: Duration = Duration::from_secs(30);

/// Where the speaker model is, once downloaded.
pub fn model_path(state: &AppState) -> Option<PathBuf> {
    let manager = state.model_manager.as_ref()?;
    let manager = manager.lock().ok()?;
    manager.get_model_path(SPEAKER_ENGINE, SPEAKER_MODEL_ID)
}

/// What the worker does in a meeting.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Mode {
    /// Names the lines of the remote side (and, with speaker memory on, also collects voiceprints).
    Labelling,
    /// Deepgram names the lines; the worker only collects voiceprints, to check those names after the meeting
    /// and for speaker memory.
    EmbedOnly,
}

/// The mode a meeting gets, or none when the worker is not needed: `labelling` when speakers are told apart on this
/// PC, `engine_names` when the side's engine (Deepgram) does it.
pub fn mode_for(labelling: bool, speaker_memory: bool, engine_names: bool) -> Option<Mode> {
    if labelling {
        Some(Mode::Labelling)
    } else {
        (speaker_memory || engine_names).then_some(Mode::EmbedOnly)
    }
}

/// The event that tells the overlay a live speaker was matched with a person (or that the match ended).
pub const MATCH_EVENT: &str = "speaker_person_matched";

/// What names people during a meeting that is starting (speaker memory on): the matcher, the way it loads
/// the people at its first check, and the event it uses to tell the overlay. `by_tags`: Deepgram names the
/// lines, so the speakers are its tags.
fn names_hook(app: &AppHandle, meeting_id: &str, in_person: bool, by_tags: bool) -> Arc<NamesHook> {
    let state = app.state::<AppState>();
    let (load_app, id) = (app.clone(), meeting_id.to_string());
    let emit_app = app.clone();
    Arc::new(NamesHook::new(
        LiveNames::new(in_person, by_tags),
        state.speaker_memory.clone(),
        Box::new(move || {
            let state = load_app.state::<AppState>();
            let Some(db) = state.database.as_ref() else { return Vec::new() };
            let Ok(db) = db.lock() else { return Vec::new() };
            memory::live_gallery(db.connection(), &id, in_person).unwrap_or_default()
        }),
        Box::new(move |event: &LiveEvent| {
            let _ = emit_app.emit(MATCH_EVENT, event);
        }),
    ))
}

/// Starts the worker for a meeting that is beginning, when the setting is on
/// and the model is there. The choice holds for the whole meeting. `in_person`: the audio is the room's.
/// `engine_names`: the side's engine tells speakers apart itself.
pub fn start_for_meeting(app: &AppHandle, in_person: bool, engine_names: bool) -> Option<Arc<LiveDiarizer>> {
    let state = app.state::<AppState>();
    let mode = mode_for(state.local_diarization.load(Ordering::Relaxed), state.speaker_memory.load(Ordering::Relaxed), engine_names)?;
    let Some(model) = model_path(&state) else {
        if mode == Mode::Labelling {
            crate::stt::emit_stt_debug(app, "warn", "diarize", "Tell speakers apart on this PC is on, but its speaker model is not downloaded: speakers are not told apart.");
        }
        return None;
    };
    // The meeting's own worker keeps running across a hot-swap of the capture.
    let meeting_id = state.live_meeting.lock().ok().and_then(|m| m.as_ref().map(|m| m.id.clone())).unwrap_or_default();
    // Unless the engine changed from or to one that names speakers itself: that takes another kind of worker.
    let embed_only = mode == Mode::EmbedOnly;
    let mut by_hand = std::collections::HashSet::new();
    let mut joins = super::joins::Joins::new();
    let mut after_switch = false;
    if let Ok(mut slot) = state.live_diarizer.lock() {
        match slot.as_ref() {
            Some((id, running)) if *id == meeting_id && running.is_alive() && running.is_embed_only() == embed_only => return Some(running.clone()),
            Some((id, stale)) => {
                if *id == meeting_id {
                    by_hand = stale.lines_by_hand();
                    after_switch = stale.is_after_switch() || stale.is_embed_only() != embed_only;
                    // After a change of engine the numbers mean other people: a join does not carry over.
                    if !after_switch {
                        joins = stale.joins();
                    }
                }
                stale.finish();
            }
            None => {}
        }
        *slot = None;
    }
    let announce = app.clone();
    // With "Recognize people I've named" on, people are also named while the meeting runs. Not after a change of engine:
    // the numbers start again, and one may carry the name of who had it before.
    let names = (state.speaker_memory.load(Ordering::Relaxed) && !after_switch).then(|| names_hook(app, &meeting_id, in_person, embed_only));
    let diarizer = Arc::new(
        LiveDiarizer::start_with(
            model,
            OnlineConfig::default(),
            Box::new(move |cluster| {
                if embed_only {
                    return; // Deepgram's labels stand: no speaker is announced from a local cluster
                }
                // In-person meetings add each new voice as a speaker; online
                // meetings ignore the event and tell people apart by line tag.
                let payload = serde_json::json!({ "speaker_id": format!("speaker_{cluster}"), "meeting_id": "" });
                let _ = announce.emit("speaker_detected", &payload);
                log::info!("Speaker detection: a new voice (speaker {})", cluster + 1);
            }),
            names,
        )
        .embed_only(embed_only)
        .after_switch(after_switch),
    );
    diarizer.set_lines_by_hand(by_hand, true);
    for (from, into) in &joins {
        diarizer.set_speaker_joined(from, Some(into));
    }
    if let Ok(mut slot) = state.live_diarizer.lock() {
        *slot = Some((meeting_id, diarizer.clone()));
    }
    Some(diarizer)
}

/// Starts the worker that hears the microphone of an online meeting, when speaker memory is on and the
/// model is there: it only collects voiceprints, to learn the user's own voice after the meeting. It names no
/// one and shows nothing. Never started for an in-person meeting.
pub fn start_you_for_meeting(app: &AppHandle) -> Option<Arc<LiveDiarizer>> {
    let state = app.state::<AppState>();
    if !state.speaker_memory.load(Ordering::Relaxed) {
        return None;
    }
    let model = model_path(&state)?;
    let meeting_id = state.live_meeting.lock().ok().and_then(|m| m.as_ref().map(|m| m.id.clone())).unwrap_or_default();
    if let Ok(mut slot) = state.live_you_diarizer.lock() {
        match slot.as_ref() {
            Some((id, running)) if *id == meeting_id && running.is_alive() => return Some(running.clone()),
            Some((_, stale)) => stale.finish(),
            None => {}
        }
        *slot = None;
    }
    let diarizer = Arc::new(LiveDiarizer::start(model, OnlineConfig::default(), Box::new(|_| {})).embed_only(true));
    if let Ok(mut slot) = state.live_you_diarizer.lock() {
        *slot = Some((meeting_id, diarizer.clone()));
    }
    Some(diarizer)
}

/// Waits for a worker to label its last utterance (until `deadline`).
async fn wait_finished(diarizer: &LiveDiarizer, deadline: std::time::Instant) {
    while !diarizer.is_finished() && diarizer.is_alive() && std::time::Instant::now() < deadline {
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
}

/// The workers of a meeting that ended, until its windows have saved its lines and speakers.
pub struct EndedMeeting {
    meeting_id: String,
    them: Option<Arc<LiveDiarizer>>,
    you: Option<Arc<LiveDiarizer>>,
    _unsaved: Unsaved,
}

/// Counts as a recording still being saved while it lives, so an update waits for the pass instead of cutting it off.
struct Unsaved(Arc<AtomicUsize>);

impl Unsaved {
    fn new(jobs: Arc<AtomicUsize>) -> Self {
        jobs.fetch_add(1, Ordering::SeqCst);
        Self(jobs)
    }
}

impl Drop for Unsaved {
    fn drop(&mut self) {
        self.0.fetch_sub(1, Ordering::SeqCst);
    }
}

/// The meeting ended: its workers label their last utterance and stop. What they heard is looked at by
/// [`finish_meeting`], which the launcher asks for once every window has saved its lines and speaker names (a save
/// that came after it would undo its work). Without that call it runs by itself after [`SAVE_WAIT`].
pub fn meeting_ended(app: &AppHandle, meeting_id: &str) {
    let state = app.state::<AppState>();
    let taken = state.live_diarizer.lock().ok().and_then(|mut slot| slot.take());
    let you_taken = state.live_you_diarizer.lock().ok().and_then(|mut slot| slot.take());
    // A leftover of another meeting is finished and forgotten.
    for (_, worker) in taken.iter().chain(you_taken.iter()) {
        worker.finish();
    }
    let them = taken.filter(|(id, _)| id == meeting_id).map(|(_, d)| d);
    let you = you_taken.filter(|(id, _)| id == meeting_id).map(|(_, d)| d);
    if them.is_none() && you.is_none() {
        return;
    }
    if let Ok(mut slot) = state.ended_meeting.lock() {
        *slot = Some(EndedMeeting { meeting_id: meeting_id.to_string(), them, you, _unsaved: Unsaved::new(state.recording_jobs.clone()) });
    }
    let (app, meeting_id) = (app.clone(), meeting_id.to_string());
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(SAVE_WAIT).await;
        finish_meeting(&app, &meeting_id).await;
    });
}

/// The pass after the meeting, once: clusters the meeting's voiceprints once more, and merges live speakers that were
/// one person or, where Deepgram named the lines, checks each line by voice. Never while another meeting is live.
/// With speaker memory on it also stores the voiceprints, names the speakers, and learns the user's own
/// voice from the microphone of an online meeting. True when a saved line or speaker changed.
pub async fn finish_meeting(app: &AppHandle, meeting_id: &str) -> bool {
    let ended = app.state::<AppState>().ended_meeting.lock().ok().and_then(|mut slot| slot.take_if(|e| e.meeting_id == meeting_id));
    let Some(EndedMeeting { meeting_id, them, you, _unsaved }) = ended else { return false };
    let embed_only = them.as_ref().is_some_and(|d| d.is_embed_only());
    {
        let deadline = std::time::Instant::now() + FINISH_WAIT;
        for worker in them.iter().chain(you.iter()) {
            wait_finished(worker, deadline).await;
        }
        let history = them.as_ref().map(|d| d.take_history()).unwrap_or_default();
        let by_hand = them.as_ref().map(|d| d.lines_by_hand()).unwrap_or_default();
        let joins = them.as_ref().map(|d| d.joins()).unwrap_or_default();
        // What a speaker the user joined into another was given on screen is not kept: it has no row any more.
        let live = them.as_ref().and_then(|d| d.names().map(|n| n.outcome())).unwrap_or_default();
        let live = super::joins::drop_joined(&live, &joins);
        // The local voices are read as the user said: a joined speaker is the one it was joined into. (Deepgram's
        // history names nobody: its lines carry the joins already.)
        let history = if embed_only { history } else { super::joins::apply_to_history(history, &joins) };
        let chosen = super::joins::chosen_clusters(&joins);
        let you_history = you.as_ref().map(|d| d.take_history()).unwrap_or_default();
        let remote_speech = you.as_ref().map(|d| d.take_other_speech()).unwrap_or_default();
        let state = app.state::<AppState>();
        if (history.is_empty() && you_history.is_empty()) || state.meeting_active.load(Ordering::SeqCst) {
            // A new meeting has begun: its capture owns the CPU now.
            return false;
        }
        // Speaker memory is read now, at the end: turned off during the meeting, nothing is kept.
        let memory_on = state.speaker_memory.load(Ordering::Relaxed);
        let steps = Steps::of(embed_only, them.as_ref().is_some_and(|d| d.is_after_switch()), !history.is_empty(), memory_on);
        let (look, mut history) = if steps.merge {
            tokio::task::spawn_blocking(move || (post::second_look(&history, RefineConfig::default()), history)).await.unwrap_or_default()
        } else {
            (post::SecondLook::default(), history)
        };
        let merges = look.merges;
        if merges.is_empty() && !steps.check_lines && !memory_on {
            return false;
        }
        let mut changed = false;
        let mut done = Vec::new();
        if !merges.is_empty() {
            let Some(db) = state.database.as_ref() else { return false };
            let applied = match db.lock() {
                Ok(db) => post::apply_merges(db.connection(), &meeting_id, &merges, &by_hand, &chosen),
                Err(_) => return false,
            };
            match applied {
                Ok(merged) if !merged.is_empty() => {
                    log::info!("Speaker detection: after the meeting, {} speaker(s) of {meeting_id} were found to be the same person", merged.len());
                    changed = true;
                    done = merged;
                }
                Ok(_) => {}
                Err(error) => log::warn!("Speaker detection: could not update the saved speakers: {error}"),
            }
        }
        if steps.check_lines {
            // Before speaker memory: it learns each voice from the lines it is given.
            let (job_app, job_meeting) = (app.clone(), meeting_id.clone());
            let (moved, back) = tokio::task::spawn_blocking(move || (check_voices(&job_app, &job_meeting, &history, &by_hand), history)).await.unwrap_or_default();
            history = back;
            if moved > 0 {
                log::info!("Speaker detection: after the meeting, {moved} line(s) of {meeting_id} went to the person whose voice it is");
                changed = true;
            }
        }
        // A clip that only went to the nearest voice is not that person's voice: speaker memory must not learn it.
        for at in look.borrowed {
            if done.iter().any(|(from, _)| history[at].speaker == Some(*from)) {
                history[at].embedding = None;
            }
        }
        if steps.remember {
            let (job_app, job_meeting) = (app.clone(), meeting_id.clone());
            let remembered = tokio::task::spawn_blocking(move || remember(&job_app, &job_meeting, &history, embed_only, &done, &live)).await.unwrap_or(false);
            changed |= remembered;
        }
        if memory_on && !you_history.is_empty() {
            let (job_app, job_meeting) = (app.clone(), meeting_id.clone());
            let learned = tokio::task::spawn_blocking(move || learn_you(&job_app, &job_meeting, &you_history, &remote_speech)).await.unwrap_or(false);
            if learned {
                let _ = app.emit(crate::commands::speaker_memory_commands::PEOPLE_EVENT, serde_json::json!({}));
            }
        }
        if changed {
            // The search index may have read the lines already: it compares their text, not their speakers.
            if let Some(Ok(db)) = state.database.as_ref().map(|db| db.lock()) {
                let _ = crate::workspace_search::store::reread_meeting(db.connection(), &meeting_id);
            }
            crate::workspace_chat::runtime::meeting_ended(&state.workspace_chat, &meeting_id);
            let _ = app.emit("meeting_speakers_updated", serde_json::json!({ "meeting_id": meeting_id }));
        }
        changed
    }
}

/// The check of Deepgram's lines against the voices (see [`voice_check`]). Returns how many lines moved.
fn check_voices(app: &AppHandle, meeting_id: &str, history: &[super::pipeline::LabelledUtterance], by_hand: &std::collections::HashSet<String>) -> usize {
    let state = app.state::<AppState>();
    let Some(db) = state.database.as_ref() else { return 0 };
    // Comparing the voices of a long meeting takes a while: the database is not held meanwhile.
    let saved = match db.lock().map(|db| voice_check::load(db.connection(), meeting_id, by_hand)) {
        Ok(Ok(saved)) => saved,
        Ok(Err(error)) => {
            log::warn!("Speaker detection: could not read the lines of {meeting_id}: {error}");
            return 0;
        }
        Err(_) => return 0,
    };
    let moves = voice_check::plan(&saved.lines, history, &saved.named, RefineConfig::default());
    if moves.is_empty() {
        return 0;
    }
    let applied = db.lock().map(|db| voice_check::apply(db.connection(), meeting_id, &saved, &moves)).ok();
    match applied {
        Some(Ok(moved)) => moved,
        Some(Err(error)) => {
            log::warn!("Speaker detection: could not save the checked speakers of {meeting_id}: {error}");
            0
        }
        None => 0,
    }
}

/// Speaker memory's part of the pass after the meeting: stores the voiceprint of each speaker and
/// matches them with the people. True when a speaker row changed.
fn remember(app: &AppHandle, meeting_id: &str, history: &[super::pipeline::LabelledUtterance], embed_only: bool, merges: &[(usize, usize)], live: &LiveOutcome) -> bool {
    let state = app.state::<AppState>();
    let Some(db) = state.database.as_ref() else { return false };
    let Ok(db) = db.lock() else { return false };
    let source = if embed_only { memory::Source::Deepgram } else { memory::Source::Local { merges } };
    match memory::process_meeting_with(db.connection(), meeting_id, history, &source, live) {
        Ok(changed) => changed,
        Err(error) => {
            log::warn!("Speaker memory: could not store or match the voices of {meeting_id}: {error}");
            false
        }
    }
}

/// Learns the user's own voice from the microphone of an online meeting. True when a print was added.
fn learn_you(app: &AppHandle, meeting_id: &str, you: &[super::pipeline::LabelledUtterance], remote_speech: &[(u64, u64)]) -> bool {
    let state = app.state::<AppState>();
    let Some(db) = state.database.as_ref() else { return false };
    let Ok(db) = db.lock() else { return false };
    match memory::learn_you(db.connection(), meeting_id, you, remote_speech) {
        Ok(learned) => learned,
        Err(error) => {
            log::warn!("Speaker memory: could not learn your voice from {meeting_id}: {error}");
            false
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn with_speaker_memory_off_the_worker_runs_exactly_when_speakers_are_told_apart_on_this_pc() {
        assert_eq!(mode_for(true, false, false), Some(Mode::Labelling));
        assert_eq!(mode_for(false, false, false), None, "nobody tells speakers apart: no worker");
    }

    #[test]
    fn speaker_memory_alone_collects_voiceprints_without_labelling() {
        assert_eq!(mode_for(false, true, false), Some(Mode::EmbedOnly));
        assert_eq!(mode_for(true, true, false), Some(Mode::Labelling), "local labelling also collects what memory needs");
    }

    #[test]
    fn after_a_change_of_engine_nothing_is_merged_moved_or_learned() {
        for embed_only in [false, true] {
            assert_eq!(Steps::of(embed_only, true, true, true), Steps { merge: false, check_lines: false, remember: false });
        }
        assert_eq!(Steps::of(false, false, true, true), Steps { merge: true, check_lines: false, remember: true });
        assert_eq!(Steps::of(true, false, true, false), Steps { merge: false, check_lines: true, remember: false });
        assert_eq!(Steps::of(true, false, false, true), Steps { merge: false, check_lines: false, remember: false }, "nothing was heard");
    }

    #[test]
    fn lines_named_by_deepgram_get_a_worker_to_check_them_afterwards() {
        assert_eq!(mode_for(false, false, true), Some(Mode::EmbedOnly));
        assert_eq!(mode_for(true, false, true), Some(Mode::Labelling));
    }
}
