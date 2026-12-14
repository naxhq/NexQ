import type { APIRoute } from 'astro';
import { getDocs, docUrl } from '../lib/llms';
import { REPO, SITE_DESCRIPTION } from '../data/site';

// /llms-full.txt: every English doc, one after the other, as markdown. Relative links are made absolute.
export const GET: APIRoute = async ({ site }) => {
  const docs = await getDocs();
  const origin = site!.origin;
  const out = [
    '# NexQ docs',
    '',
    `> ${SITE_DESCRIPTION}`,
    '',
    `The NexQ user guide in English, from ${new URL('/docs/', site).href}. Source: ${REPO}`,
    '',
    ...docs.flatMap((d) => [
      '---',
      '',
      `# ${d.title}`,
      '',
      `Page: ${docUrl(d, site)}`,
      '',
      d.body.replace(/\]\(\//g, `](${origin}/`).trim(),
      '',
    ]),
  ];
  return new Response(out.join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
