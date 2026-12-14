/**
 * Which languages a page can be switched to, for the language picker and the suggestion banner.
 * A language is offered for a page only when that page really exists in it.
 */
import { LOCALES, OTHER_LOCALES } from '../data/docs-locales.mjs';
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

/** The locale keys that have at least one translated docs page. `ids` are the docs collection ids. */
export function docsTranslated(ids: Set<string>): Set<string> {
  return new Set(OTHER_LOCALES.filter((k) => [...ids].some((id) => id.startsWith(`${k}/`))));
}

/**
 * Docs: a language is listed when it has a landing page or a translated docs page. It points at the same page in
 * that language if that page is translated, else at its docs home if that is translated, else at its landing
 * page, else (a language with some other docs pages translated) at its docs home, which shows English.
 * `baseId` is the page id without its language folder ("docs/getting-started").
 */
export function docsItems(current: string, ids: Set<string>, baseId: string): LangItem[] {
  const translated = docsTranslated(ids);
  return LOCALES.filter((l) => l.key === 'root' || hasLocale(l.key) || translated.has(l.key)).map((l) => {
    const k = l.key;
    const slugPath = (b: string) => `/${b === 'docs/index' ? 'docs' : b}/`;
    let href: string;
    if (k === 'root') href = slugPath(baseId);
    else if (ids.has(`${k}/${baseId}`)) href = `/${k}${slugPath(baseId)}`;
    else if (ids.has(`${k}/docs/index`)) href = `/${k}/docs/`;
    else if (hasLocale(k)) href = homeOf(k);
    else href = `/${k}/docs/`;
    return item(k, current, href);
  });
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
