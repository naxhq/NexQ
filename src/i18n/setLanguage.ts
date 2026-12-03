// The settings store's entry point for the UI language. It forwards to the i18n base, which
// switches every mounted screen without a restart. Kept as its own module so store tests can mock it.
import { getLanguage, setLanguage as switchLanguage } from "./index";

export function setLanguage(language: string): void {
  void switchLanguage(language).catch((e) => console.warn("[i18n] language switch failed", e));
}

export function currentLanguage(): string {
  return getLanguage();
}
