use serde::{Deserialize, Serialize};

/// Tray icon visual state. Frontend picks the highest-priority state
/// and sends it via IPC. Rust applies it without duplicate priority logic.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum TrayState {
    #[default]
    Idle,
    Recording,
    Muted,
    Stealth,
    AiProcessing,
    Indexing,
}

