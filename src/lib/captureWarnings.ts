// The backend refuses Auto-detect for a side with a code (`stt.autoDetect.refused`,
// `stt.autoDetect.refusedWhisper`, `stt.autoDetect.refusedBoth`) and names the side or sides in its
// params (`side`, and `otherSide` when both are refused). The window decides by the code, and builds the
// sentences of a refused swap from the config, in the UI language, because the toast leaves out the
// advice (the settings screens say it).

import i18n from "../i18n";
import { useConfigStore } from "../stores/configStore";
import { backendCode, backendMessageOf } from "./backendMessage";
import type { MeetingAudioConfig } from "./types";
import { autoDetectProblem, type AutoDetectModels } from "./sttLanguages";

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

/** Is this the backend's refusal of Auto-detect for a side (or for both)? Decided by its code, not its words. */
export function isAutoDetectRefusal(err: unknown): boolean {
  return backendCode(err)?.startsWith("stt.autoDetect.refused") ?? false;
}

const isRustSide = (value: unknown): value is RustSide => value === "You" || value === "Them" || value === "Room";

/**
 * The refusal sentences of a refused swap (no advice), in the UI language, built from `config`: one
 * for each side the error names. A side the config now allows Auto-detect for has no sentence, so the
 * result can be empty (the caller then shows the error's own text).
 */
export function localizedRefusalSentences(
  err: unknown,
  config: MeetingAudioConfig,
  models: AutoDetectModels = currentAutoDetectModels(),
): string[] {
  const params = backendMessageOf(err)?.params ?? {};
  const sentences: string[] = [];
  for (const role of [params.side, params.otherSide]) {
    if (!isRustSide(role)) continue;
    const party = config[SIDE_KEY[role]];
    const side = { provider: party.stt_provider, localModel: party.local_model_id };
    const sentence = autoDetectProblem(side, models, i18n.t(SIDE_LABEL_KEY[role]), { advice: false });
    if (sentence) sentences.push(sentence);
  }
  return sentences;
}
