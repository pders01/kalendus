import { expect } from 'chai';

import { allLocales } from '../../../src/generated/locale-codes.js';
import {
    getLocalizedMonth,
    getLocalizedWeekdayShort,
    getLocalizedDayMonth,
    formatLocalizedTime,
    formatLocalizedTimeRange,
    formatLocalizedDate,
    formatLocalizedDateInterval,
    getISOWeek,
    WEEK_NUMBERING_POLICY,
} from '../../../src/lib/localization.js';

describe('localization', () => {
    it('canonicalizes aliases and safely falls back for malformed locale tags', () => {
        expect(formatLocalizedDate(1, 5, 2026, 'DE-at')).to.equal(
            formatLocalizedDate(1, 5, 2026, 'de-AT'),
        );
        for (const locale of ['__proto__', 'constructor', 'not_a_tag', '']) {
            expect(formatLocalizedDate(1, 5, 2026, locale)).to.equal(
                formatLocalizedDate(1, 5, 2026, 'en'),
            );
        }
    });
    it('shares a full-date formatter with intervals without mixing number systems', () => {
        const DateTimeFormat = Intl.DateTimeFormat;
        let allocations = 0;
        Intl.DateTimeFormat = new Proxy(DateTimeFormat, {
            construct(target, args) {
                allocations++;
                return Reflect.construct(target, args);
            },
        });
        try {
            const date = { day: 17, month: 11, year: 2026 };
            const arabic = formatLocalizedDate(17, 11, 2026, 'EN-gb-u-nu-arab');
            expect(arabic).to.include('١٧');
            expect(formatLocalizedDateInterval(date, date, 'en-GB-u-nu-arab')).to.equal(
                `\u2068${arabic}\u2069`,
            );
            const latin = formatLocalizedDate(17, 11, 2026, 'en-GB-u-nu-latn');
            expect(latin).to.include('17');
            expect(allocations).to.equal(2);
        } finally {
            Intl.DateTimeFormat = DateTimeFormat;
        }
    });
    it('uses civil-date carriers independent of ambient timezone and preserves years below 100', () => {
        const oldTZ = process.env.TZ;
        try {
            process.env.TZ = 'Pacific/Apia';
            expect(formatLocalizedDate(30, 12, 2011, 'en-US')).to.equal('Dec 30, 2011');
            expect(formatLocalizedDate(1, 1, 42, 'en-US')).to.equal('Jan 1, 42');
            expect(getLocalizedDayMonth(30, 12, 2011, 'en-US')).to.equal('Dec 30');
        } finally {
            if (oldTZ === undefined) delete process.env.TZ;
            else process.env.TZ = oldTZ;
        }
    });
    it('rejects impossible civil dates and wall times', () => {
        expect(() => formatLocalizedDate(30, 2, 2026)).to.throw(RangeError);
        expect(() => formatLocalizedTime(25, 0)).to.throw(RangeError);
        expect(() => formatLocalizedTime(24, 1)).to.throw(RangeError);
    });
    describe('getISOWeek', () => {
        it('uses the ISO week-year even across civil years and leap centuries', () => {
            expect(WEEK_NUMBERING_POLICY).to.equal('iso8601');
            // Gregorian year, month, day → ISO week-year and week number.
            for (const [year, month, day, weekYear, weekNumber] of [
                [1, 1, 1, 1, 1],
                [1, 12, 31, 2, 1],
                [4, 2, 29, 4, 9],
                [42, 12, 31, 43, 1],
                [99, 12, 31, 99, 53],
                [100, 1, 1, 99, 53],
                [1900, 3, 1, 1900, 9],
                [2000, 1, 1, 1999, 52],
                [2000, 2, 29, 2000, 9],
                [2011, 12, 30, 2011, 52],
                [2021, 1, 1, 2020, 53],
                [2021, 1, 3, 2020, 53],
                [2021, 1, 4, 2021, 1],
                [2025, 12, 31, 2026, 1],
                [2100, 3, 1, 2100, 9],
                [9999, 1, 1, 9998, 53],
                [9999, 12, 31, 9999, 52],
            ]) {
                const result = getISOWeek(day, month, year);
                expect(result, `${year}-${month}-${day}`).to.deep.equal({ weekYear, weekNumber });
                expect(Object.isFrozen(result)).to.be.true;
            }
        });

        it('rejects invalid dates instead of normalizing into the next month', () => {
            for (const year of [1900, 2100]) {
                expect(() => getISOWeek(29, 2, year)).to.throw(RangeError);
            }
            expect(() => getISOWeek(31, 4, 2026)).to.throw(RangeError);
            expect(() => getISOWeek(1.5, 1, 2026)).to.throw(RangeError);
        });
    });

    describe('getLocalizedMonth', () => {
        it('should return abbreviated month names for English', () => {
            expect(getLocalizedMonth(1, 'en')).to.be.a('string').and.not.be.empty;
            expect(getLocalizedMonth(2, 'en')).to.include('Feb');
            expect(getLocalizedMonth(12, 'en')).to.include('Dec');
        });

        it('should return German month names', () => {
            const jan = getLocalizedMonth(1, 'de');
            expect(jan).to.be.a('string').and.not.be.empty;
            // German January is "Jan" or "Jan." depending on locale data
            expect(jan.toLowerCase()).to.include('jan');
        });

        it('should return Japanese month names', () => {
            const jan = getLocalizedMonth(1, 'ja');
            expect(jan).to.be.a('string').and.not.be.empty;
        });

        it('should return consistent results on repeated calls (caching)', () => {
            const first = getLocalizedMonth(3, 'en');
            const second = getLocalizedMonth(3, 'en');
            expect(first).to.equal(second);
        });

        it('should handle zh-Hans locale', () => {
            const month = getLocalizedMonth(1, 'zh-Hans');
            expect(month).to.be.a('string').and.not.be.empty;
        });
    });

    describe('getLocalizedWeekdayShort', () => {
        // Compare on the same ICU version rather than freezing punctuation across engines.
        for (const locale of [
            ...allLocales,
            'de-AT',
            'zh-Hant-TW',
            'pt-PT',
            'ar-SA-u-ca-islamic',
            'th-u-ca-buddhist',
            'vi-u-nu-arab',
        ]) {
            it(`preserves standalone Monday–Sunday labels for ${locale}`, () => {
                // Use a different known Monday from the formatter's cached reference week.
                const formatter = new Intl.DateTimeFormat(locale, {
                    weekday: 'short',
                    calendar: 'gregory',
                    timeZone: 'UTC',
                });
                for (let day = 1; day <= 7; day++) {
                    const expected = formatter.format(Date.UTC(2026, 5, 14 + day));
                    expect(getLocalizedWeekdayShort(day, locale), `ISO weekday ${day}`).to.equal(
                        expected,
                    );
                }
            });
        }

        it('maps ISO weekdays to Japanese standalone labels in order', () => {
            const labels = Array.from({ length: 7 }, (_, i) =>
                getLocalizedWeekdayShort(i + 1, 'ja'),
            );
            expect(labels).to.deep.equal(['月', '火', '水', '木', '金', '土', '日']);
        });

        it('keeps ISO weekdays independent of the host zone and handles malformed tags', () => {
            const oldTZ = process.env.TZ;
            try {
                process.env.TZ = 'America/Los_Angeles';
                expect(getLocalizedWeekdayShort(1, 'en-US')).to.equal('Mon');
                expect(getLocalizedWeekdayShort(7, 'not_a_tag')).to.equal('Sun');
            } finally {
                if (oldTZ === undefined) delete process.env.TZ;
                else process.env.TZ = oldTZ;
            }
        });
    });

    describe('formatLocalizedTime', () => {
        it('should format time for English locale (12h)', () => {
            const result = formatLocalizedTime(15, 30, 'en');
            expect(result).to.be.a('string').and.not.be.empty;
            // English uses AM/PM notation
            expect(result).to.match(/3:30\s*PM/i);
        });

        it('should format time for German locale (24h)', () => {
            const result = formatLocalizedTime(15, 30, 'de');
            expect(result).to.be.a('string').and.not.be.empty;
            // German uses 24-hour notation
            expect(result).to.include('15:30');
        });

        it('should format midnight (0:00)', () => {
            const result = formatLocalizedTime(0, 0, 'en');
            expect(result).to.be.a('string').and.not.be.empty;
        });

        it('should handle zh-Hans locale', () => {
            const result = formatLocalizedTime(9, 0, 'zh-Hans');
            expect(result).to.be.a('string').and.not.be.empty;
        });
    });

    describe('formatLocalizedTimeRange', () => {
        it('should produce a range with en-dash separator', () => {
            const result = formatLocalizedTimeRange(9, 0, 17, 0, 'en');
            expect(result).to.be.a('string');
            expect(result).to.include('\u2013'); // en-dash
        });

        it('should include both start and end times', () => {
            const result = formatLocalizedTimeRange(9, 30, 11, 45, 'de');
            expect(result).to.include('9:30');
            expect(result).to.include('11:45');
        });
    });

    describe('formatLocalizedDate', () => {
        it('should format date for English locale', () => {
            const result = formatLocalizedDate(15, 6, 2026, 'en');
            expect(result).to.be.a('string');
            expect(result).to.include('15');
            expect(result).to.include('2026');
        });

        it('should format date for German locale', () => {
            const result = formatLocalizedDate(1, 2, 2026, 'de');
            expect(result).to.be.a('string');
            expect(result).to.include('1');
            expect(result).to.include('2026');
        });

        it('should handle zh-Hans locale', () => {
            const result = formatLocalizedDate(15, 6, 2026, 'zh-Hans');
            expect(result).to.be.a('string').and.not.be.empty;
        });
    });

    describe('getLocalizedDayMonth', () => {
        it('should format day and month for English', () => {
            const result = getLocalizedDayMonth(1, 2, 2026, 'en');
            expect(result).to.be.a('string');
            expect(result).to.include('1');
            expect(result).to.include('Feb');
        });

        it('should format day and month for German', () => {
            const result = getLocalizedDayMonth(1, 2, 2026, 'de');
            expect(result).to.be.a('string');
            expect(result).to.include('1');
        });

        it('should format day and month for Japanese', () => {
            const result = getLocalizedDayMonth(1, 2, 2026, 'ja');
            expect(result).to.be.a('string').and.not.be.empty;
        });

        it('should handle zh-Hans locale', () => {
            const result = getLocalizedDayMonth(15, 6, 2026, 'zh-Hans');
            expect(result).to.be.a('string').and.not.be.empty;
        });
    });
});
