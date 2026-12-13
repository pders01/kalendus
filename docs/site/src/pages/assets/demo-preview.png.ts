import { readFile } from 'node:fs/promises';

export const GET = async () =>
    new Response(await readFile('../../assets/demo-preview.png'), {
        headers: { 'Content-Type': 'image/png' },
    });
