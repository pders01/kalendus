import { execFileSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import type { AddressInfo } from 'node:net';

import { expect, test } from 'playwright/test';
import { preview } from 'vite';

let server: Awaited<ReturnType<typeof preview>>;
let base: string;

test.beforeAll(async () => {
    execFileSync('bun', ['run', 'docs:build'], { stdio: 'inherit' });
    server = await preview({
        root: realpathSync('.'),
        base: '/kalendus/',
        configFile: false,
        build: { outDir: 'docs/site/dist' },
        preview: { host: '127.0.0.1', port: 0 },
    });
    base = `http://127.0.0.1:${(server.httpServer.address() as AddressInfo).port}/kalendus/`;
});

test.afterAll(async () => {
    await server?.close();
});

test('serves the landing page preview and its click-to-play showcase under the site prefix', async ({
    page,
}) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto(base);
    const showcase = page.getByRole('link', { name: /Play the showcase/ });
    const poster = showcase.getByRole('img');
    await expect(poster).toBeVisible();
    await expect
        .poll(() => poster.evaluate((img: HTMLImageElement) => img.naturalWidth))
        .toBeGreaterThan(0);
    const href = await showcase.getAttribute('href');
    const animation = await page.request.head(new URL(href!, base).href);
    expect(animation.ok()).toBe(true);
    expect(animation.headers()['content-type']).toContain('image/gif');
});

test('keeps docs tables and code within the reading column and keyboard-scrollable', async ({
    page,
}) => {
    await page.setViewportSize({ width: 375, height: 667 });
    for (const path of ['', 'docs/library-usage/', 'docs/css-tokens/', 'docs/theming/']) {
        await page.goto(base + path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expect
            .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
            .toBe(375);
    }
    await page.goto(`${base}docs/library-usage/`);
    for (const label of [/^Table:/, /^Code example \d+:/]) {
        const scrollable = page.getByRole('region', { name: label }).first();
        await expect(scrollable).toHaveAttribute('tabindex', '0');
        await scrollable.focus();
        await page.keyboard.press('ArrowRight');
        await expect
            .poll(() => scrollable.evaluate((element) => element.scrollLeft))
            .toBeGreaterThan(0);
    }
});

test('keeps navigation and examples usable without JavaScript', async ({ browser }) => {
    const context = await browser.newContext({
        javaScriptEnabled: false,
        viewport: { width: 375, height: 667 },
    });
    try {
        const page = await context.newPage();
        await page.goto(base);
        await page.getByRole('link', { name: 'Get started' }).click();
        await expect(page).toHaveURL(/\/docs\/library-usage\/$/);
        await expect(page.locator('.docs-version')).toContainText('unreleased features');
        const skip = page.getByRole('link').first();
        await expect(skip).toHaveAccessibleName(/Skip to/);
        await skip.focus();
        await page.keyboard.press('Enter');
        await expect(page).toHaveURL(/#_top$/);
        await expect(page.getByRole('heading', { level: 1 })).toBeInViewport();

        const navigation = page.getByRole('navigation', { name: 'Main', exact: true });
        await navigation.getByRole('button', { name: 'Menu' }).click();
        const current = navigation.getByRole('link', { name: 'Library Usage' });
        await expect(current).toBeVisible();
        await expect(current).toHaveAttribute('aria-current', 'page');
        await expect(navigation.locator('summary')).toHaveText([
            'Get started',
            'Integrate',
            'Customize',
            'Reference',
            'Help & releases',
            'Contribute',
        ]);
        await page.keyboard.press('Escape');
        await expect(current).toBeHidden();
        const contents = page.getByRole('navigation', { name: /^On this page/ });
        await contents.locator('summary').click();
        await contents.getByRole('link', { name: 'Data contracts' }).click();
        await expect(page).toHaveURL(/\/docs\/library-usage\/#data-contracts$/);
        await expect(page.locator('main pre').first()).toHaveAttribute('tabindex', '0');
        await expect(page.locator('main .table-scroll').first()).toHaveAttribute('tabindex', '0');
        await page.setViewportSize({ width: 1280, height: 800 });
        await expect(current).toBeVisible();
        await navigation.getByRole('link', { name: 'Events Reference' }).click();
        await expect(page).toHaveURL(/\/docs\/events\/$/);
    } finally {
        await context.close();
    }
});

test('removes a code tab stop after it stops overflowing and loses focus', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 667 });
    await page.goto(`${base}docs/library-usage/`);
    const code = page.locator('main pre').first();
    await expect(code).toHaveAttribute('tabindex', '0');
    await code.focus();
    await page.setViewportSize({ width: 1400, height: 900 });
    await expect.poll(() => code.evaluate((node) => node.scrollWidth - node.clientWidth)).toBe(0);
    await expect(code).toBeFocused();
    await page.locator('header a').first().focus();
    await expect(code).not.toHaveAttribute('tabindex', '0');
    await expect(code).not.toHaveAttribute('role', 'region');
});

test('keeps deep-link headings below the header and returns focus on navigation dismissal', async ({
    page,
}) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto(`${base}docs/library-usage/#data-contracts`);
    await expect
        .poll(() =>
            page.evaluate(() => {
                const header = document.querySelector('header')!.getBoundingClientRect();
                const heading = document.getElementById('data-contracts')!.getBoundingClientRect();
                return heading.top - header.bottom;
            }),
        )
        .toBeGreaterThanOrEqual(0);

    const toggle = page.getByRole('button', { name: 'Menu' });
    const first = page
        .getByRole('navigation', { name: 'Main', exact: true })
        .getByRole('link')
        .first();
    await toggle.focus();
    await page.keyboard.press('Enter');
    await expect(first).toBeVisible();
    await first.focus();
    await page.keyboard.press('Escape');
    await expect(first).toBeHidden();
    await expect(toggle).toBeFocused();
    await page.goto(base);
    await page.getByRole('link', { name: 'Storybook', exact: true }).first().click();
    await expect(page).toHaveURL(/#storybook$/);
    await expect(page.locator('h2#storybook')).toBeInViewport();
});

test('keeps focus in navigation when the sidebar changes modes', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 720 });
    await page.goto(base + 'docs/events/');
    const menu = page.getByRole('button', { name: 'Menu' });
    await menu.focus();
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(
        page
            .getByRole('navigation', { name: 'Main', exact: true })
            .getByRole('link', { name: 'Events Reference' }),
    ).toBeFocused();
    await page.setViewportSize({ width: 375, height: 720 });
    await expect(menu).toBeFocused();
});

test('searches the built Pagefind index and follows a result within the Pages base', async ({
    page,
}) => {
    await page.goto(base);
    await page.getByRole('button', { name: 'Search' }).click();
    const dialog = page.getByRole('dialog', { name: 'Search' });
    await dialog.locator('input').fill('revealEntry');
    const result = dialog.locator('a[href*="/docs/library-usage/"]').first();
    await expect(result).toBeVisible();
    await result.click();
    await expect(page).toHaveURL((url) => url.href.startsWith(base + 'docs/library-usage/'));
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Library Usage');
});
