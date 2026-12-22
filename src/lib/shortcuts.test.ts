import { afterEach, describe, expect, it } from "vitest";
import { setKeyboardLayout } from "./keyboardLayout";
import { DEFAULT_HOTKEYS, HOTKEY_ACTIONS, matchesHotkey } from "./hotkeys";
import {
  DEFAULT_APP_SHORTCUTS,
  DEFAULT_ASSIST_SHORTCUT,
  DEFAULT_CAPTURE_SHORTCUT,
  DEFAULT_STEALTH_SHORTCUT,
  GLOBAL_ACTION_IDS,
  globalShortcutOn,
  normalizeGlobalOn,
  SHORTCUT_DEFS,
  SHORTCUT_GROUPS,
  bindingFor,
  canonicalChord,
  defaultBindings,
  isValidAccelerator,
  matchesQuery,
  normalizeAppShortcuts,
  normalizeGlobalKey,
  normalizeGlobalOff,
  reconcileBindings,
  recordKey,
  shortcutAvailable,
  shortcutConflict,
  shortcutLabelOf,
  shortcutParts,
  withBinding,
  type ShortcutId,
} from "./shortcuts";

const press = (code: string, key: string, mods: Partial<{ ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }> = {}) => ({
  code,
  key,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  ...mods,
});

describe("the shortcut table", () => {
  it("lists every action exactly once, each in exactly one known group", () => {
    const ids = SHORTCUT_DEFS.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const d of SHORTCUT_DEFS) expect(SHORTCUT_GROUPS).toContain(d.group);
    // Every in-app action key, every system-wide key and every overlay key is a row.
    for (const a of HOTKEY_ACTIONS) expect(ids).toContain(a.id);
    for (const id of GLOBAL_ACTION_IDS) expect(ids).toContain(id);
    for (const id of ["bookmark", "stats", "bookmarks", "mute", "notes", "closePanels", "workspaceSwitcher", "workspaceCreate", "workspaceLibrary", "devLog"] as const) expect(ids).toContain(id);
    expect(ids).toHaveLength(HOTKEY_ACTIONS.length + GLOBAL_ACTION_IDS.length + 10);
  });

  it("has no empty group", () => {
    for (const group of SHORTCUT_GROUPS) expect(SHORTCUT_DEFS.some((d) => d.group === group)).toBe(true);
  });

  it("starts from today's keys, none of them clashing with another", () => {
    expect(DEFAULT_APP_SHORTCUTS).toEqual({
      startEnd: "CmdOrCtrl+M",
      switchView: "CmdOrCtrl+B",
      settings: "CmdOrCtrl+,",
      bookmark: "B",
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
    const b = defaultBindings();
    for (const d of SHORTCUT_DEFS) {
      if (d.kind === "fixed") continue;
      expect(shortcutConflict(bindingFor(d.id, b), d.id, b, false, true), d.id).toBeNull();
    }
    expect(reconcileBindings(b, false, true)).toEqual(b);
  });
});

describe("system-wide keys that are off until turned on", () => {
  it("Voice note is on only when listed as turned on; the others only when not turned off", () => {
    expect(globalShortcutOn("voiceNote", [], [])).toBe(false);
    expect(globalShortcutOn("voiceNote", [], ["voiceNote"])).toBe(true);
    expect(globalShortcutOn("startEnd", [], [])).toBe(true);
    expect(globalShortcutOn("startEnd", ["startEnd"], [])).toBe(false);
  });

  it("Voice note never takes a key the person already gave another action", () => {
    const b = defaultBindings();
    const mine = { ...b, hotkeys: { ...b.hotkeys, mode_ask: "Ctrl+Shift+U" } };
    const settled = reconcileBindings(mine, false, true);
    expect(settled.hotkeys.mode_ask).toBe("Ctrl+Shift+U");
    expect(settled.app.voiceNote).toBe("");
  });

  it("the turned-on list keeps only those keys, once each", () => {
    expect(normalizeGlobalOn(["voiceNote", "startEnd", "voiceNote", 3])).toEqual(["voiceNote"]);
    expect(normalizeGlobalOn("voiceNote")).toEqual([]);
    expect(normalizeGlobalOn(undefined)).toEqual([]);
  });
});

describe("one conflict check across every kind of key", () => {
  const b = defaultBindings();

  it("a system-wide key against an in-app key, an overlay key and another system-wide key", () => {
    // Ctrl+K is not taken, Ctrl+Space is not valid for the in-app key "Space"... system-wide keys need a modifier.
    expect(shortcutConflict("CmdOrCtrl+Shift+S", "stealth", b, false, true)).toBe("Capture screen into Ask");
    expect(shortcutConflict("CmdOrCtrl+M", "stealth", b, false, true)).toBe("Start / end meeting");
    expect(shortcutConflict("CmdOrCtrl+Shift+Q", "stealth", b, false, true)).toBeNull();
    const withCtrlK = { ...b, hotkeys: { ...b.hotkeys, mode_assist: "Ctrl+K" } };
    expect(shortcutConflict("CmdOrCtrl+K", "stealth", withCtrlK, false, true)).toBe("Assist");
  });

  it("an in-app key against a system-wide key, an overlay key and another in-app key", () => {
    expect(shortcutConflict("Ctrl+M", "mode_say", b, false, true)).toBe("Start / end meeting");
    expect(shortcutConflict("Ctrl+Shift+H", "mode_say", b, false, true)).toBe("Hide from screen share");
    expect(shortcutConflict("B", "mode_say", b, false, true)).toBe("Add bookmark");
    expect(shortcutConflict("2", "mode_say", b, false, true)).toBe("Shorten");
    expect(shortcutConflict("Q", "mode_say", b, false, true)).toBeNull();
  });

  it("an overlay key against an in-app key, which the person may have moved onto a letter", () => {
    expect(shortcutConflict("1", "bookmark", b, false, true)).toBe("What to Say");
    const moved = { ...b, hotkeys: { ...b.hotkeys, mode_say: "Q" } };
    expect(shortcutConflict("Q", "bookmark", moved, false, true)).toBe("What to Say");
    expect(shortcutConflict("1", "bookmark", moved, false, true)).toBeNull();
    expect(shortcutConflict("Z", "bookmark", b, false, true)).toBeNull();
  });

  it("the key an action already has is not a conflict with itself", () => {
    expect(shortcutConflict("CmdOrCtrl+M", "startEnd", b, false, true)).toBeNull();
    expect(shortcutConflict("B", "bookmark", b, false, true)).toBeNull();
  });

  it("where hiding from screen share is unsupported its row is not listed and its key is not a conflict", () => {
    expect(shortcutAvailable("stealth", true, false)).toBe(false);
    expect(shortcutAvailable("stealth", true, true)).toBe(true);
    expect(shortcutConflict("Ctrl+Shift+H", "mode_say", b, false, true, false)).toBeNull();
    expect(shortcutConflict("Ctrl+Shift+H", "mode_say", b, false, true, true)).toBe("Hide from screen share");
  });

  it("a former fixed key is free once its action moves", () => {
    const moved = withBinding(b, "startEnd", "CmdOrCtrl+Shift+M");
    expect(shortcutConflict("CmdOrCtrl+M", "stealth", moved, false, true)).toBeNull();
    expect(shortcutConflict("CmdOrCtrl+Shift+M", "stealth", moved, false, true)).toBe("Start / end meeting");
    // The old key is free for the in-app keys too.
    expect(shortcutConflict("Ctrl+M", "mode_say", moved, false, true)).toBeNull();
  });

  it("keys NexQ keeps for itself are never free: Escape, the dev log, the editing keys, the workspace keys", () => {
    expect(shortcutConflict("CmdOrCtrl+Shift+L", "stealth", b, false, true)).toBe("Dev log");
    expect(shortcutConflict("Ctrl+C", "mode_say", b, false, true)).toBe("Copy");
    expect(shortcutConflict("CmdOrCtrl+Shift+O", "stealth", b, false, true)).toBe("Switch workspace");
  });

  it("refuses a key that is not valid for the kind of action", () => {
    expect(shortcutConflict("M", "stealth", b, false, true)).toBe("That key can't be used"); // no modifier
    expect(shortcutConflict("Ctrl+B", "bookmark", b, false, true)).toBe("That key can't be used"); // one plain character
    expect(shortcutConflict("Space", "bookmark", b, false, true)).toBe("That key can't be used");
  });

  it("where capturing is not supported its key is free for the others", () => {
    expect(shortcutConflict("Ctrl+Shift+S", "mode_say", b, false, true)).toBe("Capture screen into Ask");
    expect(shortcutConflict("Ctrl+Shift+S", "mode_say", b, false, false)).toBeNull();
  });

  it("a Mac's Cmd+K and the in-app Ctrl+K are the same key", () => {
    const withCtrlK = { ...b, hotkeys: { ...b.hotkeys, mode_assist: "Ctrl+K" } };
    expect(shortcutConflict("CmdOrCtrl+K", "stealth", withCtrlK, true, true)).toBe("Assist");
  });
});

describe("loading a config saved before these keys could be changed", () => {
  it("has none of the new fields: every key is today's key", () => {
    expect(normalizeAppShortcuts(undefined)).toEqual(DEFAULT_APP_SHORTCUTS);
    expect(normalizeAppShortcuts(null)).toEqual(DEFAULT_APP_SHORTCUTS);
    expect(normalizeAppShortcuts("junk")).toEqual(DEFAULT_APP_SHORTCUTS);
    expect(normalizeGlobalKey(undefined, DEFAULT_STEALTH_SHORTCUT)).toBe("CmdOrCtrl+Shift+H");
    expect(normalizeGlobalKey("nonsense", DEFAULT_ASSIST_SHORTCUT)).toBe("CmdOrCtrl+Shift+Space");
    expect(normalizeGlobalKey(5, DEFAULT_ASSIST_SHORTCUT)).toBe("CmdOrCtrl+Shift+Space");
    // Saved as no key (it lost a clash): stays no key.
    expect(normalizeGlobalKey("", DEFAULT_ASSIST_SHORTCUT)).toBe("");
    expect(normalizeAppShortcuts({ bookmark: "", startEnd: "", devLog: "" })).toEqual({ ...DEFAULT_APP_SHORTCUTS, bookmark: "", startEnd: "", devLog: "" });
    expect(normalizeGlobalKey("Ctrl+Alt+7", DEFAULT_CAPTURE_SHORTCUT)).toBe("Ctrl+Alt+7");
    expect(normalizeGlobalOff(undefined)).toEqual([]);
    expect(reconcileBindings(defaultBindings(), false, true)).toEqual(defaultBindings());
  });

  it("keeps a real choice and gives a bad entry its default", () => {
    const loaded = normalizeAppShortcuts({ startEnd: "CmdOrCtrl+Shift+M", bookmark: "x", mute: "Ctrl+M", stats: 5, settings: "M" });
    expect(loaded.startEnd).toBe("CmdOrCtrl+Shift+M");
    expect(loaded.bookmark).toBe("X");
    expect(loaded.mute).toBe("M");
    expect(loaded.stats).toBe("S");
    expect(loaded.settings).toBe("CmdOrCtrl+,");
  });

  it("the list of keys turned off used to hold accelerators: they become action ids", () => {
    expect(normalizeGlobalOff(["CmdOrCtrl+B", "CmdOrCtrl+M"])).toEqual(["switchView", "startEnd"]);
    expect(normalizeGlobalOff(["CmdOrCtrl+,", "settings", "CmdOrCtrl+Shift+Z", 3])).toEqual(["settings"]);
    expect(normalizeGlobalOff("CmdOrCtrl+B")).toEqual([]);
  });

  it("two keys on one combination: the first to claim it keeps it, the other goes back to its default", () => {
    const b = defaultBindings();
    // Hide from screen share set to Ctrl+B in a hand-edited config.
    const clash = reconcileBindings({ ...b, stealth: "CmdOrCtrl+B" }, false, true);
    expect(clash.app.switchView).toBe("CmdOrCtrl+B");
    expect(clash.stealth).toBe(DEFAULT_STEALTH_SHORTCUT);
    // An in-app key on an overlay key's letter.
    const overlayClash = reconcileBindings({ ...b, hotkeys: { ...b.hotkeys, mode_say: "B" } }, false, true);
    expect(overlayClash.app.bookmark).toBe("B");
    expect(overlayClash.hotkeys.mode_say).toBe(DEFAULT_HOTKEYS.mode_say);
  });

  it("the repro: Hide from screen share and Assist on one key loses only Assist's key", () => {
    const custom = withBinding(withBinding(defaultBindings(), "bookmark", "J"), "mode_say", "Q");
    const b = { ...custom, stealth: "CmdOrCtrl+Shift+Space", assist: "CmdOrCtrl+Shift+Space", capture: "Ctrl+Alt+7" };
    const fixed = reconcileBindings(b, false, true);
    expect(fixed).toEqual({ ...b, assist: "" });
  });

  it("a clash whose default is free gives that default; one whose default is taken leaves the action with no key", () => {
    const b = defaultBindings();
    // Capture on Hide from screen share's key: its own default is free.
    expect(reconcileBindings({ ...b, capture: DEFAULT_STEALTH_SHORTCUT }, false, true).capture).toBe(DEFAULT_CAPTURE_SHORTCUT);
    // Two in-app keys whose own defaults are held by another action: both lose their key, nothing else moves.
    const taken = {
      ...b,
      hotkeys: { ...b.hotkeys, mode_say: "3", mode_followup: "3" }, // Follow-up's default is the key What to Say holds
      app: { ...b.app, mute: "N", notes: "N" }, // Notes' default is the key Mute holds
    };
    const fixed = reconcileBindings(taken, false, true);
    expect(fixed.hotkeys).toEqual({ ...b.hotkeys, mode_say: "3", mode_followup: "" });
    expect(fixed.app).toEqual({ ...b.app, mute: "N", notes: "" });
    expect(fixed.stealth).toBe(b.stealth);
    expect(fixed.assist).toBe(b.assist);
  });

  it("a window key's default taken by the key that holds it: the clashing action has none, every other key stays", () => {
    // Assist and capture both on Ctrl+Shift+O (a window key), and Hide from screen share on the capture default.
    const b = { ...defaultBindings(), assist: "Ctrl+Shift+O", capture: "Ctrl+Shift+O", stealth: DEFAULT_CAPTURE_SHORTCUT };
    const fixed = reconcileBindings(b, false, true);
    expect(fixed.app.workspaceSwitcher).toBe("Ctrl+Shift+O");
    expect(fixed.stealth).toBe(DEFAULT_CAPTURE_SHORTCUT);
    expect(fixed.assist).toBe(DEFAULT_ASSIST_SHORTCUT);
    expect(fixed.capture).toBe(""); // the default is Hide from screen share's key now
    expect(fixed.app).toEqual(b.app);
    expect(fixed.hotkeys).toEqual(b.hotkeys);
  });

  it("an unset key neither claims a key nor clashes with another unset one", () => {
    const b = { ...defaultBindings(), assist: "", capture: "" };
    expect(reconcileBindings(b, false, true)).toEqual(b);
  });

  it("an unset key reads as no parts and no text", () => {
    expect(shortcutParts("global", "")).toEqual([]);
    expect(shortcutLabelOf("overlay", "")).toBe("");
  });

  it("an overlay key moved off its letter lets an in-app key use that letter on the next load", () => {
    const b = withBinding(withBinding(defaultBindings(), "bookmark", "J"), "mode_say", "B");
    expect(reconcileBindings(b, false, true)).toEqual(b);
  });
});

describe("what each kind of key accepts", () => {
  it("system-wide keys need a modifier and are spelled as accelerators", () => {
    expect(recordKey("global", press("KeyH", "H", { ctrlKey: true, shiftKey: true }), false)).toEqual({ key: "CmdOrCtrl+Shift+H" });
    expect(recordKey("global", press("Comma", ",", { ctrlKey: true }), false)).toEqual({ key: "CmdOrCtrl+," });
    expect(recordKey("global", press("KeyH", "h"), false)).toEqual({ error: "needsModifier" });
    expect(recordKey("global", press("KeyH", "H", { shiftKey: true }), false)).toEqual({ error: "needsModifier" });
    expect(recordKey("global", press("Enter", "Enter", { ctrlKey: true }), false)).toEqual({ error: "badKey" });
  });

  it("in-app keys take a letter, number, Space, F-key or arrow, with or without modifiers", () => {
    expect(recordKey("mode", press("Space", " "))).toEqual({ key: "Space" });
    expect(recordKey("mode", press("KeyK", "k", { ctrlKey: true }))).toEqual({ key: "Ctrl+K" });
    expect(recordKey("mode", press("Enter", "Enter"))).toEqual({ error: "badKey" });
  });

  it("overlay keys are one letter or number typed alone", () => {
    expect(recordKey("overlay", press("KeyJ", "j"))).toEqual({ key: "J" });
    expect(recordKey("overlay", press("Digit7", "7"))).toEqual({ key: "7" });
    expect(recordKey("overlay", press("KeyJ", "J", { shiftKey: true }))).toEqual({ error: "overlayKey" });
    expect(recordKey("overlay", press("KeyJ", "j", { ctrlKey: true }))).toEqual({ error: "overlayKey" });
    expect(recordKey("overlay", press("Space", " "))).toEqual({ error: "overlayKey" });
    expect(recordKey("overlay", press("ArrowUp", "ArrowUp"))).toEqual({ error: "overlayKey" });
  });

  it("window keys (workspace, dev log) need Ctrl, Alt or Cmd, and are kept as Ctrl+... chords", () => {
    expect(recordKey("chord", press("KeyJ", "J", { ctrlKey: true, shiftKey: true }), false)).toEqual({ key: "Ctrl+Shift+J" });
    expect(recordKey("chord", press("KeyJ", "J", { metaKey: true, shiftKey: true }), true)).toEqual({ key: "Ctrl+Shift+J" });
    expect(recordKey("chord", press("F9", "F9", { altKey: true }), false)).toEqual({ key: "Alt+F9" });
    expect(recordKey("chord", press("KeyJ", "J", { shiftKey: true }), false)).toEqual({ error: "chordModifier" });
    expect(recordKey("chord", press("KeyJ", "j"), false)).toEqual({ error: "chordModifier" });
    expect(recordKey("chord", press("Enter", "Enter", { ctrlKey: true }), false)).toEqual({ error: "badKey" });
    expect(canonicalChord("ctrl+shift+o")).toBe("Ctrl+Shift+O");
    expect(canonicalChord("Shift+O")).toBeNull();
    expect(canonicalChord("O")).toBeNull();
    const loaded = normalizeAppShortcuts({ workspaceSwitcher: "ctrl+alt+j", workspaceCreate: "N", devLog: 7 });
    expect(loaded.workspaceSwitcher).toBe("Ctrl+Alt+J");
    expect(loaded.workspaceCreate).toBe("Ctrl+Shift+N");
    expect(loaded.devLog).toBe("Ctrl+Shift+L");
  });

  it("the demo toggle is kept for NexQ and never free", () => {
    expect(shortcutConflict("Ctrl+Shift+D", "workspaceSwitcher", defaultBindings(), false, true)).toBe("Demo mode");
    expect(shortcutConflict("CmdOrCtrl+Shift+D", "stealth", defaultBindings(), false, true)).toBe("Demo mode");
  });

  it("a window key against every other kind", () => {
    const b = defaultBindings();
    expect(shortcutConflict("CmdOrCtrl+Shift+O", "stealth", b, false, true)).toBe("Switch workspace");
    expect(shortcutConflict("Ctrl+Shift+L", "mode_say", b, false, true)).toBe("Dev log");
    expect(shortcutConflict("Ctrl+M", "devLog", b, false, true)).toBe("Start / end meeting");
    expect(shortcutConflict("Ctrl+Shift+H", "workspaceCreate", b, false, true)).toBe("Hide from screen share");
    expect(shortcutConflict("Ctrl+C", "devLog", b, false, true)).toBe("Copy");
    expect(shortcutConflict("Ctrl+Shift+O", "workspaceSwitcher", b, false, true)).toBeNull();
    expect(shortcutConflict("Shift+O", "workspaceSwitcher", b, false, true)).toBe("That key can't be used");
  });

  it("an old config whose action key sits on a window key's default gives the window key priority", () => {
    const b = { ...defaultBindings(), stealth: "CmdOrCtrl+Shift+O" };
    const fixed = reconcileBindings(b, false, true);
    expect(fixed.app.workspaceSwitcher).toBe("Ctrl+Shift+O");
    expect(fixed.stealth).toBe(DEFAULT_STEALTH_SHORTCUT);
  });

  it("an accelerator needs a modifier and a real key", () => {
    expect(isValidAccelerator("CmdOrCtrl+,")).toBe(true);
    expect(isValidAccelerator("Ctrl+Alt+F5")).toBe(true);
    expect(isValidAccelerator("M")).toBe(false);
    expect(isValidAccelerator("CmdOrCtrl+")).toBe(false);
    expect(isValidAccelerator("")).toBe(false);
    expect(isValidAccelerator(undefined)).toBe(false);
  });
});

describe("how a key is shown", () => {
  it("as key caps: parts on Windows and Linux, symbols on a Mac", () => {
    expect(shortcutParts("global", "CmdOrCtrl+Shift+H", false)).toEqual(["Ctrl", "Shift", "H"]);
    expect(shortcutParts("global", "CmdOrCtrl+Shift+H", true)).toEqual(["⌘", "⇧", "H"]);
    expect(shortcutParts("global", "CmdOrCtrl+,", false)).toEqual(["Ctrl", ","]);
    expect(shortcutParts("mode", "Ctrl+Shift+K", false)).toEqual(["Ctrl", "Shift", "K"]);
    expect(shortcutParts("mode", "Ctrl+Shift+K", true)).toEqual(["⌘", "⇧", "K"]);
    expect(shortcutParts("overlay", "B", false)).toEqual(["B"]);
    expect(shortcutLabelOf("global", "CmdOrCtrl+M", false)).toBe("Ctrl+M");
    expect(shortcutLabelOf("global", "CmdOrCtrl+M", true)).toBe("⌘M");
  });
});

describe("search", () => {
  const texts = ["Start / end meeting", "Ctrl+M", "CmdOrCtrl+M", "Any app", "Meetings"];
  it("finds by name, by key (with or without the plus) and by group, ignoring case", () => {
    expect(matchesQuery("", texts)).toBe(true);
    expect(matchesQuery("start", texts)).toBe(true);
    expect(matchesQuery("ctrl+m", texts)).toBe(true);
    expect(matchesQuery("ctrl m", texts)).toBe(true);
    expect(matchesQuery("MEETINGS", texts)).toBe(true);
    expect(matchesQuery("bookmark", texts)).toBe(false);
    expect(matchesQuery("ctrl+b", texts)).toBe(false);
  });
});

describe("ids", () => {
  it("every id has a name in the catalog", () => {
    for (const d of SHORTCUT_DEFS) {
      const id: ShortcutId = d.id;
      expect(bindingFor(id, defaultBindings())).not.toBe("");
    }
  });
});

describe("symbol keys", () => {
  it("system-wide keys take a symbol key, spelled as a US keyboard prints its place", () => {
    expect(recordKey("global", press("Slash", "=", { metaKey: true, shiftKey: true }), true)).toEqual({ key: "CmdOrCtrl+Shift+/" });
    expect(recordKey("global", press("Equal", "=", { ctrlKey: true }), false)).toEqual({ key: "CmdOrCtrl+=" });
    expect(recordKey("global", press("Minus", "-", { altKey: true, ctrlKey: true }), false)).toEqual({ key: "CmdOrCtrl+Alt+-" });
    expect(recordKey("global", press("Backquote", "`", { ctrlKey: true }), false)).toEqual({ key: "CmdOrCtrl+`" });
    expect(recordKey("global", press("BracketLeft", "[", { ctrlKey: true }), false)).toEqual({ key: "CmdOrCtrl+[" });
    expect(recordKey("global", press("Comma", ",", { metaKey: true }), true)).toEqual({ key: "CmdOrCtrl+," });
    expect(recordKey("global", press("Slash", "/"), false)).toEqual({ error: "needsModifier" });
  });

  it("system-wide keys take the arrows and page keys too", () => {
    expect(recordKey("global", press("ArrowUp", "ArrowUp", { ctrlKey: true, altKey: true }), false)).toEqual({ key: "CmdOrCtrl+Alt+ArrowUp" });
    expect(recordKey("global", press("PageDown", "PageDown", { ctrlKey: true }), false)).toEqual({ key: "CmdOrCtrl+PageDown" });
  });

  it("an accelerator with a symbol is valid and survives a reload", () => {
    for (const key of ["CmdOrCtrl+=", "CmdOrCtrl+Shift+/", "CmdOrCtrl+Alt+-", "CmdOrCtrl+\\", "CmdOrCtrl+'", "CmdOrCtrl+,", "CmdOrCtrl+Alt+ArrowUp"]) {
      expect(isValidAccelerator(key)).toBe(true);
      expect(normalizeGlobalKey(key, DEFAULT_ASSIST_SHORTCUT)).toBe(key);
    }
  });

  it("in-app keys take a symbol key and match it by its place", () => {
    expect(recordKey("mode", press("Equal", "=", { ctrlKey: true }))).toEqual({ key: "Ctrl+=" });
    expect(recordKey("mode", press("Period", "."))).toEqual({ key: "." });
    expect(matchesHotkey(press("Equal", "=", { ctrlKey: true }), "Ctrl+=")).toBe(true);
    expect(matchesHotkey(press("Minus", "-", { ctrlKey: true }), "Ctrl+=")).toBe(false);
  });

  it("a symbol key clashes with the same key elsewhere", () => {
    const b = withBinding(defaultBindings(), "stealth", "CmdOrCtrl+=");
    expect(shortcutConflict("Ctrl+=", "mode_say", b, false, true, true)).toBe("Hide from screen share");
  });

  it("named keys read as their caps, whole on a Mac", () => {
    expect(shortcutParts("global", "CmdOrCtrl+Shift+Space", true)).toEqual(["\u2318", "\u21e7", "Space"]);
    expect(shortcutLabelOf("global", "CmdOrCtrl+Alt+ArrowUp", false)).toBe("Ctrl+Alt+\u2191");
    expect(shortcutLabelOf("global", "CmdOrCtrl+PageDown", false)).toBe("Ctrl+Page Down");
    expect(shortcutLabelOf("global", "CmdOrCtrl+Shift+/", false)).toBe("Ctrl+Shift+/");
  });
});

describe("symbol keys on another keyboard layout", () => {
  afterEach(() => setKeyboardLayout(null));

  it("refuses a system-wide symbol the layout moves, off a Mac", () => {
    setKeyboardLayout(new Map([["Slash", "-"], ["Comma", ","], ["KeyZ", "y"]]));
    expect(recordKey("global", press("Slash", "-", { ctrlKey: true }), false)).toEqual({ error: "layoutKey" });
    expect(recordKey("global", press("Comma", ",", { ctrlKey: true }), false)).toEqual({ key: "CmdOrCtrl+," });
    expect(recordKey("global", press("KeyZ", "y", { ctrlKey: true }), false)).toEqual({ key: "CmdOrCtrl+Z" });
  });

  it("takes it on a Mac, in-app, and when the layout is unknown", () => {
    setKeyboardLayout(new Map([["Slash", "-"]]));
    expect(recordKey("global", press("Slash", "-", { metaKey: true }), true)).toEqual({ key: "CmdOrCtrl+/" });
    expect(recordKey("mode", press("Slash", "-", { ctrlKey: true }))).toEqual({ key: "Ctrl+/" });
    setKeyboardLayout(null);
    expect(recordKey("global", press("Slash", "/", { ctrlKey: true }), false)).toEqual({ key: "CmdOrCtrl+/" });
  });
});
