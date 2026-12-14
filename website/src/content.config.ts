import { defineCollection } from 'astro:content';
import { z } from 'astro/zod';
import { docsLoader, i18nLoader } from '@astrojs/starlight/loaders';
import { docsSchema, i18nSchema } from '@astrojs/starlight/schema';

// src/content/docs/ is generated from docs/user-guide/ by scripts/sync-docs.mjs.
// src/content/i18n/<lang>.json overrides Starlight's own words (the notice on a page that is not translated, ...).
// Starlight's German speaks to the reader as "du"; the site says "Sie" (src/content/i18n/de.json).
export const collections = {
  i18n: defineCollection({ loader: i18nLoader(), schema: i18nSchema() }),
  docs: defineCollection({
    loader: docsLoader(),
    schema: docsSchema({
      extend: z.object({
        /** The repo path of the markdown this page was generated from. */
        source: z.string().optional(),
        /** Hash of the English source a translation was made from (stale translations show a notice). */
        sourceHash: z.string().optional(),
        /** Hash of the English page now (computed by the sync). A translation whose sourceHash differs is stale. */
        englishHash: z.string().optional(),
      }),
    }),
  }),
};
