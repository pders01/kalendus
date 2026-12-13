// One base for generated routes, Markdown links and the offline link check.
export const site = new URL(process.env.DOCS_URL || 'https://pders01.github.io/kalendus/');
export const base = site.pathname.replace(/\/?$/, '/');

export const sidebar = [
    { label: 'Get started', items: ['docs/library-usage'] },
    { label: 'Integrate', items: ['docs/integration-guide', 'docs/api-server'] },
    { label: 'Customize', items: ['docs/layout-and-positioning', 'docs/theming'] },
    { label: 'Reference', items: ['docs/events', 'docs/css-tokens'] },
    { label: 'Help & releases', items: ['docs/troubleshooting', 'docs/release-notes'] },
    {
        label: 'Contribute',
        items: ['docs/developer-guide', 'docs/architecture', 'docs/rendering-pipeline'],
    },
];

export function guideLink(url) {
    // Authors can still follow sibling .md links in the GitHub source.
    return url.replace(/^(?:\.\/)?([a-z][-a-z0-9]*)\.md(?=#|$)/, base + 'docs/$1/');
}
