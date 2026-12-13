import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';

import type Calendar from '../../../src/lms-calendar.js';
import type { ViewMode } from '../../../src/lms-calendar.js';
import '../../../src/lms-calendar.js';

const date = (day: number) => ({ year: 2026, month: 9, day });
const time = (hour: number, minute = 0) => ({ hour, minute });
const meeting = (id: string, day = 2, start = 19): CalendarEntry => ({
    id,
    kind: 'timed',
    heading: id,
    date: { start: date(day), end: date(day) },
    time: { start: time(start), end: time(start + 1) },
});
const span = (id: string): CalendarEntry => ({
    id,
    kind: 'all-day',
    heading: id,
    date: { start: date(1), end: date(5) },
});
async function make(mode: ViewMode, entries: CalendarEntry[], width = 460) {
    const calendar = await fixture<Calendar>(html`<lms-calendar locale="en" .activeDate=${date(2)}
        .viewMode=${mode} .entries=${entries} scroll-time-grid style="width:${width}px;height:520px;font:16px system-ui"></lms-calendar>`);
    await calendar.localeReady;
    await waitUntil(() => Math.abs(calendar._calendarWidth - width + 2) < 1);
    await calendar.updateComplete;
    return calendar;
}
const focused = (calendar: Calendar) => calendar.shadowRoot!.activeElement as HTMLElement | null;
function inside(element: Element, port: Element) {
    const rect = element.getBoundingClientRect();
    const bounds = port.getBoundingClientRect();
    expect(rect.top).to.be.at.least(bounds.top - 1);
    expect(rect.bottom).to.be.at.most(bounds.bottom + 1);
}

describe('revealEntry', () => {
    for (const mode of ['month', 'year'] as const) {
        it(`opens Day from ${mode}, scrolls to the card and focuses without activation`, async () => {
            const id = 'search: "Book" [1] #α';
            const entry = meeting(id, 28, 22);
            const calendar = await make(mode, [entry]);
            const activated: CalendarEntry[] = [];
            calendar.addEventListener('entry-activate', (event) => {
                activated.push(event.detail.entry);
                event.preventDefault();
            });
            expect(await calendar.revealEntry(id)).to.equal(true);
            expect(calendar.viewMode).to.equal('day');
            expect(calendar.activeDate).to.deep.equal(date(28));
            expect(focused(calendar)?.dataset.eventId).to.equal(id);
            expect(activated).to.have.length(0);
            const day = calendar.shadowRoot!.querySelector('lms-calendar-day')!;
            await nextFrame();
            inside(focused(calendar)!, day.shadowRoot!.querySelector('.timeline')!);
            await sendKeys({ press: 'Enter' });
            expect(activated[0]).to.equal(entry);
        });
    }

    it('marks only the focused occurrence and clears on replacement, blur and disconnection', async () => {
        const calendar = await make('day', [meeting('first'), meeting('second', 2, 14)]);
        const root = calendar.shadowRoot!;
        const mark = () => root.querySelector('[data-revealed]');
        expect(await calendar.revealEntry('first')).to.equal(true);
        const first = focused(calendar)!;
        expect(mark()).to.equal(first);
        expect(await calendar.revealEntry('second')).to.equal(true);
        expect(first.hasAttribute('data-revealed')).to.equal(false);
        expect(mark()).to.equal(focused(calendar));
        focused(calendar)!.blur();
        expect(mark()).to.equal(null);
        expect(await calendar.revealEntry('first')).to.equal(true);
        calendar.entries = [...calendar.entries];
        await calendar.updateComplete;
        expect(mark()).to.equal(null);
        expect(await calendar.revealEntry('second')).to.equal(true);
        calendar.remove();
        expect(mark()).to.equal(null);
    });

    it('targets a specific continuation, rejects an exclusive midnight and snapshots the date', async () => {
        const overnight = {
            ...meeting('overnight'),
            date: { start: date(1), end: date(4) },
            time: { start: time(23), end: time(0) },
        };
        const calendar = await make('week', [overnight], 1260);
        expect(await calendar.revealEntry('overnight')).to.equal(true);
        expect(focused(calendar)?.slot).to.equal('timed-2026-9-2');
        const requested = date(3);
        const pending = calendar.revealEntry('overnight', requested);
        requested.day = 1;
        expect(await pending).to.equal(true);
        expect(focused(calendar)?.slot).to.equal('timed-2026-9-3');
        expect(calendar.activeDate).to.deep.equal(date(2)); // A visible Week date needs no paging.
        const before = focused(calendar);
        expect(await calendar.revealEntry('overnight', date(4))).to.equal(false);
        expect(await calendar.revealEntry('overnight', date(31))).to.equal(false);
        expect(await calendar.revealEntry('unknown')).to.equal(false);
        expect(focused(calendar) === before).to.equal(true);
        expect(calendar.viewMode).to.equal('week');
    });

    it('waits for the initial Week width before deciding a date is already visible', async () => {
        const container = await fixture<HTMLDivElement>(
            html`
                <div></div>
            `,
        );
        const calendar = document.createElement('lms-calendar');
        calendar.style.cssText = 'width:320px;height:520px';
        calendar.viewMode = 'week';
        calendar.activeDate = date(2);
        calendar.entries = [meeting('next day', 3)];
        container.append(calendar);
        const found = await calendar.revealEntry('next day');
        await waitUntil(() => calendar._calendarWidth < 320);
        await nextFrame();
        expect(found).to.equal(true);
        expect(focused(calendar)?.slot).to.equal('timed-2026-9-3');
    });

    it('moves a condensed RTL Week to a requested timed marker continuation', async () => {
        const entry = { ...meeting('daily'), date: { start: date(1), end: date(15) } };
        const calendar = await make('week', [entry]);
        calendar.dir = 'rtl';
        calendar.timedEntryPresentation = 'marker';
        expect(await calendar.revealEntry('daily', date(11))).to.equal(true);
        expect(calendar.viewMode).to.equal('week');
        expect(calendar.activeDate).to.deep.equal(date(11));
        expect(focused(calendar)?.slot).to.equal('timed-2026-9-11');
        expect(focused(calendar)?.dataset.displayMode).to.equal('time-mark');
        const label = focused(calendar)!.shadowRoot!.querySelector('.main')!;
        expect(getComputedStyle(label).outlineWidth).to.equal('3px');
    });

    it('opens only the matching timed group, includes a distant row once and restores the trigger on Escape', async () => {
        const entries = Array.from({ length: 120 }, (_, i) => meeting(`row ${i}`));
        const calendar = await make('week', [
            ...entries,
            meeting('other', 2, 9),
            meeting('other 2', 2, 9),
        ]);
        const root = calendar.shadowRoot!;
        let activations = 0;
        calendar.addEventListener('entry-activate', () => activations++);
        expect(await calendar.revealEntry('row 119')).to.equal(true);
        expect(focused(calendar)?.dataset.eventId).to.equal('row 119');
        expect(root.querySelector('[data-revealed]')).to.equal(focused(calendar));
        expect(root.querySelectorAll('.agenda-event')).to.have.length(51);
        expect(root.querySelector('.agenda-event[data-event-id="other"]')).to.equal(null);
        inside(focused(calendar)!, root.querySelector('#agenda-events')!);
        expect(activations).to.equal(0);
        const trigger = root.querySelector('.time-group[aria-expanded=true]')!;
        expect(trigger.textContent).to.include('120 events');
        for (let i = 0; i < 2; i++) {
            root.querySelector<HTMLButtonElement>('.agenda-more')!.click();
            await calendar.updateComplete;
            expect(root.querySelectorAll('.agenda-event[data-event-id="row 119"]')).to.have.length(
                1,
            );
        }
        expect(root.querySelectorAll('.agenda-event')).to.have.length(120);
        await sendKeys({ press: 'Escape' });
        await waitUntil(() => !root.querySelector('#timed-panel'));
        expect(focused(calendar) === trigger).to.equal(true);
        expect(root.querySelector('[data-revealed]')).to.equal(null);
        expect(await calendar.revealEntry('other')).to.equal(true);
        expect(root.querySelectorAll('.agenda-event')).to.have.length(2);
    });

    it('finds joined Week spans, per-day all-day totals and a card behind a replaced grid', async () => {
        const calendar = await make('week', [span('trip')], 1260);
        expect(await calendar.revealEntry('trip', date(3))).to.equal(true);
        expect(focused(calendar)?.slot).to.equal('all-day-2026-9-1');
        expect(focused(calendar)?.hasAttribute('data-revealed')).to.equal(true);
        calendar.entries = [span('trip'), span('b'), span('c'), span('d'), meeting('later', 3)];
        expect(await calendar.revealEntry('trip', date(3))).to.equal(true);
        expect(focused(calendar)?.matches('.agenda-event[data-event-id="trip"]')).to.equal(true);
        expect(calendar.shadowRoot!.querySelectorAll('.agenda-event')).to.have.length(4);
        expect(calendar.shadowRoot!.querySelector('[data-revealed]')).to.equal(focused(calendar));
        expect(await calendar.revealEntry('later')).to.equal(true);
        expect(focused(calendar)?.slot).to.equal('timed-2026-9-3');
        expect(calendar.shadowRoot!.querySelector('[data-density-list]')).to.equal(null);
    });

    it('brings the title of a viewport-spanning card back into view', async () => {
        const calendar = await make('day', [
            { ...meeting('long'), time: { start: time(1), end: time(23) } },
        ]);
        await calendar.scrollToTime(time(9));
        expect(await calendar.revealEntry('long')).to.equal(true);
        const port = calendar
            .shadowRoot!.querySelector('lms-calendar-day')!
            .shadowRoot!.querySelector('.timeline')!;
        inside(focused(calendar)!.shadowRoot!.querySelector('.title')!, port);
    });

    it('does not steal focus after another command, a host redirect, record removal or disconnect', async () => {
        const calendar = await make('day', [meeting('first'), meeting('last', 3)]);
        const stale = calendar.revealEntry('first');
        calendar.navigate('next');
        expect(await stale).to.equal(false);
        expect(calendar.activeDate).to.deep.equal(date(3));
        calendar.navigate('previous');
        expect(
            await Promise.all([calendar.revealEntry('first'), calendar.revealEntry('last')]),
        ).to.deep.equal([false, true]);
        expect(focused(calendar)?.dataset.eventId).to.equal('last');
        calendar.addEventListener(
            'calendar-state-change',
            () => {
                calendar.viewMode = 'month';
            },
            { once: true },
        );
        expect(await calendar.revealEntry('first')).to.equal(false);
        expect(calendar.viewMode).to.equal('month');
        calendar.addEventListener(
            'calendar-state-change',
            () => {
                calendar.entries = [];
            },
            { once: true },
        );
        expect(await calendar.revealEntry('first')).to.equal(false);
        calendar.entries = [meeting('first')];
        const pending = calendar.revealEntry('first');
        calendar.remove();
        expect(await pending).to.equal(false);
        expect(await calendar.revealEntry('first')).to.equal(false);
    });
});
