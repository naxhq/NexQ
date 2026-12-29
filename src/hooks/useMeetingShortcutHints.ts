import { useMemo, useSyncExternalStore } from "react";
import { useShallow } from "zustand/react/shallow";
import { HOTKEY_ACTIONS, isTypingTarget, keyBelongsToFocusedControl, parseHotkey } from "../lib/hotkeys";
import { portalIdFor, triggerOf, usePortalShortcuts, type PortalActionId } from "../lib/portalShortcuts";
import { bindingFor, globalShortcutOn, isGlobalAction, shortcutDef, shortcutLabelOf, type GlobalActionId, type OverlayActionId } from "../lib/shortcuts";
import { useAIActionsStore } from "../stores/aiActionsStore";
import { shortcutBindingsOf, useConfigStore } from "../stores/configStore";
import { useMeetingStore } from "../stores/meetingStore";
import { useRegisteredShortcuts } from "../stores/registeredShortcuts";

function subscribeFocus(notify: () => void) {
  window.addEventListener("focus", notify);
  window.addEventListener("blur", notify);
  document.addEventListener("focusin", notify);
  document.addEventListener("focusout", notify);
  document.addEventListener("visibilitychange", notify);
  return () => {
    window.removeEventListener("focus", notify);
    window.removeEventListener("blur", notify);
    document.removeEventListener("focusin", notify);
    document.removeEventListener("focusout", notify);
    document.removeEventListener("visibilitychange", notify);
  };
}

// activeElement alone survives Alt+Tab. On return, the same control may still own the key.
function keyboardTarget() {
  return !document.hidden && document.hasFocus() ? document.activeElement : null;
}

/** Live labels for the meeting. Settings and the wizard still show all configured bindings. */
export function useMeetingShortcutHints() {
  const target = useSyncExternalStore(subscribeFocus, keyboardTarget);
  const meeting = useMeetingStore((s) => !!s.activeMeeting);
  const recording = useMeetingStore((s) => s.isRecording);
  const actions = useAIActionsStore((s) => s.configs.actions);
  const bindings = useConfigStore(useShallow(shortcutBindingsOf));
  const off = useConfigStore((s) => s.globalShortcutsOff);
  const on = useConfigStore((s) => s.globalShortcutsOn);
  const held = useRegisteredShortcuts();
  const portal = usePortalShortcuts();

  return useMemo(() => {
    // A configured accelerator alone doesn't mean the OS gave us the key. On Wayland the
    // desktop may also have assigned a different key than the one the app requested.
    function systemKey(id: GlobalActionId) {
      if (!globalShortcutOn(id, off, on)) return "";
      if (portal.state === "active" && portalIdFor(id)) return triggerOf(id as PortalActionId, portal);
      const key = bindingFor(id, bindings);
      return key && held[id] === key ? shortcutLabelOf("global", key) : "";
    }

    // Mirrors useMeetingShortcuts: single letters yield to editors, the dev log chord still works.
    function overlayKey(id: OverlayActionId | "devLog" | GlobalActionId) {
      if (isGlobalAction(id)) return systemKey(id);
      const { kind } = shortcutDef(id);
      if (!target || !recording || (kind === "overlay" && isTypingTarget(target))) return "";
      return shortcutLabelOf(kind, bindingFor(id, bindings));
    }

    const modeKeys = { ...bindings.hotkeys };
    for (const { id, mode } of HOTKEY_ACTIONS) {
      modeKeys[id] = "";
      if (!meeting || actions[mode]?.visible === false) continue;
      const { kind, globalAlternative } = shortcutDef(id);
      const key = bindingFor(id, bindings);
      const parsed = parseHotkey(key);
      if (target && parsed && !keyBelongsToFocusedControl({ target, code: parsed.key })) {
        modeKeys[id] = shortcutLabelOf(kind, key);
      } else if (globalAlternative) {
        modeKeys[id] = systemKey(globalAlternative);
      }
    }
    return { modeKeys, overlayKey };
  }, [target, meeting, recording, actions, bindings, held, portal, off, on]);
}
