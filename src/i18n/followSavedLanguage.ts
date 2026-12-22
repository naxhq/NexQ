// A small window that opens without the app's settings store (the voice note pill) reads the saved
// UI language itself, and follows it when it changes in Settings. The launcher's settings store
// does this for the windows it runs in.
import { load } from "@tauri-apps/plugin-store";
import { normalizeUiLanguage } from "../lib/uiLanguage";
import { setLanguage } from "./index";

const KEY = "uiLanguage";

/** Switches this window to the saved language (resolves once it is set) and follows later changes. */
export async function followSavedLanguage(): Promise<void> {
  try {
    const store = await load("config.json", { autoSave: true, defaults: {} });
    await setLanguage(normalizeUiLanguage(await store.get<unknown>(KEY)));
    await store.onKeyChange<unknown>(KEY, (value) => {
      void setLanguage(normalizeUiLanguage(value)).catch((e) => console.warn("[i18n] language switch failed", e));
    });
  } catch (e) {
    // The window still opens, in English.
    console.warn("[i18n] could not read the saved language", e);
  }
}
