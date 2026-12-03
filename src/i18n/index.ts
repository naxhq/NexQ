import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { DEFAULT_NAMESPACE, NAMESPACES, type Namespace } from "./namespaces";
import { PSEUDO_LOCALE, pseudoizeTree } from "./pseudo";
import { SOURCE_LANGUAGE, isKnownLanguage } from "./languages";

export { NAMESPACES, type Namespace } from "./namespaces";
export { PSEUDO_LOCALE, pseudoize } from "./pseudo";
export { LANGUAGES, SOURCE_LANGUAGE, intlLocale, isKnownLanguage, type LanguageInfo } from "./languages";
export { useT, useLanguage } from "./useT";
export { useFormat, formatNumber, formatPercent, formatDate, formatTime, formatDateTime, formatRelative, formatList, formatDuration } from "./format";

// English is in the bundle (it is the source text and the fallback). Other languages are
// separate chunks, loaded only when someone picks one.
const english = import.meta.glob("./locales/en/*.json", { eager: true, import: "default" }) as Record<string, object>;
const others = import.meta.glob(["./locales/*/*.json", "!./locales/en/*.json"], { import: "default" }) as Record<
  string,
  () => Promise<object>
>;

function nsOf(path: string): string {
  return path.replace(/^.*\//, "").replace(/\.json$/, "");
}

const resources: Record<string, Record<string, object>> = { [SOURCE_LANGUAGE]: {} };
for (const [path, data] of Object.entries(english)) resources[SOURCE_LANGUAGE][nsOf(path)] = data;

void i18n.use(initReactI18next).init({
  resources,
  lng: SOURCE_LANGUAGE,
  fallbackLng: SOURCE_LANGUAGE,
  supportedLngs: false,
  ns: [...NAMESPACES],
  defaultNS: DEFAULT_NAMESPACE,
  interpolation: { escapeValue: false }, // React escapes text itself
  returnEmptyString: false, // an empty string in a catalog means "not translated yet"
  react: { useSuspense: false },
  saveMissing: import.meta.env?.DEV === true,
  missingKeyHandler: (_langs, ns, key) => {
    if (import.meta.env?.MODE !== "test") console.warn(`[i18n] missing key ${ns}:${key}`);
  },
});

/** Add every catalog of `lang` (a bundle per namespace) so changeLanguage finds them. */
async function loadLanguage(lang: string): Promise<void> {
  if (lang === SOURCE_LANGUAGE || i18n.hasResourceBundle(lang, DEFAULT_NAMESPACE)) return;
  if (lang === PSEUDO_LOCALE) {
    for (const ns of NAMESPACES) {
      i18n.addResourceBundle(lang, ns, pseudoizeTree(resources[SOURCE_LANGUAGE][ns] ?? {}), true, true);
    }
    return;
  }
  const prefix = `./locales/${lang}/`;
  const wanted = Object.entries(others).filter(([path]) => path.startsWith(prefix));
  const loaded = await Promise.all(wanted.map(async ([path, load]) => [nsOf(path), await load()] as const));
  for (const [ns, data] of loaded) i18n.addResourceBundle(lang, ns, data, true, true);
  // A language with no catalogs yet still counts as loaded, so its text falls back to English.
  if (!i18n.hasResourceBundle(lang, DEFAULT_NAMESPACE)) i18n.addResourceBundle(lang, DEFAULT_NAMESPACE, {}, true, true);
}

/**
 * Switch the language of the whole window. No restart, and nothing running (a meeting, a
 * download) is touched: only text re-renders. An unknown code means English.
 * The settings store calls this when the saved language changes (and once at start).
 */
export async function setLanguage(lang: string | null | undefined): Promise<void> {
  const next = lang && isKnownLanguage(lang) ? lang : SOURCE_LANGUAGE;
  await loadLanguage(next);
  await i18n.changeLanguage(next);
  if (typeof document !== "undefined") {
    document.documentElement.lang = next === PSEUDO_LOCALE ? "en" : next;
    document.documentElement.dir = "ltr";
  }
}

export function getLanguage(): string {
  return i18n.language || SOURCE_LANGUAGE;
}

/** The English source of one string, for tests and tools (never shown to people in another language). */
export function englishText(ns: Namespace, key: string): string | undefined {
  return i18n.getFixedT(SOURCE_LANGUAGE, ns)(key, { defaultValue: "" }) || undefined;
}

export default i18n;
