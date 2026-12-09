import { emitTo, listen, type UnlistenFn } from "@tauri-apps/api/event";

/** Sent to the launcher by the small voice windows: show the dashboard on a Settings tab. */
export const OPEN_SETTINGS_TAB_EVENT = "nexq:open_settings_tab";

/** Opens Settings > `tab` in the dashboard (from the pill or the question window). */
export function openSettingsInLauncher(tab = "voice"): Promise<void> {
  return emitTo("launcher", OPEN_SETTINGS_TAB_EVENT, tab);
}

export function onOpenSettingsTabRequested(handler: (tab: string) => void): Promise<UnlistenFn> {
  return listen<string>(OPEN_SETTINGS_TAB_EVENT, (e) => {
    if (typeof e.payload === "string" && e.payload) handler(e.payload);
  });
}
