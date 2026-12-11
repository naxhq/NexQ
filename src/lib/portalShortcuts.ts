import { useEffect, useSyncExternalStore } from "react";
import type { UnlistenFn } from "@tauri-apps/api/event";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { bindPortalShortcuts as bindCommand, getPortalShortcuts as getCommand } from "./ipc";
import { onPortalShortcutsChanged as onChangedEvent } from "./events";
import type { PortalShortcutPressed, PortalShortcuts, WantedShortcut } from "./types";

export type { BoundShortcut, PortalShortcuts, PortalState, WantedShortcut } from "./types";

/**
 * Global shortcuts through the desktop portal on Wayland (`src-tauri/src/portal_shortcuts.rs`).
 *
 * On a Wayland session the X11 key grab of the global-shortcut plugin only sees XWayland
 * windows, so NexQ asks the desktop (GNOME 48+, KDE Plasma 6) instead. The desktop then owns
 * the keys: it asks the person to confirm them once, and they can change them in the system
 * settings. Everywhere else the state is "off" and the plugin registers the keys as before.
 *
 * The interface: `bindPortalShortcuts` (bind), `getPortalShortcuts` / `usePortalShortcuts`
 * (list), `onPortalShortcutsChanged` (changed), and `onPortalShortcutPressed` for a press.
 */

/**
 * The actions of Settings > Hotkeys (`GlobalActionId`) that the portal holds on Wayland, with the
 * id each has in the backend and in the desktop. They are keyed by action, never by the key: the
 * person can give an action another key, and turning an action off (`globalShortcutsOff`) is by id.
 */
export const PORTAL_ACTIONS = {
  startEnd: "toggle-meeting",
  switchView: "switch-view",
  // The voice keys: the backend handles their presses and releases itself (src-tauri/src/portal_shortcuts.rs).
  dictate: "voice-dictate",
  voiceAsk: "voice-ask",
} as const;

export type PortalActionId = keyof typeof PORTAL_ACTIONS;
export type PortalShortcutId = (typeof PORTAL_ACTIONS)[PortalActionId];

/** The portal id of an action, if the portal takes that action on Wayland. */
export function portalIdFor(action: string): PortalShortcutId | undefined {
  return Object.prototype.hasOwnProperty.call(PORTAL_ACTIONS, action) ? PORTAL_ACTIONS[action as PortalActionId] : undefined;
}

/** The action a portal id stands for. */
export function actionForPortalId(id: string): PortalActionId | undefined {
  return (Object.keys(PORTAL_ACTIONS) as PortalActionId[]).find((action) => PORTAL_ACTIONS[action] === id);
}

/** The XDG shortcuts names (xkb keysyms) of the keys that are not a letter, a digit or an F-key. */
const XDG_KEY_NAMES: Record<string, string> = { ",": "comma", Space: "space" };

/** `CmdOrCtrl+M` in the XDG shortcuts format the portal takes as a preferred trigger. */
export function xdgTrigger(accelerator: string): string {
  const parts = accelerator.split("+");
  const key = parts.pop() ?? "";
  const mods = parts.map((m) => {
    const mod = m.toLowerCase();
    if (mod === "cmdorctrl" || mod === "commandorcontrol" || mod === "ctrl" || mod === "control") return "CTRL";
    if (mod === "alt" || mod === "option") return "ALT";
    if (mod === "super" || mod === "meta" || mod === "cmd" || mod === "command") return "LOGO";
    return mod.toUpperCase();
  });
  return [...mods, XDG_KEY_NAMES[key] ?? (key.length === 1 ? key.toLowerCase() : key)].join("+");
}

/**
 * Whether the plugin should register an action's key, given the portal's status. An action the
 * portal doesn't take is always the plugin's. Pending (Wayland, not bound yet) and active (the
 * desktop owns the key, bound or not: a key the person removed stays removed) leave it to the portal.
 */
export function pluginRegisters(action: string, status: PortalShortcuts): boolean {
  if (!portalIdFor(action)) return true;
  return status.state === "off";
}

const GTK_MODS: Record<string, string> = {
  control: "Ctrl",
  ctrl: "Ctrl",
  primary: "Ctrl",
  alt: "Alt",
  mod1: "Alt",
  shift: "Shift",
  super: "Super",
  meta: "Super",
  mod4: "Super",
  logo: "Super",
};

const PORTAL_KEYS: Record<string, string> = {
  space: "Space",
  comma: ",",
};

/**
 * Normalizes a desktop portal trigger label ("Press <Control><Alt>a", "<Primary>b", "Press Ctrl+M")
 * into a clean shortcut string ("Ctrl+Alt+A", "Ctrl+B", "Ctrl+M").
 */
export function formatPortalTrigger(raw: string): string {
  let cleaned = raw.trim().replace(/^press\s+/i, "").trim();
  if (!cleaned) return "";
  if (cleaned.startsWith("<")) {
    const mods: string[] = [];
    while (cleaned.startsWith("<")) {
      const end = cleaned.indexOf(">");
      if (end <= 1) break;
      const token = cleaned.slice(1, end).trim().toLowerCase();
      mods.push(GTK_MODS[token] ?? cleaned.slice(1, end).trim());
      cleaned = cleaned.slice(end + 1).trim();
    }
    const lowerKey = cleaned.toLowerCase();
    const key =
      PORTAL_KEYS[lowerKey] ??
      (cleaned.length === 1 ? cleaned.toUpperCase() : /^f([1-9]|1[0-9]|2[0-4])$/.test(lowerKey) ? lowerKey.toUpperCase() : cleaned);
    return key ? [...mods, key].join("+") : mods.join("+");
  }
  return cleaned;
}

/** The trigger the desktop reports for an action (normalized, e.g. "Ctrl+M"); "" when it has none. */
export function triggerOf(action: PortalActionId, status: PortalShortcuts): string {
  const raw = status.shortcuts.find((s) => s.id === PORTAL_ACTIONS[action])?.trigger ?? "";
  return formatPortalTrigger(raw);
}

/**
 * Is a trigger the desktop describes ("Ctrl+B", "Press Ctrl+B", "<Control>b") Ctrl and that one letter?
 * The desktop words it its own way, so only its pieces are compared.
 */
export function triggerIsCtrlLetter(trigger: string, letter: string): boolean {
  const pieces = trigger.toLowerCase().replace(/press/g, " ").split(/[^a-z0-9]+/).filter(Boolean);
  return pieces.length === 2 && (pieces.includes("ctrl") || pieces.includes("control")) && pieces.includes(letter.toLowerCase());
}

/** Sent by the backend to the one window that handles a press. */
export const PORTAL_SHORTCUT_PRESSED = "portal_shortcut_pressed";

const OFF: PortalShortcuts = { state: "off", shortcuts: [] };

/** What the backend answered, or "off" for anything that isn't a status. */
function valid(status: unknown): PortalShortcuts {
  const s = status as PortalShortcuts | null | undefined;
  if (!s || !["off", "pending", "active"].includes(s.state) || !Array.isArray(s.shortcuts)) return OFF;
  return s;
}

let current: PortalShortcuts = { state: "pending", shortcuts: [] };
const listeners = new Set<() => void>();
let watching: Promise<void> | null = null;

function update(next: PortalShortcuts): void {
  current = next;
  listeners.forEach((notify) => notify());
}

/** Starts following the backend's status (once per window). */
function watch(): Promise<void> {
  watching ??= Promise.resolve()
    .then(() => onChangedEvent((status) => update(valid(status))))
    .then(() => getCommand())
    .then((s) => update(valid(s)))
    .catch(() => update(OFF));
  return watching;
}

/** The status (list): whether the portal holds the keys, and the trigger of each. */
export async function getPortalShortcuts(): Promise<PortalShortcuts> {
  await watch();
  return current;
}

/**
 * Resolves once the status is known ("off" or "active"): on Wayland, after the launcher's
 * first bind. Off windows and platforms resolve at once.
 */
export async function portalShortcutsSettled(): Promise<PortalShortcuts> {
  await watch();
  if (current.state !== "pending") return current;
  return new Promise((resolve) => {
    const check = () => {
      if (current.state === "pending") return;
      listeners.delete(check);
      resolve(current);
    };
    listeners.add(check);
  });
}

/** Binds `shortcuts` (an empty list releases every key) and returns the new status. */
export async function bindPortalShortcuts(shortcuts: WantedShortcut[]): Promise<PortalShortcuts> {
  await watch();
  // Not a Wayland session (or the portal can't be used): nothing to ask the desktop.
  if (current.state === "off") return current;
  const next = valid(await bindCommand(shortcuts).catch(() => OFF));
  update(next);
  return next;
}

/** Calls `handler` with each new status (changed): a bind, or a key edited in the system settings. */
export function onPortalShortcutsChanged(handler: (status: PortalShortcuts) => void): () => void {
  const notify = () => handler(current);
  listeners.add(notify);
  void watch();
  return () => listeners.delete(notify);
}

/**
 * Calls `handler` when the desktop reports a press of a bound shortcut. The backend sends each
 * press to one window, so this listens on this window only (a global listener would hear the
 * other window's presses too).
 */
export function onPortalShortcutPressed(handler: (id: string) => void): Promise<UnlistenFn> {
  return Promise.resolve().then(() =>
    getCurrentWebviewWindow().listen<PortalShortcutPressed>(PORTAL_SHORTCUT_PRESSED, (e) => handler(e.payload.id)),
  );
}

/** The status for a component (for Settings > Hotkeys). */
export function usePortalShortcuts(): PortalShortcuts {
  useEffect(() => {
    void watch();
  }, []);
  return useSyncExternalStore(
    (notify) => {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
    () => current,
  );
}

/** For tests: forget the status. */
export function resetPortalShortcutsForTests(): void {
  current = { state: "pending", shortcuts: [] };
  watching = null;
  listeners.clear();
}
