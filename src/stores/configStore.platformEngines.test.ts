// A config saved by 3.6.0 on Linux can hold Windows Speech or Web Speech, which that platform can't run:
// it loads onto the engine a fresh install starts on, once, and says so quietly.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { withoutUnrunnableEngines } from "../lib/freshInstall";
import type { MeetingAudioConfig, STTProviderType } from "../lib/types";

const saved = vi.hoisted(() => new Map<string, unknown>());
const invoke = vi.hoisted(() => vi.fn(async (_cmd: string, _args?: unknown): Promise<unknown> => null));

vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({
    get: async (key: string) => saved.get(key),
    set: async (key: string, value: unknown) => {
      saved.set(key, structuredClone(value));
    },
    onKeyChange: async () => () => {},
  }),
}));
vi.mock("@tauri-apps/api/core", () => ({ invoke: (cmd: string, args?: unknown) => invoke(cmd, args) }));
// Tests offer every engine (so every engine's code is covered); this file runs as Linux.
vi.mock("../lib/sttGroups", async (importOriginal) => {
  const real = await importOriginal<typeof import("../lib/sttGroups")>();
  return { ...real, sttEngineOffered: (provider: STTProviderType) => real.sttEngineOffered(provider, false, true, false) };
});

const party = (role: "You" | "Them", provider: STTProviderType, input: boolean, model?: string) => ({
  role,
  device_id: "default",
  is_input_device: input,
  stt_provider: provider,
  language: "de",
  ...(model ? { local_model_id: model } : {}),
});
const config = (you: STTProviderType, them: STTProviderType, name: string | null = "Free"): MeetingAudioConfig => ({
  you: party("You", you, true),
  them: party("Them", them, false),
  recording_enabled: true,
  preset_name: name,
});

const linux = (provider: STTProviderType) => provider !== "web_speech" && provider !== "windows_native";

describe("withoutUnrunnableEngines", () => {
  it("moves an engine the platform can't run to Parakeet, in both sides, the top-level provider and the presets", () => {
    const out = withoutUnrunnableEngines(
      {
        meetingAudioConfig: config("web_speech", "windows_native"),
        customPresets: [config("web_speech", "parakeet_tdt", "Mine"), config("deepgram", "deepgram", "Cloud")],
        sttProvider: "windows_native",
      },
      linux,
    );
    expect(out.changed).toBe(true);
    expect(out.sttProvider).toBe("parakeet_tdt");
    expect(out.meetingAudioConfig).toMatchObject({
      you: { stt_provider: "parakeet_tdt", local_model_id: "parakeet-tdt-0.6b-v3-int8", language: "de", device_id: "default" },
      them: { stt_provider: "parakeet_tdt", local_model_id: "parakeet-tdt-0.6b-v3-int8" },
      recording_enabled: true,
      preset_name: null,
    });
    expect(out.customPresets?.[0]).toMatchObject({ you: { stt_provider: "parakeet_tdt" }, preset_name: null });
    // A preset with nothing to move stays as it was, name included.
    expect(out.customPresets?.[1]).toEqual(config("deepgram", "deepgram", "Cloud"));
  });

  it("changes nothing when every engine runs here", () => {
    const input = { meetingAudioConfig: config("deepgram", "parakeet_tdt"), customPresets: [config("whisper_cpp", "whisper_cpp")], sttProvider: "deepgram" as const };
    const out = withoutUnrunnableEngines(input, linux);
    expect(out.changed).toBe(false);
    expect(out.meetingAudioConfig).toBe(input.meetingAudioConfig);
    expect(out.sttProvider).toBe("deepgram");
  });

  it("copes with a config that has no presets or no audio config", () => {
    const out = withoutUnrunnableEngines({ meetingAudioConfig: null, customPresets: undefined, sttProvider: undefined }, linux);
    expect(out).toEqual({ meetingAudioConfig: null, customPresets: undefined, sttProvider: undefined, changed: false });
  });
});

describe("configStore: an old saved config on Linux", () => {
  beforeEach(() => {
    saved.clear();
    invoke.mockClear();
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  async function openWindow() {
    vi.resetModules();
    const { useConfigStore } = await import("./configStore");
    await useConfigStore.getState().loadConfig();
    return useConfigStore;
  }

  function oldLinuxConfig() {
    saved.set("meetingAudioConfig", config("web_speech", "windows_native"));
    saved.set("customPresets", [config("web_speech", "parakeet_tdt", "Mine")]);
    saved.set("sttProvider", "web_speech");
    saved.set("firstRunCompleted", true);
  }

  it("loads onto Parakeet, saves that, and shows one info notice", async () => {
    oldLinuxConfig();
    const store = await openWindow();
    const state = store.getState();
    expect(state.meetingAudioConfig?.you.stt_provider).toBe("parakeet_tdt");
    expect(state.meetingAudioConfig?.them.stt_provider).toBe("parakeet_tdt");
    expect(state.meetingAudioConfig?.you.language).toBe("de");
    expect(state.sttProvider).toBe("parakeet_tdt");
    expect(state.customPresets[0].you.stt_provider).toBe("parakeet_tdt");
    expect((saved.get("meetingAudioConfig") as MeetingAudioConfig).you.stt_provider).toBe("parakeet_tdt");
    expect(saved.get("sttProvider")).toBe("parakeet_tdt");
    expect((saved.get("customPresets") as MeetingAudioConfig[])[0].you.stt_provider).toBe("parakeet_tdt");

    const { useToastStore } = await import("../stores/toastStore");
    await vi.waitFor(() => expect(useToastStore.getState().toasts.map((t) => t.type)).toEqual(["info"]));
  });

  it("is done once: the next load finds nothing to move and says nothing", async () => {
    oldLinuxConfig();
    await openWindow();
    const { useToastStore } = await import("../stores/toastStore");
    useToastStore.setState({ toasts: [] });
    await openWindow();
    const { useToastStore: again } = await import("../stores/toastStore");
    await Promise.resolve();
    expect(again.getState().toasts).toHaveLength(0);
  });

  it("leaves a config that runs here exactly as it was saved", async () => {
    const cfg = config("deepgram", "parakeet_tdt", "Mine");
    saved.set("meetingAudioConfig", cfg);
    saved.set("sttProvider", "deepgram");
    saved.set("firstRunCompleted", true);
    const store = await openWindow();
    expect(store.getState().meetingAudioConfig).toMatchObject({ you: { stt_provider: "deepgram" }, preset_name: "Mine" });
    expect(saved.get("sttProvider")).toBe("deepgram");
  });
});
