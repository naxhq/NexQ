#!/usr/bin/env node
/**
 * Post-build checks on dist/. Fails (exit 1) when:
 *  - any built HTML page contains an em dash (U+2014), the repo bans them everywhere
 *  - a meta description is over 160 characters (90 on Japanese and Chinese pages)
 *  - a docs page (any language) links to a page, file or #anchor that is not in dist, or still shows a heading
 *    `{#id}`, or has two headings with the same id
 *  - a /<locale>/docs/ page is a fallback (English text, no translation in docs/user-guide/i18n/) but is not
 *    noindex, or is in the sitemap, or has hreflang alternates or a canonical
 *  - a translated docs page is noindex, or lacks a self + x-default hreflang set, or is missing from the sitemap
 *  - a docs page (any language) has a language picker that does not point every language at the SAME page (never at a
 *    landing page), or marks the wrong language as current, or points at a page that is not in dist
 *  - a translated docs sidebar: a link to a page that is only in English (a fallback page or a guide) lacks the English
 *    label (lang="en") and EN badge, a translated page has them, or a group name equals a page name
 *  - a docs language picker does not list every language (the full list of src/data/docs-locales.mjs)
 *  - the notice of a translated or fallback docs page (translated-from-English line, untranslated-page notice) sits in
 *    an element whose language is not the page's language (a lang="en" inside it or around it), or the heading of a
 *    translated page's links says lang="en" on translated text
 *  - a docs page has an image without width and height, or a PNG/JPEG screenshot (they are served as WebP, see sync-docs.mjs)
 *  - the docs id helpers fail their own tests (scripts/test-docs-ids.mjs)
 * Run by `npm run build` and `npm run check:site`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { OTHER_LOCALES, LOCALES } from '../src/data/docs-locales.mjs';
import { docsUrl } from '../src/data/docs-ids.mjs';
import { runDocsIdTests } from './test-docs-ids.mjs';

const WEBSITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(WEBSITE, 'dist');
const I18N = path.resolve(WEBSITE, '..', 'docs', 'user-guide', 'i18n');
const SITE = 'https://getnexq.com';

const problems = [];
const fail = (msg) => problems.push(msg);

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}
const rel = (p) => path.relative(DIST, p).split(path.sep).join('/');

if (!fs.existsSync(DIST)) {
  console.error('check-dist: dist/ not found. Run the build first.');
  process.exit(1);
}

const files = walk(DIST);
const htmlFiles = files.filter((f) => f.endsWith('.html'));
const pages = new Map(); // dist-relative path -> { html, ids }
for (const f of htmlFiles) {
  const html = fs.readFileSync(f, 'utf8');
  pages.set(rel(f), { html, ids: new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])) });
}

// 1. No em dashes, in any page or in the text files we generate.
for (const f of [...htmlFiles, ...files.filter((x) => /(\.txt|\.xml)$/.test(x))]) {
  const text = fs.readFileSync(f, 'utf8');
  const i = text.indexOf('—');
  if (i !== -1) fail(`em dash in ${rel(f)}: ...${text.slice(Math.max(0, i - 40), i + 40).replace(/\s+/g, ' ')}...`);
}

// 2. Meta descriptions.
for (const [p, { html }] of pages) {
  const m = /<meta name="description" content="([^"]*)"/.exec(html);
  if (!m) continue;
  const lang = /<html[^>]*\slang="([^"]+)"/.exec(html)?.[1] ?? 'en';
  // A fallback page (noindex) shows the English text, so the English limit applies to it.
  const fallback = /<meta name="robots" content="noindex"/.test(html);
  const limit = /^(ja|zh)/.test(lang) && !fallback ? 90 : 160;
  const text = m[1].replace(/&#?\w+;/g, 'x');
  if ([...text].length > limit) fail(`description of ${p} is ${[...text].length} characters (limit ${limit})`);
}

// 3. Sitemap (all urlset files).
const sitemapUrls = new Set();
for (const f of files.filter((x) => /sitemap-\d+\.xml$/.test(x))) {
  for (const m of fs.readFileSync(f, 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)) sitemapUrls.add(m[1]);
}
if (!sitemapUrls.size) fail('no URLs found in dist/sitemap-*.xml');

// 4. Docs pages per locale: fallback vs translated.
const translated = Object.fromEntries(
  OTHER_LOCALES.map((k) => {
    const dir = path.join(I18N, k);
    const slugs = fs.existsSync(dir)
      ? fs.readdirSync(dir).filter((n) => n.endsWith('.md')).map((n) => (n.toLowerCase() === 'readme.md' ? 'index' : n.slice(0, -3)))
      : [];
    return [k, new Set(slugs)];
  }),
);
for (const [p, { html }] of pages) {
  const m = /^([a-z]{2}(?:-[a-z]{2})?)\/docs\/(?:(.*)\/)?index\.html$/.exec(p);
  if (!m || !OTHER_LOCALES.includes(m[1])) continue;
  const [, key, slug = 'index'] = m;
  const url = `${SITE}/${key}/docs/${slug === 'index' ? '' : `${slug}/`}`;
  const noindex = /<meta name="robots" content="noindex"/.test(html);
  const alternates = [...html.matchAll(/<link rel="alternate" hreflang="([^"]+)"/g)].map((x) => x[1]);
  const canonical = /<link rel="canonical"/.test(html);
  if (translated[key].has(slug)) {
    if (noindex) fail(`${p}: translated page is noindex`);
    if (!canonical) fail(`${p}: translated page has no canonical`);
    const lang = LOCALES.find((l) => l.key === key).lang;
    if (!alternates.includes(lang) || !alternates.includes('en') || !alternates.includes('x-default')) {
      fail(`${p}: hreflang set must include ${lang}, en and x-default (found: ${alternates.join(', ') || 'none'})`);
    }
    if (!sitemapUrls.has(url)) fail(`${p}: translated page is missing from the sitemap`);
    const en = pages.get(`docs/${slug === 'index' ? '' : `${slug}/`}index.html`);
    if (en && !/hreflang="x-default"/.test(en.html)) fail(`docs/${slug}: English page lacks hreflang x-default although ${key} translates it`);
  } else {
    if (!noindex) fail(`${p}: fallback page must be noindex`);
    if (canonical) fail(`${p}: fallback page must not have a canonical`);
    if (alternates.length) fail(`${p}: fallback page must not have hreflang alternates`);
    if (sitemapUrls.has(url)) fail(`${p}: fallback page is in the sitemap`);
  }
}
// Only fallback pages are noindex among the docs, and the English docs are always indexable.
for (const [p, { html }] of pages) {
  if (/^docs\//.test(p) && /name="robots" content="noindex"/.test(html)) fail(`${p}: English docs page is noindex`);
}

// 5. Links inside docs pages: the page (or file) must exist and the #anchor must be an id on it.
function resolveInternal(href, fromPage) {
  let u;
  try {
    u = new URL(href, `${SITE}/${fromPage.replace(/index\.html$/, '')}`);
  } catch {
    return null;
  }
  if (u.origin !== SITE) return null;
  return u;
}
for (const [p, { html }] of pages) {
  if (!/^([a-z]{2}(-[a-z]{2})?\/)?docs\//.test(p)) continue;
  // The whole body: header, sidebar, content, footer.
  const body = html.slice(html.indexOf('<body'));
  for (const m of body.matchAll(/\s(?:href|src)="([^"]+)"/g)) {
    const href = m[1].replace(/&amp;/g, '&');
    if (/^(mailto:|tel:|javascript:)/.test(href)) continue;
    const u = resolveInternal(href, p);
    if (!u) continue;
    const pathname = decodeURIComponent(u.pathname);
    const candidates = [pathname.replace(/^\//, ''), `${pathname.replace(/^\/|\/$/g, '')}/index.html`, `${pathname.replace(/^\/|\/$/g, '')}.html`];
    const hit = candidates.find((c) => c && (pages.has(c) || fs.existsSync(path.join(DIST, c))) && fs.statSync(path.join(DIST, c)).isFile());
    if (!hit) {
      fail(`${p}: link to ${href} does not exist in dist`);
      continue;
    }
    if (u.hash && u.hash.length > 1) {
      const target = pages.get(hit);
      if (target && !target.ids.has(decodeURIComponent(u.hash.slice(1)))) fail(`${p}: link to ${href} has no #${u.hash.slice(1)} on the target page`);
    }
  }
}

// 5a. Explicit heading ids (`## Text {#id}` in a translation, see sync-docs.mjs): none may be left in a heading or in the
// table of contents, and a heading id is used once per page. The links themselves are checked above, for every language.
for (const [p, { html }] of pages) {
  if (!/^([a-z]{2}(-[a-z]{2})?\/)?docs\//.test(p)) continue;
  const leak = /<(h[1-6]|a)\b[^>]*>(?:(?!<\/(?:h[1-6]|a)>)[^])*?\{#[^}]*\}/.exec(html);
  if (leak) fail(`${p}: a heading or table-of-contents entry still shows an explicit id: ${leak[0].replace(/\s+/g, ' ').slice(-60)}`);
  const seen = new Set();
  for (const m of html.matchAll(/<h[1-6]\b[^>]*?\sid="([^"]+)"/g)) {
    if (seen.has(m[1])) fail(`${p}: more than one heading has the id #${m[1]}`);
    seen.add(m[1]);
  }
}

// 5b. Landing pages per language: one exists for every src/i18n/<code>.ts and for nothing else; each has its own
// <html lang>, canonical, og:locale and the same reciprocal hreflang set (every landing page + x-default).
{
  const I18N_SRC = path.join(WEBSITE, 'src', 'i18n');
  const withFile = (k) => fs.existsSync(path.join(I18N_SRC, `${k}.ts`));
  const landing = LOCALES.filter((l) => (l.key === 'root' ? true : pages.has(`${l.key}/index.html`)));
  for (const l of LOCALES) {
    if (l.key !== 'root' && pages.has(`${l.key}/index.html`) !== withFile(l.key)) {
      fail(`${l.key}/index.html: ${withFile(l.key) ? 'is missing although src/i18n/' + l.key + '.ts exists' : 'is built although src/i18n/' + l.key + '.ts does not exist'}`);
    }
  }
  const expected = landing.map((l) => l.lang).sort();
  for (const l of landing) {
    const p = l.key === 'root' ? 'index.html' : `${l.key}/index.html`;
    const { html } = pages.get(p) ?? {};
    if (!html) continue;
    const url = `${SITE}/${l.key === 'root' ? '' : `${l.key}/`}`;
    const lang = /<html[^>]*\slang="([^"]+)"/.exec(html)?.[1];
    if (lang !== l.lang) fail(`${p}: <html lang> is "${lang}", expected "${l.lang}"`);
    if (!html.includes(`<link rel="canonical" href="${url}"`)) fail(`${p}: canonical must be ${url}`);
    if (!html.includes(`<meta property="og:locale" content="${l.og}"`)) fail(`${p}: og:locale must be ${l.og}`);
    const alts = [...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)];
    if (landing.length > 1) {
      const got = alts.map((m) => m[1]).filter((x) => x !== 'x-default').sort();
      if (JSON.stringify(got) !== JSON.stringify(expected)) fail(`${p}: hreflang set is [${got}], expected [${expected}]`);
      const def = alts.find((m) => m[1] === 'x-default');
      if (!def || def[2] !== `${SITE}/`) fail(`${p}: hreflang x-default must be ${SITE}/`);
      for (const m of alts) {
        const target = landing.find((x) => x.lang === m[1]);
        if (target && m[2] !== `${SITE}/${target.key === 'root' ? '' : `${target.key}/`}`) fail(`${p}: hreflang ${m[1]} points to ${m[2]}`);
      }
      if (!sitemapUrls.has(url)) fail(`${p}: missing from the sitemap`);
    } else if (alts.length) {
      fail(`${p}: has hreflang alternates but English is the only language`);
    }
    // The picker lists exactly the languages that have a page, each in its own language, one marked current.
    const menu = /<details class="lang-menu[^"]*"[\s\S]*?<\/details>/.exec(html)?.[0];
    if (landing.length > 1) {
      if (!menu) fail(`${p}: no language picker`);
      else {
        const hrefs = [...menu.matchAll(/<a href="([^"]+)"/g)].map((m) => m[1]).sort();
        const want = landing.map((x) => (x.key === 'root' ? '/' : `/${x.key}/`)).sort();
        if (JSON.stringify(hrefs) !== JSON.stringify(want)) fail(`${p}: picker links [${hrefs}], expected [${want}]`);
        if ((menu.match(/aria-current="true"/g) ?? []).length !== 1) fail(`${p}: picker must mark exactly one language as current`);
      }
    } else if (menu) {
      fail(`${p}: language picker shown although English is the only language`);
    }
  }
}

// 5c. The docs language picker (header and phone menu): on every docs page, in every language (translated or fallback),
// each language points at the SAME page in that language, the current one is marked, and every target exists.
try {
  runDocsIdTests();
} catch (e) {
  fail(`docs id helpers: ${e.message}`);
}
{
  const docsKeys = new Set(['root', ...OTHER_LOCALES]);
  for (const [p, { html }] of pages) {
    const m = /^(?:([a-z]{2}(?:-[a-z]{2})?)\/)?(docs(?:\/.+)?)\/index\.html$/.exec(p);
    if (!m || (m[1] && !OTHER_LOCALES.includes(m[1]))) continue;
    const key = m[1] ?? 'root';
    const baseId = m[2];
    const menus = [...html.matchAll(/<details class="lang-menu[^"]*"[\s\S]*?<\/details>/g)].map((x) => x[0]);
    if (menus.length < 1) {
      fail(`${p}: no language picker`);
      continue;
    }
    for (const menu of menus) {
      const links = [...menu.matchAll(/<a href="([^"]+)"[^>]*data-lang-key="([^"]+)"([^>]*)>/g)].map((x) => ({ href: x[1], key: x[2], current: /aria-current="true"/.test(x[3]) }));
      if (links.length < 2) fail(`${p}: language picker lists ${links.length} language(s)`);
      for (const k of docsKeys) if (!links.some((l) => l.key === k)) fail(`${p}: picker does not list the language ${k}`);
      if (links.length !== docsKeys.size) fail(`${p}: picker lists ${links.length} languages, expected ${docsKeys.size}`);
      for (const l of links) {
        if (!docsKeys.has(l.key)) fail(`${p}: picker lists unknown language ${l.key}`);
        const want = docsUrl(baseId, l.key);
        if (l.href !== want) fail(`${p}: picker sends ${l.key} to ${l.href}, expected the same page: ${want}`);
        if (!pages.has(`${want.slice(1)}index.html`)) fail(`${p}: picker target ${want} is not in dist`);
        if (l.current !== (l.key === key)) fail(`${p}: picker marks ${l.key} as ${l.current ? '' : 'not '}current on a ${key} page`);
      }
      if (!links.some((l) => l.key === key)) fail(`${p}: picker does not list the page's own language (${key})`);
    }
  }
}

// 5d. The sidebar of a translated docs page: pages that are only in English keep their English label (lang="en") with an
// EN badge and a hidden language name; translated pages have neither; no group has the same name as one of its pages.
for (const [p, { html }] of pages) {
  const m = /^([a-z]{2}(?:-[a-z]{2})?)\/docs(?:\/.+)?\/index\.html$/.exec(p);
  if (!m || !OTHER_LOCALES.includes(m[1])) continue;
  const start = html.indexOf('<ul class="top-level');
  const end = html.indexOf('</sl-sidebar-state-persist>', start);
  if (start < 0 || end < 0) {
    fail(`${p}: sidebar not found`);
    continue;
  }
  const side = html.slice(start, end);
  const groups = [...side.matchAll(/<span class="large"[^>]*>([^<]*)<\/span>/g)].map((x) => x[1].trim());
  const labels = [];
  for (const a of side.matchAll(/<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)) {
    const [, href, inner] = a;
    const english = /<span lang="en"[^>]*>[^<]+<\/span>\s*<span class="[^"]*en-badge[^"]*"[^>]*>EN<\/span>\s*<span class="sr-only"[^>]*>\([^)]+\)<\/span>/.test(inner);
    const hasBadge = /en-badge/.test(inner);
    const target = pages.get(`${href.replace(/^\/|\/$/g, '')}/index.html`);
    const onlyEnglish = !target || /^\/guides\//.test(href) || /name="robots" content="noindex"/.test(target.html);
    if (onlyEnglish && !english) fail(`${p}: sidebar link ${href} is English only but has no lang="en" label with EN badge`);
    if (!onlyEnglish && hasBadge) fail(`${p}: sidebar link ${href} is translated but carries the EN badge`);
    labels.push(inner.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
  }
  for (const g of groups) {
    if (labels.some((l) => l === g || l.startsWith(`${g} EN`))) fail(`${p}: sidebar group "${g}" has the same name as a page`);
  }
}

// 5e. Images in the docs: sized (no layout shift) and WebP (the screenshots are converted by Astro, see sync-docs.mjs).
for (const [p, { html }] of pages) {
  if (!/^([a-z]{2}(-[a-z]{2})?\/)?docs\//.test(p)) continue;
  for (const m of html.matchAll(/<img\b[^>]*>/g)) {
    const tag = m[0];
    const src = /\ssrc="([^"]+)"/.exec(tag)?.[1] ?? '';
    if (!/\swidth="\d+"/.test(tag) || !/\sheight="\d+"/.test(tag)) fail(`${p}: image ${src} has no width and height`);
    if (/\/screenshots\/.*\.(png|jpe?g)$/i.test(src)) fail(`${p}: screenshot ${src} is served as PNG/JPEG, not WebP`);
  }
}

// 5f. The language of the notices on a translated or fallback docs page. Starlight's <main> carries the language of the
// page's CONTENT, which on a fallback page is English, while the notice texts are in the page's language. The notice
// ("Translated from English...", "This page is not translated yet") and everything inside it must be in the page's own
// language: no lang="en" on the element, an ancestor, or inside it (the link to the English page keeps hreflang="en" only).
{
  const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
  for (const [p, { html }] of pages) {
    const m = /^([a-z]{2}(?:-[a-z]{2})?)\/docs(?:\/.+)?\/index\.html$/.exec(p);
    if (!m || !OTHER_LOCALES.includes(m[1])) continue;
    const want = LOCALES.find((l) => l.key === m[1]).lang.toLowerCase();
    const stripped = html
      .slice(html.indexOf('<body'))
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '');
    const stack = [];
    let noticeDepth = -1;
    let notices = 0;
    for (const tag of stripped.matchAll(/<(\/?)([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/g)) {
      const [, closing, name, attrs] = tag;
      const lower = name.toLowerCase();
      if (closing) {
        let i = stack.length - 1;
        while (i >= 0 && stack[i].name !== lower) i--;
        if (i >= 0) stack.length = i;
        if (noticeDepth !== -1 && stack.length <= noticeDepth) noticeDepth = -1;
        continue;
      }
      const own = /\slang="([^"]*)"/.exec(attrs)?.[1]?.toLowerCase();
      const parentLang = stack.length ? stack[stack.length - 1].lang : undefined;
      const lang = own ?? parentLang;
      const cls = /\sclass="([^"]*)"/.exec(attrs)?.[1] ?? '';
      const isNotice = (lower === 'div' && /(^|\s)notice(\s|$)/.test(cls)) || (lower === 'p' && /(^|\s)sl-flex(\s|$)/.test(cls));
      if (isNotice && noticeDepth === -1) {
        notices++;
        noticeDepth = stack.length;
        if (lang !== want) fail(`${p}: a notice is in lang="${lang}", expected "${want}" (translated text inside an English-language element)`);
      } else if (noticeDepth !== -1 && own !== undefined && own !== want) {
        fail(`${p}: <${lower} lang="${own}"> inside a notice; its text is in "${want}"`);
      }
      const selfClosing = /\/\s*$/.test(attrs) || VOID.has(lower);
      if (!selfClosing) stack.push({ name: lower, lang });
    }
    if (!notices) fail(`${p}: no translated-page or untranslated-page notice found`);
  }
}

// 6. The text files for AI tools exist.
for (const f of ['llms.txt', 'llms-full.txt']) if (!fs.existsSync(path.join(DIST, f))) fail(`dist/${f} is missing`);
if (!fs.existsSync(path.join(DIST, 'pagefind', 'pagefind.js'))) fail('dist/pagefind/ (search index) is missing');

if (problems.length) {
  console.error(`check-dist: ${problems.length} problem(s)`);
  for (const p of problems.slice(0, 60)) console.error(`  - ${p}`);
  if (problems.length > 60) console.error(`  ... and ${problems.length - 60} more`);
  process.exit(1);
}
console.log(`check-dist: ok (${pages.size} pages, ${sitemapUrls.size} sitemap URLs)`);
