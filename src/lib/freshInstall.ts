// A fresh install (no saved config at all) starts on this PC: Parakeet TDT 0.6B v3 (int8) on both
// sides. Nothing is downloaded or sent anywhere by this: both sides show "needs setup" (sttSetup.ts)
// until the model is downloaded, or the person picks another engine. A saved config never changes.
import type { MeetingAudioConfig } from "./types";

export const FRESH_INSTALL_ENGINE = "parakeet_tdt" as const;
/** 465 MB, 25 languages. */
export const FRESH_INSTALL_MODEL = "parakeet-tdt-0.6b-v3-int8";

/** The saved values that show a config exists. All absent: nothing was ever saved. */
export interface SavedMarkers {
  meetingAudioConfig: unknown;
  micDeviceId: unknown;
  systemDeviceId: unknown;
  sttProvider: unknown;
  llmProvider: unknown;
  firstRunCompleted: unknown;
}

/**
 * True when nothing marks a config as saved by some version. Older configs that lack
 * `meetingAudioConfig` (they have an AI provider, devices or a finished first run) are not fresh.
 */
export function isFreshInstall(saved: SavedMarkers): boolean {
  return (
    saved.meetingAudioConfig == null &&
    !saved.micDeviceId &&
    !saved.systemDeviceId &&
    saved.sttProvider == null &&
    saved.llmProvider == null &&
    saved.firstRunCompleted !== true
  );
}

/** Both sides on Parakeet; You on the default microphone, Them on the system sound. */
export function freshInstallAudioConfig(): MeetingAudioConfig {
  return {
    you: {
      role: "You",
      device_id: "default",
      is_input_device: true,
      stt_provider: FRESH_INSTALL_ENGINE,
      local_model_id: FRESH_INSTALL_MODEL,
    },
    them: {
      role: "Them",
      device_id: "default",
      is_input_device: false,
      stt_provider: FRESH_INSTALL_ENGINE,
      local_model_id: FRESH_INSTALL_MODEL,
    },
    recording_enabled: false,
    preset_name: null,
  };
}
