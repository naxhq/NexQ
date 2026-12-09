import { useEffect, useRef, useState } from "react";
import {
  register,
  unregister,
} from "@tauri-apps/plugin-global-shortcut";
import { emit, listen } from "@tauri-apps/api/event";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { useMeetingStore } from "../stores/meetingStore";
import { useDemoStore } from "../demo/demoStore";
import { useAIActionsStore } from "../stores/aiActionsStore";
import { isQuitPending, voiceCancel, voiceKey } from "../lib/ipc";
import { useVoiceStore } from "../stores/voiceStore";
import { onVoiceStatus } from "../lib/events";
import type { VoiceMode } from "../lib/types";
import { runYourAction } from "../lib/autoAnswer";
import { TOGGLE_SETTINGS_EVENT, isOverlayVisible, isWindowShown, meetingShortcutAction, showLauncherWindow, showMeetingOverlay, switchShortcutTarget } from "../lib/windows";
import { endMeetingFromThisWindow } from "./useUpdater";
import i18n from "../i18n";
import { showToast } from "../stores/toastStore";
import { useConfigStore } from "../stores/configStore";
import { normalizeAccelerator, screenCaptureSupported } from "../lib/shortcutLabel";
import { shortcutLabelOf, shortcutName, type GlobalActionId } from "../lib/shortcuts";
import { useStealthSupported } from "../lib/stealthSupport";
import { canAttachImages } from "../lib/imageAttachments";
import { forwardChordToEditor, keyBelongsToFocusedControl, modeForKeyEvent } from "../lib/hotkeys";
import { captureScreenIntoAsk } from "../lib/screenCapture";
import { askAboutSelection, SELECTION_MODES } from "../lib/transcriptSelection";
import {
  PORTAL_ACTIONS,
  actionForPortalId,
  bindPortalShortcuts,
  onPortalShortcutPressed,
  pluginRegisters,
  portalIdFor,
  triggerIsCtrlLetter,
  triggerOf,
  usePortalShortcuts,
  xdgTrigger,
  type PortalActionId,
} from "../lib/portalShortcuts";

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

/** Keys whose registration failure was already announced in this window (once per action and key is enough). */
const announcedKeys = new Set<string>();

function announceKeyTaken(id: GlobalActionId, key: string): void {
  const mark = `${id}|${key}`;
  if (announcedKeys.has(mark)) return;
  announcedKeys.add(mark);
  showToast(i18n.t("app:shortcuts.keyTaken", { key: shortcutLabelOf("global", key), action: shortcutName(id) }), "warning");
}

/** Do two system-wide keys come to the same accelerator on this platform? */
function sameAccelerator(a: string, b: string): boolean {
  return !!a && !!b && normalizeAccelerator(a) === normalizeAccelerator(b);
}

/** The key presses of a system-wide shortcut (a held key repeats Pressed). */
type PressHandler = (key: string) => void;

function pressStartEnd(): void {
  toggleMeetingFromShortcut().catch(() => {});
}

function pressSettings(): void {
  toggleSettingsFromShortcut().catch(() => {});
}

function pressSwitchView(key: string): void {
  // In a NexQ editor Ctrl+B is bold: while the switch key is that chord, the global key hands it over.
  if (sameAccelerator(key, "CmdOrCtrl+B") && forwardChordToEditor("b")) return;
  (async () => {
    const target = switchShortcutTarget(await isOverlayVisible(), !!useMeetingStore.getState().activeMeeting);
    if (target === "launcher") await showLauncherWindow();
    else await showMeetingOverlay();
  })().catch(() => {});
}

function pressStealth(): void {
  toggleStealthMode().catch(() => {});
}

function pressAssist(): void {
  const visible = useAIActionsStore.getState().configs.actions["Assist"]?.visible !== false;
  if (visible && !askAboutSelection("Assist")) runYourAction("Assist").catch(() => {});
}

function pressCapture(): void {
  captureScreenIntoAsk().catch(() => {});
}

/** The voice keys go to the backend, press and release (hold-to-talk); it decides what they mean. */
function voiceKeyHandlers(mode: VoiceMode): { press: PressHandler; release: PressHandler } {
  return {
    press: () => voiceKey(mode, true).catch(() => {}),
    release: () => voiceKey(mode, false).catch(() => {}),
  };
}
const DICTATE_KEY = voiceKeyHandlers("dictate");
const VOICE_ASK_KEY = voiceKeyHandlers("ask");

function pressCancelVoice(): void {
  voiceCancel().catch(() => {});
}

/**
 * Holds one system-wide key while `active`. A changed key is registered at once and the old one given
 * back (unregister, then register). If the OS refuses the new key (another app has it) the person is told
 * once, with the name of the action, and the key stays free. Survives a restart because the key is saved.
 */
function useSystemKey(id: GlobalActionId | "voiceCancel", key: string, active: boolean, onPress: PressHandler, onRelease?: PressHandler): void {
  useEffect(() => {
    if (!active || !key) return;
    let registered = false;
    let cancelled = false;
    (async () => {
      try {
        // A stale registration (hot reload, a second window) goes first.
        await unregister(key).catch(() => {});
        if (cancelled) return;
        await register(key, (event) => {
          if (event.state === "Pressed") onPress(key);
          else if (event.state === "Released") onRelease?.(key);
        });
        registered = true;
        // The meeting ended or the key changed while registering.
        if (cancelled) unregister(key).catch(() => {});
      } catch (err) {
        console.warn(`Failed to register shortcut ${key} (${id}):`, err);
        if (!cancelled && id !== "voiceCancel") announceKeyTaken(id, key);
      }
    })();
    return () => {
      cancelled = true;
      if (registered) unregister(key).catch(() => {});
    };
  }, [id, key, active, onPress, onRelease]);
}

export function useGlobalShortcut() {
  const stealthShortcut = useConfigStore((s) => s.stealthShortcut);
  const stealthKeySupported = useStealthSupported();
  const assistShortcut = useConfigStore((s) => s.assistShortcut);
  const captureShortcut = useConfigStore((s) => s.captureShortcut);
  const startEndKey = useConfigStore((s) => s.appShortcuts.startEnd);
  const switchViewKey = useConfigStore((s) => s.appShortcuts.switchView);
  const settingsKey = useConfigStore((s) => s.appShortcuts.settings);
  const dictateKey = useConfigStore((s) => s.appShortcuts.dictate);
  const voiceAskKey = useConfigStore((s) => s.appShortcuts.voiceAsk);
  const dictationOn = useVoiceStore((s) => s.settings.dictation);
  const voiceAskOn = useVoiceStore((s) => s.settings.ask);
  // A plain string, so the effects below re-run only when the set really changes.
  const off = useConfigStore((s) => s.globalShortcutsOff.join("|")).split("|");
  // Wayland: the desktop portal holds Start/end and Switch view (see portalShortcuts.ts); the plugin takes
  // them only where the portal is off, so a key is never grabbed twice.
  const portal = usePortalShortcuts();
  const portalRef = useRef(portal);
  portalRef.current = portal;
  const configLoaded = useConfigStore((s) => s._loaded);
  const canReadImages = useConfigStore((s) => canAttachImages(s));
  const meetingActive = useMeetingStore((s) => !!s.activeMeeting);
  const windowLabel = getCurrentWebviewWindow().label;
  const isLauncher = windowLabel === "launcher";
  const isOverlay = windowLabel === "overlay";

  // Start/end, switch view and Settings (the keys NexQ always had) win a clash with the other keys, then
  // Hide from screen share, then Assist. Settings > Hotkeys refuses a clash; this guards a saved or hand-edited one.
  const yieldsToBuiltin = (key: string) => [startEndKey, switchViewKey, settingsKey].some((k) => sameAccelerator(k, key));
  const stealthFree = !yieldsToBuiltin(stealthShortcut);
  const assistFree = !yieldsToBuiltin(assistShortcut) && !sameAccelerator(assistShortcut, stealthShortcut);
  const captureFree =
    !yieldsToBuiltin(captureShortcut) && !sameAccelerator(captureShortcut, stealthShortcut) && !sameAccelerator(captureShortcut, assistShortcut);
  const takenBefore = (key: string, earlier: string[]) => yieldsToBuiltin(key) || earlier.some((k) => sameAccelerator(k, key));
  const dictateFree = !takenBefore(dictateKey, [stealthShortcut, assistShortcut, captureShortcut]);
  const voiceAskFree = !takenBefore(voiceAskKey, [stealthShortcut, assistShortcut, captureShortcut, dictateKey]);
  const clashes = [
    stealthFree ? "" : "stealth",
    assistFree ? "" : "assistAnyApp",
    captureFree ? "" : "capture",
    dictateFree ? "" : "dictate",
    voiceAskFree ? "" : "voiceAsk",
  ].filter(Boolean).join(",");
  useEffect(() => {
    if (clashes) console.warn(`[useGlobalShortcut] a shortcut collides with another one and is not registered: ${clashes}`);
  }, [clashes]);

  // Start / end meeting and Settings: held by the launcher only (two windows registering the same key leave it
  // to whichever registered last); the launcher hands the Settings press to the overlay while that is showing.
  useSystemKey("startEnd", startEndKey, isLauncher && !off.includes("startEnd") && pluginRegisters("startEnd", portal), pressStartEnd);
  useSystemKey("settings", settingsKey, isLauncher && !off.includes("settings"), pressSettings);
  // Switch overlay / dashboard: every window holds it, the last to register answers.
  useSystemKey("switchView", switchViewKey, !off.includes("switchView") && pluginRegisters("switchView", portal), pressSwitchView);

  // Wayland: the launcher asks the desktop for the keys the person hasn't turned off, once the saved settings
  // are in (the desktop never hears of a key that is off). Only the actions are re-bound when they change: the
  // desktop keeps the key the person chose, and Settings > Hotkeys sends them to the system settings to change it.
  const portalOn = portal.state !== "off";
  const portalKeyOf: Record<PortalActionId, string> = { startEnd: startEndKey, switchView: switchViewKey, dictate: dictateKey, voiceAsk: voiceAskKey };
  const portalFeatureOn: Record<PortalActionId, boolean> = { startEnd: true, switchView: true, dictate: dictationOn, voiceAsk: voiceAskOn };
  const portalWanted = (Object.keys(PORTAL_ACTIONS) as PortalActionId[])
    .filter((id) => !off.includes(id) && !!portalKeyOf[id] && portalFeatureOn[id])
    .join("|");
  useEffect(() => {
    if (!isLauncher || !portalOn || !configLoaded) return;
    const keys = useConfigStore.getState().appShortcuts;
    const wanted = (portalWanted ? (portalWanted.split("|") as PortalActionId[]) : []).map((id) => ({
      id: portalIdFor(id)!,
      description: shortcutName(id),
      preferred_trigger: xdgTrigger(keys[id]),
    }));
    bindPortalShortcuts(wanted).catch(() => {});
  }, [isLauncher, portalOn, configLoaded, portalWanted]);

  // A press of a key the desktop holds, sent by the backend to the window that answers.
  useEffect(() => {
    let cancelled = false;
    let stop: (() => void) | undefined;
    onPortalShortcutPressed((id) => {
      const action = actionForPortalId(id);
      if (action === "startEnd") pressStartEnd();
      // In a NexQ editor Ctrl+B is bold: when the desktop's key for this is Ctrl+B, the press goes to the editor.
      else if (action === "switchView") pressSwitchView(triggerIsCtrlLetter(triggerOf("switchView", portalRef.current), "b") ? "CmdOrCtrl+B" : "");
    })
      .then((fn) => { if (cancelled) fn(); else stop = fn; })
      .catch(() => {});
    return () => {
      cancelled = true;
      stop?.();
    };
  }, []);

  // Hide from screen share. Held by the launcher only, as Ctrl+M is: two windows registering one key made
  // one of them fail ("HotKey already registered") on every start, and the launcher lives as long as the app,
  // hidden or not. Not held where hiding doesn't work (the key would only be taken from other apps), and
  // never over a built-in key (e.g. a binding saved before it was bound): registering it would unregister
  // that action's handler. It follows the key chosen in Settings > Hotkeys.
  useSystemKey("stealth", stealthShortcut, isLauncher && stealthKeySupported && !off.includes("stealth") && stealthFree, pressStealth);

  // Voice: dictation and voice questions from any app. Held by the launcher (it lives as long as the app) while
  // the feature is on in Settings > Voice; on Wayland the desktop portal holds them and the backend gets the presses.
  useSystemKey("dictate", dictateKey, isLauncher && dictationOn && !off.includes("dictate") && dictateFree && pluginRegisters("dictate", portal), DICTATE_KEY.press, DICTATE_KEY.release);
  useSystemKey("voiceAsk", voiceAskKey, isLauncher && voiceAskOn && !off.includes("voiceAsk") && voiceAskFree && pluginRegisters("voiceAsk", portal), VOICE_ASK_KEY.press, VOICE_ASK_KEY.release);

  // Escape drops a take while it is recorded or transcribed, in whatever app has the focus. Taken from the other
  // apps only for that time. Not where the portal holds the keys (the desktop doesn't lend Escape): the pill's
  // cancel button and the question window's Escape do it there.
  const [voiceBusy, setVoiceBusy] = useState(false);
  useEffect(() => {
    if (!isLauncher) return;
    let cancelled = false;
    let stop: (() => void) | undefined;
    onVoiceStatus((status) => setVoiceBusy(status.phase === "listening" || status.phase === "transcribing"))
      .then((fn) => { if (cancelled) fn(); else stop = fn; })
      .catch(() => {});
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [isLauncher]);
  useSystemKey("voiceCancel", "Escape", isLauncher && voiceBusy && portal.state === "off", pressCancelVoice);

  // Assist from any app (Space only works while the overlay has focus). Held only during a meeting, by the
  // overlay window, so the key combination stays free for other apps the rest of the time.
  useSystemKey("assistAnyApp", assistShortcut, isOverlay && meetingActive && !off.includes("assistAnyApp") && assistFree, pressAssist);

  // Capture the screen under the mouse into the Ask box. Held only during a meeting, by the overlay window,
  // and only while the chosen AI can read images. Hide from screen share and Assist win a clash.
  useSystemKey(
    "capture",
    captureShortcut,
    screenCaptureSupported() && isOverlay && meetingActive && canReadImages && !off.includes("capture") && captureFree,
    pressCapture,
  );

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
