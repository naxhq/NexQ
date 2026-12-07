import { useConfigStore } from "../stores/configStore";
import { bindingFor, defaultKeyFor, shortcutDef, shortcutLabelOf, shortcutParts, type ShortcutId } from "../lib/shortcuts";

/** The saved key of an action (its default when nothing is saved), following Settings > Hotkeys. */
function useShortcutKey(id: ShortcutId): string {
  return useConfigStore((s) => {
    const own = bindingFor(id, { hotkeys: s.hotkeys, app: s.appShortcuts, stealth: s.stealthShortcut, assist: s.assistShortcut, capture: s.captureShortcut });
    return own || defaultKeyFor(id);
  });
}

/**
 * The key of an action as the person reads it ("Ctrl+M", "⌘⇧H", "K"): the hint on a button changes the
 * moment the key does in Settings > Hotkeys.
 */
export function useShortcutLabel(id: ShortcutId): string {
  return shortcutLabelOf(shortcutDef(id).kind, useShortcutKey(id));
}

/** The same key as the parts of its key caps (["Ctrl", "Shift", "H"]). */
export function useShortcutParts(id: ShortcutId): string[] {
  return shortcutParts(shortcutDef(id).kind, useShortcutKey(id));
}
