import { useConfigStore } from "../stores/configStore";
import { useKeyboardLayout } from "../lib/keyboardLayout";
import { bindingFor, shortcutDef, shortcutLabelOf, shortcutParts, type ShortcutId } from "../lib/shortcuts";

/**
 * The key an action has now, following Settings > Hotkeys. "" when it has none (it lost a clash): a hint then
 * shows nothing, rather than a key that would do nothing.
 */
function useShortcutKey(id: ShortcutId): string {
  return useConfigStore((s) =>
    bindingFor(id, { hotkeys: s.hotkeys, app: s.appShortcuts, stealth: s.stealthShortcut, assist: s.assistShortcut, capture: s.captureShortcut }),
  );
}

/**
 * The key of an action as the person reads it ("Ctrl+M", "⌘⇧H", "K"): the hint on a button changes the
 * moment the key does in Settings > Hotkeys.
 */
export function useShortcutLabel(id: ShortcutId): string {
  useKeyboardLayout();
  return shortcutLabelOf(shortcutDef(id).kind, useShortcutKey(id));
}

/** The same key as the parts of its key caps (["Ctrl", "Shift", "H"]). */
export function useShortcutParts(id: ShortcutId): string[] {
  useKeyboardLayout();
  return shortcutParts(shortcutDef(id).kind, useShortcutKey(id));
}
