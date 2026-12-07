import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const saved = vi.hoisted(() => new Map<string, unknown>());
vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({
    get: async (key: string) => saved.get(key),
    set: async (key: string, value: unknown) => void saved.set(key, value),
    onKeyChange: async () => () => {},
  }),
}));
vi.mock("@tauri-apps/api/core", () => ({ invoke: async () => null }));

async function mount() {
  vi.resetModules();
  const { useConfigStore } = await import("../stores/configStore");
  const { HotkeySettings } = await import("./HotkeySettings");
  render(<HotkeySettings />);
  return useConfigStore;
}

const row = (label: string) => screen.getByRole("button", { name: new RegExp(`Change hotkey for ${label},`) });

beforeEach(() => {
  saved.clear();
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("shows the keys the app really uses", async () => {
  await mount();
  expect(row("Assist").textContent).toContain("Space");
  expect(row("What to Say").textContent).toContain("1");
  expect(row("Ask Question").textContent).toContain("5");
  expect(screen.queryByText("Ctrl+1")).toBeNull();
});

it("rebinding an action changes the saved setting the handler reads", async () => {
  const store = await mount();
  fireEvent.click(row("What to Say"));
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyQ" }));
  });
  expect(store.getState().hotkeys.mode_say).toBe("Q");
  expect(row("What to Say").textContent).toContain("Q");
  await vi.waitFor(() => expect(saved.get("hotkeys")).toMatchObject({ mode_say: "Q" }));
});

it("refuses a key another action already has, and keeps listening", async () => {
  const store = await mount();
  fireEvent.click(row("What to Say"));
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "Digit2" }));
  });
  expect(store.getState().hotkeys.mode_say).toBe("1");
  expect(store.getState().hotkeys.mode_shorten).toBe("2");
  expect(screen.getByText("Press a key…")).toBeTruthy();
});

it("Tab ends the recording, moves focus on and changes nothing", async () => {
  const store = await mount();
  fireEvent.click(row("What to Say"));
  expect(screen.getByText("Press a key…")).toBeTruthy();
  const tab = new KeyboardEvent("keydown", { code: "Tab", cancelable: true });
  await act(async () => {
    window.dispatchEvent(tab);
  });
  expect(tab.defaultPrevented).toBe(false);
  expect(screen.queryByText("Press a key…")).toBeNull();
  expect(store.getState().hotkeys.mode_say).toBe("1");
});

it("refuses the editing keys such as Ctrl+C and keeps listening", async () => {
  const store = await mount();
  fireEvent.click(row("What to Say"));
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyC", ctrlKey: true }));
  });
  expect(store.getState().hotkeys.mode_say).toBe("1");
  expect(screen.getByText("Press a key…")).toBeTruthy();
});

it("announces the recording to screen readers", async () => {
  await mount();
  const status = screen.getByRole("status");
  expect(status.textContent).toBe("");
  fireEvent.click(row("Recap"));
  expect(status.textContent).toContain("Press a key for Recap");
});

it("Reset to Defaults restores the real keys", async () => {
  const store = await mount();
  act(() => store.getState().setHotkeys({ ...store.getState().hotkeys, mode_say: "Q", mode_assist: "Ctrl+K" }));
  expect(row("What to Say").textContent).toContain("Q");

  fireEvent.click(screen.getByRole("button", { name: "Reset all hotkeys to defaults" }));
  expect(store.getState().hotkeys).toEqual({
    mode_assist: "Space", mode_say: "1", mode_shorten: "2", mode_followup: "3", mode_recap: "4", mode_ask: "5",
  });
  await vi.waitFor(() => expect(saved.get("hotkeys")).toMatchObject({ mode_say: "1", mode_ask: "5" }));
});

const MAC_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)";
const WINDOWS_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64)";
const LINUX_UA = "Mozilla/5.0 (X11; Linux x86_64)";

it("lists the capture shortcut and treats its key as taken where capturing is supported", async () => {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(WINDOWS_UA);
  const store = await mount();
  expect(screen.getByText("Capture screen into Ask (change in General)")).toBeTruthy();
  fireEvent.click(row("What to Say"));
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyS", ctrlKey: true, shiftKey: true }));
  });
  expect(store.getState().hotkeys.mode_say).toBe("1");
  expect(screen.getByText("Press a key…")).toBeTruthy();
});

it("on macOS neither lists the capture shortcut nor treats its key as taken", async () => {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(MAC_UA);
  const store = await mount();
  expect(screen.queryByText("Capture screen into Ask (change in General)")).toBeNull();
  fireEvent.click(row("What to Say"));
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyS", ctrlKey: true, shiftKey: true }));
  });
  expect(store.getState().hotkeys.mode_say).toBe("Ctrl+Shift+S");
});

it("the system-wide keys have switches that are saved for every window", async () => {
  const store = await mount();
  const ctrlB = () => screen.getByRole("switch", { name: "Ctrl+B in every app" });
  expect(ctrlB().getAttribute("aria-checked")).toBe("true");
  fireEvent.click(ctrlB());
  expect(store.getState().globalShortcutsOff).toEqual(["CmdOrCtrl+B"]);
  await vi.waitFor(() => expect(saved.get("globalShortcutsOff")).toEqual(["CmdOrCtrl+B"]));
  expect(ctrlB().getAttribute("aria-checked")).toBe("false");
  // An off key is struck through, so it reads as given back.
  expect(screen.getByText("Switch between overlay and dashboard (any app)").closest("[data-help-row]")?.className).toContain("line-through");
  fireEvent.click(ctrlB());
  expect(store.getState().globalShortcutsOff).toEqual([]);
  const overlayMouse = screen.getByRole("switch", { name: "F12 in every app" });
  fireEvent.click(overlayMouse);
  expect(store.getState().globalShortcutsOff).toContain("F12");
  expect(screen.getAllByRole("switch")).toHaveLength(4);
});

it("a saved off key is read back on load", async () => {
  saved.set("globalShortcutsOff", ["CmdOrCtrl+M"]);
  const store = await mount();
  await act(async () => { await store.getState().loadConfig(); });
  expect(store.getState().globalShortcutsOff).toEqual(["CmdOrCtrl+M"]);
  expect(screen.getByRole("switch", { name: "Ctrl+M in every app" }).getAttribute("aria-checked")).toBe("false");
  expect(screen.getByRole("switch", { name: "Ctrl+B in every app" }).getAttribute("aria-checked")).toBe("true");
});

it("a config saved by 3.3.0 has no off list: every system-wide key stays on", async () => {
  // Nothing under globalShortcutsOff, as in an old config.json. A damaged value is ignored too.
  const store = await mount();
  await act(async () => { await store.getState().loadConfig(); });
  expect(store.getState().globalShortcutsOff).toEqual([]);
  for (const keys of ["Ctrl+M", "Ctrl+B", "Ctrl+,"]) {
    expect(screen.getByRole("switch", { name: `${keys} in every app` }).getAttribute("aria-checked")).toBe("true");
  }
  cleanup();
  saved.set("globalShortcutsOff", "CmdOrCtrl+B");
  const again = await mount();
  await act(async () => { await again.getState().loadConfig(); });
  expect(again.getState().globalShortcutsOff).toEqual([]);
});

it("on Linux neither lists the capture shortcut nor treats its key as taken", async () => {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(LINUX_UA);
  const store = await mount();
  expect(screen.queryByText("Capture screen into Ask (change in General)")).toBeNull();
  fireEvent.click(row("What to Say"));
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyS", ctrlKey: true, shiftKey: true }));
  });
  expect(store.getState().hotkeys.mode_say).toBe("Ctrl+Shift+S");
});
