#!/usr/bin/env node
/**
 * Starts a language: copies src/i18n/en.ts to src/i18n/<code>.ts, typed against the English shape, ready to be
 * translated string by string (website/I18N.md). The language goes live (its home page is built) as soon as the
 * file exists, so only commit it when the translation is done and `npm run check:i18n` passes.
 *
 *   node scripts/new-locale.mjs de        (codes: de es fr ja pt-br ru zh-cn)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { OTHER_LOCALES } from '../src/data/docs-locales.mjs';

const code = process.argv[2];
if (!OTHER_LOCALES.includes(code)) {
  console.error(`usage: node scripts/new-locale.mjs <${OTHER_LOCALES.join('|')}>`);
  process.exit(1);
}
const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'i18n');
const target = path.join(dir, `${code}.ts`);
if (fs.existsSync(target)) {
  console.error(`src/i18n/${code}.ts already exists`);
  process.exit(1);
}
const name = code.replace(/-(\w)/g, (_, c) => c.toUpperCase());
const text = fs
  .readFileSync(path.join(dir, 'en.ts'), 'utf8')
  .replace(/^\/\/ The English copy[\s\S]*?\n\n/, `// ${code}: the landing page copy in this language. Same keys as en.ts (the reference); see website/I18N.md for the rules.\n// Translate the VALUES only. Keep {placeholders} and <b>/<a:name> markup as in English. No em dashes.\nimport type { Dict } from './types';\n\n`)
  .replace(/^export const en = \{/m, `const ${name}: Dict = {`)
  .replace(/^export default en;/m, `export default ${name};`);
fs.writeFileSync(target, text);
console.log(`created src/i18n/${code}.ts (${text.split('\n').length} lines). Translate it, then: npm run check:i18n`);
