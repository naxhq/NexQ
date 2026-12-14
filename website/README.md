# NexQ website

Static marketing site for NexQ. Astro 7, Tailwind 4 (Vite plugin), no client framework.
Deployed to https://getnexq.com/ (GitHub Pages with a custom domain, DNS on Cloudflare) by `.github/workflows/deploy-website.yml`.

## Run it

```bash
cd website
npm ci
npm run dev        # http://localhost:4321/
npm run build      # i18n check, astro build, then the dist checks; static output in dist/
npm run preview
```

## Structure

```
src/
  pages/guides/            how-to pages, one question each; the list is data/guides.ts, the shell layouts/Guide.astro
  pages/index.astro        page order: Navbar, Hero (hero + "The call" as one stage), Workspaces, YourAI, AfterCall,
                           MadeFor, Privacy, Releases, Download, Compare, FAQ, FinalCTA, Footer
  layouts/Layout.astro     head, OG/Twitter, JSON-LD, font preload, reveal-on-scroll helper
  components/              one file per section, plus Navbar, Footer, Icon, Wave
  components/overlay/      the overlay recreation: Overlay, BeatFrame, content.ts, overlay.css, stage.css
  scripts/                 small vanilla TS modules, one per interactive part (callDemo.ts is the demo)
  docs/                    the Starlight overrides for /docs/ (header, footer, route middleware)
  content/docs/            GENERATED from docs/user-guide/ by scripts/sync-docs.mjs, gitignored
  i18n/                    ALL visible copy: en.ts (the reference) and one file per language (de es fr ja pt-br ru zh-cn),
                           including the FAQ and the release one-liners (see "Languages")
  data/site.ts             facts only: links, counts, hotkeys, provider lists (see below)
  data/releases.ts         build-time release data
  styles/global.css        tokens, fonts, shared classes (read the comments at the top)
```

Each section is a `<section id=... aria-labelledby=...>`. The ids are in `SECTION` in `site.ts`.

## Languages

All visible copy lives in `src/i18n/en.ts` (the reference) and one file per language next to it (FAQ, release one-liners and the sample call included); components read it with `i18n(Astro.url)`. Facts stay in `data/site.ts`. The docs have one translated markdown file per language and page, under `docs/user-guide/i18n/<code>/`. A language is public only once its files exist.

`npm run check:i18n` (also the first step of `npm run build` and `npm run check`) fails on missing or extra keys, changed placeholders or markup, empty strings, em dashes and long descriptions, and only warns about translations whose English text changed since the language was last stamped. Never run `npx astro build` on its own: it skips these checks. How to add a language, update copy, stamp, the docs hash helper, the release checklist and the rules: `I18N.md`.

## Docs (/docs/)

Astro Starlight, inside this project, built from `docs/user-guide/*.md`. That folder stays the source (plain GitHub markdown, the app links to its anchors); never edit `src/content/docs/`.

- `scripts/sync-docs.mjs` copies the guide into `src/content/docs/`, adds the frontmatter (title from the H1, description from the first paragraph, `editUrl` to the real file on GitHub) and rewrites relative links. `astro.config.mjs` runs it on every load, so `npm run dev`, `check` and `build` always see the current guide. `README.md` in the folder is the docs home.
- A new guide must be added to a group in `src/data/docs-nav.mjs` (the sync fails otherwise), with a short sidebar name in `DOC_LABELS`. That list feeds the sidebar, the page order and `llms.txt`.
- Translations go in `docs/user-guide/i18n/<code>/<same file name>.md` (codes in `src/data/docs-locales.mjs`). Write links exactly as in English. A page with no translation still builds, showing English with Starlight's notice, but is `noindex`, has no canonical or hreflang and is kept out of the sitemap (`src/docs/routeMiddleware.ts`, `isFallbackDocsPage` in `astro.config.mjs`).
- Look: `src/styles/docs.css` maps the site's tokens (`tokens.css`, shared with `global.css`) onto Starlight's variables. Dark only. Header, footer and phone menu are overridden in `src/docs/`.
- `npm run build` ends with `scripts/check-dist.mjs` (no em dash in any built page, meta descriptions, internal links and anchors, fallback pages noindex and out of the sitemap, hreflang) and `scripts/check-anchors.mjs` (every user-guide anchor the app links to exists). `/llms.txt` and `/llms-full.txt` are generated from the English docs.

## The call stage

`Hero.astro` renders the hero and the "Scroll the call" beats (`#call`) as one stage (`overlay/stage.css`):
one grid with a single overlay that stays pinned beside the text (CSS `position: sticky`, no
scroll-jacking) from the first word to the last beat. Under 900px it is one column.

- The words of the sample conversation (Dana, a design hiring call) are in `src/i18n/en.ts` (`overlay.convo`); `components/overlay/content.ts` holds its structure: the hero lines, the beat lines a to e, the answers and the times each moment shows. `AfterCall.astro`
  tells the same interview from the other side, so keep the two in step.
- `scripts/callDemo.ts` is the state machine: the hero plays its opening once and holds on the question
  card, a click on Assist streams the answer, and each beat (a both sides, b question caught, c one
  key, d what it knows, e hide from screen share) changes one thing in the overlay. One rAF loop, paused
  offscreen and in a hidden tab. Without JS, or with reduced motion, every beat shows its final state.
- Phones (and no JS) get a still of each beat (`BeatFrame.astro`) next to its text. The hero CTA names
  your system from 640px up, and on phones reads "Get it for Windows or Mac" and jumps to Download.

## Workspaces and screenshots

`Workspaces.astro` (`#workspaces`) is the one place the site uses real screenshots of the app (the rest is recreated markup). They live in `public/screenshots/v3/` as WebP under 120 KB each, taken from the app's own frontend with a mocked backend and invented data (Acme, Priya), never from a real install or real meetings. Every claim in that section and in the 3.0 guides is traced to `docs/user-guide/` or the app source in the comment at the top of the file.

## Where facts live

`src/data/site.ts` is the single source for links, provider lists, counts, hotkeys and scenarios. The words around them, the FAQ and the release one-liners are in `src/i18n/<code>.ts`. Every claim must be traceable to `CHANGELOG.md`,
`README.md`, `docs/user-guide/` or the app source. The FAQ array (`faq.items` in each language file) feeds both the visible FAQ and
the FAQPage JSON-LD, so they cannot drift apart. Meta descriptions over 160 characters (90 for Japanese and Chinese) fail the build.

## Releases and the waveform

Nothing about versions is typed by hand.

- `CURRENT_VERSION` comes from the root `package.json`.
- `RELEASES` is parsed from the root `CHANGELOG.md` with the app's own `parseChangelog`
  (`src/lib/releaseNotes.mjs`). It keeps versions from 2.22.0 on that have new features, drops
  entries scoped `website`, `deps` or `release`, and lists newest first. `releases.oneLiners` in
  `src/i18n/en.ts` (and each language file) can override a release's summary, keyed by version ("2.41.0"). A one-liner for a version newer than the
  newest changelog entry is allowed (it waits unused until `CHANGELOG.md` has that release), so it can be written before the release.
- `waveFor(version)` imports the app's own `releaseWave()` (`src/lib/releaseWave.mjs`), so the site
  shows the same shape as the update dialog and the installer. Seed it with the full version
  string. `Wave.astro` renders it as static, labelled markup; sections move a `--progress`
  custom property (0 to 1) to play it. Bar heights never animate.

The workflow redeploys when `CHANGELOG.md`, `package.json` or those two `.mjs` files change.

## Design rules

Dark only, using the app's own palette (`src/index.css`, `.dark`). Colour carries meaning:
blue is for actions, green is you, orange is them, amber is translation, red is recording.
Type is Schibsted Grotesk and Martian Mono, self-hosted (no third-party requests). Motion uses one
spring curve, never bounces, and respects `prefers-reduced-motion`; the page also works without JS.

Banned, because they read as a template: bento or three-card grids, gradient text, glowing orbs,
aurora, grain, glass (except the overlay mock), count-up numbers, logo walls, marquees, typewriter
headlines, sparkles, cursor spotlights, tilt cards, magnetic buttons, an italic serif word in a sans
headline, uppercase mono eyebrows, fake Zoom or Teams chrome, stock faces, scroll-jacking.

Copy is plain and human: short sentences, no em dashes, no "seamless" or "AI-powered" filler.

## Evidence

The local harness lives in `.agent-logs/website/tools/` (local-only, excluded from git; run `node .agent-logs/website/tools/evidence.mjs <roundN>` from the repo root). It builds the site and writes `.agent-logs/website/<roundN>/`:

- Lighthouse, mobile (three runs, median) and desktop, against the budgets in `owner-decisions.md`.
- axe-core at 1280 and 360 widths (no serious or critical findings).
- Screenshots at 360, 768, 1280 and 1440, plus reduced motion, no JavaScript, `prefers-contrast: more` and forced colours.
- Keyboard walkthrough, text contrast table, console errors, and a byte report (JavaScript and fonts, gzipped).
- A claims trace per section author (`claims-*.md`): every fact on the page, with its source file and line.

## Commits

Use `docs(website): ...` so a site change never bumps the app version.

## After a release

The site redeploys on its own when a release changes `CHANGELOG.md` (or `docs/user-guide/**` changes), so new versions appear in the release timeline. Everything else is written by hand. After each release, decide what else to update: the timeline one-liner (`releases.oneLiners` in `src/i18n/en.ts` and all 7 language files, see `I18N.md`) always, other sections only for prominent features or fixes. Changes you decide to hold go in `docs/website-pending.md` and are offered again with the next release.
