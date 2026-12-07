// SP5 Enhancement 4: Consolidated keyboard shortcuts for live meeting overlay.
// Single-key shortcuts (B, S, K, M, N by default; Settings > Hotkeys) work outside inputs; Escape always works;
// The dev log chord (Ctrl+Shift+L by default) is carried over from its previous individual handler.

import { useEffect } from "react";
import { useMeetingStore } from "../stores/meetingStore";
import { NOTES_UPDATE_EVENT, isTypingTarget, matchesHotkey } from "../lib/hotkeys";
import { CLOSE_PANELS_KEY, canonicalOverlayKey, type OverlayActionId } from "../lib/shortcuts";
import { useConfigStore } from "../stores/configStore";
import { useTranscriptStore } from "../stores/transcriptStore";

const OVERLAY_ACTIONS: readonly OverlayActionId[] = ["bookmark", "stats", "bookmarks", "mute", "notes"];

/**
 * The overlay action a typed character runs under the saved keys, if any. Matched on the character
 * (not the physical key) so a letter key works on every keyboard layout, as it always has.
 */
export function overlayActionForKey(key: string): OverlayActionId | undefined {
  const typed = canonicalOverlayKey(key);
  if (!typed) return undefined;
  const keys = useConfigStore.getState().appShortcuts;
  return OVERLAY_ACTIONS.find((id) => keys[id] === typed);
}

interface ShortcutActions {
  addBookmark: () => void;
  toggleStats: () => void;
  toggleBookmarks: () => void;
  toggleMute: () => void;
  closeAllPanels: () => void;
  toggleDevLog: () => void;
}

export function useMeetingShortcuts(actions: ShortcutActions) {
  const isRecording = useMeetingStore((s) => s.isRecording);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (!isRecording) return;

      // Text boxes (inputs, contenteditable, role=textbox) keep every key.
      const isInput = isTypingTarget(e.target as Element | null);

      // Escape always works (even in inputs) — close all panels
      if (e.key === CLOSE_PANELS_KEY) {
        const transcript = useTranscriptStore.getState();
        if (!isInput && transcript.selectedSegmentIds.length > 0) {
          e.preventDefault();
          transcript.clearSelection();
          return;
        }
        actions.closeAllPanels();
        return;
      }

      // Ctrl+B is the global switch overlay / dashboard shortcut, not a bookmark key.

      // The dev log key (Ctrl+Shift+L unless it was changed in Settings > Hotkeys)
      if (matchesHotkey(e, useConfigStore.getState().appShortcuts.devLog)) {
        e.preventDefault();
        actions.toggleDevLog();
        return;
      }

      // Single-key shortcuts only outside inputs, and only the bare key: Ctrl+K,
      // Shift+M and the like belong to the action keys in Settings > Hotkeys.
      if (isInput || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;

      switch (overlayActionForKey(e.key)) {
        case "bookmark":
          actions.addBookmark();
          break;
        case "stats":
          actions.toggleStats();
          break;
        case "bookmarks":
          actions.toggleBookmarks();
          break;
        case "mute":
          actions.toggleMute();
          break;
        case "notes":
          window.dispatchEvent(new Event(NOTES_UPDATE_EVENT));
          break;
      }
    };

    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [isRecording, actions]);
}
