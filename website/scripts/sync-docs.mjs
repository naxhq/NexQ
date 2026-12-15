#!/usr/bin/env node
/**
 * Copies docs/user-guide/*.md (and docs/user-guide/i18n/<code>/*.md) into the Starlight content
 * folder website/src/content/docs/, which is generated and gitignored:
 *
 *   docs/user-guide/<slug>.md          -> src/content/docs/docs/<slug>.md          (English, /docs/<slug>/)
 *   docs/user-guide/README.md          -> src/content/docs/docs/index.md           (/docs/)
 *   docs/user-guide/i18n/<key>/<slug>.md -> src/content/docs/<key>/docs/<slug>.md  (/<key>/docs/<slug>/)
 *
 * The user guide stays plain GitHub markdown (the app links to its GitHub anchors). Per file this adds
 * Starlight frontmatter (title from the H1, which is then removed; description from the first paragraph;
 * `source`; `editUrl`; sidebar order) and rewrites relative links:
 *
 *   other-guide.md#anchor   -> /docs/other-guide/#anchor   (/<key>/docs/... in a translation, also for a page it has not translated: the fallback page)
 *   ../../website/public/x  -> /x                          (public assets, such as a link to a GIF)
 *   ![..](../../website/public/screenshots/x.png) -> a copy in src/assets/docs/ (gitignored), referenced relatively, so
 *                              Astro serves it as WebP with width and height (no layout shift, a fraction of the bytes)
 *   anything else in repo   -> https://github.com/naxhq/NexQ/blob/main/<path>
 *
 * A heading may end in an explicit id, `## Echo-Unterdrückung {#echo-cancellation}`: translations use it so the
 * anchor stays the English one (links and the app's deep links keep working in every language). The site's markdown
 * processor turns it into the heading's id and removes it from the text and the table of contents
 * (`headingAttributes`, astro.config.mjs). English headings keep their GitHub-style automatic ids.
 *
 * Links in a translated file are written exactly as in English: they resolve as if the file sat
 * in docs/user-guide/. A translation may start with its own frontmatter; `sourceHash` (the English
 * source's hash, see scripts/hash-doc.mjs), `sidebarLabel`, `title` and `description` are kept; everything else
 * is generated, including `englishHash` (the English page's hash now).
 *
 * Run by astro.config.mjs on every load (dev, check, build) and by `npm run sync`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DOC_ORDER, DOC_LABELS } from '../src/data/docs-nav.mjs';
import { hashDoc } from './hash-doc.mjs';
import { OTHER_LOCALES, descriptionLimit, isCjk } from '../src/data/docs-locales.mjs';

const WEBSITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO_ROOT = path.resolve(WEBSITE, '..');
const SRC = path.join(REPO_ROOT, 'docs', 'user-guide');
const PUBLIC = path.join(WEBSITE, 'public');
const OUT = path.join(WEBSITE, 'src', 'content', 'docs');
/** Where the screenshots in the docs are copied to, so Astro's image pipeline serves them as sized WebP (see imageTarget). */
const ASSETS = path.join(WEBSITE, 'src', 'assets', 'docs');
const GITHUB = 'https://github.com/naxhq/NexQ';
const SITE = 'https://getnexq.com';

const toPosix = (p) => p.split(path.sep).join('/');
const inside = (child, parent) => {
  const rel = path.relative(parent, child);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
};

/** "README.md" is the docs home; every other file is its own name. */
const slugOf = (file) => {
  const base = path.basename(file, '.md');
  return base.toLowerCase() === 'readme' ? 'index' : base;
};

/** Plain text from a line of markdown: no images, links, emphasis or code ticks. */
function plain(md) {
  return md
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/__(.+?)__/g, '$1')
    .replace(/(^|[^\w])_(.+?)_(?![\w])/g, '$1$2')
    .replace(/\*(.+?)\*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Cut a description to `limit` characters at a sentence end, else at a word, never mid-word. */
function shorten(text, limit, cjk) {
  if (text.length <= limit) return text;
  const slice = text.slice(0, limit);
  const sentence = cjk ? /[。！？]/g : /(?<!\be\.g|\bi\.e|\bvs|\betc)[.!?]["')\]]?(?=\s|$)/g;
  let end = -1;
  for (const m of slice.matchAll(sentence)) end = m.index + m[0].length;
  if (end >= Math.min(60, limit / 2)) return slice.slice(0, end);
  if (cjk) return `${text.slice(0, limit - 1)}…`;
  const room = text.slice(0, limit - 1);
  const cut = room.lastIndexOf(' ');
  return `${room.slice(0, cut > 0 ? cut : room.length).replace(/[\s,;:(\-–]+$/, '')}…`;
}

/** First paragraph of prose: skips images, quotes, lists, tables, headings and code. */
function firstParagraph(lines) {
  let fence = false;
  let block = [];
  const flush = () => {
    const text = block.join(' ');
    block = [];
    return text;
  };
  for (const line of lines) {
    if (/^\s*(```|~~~)/.test(line)) {
      fence = !fence;
      block = [];
      continue;
    }
    if (fence) continue;
    if (line.trim() === '') {
      if (block.length) {
        const first = block[0];
        const text = flush();
        if (!/^(#{1,6}\s|!\[|>|[-*+]\s|\d+[.)]\s|\||<|---)/.test(first) && plain(text)) return plain(text);
      }
      continue;
    }
    block.push(line.trim());
  }
  if (block.length && !/^(#{1,6}\s|!\[|>|[-*+]\s|\d+[.)]\s|\||<|---)/.test(block[0])) return plain(flush());
  return '';
}

/** Minimal `key: value` frontmatter (translations carry `sourceHash`, optionally title and description). */
function splitFrontmatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  if (!m) return { data: {}, body: text };
  const data = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line);
    if (kv) data[kv[1]] = kv[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return { data, body: text.slice(m[0].length) };
}

class SyncError extends Error {}

/** An explicit heading id: lowercase ASCII words joined by hyphens (the shape of GitHub's English ids). */
const HEADING_ID = /^#[a-z0-9]+(?:-[a-z0-9]+)*$/;
/** The `{...}` group a heading ends with, if any. */
const HEADING_ATTR = /\s*\{([^{}]*)\}\s*$/;

/**
 * Check the explicit ids of the headings (see the header): a trailing `{...}` must be exactly `{#some-id}`
 * (any other braces would silently become HTML attributes), and an id is used once per page.
 */
function checkHeadingIds(lines, rel) {
  const seen = new Map();
  let fence = false;
  lines.forEach((line, i) => {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    if (fence || !/^#{1,6}\s/.test(line)) return;
    const m = HEADING_ATTR.exec(line);
    if (!m) return;
    const where = `${rel}: heading "${line.trim()}"`;
    const attr = m[1].trim();
    if (!HEADING_ID.test(attr)) {
      throw new SyncError(`${where} ends in braces that are not an id; write {#lower-case-id} (letters, digits, hyphens) or remove them`);
    }
    if (seen.has(attr)) throw new SyncError(`${where} repeats the id ${attr} (also used by line ${seen.get(attr) + 1})`);
    seen.set(attr, i);
  });
}

/** The text of a heading line without its `{#id}`. */
const stripHeadingId = (text) => text.replace(HEADING_ATTR, '');

/** Rewrite one link target. `slugs` is the set of English doc slugs. */
function rewriteTarget(url, ctx) {
  if (url.startsWith('#')) return url;
  if (/^[a-z][a-z0-9+.-]*:/i.test(url)) {
    return url.startsWith(`${SITE}/`) ? url.slice(SITE.length) : url;
  }
  const hash = url.indexOf('#');
  const pathPart = hash === -1 ? url : url.slice(0, hash);
  const frag = hash === -1 ? '' : url.slice(hash);
  // Links are resolved as if the file lived in docs/user-guide (also for translations).
  const abs = path.resolve(SRC, decodeURI(pathPart));
  const where = `${ctx.file}: link "${url}"`;
  if (!fs.existsSync(abs)) throw new SyncError(`${where} points to a file that does not exist`);
  if (inside(abs, SRC) && abs.endsWith('.md') && path.dirname(abs) === SRC) {
    const slug = slugOf(abs);
    if (!ctx.slugs.has(slug)) throw new SyncError(`${where} points to a doc that is not on the site`);
    // A translation always links inside its own language, as the sidebar does: a page it has not translated
    // yet is served there as the English text (the fallback page), with the language's navigation around it.
    const prefix = ctx.key === 'root' ? '' : `/${ctx.key}`;
    return `${prefix}/docs/${slug === 'index' ? '' : `${slug}/`}${frag}`;
  }
  if (inside(abs, PUBLIC)) {
    return `/${encodeURI(toPosix(path.relative(PUBLIC, abs)))}${frag}`;
  }
  if (inside(abs, REPO_ROOT)) {
    const rel = encodeURI(toPosix(path.relative(REPO_ROOT, abs)));
    const kind = fs.statSync(abs).isDirectory() ? 'tree' : 'blob';
    return `${GITHUB}/${kind}/main/${rel}${frag}`;
  }
  throw new SyncError(`${where} points outside the repository`);
}

/** The output folder of a page (src/content/docs/[<key>/]docs). */
const pageDir = (key) => path.join(OUT, ...(key === 'root' ? [] : [key]), 'docs');
const IMAGE = /\.(png|jpe?g|webp)$/i;

/**
 * A raster screenshot (PNG, JPEG, WebP) from website/public becomes a copy in src/assets/docs/ with a plain name, referenced relative to
 * the page, so Astro's image pipeline converts it to WebP and writes width and height. Anything else (a GIF, an
 * image elsewhere) goes through rewriteTarget as before.
 */
function imageTarget(url, ctx) {
  const abs = path.resolve(SRC, decodeURI(url.split('#')[0]));
  if (!IMAGE.test(abs) || !inside(abs, PUBLIC) || !fs.existsSync(abs)) return rewriteTarget(url, ctx);
  const name = toPosix(path.relative(path.join(PUBLIC, 'screenshots'), abs)).replace(/[^A-Za-z0-9.]+/g, '-');
  const dest = path.join(ASSETS, name);
  fs.mkdirSync(ASSETS, { recursive: true });
  fs.copyFileSync(abs, dest);
  return toPosix(path.relative(pageDir(ctx.key), dest));
}

/** [alt, url] of every image in a markdown text. */
const imagesOf = (md) => [...md.matchAll(/!\[([^\]]*)\]\(\s*(<[^>]*>|[^)\s]+)/g)].map((m) => [m[1].trim(), m[2]]);

/**
 * A translated page must translate the alt text of its images: the same image with the very same alt as the English
 * page is an untranslated leftover (a screen reader would read English inside a page in another language).
 */
function checkAltTexts(file, englishFile, rel) {
  const english = new Map(imagesOf(fs.readFileSync(englishFile, 'utf8')).map(([alt, url]) => [url, alt]));
  for (const [alt, url] of imagesOf(fs.readFileSync(file, 'utf8'))) {
    if (alt && english.get(url)?.toLowerCase() === alt.toLowerCase()) {
      throw new SyncError(`${rel}: the alt text "${alt}" of ${url} is the English one; translate it`);
    }
  }
}

/** Apply `fn` to the parts of a line that are not inline code. */
function outsideCode(line, fn) {
  return line
    .split(/(`+[^`]*`+)/g)
    .map((part, i) => (i % 2 === 1 ? part : fn(part)))
    .join('');
}

function rewriteBody(body, ctx) {
  let fence = false;
  return body
    .split('\n')
    .map((line) => {
      if (/^\s*(```|~~~)/.test(line)) {
        fence = !fence;
        return line;
      }
      if (fence) return line;
      return outsideCode(line, (part) =>
        part.replace(/\]\(\s*(<[^>]*>|[^)\s]+)((?:\s+"[^"]*")?)\s*\)/g, (_, url, title, offset, whole) => {
          const clean = url.startsWith('<') ? url.slice(1, -1) : url;
          // `![alt](url)`: the nearest [ before this ]( is preceded by !
          const open = whole.lastIndexOf('[', offset);
          const image = open > 0 && whole[open - 1] === '!';
          return `](${image ? imageTarget(clean, ctx) : rewriteTarget(clean, ctx)}${title})`;
        }),
      );
    })
    .join('\n');
}

function convert(file, key, slugs, hashes, translated) {
  const raw = fs.readFileSync(file, 'utf8').replace(/^﻿/, '').replace(/\r\n/g, '\n');
  const { data, body: rest } = splitFrontmatter(raw);
  const rel = toPosix(path.relative(REPO_ROOT, file));
  const slug = slugOf(file);
  const lines = rest.split('\n');

  // Title: the first H1 outside code. It becomes the page title and is removed from the body.
  let fence = false;
  let h1 = -1;
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*(```|~~~)/.test(lines[i])) fence = !fence;
    if (!fence && /^# /.test(lines[i])) {
      h1 = i;
      break;
    }
  }
  if (h1 === -1 && !data.title) throw new SyncError(`${rel}: no H1 heading to use as the page title`);
  checkHeadingIds(lines, rel);
  const title = data.title || plain(stripHeadingId(lines[h1].slice(2)));
  const bodyLines = h1 === -1 ? lines : [...lines.slice(0, h1), ...lines.slice(h1 + 1)];
  while (bodyLines.length && bodyLines[0].trim() === '') bodyLines.shift();

  const limit = descriptionLimit(key);
  const description = data.description
    ? shorten(data.description, limit, isCjk(key))
    : shorten(firstParagraph(bodyLines), limit, isCjk(key));
  if (!description) throw new SyncError(`${rel}: no paragraph to use as the description`);

  const order = DOC_ORDER.indexOf(slug);
  if (order === -1) {
    throw new SyncError(`${rel}: "${slug}" is not in DOC_ORDER (website/src/data/docs-nav.mjs). Add it to a sidebar group.`);
  }

  const front = [
    '---',
    `title: ${JSON.stringify(title)}`,
    `description: ${JSON.stringify(description)}`,
    `editUrl: ${GITHUB}/edit/main/${rel}`,
    `source: ${rel}`,
    // Translations: the hash they were made from (their own frontmatter) and the English page's hash now. The
    // page shows a notice when the two differ (src/docs/PageTitle.astro). Never fails the build.
    ...(key !== 'root' ? [`sourceHash: ${JSON.stringify(data.sourceHash ?? '')}`, `englishHash: ${JSON.stringify(hashes.get(slug))}`] : []),
    'sidebar:',
    `  order: ${order}`,
    // A short sidebar name: English from DOC_LABELS, a translation's own `sidebarLabel`, else the title shows.
    ...((key === 'root' ? DOC_LABELS[slug] : data.sidebarLabel) ? [`  label: ${JSON.stringify(key === 'root' ? DOC_LABELS[slug] : data.sidebarLabel)}`] : []),
    '---',
    '',
    `<!-- Generated by website/scripts/sync-docs.mjs from ${rel}. Edit that file, not this one. -->`,
    '',
    '',
  ].join('\n');

  const content = rewriteBody(bodyLines.join('\n'), { file: rel, key, slugs, translated });
  return { slug, key, source: rel, title, description, text: `${front}${content.trimEnd()}\n` };
}

/** Sync everything. Returns the pages written, per locale key. */
export function syncDocs({ quiet = true } = {}) {
  if (!fs.existsSync(SRC)) throw new SyncError(`docs/user-guide not found at ${SRC}`);
  fs.rmSync(ASSETS, { recursive: true, force: true });
  const list = (dir) =>
    fs.existsSync(dir)
      ? fs
          .readdirSync(dir, { withFileTypes: true })
          .filter((d) => d.isFile() && d.name.endsWith('.md'))
          .map((d) => path.join(dir, d.name))
          .sort()
      : [];

  const english = list(SRC);
  const slugs = new Set(english.map(slugOf));
  // The hash of every English page, so a translation can tell whether its source changed.
  const hashes = new Map(english.map((f) => [slugOf(f), hashDoc(fs.readFileSync(f, 'utf8'))]));
  // Which pages each translation has (links between docs stay inside a language when they can).
  const translated = Object.fromEntries(OTHER_LOCALES.map((k) => [k, new Set(list(path.join(SRC, 'i18n', k)).map(slugOf))]));
  const pages = [];
  for (const file of english) pages.push(convert(file, 'root', slugs, hashes, translated));
  for (const key of OTHER_LOCALES) {
    for (const file of list(path.join(SRC, 'i18n', key))) {
      if (!slugs.has(slugOf(file))) {
        throw new SyncError(`${toPosix(path.relative(REPO_ROOT, file))}: no English doc with this name`);
      }
      const englishFile = path.join(SRC, slugOf(file) === 'index' ? 'README.md' : path.basename(file));
      checkAltTexts(file, englishFile, toPosix(path.relative(REPO_ROOT, file)));
      pages.push(convert(file, key, slugs, hashes, translated));
    }
  }
  const unknown = fs.existsSync(path.join(SRC, 'i18n'))
    ? fs.readdirSync(path.join(SRC, 'i18n'), { withFileTypes: true }).filter((d) => d.isDirectory() && !OTHER_LOCALES.includes(d.name))
    : [];
  if (unknown.length) {
    throw new SyncError(`docs/user-guide/i18n/${unknown[0].name} is not a site language (${OTHER_LOCALES.join(', ')})`);
  }

  fs.rmSync(OUT, { recursive: true, force: true });
  for (const p of pages) {
    const out = path.join(OUT, ...(p.key === 'root' ? [] : [p.key]), 'docs', `${p.slug}.md`);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, p.text);
  }
  if (!quiet) console.log(`sync-docs: ${pages.length} pages (${pages.filter((p) => p.key !== 'root').length} translated)`);

  return { pages, translated: Object.fromEntries(OTHER_LOCALES.map((k) => [k, pages.filter((p) => p.key === k).map((p) => p.slug)])) };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    syncDocs({ quiet: false });
  } catch (e) {
    console.error(e instanceof SyncError ? `sync-docs: ${e.message}` : e);
    process.exit(1);
  }
}
