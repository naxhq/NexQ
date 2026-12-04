import { afterEach, describe, expect, it } from "vitest";
import { setLanguage } from "../i18n";
import { BackendError, backendTextNow } from "./backendMessage";
import type { MeetingAudioConfig } from "./types";
import { isAutoDetectRefusal, localizedRefusalSentences } from "./captureWarnings";

const config: MeetingAudioConfig = {
  you: { role: "You", device_id: "default", is_input_device: true, stt_provider: "azure_speech" },
  them: { role: "Them", device_id: "default", is_input_device: false, stt_provider: "deepgram" },
  recording_enabled: true,
  preset_name: null,
};
const models = { deepgram: "nova-2" };

// What Rust sends when a swap is refused: a code and the side, or both sides.
const refusedYou = new BackendError({
  code: "stt.autoDetect.refused",
  params: { name: "Azure Speech", side: "You" },
  message: "Auto-detect doesn't work with Azure Speech, used for You. Choose Deepgram Nova-3, Parakeet TDT 0.6B v3, Groq Whisper or Whisper API for that side, or pick a language.",
});
const refusedBoth = new BackendError({
  code: "stt.autoDetect.refusedBoth",
  params: { side: "You", otherSide: "Room" },
  message: "Auto-detect doesn't work with the speech-to-text providers chosen for You and Room.",
});

describe("a capture warning of the backend", () => {
  it("is the English text for a code the catalog does not know yet, and a plain string as it is", () => {
    // Start of a meeting with a side that can't detect the language.
    const started = {
      code: "stt.autoDetect.notTranscribed",
      params: { name: "Azure Speech", side: "You" },
      message: "You won't be transcribed: Azure Speech can't detect the language. Change it in Audio & Devices or pick a language.",
    };
    expect(backendTextNow(started)).toContain("won't be transcribed");
    expect(backendTextNow("The recording stopped: the disk is full.")).toBe("The recording stopped: the disk is full.");
  });
});

describe("telling a refusal of Auto-detect", () => {
  it("goes by the code, not by the words", () => {
    expect(isAutoDetectRefusal(refusedYou)).toBe(true);
    expect(isAutoDetectRefusal(refusedBoth)).toBe(true);
    expect(isAutoDetectRefusal(new BackendError({ code: "audio.alreadyCapturing", params: {}, message: "NexQ is already capturing audio." }))).toBe(false);
    // The words alone are not enough.
    expect(isAutoDetectRefusal(new Error("Auto-detect doesn't work with Azure Speech, used for You."))).toBe(false);
    expect(isAutoDetectRefusal("Auto-detect doesn't work with Azure Speech, used for You.")).toBe(false);
  });
});

describe("refusal sentences of a refused swap", () => {
  afterEach(async () => {
    await setLanguage("en");
  });

  it("are built from the config for the side the error names, without the advice", () => {
    expect(localizedRefusalSentences(refusedYou, config, models)).toEqual([
      "Auto-detect doesn't work with Azure Speech, used for You.",
    ]);
  });

  it("name both sides when both are refused", () => {
    expect(localizedRefusalSentences(refusedBoth, config, models)).toEqual([
      "Auto-detect doesn't work with Azure Speech, used for You.",
      "Auto-detect doesn't work with Deepgram Nova 2, used for Room.",
    ]);
  });

  it("are rebuilt in Japanese with the Room label", async () => {
    await setLanguage("ja");
    expect(localizedRefusalSentences(refusedBoth, config, models)).toEqual([
      "Azure Speechでは自動検出を使用できません（自分用）。",
      "Deepgram Nova 2では自動検出を使用できません（会場用）。",
    ]);
  });

  it("are none when the config now allows Auto-detect, or the error names no side", () => {
    const fixed = { ...config, you: { ...config.you, stt_provider: "groq_whisper" as const } };
    expect(localizedRefusalSentences(refusedYou, fixed, models)).toEqual([]);
    expect(localizedRefusalSentences(new Error("boom"), config, models)).toEqual([]);
  });
});
