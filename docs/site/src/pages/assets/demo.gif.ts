import { readFile } from 'node:fs/promises';

export const GET = async () =>
    new Response(await readFile('../../assets/demo.gif'), {
        headers: { 'Content-Type': 'image/gif' },
    });
