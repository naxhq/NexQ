// The language of NexQ's own screens (General > Language). English is the default even on a Windows
// that is not English; the other languages are previews the person opts into.

/** Every language NexQ can show. A saved value that is not here is read as English. */
export const UI_LANGUAGES = ["en", "de", "es", "fr", "pt-BR", "zh-CN", "ja"] as const;
export type UiLanguage = (typeof UI_LANGUAGES)[number];

export const DEFAULT_UI_LANGUAGE: UiLanguage = "en";

export function normalizeUiLanguage(value: unknown): UiLanguage {
  return typeof value === "string" && (UI_LANGUAGES as readonly string[]).includes(value) ? (value as UiLanguage) : DEFAULT_UI_LANGUAGE;
}
