#[cfg(target_os = "windows")]
mod windows_cred;

#[cfg(target_os = "macos")]
mod macos_keychain;

#[cfg(all(not(target_os = "windows"), not(target_os = "macos")))]
mod fallback_cred;

#[cfg(target_os = "windows")]
use self::windows_cred as backend;

#[cfg(target_os = "macos")]
use self::macos_keychain as backend;

#[cfg(all(not(target_os = "windows"), not(target_os = "macos")))]
use self::fallback_cred as backend;

/// Credential manager for secure API key storage.
/// Delegates to the platform-specific credential backend
/// (Windows Credential Manager, macOS Keychain, or a stub on other platforms).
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
        let provider = Self::normalize_provider(provider);
        backend::credential_write(&provider, key)
    }

    /// Retrieve an API key for the given provider. Returns None if not stored.
    pub fn get_key(&self, provider: &str) -> Result<Option<String>, String> {
        let provider = Self::normalize_provider(provider);
        backend::credential_read(&provider)
    }

    /// Delete the API key for the given provider.
    pub fn delete_key(&self, provider: &str) -> Result<(), String> {
        let provider = Self::normalize_provider(provider);
        backend::credential_delete(&provider)
    }

    /// Check whether an API key exists for the given provider.
    pub fn has_key(&self, provider: &str) -> Result<bool, String> {
        let provider = Self::normalize_provider(provider);
        let key = backend::credential_read(&provider)?;
        Ok(key.is_some())
    }

    /// True when `provider` names a key only the backend may read (after the
    /// same normalization every read applies, so look-alike spellings match).
    pub fn is_backend_only(provider: &str) -> bool {
        Self::matches_reserved(provider, crate::stt::azure_mai_streaming::ID)
            || Self::matches_reserved(provider, crate::net::PASSWORD_KEY)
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
        ]
        .iter()
        .any(|form| *form == reserved)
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
        assert!(!CredentialManager::is_backend_only("deepgram"));
        assert!(!CredentialManager::is_proxy_password("openai"));
    }
}
