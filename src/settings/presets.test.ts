import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AudioDevice } from "../lib/types";
import { englishText } from "../i18n";

// In-memory plugin-store, as in configStore.test.ts.
const saved = vi.hoisted(() => new Map<string, unknown>());

vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({
    get: async (key: string) => saved.get(key),
    set: async (key: string, value: unknown) => void saved.set(key, value),
    onKeyChange: async () => () => {},
  }),
}));
vi.mock("@tauri-apps/api/core", () => ({ invoke: async () => null }));

const devices = [
  { id: "mic-1", name: "Mic 1", is_input: true, is_default: true },
  { id: "mic-2", name: "Mic 2", is_input: true, is_default: false },
  { id: "out-1", name: "Speakers", is_input: false, is_default: true },
] as unknown as AudioDevice[];

describe("built-in meeting presets vs. the load-time migration", () => {
  beforeEach(() => {
    saved.clear();
    vi.spyOn(console, "log").mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it("keep both providers after the next launch", async () => {
    vi.resetModules();
    const { BUILT_IN_PRESETS, applyPreset } = await import("./presets");
    for (const preset of BUILT_IN_PRESETS) {
      saved.clear();
      const applied = applyPreset(preset, devices);
      saved.set("meetingAudioConfig", applied);
      vi.resetModules();
      const { useConfigStore } = await import("../stores/configStore");
      await useConfigStore.getState().loadConfig();
      const loaded = useConfigStore.getState().meetingAudioConfig;
      expect(loaded?.you.stt_provider, `${preset.name} (You)`).toBe(applied.you.stt_provider);
      expect(loaded?.them.stt_provider, `${preset.name} (Them)`).toBe(applied.them.stt_provider);
    }
  });
});

describe("preset names in the first-run order", () => {
  it("recommends the local preset, and calls Deepgram best quality (online)", async () => {
    const { BUILT_IN_PRESETS } = await import("./presets");
    const recommended = BUILT_IN_PRESETS.filter((p) => p.badge && englishText("audio", `presets.${p.id}.badge`) === "Recommended");
    expect(recommended.map((p) => p.name)).toEqual(["Local Only (Parakeet)"]);
    expect(recommended[0].you.stt).toBe("parakeet_tdt");
    expect(recommended[0].them.stt).toBe("parakeet_tdt");
    const deepgram = BUILT_IN_PRESETS.find((p) => p.name === "Best Quality")!;
    expect(englishText("audio", `presets.${deepgram.id}.name`)).toBe("Best quality (online)");
    expect(deepgram.them.stt).toBe("deepgram");
  });

  it("keeps the saved ids, so a preset chosen on 3.1.0 or 3.3.0 still matches", async () => {
    const { BUILT_IN_PRESETS } = await import("./presets");
    const names = BUILT_IN_PRESETS.map((p) => p.name);
    for (const saved of ["Free", "Best Quality", "Fully Offline", "All Cloud", "Local Only (Parakeet)", "In-Person"]) {
      expect(names, saved).toContain(saved);
    }
  });

  it("leaves out a preset that needs a speech engine this platform lacks (Web Speech on Linux)", async () => {
    const { BUILT_IN_PRESETS, presetsOffered } = await import("./presets");
    expect(presetsOffered(() => true)).toEqual(BUILT_IN_PRESETS);
    const names = presetsOffered((stt) => stt !== "web_speech").map((p) => p.name);
    expect(names).toEqual(["Fully Offline", "All Cloud", "Local Only (Parakeet)"]);
  });
});
