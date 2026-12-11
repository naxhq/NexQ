import { useEffect, useState } from "react";
import { getStore } from "../stores/configStore";
import { normalizeAppShortcuts, shortcutLabelOf } from "../lib/shortcuts";
import { getPortalShortcuts, onPortalShortcutsChanged, triggerOf } from "../lib/portalShortcuts";

/**
 * The key of a voice action as the person reads it, for the small voice windows (which don't load the
 * whole configuration): the saved key, or the desktop's own where the portal holds the keys (Wayland).
 */
export function useVoiceKeyLabel(mode: "dictate" | "ask"): string {
  const action = mode === "dictate" ? "dictate" : "voiceAsk";
  const [label, setLabel] = useState("");
  useEffect(() => {
    let gone = false;
    let cleanup: (() => void) | undefined;
    (async () => {
      const portal = await getPortalShortcuts().catch(() => null);
      if (portal && portal.state === "active") {
        if (!gone) {
          setLabel(triggerOf(action, portal));
          cleanup = onPortalShortcutsChanged((next) => {
            if (!gone) setLabel(triggerOf(action, next));
          });
        }
        return;
      }
      const store = await getStore();
      const read = (saved: unknown) => !gone && setLabel(shortcutLabelOf("global", normalizeAppShortcuts(saved)[action]));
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
  return label;
}
