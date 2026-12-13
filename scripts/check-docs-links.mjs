import { readdirSync, readFileSync } from 'node:fs';
import { join, posix, relative, sep } from 'node:path';

import { fromMarkdown } from 'mdast-util-from-markdown';
import { parse } from 'parse5';
import { visit } from 'unist-util-visit';

import { base as pathPrefix, guideLink, sidebar, site as deployment } from '../docs/site/site.mjs';

const site = process.argv[2] ?? 'docs/site/dist';
const origin = deployment.origin;
const files = new Set(
    readdirSync(site, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => relative(site, join(entry.parentPath, entry.name)).split(sep).join('/')),
);
const pages = new Map();

function collect(node, page) {
    if (node.attrs) {
        const id = node.attrs.find(({ name }) => name === 'id');
        if (id) {
            if (page.anchors.has(id.value))
                throw new Error(`${page.file}: duplicate ID ${id.value}`);
            page.anchors.add(id.value);
        }
        const asset =
            node.tagName === 'link' &&
            node.attrs.some(
                ({ name, value }) =>
                    name === 'rel' && ['icon', 'stylesheet', 'preload'].includes(value),
            );
        if (asset || ['img', 'script'].includes(node.tagName)) {
            const url = node.attrs.find(
                ({ name }) => name === (node.tagName === 'link' ? 'href' : 'src'),
            );
            if (url) page.links.add(url.value);
        }
        if (node.tagName === 'a') {
            const href = node.attrs.find(({ name }) => name === 'href');
            const named = node.attrs.find(({ name }) => name === 'name');
            if (href) page.links.add(href.value);
            if (named) page.anchors.add(named.value);
        }
    }
    node.childNodes?.forEach((child) => collect(child, page));
}

for (const file of files) {
    if (!file.endsWith('.html')) continue;
    const page = { file, anchors: new Set(), links: new Set() };
    collect(parse(readFileSync(join(site, file), 'utf8')), page);
    pages.set(file, page);
}

if (!pages.has('index.html')) throw new Error(`Missing docs homepage in ${site}`);
for (const { items } of sidebar) {
    for (const slug of items) {
        if (!pages.has(slug + '/index.html')) throw new Error(`Missing guide: ${slug}`);
    }
}

// The README no longer renders as the homepage, but its guide links and
// published homepage fragments must continue to resolve in the built site.
const readme = fromMarkdown(readFileSync('README.md', 'utf8'));
const readmeLinks = pages.get('index.html').links;
visit(readme, ['link', 'definition', 'image'], ({ url }) => {
    readmeLinks.add(url.startsWith('docs/') ? guideLink(url.slice(5)) : url);
});

function linkError(href, base) {
    let target, pathname, fragment;
    try {
        target = new URL(href, base);
        if (target.origin !== origin) return; // Check the built artifact without network requests.
        pathname = decodeURIComponent(target.pathname);
        fragment = decodeURIComponent(target.hash.slice(1));
    } catch {
        return 'invalid URL or percent encoding';
    }
    if (!pathname.startsWith(pathPrefix)) return 'outside the docs path prefix';
    const path = pathname.slice(pathPrefix.length);
    const file = files.has(path) ? path : posix.join(path, 'index.html');
    if (!files.has(file)) return 'missing page or file';
    if (fragment && pages.has(file) && !pages.get(file).anchors.has(fragment))
        return 'missing heading or anchor';
}

let errors = 0;
for (const [file, { links }] of pages) {
    const base = new URL(pathPrefix + file.replace(/(^|\/)index\.html$/, '$1'), origin);
    for (const href of links) {
        const problem = linkError(href, base);
        if (!problem) continue;
        console.error(`${file}: ${problem}: ${href}`);
        errors++;
    }
}
if (errors) {
    console.error(`${errors} broken internal docs link(s)`);
    process.exitCode = 1;
} else {
    console.log(`Checked internal links and anchors in ${pages.size} docs pages.`);
}
