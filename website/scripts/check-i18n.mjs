#!/usr/bin/env node
/**
 * Checks the landing page dictionaries: src/i18n/en.ts is the reference, and every other language file that
 * exists (src/i18n/<code>.ts) must have exactly its keys. Fails (exit 1) when a language file:
 *   - is not a site language (the codes are in src/data/docs-locales.mjs), or does not export a default object
 *   - misses a key of en, has a key en does not have, or has a value of another type
 *   - has an empty string, or an em dash (U+2014) anywhere
 *   - uses different {placeholders} or markup tags (<b>, <a:name>, ...) than the English string
 *   - has a meta.description longer than 160 characters (90 for Japanese and Chinese)
 *   - has an FAQ answer or question with markup (the FAQ is also the structured data, which is plain text)
 * The release one-liners (releases.oneLiners) are an open list: a language may translate only some versions
 * (the rest show English), but may not invent a version.
 * en.ts itself gets the same checks. A language without a file is not checked and has no pages.
 *
 * Staleness (a warning, never a failure): src/i18n/.en-hashes/<code>.json records a short hash of the English
 * text of every key as it was when a translator last went through that language. The check lists the keys whose
 * English changed (or that are new) since, so the translator knows what to re-read. `npm run i18n:stamp <code>`
 * (= `node scripts/check-i18n.mjs --stamp <code>`) rewrites the record once the language file is up to date;
 * it refuses to stamp a file that has problems. See I18N.md.
 *
 * Run by `npm run build` and `npm run check`. Needs Node 22.18 or newer (it imports the .ts files directly).
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { OTHER_LOCALES, descriptionLimit } from '../src/data/docs-locales.mjs';

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'i18n');
const STAMP_DIR = path.join(DIR, '.en-hashes');
/** Most keys listed per language in a staleness warning; the count is always complete. */
const WARN_LIST = 25;
const NOT_LOCALES = new Set(['index', 'types', 'en']);
/** Dictionary paths whose keys are open: a language may leave some out, but not add any. */
const OPEN_MAPS = new Set(['releases.oneLiners']);
/** Strings that must stay plain text (no markup): they are also used as JSON-LD text. */
const PLAIN = [/^faq\.items\[\d+\]\.[qa]$/];

const problems = [];
const fail = (where, msg) => problems.push(`${where}: ${msg}`);

/** Flatten to { path: value } for strings, with arrays as [i]. */
function flatten(value, prefix = '', out = new Map()) {
  if (Array.isArray(value)) value.forEach((v, i) => flatten(v, `${prefix}[${i}]`, out));
  else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) flatten(v, prefix ? `${prefix}.${k}` : k, out);
  else out.set(prefix, value);
  return out;
}

const tokens = (s) => ({
  vars: [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(','),
  tags: [...s.matchAll(/<\/?[a-zA-Z][^>]*>/g)].map((m) => m[0].replace(/\s+/g, '')).sort().join(' '),
});

/** Short hash of an English string, as recorded in the stamp files. */
const hashText = (s) => crypto.createHash('sha256').update(String(s).replace(/\r\n/g, '\n')).digest('hex').slice(0, 12);

const stampFile = (code) => path.join(STAMP_DIR, `${code}.json`);
/** { key: hash } of the English strings a language file has a key for (a release one-liner only if the language has it). */
function stampOf(flat, enFlat) {
  const out = {};
  for (const [p, v] of enFlat) if (typeof v === 'string' && flat.has(p)) out[p] = hashText(v);
  return out;
}

const inOpenMap = (p) => [...OPEN_MAPS].find((m) => p.startsWith(`${m}.`));

async function load(file) {
  const mod = await import(pathToFileURL(file).href);
  return mod.default ?? mod.en;
}

function checkOne(name, dict, enFlat, key) {
  const flat = flatten(dict);
  for (const [p, v] of enFlat) {
    if (inOpenMap(p)) continue;
    if (!flat.has(p)) fail(name, `missing key ${p}`);
    else if (typeof flat.get(p) !== typeof v) fail(name, `${p} should be a ${typeof v}`);
  }
  for (const [p, v] of flat) {
    const open = inOpenMap(p);
    if (open) {
      if (!enFlat.has(p)) fail(name, `${p} is a release that en.ts has no one-liner for`);
    } else if (!enFlat.has(p)) {
      fail(name, `extra key ${p} (not in en.ts)`);
      continue;
    }
    if (typeof v !== 'string') continue;
    if (v.trim() === '') fail(name, `${p} is empty`);
    if (v.includes('—')) fail(name, `${p} has an em dash`);
    const ref = enFlat.get(p);
    if (typeof ref === 'string' && key !== 'root') {
      const a = tokens(ref);
      const b = tokens(v);
      if (a.vars !== b.vars) fail(name, `${p} must use the placeholders {${a.vars.split(',').join('} {')}} like English (has {${b.vars.split(',').join('} {')}})`);
      if (a.tags !== b.tags) fail(name, `${p} must have the same markup as English (${a.tags || 'none'}), has ${b.tags || 'none'}`);
    }
    if (PLAIN.some((re) => re.test(p)) && /[<>]/.test(v)) fail(name, `${p} must be plain text (it is also structured data)`);
  }
  // The overlay's accessible names label landmarks (regions): two with the same name in a language fail axe's landmark-unique.
  const seenAria = new Map();
  for (const [p, v] of flat) {
    if (!p.startsWith('overlay.aria.') || typeof v !== 'string') continue;
    if (seenAria.has(v)) fail(name, `${p} has the same text as ${seenAria.get(v)}; the accessible names of the overlay must differ`);
    else seenAria.set(v, p);
  }
  const desc = dict?.meta?.description;
  if (typeof desc === 'string') {
    const limit = descriptionLimit(key);
    if ([...desc].length > limit) fail(name, `meta.description is ${[...desc].length} characters (limit ${limit})`);
  }
  return flat.size;
}

const en = await load(path.join(DIR, 'en.ts'));
const enFlat = flatten(en);
const summary = [];
const warnings = [];
const stampArg = process.argv.indexOf('--stamp');
const stampCode = stampArg > -1 ? process.argv[stampArg + 1] : null;
if (stampArg > -1 && !OTHER_LOCALES.includes(stampCode)) {
  console.error(`check-i18n --stamp: give a site language (${OTHER_LOCALES.join(', ')}), for example: npm run i18n:stamp de`);
  process.exit(1);
}
const flats = new Map();
const enCount = checkOne('en.ts', en, enFlat, 'root');
summary.push(`en ${enCount} strings`);

for (const file of fs.readdirSync(DIR).filter((f) => f.endsWith('.ts')).sort()) {
  const code = file.slice(0, -3);
  if (NOT_LOCALES.has(code)) continue;
  if (!OTHER_LOCALES.includes(code)) {
    fail(file, `"${code}" is not a site language (${OTHER_LOCALES.join(', ')}); the file name is the language code`);
    continue;
  }
  const dict = await load(path.join(DIR, file));
  if (!dict || typeof dict !== 'object') {
    fail(file, 'has no default export (export default <the dictionary>)');
    continue;
  }
  const n = checkOne(file, dict, enFlat, code);
  summary.push(`${code} ${n}`);
  flats.set(code, flatten(dict));

  // Staleness against the stamp (warnings only).
  const stampPath = stampFile(code);
  if (!fs.existsSync(stampPath)) {
    warnings.push(`${code}: no stamp yet; after a translator checked ${file} run: npm run i18n:stamp ${code}`);
    continue;
  }
  const stamped = JSON.parse(fs.readFileSync(stampPath, 'utf8'));
  const changed = [];
  const added = [];
  for (const [p, v] of enFlat) {
    if (typeof v !== 'string' || !flats.get(code).has(p)) continue;
    if (!(p in stamped)) added.push(p);
    else if (stamped[p] !== hashText(v)) changed.push(p);
  }
  if (changed.length || added.length) {
    const list = (label, keys) => keys.length ? `\n      ${label} (${keys.length}): ${keys.slice(0, WARN_LIST).join(', ')}${keys.length > WARN_LIST ? `, and ${keys.length - WARN_LIST} more` : ''}` : '';
    warnings.push(`${code}: English changed since the language was last stamped; re-read, then npm run i18n:stamp ${code}${list('English text changed', changed)}${list('new since the stamp', added)}`);
  }
}

if (problems.length) {
  console.error(`check-i18n: ${problems.length} problem${problems.length === 1 ? '' : 's'}\n${problems.map((p) => `  - ${p}`).join('\n')}`);
  process.exit(1);
}

if (stampCode) {
  if (!flats.has(stampCode)) {
    console.error(`check-i18n --stamp: src/i18n/${stampCode}.ts does not exist`);
    process.exit(1);
  }
  fs.mkdirSync(STAMP_DIR, { recursive: true });
  const stamp = stampOf(flats.get(stampCode), enFlat);
  fs.writeFileSync(stampFile(stampCode), `${JSON.stringify(stamp, null, 2)}\n`);
  console.log(`check-i18n: stamped ${stampCode} (${Object.keys(stamp).length} keys) in src/i18n/.en-hashes/${stampCode}.json`);
  process.exit(0);
}

console.log(`check-i18n: ok (${summary.join(', ')})`);
if (warnings.length) console.warn(`check-i18n: ${warnings.length} warning${warnings.length === 1 ? '' : 's'} (not a failure)\n${warnings.map((w) => `  - ${w}`).join('\n')}`);
