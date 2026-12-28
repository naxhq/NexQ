import { afterEach, describe, expect, it } from "vitest";
import { setLanguage } from "../i18n";
import type { STTProviderType } from "./types";
import cases from "./autoDetectCases.json";
import {
  FLUX_MULTI_LANGUAGES,
  COHERE_LANGUAGES,
  NEMOTRON_35_LANGUAGES,
  autoDetectModelFor,
  DEEPGRAM_MODEL_LABELS,
  WHISPER_MODEL_LABELS,
  STT_LANGUAGES,
  autoDetectProblem,
  cartesiaSupportsLanguage,
  sideLanguage,
  sideLanguageHint,
  supportsSTTAutoDetection,
} from "./sttLanguages";

/**
 * autoDetectCases.json is the provider/model table the Rust side checks too
 * (`supports_auto_language`, in src-tauri/src/commands/audio_commands.rs).
 */
const AUTO_DETECT_CASES = cases.cases as {
  provider: STTProviderType;
  model: string;
  supported: boolean;
  name?: string;
  whisperModel?: string;
}[];

describe("autoDetectCases.json (shared with Rust)", () => {
  it.each(AUTO_DETECT_CASES)("$provider / $model", ({ provider, model, supported, name, whisperModel }) => {
    expect(supportsSTTAutoDetection(provider, model)).toBe(supported);
    const problem = autoDetectProblem({ provider, localModel: model || undefined }, { deepgram: model }, "You");
    if (supported) {
      expect(problem).toBeNull();
    } else {
      expect(problem).not.toBeNull();
      // The refusal names a Whisper model by its label ("the base.en Whisper model"), any other provider by its name.
      const shown = whisperModel ? `the ${whisperModel} Whisper model` : name;
      expect(problem!.startsWith(`Auto-detect doesn't work with ${shown}, used for You. `)).toBe(true);
    }
  });
});

describe("model labels (shared with Rust)", () => {
  it("uses the labels in autoDetectCases.json", () => {
    expect(DEEPGRAM_MODEL_LABELS).toEqual(cases.deepgramLabels);
    expect(WHISPER_MODEL_LABELS).toEqual(cases.whisperLabels);
  });
});

describe("autoDetectProblem", () => {
  it("names the side, the provider and what to change", () => {
    expect(autoDetectProblem({ provider: "web_speech" }, {}, "You")).toBe(
      "Auto-detect doesn't work with Web Speech, used for You. " +
      "Choose Deepgram Nova-3, Parakeet TDT 0.6B v3, Groq Whisper or Whisper API for that side, or pick a language."
    );
    expect(autoDetectProblem({ provider: "deepgram" }, { deepgram: "nova-2" }, "Room")).toContain(
      "Deepgram Nova 2, used for Room"
    );
  });

  it("sends a failing Whisper model to a multilingual Whisper model, not to Whisper in general", () => {
    const problem = autoDetectProblem({ provider: "whisper_cpp", localModel: "ggml-distil-large-v3.bin" }, {}, "Them");
    expect(problem).toBe(
      "Auto-detect doesn't work with the Distil Large v3 Whisper model, used for Them. " +
      "Choose a multilingual Whisper model (Tiny, Base, Small, Medium or Large v3 Turbo), or pick a language."
    );
  });

  it("uses the model a side falls back to", () => {
    expect(autoDetectProblem({ provider: "whisper_cpp" }, { whisperCpp: "small" }, "You")).toBeNull();
    expect(autoDetectProblem({ provider: "parakeet_tdt" }, { parakeet: "parakeet-tdt-ctc-110m-int8" }, "You"))
      .toContain("Parakeet CTC 110M");
    // A Parakeet model name never leaks into another provider's check.
    expect(autoDetectProblem({ provider: "web_speech" }, { parakeet: "parakeet-tdt-0.6b-v3-int8" }, "You"))
      .toContain("Web Speech");
  });
});

describe("supportsSTTAutoDetection", () => {
  it("checks the selected model for model-dependent engines", () => {
    expect(supportsSTTAutoDetection("deepgram", "nova-3")).toBe(true);
    expect(supportsSTTAutoDetection("deepgram", "flux-general-multi")).toBe(true);
    expect(supportsSTTAutoDetection("deepgram", "flux-general-en")).toBe(false);
    expect(supportsSTTAutoDetection("whisper_cpp", "small")).toBe(true);
    expect(supportsSTTAutoDetection("whisper_cpp", "distil-large-v3")).toBe(false);
    expect(supportsSTTAutoDetection("parakeet_tdt", "parakeet-tdt-0.6b-v3-int8")).toBe(true);
    expect(supportsSTTAutoDetection("parakeet_tdt", "parakeet-tdt-ctc-110m-int8")).toBe(false);
    expect(supportsSTTAutoDetection("web_speech")).toBe(false);
  });
});

describe("cartesiaSupportsLanguage", () => {
  it("accepts the five languages ink-2 detects", () => {
    for (const lang of ["en-US", "en-GB", "fr-FR", "hi-IN", "ja-JP", "es-ES"]) {
      expect(cartesiaSupportsLanguage(lang)).toBe(true);
    }
  });

  it("rejects the other app languages", () => {
    const unsupported = STT_LANGUAGES.map((l) => l.value).filter(
      (v) => !["en", "fr", "hi", "ja", "es"].includes(v.split("-")[0])
    );
    expect(unsupported).toContain("ru-RU");
    expect(unsupported).toContain("uk-UA");
    expect(unsupported).toContain("vi-VN");
    for (const lang of unsupported) {
      expect(cartesiaSupportsLanguage(lang)).toBe(false);
    }
  });
});

describe("sideLanguage", () => {
  it("is the side's own language, else the shared one", () => {
    expect(sideLanguage({ language: "es-ES" }, "en-US")).toBe("es-ES");
    expect(sideLanguage({ language: "auto" }, "en-US")).toBe("auto");
    // A config saved before this setting has no language.
    expect(sideLanguage({}, "en-US")).toBe("en-US");
    expect(sideLanguage({ language: "" }, "fr-FR")).toBe("fr-FR");
    expect(sideLanguage({ language: "  " }, "fr-FR")).toBe("fr-FR");
    expect(sideLanguage(null, "de-DE")).toBe("de-DE");
    expect(sideLanguage({}, "auto")).toBe("auto");
  });
});

describe("sideLanguageHint", () => {
  const none = {};
  it("warns about Flux and Ukrainian, Cartesia languages, Parakeet CTC and Vietnamese", () => {
    expect(sideLanguageHint({ provider: "deepgram" }, "uk-UA", { deepgram: "flux-general-multi" })).toEqual({
      tone: "warning",
      text: "Switch from Flux to Nova-3 for Ukrainian transcription.",
    });
    expect(sideLanguageHint({ provider: "deepgram" }, "uk-UA", { deepgram: "nova-3" })).toBeNull();
    expect(sideLanguageHint({ provider: "cartesia" }, "de-DE", none)?.tone).toBe("warning");
    expect(sideLanguageHint({ provider: "cartesia" }, "es-ES", none)).toBeNull();
    expect(
      sideLanguageHint({ provider: "parakeet_tdt", localModel: "parakeet-tdt-ctc-110m-int8" }, "es-ES", none)?.text,
    ).toMatch(/English-only/);
    expect(
      sideLanguageHint({ provider: "parakeet_tdt", localModel: "parakeet-tdt-ctc-110m-int8" }, "en-GB", none),
    ).toBeNull();
    expect(sideLanguageHint({ provider: "parakeet_tdt" }, "vi-VN", none)?.text).toMatch(/Vietnamese/);
    expect(sideLanguageHint({ provider: "deepgram" }, "vi-VN", { deepgram: "nova-3" })?.tone).toBe("info");
  });

  it("warns when Parakeet TDT v3 isn't given one of the 25 languages on NVIDIA's model card", () => {
    const parakeet = { provider: "parakeet_tdt" as const };
    // In the app's list: English, Spanish, French, German, Italian, Portuguese, Dutch, Russian, Ukrainian, Polish, Czech, Swedish.
    for (const language of ["en-US", "en-GB", "es-ES", "fr-FR", "de-DE", "it-IT", "pt-BR", "nl-NL", "ru-RU", "uk-UA", "pl-PL", "cs-CZ", "sv-SE"]) {
      expect(sideLanguageHint(parakeet, language, none), language).toBeNull();
    }
    // Not on the card: Japanese, Chinese, Korean, Hindi, Arabic, Turkish.
    for (const language of ["ja-JP", "zh-CN", "ko-KR", "hi-IN", "ar-SA", "tr-TR"]) {
      expect(sideLanguageHint(parakeet, language, none)?.text, language).toMatch(/25 European languages/);
    }
    // The model the side runs decides; Vietnamese keeps its own wording.
    expect(sideLanguageHint(parakeet, "ja-JP", { parakeet: "parakeet-tdt-0.6b-v3-int8" })?.tone).toBe("warning");
    expect(sideLanguageHint(parakeet, "vi-VN", none)?.text).toMatch(/Vietnamese/);
    expect(
      sideLanguageHint({ ...parakeet, localModel: "parakeet-tdt-ctc-110m-int8" }, "ja-JP", none)?.text,
    ).toMatch(/English-only/);
  });

  it("treats Orukeet like Parakeet TDT v3: same 25 languages, named in the warning", () => {
    const orukeet = { provider: "parakeet_tdt" as const, localModel: "orukeet-v0.1.0-int8" };
    expect(sideLanguageHint(orukeet, "fr-FR", none)).toBeNull();
    expect(sideLanguageHint(orukeet, "ja-JP", none)?.text).toMatch(/^Orukeet transcribes 25 European languages/);
    expect(supportsSTTAutoDetection("parakeet_tdt", "orukeet-v0.1.0-int8")).toBe(true);
  });

  it("warns when Flux (English) is given another language, and Flux Multilingual isn't", () => {
    expect(sideLanguageHint({ provider: "deepgram" }, "es-ES", { deepgram: "flux-general-en" })?.text).toMatch(
      /English only/,
    );
    // Flux Multilingual is only suggested for the languages it takes (Spanish: yes, Ukrainian: no).
    expect(sideLanguageHint({ provider: "deepgram" }, "es-ES", { deepgram: "flux-general-en" })?.text).toMatch(
      /Flux Multilingual or Nova-3/,
    );
    expect(sideLanguageHint({ provider: "deepgram" }, "uk-UA", { deepgram: "flux-general-en" })?.text).toBe(
      "Flux transcribes English only. Switch to Nova-3 for this language.",
    );
    expect(sideLanguageHint({ provider: "deepgram" }, "en-GB", { deepgram: "flux-general-en" })).toBeNull();
    expect(sideLanguageHint({ provider: "deepgram" }, "es-ES", { deepgram: "flux-general-multi" })).toBeNull();
    // Flux Multilingual with one of the app's languages it doesn't take.
    expect(FLUX_MULTI_LANGUAGES).toEqual(["en", "es", "fr", "de", "hi", "ru", "pt", "ja", "it", "nl"]);
    for (const language of ["zh-CN", "ko-KR", "ar-SA", "tr-TR", "pl-PL", "cs-CZ", "sv-SE", "vi-VN"]) {
      expect(sideLanguageHint({ provider: "deepgram" }, language, { deepgram: "flux-general-multi" })?.text, language)
        .toBe("Flux Multilingual doesn't cover this language. Switch to Nova-3.");
    }
    for (const language of ["en-US", "fr-FR", "hi-IN", "ja-JP", "nl-NL"]) {
      expect(sideLanguageHint({ provider: "deepgram" }, language, { deepgram: "flux-general-multi" }), language).toBeNull();
    }
    expect(sideLanguageHint({ provider: "deepgram" }, "es-ES", { deepgram: "nova-3" })).toBeNull();
    // Auto-detect on Flux (English) is the Auto-detect refusal's business.
    expect(sideLanguageHint({ provider: "deepgram" }, "auto", { deepgram: "flux-general-en" })).toBeNull();
  });

  it("warns about English-only local models given another language", () => {
    expect(sideLanguageHint({ provider: "ort_streaming" }, "es-ES", none)?.text).toMatch(/This ORT Streaming model is English-only/);
    expect(sideLanguageHint({ provider: "ort_streaming" }, "en-GB", none)).toBeNull();
    expect(
      sideLanguageHint({ provider: "ort_streaming", localModel: "nemotron-speech-streaming-en-0.6b-560ms" }, "de-DE", none)?.text,
    ).toMatch(/English-only. Choose Nemotron 3\.5/);
    // Whisper.cpp: the models that can't detect the language are the English-only ones.
    expect(
      sideLanguageHint({ provider: "whisper_cpp", localModel: "base.en" }, "fr-FR", none)?.text,
    ).toMatch(/The base\.en Whisper model is English-only/);
    expect(sideLanguageHint({ provider: "whisper_cpp" }, "fr-FR", { whisperCpp: "ggml-distil-large-v3.bin" })?.text)
      .toMatch(/The Distil Large v3 Whisper model is English-only/);
    expect(sideLanguageHint({ provider: "whisper_cpp", localModel: "base.en" }, "en-US", none)).toBeNull();
    expect(sideLanguageHint({ provider: "whisper_cpp", localModel: "small" }, "fr-FR", none)).toBeNull();
    expect(sideLanguageHint({ provider: "whisper_cpp" }, "fr-FR", none)).toBeNull();
    // Sherpa-ONNX: only the English zipformers.
    expect(sideLanguageHint({ provider: "sherpa_onnx", localModel: "streaming-zipformer-en-20M" }, "de-DE", none)?.tone).toBe("warning");
    expect(sideLanguageHint({ provider: "sherpa_onnx" }, "de-DE", none)?.tone).toBe("warning");
    // The multi model is Chinese (zh-hans), not English; SenseVoice Small covers zh, en, ja, ko.
    const multi = { provider: "sherpa_onnx" as const, localModel: "streaming-zipformer-multi" };
    const senseVoice = { provider: "sherpa_onnx" as const, localModel: "sense-voice-small" };
    expect(sideLanguageHint(multi, "de-DE", none)?.text).toMatch(/Choose another provider/);
    expect(sideLanguageHint(multi, "en-US", none)?.tone).toBe("warning");
    expect(sideLanguageHint(multi, "ja-JP", none)?.text).toMatch(/Choose SenseVoice Small/);
    expect(sideLanguageHint(multi, "zh-CN", none)).toBeNull();
    expect(sideLanguageHint(senseVoice, "de-DE", none)?.text).toMatch(/Choose another provider/);
    expect(sideLanguageHint(senseVoice, "ja-JP", none)).toBeNull();
    for (const language of ["zh-CN", "en-GB", "ko-KR"]) expect(sideLanguageHint(senseVoice, language, none)).toBeNull();
    expect(sideLanguageHint({ provider: "sherpa_onnx", localModel: "streaming-zipformer-en-20M" }, "zh-CN", none)?.text)
      .toMatch(/Choose SenseVoice Small/);
    // A model this table doesn't know gets no hint.
    expect(sideLanguageHint({ provider: "sherpa_onnx", localModel: "some-new-model" }, "de-DE", none)).toBeNull();
    expect(sideLanguageHint({ provider: "sherpa_onnx", localModel: "streaming-zipformer-en-20M" }, "en-US", none)).toBeNull();
  });

  it("leaves Auto-detect to autoDetectProblem and fine pairs alone", () => {
    expect(sideLanguageHint({ provider: "cartesia" }, "auto", none)).toBeNull();
    expect(sideLanguageHint({ provider: "web_speech" }, "uk-UA", none)).toBeNull();
    expect(sideLanguageHint({ provider: "groq_whisper" }, "es-ES", none)).toBeNull();
  });
});

describe("Nemotron 3.5 ASR Streaming (ORT Streaming, many languages)", () => {
  const nemotron = { provider: "ort_streaming" as const, localModel: "nemotron-3.5-asr-streaming-0.6b-560ms" };

  it("can detect the language, unlike the English ORT Streaming models", () => {
    expect(supportsSTTAutoDetection("ort_streaming", "nemotron-3.5-asr-streaming-0.6b-560ms")).toBe(true);
    expect(supportsSTTAutoDetection("ort_streaming", "nemotron-speech-streaming-en-0.6b-560ms")).toBe(false);
    expect(supportsSTTAutoDetection("ort_streaming", "zipformer-en-20M")).toBe(false);
    expect(supportsSTTAutoDetection("ort_streaming", null)).toBe(false);
    expect(autoDetectProblem(nemotron, {}, "Them")).toBeNull();
  });

  it("takes the model from the side or from the active ORT Streaming model", () => {
    expect(autoDetectModelFor({ provider: "ort_streaming" }, { ortStreaming: "nemotron-3.5-asr-streaming-0.6b-560ms" }))
      .toBe("nemotron-3.5-asr-streaming-0.6b-560ms");
    expect(autoDetectModelFor({ provider: "ort_streaming", localModel: "zipformer-en-20M" }, { ortStreaming: "nemotron-3.5-asr-streaming-0.6b-560ms" }))
      .toBe("zipformer-en-20M");
    expect(autoDetectProblem({ provider: "ort_streaming" }, { ortStreaming: "nemotron-3.5-asr-streaming-0.6b-560ms" }, "You")).toBeNull();
    expect(autoDetectProblem({ provider: "ort_streaming" }, { ortStreaming: "zipformer-en-20M" }, "You")).not.toBeNull();
  });

  it("lists 28 languages and only warns about the others", () => {
    expect(NEMOTRON_35_LANGUAGES).toHaveLength(28);
    for (const language of ["es-ES", "pt-BR", "ja-JP", "zh-CN", "uk-UA", "vi-VN", "en-GB"]) {
      expect(sideLanguageHint(nemotron, language, {}), language).toBeNull();
    }
    expect(sideLanguageHint(nemotron, "he-IL", {})?.text).toMatch(/doesn't cover this language/);
    expect(sideLanguageHint(nemotron, "th-TH", {})?.tone).toBe("warning");
    expect(sideLanguageHint(nemotron, "auto", {})).toBeNull();
  });
});

describe("Cohere Transcribe 2 Nano (ORT Streaming, 14 languages)", () => {
  const cohere = { provider: "ort_streaming" as const, localModel: "cohere-transcribe-2.0-nano" };

  it("can detect the language", () => {
    expect(supportsSTTAutoDetection("ort_streaming", "cohere-transcribe-2.0-nano")).toBe(true);
    expect(autoDetectProblem(cohere, {}, "Them")).toBeNull();
    expect(sideLanguageHint(cohere, "auto", {})).toBeNull();
  });

  it("only warns about languages it doesn't cover", () => {
    expect(COHERE_LANGUAGES).toHaveLength(14);
    for (const language of ["en-GB", "fr-FR", "pt-BR", "zh-CN", "ja-JP", "vi-VN", "ar-SA"]) {
      expect(sideLanguageHint(cohere, language, {}), language).toBeNull();
    }
    for (const language of ["ru-RU", "uk-UA", "hi-IN", "tr-TR"]) {
      expect(sideLanguageHint(cohere, language, {})?.text, language).toMatch(/^Cohere Transcribe 2 Nano doesn't cover/);
    }
  });
});

describe("autoDetectProblem in the UI language", () => {
  afterEach(async () => {
    await setLanguage("en");
  });

  it("is in English by default, with the advice", () => {
    expect(autoDetectProblem({ provider: "azure_speech" }, {}, "You")).toBe(
      "Auto-detect doesn't work with Azure Speech, used for You. Choose Deepgram Nova-3, Parakeet TDT 0.6B v3, Groq Whisper or Whisper API for that side, or pick a language.",
    );
  });

  it("is in German, with the side label and advice from the catalog", async () => {
    await setLanguage("de");
    expect(autoDetectProblem({ provider: "azure_speech" }, {}, "Ich")).toBe(
      "Die automatische Erkennung funktioniert nicht mit Azure Speech (verwendet für „Ich“). Wählen Sie für diese Seite Deepgram Nova-3, Parakeet TDT 0.6B v3, Groq Whisper oder die Whisper-API aus, oder wählen Sie eine Sprache.",
    );
    expect(autoDetectProblem({ provider: "whisper_cpp", localModel: "ggml-base.en.bin" }, {}, "Andere")).toContain(
      "Wählen Sie ein mehrsprachiges Whisper-Modell",
    );
    expect(autoDetectProblem({ provider: "deepgram" }, { deepgram: "nova-2" }, "Andere")).toContain("Deepgram Nova 2");
  });

  it("is in Japanese, with the side label and advice from the catalog", async () => {
    await setLanguage("ja");
    expect(autoDetectProblem({ provider: "azure_speech" }, {}, "自分")).toBe(
      "Azure Speechでは自動検出を使用できません（自分用）。その側には、Deepgram Nova-3、Parakeet TDT 0.6B v3、Groq Whisper、Whisper APIのいずれかを選択するか、言語を選択してください。",
    );
    expect(autoDetectProblem({ provider: "azure_speech" }, {}, "自分", { advice: false })).toBe(
      "Azure Speechでは自動検出を使用できません（自分用）。",
    );
    expect(autoDetectProblem({ provider: "whisper_cpp", localModel: "ggml-base.en.bin" }, {}, "相手")).toContain("多言語のWhisperモデル");
  });

  it("is null for a provider that can detect the language", async () => {
    await setLanguage("de");
    expect(autoDetectProblem({ provider: "deepgram" }, { deepgram: "nova-3" }, "Ich")).toBeNull();
  });
});

it("GigaAM supports Russian and English, and warns about other languages", () => {
  const side = { provider: "gigaam" as const };
  for (const language of ["ru-RU", "en-US", "en-GB"]) {
    expect(sideLanguageHint(side, language, {})).toBeNull();
  }
  expect(sideLanguageHint(side, "de-DE", {})?.text).toMatch(/Russian and English/);
});
