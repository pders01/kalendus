import { expect, fixture, html } from '@open-wc/testing';

import type Month from '../../../src/components/Month.ts';
import '../../../src/components/Month.ts';
import { allLocales } from '../../../src/generated/locale-codes.js';

describe('Month Component', () => {
    describe('September 2024 (day 1)', () => {
        let el: Month;

        beforeEach(async () => {
            el = await fixture(html`
                <lms-calendar-month
                    .activeDate=${{ day: 1, month: 9, year: 2024 }}
                ></lms-calendar-month>
            `);
            expect(el.isConnected).to.be.true;
        });

        it('updates Sunday-first column labels as the formatting locale changes', async () => {
            el.firstDayOfWeek = 0;
            // September 1–7, 2024 run Sunday through Saturday.
            for (const locale of allLocales) {
                el.locale = locale;
                await el.updateComplete;
                const formatter = new Intl.DateTimeFormat(locale, {
                    weekday: 'short',
                    calendar: 'gregory',
                    timeZone: 'UTC',
                });
                const expected = Array.from({ length: 7 }, (_, i) =>
                    formatter.format(Date.UTC(2024, 8, i + 1)),
                );
                const headers = el.shadowRoot!.querySelectorAll('[role="columnheader"]');
                const labels = Array.from(headers, (header) => header.textContent);
                expect(labels, locale).to.deep.equal(expected);
            }
        });

        it('should render month view correctly', () => {
            expect(el).to.exist;
            expect(el.shadowRoot).to.exist;
        });

        it('should render September 2024 correctly', () => {
            const monthDiv = el.shadowRoot?.querySelector('.month');
            expect(monthDiv).to.exist;

            // September 2024 should have 30 days
            const dayElements = el.shadowRoot?.querySelectorAll('.day');
            expect(dayElements).to.have.length(42); // 6 weeks * 7 days

            // Check for September 1st (should be visible)
            const sept1 = el.shadowRoot?.querySelector('[data-date="2024-9-1"]');
            expect(sept1).to.exist;

            // Check for September 30th (should be visible)
            const sept30 = el.shadowRoot?.querySelector('[data-date="2024-9-30"]');
            expect(sept30).to.exist;
        });

        for (const [startDay, column] of [
            [1, 7],
            [0, 1],
        ] as const) {
            it(`places September 1 in column ${column} with week start ${startDay}`, async () => {
                el.firstDayOfWeek = startDay;
                await el.updateComplete;
                const firstRow = el.shadowRoot!.querySelector(
                    '[role="row"]:has([role="gridcell"])',
                )!;
                const cells = firstRow.querySelectorAll(':scope > [role="gridcell"]');
                expect(cells).to.have.length(7);
                expect(cells[column - 1].getAttribute('data-date')).to.equal('2024-9-1');
            });
        }

        it('should show month name on first day', () => {
            const sept1 = el.shadowRoot?.querySelector('[data-date="2024-9-1"]');
            expect(sept1).to.exist;

            const indicator = sept1?.querySelector('.indicator');
            expect(indicator).to.exist;

            // Should contain "Sep" and "1" in locale-specific format (e.g., "Sep 1" for en, "1. Sep." for de)
            const text = indicator?.textContent?.trim() ?? '';
            expect(text).to.include('Sep');
            expect(text).to.include('1');
        });
    });

    describe('September 2024 (day 15)', () => {
        it('should render month with previous and next month days', async () => {
            const el = await fixture<Month>(html`
                <lms-calendar-month
                    .activeDate=${{ day: 15, month: 9, year: 2024 }}
                ></lms-calendar-month>
            `);
            // Should have exactly 42 days (6 weeks)
            const dayElements = el.shadowRoot?.querySelectorAll('.day');
            expect(dayElements).to.have.length(42);

            // Should have some August days at the beginning
            const augustDays = dayElements
                ? Array.from(dayElements).filter((el) =>
                      el.getAttribute('data-date')?.includes('2024-8-'),
                  )
                : [];
            expect(augustDays.length).to.be.greaterThan(0);

            // Should have September days (30 days in September)
            const septemberDays = dayElements
                ? Array.from(dayElements).filter((el) =>
                      el.getAttribute('data-date')?.includes('2024-9-'),
                  )
                : [];
            expect(septemberDays).to.have.length(30); // September has exactly 30 days

            // Should have some October days at the end
            const octoberDays = dayElements
                ? Array.from(dayElements).filter((el) =>
                      el.getAttribute('data-date')?.includes('2024-10-'),
                  )
                : [];
            expect(octoberDays.length).to.be.greaterThan(0);
        });
    });

    it('should handle month navigation correctly', async () => {
        const el: Month = await fixture(html`
            <lms-calendar-month
                .activeDate=${{ day: 1, month: 9, year: 2024 }}
            ></lms-calendar-month>
        `);

        await el.updateComplete;

        // Change to October
        el.activeDate = { day: 1, month: 10, year: 2024 };
        await el.updateComplete;

        const octoberDays = el.shadowRoot?.querySelectorAll('[data-date*="2024-10-"]');
        expect(octoberDays).to.have.length.greaterThan(0); // Should have some October days visible
    });

    it('should not render entire August + September when navigating from August to September', async () => {
        const el: Month = await fixture(html`
            <lms-calendar-month
                .activeDate=${{ day: 1, month: 8, year: 2024 }}
            ></lms-calendar-month>
        `);

        await el.updateComplete;

        // Navigate to September
        el.activeDate = { day: 1, month: 9, year: 2024 };
        await el.updateComplete;

        // Should have exactly 42 days total (6 weeks * 7 days)
        const allDays = el.shadowRoot?.querySelectorAll('.day');
        expect(allDays).to.have.length(42);

        // Should have exactly 30 September days
        const septemberDays = Array.from(allDays || []).filter((el) =>
            el.getAttribute('data-date')?.includes('2024-9-'),
        );
        expect(septemberDays).to.have.length(30);

        // Should NOT have 31 August days (only partial August for previous month padding)
        const augustDays = Array.from(allDays || []).filter((el) =>
            el.getAttribute('data-date')?.includes('2024-8-'),
        );
        expect(augustDays.length).to.be.lessThan(31);
        expect(augustDays.length).to.be.greaterThan(0); // Should have some August days for padding
    });

    it('should dispatch expand event when day is clicked', async () => {
        const el: Month = await fixture(html`
            <lms-calendar-month
                .activeDate=${{ day: 1, month: 9, year: 2024 }}
            ></lms-calendar-month>
        `);

        await el.updateComplete;

        let expandEvent: any = null;
        el.addEventListener('expand', (e: Event) => {
            expandEvent = e;
        });

        const sept15 = el.shadowRoot?.querySelector('[data-date="2024-9-15"]') as HTMLElement;
        expect(sept15).to.exist;

        sept15.click();

        expect(expandEvent).to.exist;
        expect(expandEvent.detail.date).to.deep.equal({
            day: 15,
            month: 9,
            year: 2024,
        });
    });

    it('should mark current date correctly', async () => {
        const today = new Date();
        const el: Month = await fixture(html`
            <lms-calendar-month
                .activeDate=${{
                    day: today.getDate(),
                    month: today.getMonth() + 1,
                    year: today.getFullYear(),
                }}
            ></lms-calendar-month>
        `);

        await el.updateComplete;

        const todayDate = `${today.getFullYear()}-${today.getMonth() + 1}-${today.getDate()}`;
        const todayElement = el.shadowRoot?.querySelector(`[data-date="${todayDate}"]`);

        if (todayElement) {
            const indicator = todayElement.querySelector('.indicator');
            expect(indicator).to.have.class('current');
        }
    });

    it('should render August 2024 with correct day counts', async () => {
        const el: Month = await fixture(html`
            <lms-calendar-month
                .activeDate=${{ day: 1, month: 8, year: 2024 }}
            ></lms-calendar-month>
        `);

        await el.updateComplete;

        // Get all day elements and their data-date attributes
        const allDays = el.shadowRoot?.querySelectorAll('.day');
        const dates = Array.from(allDays || []).map((el) => el.getAttribute('data-date'));

        const julyDays = dates.filter((date) => date?.includes('2024-7-'));
        const augustDays = dates.filter((date) => date?.includes('2024-8-'));
        const septemberDays = dates.filter((date) => date?.includes('2024-9-'));

        // Should have exactly 42 days total
        expect(allDays).to.have.length(42);

        // Should have exactly 31 August days (August has 31 days)
        expect(augustDays.length).to.equal(31);

        // Should have some July days for padding (August 1 is Thursday, so need 3 July days)
        expect(julyDays.length).to.equal(3);

        // Should have some September days to fill the grid
        expect(septemberDays.length).to.equal(8); // 42 - 31 - 3 = 8
    });
});
