import { readFileSync } from 'node:fs';

import { measurements } from './bundle-files.mjs';

const argument = process.argv.indexOf('--budgets');
const budgets = JSON.parse(
    readFileSync(argument < 0 ? 'bundle-budgets.json' : process.argv[argument + 1], 'utf8'),
);
let failed = false;
for (const [key, actual] of Object.entries(measurements)) {
    const budget = budgets[key];
    if (!Number.isSafeInteger(budget) || budget <= 0)
        throw new Error(`Invalid bundle budget: ${key}`);
    const ok = actual <= budget;
    console.log(
        `${ok ? 'PASS' : 'FAIL'} ${key}: ${actual.toLocaleString()} / ${budget.toLocaleString()} bytes`,
    );
    failed ||= !ok;
}
if (failed) process.exitCode = 1;
