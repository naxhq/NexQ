import { getCollection } from 'astro:content';
import { OTHER_LOCALES } from '../data/docs-locales.mjs';
import { DOCS_HOME_ID } from '../data/docs-ids.mjs';

export interface LlmsDoc {
  /** 'getting-started', or 'index' for the docs home. */
  slug: string;
  title: string;
  description: string;
  /** Markdown, without the generated-file comment. */
  body: string;
}

/** The English docs in sidebar order (the sync script writes `sidebar.order` from docs-nav.mjs). */
export async function getDocs(): Promise<LlmsDoc[]> {
  const entries = await getCollection('docs', ({ id }) => !OTHER_LOCALES.some((k) => id === k || id.startsWith(`${k}/`)));
  return entries
    .sort((a, b) => (a.data.sidebar.order ?? 999) - (b.data.sidebar.order ?? 999))
    .map((e) => ({
      slug: e.id === DOCS_HOME_ID ? 'index' : e.id.replace(/^docs\//, ''),
      title: e.data.title,
      description: e.data.description ?? '',
      body: (e.body ?? '').replace(/<!--[\s\S]*?-->\n?/g, ''),
    }));
}

export const docUrl = (d: LlmsDoc, site: URL | undefined) =>
  new URL(d.slug === 'index' ? '/docs/' : `/docs/${d.slug}/`, site).href;
