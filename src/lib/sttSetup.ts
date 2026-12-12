// Whether each side's saved speech engine can run right now, and what is missing.
//
// Loading a config never changes a side's engine: a choice that cannot run is kept and
// shown as "needs setup", and the meeting does not start on it (see startMeetingFlow).
// Nothing here ever picks another engine, least of all an online one.
import i18n, { formatList } from "../i18n";
import { DEFAULT_MODEL_FOR_ENGINE } from "./freshInstall";
import type { AudioMode, LocalSTTEngineInfo, MeetingAudioConfig, PartyAudioConfig, STTProviderType } from "./types";

/** Engines that need a downloaded model on this computer. */
export const MODEL_ENGINES: readonly STTProviderType[] = ["gigaam", "sherpa_onnx", "ort_streaming", "whisper_cpp", "parakeet_tdt"];

/** Web Speech and Windows Speech listen to the system microphone: one side at a time, never the other side's audio. */
export const EXCLUSIVE_ENGINES: readonly STTProviderType[] = ["web_speech", "windows_native"];

export type SttSide = "you" | "them";

export type SttSetupReason = "model" | "microphone_only" | "shared_microphone";

export interface SttSetupIssue {
  side: SttSide;
  reason: SttSetupReason;
  /** Short, for a chip tooltip or a settings badge. */
  short: string;
}

export type SttSetupIssues = Partial<Record<SttSide, SttSetupIssue>>;

/** What the person is told when Start is refused. */
export const sttSetupBlockMessage = (): string => i18n.t("audio:setup.block");
export const sttSetupShort = (): string => i18n.t("audio:setup.short");

const sideName = (side: SttSide): string => i18n.t(`audio:party.${side}`);

/** Whether an engine's model is on this computer. `null` engines (not loaded yet) never raise an issue. */
export function modelReady(engines: LocalSTTEngineInfo[] | null, engine: string, modelId?: string): boolean {
  if (!engines || engines.length === 0) return true;
  const info = engines.find((e) => e.engine === engine);
  if (!info) return false;
  return info.models.some((m) => !m.id.startsWith("binary-") && m.is_downloaded && (!modelId || m.id === modelId));
}

function issueFor(
  side: SttSide,
  party: PartyAudioConfig,
  other: PartyAudioConfig,
  engines: LocalSTTEngineInfo[] | null,
  runsBoth: boolean,
): SttSetupIssue | null {
  const provider = party.stt_provider;
  const selected = provider === "gigaam"
    ? (party.local_model_id?.startsWith("gigaam-") ? party.local_model_id : DEFAULT_MODEL_FOR_ENGINE.gigaam)
    : undefined;
  if (MODEL_ENGINES.includes(provider) && !modelReady(engines, provider, selected)) {
    return { side, reason: "model", short: i18n.t("audio:setup.model") };
  }
  if (EXCLUSIVE_ENGINES.includes(provider)) {
    if (!party.is_input_device) {
      return { side, reason: "microphone_only", short: i18n.t("audio:setup.microphoneOnly") };
    }
    // The first side keeps the shared microphone engine; the other has to choose again.
    if (runsBoth && side === "them" && EXCLUSIVE_ENGINES.includes(other.stt_provider)) {
      return { side, reason: "shared_microphone", short: i18n.t("audio:setup.sharedMicrophone") };
    }
  }
  return null;
}

/**
 * The sides that cannot run as saved. In-person meetings use one side only (the room), so
 * You is not checked there.
 */
export function sttSetupIssues(
  config: MeetingAudioConfig | null | undefined,
  engines: LocalSTTEngineInfo[] | null,
  audioMode: AudioMode = "online",
): SttSetupIssues {
  if (!config) return {};
  const runsBoth = audioMode !== "in_person";
  const issues: SttSetupIssues = {};
  if (runsBoth) {
    const you = issueFor("you", config.you, config.them, engines, runsBoth);
    if (you) issues.you = you;
  }
  const them = issueFor("them", config.them, config.you, engines, runsBoth);
  if (them) issues.them = them;
  return issues;
}

/** The refusal shown at Start, naming the sides that need setup. */
export function sttSetupBlockText(issues: SttSetupIssues, audioMode: AudioMode = "online"): string {
  const sides = (Object.keys(issues) as SttSide[]).map((s) => (audioMode === "in_person" ? i18n.t("audio:party.room") : sideName(s)));
  if (sides.length === 0) return sttSetupBlockMessage();
  return i18n.t("audio:setup.blockFor", { who: formatList(sides), message: sttSetupBlockMessage() });
}

/** Error thrown by startMeetingFlow when a side cannot run; it has already told the person. */
export class SttSetupBlockedError extends Error {
  readonly issues: SttSetupIssues;
  constructor(issues: SttSetupIssues, audioMode: AudioMode = "online") {
    super(sttSetupBlockText(issues, audioMode));
    this.name = "SttSetupBlockedError";
    this.issues = issues;
  }
}
