import { act, cleanup, render } from "@testing-library/react";
import { mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Every listener the window registers, with whether it is still listening: a tray click reaches the ones that are.
const subs = vi.hoisted(() => ({ list: [] as Array<{ name: string; handler: (e: { payload: unknown }) => unknown; active: boolean }>, lateUnlisten: false }));
vi.mock("@tauri-apps/api/event", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tauri-apps/api/event")>()),
  listen: (name: string, handler: (e: { payload: unknown }) => unknown) => {
    const sub = { name, handler, active: true };
    subs.list.push(sub);
    const unlisten = () => { sub.active = false; };
    // The promise of a listener may settle after its effect was cleaned up.
    return subs.lateUnlisten ? new Promise<() => void>((r) => setTimeout(() => r(unlisten), 5)) : Promise.resolve(unlisten);
  },
  emit: () => Promise.resolve(),
}));

const reset = vi.hoisted(() => ({ resetWindowPositions: vi.fn(() => Promise.resolve(true)) }));
vi.mock("./lib/windowReset", async (importOriginal) => ({ ...(await importOriginal<typeof import("./lib/windowReset")>()), ...reset }));
const windowCalls = vi.hoisted(() => ({
  showLauncherWindow: vi.fn(() => Promise.resolve()),
  showMeetingOverlay: vi.fn(() => Promise.resolve()),
}));
vi.mock("./lib/windows", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./lib/windows")>()),
  ...windowCalls,
  showOverlayWindow: () => Promise.resolve(),
}));

import App from "./App";
import { useMeetingStore } from "./stores/meetingStore";
import { useToastStore } from "./stores/toastStore";
import { SttSetupBlockedError } from "./lib/sttSetup";

const TRAY = ["tray_start_meeting", "tray_bring_windows", "tray_open_settings", "tray_stop_meeting", "tray_toggle_mic", "tray_toggle_system", "tray_toggle_stealth"];
const active = (name: string) => subs.list.filter((s) => s.name === name && s.active);
/** What a click on the tray menu does: the event reaches every window that listens. */
let trayStartPending = false;
const click = async (name: string, payload: unknown = null) => {
  if (name === "tray_start_meeting") trayStartPending = true;
  await act(async () => {
    await Promise.all(active(name).map((s) => s.handler({ payload })));
  });
};

const startMeetingFlow = vi.fn();
const realStart = useMeetingStore.getState().startMeetingFlow;

beforeAll(() => {
  mockIPC((cmd, args) => {
    if (cmd === "take_tray_start") {
      const pending = trayStartPending;
      trayStartPending = false;
      return pending;
    }
    if (cmd === "plugin:store|load") return 1;
    if (cmd === "plugin:store|get") return [(args as { key: string }).key === "firstRunCompleted" ? true : null, (args as { key: string }).key === "firstRunCompleted"];
    if (cmd === "list_meetings") return "[]";
    if (cmd === "get_rag_status" || cmd === "get_token_budget") return "null";
    return [];
  }, { shouldMockEvents: true });
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  Element.prototype.scrollTo = () => {};
});

beforeEach(() => {
  subs.list = [];
  trayStartPending = false;
  subs.lateUnlisten = false;
  startMeetingFlow.mockReset().mockResolvedValue(undefined);
  reset.resetWindowPositions.mockClear();
  windowCalls.showLauncherWindow.mockClear();
  windowCalls.showMeetingOverlay.mockClear();
  useToastStore.setState({ toasts: [] });
  useMeetingStore.setState({ startMeetingFlow, activeMeeting: null, meetingStarting: false, currentView: "launcher" });
});
afterEach(() => {
  cleanup();
  useMeetingStore.setState({ startMeetingFlow: realStart, activeMeeting: null, currentView: "launcher" });
});

/** Opens the app as one of the two windows, and waits for the window's label to settle. */
async function openAs(label: "launcher" | "overlay") {
  mockWindows(label);
  const view = render(<App />);
  await vi.waitFor(() => expect(active("tray_stop_meeting").length).toBeGreaterThan(0));
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  return view;
}

describe("a tray click reaches the window that owns the action, once", () => {
  it("Start Meeting starts one meeting in the launcher and none in the meeting window", async () => {
    await openAs("launcher");
    expect(active("tray_start_meeting")).toHaveLength(1);
    await click("tray_start_meeting");
    expect(startMeetingFlow).toHaveBeenCalledTimes(1);
    cleanup();
    subs.list = [];
    startMeetingFlow.mockClear();
    await openAs("overlay");
    await click("tray_start_meeting");
    expect(startMeetingFlow).not.toHaveBeenCalled();
  });

  it("Bring windows to this screen runs, in the launcher only", async () => {
    await openAs("launcher");
    await click("tray_bring_windows");
    await vi.waitFor(() => expect(reset.resetWindowPositions).toHaveBeenCalledTimes(1));
    expect(reset.resetWindowPositions).toHaveBeenCalledWith("cursor");
    cleanup();
    subs.list = [];
    reset.resetWindowPositions.mockClear();
    await openAs("overlay");
    await click("tray_bring_windows");
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(reset.resetWindowPositions).not.toHaveBeenCalled();
  });

  it("Settings open in the launcher only; Stop is for both windows", async () => {
    await openAs("overlay");
    expect(active("tray_open_settings")).toHaveLength(0);
    expect(active("tray_stop_meeting")).toHaveLength(1);
    cleanup();
    subs.list = [];
    await openAs("launcher");
    expect(active("tray_open_settings")).toHaveLength(1);
    expect(active("tray_stop_meeting")).toHaveLength(1);
    await click("tray_open_settings");
    expect(useMeetingStore.getState().currentView).toBe("settings");
  });

  it("no listener is doubled while the label settles, or left behind when the window closes, even if unlisten arrives late", async () => {
    subs.lateUnlisten = true;
    const view = await openAs("launcher");
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    for (const name of TRAY) expect(active(name).length, name).toBeLessThanOrEqual(1);
    expect(active("tray_start_meeting")).toHaveLength(1);
    view.unmount();
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    for (const name of TRAY) expect(active(name), name).toHaveLength(0);
  });
});

describe("the launcher when the meeting window ended the meeting", () => {
  it("forgets everything of the meeting, so the next quick start is an ordinary one", async () => {
    await openAs("launcher");
    useMeetingStore.setState({
      activeMeeting: { id: "m-1", title: "Room" } as never,
      activeBorrowed: ["docs"],
      isRecording: true,
      meetingStartTime: 5,
      elapsedMs: 9,
      lastPersistedIndex: 3,
      audioMode: "in_person",
      roomMic: "room-mic",
      aiScenario: "interview",
      overlayMeetingId: "m-1",
      currentView: "overlay",
    });
    await click("nexq:meeting_ended", { window: "overlay", meetingId: "m-1" });
    const s = useMeetingStore.getState();
    expect(s).toMatchObject({
      activeMeeting: null,
      activeBorrowed: [],
      isRecording: false,
      meetingStartTime: null,
      elapsedMs: 0,
      lastPersistedIndex: 0,
      audioMode: "online",
      roomMic: null,
      aiScenario: "team_meeting",
      overlayMeetingId: null,
      currentView: "launcher",
    });
  });
});

describe("the launcher when an older meeting's end arrives after a new meeting started", () => {
  const running = (id: string) => useMeetingStore.setState({ activeMeeting: { id, title: id } as never, isRecording: true, audioMode: "in_person" });

  it("keeps the new meeting, and does not pull the launcher over it", async () => {
    await openAs("launcher");
    running("B");
    await click("nexq:meeting_ended", { window: "overlay", meetingId: "A" });
    expect(useMeetingStore.getState()).toMatchObject({ isRecording: true, audioMode: "in_person" });
    expect(useMeetingStore.getState().activeMeeting?.id).toBe("B");
    expect(windowCalls.showLauncherWindow).not.toHaveBeenCalled();
  });

  it("resets when the meeting that ended is the active one, or when the notice names none (a demo)", async () => {
    await openAs("launcher");
    running("B");
    await click("nexq:meeting_ended", { window: "overlay", meetingId: "B" });
    expect(useMeetingStore.getState().activeMeeting).toBeNull();
    expect(windowCalls.showLauncherWindow).toHaveBeenCalledTimes(1);
    running("C");
    await click("nexq:meeting_ended", { window: "overlay" });
    expect(useMeetingStore.getState().activeMeeting).toBeNull();
  });
});

describe("a window closed before its listeners were ready", () => {
  it("leaves none listening once their promises settle", async () => {
    subs.lateUnlisten = true;
    mockWindows("launcher");
    const view = render(<App />);
    view.unmount();
    await act(async () => { await new Promise((r) => setTimeout(r, 60)); });
    expect(subs.list.length).toBeGreaterThan(0);
    // the tray's listeners (other hooks of the app have their own)
    expect(subs.list.filter((s) => s.active && /^(tray_|audio_capture_|stt_vocab|capture_warning|stealth_mode)/.test(s.name)).map((s) => s.name)).toEqual([]);
  });
});

describe("Start Meeting from the tray", () => {
  it("consumes a click from before the launcher listened, once", async () => {
    trayStartPending = true;
    await openAs("launcher");
    expect(startMeetingFlow).toHaveBeenCalledTimes(1);
    await act(async () => {
      await Promise.all(active("tray_start_meeting").map((s) => s.handler({ payload: null })));
    });
    expect(startMeetingFlow).toHaveBeenCalledTimes(1);
  });

  it("starts no second meeting while one runs or is starting", async () => {
    await openAs("launcher");
    useMeetingStore.setState({ activeMeeting: { id: "m-1", title: "Running" } as never });
    await click("tray_start_meeting");
    useMeetingStore.setState({ activeMeeting: null, meetingStarting: true });
    await click("tray_start_meeting");
    expect(startMeetingFlow).not.toHaveBeenCalled();
  });

  it("puts the meeting window in front when a meeting already runs, and moves nothing while one is starting", async () => {
    await openAs("launcher");
    useMeetingStore.setState({ activeMeeting: { id: "m-1", title: "Running" } as never });
    await click("tray_start_meeting");
    expect(windowCalls.showMeetingOverlay).toHaveBeenCalledTimes(1);
    expect(windowCalls.showLauncherWindow).not.toHaveBeenCalled();
    windowCalls.showMeetingOverlay.mockClear();
    useMeetingStore.setState({ activeMeeting: null, meetingStarting: true });
    await click("tray_start_meeting");
    expect(windowCalls.showMeetingOverlay).not.toHaveBeenCalled();
    expect(windowCalls.showLauncherWindow).not.toHaveBeenCalled();
  });

  it("brings the launcher to the front when the start fails, so the reason is seen (a setup problem too)", async () => {
    await openAs("launcher");
    startMeetingFlow.mockRejectedValueOnce(new Error("Database is locked"));
    await click("tray_start_meeting");
    await vi.waitFor(() => expect(windowCalls.showLauncherWindow).toHaveBeenCalledTimes(1));
    startMeetingFlow.mockRejectedValueOnce(new SttSetupBlockedError({}, "online"));
    await click("tray_start_meeting");
    await vi.waitFor(() => expect(windowCalls.showLauncherWindow).toHaveBeenCalledTimes(2));
  });

  it("leaves the windows as they are when the start succeeds (the launcher swaps them once the meeting runs)", async () => {
    await openAs("launcher");
    await click("tray_start_meeting");
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(windowCalls.showLauncherWindow).not.toHaveBeenCalled();
    expect(windowCalls.showMeetingOverlay).not.toHaveBeenCalled();
  });

  it("says why a start failed, but not again for a setup problem the start already reported", async () => {
    await openAs("launcher");
    startMeetingFlow.mockRejectedValueOnce(new Error("Database is locked"));
    await click("tray_start_meeting");
    expect(useToastStore.getState().toasts.map((t) => t.message)).toContain("Database is locked");
    useToastStore.setState({ toasts: [] });
    startMeetingFlow.mockRejectedValueOnce(new SttSetupBlockedError({}, "online"));
    await click("tray_start_meeting");
    expect(useToastStore.getState().toasts).toHaveLength(0);
  });
});
