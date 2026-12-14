#!/usr/bin/env node
/**
 * Tests of the docs id helpers (src/data/docs-ids.mjs): the base id of a page and where the docs language picker
 * points. `node scripts/test-docs-ids.mjs` runs them; scripts/check-dist.mjs runs them too (so `npm run build` does).
 * The bug they guard against: the docs home id is `docs` (not `docs/index`), and a picker built on the wrong id sent
 * readers to the landing page.
 */
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { LOCALES } from '../src/data/docs-locales.mjs';
import { baseIdOf, docsUrl, localeOfId, docsPickerTargets, docsTranslatedKeys } from '../src/data/docs-ids.mjs';

export function runDocsIdTests() {
  // Base ids and URLs.
  assert.equal(baseIdOf('docs'), 'docs');
  assert.equal(baseIdOf('docs/getting-started'), 'docs/getting-started');
  assert.equal(baseIdOf('de/docs', 'de'), 'docs');
  assert.equal(baseIdOf('pt-br/docs/audio-setup', 'pt-br'), 'docs/audio-setup');
  assert.equal(baseIdOf('docs/audio-setup', undefined), 'docs/audio-setup');
  assert.equal(docsUrl('docs'), '/docs/');
  assert.equal(docsUrl('docs', 'root'), '/docs/');
  assert.equal(docsUrl('docs', 'de'), '/de/docs/');
  assert.equal(docsUrl('docs/getting-started', 'zh-cn'), '/zh-cn/docs/getting-started/');
  assert.equal(localeOfId('docs/calendar'), 'root');
  assert.equal(localeOfId('ja/docs'), 'ja');

  // The picker. Collection ids as Starlight names them: German translates the home and one page, French only a page.
  const ids = new Set(['docs', 'docs/getting-started', 'docs/calendar', 'de/docs', 'de/docs/getting-started', 'fr/docs/audio-setup']);
  assert.deepEqual([...docsTranslatedKeys(ids)], ['de', 'fr']);
  const landing = LOCALES.map((l) => l.key); // every language has a landing page
  const every = (baseId, current) => {
    const t = docsPickerTargets(ids, landing, baseId);
    assert.deepEqual(t.map((x) => x.key), landing, 'every language is listed, English first');
    for (const x of t) {
      assert.equal(x.href, docsUrl(baseId, x.key), `${x.key} points at the same page`);
      assert.ok(x.href.includes('/docs'), `${x.key} stays in the docs`);
    }
    assert.equal(t.find((x) => x.key === current).href, docsUrl(baseId, current), 'the current language points at this page');
  };
  every('docs', 'root'); //                    English docs home
  every('docs/calendar', 'root'); //           English page nobody translated
  every('docs/getting-started', 'de'); //      translated page
  every('docs', 'de'); //                      translated docs home
  every('docs/calendar', 'ja'); //             fallback page (English text under /ja/)
  // A language with no landing page but with a translated docs page is listed; one with neither is not.
  const onlyFr = docsPickerTargets(ids, ['root'], 'docs/audio-setup');
  assert.deepEqual(onlyFr.map((x) => x.key), ['root', 'de', 'fr']);
  assert.equal(onlyFr.find((x) => x.key === 'fr').href, '/fr/docs/audio-setup/');
  assert.equal(onlyFr.find((x) => x.key === 'de').href, '/de/docs/audio-setup/');
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  runDocsIdTests();
  console.log('test-docs-ids: ok');
}
