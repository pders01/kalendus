import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
    copyFileSync,
    mkdtempSync,
    readFileSync,
    mkdirSync,
    readdirSync,
    realpathSync,
    rmSync,
    symlinkSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

import { chromium, firefox, webkit } from 'playwright';
import { build, preview } from 'vite';

const root = resolve('.');
const temporary = mkdtempSync(join(tmpdir(), 'kalendus-consumers-'));
const minimumPeers = process.argv.includes('--minimum-peers');
const fixtureDate = { year: 2026, month: 11, day: 17 };
function run(command, args, cwd = root) {
    const result = spawnSync(command, args, { cwd, encoding: 'utf8' });
    if (result.error) throw result.error;
    if (result.status !== 0)
        throw new Error(`${command} ${args.join(' ')}\n${result.stdout}\n${result.stderr}`);
    return result.stdout;
}
function docsExample(path, section, language) {
    const markdown = readFileSync(join(root, path), 'utf8');
    const heading = `\n${section}\n`;
    const headingStart = markdown.indexOf(heading);
    assert.notEqual(headingStart, -1, `Missing ${section} in ${path}`);
    const tail = markdown.slice(headingStart + heading.length);
    const nextHeading = tail.search(/^#{1,6} /m);
    const sectionBody = nextHeading === -1 ? tail : tail.slice(0, nextHeading);
    const snippet = [...sectionBody.matchAll(/^```(\w+)\n([\s\S]*?)\n```$/gm)].find(
        ([, lang]) => lang === language,
    );
    assert.ok(snippet, `Missing ${language} example for ${section} in ${path}`);
    return snippet[2];
}

async function expectCatalog(page, locale, catalogLocale) {
    await page.evaluate(() => window.smoke.calendar.localeReady);
    const calendar = page.locator('lms-calendar');
    assert.equal(await calendar.getAttribute('dir'), locale === 'ar' ? 'rtl' : 'ltr');
    assert.equal(await calendar.getAttribute('lang'), catalogLocale);
    assert.deepEqual(await page.evaluate(() => window.smoke.localeResults.at(-1)), {
        locale,
        catalogLocale,
        fallback: locale !== catalogLocale,
    });
    await calendar
        .getByRole('button', { name: catalogLocale === 'ar' ? 'أسبوع' : 'Week', exact: true })
        .waitFor();
}

async function expectEnglishMount(page) {
    await expectCatalog(page, 'en', 'en');
    const calendar = page.locator('lms-calendar');
    await calendar.locator('lms-calendar-month').waitFor();
    assert.deepEqual(await calendar.evaluate((element) => element.activeDate), fixtureDate);
}

async function requestArabic(page) {
    await page.evaluate(() => {
        window.smoke.calendar.locale = 'ar';
    });
}

async function checkLocaleOutage(browser, url, chunkUrl, localeProbe) {
    const page = await browser.newPage();
    localeProbe.path = new URL(chunkUrl).pathname;
    localeProbe.unavailable = true;
    const responses = localeProbe.responses;
    responses.length = 0;
    try {
        const errors = [];
        page.on('pageerror', (error) => errors.push(error.message));
        await page.goto(url);
        await expectEnglishMount(page);
        assert.deepEqual(responses, [], 'English mount fetched the outage chunk');
        await requestArabic(page);
        await expectCatalog(page, 'ar', 'en');
        assert.ok(
            responses.includes(503),
            `Expected the locale server to return 503: ${responses}`,
        );
        assert.deepEqual(await page.evaluate(() => window.smoke.localeErrors), ['ar']);
        const calendar = page.locator('lms-calendar');
        const retry = calendar.getByRole('button', { name: 'Retry translations', exact: true });
        await retry.waitFor();
        await calendar.getByRole('button', { name: 'Week', exact: true }).click();
        await calendar.locator('lms-calendar-week').waitFor();

        localeProbe.unavailable = false;
        const responsesBeforeRetry = responses.length;
        const resultsBeforeRetry = await page.evaluate(() => window.smoke.localeResults.length);
        await page.evaluate(() => window.smoke.calendar.retryLocale());
        const { length, fallback } = await page.evaluate(() => ({
            length: window.smoke.localeResults.length,
            fallback: window.smoke.localeResults.at(-1)?.fallback,
        }));
        assert.equal(length, resultsBeforeRetry + 1, 'The retry did not settle with a new result');
        // The browser may retain a failed module in this document's module map.
        // Verify the observed retry result without requiring a new network request.
        await expectCatalog(page, 'ar', fallback ? 'en' : 'ar');
        assert.deepEqual(
            await page.evaluate(() => window.smoke.localeErrors),
            fallback ? ['ar', 'ar'] : ['ar'],
        );
        assert.equal(await calendar.evaluate((element) => element.viewMode), 'week');
        assert.deepEqual(await calendar.evaluate((element) => element.activeDate), fixtureDate);
        console.log(
            `  After HTTP 503: same-document retry ${fallback ? 'kept English fallback' : 'loaded Arabic'}; chunk responses: ${responses.length - responsesBeforeRetry}`,
        );

        await page.reload();
        await expectEnglishMount(page);
        const responsesBeforeReloadLoad = responses.length;
        await requestArabic(page);
        await expectCatalog(page, 'ar', 'ar');
        assert.ok(
            responses.slice(responsesBeforeReloadLoad).includes(200),
            'Reload did not fetch a healthy catalog',
        );
        assert.deepEqual(await page.evaluate(() => window.smoke.localeErrors), []);
        assert.deepEqual(errors, []);
    } finally {
        localeProbe.path = '';
        localeProbe.unavailable = false;
        await page.close();
    }
}

async function checkThemingExample(page, calendar) {
    const example = docsExample('docs/theming.md', '### Quick Examples', 'css');
    await page.addStyleTag({ content: `:root { color-scheme: light dark; }\n${example}` });
    await calendar.locator('lms-calendar-entry').waitFor();
    for (const colorScheme of ['dark', 'light']) {
        await page.emulateMedia({ colorScheme });
        const styles = await calendar.evaluate((host) => {
            const header = host.shadowRoot.querySelector('lms-calendar-header');
            const period = header.shadowRoot.querySelector('.view-detail.active');
            const controls = getComputedStyle(header.shadowRoot.querySelector('.controls'));
            const entry = host.shadowRoot.querySelector('lms-calendar-month > lms-calendar-entry');
            const surface = host.shadowRoot.querySelector('.calendar-container');
            const pixel = document
                .createElement('canvas')
                .getContext('2d', { willReadFrequently: true });
            const luminance = ([r, g, b]) =>
                [r, g, b].reduce((total, value, index) => {
                    const channel = value / 255;
                    const linear =
                        channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
                    return total + linear * [0.2126, 0.7152, 0.0722][index];
                }, 0);
            pixel.fillStyle = getComputedStyle(surface).backgroundColor;
            pixel.fillRect(0, 0, 1, 1);
            const background = luminance(pixel.getImageData(0, 0, 1, 1).data);
            pixel.fillStyle = getComputedStyle(period).color;
            pixel.fillRect(0, 0, 1, 1);
            const foreground = luminance(pixel.getImageData(0, 0, 1, 1).data);
            return {
                contrast:
                    (Math.max(background, foreground) + 0.05) /
                    (Math.min(background, foreground) + 0.05),
                entryRadius: getComputedStyle(entry.shadowRoot.querySelector('.main'))
                    .borderTopLeftRadius,
                headerHeight: parseFloat(controls.minHeight),
                headerFontSize: parseFloat(controls.fontSize),
            };
        });
        const { contrast, entryRadius, headerHeight, headerFontSize } = styles;
        assert.equal(entryRadius, '6px', `Theming example card radius in ${colorScheme}`);
        assert.equal(
            headerHeight,
            4 * headerFontSize,
            `Theming example header minimum in ${colorScheme}`,
        );
        assert.ok(
            contrast >= 4.5,
            `Theming example period contrast in ${colorScheme}: ${contrast}`,
        );
    }
}

async function checkRuntime(consumer, installed) {
    const staticDir = join(consumer, 'public', 'static-recipe');
    mkdirSync(staticDir, { recursive: true });
    copyFileSync(join(installed, 'dist', 'kalendus.iife.js'), join(staticDir, 'kalendus.iife.js'));
    const staticRecipe = docsExample('docs/integration-guide.md', '## Vanilla JS / HTML', 'html');
    writeFileSync(join(staticDir, 'index.html'), staticRecipe);
    writeFileSync(
        join(staticDir, 'year.html'),
        staticRecipe.replace(
            '</body>',
            `${docsExample('README.md', '### Year View Controls', 'html')}</body>`,
        ),
    );
    writeFileSync(
        join(consumer, 'quick-start.html'),
        '<!doctype html><html lang="en"><meta charset="utf-8"><title>Library Usage quick start</title><body><script type="module" src="/quick-start.ts"></script></body></html>',
    );
    writeFileSync(
        join(consumer, 'index.html'),
        '<!doctype html><html lang="en"><meta charset="utf-8"><title>Package smoke test</title><body><script type="module" src="/calendar.js"></script></body></html>',
    );
    writeFileSync(
        join(consumer, 'calendar.js'),
        `
import Calendar from '@jpahd/kalendus';
import '@jpahd/kalendus/themes/default.css';
const calendar = document.createElement('lms-calendar');
const states = [];
const localeResults = [];
const localeErrors = [];
calendar.addEventListener('calendar-state-change', event => states.push(event.detail));
calendar.addEventListener('locale-ready', event => localeResults.push(event.detail));
calendar.addEventListener('locale-error', event => localeErrors.push(event.detail.locale));
const date = ${JSON.stringify(fixtureDate)};
calendar.activeDate = date;
calendar.locale = 'en';
calendar.entries = [{ id: 'workshop', kind: 'timed', heading: 'Packed workshop', content: '',
    date: { start: date, end: date }, time: { start: { hour: 9, minute: 0 }, end: { hour: 10, minute: 0 } } }];
calendar.monthPresentation = 'presence';
calendar.monthAgendaPresentation = 'accordion';
calendar.style.cssText = 'width: 390px; height: 750px';
document.body.append(calendar);
window.smoke = { calendar, states, localeResults, localeErrors, registered: calendar instanceof Calendar,
    async pickRange() {
        const { ranges, selectRange } = await import('./documented-ranges.ts');
        let range;
        calendar.addEventListener('time-range-select', ({ detail }) => { range = detail; }, { once: true });
        const sent = selectRange();
        ranges.dispose();
        return sent && range?.source === 'api' && range.date.day === 18 &&
            range.time.start.hour === 9 && range.time.start.minute === 5 &&
            range.time.end.hour === 10 && range.time.end.minute === 20 &&
            range.anchorRect instanceof DOMRectReadOnly && range.anchorRect.height > 0 && !selectRange();
    },
    async pickSlot() {
        const { slots } = await import('./documented-slots.ts');
        let selected;
        calendar.addEventListener('slot-activate', ({detail}) => { selected = detail; }, { once: true });
        const sent = slots.activate(calendar.activeDate, { hour: 10, minute: 7 });
        slots.dispose();
        return sent && selected?.source === 'api' && selected.date.day === 18 &&
            selected.time.hour === 10 && selected.time.minute === 7 &&
            selected.anchorRect instanceof DOMRectReadOnly && selected.anchorRect.height > 0;
    },
    async propose() {
        const { enableEntryInteractions } = await import('@jpahd/kalendus/entry-interactions');
        const edits = enableEntryInteractions(calendar);
        let request;
        calendar.addEventListener('entry-change-request', event => { request = event.detail; }, { once: true });
        const original = calendar.entries;
        const [entry] = original;
        const before = structuredClone(entry);
        const dispatched = edits.requestChange(entry, { kind: 'resize', edge: 'end' }, 15);
        edits.dispose();
        await calendar.updateComplete;
        return {
            proposed: dispatched && request?.entry === entry && request?.proposed.time.end.minute === 15,
            keptOriginal: calendar.entries === original && calendar.entries[0] === entry,
            current: entry,
            before,
        };
    },
    async adopt() {
        const [entry] = calendar.entries;
        const other = { ...entry, id: 'other', heading: 'Unchanged entry' };
        const original = [entry, other];
        calendar.entries = original;
        await calendar.updateComplete;
        const before = structuredClone(entry);
        const { edits } = await import('./documented-edits.ts');
        try {
            let request;
            calendar.addEventListener('entry-change-request', event => { request = event.detail; }, { once: true });
            const dispatched = edits.requestChange(entry, { kind: 'resize', edge: 'end' }, 15);
            await calendar.updateComplete;
            return {
                dispatched,
                requestedOriginal: request?.entry === entry,
                replaced: calendar.entries !== original && calendar.entries[0] !== entry &&
                    calendar.entries[0] === request?.proposed,
                preservedSibling: calendar.entries.length === 2 && calendar.entries[1] === other,
                original: entry,
                before,
                current: calendar.entries[0],
            };
        } finally {
            edits.dispose();
        }
    } };
`,
    );
    const config = { root: realpathSync(consumer), configFile: false, logLevel: 'error' };
    await build({
        ...config,
        build: {
            rollupOptions: {
                input: [join(config.root, 'index.html'), join(config.root, 'quick-start.html')],
            },
        },
    });
    const localeProbe = { path: '', unavailable: false, responses: [] };
    const server = await preview({
        ...config,
        preview: { host: '127.0.0.1', port: 0 },
        plugins: [
            {
                name: 'packed-locale-outage',
                configurePreviewServer({ middlewares }) {
                    middlewares.use((req, res, next) => {
                        const path = req.url?.split('?')[0];
                        if (!/\/locales-[^/]+\.js$/.test(path ?? '')) return next();
                        // Use a real HTTP response, without Playwright network interception.
                        // Avoid HTTP caching while leaving the browser's module map alone.
                        res.setHeader('Cache-Control', 'no-store');
                        if (path !== localeProbe.path) return next();
                        res.once('finish', () => localeProbe.responses.push(res.statusCode));
                        if (!localeProbe.unavailable) return next();
                        res.writeHead(503, { 'Content-Type': 'text/plain' });
                        res.end('Locale catalog unavailable');
                    });
                },
            },
        ],
    });
    try {
        const url = `http://127.0.0.1:${server.httpServer.address().port}/`;
        const engines = { chromium, firefox, webkit };
        for (const name of (process.env.TEST_BROWSERS || 'chromium').split(',')) {
            assert.ok(Object.hasOwn(engines, name), `Unknown browser: ${name}`);
            const browser = await engines[name].launch();
            try {
                const page = await browser.newPage({ viewport: { width: 440, height: 830 } });
                const errors = [];
                page.on('pageerror', (error) => errors.push(error.message));
                const localeChunks = new Set();
                page.on('request', (request) => {
                    const resource = request.url();
                    if (/\/locales-[^/]+\.js$/.test(resource)) localeChunks.add(resource);
                });
                await page.goto(url);
                await expectEnglishMount(page);
                assert.equal(localeChunks.size, 0, 'English mount requested a locale chunk');
                await requestArabic(page);
                await expectCatalog(page, 'ar', 'ar');
                assert.deepEqual(await page.evaluate(() => window.smoke.localeErrors), []);
                assert.equal(localeChunks.size, 1, 'Expected one lazy locale chunk for Arabic');
                const [arabicChunkUrl] = localeChunks;
                assert.equal(await page.evaluate(() => window.smoke.registered), true);
                const { proposed, keptOriginal, current, before } = await page.evaluate(() =>
                    window.smoke.propose(),
                );
                assert.equal(proposed, true, 'Expected a packed entry-change request');
                assert.equal(
                    keptOriginal,
                    true,
                    'Ignoring the request must keep the original references',
                );
                assert.deepEqual(
                    current,
                    before,
                    'Ignoring the request must not mutate the original entry',
                );
                const calendar = page.locator('lms-calendar');
                await calendar.locator('.indicator[data-date="2026-11-17"]').click();
                await calendar.locator('.agenda-event').getByText('Packed workshop').waitFor();
                await page.waitForFunction(
                    () => window.smoke.states.at(-1)?.range.end === '2026-11-18',
                );
                await calendar.getByRole('button', { name: 'أسبوع', exact: true }).click();
                await calendar.locator('lms-calendar-week').waitFor();

                // Exercise the decorated state and event routing of the new panel
                // against external Lit, not just Storybook's source modules.
                await calendar.evaluate((element) => {
                    element.viewMode = 'day';
                    const date = element.activeDate;
                    element.entries = Array.from({ length: 6 }, (_, index) => ({
                        id: `dense-${index}`,
                        heading: `Packed event ${index + 1}`,
                        kind: 'timed',
                        date: { start: date, end: date },
                        time: { start: { hour: 9, minute: 0 }, end: { hour: 10, minute: 0 } },
                    }));
                });
                const group = calendar.locator('.time-group');
                await group.click();
                const panel = calendar.locator('#timed-panel');
                await panel.getByText('Packed event 1', { exact: true }).waitFor();
                assert.equal(await panel.getByRole('listitem').count(), 6);
                assert.equal(await calendar.locator('lms-calendar-day').count(), 1);
                await page.keyboard.press('Escape');
                await panel.waitFor({ state: 'detached' });
                assert.equal(await group.getAttribute('aria-expanded'), 'false');

                assert.equal(
                    await calendar.evaluate((element) => element.revealEntry('dense-5')),
                    true,
                );
                await panel.locator('[data-event-id="dense-5"]:focus').waitFor();
                await page.keyboard.press('Escape');
                await panel.waitFor({ state: 'detached' });

                const collection = { entries: [{ id: 'bad-collection' }] };
                const issues = await calendar.evaluate(async (element, input) => {
                    let issues;
                    element.addEventListener(
                        'entries-invalid',
                        (event) => {
                            issues = event.detail.issues;
                        },
                        { once: true },
                    );
                    Reflect.set(element, 'entries', input);
                    await element.updateComplete;
                    return issues;
                }, collection);
                assert.deepEqual(issues, [
                    { index: -1, entry: collection, reason: 'Entries must be an array' },
                ]);
                await group.waitFor({ state: 'detached' });

                // Verify the public host contract survives property mangling.
                const external = await calendar.evaluate(async (element) => {
                    const initial = element.rangeTitle;
                    element.headerMode = 'external';
                    element.scrollTimeGrid = true;
                    element.navigate('next');
                    await element.updateComplete;
                    return {
                        initial,
                        title: element.rangeTitle,
                        start: element.visibleRange.start,
                        positioned: await element.scrollToTime({ hour: 9, minute: 30 }),
                    };
                });
                assert.ok(
                    external.initial && external.title && external.initial !== external.title,
                );
                assert.equal(external.start, '2026-11-18');
                assert.equal(external.positioned, true);
                assert.equal(
                    await page.evaluate(() => window.smoke.pickSlot()),
                    true,
                    'Expected the packed slot controller to dispatch the exact form time',
                );
                assert.equal(
                    await page.evaluate(() => window.smoke.pickRange()),
                    true,
                    'Expected the packed range controller to dispatch exact form endpoints',
                );
                assert.equal(await calendar.locator('lms-calendar-header').count(), 0);

                await page.goto(`${url}quick-start.html`);
                const quickStart = page.locator('lms-calendar');
                await quickStart.locator('lms-calendar-month').waitFor();
                assert.equal(await quickStart.evaluate((node) => node.activeDate.day), 17);
                assert.equal(
                    await quickStart.evaluate((node) => node.entries[0]?.heading),
                    'Studio check-in',
                );
                await quickStart.getByText('Studio check-in', { exact: true }).waitFor();
                // The radius applies to wide Month cards, not the compact Agenda rows.
                await page.setViewportSize({ width: 1440, height: 830 });
                await checkThemingExample(page, quickStart);
                await page.setViewportSize({ width: 440, height: 830 });

                await page.goto(`${url}static-recipe/index.html`);
                const recipe = page.locator('#demo');
                await recipe.locator('lms-calendar-month').waitFor();
                assert.equal(
                    await recipe.evaluate((node) => node.entries[0]?.heading),
                    'Open studio',
                );
                await page.goto(`${url}static-recipe/year.html`);
                const year = page.locator('lms-calendar[view-mode="year"]');
                await year.locator('lms-calendar-year').waitFor();
                assert.equal(await year.evaluate((node) => node.yearDensityMode), 'heatmap');
                assert.equal(await year.evaluate((node) => node.yearDrillTarget), 'day');

                // Test app-owned adoption on a fresh mount, separate from the ignored proposal.
                await page.goto(url);
                await page.waitForFunction(() => window.smoke?.registered);
                const { before: originalEntry, ...adoption } = await page.evaluate(() =>
                    window.smoke.adopt(),
                );
                assert.deepEqual(
                    adoption,
                    {
                        dispatched: true,
                        requestedOriginal: true,
                        replaced: true,
                        preservedSibling: true,
                        original: originalEntry,
                        current: {
                            ...originalEntry,
                            time: { ...originalEntry.time, end: { hour: 10, minute: 15 } },
                        },
                    },
                    'The displayed Events handler must adopt the canonical proposal',
                );
                assert.deepEqual(errors, []);
                await checkLocaleOutage(browser, url, arabicChunkUrl, localeProbe);
                console.log(
                    `PASS packed ${name} runtime: lazy Arabic catalog, HTTP 503 fallback and recovery after reload, Month → Agenda → Week, timed inspector, density row reveal, bad collection diagnostic, displayed quick start/static HTML, Events slot activation and proposal adoption, and Theming recipe styles and contrast`,
                );
            } finally {
                await browser.close();
            }
        }
    } finally {
        await server.close();
    }
}

try {
    run('bun', ['pm', 'pack', '--destination', temporary]);
    const archive = readdirSync(temporary).find((name) => name.endsWith('.tgz'));
    if (!archive) throw new Error('Package archive was not produced');
    const consumer = join(temporary, 'consumer');
    const dependencies = join(consumer, 'node_modules');
    const installed = join(dependencies, '@jpahd', 'kalendus');
    const tarball = join(temporary, archive);
    const packageJson = (directory) =>
        JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8'));
    mkdirSync(consumer);
    writeFileSync(
        join(consumer, 'package.json'),
        JSON.stringify({ private: true, type: 'module' }),
    );
    const declaredPeers = packageJson(root).peerDependencies;
    const peers = Object.keys(declaredPeers);
    if (minimumPeers) {
        const floors = peers.map((name) => {
            const match = /^\^(\d+\.\d+\.\d+)$/.exec(declaredPeers[name]);
            assert.ok(match, `Set an explicit test floor for ${name}: ${declaredPeers[name]}`);
            return [name, match[1]];
        });
        run(
            'bun',
            ['add', '--exact', tarball, ...floors.map(([name, floor]) => `${name}@${floor}`)],
            consumer,
        );
        for (const [name, floor] of floors) {
            assert.equal(packageJson(join(dependencies, name)).version, floor);
        }
    } else {
        mkdirSync(installed, { recursive: true });
        run('tar', ['-xzf', tarball, '--strip-components=1', '-C', installed]);
        // Expose only declared peers, not unrelated workspace dependencies.
        for (const name of peers) {
            const target = join(dependencies, name);
            mkdirSync(dirname(target), { recursive: true });
            symlinkSync(join(root, 'node_modules', name), target, 'dir');
        }
    }
    // Test the shipped manifest, not just what the workspace happens to install.
    const packed = packageJson(installed);
    assert.deepEqual(packed.dependencies ?? {}, {}, 'Unexpected runtime dependency');
    assert.deepEqual(packed.peerDependencies, { lit: declaredPeers.lit });
    const versions = peers.map(
        (name) => `${name}@${packageJson(join(dependencies, name)).version}`,
    );
    console.log(
        `Checking packed consumer with ${minimumPeers ? 'minimum' : 'locked'} peers: ${versions.join(', ')}`,
    );
    const quickStart = docsExample('docs/library-usage.md', '# Using Kalendus as a Library', 'ts');
    assert.equal(
        docsExample('README.md', '## Quick Usage', 'ts'),
        quickStart,
        'README and Library Usage must show the same runnable quick start',
    );
    writeFileSync(join(consumer, 'quick-start.ts'), quickStart);
    writeFileSync(
        join(consumer, 'landing-page.ts'),
        docsExample('docs/site/src/content/docs/index.mdx', '## Quick usage', 'ts'),
    );
    writeFileSync(
        join(consumer, 'reveal.ts'),
        docsExample('docs/library-usage.md', '### Reveal an entry by ID', 'ts'),
    );
    writeFileSync(
        join(consumer, 'documented-ranges.ts'),
        `${docsExample('docs/events.md', '## Single-day time range selection', 'ts')}\nexport { ranges, selectRange };\n`,
    );
    writeFileSync(
        join(consumer, 'documented-slots.ts'),
        `${docsExample('docs/events.md', '## Empty slot activation', 'ts')}\nexport { slots };\n`,
    );
    writeFileSync(
        join(consumer, 'documented-edits.ts'),
        // Keep the displayed code verbatim; export its controller for the app-owned request.
        `${docsExample('docs/events.md', '## Entry change requests (opt-in)', 'ts')}\nexport { edits };\n`,
    );
    writeFileSync(
        join(consumer, 'index.ts'),
        `
import Calendar, { type CalendarEntry, type CalendarState, type ViewMode } from '@jpahd/kalendus';
import { enableEntryInteractions, type EntryChangeRequest } from '@jpahd/kalendus/entry-interactions';
const entries: CalendarEntry[] = [{
    id: 'all-day', kind: 'all-day', heading: 'No casts needed', content: '', color: '#24558a',
    date: { start: { year: 2026, month: 3, day: 7 }, end: { year: 2026, month: 3, day: 9 } }
}];
const calendar: Calendar = document.createElement('lms-calendar');
const view: ViewMode = 'week';
calendar.entries = entries;
calendar.viewMode = view;
calendar.headerMode = 'external';
calendar.navigate('next');
calendar.initialScrollTime = { hour: 8, minute: 30 };
calendar.showNowIndicator = true;
const positioned: Promise<boolean> = calendar.scrollToTime('now');
const focused: Promise<boolean> = calendar.revealEntry('all-day', {year:2026,month:3,day:8});
calendar.activeDate = { year: 2026, month: 3, day: 8 };
calendar.addEventListener('calendar-state-change', event => {
    const state: CalendarState = event.detail;
    console.log(state.range.start, state.range.end, calendar.visibleRange, calendar.rangeTitle);
});
calendar.addEventListener('entry-activate', event => {
    console.log(event.detail.entry.id, event.detail.anchorRect?.top);
    event.preventDefault();
});
calendar.addEventListener('entries-invalid', event => {
    for (const { index, reason } of event.detail.issues) console.log(index, reason);
});
const edits = enableEntryInteractions(calendar, { canChange: (entry, operation) => !!entry.id && operation.kind === 'move' });
calendar.addEventListener('entry-change-request', event => {
    const detail: EntryChangeRequest = event.detail;
    if (detail.operation.kind === 'resize') console.log(detail.operation.edge);
    calendar.entries = calendar.entries.map(entry => entry === detail.entry ? detail.proposed : entry);
});
edits.requestChange(entries[0], { kind: 'move' }, 15);
edits.dispose();
`,
    );
    for (const moduleResolution of ['Bundler', 'NodeNext']) {
        const compilerOptions = {
            target: 'ES2022',
            lib: ['ES2022', 'DOM', 'DOM.Iterable'],
            module: moduleResolution === 'Bundler' ? 'ESNext' : 'NodeNext',
            moduleResolution,
            strict: true,
            skipLibCheck: false,
            noEmit: true,
            types: [],
        };
        writeFileSync(
            join(consumer, 'tsconfig.json'),
            JSON.stringify({
                compilerOptions,
                files: [
                    'index.ts',
                    'quick-start.ts',
                    'landing-page.ts',
                    'reveal.ts',
                    'documented-edits.ts',
                    'documented-slots.ts',
                    'documented-ranges.ts',
                ],
            }),
        );
        run('bun', [
            join(root, 'node_modules', 'typescript', 'bin', 'tsc'),
            '-p',
            join(consumer, 'tsconfig.json'),
        ]);
        console.log(`PASS packed ${moduleResolution} consumer (skipLibCheck=false)`);
    }
    await checkRuntime(consumer, installed);
} finally {
    rmSync(temporary, { recursive: true, force: true });
}
