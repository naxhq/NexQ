//! Credential backend stub for platforms without a native secret store.
//! NexQ targets Windows (Credential Manager), macOS (Keychain) and Linux
//! (Secret Service).

const UNSUPPORTED: &str = "No credential backend is available on this platform";

pub fn credential_write(_provider: &str, _key: &str) -> Result<(), String> {
    Err(UNSUPPORTED.to_string())
}

pub fn credential_read(_provider: &str) -> Result<Option<String>, String> {
    Err(UNSUPPORTED.to_string())
}

pub fn credential_delete(_provider: &str) -> Result<(), String> {
    Err(UNSUPPORTED.to_string())
}
