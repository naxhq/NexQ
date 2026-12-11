import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ImportProviderOption, VoicePasteSupport, VoiceSettings as VoiceSettingsData } from "../lib/types";

const mocks = vi.hoisted(() => ({
  providers: [] as ImportProviderOption[],
  support: { method: "native", granted: true, needs_accessibility: false, gnome_wayland: false } as VoicePasteSupport,
}));

vi.mock("../lib/ipc", () => ({
  getVoicePasteSupport: vi.fn(async () => mocks.support),
  listAudioDevices: vi.fn(async () => ({ inputs: [], outputs: [] })),
  listImportProviders: vi.fn(async () => mocks.providers),
  listWorkspaces: vi.fn(async () => []),
  prepareVoicePaste: vi.fn(async () => true),
}));

vi.mock("../stores/voiceStore", async () => {
  const { create } = await import("zustand");
  const { DEFAULT_VOICE_SETTINGS } = await vi.importActual<typeof import("../stores/voiceStore")>("../stores/voiceStore");
  const useVoiceStore = create<{ settings: VoiceSettingsData; load: () => Promise<void>; update: (p: unknown) => void }>(() => ({
    settings: { ...DEFAULT_VOICE_SETTINGS, dictation: true },
    load: async () => {},
    update: () => {},
  }));
  return {
    MAX_INSTRUCTIONS: 500,
    PILL_POSITIONS: ["top_left", "top_center", "top_right", "bottom_left", "bottom_center", "bottom_right"],
    useVoiceStore,
  };
});

vi.mock("../stores/configStore", async () => {
  const { create } = await import("zustand");
  const { DEFAULT_CAPTURE_SHORTCUT, DEFAULT_ASSIST_SHORTCUT, DEFAULT_STEALTH_SHORTCUT, DEFAULT_APP_SHORTCUTS } = await vi.importActual<
    typeof import("../lib/shortcuts")
  >("../lib/shortcuts");
  const { DEFAULT_HOTKEYS } = await vi.importActual<typeof import("../lib/hotkeys")>("../lib/hotkeys");
  const useConfigStore = create(() => ({
    llmModel: "gpt-4o",
    llmProvider: "openai",
    sttLanguage: "en",
    hotkeys: DEFAULT_HOTKEYS,
    appShortcuts: DEFAULT_APP_SHORTCUTS,
    stealthShortcut: DEFAULT_STEALTH_SHORTCUT,
    assistShortcut: DEFAULT_ASSIST_SHORTCUT,
    captureShortcut: DEFAULT_CAPTURE_SHORTCUT,
    globalShortcutsOff: [],
  }));
  return { useConfigStore };
});

import { VoiceSettings } from "./VoiceSettings";
import { useVoiceStore } from "../stores/voiceStore";

beforeEach(() => {
  mocks.providers = [
    {
      id: "whisper_api",
      model: "whisper-1",
      label: "OpenAI (whisper-1)",
      detail: "Sent to OpenAI.",
      local: false,
      uploads: true,
      diarizes: false,
      available: false,
      unavailable_reason: "Needs an OpenAI API key.",
      is_default: false,
    },
  ];
  mocks.support = { method: "native", granted: true, needs_accessibility: false, gnome_wayland: false };
});

afterEach(cleanup);

describe("VoiceSettings", () => {
  it("matches an unconfigured whisper_api provider without falling back to a blank Choose placeholder", async () => {
    act(() => {
      useVoiceStore.setState({ settings: { ...useVoiceStore.getState().settings, provider: { id: "whisper_api", model: null } } });
    });
    render(<VoiceSettings />);
    await act(async () => {});
    const engineSelect = screen.getByRole("combobox", { name: "Engine" });
    expect(engineSelect).toHaveTextContent("OpenAI (whisper-1)");
    expect(engineSelect).not.toHaveTextContent("Choose");
    expect(screen.getByRole("button", { name: "Set up an engine" })).toBeInTheDocument();
  });

  it("shows an explanatory notice and disables placement picker on GNOME Wayland", async () => {
    mocks.support = { method: "portal", granted: false, needs_accessibility: false, gnome_wayland: true };
    render(<VoiceSettings />);
    await act(async () => {});
    expect(screen.getByText(/GNOME Wayland chooses where floating windows sit/i)).toBeInTheDocument();
    expect(screen.getByRole("radiogroup", { name: "Button position" })).toHaveAttribute("aria-disabled", "true");
  });
});
