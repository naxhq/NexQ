/**
 * Landing-page i18n. English (en.ts) is the reference; a language exists on the site once its file
 * `src/i18n/<code>.ts` exists (default export, typed `Dict`). Nothing is published for a language
 * without a file. The codes, labels and lang tags come from data/docs-locales.mjs (one list for the
 * landing page, the docs, the sitemap and the checks).
 *
 * In a component:
 *
 *   const { t, rich, fmt, list, home, lang } = i18n(Astro.url);
 *   <h2>{t.privacy.title}</h2>
 *   <p set:html={rich(t.privacy.lede, { docs: docsHome })} />
 *
 * The language is read from the URL (/de/... is German), so components need no props and /guides/*,
 * the 404 page and the badges stay English.
 */
import { LOCALES, OTHER_LOCALES } from '../data/docs-locales.mjs';
import { en } from './en';
import type { Dict } from './types';

export type { Dict };
export { LOCALES };

/** 'root' (English, no prefix), 'de', 'pt-br', ... */
export type LocaleKey = string;

const found = import.meta.glob<{ default: Dict }>(['./*.ts', '!./index.ts', '!./types.ts', '!./en.ts'], { eager: true });
const DICTS: Record<string, Dict> = { root: en };
for (const [file, mod] of Object.entries(found)) {
  const key = file.replace(/^\.\//, '').replace(/\.ts$/, '');
  if (OTHER_LOCALES.includes(key)) DICTS[key] = mod.default;
}

/** Every language that has a dictionary file, English first. */
export const AVAILABLE: LocaleKey[] = LOCALES.map((l) => l.key).filter((k) => k in DICTS);

export const hasLocale = (key: string): boolean => key in DICTS;
export const getDict = (key: LocaleKey): Dict => DICTS[key] ?? en;
export const infoOf = (key: LocaleKey) => LOCALES.find((l) => l.key === key) ?? LOCALES[0];

/** The language of a page, from its path. Anything that is not under /<language>/ is English. */
export function localeOf(url: URL | string): LocaleKey {
  const path = typeof url === 'string' ? url : url.pathname;
  const first = path.split('/')[1] ?? '';
  return OTHER_LOCALES.includes(first) && hasLocale(first) ? first : 'root';
}

/** "/" for English, "/de/" for German. */
export const homeOf = (key: LocaleKey): string => (key === 'root' ? '/' : `/${key}/`);
/** The docs home in a language ("/docs/", "/de/docs/"). */
export const docsOf = (key: LocaleKey): string => (key === 'root' ? '/docs/' : `/${key}/docs/`);

/** Replace {name} with vars.name. A name that is missing stays as written, so a mistake is visible. */
export function fmt(s: string, vars: Record<string, string | number> = {}): string {
  return s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
}

const escapeHtml = (s: string) => s.replace(/&(?!#?\w+;)/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const INLINE = 'b|strong|em|i|code|kbd|br';

/**
 * Copy with a little markup, for `set:html`. A dictionary string may contain {name} values, the inline
 * tags <b> <strong> <em> <i> <code> <kbd> <br>, and links written <a:name>text</a>: the link target is
 * `vars.name` (so URLs stay out of the translations). Values are escaped. Anything else is rejected,
 * so a translation cannot add a script or a stray tag.
 */
export function rich(s: string, vars: Record<string, string | number> = {}, linkClass = 'link'): string {
  let out = '';
  let last = 0;
  const re = new RegExp(`<(/?)(a:(\\w+)|a|${INLINE})\\s*/?>|\\{(\\w+)\\}`, 'g');
  for (const m of s.matchAll(re)) {
    out += escapeHtml(s.slice(last, m.index));
    last = m.index + m[0].length;
    if (m[4] !== undefined) out += m[4] in vars ? escapeHtml(String(vars[m[4]])) : m[0];
    else if (m[1] === '/') out += `</${m[2].startsWith('a') ? 'a' : m[2]}>`;
    else if (m[3] !== undefined) {
      if (!(m[3] in vars)) throw new Error(`rich(): link "${m[3]}" has no URL in vars (in: ${s.slice(0, 60)})`);
      out += `<a href="${escapeHtml(String(vars[m[3]])).replace(/"/g, '&quot;')}" class="${linkClass}">`;
    } else if (m[2] === 'br') out += '<br />';
    else if (m[2] === 'kbd') out += '<kbd class="kbd">';
    else out += `<${m[2]}>`;
  }
  const rest = s.slice(last);
  if (/<[^>]*>/.test(rest)) throw new Error(`rich(): unsupported markup in: ${s.slice(0, 80)}`);
  return out + escapeHtml(rest);
}

/** Everything a component needs for the language of the page it is on. */
export function i18n(url: URL | string) {
  const key = localeOf(url);
  const info = infoOf(key);
  const t = getDict(key);
  const lang = info.lang;
  return {
    key,
    lang,
    t,
    fmt,
    rich,
    /** "A, B and C" in the page's language. */
    list: (items: string[], type: 'conjunction' | 'disjunction' = 'conjunction') =>
      new Intl.ListFormat(lang, { style: 'long', type }).format(items),
    /** 1,234 or 1.234 or 1 234, by language. */
    num: (n: number) => new Intl.NumberFormat(lang).format(n),
    /** Where this language's home page is: "/" or "/de/". Use it for links back to the page top and its sections. */
    home: homeOf(key),
    /** The docs home in this language. */
    docs: docsOf(key),
  };
}
