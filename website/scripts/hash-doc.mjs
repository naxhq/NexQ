#!/usr/bin/env node
/**
 * The hash a translation records as `sourceHash` in its frontmatter: the first 12 hex characters of the
 * sha256 of the English page it was translated from (BOM removed, line endings as LF).
 *
 *   node website/scripts/hash-doc.mjs getting-started          # a doc name
 *   node website/scripts/hash-doc.mjs docs/user-guide/audio-setup.md   # or a path
 *   node website/scripts/hash-doc.mjs README                   # the docs home
 *
 * Put the printed value in the translation's frontmatter (see website/I18N.md). When the English page
 * changes the value changes, and the translated page shows a "the English page changed" notice until
 * the translation is checked and its hash updated.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

/** Hash of an English doc's text. */
export function hashDoc(text) {
  const normal = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  return crypto.createHash('sha256').update(normal).digest('hex').slice(0, 12);
}

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = process.argv[2];
  if (!arg) {
    console.error('usage: node website/scripts/hash-doc.mjs <doc name or path to the English .md>');
    process.exit(1);
  }
  const guide = (name) => path.join(REPO_ROOT, 'docs', 'user-guide', name.endsWith('.md') ? name : `${name}.md`);
  const file = [path.resolve(arg), guide(arg), guide(path.basename(arg))].find((f) => fs.existsSync(f) && fs.statSync(f).isFile());
  if (!file) {
    console.error(`hash-doc: no English doc "${arg}" (looked in docs/user-guide/)`);
    process.exit(1);
  }
  console.log(hashDoc(fs.readFileSync(file, 'utf8')));
}
