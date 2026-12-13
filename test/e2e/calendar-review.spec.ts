import type { Page, TestInfo } from 'playwright/test';
import { expect, test } from 'playwright/test';

import type Calendar from '../../src/lms-calendar.js';

const story = (id: string) => `/iframe.html?id=${id}&viewMode=story`;

test.use({ hasTouch: true, timezoneId: 'UTC' });
test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-11-18T12:00:00Z'));
});

// Opt-in review captures, not pixel baselines. Playwright keeps them with test results.
async function capture(page: Page, info: TestInfo, name: string) {
    if (process.env.REVIEW_CAPTURE !== '1') return;
    await page.screenshot({ path: info.outputPath(`${name}.png`), animations: 'disabled' });
}

test('pages, inspects and jumps to now with the host toolbar', async ({ page }) => {
    await page.goto(story('integrations-staff-schedule--external-toolbar'));
    const controls = page.getByRole('toolbar', { name: 'Schedule controls' });
    const button = (name: string) => controls.getByRole('button', { name, exact: true });
    const calendar = page.locator('lms-calendar');
    const period = page.locator('example-staff-schedule header h3');
    await expect(button('Week')).toHaveAttribute('aria-pressed', 'true');
    await expect(calendar.locator('lms-calendar-header')).toHaveCount(0);
    await expect(period).not.toBeEmpty();
    const initial = await period.innerText();
    await button('Previous').focus();
    await page.keyboard.press('ArrowRight');
    await expect(button('Today')).toBeFocused();
    await button('Next').click();
    await expect(period).not.toHaveText(initial);
    await button('Previous').click();
    await expect(period).toHaveText(initial);
    const card = calendar.getByRole('button', { name: /^Opening rounds/ });
    await expect(card).toBeInViewport();
    await card.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Opening rounds' });
    await expect(dialog).toBeVisible();
    await expect(calendar.locator('lms-menu[open]')).toHaveCount(0);
    const trigger = (await card.boundingBox())!;
    expect((await dialog.boundingBox())!.y).toBeCloseTo(trigger.y + trigger.height + 12, 0);
    // The trigger snapshot is no longer useful after a resize. The host must
    // keep the dialog and its keyboard dismissal reachable at phone width.
    await page.setViewportSize({ width: 360, height: 640 });
    await expect(dialog).toBeInViewport({ ratio: 0.99 });
    await page.keyboard.press('Escape');
    await expect(dialog).not.toBeVisible();
    await expect(card).toBeFocused();
    expect(
        await controls.evaluate((node) => node.scrollWidth - node.clientWidth),
    ).toBeLessThanOrEqual(1);
    await button('Month').click();
    await expect(button('Month')).toHaveAttribute('aria-pressed', 'true');
    await button('Now').click();
    await expect(button('Day')).toHaveAttribute('aria-pressed', 'true');
    await expect(calendar.locator('.now-indicator')).toBeInViewport();
});

test('finds an appointment from a different week and focuses its row before inspecting it', async ({
    page,
}) => {
    await page.goto(story('integrations-staff-schedule--external-toolbar'));
    const calendar = page.locator('lms-calendar');
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(calendar.locator('.time-group')).toHaveCount(0);
    await page.getByLabel("Today's schedule").selectOption('Volunteer briefing');
    const show = page.getByRole('button', { name: 'Show appointment' });
    await show.focus();
    await page.keyboard.press('Enter');
    const row = calendar.getByRole('button', { name: /^Volunteer briefing/ });
    await expect(row).toBeFocused();
    await expect(row).toBeInViewport();
    const dialog = page.getByRole('dialog', { name: 'Volunteer briefing' });
    await expect(dialog).toBeHidden();
    await page.keyboard.press('Enter');
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(row).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(calendar.locator('.time-group')).toBeFocused();
});

test('starts drafts by keyboard and touch without turning entry taps into new appointments', async ({
    page,
}) => {
    await page.goto(story('integrations-appointment-creation--empty-slots'));
    const calendar = page.locator('lms-calendar');
    const start = page.getByRole('button', { name: 'Start draft' });
    const dialog = page.getByRole('dialog', { name: 'New appointment' });
    await expect(calendar.locator('.day-column')).toHaveCount(7);
    await start.focus();
    await page.keyboard.press('Enter');
    await expect(dialog).toContainText('2026-09-02 at 09:30');
    await expect(dialog.getByLabel('Title')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(start).toBeFocused();
    await expect(calendar.locator('lms-calendar-entry')).toHaveCount(0);

    const column = calendar.locator('.day-column').nth(2);
    const band = await column.boundingBox();
    await page.touchscreen.tap(band!.x + band!.width / 2, band!.y + (band!.height * 577) / 1440);
    await expect(dialog).toContainText('2026-09-02 at 09:30');
    await dialog.getByLabel('Title').fill('Review returns');
    await dialog.getByRole('button', { name: 'Add appointment' }).tap();
    await expect(dialog).toBeHidden();
    const card = calendar.getByRole('button', { name: /^Review returns/ });
    await card.tap();
    await expect(calendar.locator('lms-menu[open]')).toHaveCount(1);
    await expect(dialog).toBeHidden();
});

test('creates a single-day draft by dragging and accepts exact form endpoints without dragging', async ({
    page,
}) => {
    await page.goto(story('integrations-appointment-creation--empty-slots'));
    const calendar = page.locator('lms-calendar');
    const dialog = page.getByRole('dialog', { name: 'New appointment' });
    const submit = page.getByRole('button', { name: 'Start draft' });
    await page.getByLabel('Start time').fill('09:08');
    await page.getByLabel('End time').fill('10:41');
    await submit.focus();
    await page.keyboard.press('Enter');
    await expect(dialog).toContainText('2026-09-02 at 09:08 – 10:41');
    await dialog.getByRole('button', { name: 'Cancel' }).tap();
    await page.getByLabel('End time').fill('00:00');
    await submit.tap();
    await expect(dialog).toContainText('09:08 – 24:00');
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();

    const column = calendar.locator('.day-column').nth(2);
    const box = (await column.boundingBox())!;
    const move = (minute: number) =>
        page.mouse.move(box.x + box.width / 2, box.y + (box.height * minute) / 1440);
    await move(630);
    await page.mouse.down();
    await move(555);
    await expect(column.locator('[data-kalendus-range-preview]')).toBeVisible();
    await page.mouse.up();
    await expect(dialog).toContainText('2026-09-02 at 09:15 – 10:30');
    await dialog.getByLabel('Title').fill('Morning briefing');
    await dialog.getByRole('button', { name: 'Add appointment' }).click();
    await expect(calendar.locator('lms-calendar-entry')).toHaveCount(1);
    expect(await calendar.evaluate((el: Calendar) => el.entries[0].time)).toEqual({
        start: { hour: 9, minute: 15 },
        end: { hour: 10, minute: 30 },
    });
});

test('opens Mobile View inside the configured phone canvas', async ({ page }) => {
    // Leave enough room for the Storybook toolbar and addon panel.
    await page.setViewportSize({ width: 1400, height: 1200 });
    await page.goto('/?path=/story/components-kalendus--mobile-view');
    const frame = page.locator('#storybook-preview-iframe');
    await expect(
        frame.contentFrame().locator('lms-calendar').locator('lms-calendar-month'),
    ).toBeVisible();
    await expect.poll(async () => (await frame.boundingBox())?.width).toBe(375);
    await expect.poll(async () => (await frame.boundingBox())?.height).toBe(667);
});

test('keeps phone titles and localized view names whole without squeezing touch targets', async ({
    page,
}, info) => {
    for (const [id, width] of [
        ['default-theme', 360],
        ['year-view', 360],
        ['locale-french', 360],
        ['locale-japanese', 360],
        ['locale-italian', 390],
        ['locale-finnish', 390],
        ['locale-ukrainian', 390],
    ] as const) {
        await page.setViewportSize({ width, height: 800 });
        await page.goto(story(`components-kalendus--${id}`));
        const header = page.locator('lms-calendar-header');
        await expect(header.locator('.calendar-title')).toBeVisible();
        const labels = header.locator('.calendar-title > span, button');
        await expect(labels).toHaveCount(8);
        const broken = await labels.evaluateAll((elements) =>
            elements
                .filter((element) => {
                    const range = document.createRange();
                    range.selectNodeContents(element);
                    const box = element.getBoundingClientRect();
                    return (
                        range.getBoundingClientRect().height >
                            parseFloat(getComputedStyle(element).fontSize) * 1.6 ||
                        element.scrollWidth > element.clientWidth + 1 ||
                        (element.matches('button') && Math.min(box.width, box.height) < 44)
                    );
                })
                .map((element) => element.textContent?.trim()),
        );
        expect(broken, id).toEqual([]);
        if (id === 'default-theme') {
            const rows = page.locator('.agenda-event');
            await expect(rows).toHaveCount(3);
            await expect(rows.last()).toBeInViewport({ ratio: 0.99 });
            await expect(page.locator('.agenda-time').last()).toBeInViewport({ ratio: 0.99 });
        }
        await capture(page, info, id);
    }
});

// Model a 320 × 404 embed below a host toolbar. Day uses the real draft
// controllers; Month keeps its ordinary inline list.
async function phoneSchedule(page: Page, mode: 'day' | 'month') {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto(
        story(
            mode === 'day'
                ? 'integrations-appointment-creation--empty-slots'
                : 'calendar-viewport-matrix--month',
        ),
    );
    const calendar = page.locator('lms-calendar');
    await expect(
        calendar.locator(mode === 'day' ? '.day-column' : 'lms-calendar-month').first(),
    ).toBeVisible();
    await calendar.evaluate(async (el: Calendar, view: 'day' | 'month') => {
        el.style.cssText =
            'position:fixed;inset:auto 0 0;width:100%;height:calc(100dvh - 164px);font:15px system-ui;z-index:1';
        el.headerMode = 'external';
        el.viewMode = view;
        el.monthAgendaPresentation = 'full';
        el.showNowIndicator = true;
        const day = { year: 2026, month: 9, day: 2 };
        el.activeDate = day;
        // Let the host finish reflecting the new range before supplying its data.
        await el.updateComplete;
        await new Promise(requestAnimationFrame);
        const date = { start: day, end: day };
        const t = (m: number) => ({ hour: Math.floor(m / 60), minute: m % 60 });
        const timed = (id: string, start: number, end: number): CalendarEntry => ({
            id,
            heading: id,
            kind: 'timed',
            date,
            time: { start: t(start), end: t(end) },
        });
        el.entries = [
            { id: 'Birthday', heading: 'Birthday', kind: 'all-day', date },
            timed('School', 480, 510),
            timed('Standup', 540, 555),
            timed('Planning', 570, 630),
            timed('Product', 600, 690),
            timed('Check-in', 660, 690),
            timed('Lunch', 720, 780),
            timed('Deep work', 780, 900),
            timed('Call', 900, 915),
        ];
        const show = document.createElement('button');
        show.textContent = 'Show Lunch';
        show.style.cssText = 'position:fixed;inset:0 auto auto 0;z-index:2';
        show.onclick = () => void el.revealEntry('Lunch');
        document.body.append(show);
        await el.updateComplete;
    }, mode);
    return calendar;
}

test('distinguishes a free gap from busy bands and keeps a revealed row above all-day cards', async ({
    page,
}) => {
    const calendar = await phoneSchedule(page, 'day');
    const group = calendar.locator('.time-group');
    await expect(group).toContainText('6 events');
    const panel = calendar.locator('#timed-panel');
    const dialog = page.getByRole('dialog', { name: 'New appointment' });
    const column = calendar.locator('.timed-content');
    const tapMinute = async (minute: number) => {
        const box = (await column.boundingBox())!;
        await page.touchscreen.tap(box.x + box.width / 2, box.y + (minute * box.height) / 1440);
    };
    expect((await group.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    // Place the count below the midpoint so its list opens over the all-day band.
    await calendar.evaluate((el: Calendar) => el.scrollToTime({ hour: 6, minute: 15 }));
    await tapMinute(750);
    await expect(panel).toBeVisible();
    await expect(dialog).toBeHidden();
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
    await page.getByRole('button', { name: 'Show Lunch' }).tap();
    const lunch = panel.locator('[data-event-id="Lunch"]');
    await expect(lunch).toBeFocused();
    await expect(lunch).toHaveAttribute('data-revealed', '');
    await expect(lunch).toHaveCSS('outline-width', '3px');
    await expect(lunch).toBeInViewport({ ratio: 0.99 });
    // Hit-test where the all-day bar would otherwise intercept the panel header.
    expect(
        await calendar.evaluate((el: Calendar) => {
            const root = el.shadowRoot!;
            const box = root.querySelector('[data-event-id="Birthday"]')!.getBoundingClientRect();
            return !!root
                .elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
                ?.closest('#timed-panel');
        }),
    ).toBe(true);
    await panel.locator('.density-list-close').tap();
    await expect(calendar.locator('[data-revealed],lms-menu[open]')).toHaveCount(0);
    // Tap inside the 11:45 interval, clear of native touch rounding at the boundary.
    await tapMinute(710);
    await expect(dialog).toContainText('2026-09-02 at 11:45');
});

test('a pointer reveal marks the card briefly without moving focus or opening it', async ({
    page,
}) => {
    await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
    const calendar = await phoneSchedule(page, 'day');
    await page.getByRole('button', { name: 'Show Lunch' }).click();
    await expect(calendar.locator('.agenda-event[data-revealed]')).toBeFocused();
    expect(await calendar.evaluate((el: Calendar) => el.revealEntry('School'))).toBe(true);
    const school = calendar.locator('lms-calendar-entry[data-event-id="School"]');
    await expect(school).toBeFocused();
    await expect(school).toHaveAttribute('data-revealed', '');
    await expect(school).toHaveCSS('outline-style', 'solid');
    await expect(school).toHaveCSS('outline-width', '3px');
    await expect(school).toHaveCSS('animation-name', 'none');
    await expect(school).not.toHaveAttribute('data-revealed', '');
    await expect(school).toBeFocused();
    await expect(calendar.locator('lms-menu[open]')).toHaveCount(0);
    await page.keyboard.press('Enter');
    await expect(calendar.locator('lms-menu[open]')).toHaveCount(1);
});

test('exposes the first Month appointment without shrinking the date grid in short and tall phones', async ({
    page,
}) => {
    const calendar = await phoneSchedule(page, 'month');
    const month = calendar.locator('lms-calendar-month[compact]');
    const selected = month.locator('.indicator[data-date="2026-9-2"]');
    const first = calendar.locator('.agenda-event').first();
    for (const [width, height] of [
        [320, 568],
        [390, 844],
    ]) {
        await page.setViewportSize({ width, height });
        await expect(first).toContainText('Birthday');
        await expect(first).toBeInViewport({ ratio: 0.99 });
        await expect(month.locator('.indicator')).toHaveCount(42);
        expect((await selected.boundingBox())!.height).toBeGreaterThanOrEqual(44);
        expect((await first.boundingBox())!.height).toBeGreaterThanOrEqual(44);
        expect(await calendar.locator('.calendar-view').evaluate((el) => el.scrollTop)).toBe(0);
    }
    await page.setViewportSize({ width: 320, height: 568 });
    await selected.focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    await expect(calendar.locator('.agenda-count')).toContainText('0 events');
    await selected.tap();
    await expect(first).toBeInViewport({ ratio: 0.99 });
    await calendar.locator('.agenda-event').last().focus();
    expect(await calendar.locator('.calendar-view').evaluate((el) => el.scrollTop)).toBeGreaterThan(
        0,
    );
});

test('fits a complete touch week in Year before resorting to horizontal panning', async ({
    page,
}, info) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(story('calendar-viewport-matrix--year'));
    const viewport = page.locator('lms-calendar-year .scroll-container');
    const sunday = viewport.locator('[data-date="2026-11-22"]');
    await expect(sunday).toBeInViewport({ ratio: 0.99 });
    expect((await sunday.boundingBox())!.width).toBeGreaterThanOrEqual(44);
    const overflow = () => viewport.evaluate((el) => el.scrollWidth - el.clientWidth);
    await expect.poll(overflow).toBe(0);
    // 32px Storybook inset leaves the same 320px embed as a full-width phone.
    await page.setViewportSize({ width: 352, height: 568 });
    await expect.poll(overflow).toBe(0);
    await expect(sunday).toBeInViewport({ ratio: 0.99 });
    expect((await sunday.boundingBox())!.width).toBeGreaterThanOrEqual(44);
    await sunday.focus();
    await page.keyboard.press('F2');
    const week = viewport.locator('.cw-label:focus');
    await expect(week).toBeInViewport({ ratio: 0.99 });
    await page.keyboard.press('Escape');
    await expect(sunday).toBeFocused();
    await expect.poll(overflow).toBe(0);
    await page.setViewportSize({ width: 320, height: 740 });
    await expect.poll(overflow).toBeGreaterThan(0);
    await viewport.evaluate((el) => (el.scrollLeft = 0));
    await capture(page, info, 'year-start');
    await viewport.evaluate((el) => {
        el.scrollLeft = el.scrollWidth;
    });
    await expect(sunday).toBeInViewport({ ratio: 0.99 });
    expect((await sunday.boundingBox())!.width).toBeGreaterThanOrEqual(44);
    await capture(page, info, 'year-end');
    await viewport.evaluate((el) => (el.scrollTop = 0));
    await page.locator('lms-calendar').evaluate(async (el: Calendar) => {
        el.entries = [...el.entries];
        await el.updateComplete;
    });
    await page.setViewportSize({ width: 352, height: 568 });
    await expect(viewport.locator('#month-1')).toBeInViewport();
    await expect(viewport).toHaveJSProperty('scrollTop', 0);
});

test('starts Condensed Week with three readable days and fits fewer in a narrower canvas', async ({
    page,
}) => {
    await page.goto(story('components-kalendus--condensed-week-view'));
    const week = page.locator('lms-calendar-week');
    await expect(week.locator('.peek-indicators')).toBeVisible();
    await expect(week).toHaveJSProperty('visibleLength', 3);

    await page.setViewportSize({ width: 430, height: 900 });
    await expect(week).toHaveJSProperty('visibleLength', 2);
});

test('compares the requested Week maxima and adapts when the canvas narrows', async ({ page }) => {
    await page.goto(story('components-kalendus--condensed-week-modes'));
    const weeks = page.locator('lms-calendar-week');
    await expect(weeks).toHaveCount(4);
    const columns = () =>
        weeks.evaluateAll((nodes) =>
            nodes.map((node) => (node as HTMLElement & { visibleLength: number }).visibleLength),
        );
    await expect.poll(columns).toEqual([1, 2, 3, 5]);
    await page.setViewportSize({ width: 375, height: 667 });
    await expect
        .poll(async () =>
            (await columns()).every((value, i) => value > 0 && value <= [1, 2, 3, 5][i]),
        )
        .toBe(true);
    await expect.poll(async () => (await columns()).at(-1)).toBeLessThan(5);
});

test.describe('Desktop canvas layout', () => {
    test.use({ hasTouch: false, viewport: { width: 1440, height: 960 } });

    test('keeps the Docs canvas height stable and fits all twelve months without a scroll sliver', async ({
        page,
    }) => {
        await page.goto('/iframe.html?id=components-kalendus--docs&viewMode=docs');
        const calendar = page.locator('lms-calendar').first();
        await expect(calendar.locator('lms-calendar-month')).toBeVisible();
        const layout = () =>
            calendar.evaluate((element) => {
                const bounds = (node: Element) => {
                    const { x, y, width, height } = node.getBoundingClientRect();
                    return [x, y, width, height];
                };
                const root = element.shadowRoot!;
                return [
                    bounds(element),
                    bounds(root.querySelector('.calendar-container > header')!),
                    bounds(root.querySelector('.calendar-view')!),
                ];
            });
        const initial = await layout();
        expect(initial[0][3]).toBe(720);
        for (const view of ['day', 'week', 'year', 'month']) {
            await calendar.locator(`button[data-context="${view}"]`).click();
            const child = calendar.locator(`lms-calendar-${view}`);
            await expect(child).toBeVisible();
            await expect.poll(layout).toEqual(initial);
            if (view === 'year') {
                await expect(child.locator('.mini-month')).toHaveCount(12);
                await expect
                    .poll(() =>
                        child
                            .locator('.scroll-container')
                            .evaluate((node) => node.scrollHeight - node.clientHeight),
                    )
                    .toBe(0);
            }
        }
    });

    test('keeps the overflow button clear of previews at fractional row heights', async ({
        page,
    }) => {
        await page.goto(story('components-kalendus--default'));
        const month = page.locator('lms-calendar-month');
        const overflow = month.locator('.summary[data-date="2026-11-15"]');
        await expect(overflow).toBeVisible();
        await expect
            .poll(() =>
                overflow.evaluate((button) => {
                    const target = button.getBoundingClientRect();
                    const week = button.closest('.week')!;
                    const { height } = week.getBoundingClientRect();
                    const cards = [...week.querySelectorAll<HTMLSlotElement>('.entries slot')]
                        .flatMap((slot) =>
                            slot.assignedElements().map((entry) => ({ slot, entry })),
                        )
                        .filter(({ entry }) => entry.matches('lms-calendar-entry'));
                    const overlaps = (a: DOMRect, b: DOMRect) =>
                        a.left < b.right &&
                        a.right > b.left &&
                        a.top < b.bottom &&
                        a.bottom > b.top;
                    const unrendered: string[] = [];
                    const obscuring: string[] = [];
                    const sameDayPreviews: string[] = [];
                    for (const { slot, entry } of cards) {
                        const heading = (entry as HTMLElement & { heading: string }).heading;
                        const box = entry.getBoundingClientRect();
                        if (
                            box.width <= 0 ||
                            box.height <= 0 ||
                            getComputedStyle(entry).visibility !== 'visible' ||
                            !overlaps(box, slot.closest('.day')!.getBoundingClientRect())
                        ) {
                            unrendered.push(heading);
                        } else if (slot.name === button.getAttribute('data-date')) {
                            sameDayPreviews.push(heading);
                        }
                        if (overlaps(box, target)) obscuring.push(heading);
                    }
                    return {
                        fractional: Math.abs(height - Math.round(height)) >= 0.125,
                        sameDayPreviews,
                        unrendered,
                        obscuring,
                    };
                }),
            )
            .toEqual({
                fractional: true,
                sameDayPreviews: expect.arrayContaining(['Morning Standup']),
                unrendered: [],
                obscuring: [],
            });
        const bounds = (await overflow.boundingBox())!;
        expect(bounds.width).toBeGreaterThanOrEqual(24);
        expect(bounds.height).toBeGreaterThanOrEqual(24);
        await overflow.focus();
        await expect(overflow).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(page.locator('lms-calendar-day')).toBeVisible();
        await expect(page.locator('lms-calendar')).toHaveJSProperty('activeDate', {
            year: 2026,
            month: 11,
            day: 15,
        });
    });
});

test('loads the Kalendus Docs entry with one live calendar at phone width', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('/iframe.html?id=components-kalendus--docs&viewMode=docs');
    await expect(page.getByRole('heading', { level: 1, name: /Kalendus$/ })).toBeVisible();
    await expect(page.locator('lms-calendar')).toHaveCount(1);
    await expect(page.getByRole('link', { name: 'Browse Month → Agenda → Week' })).toBeVisible();
    await expect
        .poll(() =>
            page.evaluate(
                () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
            ),
        )
        .toBeLessThanOrEqual(1);
});

test('follows Docs and matrix links to the intended production stories and preset', async ({
    page,
}) => {
    await page.setViewportSize({ width: 1400, height: 1100 });
    const preview = page.frameLocator('#storybook-preview-iframe');
    const openDocs = () => page.goto('/?path=/docs/components-kalendus--docs');

    await openDocs();
    await preview.getByRole('link', { name: 'Browse Month → Agenda → Week' }).click();
    await expect(page).toHaveURL(
        /path=\/story\/design-comparisons-presentation-variants--library-browse-journey/,
    );
    const calendar = preview.locator('lms-calendar');
    await expect(calendar.locator('lms-calendar-month')).toBeVisible();
    await expect(calendar).toHaveJSProperty('monthAgendaPresentation', 'accordion');

    await openDocs();
    await preview.getByRole('link', { name: 'Review one view at several embed sizes' }).click();
    await expect(page).toHaveURL(/path=\/story\/calendar-viewport-matrix--matrix/);
    await preview.getByRole('link', { name: 'Year at 320 by 740 (Large text + RTL)' }).click();
    await expect
        .poll(() => new URL(page.url()).searchParams.get('path'))
        .toBe('/story/calendar-viewport-matrix--year');
    await expect(calendar.locator('lms-calendar-year')).toBeVisible();
    await expect(calendar).toHaveAttribute('dir', 'rtl');
    await expect(calendar).toHaveCSS('font-size', '24px');
    await expect(calendar).toHaveCSS('inline-size', '288px');
    await expect(calendar).toHaveCSS('block-size', '708px');
});

test('remeasures a hidden Week at its new width and height on reveal', async ({ page }) => {
    await page.goto(story('calendar-viewport-matrix--week'));
    const calendar = page.locator('lms-calendar');
    const week = calendar.locator('lms-calendar-week');
    const timeline = week.locator('.week-scroll');
    await calendar.evaluate((element) => {
        element.style.inlineSize = '1100px';
        element.style.blockSize = '900px';
    });
    await expect(week).toHaveJSProperty('visibleLength', 7);
    await expect.poll(() => timeline.evaluate((node) => node.clientHeight)).toBeGreaterThan(600);

    await calendar.evaluate((element) => {
        element.style.display = 'none';
        element.style.inlineSize = '360px';
        element.style.blockSize = '390px';
    });
    await expect(calendar).toBeHidden();
    await calendar.evaluate((element) => element.style.removeProperty('display'));
    await expect(week).toHaveJSProperty('visibleLength', 2);
    const measure = () => timeline.evaluate((node) => node.clientHeight);
    await expect.poll(measure).toBeLessThan(390);
    const revealedHeight = await measure();
    expect(revealedHeight).toBeGreaterThan(0);

    // Compare with the same embed resized while visible, rather than prescribing
    // an axis height that includes variable toolbar and all-day geometry.
    await page.reload();
    await calendar.evaluate((element) => {
        element.style.inlineSize = '360px';
        element.style.blockSize = '390px';
    });
    await expect(week).toHaveJSProperty('visibleLength', 2);
    await expect.poll(measure).toBe(revealedHeight);
});

test('shares Year panning at phone width and keeps the Arabic date controls reachable', async ({
    page,
}) => {
    await page.setViewportSize({ width: 320, height: 740 });
    await page.goto(
        `${story('calendar-viewport-matrix--year')}&args=locale:ar;fontSize:24;yearDensity:count;events:dense`,
    );
    const calendar = page.locator('lms-calendar');
    await expect(calendar).toHaveAttribute('dir', 'rtl');
    const year = calendar.locator('lms-calendar-year');
    const viewport = year.locator('.scroll-container');
    const shift = await viewport.evaluate((scroller) => {
        const months = [...scroller.querySelectorAll('.mini-month')];
        const read = (selector: string) =>
            months.map((month) => month.querySelector(selector)!.getBoundingClientRect().left);
        const heading = '.month-label';
        const days = '.weekday-header';
        const headings = read(heading);
        const weekdays = read(days);
        scroller.scrollLeft = -scroller.scrollWidth;
        return {
            pan: -scroller.scrollLeft,
            labelDrift: Math.max(...read(heading).map((left, i) => Math.abs(left - headings[i]))),
            gridDrift: Math.max(
                ...read(days).map((left, i) => Math.abs(left - weekdays[i] + scroller.scrollLeft)),
            ),
            pageOverflow: document.documentElement.scrollWidth - innerWidth,
        };
    });
    expect(shift.pan).toBeGreaterThan(0);
    expect(shift.labelDrift).toBeLessThan(1);
    expect(shift.gridDrift).toBeLessThan(1);
    expect(shift.pageOverflow).toBeLessThanOrEqual(1);

    const date = year.locator('[data-date="2026-11-17"]');
    await expect(date.locator('.event-count')).toHaveText(new Intl.NumberFormat('ar').format(70));
    const bounds = (await date.boundingBox())!;
    expect(bounds.width).toBeGreaterThanOrEqual(44);
    expect(bounds.height).toBeGreaterThanOrEqual(44);
    await date.focus();
    await page.keyboard.press('ArrowLeft');
    await expect(year.locator('[data-date="2026-11-18"]')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(calendar.locator('lms-calendar-month')).toBeVisible();
});

test('reads and exports from Agenda, compares Week, and returns to the open event', async ({
    page,
    browserName,
}, info) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(story('design-comparisons-presentation-variants--library-browse-journey'));
    const calendar = page.locator('lms-calendar');
    const header = calendar.locator('lms-calendar-header');
    const view = (name: string) => header.getByRole('button', { name, exact: true });
    const month = calendar.locator('lms-calendar-month');
    const tuesday = month.locator('.indicator[data-date="2026-11-17"]');
    const agenda = calendar.locator('.accordion-agenda');
    const row = (name: RegExp) => agenda.getByRole('button', { name });

    const count = tuesday.locator('.activity[data-count-summary]');
    await expect(count).toHaveText('58');
    await expect(count).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(count).toBeInViewport({ ratio: 0.99 });
    await capture(page, info, 'dense-month-counts');
    await tuesday.tap();
    await row(/^Exhibition/).tap();
    await agenda.locator('header').getByRole('button', { name: 'Month', exact: true }).tap();
    await expect(tuesday).toBeFocused();
    await expect(month.locator('[data-traced-date]')).toHaveCount(4);
    await capture(page, info, 'month-span-trace');

    await tuesday.tap();
    await agenda.getByRole('button', { name: 'Timed', exact: true }).tap();
    await expect(agenda.getByRole('heading', { name: 'Timed', exact: true })).toBeFocused();
    await expect(row(/^Five-minute briefing/)).toContainText(/9:00\s*AM\s*–\s*9:05\s*AM/);
    const workshop = row(/^Long workshop/);
    await workshop.tap();
    await expect(agenda.locator('.agenda-details')).toContainText('You can leave at any time');
    await capture(page, info, 'agenda-workshop-open');

    // Chromium can verify the download path; both engines check the cancelable request.
    const allowDownload = browserName === 'chromium';
    await calendar.evaluate((element, allow) => {
        const node = element as Calendar;
        node.addEventListener(
            'export-entry',
            (event) => {
                if (!allow) event.preventDefault();
                node.dataset.canonicalExport = String(
                    event.cancelable &&
                        event.detail.entry ===
                            node.entries.find((entry) => entry.id === 'Long workshop'),
                );
            },
            { once: true },
        );
    }, allowDownload);
    const download = agenda.getByRole('button', { name: 'Download .ics' });
    if (allowDownload) {
        const [file] = await Promise.all([page.waitForEvent('download'), download.tap()]);
        expect(file.suggestedFilename()).toBe('Long workshop.ics');
        expect(await file.failure()).toBeNull();
    } else {
        await download.tap();
    }
    await expect(calendar).toHaveAttribute('data-canonical-export', 'true');

    await view('Week').tap();
    const week = calendar.locator('lms-calendar-week');
    await expect(week).toBeVisible();
    const studio = week.getByRole('button', { name: /^Studio check-in/ });
    const pager = week.locator('.peek-indicator');
    const needsNextWindow = (await studio.count()) === 0;
    if (needsNextWindow) await pager.last().tap();
    await studio.tap();
    const inspector = calendar.getByRole('dialog');
    await expect(inspector).toContainText(/9:00\s*AM\s*–\s*9:45\s*AM/);
    await capture(page, info, 'week-studio-inspector');
    await inspector.getByRole('button', { name: 'Close', exact: true }).tap();
    if (needsNextWindow) await pager.first().tap();
    await view('Month').tap();
    await expect(workshop).toHaveAttribute('aria-expanded', 'true');
});

test('opens the same continuous all-day event from Month and Week', async ({ page }, info) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(story('calendar-viewport-matrix--month'));
    const calendar = page.locator('lms-calendar');
    await calendar.evaluate((element) => {
        const host = element as Calendar;
        const canonical = host.entries.find((entry) => entry.id === 'exhibition');
        host.addEventListener('export-entry', (event) => {
            event.preventDefault();
            host.dataset.canonicalSpanExport = String(
                event.cancelable && event.detail.entry === canonical,
            );
        });
    });
    for (const mode of ['month', 'week']) {
        const grid = calendar.locator(`lms-calendar-${mode}`);
        const bar = grid.getByRole('button', { name: /^Courtyard exhibition/ });
        await expect(bar).toHaveCount(1);
        await capture(page, info, `${mode}-all-day-bar`);
        const bounds = (await bar.boundingBox())!;
        expect(bounds.width).toBeGreaterThan(400);
        await bar.focus();
        // Hit the opposite end, in a different date column from the anchor.
        await bar.click({ position: { x: bounds.width - 8, y: bounds.height / 2 } });
        const dialog = calendar.getByRole('dialog');
        await expect(dialog).toContainText(/Nov 16, 2026.*Nov 19, 2026/);
        await dialog.getByRole('button', { name: 'Export as ICS' }).click();
        await expect(calendar).toHaveAttribute('data-canonical-span-export', 'true');
        await calendar.evaluate(
            (element) => delete (element as Calendar).dataset.canonicalSpanExport,
        );
        await page.keyboard.press('Escape');
        await expect(bar).toBeFocused();
        if (mode === 'month')
            await calendar
                .locator('lms-calendar-header')
                .getByRole('button', { name: 'Week', exact: true })
                .click();
    }
});

test('returns from a dense all-day list to the same part of a shallow Week', async ({
    page,
}, info) => {
    await page.setViewportSize({ width: 844, height: 390 });
    await page.goto(`${story('calendar-viewport-matrix--week')}&args=events:dense;fontSize:24`);
    const calendar = page.locator('lms-calendar');
    const week = calendar.locator('lms-calendar-week');
    const count = calendar.locator('.all-day-count').first();
    await expect(count).toBeVisible();
    const pager = week.locator('.peek-indicators');
    await expect(pager).toBeVisible();
    expect((await pager.boundingBox())!.height).toBeLessThan(48);
    const scroller = week.locator('.week-scroll');
    await scroller.focus();
    await expect(scroller).toBeFocused();
    await expect(scroller).toBeInViewport({ ratio: 0.9 });
    expect((await scroller.boundingBox())!.height).toBeGreaterThanOrEqual(120);
    await scroller.evaluate((element) => {
        const style = getComputedStyle(element);
        const scale = parseFloat(style.getPropertyValue('--minute-height'));
        element.scrollTop = parseFloat(style.paddingTop) + 540 * scale;
    });
    const visibleMinute = () =>
        scroller.evaluate((element) => {
            const style = getComputedStyle(element);
            return (
                (element.scrollTop - parseFloat(style.paddingTop)) /
                parseFloat(style.getPropertyValue('--minute-height'))
            );
        });
    await expect.poll(async () => Math.abs((await visibleMinute()) - 540)).toBeLessThan(2);
    const before = await visibleMinute();
    await capture(page, info, 'shallow-week');

    await count.tap();
    const list = calendar.locator('[data-density-list]');
    await expect(list.getByRole('heading').first()).toBeFocused();
    await expect(list.getByRole('button', { name: /^Community project/ }).first()).toBeVisible();
    await capture(page, info, 'shallow-week-all-day-list');
    await list.getByRole('button', { name: 'Close', exact: true }).tap();
    await expect(count).toBeFocused();
    await expect(count).toBeInViewport();
    await expect.poll(async () => Math.abs((await visibleMinute()) - before)).toBeLessThan(2);
});

// macOS WebKit needs Option+Tab to include native buttons.
const buttonTab = (browser: string) =>
    browser === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab';

test('keeps the all-day list and its return focus visible in a 400 × 220 Week', async ({
    page,
    browserName,
}) => {
    await page.setViewportSize({ width: 432, height: 252 });
    await page.goto(
        `${story('calendar-viewport-matrix--week')}&args=events:dense;locale:ar;fontSize:24`,
    );
    const calendar = page.locator('lms-calendar');
    const count = calendar.locator('.all-day-count').first();
    const list = calendar.locator('[data-density-list]');
    const close = list.locator('.density-list-close');
    const timeline = calendar.locator('lms-calendar-week .timeline');
    const tab = buttonTab(browserName);
    await expect(count).toBeVisible();
    // Give the page room to scroll in either direction, unlike a bare iframe.
    await page.evaluate(() => {
        document.body.style.borderBlock = '300px solid transparent';
        window.scrollTo(0, 300);
    });
    await calendar.evaluate((el: Calendar) => el.scrollToTime({ hour: 9, minute: 0 }));
    const position = () => timeline.evaluate((el) => el.scrollTop);
    const initial = await position();
    expect(initial).toBeGreaterThan(0);
    await count.scrollIntoViewIfNeeded();
    await count.focus();
    const pageTop = await page.evaluate(() => window.scrollY);
    expect(pageTop).toBeGreaterThan(0);
    for (const key of ['Enter', 'Escape']) {
        await page.keyboard.press('Enter');
        const heading = list.getByRole('heading').first();
        await expect(heading).toBeFocused();
        await expect(heading).toBeInViewport({ ratio: 0.99 });
        await expect(close).toBeInViewport({ ratio: 0.99 });
        await page.keyboard.press(tab);
        await expect(close).toBeFocused();
        if (key === 'Escape') {
            await page.keyboard.press(tab);
            const first = list.locator('.agenda-event').first();
            await expect(first).toBeFocused();
            await expect(first).toBeInViewport({ ratio: 0.8 });
        }
        await page.keyboard.press(key);
        await expect(list).toHaveCount(0);
        await expect(count).toBeFocused();
        await expect(count).toBeInViewport({ ratio: 0.99 });
        await expect.poll(position).toBeCloseTo(initial, 0);
        expect(await page.evaluate(() => window.scrollY)).toBe(pageTop);
    }
});

test('keeps the focused timed row visible when the panel changes scroll containers', async ({
    page,
    browserName,
}) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await page.goto(
        `${story('calendar-viewport-matrix--week')}&args=events:dense;locale:ar;fontSize:24`,
    );
    const calendar = page.locator('lms-calendar');
    const timeline = calendar.locator('lms-calendar-week .timeline');
    const group = calendar.locator('.time-group').last();
    await expect(group).toBeVisible();
    // The toolbar's height varies with platform fonts. Straddle the timeline
    // container's 14em breakpoint, not a particular pair of viewport heights.
    const { short, tall } = await calendar.locator('.timeline-body').evaluate((body) => {
        const outside = window.innerHeight - body.getBoundingClientRect().height;
        const em = parseFloat(getComputedStyle(body).fontSize);
        return { short: Math.round(outside + 13 * em), tall: Math.round(outside + 15 * em) };
    });
    await page.setViewportSize({ width: 360, height: short });
    await group.scrollIntoViewIfNeeded();
    await group.focus();
    const before = await timeline.evaluate((el) => el.scrollTop);
    await page.keyboard.press('Enter');
    const panel = calendar.locator('#timed-panel');
    const rows = panel.locator('#agenda-events');
    const last = rows.locator('.agenda-event').last();
    await expect(rows).toHaveCSS('overflow-y', 'visible');
    await expect(panel.getByRole('heading')).toBeFocused();
    const tab = buttonTab(browserName);
    const steps = 1 + (await rows.locator('.agenda-event').count());
    for (let i = 0; i < steps; i++) await page.keyboard.press(tab);
    await expect(last).toBeFocused();
    await expect(last).toBeInViewport({ ratio: 0.8 });
    for (const height of [tall, short]) {
        await page.setViewportSize({ width: 360, height });
        await expect(rows).toHaveCSS('overflow-y', height === tall ? 'auto' : 'visible');
        await expect(last).toBeInViewport({ ratio: 0.99 });
        await expect(last).toBeFocused();
        expect(await page.evaluate(() => window.scrollY)).toBe(0);
    }
    await page.keyboard.press('Escape');
    await expect(group).toBeFocused();
    await expect(group).toBeInViewport({ ratio: 0.99 });
    expect(await timeline.evaluate((el) => el.scrollTop)).toBeCloseTo(before, 0);
});

test('keeps separate appointments visible as Week gains enough space to fit the day', async ({
    page,
}, info) => {
    await page.setViewportSize({ width: 422, height: 900 });
    await page.goto(
        `${story('design-comparisons-presentation-variants--timed-density')}&args=embedHeight:640`,
    );
    const calendar = page.locator('lms-calendar');
    const cards = calendar.locator('lms-calendar-entry[slot^="timed"]');
    const group = calendar.getByRole('button', { name: /^5 events:.*Nov 17/ });
    await expect(cards).toHaveCount(7);
    await expect(group).toHaveCount(0);

    await calendar.evaluate((element: Calendar) => (element.style.blockSize = '720px'));
    await expect(calendar.locator('lms-calendar-week')).toHaveJSProperty('scrollTimeGrid', true);
    await expect(cards).toHaveCount(7);
    await expect(group).toHaveCount(0);
    await capture(page, info, 'separate-appointments-detail');
});

test('keeps the hourly five-minute appointments separate in Day and one-column Week', async ({
    page,
}) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto(story('components-kalendus--extreme-edge-cases'));
    const calendar = page.locator('lms-calendar');
    const cards = calendar.locator('lms-calendar-entry[slot^="timed"]');
    for (const mode of ['day', 'week'] as const) {
        await calendar.evaluate((element: Calendar, mode) => {
            element.activeDate = { ...element.activeDate, day: 12 };
            element.viewMode = mode;
        }, mode);
        await expect(calendar).toHaveAttribute('data-view-mode', mode);
        await expect(cards).toHaveCount(12);
        await expect(calendar.locator('.time-group')).toHaveCount(0);
    }
});

test('inspects one local timed group without replacing the mobile Day grid', async ({
    page,
}, info) => {
    await page.setViewportSize({ width: 414, height: 896 });
    await page.goto(story('components-kalendus--extreme-edge-cases'));
    const calendar = page.locator('lms-calendar');
    await calendar.evaluate((element: Calendar) => {
        element.activeDate = { ...element.activeDate, day: 15 };
        element.viewMode = 'day';
    });
    const groups = calendar.locator('.time-group');
    await expect(groups).toHaveCount(9);
    await expect(calendar.locator('lms-calendar-entry[slot^="timed"]')).toHaveCount(2);
    const group = groups.first();
    await group.scrollIntoViewIfNeeded();
    const timeline = await calendar.locator('lms-calendar-day .timeline').elementHandle();
    const start = await timeline.evaluate((node) => node.scrollTop);
    await group.tap();
    const panel = calendar.locator('#timed-panel');
    await expect(panel.getByRole('heading')).toBeFocused();
    await expect(panel.getByRole('listitem')).toHaveCount(3);
    await expect(panel.getByRole('listitem').first()).toBeInViewport({ ratio: 0.99 });
    await expect(group).toHaveAttribute('aria-expanded', 'true');
    await expect(group).toBeInViewport();
    expect(await timeline.evaluate((node) => [node.isConnected, node.scrollTop])).toEqual([
        true,
        start,
    ]);
    await capture(page, info, 'timed-group-in-context');
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
    await expect(group).toBeFocused();
    await expect(group).toHaveAttribute('aria-expanded', 'false');
});

test('scrolls the timed group rows without moving the header or Week timeline', async ({
    page,
}, info) => {
    await page.setViewportSize({ width: 414, height: 896 });
    await page.goto(story('components-kalendus--extreme-edge-cases'));
    const calendar = page.locator('lms-calendar');
    await calendar.evaluate((element: Calendar) => {
        element.viewMode = 'week';
    });
    const group = calendar.locator('.time-group').filter({ hasText: '11:45 AM' });
    await group.scrollIntoViewIfNeeded();
    const timeline = calendar.locator('lms-calendar-week .timeline');
    const scrollTop = () => timeline.evaluate((element) => element.scrollTop);
    const initialMinuteOffset = await scrollTop();
    await group.tap();
    const panel = calendar.locator('#timed-panel');
    const header = panel.locator('header');
    const close = header.getByRole('button', { name: 'Close', exact: true });
    const rows = panel.locator('#agenda-events');
    await expect(rows.getByRole('listitem')).toHaveCount(6);
    const headerBefore = await header.boundingBox();
    await rows.evaluate((element) => {
        element.scrollTop = element.scrollHeight;
    });
    expect(await rows.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
    expect(await panel.evaluate((element) => element.scrollTop)).toBe(0);
    expect(await header.boundingBox()).toEqual(headerBefore);
    expect((await rows.boundingBox())!.y).toBeGreaterThanOrEqual(
        headerBefore!.y + headerBefore!.height - 0.5,
    );
    await expect(rows.getByRole('listitem').last()).toBeInViewport({ ratio: 0.99 });
    await expect(group).toBeInViewport();
    expect(await scrollTop()).toBe(initialMinuteOffset);
    await capture(page, info, 'week-timed-group-scrolled');
    await close.tap();
    await expect(panel).toHaveCount(0);
    await expect(group).toBeFocused();
    expect(await scrollTop()).toBe(initialMinuteOffset);
});
