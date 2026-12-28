import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const saved = vi.hoisted(() => new Map<string, unknown>());
const osRefuses = vi.hoisted(() => ({ key: "" }));
/** What get_portal_shortcuts answers (null: not Linux, so off). */
const portal = vi.hoisted(() => ({ status: null as unknown }));
vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({
    get: async (key: string) => saved.get(key),
    set: async (key: string, value: unknown) => void saved.set(key, value),
    onKeyChange: async () => () => {},
  }),
}));
vi.mock("@tauri-apps/api/core", () => ({ invoke: async (command: string) => (command === "get_portal_shortcuts" ? portal.status : null) }));
vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => {}, emit: async () => {} }));
vi.mock("../lib/globalShortcut", () => ({
  register: async (key: string) => {
    if (key === osRefuses.key) throw new Error("already registered");
  },
  unregister: async () => {},
}));

const WINDOWS_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64)";
const MAC_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)";
const LINUX_UA = "Mozilla/5.0 (X11; Linux x86_64)";

async function mount() {
  vi.resetModules();
  const { useConfigStore } = await import("../stores/configStore");
  const { useToastStore } = await import("../stores/toastStore");
  const { HotkeySettings } = await import("./HotkeySettings");
  render(<HotkeySettings />);
  const messages = () => useToastStore.getState().toasts.map((t) => t.message);
  return Object.assign(useConfigStore, { messages });
}

const row = (label: string) => screen.getByRole("button", { name: new RegExp(`Change hotkey for ${label},`) });
const maybeRow = (label: string) => screen.queryByRole("button", { name: new RegExp(`Change hotkey for ${label},`) });

/** Click a row's key, then type the next key. */
async function record(label: string, init: KeyboardEventInit) {
  fireEvent.click(row(label));
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent("keydown", init));
  });
}

beforeEach(() => {
  saved.clear();
  osRefuses.key = "";
  portal.status = null;
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(WINDOWS_UA);
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------- the list

it("is one list in groups, every action in exactly one", async () => {
  await mount();
  for (const title of ["Meetings", "Windows and view", "AI and Ask", "Privacy", "Overlay panels"]) {
    expect(screen.getByText(title)).toBeTruthy();
  }
  // No second box of "other" keys: one key button per action (Escape is locked, so it has none).
  const names = [
    "Start / end meeting", "Add bookmark", "Mute", "Update notes now", "Voice note",
    "Switch between overlay and dashboard", "Open settings",
    "Assist", "What to Say", "Shorten", "Follow-Up", "Recap", "Ask Question", "Assist from any app", "Capture screen into Ask",
    "Hide from screen share",
    "Speaker stats", "Bookmarks panel", "Switch workspace", "New workspace", "Show the Library", "Dev log",
  ];
  for (const name of names) expect(screen.getAllByRole("button", { name: new RegExp(`Change hotkey for ${name},`) }), name).toHaveLength(1);
  expect(screen.getAllByRole("button", { name: /^Change hotkey for / })).toHaveLength(names.length);
  expect(screen.queryByText(/Other shortcuts|Keyboard shortcuts/)).toBeNull();
});

it("shows each action with the key it really has and where it works", async () => {
  await mount();
  expect(row("Assist").textContent).toContain("Space");
  expect(row("What to Say").textContent).toContain("1");
  expect(row("Ask Question").textContent).toContain("5");
  expect(row("Start / end meeting").textContent).toMatch(/Ctrl.*M/);
  expect(row("Open settings").textContent).toContain(",");
  expect(row("Add bookmark").textContent).toContain("B");
  expect(screen.queryByText("Ctrl+1")).toBeNull();
  // Every row says where its key works.
  expect(screen.getAllByText("Any app").length).toBeGreaterThanOrEqual(6);
  expect(screen.getAllByText("In NexQ")).toHaveLength(10); // six actions, three workspace keys and the dev log
  expect(screen.getAllByText("Overlay").length).toBeGreaterThanOrEqual(4);
  expect(screen.getByText("Meeting window")).toBeTruthy();
});

it("only Escape is locked: it is listed with a lock and no editor", async () => {
  await mount();
  expect(screen.getByText("Close open panels")).toBeTruthy();
  expect(maybeRow("Close open panels")).toBeNull();
  expect(screen.getByLabelText(/^Close open panels: .*Esc.*fixed/)).toBeTruthy();
  // The workspace keys and the dev log have editors, like every other key.
  for (const name of ["Switch workspace", "New workspace", "Show the Library", "Dev log"]) expect(maybeRow(name), name).toBeTruthy();
  expect(row("Switch workspace").textContent).toMatch(/Ctrl.*Shift.*O/);
});

it("the workspace keys and the dev log can be changed, and the old key is free", async () => {
  const store = await mount();
  await record("Switch workspace", { code: "KeyJ", key: "j", ctrlKey: true, shiftKey: true });
  await record("New workspace", { code: "KeyU", key: "u", ctrlKey: true, altKey: true });
  await record("Show the Library", { code: "KeyI", key: "i", ctrlKey: true, altKey: true });
  await record("Dev log", { code: "F9", key: "F9", ctrlKey: true });
  expect(store.getState().appShortcuts).toMatchObject({
    workspaceSwitcher: "Ctrl+Shift+J",
    workspaceCreate: "Ctrl+Alt+U",
    workspaceLibrary: "Ctrl+Alt+I",
    devLog: "Ctrl+F9",
  });
  await vi.waitFor(() => expect(saved.get("appShortcuts")).toMatchObject({ workspaceSwitcher: "Ctrl+Shift+J", devLog: "Ctrl+F9" }));
  // Ctrl+Shift+O is free for another action now.
  await record("Hide from screen share", { code: "KeyO", key: "O", ctrlKey: true, shiftKey: true });
  expect(store.getState().stealthShortcut).toBe("CmdOrCtrl+Shift+O");
});

it("a window key needs Ctrl, Alt or Cmd so it can't get in the way of typing", async () => {
  const store = await mount();
  await record("Switch workspace", { code: "KeyJ", key: "j", shiftKey: true });
  expect(store.getState().appShortcuts.workspaceSwitcher).toBe("Ctrl+Shift+O");
  expect(store.messages().some((m) => m.includes("needs Ctrl, Alt or Cmd held with it"))).toBe(true);
  expect(screen.getByText("Press a key…")).toBeTruthy();
});

it("a key already used is refused for a window key too, naming the action, and Demo mode's key is kept", async () => {
  const store = await mount();
  await record("Switch workspace", { code: "KeyM", key: "M", ctrlKey: true });
  expect(store.getState().appShortcuts.workspaceSwitcher).toBe("Ctrl+Shift+O");
  expect(store.messages().some((m) => m.includes('"Start / end meeting"'))).toBe(true);
  await record("Dev log", { code: "KeyD", key: "D", ctrlKey: true, shiftKey: true });
  expect(store.getState().appShortcuts.devLog).toBe("Ctrl+Shift+L");
  expect(store.messages().some((m) => m.includes('"Demo mode"'))).toBe(true);
  // And an action can't take a workspace key.
  await record("Hide from screen share", { code: "KeyN", key: "N", ctrlKey: true, shiftKey: true });
  expect(store.getState().stealthShortcut).toBe("CmdOrCtrl+Shift+H");
  expect(store.messages().some((m) => m.includes('"New workspace"'))).toBe(true);
});

it("a config saved with the window keys in other places is read back, and a bad entry gets its default", async () => {
  saved.set("appShortcuts", { workspaceSwitcher: "Ctrl+Alt+J", devLog: "L" });
  const store = await mount();
  await act(async () => { await store.getState().loadConfig(); });
  expect(store.getState().appShortcuts.workspaceSwitcher).toBe("Ctrl+Alt+J");
  expect(store.getState().appShortcuts.devLog).toBe("Ctrl+Shift+L"); // no modifier: not usable
  expect(store.getState().appShortcuts.workspaceCreate).toBe("Ctrl+Shift+N");
});

it("search finds an action by name or by its key, and says when nothing matches", async () => {
  await mount();
  const search = screen.getByRole("searchbox", { name: "Search shortcuts" });

  fireEvent.change(search, { target: { value: "bookmark" } });
  expect(maybeRow("Add bookmark")).toBeTruthy();
  expect(maybeRow("Bookmarks panel")).toBeTruthy();
  expect(maybeRow("Recap")).toBeNull();

  fireEvent.change(search, { target: { value: "ctrl+m" } });
  expect(maybeRow("Start / end meeting")).toBeTruthy();
  expect(maybeRow("Recap")).toBeNull();

  fireEvent.change(search, { target: { value: "any app" } });
  expect(maybeRow("Open settings")).toBeTruthy();
  expect(maybeRow("What to Say")).toBeNull();

  fireEvent.change(search, { target: { value: "zzz" } });
  expect(screen.getByText('No shortcut matches "zzz"')).toBeTruthy();
  fireEvent.click(screen.getAllByRole("button", { name: "Clear search" }).pop()!);
  expect(maybeRow("Recap")).toBeTruthy();
});

// ---------------------------------------------------------------- editing

it("rebinding an in-app action changes the saved setting the handler reads", async () => {
  const store = await mount();
  await record("What to Say", { code: "KeyQ", key: "q" });
  expect(store.getState().hotkeys.mode_say).toBe("Q");
  expect(row("What to Say").textContent).toContain("Q");
  expect(store.messages()).toContain("What to Say is now Q");
  await vi.waitFor(() => expect(saved.get("hotkeys")).toMatchObject({ mode_say: "Q" }));
});

it("a key that used to be fixed can be changed: Start / end meeting", async () => {
  const store = await mount();
  await record("Start / end meeting", { code: "KeyM", key: "M", ctrlKey: true, shiftKey: true });
  expect(store.getState().appShortcuts.startEnd).toBe("CmdOrCtrl+Shift+M");
  expect(row("Start / end meeting").textContent).toMatch(/Ctrl.*Shift.*M/);
  await vi.waitFor(() => expect(saved.get("appShortcuts")).toMatchObject({ startEnd: "CmdOrCtrl+Shift+M" }));
});

it("a key that used to be fixed can be changed: Open settings", async () => {
  const store = await mount();
  await record("Open settings", { code: "KeyO", key: "o", ctrlKey: true, altKey: true });
  expect(store.getState().appShortcuts.settings).toBe("CmdOrCtrl+Alt+O");
});

it("an overlay key can be changed to another letter or number", async () => {
  const store = await mount();
  await record("Add bookmark", { code: "KeyJ", key: "j" });
  expect(store.getState().appShortcuts.bookmark).toBe("J");
  expect(row("Add bookmark").textContent).toContain("J");
  await record("Mute", { code: "Digit7", key: "7" });
  expect(store.getState().appShortcuts.mute).toBe("7");
  await vi.waitFor(() => expect(saved.get("appShortcuts")).toMatchObject({ bookmark: "J", mute: "7" }));
});

it("the keys that used to be edited in General are edited here: hide from screen share, assist, capture", async () => {
  const store = await mount();
  await record("Hide from screen share", { code: "KeyJ", key: "J", ctrlKey: true, altKey: true });
  expect(store.getState().stealthShortcut).toBe("CmdOrCtrl+Alt+J");
  await record("Assist from any app", { code: "KeyK", key: "K", ctrlKey: true, altKey: true });
  expect(store.getState().assistShortcut).toBe("CmdOrCtrl+Alt+K");
  await record("Capture screen into Ask", { code: "KeyL", key: "L", ctrlKey: true, altKey: true });
  expect(store.getState().captureShortcut).toBe("CmdOrCtrl+Alt+L");
  await vi.waitFor(() => expect(saved.get("captureShortcut")).toBe("CmdOrCtrl+Alt+L"));
});

it("the same key pressed again changes nothing and ends the recording", async () => {
  const store = await mount();
  await record("What to Say", { code: "Digit1", key: "1" });
  expect(store.getState().hotkeys.mode_say).toBe("1");
  expect(screen.queryByText("Press a key…")).toBeNull();
  expect(store.messages()).toEqual([]);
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

it("Escape cancels the recording", async () => {
  const store = await mount();
  await record("Add bookmark", { code: "Escape", key: "Escape" });
  expect(screen.queryByText("Press a key…")).toBeNull();
  expect(store.getState().appShortcuts.bookmark).toBe("B");
});

it("announces the recording to screen readers", async () => {
  await mount();
  const status = screen.getByRole("status");
  expect(status.textContent).toBe("");
  fireEvent.click(row("Recap"));
  expect(status.textContent).toContain("Press a key for Recap");
});

// ---------------------------------------------------------------- what each kind accepts

it("a key for every app needs a modifier, and an overlay key is one letter alone", async () => {
  const store = await mount();
  await record("Start / end meeting", { code: "KeyM", key: "m" });
  expect(store.getState().appShortcuts.startEnd).toBe("CmdOrCtrl+M");
  expect(store.messages().some((m) => m.includes("needs Ctrl, Alt, Cmd or Win"))).toBe(true);
  expect(screen.getByText("Press a key…")).toBeTruthy(); // still listening

  await record("Add bookmark", { code: "KeyJ", key: "J", ctrlKey: true });
  expect(store.getState().appShortcuts.bookmark).toBe("B");
  expect(store.messages().some((m) => m.includes("use one letter or number"))).toBe(true);
});

it("refuses the editing keys such as Ctrl+C and keeps listening", async () => {
  const store = await mount();
  await record("What to Say", { code: "KeyC", key: "c", ctrlKey: true });
  expect(store.getState().hotkeys.mode_say).toBe("1");
  expect(screen.getByText("Press a key…")).toBeTruthy();
});

// ---------------------------------------------------------------- one conflict check

it("refuses a key another action of the same kind has, naming it, and keeps listening", async () => {
  const store = await mount();
  await record("What to Say", { code: "Digit2", key: "2" });
  expect(store.getState().hotkeys.mode_say).toBe("1");
  expect(store.getState().hotkeys.mode_shorten).toBe("2");
  expect(store.messages()).toContain('2 is already used by "Shorten"');
  expect(screen.getByText("Press a key…")).toBeTruthy();
});

it("a system-wide key against an in-app key: Ctrl+M is Start / end meeting", async () => {
  const store = await mount();
  await record("What to Say", { code: "KeyM", key: "m", ctrlKey: true });
  expect(store.getState().hotkeys.mode_say).toBe("1");
  expect(store.messages().some((m) => m.includes('"Start / end meeting"'))).toBe(true);
});

it("an in-app key against a system-wide key, from the other side", async () => {
  const store = await mount();
  await record("Assist", { code: "KeyK", key: "k", ctrlKey: true, altKey: true });
  expect(store.getState().hotkeys.mode_assist).toBe("Ctrl+Alt+K");
  // Now the system-wide key may not take Assist's key (Ctrl and CmdOrCtrl are the same key).
  await record("Hide from screen share", { code: "KeyK", key: "K", ctrlKey: true, altKey: true });
  expect(store.getState().stealthShortcut).toBe("CmdOrCtrl+Shift+H");
  expect(store.messages().some((m) => m.includes('is already used by "Assist"'))).toBe(true);
});

it("an overlay key against an in-app key, and the other way round", async () => {
  const store = await mount();
  await record("Add bookmark", { code: "Digit1", key: "1" });
  expect(store.getState().appShortcuts.bookmark).toBe("B");
  expect(store.messages().some((m) => m.includes('"What to Say"'))).toBe(true);

  await record("What to Say", { code: "KeyB", key: "b" });
  expect(store.getState().hotkeys.mode_say).toBe("1");
  expect(store.messages().some((m) => m.includes('"Add bookmark"'))).toBe(true);
});

it("a key an action gave up is free for another", async () => {
  const store = await mount();
  await record("Start / end meeting", { code: "KeyM", key: "M", ctrlKey: true, shiftKey: true });
  await record("Hide from screen share", { code: "KeyM", key: "M", ctrlKey: true });
  expect(store.getState().stealthShortcut).toBe("CmdOrCtrl+M");
});

it("a key NexQ keeps for itself, such as the dev log, is refused", async () => {
  const store = await mount();
  await record("Hide from screen share", { code: "KeyL", key: "L", ctrlKey: true, shiftKey: true });
  expect(store.getState().stealthShortcut).toBe("CmdOrCtrl+Shift+H");
  expect(store.messages().some((m) => m.includes("Dev log"))).toBe(true);
});

it("where another app holds a system-wide key the OS refuses it: nothing changes, the person is told", async () => {
  (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
  osRefuses.key = "CmdOrCtrl+Alt+J";
  const store = await mount();
  await record("Hide from screen share", { code: "KeyJ", key: "J", ctrlKey: true, altKey: true });
  await vi.waitFor(() => expect(store.messages().some((m) => m.includes("already used by another app"))).toBe(true));
  expect(store.getState().stealthShortcut).toBe("CmdOrCtrl+Shift+H");
  expect(screen.getByText("Press a key…")).toBeTruthy();

  // A key the OS accepts goes through.
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyU", key: "U", ctrlKey: true, altKey: true }));
  });
  await vi.waitFor(() => expect(store.getState().stealthShortcut).toBe("CmdOrCtrl+Alt+U"));
});

// ---------------------------------------------------------------- reset

it("a row has a reset only while its key is not the default, and it puts the default back", async () => {
  const store = await mount();
  const resets = () => screen.queryAllByRole("button", { name: /^Reset (?!all).* to / });
  expect(resets()).toHaveLength(0);
  await record("Add bookmark", { code: "KeyJ", key: "j" });
  fireEvent.click(screen.getByRole("button", { name: "Reset Add bookmark to B" }));
  expect(store.getState().appShortcuts.bookmark).toBe("B");
  expect(resets()).toHaveLength(0);
});

it("a row's reset is refused, with the name of the action, when another action has the default by now", async () => {
  const store = await mount();
  await record("Add bookmark", { code: "KeyJ", key: "j" });
  await record("Mute", { code: "KeyB", key: "b" });
  expect(store.getState().appShortcuts.mute).toBe("B");
  fireEvent.click(screen.getByRole("button", { name: "Reset Add bookmark to B" }));
  expect(store.getState().appShortcuts.bookmark).toBe("J");
  expect(store.messages().some((m) => m.includes('"Mute"'))).toBe(true);
});

it("Reset all puts every key back, and is off while nothing is changed", async () => {
  const store = await mount();
  const all = screen.getByRole("button", { name: "Reset all shortcuts to their defaults" });
  expect((all as HTMLButtonElement).disabled).toBe(true);

  act(() => store.getState().setHotkeys({ ...store.getState().hotkeys, mode_say: "Q", mode_assist: "Ctrl+K" }));
  await record("Add bookmark", { code: "KeyJ", key: "j" });
  await record("Start / end meeting", { code: "KeyM", key: "M", ctrlKey: true, shiftKey: true });
  await record("Capture screen into Ask", { code: "KeyL", key: "L", ctrlKey: true, altKey: true });
  expect((all as HTMLButtonElement).disabled).toBe(false);

  fireEvent.click(all);
  expect(store.getState().hotkeys).toEqual({
    mode_assist: "Space", mode_say: "1", mode_shorten: "2", mode_followup: "3", mode_recap: "4", mode_ask: "5",
  });
  expect(store.getState().appShortcuts).toEqual({
    startEnd: "CmdOrCtrl+M", switchView: "CmdOrCtrl+B", settings: "CmdOrCtrl+,",
    bookmark: "B", stats: "S", bookmarks: "K", mute: "M", notes: "N", voiceNote: "CmdOrCtrl+Shift+U",
    workspaceSwitcher: "Ctrl+Shift+O", workspaceCreate: "Ctrl+Shift+N", workspaceLibrary: "Ctrl+Shift+Y", devLog: "Ctrl+Shift+L",
  });
  expect(store.getState().captureShortcut).toBe("CmdOrCtrl+Shift+S");
  expect((all as HTMLButtonElement).disabled).toBe(true);
  await vi.waitFor(() => expect(saved.get("hotkeys")).toMatchObject({ mode_say: "1", mode_ask: "5" }));
  await vi.waitFor(() => expect(saved.get("appShortcuts")).toMatchObject({ startEnd: "CmdOrCtrl+M", bookmark: "B" }));
});

// ---------------------------------------------------------------- the on / off switches

it("every system-wide key has a switch that is saved for every window; the other keys have none", async () => {
  const store = await mount();
  expect(screen.getAllByRole("switch")).toHaveLength(7);
  const sw = () => screen.getByRole("switch", { name: "Switch between overlay and dashboard: works in every app" });
  expect(sw().getAttribute("aria-checked")).toBe("true");
  fireEvent.click(sw());
  expect(store.getState().globalShortcutsOff).toEqual(["switchView"]);
  await vi.waitFor(() => expect(saved.get("globalShortcutsOff")).toEqual(["switchView"]));
  expect(sw().getAttribute("aria-checked")).toBe("false");
  fireEvent.click(sw());
  expect(store.getState().globalShortcutsOff).toEqual([]);
});

it("Voice note is off until turned on, and its switch is saved apart from the others", async () => {
  const store = await mount();
  const sw = () => screen.getByRole("switch", { name: "Voice note: works in every app" });
  expect(sw().getAttribute("aria-checked")).toBe("false");
  fireEvent.click(sw());
  expect(store.getState().globalShortcutsOn).toEqual(["voiceNote"]);
  expect(store.getState().globalShortcutsOff).toEqual([]);
  await vi.waitFor(() => expect(saved.get("globalShortcutsOn")).toEqual(["voiceNote"]));
  expect(sw().getAttribute("aria-checked")).toBe("true");
  fireEvent.click(sw());
  expect(store.getState().globalShortcutsOn).toEqual([]);
});

it("a switch follows the action when its key is changed", async () => {
  const store = await mount();
  fireEvent.click(screen.getByRole("switch", { name: "Start / end meeting: works in every app" }));
  await record("Start / end meeting", { code: "KeyM", key: "M", ctrlKey: true, shiftKey: true });
  expect(store.getState().globalShortcutsOff).toEqual(["startEnd"]);
  expect(screen.getByRole("switch", { name: "Start / end meeting: works in every app" }).getAttribute("aria-checked")).toBe("false");
});

// ---------------------------------------------------------------- platforms and the AI

it("the capture row says so when the chosen AI can't read images", async () => {
  const store = await mount();
  act(() => store.setState({ llmProvider: "claude_cli" }));
  expect(screen.queryByText(/can't read images/i)).toBeNull();
  act(() => store.setState({ llmProvider: "openai" }));
  expect(screen.getAllByText(/can't read images/i)).toHaveLength(1);
});

it("on macOS lists the capture shortcut and treats its key as taken", async () => {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(MAC_UA);
  const store = await mount();
  expect(maybeRow("Capture screen into Ask")).toBeTruthy();
  await record("What to Say", { code: "KeyS", key: "s", ctrlKey: true, shiftKey: true });
  expect(store.getState().hotkeys.mode_say).not.toBe("Ctrl+Shift+S");
});

it("on Linux lists the capture shortcut and treats its key as taken", async () => {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(LINUX_UA);
  const store = await mount();
  expect(maybeRow("Capture screen into Ask")).toBeTruthy();
  await record("What to Say", { code: "KeyS", key: "s", ctrlKey: true, shiftKey: true });
  expect(store.getState().hotkeys.mode_say).not.toBe("Ctrl+Shift+S");
});

it("where capturing is supported its key is taken", async () => {
  const store = await mount();
  expect(maybeRow("Capture screen into Ask")).toBeTruthy();
  await record("What to Say", { code: "KeyS", key: "s", ctrlKey: true, shiftKey: true });
  expect(store.getState().hotkeys.mode_say).toBe("1");
  expect(screen.getByText("Press a key…")).toBeTruthy();
});

// ---------------------------------------------------------------- saved configs

it("a config saved before these keys could be changed gives today's keys, and keeps its off switches", async () => {
  // No appShortcuts at all, and the off list still holds an accelerator.
  saved.set("globalShortcutsOff", ["CmdOrCtrl+B", "CmdOrCtrl+,"]);
  const store = await mount();
  await act(async () => { await store.getState().loadConfig(); });
  expect(store.getState().appShortcuts).toEqual({
    startEnd: "CmdOrCtrl+M", switchView: "CmdOrCtrl+B", settings: "CmdOrCtrl+,",
    bookmark: "B", stats: "S", bookmarks: "K", mute: "M", notes: "N", voiceNote: "CmdOrCtrl+Shift+U",
    workspaceSwitcher: "Ctrl+Shift+O", workspaceCreate: "Ctrl+Shift+N", workspaceLibrary: "Ctrl+Shift+Y", devLog: "Ctrl+Shift+L",
  });
  expect(store.getState().stealthShortcut).toBe("CmdOrCtrl+Shift+H");
  expect(store.getState().assistShortcut).toBe("CmdOrCtrl+Shift+Space");
  expect(store.getState().captureShortcut).toBe("CmdOrCtrl+Shift+S");
  expect(store.getState().globalShortcutsOff).toEqual(["switchView", "settings"]);
  await vi.waitFor(() => expect(saved.get("globalShortcutsOff")).toEqual(["switchView", "settings"]));
  const on = (name: string) => screen.getByRole("switch", { name: `${name}: works in every app` }).getAttribute("aria-checked");
  expect(on("Switch between overlay and dashboard")).toBe("false");
  expect(on("Open settings")).toBe("false");
  expect(on("Start / end meeting")).toBe("true");
});

it("a config saved by 3.3.0 has no off list: every system-wide key stays on (Voice note stays off); a damaged value is ignored", async () => {
  const store = await mount();
  await act(async () => { await store.getState().loadConfig(); });
  expect(store.getState().globalShortcutsOff).toEqual([]);
  for (const sw of screen.getAllByRole("switch")) {
    const voiceNote = sw.getAttribute("aria-label")?.startsWith("Voice note");
    expect(sw.getAttribute("aria-checked")).toBe(voiceNote ? "false" : "true");
  }
  cleanup();
  saved.set("globalShortcutsOff", "CmdOrCtrl+B");
  const again = await mount();
  await act(async () => { await again.getState().loadConfig(); });
  expect(again.getState().globalShortcutsOff).toEqual([]);
});

it("the keys survive a restart and show on the page", async () => {
  const first = await mount();
  await record("Start / end meeting", { code: "KeyM", key: "M", ctrlKey: true, shiftKey: true });
  await record("Add bookmark", { code: "KeyJ", key: "j" });
  await record("Capture screen into Ask", { code: "KeyL", key: "L", ctrlKey: true, altKey: true });
  await vi.waitFor(() => expect(saved.get("appShortcuts")).toMatchObject({ startEnd: "CmdOrCtrl+Shift+M", bookmark: "J" }));
  await vi.waitFor(() => expect(saved.get("captureShortcut")).toBe("CmdOrCtrl+Alt+L"));
  expect(first.getState().appShortcuts.bookmark).toBe("J");
  cleanup();

  const second = await mount();
  await act(async () => { await second.getState().loadConfig(); });
  expect(second.getState().appShortcuts).toMatchObject({ startEnd: "CmdOrCtrl+Shift+M", bookmark: "J" });
  expect(second.getState().captureShortcut).toBe("CmdOrCtrl+Alt+L");
  expect(row("Start / end meeting").textContent).toMatch(/Ctrl.*Shift.*M/);
  expect(within(row("Add bookmark")).getByText("J")).toBeTruthy();
});

it("a saved config where two actions share a key keeps the first and sends the other back to its default", async () => {
  saved.set("appShortcuts", { startEnd: "CmdOrCtrl+B" });
  saved.set("hotkeys", { mode_say: "B" });
  const store = await mount();
  await act(async () => { await store.getState().loadConfig(); });
  // startEnd claims first; switchView then clashes and its own default is that same key, so only switchView
  // has no key. Nothing is bound twice and nothing else is reset.
  const app = store.getState().appShortcuts;
  expect(app.startEnd).toBe("CmdOrCtrl+B");
  expect(app.switchView).toBe("");
  expect(store.getState().hotkeys.mode_say === app.bookmark).toBe(false);
});

it("an action with no key reads Not set, can be set by clicking it, and has a reset", async () => {
  saved.set("appShortcuts", { startEnd: "CmdOrCtrl+B" }); // switchView loses its key to it on load
  const store = await mount();
  await act(async () => { await store.getState().loadConfig(); });
  expect(store.getState().appShortcuts.switchView).toBe("");

  const unset = row("Switch between overlay and dashboard");
  expect(unset.textContent).toBe("Not set");
  expect(unset.getAttribute("aria-label")).toBe("Change hotkey for Switch between overlay and dashboard, currently Not set");
  expect(unset.querySelectorAll("kbd")).toHaveLength(0); // no empty key cap
  // The reset brings the default back, when it is free.
  expect(screen.getByRole("button", { name: /^Reset Switch between overlay and dashboard to / })).toBeTruthy();
  // Not set rows are found by that text too.
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "not set" } });
  expect(maybeRow("Switch between overlay and dashboard")).toBeTruthy();
  expect(maybeRow("Add bookmark")).toBeNull();
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "" } });

  // Clicking it starts recording and a new key is saved.
  await record("Switch between overlay and dashboard", { code: "KeyJ", key: "j", ctrlKey: true, shiftKey: true });
  expect(store.getState().appShortcuts.switchView).toBe("CmdOrCtrl+Shift+J");
  expect(maybeRow("Switch between overlay and dashboard")!.textContent).not.toBe("Not set");
});

it("on Wayland the desktop holds Start / end and Switch view: the row shows its key and sends the person to the system settings", async () => {
  portal.status = { state: "active", shortcuts: [{ id: "toggle-meeting", trigger: "Ctrl+Alt+M" }, { id: "switch-view", trigger: "" }] };
  const config = await mount();
  // An AI that can't read images: the desktop doesn't hold the Capture key.
  const { useConfigStore } = await import("../stores/configStore");
  act(() => useConfigStore.setState({ llmProvider: "openai" }));
  expect(await screen.findByText(/Your desktop holds this key: Ctrl[+]Alt[+]M/)).toBeTruthy();
  expect(screen.getByText(/Your desktop holds this key: Not set/)).toBeTruthy();
  // Clicking the key records nothing: the desktop decides.
  fireEvent.click(row("Start / end meeting"));
  expect(config.messages().some((m) => /system settings/.test(m))).toBe(true);
  expect(screen.queryByText("Press a key…")).toBeNull();
  expect(config.getState().appShortcuts.startEnd).toBe("CmdOrCtrl+M");
  // Turned off: the desktop doesn't hold it, so it is a plain row again.
  act(() => config.getState().setGlobalShortcutOn("startEnd", false));
  expect(screen.queryByText(/Your desktop holds this key: Ctrl[+]Alt[+]M/)).toBeNull();
  // The other rows (Settings) are not the desktop's.
  expect(screen.getAllByText(/Your desktop holds this key/)).toHaveLength(1);
});
