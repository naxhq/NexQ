import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The prompt window's own connections: what the backend and the other windows tell it, and what it tells them.
const window_ = vi.hoisted(() => ({
  onCall: (_info: unknown) => {},
  onIsland: (_pill: unknown) => {},
  onIslandClosed: () => {},
  onCallEnded: () => {},
  island: null as unknown,
  sent: [] as Array<[string, unknown?]>,
  saved: {} as Record<string, unknown>,
}));
vi.mock("../lib/events", () => ({
  emitStartDetectedMeeting: (payload: unknown) => {
    window_.sent.push(["start", payload]);
    return Promise.resolve();
  },
  emitUndoDetectedMeeting: (payload: unknown) => {
    window_.sent.push(["undo", payload]);
    return Promise.resolve();
  },
  emitOpenDetectedMeeting: () => {
    window_.sent.push(["open"]);
    return Promise.resolve();
  },
  onDetectedMeetingEnded: (handler: () => void) => {
    window_.onCallEnded = handler;
    return Promise.resolve(() => {});
  },
  onMeetingDetected: (handler: (info: unknown) => void) => {
    window_.onCall = handler;
    return Promise.resolve(() => {});
  },
  onMeetingIsland: (handler: (pill: unknown) => void) => {
    window_.onIsland = handler;
    return Promise.resolve(() => {});
  },
  onMeetingIslandClosed: (handler: () => void) => {
    window_.onIslandClosed = handler;
    return Promise.resolve(() => {});
  },
}));
vi.mock("../lib/ipc", () => ({
  dismissMeetingPrompt: () => {
    window_.sent.push(["dismiss"]);
    return Promise.resolve();
  },
  getDetectedMeeting: () => Promise.resolve(null),
  getMeetingIsland: () => Promise.resolve(window_.island),
  meetingPromptAccepted: () => {
    window_.sent.push(["accepted"]);
    return Promise.resolve();
  },
  keepMeetingGoing: () => {
    window_.sent.push(["keep"]);
    return Promise.resolve();
  },
  endDetectedMeetingNow: () => {
    window_.sent.push(["end"]);
    return Promise.resolve();
  },
  setMeetingPromptHitArea: (area: unknown) => {
    window_.sent.push(["hit", area]);
    return Promise.resolve();
  },
}));
vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({ get: async (key: string) => window_.saved[key], set: async () => {} }),
}));

import { MeetingPrompt, MeetingPromptWindow } from "./MeetingPrompt";
import { useScenarioStore } from "../stores/scenarioStore";
import { FALLBACK_GENERAL, useWorkspaceStore } from "../stores/workspaceStore";
import type { MeetingPromptInfo, ScenarioTemplate } from "../lib/types";

const boardReview = {
  id: "custom_1",
  name: "Board review",
  description: "Custom scenario",
  is_custom: true,
} as ScenarioTemplate;

const info = (over: Partial<MeetingPromptInfo["meeting"]> = {}, secs = 60): MeetingPromptInfo => ({
  meeting: { app: "zoom", app_name: "Zoom", title: null, ...over },
  auto_dismiss_secs: secs,
  default_scenario: "interview",
});

afterEach(() => {
  useScenarioStore.setState({ customScenarios: [] });
  window_.saved = {};
  window_.island = null;
  window_.sent = [];
});

describe("MeetingPrompt", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 9, 23, 15, 2));
  });
  afterEach(() => vi.useRealTimers());

  it("offers custom scenarios after the built-ins, by keyboard too", () => {
    useScenarioStore.setState({ customScenarios: [boardReview] });
    const onStart = vi.fn();
    render(<MeetingPrompt info={info()} onStart={onStart} onDismiss={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: /Meeting type/ }));
    const options = screen.getAllByRole("option");
    expect(options[options.length - 1]).toHaveTextContent("Board review");

    fireEvent.keyDown(window, { key: "End" });
    fireEvent.keyDown(window, { key: "Enter" });
    expect(screen.getByRole("button", { name: "Meeting type: Board review" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Start NexQ/ }));
    expect(onStart).toHaveBeenCalledWith(expect.any(String), "custom_1");
  });

  it("opens on a custom default scenario", () => {
    useScenarioStore.setState({ customScenarios: [boardReview] });
    render(<MeetingPrompt info={{ ...info(), default_scenario: "custom_1" }} onStart={() => {}} onDismiss={() => {}} />);
    expect(screen.getByRole("button", { name: "Meeting type: Board review" })).toBeInTheDocument();
  });

  it("starts as Team Meeting when its default scenario was deleted", () => {
    const onStart = vi.fn();
    render(<MeetingPrompt info={{ ...info(), default_scenario: "custom_deleted" }} onStart={onStart} onDismiss={() => {}} />);
    expect(screen.getByRole("button", { name: "Meeting type: Team Meeting" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Start NexQ/ }));
    expect(onStart).toHaveBeenCalledWith(expect.any(String), "team_meeting");
  });

  it("starts a meeting named after the call, with the default scenario", () => {
    const onStart = vi.fn();
    render(<MeetingPrompt info={info({ title: "Weekly sync" })} onStart={onStart} onDismiss={() => {}} />);
    expect(screen.getByText("Zoom meeting detected")).toBeInTheDocument();
    expect(screen.getByLabelText("Meeting name")).toHaveValue("Weekly sync");
    fireEvent.click(screen.getByRole("button", { name: /Start NexQ/ }));
    expect(onStart).toHaveBeenCalledWith("Weekly sync — Meeting 2026-10-23 15:02", "interview");
  });

  it("uses the app's name without a title, and an edited name and type when given", () => {
    const onStart = vi.fn();
    render(<MeetingPrompt info={info()} onStart={onStart} onDismiss={() => {}} />);
    fireEvent.keyDown(window, { key: "Enter" });
    expect(onStart).toHaveBeenLastCalledWith("Zoom — Meeting 2026-10-23 15:02", "interview");

    fireEvent.change(screen.getByLabelText("Meeting name"), { target: { value: "Board review" } });
    fireEvent.click(screen.getByRole("button", { name: /Meeting type/ }));
    fireEvent.click(screen.getByRole("option", { name: /Team Meeting/ }));
    fireEvent.click(screen.getByRole("button", { name: /Start NexQ/ }));
    expect(onStart).toHaveBeenLastCalledWith("Board review — Meeting 2026-10-23 15:02", "team_meeting");
  });

  it("goes away after the timeout, but not while hovered; Escape dismisses", () => {
    const onDismiss = vi.fn();
    render(<MeetingPrompt info={info({}, 2)} onStart={() => {}} onDismiss={onDismiss} />);
    const card = screen.getByRole("dialog");
    fireEvent.mouseEnter(card);
    act(() => vi.advanceTimersByTime(3000));
    expect(onDismiss).not.toHaveBeenCalled();
    fireEvent.mouseLeave(card);
    act(() => vi.advanceTimersByTime(2100));
    expect(onDismiss).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onDismiss).toHaveBeenCalledTimes(2);
  });

  it("stays until the call ends when the timeout is off", () => {
    const onDismiss = vi.fn();
    render(<MeetingPrompt info={info({}, 0)} onStart={() => {}} onDismiss={onDismiss} />);
    act(() => vi.advanceTimersByTime(600_000));
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it("picks the meeting type from its menu with the keyboard, making room for it", () => {
    const onStart = vi.fn();
    const onMenuToggle = vi.fn();
    render(<MeetingPrompt info={info()} onStart={onStart} onDismiss={() => {}} onMenuToggle={onMenuToggle} />);
    const chevron = screen.getByRole("button", { name: "Meeting type: Interview" });
    fireEvent.click(chevron);
    expect(onMenuToggle).toHaveBeenLastCalledWith(true);
    const options = screen.getAllByRole("option");
    expect(options).toHaveLength(5);
    expect(screen.getByRole("option", { selected: true })).toHaveTextContent("Interview");
    expect(document.activeElement).toBe(screen.getByRole("option", { name: /Interview/ }));

    fireEvent.keyDown(window, { key: "ArrowDown" }); // Webinar
    fireEvent.keyDown(window, { key: "Enter" });
    expect(onMenuToggle).toHaveBeenLastCalledWith(false);
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(onStart).not.toHaveBeenCalled(); // Enter chose, it didn't start

    fireEvent.click(screen.getByRole("button", { name: /Start NexQ/ }));
    expect(onStart).toHaveBeenLastCalledWith("Zoom — Meeting 2026-10-23 15:02", "webinar");
  });

  it("Escape closes the open menu without dismissing the prompt", () => {
    const onDismiss = vi.fn();
    render(<MeetingPrompt info={info()} onStart={() => {}} onDismiss={onDismiss} />);
    fireEvent.click(screen.getByRole("button", { name: /Meeting type/ }));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(onDismiss).not.toHaveBeenCalled();
  });
});

describe("MeetingPromptWindow", () => {
  it("reads the saved scenarios again for each call, since it stays open between calls", async () => {
    render(<MeetingPromptWindow />);
    window_.saved.customScenarios = [boardReview];
    await act(async () => {
      window_.onCall({ ...info(), default_scenario: "custom_1" });
    });
    expect(await screen.findByRole("button", { name: "Meeting type: Board review" })).toBeInTheDocument();
  });

  const pill = (over: Record<string, unknown> = {}) => ({
    phase: "started",
    meeting_id: "m1",
    app: "zoom",
    app_name: "Zoom",
    title: null,
    ends_in_ms: null,
    ...over,
  });

  it("Start turns the card into a pill and starts the meeting for that call, once the backend has the window", async () => {
    render(<MeetingPromptWindow />);
    await act(async () => {
      window_.onCall(info({ title: "Weekly sync" }));
    });
    fireEvent.click(await screen.findByRole("button", { name: /Start NexQ/ }));
    expect(await screen.findByRole("status")).toHaveTextContent("Starting");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await act(async () => {});
    expect(window_.sent.map((e) => e[0])).toEqual(["accepted", "start"]);
    expect(window_.sent[1][1]).toMatchObject({
      scenario: "interview",
      detected: { app: "zoom", app_name: "Zoom", title: "Weekly sync" },
    });
    // The meeting runs: the same window says so.
    await act(async () => {
      window_.onIsland(pill());
    });
    expect(screen.getByText("Meeting started")).toBeInTheDocument();
    expect(screen.queryByText("Starting")).not.toBeInTheDocument();
  });

  it("gives up on a start that never reports back", async () => {
    vi.useFakeTimers();
    try {
      render(<MeetingPromptWindow />);
      await act(async () => {
        window_.onCall(info());
      });
      fireEvent.click(screen.getByRole("button", { name: /Start NexQ/ }));
      await act(async () => {});
      act(() => vi.advanceTimersByTime(12_100));
      expect(window_.sent.some((e) => e[0] === "dismiss")).toBe(true);
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("opens straight on a pill when the backend opened the window for one", async () => {
    window_.island = pill({ phase: "ending", ends_in_ms: 18_000 });
    render(<MeetingPromptWindow />);
    expect(await screen.findByText("Call ended")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Keep going" })).toBeInTheDocument();
  });

  it("the call ending takes the offer away but never a pill", async () => {
    render(<MeetingPromptWindow />);
    await act(async () => {
      window_.onCall(info());
    });
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    act(() => window_.onCallEnded());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await act(async () => {
      window_.onIsland(pill({ phase: "ending", ends_in_ms: 30_000 }));
    });
    act(() => window_.onCallEnded());
    expect(screen.getByText("Call ended")).toBeInTheDocument();
    // The backend closes the pill when the call is back, or when the meeting ends.
    act(() => window_.onIslandClosed());
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("reports the compact hit area for the offer card and the morphed pill when laid out", async () => {
    let mode: "offer" | "pill" = "offer";
    const rect = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const role = this.getAttribute("role");
      if (mode === "offer" && role === "dialog") {
        return { left: 8, top: 8, right: 472, bottom: 96, width: 464, height: 88, x: 8, y: 8, toJSON: () => ({}) } as DOMRect;
      }
      if (mode === "pill" && role === "status") {
        return { left: 130, top: 8, right: 350, bottom: 64, width: 220, height: 56, x: 130, y: 8, toJSON: () => ({}) } as DOMRect;
      }
      return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
    });
    render(<MeetingPromptWindow />);
    await act(async () => {
      window_.onCall(info());
    });
    expect(window_.sent).toContainEqual(["hit", { x: 4, y: 4, width: 472, height: 96 }]);
    window_.sent = [];
    mode = "pill";
    await act(async () => {
      window_.onIsland(pill());
    });
    expect(window_.sent).toContainEqual(["hit", { x: 126, y: 4, width: 228, height: 64 }]);
    rect.mockRestore();
  });

  it("Undo asks for the meeting to be undone; Open asks for the meeting window; both close the pill", async () => {
    render(<MeetingPromptWindow />);
    await act(async () => {
      window_.onIsland(pill());
    });
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(window_.sent).toContainEqual(["undo", { meetingId: "m1" }]);
    expect(window_.sent).toContainEqual(["dismiss"]);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    window_.sent = [];
    await act(async () => {
      window_.onIsland(pill());
    });
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    expect(window_.sent.map((e) => e[0])).toEqual(["open", "dismiss"]);
  });

  it("Keep going and End now tell the backend, which closes the window", async () => {
    render(<MeetingPromptWindow />);
    await act(async () => {
      window_.onIsland(pill({ phase: "ending", ends_in_ms: 30_000 }));
    });
    fireEvent.click(screen.getByRole("button", { name: "Keep going" }));
    expect(window_.sent).toEqual([["keep"]]);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    window_.sent = [];
    await act(async () => {
      window_.onIsland(pill({ phase: "ending", ends_in_ms: 30_000 }));
    });
    fireEvent.click(screen.getByRole("button", { name: "End now" }));
    expect(window_.sent).toEqual([["end"]]);
  });
});

describe("MeetingPrompt workspaces", () => {
  const general = { id: "general", name: "General", description: "", default_scenario: null, archived: false, is_default: true, color: null } as never;
  const acme = { id: "acme", name: "Acme", description: "A client", default_scenario: "webinar", archived: false, is_default: false, color: "teal" } as never;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 9, 23, 15, 2));
    useWorkspaceStore.setState({ workspaces: [general, acme] });
  });
  afterEach(() => {
    vi.useRealTimers();
    useWorkspaceStore.setState({ workspaces: [FALLBACK_GENERAL] });
  });

  it("has no picker when there is only General", () => {
    useWorkspaceStore.setState({ workspaces: [FALLBACK_GENERAL] });
    render(<MeetingPrompt info={info()} onStart={() => {}} onDismiss={() => {}} />);
    expect(screen.queryByRole("button", { name: /^Workspace:/ })).toBeNull();
  });

  it("starts in the default workspace unless one is picked, without saying which", () => {
    const onStart = vi.fn();
    render(<MeetingPrompt info={info()} onStart={onStart} onDismiss={() => {}} />);
    expect(screen.getByRole("button", { name: "Workspace: General" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Start NexQ/ }));
    expect(onStart).toHaveBeenCalledWith(expect.any(String), "interview");
  });

  it("picks a workspace from our own list, making room for it, and carries its scenario", () => {
    const onStart = vi.fn();
    const onMenuToggle = vi.fn();
    render(<MeetingPrompt info={info()} onStart={onStart} onDismiss={() => {}} onMenuToggle={onMenuToggle} />);
    fireEvent.click(screen.getByRole("button", { name: "Workspace: General" }));
    expect(onMenuToggle).toHaveBeenLastCalledWith(true);
    expect(screen.getByRole("listbox", { name: "Workspace" })).toBeInTheDocument();
    expect(screen.getAllByRole("option")).toHaveLength(2);
    expect(screen.getByRole("option", { selected: true })).toHaveTextContent("General");
    fireEvent.keyDown(window, { key: "ArrowDown" });
    fireEvent.keyDown(window, { key: "Enter" });
    expect(onMenuToggle).toHaveBeenLastCalledWith(false);
    expect(screen.getByRole("button", { name: "Workspace: Acme" })).toBeInTheDocument();
    // The workspace's scenario replaces "Start as" until one is picked here.
    expect(screen.getByRole("button", { name: "Meeting type: Webinar" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Start NexQ/ }));
    expect(onStart).toHaveBeenCalledWith(expect.any(String), "webinar", "acme");
  });

  it("a scenario picked here survives a change of workspace", () => {
    const onStart = vi.fn();
    render(<MeetingPrompt info={info()} onStart={onStart} onDismiss={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: /Meeting type/ }));
    fireEvent.click(screen.getByRole("option", { name: /Team Meeting/ }));
    fireEvent.click(screen.getByRole("button", { name: "Workspace: General" }));
    fireEvent.click(screen.getByRole("option", { name: /Acme/ }));
    fireEvent.click(screen.getByRole("button", { name: /Start NexQ/ }));
    expect(onStart).toHaveBeenCalledWith(expect.any(String), "team_meeting", "acme");
  });

  it("Escape closes the workspace list without dismissing the prompt", () => {
    const onDismiss = vi.fn();
    render(<MeetingPrompt info={info()} onStart={() => {}} onDismiss={onDismiss} />);
    fireEvent.click(screen.getByRole("button", { name: "Workspace: General" }));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(onDismiss).not.toHaveBeenCalled();
  });
});
