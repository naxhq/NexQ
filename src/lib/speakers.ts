// "Speakers": one setting for telling the people on the other side apart (3.4.0).
//
// It replaces two switches that did not agree: `diarizationEnabled` (a frontend-only flag) and
// Deepgram's `diarize`. `deepgramConfig.diarize` stays on the wire because the backend reads it, but it
// is derived from this setting and never edited on its own. The backend only applies it to Them and the
// Room, never to You (stt/deepgram.rs `diarize_active`).
import type { DeepgramConfig, MeetingAudioConfig, SpeakersSetting } from "./types";

/** Off until the person turns it on: telling speakers apart is opt-in. */
export const DEFAULT_SPEAKERS: SpeakersSetting = { enabled: false, localOnly: false, recognizePeople: false };

/** A saved value read as a setting; `null` when there is none (a config saved before 3.4.0). */
export function readSpeakers(value: unknown): SpeakersSetting | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Partial<SpeakersSetting>;
  // `recognizePeople` came with 3.5.0: a config saved before it reads as off.
  return { enabled: v.enabled === true, localOnly: v.localOnly === true, recognizePeople: v.recognizePeople === true };
}

/**
 * What `deepgramConfig.diarize` has to be for this setting: on when speakers are on and the person did not
 * ask for "Only on this PC". Deepgram's own diarization is never asked for when everything stays local.
 */
export function deepgramDiarizeFor(speakers: SpeakersSetting): boolean {
  return speakers.enabled && !speakers.localOnly;
}

/** The Deepgram config with `diarize` derived from the setting (the only way `diarize` changes). */
export function withDerivedDiarize(config: DeepgramConfig, speakers: SpeakersSetting): DeepgramConfig {
  const diarize = deepgramDiarizeFor(speakers);
  return config.diarize === diarize ? config : { ...config, diarize };
}

/** Deepgram Nova tells voices apart; Flux (turn detection) does not. */
export function isDeepgramNova(model: string | undefined): boolean {
  return !(model ?? "nova-3").toLowerCase().startsWith("flux");
}

/**
 * The setting for a config saved before 3.4.0: on when the side that is diarized (Them, or the Room in
 * person; never You) uses Deepgram Nova and the saved `diarize` was on, else off. `deepgram` absent means
 * the defaults the backend was running with (Nova-3, diarize on).
 */
export function migrateSpeakers(
  deepgram: Partial<DeepgramConfig> | null | undefined,
  audio: MeetingAudioConfig | null | undefined,
): SpeakersSetting {
  const themUsesNova = audio?.them?.stt_provider === "deepgram" && isDeepgramNova(deepgram?.model);
  const diarize = deepgram?.diarize ?? true;
  return { enabled: themUsesNova && diarize === true, localOnly: false, recognizePeople: false };
}

/**
 * Deepgram's own speaker numbers and the voice model on this PC are never used on the same side (no fusion:
 * there is no measured gain live). After the meeting the voices do check Deepgram's lines, see
 * `src-tauri/src/diarize/voice_check.rs`. Set to true only to bring the combined naming back; the backend still has it.
 */
export const FUSE_WITH_DEEPGRAM = false;

/**
 * Whether the backend runs the voice model on this PC for the Them / Room side: speakers are on and either
 * the person asked for "Only on this PC" or the side's engine can't do it itself (anything but Deepgram Nova).
 * This is the only switch the backend gets; `speakers` is the only saved setting behind it.
 */
export function localDiarizationWanted(
  speakers: SpeakersSetting,
  provider: string | null | undefined,
  deepgramModel: string | undefined,
): boolean {
  if (!speakers.enabled) return false;
  if (FUSE_WITH_DEEPGRAM || speakers.localOnly) return true;
  return !(provider === "deepgram" && isDeepgramNova(deepgramModel));
}

/**
 * Whether the backend keeps voice signatures and names returning voices: speakers are on and the person
 * turned "Recognize people I've named" on. It never runs while speakers are off.
 */
export function speakerMemoryWanted(speakers: SpeakersSetting): boolean {
  return speakers.enabled && speakers.recognizePeople;
}
