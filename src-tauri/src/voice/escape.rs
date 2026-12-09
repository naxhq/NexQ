//! Escape drops a take while it is recorded or transcribed, in whatever app has the focus. The key
//! is taken from the other apps only for that time.
//!
//! Held from here, not from the page: the global-shortcut plugin's register command (the one the
//! page uses) keeps its lock while it waits for the X11 key thread, and that thread takes the same
//! lock to hand over a key press, so a press during a register froze the app (pressing the
//! dictation key over and over did it, Escape coming and going with each take). The plugin's own
//! `register` doesn't hold the lock while it waits.
//!
//! One thread does the registering, so it never runs on the voice controller's lock or on a key
//! press; it catches up with the latest wish, however many came meanwhile.

use std::sync::mpsc::{channel, Sender};
use std::sync::Mutex;

use tauri::AppHandle;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

static WISH: Mutex<Option<Sender<bool>>> = Mutex::new(None);

/// Escape should be held (a take is recorded or transcribed) or given back.
pub fn want(app: &AppHandle, held: bool) {
    let mut wish = WISH.lock().unwrap_or_else(|e| e.into_inner());
    if wish.is_none() {
        let (tx, rx) = channel::<bool>();
        let app = app.clone();
        let spawned = std::thread::Builder::new().name("nexq-voice-escape".into()).spawn(move || {
            let mut holding = false;
            while let Ok(mut next) = rx.recv() {
                while let Ok(later) = rx.try_recv() {
                    next = later;
                }
                if next != holding {
                    holding = set(&app, next);
                }
            }
        });
        if spawned.is_err() {
            return;
        }
        *wish = Some(tx);
    }
    if let Some(tx) = wish.as_ref() {
        let _ = tx.send(held);
    }
}

/// Holds or gives back Escape; whether it is held after.
fn set(app: &AppHandle, held: bool) -> bool {
    // Where the desktop portal holds NexQ's keys, the desktop doesn't lend Escape: the pill's cancel
    // button and the question window's own Escape do it there.
    if held && crate::portal_shortcuts::status().state != crate::portal_shortcuts::PortalState::Off {
        return false;
    }
    let key = Shortcut::new(None, tauri_plugin_global_shortcut::Code::Escape);
    let shortcuts = app.global_shortcut();
    if !held {
        if let Err(e) = shortcuts.unregister(key) {
            log::debug!("Voice: couldn't give Escape back: {e}");
        }
        return false;
    }
    let result = shortcuts.on_shortcut(key, |app, _, event| {
        if event.state == ShortcutState::Pressed {
            // Not on the key thread: the cancel takes the controller's lock.
            let app = app.clone();
            tauri::async_runtime::spawn_blocking(move || super::cancel(&app));
        }
    });
    match result {
        Ok(()) => true,
        Err(e) => {
            log::info!("Voice: Escape can't cancel a take from other apps ({e})");
            false
        }
    }
}
