import { describe, expect, it } from "vitest";
import { englishText } from "../i18n";
import { STT_GROUPS, sttEngineOffered, sttGroup } from "./sttGroups";
import { BUILT_IN_PRESETS } from "../settings/presets";

describe("speech engine groups", () => {
  it("never list an engine that sends audio online as on this computer", () => {
    expect(sttGroup("web_speech")).toBe("builtin");
    expect(sttGroup("windows_native")).toBe("builtin");
    expect(sttGroup("deepgram")).toBe("cloud");
    expect(sttGroup("whisper_api")).toBe("cloud");
  });

  it("keep the local engines on this computer", () => {
    for (const p of ["gigaam", "sherpa_onnx", "ort_streaming", "whisper_cpp", "parakeet_tdt"] as const) {
      expect(sttGroup(p), p).toBe("device");
    }
  });

  it("say that built-in audio goes online", () => {
    expect(STT_GROUPS.map((g) => g.id)).toContain("builtin");
    expect(englishText("settings-stt", "provider.groups.builtin.note")).toMatch(/online/i);
    expect(englishText("audio", "group.builtin.menu")).toMatch(/online/i);
  });

  it("let presets claim private, offline or local only when both sides run on this computer", () => {
    for (const p of BUILT_IN_PRESETS) {
      if (sttGroup(p.you.stt) === "device" && sttGroup(p.them.stt) === "device") continue;
      const copy = `${englishText("audio", `presets.${p.id}.name`)} ${englishText("audio", `presets.${p.id}.description`)}`;
      expect(copy, p.name).not.toMatch(/private|offline|local/i);
    }
  });
});

describe("sttEngineOffered", () => {
  // (provider, mac, linux, test)
  it("offers Windows Speech on Windows only", () => {
    expect(sttEngineOffered("windows_native", false, false, false)).toBe(true);
    expect(sttEngineOffered("windows_native", true, false, false)).toBe(false);
    expect(sttEngineOffered("windows_native", false, true, false)).toBe(false);
  });

  it("offers Web Speech except on Linux, where WebKitGTK has no SpeechRecognition", () => {
    expect(sttEngineOffered("web_speech", false, false, false)).toBe(true);
    expect(sttEngineOffered("web_speech", true, false, false)).toBe(true);
    expect(sttEngineOffered("web_speech", false, true, false)).toBe(false);
  });

  it("offers every other engine everywhere", () => {
    for (const provider of ["parakeet_tdt", "whisper_cpp", "deepgram", "groq_whisper", "azure_mai_streaming"] as const) {
      expect(sttEngineOffered(provider, false, true, false)).toBe(true);
      expect(sttEngineOffered(provider, true, false, false)).toBe(true);
    }
  });

  it("offers everything in tests, which cover every engine", () => {
    expect(sttEngineOffered("windows_native", false, true, true)).toBe(true);
    expect(sttEngineOffered("web_speech", false, true, true)).toBe(true);
  });
});
