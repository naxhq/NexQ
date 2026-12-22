// The one table of every NexQ shortcut: what each one is called, which group it belongs to, where it
// works, its default and where it is stored. Settings > Hotkeys (rows, search, conflicts), the global
// registration (useGlobalShortcut), the meeting keys (useMeetingShortcuts) and every place that shows
// a key read it, so none of them can drift apart.
//
// Three kinds of key, three recorders:
//   "global"  system-wide accelerators ("CmdOrCtrl+M"): need a modifier, taken from every other app.
//   "mode"    in-app keys that run an AI action while a NexQ window has focus ("Space", "Ctrl+K").
//   "overlay" a single letter or digit the meeting overlay answers to ("B"), matched on the typed
//             character so it works on any keyboard layout.
//   "chord"   an in-window key that needs Ctrl, Alt or Cmd ("Ctrl+Shift+O": the workspace keys, the dev log).
//   "fixed"   a key that cannot be changed (Escape closes the panels).

import i18n from "../i18n";
import { stealthSupported } from "./stealthSupport";
import type { HotkeyConfig } from "./types";
import {
  DEFAULT_HOTKEYS,
  EDITING_SHORTCUTS,
  HOTKEY_ACTIONS,
  canonicalHotkey,
  comparableAccelerator,
  hotkeyFromEvent,
} from "./hotkeys";
import {
  RESERVED_SHORTCUTS,
  acceleratorFromEvent,
  isMacPlatform,
  isPunctuationKey,
  normalizeAccelerator,
  screenCaptureSupported,
  shortcutCaps,
} from "./shortcutLabel";
import { symbolMovedByLayout } from "./keyboardLayout";

/** Default global shortcut for stealth mode (Cmd on macOS, Ctrl elsewhere). */
export const DEFAULT_STEALTH_SHORTCUT = "CmdOrCtrl+Shift+H";
/** Assist from any app during a meeting (Space only works in the overlay). */
export const DEFAULT_ASSIST_SHORTCUT = "CmdOrCtrl+Shift+Space";
/** Pick an area of the screen into the Ask box (Claude subscription, during a meeting). */
export const DEFAULT_CAPTURE_SHORTCUT = "CmdOrCtrl+Shift+S";

export type GlobalActionId = "startEnd" | "switchView" | "settings" | "stealth" | "assistAnyApp" | "capture" | "voiceNote";
export type OverlayActionId = "bookmark" | "stats" | "bookmarks" | "mute" | "notes";
export type ChordActionId = "workspaceSwitcher" | "workspaceCreate" | "workspaceLibrary" | "devLog";
export type ShortcutId = keyof HotkeyConfig | GlobalActionId | OverlayActionId | ChordActionId | "closePanels";
export type ShortcutKind = "global" | "mode" | "overlay" | "chord" | "fixed";
/** Where a key works: shown as the chip on each row. */
export type ShortcutScope = "anyApp" | "overlay" | "meetingWindow" | "inApp";
export type ShortcutGroupId = "meetings" | "windows" | "ai" | "privacy" | "panels";

/** The keys saved under `appShortcuts` (the others have their own settings: hotkeys, stealthShortcut ...). */
export interface AppShortcuts {
  startEnd: string;
  switchView: string;
  settings: string;
  bookmark: string;
  stats: string;
  bookmarks: string;
  mute: string;
  notes: string;
  /** Speak a note into the workspace you are in (off until turned on, see `OPT_IN_GLOBAL_ACTIONS`). */
  voiceNote: string;
  workspaceSwitcher: string;
  workspaceCreate: string;
  workspaceLibrary: string;
  devLog: string;
}

export const DEFAULT_APP_SHORTCUTS: AppShortcuts = {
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
};

/** Every key the person can set, as the settings hold them. */
export interface ShortcutBindings {
  hotkeys: HotkeyConfig;
  app: AppShortcuts;
  stealth: string;
  assist: string;
  capture: string;
}

export interface ShortcutDef {
  id: ShortcutId;
  kind: ShortcutKind;
  group: ShortcutGroupId;
  scope: ShortcutScope;
}

/** Every action, in the order Settings > Hotkeys lists them (inside its group). One group each. */
export const SHORTCUT_DEFS: readonly ShortcutDef[] = [
  { id: "startEnd", kind: "global", group: "meetings", scope: "anyApp" },
  { id: "bookmark", kind: "overlay", group: "meetings", scope: "overlay" },
  { id: "mute", kind: "overlay", group: "meetings", scope: "overlay" },
  { id: "notes", kind: "overlay", group: "meetings", scope: "meetingWindow" },
  { id: "voiceNote", kind: "global", group: "meetings", scope: "anyApp" },
  { id: "switchView", kind: "global", group: "windows", scope: "anyApp" },
  { id: "settings", kind: "global", group: "windows", scope: "anyApp" },
  { id: "workspaceSwitcher", kind: "chord", group: "windows", scope: "inApp" },
  { id: "workspaceCreate", kind: "chord", group: "windows", scope: "inApp" },
  { id: "workspaceLibrary", kind: "chord", group: "windows", scope: "inApp" },
  { id: "mode_assist", kind: "mode", group: "ai", scope: "inApp" },
  { id: "mode_say", kind: "mode", group: "ai", scope: "inApp" },
  { id: "mode_shorten", kind: "mode", group: "ai", scope: "inApp" },
  { id: "mode_followup", kind: "mode", group: "ai", scope: "inApp" },
  { id: "mode_recap", kind: "mode", group: "ai", scope: "inApp" },
  { id: "mode_ask", kind: "mode", group: "ai", scope: "inApp" },
  { id: "assistAnyApp", kind: "global", group: "ai", scope: "anyApp" },
  { id: "capture", kind: "global", group: "ai", scope: "anyApp" },
  { id: "stealth", kind: "global", group: "privacy", scope: "anyApp" },
  { id: "stats", kind: "overlay", group: "panels", scope: "overlay" },
  { id: "bookmarks", kind: "overlay", group: "panels", scope: "overlay" },
  { id: "closePanels", kind: "fixed", group: "panels", scope: "overlay" },
  { id: "devLog", kind: "chord", group: "panels", scope: "inApp" },
];

export const SHORTCUT_GROUPS: readonly ShortcutGroupId[] = ["meetings", "windows", "ai", "privacy", "panels"];

/** The key Escape stands for in the overlay; it closes every panel and cannot be changed. */
export const CLOSE_PANELS_KEY = "Escape";


export const GLOBAL_ACTION_IDS: readonly GlobalActionId[] = ["startEnd", "switchView", "settings", "stealth", "assistAnyApp", "capture", "voiceNote"];

/**
 * System-wide keys that stay off until the person turns them on (saved in `globalShortcutsOn`); every
 * other one is on until turned off (saved in `globalShortcutsOff`). A key NexQ didn't take before an
 * update must not be taken from other apps by the update.
 */
export const OPT_IN_GLOBAL_ACTIONS: readonly GlobalActionId[] = ["voiceNote"];

/** Is the system-wide key of `id` on, given the two saved lists? */
export function globalShortcutOn(id: GlobalActionId, off: readonly string[], on: readonly string[]): boolean {
  return OPT_IN_GLOBAL_ACTIONS.includes(id) ? on.includes(id) : !off.includes(id);
}

const DEF_BY_ID = new Map<ShortcutId, ShortcutDef>(SHORTCUT_DEFS.map((d) => [d.id, d]));

export function shortcutDef(id: ShortcutId): ShortcutDef {
  const def = DEF_BY_ID.get(id);
  if (!def) throw new Error(`unknown shortcut ${id}`);
  return def;
}

export function isGlobalAction(id: string): id is GlobalActionId {
  return (GLOBAL_ACTION_IDS as readonly string[]).includes(id);
}

/** Capturing the screen works on Windows only for now: elsewhere its row and its key do not exist. */
export function shortcutAvailable(
  id: ShortcutId,
  captureSupported = screenCaptureSupported(),
  stealthKeySupported = stealthSupported(),
): boolean {
  if (id === "stealth") return stealthKeySupported;
  return id !== "capture" || captureSupported;
}

/** The action's name in the window's language. */
export function shortcutName(id: ShortcutId): string {
  return i18n.t(`app:hotkeys.names.${id}`);
}

export function defaultBindings(): ShortcutBindings {
  return {
    hotkeys: { ...DEFAULT_HOTKEYS },
    app: { ...DEFAULT_APP_SHORTCUTS },
    stealth: DEFAULT_STEALTH_SHORTCUT,
    assist: DEFAULT_ASSIST_SHORTCUT,
    capture: DEFAULT_CAPTURE_SHORTCUT,
  };
}

/** The key an action has under these bindings. */
export function bindingFor(id: ShortcutId, b: ShortcutBindings): string {
  switch (id) {
    case "stealth":
      return b.stealth;
    case "assistAnyApp":
      return b.assist;
    case "capture":
      return b.capture;
    case "closePanels":
      return CLOSE_PANELS_KEY;
    case "startEnd":
    case "switchView":
    case "settings":
    case "bookmark":
    case "stats":
    case "bookmarks":
    case "mute":
    case "notes":
    case "voiceNote":
    case "workspaceSwitcher":
    case "workspaceCreate":
    case "workspaceLibrary":
    case "devLog":
      return b.app[id];
    default:
      return b.hotkeys[id];
  }
}

/** The key an action has by default. */
export function defaultKeyFor(id: ShortcutId): string {
  return bindingFor(id, defaultBindings());
}

/** These bindings with `key` for `id` (a new object; a fixed action cannot change). */
export function withBinding(b: ShortcutBindings, id: ShortcutId, key: string): ShortcutBindings {
  switch (id) {
    case "stealth":
      return { ...b, stealth: key };
    case "assistAnyApp":
      return { ...b, assist: key };
    case "capture":
      return { ...b, capture: key };
    case "closePanels":
      return b;
    case "startEnd":
    case "switchView":
    case "settings":
    case "bookmark":
    case "stats":
    case "bookmarks":
    case "mute":
    case "notes":
    case "voiceNote":
    case "workspaceSwitcher":
    case "workspaceCreate":
    case "workspaceLibrary":
    case "devLog":
      return { ...b, app: { ...b.app, [id]: key } };
    default:
      return { ...b, hotkeys: { ...b.hotkeys, [id]: key } };
  }
}

// ---------------------------------------------------------------------------
// Key formats
// ---------------------------------------------------------------------------

const ACCELERATOR_KEY = /^([A-Z0-9]|F([1-9]|1[0-9]|2[0-4])|Space|Arrow(Up|Down|Left|Right)|Home|End|PageUp|PageDown)$/;

/** Is `spec` a system-wide accelerator the OS can register: at least one modifier and one key. */
export function isValidAccelerator(spec: unknown): spec is string {
  if (typeof spec !== "string" || !spec.trim()) return false;
  const parts = normalizeAccelerator(spec, false).split("+");
  const key = parts[parts.length - 1];
  return parts.length >= 2 && (ACCELERATOR_KEY.test(key) || isPunctuationKey(key)) && parts.slice(0, -1).every(Boolean);
}

/** The overlay single key a value stands for ("b" -> "B"), or null. */
export function canonicalOverlayKey(spec: unknown): string | null {
  return typeof spec === "string" && /^[A-Za-z0-9]$/.test(spec) ? spec.toUpperCase() : null;
}

/** The in-window chord a value stands for ("ctrl+shift+o" -> "Ctrl+Shift+O"), or null: it needs Ctrl, Alt or Cmd held. */
export function canonicalChord(spec: unknown): string | null {
  const canon = canonicalHotkey(spec);
  return canon && /(^|\+)(Ctrl|Alt)\+/.test(canon) ? canon : null;
}

/** Is `key` a usable value for this kind of action? */
export function isValidKey(kind: ShortcutKind, key: unknown): key is string {
  switch (kind) {
    case "global":
      return isValidAccelerator(key);
    case "mode":
      return canonicalHotkey(key) !== null;
    case "overlay":
      return canonicalOverlayKey(key) !== null;
    case "chord":
      return canonicalChord(key) !== null;
    default:
      return false;
  }
}

const MAC_HOTKEY_SYMBOLS: Record<string, string> = { Ctrl: "⌘", Alt: "⌥", Shift: "⇧" };

/** A key as the chips of its cap: ["Ctrl", "Shift", "H"], or ["⌘", "⇧", "H"] on a Mac. */
export function shortcutParts(kind: ShortcutKind, key: string, mac = isMacPlatform()): string[] {
  if (!key) return []; // no key set
  if (kind === "global") return shortcutCaps(key, mac);
  const parts = key.split("+").filter(Boolean);
  return mac ? parts.map((p) => MAC_HOTKEY_SYMBOLS[p] ?? p) : parts;
}

/** A key as one string the person reads: "Ctrl+Shift+H" ("⌘⇧H" on a Mac). */
export function shortcutLabelOf(kind: ShortcutKind, key: string, mac = isMacPlatform()): string {
  return shortcutParts(kind, key, mac).join(mac ? "" : "+");
}

/** The key of action `id` as the person reads it. */
export function shortcutText(id: ShortcutId, b: ShortcutBindings, mac = isMacPlatform()): string {
  return shortcutLabelOf(shortcutDef(id).kind, bindingFor(id, b), mac);
}

// ---------------------------------------------------------------------------
// Conflicts
// ---------------------------------------------------------------------------

/** One spelling of any key, so a system-wide "CmdOrCtrl+K" and an in-app "Ctrl+K" compare equal. */
function comparableKey(key: string, mac: boolean): string {
  return comparableAccelerator(canonicalHotkey(key) ?? key, mac);
}

/** Every key bound right now, with its action (the platform decides whether capture counts). */
function boundKeys(b: ShortcutBindings, captureSupported: boolean, stealthKeySupported: boolean): Array<{ id: ShortcutId; key: string }> {
  return SHORTCUT_DEFS.filter((d) => shortcutAvailable(d.id, captureSupported, stealthKeySupported)).map((d) => ({ id: d.id, key: bindingFor(d.id, b) }));
}

/** The keys NexQ keeps for itself (dev log, the editing keys ...) with what each does. */
function fixedKeys(): Array<{ key: string; name: string }> {
  return [...Object.entries(RESERVED_SHORTCUTS), ...Object.entries(EDITING_SHORTCUTS)].map(([key, name]) => ({ key, name }));
}

/**
 * Why `candidate` cannot be the key of `id`: the name of the action that already has it (a system-wide
 * key, an in-app key, an overlay key or one NexQ keeps), or a "can't be used" text for a key that is
 * not valid for this kind of action. Null when it is free.
 */
export function shortcutConflict(
  candidate: string,
  id: ShortcutId,
  b: ShortcutBindings,
  mac = isMacPlatform(),
  captureSupported = screenCaptureSupported(),
  stealthKeySupported = stealthSupported(),
): string | null {
  if (!isValidKey(shortcutDef(id).kind, candidate)) return i18n.t("app:hotkeys.keyCantBeUsed");
  const wanted = comparableKey(candidate, mac);
  for (const other of boundKeys(b, captureSupported, stealthKeySupported)) {
    if (other.id !== id && other.key && comparableKey(other.key, mac) === wanted) return shortcutName(other.id);
  }
  for (const fixed of fixedKeys()) {
    if (comparableKey(fixed.key, mac) === wanted) return fixed.name;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Loading what was saved
// ---------------------------------------------------------------------------

/**
 * `appShortcuts` as saved (any shape, e.g. none at all in an old config) to a full set: a bad entry gets its
 * default. An entry saved as "" stays "": that action has no key (it lost a clash, see `reconcileBindings`).
 */
export function normalizeAppShortcuts(saved: unknown): AppShortcuts {
  const source = saved && typeof saved === "object" ? (saved as Record<string, unknown>) : {};
  const result = { ...DEFAULT_APP_SHORTCUTS };
  for (const id of Object.keys(DEFAULT_APP_SHORTCUTS) as Array<keyof AppShortcuts>) {
    const value = source[id];
    const kind = shortcutDef(id).kind;
    if (value === "") result[id] = "";
    else if (kind === "global" && isValidAccelerator(value)) result[id] = value;
    else if (kind === "overlay") result[id] = canonicalOverlayKey(value) ?? DEFAULT_APP_SHORTCUTS[id];
    else if (kind === "chord") result[id] = canonicalChord(value) ?? DEFAULT_APP_SHORTCUTS[id];
  }
  return result;
}

/** A saved global key (stealth, assist, capture): itself when usable, "" when saved as no key, else its default. */
export function normalizeGlobalKey(saved: unknown, fallback: string): string {
  if (saved === "") return "";
  return isValidAccelerator(saved) ? saved : fallback;
}

/** Old configs listed the keys turned off by accelerator; they are saved by action id now. */
const LEGACY_OFF_ACCELERATORS: Record<string, GlobalActionId> = {
  "CmdOrCtrl+M": "startEnd",
  "CmdOrCtrl+B": "switchView",
  "CmdOrCtrl+,": "settings",
};

/** The list of system-wide keys that are turned off, from either spelling (accelerators in old configs). */
export function normalizeGlobalOff(saved: unknown): GlobalActionId[] {
  if (!Array.isArray(saved)) return [];
  const out: GlobalActionId[] = [];
  for (const entry of saved) {
    const id = typeof entry === "string" ? (isGlobalAction(entry) ? entry : LEGACY_OFF_ACCELERATORS[entry]) : undefined;
    if (id && !out.includes(id)) out.push(id);
  }
  return out;
}

/** The list of opt-in system-wide keys that are turned on (`OPT_IN_GLOBAL_ACTIONS`). */
export function normalizeGlobalOn(saved: unknown): GlobalActionId[] {
  if (!Array.isArray(saved)) return [];
  return OPT_IN_GLOBAL_ACTIONS.filter((id) => saved.includes(id));
}

/** Order in which a clash is settled: the first to claim a key keeps it; the later one loses it (see `reconcileBindings`). */
const CLAIM_ORDER: readonly ShortcutId[] = [
  // The window keys first: they were keys NexQ kept for itself before they could be changed.
  "workspaceSwitcher",
  "workspaceCreate",
  "workspaceLibrary",
  "devLog",
  "startEnd",
  "switchView",
  "settings",
  "stealth",
  "assistAnyApp",
  "capture",
  "bookmark",
  "stats",
  "bookmarks",
  "mute",
  "notes",
  ...HOTKEY_ACTIONS.map((a) => a.id),
  // Off until turned on, and newer than the others: it never takes a key the person already gave another action.
  "voiceNote",
];

/**
 * The bindings as loaded (every entry already usable on its own) made free of clashes with each other
 * and with the keys NexQ keeps. The one that claims a key first keeps it. A later one that wants the same
 * key goes back to its default, or, when that is taken too, has no key (""): it is then not registered and
 * the Hotkeys page shows it as not set. Only the clashing action changes; nothing else is ever reset.
 */
export function reconcileBindings(b: ShortcutBindings, mac = isMacPlatform(), captureSupported = screenCaptureSupported()): ShortcutBindings {
  const claimed = new Set(fixedKeys().map((f) => comparableKey(f.key, mac)));
  claimed.add(comparableKey(CLOSE_PANELS_KEY, mac));
  let result = b;
  for (const id of CLAIM_ORDER) {
    // Hide-from-share counts as claimed everywhere: support is learned after load, and a clash must not appear then.
    if (!shortcutAvailable(id, captureSupported, true)) continue;
    const key = bindingFor(id, result);
    if (!key) continue; // no key: nothing to claim, nothing to clash with
    const cmp = comparableKey(key, mac);
    if (!claimed.has(cmp)) {
      claimed.add(cmp);
      continue;
    }
    const fallback = defaultKeyFor(id);
    const fallbackCmp = comparableKey(fallback, mac);
    if (claimed.has(fallbackCmp)) {
      result = withBinding(result, id, "");
      continue;
    }
    result = withBinding(result, id, fallback);
    claimed.add(fallbackCmp);
  }
  return result;
}

// ---------------------------------------------------------------------------
// Recording a key
// ---------------------------------------------------------------------------

type RecorderEvent = Pick<KeyboardEvent, "key" | "code" | "ctrlKey" | "metaKey" | "shiftKey" | "altKey">;

/** What a key press means as the new key of an action of this kind. */
export type RecordedKey = { key: string } | { error: "badKey" | "needsModifier" | "overlayKey" | "chordModifier" | "layoutKey" };

/**
 * The key a press stands for, per kind: a system-wide key needs a modifier (and is spelled as an
 * accelerator), an in-app key is any letter, number, Space, F-key or arrow with or without Ctrl/Alt/Shift
 * (a window chord needs Ctrl, Alt or Cmd),
 * an overlay key is one letter or number typed alone. Anything else says why it was not taken.
 */
export function recordKey(kind: ShortcutKind, e: RecorderEvent, mac = isMacPlatform()): RecordedKey {
  if (kind === "global") {
    const accelerator = acceleratorFromEvent(e, mac);
    // The OS holds a symbol by its US spelling; where this layout moves it, the key would differ.
    if (accelerator && !mac && symbolMovedByLayout(e.code)) return { error: "layoutKey" };
    if (accelerator) return { key: accelerator };
    return { error: e.ctrlKey || e.metaKey || e.altKey ? "badKey" : "needsModifier" };
  }
  if (kind === "overlay") {
    const typed = e.ctrlKey || e.metaKey || e.altKey || e.shiftKey ? null : canonicalOverlayKey(e.key);
    return typed ? { key: typed } : { error: "overlayKey" };
  }
  const hotkey = hotkeyFromEvent(e);
  if (!hotkey) return { error: "badKey" };
  if (kind === "chord" && !canonicalChord(hotkey)) return { error: "chordModifier" };
  return { key: hotkey };
}

/** Does every word of `query` appear in one of `texts` (case and spaces around "+" do not matter)? */
export function matchesQuery(query: string, texts: readonly string[]): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = texts.join(" \n ").toLowerCase();
  const loose = haystack.replace(/\+/g, " ");
  return words.every((w) => haystack.includes(w) || loose.includes(w.replace(/\+/g, " ")));
}
