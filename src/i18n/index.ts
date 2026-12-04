import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { DEFAULT_NAMESPACE, NAMESPACES, type Namespace } from "./namespaces";
import { PSEUDO_LOCALE, pseudoizeTree } from "./pseudo";
import { SOURCE_LANGUAGE, isKnownLanguage, languageDirection } from "./languages";

export { NAMESPACES, type Namespace } from "./namespaces";
export { PSEUDO_LOCALE, pseudoize } from "./pseudo";
export { LANGUAGES, SOURCE_LANGUAGE, intlLocale, isKnownLanguage, languageDirection, type LanguageInfo } from "./languages";
export { useT, useLanguage } from "./useT";
export { useFormat, formatNumber, formatPercent, formatDate, formatTime, formatDateTime, formatRelative, formatList, formatListPlain, formatDuration } from "./format";

// English is the source text and the fallback. The namespaces every window needs before its
// first paint (CORE_NAMESPACES: what App.tsx and the shared UI use) are in the entry chunk. The
// rest are one small chunk each, loaded by `loadNamespaces` BEFORE the screen that uses them
// renders (see src/lazyViews.ts), so a raw key never flashes. Other languages are separate
// chunks too, loaded only when someone picks one. The two brace lists must name the same files;
// namespaceLoading.test.ts checks that CORE and lazy together are exactly NAMESPACES.
const coreEnglish = import.meta.glob("./locales/en/{common,help,app}.json", {
  eager: true,
  import: "default",
}) as Record<string, object>;
// language.json (name, direction) is read by src/i18n/languages.ts, and tray.json (tray menu and native dialog text) by src-tauri/build.rs: neither is a catalog the window loads. backend.json (error and status text from the backend) is a normal lazy catalog that build.rs also reads, for the English text the backend sends with each code.
const lazyEnglish = import.meta.glob(["./locales/en/*.json", "!./locales/en/{common,help,app,language,tray}.json"], {
  import: "default",
}) as Record<string, () => Promise<object>>;
// Tests render screens without a lazy loader (and some reset the module registry), so there every
// English catalog is in at start. The build replaces MODE with a constant and drops this branch.
const testEnglish: Record<string, object> =
  import.meta.env?.MODE === "test"
    ? (import.meta.glob(["./locales/en/*.json", "!./locales/en/{language,tray}.json"], { eager: true, import: "default" }) as Record<string, object>)
    : {};
const others = import.meta.glob(["./locales/*/*.json", "!./locales/en/*.json", "!./locales/*/{language,tray}.json"], { import: "default" }) as Record<
  string,
  () => Promise<object>
>;

const otherLoaders = new Map(Object.entries(others));
const lazyEnglishLoaders = new Map(Object.entries(lazyEnglish));

function nsOf(path: string): string {
  return path.replace(/^.*\//, "").replace(/\.json$/, "");
}

/** Namespaces that are in the entry chunk (the app's shell and shared UI). Everything else loads on demand. */
export const CORE_NAMESPACES: readonly Namespace[] = Object.keys(coreEnglish).map((p) => nsOf(p) as Namespace);
/** Namespaces that load on demand, with the loader of each (exported for tests). */
export const LAZY_NAMESPACES: readonly Namespace[] = Object.keys(lazyEnglish).map((p) => nsOf(p) as Namespace);

const resources: Record<string, Record<string, object>> = { [SOURCE_LANGUAGE]: {} };
for (const [path, data] of Object.entries({ ...coreEnglish, ...testEnglish })) resources[SOURCE_LANGUAGE][nsOf(path)] = data;

// The language the window is switching to (or is in). Namespaces that load later follow it.
let targetLanguage: string = SOURCE_LANGUAGE;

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
    if (!i18n.hasResourceBundle(SOURCE_LANGUAGE, ns)) {
      // A screen rendered text before its catalog was loaded: people would see the raw key.
      const message = `[i18n] ${ns}:${key} was used before the "${ns}" catalog was loaded. Await loadNamespaces(["${ns}"]) in the loader of the screen that uses it.`;
      if (import.meta.env?.MODE === "test") throw new Error(message);
      console.error(message);
    } else if (import.meta.env?.MODE !== "test") {
      console.warn(`[i18n] missing key ${ns}:${key}`);
    }
  },
});

/** Add the catalog of one namespace in `lang`, if it is not there yet (English must be loaded first). */
async function ensureCatalog(lang: string, ns: Namespace): Promise<void> {
  if (lang === SOURCE_LANGUAGE || i18n.hasResourceBundle(lang, ns)) return;
  if (lang === PSEUDO_LOCALE) {
    i18n.addResourceBundle(lang, ns, pseudoizeTree(i18n.getResourceBundle(SOURCE_LANGUAGE, ns) ?? {}), true, true);
    return;
  }
  // Only the catalog files the build found; a saved language name is a Map key, never a property name.
  const load = otherLoaders.get(`./locales/${lang}/${ns}.json`);
  // A language with no catalog for this namespace yet still counts as loaded, so its text falls back to English.
  i18n.addResourceBundle(lang, ns, typeof load === "function" ? await load() : {}, true, true);
}

const pending = new Map<Namespace, Promise<void>>();

function loadOne(ns: Namespace): Promise<void> {
  let job = pending.get(ns);
  if (!job) {
    job = (async () => {
      if (!i18n.hasResourceBundle(SOURCE_LANGUAGE, ns)) {
        const load = lazyEnglishLoaders.get(`./locales/en/${ns}.json`);
        i18n.addResourceBundle(SOURCE_LANGUAGE, ns, typeof load === "function" ? await load() : {}, true, true);
      }
      await ensureCatalog(targetLanguage, ns);
    })().finally(() => pending.delete(ns));
    pending.set(ns, job);
  }
  return job;
}

/**
 * Make sure these catalogs are loaded (English, and the current language too). Call it, and
 * await it, BEFORE the screen that uses them renders: `useSuspense` is off, so text rendered
 * early would show raw keys. The lazy view loaders in src/lazyViews.ts do this; the core
 * namespaces are always there, so naming them is harmless.
 */
export async function loadNamespaces(namespaces: readonly Namespace[]): Promise<void> {
  await Promise.all(namespaces.map(loadOne));
}

/** Every catalog, for tests and tools that render any screen. */
export function loadAllNamespaces(): Promise<void> {
  return loadNamespaces(NAMESPACES);
}

/** The namespaces whose English catalog is in memory now. */
export function loadedNamespaces(): Namespace[] {
  return NAMESPACES.filter((ns) => i18n.hasResourceBundle(SOURCE_LANGUAGE, ns));
}

/**
 * Switch the language of the whole window. No restart, and nothing running (a meeting, a
 * download) is touched: only text re-renders. An unknown code means English.
 * The settings store calls this when the saved language changes (and once at start).
 */
export async function setLanguage(lang: string | null | undefined): Promise<void> {
  const next = lang && isKnownLanguage(lang) ? lang : SOURCE_LANGUAGE;
  targetLanguage = next;
  // The namespaces this window has loaded so far. Ones that load later follow `targetLanguage`.
  await Promise.all(loadedNamespaces().map((ns) => ensureCatalog(next, ns)));
  await i18n.changeLanguage(next);
  if (typeof document !== "undefined") {
    document.documentElement.lang = next === PSEUDO_LOCALE ? "en" : next;
    // Only the direction of the text flows: the layout is not mirrored yet (docs/contributing-translations.md).
    document.documentElement.dir = languageDirection(next);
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
