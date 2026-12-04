import i18n from "../i18n";
import type { STTProviderType } from "./types";

/**
 * Where an engine runs and what it needs. Every picker groups by this.
 * device: on this computer. builtin: comes with the system, no key, but the audio goes online.
 * cloud: an online service that needs a key.
 */
export type SttGroupId = "device" | "builtin" | "cloud";

export const STT_GROUPS: { id: SttGroupId }[] = [{ id: "device" }, { id: "builtin" }, { id: "cloud" }];

/** The heading of a group in the engine pickers ("On this computer", "Built-in · online", "Cloud"). */
export const sttGroupMenuLabel = (id: SttGroupId): string => i18n.t(`audio:group.${id}.menu`);

const DEVICE: readonly STTProviderType[] = ["gigaam", "sherpa_onnx", "ort_streaming", "whisper_cpp", "parakeet_tdt"];
const BUILTIN: readonly STTProviderType[] = ["web_speech", "windows_native"];

export function sttGroup(provider: STTProviderType): SttGroupId {
  if (DEVICE.includes(provider)) return "device";
  if (BUILTIN.includes(provider)) return "builtin";
  return "cloud";
}
