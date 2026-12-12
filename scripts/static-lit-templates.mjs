// Build-only transforms. Never serialize HTML or rewrite expressions.
import { transform } from 'lightningcss';
import MagicString from 'magic-string';
import { parseFragment } from 'parse5';

function compactCss(node, id, output) {
    const css = node.quasis[0].value.cooked;
    if (css === null) return;
    const result = transform({
        filename: `${id}.css`,
        code: Buffer.from(css),
        minify: true,
    });
    // Preserve the cooked CSS value when re-embedding it as a JS template.
    const escaped = result.code
        .toString()
        .trim()
        .replaceAll('\\', '\\\\')
        .replaceAll('`', '\\`')
        .replaceAll('${', '\\${');
    output.overwrite(node.start, node.end, `\`${escaped}\``);
}

function compactAttributes(template, output) {
    // Mask each expression (including ${...}) at its original width. parse5's
    // UTF-16 offsets then map directly to the JS source, even for nested tags.
    const { quasis } = template;
    if (
        quasis.some((q) => q.value.raw !== q.value.cooked || q.end - q.start !== q.value.raw.length)
    )
        return;
    const base = quasis[0].start;
    const html = quasis
        .map((q, i) => {
            const gap = i === 0 ? 0 : q.start - quasis[i - 1].end;
            return 'x'.repeat(gap) + q.value.raw;
        })
        .join('');
    if (!html.includes('\n')) return;

    let invalid = false;
    const fragment = parseFragment(html, {
        sourceCodeLocationInfo: true,
        onParseError: () => {
            invalid = true;
        },
    });
    if (invalid) return;

    // Only touch newline indentation immediately before an attribute or the
    // closing angle bracket. Preserve every text node and attribute value.
    function compactBefore(end) {
        let start = end;
        while (start && /[ \t\r\n]/.test(html[start - 1])) start--;
        if (end - start > 1 && html.slice(start, end).includes('\n'))
            output.overwrite(base + start, base + end, ' ');
    }
    function visit(node) {
        if (node.namespaceURI && node.namespaceURI !== 'http://www.w3.org/1999/xhtml') return;
        const tag = node.sourceCodeLocation?.startTag;
        if (tag) {
            for (const attr of Object.values(tag.attrs ?? {})) compactBefore(attr.startOffset);
            compactBefore(tag.endOffset - 1);
        }
        node.childNodes?.forEach(visit);
    }
    visit(fragment);
}

export function staticLitTemplates() {
    return {
        name: 'kalendus-static-lit-templates',
        enforce: 'post',
        apply: 'build',
        transform(code, id) {
            if (
                !/[/\\]src[/\\].*\.ts$/.test(id) ||
                /[/\\]node_modules[/\\]/.test(id) ||
                id.endsWith('.stories.ts')
            )
                return null;
            const ast = this.parse(code);
            const litHtml = ast.body.some(
                (node) =>
                    node.type === 'ImportDeclaration' &&
                    node.source.value === 'lit' &&
                    node.specifiers.some(
                        (s) => s.imported?.name === 'html' && s.local.name === 'html',
                    ),
            );
            const output = new MagicString(code);
            function visit(node) {
                if (!node || typeof node !== 'object') return;
                if (node.type === 'TaggedTemplateExpression' && node.tag.type === 'Identifier') {
                    if (node.tag.name === 'css' && node.quasi.expressions.length === 0)
                        compactCss(node.quasi, id, output);
                    if (litHtml && node.tag.name === 'html') compactAttributes(node.quasi, output);
                }
                for (const value of Object.values(node)) {
                    if (Array.isArray(value)) value.forEach(visit);
                    else if (value && typeof value === 'object') visit(value);
                }
            }
            visit(ast);
            if (!output.hasChanged()) return null;
            return {
                code: output.toString(),
                map: output.generateMap({ hires: true, source: id, includeContent: true }),
            };
        },
    };
}
