// The keys a shortcut can be made of, and how the person's keyboard prints them.
//
// A shortcut is stored by the key's place on the keyboard, spelled the way a US keyboard prints it
// ("A", "/"): the system-wide keys are registered by that place, and the in-app keys match
// `KeyboardEvent.code`. On another layout the same place prints something else (on a French
// keyboard the place of A prints Q, the place of / prints =), so a key is shown through the active
// layout (`keyCap`). The backend reads the layout (macOS only for now; elsewhere keys read as on a
// US keyboard), again whenever a window comes back to the front, since the layout can change meanwhile.

import { useSyncExternalStore } from "react";
import { invoke } from "./invoke";

/** The punctuation keys, by `KeyboardEvent.code`, with their US spelling (the accelerator name the OS registers). */
export const PUNCTUATION_KEYS: Readonly<Record<string, string>> = {
  Minus: "-",
  Equal: "=",
  BracketLeft: "[",
  BracketRight: "]",
  Backslash: "\\",
  Semicolon: ";",
  Quote: "'",
  Comma: ",",
  Period: ".",
  Slash: "/",
  Backquote: "`",
};

const PUNCTUATION = new Set(Object.values(PUNCTUATION_KEYS));

/** Is `key` one of the punctuation keys, as spelled in a shortcut ("=", "/")? */
export function isPunctuationKey(key: string): boolean {
  return PUNCTUATION.has(key);
}

/** How a named key reads on its cap. */
const NAMED_CAPS: Readonly<Record<string, string>> = {
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
  PageUp: "Page Up",
  PageDown: "Page Down",
};

let layout: Readonly<Record<string, string>> = {};
let version = 0;
const listeners = new Set<() => void>();

/** Sets the keys the active layout prints differently ({ "A": "Q" }); tells the screens showing keys. */
export function setKeyboardLayout(keys: Readonly<Record<string, string>>): void {
  const same =
    Object.keys(keys).length === Object.keys(layout).length && Object.entries(keys).every(([k, v]) => layout[k] === v);
  if (same) return;
  layout = { ...keys };
  version += 1;
  for (const listener of listeners) listener();
}

/** A key of a shortcut ("A", "/", "ArrowUp") as the person's keyboard prints it ("Q", "=", "↑"). */
export function keyCap(key: string): string {
  return layout[key] ?? NAMED_CAPS[key] ?? key;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Re-renders the caller when the keyboard layout changes (its key labels change with it). */
export function useKeyboardLayout(): number {
  return useSyncExternalStore(subscribe, () => version);
}

async function readLayout(): Promise<void> {
  const keys = await invoke<Record<string, string>>("keyboard_layout_keys").catch(() => null);
  if (keys && typeof keys === "object") setKeyboardLayout(keys);
}

let watching = false;

/** Reads the layout now and each time this window comes back to the front. Once per window. */
export function watchKeyboardLayout(): void {
  if (watching || typeof window === "undefined") return;
  watching = true;
  void readLayout();
  window.addEventListener("focus", () => void readLayout());
}
