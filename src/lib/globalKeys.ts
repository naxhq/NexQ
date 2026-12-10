import { invoke } from "./invoke";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";

/**
 * System-wide keys, held by the backend for this window (src-tauri/src/global_keys.rs). The page never calls
 * the global-shortcut plugin itself: the plugin's own register froze the app when a key was pressed while it
 * ran. A key's presses come back as `global_key` events, except the voice keys', which the backend handles.
 */

export type KeyState = "Pressed" | "Released";
export type KeyHandler = (state: KeyState) => void;

const GLOBAL_KEY_EVENT = "global_key";

/** This window's handlers, by action. */
const handlers = new Map<string, KeyHandler>();
let listening: Promise<unknown> | null = null;

function listenOnce(): Promise<unknown> {
  listening ??= getCurrentWebviewWindow()
    .listen<{ id: string; pressed: boolean }>(GLOBAL_KEY_EVENT, (e) => handlers.get(e.payload.id)?.(e.payload.pressed ? "Pressed" : "Released"))
    .catch((err) => {
      listening = null;
      throw err;
    });
  return listening;
}

/**
 * The asks for one action, one after the other: each command runs on its own, so a hold sent right
 * after another (the default key, then the saved one, at start) could otherwise reach the backend first.
 */
const queues = new Map<string, Promise<unknown>>();

function inOrder<T>(id: string, step: () => Promise<T>): Promise<T> {
  const next = (queues.get(id) ?? Promise.resolve()).catch(() => {}).then(step);
  queues.set(id, next);
  return next;
}

/** A key this window holds: give it back with `release`. */
export interface HeldKey {
  release(): void;
}

/**
 * Holds `key` for action `id` (the key the action had is given back). `onKey` gets its presses and releases;
 * leave it out for an action the backend handles. Rejects when another app has the key.
 */
export async function holdGlobalKey(id: string, key: string, onKey?: KeyHandler): Promise<HeldKey> {
  if (onKey) {
    handlers.set(id, onKey);
    await listenOnce();
  }
  let token: number;
  try {
    token = await inOrder(id, () => invoke<number>("hold_global_key", { id, key }));
  } catch (err) {
    if (onKey && handlers.get(id) === onKey) handlers.delete(id);
    throw err;
  }
  return {
    release() {
      if (onKey && handlers.get(id) === onKey) handlers.delete(id);
      inOrder(id, () => invoke("release_global_key", { id, token })).catch(() => {});
    },
  };
}

/**
 * Does the operating system let NexQ have this system-wide key right now? False means another app holds it.
 * Outside the app (a browser preview) there is no OS to ask, so the key is accepted.
 */
export async function osAcceptsKey(key: string): Promise<boolean> {
  if (typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) return true;
  return invoke<boolean>("probe_global_key", { key }).catch(() => false);
}
