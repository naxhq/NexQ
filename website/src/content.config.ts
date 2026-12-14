import { defineCollection } from 'astro:content';
import { z } from 'astro/zod';
import { docsLoader } from '@astrojs/starlight/loaders';
import { docsSchema } from '@astrojs/starlight/schema';

// src/content/docs/ is generated from docs/user-guide/ by scripts/sync-docs.mjs.
export const collections = {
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
