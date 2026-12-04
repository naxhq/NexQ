// The settings store's entry point for the UI language. It forwards to the i18n base, which
// switches every mounted screen without a restart, and tells the Rust side (tray menu and
// tooltip text). Kept as its own module so store tests can mock it.
import { setUiLanguage as setTrayLanguage } from "../lib/ipc";
import { getLanguage, setLanguage as switchLanguage } from "./index";

export function setLanguage(language: string): void {
  void switchLanguage(language).catch((e) => console.warn("[i18n] language switch failed", e));
  // Only text in the tray changes; never touches a running meeting. Outside the app (tests) there is no backend.
  void Promise.resolve()
    .then(() => setTrayLanguage(language))
    .catch(() => {});
}

export function currentLanguage(): string {
  return getLanguage();
}
