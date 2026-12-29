#[cfg(target_os = "windows")]
mod windows_cred;

#[cfg(target_os = "macos")]
mod macos_keychain;

#[cfg(target_os = "linux")]
mod linux_secret_service;

#[cfg(not(any(target_os = "windows", target_os = "macos", target_os = "linux")))]
mod fallback_cred;

#[cfg(target_os = "windows")]
use self::windows_cred as backend;

#[cfg(target_os = "macos")]
use self::macos_keychain as backend;

#[cfg(target_os = "linux")]
use self::linux_secret_service as backend;

#[cfg(not(any(target_os = "windows", target_os = "macos", target_os = "linux")))]
use self::fallback_cred as backend;

/// A failure of the credential store as a message for the user: a sentence of the manager's own (a bad
/// name) keeps its code, anything else is the system's reason inside `fallback`.
pub(crate) fn coded(e: String, fallback: impl FnOnce(String) -> crate::user_error::UserError) -> crate::user_error::UserError {
    let known = crate::user_error::UserError::from(e.clone());
    if known.code.is_empty() {
        fallback(e)
    } else {
        known
    }
}

/// Credential manager for secure API key storage.
/// Delegates to the platform-specific credential backend
/// (Windows Credential Manager, macOS Keychain, the Secret Service on Linux,
/// or a stub on other platforms).
pub struct CredentialManager;

impl Default for CredentialManager {
    fn default() -> Self {
        Self::new()
    }
}

impl CredentialManager {
    pub fn new() -> Self {
        Self
    }

    /// Store an API key for the given provider.
    pub fn store_key(&self, provider: &str, key: &str) -> Result<(), String> {
        let provider = Self::checked_name(provider)?;
        backend::credential_write(&provider, key)
    }

    /// Retrieve an API key for the given provider. Returns None if not stored.
    pub fn get_key(&self, provider: &str) -> Result<Option<String>, String> {
        let provider = Self::checked_name(provider)?;
        backend::credential_read(&provider)
    }

    /// Delete the API key for the given provider.
    pub fn delete_key(&self, provider: &str) -> Result<(), String> {
        let provider = Self::checked_name(provider)?;
        backend::credential_delete(&provider)
    }

    /// Check whether an API key exists for the given provider.
    pub fn has_key(&self, provider: &str) -> Result<bool, String> {
        let provider = Self::checked_name(provider)?;
        // The Secret Service answers without unlocking the keyring (no prompt just to ask).
        #[cfg(target_os = "linux")]
        {
            backend::credential_exists(&provider)
        }
        #[cfg(not(target_os = "linux"))]
        {
            let key = backend::credential_read(&provider)?;
            Ok(key.is_some())
        }
    }

    /// The normalized credential name, or an error when it holds anything but
    /// ASCII letters, digits, `_`, `-`, `.` or `:`. Every name the app uses fits;
    /// refusing the rest means no NUL, control or look-alike character can make
    /// the stored target differ from the name the guards checked.
    fn checked_name(provider: &str) -> Result<String, String> {
        // Check the raw name before lower-casing: lower-casing maps some
        // non-ASCII letters onto ASCII ones.
        let raw = provider.trim();
        let name = raw.to_ascii_lowercase();
        let ok = !name.is_empty()
            && name.len() <= 128
            && name.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-' | b'.' | b':'));
        if ok {
            Ok(name)
        } else {
            Err("That credential name isn't valid.".to_string())
        }
    }

    /// True when `provider` names a key only the backend may read (after the
    /// same normalization every read applies, so look-alike spellings match).
    pub fn is_backend_only(provider: &str) -> bool {
        Self::matches_reserved(provider, crate::stt::azure_mai_streaming::ID)
            || Self::matches_reserved(provider, crate::stt::google_live::ID)
            || Self::matches_reserved(provider, crate::net::PASSWORD_KEY)
            || Self::matches_reserved(provider, crate::export_file::FOLDER_KEY)
            || crate::calendar::is_feed_key(provider)
    }

    /// True when `provider` names an entry only the backend may write or delete:
    /// the proxy password (its own settings commands) and the export folder
    /// (the folder picker) and the calendar links (the calendar commands). The IPC key
    /// commands refuse all of them.
    pub fn is_write_protected(provider: &str) -> bool {
        Self::matches_reserved(provider, crate::net::PASSWORD_KEY)
            || Self::matches_reserved(provider, crate::export_file::FOLDER_KEY)
            || crate::calendar::is_feed_key(provider)
    }

    /// Whether `provider` could reach the `reserved` entry. Windows matches
    /// credential targets case-insensitively by upper-casing, and Rust's
    /// lower-casing maps some non-ASCII letters (Kelvin sign) onto ASCII ones,
    /// so compare every folding either side might apply.
    fn matches_reserved(provider: &str, reserved: &str) -> bool {
        let reserved = Self::normalize_provider(reserved);
        let trimmed = provider.trim();
        [
            Self::normalize_provider(trimmed),
            trimmed.to_uppercase().to_lowercase(),
            trimmed.to_lowercase().to_uppercase().to_lowercase(),
        ].contains(&reserved)
    }

    /// True when `provider` is the proxy password, which only the network
    /// settings commands may write or delete.
    pub fn is_proxy_password(provider: &str) -> bool {
        Self::matches_reserved(provider, crate::net::PASSWORD_KEY)
    }

    /// Normalize provider name to lowercase for consistent key naming.
    fn normalize_provider(provider: &str) -> String {
        provider.to_lowercase().trim().to_string()
    }
}

#[cfg(test)]
mod backend_only_tests {
    use super::CredentialManager;

    #[test]
    fn backend_only_keys_match_every_spelling_a_read_would_normalize() {
        assert!(CredentialManager::is_backend_only("network_proxy"));
        assert!(CredentialManager::is_backend_only(" NETWORK_PROXY "));
        // U+212A KELVIN SIGN lowercases to 'k', so a read of this spelling
        // hits the same entry. The guard must catch it too.
        assert!(CredentialManager::is_backend_only("networ\u{212A}_proxy"));
        assert!(CredentialManager::is_proxy_password("networ\u{212A}_proxy"));
        assert!(CredentialManager::is_backend_only(
            &crate::stt::azure_mai_streaming::ID.to_uppercase()
        ));
        // U+017F LATIN SMALL LETTER LONG S upper-cases to 'S', which a
        // case-insensitive Windows lookup treats as the stored 's'.
        assert!(CredentialManager::is_backend_only(
            &crate::stt::azure_mai_streaming::ID.replace('s', "\u{17F}")
        ));
        assert!(CredentialManager::is_backend_only("google_live"));
        assert!(CredentialManager::is_backend_only(" GOOGLE_LIVE "));
        assert!(!CredentialManager::is_write_protected("google_live"));
        assert!(!CredentialManager::is_backend_only("deepgram"));
    }

    #[test]
    fn the_export_folder_entry_is_refused_over_ipc_in_every_spelling() {
        let name = crate::export_file::FOLDER_KEY;
        assert!(name.bytes().all(|b| b.is_ascii_lowercase() || b == b'_'));
        for spelling in [
            name.to_string(),
            name.to_uppercase(),
            format!(" {name} "),
            name.replace('s', "\u{17F}"),
            name.replace('k', "\u{212A}"),
        ] {
            assert!(CredentialManager::is_backend_only(&spelling), "{spelling}");
            assert!(CredentialManager::is_write_protected(&spelling), "{spelling}");
        }
        assert!(!CredentialManager::is_write_protected("deepgram"));
        // the MAI key stays writable by its own settings
        assert!(!CredentialManager::is_write_protected(crate::stt::azure_mai_streaming::ID));
    }

    #[test]
    fn calendar_links_are_backend_only_in_every_spelling() {
        for slot in 0..crate::calendar::MAX_FEEDS {
            let name = crate::calendar::feed_key(slot);
            assert_eq!(CredentialManager::checked_name(&name).unwrap(), name, "the name fits the credential rules");
            for spelling in [name.clone(), name.to_uppercase(), format!(" {name} "), name.replace('c', "C")] {
                assert!(CredentialManager::is_backend_only(&spelling), "{spelling}");
                assert!(CredentialManager::is_write_protected(&spelling), "{spelling}");
            }
        }
        assert!(!CredentialManager::is_write_protected("calendar"));
    }

    #[test]
    fn credential_names_must_be_plain_ascii() {
        assert_eq!(CredentialManager::checked_name(" DeepGram ").unwrap(), "deepgram");
        assert!(CredentialManager::checked_name("azure_speech_region").is_ok());
        assert!(CredentialManager::checked_name("network_proxy\0xx").is_err());
        assert!(CredentialManager::checked_name("networ\u{212A}_proxy").is_err());
        assert!(CredentialManager::checked_name("a b").is_err());
        assert!(CredentialManager::checked_name("").is_err());
        let m = CredentialManager::new();
        assert!(m.get_key("network_proxy\0xx").is_err());
        assert!(m.has_key("bad\nname").is_err());
        assert!(!CredentialManager::is_proxy_password("openai"));
    }
}
