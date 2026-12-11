import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadFixture } from "../contracts/loadFixture";

const backend = vi.hoisted(() => ({ status: null as unknown, handlers: new Map<string, (e: { payload: unknown }) => void>(), onBind: (() => {}) as () => void }));
vi.mock("./invoke", () => ({
  invoke: async (command: string, args?: { shortcuts: unknown }) => {
    if (command === "get_portal_shortcuts") return backend.status;
    if (command === "bind_portal_shortcuts") backend.onBind();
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
  actionForPortalId,
  bindPortalShortcuts,
  formatPortalTrigger,
  getPortalShortcuts,
  pluginRegisters,
  portalIdFor,
  portalShortcutsSettled,
  resetPortalShortcutsForTests,
  triggerIsCtrlLetter,
  triggerOf,
  xdgTrigger,
  type PortalShortcuts,
  type WantedShortcut,
} from "./portalShortcuts";

beforeEach(() => {
  resetPortalShortcutsForTests();
  backend.status = null;
  backend.handlers.clear();
  backend.onBind = () => {};
});

describe("portal shortcuts", () => {
  it("suggests NexQ's keys in the XDG shortcuts format", () => {
    expect(xdgTrigger("CmdOrCtrl+M")).toBe("CTRL+m");
    expect(xdgTrigger("CmdOrCtrl+B")).toBe("CTRL+b");
    expect(xdgTrigger("CmdOrCtrl+Shift+H")).toBe("CTRL+SHIFT+h");
    expect(xdgTrigger("Alt+Super+F5")).toBe("ALT+LOGO+F5");
    // Keys the person can pick that are not a letter: the names the portal knows.
    expect(xdgTrigger("CmdOrCtrl+,")).toBe("CTRL+comma");
    expect(xdgTrigger("CmdOrCtrl+Shift+Space")).toBe("CTRL+SHIFT+space");
  });

  it("takes only Start/end and Switch view from the plugin, whatever their keys, and only while it holds them", () => {
    expect(portalIdFor("startEnd")).toBe("toggle-meeting");
    expect(portalIdFor("switchView")).toBe("switch-view");
    expect(portalIdFor("settings")).toBeUndefined();
    expect(portalIdFor("toString")).toBeUndefined();
    expect(actionForPortalId("toggle-meeting")).toBe("startEnd");
    expect(actionForPortalId("switch-view")).toBe("switchView");
    expect(actionForPortalId("nothing")).toBeUndefined();
    const pending: PortalShortcuts = { state: "pending", shortcuts: [] };
    const active: PortalShortcuts = { state: "active", shortcuts: [] };
    const off: PortalShortcuts = { state: "off", shortcuts: [] };
    expect(pluginRegisters("startEnd", active)).toBe(false);
    // A key the person removed in the system settings stays removed: no X11 grab behind their back.
    expect(pluginRegisters("switchView", active)).toBe(false);
    // Wayland before the first bind: not yet, so a key is never grabbed twice.
    expect(pluginRegisters("switchView", pending)).toBe(false);
    expect(pluginRegisters("settings", active)).toBe(true);
    expect(pluginRegisters("stealth", pending)).toBe(true);
    expect(pluginRegisters("startEnd", off)).toBe(true);
  });

  it("reads the key the desktop reports, normalizes GNOME and KDE strings, and tells Ctrl+B from any other", () => {
    const status: PortalShortcuts = {
      state: "active",
      shortcuts: [
        { id: "switch-view", trigger: "Ctrl+B" },
        { id: "toggle-meeting", trigger: "" },
        { id: "voice-ask", trigger: "Press <Control><Alt>a" },
        { id: "voice-dictate", trigger: "Press <Control><Alt><Shift>d" },
      ],
    };
    expect(triggerOf("switchView", status)).toBe("Ctrl+B");
    expect(triggerOf("startEnd", status)).toBe("");
    expect(triggerOf("voiceAsk", status)).toBe("Ctrl+Alt+A");
    expect(triggerOf("dictate", status)).toBe("Ctrl+Alt+Shift+D");
    expect(triggerOf("startEnd", { state: "off", shortcuts: [] })).toBe("");
    expect(formatPortalTrigger("Press <Primary>b")).toBe("Ctrl+B");
    expect(formatPortalTrigger("Press Ctrl+M")).toBe("Ctrl+M");
    expect(formatPortalTrigger("<Super>space")).toBe("Super+Space");
    expect(formatPortalTrigger("<Mod1><Mod4>comma")).toBe("Alt+Super+,");
    expect(formatPortalTrigger("")).toBe("");
    for (const text of ["Ctrl+B", "Press Ctrl+B", "<Control>b", "Control+b"]) expect(triggerIsCtrlLetter(text, "b"), text).toBe(true);
    for (const text of ["", "Ctrl+Shift+B", "Alt+B", "Ctrl+M", "B"]) expect(triggerIsCtrlLetter(text, "b"), text).toBe(false);
  });

  it("does not ask the desktop when the session is not Wayland", async () => {
    backend.status = null;
    const calls: string[] = [];
    backend.onBind = () => calls.push("bind");
    expect(await bindPortalShortcuts([])).toEqual({ state: "off", shortcuts: [] });
    expect(calls).toEqual([]);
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
