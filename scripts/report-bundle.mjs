// Diagnostic only. Compression is per file, never per source or template.
import { readFileSync } from 'node:fs';
import { SourceMap } from 'node:module';
import { basename } from 'node:path';

import ts from 'typescript';

import { eagerFiles, iife, measurements, sizes } from './bundle-files.mjs';

console.log(`Bun ${Bun.version} · gzip level 9 · dist/ (run bun run build:all first)`);
console.log('     raw     gzip  graph  file');
const column = (n) => String(n).padStart(8);
for (const [file, { raw, gzip }] of sizes) {
    const graph = file === iife ? 'IIFE' : eagerFiles.has(file) ? 'main' : 'other';
    console.log(`${column(raw)} ${column(gzip)}  ${graph.padEnd(5)}  ${basename(file)}`);
}
console.log('Gzip totals (bytes):', measurements);

// Source map columns are UTF-16 offsets; measure the corresponding generated UTF-8 bytes.
// Leave unmapped code (including many lines inside templates) unattributed.
const bySource = new Map();
const templates = { html: 0, css: 0 };
for (const [file, source] of eagerFiles) {
    const map = new SourceMap(JSON.parse(readFileSync(file + '.map', 'utf8')));
    let line = 0;
    let offset = 0;
    for (const char of source.text) {
        const name = map.findEntry(line, offset).originalSource ?? '(unmapped)';
        bySource.set(name, (bySource.get(name) ?? 0) + Buffer.byteLength(char));
        if (char === '\n') {
            line++;
            offset = 0;
        } else offset += char.length;
    }

    // Follow minified import aliases. Count only the static portions, not JS
    // expressions (which can themselves contain nested tagged templates).
    const tags = new Map();
    for (const node of source.statements) {
        if (!ts.isImportDeclaration(node) || node.moduleSpecifier.text !== 'lit') continue;
        const bindings = node.importClause?.namedBindings;
        if (!bindings || !ts.isNamedImports(bindings)) continue;
        for (const specifier of bindings.elements) {
            const tag = (specifier.propertyName ?? specifier.name).text;
            if (tag === 'html' || tag === 'css') tags.set(specifier.name.text, tag);
        }
    }
    function visit(node) {
        if (ts.isTaggedTemplateExpression(node) && ts.isIdentifier(node.tag)) {
            const tag = tags.get(node.tag.text);
            if (tag) {
                const template = node.template;
                const parts = ts.isTemplateExpression(template)
                    ? [template.head, ...template.templateSpans.map((span) => span.literal)]
                    : [template];
                for (const part of parts)
                    templates[tag] += Buffer.byteLength(part.rawText ?? part.text);
            }
        }
        ts.forEachChild(node, visit);
    }
    visit(source);
}
console.log('\nMain ESM by source (approximate raw bytes, peers excluded)');
for (const [name, bytes] of [...bySource].sort((a, b) => b[1] - a[1])) {
    console.log(column(bytes), name);
}
console.log('Static Lit content (included above, raw bytes):', templates);
