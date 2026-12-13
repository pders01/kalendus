import { readdirSync } from 'node:fs';

import { expect } from 'chai';

const docs = new URL('../../../docs/', import.meta.url);
let base: string;
let sidebar: { label: string; items: string[] }[];
let guideLink: (url: string) => string;

describe('documentation navigation', () => {
    before(async () => {
        ({ base, sidebar, guideLink } = await import(new URL('site/site.mjs', docs).href));
    });

    it('includes every public guide once and no internal notes', () => {
        const files = readdirSync(docs).filter((file) => file.endsWith('.md'));
        const guides = files.map((file) => 'docs/' + file.slice(0, -3));
        const routes = sidebar.flatMap(({ items }) => items);
        expect(routes.sort()).to.deep.equal(guides.sort());
    });

    it('keeps the existing section order', () => {
        expect(sidebar.map(({ label }) => label)).to.deep.equal([
            'Get started',
            'Integrate',
            'Customize',
            'Reference',
            'Help & releases',
            'Contribute',
        ]);
    });

    it('resolves sibling Markdown links under the deployment prefix, including fragments', () => {
        expect(guideLink('./events.md#entry-activate')).to.equal(
            base + 'docs/events/#entry-activate',
        );
        expect(guideLink('library-usage.md')).to.equal(base + 'docs/library-usage/');
    });

    it('leaves fragments, external sources and already resolved links alone', () => {
        for (const href of ['#methods', 'https://example.com/events.md', base + 'docs/events/']) {
            expect(guideLink(href)).to.equal(href);
        }
    });
});
