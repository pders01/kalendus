import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';

import type Calendar from '../../../src/lms-calendar.js';
import type { CalendarEntryRequest, ViewMode } from '../../../src/lms-calendar.js';
import '../../../src/lms-calendar.js';

const date = { year: 2026, month: 9, day: 2 };
const appointment: CalendarEntry = {
    id: 'planning',
    kind: 'timed',
    heading: 'Planning',
    color: '#0000ff',
    date: { start: date, end: date },
    time: { start: { hour: 9, minute: 30 }, end: { hour: 10, minute: 30 } },
};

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
const timeline = (el: Calendar) => grid(el).shadowRoot!.querySelector<HTMLElement>('.timeline')!;
function timeTop(el: Calendar, minute: number) {
    return (
        parseFloat(getComputedStyle(timeline(el)).paddingTop) +
        minute * parseFloat(getComputedStyle(grid(el)).getPropertyValue('--minute-height'))
    );
}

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

describe('Positioning and inspection', () => {
    for (const mode of ['day', 'week'] as const) {
        it(`positions ${mode} once after layout and respects manual scrolling across refresh`, async () => {
            const el =
                await fixture<Calendar>(html`<lms-calendar style="width:900px;height:420px;display:none"
                .activeDate=${date} .initialScrollTime=${{ hour: 9, minute: 15 }} scroll-time-grid
                view-mode=${mode} header-mode="external"></lms-calendar>`);
            await el.localeReady;
            el.style.display = 'block';
            await waitUntil(() => Math.abs(timeline(el).scrollTop - timeTop(el, 555)) <= 1);
            const scroll = timeline(el);
            scroll.scrollTop = 100;
            el.entries = [appointment];
            await el.updateComplete;
            await nextFrame();
            expect(scroll.scrollTop).to.be.closeTo(100, 1);
            expect(await el.scrollToTime({ hour: 24, minute: 0 })).to.equal(false);
            expect(scroll.scrollTop).to.be.closeTo(100, 1);
            expect(await el.scrollToTime({ hour: 11, minute: 25 })).to.equal(true);
            expect(scroll.scrollTop).to.be.closeTo(timeTop(el, 685), 1);
            expect(await el.scrollToTime({ hour: 23, minute: 59 })).to.equal(true);
            expect(scroll.scrollTop).to.be.closeTo(scroll.scrollHeight - scroll.clientHeight, 1);
            el.viewMode = 'month';
            expect(await el.scrollToTime('now')).to.equal(false);
        });
    }

    it('captures the requested wall time before waiting for layout', async () => {
        const el = await make('day');
        el.scrollTimeGrid = true;
        const target = { hour: 9, minute: 15 };
        const positioned = el.scrollToTime(target);
        target.hour = 21;
        target.minute = 45;
        expect(await positioned).to.equal(true);
        expect(timeline(el).scrollTop).to.be.closeTo(timeTop(el, 555), 1);
    });

    it('keeps the now line below card text and marks the leading edge above the card', async () => {
        const el = await make('day');
        el.navigate('today');
        const today = el.activeDate;
        el.entries = [{ ...appointment, date: { start: today, end: today } }];
        el.showNowIndicator = true;
        await el.updateComplete;
        const line = timeline(el).querySelector<HTMLElement>('.now-indicator')!;
        const card = el.shadowRoot!.querySelector('lms-calendar-entry')!;
        const layer = Number(getComputedStyle(card).zIndex);
        const stroke = getComputedStyle(line);
        const tick = getComputedStyle(line, '::before');
        // With no stacking context of its own the stroke can sit behind the
        // opaque card while the narrow tick remains visible above the rail.
        expect(stroke.zIndex).to.equal('auto');
        expect(parseFloat(stroke.borderBlockStartWidth)).to.be.greaterThan(0);
        expect(Number(tick.zIndex)).to.be.greaterThan(layer);
        expect(parseFloat(tick.inlineSize)).to.be.within(
            1,
            parseFloat(getComputedStyle(card, '::before').width),
        );
        expect(tick.pointerEvents).to.equal('none');
    });

    it('waits for the first scrollable grid, does not reapply across views and lets the last command win', async () => {
        const el = await make('month');
        el.initialScrollTime = { hour: 8, minute: 0 };
        el.style.height = '1100px';
        el.viewMode = 'day';
        expect(await el.scrollToTime('now')).to.equal(false);
        el.scrollTimeGrid = true;
        await waitUntil(() => Math.abs(timeline(el).scrollTop - timeTop(el, 480)) <= 1);
        expect(
            await Promise.all([el.scrollToTime('now'), el.scrollToTime({ hour: 6, minute: 0 })]),
        ).to.deep.equal([false, true]);
        el.viewMode = 'week';
        await el.updateComplete;
        await waitUntil(() => Math.abs(timeline(el).scrollTop - timeTop(el, 360)) <= 2);
    });

    it('draws a non-interactive local now line only in today’s column and centers now within scroll limits', async () => {
        const el = await make('week');
        el.navigate('today');
        el.scrollTimeGrid = true;
        await el.updateComplete;
        const line = () => grid(el).shadowRoot!.querySelector<HTMLElement>('.now-indicator');
        expect(line()).to.equal(null);
        el.showNowIndicator = true;
        expect(await el.scrollToTime('now')).to.equal(true);
        const scroll = timeline(el);
        const now = new Date();
        const minute = now.getHours() * 60 + now.getMinutes();
        const y = timeTop(el, minute);
        expect(scroll.scrollTop).to.be.closeTo(
            Math.max(
                0,
                Math.min(scroll.scrollHeight - scroll.clientHeight, y - scroll.clientHeight / 2),
            ),
            2,
        );
        expect(
            line()!.getBoundingClientRect().top -
                scroll.getBoundingClientRect().top +
                scroll.scrollTop,
        ).to.be.closeTo(y, 2);
        expect(line()!.getAttribute('aria-hidden')).to.equal('true');
        expect(getComputedStyle(line()!).pointerEvents).to.equal('none');
        expect(scroll.querySelectorAll('.now-indicator')).to.have.length(1);
        el.navigate('next');
        await el.updateComplete;
        expect(line()).to.equal(null);
        el.navigate('today');
        el.viewMode = 'day';
        await el.updateComplete;
        expect(line()).to.exist;
        el.showNowIndicator = false;
        await el.updateComplete;
        expect(line()).to.equal(null);
    });

    for (const surface of ['card', 'list', 'accordion'] as const) {
        it(`anchors cancelable click and keyboard activation to the ${surface} invoker`, async () => {
            const el = await make(surface === 'card' ? 'day' : 'month', 400);
            el.entries = [appointment];
            if (surface === 'accordion') el.monthAgendaPresentation = 'accordion';
            await el.updateComplete;
            const root = el.shadowRoot!;
            if (surface === 'accordion') {
                root.querySelector('lms-calendar-month')!
                    .shadowRoot!.querySelector<HTMLButtonElement>(
                        '.indicator[data-date="2026-9-2"]',
                    )!
                    .click();
                await el.updateComplete;
            }
            const trigger = root.querySelector<HTMLElement>(
                surface === 'card' ? 'lms-calendar-entry' : '.agenda-event',
            )!;
            const events: { detail: CalendarEntryRequest; bounds: DOMRect }[] = [];
            el.addEventListener('entry-activate', (e) => {
                e.preventDefault();
                events.push({ detail: e.detail, bounds: trigger.getBoundingClientRect() });
            });
            trigger.focus();
            await nextFrame();
            trigger.click();
            await nextFrame();
            await sendKeys({ press: 'Enter' });
            await nextFrame();
            expect(events).to.have.length(2);
            for (const {
                detail: { anchorRect, entry },
                bounds,
            } of events) {
                expect(entry).to.equal(appointment);
                expect(anchorRect!.width).to.be.greaterThan(0);
                expect(anchorRect!.width).to.be.closeTo(bounds.width, 1);
                expect(anchorRect!.top).to.be.closeTo(bounds.top, 1);
            }
            expect(root.querySelector('lms-menu[open], .agenda-details')).to.equal(null);
        });
    }

    it('mixes each timed tint locally without changing the default surface or card opacity', async () => {
        const el = await make('day');
        el.entries = [appointment, { ...appointment, id: 'second', color: '#ff0000' }];
        el.style.setProperty('--background-color', 'white');
        await el.updateComplete;
        const cards = [...el.shadowRoot!.querySelectorAll('lms-calendar-entry')];
        expect(cards).to.have.length(2);
        const styles = cards.map((card) => getComputedStyle(card));
        expect(styles[0].backgroundImage).to.equal('none');
        expect(styles[0].backgroundColor).to.equal('rgb(255, 255, 255)');
        el.style.setProperty('--entry-timed-background', '#eee');
        el.style.setProperty('--entry-timed-tint', '8%');
        expect(styles[0].backgroundColor).to.equal('rgb(238, 238, 238)');
        expect(styles[0].backgroundImage).to.include('linear-gradient');
        expect(styles[0].backgroundImage).not.to.equal(styles[1].backgroundImage);
        expect(styles[0].opacity).to.equal('1');
    });
});
