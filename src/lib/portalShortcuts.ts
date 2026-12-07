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

/** The ids NexQ binds through the portal, with the key the plugin uses for each elsewhere. */
export const PORTAL_SHORTCUT_IDS = {
  "CmdOrCtrl+M": "toggle-meeting",
  "CmdOrCtrl+B": "switch-view",
} as const;

export type PortalShortcutId = (typeof PORTAL_SHORTCUT_IDS)[keyof typeof PORTAL_SHORTCUT_IDS];

/** The portal id for a plugin accelerator, if the portal takes that key on Wayland. */
export function portalIdFor(accelerator: string): PortalShortcutId | undefined {
  return (PORTAL_SHORTCUT_IDS as Record<string, PortalShortcutId>)[accelerator];
}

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
  return [...mods, key.length === 1 ? key.toLowerCase() : key].join("+");
}

/** Whether the plugin should still register `accelerator` given the portal's status. */
export function pluginRegisters(accelerator: string, status: PortalShortcuts): boolean {
  if (!portalIdFor(accelerator)) return true;
  // Active: the desktop owns the key, bound or not (a key the person removed stays removed).
  return status.state === "off";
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
