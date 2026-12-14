import { defineRouteMiddleware } from '@astrojs/starlight/route-data';
import { getCollection } from 'astro:content';
import { LOCALES } from '../data/docs-locales.mjs';

/**
 * Search-engine plumbing for the translated docs.
 *
 * Starlight shows the English text under every language until that page is translated (a "fallback"
 * page) and lists every language as an hreflang alternate. Neither is right for search engines:
 *
 *  - A fallback page gets `noindex`, no canonical and no alternates (it is also kept out of the sitemap,
 *    see astro.config.mjs).
 *  - A real page lists hreflang alternates only for the languages that really have that page, plus
 *    x-default (English). A page that exists only in English lists none.
 */
const ids = new Set((await getCollection('docs')).map((e) => e.id));

export const onRequest = defineRouteMiddleware((context) => {
  const route = context.locals.starlightRoute;

  // Starlight puts the language in front of every sidebar link, but the guides exist only once, in
  // English, at /guides/. Point those links (and previous/next) there instead of at /de/guides/ (404).
  if (route.locale) {
    const prefix = `/${route.locale}/guides/`;
    const fix = (href: string) => (href.startsWith(prefix) ? `/guides/${href.slice(prefix.length)}` : href);
    const walk = (entries: typeof route.sidebar) => {
      for (const e of entries) {
        if (e.type === 'link') e.href = fix(e.href);
        else walk(e.entries);
      }
    };
    walk(route.sidebar);
    if (route.pagination.prev) route.pagination.prev.href = fix(route.pagination.prev.href);
    if (route.pagination.next) route.pagination.next.href = fix(route.pagination.next.href);
  }
  const site = context.site ?? new URL('https://getnexq.com');

  const isAlternate = (h: (typeof route.head)[number]) => h.tag === 'link' && h.attrs?.rel === 'alternate' && h.attrs?.hreflang;
  const isCanonical = (h: (typeof route.head)[number]) => h.tag === 'link' && h.attrs?.rel === 'canonical';

  route.head = route.head.filter((h) => !isAlternate(h));

  // "Getting Started with NexQ | NexQ" says it twice: drop the site name when the title already has it.
  if (route.entry.data.title.includes('NexQ')) {
    const title = route.head.find((h) => h.tag === 'title');
    if (title) title.content = route.entry.data.title;
  }

  if (route.isFallback) {
    route.head = route.head.filter((h) => !isCanonical(h));
    route.head.push({ tag: 'meta', attrs: { name: 'robots', content: 'noindex' } });
    return;
  }

  // The page's name without its language folder: "docs/getting-started".
  const base = route.locale ? route.id.slice(route.locale.length + 1) : route.id;
  const variants = LOCALES.filter((l) => ids.has(l.key === 'root' ? base : `${l.key}/${base}`));
  if (variants.length < 2) return;

  const urlFor = (key: string) => new URL(`${key === 'root' ? '' : `/${key}`}/${base}/`, site).href;
  for (const l of variants) {
    route.head.push({ tag: 'link', attrs: { rel: 'alternate', hreflang: l.lang, href: urlFor(l.key) } });
  }
  route.head.push({ tag: 'link', attrs: { rel: 'alternate', hreflang: 'x-default', href: urlFor('root') } });
});
