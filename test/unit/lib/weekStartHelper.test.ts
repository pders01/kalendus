import { expect } from 'chai';

import {
    addDisplayDays,
    getWeekStartOffset,
    getWeekDates,
    getFirstDayOffset,
    getWeekdayOrder,
    getFirstDayForLocale,
    getMonthCalendarArray,
    type FirstDayOfWeek,
} from '../../../src/lib/weekStartHelper.js';

describe('weekStartHelper', () => {
    describe('addDisplayDays', () => {
        it('crosses Gregorian boundaries in both directions without mutating the input', () => {
            for (const [year, month, day, days, endYear, endMonth, endDay] of [
                [4, 2, 28, 1, 4, 2, 29],
                [99, 12, 31, 1, 100, 1, 1],
                [1900, 2, 28, 1, 1900, 3, 1],
                [2000, 2, 23, 7, 2000, 3, 1],
                [2011, 12, 29, 1, 2011, 12, 30],
                [2024, 3, 1, 41, 2024, 4, 11],
            ]) {
                const start = Object.freeze({ year, month, day });
                const end = { year: endYear, month: endMonth, day: endDay };
                expect(addDisplayDays(start, days)).to.deep.equal(end);
                expect(addDisplayDays(end, -days)).to.deep.equal(start);
            }
        });

        it('can step back from display padding without making it an active date', () => {
            for (const [edge, days, padding] of [
                [{ year: 1, month: 1, day: 1 }, -1, { year: 0, month: 12, day: 31 }],
                [{ year: 9999, month: 12, day: 31 }, 1, { year: 10000, month: 1, day: 1 }],
            ] as const) {
                expect(addDisplayDays(edge, days)).to.deep.equal(padding);
                expect(addDisplayDays(padding, -days)).to.deep.equal(edge);
                expect(() => getWeekDates(padding, 1)).to.throw(RangeError);
            }
        });
    });

    describe('civil and runtime invariants', () => {
        it('retains every date of an ambient-zone skipped week and month', () => {
            const previous = process.env.TZ;
            process.env.TZ = 'Pacific/Apia';
            try {
                const date = { year: 2011, month: 12, day: 29 };
                const week = getWeekDates(date, 1);
                expect(week.map((d) => d.day)).to.deep.equal([26, 27, 28, 29, 30, 31, 1]);
                const month = getMonthCalendarArray(date, 1);
                expect(month).to.have.length(42);
                expect(month.filter((d) => d.month === 12).map((d) => d.day)).to.deep.equal(
                    Array.from({ length: 31 }, (_, i) => i + 1),
                );
            } finally {
                if (previous === undefined) delete process.env.TZ;
                else process.env.TZ = previous;
            }
        });

        it('aligns the active date and month start for every configured week start', () => {
            // Expected weekdays use Sunday = 0. Check the first of the month
            // separately: its weekday need not be the active date's weekday.
            for (const [year, month, day, weekday, firstWeekday] of [
                [1, 1, 1, 1, 1],
                [4, 2, 29, 0, 0],
                [42, 3, 1, 6, 6],
                [99, 12, 31, 4, 2],
                [1900, 3, 1, 4, 4],
                [2000, 2, 29, 2, 2],
                [2011, 12, 30, 5, 4],
                [9999, 12, 31, 5, 3],
            ]) {
                const date = { year, month, day };
                for (const start of [0, 1, 2, 3, 4, 5, 6] as const) {
                    const label = `${year}-${month}-${day}, week start ${start}`;
                    const column = (weekday - start + 7) % 7;
                    expect(getWeekDates(date, start)[column], label).to.deep.equal(date);
                    expect(getWeekdayOrder(start)[column], label).to.equal(weekday || 7);
                    expect(getFirstDayOffset(date, start), label).to.equal(
                        (firstWeekday - start + 7) % 7,
                    );
                }
            }
        });

        it('returns seven unique dates for all seven week starts', () => {
            for (let first = 0; first < 7; first++) {
                const dates = getWeekDates(
                    { year: 2026, month: 1, day: 1 },
                    first as FirstDayOfWeek,
                );
                expect(new Set(dates.map((d) => `${d.year}-${d.month}-${d.day}`)).size).to.equal(7);
                expect(getWeekdayOrder(first as FirstDayOfWeek)[0] % 7).to.equal(first);
            }
        });

        it('rejects invalid runtime date and weekday values', () => {
            const invalid = { year: 2026, month: 2, day: 30 };
            expect(() => getWeekDates(invalid, 1)).to.throw(RangeError);
            expect(() => getFirstDayOffset(invalid, 1)).to.throw(RangeError);
            expect(() =>
                getMonthCalendarArray({ year: 2026, month: 2, day: 1 }, 7 as FirstDayOfWeek),
            ).to.throw(RangeError);
            expect(() => getWeekStartOffset(NaN, 1)).to.throw(RangeError);
        });

        it('canonicalizes locale casing and does not resolve inherited object properties', () => {
            expect(getFirstDayForLocale('EN-gb')).to.equal(1);
            expect(getFirstDayForLocale('PT-br')).to.equal(0);
            expect(getFirstDayForLocale('constructor')).to.equal(1);
            expect(getFirstDayForLocale('__proto__')).to.equal(1);
        });
    });

    describe('getWeekStartOffset', () => {
        it('should return 0 when jsDayOfWeek equals firstDay', () => {
            expect(getWeekStartOffset(1, 1)).to.equal(0); // Monday, Monday-first
            expect(getWeekStartOffset(0, 0)).to.equal(0); // Sunday, Sunday-first
            expect(getWeekStartOffset(6, 6)).to.equal(0); // Saturday, Saturday-first
        });

        it('should handle Monday-first (firstDay=1)', () => {
            // JS: 0=Sun,1=Mon,2=Tue,3=Wed,4=Thu,5=Fri,6=Sat
            expect(getWeekStartOffset(0, 1)).to.equal(6); // Sunday → 6 days from Monday
            expect(getWeekStartOffset(1, 1)).to.equal(0); // Monday → 0
            expect(getWeekStartOffset(2, 1)).to.equal(1); // Tuesday → 1
            expect(getWeekStartOffset(3, 1)).to.equal(2); // Wednesday → 2
            expect(getWeekStartOffset(4, 1)).to.equal(3); // Thursday → 3
            expect(getWeekStartOffset(5, 1)).to.equal(4); // Friday → 4
            expect(getWeekStartOffset(6, 1)).to.equal(5); // Saturday → 5
        });

        it('should handle Sunday-first (firstDay=0)', () => {
            expect(getWeekStartOffset(0, 0)).to.equal(0); // Sunday → 0
            expect(getWeekStartOffset(1, 0)).to.equal(1); // Monday → 1
            expect(getWeekStartOffset(6, 0)).to.equal(6); // Saturday → 6
        });

        it('should handle Saturday-first (firstDay=6)', () => {
            expect(getWeekStartOffset(6, 6)).to.equal(0); // Saturday → 0
            expect(getWeekStartOffset(0, 6)).to.equal(1); // Sunday → 1
            expect(getWeekStartOffset(5, 6)).to.equal(6); // Friday → 6
        });
    });

    describe('getWeekDates', () => {
        // 2026-02-28 is a Saturday (JS getDay()=6)
        const saturday: CalendarDate = { year: 2026, month: 2, day: 28 };

        it('should return Mon-Sun for Monday-first', () => {
            const dates = getWeekDates(saturday, 1);
            expect(dates).to.have.length(7);
            // Week of Feb 28 2026 (Saturday): Monday=Feb 23 .. Sunday=Mar 1
            expect(dates[0]).to.deep.equal({ year: 2026, month: 2, day: 23 }); // Mon
            expect(dates[6]).to.deep.equal({ year: 2026, month: 3, day: 1 }); // Sun
        });

        it('should return Sun-Sat for Sunday-first', () => {
            const dates = getWeekDates(saturday, 0);
            expect(dates).to.have.length(7);
            // Sunday-first week containing Feb 28 (Sat): Sun=Feb 22 .. Sat=Feb 28
            expect(dates[0]).to.deep.equal({ year: 2026, month: 2, day: 22 }); // Sun
            expect(dates[6]).to.deep.equal({ year: 2026, month: 2, day: 28 }); // Sat
        });

        it('should return Sat-Fri for Saturday-first', () => {
            const dates = getWeekDates(saturday, 6);
            expect(dates).to.have.length(7);
            // Saturday-first week containing Feb 28 (Sat): Sat=Feb 28 .. Fri=Mar 6
            expect(dates[0]).to.deep.equal({ year: 2026, month: 2, day: 28 }); // Sat
            expect(dates[6]).to.deep.equal({ year: 2026, month: 3, day: 6 }); // Fri
        });

        it('should handle month boundaries', () => {
            // Jan 1 2026 is a Thursday
            const jan1: CalendarDate = { year: 2026, month: 1, day: 1 };
            const dates = getWeekDates(jan1, 1);
            // Monday-first: Mon Dec 29 2025 .. Sun Jan 4 2026
            expect(dates[0]).to.deep.equal({ year: 2025, month: 12, day: 29 });
            expect(dates[6]).to.deep.equal({ year: 2026, month: 1, day: 4 });
        });
    });

    describe('getFirstDayOffset', () => {
        it('should compute correct offset for Monday-first', () => {
            // Jan 1 2026 is Thursday (JS getDay()=4)
            // Monday-first: offset = (4-1+7)%7 = 3
            const jan2026: CalendarDate = { year: 2026, month: 1, day: 1 };
            expect(getFirstDayOffset(jan2026, 1)).to.equal(3);
        });

        it('should compute correct offset for Sunday-first', () => {
            // Jan 1 2026 is Thursday (JS getDay()=4)
            // Sunday-first: offset = (4-0+7)%7 = 4
            const jan2026: CalendarDate = { year: 2026, month: 1, day: 1 };
            expect(getFirstDayOffset(jan2026, 0)).to.equal(4);
        });

        it('should return 0 when month starts on firstDay', () => {
            // Feb 2026 starts on Sunday (JS getDay()=0)
            const feb2026: CalendarDate = { year: 2026, month: 2, day: 1 };
            expect(getFirstDayOffset(feb2026, 0)).to.equal(0);
        });

        it('should handle Saturday-first', () => {
            // Feb 2026 starts on Sunday (JS getDay()=0)
            // Saturday-first: offset = (0-6+7)%7 = 1
            const feb2026: CalendarDate = { year: 2026, month: 2, day: 1 };
            expect(getFirstDayOffset(feb2026, 6)).to.equal(1);
        });
    });

    describe('getWeekdayOrder', () => {
        it('should return [1..7] for Monday-first (ISO order)', () => {
            expect(getWeekdayOrder(1)).to.deep.equal([1, 2, 3, 4, 5, 6, 7]);
        });

        it('should return [7,1..6] for Sunday-first', () => {
            expect(getWeekdayOrder(0)).to.deep.equal([7, 1, 2, 3, 4, 5, 6]);
        });

        it('should return [6,7,1..5] for Saturday-first', () => {
            expect(getWeekdayOrder(6)).to.deep.equal([6, 7, 1, 2, 3, 4, 5]);
        });

        it('should return [3,4,5,6,7,1,2] for Wednesday-first', () => {
            expect(getWeekdayOrder(3 as FirstDayOfWeek)).to.deep.equal([3, 4, 5, 6, 7, 1, 2]);
        });

        it('should always return exactly 7 elements', () => {
            for (let i = 0; i < 7; i++) {
                const order = getWeekdayOrder(i as FirstDayOfWeek);
                expect(order).to.have.length(7);
                // All values should be 1-7 with no duplicates
                const sorted = [...order].sort();
                expect(sorted).to.deep.equal([1, 2, 3, 4, 5, 6, 7]);
            }
        });
    });

    describe('getFirstDayForLocale', () => {
        it('should return Sunday (0) for US English', () => {
            expect(getFirstDayForLocale('en-US')).to.equal(0);
            expect(getFirstDayForLocale('en')).to.equal(0);
        });

        it('should return Monday (1) for British English', () => {
            expect(getFirstDayForLocale('en-GB')).to.equal(1);
        });

        it('should return Monday (1) for German', () => {
            expect(getFirstDayForLocale('de')).to.equal(1);
            expect(getFirstDayForLocale('de-DE')).to.equal(1);
        });

        it('should return Sunday (0) for Japanese', () => {
            expect(getFirstDayForLocale('ja')).to.equal(0);
            expect(getFirstDayForLocale('ja-JP')).to.equal(0);
        });

        it('should return Saturday (6) for Arabic', () => {
            expect(getFirstDayForLocale('ar')).to.equal(6);
            expect(getFirstDayForLocale('ar-SA')).to.equal(6);
        });

        it('should fall back to language-only when region not found', () => {
            expect(getFirstDayForLocale('de-AT')).to.equal(1); // Austrian German → de → 1
            expect(getFirstDayForLocale('fr-BE')).to.equal(1); // Belgian French → fr → 1
        });

        it('should default to Monday (1) for unknown locales', () => {
            expect(getFirstDayForLocale('xx')).to.equal(1);
            expect(getFirstDayForLocale('unknown')).to.equal(1);
        });
    });

    describe('getMonthCalendarArray', () => {
        it('should return exactly 42 dates', () => {
            const dates = getMonthCalendarArray({ year: 2024, month: 9, day: 1 }, 1);
            expect(dates).to.have.length(42);
        });

        it('keeps out-of-range dates as grid padding only at the supported year limits', () => {
            const first = getMonthCalendarArray({ year: 1, month: 1, day: 1 }, 0);
            expect(first[0]).to.deep.equal({ year: 0, month: 12, day: 31 });
            expect(() => getMonthCalendarArray(first[0], 0)).to.throw(RangeError);

            const last = getMonthCalendarArray({ year: 9999, month: 12, day: 31 }, 6);
            const padding = last.find((date) => date.year === 10000)!;
            expect(padding).to.deep.equal({ year: 10000, month: 1, day: 1 });
            expect(() => getMonthCalendarArray(padding, 6)).to.throw(RangeError);
        });

        it('should contain all days of the target month', () => {
            // September 2024 has 30 days
            const dates = getMonthCalendarArray({ year: 2024, month: 9, day: 15 }, 1);
            const septDays = dates.filter((d) => d.year === 2024 && d.month === 9);
            expect(septDays).to.have.length(30);
            expect(septDays[0].day).to.equal(1);
            expect(septDays[29].day).to.equal(30);
        });

        it('should include previous month days for padding', () => {
            // Sep 1 2024 is Sunday. Monday-first: offset = 6
            const dates = getMonthCalendarArray({ year: 2024, month: 9, day: 1 }, 1);
            const augDays = dates.filter((d) => d.year === 2024 && d.month === 8);
            expect(augDays.length).to.be.greaterThan(0);
            expect(augDays.length).to.equal(6); // 6 days from August
        });

        it('should include next month days for padding', () => {
            const dates = getMonthCalendarArray({ year: 2024, month: 9, day: 1 }, 1);
            const octDays = dates.filter((d) => d.year === 2024 && d.month === 10);
            expect(octDays.length).to.be.greaterThan(0);
            // 42 - 6 (Aug) - 30 (Sep) = 6
            expect(octDays.length).to.equal(6);
        });

        it('should work with different firstDayOfWeek', () => {
            // Sep 1 2024 is Sunday. Sunday-first: offset = 0
            const dates = getMonthCalendarArray({ year: 2024, month: 9, day: 1 }, 0);
            const augDays = dates.filter((d) => d.year === 2024 && d.month === 8);
            expect(augDays.length).to.equal(0); // No August days needed
        });

        it('should handle month starting on first day of week', () => {
            // Oct 1 2024 is Tuesday. Monday-first: offset = 1
            const dates = getMonthCalendarArray({ year: 2024, month: 10, day: 1 }, 1);
            expect(dates).to.have.length(42);
            const firstDate = dates[0];
            expect(firstDate).to.deep.equal({ year: 2024, month: 9, day: 30 }); // Monday before
        });

        it('should be consistent with Month component logic', () => {
            // Test multiple months to ensure consistency
            const testCases = [
                { date: { year: 2024, month: 1, day: 1 }, firstDay: 1 as FirstDayOfWeek },
                { date: { year: 2024, month: 2, day: 1 }, firstDay: 1 as FirstDayOfWeek }, // Leap year
                { date: { year: 2024, month: 12, day: 31 }, firstDay: 0 as FirstDayOfWeek },
                { date: { year: 2025, month: 6, day: 15 }, firstDay: 6 as FirstDayOfWeek },
            ];

            for (const { date, firstDay } of testCases) {
                const dates = getMonthCalendarArray(date, firstDay);
                expect(dates).to.have.length(42);

                // All dates should be valid
                for (const d of dates) {
                    expect(d.day).to.be.greaterThan(0);
                    expect(d.month).to.be.greaterThan(0);
                    expect(d.month).to.be.at.most(12);
                    expect(d.year).to.be.greaterThan(0);
                }
            }
        });
    });
});
