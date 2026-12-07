// "Keep NexQ on top" against saved configs: one saved before the setting existed has no key.

import { beforeEach, describe, expect, it, vi } from "vitest";

const saved = vi.hoisted(() => new Map<string, unknown>());
const keyListeners = vi.hoisted(() => [] as Array<{ key: string; cb: (v: unknown) => void }>);
const invoke = vi.hoisted(() => vi.fn(async (_cmd: string, _args?: unknown): Promise<unknown> => null));

vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({
    get: async (key: string) => saved.get(key),
    set: async (key: string, value: unknown) => {
      saved.set(key, value);
      for (const l of keyListeners) if (l.key === key) l.cb(structuredClone(value));
    },
    onKeyChange: async (key: string, cb: (v: unknown) => void) => {
      keyListeners.push({ key, cb });
      return () => {};
    },
  }),
}));

vi.mock("@tauri-apps/api/core", () => ({ invoke: (cmd: string, args?: unknown) => invoke(cmd, args) }));

async function openWindow() {
  vi.resetModules();
  const { useConfigStore } = await import("./configStore");
  await useConfigStore.getState().loadConfig();
  return useConfigStore;
}

const keepOnTopCalls = () => invoke.mock.calls.filter(([cmd]) => cmd === "set_keep_on_top");

describe("configStore: keep on top", () => {
  beforeEach(() => {
    saved.clear();
    keyListeners.length = 0;
    invoke.mockClear();
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  it("an old saved config without the key loads as never set and leaves the windows alone", async () => {
    saved.set("stealthShortcut", "CmdOrCtrl+Alt+H"); // an older config, with other keys but not this one
    const store = await openWindow();
    expect(store.getState().keepOnTop).toBeUndefined();
    await Promise.resolve();
    expect(keepOnTopCalls()).toHaveLength(0);
  });

  it("a saved false loads as off and is applied to the windows", async () => {
    saved.set("keepOnTop", false);
    const store = await openWindow();
    expect(store.getState().keepOnTop).toBe(false);
    await vi.waitFor(() => expect(keepOnTopCalls()).toEqual([["set_keep_on_top", { mode: "off" }]]));
  });

  it("a saved true loads as on and is applied to the windows", async () => {
    saved.set("keepOnTop", true);
    const store = await openWindow();
    expect(store.getState().keepOnTop).toBe(true);
    await vi.waitFor(() => expect(keepOnTopCalls()).toEqual([["set_keep_on_top", { mode: "all" }]]));
  });

  it("ignores a saved value that is not a boolean", async () => {
    saved.set("keepOnTop", "yes");
    const store = await openWindow();
    expect(store.getState().keepOnTop).toBeUndefined();
    expect(keepOnTopCalls()).toHaveLength(0);
  });

  it("a change is saved, applied, and heard by another window", async () => {
    const dashboard = await openWindow();
    const overlayListeners = keyListeners.length;
    expect(overlayListeners).toBeGreaterThan(0);
    dashboard.getState().setKeepOnTop(false);
    await vi.waitFor(() => expect(saved.get("keepOnTop")).toBe(false));
    await vi.waitFor(() => expect(keepOnTopCalls()).toEqual([["set_keep_on_top", { mode: "off" }]]));
    // The store write reaches every window's listener (the writer's own and the other window's).
    const other = await openWindow();
    expect(other.getState().keepOnTop).toBe(false);
    for (const l of keyListeners) if (l.key === "keepOnTop") l.cb(true);
    expect(other.getState().keepOnTop).toBe(true);
  });
});
