import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadFixture } from "../contracts/loadFixture";

const backend = vi.hoisted(() => ({ status: null as unknown, handlers: new Map<string, (e: { payload: unknown }) => void>() }));
vi.mock("./invoke", () => ({
  invoke: async (command: string, args?: { shortcuts: unknown }) => {
    if (command === "get_portal_shortcuts") return backend.status;
    if (command === "bind_portal_shortcuts") return { state: "active", shortcuts: [{ id: "toggle-meeting", trigger: "Ctrl+M" }], args };
    return null;
  },
}));
vi.mock("@tauri-apps/api/event", () => ({
  listen: async (event: string, handler: (e: { payload: unknown }) => void) => {
    backend.handlers.set(event, handler);
    return () => backend.handlers.delete(event);
  },
}));
vi.mock("@tauri-apps/api/webviewWindow", () => ({ getCurrentWebviewWindow: () => ({ label: "launcher", listen: async () => () => {} }) }));

import {
  getPortalShortcuts,
  pluginRegisters,
  portalIdFor,
  portalShortcutsSettled,
  resetPortalShortcutsForTests,
  xdgTrigger,
  type PortalShortcuts,
  type WantedShortcut,
} from "./portalShortcuts";

beforeEach(() => {
  resetPortalShortcutsForTests();
  backend.status = null;
  backend.handlers.clear();
});

describe("portal shortcuts", () => {
  it("suggests NexQ's keys in the XDG shortcuts format", () => {
    expect(xdgTrigger("CmdOrCtrl+M")).toBe("CTRL+m");
    expect(xdgTrigger("CmdOrCtrl+B")).toBe("CTRL+b");
    expect(xdgTrigger("CmdOrCtrl+Shift+H")).toBe("CTRL+SHIFT+h");
    expect(xdgTrigger("Alt+Super+F5")).toBe("ALT+LOGO+F5");
  });

  it("takes only Ctrl+M and Ctrl+B from the plugin, and only while it holds the keys", () => {
    expect(portalIdFor("CmdOrCtrl+M")).toBe("toggle-meeting");
    expect(portalIdFor("CmdOrCtrl+B")).toBe("switch-view");
    expect(portalIdFor("CmdOrCtrl+,")).toBeUndefined();
    const active: PortalShortcuts = { state: "active", shortcuts: [] };
    const off: PortalShortcuts = { state: "off", shortcuts: [] };
    expect(pluginRegisters("CmdOrCtrl+M", active)).toBe(false);
    // A key the person removed in the system settings stays removed: no X11 grab behind their back.
    expect(pluginRegisters("CmdOrCtrl+B", active)).toBe(false);
    expect(pluginRegisters("CmdOrCtrl+,", active)).toBe(true);
    expect(pluginRegisters("CmdOrCtrl+M", off)).toBe(true);
  });

  it("anything that isn't a status counts as off (another platform, a failed call)", async () => {
    backend.status = null;
    expect(await getPortalShortcuts()).toEqual({ state: "off", shortcuts: [] });
  });

  it("waits for the first bind on Wayland, and settles with the status the backend sends", async () => {
    backend.status = { state: "pending", shortcuts: [] };
    let settled: PortalShortcuts | undefined;
    void portalShortcutsSettled().then((s) => (settled = s));
    await new Promise((r) => setTimeout(r, 0));
    expect(settled).toBeUndefined();

    const changed = loadFixture<PortalShortcuts>("portal_shortcuts_changed");
    backend.handlers.get("portal_shortcuts_changed")!({ payload: changed });
    await new Promise((r) => setTimeout(r, 0));
    expect(settled).toEqual(changed);
  });

  it("the shapes match what the backend sends and takes", () => {
    const changed = loadFixture<PortalShortcuts>("portal_shortcuts_changed");
    expect(["off", "pending", "active"]).toContain(changed.state);
    expect(changed.shortcuts.every((s) => typeof s.id === "string" && typeof s.trigger === "string")).toBe(true);
    expect(loadFixture<{ id: string }>("portal_shortcut_pressed").id).toBe("toggle-meeting");
    const bind = loadFixture<{ shortcuts: WantedShortcut[] }>("bind_portal_shortcuts");
    expect(bind.shortcuts.map((s) => [s.id, s.preferred_trigger])).toEqual([
      ["toggle-meeting", xdgTrigger("CmdOrCtrl+M")],
      ["switch-view", xdgTrigger("CmdOrCtrl+B")],
    ]);
  });
});
