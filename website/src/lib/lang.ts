/**
 * Which languages a page can be switched to, for the language picker and the suggestion banner.
 * Landing page: a language is listed when it has a landing page. Docs: see docsItems.
 */
import { docsPickerTargets } from '../data/docs-ids.mjs';
import { AVAILABLE, hasLocale, homeOf, getDict, infoOf } from '../i18n';

export interface LangItem {
  key: string;
  /** BCP-47 tag for lang/hreflang. */
  lang: string;
  /** The language's name in itself. */
  label: string;
  href: string;
  current: boolean;
}

const item = (key: string, current: string, href: string): LangItem => {
  const i = infoOf(key);
  return { key, lang: i.lang, label: i.label, href, current: key === current };
};

/** Landing page, guides and 404: every language that has a landing page, each pointing at its home. */
export function landingItems(current: string): LangItem[] {
  return AVAILABLE.map((k) => item(k, current, homeOf(k)));
}

/**
 * Docs picker: every language points at the SAME page in that language (translated, or the English-text fallback
 * Starlight builds there), never at a landing page. The rule and its test live in src/data/docs-ids.mjs.
 * `baseId` is the page id without its language folder (docs/getting-started; the docs home is docs).
 */
export function docsItems(current: string, ids: Set<string>, baseId: string): LangItem[] {
  return docsPickerTargets(ids, AVAILABLE, baseId).map((t) => item(t.key, current, t.href));
}

export interface BannerTarget {
  key: string;
  lang: string;
  href: string;
  /** The suggestion, in that language. */
  text: { message: string; open: string; dismiss: string; label: string };
}

/** Suggestions for an English page: the languages in which this same page exists. */
export function bannerTargets(pages: { key: string; href: string }[]): BannerTarget[] {
  // A language without a dictionary has no sentence to show, so it makes no suggestion.
  return pages.filter((p) => hasLocale(p.key)).map((p) => ({ key: p.key, lang: infoOf(p.key).lang, href: p.href, text: getDict(p.key).banner }));
}
