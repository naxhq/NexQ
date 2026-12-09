import { describe, expect, it } from "vitest";
import { DEFAULT_VOICE_SETTINGS, MAX_INSTRUCTIONS, normalizeVoiceSettings, resolveForBackend } from "./voiceStore";

describe("voice settings", () => {
  it("start off, with nothing saved", () => {
    expect(normalizeVoiceSettings(undefined)).toEqual(DEFAULT_VOICE_SETTINGS);
    expect(DEFAULT_VOICE_SETTINGS.dictation).toBe(false);
    expect(DEFAULT_VOICE_SETTINGS.ask).toBe(false);
  });

  it("keep what is valid and replace what isn't", () => {
    const s = normalizeVoiceSettings({
      dictation: true,
      trigger: "sideways",
      paste: "yes",
      provider: { id: "parakeet_tdt", model: "" },
      ask_options: { length: "detailed", use_documents: false, instructions: "x".repeat(MAX_INSTRUCTIONS + 50) },
    });
    expect(s.dictation).toBe(true);
    expect(s.trigger).toBe("toggle");
    expect(s.paste).toBe(true);
    expect(s.provider).toEqual({ id: "parakeet_tdt", model: null });
    expect(s.ask_options).toMatchObject({ length: "detailed", use_documents: false, workspace_id: "" });
    expect(s.ask_options.instructions).toHaveLength(MAX_INSTRUCTIONS);
  });

  it("keep a known pill position and fall back to the bottom center for anything else", () => {
    expect(normalizeVoiceSettings({ pill_position: "top_right" }).pill_position).toBe("top_right");
    expect(normalizeVoiceSettings({ pill_position: "middle" }).pill_position).toBe("bottom_center");
    expect(normalizeVoiceSettings({}).pill_position).toBe("bottom_center");
  });

  it("drop a provider without an id", () => {
    expect(normalizeVoiceSettings({ provider: { model: "x" } }).provider).toBeNull();
    expect(normalizeVoiceSettings({ provider: "deepgram" }).provider).toBeNull();
  });

  it("follow the meetings' language and microphone when left on 'Same as in meetings'", () => {
    const meetings = { language: "fr-FR", microphone: "USB Mic" };
    expect(resolveForBackend(DEFAULT_VOICE_SETTINGS, meetings)).toMatchObject({ language: "fr-FR", microphone: "USB Mic" });
    const own = { ...DEFAULT_VOICE_SETTINGS, language: "de-DE", microphone: "Headset" };
    expect(resolveForBackend(own, meetings)).toMatchObject({ language: "de-DE", microphone: "Headset" });
    // nothing set anywhere: the backend's own defaults
    expect(resolveForBackend(DEFAULT_VOICE_SETTINGS, { language: "", microphone: null })).toMatchObject({ language: "auto", microphone: "" });
  });
});
