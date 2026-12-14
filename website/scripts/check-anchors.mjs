#!/usr/bin/env node
/**
 * The app links to the user guide on GitHub (src/help/glossary.ts, the About page, a few Rust docs links).
 * Those links must keep working: every `docs/user-guide/<name>.md#anchor` the app uses has to exist as a
 * page and as a heading id on the built site, and the ids must be the same as GitHub's (they are, the
 * site uses the same slugger on the English headings). Run after the build; also run by `npm run build`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const WEBSITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO = path.resolve(WEBSITE, '..');
const DIST = path.join(WEBSITE, 'dist');

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', 'target', 'dist', '.git'].includes(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(ts|tsx|rs)$/.test(e.name) && !/\.test\./.test(e.name)) out.push(p);
  }
  return out;
}

// `${DOCS}/x.md#a` in glossary.ts, or a full .../docs/user-guide/x.md#a link anywhere in the app.
const links = new Map(); // "slug#anchor" -> where
const add = (slug, anchor, where) => {
  const key = `${slug}#${anchor ?? ''}`;
  if (!links.has(key)) links.set(key, where);
};
for (const f of [...walk(path.join(REPO, 'src')), ...walk(path.join(REPO, 'src-tauri', 'src'))]) {
  const text = fs.readFileSync(f, 'utf8');
  const where = path.relative(REPO, f).split(path.sep).join('/');
  for (const m of text.matchAll(/\$\{DOCS\}\/([a-z0-9-]+)\.md(?:#([\w-]+))?/g)) add(m[1], m[2], where);
  for (const m of text.matchAll(/docs\/user-guide\/([a-z0-9-]+)\.md(?:#([\w-]+))?/g)) add(m[1], m[2], where);
}

const problems = [];
if (!fs.existsSync(DIST)) {
  console.error('check-anchors: dist/ not found. Run the build first.');
  process.exit(1);
}
if (!links.size) problems.push('found no user-guide links in the app source: has the pattern changed?');
for (const [key, where] of links) {
  const [slug, anchor] = key.split('#');
  const page = path.join(DIST, 'docs', slug === 'index' ? '' : slug, 'index.html');
  if (!fs.existsSync(page)) {
    problems.push(`${where}: docs/user-guide/${slug}.md is not a page on the site`);
    continue;
  }
  if (anchor && !fs.readFileSync(page, 'utf8').includes(`id="${anchor}"`)) {
    problems.push(`${where}: #${anchor} is not a heading on /docs/${slug}/`);
  }
}
// The About page opens the folder on GitHub; that folder shows README.md, which must exist.
if (!fs.existsSync(path.join(REPO, 'docs', 'user-guide', 'README.md'))) problems.push('docs/user-guide/README.md is missing');

if (problems.length) {
  console.error(`check-anchors: ${problems.length} problem(s)`);
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}
console.log(`check-anchors: ok (${links.size} links the app uses: ${[...links.keys()].join(', ')})`);
