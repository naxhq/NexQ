// Which character each key prints on the user's keyboard layout, from the browser's layout map.
// A system-wide key is held by the OS through a fixed key code per symbol (Windows) or by its
// keysym (Linux), so on a layout where a symbol sits elsewhere the recorded key and the held one
// would differ. macOS holds keys by their place, so it is never asked.
import { PUNCTUATION_KEYS } from "./shortcutLabel";

type LayoutMap = ReadonlyMap<string, string>;
let layout: LayoutMap | null = null;

/** Reads the current layout. Without the Keyboard API nothing is known and no key is refused. */
export async function loadKeyboardLayout(): Promise<void> {
  try {
    const keyboard = (navigator as Navigator & { keyboard?: { getLayoutMap?: () => Promise<LayoutMap> } }).keyboard;
    if (keyboard?.getLayoutMap) layout = new Map(await keyboard.getLayoutMap());
  } catch {
    // Unknown layout: keep the last one read, or none.
  }
}

/** For tests: the layout to answer from (`null` for unknown). */
export function setKeyboardLayout(map: LayoutMap | null): void {
  layout = map;
}

/** Does the symbol key at `code` print something else on this layout than on a US keyboard? */
export function symbolMovedByLayout(code: string): boolean {
  const us = PUNCTUATION_KEYS[code];
  if (!us || !layout) return false;
  const here = layout.get(code);
  return here !== undefined && here !== us;
}
