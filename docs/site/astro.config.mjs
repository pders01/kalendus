import { unified } from '@astrojs/markdown-remark';
import starlight from '@astrojs/starlight';
import { defineConfig } from 'astro/config';
import { slug } from 'github-slugger';
import { toString } from 'hast-util-to-string';
import { visit } from 'unist-util-visit';

import { base, guideLink, sidebar, site } from './site.mjs';

function guideLinks() {
    return (tree) => {
        visit(tree, ['link', 'definition'], (node) => {
            node.url = guideLink(node.url);
        });
    };
}

function scrollRegion(ariaLabel) {
    return { tabIndex: 0, role: 'region', ariaLabel };
}

const accessibleExamples = {
    name: 'Scrollable code examples',
    hooks: {
        postprocessRenderedBlock({ codeBlock, renderData }) {
            const number = codeBlock.parentDocument.positionInDocument.groupIndex + 1;
            const label = `Code example ${number}: ${codeBlock.language}`;
            visit(renderData.blockAst, 'element', (node) => {
                if (node.tagName === 'pre') Object.assign(node.properties, scrollRegion(label));
            });
        },
    },
};

function guideContent() {
    return (tree) => {
        let heading = '';
        visit(tree, 'element', (node, index, parent) => {
            if (/^h[1-6]$/.test(node.tagName)) heading = toString(node);
            if (node.tagName === 'h1') {
                // Starlight supplies the page title. Retain the GitHub heading's URL.
                node.tagName = 'span';
                node.properties.id = slug(heading);
                node.children = [];
            }
            if (node.tagName === 'table') {
                parent.children[index] = {
                    type: 'element',
                    tagName: 'div',
                    properties: {
                        className: ['table-scroll'],
                        ...scrollRegion('Table: ' + heading),
                    },
                    children: [node],
                };
            }
        });
    };
}

export default defineConfig({
    site: site.origin,
    base,
    trailingSlash: 'always',
    server: { host: '127.0.0.1', port: 4175 },
    markdown: {
        processor: unified({ remarkPlugins: [guideLinks], rehypePlugins: [guideContent] }),
    },
    integrations: [
        starlight({
            title: 'Kalendus',
            social: [
                { icon: 'github', label: 'GitHub', href: 'https://github.com/pders01/kalendus' },
            ],
            sidebar,
            customCss: ['./src/styles.css'],
            expressiveCode: { plugins: [accessibleExamples] },
            markdown: { processedDirs: ['..'] },
            components: {
                Sidebar: './src/components/Sidebar.astro',
                Banner: './src/components/Banner.astro',
                MarkdownContent: './src/components/MarkdownContent.astro',
            },
        }),
    ],
});
