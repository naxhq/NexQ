import { renderHook, act } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  handlers: {} as Record<string, (arg?: never) => void>,
  active: null as { id: string; start_time: string } | null,
  starting: false,
  endResult: true as boolean | Error,
  calls: [] as string[],
  startFlow: undefined as unknown as ReturnType<typeof vi.fn>,
}));

vi.mock("../lib/events", () => {
  const on = (name: string) => (handler: (arg?: never) => void) => {
    h.handlers[name] = handler;
    return Promise.resolve(() => {});
  };
  return {
    onStartDetectedMeeting: on("start"),
    onMeetingAutostart: on("autostart"),
    onUndoDetectedMeeting: on("undo"),
    onOpenDetectedMeeting: on("open"),
  };
});
vi.mock("../lib/ipc", () => ({
  deleteMeeting: (id: string) => {
    h.calls.push(`delete:${id}`);
    return Promise.resolve();
  },
  detectedMeetingStarted: (id: string, detected: { app: string }) => {
    h.calls.push(`started:${id}:${detected.app}`);
    return Promise.resolve();
  },
  dismissMeetingPrompt: () => {
    h.calls.push("dismiss");
    return Promise.resolve();
  },
}));
vi.mock("./useUpdater", () => ({
  endMeetingFromThisWindow: () => {
    h.calls.push("end");
    if (h.endResult instanceof Error) return Promise.reject(h.endResult);
    if (h.endResult) h.active = null;
    return Promise.resolve(h.endResult);
  },
}));
vi.mock("../lib/windows", async () => {
  const actual = await vi.importActual<typeof import("../lib/windows")>("../lib/windows");
  return { ...actual, showMeetingOverlay: () => (h.calls.push("overlay"), Promise.resolve()) };
});
vi.mock("../stores/meetingStore", () => ({
  useMeetingStore: {
    getState: () => ({
      get activeMeeting() {
        return h.active;
      },
      get meetingStarting() {
        return h.starting;
      },
      startMeetingFlow: h.startFlow,
      loadRecentMeetings: () => Promise.resolve(),
    }),
  },
}));

import { useDetectedMeetings } from "./useDetectedMeetings";
import { consumeQuietStart } from "../lib/windows";
import { resetPostMeeting, runPostMeeting } from "../lib/postMeeting";
import { useToastStore } from "../stores/toastStore";

const zoom = { app: "zoom", app_name: "Zoom", title: "Standup" };

async function mount() {
  const view = renderHook(() => useDetectedMeetings(true));
  await act(async () => {});
  return view;
}

beforeEach(() => {
  h.handlers = {};
  h.active = null;
  h.starting = false;
  h.endResult = true;
  h.calls = [];
  h.startFlow = vi.fn(async () => {
    h.active = { id: "m1", start_time: new Date().toISOString() };
  });
  useToastStore.setState({ toasts: [] });
  consumeQuietStart();
  resetPostMeeting();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("useDetectedMeetings", () => {
  it("Start on the card starts the meeting, then tells the detector which call it follows", async () => {
    await mount();
    await act(async () => h.handlers.start({ title: "Standup — Meeting", scenario: "interview", workspace_id: "w1", detected: zoom } as never));
    expect(h.startFlow).toHaveBeenCalledWith("Standup — Meeting", "online", "interview", { workspaceId: "w1" });
    expect(h.calls).toEqual(["started:m1:zoom"]);
    // The overlay comes up as it always did.
    expect(consumeQuietStart()).toBe(false);
  });

  it("an automatic start does not bring the overlay up over the call", async () => {
    await mount();
    await act(async () =>
      h.handlers.autostart({ meeting: zoom, auto_dismiss_secs: 60, default_scenario: "interview" } as never),
    );
    expect(h.startFlow).toHaveBeenCalledTimes(1);
    expect(h.startFlow.mock.calls[0][0]).toMatch(/^Standup — Meeting \d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
    expect(h.startFlow.mock.calls[0][2]).toBe("interview");
    expect(h.calls).toEqual(["started:m1:zoom"]);
    expect(consumeQuietStart()).toBe(true);
  });

  it("closes the window when the meeting could not start, and the next start is not quiet", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    h.startFlow = vi.fn(async () => {
      throw new Error("no microphone");
    });
    await mount();
    await act(async () =>
      h.handlers.autostart({ meeting: zoom, auto_dismiss_secs: 60, default_scenario: "interview" } as never),
    );
    expect(h.calls).toEqual(["dismiss"]);
    expect(consumeQuietStart()).toBe(false);
  });

  it("Undo ends the meeting through every window, deletes it, and keeps its summary from being written", async () => {
    await mount();
    h.active = { id: "m1", start_time: new Date().toISOString() };
    await act(async () => h.handlers.undo({ meetingId: "m1" } as never));
    expect(h.calls).toEqual(["end", "delete:m1"]);
    const getMeeting = vi.fn();
    await runPostMeeting("m1", { getMeeting, sleep: () => Promise.resolve() } as never);
    expect(getMeeting).not.toHaveBeenCalled();
  });

  it("Undo that could not end the meeting keeps it, and its summary is still written", async () => {
    await mount();
    h.active = { id: "m1", start_time: new Date().toISOString() };
    h.endResult = false;
    await act(async () => h.handlers.undo({ meetingId: "m1" } as never));
    expect(h.calls).toEqual(["end"]);
    const getMeeting = vi.fn().mockResolvedValue(null);
    await runPostMeeting("m1", { getMeeting, sleep: () => Promise.resolve(), markPending: () => Promise.resolve(), clearPending: () => Promise.resolve() } as never);
    expect(getMeeting).toHaveBeenCalled();
  });

  it("Undo that throws while ending the meeting keeps it, says so, and its summary is still written", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await mount();
    h.active = { id: "m1", start_time: new Date().toISOString() };
    h.endResult = new Error("window gone");
    await act(async () => h.handlers.undo({ meetingId: "m1" } as never));
    expect(useToastStore.getState().toasts.map((t) => t.message)).toContain("window gone");
    const getMeeting = vi.fn().mockResolvedValue(null);
    await runPostMeeting("m1", { getMeeting, sleep: () => Promise.resolve(), markPending: () => Promise.resolve(), clearPending: () => Promise.resolve() } as never);
    expect(getMeeting).toHaveBeenCalled();
  });

  it("Undo leaves a meeting alone once it has run for more than a minute", async () => {
    await mount();
    h.active = { id: "m1", start_time: new Date(Date.now() - 61_000).toISOString() };
    await act(async () => h.handlers.undo({ meetingId: "m1" } as never));
    expect(h.calls).toEqual([]);
    expect(useToastStore.getState().toasts.map((t) => t.message)).toContain("Too late to undo. You can end the meeting instead.");
  });

  it("Undo leaves a newer meeting alone", async () => {
    await mount();
    h.active = { id: "m2", start_time: new Date().toISOString() };
    await act(async () => h.handlers.undo({ meetingId: "m1" } as never));
    expect(h.calls).toEqual([]);
  });

  it("two starts at once make one meeting, the other waits and gives up", async () => {
    vi.useFakeTimers();
    // Like the real store: starting is on from the first synchronous step, the meeting is set at the end.
    h.startFlow = vi.fn(async () => {
      h.starting = true;
      await new Promise((resolve) => setTimeout(resolve, 100));
      h.active = { id: "m1", start_time: new Date().toISOString() };
      h.starting = false;
    });
    await mount();
    await act(async () => {
      h.handlers.start({ title: "A", scenario: "interview", detected: zoom } as never);
      h.handlers.autostart({ meeting: zoom, auto_dismiss_secs: 60, default_scenario: "interview" } as never);
      await vi.advanceTimersByTimeAsync(11_000);
    });
    expect(h.startFlow).toHaveBeenCalledTimes(1);
    expect(h.calls).toContain("dismiss");
    // The one that gave up never asked for a quiet start.
    expect(consumeQuietStart()).toBe(false);
  });

  it("an automatic start waits for a manual start that is still setting up, and does not start a second flow", async () => {
    vi.useFakeTimers();
    h.starting = true;
    await mount();
    await act(async () => {
      h.handlers.autostart({ meeting: zoom, auto_dismiss_secs: 60, default_scenario: "interview" } as never);
      await vi.advanceTimersByTimeAsync(1_000);
      h.active = { id: "manual", start_time: new Date().toISOString() };
      h.starting = false;
      await vi.advanceTimersByTimeAsync(11_000);
    });
    expect(h.startFlow).not.toHaveBeenCalled();
    expect(consumeQuietStart()).toBe(false);
  });

  it("Open brings the meeting window forward", async () => {
    await mount();
    await act(async () => h.handlers.open());
    expect(h.calls).toEqual(["overlay"]);
  });
});
