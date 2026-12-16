import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Record the order of overlay.show / launcher.hide calls. Mocks come first,
// before the module under test imports its deps.
const calls: string[] = [];

const overlay = {
  show: vi.fn(async () => { calls.push("overlay.show"); }),
  unminimize: vi.fn(async () => { calls.push("overlay.unminimize"); }),
  setFocus: vi.fn(async () => { calls.push("overlay.setFocus"); }),
  hide: vi.fn(async () => { calls.push("overlay.hide"); }),
};
const launcher = {
  show: vi.fn(async () => { calls.push("launcher.show"); }),
  unminimize: vi.fn(async () => {}),
  setFocus: vi.fn(async () => {}),
  hide: vi.fn(async () => { calls.push("launcher.hide"); }),
};

vi.mock("@tauri-apps/api/webviewWindow", () => ({
  WebviewWindow: {
    getByLabel: async (label: string) => (label === "overlay" ? overlay : launcher),
  },
}));

const getStealth = vi.fn(() => false);
vi.mock("../stores/configStore", () => ({
  useConfigStore: { getState: () => ({ stealthMode: getStealth() }) },
}));

const isMac = vi.fn(() => false);
vi.mock("./shortcutLabel", () => ({ isMacPlatform: () => isMac() }));
vi.mock("./ipc", () => ({
  setMeetingWindowShown: async (shown: boolean) => { calls.push(`shown:${shown}`); },
}));

vi.mock("./logger", () => ({ logToFile: () => {} }));

beforeEach(() => {
  calls.length = 0;
  overlay.show.mockClear();
  overlay.unminimize.mockClear();
  overlay.setFocus.mockClear();
  launcher.hide.mockClear();
  getStealth.mockReturnValue(false);
  isMac.mockReturnValue(false);
});

afterEach(() => {
  vi.resetModules();
});

describe("showOverlayWindow", () => {
  it("non-stealth: shows the overlay first, then hides the launcher (avoids a blank frame)", async () => {
    getStealth.mockReturnValue(false);
    const { showOverlayWindow } = await import("./windows");
    await showOverlayWindow();
    expect(overlay.show).toHaveBeenCalledTimes(1);
    expect(launcher.hide).toHaveBeenCalledTimes(1);
    expect(calls[0]).toBe("overlay.show");
    expect(calls[calls.length - 1]).toBe("launcher.hide");
  });

  it("stealth: hides the launcher first, then shows the overlay (avoids a launcher-flash)", async () => {
    getStealth.mockReturnValue(true);
    const { showOverlayWindow } = await import("./windows");
    await showOverlayWindow();
    expect(launcher.hide).toHaveBeenCalledTimes(1);
    expect(overlay.show).toHaveBeenCalledTimes(1);
    expect(calls[0]).toBe("launcher.hide");
    expect(calls.indexOf("overlay.show")).toBeGreaterThan(calls.indexOf("launcher.hide"));
  });

  it("stealth: never calls launcher.hide more than once", async () => {
    getStealth.mockReturnValue(true);
    const { showOverlayWindow } = await import("./windows");
    await showOverlayWindow();
    expect(launcher.hide).toHaveBeenCalledTimes(1);
  });
});

describe("the Dock icon on macOS (#297)", () => {
  it("goes before the meeting window shows, so the window can float over a full-screen call", async () => {
    isMac.mockReturnValue(true);
    const { showOverlayWindow } = await import("./windows");
    await showOverlayWindow();
    expect(calls.indexOf("shown:true")).toBeGreaterThanOrEqual(0);
    expect(calls.indexOf("shown:true")).toBeLessThan(calls.indexOf("overlay.show"));
  });

  it("comes back with the dashboard", async () => {
    isMac.mockReturnValue(true);
    const { showLauncherWindow } = await import("./windows");
    await showLauncherWindow();
    expect(calls).toEqual(["shown:false", "launcher.show", "overlay.hide"]);
  });

  it("is not touched on other systems", async () => {
    const { showLauncherWindow, showOverlayWindow } = await import("./windows");
    await showOverlayWindow();
    await showLauncherWindow();
    expect(calls.filter((c) => c.startsWith("shown:"))).toEqual([]);
  });
});
