import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import starlight from '@astrojs/starlight';
import { satteri } from '@astrojs/markdown-satteri';
import tailwindcss from '@tailwindcss/vite';
import { syncDocs } from './scripts/sync-docs.mjs';
import { STARLIGHT_LOCALES, SITEMAP_LOCALES, OTHER_LOCALES } from './src/data/docs-locales.mjs';
import { DOC_GROUPS, OVERVIEW, GUIDES_GROUP } from './src/data/docs-nav.mjs';
import { GUIDES } from './src/data/guides.ts';
import { GUIDE_DATES } from './src/data/guide-dates.ts';
import { RELEASES } from './src/data/releases.ts';

// The docs are written once, in docs/user-guide/ (plain GitHub markdown). Copy them into the
// Starlight content folder every time the config loads (dev, check and build), so no command
// can run against a stale or missing copy. `npm run sync` does the same by hand.
const { translated } = syncDocs();

/**
 * A /<locale>/docs/... page the build makes only because Starlight shows the English text under
 * every language (the "fallback" pages). They carry noindex and stay out of the sitemap.
 */
function isFallbackDocsPage(href) {
  const m = /^\/([a-z]{2}(?:-[a-z]{2})?)\/docs(?:\/(.*?))?\/?$/.exec(new URL(href).pathname);
  if (!m || !OTHER_LOCALES.includes(m[1])) return false;
  return !translated[m[1]].includes(m[2] || 'index');
}

// Deployed to GitHub Pages on its own domain (naxhq.github.io/NexQ redirects there).
export default defineConfig({
  site: 'https://getnexq.com',
  base: '/',
  output: 'static',
  // Astro 7 defaults to 'jsx', which strips whitespace between inline elements.
  // Keep the previous HTML compression so text spacing renders exactly as before.
  compressHTML: true,
  // `--` must never turn into a dash in the docs (the site writes no em dashes at all).
  // `headingAttributes`: a heading may end in `{#some-id}` (translations do, so every language keeps the
  // English anchor, e.g. `## Echo-Unterdrückung {#echo-cancellation}`). Satteri then uses it as the heading's
  // id and drops it from the text, which also feeds Starlight's table of contents. Only headings: the broader
  // `attributes` feature would also turn `{...}` after inline text or at the end of paragraphs into attributes.
  // sync-docs.mjs checks the ids (shape, unique per page) so a typo fails early.
  markdown: { processor: satteri({ features: { smartPunctuation: false, headingAttributes: true } }) },
  integrations: [
    starlight({
      title: 'NexQ',
      description: 'The NexQ user guide: set up audio and AI, run a meeting, and use your notes, in your own language.',
      // The 404 page is the site's own (src/pages/404.astro).
      disable404Route: true,
      defaultLocale: 'root',
      locales: STARLIGHT_LOCALES,
      favicon: '/favicon.png',
      credits: false,
      lastUpdated: false,
      // Every page sets its own `editUrl` (the source file in docs/user-guide/); this is the fallback.
      editLink: { baseUrl: 'https://github.com/naxhq/NexQ/edit/main/' },
      tableOfContents: { minHeadingLevel: 2, maxHeadingLevel: 3 },
      sidebar: [
        { slug: 'docs', label: OVERVIEW.label, translations: OVERVIEW.translations },
        ...DOC_GROUPS.map((g) => ({
          label: g.label,
          translations: g.translations,
          items: g.slugs.map((s) => ({ slug: `docs/${s}` })),
        })),
        {
          label: GUIDES_GROUP.label,
          translations: GUIDES_GROUP.translations,
          items: GUIDES.map((g) => ({ label: g.label, link: `/guides/${g.slug}/` })),
        },
      ],
      customCss: ['./src/styles/docs.css'],
      components: {
        Head: './src/docs/Head.astro',
        Header: './src/docs/Header.astro',
        Footer: './src/docs/Footer.astro',
        Sidebar: './src/docs/Sidebar.astro',
        PageTitle: './src/docs/PageTitle.astro',
        PageSidebar: './src/docs/PageSidebar.astro',
        FallbackContentNotice: './src/docs/FallbackContentNotice.astro',
        MobileMenuFooter: './src/docs/MobileMenuFooter.astro',
        // Dark only, like the site: no theme picker, and nothing that reads a stored theme.
        ThemeSelect: './src/docs/Empty.astro',
        ThemeProvider: './src/docs/Empty.astro',
        SocialIcons: './src/docs/Empty.astro',
      },
      routeMiddleware: './src/docs/routeMiddleware.ts',
      expressiveCode: {
        themes: ['github-dark'],
        useStarlightUiThemeColors: true,
        styleOverrides: { borderRadius: '0.75rem' },
      },
      head: [
        { tag: 'meta', attrs: { name: 'theme-color', content: '#080c16' } },
        { tag: 'meta', attrs: { name: 'color-scheme', content: 'dark' } },
        { tag: 'meta', attrs: { property: 'og:image', content: 'https://getnexq.com/og-guides.jpg' } },
        { tag: 'meta', attrs: { property: 'og:image:width', content: '1200' } },
        { tag: 'meta', attrs: { property: 'og:image:height', content: '630' } },
        { tag: 'meta', attrs: { name: 'twitter:image', content: 'https://getnexq.com/og-guides.jpg' } },
        { tag: 'link', attrs: { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' } },
      ],
    }),
    sitemap({
      i18n: { defaultLocale: 'en', locales: SITEMAP_LOCALES },
      filter: (page) => !isFallbackDocsPage(page),
      // lastmod only where the date is known for sure: a guide (data/guide-dates.ts), the guides index (the newest
      // guide) and the home pages (the newest release). Docs pages get none: the deploy checks out one commit, so
      // git cannot say when a page changed, and a made-up date teaches crawlers to ignore the field.
      serialize(item) {
        const path = new URL(item.url).pathname;
        const guide = /^\/guides\/([^/]+)\/$/.exec(path);
        let date;
        if (guide) date = GUIDE_DATES[guide[1]]?.modified;
        else if (path === '/guides/') date = Object.values(GUIDE_DATES).map((d) => d.modified).sort().at(-1);
        else if (path === '/' || /^\/[a-z]{2}(?:-[a-z]{2})?\/$/.test(path)) date = RELEASES[0]?.date ?? undefined;
        if (date) item.lastmod = new Date(`${date}T00:00:00Z`).toISOString();
        return item;
      },
    }),
  ],
  vite: {
    plugins: [tailwindcss()],
    // Tailwind runs as a Vite plugin. An inline (empty) PostCSS config stops Vite from
    // picking up the desktop app's postcss.config.js (Tailwind 3) in the repo root.
    css: { postcss: {} },
    // The site imports the app's own release helpers (../src/lib/*.mjs) and reads the
    // root CHANGELOG.md and package.json, so the dev server may serve files above website/.
    server: { fs: { allow: ['..'] } },
  },
});
