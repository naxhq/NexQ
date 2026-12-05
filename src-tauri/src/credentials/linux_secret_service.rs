//! Linux credential storage through the freedesktop Secret Service
//! (GNOME Keyring, KWallet, KeePassXC and others).
//!
//! Talks to the Secret Service over D-Bus directly, so secrets never appear on
//! a command line, and they cross D-Bus encrypted (Diffie-Hellman session).
//! Key naming matches the Windows and macOS backends: the item's `service`
//! attribute is `NexQ:{provider}` and its `account` attribute is `{provider}`.

use std::collections::HashMap;

use dbus_secret_service::{EncryptionType, Error, Item, SecretService};

const CONTENT_TYPE: &str = "text/plain";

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
        Error::Prompt => format!("Couldn't {action} the key for {provider}: the keyring stayed locked"),
        e => format!("Secret Service {action} failed for {provider}: {e}"),
    }
}

fn connect(action: &str, provider: &str) -> Result<SecretService, String> {
    SecretService::connect(EncryptionType::Dh).map_err(|e| describe(action, provider, e))
}

/// The items stored for `provider`, unlocking them (the keyring may prompt) when needed.
fn find<'a>(ss: &'a SecretService, provider: &str) -> Result<Vec<Item<'a>>, Error> {
    let service = service_name(provider);
    let found = ss.search_items(attributes(&service, provider))?;
    if !found.locked.is_empty() {
        let locked: Vec<&Item<'_>> = found.locked.iter().collect();
        ss.unlock_all(&locked)?;
    }
    Ok(found.unlocked.into_iter().chain(found.locked).collect())
}

/// Write (or update) a credential in the default collection ("login").
pub fn credential_write(provider: &str, key: &str) -> Result<(), String> {
    let ss = connect("save", provider)?;
    let service = service_name(provider);
    let collection = ss.get_default_collection().map_err(|e| describe("save", provider, e))?;
    collection.ensure_unlocked().map_err(|e| describe("save", provider, e))?;
    collection
        .create_item(
            &service,
            attributes(&service, provider),
            key.as_bytes(),
            true, // replace an item with the same attributes
            CONTENT_TYPE,
        )
        .map(|_| ())
        .map_err(|e| describe("save", provider, e))
}

/// Read a credential. Returns None if it does not exist.
pub fn credential_read(provider: &str) -> Result<Option<String>, String> {
    let ss = connect("read", provider)?;
    let items = find(&ss, provider).map_err(|e| describe("read", provider, e))?;
    let Some(item) = items.first() else {
        return Ok(None);
    };
    let bytes = item.get_secret().map_err(|e| describe("read", provider, e))?;
    let value = String::from_utf8(bytes)
        .map_err(|_| format!("Secret Service item for {} is not valid UTF-8", provider))?;
    Ok(if value.is_empty() { None } else { Some(value) })
}

/// Delete a credential. Deleting a missing item is not an error.
pub fn credential_delete(provider: &str) -> Result<(), String> {
    let ss = connect("delete", provider)?;
    for item in find(&ss, provider).map_err(|e| describe("delete", provider, e))? {
        item.delete().map_err(|e| describe("delete", provider, e))?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Round trip against the session's real Secret Service. Needs a running
    /// keyring: `dbus-run-session -- sh -c 'echo | gnome-keyring-daemon --unlock
    /// && cargo test --lib secret_service_round_trip -- --ignored'`.
    #[test]
    #[ignore]
    fn secret_service_round_trip() {
        let name = "nexq-test-round-trip";
        credential_delete(name).unwrap();
        assert_eq!(credential_read(name).unwrap(), None);
        credential_write(name, "first").unwrap();
        credential_write(name, "second").unwrap();
        assert_eq!(credential_read(name).unwrap().as_deref(), Some("second"));
        credential_delete(name).unwrap();
        assert_eq!(credential_read(name).unwrap(), None);
        credential_delete(name).unwrap();
    }
}
