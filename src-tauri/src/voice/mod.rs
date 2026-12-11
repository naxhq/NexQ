//! Voice: dictation into any app, and spoken questions to the AI.
//!
//! - **Dictation.** A system-wide key (or a click on the floating pill) starts listening; the pill
//!   turns into a moving sound strip. The key again (or letting go of it, in hold mode) stops: the
//!   take is transcribed, put on the clipboard and pasted into the app that has the focus.
//! - **Voice question.** Its own key opens the question window and listens; the key again sends
//!   what was said to the AI, with excerpts of the person's documents when they want them
//!   (`ask.rs`). Follow-ups can be typed or spoken.
//!
//! One microphone take at a time: while one feature listens or works, the other's key waits.
//! The settings live in the webview (Settings > Voice) and are pushed here whenever they change.
//! The take is kept in memory only; nothing of it is saved.

pub mod ask;
pub mod capture;
pub mod insert;
pub mod keys;
pub mod levels;
pub mod named;
pub mod windows;

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{channel, Sender};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};

use crate::import::transcribe::{FileProvider, Warm};
use crate::import::ProviderChoice;
use crate::state::AppState;
use crate::user_error::UserError;
use ask::AskSettings;
use capture::Take;
use insert::{Delivered, PasteBlock};
use keys::{Activity, Decision, KeyEvent, KeyGate, Trigger};

/// `VoiceStatus`, to every window.
pub const STATUS_EVENT: &str = "voice_status";
/// The loudness while listening (a number 0..1, about 30 a second), to the window that listens.
pub const LEVEL_EVENT: &str = "voice_level";

/// How long "Pasted" / "Copied" / "Didn't catch that" stays on the pill.
const NOTICE_FOR: Duration = Duration::from_millis(1600);
/// A notice that asks the person to do something stays longer.
const ACTION_NOTICE_FOR: Duration = Duration::from_millis(4500);

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Mode {
    Dictate,
    Ask,
}

/// Settings > Voice, as the webview saves them.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct VoiceSettings {
    /// Dictation is on (its key is held, the pill can show).
    pub dictation: bool,
    /// Voice questions are on.
    pub ask: bool,
    #[serde(default)]
    pub trigger: Trigger,
    /// The pill stays on screen between takes (else it shows only while it works).
    #[serde(default = "yes")]
    pub pill_always: bool,
    /// Where the pill sits; the question window opens on the same side.
    #[serde(default)]
    pub pill_position: windows::PillPosition,
    /// Paste the text into the app (else it only goes on the clipboard).
    #[serde(default = "yes")]
    pub paste: bool,
    /// The speech-to-text provider; `None`: the best one set up (the one Add a recording picks).
    #[serde(default)]
    pub provider: Option<ProviderChoice>,
    /// "en-US", "fr-FR"... or "auto".
    #[serde(default = "auto")]
    pub language: String,
    /// The input device; empty: the system's default.
    #[serde(default)]
    pub microphone: String,
    /// A short sound when listening starts and stops.
    #[serde(default = "yes")]
    pub sounds: bool,
    #[serde(default)]
    pub ask_options: AskSettings,
}

fn yes() -> bool {
    true
}

fn auto() -> String {
    "auto".to_string()
}

impl Default for VoiceSettings {
    fn default() -> Self {
        Self {
            dictation: false,
            ask: false,
            trigger: Trigger::Toggle,
            pill_always: true,
            pill_position: windows::PillPosition::default(),
            paste: true,
            provider: None,
            language: auto(),
            microphone: String::new(),
            sounds: true,
            ask_options: AskSettings::default(),
        }
    }
}

/// What the voice windows show.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(tag = "phase", rename_all = "lowercase")]
pub enum VoiceStatus {
    Idle,
    Listening { mode: Mode },
    Transcribing { mode: Mode },
    /// Dictation finished: the text went to the clipboard, and was pasted unless `block` says why not.
    Done { mode: Mode, delivered: Delivered, block: Option<PasteBlock>, words: usize },
    /// The take was empty or silent.
    Nothing { mode: Mode },
    Error { mode: Mode, error: UserError },
}

struct Controller {
    settings: VoiceSettings,
    /// Each key's own gate (dictation, question): a press of one is never the other's repeat.
    gates: [KeyGate; 2],
    take: Option<(Mode, Take)>,
    /// Transcribing (or delivering) for this mode.
    busy: Option<Mode>,
    /// Bumped by every start and cancel: a result for an older one is dropped.
    generation: u64,
    status: VoiceStatus,
    /// The engine, got ready while the take is recorded.
    ready: Option<Ready>,
    /// Stops the live model of the take being recorded or transcribed (a cancel mustn't wait for it).
    live_stop: Option<Arc<AtomicBool>>,
}

impl Controller {
    fn gate(&mut self, mode: Mode) -> &mut KeyGate {
        &mut self.gates[mode as usize]
    }
}

/// An engine got ready during a take: resolved, and loading or connecting.
struct Ready {
    generation: u64,
    provider: FileProvider,
    warm: Warm,
    vocabulary: Vec<String>,
}

static CONTROLLER: Mutex<Option<Controller>> = Mutex::new(None);

fn with<T>(f: impl FnOnce(&mut Controller) -> T) -> T {
    let mut guard = CONTROLLER.lock().unwrap_or_else(|e| e.into_inner());
    let c = guard.get_or_insert_with(|| Controller {
        settings: VoiceSettings::default(),
        gates: Default::default(),
        take: None,
        busy: None,
        generation: 0,
        status: VoiceStatus::Idle,
        ready: None,
        live_stop: None,
    });
    f(c)
}

pub fn status() -> VoiceStatus {
    with(|c| c.status.clone())
}

pub fn settings() -> VoiceSettings {
    with(|c| c.settings.clone())
}

fn set_status(app: &AppHandle, status: VoiceStatus) {
    with(|c| c.status = status.clone());
    hold_escape(matches!(status, VoiceStatus::Listening { .. } | VoiceStatus::Transcribing { .. }));
    let _ = app.emit(STATUS_EVENT, &status);
}

/// Escape drops a take from whatever app has the focus: the key is taken from the other apps only
/// while a take is recorded or transcribed. Where the desktop portal holds NexQ's keys (Wayland) it
/// doesn't lend Escape; the pill's cancel button and the question window's own Escape do it there.
fn hold_escape(held: bool) {
    #[cfg(target_os = "linux")]
    let held = held && crate::portal_shortcuts::status().state == crate::portal_shortcuts::PortalState::Off;
    let escape = held.then(|| tauri_plugin_global_shortcut::Shortcut::new(None, tauri_plugin_global_shortcut::Code::Escape));
    crate::global_keys::want(crate::global_keys::VOICE_CANCEL, escape);
}

/// What the person did to the voice features: a key, a click on the pill or the question
/// window's mic, a cancel.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Input {
    /// A voice key went down or up (the global shortcut, or the desktop portal's).
    Key(Mode, KeyEvent),
    /// Start or stop listening (the pill, the question window's mic button).
    Toggle(Mode),
    /// Drop the take (Escape, the pill's cancel button, the question window).
    Cancel,
}

/// What the controller's thread does: the person's inputs, and the controller's own steps that
/// come back from elsewhere (a take's result, a notice's end, the time cap). It is the only
/// place the voice state changes, so the status, the pill and Escape can't disagree.
enum Job {
    Input(Input, Instant),
    /// The take of `generation` was turned into text and delivered (or failed): show `status`.
    Finished { generation: u64, status: VoiceStatus, hold: Duration },
    /// The notice shown after the take of `generation` has been up long enough.
    NoticeOver(u64),
    /// The take of `generation` reached the longest a take may last.
    TooLong(u64),
}

static JOBS: OnceLock<Sender<Job>> = OnceLock::new();

/// Starts the controller's thread. Once, at setup.
pub fn init(app: &AppHandle) {
    let (tx, rx) = channel::<Job>();
    if JOBS.set(tx).is_err() {
        return;
    }
    let app = app.clone();
    let spawned = std::thread::Builder::new().name("nexq-voice".into()).spawn(move || {
        while let Ok(job) = rx.recv() {
            run(&app, job);
        }
    });
    if let Err(e) = spawned {
        log::error!("Voice: the controller's thread didn't start ({e})");
    }
}

fn send(app: &AppHandle, job: Job) {
    let unsent = match JOBS.get() {
        Some(jobs) => jobs.send(job).err().map(|e| e.0),
        None => Some(job),
    };
    // No thread (tests, or it couldn't start): done here.
    if let Some(job) = unsent {
        run(app, job);
    }
}

/// Hands `input` to the controller's thread, in the order inputs come. Returns at once (the
/// thread that hands over key presses must never wait: starting a take opens the microphone).
pub fn input(app: &AppHandle, input: Input) {
    send(app, Job::Input(input, Instant::now()));
}

fn run(app: &AppHandle, job: Job) {
    match job {
        Job::Input(Input::Key(mode, event), at) => key(app, mode, event, at),
        Job::Input(Input::Toggle(mode), _) => toggle(app, mode),
        Job::Input(Input::Cancel, _) => cancel(app),
        Job::Finished { generation, status, hold } => {
            if with(|c| c.generation == generation) {
                finish_with(app, status, hold);
            }
        }
        Job::NoticeOver(generation) => {
            if with(|c| c.generation == generation && c.take.is_none() && c.busy.is_none()) {
                set_status(app, VoiceStatus::Idle);
                settle(app);
            }
        }
        Job::TooLong(generation) => {
            if with(|c| c.generation == generation && c.take.is_some()) {
                log::info!("Voice: the take reached {} minutes and stops", capture::MAX_TAKE_SECS / 60);
                stop(app);
            }
        }
    }
}

fn enabled(settings: &VoiceSettings, mode: Mode) -> bool {
    match mode {
        Mode::Dictate => settings.dictation,
        Mode::Ask => settings.ask,
    }
}

/// New settings from the webview: the pill appears or goes to match them.
pub fn apply_settings(app: &AppHandle, settings: VoiceSettings) {
    windows::set_position(app, settings.pill_position);
    let (idle, pill_wanted) = with(|c| {
        c.settings = settings.clone();
        (c.take.is_none() && c.busy.is_none(), settings.dictation && settings.pill_always)
    });
    if pill_wanted {
        if let Err(e) = windows::show_pill(app) {
            log::warn!("Voice: couldn't show the dictation pill: {e}");
        }
    } else if idle {
        windows::close_pill(app);
    }
    if !settings.ask && idle {
        windows::close_ask(app);
    }
}

/// A press or release of a voice key, `at` the time it happened.
fn key(app: &AppHandle, mode: Mode, event: KeyEvent, at: Instant) {
    let decision = with(|c| {
        if !enabled(&c.settings, mode) {
            return Decision::Ignore;
        }
        let activity = match (&c.take, c.busy) {
            (Some((m, _)), _) if *m == mode => Activity::Listening,
            (Some(_), _) | (_, Some(_)) => Activity::Busy,
            (None, None) => Activity::Idle,
        };
        let trigger = c.settings.trigger;
        c.gate(mode).decide(trigger, event, activity, at)
    });
    match decision {
        Decision::Start => start(app, mode),
        Decision::Stop => stop(app),
        Decision::Ignore => {
            // The question key while the question window is closed and nothing listens: bring it back.
            if mode == Mode::Ask && event == KeyEvent::Press && ask::is_running() {
                let _ = windows::show_ask(app);
            }
        }
    }
}

/// The pill was clicked: like a press and release of the dictation key in tap mode.
fn toggle(app: &AppHandle, mode: Mode) {
    let listening = with(|c| c.take.as_ref().is_some_and(|(m, _)| *m == mode));
    if listening {
        stop(app);
    } else {
        let free = with(|c| c.take.is_none() && c.busy.is_none() && enabled(&c.settings, mode));
        if free {
            with(|c| c.gate(mode).reset());
            start(app, mode);
        }
    }
}

fn level_window(mode: Mode) -> &'static str {
    match mode {
        Mode::Dictate => windows::PILL,
        Mode::Ask => windows::ASK,
    }
}

fn mic_error(reason: &str) -> UserError {
    if reason.contains("No default input device available") {
        UserError::new("voice.noMicrophone")
    } else if reason.starts_with("Input device '") && reason.ends_with("' not found") {
        UserError::new("voice.micNotFound")
    } else {
        UserError::because("voice.micFailed", reason)
    }
}

fn start(app: &AppHandle, mode: Mode) {
    let microphone = with(|c| c.settings.microphone.clone());
    // The microphone first: the first words count, and the window can take a moment to appear.
    let target = level_window(mode);
    let level_app = app.clone();
    let take = Take::start(&microphone, move |level| {
        let _ = level_app.emit_to(target, LEVEL_EVENT, level);
    });
    let shown = match mode {
        Mode::Dictate => windows::show_pill(app).map(|_| ()),
        Mode::Ask => windows::show_ask(app).map(|_| ()),
    };
    if let Err(e) = shown {
        log::warn!("Voice: couldn't show the {mode:?} window: {e}");
    }
    match take {
        Ok(take) => {
            let generation = with(|c| {
                c.generation += 1;
                c.take = Some((mode, take));
                c.ready = None;
                c.generation
            });
            set_status(app, VoiceStatus::Listening { mode });
            get_ready(app, mode, generation);
            if mode == Mode::Dictate && with(|c| c.settings.paste) {
                tauri::async_runtime::spawn(insert::warm_up());
            }
            // The longest take: past it the take stops by itself.
            let app = app.clone();
            tauri::async_runtime::spawn(async move {
                tokio::time::sleep(Duration::from_secs(capture::MAX_TAKE_SECS)).await;
                send(&app, Job::TooLong(generation));
            });
        }
        Err(e) => {
            log::warn!("Voice: the microphone didn't open: {e}");
            with(|c| c.gate(mode).reset());
            finish_with(app, VoiceStatus::Error { mode, error: mic_error(&e) }, ACTION_NOTICE_FOR);
        }
    }
}

/// Longest wait for an earlier take's model thread to end before this take's starts.
const ONE_MODEL_WAIT: Duration = Duration::from_secs(5);

/// While the take is recorded: the engine is resolved and made ready. An engine on this PC that
/// takes audio as it comes gets the take live (its model loads while the person speaks); a
/// whisper.cpp model starts loading; a service gets its connection opened. Whatever it holds is
/// let go when the take ends or is dropped.
fn get_ready(app: &AppHandle, mode: Mode, generation: u64) {
    let app = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let current = || with(|c| c.generation == generation && c.take.is_some());
        if !current() {
            return;
        }
        let settings = settings();
        let Ok((inventory, choice)) = provider_choice(&app, &settings) else { return };
        let vocabulary = vocabulary(&app, mode);
        let Ok(provider) = crate::import::providers::resolve(&inventory, &choice, &settings.language, &vocabulary) else { return };
        if let FileProvider::Onnx { model_dir } = &provider {
            // One model thread at a time: an earlier take's (dropped while its model loaded) ends
            // first. Meanwhile the take keeps its audio, and the clip gets it all when it starts.
            let waited = Instant::now();
            while crate::stt::ort_streaming::LiveClip::running() > 0 {
                if !current() {
                    return;
                }
                if waited.elapsed() > ONE_MODEL_WAIT {
                    log::info!("Voice: an earlier take's model is still running; this one is transcribed at the end");
                    return;
                }
                std::thread::sleep(Duration::from_millis(10));
            }
            if !current() {
                return;
            }
            match crate::stt::ort_streaming::LiveClip::start(model_dir, &settings.language) {
                Ok(clip) => with(|c| match &c.take {
                    // Dropped with the take when it is gone.
                    Some((_, take)) if c.generation == generation => {
                        c.live_stop = Some(clip.stopper());
                        take.attach(clip);
                    }
                    _ => {}
                }),
                Err(e) => log::info!("Voice: the model couldn't take the audio live ({e}); it gets the whole take at the end"),
            }
            return;
        }
        let warm = Warm::start(&tokio::runtime::Handle::current(), &provider);
        with(|c| {
            if c.generation == generation && c.take.is_some() {
                c.ready = Some(Ready { generation, provider, warm, vocabulary });
            }
        });
    });
}

/// Stops the take and turns it into text (dictation) or a question (ask).
fn stop(app: &AppHandle) {
    let Some((mode, take, generation, ready)) = with(|c| {
        let (mode, take) = c.take.take()?;
        c.busy = Some(mode);
        c.gate(mode).reset();
        let ready = c.ready.take().filter(|r| r.generation == c.generation);
        Some((mode, take, c.generation, ready))
    }) else {
        return;
    };
    set_status(app, VoiceStatus::Transcribing { mode });
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let settings = settings();
        let worker = app.clone();
        let heard = tauri::async_runtime::spawn_blocking(move || {
            let recorded = take.finish();
            if !recorded.speech {
                return Ok(None);
            }
            if let Some(clip) = recorded.live {
                let started = Instant::now();
                let text = clip.finish().map_err(|e| UserError::because("import.modelStartFailed", e))?;
                log::info!("Voice: the live model gave the text {} ms after the take ended", started.elapsed().as_millis());
                return Ok(Some(text));
            }
            transcribe(&worker, mode, &recorded.samples, &settings, generation, ready).map(Some)
        })
        .await
        .unwrap_or_else(|e| Err(UserError::internal(e)));
        // Cancelled meanwhile (a later take, if any, has a newer generation).
        let current = || with(|c| c.generation == generation);
        if !current() {
            return;
        }
        let settings = self::settings();
        let (status, hold) = match heard {
            Ok(Some(text)) if !text.trim().is_empty() => match mode {
                Mode::Dictate => deliver(&text, settings.paste, current).await,
                Mode::Ask => match ask::ask(&app, &text, true, settings.ask_options.clone()) {
                    Ok(_) => (VoiceStatus::Idle, Duration::ZERO),
                    Err(error) => (VoiceStatus::Error { mode, error }, ACTION_NOTICE_FOR),
                },
            },
            Ok(_) => (VoiceStatus::Nothing { mode }, NOTICE_FOR),
            Err(error) => {
                log::warn!("Voice: transcription failed: {}", error.message);
                (VoiceStatus::Error { mode, error }, ACTION_NOTICE_FOR)
            }
        };
        send(&app, Job::Finished { generation, status, hold });
    });
}

/// Copies the dictated text and pastes it (once the dictation key is let go, and only if the take
/// is still `current`: a cancel while it waited stops it). What the pill says next, and for how long.
async fn deliver(text: &str, paste: bool, current: impl Fn() -> bool) -> (VoiceStatus, Duration) {
    let words = text.split_whitespace().count();
    let key_down = || with(|c| c.gate(Mode::Dictate).is_down());
    match insert::deliver(text, paste, key_down, current).await {
        Ok((delivered, block)) => {
            if let Some(b) = block {
                log::info!("Voice: the text is on the clipboard; pasting it didn't work ({b:?})");
            }
            let hold = if block.is_some() { ACTION_NOTICE_FOR } else { NOTICE_FOR };
            (VoiceStatus::Done { mode: Mode::Dictate, delivered, block, words }, hold)
        }
        Err(e) => {
            log::warn!("Voice: the clipboard refused the text: {e}");
            (VoiceStatus::Error { mode: Mode::Dictate, error: UserError::because("voice.clipboardFailed", e) }, ACTION_NOTICE_FOR)
        }
    }
}

/// Shows `status` (a notice) for `hold`, then goes back to idle (and away, for a pill that
/// only shows while it works), unless something else started meanwhile.
fn finish_with(app: &AppHandle, status: VoiceStatus, hold: Duration) {
    let generation = with(|c| {
        c.busy = None;
        c.live_stop = None;
        c.generation
    });
    let is_idle = status == VoiceStatus::Idle;
    set_status(app, status);
    if is_idle {
        settle(app);
        return;
    }
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(hold).await;
        send(&app, Job::NoticeOver(generation));
    });
}

/// Idle again: a pill that only shows while it works goes (hidden for a while, then freed).
fn settle(app: &AppHandle) {
    let s = settings();
    if !(s.dictation && s.pill_always) {
        windows::hide_pill(app);
    }
}

/// Drops the take being recorded (or the one being transcribed): nothing is typed or asked.
fn cancel(app: &AppHandle) {
    let was = with(|c| {
        // A notice on screen (done, nothing heard, an error) goes too: the bump below makes its
        // own timer stale, so it would otherwise stay.
        let was = c.take.as_ref().map(|(m, _)| *m).or(c.busy).map(|_| ()).or((c.status != VoiceStatus::Idle).then_some(()));
        c.take = None; // dropping the take stops its stream
        c.ready = None;
        c.busy = None;
        c.generation += 1;
        c.gates.iter_mut().for_each(KeyGate::reset);
        // A live model still loading or decoding the take ends now, not when it is done.
        if let Some(stop) = c.live_stop.take() {
            stop.store(true, Ordering::SeqCst);
        }
        was
    });
    if was.is_some() {
        set_status(app, VoiceStatus::Idle);
        settle(app);
    }
}

/// The provider for a take: the chosen one, else the best one set up.
fn provider_choice(app: &AppHandle, settings: &VoiceSettings) -> Result<(crate::import::providers::Inventory, ProviderChoice), UserError> {
    let state = app.state::<AppState>();
    let inventory = crate::import::providers::inventory(&state);
    if let Some(choice) = settings.provider.clone().filter(|c| !c.id.is_empty()) {
        return Ok((inventory, choice));
    }
    let listed = crate::import::providers::listing(&inventory, &settings.language, None);
    let best = listed.iter().find(|l| l.option.is_default && l.option.available).or_else(|| listed.iter().find(|l| l.option.available));
    match best {
        Some(l) => {
            let choice = ProviderChoice { id: l.option.id.clone(), model: l.option.model.clone() };
            Ok((inventory, choice))
        }
        None => Err(UserError::new("voice.noProvider")),
    }
}

/// The names and terms of the default workspace (and the global list), so names come out right;
/// for a question that may start with a workspace's name, the workspaces' names too.
fn vocabulary(app: &AppHandle, mode: Mode) -> Vec<String> {
    let state = app.state::<AppState>();
    let Some(db) = state.database.as_ref() else { return Vec::new() };
    let Ok(guard) = db.lock() else { return Vec::new() };
    let conn = guard.connection();
    let home = crate::workspace::store::default_workspace_id(conn);
    let mut terms = crate::vocabulary::merged_for_home(conn, Some(&home));
    if mode == Mode::Ask && settings().ask_options.name_first {
        for name in ask::workspace_names(conn).into_iter().map(|(_, name)| name) {
            if !terms.contains(&name) {
                terms.push(name);
            }
        }
    }
    terms
}

/// Speech-to-text of a take (blocking: call from a blocking thread), with the engine got ready
/// during the take when there is one.
fn transcribe(app: &AppHandle, mode: Mode, samples: &[i16], settings: &VoiceSettings, generation: u64, ready: Option<Ready>) -> Result<String, UserError> {
    let (provider, warm, vocabulary) = match ready {
        Some(r) => (r.provider, r.warm, r.vocabulary),
        None => {
            let (inventory, choice) = provider_choice(app, settings)?;
            let vocabulary = vocabulary(app, mode);
            let provider = crate::import::providers::resolve(&inventory, &choice, &settings.language, &vocabulary)?;
            (provider, Warm::Nothing, vocabulary)
        }
    };
    let started = Instant::now();
    let handle = tokio::runtime::Handle::current();
    let check = || -> Result<(), crate::jobs::engine::JobError> {
        if with(|c| c.generation != generation) {
            Err(crate::jobs::engine::JobError::Cancelled)
        } else {
            Ok(())
        }
    };
    let out = crate::import::transcribe::transcribe_warm(&handle, &provider, warm, samples, &settings.language, &vocabulary, &check, &|_| {}).map_err(|e| match e {
        crate::jobs::engine::JobError::Failed(error) => error,
        _ => UserError::new("voice.cancelled"),
    })?;
    log::info!("Voice: {} s of audio transcribed in {} ms", samples.len() / 16_000, started.elapsed().as_millis());
    Ok(join_lines(out.lines.iter().map(|l| l.text.as_str())))
}

/// The lines of a take as one text: single spaces, no space before punctuation a line starts with.
pub fn join_lines<'a>(lines: impl Iterator<Item = &'a str>) -> String {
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lines_join_with_single_spaces() {
        assert_eq!(join_lines(["  Hello   there", "", "how are you?"].into_iter()), "Hello there how are you?");
        assert_eq!(join_lines(["Wait", ", what?"].into_iter()), "Wait, what?");
        assert_eq!(join_lines(std::iter::empty()), "");
    }

    #[test]
    fn settings_saved_by_an_older_version_get_defaults() {
        let s: VoiceSettings = serde_json::from_str(r#"{"dictation":true,"ask":false}"#).unwrap();
        assert!(s.dictation && s.pill_always && s.paste && s.sounds);
        assert_eq!(s.trigger, Trigger::Toggle);
        assert_eq!(s.language, "auto");
        assert!(s.ask_options.use_documents);
    }

    #[test]
    fn the_status_names_its_phase_for_the_webview() {
        let v = serde_json::to_value(VoiceStatus::Listening { mode: Mode::Ask }).unwrap();
        assert_eq!(v, serde_json::json!({ "phase": "listening", "mode": "ask" }));
        let v = serde_json::to_value(VoiceStatus::Done { mode: Mode::Dictate, delivered: Delivered::Copied, block: Some(PasteBlock::WaylandDenied), words: 3 }).unwrap();
        assert_eq!(v, serde_json::json!({ "phase": "done", "mode": "dictate", "delivered": "copied", "block": "waylandDenied", "words": 3 }));
    }

    #[test]
    fn known_microphone_failures_use_localized_error_codes() {
        assert_eq!(mic_error("No default input device available").code, "voice.noMicrophone");
        assert_eq!(mic_error("Input device 'USB Mic' not found").code, "voice.micNotFound");
        assert_eq!(mic_error("device busy").code, "voice.micFailed");
    }
}
