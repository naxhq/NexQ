// The language of NexQ's own screens (General > Language). English is the default even on a Windows
// that is not English; the other languages are previews the person opts into.
import { LANGUAGES } from "../i18n/languages";

/** Every language NexQ can show: one per folder in src/i18n/locales (read from the language.json files). */
export const UI_LANGUAGES: readonly string[] = LANGUAGES.map((l) => l.code);
export type UiLanguage = string;

export const DEFAULT_UI_LANGUAGE: UiLanguage = "en";

/** A saved value that is not a known language is read as English. */
export function normalizeUiLanguage(value: unknown): UiLanguage {
  return typeof value === "string" && (value === "auto" || UI_LANGUAGES.includes(value)) ? value : DEFAULT_UI_LANGUAGE;
}

export function resolveUiLanguage(language: UiLanguage, sttLanguage: string): string {
  if (language !== "auto") return language;
  const stt = sttLanguage.trim().toLowerCase().split(/[-_]/)[0];
  return stt === "ru" ? "ru" : DEFAULT_UI_LANGUAGE;
}
