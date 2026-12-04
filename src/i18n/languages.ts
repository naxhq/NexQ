import { PSEUDO_LOCALE } from "./pseudo";

export interface LanguageInfo {
  code: string;
  /** The language's own name, never translated (so people can find theirs). */
  name: string;
  /** The name in English, for tools and docs (not shown in the app). */
  englishName: string;
  /** Machine translated and not yet reviewed by speakers: shown as "Preview" in the picker. */
  preview: boolean;
  /** Reading direction. "rtl" sets the window's dir attribute; the layout is not yet mirrored (see docs/contributing-translations.md). */
  dir: "ltr" | "rtl";
}

export const SOURCE_LANGUAGE = "en";

// Every language is one folder, src/i18n/locales/<code>/, with a language.json in it. There is no
// other list: adding a language is adding a folder (docs/contributing-translations.md). The files
// are a few bytes each, so they are read eagerly.
const files = import.meta.glob("./locales/*/language.json", { eager: true, import: "default" }) as Record<string, Partial<LanguageInfo>>;

function read(path: string, raw: Partial<LanguageInfo>): LanguageInfo {
  const folder = path.split("/")[2];
  const code = typeof raw.code === "string" && raw.code ? raw.code : folder;
  return {
    code,
    name: typeof raw.name === "string" && raw.name ? raw.name : code,
    englishName: typeof raw.englishName === "string" && raw.englishName ? raw.englishName : code,
    preview: raw.preview !== false,
    dir: raw.dir === "rtl" ? "rtl" : "ltr",
  };
}

/** Languages from the language.json files: English first, then the rest sorted by English name. */
export function sortLanguages(list: readonly LanguageInfo[]): LanguageInfo[] {
  return [...list].sort((a, b) =>
    a.code === SOURCE_LANGUAGE ? -1 : b.code === SOURCE_LANGUAGE ? 1 : a.englishName.localeCompare(b.englishName, "en") || a.code.localeCompare(b.code, "en"),
  );
}

/** What General > Language lists. English is the default, even on a non-English Windows. */
export const LANGUAGES: readonly LanguageInfo[] = sortLanguages(Object.entries(files).map(([p, raw]) => read(p, raw)));

/** The language codes that have a catalog (or are English). The pseudo-locale is for testing only. */
export function isKnownLanguage(code: string): boolean {
  return code === PSEUDO_LOCALE || LANGUAGES.some((l) => l.code === code);
}

/** The reading direction of a UI language ("ltr" for the pseudo-locale and anything unknown). */
export function languageDirection(code: string): "ltr" | "rtl" {
  return LANGUAGES.find((l) => l.code === code)?.dir ?? "ltr";
}

/** The BCP 47 tag Intl should use for a UI language (the pseudo-locale formats like English). */
export function intlLocale(code: string): string {
  return code === PSEUDO_LOCALE ? "en" : code;
}
