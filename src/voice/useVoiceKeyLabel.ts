import { useEffect, useState } from "react";
import { getStore } from "../stores/configStore";
import { normalizeAppShortcuts, shortcutLabelOf } from "../lib/shortcuts";
import { useKeyboardLayout } from "../lib/keyboardLayout";
import { getPortalShortcuts, onPortalShortcutsChanged, triggerOf } from "../lib/portalShortcuts";

/**
 * The key of a voice action as the person reads it, for the small voice windows (which don't load the
 * whole configuration): the saved key, or the desktop's own where the portal holds the keys (Wayland).
 */
export function useVoiceKeyLabel(mode: "dictate" | "ask"): string {
  const action = mode === "dictate" ? "dictate" : "voiceAsk";
  // The desktop's own label (portal), or the saved key, read through the keyboard layout at each render.
  const [label, setLabel] = useState<{ portal: string } | { key: string }>({ key: "" });
  useKeyboardLayout();
  useEffect(() => {
    let gone = false;
    let cleanup: (() => void) | undefined;
    (async () => {
      const portal = await getPortalShortcuts().catch(() => null);
      if (portal && portal.state === "active") {
        if (!gone) {
          setLabel({ portal: triggerOf(action, portal) });
          cleanup = onPortalShortcutsChanged((next) => {
            if (!gone) setLabel({ portal: triggerOf(action, next) });
          });
        }
        return;
      }
      const store = await getStore();
      const read = (saved: unknown) => !gone && setLabel({ key: normalizeAppShortcuts(saved)[action] });
      read(await store.get<unknown>("appShortcuts"));
      const stop = await store.onKeyChange<unknown>("appShortcuts", read);
      if (gone) stop();
      else cleanup = stop;
    })().catch(() => {});
    return () => {
      gone = true;
      cleanup?.();
    };
  }, [action]);
  return "portal" in label ? label.portal : shortcutLabelOf("global", label.key);
}
