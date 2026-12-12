// A fresh install (no saved config at all) starts on this PC: Parakeet TDT 0.6B v3 (int8) on both
// sides. Nothing is downloaded or sent anywhere by this: both sides show "needs setup" (sttSetup.ts)
// until the model is downloaded, or the person picks another engine. A saved config never changes.
import type { MeetingAudioConfig, STTProviderType } from "./types";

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
export function freshInstallAudioConfig(devices: { micDeviceId?: string | null; systemDeviceId?: string | null; recordingEnabled?: boolean } = {}): MeetingAudioConfig {
  return {
    you: {
      role: "You",
      device_id: devices.micDeviceId || "default",
      is_input_device: true,
      stt_provider: FRESH_INSTALL_ENGINE,
      local_model_id: FRESH_INSTALL_MODEL,
    },
    them: {
      role: "Them",
      device_id: devices.systemDeviceId || "default",
      is_input_device: false,
      stt_provider: FRESH_INSTALL_ENGINE,
      local_model_id: FRESH_INSTALL_MODEL,
    },
    recording_enabled: devices.recordingEnabled ?? false,
    preset_name: null,
  };
}

const KNOWN_ENGINES: readonly STTProviderType[] = [
  "whisper_cpp", "deepgram", "whisper_api", "azure_speech", "azure_mai_streaming", "groq_whisper",
  "cartesia", "web_speech", "sherpa_onnx", "ort_streaming", "windows_native", "parakeet_tdt", "gigaam",
];
const MIC_ONLY_ENGINES: readonly STTProviderType[] = ["web_speech", "windows_native"];
export const DEFAULT_MODEL_FOR_ENGINE: Partial<Record<STTProviderType, string>> = {
  gigaam: "gigaam-v4-stream-int8",
  sherpa_onnx: "streaming-zipformer-en-20M",
  ort_streaming: "zipformer-en-20M",
  parakeet_tdt: FRESH_INSTALL_MODEL,
};

/**
 * A config saved with devices but no audio config (the oldest layout). It keeps the saved devices. Each side
 * keeps the saved top-level engine when that engine can run on that side (Them never takes Web Speech or
 * Windows Speech: they only hear a microphone), else it starts on this PC (Parakeet). Never an online engine
 * the person did not pick.
 */
export function legacyDeviceAudioConfig(saved: {
  micDeviceId?: string | null;
  systemDeviceId?: string | null;
  sttProvider?: unknown;
  recordingEnabled?: boolean | null;
}): MeetingAudioConfig {
  const base = freshInstallAudioConfig({
    micDeviceId: saved.micDeviceId,
    systemDeviceId: saved.systemDeviceId,
    recordingEnabled: saved.recordingEnabled ?? false,
  });
  const provider = KNOWN_ENGINES.find((p) => p === saved.sttProvider);
  if (!provider) return base;
  const model = DEFAULT_MODEL_FOR_ENGINE[provider];
  const side = (party: MeetingAudioConfig["you"], allowed: boolean) =>
    allowed ? { ...party, stt_provider: provider, local_model_id: model } : party;
  return {
    ...base,
    you: side(base.you, true),
    them: side(base.them, !MIC_ONLY_ENGINES.includes(provider)),
  };
}

/**
 * A saved config can name an engine this platform can't run: Windows Speech on macOS or Linux, Web Speech
 * on Linux (3.6.0 offered both, so a config saved there may hold them). Each such engine, in the audio
 * config (either side), in the saved top-level provider and in the custom presets, becomes the engine a
 * fresh install starts on (Parakeet on this PC; "needs setup" until its model is downloaded). Everything
 * else in the config stays. `changed` says whether anything moved, so the caller saves and tells once.
 */
export function withoutUnrunnableEngines(
  saved: {
    meetingAudioConfig: MeetingAudioConfig | null;
    customPresets: MeetingAudioConfig[] | undefined;
    sttProvider: STTProviderType | undefined;
  },
  offered: (provider: STTProviderType) => boolean,
): {
  meetingAudioConfig: MeetingAudioConfig | null;
  customPresets: MeetingAudioConfig[] | undefined;
  sttProvider: STTProviderType | undefined;
  changed: boolean;
} {
  let changed = false;
  const fixConfig = (config: MeetingAudioConfig): MeetingAudioConfig => {
    let moved = false;
    const side = (party: MeetingAudioConfig["you"]): MeetingAudioConfig["you"] => {
      if (!party || offered(party.stt_provider)) return party;
      moved = true;
      return { ...party, stt_provider: FRESH_INSTALL_ENGINE, local_model_id: FRESH_INSTALL_MODEL };
    };
    const fixed = { ...config, you: side(config.you), them: side(config.them) };
    if (!moved) return config;
    changed = true;
    // It no longer is the preset it was saved as.
    return { ...fixed, preset_name: null };
  };
  const meetingAudioConfig = saved.meetingAudioConfig ? fixConfig(saved.meetingAudioConfig) : saved.meetingAudioConfig;
  const customPresets = Array.isArray(saved.customPresets) ? saved.customPresets.map(fixConfig) : saved.customPresets;
  let sttProvider = saved.sttProvider;
  if (sttProvider && !offered(sttProvider)) {
    sttProvider = FRESH_INSTALL_ENGINE;
    changed = true;
  }
  return { meetingAudioConfig, customPresets, sttProvider, changed };
}
