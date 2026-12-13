//! Linux credential storage through the freedesktop Secret Service
//! (GNOME Keyring, KWallet, KeePassXC and others).
//!
//! Talks to the Secret Service over D-Bus directly, so secrets never appear on
//! a command line, and they cross D-Bus encrypted (Diffie-Hellman session).
//! Key naming matches the Windows and macOS backends: the item's `service`
//! attribute is `NexQ:{provider}` and its `account` attribute is `{provider}`.

use std::collections::HashMap;
use std::sync::{Mutex, PoisonError};

use dbus_secret_service::{Collection, EncryptionType, Error, SecretService};

const CONTENT_TYPE: &str = "text/plain";

/// The one connection every call shares: opened on first use, dropped when it breaks, so a
/// call neither pays for a new D-Bus session and key exchange nor asks the keyring to unlock
/// again just to find out whether a key exists. Calls take turns on it.
static SERVICE: Mutex<Option<SecretService>> = Mutex::new(None);

fn service_name(provider: &str) -> String {
    format!("NexQ:{}", provider)
}

fn attributes<'a>(service: &'a str, provider: &'a str) -> HashMap<&'a str, &'a str> {
    HashMap::from([("service", service), ("account", provider)])
}

/// What the user can act on, for errors that mean "no secret store here".
fn describe(action: &str, provider: &str, e: Error) -> String {
    match e {
        Error::Unavailable => format!(
            "Couldn't {action} the key for {provider}: no Secret Service is running. \
             Install and start GNOME Keyring, KWallet or KeePassXC, then try again"
        ),
        Error::Prompt | Error::Locked => format!(
            "Couldn't {action} the key for {provider}: your login keyring is locked. \
             Unlock it in Passwords and Keys (GNOME) or KWallet (KDE), or sign in with your password instead of autologin"
        ),
        Error::NoResult => format!(
            "Couldn't {action} the key for {provider}: the Secret Service has no keyring to keep it in. \
             Create a default keyring (for example \"Login\" in Passwords and Keys), then try again"
        ),
        e => format!("Secret Service {action} failed for {provider}: {e}"),
    }
}

fn connect(action: &str, provider: &str) -> Result<SecretService, String> {
    SecretService::connect(EncryptionType::Dh).map_err(|e| describe(action, provider, e))
}

/// An error that says the connection itself is no good (the keyring daemon went away or
/// restarted), as opposed to one that says what happened to a request.
fn connection_broken(e: &Error) -> bool {
    matches!(e, Error::Dbus(_) | Error::Crypto(_) | Error::Parse | Error::Unavailable)
}

/// Run `f` on the shared connection. A cached connection that turns out to be broken is
/// replaced and `f` tried once more; a connection that is broken right after it was opened
/// is dropped and the error reported.
fn with_service<T>(
    action: &str,
    provider: &str,
    f: impl Fn(&SecretService) -> Result<T, Error>,
) -> Result<T, String> {
    let mut slot = SERVICE.lock().unwrap_or_else(PoisonError::into_inner);
    let mut fresh = false;
    if slot.is_none() {
        *slot = Some(connect(action, provider)?);
        fresh = true;
    }
    let mut result = f(slot.as_ref().expect("connected above"));
    if matches!(&result, Err(e) if connection_broken(e)) {
        *slot = None;
        if !fresh {
            *slot = Some(connect(action, provider)?);
            result = f(slot.as_ref().expect("connected above"));
            if matches!(&result, Err(e) if connection_broken(e)) {
                *slot = None;
            }
        }
    }
    result.map_err(|e| describe(action, provider, e))
}

/// gnome-keyring's "session" collection is kept in memory only: a key put there is gone at logout,
/// without a word. It is never where NexQ keeps a key.
fn in_memory_only(path: &str) -> bool {
    path.trim_end_matches('/').rsplit('/').next() == Some("session")
}

/// The collection that keeps NexQ's keys: the one with the "default" alias. A keyring that
/// has no default alias (it was never set, as on some KWallet and KeePassXC setups) falls
/// back to the collection labeled "login", then to the first other collection that lasts.
///
/// With none at all (a new account whose login never created a keyring), the Secret Service is
/// asked for a default one: gnome-keyring then asks the person to choose a password for it. If
/// they decline, saving fails with "no keyring" rather than putting the key in memory (#221).
fn key_collection(ss: &SecretService) -> Result<Collection<'_>, Error> {
    match ss.get_default_collection() {
        Err(Error::NoResult) => {
            let mut lasting: Vec<Collection<'_>> = ss
                .get_all_collections()?
                .into_iter()
                .filter(|c| !in_memory_only(&c.path))
                .collect();
            if lasting.is_empty() {
                return ss.create_collection("Login", "default").map_err(|e| match e {
                    Error::Prompt => Error::NoResult,
                    e => e,
                });
            }
            let at = lasting
                .iter()
                .position(|c| c.get_label().is_ok_and(|label| label.eq_ignore_ascii_case("login")))
                .unwrap_or(0);
            Ok(lasting.swap_remove(at))
        }
        other => other,
    }
}

/// Write (or update) a credential in the default collection ("login").
pub fn credential_write(provider: &str, key: &str) -> Result<(), String> {
    let service = service_name(provider);
    with_service("save", provider, |ss| {
        let collection = key_collection(ss)?;
        collection.ensure_unlocked()?;
        collection
            .create_item(
                &service,
                attributes(&service, provider),
                key.as_bytes(),
                true, // replace an item with the same attributes
                CONTENT_TYPE,
            )
            .map(|_| ())
    })
}

/// Read a credential. Returns None if it does not exist. Only the item that is read is unlocked
/// (the keyring may prompt for it), and only when it is locked.
pub fn credential_read(provider: &str) -> Result<Option<String>, String> {
    let service = service_name(provider);
    let bytes = with_service("read", provider, |ss| {
        let found = ss.search_items(attributes(&service, provider))?;
        if let Some(item) = found.unlocked.first() {
            return item.get_secret().map(Some);
        }
        let Some(item) = found.locked.first() else {
            return Ok(None);
        };
        item.ensure_unlocked()?;
        item.get_secret().map(Some)
    })?;
    let Some(bytes) = bytes else {
        return Ok(None);
    };
    let value = String::from_utf8(bytes)
        .map_err(|_| format!("Secret Service item for {} is not valid UTF-8", provider))?;
    Ok(if value.is_empty() { None } else { Some(value) })
}

/// Whether a credential is stored. Never unlocks anything or reads a secret: a locked keyring
/// still answers, so asking does not prompt.
pub fn credential_exists(provider: &str) -> Result<bool, String> {
    let service = service_name(provider);
    with_service("check", provider, |ss| {
        let found = ss.search_items(attributes(&service, provider))?;
        Ok(!found.unlocked.is_empty() || !found.locked.is_empty())
    })
}

/// Delete a credential. Deleting a missing item is not an error.
pub fn credential_delete(provider: &str) -> Result<(), String> {
    let service = service_name(provider);
    with_service("delete", provider, |ss| {
        let found = ss.search_items(attributes(&service, provider))?;
        for item in &found.unlocked {
            item.delete()?;
        }
        for item in &found.locked {
            item.ensure_unlocked()?;
            item.delete()?;
        }
        Ok(())
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn items_are_named_like_the_other_backends() {
        let service = service_name("openai");
        assert_eq!(service, "NexQ:openai");
        let attrs = attributes(&service, "openai");
        assert_eq!(attrs["service"], "NexQ:openai");
        assert_eq!(attrs["account"], "openai");
    }

    #[test]
    fn the_in_memory_session_collection_is_never_used_for_keys() {
        assert!(in_memory_only("/org/freedesktop/secrets/collection/session"));
        assert!(in_memory_only("/org/freedesktop/secrets/collection/session/"));
        assert!(!in_memory_only("/org/freedesktop/secrets/collection/login"));
        assert!(!in_memory_only("/org/freedesktop/secrets/collection/kdewallet"));
        assert!(!in_memory_only("/org/freedesktop/secrets/collection/sessions"));
    }

    #[test]
    fn only_a_dead_connection_is_replaced() {
        assert!(connection_broken(&Error::Unavailable));
        assert!(connection_broken(&Error::Parse));
        assert!(!connection_broken(&Error::NoResult));
        assert!(!connection_broken(&Error::Prompt));
        assert!(!connection_broken(&Error::Locked));
    }

    #[test]
    fn locked_or_prompt_errors_explain_how_to_unlock_the_login_keyring() {
        let locked = describe("read", "openai", Error::Locked);
        assert!(locked.contains("login keyring is locked"));
        assert!(locked.contains("Passwords and Keys") && locked.contains("KWallet"));
        assert_eq!(locked, describe("read", "openai", Error::Prompt));
        assert!(describe("save", "openai", Error::Unavailable).contains("no Secret Service is running"));
    }

    /// Round trip against the session's real Secret Service. Needs a running
    /// keyring: `dbus-run-session -- sh -c 'echo | gnome-keyring-daemon --unlock
    /// && cargo test --lib secret_service_round_trip -- --ignored'`.
    #[test]
    #[ignore]
    fn secret_service_round_trip() {
        let name = "nexq-test-round-trip";
        credential_delete(name).unwrap();
        assert_eq!(credential_read(name).unwrap(), None);
        assert!(!credential_exists(name).unwrap());
        credential_write(name, "first").unwrap();
        credential_write(name, "second").unwrap();
        assert!(credential_exists(name).unwrap());
        assert_eq!(credential_read(name).unwrap().as_deref(), Some("second"));
        credential_delete(name).unwrap();
        assert_eq!(credential_read(name).unwrap(), None);
        credential_delete(name).unwrap();
    }
}
