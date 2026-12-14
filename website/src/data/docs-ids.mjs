/**
 * Docs page ids, in ONE place. Starlight names a page after its file without the trailing `index`:
 *
 *   docs/user-guide/getting-started.md  ->  id `docs/getting-started`      URL /docs/getting-started/
 *   docs/user-guide/README.md (home)    ->  id `docs`                      URL /docs/
 *   a German translation of either      ->  `de/docs/getting-started`, `de/docs`
 *
 * The "base id" is the id without its language folder. Never write `docs/index`: it is not an id, and comparing with
 * it is what once sent the docs language picker to the landing page. Plain .mjs so the build checks can import it.
 */
import { LOCALES, OTHER_LOCALES } from './docs-locales.mjs';

/** The base id of the docs home. */
export const DOCS_HOME_ID = 'docs';

/** A collection id without its language folder ("de/docs/getting-started" -> "docs/getting-started"). */
export function baseIdOf(id, locale) {
  return locale && id.startsWith(`${locale}/`) ? id.slice(locale.length + 1) : id;
}

/** The URL of a page in a language ('root' = English): ("docs", "de") -> "/de/docs/". */
export function docsUrl(baseId, key = 'root') {
  return `${key === 'root' ? '' : `/${key}`}/${baseId}/`;
}

/** The language of a collection id ('root' for English). */
export function localeOfId(id) {
  const first = id.split('/')[0];
  return OTHER_LOCALES.includes(first) ? first : 'root';
}

/** The languages (other than English) that have at least one translated docs page. `ids` are the docs collection ids. */
export function docsTranslatedKeys(ids) {
  const have = new Set([...ids].map(localeOfId));
  return OTHER_LOCALES.filter((k) => have.has(k));
}

/**
 * The docs language picker: English, then every language that has a landing page (`landingKeys`) or a translated docs
 * page. Each points at the SAME page in that language: its translation if there is one, else the page Starlight builds
 * there with the English text (a "fallback"). So the target never depends on which pages are translated, the picker
 * never leaves the docs, and the current language points at this page. `baseId`: the page's base id ("docs" = home).
 */
export function docsPickerTargets(ids, landingKeys, baseId) {
  const translated = new Set(docsTranslatedKeys(ids));
  return LOCALES.filter((l) => l.key === 'root' || landingKeys.includes(l.key) || translated.has(l.key)).map((l) => ({
    key: l.key,
    href: docsUrl(baseId, l.key),
  }));
}
