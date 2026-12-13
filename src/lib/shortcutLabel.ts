import i18n from "../i18n";

/** True on macOS (shortcuts show ⌘ ⇧ ⌥ ⌃ there). */
export function isMacPlatform(): boolean {
  return typeof navigator !== "undefined" && /Mac/i.test(navigator.userAgent);
}

/** True on Linux (WebKitGTK reports "X11; Linux" even under Wayland). */
export function isLinuxPlatform(): boolean {
  return typeof navigator !== "undefined" && /Linux/i.test(navigator.userAgent) && !/Android/i.test(navigator.userAgent);
}

/**
 * Capturing the screen into Ask (a screenshot, or its text) works on Windows,
 * macOS and Linux. Each system's own limits (macOS's Screen Recording
 * permission, a missing tesseract on Linux) are said by the backend when the
 * capture is asked for.
 */
export function screenCaptureSupported(): boolean {
  return true;
}

const MAC_SYMBOLS: Record<string, string> = {
  CmdOrCtrl: "⌘",
  CommandOrControl: "⌘",
  Cmd: "⌘",
  Command: "⌘",
  Super: "⌘",
  Meta: "⌘",
  Ctrl: "⌃",
  Control: "⌃",
  Shift: "⇧",
  Alt: "⌥",
  Option: "⌥",
};

/** The punctuation keys, by `KeyboardEvent.code`, with the US spelling the OS registers them by. */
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

/** Keys a system-wide shortcut can end with besides letters, digits, F-keys and punctuation, by `KeyboardEvent.code`. */
const GLOBAL_NAMED_KEYS = new Set(["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End", "PageUp", "PageDown"]);

/** How a named key reads on its cap. */
const NAMED_CAPS: Readonly<Record<string, string>> = {
  ArrowUp: "\u2191",
  ArrowDown: "\u2193",
  ArrowLeft: "\u2190",
  ArrowRight: "\u2192",
  PageUp: "Page Up",
  PageDown: "Page Down",
};

/**
 * A Tauri accelerator ("CmdOrCtrl+Shift+H") as the caps the user reads:
 * ["Ctrl", "Shift", "H"] on Windows and Linux, ["⌘", "⇧", "H"] on macOS. The
 * logo key reads "Win" on Windows and "Super" on Linux.
 */
export function shortcutCaps(accelerator: string, mac = isMacPlatform(), linux = isLinuxPlatform()): string[] {
  const parts = accelerator.split("+").filter(Boolean);
  const logo = linux ? "Super" : "Win";
  return parts.map((p, i) => {
    if (i === parts.length - 1 && NAMED_CAPS[p]) return NAMED_CAPS[p];
    if (mac) return MAC_SYMBOLS[p] ?? p;
    return p === "CmdOrCtrl" || p === "CommandOrControl" ? "Ctrl" : p === "Super" || p === "Meta" ? logo : p;
  });
}

/**
 * A Tauri accelerator ("CmdOrCtrl+Shift+H") as the user reads it:
 * "Ctrl+Shift+H" on Windows and Linux, "⌘⇧H" on macOS.
 */
export function formatShortcut(accelerator: string, mac = isMacPlatform(), linux = isLinuxPlatform()): string {
  return shortcutCaps(accelerator, mac, linux).join(mac ? "" : "+");
}

/**
 * The accelerator for a pressed key combination, or null for a lone modifier
 * or a combination without a modifier (global shortcuts need one). The
 * platform's primary modifier (Cmd on macOS, Ctrl elsewhere) becomes
 * "CmdOrCtrl"; the other one is kept as itself (Ctrl on macOS, Super on
 * Windows), so Control+H and Command+H stay different shortcuts on a Mac.
 */
export function acceleratorFromEvent(
  e: Pick<KeyboardEvent, "key" | "code" | "ctrlKey" | "metaKey" | "shiftKey" | "altKey">,
  mac = isMacPlatform(),
): string | null {
  if (["Control", "Shift", "Alt", "Meta"].includes(e.key)) return null;
  const primary = mac ? e.metaKey : e.ctrlKey;
  const secondary = mac ? e.ctrlKey : e.metaKey;
  if (!primary && !secondary && !e.altKey) return null;
  const parts: string[] = [];
  if (primary) parts.push("CmdOrCtrl");
  if (secondary) parts.push(mac ? "Ctrl" : "Super");
  if (e.altKey) parts.push("Alt");
  if (e.shiftKey) parts.push("Shift");
  // Use the physical key so Shift/Alt don't turn "H" into a symbol.
  let key: string;
  if (/^Key[A-Z]$/.test(e.code)) key = e.code.slice(3);
  else if (/^Digit[0-9]$/.test(e.code)) key = e.code.slice(5);
  else if (/^F([1-9]|1[0-9]|2[0-4])$/.test(e.code)) key = e.code;
  else if (GLOBAL_NAMED_KEYS.has(e.code)) key = e.code;
  else if (PUNCTUATION_KEYS[e.code]) key = PUNCTUATION_KEYS[e.code];
  else return null;
  parts.push(key);
  return parts.join("+");
}

const MODIFIER_ORDER = ["CmdOrCtrl", "Ctrl", "Super", "Alt", "Shift"];
const MODIFIER_ALIASES: Record<string, string> = {
  cmdorctrl: "CmdOrCtrl",
  commandorcontrol: "CmdOrCtrl",
  ctrl: "Ctrl",
  control: "Ctrl",
  cmd: "Super",
  command: "Super",
  super: "Super",
  meta: "Super",
  alt: "Alt",
  option: "Alt",
  shift: "Shift",
};

/**
 * One spelling per accelerator on this platform, so "Ctrl+Shift+h" and
 * "CmdOrCtrl+Shift+H" compare equal on Windows (Ctrl is the primary
 * modifier there; Cmd is on macOS).
 */
export function normalizeAccelerator(accelerator: string, mac = isMacPlatform()): string {
  const mods = new Set<string>();
  let key = "";
  for (const raw of accelerator.split("+").filter(Boolean)) {
    let mod = MODIFIER_ALIASES[raw.toLowerCase()];
    if (mod === (mac ? "Super" : "Ctrl")) mod = "CmdOrCtrl";
    if (mod) mods.add(mod);
    else key = raw.length === 1 ? raw.toUpperCase() : raw;
  }
  return [...MODIFIER_ORDER.filter((m) => mods.has(m)), key].join("+");
}

/**
 * Keys NexQ keeps for itself that a user binding must not take: the demo
 * toggle (Ctrl+Shift+D, a developer and screenshot key, not listed in Settings).
 * The keys a person can change are checked against their bindings instead
 * (lib/shortcuts.ts).
 */
export const RESERVED_SHORTCUTS: Record<string, string> = {
  get "CmdOrCtrl+Shift+D"() {
    return i18n.t("app:reservedShortcuts.demoMode");
  },
};

/** The action that already owns `accelerator`, if any. */
export function reservedShortcutAction(accelerator: string, mac = isMacPlatform()): string | null {
  const wanted = normalizeAccelerator(accelerator, mac);
  for (const [accel, action] of Object.entries(RESERVED_SHORTCUTS)) {
    if (normalizeAccelerator(accel, mac) === wanted) return action;
  }
  return null;
}
