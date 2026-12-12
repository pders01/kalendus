import { readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';

import ts from 'typescript';

function measure(file) {
    const bytes = readFileSync(file);
    return { raw: bytes.length, gzip: gzipSync(bytes, { level: 9 }).length };
}

export const iife = resolve('dist/kalendus.iife.js');
const esmFiles = readdirSync('dist')
    .filter((file) => file.endsWith('.js') && file !== 'kalendus.iife.js')
    .sort()
    .map((file) => resolve('dist', file));

// Rollup may emit a thin entry re-export. Count its entire eager relative
// import graph, but not dynamic imports or the consumer's peer dependencies.
export const eagerFiles = new Map();
function visit(file) {
    if (eagerFiles.has(file)) return;
    const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest);
    eagerFiles.set(file, source);
    for (const node of source.statements) {
        if (!(ts.isImportDeclaration(node) || ts.isExportDeclaration(node))) continue;
        const specifier = node.moduleSpecifier;
        if (specifier && ts.isStringLiteral(specifier) && specifier.text.startsWith('.'))
            visit(resolve(dirname(file), specifier.text));
    }
}
visit(resolve('dist/kalendus.js'));

export const sizes = new Map(
    [...new Set([...esmFiles, ...eagerFiles.keys(), iife])].map((file) => [file, measure(file)]),
);
function gzipTotal(files) {
    return [...files].reduce((sum, file) => sum + sizes.get(file).gzip, 0);
}
export const measurements = {
    mainGzipBytes: gzipTotal(eagerFiles.keys()),
    esmTotalGzipBytes: gzipTotal(esmFiles),
    iifeGzipBytes: sizes.get(iife).gzip,
};
