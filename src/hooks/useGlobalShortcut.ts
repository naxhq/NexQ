import { useEffect } from "react";
import {
  register,
  unregister,
} from "@tauri-apps/plugin-global-shortcut";
import { emit, listen } from "@tauri-apps/api/event";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { useMeetingStore } from "../stores/meetingStore";
import { useDemoStore } from "../demo/demoStore";
import { useAIActionsStore } from "../stores/aiActionsStore";
import { isQuitPending } from "../lib/ipc";
import { runYourAction } from "../lib/autoAnswer";
import { TOGGLE_SETTINGS_EVENT, isOverlayVisible, isWindowShown, meetingShortcutAction, showLauncherWindow, showMeetingOverlay, switchShortcutTarget } from "../lib/windows";
import { endMeetingFromThisWindow } from "./useUpdater";
import i18n from "../i18n";
import { showToast } from "../stores/toastStore";
import { useConfigStore } from "../stores/configStore";
import { formatShortcut, normalizeAccelerator, OVERLAY_MOUSE_SHORTCUT, reservedShortcutAction, screenCaptureSupported } from "../lib/shortcutLabel";
import { canAttachImages } from "../lib/imageAttachments";
import { forwardChordToEditor, keyBelongsToFocusedControl, modeForKeyEvent } from "../lib/hotkeys";
import { captureScreenIntoAsk } from "../lib/screenCapture";
import { askAboutSelection, SELECTION_MODES } from "../lib/transcriptSelection";

/**
 * Ctrl+M: end the running meeting (in every window that holds it) or start one.
 * A demo's fake meeting is not a running meeting: the press starts a real one
 * (startMeetingFlow leaves the demo first).
 */
async function toggleMeetingFromShortcut(): Promise<void> {
  const store = useMeetingStore.getState();
  const hasMeeting = !!store.activeMeeting && !useDemoStore.getState().isDemoActive;
  const quitPending = hasMeeting ? false : await isQuitPending().catch(() => false);
  switch (meetingShortcutAction(hasMeeting, quitPending)) {
    case "end":
      if (!(await endMeetingFromThisWindow())) {
        showToast(i18n.t("app:shortcuts.saveFailed"), "error");
      }
      break;
    case "start":
      await store.startMeetingFlow();
      break;
    case "ignore":
      break;
  }
}

/**
 * Opens Settings in this window, or closes them: the dashboard's Settings page,
 * or the meeting overlay's Settings panel (the demo draws the overlay in the
 * launcher, so both can happen there).
 */
export function toggleSettingsHere(): void {
  const store = useMeetingStore.getState();
  if (store.currentView === "settings") store.setCurrentView(store.previousView || "launcher");
  else if (store.settingsOpen) store.setSettingsOpen(false);
  else store.openSettings();
}

/**
 * Ctrl+, wherever the user is. The launcher holds the global key (two windows
 * registering the same key leave it to whichever registered last); it opens
 * the dashboard's Settings, or hands the press to the overlay window while
 * the meeting overlay is the window on screen.
 */
async function toggleSettingsFromShortcut(): Promise<void> {
  if (await isOverlayVisible()) {
    await emit(TOGGLE_SETTINGS_EVENT);
    return;
  }
  toggleSettingsHere();
  // NexQ may be hidden (it has no taskbar button under stealth mode).
  const settingsShowing = useMeetingStore.getState().currentView === "settings";
  if (settingsShowing && !(await isWindowShown("launcher"))) await showLauncherWindow();
}

/** Stealth shortcut: hide NexQ from screen sharing, or show it again. */
export async function toggleStealthMode(): Promise<void> {
  const config = useConfigStore.getState();
  const enabled = !config.stealthMode;
  try {
    await config.setStealthMode(enabled);
    showToast(i18n.t(enabled ? "app:shortcuts.stealthOn" : "app:shortcuts.stealthOff"), "info");
  } catch (e) {
    showToast(i18n.t("app:shortcuts.stealthFailed", { error: e instanceof Error ? e.message : String(e) }), "error");
  }
}

/** Keys whose registration failure was already announced (once is enough). */
const announcedCaptureKeys = new Set<string>();

// Keep registration, mouse updates and cleanup ordered through rapid meeting
// changes and React effect remounts.
let shortcutQueue = Promise.resolve();

function announceCaptureShortcutFailure(key: string): void {
  if (announcedCaptureKeys.has(key)) return;
  announcedCaptureKeys.add(key);
  showToast(i18n.t("app:shortcuts.captureKeyTaken", { key: formatShortcut(key) }), "warning");
}

export function useGlobalShortcut() {
  const configLoaded = useConfigStore((s) => s._loaded);
  const stealthShortcut = useConfigStore((s) => s.stealthShortcut);
  // A plain string, so the effect below re-runs only when the set really changes.
  const globalShortcutsOff = useConfigStore((s) => s.globalShortcutsOff.join("|"));
  const assistShortcut = useConfigStore((s) => s.assistShortcut);
  const captureShortcut = useConfigStore((s) => s.captureShortcut);
  const overlayMouseShortcut = useConfigStore((s) => s.overlayMouseShortcut);
  const canReadImages = useConfigStore((s) => canAttachImages(s));
  const meetingActive = useMeetingStore((s) => !!s.activeMeeting);
  const overlayMouseEnabled = !globalShortcutsOff.split("|").includes(OVERLAY_MOUSE_SHORTCUT);

  useEffect(() => {
    if (!configLoaded || !meetingActive || !overlayMouseEnabled) return;
    const overlay = getCurrentWebviewWindow();
    if (overlay.label !== "overlay") return;
    const key = overlayMouseShortcut;
    let active = true;
    let registered = false;
    let ignored = false;
    shortcutQueue = shortcutQueue.then(async () => {
      if (!active) return;
      await register(key, (event) => {
        if (event.state !== "Pressed") return;
        shortcutQueue = shortcutQueue.then(async () => {
          if (!active && !ignored) return;
          await overlay.setIgnoreCursorEvents(!ignored);
          ignored = !ignored;
          showToast(i18n.t(ignored ? "app:shortcuts.overlayMouseOn" : "app:shortcuts.overlayMouseOff"), "info");
          if (!active && registered) {
            await unregister(key);
            registered = false;
          }
        }).catch(console.warn);
      });
      registered = true;
    }).catch(console.warn);
    return () => {
      active = false;
      shortcutQueue = shortcutQueue.then(async () => {
        // Keep the key available to restore interaction if resetting the window fails.
        if (ignored) {
          await overlay.setIgnoreCursorEvents(false);
          ignored = false;
        }
        if (registered) await unregister(key);
      }).catch(console.warn);
    };
  }, [configLoaded, meetingActive, overlayMouseEnabled, overlayMouseShortcut]);

  // Assist from any app (Space only works while the overlay has focus). Held
  // only during a meeting, by the overlay window, so the key combination
  // stays free for other apps the rest of the time.
  useEffect(() => {
    const key = assistShortcut;
    if (!configLoaded || !meetingActive || !key || getCurrentWebviewWindow().label !== "overlay") return;
    if (reservedShortcutAction(key) || [stealthShortcut, overlayMouseShortcut].some((other) => normalizeAccelerator(key) === normalizeAccelerator(other))) {
      console.warn(`[useGlobalShortcut] Assist shortcut ${key} collides with another shortcut; not registered`);
      return;
    }
    let registered = false;
    let cancelled = false;
    (async () => {
      try {
        await unregister(key).catch(() => {});
        if (cancelled) return;
        await register(key, (event) => {
          if (event.state !== "Pressed") return;
          const visible = useAIActionsStore.getState().configs.actions["Assist"]?.visible !== false;
          if (visible && !askAboutSelection("Assist")) runYourAction("Assist").catch(() => {});
        });
        registered = true;
        // The meeting ended (or the key changed) while registering.
        if (cancelled) unregister(key).catch(() => {});
      } catch (err) {
        console.warn(`Failed to register Assist shortcut ${key}:`, err);
      }
    })();
    return () => {
      cancelled = true;
      if (registered) unregister(key).catch(() => {});
    };
  }, [configLoaded, assistShortcut, stealthShortcut, meetingActive, overlayMouseShortcut]);

  // Capture the screen under the mouse into the Ask box. Held only during a
  // meeting, by the overlay window, and only while the chosen AI can read
  // images, so the key combination stays free for other apps otherwise.
  // Assist and Hide from screen share win a collision.
  useEffect(() => {
    const key = captureShortcut;
    if (!configLoaded || !screenCaptureSupported() || !meetingActive || !canReadImages || !key) return;
    if (getCurrentWebviewWindow().label !== "overlay") return;
    const wanted = normalizeAccelerator(key);
    if (
      reservedShortcutAction(key) ||
      wanted === normalizeAccelerator(overlayMouseShortcut) ||
      wanted === normalizeAccelerator(stealthShortcut) ||
      wanted === normalizeAccelerator(assistShortcut)
    ) {
      console.warn(`[useGlobalShortcut] Capture shortcut ${key} collides with another shortcut; not registered`);
      return;
    }
    let registered = false;
    let cancelled = false;
    (async () => {
      try {
        await unregister(key).catch(() => {});
        if (cancelled) return;
        await register(key, (event) => {
          if (event.state === "Pressed") captureScreenIntoAsk().catch(() => {});
        });
        registered = true;
        // The meeting ended (or the key or provider changed) while registering.
        if (cancelled) unregister(key).catch(() => {});
      } catch (err) {
        console.warn(`Failed to register capture shortcut ${key}:`, err);
        if (!cancelled) announceCaptureShortcutFailure(key);
      }
    })();
    return () => {
      cancelled = true;
      if (registered) unregister(key).catch(() => {});
    };
  }, [configLoaded, captureShortcut, assistShortcut, stealthShortcut, meetingActive, canReadImages, overlayMouseShortcut]);

  // Stealth mode shortcut (user-configurable, re-registered when it changes)
  useEffect(() => {
    if (!configLoaded || getCurrentWebviewWindow().label !== "launcher") return;
    const key = stealthShortcut;
    // Never take over a built-in shortcut (e.g. a binding saved before it was
    // reserved): registering it would unregister that action's handler.
    if (!key || reservedShortcutAction(key) || normalizeAccelerator(key) === normalizeAccelerator(overlayMouseShortcut)) {
      if (key) console.warn(`[useGlobalShortcut] Stealth shortcut ${key} collides with a built-in shortcut; not registered`);
      return;
    }
    let active = true;
    let registered = false;
    (async () => {
      try {
        await unregister(key).catch(() => {});
        if (!active) return;
        await register(key, (event) => {
          if (active && event.state === "Pressed") toggleStealthMode().catch(() => {});
        });
        registered = true;
        if (!active) unregister(key).catch(() => {});
      } catch (err) {
        console.warn(`Failed to register stealth shortcut ${key}:`, err);
      }
    })();
    return () => {
      active = false;
      if (registered) unregister(key).catch(() => {});
    };
  }, [configLoaded, stealthShortcut, overlayMouseShortcut]);

  // Global shortcuts (work even when window is not focused)
  useEffect(() => {
    if (!configLoaded) return;
    let active = true;
    const shortcuts: string[] = [];

    async function registerShortcuts() {
      const isLauncher = getCurrentWebviewWindow().label === "launcher";
      // Register each shortcut independently — one failure shouldn't block the rest.
      // Unregister first to handle hot-reload / React strict mode re-mounts.
      const defs: Array<{ key: string; handler: (event: { state: string }) => void }> = [
        {
          key: "CmdOrCtrl+M",
          handler: (event) => {
            if (event.state === "Pressed") {
              toggleMeetingFromShortcut().catch(() => {});
            }
          },
        },
        {
          key: "CmdOrCtrl+B",
          handler: (event) => {
            if (event.state === "Pressed") {
              // In a NexQ editor Ctrl+B is bold: the global key hands it over.
              if (forwardChordToEditor("b")) return;
              (async () => {
                const target = switchShortcutTarget(await isOverlayVisible(), !!useMeetingStore.getState().activeMeeting);
                if (target === "launcher") await showLauncherWindow();
                else await showMeetingOverlay();
              })().catch(() => {});
            }
          },
        },
        {
          key: "CmdOrCtrl+,",
          handler: (event) => {
            if (event.state === "Pressed") {
              toggleSettingsFromShortcut().catch(() => {});
            }
          },
        },
      ];

      const off = globalShortcutsOff ? globalShortcutsOff.split("|") : [];
      for (const { key, handler } of defs) {
        if (!active) break;
        // Turned off in Settings > Hotkeys: the key stays with the other apps.
        if (off.includes(key)) continue;
        // The launcher holds these two keys; the overlay gets Settings by event.
        if ((key === "CmdOrCtrl+M" || key === "CmdOrCtrl+,") && !isLauncher) continue;
        try {
          await unregister(key).catch(() => {}); // Clean up stale registration
          if (!active) break;
          await register(key, (event) => { if (active) handler(event); });
          shortcuts.push(key);
        } catch (err) {
          console.warn(`Failed to register shortcut ${key}:`, err);
        }
      }
    }

    shortcutQueue = shortcutQueue.then(registerShortcuts).catch(console.warn);

    return () => {
      active = false;
      shortcutQueue = shortcutQueue.then(async () => {
        await Promise.all(shortcuts.map((key) => unregister(key).catch(() => {})));
      }).catch(console.warn);
    };
  }, [configLoaded, globalShortcutsOff]);

  // Overlay window: the launcher passes on Ctrl+, while the overlay is showing.
  useEffect(() => {
    if (getCurrentWebviewWindow().label !== "overlay") return;
    let cancelled = false;
    let stop: (() => void) | undefined;
    listen(TOGGLE_SETTINGS_EVENT, toggleSettingsHere)
      .then((fn) => { if (cancelled) fn(); else stop = fn; })
      .catch(() => {});
    return () => {
      cancelled = true;
      stop?.();
    };
  }, []);

  // Window-level shortcuts (work when window is active/focused)
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const store = useMeetingStore.getState();
      if (!store.activeMeeting) return;

      // Text boxes (inputs, contenteditable, role=textbox) keep every key; Space also
      // stays with a focused button or menu item.
      if (keyBelongsToFocusedControl(e)) return;

      // Check action visibility from the AI actions store
      const actions = useAIActionsStore.getState().configs.actions;
      const isVisible = (mode: string) => actions[mode]?.visible !== false;

      // The keys come from Settings > Hotkeys (read now, so a change applies at once).
      const mode = modeForKeyEvent(e, useConfigStore.getState().hotkeys);
      if (!mode || !isVisible(mode)) return;
      e.preventDefault();
      // Holding the key must not start the action again and again.
      if (e.repeat) return;
      if (mode === "AskQuestion") {
        // Open/focus the Ask input instead of triggering generation directly
        window.dispatchEvent(new Event("nexq:toggle-ask-input"));
      } else {
        // Transcript lines picked in the overlay are the subject of Assist, Say and F/U
        // (like a clicked question card): they go by id, and the request takes them over.
        if ((SELECTION_MODES as readonly string[]).includes(mode) && askAboutSelection(mode)) return;
        runYourAction(mode).catch(() => {});
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);
}
