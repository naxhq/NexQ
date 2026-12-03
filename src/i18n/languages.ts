import { PSEUDO_LOCALE } from "./pseudo";

export interface LanguageInfo {
  code: string;
  /** The language's own name, never translated (so people can find theirs). */
  name: string;
  /** Machine translated and not yet reviewed by speakers: shown as "Preview" in the picker. */
  preview: boolean;
}

export const SOURCE_LANGUAGE = "en";

/** What General > Language lists. English is the default, even on a non-English Windows. */
export const LANGUAGES: readonly LanguageInfo[] = [
  { code: "en", name: "English", preview: false },
  { code: "de", name: "Deutsch", preview: true },
  { code: "es", name: "Español", preview: true },
  { code: "fr", name: "Français", preview: true },
  { code: "pt-BR", name: "Português (Brasil)", preview: true },
  { code: "zh-CN", name: "简体中文", preview: true },
  { code: "ja", name: "日本語", preview: true },
];

/** The language codes that have a catalog (or are English). The pseudo-locale is for testing only. */
export function isKnownLanguage(code: string): boolean {
  return code === PSEUDO_LOCALE || LANGUAGES.some((l) => l.code === code);
}

/** The BCP 47 tag Intl should use for a UI language (the pseudo-locale formats like English). */
export function intlLocale(code: string): string {
  return code === PSEUDO_LOCALE ? "en" : code;
}
