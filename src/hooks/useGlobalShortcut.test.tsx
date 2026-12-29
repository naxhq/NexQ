import { act, cleanup, render, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LLMProviderType, Meeting, TranscriptSegment } from "../lib/types";

const shortcuts = vi.hoisted(() => new Map<string, (event: { state: string }) => void>());
const captureFailure = vi.hoisted(() => ({ message: "" }));
const registerFailure = vi.hoisted(() => ({ key: "" }));
const emitted = vi.hoisted(() => [] as Array<[string, unknown]>);
const invoked = vi.hoisted(() => [] as Array<[string, Record<string, unknown> | undefined]>);
const eventHandlers = vi.hoisted(() => new Map<string, () => void>());
const windowState = vi.hoisted(() => ({ overlayVisible: false }));
/** The desktop portal (Wayland): what get_portal_shortcuts answers (null: not Linux, so off). */
const portal = vi.hoisted(() => ({ status: null as unknown }));
/** Listeners on one window (`getCurrentWebviewWindow().listen`), by "label:event". */
const windowHandlers = vi.hoisted(() => new Map<string, (event: { payload: unknown }) => void>());
vi.mock("../lib/globalShortcut", () => ({
  register: async (key: string, handler: (event: { state: string }) => void) => {
    if (key === registerFailure.key) throw new Error("already registered");
    shortcuts.set(key, handler);
  },
  unregister: async (key: string) => { shortcuts.delete(key); },
}));
vi.mock("@tauri-apps/api/event", () => ({
  listen: async (event: string, handler: () => void) => {
    eventHandlers.set(event, handler);
    return () => { eventHandlers.delete(event); };
  },
  emit: async (event: string, payload?: unknown) => { emitted.push([event, payload]); },
}));
vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({ set: async () => {}, get: async () => undefined }),
}));
vi.mock("@tauri-apps/api/core", () => ({
  invoke: async (command: string, args?: Record<string, unknown>) => {
    invoked.push([command, args]);
    if (command === "start_capture" && captureFailure.message) throw captureFailure.message;
    if (command === "start_meeting") {
      const meeting: Meeting = {
        id: "shortcut-meeting", title: "Shortcut meeting", start_time: "2026-10-24T00:00:00Z",
        end_time: null, duration_seconds: null, transcript: [], ai_interactions: [],
        summary: null, config_snapshot: null,
      };
      return JSON.stringify(meeting);
    }
    if (command === "get_portal_shortcuts") return portal.status;
    if (command === "bind_portal_shortcuts") {
      const wanted = (args?.shortcuts ?? []) as Array<{ id: string; preferred_trigger: string }>;
      return { state: "active", shortcuts: wanted.map((w) => ({ id: w.id, trigger: w.preferred_trigger })) };
    }
    return null;
  },
}));

const stores: Array<{ getState: () => { stopTimer: () => void } }> = [];

async function mountWindow(label: "launcher" | "overlay") {
  const useMeetingStore = await mountHook(label);
  // The launcher holds Ctrl+, too; the overlay's last key is Ctrl+B.
  await waitFor(() => expect(shortcuts.has(label === "launcher" ? "CmdOrCtrl+," : "CmdOrCtrl+B")).toBe(true));
  return useMeetingStore;
}

async function mountHook(label: "launcher" | "overlay", config: Record<string, unknown> = {}) {
  // Static imports would share Zustand stores across the simulated webviews.
  vi.resetModules();
  vi.doMock("@tauri-apps/api/webviewWindow", () => ({
    getCurrentWebviewWindow: () => ({
      label,
      listen: async (event: string, handler: (e: { payload: unknown }) => void) => {
        windowHandlers.set(`${label}:${event}`, handler);
        return () => { windowHandlers.delete(`${label}:${event}`); };
      },
    }),
    WebviewWindow: {
      getByLabel: async (name: string) =>
        name === "overlay" && windowState.overlayVisible
          ? { isVisible: async () => true, isMinimized: async () => false }
          : null,
    },
  }));
  const { useGlobalShortcut } = await import("./useGlobalShortcut");
  const { useMeetingStore } = await import("../stores/meetingStore");
  const { useConfigStore } = await import("../stores/configStore");
  useConfigStore.setState({ _loaded: true, stealthShortcut: "", meetingAudioConfig: null, ...config });
  stores.push(useMeetingStore);
  renderHook(() => useGlobalShortcut());
  return useMeetingStore;
}

beforeEach(() => {
  portal.status = null;
  windowHandlers.clear();
  invoked.length = 0;
  shortcuts.clear();
  eventHandlers.clear();
  windowState.overlayVisible = false;
  captureFailure.message = "";
  registerFailure.key = "";
});
afterEach(() => {
  cleanup();
  for (const store of stores.splice(0)) store.getState().stopTimer();
  vi.restoreAllMocks();
});

it("starts recording in the launcher that owns Web Speech when the overlay loads last", async () => {
  const launcher = await mountWindow("launcher");
  const overlay = await mountWindow("overlay");

  await act(async () => { shortcuts.get("CmdOrCtrl+M")!({ state: "Pressed" }); });
  await waitFor(() => expect(launcher.getState().isRecording || overlay.getState().isRecording).toBe(true));
  await waitFor(() => expect(launcher.getState().isRecording).toBe(true));
  expect(launcher.getState().activeMeeting?.id).toBe("shortcut-meeting");
  expect(overlay.getState().isRecording).toBe(false);
});

it("reports denied audio capture while retaining the created meeting", async () => {
  captureFailure.message = "System audio recording permission denied";
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const launcher = await mountWindow("launcher");
  await act(async () => { shortcuts.get("CmdOrCtrl+M")!({ state: "Pressed" }); });
  await waitFor(() => expect(launcher.getState().isRecording).toBe(true));
  // Every window is told (the overlay is the one on screen).
  await waitFor(() => expect(emitted).toEqual(expect.arrayContaining([
    ["capture_warning", expect.stringContaining("System audio recording permission denied")],
  ])));
  expect(launcher.getState().activeMeeting?.id).toBe("shortcut-meeting");
});

it("a number key stops a running automatic answer and runs what you asked for", async () => {
  const useMeetingStore = await mountWindow("overlay");
  useMeetingStore.setState({ activeMeeting: { id: "m" } as Meeting });
  const { useStreamStore } = await import("../stores/streamStore");
  const { useQuestionStore } = await import("../stores/questionStore");
  useStreamStore.getState().startStream("Assist", "m", "p", { requestId: "auto-1" });
  useQuestionStore.getState().setAutoAnswer({
    requestId: "auto-1", segmentId: "line", question: "Why?", early: false, done: Promise.resolve(),
  });

  await act(async () => {
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "Digit1" }));
  });
  await waitFor(() => expect(invoked.map(([command]) => command)).toContain("generate_assist"));
  expect(invoked.find(([command]) => command === "cancel_generation")?.[1]).toEqual({ requestId: "auto-1" });
});

it("the keys come from Settings > Hotkeys: a changed binding runs the action, the old key stops", async () => {
  const useMeetingStore = await mountWindow("overlay");
  const { useConfigStore } = await import("../stores/configStore");
  useMeetingStore.setState({ activeMeeting: { id: "m" } as Meeting });
  act(() => useConfigStore.getState().setHotkeys({ ...useConfigStore.getState().hotkeys, mode_say: "Q" }));

  await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { code: "Digit1" })); });
  await new Promise((r) => setTimeout(r, 20));
  expect(invoked.map(([command]) => command)).not.toContain("generate_assist");

  await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyQ" })); });
  await waitFor(() => expect(invoked.map(([command]) => command)).toContain("generate_assist"));
  expect(invoked.find(([command]) => command === "generate_assist")?.[1]).toMatchObject({ mode: "WhatToSay" });
});

it("a held action key runs the action once", async () => {
  const useMeetingStore = await mountWindow("overlay");
  useMeetingStore.setState({ activeMeeting: { id: "m" } as Meeting });
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "Digit2" }));
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "Digit2", repeat: true }));
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "Digit2", repeat: true }));
  });
  await waitFor(() => expect(invoked.some(([command]) => command === "generate_assist")).toBe(true));
  expect(invoked.filter(([command]) => command === "generate_assist")).toHaveLength(1);
});

it("a modifier binding such as Ctrl+K runs its action", async () => {
  const useMeetingStore = await mountWindow("overlay");
  const { useConfigStore } = await import("../stores/configStore");
  useMeetingStore.setState({ activeMeeting: { id: "m" } as Meeting });
  act(() => useConfigStore.getState().setHotkeys({ ...useConfigStore.getState().hotkeys, mode_assist: "Ctrl+K" }));
  await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyK", ctrlKey: true })); });
  await waitFor(() => expect(invoked.map(([command]) => command)).toContain("generate_assist"));
  expect(invoked.find(([command]) => command === "generate_assist")?.[1]).toMatchObject({ mode: "Assist" });
});

it("holds the Assist shortcut in the overlay only while a meeting runs", async () => {
  const overlay = await mountWindow("overlay");
  const { DEFAULT_ASSIST_SHORTCUT } = await import("../stores/configStore");
  expect(shortcuts.has(DEFAULT_ASSIST_SHORTCUT)).toBe(false);

  act(() => overlay.setState({ activeMeeting: { id: "m1" } as Meeting }));
  await waitFor(() => expect(shortcuts.has(DEFAULT_ASSIST_SHORTCUT)).toBe(true));

  act(() => overlay.setState({ activeMeeting: null }));
  await waitFor(() => expect(shortcuts.has(DEFAULT_ASSIST_SHORTCUT)).toBe(false));
});

describe("live meeting shortcut hints", () => {
  it("switches the answer panel, buttons and selection bar together as keyboard focus moves", async () => {
    const focus = vi.spyOn(document, "hasFocus").mockReturnValue(false);
    const overlay = await mountWindow("overlay");
    const { AIResponsePanel } = await import("../overlay/AIResponsePanel");
    const { ModeButtons } = await import("../overlay/ModeButtons");
    const { SelectionBar } = await import("../overlay/SelectionBar");
    const { useConfigStore } = await import("../stores/configStore");
    const { container } = render(<><AIResponsePanel /><ModeButtons /><SelectionBar count={2} /><input /></>);
    const panel = () => container.querySelector("kbd")?.textContent;
    const buttons = () => Array.from(container.querySelectorAll('button[aria-label^="Assist"]'), (b) => b.getAttribute("aria-label"));
    const recap = () => container.querySelector('button[aria-label^="Recap"]')?.getAttribute("aria-label");
    const expectAssist = (key: string) => {
      expect(panel()).toBe(key);
      expect(buttons()).toEqual([expect.stringContaining(`(${key})`), expect.stringContaining(`(${key})`)]);
    };
    expect(panel()).toBeUndefined();
    act(() => overlay.setState({ activeMeeting: { id: "hints" } as Meeting }));
    await waitFor(() => expectAssist("Ctrl+Shift+Space"));
    expect(recap()).not.toContain("(4)");
    focus.mockReturnValue(true);
    act(() => { window.dispatchEvent(new Event("focus")); });
    expectAssist("Space");
    expect(recap()).toContain("(4)");
    act(() => container.querySelector("input")!.focus());
    expectAssist("Ctrl+Shift+Space");
    expect(recap()).not.toContain("(4)");
    act(() => container.querySelector<HTMLButtonElement>('button[aria-label^="Recap"]')!.focus());
    expectAssist("Ctrl+Shift+Space");
    expect(recap()).toContain("(4)");
    act(() => useConfigStore.setState({ hotkeys: { ...useConfigStore.getState().hotkeys, mode_assist: "F8" } }));
    expectAssist("F8");
    focus.mockReturnValue(false);
    act(() => { window.dispatchEvent(new Event("blur")); });
    expectAssist("Ctrl+Shift+Space");
    act(() => useConfigStore.setState({ assistShortcut: "CmdOrCtrl+Shift+J" }));
    expect(panel()).toBeUndefined();
    await waitFor(() => expectAssist("Ctrl+Shift+J"));
    act(() => useConfigStore.setState({ globalShortcutsOff: ["assistAnyApp"] }));
    expect(panel()).toBeUndefined();
    expect(buttons().every((name) => !name?.includes("("))).toBe(true);
  });

  it("ignores a late registration after the user changed the binding", async () => {
    vi.spyOn(document, "hasFocus").mockReturnValue(false);
    const overlay = await mountWindow("overlay");
    const api = await import("../lib/globalShortcut");
    const { useConfigStore } = await import("../stores/configStore");
    const { useMeetingShortcutHints } = await import("./useMeetingShortcutHints");
    const initial = useConfigStore.getState().assistShortcut;
    const register = api.register;
    let finish!: () => void;
    const pending = new Promise<void>((resolve) => { finish = resolve; });
    vi.spyOn(api, "register").mockImplementation(async (key, handler) => {
      if (key === initial) await pending;
      return register(key, handler);
    });
    const { result } = renderHook(() => useMeetingShortcutHints().modeKeys.mode_assist);
    await act(async () => overlay.setState({ activeMeeting: { id: "pending" } as Meeting }));
    expect(api.register).toHaveBeenCalledWith(initial, expect.any(Function));
    expect(result.current).toBe("");
    await act(async () => useConfigStore.setState({ assistShortcut: "Ctrl+Alt+F7" }));
    expect(result.current).toBe("Ctrl+Alt+F7");
    await act(async () => finish());
    expect(result.current).toBe("Ctrl+Alt+F7");
    expect(shortcuts.has(initial)).toBe(false);
  });

  it("hides a refused system key and falls back only to a successfully registered binding", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    const overlay = await mountWindow("overlay");
    const { useConfigStore } = await import("../stores/configStore");
    const { useMeetingShortcutHints } = await import("./useMeetingShortcutHints");
    const { useAIActionsStore } = await import("../stores/aiActionsStore");
    const { result } = renderHook(() => useMeetingShortcutHints().modeKeys);
    registerFailure.key = useConfigStore.getState().assistShortcut;
    await act(async () => overlay.setState({ activeMeeting: { id: "hints" } as Meeting }));
    expect(result.current.mode_assist).toBe("Space");
    act(() => useConfigStore.setState({ hotkeys: { ...useConfigStore.getState().hotkeys, mode_assist: "" } }));
    expect(result.current.mode_assist).toBe("");
    await act(async () => useConfigStore.setState({ assistShortcut: "Alt+Shift+K" }));
    expect(result.current.mode_assist).toBe("Alt+Shift+K");
    const { configs } = useAIActionsStore.getState();
    const actions = { ...configs.actions, Assist: { ...configs.actions.Assist, visible: false } };
    act(() => useAIActionsStore.setState({ configs: { ...configs, actions } }));
    expect(result.current.mode_assist).toBe("");
    act(() => useAIActionsStore.setState({ configs }));
    expect(result.current.mode_assist).toBe("Alt+Shift+K");
    act(() => overlay.setState({ activeMeeting: null }));
    expect(result.current.mode_assist).toBe("");
  });
});

it("leaves the Assist shortcut to the overlay", async () => {
  const launcher = await mountWindow("launcher");
  const { DEFAULT_ASSIST_SHORTCUT } = await import("../stores/configStore");
  act(() => launcher.setState({ activeMeeting: { id: "m1" } as Meeting }));
  await new Promise((r) => setTimeout(r, 20));
  expect(shortcuts.has(DEFAULT_ASSIST_SHORTCUT)).toBe(false);
});

it("holds Hide from screen share in the launcher", async () => {
  await mountWindow("launcher");
  const { useConfigStore } = await import("../stores/configStore");
  act(() => useConfigStore.setState({ stealthShortcut: "CmdOrCtrl+Shift+H" }));
  await waitFor(() => expect(shortcuts.has("CmdOrCtrl+Shift+H")).toBe(true));
});

it("leaves Hide from screen share to the launcher, so the two windows never both register it", async () => {
  await mountWindow("overlay");
  const { useConfigStore } = await import("../stores/configStore");
  act(() => useConfigStore.setState({ stealthShortcut: "CmdOrCtrl+Shift+H" }));
  await new Promise((r) => setTimeout(r, 20));
  expect(shortcuts.has("CmdOrCtrl+Shift+H")).toBe(false);
});

it("registers Hide from screen share exactly once, and moves with the edited key", async () => {
  await mountWindow("launcher");
  const { useConfigStore } = await import("../stores/configStore");
  act(() => useConfigStore.setState({ stealthShortcut: "CmdOrCtrl+Shift+H" }));
  await waitFor(() => expect(shortcuts.has("CmdOrCtrl+Shift+H")).toBe(true));
  act(() => useConfigStore.setState({ stealthShortcut: "CmdOrCtrl+Alt+H" }));
  await waitFor(() => expect(shortcuts.has("CmdOrCtrl+Alt+H")).toBe(true));
  expect(shortcuts.has("CmdOrCtrl+Shift+H")).toBe(false);
});

it("does not register Hide from screen share where the system cannot hide a window (Linux without KDE support)", async () => {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (X11; Linux x86_64)");
  await mountWindow("launcher");
  const { useConfigStore } = await import("../stores/configStore");
  act(() => useConfigStore.setState({ stealthShortcut: "CmdOrCtrl+Shift+H" }));
  await new Promise((r) => setTimeout(r, 30));
  expect(shortcuts.has("CmdOrCtrl+Shift+H")).toBe(false);
});

describe("capture screen shortcut", () => {
  // Pin the platform so the tests don't follow the host's.
  beforeEach(() => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (Windows NT 10.0; Win64; x64)");
  });

  async function overlayWithProvider(provider: LLMProviderType) {
    const overlay = await mountWindow("overlay");
    const { DEFAULT_CAPTURE_SHORTCUT, useConfigStore } = await import("../stores/configStore");
    useConfigStore.setState({ llmProvider: provider });
    return { overlay, useConfigStore, key: DEFAULT_CAPTURE_SHORTCUT };
  }
  const captured = () => invoked.map(([command]) => command).includes("capture_screen_under_cursor");

  it("only advertises capture while the meeting holds the key, independent of focus", async () => {
    const { overlay, useConfigStore } = await overlayWithProvider("claude_cli");
    const { useMeetingShortcutHints } = await import("./useMeetingShortcutHints");
    const { result } = renderHook(() => useMeetingShortcutHints().overlayKey("capture"));
    expect(result.current).toBe("");
    await act(async () => overlay.setState({ activeMeeting: { id: "test" } as Meeting }));
    expect(result.current).toBe("Ctrl+Shift+S");
    act(() => useConfigStore.setState({ globalShortcutsOff: ["capture"] }));
    expect(result.current).toBe("");
    await act(async () => useConfigStore.setState({ globalShortcutsOff: [], llmProvider: "antigravity_cli" }));
    expect(result.current).toBe("");
  });

  it("is Ctrl+Shift+S by default", async () => {
    const { key } = await overlayWithProvider("claude_cli");
    expect(key).toBe("CmdOrCtrl+Shift+S");
  });

  it("is held in the overlay only during a meeting with a provider that reads images", async () => {
    const { overlay, useConfigStore, key } = await overlayWithProvider("claude_cli");
    expect(shortcuts.has(key)).toBe(false);

    act(() => overlay.setState({ activeMeeting: { id: "m1" } as Meeting }));
    await waitFor(() => expect(shortcuts.has(key)).toBe(true));

    // Another provider can't read images: the key goes back to other apps.
    act(() => useConfigStore.setState({ llmProvider: "openai" }));
    await waitFor(() => expect(shortcuts.has(key)).toBe(false));
    act(() => useConfigStore.setState({ llmProvider: "claude_cli" }));
    await waitFor(() => expect(shortcuts.has(key)).toBe(true));

    act(() => overlay.setState({ activeMeeting: null }));
    await waitFor(() => expect(shortcuts.has(key)).toBe(false));
  });

  it("is not held with another provider even during a meeting", async () => {
    const { overlay, key } = await overlayWithProvider("openai");
    act(() => overlay.setState({ activeMeeting: { id: "m1" } as Meeting }));
    await waitFor(() => expect(shortcuts.has("CmdOrCtrl+Shift+Space")).toBe(true));
    expect(shortcuts.has(key)).toBe(false);
  });

  it("is left to the overlay", async () => {
    const launcher = await mountWindow("launcher");
    const { DEFAULT_CAPTURE_SHORTCUT, useConfigStore } = await import("../stores/configStore");
    useConfigStore.setState({ llmProvider: "claude_cli" });
    act(() => launcher.setState({ activeMeeting: { id: "m1" } as Meeting }));
    await new Promise((r) => setTimeout(r, 20));
    expect(shortcuts.has(DEFAULT_CAPTURE_SHORTCUT)).toBe(false);
  });

  it("captures when pressed, and ignores the key release", async () => {
    const { overlay, key } = await overlayWithProvider("claude_cli");
    act(() => overlay.setState({ activeMeeting: { id: "m1" } as Meeting }));
    await waitFor(() => expect(shortcuts.has(key)).toBe(true));

    await act(async () => { shortcuts.get(key)!({ state: "Released" }); });
    expect(captured()).toBe(false);
    await act(async () => { shortcuts.get(key)!({ state: "Pressed" }); });
    await waitFor(() => expect(captured()).toBe(true));
  });

  it("yields to Assist when bound to the same keys", async () => {
    const { overlay, useConfigStore } = await overlayWithProvider("claude_cli");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    act(() => useConfigStore.setState({ assistShortcut: "Ctrl+Shift+S" }));
    act(() => overlay.setState({ activeMeeting: { id: "m1" } as Meeting }));
    await waitFor(() => expect(shortcuts.has("Ctrl+Shift+S")).toBe(true));
    await new Promise((r) => setTimeout(r, 30));
    // Assist holds it; pressing it does not capture.
    await act(async () => { shortcuts.get("Ctrl+Shift+S")!({ state: "Pressed" }); });
    await new Promise((r) => setTimeout(r, 20));
    expect(captured()).toBe(false);
  });

  it("yields to Hide from screen share when bound to the same keys", async () => {
    const { overlay, useConfigStore, key } = await overlayWithProvider("claude_cli");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    act(() => useConfigStore.setState({ stealthShortcut: key }));
    act(() => overlay.setState({ activeMeeting: { id: "m1" } as Meeting }));
    await new Promise((r) => setTimeout(r, 30));
    // The overlay takes neither: capture yields, and the launcher holds Hide from screen share.
    expect(shortcuts.has(key)).toBe(false);
    expect(captured()).toBe(false);
  });

  it("never takes a built-in shortcut", async () => {
    const { overlay, useConfigStore } = await overlayWithProvider("claude_cli");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    act(() => useConfigStore.setState({ captureShortcut: "CmdOrCtrl+B" }));
    act(() => overlay.setState({ activeMeeting: { id: "m1" } as Meeting }));
    await new Promise((r) => setTimeout(r, 30));
    await act(async () => { shortcuts.get("CmdOrCtrl+B")?.({ state: "Pressed" }); });
    await new Promise((r) => setTimeout(r, 20));
    expect(captured()).toBe(false);
  });

  it("is registered on macOS too", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)");
    const { overlay, key } = await overlayWithProvider("claude_cli");
    act(() => overlay.setState({ activeMeeting: { id: "m1" } as Meeting }));
    await waitFor(() => expect(shortcuts.has(key)).toBe(true));
  });
  it("is registered on Linux too", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (X11; Linux x86_64)");
    const { overlay, key } = await overlayWithProvider("claude_cli");
    act(() => overlay.setState({ activeMeeting: { id: "m1" } as Meeting }));
    await waitFor(() => expect(shortcuts.has(key)).toBe(true));
  });

  it("tells the user once, pointing to Settings, when the key can't be registered", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    registerFailure.key = "CmdOrCtrl+Shift+S";
    const { overlay, useConfigStore } = await overlayWithProvider("claude_cli");
    const { useToastStore } = await import("../stores/toastStore");
    const toasts = () => useToastStore.getState().toasts.filter((t) => t.message.includes("Settings > Hotkeys"));

    act(() => overlay.setState({ activeMeeting: { id: "m1" } as Meeting }));
    await waitFor(() => expect(toasts()).toHaveLength(1));
    expect(toasts()[0].message).toContain("Ctrl+Shift+S");
    expect(toasts()[0].type).toBe("warning");

    // A second try (another meeting, the provider switched back) stays quiet.
    useToastStore.setState({ toasts: [] });
    act(() => overlay.setState({ activeMeeting: null }));
    act(() => useConfigStore.setState({ llmProvider: "openai" }));
    act(() => useConfigStore.setState({ llmProvider: "claude_cli" }));
    act(() => overlay.setState({ activeMeeting: { id: "m2" } as Meeting }));
    await new Promise((r) => setTimeout(r, 50));
    expect(toasts()).toHaveLength(0);
  });
});

describe("Settings shortcut (Ctrl+,)", () => {
  const press = () => act(async () => { shortcuts.get("CmdOrCtrl+,")!({ state: "Pressed" }); });

  it("opens the dashboard's Settings page from the launcher and closes it again", async () => {
    const launcher = await mountWindow("launcher");
    await press();
    await waitFor(() => expect(launcher.getState().currentView).toBe("settings"));
    await press();
    await waitFor(() => expect(launcher.getState().currentView).toBe("launcher"));
  });

  it("is held by the launcher only, so the overlay window cannot take the key over", async () => {
    await mountWindow("launcher");
    const launcherHandler = shortcuts.get("CmdOrCtrl+,");
    await mountWindow("overlay");
    expect(shortcuts.get("CmdOrCtrl+,")).toBe(launcherHandler);
  });

  it("hands the press to the overlay window while the meeting overlay is on screen", async () => {
    const launcher = await mountWindow("launcher");
    const overlay = await mountWindow("overlay");
    overlay.setState({ currentView: "overlay" });
    windowState.overlayVisible = true;
    emitted.length = 0;

    await press();
    await waitFor(() => expect(emitted).toEqual([["nexq:toggle_settings", undefined]]));
    expect(launcher.getState().currentView).toBe("launcher");

    // The overlay window toggles its own Settings panel when told.
    await act(async () => { eventHandlers.get("nexq:toggle_settings")!(); });
    expect(overlay.getState().settingsOpen).toBe(true);
    await act(async () => { eventHandlers.get("nexq:toggle_settings")!(); });
    expect(overlay.getState().settingsOpen).toBe(false);
  });
});

describe("meeting shortcut (Ctrl+M) and demos", () => {
  const press = () => act(async () => { shortcuts.get("CmdOrCtrl+M")!({ state: "Pressed" }); });
  const commands = () => invoked.map(([command]) => command);

  it("during a demo exits the demo and starts a real meeting, never ending the demo's", async () => {
    const launcher = await mountWindow("launcher");
    const { useDemoStore } = await import("../demo/demoStore");
    act(() => {
      useDemoStore.getState().activate("live-interview", "play");
      launcher.setState({ activeMeeting: { id: "demo-meeting" } as Meeting, isRecording: true });
    });

    await press();
    await waitFor(() => expect(launcher.getState().activeMeeting?.id).toBe("shortcut-meeting"));
    expect(useDemoStore.getState().isDemoActive).toBe(false);
    expect(commands()).toContain("start_meeting");
    expect(commands()).not.toContain("stop_capture");
    expect(commands()).not.toContain("append_transcript_segment");
    expect(commands()).not.toContain("end_meeting");
  });

  it("starts no second meeting while one is still starting (a tray start under way)", async () => {
    const launcher = await mountWindow("launcher");
    act(() => launcher.setState({ meetingStarting: true }));

    await press();
    await new Promise((r) => setTimeout(r, 30));
    expect(commands()).not.toContain("start_meeting");
    expect(launcher.getState().activeMeeting).toBeNull();
  });

  it("with a real meeting still ends it", async () => {
    const launcher = await mountWindow("launcher");
    act(() => launcher.setState({ activeMeeting: { id: "real" } as Meeting, isRecording: true }));

    await press();
    await waitFor(() => expect(launcher.getState().activeMeeting).toBeNull());
    expect(commands()).toContain("stop_capture");
    expect(commands()).toContain("end_meeting");
    expect(commands()).not.toContain("start_meeting");
  });

  it("ending a demo's meeting by any other path leaves the demo without stopping capture or saving", async () => {
    const launcher = await mountWindow("launcher");
    const { useDemoStore } = await import("../demo/demoStore");
    act(() => {
      useDemoStore.getState().activate("live-interview", "play");
      launcher.setState({ activeMeeting: { id: "demo-meeting" } as Meeting });
    });

    await act(async () => { await launcher.getState().endMeetingFlow(); });
    expect(useDemoStore.getState().isDemoActive).toBe(false);
    expect(commands()).not.toContain("stop_capture");
    expect(commands()).not.toContain("end_meeting");
  });
});

describe("Ctrl+B and the in-meeting keys leave editors and buttons alone", () => {
  afterEach(() => { document.body.innerHTML = ""; });

  it("asks Assist, Say and F/U about the picked lines by id, respecting remapped keys", async () => {
    const meeting = await mountWindow("overlay");
    const { useTranscriptStore } = await import("../stores/transcriptStore");
    const { useConfigStore } = await import("../stores/configStore");
    const actions = await import("../lib/autoAnswer");
    const run = vi.spyOn(actions, "runYourAction").mockResolvedValue();
    meeting.setState({ activeMeeting: { id: "m" } as Meeting });
    const lines: TranscriptSegment[] = [
      { id: "a", text: "Earlier question?", speaker: "Them", timestamp_ms: 1000, is_final: true, confidence: 1 },
      { id: "b", text: "My clarification", speaker: "User", timestamp_ms: 20_000, is_final: true, confidence: 1 },
      { id: "c", text: "Unrelated latest question?", speaker: "Them", timestamp_ms: 40_000, is_final: true, confidence: 1 },
    ];
    useTranscriptStore.setState({ segments: lines, selectedSegmentIds: ["b", "a"] });
    useConfigStore.setState({ hotkeys: { ...useConfigStore.getState().hotkeys, mode_assist: "q" } });
    const press = (code: string, key: string) =>
      document.body.dispatchEvent(new KeyboardEvent("keydown", { code, key, bubbles: true, cancelable: true }));

    press("KeyQ", "q");
    expect(run).toHaveBeenCalledOnce();
    // ids and a count: never the text of the lines (the backend fences it)
    expect(run).toHaveBeenLastCalledWith("Assist", undefined, undefined, { segmentIds: ["b", "a"], count: 2 });
    expect(JSON.stringify(run.mock.calls)).not.toContain("Earlier question?");
    expect(useTranscriptStore.getState().selectedSegmentIds).toEqual([]);

    // nothing picked: the key works as before
    press("KeyQ", "q");
    expect(run).toHaveBeenLastCalledWith("Assist");

    // the other answer actions take the lines too; the ones that work on the meeting do not
    const hk = useConfigStore.getState().hotkeys;
    useConfigStore.setState({ hotkeys: { ...hk, mode_say: "w", mode_followup: "f", mode_recap: "r" } });
    useTranscriptStore.setState({ selectedSegmentIds: ["c"] });
    press("KeyW", "w");
    expect(run).toHaveBeenLastCalledWith("WhatToSay", undefined, undefined, { segmentIds: ["c"], count: 1 });
    useTranscriptStore.setState({ selectedSegmentIds: ["c"] });
    press("KeyF", "f");
    expect(run).toHaveBeenLastCalledWith("FollowUp", undefined, undefined, { segmentIds: ["c"], count: 1 });
    useTranscriptStore.setState({ selectedSegmentIds: ["c"] });
    press("KeyR", "r");
    expect(run).toHaveBeenLastCalledWith("Recap");
    expect(useTranscriptStore.getState().selectedSegmentIds).toEqual(["c"]);
    run.mockRestore();
  });

  it("hands Ctrl+B to a focused rich-text editor (bold) instead of switching windows", async () => {
    await mountWindow("overlay");
    const editor = document.createElement("div");
    editor.setAttribute("contenteditable", "true");
    editor.tabIndex = 0;
    document.body.appendChild(editor);
    editor.focus();
    const seen: KeyboardEvent[] = [];
    editor.addEventListener("keydown", (e) => seen.push(e));
    windowState.overlayVisible = true;
    emitted.length = 0;

    await act(async () => { shortcuts.get("CmdOrCtrl+B")!({ state: "Pressed" }); });
    expect(seen).toHaveLength(1);
    expect(seen[0].key).toBe("b");
    expect(seen[0].ctrlKey).toBe(true);
  });

  it("does not run an action key when Space is pressed on a focused button", async () => {
    const store = await mountWindow("overlay");
    store.setState({ activeMeeting: { id: "m", title: "t", start_time: "", end_time: null, duration_seconds: null, transcript: [], ai_interactions: [], summary: null, config_snapshot: null } });
    const button = document.createElement("button");
    document.body.appendChild(button);
    button.focus();
    const event = new KeyboardEvent("keydown", { code: "Space", key: " ", bubbles: true, cancelable: true });
    button.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);

    // The same key on the page itself still belongs to the action.
    const free = new KeyboardEvent("keydown", { code: "Space", key: " ", bubbles: true, cancelable: true });
    document.body.dispatchEvent(free);
    expect(free.defaultPrevented).toBe(true);
  });
});

it("a key turned off in Settings is not tried at startup, so no app is said to hold it", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  registerFailure.key = "CmdOrCtrl+B"; // another app has it
  await mountHook("launcher", { _loaded: false });
  const { useConfigStore } = await import("../stores/configStore");
  const { useToastStore } = await import("../stores/toastStore");
  useToastStore.setState({ toasts: [] });
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  expect(shortcuts.size).toBe(0);

  act(() => useConfigStore.setState({ _loaded: true, globalShortcutsOff: ["switchView"] }));
  await waitFor(() => expect(shortcuts.has("CmdOrCtrl+M")).toBe(true));
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  expect(useToastStore.getState().toasts).toHaveLength(0);
});

it("a system-wide key turned off in Settings is left to other apps, and comes back when turned on", async () => {
  vi.resetModules();
  vi.doMock("@tauri-apps/api/webviewWindow", () => ({
    getCurrentWebviewWindow: () => ({ label: "launcher" }),
    WebviewWindow: { getByLabel: async () => null },
  }));
  const { useGlobalShortcut } = await import("./useGlobalShortcut");
  const { useConfigStore } = await import("../stores/configStore");
  const { useMeetingStore } = await import("../stores/meetingStore");
  stores.push(useMeetingStore);
  useConfigStore.setState({ _loaded: true, stealthShortcut: "", meetingAudioConfig: null, globalShortcutsOff: ["switchView"] });
  renderHook(() => useGlobalShortcut());
  await waitFor(() => expect(shortcuts.has("CmdOrCtrl+,")).toBe(true));
  expect(shortcuts.has("CmdOrCtrl+M")).toBe(true);
  expect(shortcuts.has("CmdOrCtrl+B")).toBe(false);

  act(() => useConfigStore.getState().setGlobalShortcutOn("switchView", true));
  await waitFor(() => expect(shortcuts.has("CmdOrCtrl+B")).toBe(true));
  act(() => useConfigStore.getState().setGlobalShortcutOn("startEnd", false));
  await waitFor(() => expect(shortcuts.has("CmdOrCtrl+M")).toBe(false));
  expect(shortcuts.has("CmdOrCtrl+B")).toBe(true);
});

describe("voice note shortcut", () => {
  const toggles = () => invoked.filter(([c]) => c === "voice_note_toggle").map(([, a]) => a?.target);

  it("is off until turned on, then held by the launcher only", async () => {
    await mountWindow("launcher");
    expect(shortcuts.has("CmdOrCtrl+Shift+U")).toBe(false);
    const { useConfigStore } = await import("../stores/configStore");
    act(() => useConfigStore.getState().setGlobalShortcutOn("voiceNote", true));
    await waitFor(() => expect(shortcuts.has("CmdOrCtrl+Shift+U")).toBe(true));
    act(() => useConfigStore.getState().setGlobalShortcutOn("voiceNote", false));
    await waitFor(() => expect(shortcuts.has("CmdOrCtrl+Shift+U")).toBe(false));
  });

  it("is not held by the overlay", async () => {
    await mountHook("overlay", { globalShortcutsOn: ["voiceNote"] });
    await waitFor(() => expect(shortcuts.has("CmdOrCtrl+B")).toBe(true));
    expect(shortcuts.has("CmdOrCtrl+Shift+U")).toBe(false);
  });

  it("hears the note like the person's own side, by the engine chosen for voice notes", async () => {
    const you = { role: "You", device_id: "usb-mic", is_input_device: true, stt_provider: "deepgram", language: "fr-FR" };
    await mountHook("launcher", {
      globalShortcutsOn: ["voiceNote"],
      voiceNoteEngine: { id: "parakeet_tdt", model: "parakeet-v3" },
      meetingAudioConfig: { you, them: { ...you, role: "Them", device_id: "out", is_input_device: false }, recording_enabled: false, preset_name: null },
    });
    await waitFor(() => expect(shortcuts.has("CmdOrCtrl+Shift+U")).toBe(true));
    await act(async () => { shortcuts.get("CmdOrCtrl+Shift+U")!({ state: "Pressed" }); });
    await waitFor(() => expect(toggles()).toHaveLength(1));
    // The meeting's own engine (a service here) is never what transcribes a note.
    expect(toggles()[0]).toMatchObject({ microphone: "usb-mic", language: "fr-FR", engine: { id: "parakeet_tdt", model: "parakeet-v3" } });
  });

  it("a held key's repeated press doesn't stop the note; the next press after the release does", async () => {
    await mountHook("launcher", { globalShortcutsOn: ["voiceNote"] });
    await waitFor(() => expect(shortcuts.has("CmdOrCtrl+Shift+U")).toBe(true));
    const key = shortcuts.get("CmdOrCtrl+Shift+U")!;
    await act(async () => {
      key({ state: "Pressed" });
      key({ state: "Pressed" });
      key({ state: "Pressed" });
    });
    await waitFor(() => expect(toggles()).toHaveLength(1));
    await act(async () => {
      key({ state: "Released" });
      key({ state: "Pressed" });
    });
    await waitFor(() => expect(toggles()).toHaveLength(2));
    await act(async () => { key({ state: "Released" }); });
  });

  it("sends it to the workspace open in the dashboard, by the best model on this PC unless one was chosen", async () => {
    await mountHook("launcher", { globalShortcutsOn: ["voiceNote"], sttLanguage: "de-DE" });
    const { useWorkspaceStore } = await import("../stores/workspaceStore");
    const summary = (id: string, extra: Record<string, unknown> = {}) => ({ id, name: id, is_default: id === "general", archived: false, ...extra });
    act(() => useWorkspaceStore.setState({ workspaces: [summary("general"), summary("acme")] as never, openId: "acme" }));
    await waitFor(() => expect(shortcuts.has("CmdOrCtrl+Shift+U")).toBe(true));
    await act(async () => { shortcuts.get("CmdOrCtrl+Shift+U")!({ state: "Pressed" }); });
    await waitFor(() => expect(toggles()).toHaveLength(1));
    expect(toggles()[0]).toMatchObject({ workspace_id: "acme", language: "de-DE", engine: null });
  });
});

describe("a system-wide key changed in Settings > Hotkeys", () => {
  async function launcherWithStore() {
    vi.resetModules();
    vi.doMock("@tauri-apps/api/webviewWindow", () => ({
      getCurrentWebviewWindow: () => ({ label: "launcher" }),
      WebviewWindow: { getByLabel: async () => null },
    }));
    const { useGlobalShortcut } = await import("./useGlobalShortcut");
    const { useConfigStore } = await import("../stores/configStore");
    const { useMeetingStore } = await import("../stores/meetingStore");
    stores.push(useMeetingStore);
    useConfigStore.setState({ _loaded: true, stealthShortcut: "", meetingAudioConfig: null });
    renderHook(() => useGlobalShortcut());
    return useConfigStore;
  }

  it("is registered at once and the old key is given back", async () => {
    const config = await launcherWithStore();
    await waitFor(() => expect(shortcuts.has("CmdOrCtrl+M")).toBe(true));
    const press = shortcuts.get("CmdOrCtrl+M");

    act(() => config.getState().setShortcut("startEnd", "CmdOrCtrl+Shift+M"));
    await waitFor(() => expect(shortcuts.has("CmdOrCtrl+Shift+M")).toBe(true));
    expect(shortcuts.has("CmdOrCtrl+M")).toBe(false);
    expect(shortcuts.get("CmdOrCtrl+Shift+M")).not.toBe(press);

    // Settings is untouched, and so is the key of the other built-ins.
    expect(shortcuts.has("CmdOrCtrl+,")).toBe(true);
    expect(shortcuts.has("CmdOrCtrl+B")).toBe(true);

    // And back to the default.
    act(() => config.getState().resetShortcuts());
    await waitFor(() => expect(shortcuts.has("CmdOrCtrl+M")).toBe(true));
    expect(shortcuts.has("CmdOrCtrl+Shift+M")).toBe(false);
  });

  it("tells the user once, naming the action and Hotkeys, when the OS refuses the key", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    registerFailure.key = "CmdOrCtrl+Shift+M";
    const config = await launcherWithStore();
    const { useToastStore } = await import("../stores/toastStore");
    useToastStore.setState({ toasts: [] });
    await waitFor(() => expect(shortcuts.has("CmdOrCtrl+M")).toBe(true));

    act(() => config.getState().setShortcut("startEnd", "CmdOrCtrl+Shift+M"));
    await waitFor(() => expect(useToastStore.getState().toasts).toHaveLength(1));
    const toast = useToastStore.getState().toasts[0];
    expect(toast.message).toContain("Start / end meeting");
    expect(toast.message).toContain("Ctrl+Shift+M");
    expect(toast.message).toContain("Settings > Hotkeys");
    expect(toast.type).toBe("warning");
  });
});

describe("on Wayland, through the desktop portal", () => {
  const bindCalls = () => invoked.filter(([c]) => c === "bind_portal_shortcuts").map(([, a]) => a?.shortcuts);

  it("the launcher asks the desktop for Start/end, Switch view and Capture, and the plugin keeps only Settings", async () => {
    portal.status = { state: "pending", shortcuts: [] };
    await mountHook("launcher", { _loaded: true, llmProvider: "claude_cli" });
    await waitFor(() => expect(shortcuts.has("CmdOrCtrl+,")).toBe(true));
    expect(bindCalls()).toEqual([
      [
        { id: "toggle-meeting", description: expect.any(String), preferred_trigger: "CTRL+m" },
        { id: "switch-view", description: expect.any(String), preferred_trigger: "CTRL+b" },
        { id: "capture-screen", description: expect.any(String), preferred_trigger: "CTRL+SHIFT+s" },
      ],
    ]);
    expect(shortcuts.has("CmdOrCtrl+M")).toBe(false);
    expect(shortcuts.has("CmdOrCtrl+B")).toBe(false);
  });

  it("asks for the keys the person set, by action, and a rebound key is never also grabbed by the plugin", async () => {
    portal.status = { state: "pending", shortcuts: [] };
    const config = { appShortcuts: { ...(await import("../lib/shortcuts")).DEFAULT_APP_SHORTCUTS, startEnd: "CmdOrCtrl+Shift+M", switchView: "CmdOrCtrl+," } };
    config.appShortcuts.settings = "CmdOrCtrl+Shift+P";
    await mountHook("launcher", { _loaded: true, llmProvider: "claude_cli", ...config });
    await waitFor(() => expect(bindCalls().length).toBe(1));
    expect(bindCalls()[0]).toEqual([
      { id: "toggle-meeting", description: expect.any(String), preferred_trigger: "CTRL+SHIFT+m" },
      { id: "switch-view", description: expect.any(String), preferred_trigger: "CTRL+comma" },
      { id: "capture-screen", description: expect.any(String), preferred_trigger: "CTRL+SHIFT+s" },
    ]);
    await waitFor(() => expect(shortcuts.has("CmdOrCtrl+Shift+P")).toBe(true));
    expect(shortcuts.has("CmdOrCtrl+Shift+M")).toBe(false);
    expect(shortcuts.has("CmdOrCtrl+,")).toBe(false);
  });

  it("leaves the Capture key to other apps while the chosen AI can't read images, and asks once it can", async () => {
    portal.status = { state: "pending", shortcuts: [] };
    await mountHook("launcher", { _loaded: true, llmProvider: "ollama" });
    const ids = (call: unknown) => (call as Array<{ id: string }>).map((s) => s.id);
    await waitFor(() => expect(bindCalls().length).toBe(1));
    expect(ids(bindCalls()[0])).toEqual(["toggle-meeting", "switch-view"]);

    const config = (await import("../stores/configStore")).useConfigStore;
    act(() => config.setState({ llmProvider: "claude_cli" }));
    await waitFor(() => expect(bindCalls().length).toBe(2));
    expect(ids(bindCalls()[1])).toEqual(["toggle-meeting", "switch-view", "capture-screen"]);
  });

  it("a meeting starting or ending never re-binds (GNOME would ask again each time)", async () => {
    portal.status = { state: "pending", shortcuts: [] };
    const launcher = await mountHook("launcher", { _loaded: true, llmProvider: "claude_cli" });
    await waitFor(() => expect(bindCalls().length).toBe(1));
    act(() => launcher.setState({ activeMeeting: { id: "m1" } as Meeting }));
    act(() => launcher.setState({ activeMeeting: null }));
    await new Promise((r) => setTimeout(r, 20));
    expect(bindCalls().length).toBe(1);
  });

  it("binds nothing before the saved settings are in, and never asks for an action turned off", async () => {
    portal.status = { state: "pending", shortcuts: [] };
    await mountHook("launcher", { _loaded: false, llmProvider: "claude_cli" });
    await new Promise((r) => setTimeout(r, 20));
    expect(bindCalls()).toEqual([]);
    expect(shortcuts.has("CmdOrCtrl+M") || shortcuts.has("CmdOrCtrl+B")).toBe(false);

    const config = (await import("../stores/configStore")).useConfigStore;
    act(() => config.setState({ _loaded: true, globalShortcutsOff: ["switchView", "capture"] }));
    await waitFor(() => expect(bindCalls().length).toBe(1));
    expect(bindCalls()[0]).toEqual([{ id: "toggle-meeting", description: expect.any(String), preferred_trigger: "CTRL+m" }]);
    // Turned off: no X11 grab either.
    expect(shortcuts.has("CmdOrCtrl+B")).toBe(false);

    // Turned on again: the desktop is asked again, with all three.
    act(() => config.setState({ globalShortcutsOff: [] }));
    await waitFor(() => expect(bindCalls().length).toBe(2));
    expect(bindCalls()[1]).toHaveLength(3);
  });

  it("the desktop holds Capture: the overlay never grabs it, and a press captures only in a meeting", async () => {
    portal.status = { state: "active", shortcuts: [{ id: "capture-screen", trigger: "Super+F7" }] };
    const overlay = await mountHook("overlay", { _loaded: true, llmProvider: "claude_cli" });
    const { useMeetingShortcutHints } = await import("./useMeetingShortcutHints");
    const { result } = renderHook(() => useMeetingShortcutHints().overlayKey("capture"));
    await waitFor(() => expect(windowHandlers.has("overlay:portal_shortcut_pressed")).toBe(true));
    const press = () => windowHandlers.get("overlay:portal_shortcut_pressed")!({ payload: { id: "capture-screen" } });
    const captured = () => invoked.some(([command]) => command === "capture_screen_under_cursor");

    // Outside a meeting a press does nothing.
    await act(async () => { press(); });
    expect(captured()).toBe(false);

    act(() => overlay.setState({ activeMeeting: { id: "m1" } as Meeting }));
    await waitFor(() => expect(shortcuts.has("CmdOrCtrl+Shift+Space")).toBe(true));
    expect(shortcuts.has("CmdOrCtrl+Shift+S")).toBe(false);
    expect(result.current).toBe("Super+F7");
    await act(async () => { press(); });
    await waitFor(() => expect(captured()).toBe(true));
  });

  it("a press the desktop reports starts a meeting in the launcher", async () => {
    portal.status = { state: "pending", shortcuts: [] };
    const launcher = await mountHook("launcher", { _loaded: true });
    await waitFor(() => expect(windowHandlers.has("launcher:portal_shortcut_pressed")).toBe(true));
    await waitFor(() => expect(bindCalls().length).toBe(1));
    await act(async () => { windowHandlers.get("launcher:portal_shortcut_pressed")!({ payload: { id: "toggle-meeting" } }); });
    await waitFor(() => expect(launcher.getState().activeMeeting?.id).toBe("shortcut-meeting"));
  });

  it("the overlay waits for the launcher's bind, and takes Switch view back with the plugin if the portal fails", async () => {
    portal.status = { state: "pending", shortcuts: [] };
    await mountHook("overlay", { _loaded: true });
    await new Promise((r) => setTimeout(r, 20));
    expect(shortcuts.has("CmdOrCtrl+B")).toBe(false);
    expect(bindCalls()).toEqual([]); // only the launcher binds

    const changed = eventHandlers.get("portal_shortcuts_changed") as unknown as (e: { payload: unknown }) => void;
    await act(async () => { changed({ payload: { state: "off", shortcuts: [] } }); });
    await waitFor(() => expect(shortcuts.has("CmdOrCtrl+B")).toBe(true));
  });

  it("an X11 session keeps every key with the plugin and never binds", async () => {
    portal.status = { state: "off", shortcuts: [] };
    await mountHook("launcher", { _loaded: true });
    await waitFor(() => expect(shortcuts.has("CmdOrCtrl+,")).toBe(true));
    expect(shortcuts.has("CmdOrCtrl+M")).toBe(true);
    expect(shortcuts.has("CmdOrCtrl+B")).toBe(true);
    expect(bindCalls()).toEqual([]);
  });
});
