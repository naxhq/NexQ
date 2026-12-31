//! Voice note: speak a note straight into a workspace.
//!
//! A system-wide key (Settings > Hotkeys, off until the person turns it on) starts listening and
//! shows a small card at the top of the screen; the key again (or the card's Save) stops. The take
//! is transcribed and saved as a note of the workspace the person is in, where Ask and the next
//! meeting find it.
//!
//! By default the note is transcribed by the engine that transcribes the person in meetings (their
//! "You" side), else by the best model on this PC; Settings > STT Providers can pick the best model
//! on this PC (the audio then never leaves it) or another engine. A service the person didn't choose
//! is never used, and the card names the service while the audio is bound for one. The engine is
//! settled before the microphone opens, so a note is never recorded that can't be transcribed.
//! Notes are off during a live meeting: the meeting's own transcription has the PC's models then.
//!
//! The webview that holds the key says which workspace, microphone and language a note gets
//! ([`NoteTarget`]); nothing is kept here between notes. An engine on this PC hears the take while
//! it is recorded ([`live`]), so Save only has the last words left; a service gets the take once,
//! after Save. The audio is held in memory and dropped
//! once the note is saved. A note that is saved writes no recording; one kind of engine on this PC
//! (the offline program of sherpa-onnx) is handed each stretch of speech as a short-lived temporary
//! file, deleted right after (`import::local`).
//!
//! A take that couldn't be transcribed or saved is never dropped: it is kept, and the card stays up
//! until the person retries it or discards it. So that it survives NexQ closing, it is also written
//! to disk ([`kept`]), as is a note that quitting interrupts, and deleted once saved or discarded.

pub mod capture;
mod kept;
mod live;
pub mod window;

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, TryLockError};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};

use crate::import::transcribe::FileProvider;
use crate::import::ProviderChoice;
use crate::jobs::engine::JobError;
use crate::state::AppState;
use crate::user_error::UserError;
use capture::Take;
use live::{Ended, LiveSession, LiveSpec, Ready};

/// [`Status`], to every window.
pub const STATUS_EVENT: &str = "voice_note_status";
/// The loudness while listening (0..1, about 30 a second), to the note window.
pub const LEVEL_EVENT: &str = "voice_note_level";

/// How long "Saved" or "Didn't catch that" stays on screen.
const NOTICE_FOR: Duration = Duration::from_millis(2200);
/// The choice "Best model on this PC", as the settings save it (no engine saved means "Same as
/// your meetings").
pub const BEST_LOCAL: &str = "best_local";

/// An error stays longer: it may ask the person to do something. One that kept a note stays
/// until the person acts.
const ERROR_FOR: Duration = Duration::from_millis(8000);
/// The pointer on a notice holds it for this long at most.
const HOLD_CAP: Duration = Duration::from_secs(60);
/// A first take with more audio than this (5 s at 16 kHz) is kept when no words came of it: that
/// much talking is not a slip of the key.
const KEEP_EMPTY_OVER: usize = 5 * 16_000;
/// How often a notice's time on screen is counted.
const TICK: Duration = Duration::from_millis(250);
/// How long quit waits for the key press in hand. Not longer: that one may be waiting for the main
/// thread, which quit is on.
const QUIT_PRESS_WAIT: Duration = Duration::from_millis(300);
/// How long quit waits for a note that is being finished or written to the database.
const QUIT_SAVE_WAIT: Duration = Duration::from_secs(2);

/// Where a note goes and how it is heard, as the webview that holds the key knows it.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NoteTarget {
    /// The workspace the person is in; an unknown or archived one means the default workspace.
    pub workspace_id: String,
    /// The input device of the person's own side in a meeting; empty: the system's default.
    #[serde(default)]
    pub microphone: String,
    /// The transcription language ("en-US", "auto", ...).
    #[serde(default = "auto")]
    pub language: String,
    /// The engine the person chose for voice notes ([`BEST_LOCAL`] or one of the file engines);
    /// `None`: the same as their meetings.
    #[serde(default)]
    pub engine: Option<ProviderChoice>,
    /// The speech engine of their own side in a meeting, with its model if it has one.
    #[serde(default)]
    pub meeting_engine: Option<ProviderChoice>,
}

fn auto() -> String {
    "auto".to_string()
}

/// How a kept take is heard on a retry: the person's settings as they are now.
#[derive(Debug, Clone, Deserialize)]
pub struct RetryWith {
    #[serde(default)]
    pub engine: Option<ProviderChoice>,
    #[serde(default)]
    pub meeting_engine: Option<ProviderChoice>,
    #[serde(default = "auto")]
    pub language: String,
}

/// The workspace a note goes to.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct NoteWorkspace {
    pub id: String,
    pub name: String,
}

/// The engine of a note as the card and Settings name it.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct NoteEngine {
    /// The service, or the model on this PC.
    pub name: String,
    /// The audio is sent away to be transcribed.
    pub uploads: bool,
}

/// What the note window shows.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(tag = "phase", rename_all = "lowercase")]
pub enum Status {
    Idle,
    /// `started_at`: when the microphone opened (ms since the epoch), for the time on the card.
    Listening { workspace: NoteWorkspace, started_at: i64, engine: NoteEngine },
    /// Transcribing and saving.
    Saving { workspace: NoteWorkspace, engine: NoteEngine },
    Saved { workspace: NoteWorkspace },
    /// The take was empty or silent: nothing was saved.
    Nothing,
    /// `retry`: the take's audio is kept, and the card stays until it is retried or discarded.
    /// `meeting`: a meeting is running, so a kept note can only be hidden until it ends.
    Error { error: UserError, retry: bool, meeting: bool },
}

struct Recording {
    take: Take,
    workspace: NoteWorkspace,
    /// How the take is heard: settled before the microphone opened.
    engine: Engine,
    /// What the key's webview said, kept so a change of workspace can settle the engine again.
    target: NoteTarget,
    started_at: i64,
    /// An engine on this PC hearing the take while it is recorded.
    live: Option<(LiveSpec, LiveSession)>,
}

/// A finished take on its way to being saved, or kept after that failed.
#[derive(Clone)]
struct Note {
    /// Shared: a quit can keep a note its save thread is transcribing.
    samples: Arc<Vec<i16>>,
    workspace: NoteWorkspace,
    target: NoteTarget,
}

/// The engine of a note, with what it is told.
struct Engine {
    provider: FileProvider,
    heard_by: NoteEngine,
    language: String,
    vocabulary: Vec<String>,
}

#[derive(Default)]
struct Controller {
    recording: Option<Recording>,
    /// A take is being transcribed and saved.
    saving: bool,
    /// The note being saved, once its take is finished; gone once it is in the database.
    in_flight: Option<Note>,
    /// A take that couldn't be saved, waiting to be retried or discarded.
    pending: Option<Note>,
    /// Why the kept take wasn't saved, to say it again when its card comes back.
    kept_error: Option<UserError>,
    /// The note is being written: too late to cancel.
    committing: bool,
    /// Bumped by every start and cancel: a result or a timer of an older take is dropped.
    generation: u64,
    status: Option<Status>,
    /// The pointer is on the card: a notice doesn't close under it.
    held: bool,
}

/// What a quit does next about the note there is.
enum AtQuit {
    /// Finish the take being recorded (of this generation) and keep it.
    Finish(Box<Recording>, u64),
    /// A note is being finished or written: look again.
    Wait,
    /// What is left to keep, if anything, is in `pending`.
    Ready,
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
        self.in_flight = Some(note.clone());
        Some((note, self.generation))
    }

    /// The take of the note being saved is finished: a quit can keep it from here.
    fn heard(&mut self, generation: u64, note: &Note) {
        if self.generation == generation {
            self.in_flight = Some(note.clone());
        }
    }

    /// The note is in the database: there is nothing left to keep.
    fn written(&mut self, generation: u64) {
        if self.generation == generation {
            self.in_flight = None;
        }
    }

    /// Keeps a note that quitting interrupted. Its save, if one runs, comes too late from here:
    /// it writes nothing, so no note is saved twice.
    fn keep_unheard(&mut self, note: Note) {
        let error = UserError::new("voiceNote.stopped");
        self.saving = false;
        self.pending = Some(note);
        self.kept_error = Some(error.clone());
        self.generation += 1;
        self.status = Some(Status::Error { error, retry: true, meeting: false });
    }

    /// One step of a quit. Asking again changes nothing once it is `Ready`.
    fn quit_step(&mut self) -> AtQuit {
        if let Some(recording) = self.recording.take() {
            self.saving = true;
            return AtQuit::Finish(Box::new(recording), self.generation);
        }
        if self.committing {
            return if self.in_flight.is_some() { AtQuit::Wait } else { AtQuit::Ready };
        }
        if let Some(note) = self.in_flight.take() {
            self.keep_unheard(note);
        }
        if self.saving {
            AtQuit::Wait
        } else {
            AtQuit::Ready
        }
    }

    /// The take a quit finished: kept if it holds speech.
    fn quit_finished(&mut self, generation: u64, note: Note, speech: bool) {
        if self.generation != generation {
            return;
        }
        if speech {
            self.keep_unheard(note);
        } else {
            self.saving = false;
            self.generation += 1;
        }
    }

    /// What the disk should hold now.
    fn for_disk(&self) -> kept::Want {
        if let Some(note) = &self.pending {
            let error = self.kept_error.clone().unwrap_or_else(|| UserError::new("voiceNote.stopped"));
            kept::Want::Keep(Box::new(note.clone()), error)
        } else if self.in_flight.is_some() {
            kept::Want::Leave
        } else {
            kept::Want::Gone
        }
    }

    /// Takes back the note of the last run, unless there is one already.
    fn restore(&mut self, note: Note, error: UserError) -> bool {
        if self.press() != Press::Start {
            return false;
        }
        self.generation += 1;
        self.pending = Some(note);
        self.kept_error = Some(error);
        true
    }

    /// The point of no return: the note is written from here, unless it was cancelled meanwhile.
    fn commit(&mut self, generation: u64) -> bool {
        if self.generation != generation {
            return false;
        }
        self.committing = true;
        true
    }

    /// The end of a save: what the card says, keeping the note when it failed. `None` when the
    /// note was cancelled meanwhile. No words keeps the note too, after a retry (the take held
    /// speech, or it would not have been kept) or when the take is long.
    fn settle(&mut self, generation: u64, note: Note, saved: Result<bool, UserError>, retried: bool) -> Option<Status> {
        if self.generation != generation {
            return None;
        }
        self.saving = false;
        self.committing = false;
        self.in_flight = None;
        let error = match saved {
            Ok(true) => return Some(Status::Saved { workspace: note.workspace }),
            Ok(false) if !retried && note.samples.len() <= KEEP_EMPTY_OVER => return Some(Status::Nothing),
            Ok(false) => UserError::new("voiceNote.noWords"),
            Err(error) => error,
        };
        log::warn!("Voice note: not saved, the audio is kept: {}", error.message);
        self.pending = Some(note);
        self.kept_error = Some(error.clone());
        Some(Status::Error { error, retry: true, meeting: false })
    }

    /// A retry that didn't get to run: the note is kept as it was.
    fn put_back(&mut self, generation: u64, note: Note) -> bool {
        if self.generation != generation {
            return false;
        }
        self.saving = false;
        self.in_flight = None;
        self.pending = Some(note);
        true
    }

    /// The card of the kept note, when there is one and nothing else is going on.
    fn kept(&self) -> Option<Status> {
        if self.press() != Press::Retry {
            return None;
        }
        let error = self.kept_error.clone()?;
        Some(Status::Error { error, retry: true, meeting: false })
    }

    /// Drops every take there is. `false` when the note is already being written.
    fn discard(&mut self) -> bool {
        if self.committing {
            return false;
        }
        self.recording = None; // dropping the take stops its stream
        self.pending = None;
        self.kept_error = None;
        self.saving = false;
        self.in_flight = None;
        self.generation += 1;
        true
    }

    /// Only a notice is up: nothing recorded, being saved or kept.
    fn only_a_notice(&self) -> bool {
        self.press() == Press::Start
    }
}

static CONTROLLER: Mutex<Option<Controller>> = Mutex::new(None);
/// One press at a time: a start opens the microphone, which can take a moment.
static PRESSES: Mutex<()> = Mutex::new(());
/// The kept note's files hold the current note. Also the lock their writes and removals take
/// turns on; taken before [`CONTROLLER`], never while holding it.
static ON_DISK: Mutex<bool> = Mutex::new(false);
/// A key press is being handled. One that arrives meanwhile (a second press while the microphone
/// is opening) asked for the same note: it must not wait its turn and then stop it.
static PRESSING: AtomicBool = AtomicBool::new(false);

/// Holds a flag up while one caller is inside, however its work ends.
struct Gate<'a>(&'a AtomicBool);

impl<'a> Gate<'a> {
    /// `None` while someone else is inside.
    fn enter(flag: &'a AtomicBool) -> Option<Self> {
        (!flag.swap(true, Ordering::SeqCst)).then(|| Self(flag))
    }
}

impl Drop for Gate<'_> {
    fn drop(&mut self) {
        self.0.store(false, Ordering::SeqCst);
    }
}

fn with<T>(f: impl FnOnce(&mut Controller) -> T) -> T {
    let mut guard = CONTROLLER.lock().unwrap_or_else(|e| e.into_inner());
    f(guard.get_or_insert_with(Controller::default))
}

/// Brings the kept note's files in line with the controller: written while a note is kept,
/// removed once it is saved or discarded. A note that saves at once never touches the disk.
fn sync_disk() {
    let mut on_disk = ON_DISK.lock().unwrap_or_else(|e| e.into_inner());
    let want = with(|c| c.for_disk());
    kept::sync(&kept::dir(), want, &mut on_disk);
}

/// Takes back the note that was kept when NexQ last closed; `true`: there is one, and
/// [`show_kept`] shows its card. Called at startup, before any command runs.
pub fn restore_kept() -> bool {
    let mut on_disk = ON_DISK.lock().unwrap_or_else(|e| e.into_inner());
    let Some((note, error)) = kept::read(&kept::dir()) else {
        return false;
    };
    log::info!("Voice note: {} s of audio kept from before", note.samples.len() / 16_000);
    *on_disk = with(|c| c.restore(note, error));
    *on_disk
}

/// NexQ is quitting: keeps a note that is still being recorded or transcribed, for the next start.
/// One being written to the database is waited for instead. Safe to call again. On the main
/// thread, so nothing here waits long or makes a window.
pub fn keep_for_quit() {
    let press = press_within(QUIT_PRESS_WAIT);
    let mut waiting = quit_once();
    // A save that is finishing needs the press lock.
    drop(press);
    let deadline = Instant::now() + QUIT_SAVE_WAIT;
    while waiting && Instant::now() < deadline {
        std::thread::sleep(Duration::from_millis(20));
        waiting = quit_once();
    }
    sync_disk();
}

/// One [`Controller::quit_step`], carried out; `true`: look again.
fn quit_once() -> bool {
    match with(|c| c.quit_step()) {
        AtQuit::Finish(recording, generation) => {
            let Recording { take, workspace, target, .. } = *recording;
            let recorded = take.finish();
            let note = Note { samples: Arc::new(recorded.samples), workspace, target };
            with(|c| c.quit_finished(generation, note, recorded.speech));
            false
        }
        AtQuit::Wait => true,
        AtQuit::Ready => false,
    }
}

/// The press lock if it comes free within `limit`.
fn press_within(limit: Duration) -> Option<std::sync::MutexGuard<'static, ()>> {
    let deadline = Instant::now() + limit;
    loop {
        match PRESSES.try_lock() {
            Ok(guard) => return Some(guard),
            Err(TryLockError::Poisoned(e)) => return Some(e.into_inner()),
            Err(TryLockError::WouldBlock) if Instant::now() >= deadline => return None,
            Err(TryLockError::WouldBlock) => std::thread::sleep(Duration::from_millis(10)),
        }
    }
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
    let Some(_gate) = Gate::enter(&PRESSING) else {
        return;
    };
    let _press = PRESSES.lock().unwrap_or_else(|e| e.into_inner());
    match with(|c| c.press()) {
        Press::Stop => stop(app),
        Press::Wait => {}
        Press::Retry => {
            let settings = RetryWith { engine: target.engine, meeting_engine: target.meeting_engine, language: target.language };
            retry_locked(app, Some(settings));
        }
        Press::Start => start(app, target),
    }
}

/// Stops and saves the note being recorded, if there is one (the card's Save). Blocking.
pub fn save_now(app: &AppHandle) {
    let _press = PRESSES.lock().unwrap_or_else(|e| e.into_inner());
    stop(app);
}

/// The card's Retry: transcribes and saves the kept note again. Blocking.
pub fn retry(app: &AppHandle, settings: Option<RetryWith>) {
    let _press = PRESSES.lock().unwrap_or_else(|e| e.into_inner());
    retry_locked(app, settings);
}

/// Drops the note being recorded, transcribed or kept: nothing is saved. Too late once the note
/// is being written: the card then says it was saved. Blocking.
pub fn cancel(app: &AppHandle) {
    let _press = PRESSES.lock().unwrap_or_else(|e| e.into_inner());
    if !with(|c| c.discard()) {
        return;
    }
    sync_disk();
    set_status(app, Status::Idle);
    window::close(app);
}

/// The card's Hide: puts a kept note's card away. The audio stays; the card comes back when the
/// meeting ends, and the key retries it.
pub fn hide(app: &AppHandle) {
    let _press = PRESSES.lock().unwrap_or_else(|e| e.into_inner());
    if with(|c| c.press() == Press::Retry) {
        set_status(app, Status::Idle);
        window::close(app);
    }
}

/// A meeting started: a note still being recorded is saved, and a kept note's card offers Hide
/// instead of Retry. Blocking.
pub fn meeting_started(app: &AppHandle) {
    let _press = PRESSES.lock().unwrap_or_else(|e| e.into_inner());
    stop(app);
    // Said again only while the card is up: a hidden one stays hidden.
    if let Status::Error { error, retry: true, .. } = status() {
        show_notice(app, Status::Error { error, retry: true, meeting: true }, with(|c| c.generation));
    }
}

/// Brings the card of a kept note back (a meeting ended, or NexQ won't update over it). Blocking.
pub fn show_kept(app: &AppHandle) {
    let _press = PRESSES.lock().unwrap_or_else(|e| e.into_inner());
    if let Some((status, generation)) = with(|c| c.kept().map(|s| (s, c.generation))) {
        show_notice(app, status, generation);
    }
}

/// A note is being recorded or saved, or is kept after a failure: NexQ doesn't restart for an
/// update over it.
pub fn holds_a_note() -> bool {
    with(|c| c.press() != Press::Start)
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
    // Held throughout: a key pressed right after the pick waits for it, so the note goes there.
    let _press = PRESSES.lock().unwrap_or_else(|e| e.into_inner());
    let Some((target, generation)) = with(|c| c.recording.as_ref().map(|r| (r.target.clone(), c.generation))) else {
        return;
    };
    let state = app.state::<AppState>();
    // The engine again: it is told the workspace's names and terms.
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
    // The same take still listening.
    let changed = with(|c| match c.recording.as_mut() {
        Some(r) if c.generation == generation => {
            r.workspace = workspace.clone();
            r.engine = engine;
            tune(&mut r.live, &r.engine, &r.take);
            Some((r.started_at, r.engine.heard_by.clone()))
        }
        _ => None,
    });
    if let Some((started_at, engine)) = changed {
        set_status(app, Status::Listening { workspace, started_at, engine });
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
    let ready = if state.meeting_active.load(Ordering::SeqCst) {
        Err(UserError::new("voiceNote.duringMeeting"))
    } else {
        workspace_for(&state, &target.workspace_id).and_then(|w| engine(&state, &target, &w.id).map(|e| (w, e)))
    };
    let (workspace, engine) = match ready {
        Ok(ready) => ready,
        Err(error) => {
            log::warn!("Voice note: not started: {}", error.message);
            return show_notice(app, Status::Error { error, retry: false, meeting: false }, generation);
        }
    };
    // The microphone first: the first words count, and the window can take a moment to appear.
    let level_app = app.clone();
    let take = Take::start(&target.microphone, move |level| {
        let _ = level_app.emit_to(window::WINDOW, LEVEL_EVENT, level);
    });
    match take {
        Ok(take) => {
            // The model loads while the person is talking.
            let mut live = None;
            tune(&mut live, &engine, &take);
            // Nothing is recorded without a card that says so.
            if let Err(e) = window::show(app) {
                log::warn!("Voice note: the card couldn't be shown, nothing is recorded: {e}");
                drop(take);
                let error = UserError::new("voiceNote.noCard");
                return show_notice(app, Status::Error { error, retry: false, meeting: false }, generation);
            }
            let started_at = chrono::Utc::now().timestamp_millis();
            let heard_by = engine.heard_by.clone();
            with(|c| c.recording = Some(Recording { take, workspace: workspace.clone(), engine, target, started_at, live }));
            set_status(app, Status::Listening { workspace, started_at, engine: heard_by });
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
            show_notice(app, Status::Error { error: mic_error(&e), retry: false, meeting: false }, generation);
        }
    }
}

/// The live session of a take heard with `engine`: started, kept or replaced ([`live::retune`]).
fn tune(live: &mut Option<(LiveSpec, LiveSession)>, engine: &Engine, take: &Take) {
    let spec = LiveSpec::of(&engine.provider, &engine.language, &engine.vocabulary);
    live::retune(live, spec, live::open, |tap| take.tap(tap));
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
    let pressed = Instant::now();
    set_status(app, Status::Saving { workspace: recording.workspace.clone(), engine: recording.engine.heard_by.clone() });
    let app = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let Recording { take, workspace, engine, target, live, .. } = recording;
        let recorded = take.finish();
        let note = Note { samples: Arc::new(recorded.samples), workspace, target };
        if recorded.speech {
            with(|c| c.heard(generation, &note));
        }
        complete(&app, note, engine, live, recorded.speech, pressed, generation, false);
    });
}

/// Saves the kept note again, into its workspace (the default one if that is gone), with the
/// engine settled anew. Off during a meeting, like a new note: the audio stays kept. Under the
/// press lock.
fn retry_locked(app: &AppHandle, settings: Option<RetryWith>) {
    let Some((mut note, generation)) = with(|c| c.begin_retry()) else {
        return;
    };
    if let Some(settings) = settings {
        note.target.engine = settings.engine;
        note.target.meeting_engine = settings.meeting_engine;
        note.target.language = settings.language;
    }
    let state = app.state::<AppState>();
    if state.meeting_active.load(Ordering::SeqCst) {
        if with(|c| c.put_back(generation, note)) {
            sync_disk();
            let error = UserError::new("voiceNote.duringMeeting");
            show_notice(app, Status::Error { error, retry: true, meeting: true }, generation);
        }
        return;
    }
    let ready = workspace_for(&state, &note.workspace.id).and_then(|w| engine(&state, &note.target, &w.id).map(|e| (w, e)));
    match ready {
        Ok((workspace, engine)) => {
            note.workspace = workspace.clone();
            set_status(app, Status::Saving { workspace, engine: engine.heard_by.clone() });
            let app = app.clone();
            let pressed = Instant::now();
            tauri::async_runtime::spawn_blocking(move || complete(&app, note, engine, None, true, pressed, generation, true));
        }
        Err(error) => {
            if let Some(status) = with(|c| c.settle(generation, note, Err(error), true)) {
                sync_disk();
                show_notice(app, status, generation);
            }
        }
    }
}

/// Saves `note` and says how it went. Blocking.
#[allow(clippy::too_many_arguments)]
fn complete(app: &AppHandle, mut note: Note, engine: Engine, live: Option<(LiveSpec, LiveSession)>, speech: bool, pressed: Instant, generation: u64, retried: bool) {
    // A panic in a speech engine must not lose the note or leave the card saving for good.
    let saved = if speech {
        std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| save(app, &note, &engine, live, pressed, generation)))
            .unwrap_or_else(|_| Err(UserError::new("voiceNote.stopped")))
    } else {
        note.samples = Arc::default(); // silence: there is nothing to keep
        Ok(false)
    };
    // Under the press lock: a note started from here on is newer and keeps its status.
    let _press = PRESSES.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(status) = with(|c| c.settle(generation, note, saved, retried)) {
        // Before the card, which waits for the main thread.
        sync_disk();
        show_notice(app, status, generation);
    }
}

/// Shows `status`. A notice closes the window after a while, unless another note started
/// meanwhile; one that keeps a note stays. Under the press lock.
fn show_notice(app: &AppHandle, mut status: Status, generation: u64) {
    if let Status::Error { retry: true, meeting, .. } = &mut status {
        *meeting = app.state::<AppState>().meeting_active.load(Ordering::SeqCst);
    }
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

/// Transcribes the note and saves it; `false` when no words came of it. Blocking.
fn save(app: &AppHandle, note: &Note, engine: &Engine, live: Option<(LiveSpec, LiveSession)>, pressed: Instant, generation: u64) -> Result<bool, UserError> {
    let state = app.state::<AppState>();
    let current = || with(|c| c.generation == generation);
    let secs = note.samples.len() / 16_000;
    let heard = text_of(live, note.samples.len(), &current, live::STALL, |upload| transcribe(engine, &note.samples, upload, &current))?;
    // The live text of a model that can't be given the vocabulary; correcting it twice changes nothing.
    let text = match engine.provider {
        FileProvider::Onnx { .. } | FileProvider::SherpaOffline { .. } => crate::stt::spelling::Speller::new(&engine.vocabulary).fix(&heard.text),
        _ => heard.text,
    };
    log::info!(
        "Voice note: {secs} s of audio, {} ms from Save to text ({}, {:.1} s behind at Save)",
        pressed.elapsed().as_millis(),
        if heard.live { "live" } else { "whole take" },
        heard.behind as f64 / 16_000.0
    );
    if text.is_empty() {
        return Ok(false);
    }
    if !with(|c| c.commit(generation)) {
        return Err(UserError::new("voiceNote.cancelled"));
    }
    crate::commands::workspace_commands::save_note(&state, app, &note.workspace.id, &note_title(&text), &text)?;
    with(|c| c.written(generation));
    sync_disk(); // a retried note's files go at once
    log::info!("Voice note: {secs} s of audio saved as a note");
    Ok(true)
}

/// The text of a take, and how it was come by.
struct Heard {
    text: String,
    /// From the live session.
    live: bool,
    /// Samples the live session had not taken when the take ended.
    behind: usize,
}

/// The text of a take of `total` samples: the live session's, or `whole` (the take transcribed in
/// one run, with the upload already encoded if there is one) when there is no session, it fails or
/// gets stuck, it hears nothing in a take that holds speech, or the whole take would be done sooner.
fn text_of(
    live: Option<(LiveSpec, LiveSession)>,
    total: usize,
    current: &dyn Fn() -> bool,
    stall: Duration,
    whole: impl FnOnce(Option<Vec<u8>>) -> Result<String, UserError>,
) -> Result<Heard, UserError> {
    let mut behind = total;
    let mut upload = None;
    if let Some((spec, session)) = live {
        behind = session.behind(total);
        if spec.whole_take_is_faster(behind, total) {
            log::info!("Voice note: the live session is too far behind, the whole take is faster");
        } else {
            match session.finish(total, current, stall) {
                Ended::Ready(Ready::Upload(opus)) => upload = Some(opus),
                Ended::Ready(Ready::Lines(lines)) => {
                    let text = join_lines(lines.iter().map(String::as_str));
                    if !text.is_empty() {
                        return Ok(Heard { text, live: true, behind });
                    }
                    log::info!("Voice note: the live session heard nothing, transcribing the whole take");
                }
                Ended::Failed(why) => log::warn!("Voice note: transcribing the whole take, the live session failed: {why}"),
                Ended::Cancelled => return Err(UserError::new("voiceNote.cancelled")),
            }
        }
    }
    whole(upload).map(|text| Heard { text, live: false, behind })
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

/// The engine for a note of `workspace_id`, as [`settle`] picks it.
fn engine(state: &AppState, target: &NoteTarget, workspace_id: &str) -> Result<Engine, UserError> {
    let inventory = crate::import::providers::inventory(state);
    // The workspace's names and terms, so they come out right.
    let vocabulary = state
        .database
        .as_ref()
        .and_then(|db| db.lock().ok().map(|g| crate::vocabulary::merged_for_home(g.connection(), Some(workspace_id))))
        .unwrap_or_default();
    let (provider, heard_by) = settle(&inventory, target.engine.as_ref(), target.meeting_engine.as_ref(), &target.language, &vocabulary)?;
    Ok(Engine { provider, heard_by, language: target.language.clone(), vocabulary })
}

/// What "Same as your meetings" uses right now, for Settings.
pub fn default_engine(state: &AppState, meeting: Option<&ProviderChoice>, language: &str) -> Result<NoteEngine, UserError> {
    let inventory = crate::import::providers::inventory(state);
    settle(&inventory, None, meeting, language, &[]).map(|(_, heard_by)| heard_by)
}

/// The engine of a note, ready to run: the one the person chose for voice notes, else the one of
/// their own side in meetings, else the best model on this PC. A service is used only when it is
/// one of those two choices: a stored key alone never sends the audio away.
fn settle(
    inventory: &crate::import::providers::Inventory,
    chosen: Option<&ProviderChoice>,
    meeting: Option<&ProviderChoice>,
    language: &str,
    vocabulary: &[String],
) -> Result<(FileProvider, NoteEngine), UserError> {
    use crate::import::providers;
    let options = providers::coded_options(inventory, language);
    let mut choice = match chosen.filter(|c| !c.id.is_empty()) {
        Some(chosen) if chosen.id == BEST_LOCAL => best_local(inventory, &options).ok_or_else(|| UserError::new("voiceNote.noModelOnPc"))?,
        Some(chosen) => {
            let found = options
                .iter()
                // A service is matched by id: its model is whatever is set for it now.
                .find(|o| o.option.id == chosen.id && (!o.option.local || chosen.model.is_none() || o.option.model == chosen.model))
                .ok_or_else(|| UserError::new("voiceNote.engineGone"))?;
            if !found.option.available {
                return Err(found.unavailable.clone().unwrap_or_else(|| UserError::new("voiceNote.engineGone")));
            }
            ProviderChoice { id: found.option.id.clone(), model: found.option.model.clone() }
        }
        None => meeting
            .and_then(|m| meeting_choice(inventory, &options, m))
            .or_else(|| best_local(inventory, &options))
            .ok_or_else(|| UserError::new("voiceNote.noLocalModel"))?,
    };
    // Flux only listens live; a recording goes to Deepgram's Nova-3 instead.
    if choice.id == providers::DEEPGRAM && choice.model.as_deref().is_some_and(crate::stt::deepgram_flux::is_flux_model) {
        choice.model = Some("nova-3".to_string());
    }
    let provider = providers::resolve(inventory, &choice, language, vocabulary)?;
    let name = match &provider {
        FileProvider::Deepgram(_) => "Deepgram".to_string(),
        FileProvider::Whisper(request) => request.service.clone(),
        _ => options
            .iter()
            .find(|o| o.option.id == choice.id && o.option.model == choice.model)
            .map(|o| o.option.label.clone())
            .unwrap_or_else(|| choice.id.clone()),
    };
    let uploads = provider.sends_audio_away();
    Ok((provider, NoteEngine { name, uploads }))
}

/// The meeting engine as a note can use it: `None` when it only works live (Web Speech, Azure...),
/// has no key, or has no model on this PC that takes the language. A model on this PC is the one
/// the meeting uses if it can, else the engine's best.
fn meeting_choice(
    inventory: &crate::import::providers::Inventory,
    options: &[crate::import::providers::CodedOption],
    meeting: &ProviderChoice,
) -> Option<ProviderChoice> {
    let usable: Vec<_> = options.iter().filter(|o| o.option.id == meeting.id && o.option.available).map(|o| o.option.clone()).collect();
    if let Some(exact) = usable.iter().find(|o| !o.local || o.model == meeting.model) {
        return Some(ProviderChoice { id: exact.id.clone(), model: exact.model.clone() });
    }
    best_of(inventory, usable)
}

/// The best model on this PC that can take the note's language (Add a recording's ranking).
fn best_local(inventory: &crate::import::providers::Inventory, options: &[crate::import::providers::CodedOption]) -> Option<ProviderChoice> {
    best_of(inventory, options.iter().filter(|o| o.option.local && o.option.available).map(|o| o.option.clone()).collect())
}

fn best_of(inventory: &crate::import::providers::Inventory, mut options: Vec<crate::import::providers::ImportProviderOption>) -> Option<ProviderChoice> {
    crate::import::providers::mark_default(&mut options, inventory, None);
    options.into_iter().find(|o| o.is_default).map(|o| ProviderChoice { id: o.id, model: o.model })
}

/// Speech-to-text of the whole take, as one text; `upload`: the take already encoded for
/// Deepgram. Blocking: it waits on the runtime for the engines.
fn transcribe(engine: &Engine, samples: &[i16], upload: Option<Vec<u8>>, current: &(dyn Fn() -> bool + Sync)) -> Result<String, UserError> {
    let check = || if current() { Ok(()) } else { Err(JobError::Cancelled) };
    let handle = tokio::runtime::Handle::current();
    let lines = match (&engine.provider, upload) {
        (FileProvider::Deepgram(request), Some(opus)) => {
            let client = crate::net::client();
            handle.block_on(crate::import::cloud::deepgram(&client, request, opus, &check, &|_| {}))
        }
        _ => crate::import::transcribe::transcribe(&handle, &engine.provider, samples, &engine.language, &engine.vocabulary, &check, &|_| {}).map(|out| out.lines),
    }
    .map_err(|e| match e {
        JobError::Failed(error) => error,
        _ => UserError::new("voiceNote.cancelled"),
    })?;
    Ok(join_lines(lines.iter().map(|l| l.text.as_str())))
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

    use crate::import::providers::{Inventory, LocalModel, DEEPGRAM, GROQ, PARAKEET, WHISPER_CPP};

    fn choice(id: &str, model: Option<&str>) -> ProviderChoice {
        ProviderChoice { id: id.into(), model: model.map(str::to_string) }
    }

    fn model(engine: &str, id: &str, accuracy: u8) -> LocalModel {
        LocalModel {
            engine: engine.into(),
            model_id: id.into(),
            display_name: format!("{id} label"),
            accuracy,
            speed: 3,
            size_bytes: 150_000_000,
            path: std::path::PathBuf::from(id),
        }
    }

    /// Keys for Deepgram and Groq, and these models downloaded.
    fn pc(keys: bool, local_models: Vec<LocalModel>) -> Inventory {
        Inventory {
            deepgram_key: keys.then(|| "dg".to_string()),
            groq_key: keys.then(|| "gq".to_string()),
            deepgram_model: "nova-3".into(),
            local_models,
            ..Default::default()
        }
    }

    fn heard(inventory: &Inventory, chosen: Option<ProviderChoice>, meeting: Option<ProviderChoice>, language: &str) -> Result<(String, bool), String> {
        settle(inventory, chosen.as_ref(), meeting.as_ref(), language, &[]).map(|(_, e)| (e.name, e.uploads)).map_err(|e| e.code)
    }

    #[test]
    fn by_default_a_note_is_heard_by_the_meeting_engine() {
        let both = pc(true, vec![model(WHISPER_CPP, "small", 3), model(PARAKEET, "parakeet", 5)]);
        assert_eq!(heard(&both, None, Some(choice(DEEPGRAM, None)), "en-US"), Ok(("Deepgram".into(), true)));
        assert_eq!(heard(&both, None, Some(choice(GROQ, None)), "en-US"), Ok(("Groq".into(), true)));
        // The meeting's own model, even when the PC has a better one.
        assert_eq!(heard(&both, None, Some(choice(WHISPER_CPP, Some("small"))), "en-US"), Ok(("small label".into(), false)));
        // Its model isn't downloaded: the engine's best one.
        assert_eq!(heard(&both, None, Some(choice(WHISPER_CPP, Some("medium"))), "en-US"), Ok(("small label".into(), false)));
    }

    #[test]
    fn a_meeting_engine_that_cannot_take_a_note_gives_way_to_this_pc_never_to_another_service() {
        let with_model = pc(true, vec![model(PARAKEET, "parakeet", 5)]);
        let keys_only = pc(true, vec![]);
        for live_only in ["web_speech", "windows_native", "azure_speech", "azure_mai_streaming", "cartesia", "gigaam"] {
            assert_eq!(heard(&with_model, None, Some(choice(live_only, None)), "en-US"), Ok(("parakeet label".into(), false)), "{live_only}");
            // A stored Deepgram key is not a choice: the note is refused, not sent.
            assert_eq!(heard(&keys_only, None, Some(choice(live_only, None)), "en-US"), Err("voiceNote.noLocalModel".into()), "{live_only}");
        }
        // No key for the meeting's service: this PC, not the other service that has one.
        let mut groq_only = pc(true, vec![]);
        groq_only.deepgram_key = None;
        assert_eq!(heard(&groq_only, None, Some(choice(DEEPGRAM, None)), "en-US"), Err("voiceNote.noLocalModel".into()));
        // A meeting model that can't take the note's language: another model on this PC.
        let english = pc(false, vec![model(WHISPER_CPP, "distil-large-v3", 5), model(WHISPER_CPP, "small", 3)]);
        assert_eq!(heard(&english, None, Some(choice(WHISPER_CPP, Some("distil-large-v3"))), "ja-JP"), Ok(("small label".into(), false)));
        assert_eq!(heard(&keys_only, None, None, "en-US"), Err("voiceNote.noLocalModel".into()));
    }

    #[test]
    fn a_choice_for_voice_notes_wins_over_the_meeting_engine() {
        let both = pc(true, vec![model(PARAKEET, "parakeet", 5)]);
        let meeting = || Some(choice(DEEPGRAM, None));
        assert_eq!(heard(&both, Some(choice(BEST_LOCAL, None)), meeting(), "en-US"), Ok(("parakeet label".into(), false)));
        assert_eq!(heard(&both, Some(choice(GROQ, Some("whisper-large-v3-turbo"))), meeting(), "en-US"), Ok(("Groq".into(), true)));
        assert_eq!(heard(&pc(true, vec![]), Some(choice(BEST_LOCAL, None)), meeting(), "en-US"), Err("voiceNote.noModelOnPc".into()));
        assert_eq!(heard(&both, Some(choice(PARAKEET, Some("gone"))), meeting(), "en-US"), Err("voiceNote.engineGone".into()));
    }

    #[test]
    fn a_chosen_service_survives_a_change_of_its_model() {
        let mut inventory = pc(true, vec![]);
        inventory.deepgram_model = "nova-2".into();
        inventory.groq_model = "whisper-large-v3".into();
        for (id, saved) in [(DEEPGRAM, "nova-3"), (GROQ, "whisper-large-v3-turbo")] {
            let (provider, _) = settle(&inventory, Some(&choice(id, Some(saved))), None, "en-US", &[]).unwrap_or_else(|e| panic!("{id}: {}", e.code));
            let model = match provider {
                FileProvider::Deepgram(request) => request.model,
                FileProvider::Whisper(request) => request.model,
                _ => panic!("{id}"),
            };
            assert_eq!(model, if id == DEEPGRAM { "nova-2" } else { "whisper-large-v3" });
        }
    }

    #[test]
    fn a_flux_meeting_model_is_heard_by_nova_3() {
        let mut inventory = pc(true, vec![]);
        inventory.deepgram_model = "flux-general-en".into();
        let (provider, _) = settle(&inventory, None, Some(&choice(DEEPGRAM, None)), "en-US", &[]).unwrap();
        let FileProvider::Deepgram(request) = provider else { panic!("Deepgram") };
        assert_eq!(request.model, "nova-3");
    }

    fn note() -> Note {
        Note {
            samples: Arc::new(vec![7; 16_000]),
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
        assert!(matches!(status, Some(Status::Error { retry: true, ref error, .. }) if error.code == "voiceNote.duringMeeting"));
        let (kept, generation) = c.begin_retry().unwrap();
        assert_eq!(kept.samples.len(), 16_000);
        assert!(matches!(c.settle(generation, kept, Ok(true), true), Some(Status::Saved { .. })));
        assert_eq!(c.press(), Press::Start);
    }

    #[test]
    fn no_words_keeps_a_long_take_and_a_retried_one_not_a_short_one() {
        let mut c = saving();
        assert_eq!(c.settle(3, note(), Ok(false), false), Some(Status::Nothing));
        assert_eq!(c.press(), Press::Start);

        let long = Note { samples: Arc::new(vec![7; KEEP_EMPTY_OVER + 1]), ..note() };
        let mut c = saving();
        let status = c.settle(3, long, Ok(false), false);
        assert!(matches!(status, Some(Status::Error { retry: true, ref error, .. }) if error.code == "voiceNote.noWords"));
        assert_eq!(c.press(), Press::Retry);

        let mut c = saving();
        let status = c.settle(3, note(), Ok(false), true);
        assert!(matches!(status, Some(Status::Error { retry: true, ref error, .. }) if error.code == "voiceNote.noWords"));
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
    fn a_retry_during_a_meeting_keeps_the_note_and_its_own_reason() {
        let mut c = saving();
        c.settle(3, note(), Err(UserError::new("voiceNote.noLocalModel")), false);
        let (kept, generation) = c.begin_retry().unwrap();
        assert!(c.kept().is_none(), "no card while it is being retried");
        assert!(c.put_back(generation, kept));
        assert!(matches!(c.kept(), Some(Status::Error { retry: true, ref error, .. }) if error.code == "voiceNote.noLocalModel"));
        c.discard();
        assert!(c.kept().is_none());
    }

    #[test]
    fn cancel_comes_too_late_once_the_note_is_being_written() {
        // Cancelled before the write: it is not written.
        let mut c = saving();
        assert!(c.discard());
        assert!(!c.commit(3));

        // Cancel during the write: the note is saved and the card says so.
        let mut c = saving();
        assert!(c.commit(3));
        assert!(!c.discard());
        assert!(matches!(c.settle(3, note(), Ok(true), false), Some(Status::Saved { .. })));
        assert!(c.discard());

        // The write failed: the note is kept, and can be discarded again.
        let mut c = saving();
        assert!(c.commit(3));
        c.settle(3, note(), Err(UserError::new("voiceNote.noWorkspace")), false);
        assert!(c.discard() && c.pending.is_none());
    }

    /// What the disk should hold: the reason of the note to write, else what to do.
    fn disk(c: &Controller) -> String {
        match c.for_disk() {
            kept::Want::Keep(_, error) => error.code,
            kept::Want::Gone => "gone".into(),
            kept::Want::Leave => "leave".into(),
        }
    }

    #[test]
    fn the_files_stay_through_a_retry_and_go_once_saved_or_discarded() {
        let mut c = saving();
        c.heard(3, &note());
        assert_eq!(disk(&c), "leave", "a note on its first save isn't written");
        c.settle(3, note(), Err(UserError::new("voiceNote.noWorkspace")), false);
        assert_eq!(disk(&c), "voiceNote.noWorkspace");

        // A retry that fails keeps them, with the new reason.
        let (kept, generation) = c.begin_retry().unwrap();
        assert_eq!(disk(&c), "leave");
        c.settle(generation, kept, Err(UserError::new("voiceNote.noLocalModel")), true);
        assert_eq!(disk(&c), "voiceNote.noLocalModel");

        // One that succeeds removes them as soon as the note is in the database.
        let (kept, generation) = c.begin_retry().unwrap();
        assert!(c.commit(generation));
        c.written(generation);
        assert_eq!(disk(&c), "gone");
        c.settle(generation, kept, Ok(true), true);
        assert_eq!(disk(&c), "gone");

        // Discard, of a kept note or during its retry.
        for retrying in [false, true] {
            let mut c = saving();
            c.settle(3, note(), Err(UserError::new("voiceNote.noWorkspace")), false);
            if retrying {
                c.begin_retry().unwrap();
            }
            assert!(c.discard());
            assert_eq!(disk(&c), "gone");
        }

        // A note saved at once never asks for a write.
        let mut c = saving();
        c.heard(3, &note());
        assert!(c.commit(3));
        c.written(3);
        assert_eq!(disk(&c), "gone");
        assert!(matches!(c.settle(3, note(), Ok(true), false), Some(Status::Saved { .. })));
    }

    #[test]
    fn a_quit_while_a_note_is_transcribed_keeps_it_and_stops_its_save() {
        let mut c = saving();
        c.heard(3, &note());
        assert!(matches!(c.quit_step(), AtQuit::Ready));
        assert_eq!(disk(&c), "voiceNote.stopped");
        assert!(matches!(c.status, Some(Status::Error { retry: true, .. })));
        // The save thread neither writes the note nor settles it: it can't be saved twice.
        assert!(!c.commit(3));
        assert_eq!(c.settle(3, note(), Err(UserError::new("voiceNote.cancelled")), false), None);
        // Asked again (a deferred quit): nothing changes.
        let generation = c.generation;
        assert!(matches!(c.quit_step(), AtQuit::Ready));
        assert_eq!((c.generation, disk(&c).as_str()), (generation, "voiceNote.stopped"));
    }

    #[test]
    fn a_quit_waits_for_a_take_being_finished() {
        let mut c = saving();
        assert!(matches!(c.quit_step(), AtQuit::Wait));
        assert_eq!(c.generation, 3, "the save thread can still hand its note over");
        c.heard(3, &note());
        assert!(matches!(c.quit_step(), AtQuit::Ready));
        assert_eq!(disk(&c), "voiceNote.stopped");
    }

    #[test]
    fn a_quit_waits_for_a_note_being_written_instead_of_keeping_it() {
        let mut c = saving();
        c.heard(3, &note());
        assert!(c.commit(3));
        assert!(matches!(c.quit_step(), AtQuit::Wait));
        // Still writing when the wait runs out: no copy that would be saved twice.
        assert_eq!(disk(&c), "leave");
        c.written(3);
        assert!(matches!(c.quit_step(), AtQuit::Ready));
        assert_eq!(disk(&c), "gone");

        // The write failed: it is kept like any other.
        let mut c = saving();
        c.heard(3, &note());
        assert!(c.commit(3));
        c.settle(3, note(), Err(UserError::new("voiceNote.noWorkspace")), false);
        assert!(matches!(c.quit_step(), AtQuit::Ready));
        assert_eq!(disk(&c), "voiceNote.noWorkspace");
    }

    #[test]
    fn a_quit_keeps_a_take_being_recorded_only_if_it_holds_speech() {
        // As `quit_step` leaves it while the take is being finished.
        let mut c = saving();
        c.quit_finished(3, note(), true);
        assert_eq!(disk(&c), "voiceNote.stopped");
        assert_eq!(c.press(), Press::Retry);

        let mut c = saving();
        c.quit_finished(3, note(), false);
        assert_eq!(disk(&c), "gone");
        assert_eq!(c.press(), Press::Start);

        // Discarded while the take was finished.
        let mut c = saving();
        c.discard();
        c.quit_finished(3, note(), true);
        assert_eq!(c.press(), Press::Start);
    }

    #[test]
    fn a_quit_leaves_a_kept_note_and_an_idle_app_alone() {
        let mut c = Controller::default();
        assert!(matches!(c.quit_step(), AtQuit::Ready));
        assert_eq!(disk(&c), "gone");

        let mut c = saving();
        c.settle(3, note(), Err(UserError::new("voiceNote.noLocalModel")), false);
        assert!(matches!(c.quit_step(), AtQuit::Ready));
        assert_eq!(disk(&c), "voiceNote.noLocalModel");
    }

    #[test]
    fn the_note_of_the_last_run_comes_back_unless_there_is_one_already() {
        let mut c = Controller::default();
        assert!(c.restore(note(), UserError::new("voiceNote.noWords")));
        assert!(matches!(c.kept(), Some(Status::Error { retry: true, ref error, .. }) if error.code == "voiceNote.noWords"));
        assert_eq!(c.press(), Press::Retry);
        assert!(!c.restore(note(), UserError::new("voiceNote.stopped")));
        assert!(!saving().restore(note(), UserError::new("voiceNote.stopped")));
    }

    #[test]
    fn a_press_that_arrives_while_one_is_handled_is_ignored() {
        let flag = AtomicBool::new(false);
        {
            let first = Gate::enter(&flag);
            assert!(first.is_some());
            assert!(Gate::enter(&flag).is_none(), "the second press");
            // Turning one away does not open the gate for the next.
            assert!(Gate::enter(&flag).is_none(), "the third");
        }
        assert!(Gate::enter(&flag).is_some(), "a later press counts");
        let _ = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            let _gate = Gate::enter(&flag);
            panic!("the device driver");
        }));
        assert!(Gate::enter(&flag).is_some(), "after a panic too");
    }

    // ---- the text of a take: the live session's, or the whole take's

    use super::live::tests::{fake, Fake};

    fn onnx() -> LiveSpec {
        LiveSpec::Onnx { model_dir: "m".into(), language: "en-US".into() }
    }

    /// `text_of` a take of 100 samples heard by a session that does `does`; and whether the whole
    /// take was transcribed.
    fn text_with(does: Fake, current: bool) -> (Result<(String, bool), String>, bool) {
        let (session, audio, _) = fake(does);
        let _ = audio.send(vec![1; 100]);
        drop(audio);
        let mut whole = false;
        let heard = text_of(Some((onnx(), session)), 100, &|| current, Duration::from_millis(100), |_| {
            whole = true;
            Ok("the whole take".to_string())
        });
        (heard.map(|h| (h.text, h.live)).map_err(|e| e.code), whole)
    }

    #[test]
    fn the_live_text_is_used_and_the_whole_take_is_left_alone() {
        assert_eq!(text_with(Fake::Counts, true), (Ok(("100 samples".to_string(), true)), false));
    }

    #[test]
    fn a_session_that_fails_stalls_or_hears_nothing_gives_way_to_the_whole_take() {
        for does in [Fake::Silent, Fake::FailsToOpen, Fake::Fails, Fake::Panics, Fake::Stuck] {
            assert_eq!(text_with(does, true), (Ok(("the whole take".to_string(), false)), true));
        }
        // No session (a service, a retry): the whole take, and its failure keeps the note.
        let failed = text_of(None, 100, &|| true, live::STALL, |_| Err(UserError::new("voiceNote.noWords")));
        assert_eq!(failed.err().unwrap().code, "voiceNote.noWords");
    }

    #[test]
    fn a_cancelled_save_transcribes_nothing_more() {
        assert_eq!(text_with(Fake::Stuck, false), (Err("voiceNote.cancelled".to_string()), false));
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
        let engine = NoteEngine { name: "Deepgram".into(), uploads: true };
        let v = serde_json::to_value(Status::Listening { workspace, started_at: 5, engine }).unwrap();
        assert_eq!(v["started_at"], 5);
        assert_eq!(v["engine"], serde_json::json!({ "name": "Deepgram", "uploads": true }));
        let v = serde_json::to_value(Status::Error { error: UserError::new("voiceNote.noWords"), retry: true, meeting: true }).unwrap();
        assert_eq!((v["phase"].as_str(), v["retry"].as_bool(), v["meeting"].as_bool()), (Some("error"), Some(true), Some(true)));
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
