// Every control on the settings tabs of this file has hover help, with an empty allowlist:
// General (and what it holds), Hotkeys, About, Scenarios, Noise Presets, Confidence, Live Notes
// and the navigation. (Other tabs have their own coverage test next to them.)

import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ipc = vi.hoisted(() => ({
  hasProxyPassword: vi.fn(async () => true),
  getStealthSupport: vi.fn(async () => ({ supported: true, note: null })),
  getLogInfo: vi.fn(async () => ({ file: "C:/logs/nexq.log", verbose: false })),
  getRecentLogs: vi.fn(async () => ""),
}));
vi.mock("../lib/ipc", async (orig) => ({ ...(await orig<typeof import("../lib/ipc")>()), ...ipc }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: async () => null }));
vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => {} }));
vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({ set: async () => {}, get: async () => undefined, onKeyChange: async () => () => {} }),
}));

import { expectHelpOnEveryControl } from "../test/helpCoverage";
import { expectNoAxeViolations } from "../test/axe";
import { useConfigStore } from "../stores/configStore";
import { useScenarioStore } from "../stores/scenarioStore";
import { useLiveNotesStore } from "../stores/liveNotesStore";
import { useLiveBriefStore } from "../stores/liveBriefStore";
import { useMeetingStore } from "../stores/meetingStore";
import { GeneralSettings, LanguageSetting } from "./GeneralSettings";
import { HotkeySettings } from "./HotkeySettings";
import { AboutSettings } from "./AboutSettings";
import { ScenarioSettings } from "./ScenarioSettings";
import { NoisePresetSettings } from "./NoisePresetSettings";
import { ConfidenceSettings } from "./ConfidenceSettings";
import { LiveNotesSettings } from "./LiveNotesSettings";
import { NetworkSettings } from "./NetworkSettings";
import { RetentionSettings } from "./RetentionSettings";
import { StealthSettings } from "./StealthSettings";
import { MeetingDetectionSettings } from "./MeetingDetectionSettings";
import { ThinkingSettings } from "./ThinkingSettings";
import { SettingsOverlay } from "./SettingsOverlay";
import { DEFAULT_PROXY } from "../stores/configStore";

const DEFAULT_NOTETAKER = { enabled: false, scope: "meeting", provider: null, model: null, effort: null, update_mode: "automatic", detail: "standard", language: "meeting", cap: 120000, colors: true } as const;
const DEFAULT_BRIEF = { provider: null, model: null, effort: null, cap: 120000 } as const;

beforeEach(() => {
  useConfigStore.setState({ proxy: { ...DEFAULT_PROXY, mode: "manual" }, noisePreset: null });
  useScenarioStore.setState({ customScenarios: [], scenarioOverrides: {} });
});
afterEach(cleanup);

describe("settings tabs: hover help on every control", () => {
  it("General, with its folders and formats open", async () => {
    useConfigStore.setState({ autoExport: { enabled: true, folder: "C:/Meetings", formats: ["markdown"] } });
    const { container } = render(<GeneralSettings />);
    await act(async () => {});
    expectHelpOnEveryControl(container);
    await expectNoAxeViolations(container);
  });

  it("the Language picker", () => {
    const { container } = render(<LanguageSetting />);
    expectHelpOnEveryControl(container);
  });

  it("General shows the Language picker", async () => {
    render(<GeneralSettings />);
    await act(async () => {});
    expect(screen.getAllByText("Language").length).toBeGreaterThan(0);
  });

  it("Hide from screen share and the shortcuts", async () => {
    const { container } = render(<StealthSettings />);
    await act(async () => {});
    expectHelpOnEveryControl(container);
  });

  it("Detect meetings, off and on", async () => {
    const { container } = render(<MeetingDetectionSettings />);
    expectHelpOnEveryControl(container);
    const detection = useConfigStore.getState().meetingDetection;
    act(() => useConfigStore.setState({ meetingDetection: { ...detection, enabled: true } }));
    expectHelpOnEveryControl(container);
  });

  it("Network, in every mode", async () => {
    const { container } = render(<NetworkSettings />);
    await act(async () => {});
    expect(screen.getByRole("button", { name: "Remove saved password" })).toBeInTheDocument();
    expectHelpOnEveryControl(container); // manual, with a saved password
    act(() => useConfigStore.setState({ proxy: { ...DEFAULT_PROXY, mode: "system" } }));
    expectHelpOnEveryControl(container);
  });

  it("Retention", () => {
    const { container } = render(<RetentionSettings />);
    expectHelpOnEveryControl(container);
  });

  it("Thinking, with the extra JSON open", async () => {
    const user = userEvent.setup();
    const { container } = render(<ThinkingSettings provider="ollama" />);
    expectHelpOnEveryControl(container);
    await user.click(screen.getByRole("button", { name: /Advanced: extra request JSON/ }));
    expectHelpOnEveryControl(container);
  });

  it("Hotkeys, while one key is being recorded", async () => {
    const user = userEvent.setup();
    const { container } = render(<HotkeySettings />);
    expectHelpOnEveryControl(container);
    await user.click(screen.getByRole("button", { name: /Change hotkey for Recap/ }));
    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
    expectHelpOnEveryControl(container);
    await expectNoAxeViolations(container);
  });

  it("About", async () => {
    const { container } = render(<AboutSettings />);
    await act(async () => {});
    expectHelpOnEveryControl(container);
  });

  it("AI Scenarios, with a prompt open for editing and the name form shown", async () => {
    const user = userEvent.setup();
    const { container } = render(<ScenarioSettings />);
    expectHelpOnEveryControl(container);
    await user.click(screen.getByRole("button", { name: /Edit System Prompt/ }));
    await user.click(screen.getByRole("button", { name: "Clone" }));
    expectHelpOnEveryControl(container);
    await user.click(screen.getByRole("button", { name: "Create Custom" }));
    expectHelpOnEveryControl(container);
  });

  it("Noise Presets", () => {
    const { container } = render(<NoisePresetSettings />);
    expectHelpOnEveryControl(container);
  });

  it("Confidence", () => {
    const { container } = render(<ConfidenceSettings />);
    expectHelpOnEveryControl(container);
    act(() => useConfigStore.setState({ confidenceHighlightEnabled: false }));
    expectHelpOnEveryControl(container);
  });

  it("Live Notes and Brief", async () => {
    useLiveNotesStore.setState({ settings: { ...DEFAULT_NOTETAKER, enabled: true } as never });
    useLiveBriefStore.setState({ settings: { ...DEFAULT_BRIEF } as never });
    const { container } = render(<LiveNotesSettings />);
    await act(async () => {});
    expect(screen.getByRole("switch", { name: "Take live notes" })).toBeInTheDocument();
    expectHelpOnEveryControl(container);
  });

  it("the navigation and the page header", () => {
    useMeetingStore.setState({ settingsTab: "confidence" });
    const { container } = render(<SettingsOverlay />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Confidence");
    expect(screen.getByRole("tab", { name: "Calendar" })).toBeInTheDocument();
    expectHelpOnEveryControl(container);
  });
});
