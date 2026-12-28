import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

// Intercept the launcher-window helper so Minus-button tests can assert
// whether the stealth branch avoided it. Dynamically imported in the
// factory to preserve everything else exported by the module.
vi.mock("../lib/windows", async () => {
  const actual = await vi.importActual<typeof import("../lib/windows")>("../lib/windows");
  return {
    ...actual,
    showLauncherWindow: vi.fn().mockResolvedValue(undefined),
  };
});

// Intercept the dynamic webviewWindow import inside the stealth-hide branch
// so we can assert it tried to hide the overlay (and not show the launcher).
const overlayHide = vi.fn().mockResolvedValue(undefined);
vi.mock("@tauri-apps/api/webviewWindow", () => ({
  WebviewWindow: {
    getByLabel: vi.fn(async (label: string) => (label === "overlay" ? { hide: overlayHide } : null)),
  },
}));

import { OverlayView } from "./OverlayView";
import { useConfigStore } from "../stores/configStore";
import { useMeetingStore } from "../stores/meetingStore";
import { useRegisteredShortcuts } from "../stores/registeredShortcuts";
import { useScenarioStore } from "../stores/scenarioStore";
import { useSpeakerStore } from "../stores/speakerStore";
import { showLauncherWindow } from "../lib/windows";
import type { AIScenario, AudioMode, Meeting, SpeakerIdentity } from "../lib/types";

// Mounts the real overlay and every store behind it: a selector that returns a
// new value on each read only shows up as a crash in a real render.
function renderOverlay(audioMode: AudioMode, scenario: AIScenario, meetingId = "meeting-1") {
  useMeetingStore.setState({
    activeMeeting: { id: meetingId, title: "Standup" } as Meeting,
    currentView: "overlay",
    audioMode,
    aiScenario: scenario,
    isRecording: true,
  });
  return render(
    <div>
      <OverlayView />
    </div>,
  );
}

// Kept for the whole file: listeners unsubscribe asynchronously, after cleanup.
beforeAll(() => {
  mockWindows("overlay");
  useRegisteredShortcuts.setState({ switchView: "CmdOrCtrl+B" });
  mockIPC(() => []);
  Object.assign(window, { __TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener: () => {} } });
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  Element.prototype.scrollTo = () => {};
  // The dock lays itself out from its container's size, which jsdom reports as 0.
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 1200 });
  Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get: () => 600 });
});

afterEach(() => {
  cleanup();
  useMeetingStore.setState({ activeMeeting: null, currentView: "launcher", isRecording: false, aiScenarioName: null });
  useScenarioStore.setState({ activeScenarioId: "team_meeting", customScenarios: [], scenarioOverrides: {} });
  useSpeakerStore.getState().reset();
});

describe("OverlayView", () => {
  const setups: Array<[AudioMode, AIScenario]> = [
    ["online", "interview"],
    ["online", "team_meeting"],
    ["in_person", "interview"],
    ["in_person", "team_meeting"],
  ];

  it.each(setups)("opens for a %s %s meeting", (audioMode, scenario) => {
    renderOverlay(audioMode, scenario);
    expect(screen.getByRole("button", { name: "End meeting" })).toBeTruthy();
  });

  it.each(setups)("opens for a %s %s meeting when the scenario's prompts were edited", (audioMode, scenario) => {
    useScenarioStore.setState({
      activeScenarioId: scenario,
      scenarioOverrides: { [scenario]: { system_prompt: "Edited prompt" } },
    });
    renderOverlay(audioMode, scenario);
    expect(screen.getByRole("button", { name: "End meeting" })).toBeTruthy();
  });

  it("shows the name of a scenario whose prompts were edited", () => {
    useScenarioStore.setState({
      scenarioOverrides: { interview: { name: "My interview" } },
    });
    renderOverlay("online", "interview");
    expect(screen.getByText("My interview")).toBeTruthy();
  });

  it("shows the scenario of the running meeting, not the Active Scenario of Settings", () => {
    useScenarioStore.setState({ activeScenarioId: "lecture", scenarioOverrides: { interview: { name: "My interview" } } });
    renderOverlay("online", "interview");
    expect(screen.getByText("My interview")).toBeTruthy();
    expect(screen.queryByText("Lecture")).toBeNull();
  });

  it("keeps the name of a custom scenario deleted while its meeting runs", () => {
    // started as "Board review", which is gone now
    useMeetingStore.setState({ aiScenarioName: "Board review" });
    renderOverlay("online", "custom_1" as AIScenario);
    expect(screen.getByText("Board review")).toBeTruthy();
    expect(screen.queryByText("Team Meeting")).toBeNull();
  });

  it("shows the scenario's name now while it still exists (a rename or an edit counts)", () => {
    useScenarioStore.setState({ scenarioOverrides: { interview: { name: "My interview" } } });
    useMeetingStore.setState({ aiScenarioName: "Interview" });
    renderOverlay("online", "interview");
    expect(screen.getByText("My interview")).toBeTruthy();
  });

  it("a captured screenshot brings the Ask box back from the transcript-only layout", async () => {
    const { SCREENSHOT_EVENT, deliverScreenshot, discardPendingScreenshots } = await import("../lib/screenCapture");
    useConfigStore.setState({ llmProvider: "claude_cli" });
    // jsdom can't decode images.
    const realBitmap = (globalThis as { createImageBitmap?: unknown }).createImageBitmap;
    (globalThis as { createImageBitmap?: unknown }).createImageBitmap = async () => ({ width: 100, height: 100, close: () => {} });
    renderOverlay("online", "team_meeting");
    // split -> AI panel only -> transcript only
    fireEvent.click(screen.getByRole("button", { name: "Focus AI panel" }));
    fireEvent.click(screen.getByRole("button", { name: "Focus Transcript" }));
    expect(screen.getByRole("button", { name: "Expand Assistant panel" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Ask/ })).toBeNull();

    const claimed: boolean[] = [];
    const after = (e: Event) => claimed.push(e.defaultPrevented);
    window.addEventListener(SCREENSHOT_EVENT, after); // runs after the overlay's own listener
    act(() => deliverScreenshot(new File(["shot"], "screen.png", { type: "image/png" })));
    window.removeEventListener(SCREENSHOT_EVENT, after);

    expect(claimed).toEqual([true]);
    expect(screen.queryByRole("button", { name: "Expand Assistant panel" })).toBeNull();
    // The Ask box mounted with the picture and took it.
    expect(await screen.findByRole("group", { name: "Attached images" })).toBeTruthy();
    discardPendingScreenshots();
    (globalThis as { createImageBitmap?: unknown }).createImageBitmap = realBitmap;
  });

  it("Minus button tooltip says 'Minimize to Dashboard' when stealth is off", () => {
    useConfigStore.setState({ stealthMode: false });
    renderOverlay("online", "team_meeting");
    expect(screen.getByRole("button", { name: "Minimize to Dashboard (Ctrl+B brings it back)" })).toBeTruthy();
  });

  it("Minus button tooltip switches to 'Hide to tray' when stealth is on during a meeting", () => {
    useConfigStore.setState({ stealthMode: true });
    renderOverlay("online", "team_meeting");
    expect(screen.getByRole("button", { name: "Hide to tray (Ctrl+B brings it back)" })).toBeTruthy();
    useConfigStore.setState({ stealthMode: false });
  });

  it("Minus button tooltip uses the menu bar and ⌘B on macOS", () => {
    const userAgent = Object.getOwnPropertyDescriptor(window.navigator, "userAgent");
    Object.defineProperty(window.navigator, "userAgent", { value: "Mozilla/5.0 (Macintosh)", configurable: true });
    try {
      useConfigStore.setState({ stealthMode: true });
      renderOverlay("online", "team_meeting");
      expect(screen.getByRole("button", { name: "Hide to menu bar (⌘B brings it back)" })).toBeTruthy();
    } finally {
      if (userAgent) Object.defineProperty(window.navigator, "userAgent", userAgent);
      else delete (window.navigator as { userAgent?: string }).userAgent;
      useConfigStore.setState({ stealthMode: false });
    }
  });

  it("Minus click shows the launcher when stealth is off", async () => {
    vi.mocked(showLauncherWindow).mockClear();
    overlayHide.mockClear();
    useConfigStore.setState({ stealthMode: false });
    renderOverlay("online", "team_meeting");
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: /Minimize to Dashboard/ }));
    });
    await waitFor(() => expect(showLauncherWindow).toHaveBeenCalledTimes(1));
    expect(overlayHide).not.toHaveBeenCalled();
  });

  it("Minus click hides the overlay and does NOT reveal the launcher when stealth + meeting are on", async () => {
    vi.mocked(showLauncherWindow).mockClear();
    overlayHide.mockClear();
    useConfigStore.setState({ stealthMode: true });
    renderOverlay("online", "team_meeting");
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: /Hide to tray/ }));
    });
    await waitFor(() => expect(overlayHide).toHaveBeenCalledTimes(1));
    expect(showLauncherWindow).not.toHaveBeenCalled();
    useConfigStore.setState({ stealthMode: false });
  });

  it("opens Speaker Stats and shows the speakers", () => {
    useSpeakerStore.setState({
      speakers: { you: { id: "you", display_name: "You", stats: { word_count: 3 } } as SpeakerIdentity },
      speakerOrder: ["you"],
    });
    renderOverlay("online", "team_meeting");
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "Speaker Stats (S)" }));
    });
    expect(screen.getByText("1 speaker")).toBeTruthy();
  });
});
