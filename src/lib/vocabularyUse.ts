// What each side of a meeting does with the Vocabulary, in a form the page can print ("Them: Deepgram
// Nova-3, 37 keyterms"). Pure: the page passes the saved providers and the usage the backend counted.

import i18n from "../i18n";
import type { STTProviderType, VocabularyUsage } from "./types";
import { DEEPGRAM_MAX_KEYTERMS, WHISPER_PROMPT_TOKENS } from "./vocabulary";

/** One side's line: a translation key under "vocabulary:used.*" and its values. */
export interface SideUse {
  key:
    | "used.deepgram"
    | "used.deepgramNoList"
    | "used.whisper"
    | "used.noList"
    | "used.spelled"
    | "used.notTranscribed";
  values: Record<string, string | number>;
}

/** The names people know the engines by. */
const ENGINE_NAMES: Record<STTProviderType, string> = {
  get whisper_cpp() {
    return i18n.t("vocabulary:engine.whisperLocal");
  },
  deepgram: "Deepgram",
  whisper_api: "Whisper (OpenAI-compatible)",
  azure_speech: "Azure Speech",
  azure_mai_streaming: "Azure MAI Transcribe",
  groq_whisper: "Groq Whisper",
  cartesia: "Cartesia",
  web_speech: "Web Speech",
  get sherpa_onnx() {
    return i18n.t("vocabulary:engine.zipformerLocal");
  },
  get ort_streaming() {
    return i18n.t("vocabulary:engine.nemotronLocal");
  },
  windows_native: "Windows Speech",
  parakeet_tdt: "Parakeet",
  gigaam: "GigaAM",
};

/** "nova-3" is Nova-3, "flux-general-en" is Flux. */
export function deepgramModelName(model: string): string {
  if (model.startsWith("flux")) return "Flux";
  const nova = /^nova-(\d+)/.exec(model);
  return nova ? `Nova-${nova[1]}` : model;
}

/** Providers that send the list to the engine as a Whisper-style prompt. */
const PROMPT_PROVIDERS: readonly STTProviderType[] = ["groq_whisper", "whisper_api", "whisper_cpp"];

/** Local models that take no list: the backend spells the terms right in their text (stt/spelling.rs). */
const SPELLED_PROVIDERS: readonly STTProviderType[] = ["parakeet_tdt", "ort_streaming", "sherpa_onnx", "gigaam"];

/**
 * What a side's engine does with the list. `usage` is what the backend counted for the list being
 * looked at (null while it loads or when it can't be read).
 */
export function sideUse(provider: STTProviderType, deepgramModel: string, usage: VocabularyUsage | null): SideUse {
  const engine = ENGINE_NAMES[provider] ?? provider;
  if (provider === "deepgram") {
    const model = deepgramModelName(deepgramModel);
    if (usage && !usage.deepgram_model_supported) {
      return { key: "used.deepgramNoList", values: { engine: `${engine} ${model}` } };
    }
    return { key: "used.deepgram", values: { engine: `${engine} ${model}`, count: usage?.deepgram ?? 0, max: DEEPGRAM_MAX_KEYTERMS } };
  }
  if (PROMPT_PROVIDERS.includes(provider)) {
    return { key: "used.whisper", values: { engine, n: usage?.whisper ?? 0, total: usage?.total ?? 0, tokens: WHISPER_PROMPT_TOKENS } };
  }
  if (SPELLED_PROVIDERS.includes(provider)) return { key: "used.spelled", values: { engine } };
  return { key: "used.noList", values: { engine } };
}

/** The two lines of "Used now". In an in-person meeting only the room is transcribed, by Them's engine. */
export function usedNow(
  config: { you: { stt_provider: STTProviderType }; them: { stt_provider: STTProviderType } } | null,
  deepgramModel: string,
  usage: VocabularyUsage | null,
  /** The meeting store's mode, through `skipYouStt` (the saved setup does not carry it). */
  inPerson = false,
): { side: "you" | "them" | "room"; use: SideUse }[] {
  // Before the saved setup has loaded there is nothing to say about the engines.
  if (!config) return [];
  return [
    { side: "you", use: inPerson ? { key: "used.notTranscribed", values: {} } : sideUse(config.you.stt_provider, deepgramModel, usage) },
    { side: inPerson ? "room" : "them", use: sideUse(config.them.stt_provider, deepgramModel, usage) },
  ];
}
