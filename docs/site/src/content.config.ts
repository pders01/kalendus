import { docsSchema } from '@astrojs/starlight/schema';
import { glob } from 'astro/loaders';
import { defineCollection } from 'astro:content';

export const collections = {
    docs: defineCollection({
        // Only top-level public guides. Never index internal notes or other project files.
        loader: glob({
            base: '..',
            pattern: ['*.md', 'site/src/content/docs/index.mdx'],
            generateId: ({ entry }) =>
                entry.endsWith('.mdx') ? 'index' : 'docs/' + entry.slice(0, -3),
        }),
        schema: docsSchema(),
    }),
};
