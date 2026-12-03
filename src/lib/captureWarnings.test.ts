import { afterEach, describe, expect, it } from "vitest";
import { setLanguage } from "../i18n";
import type { MeetingAudioConfig } from "./types";
import { localizeCaptureWarning, localizedRefusalSentences } from "./captureWarnings";

const config: MeetingAudioConfig = {
  you: { role: "You", device_id: "default", is_input_device: true, stt_provider: "azure_speech" },
  them: { role: "Them", device_id: "default", is_input_device: false, stt_provider: "deepgram" },
  recording_enabled: true,
  preset_name: null,
};
const models = { deepgram: "nova-2" };

// What Rust sends when a meeting starts with a side that can't detect the language.
const START_YOU =
  "You won't be transcribed: Azure Speech can't detect the language. Change it in Audio & Devices or pick a language.";
const START_THEM =
  "Them won't be transcribed: Deepgram Nova 2 can't detect the language. Change it in Audio & Devices or pick a language.";
const START_ROOM = START_THEM.replace("Them", "Room");

describe("meeting-start Auto-detect refusal", () => {
  afterEach(async () => {
    await setLanguage("en");
  });

  it("is word for word what Rust sent, in English", () => {
    expect(localizeCaptureWarning(START_YOU, config, models)).toBe(START_YOU);
    expect(localizeCaptureWarning(`${START_YOU} ${START_THEM}`, config, models)).toBe(`${START_YOU} ${START_THEM}`);
    expect(localizeCaptureWarning(START_ROOM, config, models)).toBe(START_ROOM);
  });

  it("is built from the catalog in German, a sentence per side", async () => {
    await setLanguage("de");
    expect(localizeCaptureWarning(`${START_YOU} ${START_THEM}`, config, models)).toBe(
      "Die Seite „Ich“ wird nicht transkribiert: Azure Speech kann die Sprache nicht erkennen. Ändern Sie das unter „Audio und Geräte“ oder wählen Sie eine Sprache. " +
        "Die Seite „Andere“ wird nicht transkribiert: Deepgram Nova 2 kann die Sprache nicht erkennen. Ändern Sie das unter „Audio und Geräte“ oder wählen Sie eine Sprache.",
    );
    expect(localizeCaptureWarning(START_ROOM, config, models)).toContain("Die Seite „Raum“");
  });

  it("is built from the catalog in Japanese", async () => {
    await setLanguage("ja");
    expect(localizeCaptureWarning(START_YOU, config, models)).toBe(
      "自分は文字起こしされません。Azure Speechでは言語を検出できません。「音声とデバイス」で変更するか、言語を選択してください。",
    );
    expect(localizeCaptureWarning(START_ROOM, config, models)).toContain("会場は文字起こしされません。");
    // No space after a Japanese full stop.
    expect(localizeCaptureWarning(`${START_YOU} ${START_THEM}`, config, models)).toBe(
      "自分は文字起こしされません。Azure Speechでは言語を検出できません。「音声とデバイス」で変更するか、言語を選択してください。" +
        "相手は文字起こしされません。Deepgram Nova 2では言語を検出できません。「音声とデバイス」で変更するか、言語を選択してください。",
    );
  });

  it("leaves other warnings, translated text and a missing config as they are", async () => {
    await setLanguage("de");
    const other = "The recording stopped: the disk is full.";
    expect(localizeCaptureWarning(other, config, models)).toBe(other);
    const already = "Die automatische Erkennung funktioniert nicht mit Azure Speech (verwendet für Ich).";
    expect(localizeCaptureWarning(already, config, models)).toBe(already);
    expect(localizeCaptureWarning(START_YOU, null, models)).toBe(START_YOU);
    // The config now allows Auto-detect for that side: Rust's sentence is better than none.
    const fixed = { ...config, you: { ...config.you, stt_provider: "groq_whisper" as const } };
    expect(localizeCaptureWarning(START_YOU, fixed, models)).toBe(START_YOU);
  });
});

describe("refusal sentences of a refused swap", () => {
  afterEach(async () => {
    await setLanguage("en");
  });

  const rust =
    "Auto-detect doesn't work with Azure Speech, used for You. Auto-detect doesn't work with Deepgram Nova 2, used for Room. Choose Deepgram Nova-3, or pick a language.";

  it("keep Rust's English wording and leave out the advice", () => {
    expect(localizedRefusalSentences(rust, config, models)).toEqual([
      "Auto-detect doesn't work with Azure Speech, used for You.",
      "Auto-detect doesn't work with Deepgram Nova 2, used for Room.",
    ]);
  });

  it("are rebuilt in Japanese with the Room label", async () => {
    await setLanguage("ja");
    expect(localizedRefusalSentences(rust, config, models)).toEqual([
      "Azure Speechでは自動検出を使用できません（自分用）。",
      "Deepgram Nova 2では自動検出を使用できません（会場用）。",
    ]);
  });
});
