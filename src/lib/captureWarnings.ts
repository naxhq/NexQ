// Rust words its Auto-detect refusals in English. The frontend knows which side and which
// provider they are about, so it builds the text again from the catalog, in the UI language.
// Only the two Auto-detect messages are rebuilt here; every other Rust warning stays as sent.

import i18n from "../i18n";
import { useConfigStore } from "../stores/configStore";
import type { MeetingAudioConfig } from "./types";
import {
  autoDetectNotTranscribed,
  autoDetectProblem,
  autoDetectRefusalSentences,
  type AutoDetectModels,
} from "./sttLanguages";

type RustSide = "You" | "Them" | "Room";

/** Sentences one after another: a space between them, except after a Japanese or Chinese full stop. */
export function joinSentences(parts: string[]): string {
  return parts.reduce((all, part) => (all === "" ? part : /[。！？]$/.test(all) ? all + part : `${all} ${part}`), "");
}

const SIDE_KEY: Record<RustSide, "you" | "them"> = { You: "you", Them: "them", Room: "them" };
const SIDE_LABEL_KEY: Record<RustSide, string> = {
  You: "audio:party.you",
  Them: "audio:party.them",
  Room: "audio:party.room",
};

/** The models a side falls back to when its own config doesn't name one, as Settings shows them. */
export function currentAutoDetectModels(): AutoDetectModels {
  const s = useConfigStore.getState();
  return {
    deepgram: s.deepgramConfig.model,
    whisperCpp: s.activeWhisperModel,
    parakeet: s.activeModelPerEngine.parakeet_tdt,
    ortStreaming: s.activeModelPerEngine.ort_streaming,
  };
}

/** "Auto-detect doesn't work with X, used for You." as Rust sends it: only the side is read from it. */
const REFUSED_SIDE = /used for (You|Them|Room)\.$/;

/**
 * The refusal sentences of a refused swap (no advice), in the UI language, built from `config`.
 * A sentence it can't rebuild (unknown side, or the config now allows Auto-detect) stays as Rust sent it.
 */
export function localizedRefusalSentences(
  message: string,
  config: MeetingAudioConfig,
  models: AutoDetectModels = currentAutoDetectModels(),
): string[] {
  return autoDetectRefusalSentences(message).map((sentence) => {
    const role = REFUSED_SIDE.exec(sentence)?.[1] as RustSide | undefined;
    if (!role) return sentence;
    const party = config[SIDE_KEY[role]];
    const side = { provider: party.stt_provider, localModel: party.local_model_id };
    return autoDetectProblem(side, models, i18n.t(SIDE_LABEL_KEY[role]), { advice: false }) ?? sentence;
  });
}

/** One sentence of Rust's meeting-start toast: "<side> won't be transcribed: <provider> can't detect the language. ..." */
const NOT_TRANSCRIBED =
  /(You|Them|Room) won't be transcribed: .+? can't detect the language\. Change it in Audio & Devices or pick a language\.( ?)/g;

/**
 * A capture warning with Rust's start-of-meeting Auto-detect sentences put into the UI language.
 * Anything else (other Rust warnings, text the frontend already built) is returned untouched, so
 * translated text is never run through this twice.
 */
export function localizeCaptureWarning(
  message: string,
  config: MeetingAudioConfig | null = useConfigStore.getState().meetingAudioConfig,
  models: AutoDetectModels = currentAutoDetectModels(),
): string {
  if (!config) return message;
  return message.replace(NOT_TRANSCRIBED, (sentence, role: RustSide, space: string) => {
    const party = config[SIDE_KEY[role]];
    const side = { provider: party.stt_provider, localModel: party.local_model_id };
    const text = autoDetectNotTranscribed(side, models, i18n.t(SIDE_LABEL_KEY[role]));
    return text === null ? sentence : /[。！？]$/.test(text) ? text : text + space;
  });
}
