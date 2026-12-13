import { expect, fixture, html, waitUntil } from '@open-wc/testing';

import type Calendar from '../../../src/lms-calendar.js';
import type { ViewMode } from '../../../src/lms-calendar.js';
import '../../../src/lms-calendar.js';

const date = { year: 2026, month: 9, day: 2 };
async function make(mode: ViewMode, width = 1050) {
    const calendar = await fixture<Calendar>(html`<lms-calendar locale="en" .activeDate=${date}
        view-mode=${mode} style="width:${width}px;height:540px;font-size:16px"></lms-calendar>`);
    await calendar.localeReady;
    await waitUntil(() => Math.abs(calendar._calendarWidth - width + 2) < 1);
    await calendar.updateComplete;
    return calendar;
}

const header = (el: Calendar) => el.shadowRoot!.querySelector('lms-calendar-header')!.shadowRoot!;
const title = (el: Calendar) =>
    header(el).querySelector('.view-detail.active')!.textContent!.trim();
const grid = (el: Calendar) => el.shadowRoot!.querySelector('lms-calendar-day, lms-calendar-week')!;

describe('Host-owned toolbar', () => {
    it('reclaims the toolbar space while retaining the named region, live status and Week controls', async () => {
        const el = await make('week', 420);
        const root = el.shadowRoot!;
        const before = grid(el).clientHeight;
        const fullWeek = title(el);
        const range = el.visibleRange;
        expect(el.headerMode).to.equal('builtin');
        const commits: string[] = [];
        el.addEventListener('calendar-state-change', () => commits.push(el.rangeTitle));
        el.setAttribute('header-mode', 'external');
        await el.updateComplete;
        expect(root.querySelector('header, lms-calendar-header')).to.equal(null);
        expect(grid(el).clientHeight).to.be.greaterThan(before + 40);
        expect(root.querySelector('.calendar-view[role=region]')!.getAttribute('aria-label'))
            .to.equal(root.querySelector('[aria-live=polite]')!.textContent)
            .and.not.to.equal('');
        expect(el.rangeTitle).to.equal(fullWeek);
        expect(el.visibleRange).to.deep.equal(range);
        expect(commits).to.be.empty;
        const week = grid(el).shadowRoot!;
        expect(week.querySelector('#window-position')!.textContent).to.include('/7');
        week.querySelectorAll<HTMLButtonElement>('.peek-indicator')[1].click();
        await el.updateComplete;
        expect(el.rangeTitle).to.equal(fullWeek);
        expect(el.visibleRange).not.to.deep.equal(range);
        el.navigate('next');
        await el.updateComplete;
        expect(el.activeDate).to.deep.equal({ ...date, day: 7 });
        expect(el.rangeTitle).not.to.equal(fullWeek);
        expect(commits.at(-1)).to.equal(el.rangeTitle);
        el.headerMode = 'builtin';
        await el.updateComplete;
        expect(title(el)).to.equal(el.rangeTitle);
    });

    for (const mode of ['day', 'week', 'month', 'year'] as const) {
        it(`matches built-in ${mode} titles and paging through a year boundary`, async () => {
            const el = await make(mode);
            const external = await make(mode);
            external.headerMode = 'external';
            el.firstDayOfWeek = external.firstDayOfWeek = 0;
            el.activeDate = external.activeDate = { year: 2026, month: 12, day: 31 };
            await Promise.all([el.updateComplete, external.updateComplete]);
            const seen: string[] = [];
            external.addEventListener('calendar-state-change', () =>
                seen.push(external.rangeTitle),
            );
            for (const command of ['next', 'previous', 'today'] as const) {
                const prior = external.rangeTitle;
                header(el).querySelector<HTMLButtonElement>(`[name=${command}]`)!.click();
                external.navigate(command);
                expect(external.rangeTitle).to.equal(prior);
                await Promise.all([el.updateComplete, external.updateComplete]);
                expect(external.activeDate).to.deep.equal(el.activeDate);
                expect(external.visibleRange).to.deep.equal(el.visibleRange);
                expect(external.rangeTitle).to.equal(title(el));
                expect(seen.at(-1)).to.equal(title(el));
            }
        });
    }

    it('keeps locale-only changes out of the committed state event and reports the translated title at locale-ready', async () => {
        const el = await make('month');
        el.headerMode = 'external';
        const english = el.rangeTitle;
        let localized = '';
        let commits = 0;
        el.addEventListener('calendar-state-change', () => commits++);
        el.addEventListener('locale-ready', () => (localized = el.rangeTitle));
        el.locale = 'de';
        await el.localeReady;
        expect(commits).to.equal(0);
        expect(localized).to.equal(el.rangeTitle);
        // September is spelled identically in English and German; use Arabic as well.
        el.locale = 'ar';
        await el.localeReady;
        expect(localized).not.to.equal(english);
        expect(el.getAttribute('dir')).to.equal('rtl');
        el.headerMode = 'builtin';
        await el.updateComplete;
        expect(title(el)).to.equal(localized);
        expect(commits).to.equal(0);
    });

    it('retains the committed title during synchronous owner reentry', async () => {
        const el = await make('day');
        const day = el.rangeTitle;
        el.headerMode = 'external';
        const seen: string[] = [];
        el.addEventListener('calendar-state-change', ({ detail }) => {
            if (detail.viewMode === 'year') el.viewMode = 'day';
            seen.push(el.rangeTitle);
        });
        el.viewMode = 'year';
        await waitUntil(() => seen.length === 2);
        expect(seen).to.deep.equal(['2026', day]);
    });

    it('pages by day and uses the day heading inside accordion Agenda', async () => {
        const el = await make('month', 360);
        el.monthAgendaPresentation = 'accordion';
        await el.updateComplete;
        el.shadowRoot!.querySelector('lms-calendar-month')!
            .shadowRoot!.querySelector<HTMLButtonElement>('.indicator[data-date="2026-9-2"]')!
            .click();
        await el.updateComplete;
        expect(el.rangeTitle).to.equal(title(el));
        el.headerMode = 'external';
        el.navigate('next');
        await el.updateComplete;
        expect(el.visibleRange).to.deep.equal({ start: '2026-09-03', end: '2026-09-04' });
        const agenda = el.rangeTitle;
        el.viewMode = 'day';
        await el.updateComplete;
        expect(el.rangeTitle).to.equal(agenda);
    });
});
