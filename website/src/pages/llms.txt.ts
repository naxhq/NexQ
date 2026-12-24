import type { APIRoute } from 'astro';
import { getDocs, docUrl } from '../lib/llms';
import { REPO, SITE_DESCRIPTION, COUNTS, RELEASES_LATEST } from '../data/site';
import { CURRENT_VERSION } from '../data/releases';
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
    // Facts for quoting. Each one is in README.md ("Quick start", "Privacy", "Providers"); counts and version come from the same data as the home page.
    '## Facts',
    '',
    `- Current version: ${CURRENT_VERSION} (${RELEASES_LATEST}).`,
    '- Platforms: Windows 10 and 11 (x64); macOS 12.3 or later on Apple Silicon (beta, macOS 14.2 or later for system audio); Linux x86_64 (beta, glibc 2.39 or newer, PipeWire for the other side of the call). Intel Macs are not supported.',
    '- Not on Linux yet: listening to one app only. Reading text from the screen needs Tesseract, and what meeting detection notices in a browser depends on the desktop. Hide from screen share works on KDE Plasma 6.6 or later (Wayland).',
    '- Price and license: free, MIT license, no account, no usage caps, no telemetry. No bot joins the call.',
    '- Local first: a new install transcribes both sides with Parakeet on your own PC and sends no audio or text online until you pick an online speech or AI provider. Data stays in the app data folder; API keys go to the OS credential store.',
    `- Providers you choose from: ${COUNTS.stt} speech-to-text engines, ${COUNTS.llm} LLM providers (including Ollama, LM Studio and your Claude or ChatGPT subscription) and ${COUNTS.translation} translation providers.`,
    '- Use it responsibly: tell the others on the call that you transcribe and get consent where the law asks; some interviews, exams and workplaces forbid AI help. Hide from screen share is off by default and does not make NexQ undetectable.',
    '- Installers: the Windows installer is not code signed and the Mac beta is not notarized.',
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
