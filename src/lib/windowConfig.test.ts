import { describe, expect, it } from "vitest";
import base from "../../src-tauri/tauri.conf.json";
import mac from "../../src-tauri/tauri.macos.conf.json";
import capabilities from "../../src-tauri/capabilities/default.json";
import titleBar from "../../src-tauri/capabilities/launcher-titlebar.json";

type Win = Record<string, unknown> & { label: string };
const windows = (c: unknown) => (c as { app: { windows: Win[] } }).app.windows;
const find = (c: unknown, label: string) => windows(c).find((w) => w.label === label)!;

describe("the launcher draws its own title bar", () => {
  it("has no native frame on Windows and Linux, and keeps its shadow and resize border", () => {
    const launcher = find(base, "launcher");
    expect(launcher.decorations).toBe(false);
    expect(launcher.shadow).toBe(true);
    expect(launcher.resizable).toBe(true);
  });

  it("keeps the native traffic lights on macOS, over the app's own bar", () => {
    const launcher = find(mac, "launcher");
    expect(launcher.decorations).toBe(true);
    expect(launcher.titleBarStyle).toBe("Overlay");
    expect(launcher.hiddenTitle).toBe(true);
  });

  // A platform file replaces the whole windows array (JSON merge patch), so it repeats both windows.
  it("macOS repeats the other window settings exactly, so the two files cannot drift apart", () => {
    const { decorations, titleBarStyle, hiddenTitle, ...macRest } = find(mac, "launcher");
    const { decorations: d, ...baseRest } = find(base, "launcher");
    void decorations; void titleBarStyle; void hiddenTitle; void d;
    expect(macRest).toEqual(baseRest);
    expect(find(mac, "overlay")).toEqual(find(base, "overlay"));
    expect(windows(mac).map((w) => w.label)).toEqual(windows(base).map((w) => w.label));
  });

  it("only the launcher may minimize, and the close, maximize and drag calls it makes are allowed", () => {
    expect(titleBar.windows).toEqual(["launcher"]);
    expect(titleBar.permissions).toEqual(["core:window:allow-minimize"]);
    const all = capabilities.permissions;
    for (const p of ["core:window:default", "core:window:allow-close", "core:window:allow-maximize", "core:window:allow-unmaximize", "core:window:allow-start-dragging"]) {
      expect(all).toContain(p);
    }
    expect(all).not.toContain("core:window:allow-minimize");
  });
});
