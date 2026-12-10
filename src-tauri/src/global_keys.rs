//! System-wide keys, held and given back through the global-shortcut plugin from this one place.
//!
//! The webview doesn't call the plugin itself. The plugin's `register` command (the one its
//! JavaScript API uses) keeps the plugin's lock while it waits for the key thread to take the key,
//! and on X11 that thread takes the same lock to hand over a press: a press during a register froze
//! the app for good. The plugin's Rust `on_shortcut` doesn't hold the lock while it waits.
//!
//! So a window asks for a key by its action ([`hold`]), and the presses come back to it as
//! [`KEY_EVENT`]. The voice keys' presses don't go through a window: they go straight to the voice
//! controller (the launcher asks for those keys, as it does for the others, but a busy or sleeping
//! page doesn't delay a press).
//!
//! One thread does every register and unregister, in the order they were asked. It is never the
//! main thread (on macOS the plugin does the work there and waits for it) and holds no other lock
//! meanwhile. The keys the backend wants for itself (Escape while a take runs) are wishes: the
//! thread catches up with the latest one, however many came meanwhile.

use std::sync::mpsc::{channel, Sender};
use std::sync::{Arc, Mutex, MutexGuard, OnceLock};

use serde::Serialize;
use tauri::{AppHandle, Emitter, WebviewWindow, WindowEvent};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutEvent, ShortcutState};
use tokio::sync::oneshot;

use crate::voice::{self, keys::KeyEvent, Input, Mode};

/// A press or release of a key a window holds, to that window: `{ id, pressed }`.
pub const KEY_EVENT: &str = "global_key";

/// The actions whose presses the backend handles itself (the others go to the window that holds them).
pub const DICTATE: &str = "dictate";
pub const VOICE_ASK: &str = "voiceAsk";
/// Escape, held while a voice take is recorded or transcribed.
pub const VOICE_CANCEL: &str = "voiceCancel";

#[derive(Clone, Serialize)]
struct KeyPayload<'a> {
    id: &'a str,
    pressed: bool,
}

/// Who asked for a key: a window (by label), or the backend.
#[derive(Clone, Debug, PartialEq)]
enum Owner {
    Window(String),
    Backend,
}

/// The windows (or the backend) that asked for one key, with the token each was given. The last
/// one gets the presses; the key is given back when none is left.
type Owners = Arc<Mutex<Vec<(Owner, u64)>>>;

struct Held {
    id: String,
    shortcut: Shortcut,
    /// Shared with the key's handler.
    owners: Owners,
}

enum Job {
    Hold { id: String, shortcut: Shortcut, owner: Owner, reply: oneshot::Sender<Result<u64, String>> },
    Release { id: String, token: u64 },
    /// Every key a window asked for (it closed).
    ReleaseWindow(String),
    /// Whether the OS gives this key now: taken and given back at once.
    Probe { shortcut: Shortcut, reply: oneshot::Sender<bool> },
    /// The backend's wishes changed.
    Wishes,
}

static LANE: OnceLock<Sender<Job>> = OnceLock::new();
/// The keys the backend wants, by action (`None`: given back).
static WISHES: Mutex<Vec<(&'static str, Option<Shortcut>)>> = Mutex::new(Vec::new());

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

/// Starts the thread that holds the keys. Once, at setup.
pub fn init(app: &AppHandle) {
    let (tx, rx) = channel::<Job>();
    if LANE.set(tx).is_err() {
        return;
    }
    let mut keys = Keys::new(Plugin(app.clone()));
    let spawned = std::thread::Builder::new().name("nexq-global-keys".into()).spawn(move || {
        while let Ok(job) = rx.recv() {
            keys.run(job);
        }
    });
    if let Err(e) = spawned {
        log::error!("Global keys: the thread didn't start ({e}); no system-wide key will work");
    }
}

fn send(job: Job) -> bool {
    LANE.get().is_some_and(|lane| lane.send(job).is_ok())
}

/// Holds `accelerator` for action `id` on behalf of `window` (the key the action had is given
/// back). Resolves to the token [`release`] takes; fails when another app has the key.
pub async fn hold(window: &WebviewWindow, id: String, accelerator: &str) -> Result<u64, String> {
    let shortcut: Shortcut = accelerator.parse().map_err(|e| format!("{accelerator}: {e}"))?;
    watch_window(window);
    let (reply, answer) = oneshot::channel();
    if !send(Job::Hold { id, shortcut, owner: Owner::Window(window.label().to_string()), reply }) {
        return Err("the global keys aren't running".into());
    }
    answer.await.map_err(|_| "the global keys stopped".to_string())?
}

/// The window that got `token` for action `id` doesn't want its key any more.
pub fn release(id: String, token: u64) {
    send(Job::Release { id, token });
}

/// Whether the OS would give NexQ `accelerator` now (false: another app has it). A key NexQ
/// already holds is NexQ's to give.
pub async fn probe(accelerator: &str) -> bool {
    let Ok(shortcut) = accelerator.parse::<Shortcut>() else { return false };
    let (reply, answer) = oneshot::channel();
    send(Job::Probe { shortcut, reply }) && answer.await.unwrap_or(false)
}

/// The backend wants `shortcut` held for action `id` (or, `None`, given back). Doesn't wait.
pub fn want(id: &'static str, shortcut: Option<Shortcut>) {
    {
        let mut wishes = lock(&WISHES);
        match wishes.iter_mut().find(|(i, _)| *i == id) {
            Some((_, current)) if *current == shortcut => return,
            Some((_, current)) => *current = shortcut,
            None => wishes.push((id, shortcut)),
        }
    }
    send(Job::Wishes);
}

/// A window's keys go with it (one closed without its page giving them back).
fn watch_window(window: &WebviewWindow) {
    static WATCHED: Mutex<Vec<String>> = Mutex::new(Vec::new());
    let label = window.label().to_string();
    {
        let mut watched = lock(&WATCHED);
        if watched.contains(&label) {
            return;
        }
        watched.push(label.clone());
    }
    window.on_window_event(move |event| {
        if let WindowEvent::Destroyed = event {
            lock(&WATCHED).retain(|l| *l != label);
            send(Job::ReleaseWindow(label.clone()));
        }
    });
}

/// What the key thread does with a press or release: on the plugin's own thread, so it hands
/// it on and never waits.
fn on_key(app: &AppHandle, id: &str, owners: &Owners, state: ShortcutState) {
    let pressed = state == ShortcutState::Pressed;
    let event = if pressed { KeyEvent::Press } else { KeyEvent::Release };
    match id {
        DICTATE => voice::input(app, Input::Key(Mode::Dictate, event)),
        VOICE_ASK => voice::input(app, Input::Key(Mode::Ask, event)),
        VOICE_CANCEL if pressed => voice::input(app, Input::Cancel),
        VOICE_CANCEL => {}
        _ => {
            let window = lock(owners).last().and_then(|(owner, _)| match owner {
                Owner::Window(label) => Some(label.clone()),
                Owner::Backend => None,
            });
            if let Some(label) = window {
                let _ = app.emit_to(label.as_str(), KEY_EVENT, KeyPayload { id, pressed });
            }
        }
    }
}

/// Taking keys from the OS and giving them back (the plugin; the tests stand in for it).
trait Grab {
    fn grab(&mut self, id: &str, shortcut: Shortcut, owners: &Owners) -> Result<(), String>;
    fn ungrab(&mut self, shortcut: Shortcut);
}

struct Plugin(AppHandle);

impl Grab for Plugin {
    fn grab(&mut self, id: &str, shortcut: Shortcut, owners: &Owners) -> Result<(), String> {
        let (id, owners) = (id.to_string(), Arc::clone(owners));
        self.0
            .global_shortcut()
            .on_shortcut(shortcut, move |app: &AppHandle, _: &Shortcut, event: ShortcutEvent| on_key(app, &id, &owners, event.state))
            .map_err(|e| e.to_string())
    }

    fn ungrab(&mut self, shortcut: Shortcut) {
        if let Err(e) = self.0.global_shortcut().unregister(shortcut) {
            log::debug!("Global keys: couldn't give back {shortcut:?}: {e}");
        }
    }
}

/// What is held: the key thread's state.
struct Keys<G: Grab> {
    grab: G,
    held: Vec<Held>,
    next_token: u64,
}

impl<G: Grab> Keys<G> {
    fn new(grab: G) -> Self {
        Self { grab, held: Vec::new(), next_token: 1 }
    }

    fn run(&mut self, job: Job) {
        match job {
            Job::Hold { id, shortcut, owner, reply } => {
                let _ = reply.send(self.hold(&id, shortcut, owner));
            }
            Job::Release { id, token } => self.drop_owners(|held_id, _, t| held_id == id && t == token),
            Job::ReleaseWindow(label) => {
                let gone = Owner::Window(label);
                self.drop_owners(|_, owner, _| *owner == gone);
            }
            Job::Probe { shortcut, reply } => {
                let _ = reply.send(self.probe(shortcut));
            }
            Job::Wishes => {
                let wishes = lock(&WISHES).clone();
                for (id, wish) in wishes {
                    self.follow_wish(id, wish);
                }
            }
        }
    }

    fn position(&self, id: &str) -> Option<usize> {
        self.held.iter().position(|h| h.id == id)
    }

    fn hold(&mut self, id: &str, shortcut: Shortcut, owner: Owner) -> Result<u64, String> {
        let token = self.next_token;
        self.next_token += 1;
        if let Some(at) = self.position(id) {
            if self.held[at].shortcut == shortcut {
                // The same key again (a second window, a page reloaded): it stays, and this one gets the presses.
                let mut owners = lock(&self.held[at].owners);
                owners.retain(|(o, _)| *o != owner);
                owners.push((owner, token));
                return Ok(token);
            }
            // The action's key changed.
            let old = self.held.remove(at);
            self.grab.ungrab(old.shortcut);
        }
        if let Some(other) = self.held.iter().find(|h| h.shortcut == shortcut) {
            return Err(format!("NexQ already holds this key for {}", other.id));
        }
        let owners: Owners = Arc::new(Mutex::new(vec![(owner, token)]));
        self.grab.grab(id, shortcut, &owners)?;
        self.held.push(Held { id: id.to_string(), shortcut, owners });
        Ok(token)
    }

    /// Removes the owners `gone` matches; a key no one wants any more is given back.
    fn drop_owners(&mut self, gone: impl Fn(&str, &Owner, u64) -> bool) {
        let mut i = 0;
        while i < self.held.len() {
            let held = &self.held[i];
            let empty = {
                let mut owners = lock(&held.owners);
                owners.retain(|(owner, token)| !gone(&held.id, owner, *token));
                owners.is_empty()
            };
            if empty {
                let held = self.held.remove(i);
                self.grab.ungrab(held.shortcut);
            } else {
                i += 1;
            }
        }
    }

    fn follow_wish(&mut self, id: &'static str, wish: Option<Shortcut>) {
        let now = self.position(id).map(|at| self.held[at].shortcut);
        match wish {
            Some(shortcut) if now != Some(shortcut) => {
                if let Err(e) = self.hold(id, shortcut, Owner::Backend) {
                    log::info!("Global keys: the key for {id} isn't held ({e})");
                }
            }
            None if now.is_some() => self.drop_owners(|held_id, owner, _| held_id == id && *owner == Owner::Backend),
            _ => {}
        }
    }

    fn probe(&mut self, shortcut: Shortcut) -> bool {
        if self.held.iter().any(|h| h.shortcut == shortcut) {
            return true;
        }
        let owners: Owners = Arc::new(Mutex::new(Vec::new()));
        if self.grab.grab("", shortcut, &owners).is_err() {
            return false;
        }
        self.grab.ungrab(shortcut);
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tauri_plugin_global_shortcut::{Code, Modifiers};

    /// The OS: the keys NexQ took, and the ones another app has.
    #[derive(Default)]
    struct FakeOs {
        taken: Vec<Shortcut>,
        others: Vec<Shortcut>,
    }

    impl Grab for FakeOs {
        fn grab(&mut self, _: &str, shortcut: Shortcut, _: &Owners) -> Result<(), String> {
            if self.others.contains(&shortcut) || self.taken.contains(&shortcut) {
                return Err("taken".into());
            }
            self.taken.push(shortcut);
            Ok(())
        }

        fn ungrab(&mut self, shortcut: Shortcut) {
            self.taken.retain(|s| *s != shortcut);
        }
    }

    fn key(code: Code) -> Shortcut {
        Shortcut::new(Some(Modifiers::CONTROL | Modifiers::ALT), code)
    }

    fn window(label: &str) -> Owner {
        Owner::Window(label.into())
    }

    fn release(keys: &mut Keys<FakeOs>, id: &str, token: u64) {
        keys.run(Job::Release { id: id.into(), token });
    }

    fn answering(keys: &Keys<FakeOs>) -> Option<Owner> {
        lock(&keys.held[0].owners).last().map(|(o, _)| o.clone())
    }

    #[test]
    fn a_changed_key_gives_back_the_old_one_and_a_late_release_changes_nothing() {
        let mut keys = Keys::new(FakeOs::default());
        let first = keys.hold("dictate", key(Code::KeyD), window("launcher")).unwrap();
        let second = keys.hold("dictate", key(Code::KeyF), window("launcher")).unwrap();
        // The release of the first ask comes after the second (the page let go of it late).
        release(&mut keys, "dictate", first);
        assert_eq!(keys.grab.taken, vec![key(Code::KeyF)]);
        release(&mut keys, "dictate", second);
        assert!(keys.held.is_empty() && keys.grab.taken.is_empty());
    }

    #[test]
    fn a_key_two_windows_ask_for_stays_until_both_let_go_and_the_last_gets_the_presses() {
        let mut keys = Keys::new(FakeOs::default());
        let a = keys.hold("switchView", key(Code::KeyB), window("launcher")).unwrap();
        let b = keys.hold("switchView", key(Code::KeyB), window("overlay")).unwrap();
        assert_eq!(answering(&keys), Some(window("overlay")));
        release(&mut keys, "switchView", b);
        assert_eq!(answering(&keys), Some(window("launcher")));
        release(&mut keys, "switchView", a);
        assert!(keys.held.is_empty() && keys.grab.taken.is_empty());
    }

    #[test]
    fn a_closed_windows_keys_are_given_back() {
        let mut keys = Keys::new(FakeOs::default());
        keys.hold("assistAnyApp", key(Code::Space), window("overlay")).unwrap();
        keys.hold("settings", key(Code::Comma), window("launcher")).unwrap();
        keys.run(Job::ReleaseWindow("overlay".into()));
        assert_eq!(keys.held.len(), 1);
        assert_eq!(keys.held[0].id, "settings");
        assert_eq!(keys.grab.taken, vec![key(Code::Comma)]);
    }

    #[test]
    fn a_key_another_app_or_action_has_is_refused() {
        let mut keys = Keys::new(FakeOs { others: vec![key(Code::KeyS)], ..Default::default() });
        assert!(keys.hold("capture", key(Code::KeyS), window("overlay")).is_err());
        assert!(keys.held.is_empty());
        keys.hold("dictate", key(Code::KeyD), window("launcher")).unwrap();
        assert!(keys.hold("voiceAsk", key(Code::KeyD), window("launcher")).is_err());
        // Probing: a key NexQ holds is NexQ's to give; another app's is not; a free one is given straight back.
        assert!(keys.probe(key(Code::KeyD)));
        assert!(!keys.probe(key(Code::KeyS)));
        assert!(keys.probe(key(Code::KeyX)));
        assert_eq!(keys.grab.taken, vec![key(Code::KeyD)]);
    }

    #[test]
    fn the_backends_wish_is_followed_and_given_back() {
        let mut keys = Keys::new(FakeOs::default());
        let escape = Shortcut::new(None, Code::Escape);
        keys.follow_wish(VOICE_CANCEL, Some(escape));
        keys.follow_wish(VOICE_CANCEL, Some(escape));
        assert_eq!(keys.grab.taken, vec![escape]);
        keys.follow_wish(VOICE_CANCEL, None);
        assert!(keys.held.is_empty() && keys.grab.taken.is_empty());
    }
}
