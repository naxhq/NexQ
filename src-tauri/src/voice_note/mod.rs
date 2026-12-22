//! Voice note: speak a note straight into a workspace.
//!
//! A system-wide key (Settings > Hotkeys, off until the person turns it on) starts listening and
//! shows a small card at the top of the screen; the key again (or the card's Save) stops. The take
//! is transcribed and saved as a note of the workspace the person is in, where Ask and the next
//! meeting find it.
//!
//! The note is transcribed by the best model on this PC: its audio never leaves the PC unless the
//! person chose another engine for voice notes (Settings > STT Providers). The engine is settled
//! before the microphone opens, so a note is never recorded that can't be transcribed. Notes are
//! off during a live meeting: the meeting's own transcription has the PC's models then.
//!
//! The webview that holds the key says which workspace, microphone and language a note gets
//! ([`NoteTarget`]); nothing is kept here between notes. The audio stays in memory and is dropped
//! once the note is saved.
//!
//! A take that couldn't be transcribed or saved is never dropped: its audio stays in memory, and
//! the card stays up until the person retries it or discards it.

pub mod capture;
pub mod window;

use std::sync::Mutex;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};

use crate::import::transcribe::FileProvider;
use crate::import::ProviderChoice;
use crate::jobs::engine::JobError;
use crate::state::AppState;
use crate::user_error::UserError;
use capture::Take;

/// [`Status`], to every window.
pub const STATUS_EVENT: &str = "voice_note_status";
/// The loudness while listening (0..1, about 30 a second), to the note window.
pub const LEVEL_EVENT: &str = "voice_note_level";

/// How long "Saved" or "Didn't catch that" stays on screen.
const NOTICE_FOR: Duration = Duration::from_millis(2200);
/// An error stays longer: it may ask the person to do something. One that kept a note stays
/// until the person acts.
const ERROR_FOR: Duration = Duration::from_millis(8000);
/// The pointer on a notice holds it for this long at most.
const HOLD_CAP: Duration = Duration::from_secs(60);
/// How often a notice's time on screen is counted.
const TICK: Duration = Duration::from_millis(250);

/// Where a note goes and how it is heard, as the webview that holds the key knows it.
#[derive(Debug, Clone, Deserialize)]
pub struct NoteTarget {
    /// The workspace the person is in; an unknown or archived one means the default workspace.
    pub workspace_id: String,
    /// The input device of the person's own side in a meeting; empty: the system's default.
    #[serde(default)]
    pub microphone: String,
    /// The transcription language ("en-US", "auto", ...).
    #[serde(default = "auto")]
    pub language: String,
    /// The engine the person chose for voice notes; `None`: the best model on this PC.
    #[serde(default)]
    pub engine: Option<ProviderChoice>,
}

fn auto() -> String {
    "auto".to_string()
}

/// How a kept take is heard on a retry: the person's settings as they are now.
#[derive(Debug, Clone, Deserialize)]
pub struct RetryWith {
    #[serde(default)]
    pub engine: Option<ProviderChoice>,
    #[serde(default = "auto")]
    pub language: String,
}

/// The workspace a note goes to.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct NoteWorkspace {
    pub id: String,
    pub name: String,
}

/// What the note window shows.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(tag = "phase", rename_all = "lowercase")]
pub enum Status {
    Idle,
    /// `started_at`: when the microphone opened (ms since the epoch), for the time on the card.
    Listening { workspace: NoteWorkspace, started_at: i64 },
    /// Transcribing and saving.
    Saving { workspace: NoteWorkspace },
    Saved { workspace: NoteWorkspace },
    /// The take was empty or silent: nothing was saved.
    Nothing,
    /// `retry`: the take's audio is kept, and the card stays until it is retried or discarded.
    Error { error: UserError, retry: bool },
}

struct Recording {
    take: Take,
    workspace: NoteWorkspace,
    /// How the take is heard: settled before the microphone opened.
    engine: Engine,
    /// What the key's webview said, kept so a change of workspace can settle the engine again.
    target: NoteTarget,
    started_at: i64,
}

/// A finished take on its way to being saved, or kept after that failed. In memory only.
struct Note {
    samples: Vec<i16>,
    workspace: NoteWorkspace,
    target: NoteTarget,
}

/// The engine of a note, with what it is told.
struct Engine {
    provider: FileProvider,
    language: String,
    vocabulary: Vec<String>,
}

#[derive(Default)]
struct Controller {
    recording: Option<Recording>,
    /// A take is being transcribed and saved.
    saving: bool,
    /// A take that couldn't be saved, waiting to be retried or discarded.
    pending: Option<Note>,
    /// Bumped by every start and cancel: a result or a timer of an older take is dropped.
    generation: u64,
    status: Option<Status>,
    /// The pointer is on the card: a notice doesn't close under it.
    held: bool,
}

/// What a press of the key does now.
#[derive(Debug, PartialEq)]
enum Press {
    Start,
    Stop,
    /// A note is being saved: this press does nothing.
    Wait,
    /// A note is kept after a failure: try it again, never start a new one over it.
    Retry,
}

impl Controller {
    fn press(&self) -> Press {
        if self.recording.is_some() {
            Press::Stop
        } else if self.saving {
            Press::Wait
        } else if self.pending.is_some() {
            Press::Retry
        } else {
            Press::Start
        }
    }

    /// Takes the kept note to save it again.
    fn begin_retry(&mut self) -> Option<(Note, u64)> {
        if self.press() != Press::Retry {
            return None;
        }
        let note = self.pending.take()?;
        self.saving = true;
        Some((note, self.generation))
    }

    /// The end of a save: what the card says, keeping the note when it failed. `None` when the
    /// note was cancelled meanwhile. A retry that heard no words keeps the note too: the take
    /// held speech, or it would not have been kept.
    fn settle(&mut self, generation: u64, note: Note, saved: Result<bool, UserError>, retried: bool) -> Option<Status> {
        if self.generation != generation {
            return None;
        }
        self.saving = false;
        let error = match saved {
            Ok(true) => return Some(Status::Saved { workspace: note.workspace }),
            Ok(false) if !retried => return Some(Status::Nothing),
            Ok(false) => UserError::new("voiceNote.noWords"),
            Err(error) => error,
        };
        log::warn!("Voice note: not saved, the audio is kept: {}", error.message);
        self.pending = Some(note);
        Some(Status::Error { error, retry: true })
    }

    /// Drops every take there is.
    fn discard(&mut self) {
        self.recording = None; // dropping the take stops its stream
        self.pending = None;
        self.saving = false;
        self.generation += 1;
    }

    /// Only a notice is up: nothing recorded, being saved or kept.
    fn only_a_notice(&self) -> bool {
        self.press() == Press::Start
    }
}

static CONTROLLER: Mutex<Option<Controller>> = Mutex::new(None);
/// One press at a time: a start opens the microphone, which can take a moment.
static PRESSES: Mutex<()> = Mutex::new(());

fn with<T>(f: impl FnOnce(&mut Controller) -> T) -> T {
    let mut guard = CONTROLLER.lock().unwrap_or_else(|e| e.into_inner());
    f(guard.get_or_insert_with(Controller::default))
}

pub fn status() -> Status {
    with(|c| c.status.clone().unwrap_or(Status::Idle))
}

fn set_status(app: &AppHandle, status: Status) {
    with(|c| c.status = Some(status.clone()));
    let _ = app.emit(STATUS_EVENT, &status);
}

/// The key was pressed: starts a note, stops and saves the one being recorded, or retries one
/// that failed. A press while a note is being saved waits for the next one. Blocking.
pub fn toggle(app: &AppHandle, target: NoteTarget) {
    let _press = PRESSES.lock().unwrap_or_else(|e| e.into_inner());
    match with(|c| c.press()) {
        Press::Stop => stop(app),
        Press::Wait => {}
        Press::Retry => retry_locked(app, Some(RetryWith { engine: target.engine, language: target.language })),
        Press::Start => start(app, target),
    }
}

/// Stops and saves the note being recorded, if there is one (the card's Save, and a meeting that
/// starts while a note is recorded). Blocking.
pub fn save_now(app: &AppHandle) {
    let _press = PRESSES.lock().unwrap_or_else(|e| e.into_inner());
    stop(app);
}

/// The card's Retry: transcribes and saves the kept note again. Blocking.
pub fn retry(app: &AppHandle, settings: Option<RetryWith>) {
    let _press = PRESSES.lock().unwrap_or_else(|e| e.into_inner());
    retry_locked(app, settings);
}

/// Drops the note being recorded, transcribed or kept: nothing is saved. Blocking.
pub fn cancel(app: &AppHandle) {
    let _press = PRESSES.lock().unwrap_or_else(|e| e.into_inner());
    with(|c| c.discard());
    set_status(app, Status::Idle);
    window::close(app);
}

/// The card's Close: closes a notice. Does nothing to a note recorded, saved or kept meanwhile.
pub fn dismiss(app: &AppHandle) {
    let _press = PRESSES.lock().unwrap_or_else(|e| e.into_inner());
    close_notice(app);
}

/// The pointer went on or off the card.
pub fn hold(held: bool) {
    with(|c| c.held = held);
}

/// Opens Settings on the speech engines in the launcher. The card closes, unless it keeps a note.
pub fn open_settings(app: &AppHandle) {
    let _press = PRESSES.lock().unwrap_or_else(|e| e.into_inner());
    let _ = app.emit("tray_open_settings", "stt");
    crate::show_launcher(app);
    close_notice(app);
}

fn close_notice(app: &AppHandle) {
    if with(|c| c.only_a_notice()) {
        set_status(app, Status::Idle);
        window::close(app);
    }
}

/// The card's workspace picker: the note being recorded goes to `workspace_id` instead. Only
/// while listening (a note being saved already went to its workspace), and only to a workspace
/// that still exists and isn't archived: a stale choice keeps the note where it was rather than
/// sending it to the default workspace. Blocking.
pub fn set_workspace(app: &AppHandle, workspace_id: &str) {
    let Some((target, generation)) = with(|c| c.recording.as_ref().map(|r| (r.target.clone(), c.generation))) else {
        return;
    };
    let state = app.state::<AppState>();
    // Settled before the press lock: the engine is told the workspace's names and terms, and
    // reading what the PC has can take a moment that a press shouldn't wait on.
    let ready = crate::commands::workspace_commands::with_conn(&state, |conn| crate::workspace::store::find_workspace(conn, workspace_id))
        .and_then(|found| pickable(found).ok_or_else(|| UserError::new("voiceNote.noWorkspace")))
        .and_then(|w| engine(&state, &target, &w.id).map(|e| (w, e)));
    let (workspace, engine) = match ready {
        Ok(ready) => ready,
        Err(error) => {
            log::warn!("Voice note: the note stays in its workspace: {}", error.message);
            return;
        }
    };
    let _press = PRESSES.lock().unwrap_or_else(|e| e.into_inner());
    // The same take still listening: a save, a cancel or a new note meanwhile wins.
    let changed = with(|c| match c.recording.as_mut() {
        Some(r) if c.generation == generation => {
            r.workspace = workspace.clone();
            r.engine = engine;
            Some(r.started_at)
        }
        _ => None,
    });
    if let Some(started_at) = changed {
        set_status(app, Status::Listening { workspace, started_at });
    }
}

/// The workspace a note can be moved to: one that exists and isn't archived.
fn pickable(found: Option<crate::workspace::types::Workspace>) -> Option<NoteWorkspace> {
    found.filter(|w| !w.archived).map(|w| NoteWorkspace { id: w.id, name: w.name })
}

fn start(app: &AppHandle, target: NoteTarget) {
    let generation = with(|c| {
        c.generation += 1;
        c.generation
    });
    let state = app.state::<AppState>();
    let ready = if state.meeting_active.load(std::sync::atomic::Ordering::SeqCst) {
        Err(UserError::new("voiceNote.duringMeeting"))
    } else {
        workspace_for(&state, &target.workspace_id).and_then(|w| engine(&state, &target, &w.id).map(|e| (w, e)))
    };
    let (workspace, engine) = match ready {
        Ok(ready) => ready,
        Err(error) => return show_notice(app, Status::Error { error, retry: false }, generation),
    };
    // The microphone first: the first words count, and the window can take a moment to appear.
    let level_app = app.clone();
    let take = Take::start(&target.microphone, move |level| {
        let _ = level_app.emit_to(window::WINDOW, LEVEL_EVENT, level);
    });
    match take {
        Ok(take) => {
            if let Err(e) = window::show(app) {
                log::warn!("Voice note: couldn't show the window: {e}");
            }
            let started_at = chrono::Utc::now().timestamp_millis();
            with(|c| c.recording = Some(Recording { take, workspace: workspace.clone(), engine, target, started_at }));
            set_status(app, Status::Listening { workspace, started_at });
            // The longest note: past it the note stops and is saved.
            let app = app.clone();
            tauri::async_runtime::spawn(async move {
                tokio::time::sleep(Duration::from_secs(capture::MAX_TAKE_SECS)).await;
                let _ = tauri::async_runtime::spawn_blocking(move || {
                    let _press = PRESSES.lock().unwrap_or_else(|e| e.into_inner());
                    if with(|c| c.generation == generation && c.recording.is_some()) {
                        log::info!("Voice note: the note reached {} minutes and is saved", capture::MAX_TAKE_SECS / 60);
                        stop(&app);
                    }
                })
                .await;
            });
        }
        Err(e) => {
            log::warn!("Voice note: the microphone didn't open: {e}");
            show_notice(app, Status::Error { error: mic_error(&e), retry: false }, generation);
        }
    }
}

/// Stops the take and saves it (on a thread of its own: the press returns at once).
fn stop(app: &AppHandle) {
    let Some((recording, generation)) = with(|c| {
        let r = c.recording.take()?;
        c.saving = true;
        Some((r, c.generation))
    }) else {
        return;
    };
    set_status(app, Status::Saving { workspace: recording.workspace.clone() });
    let app = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let Recording { take, workspace, engine, target, .. } = recording;
        let recorded = take.finish();
        let note = Note { samples: recorded.samples, workspace, target };
        complete(&app, note, Some(engine), recorded.speech, generation, false);
    });
}

/// Saves the kept note again, into its workspace (the default one if that is gone). Off during a
/// meeting, like a new note: the audio stays kept. Under the press lock.
fn retry_locked(app: &AppHandle, settings: Option<RetryWith>) {
    let Some((mut note, generation)) = with(|c| c.begin_retry()) else {
        return;
    };
    if let Some(settings) = settings {
        note.target.engine = settings.engine;
        note.target.language = settings.language;
    }
    let state = app.state::<AppState>();
    let workspace = if state.meeting_active.load(std::sync::atomic::Ordering::SeqCst) {
        Err(UserError::new("voiceNote.duringMeeting"))
    } else {
        workspace_for(&state, &note.workspace.id)
    };
    match workspace {
        Ok(workspace) => {
            note.workspace = workspace.clone();
            set_status(app, Status::Saving { workspace });
            let app = app.clone();
            tauri::async_runtime::spawn_blocking(move || complete(&app, note, None, true, generation, true));
        }
        Err(error) => {
            if let Some(status) = with(|c| c.settle(generation, note, Err(error), true)) {
                show_notice(app, status, generation);
            }
        }
    }
}

/// Saves `note` and says how it went. Blocking.
fn complete(app: &AppHandle, note: Note, engine: Option<Engine>, speech: bool, generation: u64, retried: bool) {
    // A panic in a speech engine must not lose the note or leave the card saving for good.
    let saved = if speech {
        std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| save(app, &note, engine, generation)))
            .unwrap_or_else(|_| Err(UserError::new("voiceNote.stopped")))
    } else {
        Ok(false)
    };
    // Under the press lock: a note started from here on is newer and keeps its status.
    let _press = PRESSES.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(status) = with(|c| c.settle(generation, note, saved, retried)) {
        show_notice(app, status, generation);
    }
}

/// Shows `status`. A notice closes the window after a while, unless another note started
/// meanwhile; one that keeps a note stays. Under the press lock.
fn show_notice(app: &AppHandle, status: Status, generation: u64) {
    let hold = match &status {
        Status::Error { retry: true, .. } => None,
        Status::Error { .. } => Some(ERROR_FOR),
        _ => Some(NOTICE_FOR),
    };
    with(|c| c.held = false);
    if let Err(e) = window::show(app) {
        log::warn!("Voice note: couldn't show the window: {e}");
    }
    set_status(app, status);
    let Some(mut left) = hold else { return };
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let mut held_for = Duration::ZERO;
        loop {
            tokio::time::sleep(TICK).await;
            let (current, held) = with(|c| (c.generation == generation, c.held));
            if !current {
                return;
            }
            if tick(&mut left, &mut held_for, held) {
                break;
            }
        }
        // Under the press lock: a note started meanwhile keeps its window.
        let _ = tauri::async_runtime::spawn_blocking(move || {
            let _press = PRESSES.lock().unwrap_or_else(|e| e.into_inner());
            if with(|c| c.generation == generation) {
                close_notice(&app);
            }
        })
        .await;
    });
}

/// Counts one [`TICK`] of a notice's time on screen: true once it should close. While `held` its
/// time stands still, for [`HOLD_CAP`] at most.
fn tick(left: &mut Duration, held_for: &mut Duration, held: bool) -> bool {
    if held && *held_for < HOLD_CAP {
        *held_for += TICK;
    } else {
        *left = left.saturating_sub(TICK);
    }
    left.is_zero()
}

/// Transcribes the note and saves it; `false` when no words came of it. `engine`: the one settled
/// before recording; `None` settles it now (a retry). Blocking.
fn save(app: &AppHandle, note: &Note, settled: Option<Engine>, generation: u64) -> Result<bool, UserError> {
    let state = app.state::<AppState>();
    let engine = match settled {
        Some(engine) => engine,
        None => engine(&state, &note.target, &note.workspace.id)?,
    };
    let current = || with(|c| c.generation == generation);
    let secs = note.samples.len() / 16_000;
    let text = transcribe(&engine, &note.samples, &current)?;
    if text.is_empty() {
        return Ok(false);
    }
    if !current() {
        return Err(UserError::new("voiceNote.cancelled"));
    }
    crate::commands::workspace_commands::save_note(&state, app, &note.workspace.id, &note_title(&text), &text)?;
    log::info!("Voice note: {secs} s of audio saved as a note");
    Ok(true)
}

/// The workspace with this id, or the default one when it is unknown or archived.
fn workspace_for(state: &AppState, id: &str) -> Result<NoteWorkspace, UserError> {
    crate::commands::workspace_commands::with_conn(state, |conn| {
        let all = crate::workspace::store::list_summaries(conn)?;
        let home = crate::workspace::store::default_workspace_id(conn);
        let chosen = all.iter().find(|w| w.id == id && !w.archived).or_else(|| all.iter().find(|w| w.id == home));
        chosen.map(|w| NoteWorkspace { id: w.id.clone(), name: w.name.clone() }).ok_or_else(|| UserError::new("voiceNote.noWorkspace"))
    })
}

/// The engine for a note: the one the person chose for voice notes, else the best model on this
/// PC. A service is never picked by itself: the audio leaves the PC only when the person chose so.
fn engine(state: &AppState, target: &NoteTarget, workspace_id: &str) -> Result<Engine, UserError> {
    use crate::import::providers;
    let inventory = providers::inventory(state);
    let options = providers::coded_options(&inventory, &target.language);
    let choice = match target.engine.as_ref().filter(|c| !c.id.is_empty()) {
        Some(chosen) => {
            let found = options
                .iter()
                .find(|o| o.option.id == chosen.id && (chosen.model.is_none() || o.option.model == chosen.model))
                .ok_or_else(|| UserError::new("voiceNote.engineGone"))?;
            if !found.option.available {
                return Err(found.unavailable.clone().unwrap_or_else(|| UserError::new("voiceNote.engineGone")));
            }
            ProviderChoice { id: found.option.id.clone(), model: found.option.model.clone() }
        }
        None => best_local(&inventory, &options).ok_or_else(|| UserError::new("voiceNote.noLocalModel"))?,
    };
    // The workspace's names and terms, so they come out right.
    let vocabulary = state
        .database
        .as_ref()
        .and_then(|db| db.lock().ok().map(|g| crate::vocabulary::merged_for_home(g.connection(), Some(workspace_id))))
        .unwrap_or_default();
    let provider = providers::resolve(&inventory, &choice, &target.language, &vocabulary)?;
    Ok(Engine { provider, language: target.language.clone(), vocabulary })
}

/// The best model on this PC that can take the note's language (Add a recording's ranking).
fn best_local(inventory: &crate::import::providers::Inventory, options: &[crate::import::providers::CodedOption]) -> Option<ProviderChoice> {
    let mut local: Vec<_> = options.iter().filter(|o| o.option.local && o.option.available).map(|o| o.option.clone()).collect();
    crate::import::providers::mark_default(&mut local, inventory, None);
    local.into_iter().find(|o| o.is_default).map(|o| ProviderChoice { id: o.id, model: o.model })
}

/// Speech-to-text of the take, as one text. Blocking: it waits on the runtime for the engines.
fn transcribe(engine: &Engine, samples: &[i16], current: &(dyn Fn() -> bool + Sync)) -> Result<String, UserError> {
    let started = std::time::Instant::now();
    let check = || if current() { Ok(()) } else { Err(JobError::Cancelled) };
    let handle = tokio::runtime::Handle::current();
    let out = crate::import::transcribe::transcribe(&handle, &engine.provider, samples, &engine.language, &engine.vocabulary, &check, &|_| {}).map_err(|e| match e {
        JobError::Failed(error) => error,
        _ => UserError::new("voiceNote.cancelled"),
    })?;
    log::info!("Voice note: transcribed in {} ms", started.elapsed().as_millis());
    Ok(join_lines(out.lines.iter().map(|l| l.text.as_str())))
}

/// The lines of a take as one text: single spaces, no space before punctuation a line starts with.
fn join_lines<'a>(lines: impl Iterator<Item = &'a str>) -> String {
    let mut out = String::new();
    for line in lines {
        let line = line.split_whitespace().collect::<Vec<_>>().join(" ");
        if line.is_empty() {
            continue;
        }
        let glued = line.starts_with([',', '.', '!', '?', ';', ':', '。', '，', '、', '！', '？']);
        if !out.is_empty() && !glued {
            out.push(' ');
        }
        out.push_str(&line);
    }
    out
}

/// A note's title: its first words, cut at a word under 60 characters.
fn note_title(text: &str) -> String {
    const MAX: usize = 60;
    let mut title = String::new();
    for word in text.split_whitespace() {
        let next = title.chars().count() + usize::from(!title.is_empty()) + word.chars().count();
        if next > MAX {
            if title.is_empty() {
                title = word.chars().take(MAX).collect();
            }
            let title = title.trim_end_matches([',', '.', ';', ':', '!', '?']);
            return format!("{title}…");
        }
        if !title.is_empty() {
            title.push(' ');
        }
        title.push_str(word);
    }
    title
}

fn mic_error(reason: &str) -> UserError {
    if reason.contains("No default input device available") {
        UserError::new("voiceNote.noMicrophone")
    } else if reason.starts_with("Input device '") && reason.ends_with("' not found") {
        UserError::new("voiceNote.micNotFound")
    } else {
        UserError::because("voiceNote.micFailed", reason)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn workspace(id: &str, archived: bool) -> crate::workspace::types::Workspace {
        crate::workspace::types::Workspace {
            id: id.into(),
            name: format!("{id} name"),
            icon: None,
            color: None,
            description: String::new(),
            instructions: String::new(),
            include_general: true,
            keep_separate: false,
            default_scenario: None,
            suggest_memory: false,
            brief_default: false,
            is_default: false,
            pinned: false,
            archived,
            sort: 0,
            created_at: 0,
            updated_at: 0,
        }
    }

    #[test]
    fn a_note_moves_only_to_a_live_workspace() {
        assert_eq!(pickable(Some(workspace("acme", false))), Some(NoteWorkspace { id: "acme".into(), name: "acme name".into() }));
        // Archived or gone since the list was read: the note stays where it was, never the default.
        assert_eq!(pickable(Some(workspace("old", true))), None);
        assert_eq!(pickable(None), None);
    }

    fn note() -> Note {
        Note {
            samples: vec![7; 16_000],
            workspace: NoteWorkspace { id: "w1".into(), name: "Acme".into() },
            target: serde_json::from_str(r#"{"workspace_id":"w1"}"#).unwrap(),
        }
    }

    /// A controller whose note is being saved, as after Stop.
    fn saving() -> Controller {
        Controller { saving: true, generation: 3, ..Default::default() }
    }

    #[test]
    fn a_failed_save_keeps_the_audio_until_it_is_retried_and_saved() {
        let mut c = saving();
        assert_eq!(c.press(), Press::Wait);
        let status = c.settle(3, note(), Err(UserError::new("voiceNote.noLocalModel")), false);
        assert!(matches!(status, Some(Status::Error { retry: true, .. })));
        // The key retries it: no new note starts over it.
        assert_eq!(c.press(), Press::Retry);
        assert!(!c.only_a_notice(), "Close must not drop it");

        let (kept, generation) = c.begin_retry().expect("the kept note");
        assert_eq!(kept.samples.len(), 16_000);
        assert_eq!(c.press(), Press::Wait);
        assert!(c.begin_retry().is_none(), "one retry at a time");

        // It fails again: still kept.
        let status = c.settle(generation, kept, Err(UserError::new("voiceNote.duringMeeting")), true);
        assert!(matches!(status, Some(Status::Error { retry: true, ref error }) if error.code == "voiceNote.duringMeeting"));
        let (kept, generation) = c.begin_retry().unwrap();
        assert_eq!(kept.samples.len(), 16_000);
        assert!(matches!(c.settle(generation, kept, Ok(true), true), Some(Status::Saved { .. })));
        assert_eq!(c.press(), Press::Start);
    }

    #[test]
    fn a_retry_that_hears_nothing_keeps_the_note_a_first_take_does_not() {
        let mut c = saving();
        assert_eq!(c.settle(3, note(), Ok(false), false), Some(Status::Nothing));
        assert_eq!(c.press(), Press::Start);

        let mut c = saving();
        let status = c.settle(3, note(), Ok(false), true);
        assert!(matches!(status, Some(Status::Error { retry: true, ref error }) if error.code == "voiceNote.noWords"));
        assert_eq!(c.press(), Press::Retry);
    }

    #[test]
    fn discard_drops_the_kept_audio_and_a_late_result() {
        let mut c = saving();
        c.settle(3, note(), Err(UserError::new("voiceNote.noWorkspace")), false);
        c.discard();
        assert!(c.pending.is_none());
        assert_eq!(c.press(), Press::Start);
        assert!(c.begin_retry().is_none());

        // A save still running when Cancel is pressed neither saves a status nor keeps the take.
        let mut c = saving();
        c.discard();
        assert_eq!(c.settle(3, note(), Err(UserError::new("voiceNote.cancelled")), false), None);
        assert!(c.pending.is_none());
    }

    #[test]
    fn a_notice_waits_while_the_pointer_is_on_it_but_not_for_good() {
        let ticks = |mut left: Duration, held: bool| {
            let mut held_for = Duration::ZERO;
            let mut n = 1;
            while !tick(&mut left, &mut held_for, held) {
                n += 1;
            }
            TICK * n
        };
        assert_eq!(ticks(ERROR_FOR, false), ERROR_FOR);
        assert_eq!(ticks(ERROR_FOR, true), ERROR_FOR + HOLD_CAP);
    }

    #[test]
    fn lines_join_with_single_spaces() {
        assert_eq!(join_lines(["  Hello   there", "", "how are you?"].into_iter()), "Hello there how are you?");
        assert_eq!(join_lines(["Wait", ", what?"].into_iter()), "Wait, what?");
        assert_eq!(join_lines(std::iter::empty()), "");
    }

    #[test]
    fn a_title_is_the_first_words_of_the_note() {
        assert_eq!(note_title("Call Acme about the auth migration."), "Call Acme about the auth migration.");
        let long = "We decided to move the auth migration to next sprint, because the identity provider contract is not signed yet";
        let title = note_title(long);
        assert_eq!(title, "We decided to move the auth migration to next sprint…");
        assert!(title.chars().count() <= 61);
        assert_eq!(note_title(&"x".repeat(80)).chars().count(), 61);
    }

    #[test]
    fn the_status_names_its_phase_for_the_webview() {
        let workspace = NoteWorkspace { id: "w1".into(), name: "Acme".into() };
        let v = serde_json::to_value(Status::Saved { workspace }).unwrap();
        assert_eq!(v, serde_json::json!({ "phase": "saved", "workspace": { "id": "w1", "name": "Acme" } }));
        assert_eq!(serde_json::to_value(Status::Idle).unwrap(), serde_json::json!({ "phase": "idle" }));
        let workspace = NoteWorkspace { id: "w1".into(), name: "Acme".into() };
        let v = serde_json::to_value(Status::Listening { workspace, started_at: 5 }).unwrap();
        assert_eq!(v["started_at"], 5);
        let v = serde_json::to_value(Status::Error { error: UserError::new("voiceNote.noWords"), retry: true }).unwrap();
        assert_eq!((v["phase"].as_str(), v["retry"].as_bool()), (Some("error"), Some(true)));
    }

    #[test]
    fn a_target_from_the_webview_gets_defaults() {
        let t: NoteTarget = serde_json::from_str(r#"{"workspace_id":"w1"}"#).unwrap();
        assert_eq!(t.language, "auto");
        assert!(t.microphone.is_empty() && t.engine.is_none());
    }

    #[test]
    fn known_microphone_failures_use_their_own_codes() {
        assert_eq!(mic_error("No default input device available").code, "voiceNote.noMicrophone");
        assert_eq!(mic_error("Input device 'USB Mic' not found").code, "voiceNote.micNotFound");
        assert_eq!(mic_error("device busy").code, "voiceNote.micFailed");
    }
}
