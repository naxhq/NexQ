import { useEffect, useRef } from "react";
import { register, unregister } from "../lib/globalShortcut";
import { emit, listen } from "@tauri-apps/api/event";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { useMeetingStore } from "../stores/meetingStore";
import { useDemoStore } from "../demo/demoStore";
import { useAIActionsStore } from "../stores/aiActionsStore";
import { isQuitPending } from "../lib/ipc";
import { runYourAction } from "../lib/autoAnswer";
import { meetingIsStarting } from "../lib/meetingRuns";
import { TOGGLE_SETTINGS_EVENT, isOverlayVisible, isWindowShown, meetingShortcutAction, showLauncherWindow, showMeetingOverlay, switchShortcutTarget } from "../lib/windows";
import { endMeetingFromThisWindow } from "./useUpdater";
import i18n from "../i18n";
import { showToast } from "../stores/toastStore";
import { useConfigStore } from "../stores/configStore";
import { useRegisteredShortcuts } from "../stores/registeredShortcuts";
import { normalizeAccelerator } from "../lib/shortcutLabel";
import { globalShortcutOn, shortcutLabelOf, shortcutName, type GlobalActionId } from "../lib/shortcuts";
import { pressVoiceNote, voiceNoteKeyGate } from "../lib/voiceNote";
import { useStealthSupported } from "../lib/stealthSupport";
import { canAttachImages, providerReadsImages } from "../lib/imageAttachments";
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
      // A start is already under way (the tray's, for one): a second would make a second meeting.
      if (meetingIsStarting()) break;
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

/** The key presses of a system-wide shortcut (a held key repeats Pressed, the release is ignored). */
type PressHandler = (key: string) => void;

/** Voice note: a held key's repeated press must not stop the note it just started. */
const voiceNoteGate = voiceNoteKeyGate();
function pressVoiceNoteKey(): void {
  if (voiceNoteGate.press()) pressVoiceNote();
}
function releaseVoiceNoteKey(): void {
  voiceNoteGate.release();
}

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

/**
 * Holds one system-wide key while `active`. A changed key is registered at once and the old one given
 * back (unregister, then register). If the OS refuses the new key (another app has it) the person is told
 * once, with the name of the action, and the key stays free. Survives a restart because the key is saved.
 * Nothing is held until the saved settings are in: the defaults would take a key the person turned off or
 * changed, and say it is in use when another app has it.
 */
function useSystemKey(id: GlobalActionId, key: string, active: boolean, onPress: PressHandler, onRelease?: PressHandler): void {
  const configLoaded = useConfigStore((s) => s._loaded);
  useEffect(() => {
    if (!configLoaded || !active || !key) return;
    let registered = false;
    let cancelled = false;
    (async () => {
      try {
        // A stale registration (hot reload, a second window) goes first.
        await unregister(key).catch(() => {});
        if (cancelled) return;
        await register(key, (event) => {
          if (event.state === "Pressed") onPress(key);
          else onRelease?.(key);
        });
        // The meeting ended or the key changed while registering.
        if (cancelled) {
          unregister(key).catch(() => {});
          return;
        }
        registered = true;
        useRegisteredShortcuts.setState({ [id]: key });
      } catch (err) {
        console.warn(`Failed to register shortcut ${key} (${id}):`, err);
        if (!cancelled) announceKeyTaken(id, key);
      }
    })();
    return () => {
      cancelled = true;
      if (registered) {
        useRegisteredShortcuts.setState({ [id]: undefined });
        unregister(key).catch(() => {});
      }
    };
  }, [configLoaded, id, key, active, onPress, onRelease]);
}

export function useGlobalShortcut() {
  const stealthShortcut = useConfigStore((s) => s.stealthShortcut);
  const stealthKeySupported = useStealthSupported();
  const assistShortcut = useConfigStore((s) => s.assistShortcut);
  const captureShortcut = useConfigStore((s) => s.captureShortcut);
  const startEndKey = useConfigStore((s) => s.appShortcuts.startEnd);
  const switchViewKey = useConfigStore((s) => s.appShortcuts.switchView);
  const settingsKey = useConfigStore((s) => s.appShortcuts.settings);
  const voiceNoteKey = useConfigStore((s) => s.appShortcuts.voiceNote);
  // A plain string, so the effects below re-run only when the set really changes.
  const off = useConfigStore((s) => s.globalShortcutsOff.join("|")).split("|");
  const turnedOn = useConfigStore((s) => s.globalShortcutsOn.join("|")).split("|");
  const isOn = (id: GlobalActionId) => globalShortcutOn(id, off, turnedOn);
  // Wayland: the desktop portal holds Start/end, Switch view, Voice note and Capture (see portalShortcuts.ts);
  // the plugin takes them only where the portal is off, so a key is never grabbed twice.
  const portal = usePortalShortcuts();
  const portalRef = useRef(portal);
  portalRef.current = portal;
  const configLoaded = useConfigStore((s) => s._loaded);
  const canReadImages = useConfigStore((s) => canAttachImages(s));
  const providerTakesImages = useConfigStore((s) => providerReadsImages(s.llmProvider));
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
  // Only keys that are really held here count: Hide from screen share doesn't exist on every platform.
  const voiceNoteFree =
    !yieldsToBuiltin(voiceNoteKey) &&
    ![stealthKeySupported ? stealthShortcut : "", assistShortcut, captureShortcut].some((k) => sameAccelerator(k, voiceNoteKey));
  const clashes = [
    stealthFree ? "" : "stealth",
    assistFree ? "" : "assistAnyApp",
    captureFree ? "" : "capture",
    voiceNoteFree || !isOn("voiceNote") ? "" : "voiceNote",
  ]
    .filter(Boolean)
    .join(",");
  useEffect(() => {
    if (clashes) console.warn(`[useGlobalShortcut] a shortcut collides with another one and is not registered: ${clashes}`);
  }, [clashes]);

  // Start / end meeting and Settings: held by the launcher only (two windows registering the same key leave it
  // to whichever registered last); the launcher hands the Settings press to the overlay while that is showing.
  useSystemKey("startEnd", startEndKey, isLauncher && !off.includes("startEnd") && pluginRegisters("startEnd", portal), pressStartEnd);
  useSystemKey("settings", settingsKey, isLauncher && !off.includes("settings"), pressSettings);
  // Switch overlay / dashboard: every window holds it, the last to register answers.
  useSystemKey("switchView", switchViewKey, !off.includes("switchView") && pluginRegisters("switchView", portal), pressSwitchView);
  // Voice note: off until turned on. Held by the launcher, which knows the workspace the person is in.
  useSystemKey(
    "voiceNote",
    voiceNoteKey,
    isLauncher && isOn("voiceNote") && voiceNoteFree && pluginRegisters("voiceNote", portal),
    pressVoiceNoteKey,
    releaseVoiceNoteKey,
  );

  // Wayland: the launcher asks the desktop for the keys the person hasn't turned off, once the saved settings
  // are in (the desktop never hears of a key that is off). Only the actions are re-bound when they change: the
  // desktop keeps the key the person chose, and Settings > Hotkeys sends them to the system settings to change it.
  // Capture is asked for whenever the chosen provider takes images, not only during a meeting as the plugin does:
  // GNOME forgets a shortcut that is missing from a bind, so asking per meeting would open its dialog every time.
  const portalOn = portal.state !== "off";
  const portalKeys: Record<PortalActionId, string> = {
    startEnd: startEndKey,
    switchView: switchViewKey,
    voiceNote: voiceNoteKey,
    capture: captureFree && providerTakesImages ? captureShortcut : "",
  };
  const portalWanted = (Object.keys(PORTAL_ACTIONS) as PortalActionId[])
    .filter((id) => isOn(id) && !!portalKeys[id])
    .join("|");
  useEffect(() => {
    if (!isLauncher || !portalOn || !configLoaded) return;
    const { appShortcuts, captureShortcut: captureKey } = useConfigStore.getState();
    const keyOf = (id: PortalActionId) => (id === "capture" ? captureKey : appShortcuts[id]);
    const wanted = (portalWanted ? (portalWanted.split("|") as PortalActionId[]) : []).map((id) => ({
      id: portalIdFor(id)!,
      description: shortcutName(id),
      preferred_trigger: xdgTrigger(keyOf(id)),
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
      // Sent to the overlay, which holds the meeting's Ask box (a no-op outside a meeting).
      else if (action === "capture") pressCapture();
      // In a NexQ editor Ctrl+B is bold: when the desktop's key for this is Ctrl+B, the press goes to the editor.
      else if (action === "switchView") pressSwitchView(triggerIsCtrlLetter(triggerOf("switchView", portalRef.current), "b") ? "CmdOrCtrl+B" : "");
      else if (action === "voiceNote") pressVoiceNote();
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

  // Assist from any app (Space only works while the overlay has focus). Held only during a meeting, by the
  // overlay window, so the key combination stays free for other apps the rest of the time.
  useSystemKey("assistAnyApp", assistShortcut, isOverlay && meetingActive && !off.includes("assistAnyApp") && assistFree, pressAssist);

  // Pick an area of the screen into the Ask box. Held only during a meeting, by the overlay window,
  // and only while the chosen AI can read images. Hide from screen share and Assist win a clash. On Wayland
  // the desktop portal holds it instead (bound by the launcher, pressed into the overlay).
  useSystemKey(
    "capture",
    captureShortcut,
    isOverlay && meetingActive && canReadImages && !off.includes("capture") && captureFree && pluginRegisters("capture", portal),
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
