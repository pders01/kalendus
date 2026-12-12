import type { SourceMap } from 'magic-string';

export function staticLitTemplates(): {
    name: string;
    enforce: 'post';
    apply: 'build';
    transform(
        this: { parse(code: string): unknown },
        code: string,
        id: string,
    ): {
        code: string;
        map: SourceMap;
    } | null;
};
