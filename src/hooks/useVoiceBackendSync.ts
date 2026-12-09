import { useEffect } from "react";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { useConfigStore } from "../stores/configStore";
import { pushVoiceSettings, useVoiceStore } from "../stores/voiceStore";
import { useMeetingStore } from "../stores/meetingStore";
import { showLauncherWindow } from "../lib/windows";
import { onOpenSettingsTabRequested } from "../voice/openSettings";

/**
 * Every window reads Settings > Voice (the Hotkeys page and the global keys need them). The launcher, which
 * lives as long as the app, hands them to the backend at start and on every change, its own or another
 * window's, and again when the meetings' language or microphone changes ("" follows them).
 */
export function useVoiceBackendSync(): void {
  const loaded = useVoiceStore((s) => s.loaded);
  const settings = useVoiceStore((s) => s.settings);
  const configLoaded = useConfigStore((s) => s._loaded);
  const language = useConfigStore((s) => s.sttLanguage);
  const microphone = useConfigStore((s) => s.micDeviceId);
  const isLauncher = getCurrentWebviewWindow().label === "launcher";

  useEffect(() => {
    void useVoiceStore.getState().load();
  }, []);

  useEffect(() => {
    if (!isLauncher || !loaded || !configLoaded) return;
    pushVoiceSettings().catch((e) => console.warn("[voice] Couldn't hand the voice settings to the backend:", e));
  }, [isLauncher, loaded, configLoaded, settings, language, microphone]);

  // The pill and the question window send the person here ("Set up pasting", "Choose a model").
  useEffect(() => {
    if (!isLauncher) return;
    let gone = false;
    let stop: (() => void) | undefined;
    onOpenSettingsTabRequested((tab) => {
      useMeetingStore.getState().openSettings(tab);
      showLauncherWindow().catch(() => {});
    })
      .then((fn) => (gone ? fn() : (stop = fn)))
      .catch(() => {});
    return () => {
      gone = true;
      stop?.();
    };
  }, [isLauncher]);
}
