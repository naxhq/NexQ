// Release data, built at build time from the repo itself so the site cannot go stale:
//   - RELEASES    : parsed from the root CHANGELOG.md with the app's own parser
//   - CURRENT_VERSION : the root package.json version
//   - waveFor()   : the app's own release waveform (src/lib/releaseWave.mjs, imported, not copied)
// This module reads files, so only import it from .astro frontmatter or other build-time code,
// never from a client <script>.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseChangelog, formatReleaseDate } from '../../../src/lib/releaseNotes.mjs';
import { releaseWave } from '../../../src/lib/releaseWave.mjs';
import { en } from '../i18n/en';
import type { Dict } from '../i18n/types';

const RELEASE_ONELINERS: Record<string, string> = en.releases.oneLiners;

export interface ReleaseEntry {
  /** Full version, e.g. "2.41.0". Also the key into the dictionary's releases.oneLiners. */
  version: string;
  /** ISO date, e.g. "2026-11-20", or null if the changelog has none. */
  date: string | null;
  /** Readable date, e.g. "Nov 20, 2026". */
  dateLabel: string | null;
  /** The feature lines for this release, cleaned for readers (no scope, links or hashes). */
  items: string[];
  /** The English hand-written one-liner (releases.oneLiners in i18n/en.ts), if there is one. Use oneLinerOf() for the page's language. */
  oneLiner?: string;
}

/**
 * Text from CHANGELOG.md that the timeline shows must never carry an em dash: the site writes none, and the
 * build checks the finished pages for them, so a changelog line written elsewhere must not break a deploy.
 * The first dash becomes a colon (it usually introduces an explanation), later ones, or one that follows a colon, a comma.
 *
 *   plainChangelogText('Fast — and quiet')       === 'Fast: and quiet'
 *   plainChangelogText('Note: a — b — c')        === 'Note: a, b, c'
 *   plainChangelogText('Done —')                 === 'Done'
 */
export function plainChangelogText(text: string): string {
  if (!text.includes('\u2014')) return text;
  let colonUsed = text.slice(0, text.indexOf('\u2014')).includes(':');
  const out = text.replace(/\s*\u2014\s*/g, () => {
    const sep = colonUsed ? ', ' : ': ';
    colonUsed = true;
    return sep;
  });
  return out.replace(/[:,]\s*$/, '');
}
for (const [input, want] of [
  ['Fast \u2014 and quiet', 'Fast: and quiet'],
  ['Note: a \u2014 b \u2014 c', 'Note: a, b, c'],
  ['Done \u2014', 'Done'],
] as const) {
  if (plainChangelogText(input) !== want) throw new Error(`releases.ts: plainChangelogText(${JSON.stringify(input)}) gave ${JSON.stringify(plainChangelogText(input))}`);
}

/** Oldest version the timeline shows. */
const FIRST_VERSION = [2, 22, 0];
/** Changelog scopes that are about the site or housekeeping, not the product. */
const HIDDEN_SCOPE = /^\*\s+\*\*(website|deps|release)(\([^)]*\))?:\*\*/;

/**
 * Find the repo root. Astro bundles page code into dist/, so import.meta.url is not a
 * reliable anchor; try the working directory first (`npx astro build` runs in website/),
 * then the source location.
 */
function findRepoRoot(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [path.resolve(process.cwd(), '..'), process.cwd(), path.resolve(here, '../../..')];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'CHANGELOG.md')) && fs.existsSync(path.join(dir, 'package.json'))) {
      return dir;
    }
  }
  throw new Error(`NexQ repo root not found (looked in: ${candidates.join(', ')})`);
}

const ROOT = findRepoRoot();

function atLeastFirst(version: string): boolean {
  const parts = version.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    if ((parts[i] ?? 0) !== FIRST_VERSION[i]) return (parts[i] ?? 0) > FIRST_VERSION[i];
  }
  return true;
}

function loadReleases(): ReleaseEntry[] {
  const markdown = fs
    .readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8')
    .split(/\r?\n/)
    .filter((line) => !HIDDEN_SCOPE.test(line))
    .join('\n');

  const out: ReleaseEntry[] = [];
  for (const release of parseChangelog(markdown)) {
    if (!atLeastFirst(release.version)) continue;
    const items: string[] = release.sections.find((s: { title: string }) => s.title === 'New')?.items ?? [];
    if (items.length === 0) continue;
    out.push({
      version: release.version,
      date: release.date,
      dateLabel: formatReleaseDate(release.date),
      items: items.map(plainChangelogText),
      oneLiner: RELEASE_ONELINERS[release.version],
    });
  }
  return out; // the changelog is already newest first
}

/** Releases with new features since 2.22.0, newest first. */
export const RELEASES: ReleaseEntry[] = loadReleases();

/** Version of the app today (root package.json), e.g. "2.41.2". */
export const CURRENT_VERSION: string = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'),
).version;

// Build-time checks: a stale or mistyped data file should fail the build, not ship a wrong page.
const minor = (v: string) => v.split('.').slice(0, 2).join('.');
if (RELEASES.length === 0) {
  throw new Error('releases.ts: no releases parsed from CHANGELOG.md (is the format still "## [x.y.z]" with a "New" section?)');
}
const newestListed = RELEASES[0].version.split('.').map(Number);
const isNewer = (v: string) => {
  const p = v.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((p[i] ?? 0) !== (newestListed[i] ?? 0)) return (p[i] ?? 0) > (newestListed[i] ?? 0);
  return false;
};
for (const key of Object.keys(RELEASE_ONELINERS)) {
  // A one-liner for the next release can be written before it ships: it stays unused until CHANGELOG.md has that version.
  if (isNewer(key)) continue;
  if (!RELEASES.some((r) => r.version === key)) {
    throw new Error(`releases.ts: releases.oneLiners has "${key}" but CHANGELOG.md has no such release with new features. Fix or remove it in releases.oneLiners (i18n/en.ts).`);
  }
}
if (minor(RELEASES[0].version) !== minor(CURRENT_VERSION)) {
  throw new Error(
    `releases.ts: the newest release with features is v${RELEASES[0].version}, but package.json is v${CURRENT_VERSION}. The timeline would not show the current minor release.`,
  );
}

/**
 * The release's waveform: bar heights 0..1, the same shape the app's update dialog and
 * installer show for that version. Seed with the full version string ("2.41.2").
 */
export function waveFor(version: string, count = 72): number[] {
  return releaseWave(version, count);
}

/**
 * The release's one-liner in the page's language (`t` is the page dictionary, see i18n()). A version a language has not
 * translated falls back to the English line; a release with no one-liner at all returns undefined (the timeline then
 * leads with its first changelog line).
 */
export function oneLinerOf(release: Pick<ReleaseEntry, 'version'>, t: Dict): string | undefined {
  return t.releases.oneLiners[release.version] ?? RELEASE_ONELINERS[release.version];
}

/**
 * True when a page in another language shows this release's text in English: the one-liner is not translated (so
 * oneLinerOf() falls back to the English line, or the page leads with the English changelog line). The changelog
 * lines under a release are always English. The page marks such text lang="en".
 */
export function oneLinerIsEnglish(release: Pick<ReleaseEntry, 'version'>, t: Dict, lang: string): boolean {
  return lang !== 'en' && !(release.version in t.releases.oneLiners);
}

/**
 * A release date in the page's language: "Nov 20, 2026" in English, "11月20日" short in Japanese.
 * `iso` is the changelog's "2026-11-20"; `short` leaves the year out.
 */
export function releaseDateIn(iso: string | null, lang: string, short = false): string | null {
  if (!iso) return null;
  const [year, month, day] = iso.split('-').map(Number);
  if (!year || !month || !day) return null;
  return new Intl.DateTimeFormat(lang, {
    month: 'short',
    day: 'numeric',
    ...(short ? {} : { year: 'numeric' }),
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, day)));
}
