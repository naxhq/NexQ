// An old saved config whose keys clash: only the loser of the clash loses its key, nothing else is reset.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_HOTKEYS } from "../lib/hotkeys";

const saved = vi.hoisted(() => new Map<string, unknown>());
const writes = vi.hoisted(() => [] as Array<[string, unknown]>);
const invoke = vi.hoisted(() => vi.fn(async (_cmd: string, _args?: unknown): Promise<unknown> => null));

vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({
    get: async (key: string) => saved.get(key),
    set: async (key: string, value: unknown) => {
      saved.set(key, value);
      writes.push([key, structuredClone(value)]);
    },
    onKeyChange: async () => () => {},
  }),
}));

vi.mock("@tauri-apps/api/core", () => ({ invoke: (cmd: string, args?: unknown) => invoke(cmd, args) }));

async function openWindow() {
  vi.resetModules();
  const { useConfigStore } = await import("./configStore");
  await useConfigStore.getState().loadConfig();
  return useConfigStore;
}

const KEY_NAMES = ["hotkeys", "appShortcuts", "stealthShortcut", "assistShortcut", "captureShortcut", "globalShortcutsOff"];
const shortcutWrites = () => writes.filter(([key]) => KEY_NAMES.includes(key));

describe("configStore: saved keys that clash", () => {
  beforeEach(() => {
    saved.clear();
    writes.length = 0;
    invoke.mockClear();
    vi.spyOn(console, "log").mockImplementation(() => {});
    // Capturing is Windows only; pin the platform so the test does not follow the host's.
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (Windows NT 10.0; Win64; x64)");
  });

  // The old code let Hide from screen share and Assist share one key (and simply did not register Assist).
  function oldConfigWithTwoOnOneKey() {
    saved.set("stealthShortcut", "CmdOrCtrl+Shift+Space");
    saved.set("assistShortcut", "CmdOrCtrl+Shift+Space");
    saved.set("captureShortcut", "Ctrl+Alt+7");
    saved.set("hotkeys", { ...DEFAULT_HOTKEYS, mode_say: "Q" });
    saved.set("appShortcuts", {
      startEnd: "CmdOrCtrl+M",
      switchView: "CmdOrCtrl+B",
      settings: "CmdOrCtrl+,",
      bookmark: "J",
      stats: "S",
      bookmarks: "K",
      mute: "M",
      notes: "N",
      voiceNote: "CmdOrCtrl+Shift+U",
      workspaceSwitcher: "Ctrl+Shift+O",
      workspaceCreate: "Ctrl+Shift+N",
      workspaceLibrary: "Ctrl+Shift+Y",
      devLog: "Ctrl+Shift+L",
    });
  }

  it("only the second action on the key loses it; every other key the person chose stays", async () => {
    oldConfigWithTwoOnOneKey();
    const store = await openWindow();
    const s = store.getState();
    expect(s.stealthShortcut).toBe("CmdOrCtrl+Shift+Space");
    expect(s.assistShortcut).toBe(""); // its default is the key Hide from screen share holds
    expect(s.captureShortcut).toBe("Ctrl+Alt+7");
    expect(s.hotkeys.mode_say).toBe("Q");
    expect(s.appShortcuts.bookmark).toBe("J");
    // Saved once, and only that one entry.
    await vi.waitFor(() => expect(shortcutWrites()).toEqual([["assistShortcut", ""]]));
  });

  it("the unset key is kept on the next load, and still nothing else changes", async () => {
    oldConfigWithTwoOnOneKey();
    await openWindow();
    await vi.waitFor(() => expect(saved.get("assistShortcut")).toBe(""));
    writes.length = 0;

    const again = (await openWindow()).getState();
    expect(again.assistShortcut).toBe("");
    expect(again.stealthShortcut).toBe("CmdOrCtrl+Shift+Space");
    expect(again.captureShortcut).toBe("Ctrl+Alt+7");
    expect(again.hotkeys.mode_say).toBe("Q");
    expect(again.appShortcuts.bookmark).toBe("J");
    expect(shortcutWrites()).toEqual([]);
  });

  it("an action whose default is free gets its default", async () => {
    saved.set("captureShortcut", "CmdOrCtrl+Shift+H"); // Hide from screen share (default key) is first in line
    saved.set("hotkeys", { ...DEFAULT_HOTKEYS, mode_say: "Q" });
    const s = (await openWindow()).getState();
    expect(s.stealthShortcut).toBe("CmdOrCtrl+Shift+H");
    expect(s.captureShortcut).toBe("CmdOrCtrl+Shift+S");
    expect(s.hotkeys.mode_say).toBe("Q");
  });

  it("an unset key can be set again from Settings and is kept", async () => {
    oldConfigWithTwoOnOneKey();
    const store = await openWindow();
    store.getState().setShortcut("assistAnyApp", "CmdOrCtrl+Shift+A");
    await vi.waitFor(() => expect(saved.get("assistShortcut")).toBe("CmdOrCtrl+Shift+A"));
    expect((await openWindow()).getState().assistShortcut).toBe("CmdOrCtrl+Shift+A");
  });
});
