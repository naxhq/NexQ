import type { APIRoute } from 'astro';
import { getDocs, docUrl } from '../lib/llms';
import { REPO, SITE_DESCRIPTION } from '../data/site';
import { GUIDES } from '../data/guides';
import { DOC_GROUPS, GUIDES_GROUP } from '../data/docs-nav.mjs';

// /llms.txt (https://llmstxt.org): what NexQ is and where its English docs are, for AI tools.
export const GET: APIRoute = async ({ site }) => {
  const docs = await getDocs();
  const bySlug = new Map(docs.map((d) => [d.slug, d]));
  const line = (d: (typeof docs)[number]) => `- [${d.title}](${docUrl(d, site)}): ${d.description}`;

  const out = [
    '# NexQ',
    '',
    `> ${SITE_DESCRIPTION}`,
    '',
    'NexQ is an open-source meeting assistant and interview copilot for Windows, Mac and Linux. It hears both sides of a call, catches the questions you are asked and answers from your own notes and documents. You choose the speech and AI providers, local or cloud, and no bot joins the call.',
    '',
    `Source code and releases: ${REPO}`,
    `Website: ${site?.href}`,
    '',
    '## Docs',
    '',
    ...(bySlug.has('index') ? [line(bySlug.get('index')!), ''] : []),
    ...DOC_GROUPS.flatMap((g) => [
      `### ${g.label}`,
      '',
      ...g.slugs.flatMap((s) => (bySlug.has(s) ? [line(bySlug.get(s)!)] : [])),
      '',
    ]),
    `## ${GUIDES_GROUP.label}`,
    '',
    ...GUIDES.map((g) => `- [${g.label}](${new URL(`/guides/${g.slug}/`, site).href}): ${g.description}`),
    '',
    '## Optional',
    '',
    `- [All the docs in one file](${new URL('/llms-full.txt', site).href}): the English docs as markdown`,
    `- [Changelog](${REPO}/blob/main/CHANGELOG.md)`,
    '',
  ];
  return new Response(out.join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
