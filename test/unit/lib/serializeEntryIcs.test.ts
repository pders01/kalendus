import { expect } from 'chai';

import { serializeEntryIcs } from '../../../src/components/serializeEntryIcs.js';
import { normalizeEntries } from '../../../src/lib/calendarModel.js';
import type { CalendarEntry } from '../../../src/lms-calendar.js';

const date = { year: 2026, month: 3, day: 15 };
const appointment: CalendarEntry = {
    id: 'appointment',
    heading: 'Appointment',
    kind: 'timed',
    date: { start: date, end: date },
    time: { start: { hour: 9, minute: 0 }, end: { hour: 10, minute: 0 } },
};

describe('ICS civil dates and timestamps', () => {
    it('pads early years and carries leap-day ends without localizing wire values', () => {
        const leap = { year: 4, month: 2, day: 29 };
        const input = {
            ...appointment,
            date: { start: leap, end: leap },
            time: { start: { hour: 0, minute: 5 }, end: { hour: 24, minute: 0 } },
        };
        const floating = serializeEntryIcs(input, false);
        expect(floating).to.match(/DTSTAMP:\d{8}T\d{6}Z\r\n/);
        expect(floating).to.include('DTSTART:00040229T000500\r\nDTEND:00040301T000000\r\n');
        expect(serializeEntryIcs(input, true)).to.include(
            'DTSTART;VALUE=DATE:00040229\r\nDTEND;VALUE=DATE:00040301\r\n',
        );
        expect(serializeEntryIcs({ ...input, timeZone: 'UTC' }, false)).to.include(
            'DTSTART:00040229T000500Z\r\nDTEND:00040301T000000Z\r\n',
        );
    });

    it('retains a floating day skipped by the host zone', () => {
        const skipped = { year: 2011, month: 12, day: 30 };
        const input = { ...appointment, date: { start: skipped, end: skipped } };
        const previous = process.env.TZ;
        process.env.TZ = 'Pacific/Apia';
        try {
            expect(serializeEntryIcs(input, false)).to.include(
                'DTSTART:20111230T090000\r\nDTEND:20111230T100000\r\n',
            );
        } finally {
            if (previous === undefined) delete process.env.TZ;
            else process.env.TZ = previous;
        }
    });

    it('rejects reversed intervals and invalid floating times before they can roll over', () => {
        const start = { hour: 9, minute: 0 };
        const invalid = { ...appointment, time: { start, end: { hour: 24, minute: 1 } } };
        expect(() => serializeEntryIcs(invalid, false)).to.throw('Invalid event time');
        const reversed = { ...appointment, time: { start, end: { hour: 8, minute: 59 } } };
        expect(() => serializeEntryIcs(reversed, false)).to.throw('Event end precedes start');
        const dates = { start: date, end: { ...date, day: 14 } };
        expect(() => serializeEntryIcs({ ...appointment, date: dates }, true)).to.throw(
            'Invalid event date interval',
        );
    });

    it('uses exact positive durations when the end crosses year 9999', () => {
        const end = { year: 9999, month: 12, day: 31 };
        for (const [day, hour, minute, duration] of [
            [31, 23, 59, 'PT1M'],
            [31, 20, 0, 'PT4H'],
            [31, 0, 0, 'P1D'],
            [29, 21, 55, 'P2DT2H5M'],
        ] as const) {
            const result = serializeEntryIcs(
                {
                    ...appointment,
                    date: { start: { ...end, day }, end },
                    time: { start: { hour, minute }, end: { hour: 24, minute: 0 } },
                },
                false,
            );
            expect(result).to.include(`DURATION:${duration}\r\n`);
            expect(result).not.to.include('DTEND');
        }
        const span = { ...appointment, date: { start: { year: 1, month: 1, day: 1 }, end } };
        expect(serializeEntryIcs(span, true)).to.include('DURATION:P3652059D\r\n');
    });

    it('rejects a UTC start before year 1 even when its local date is valid', () => {
        const first = { year: 1, month: 1, day: 1 };
        const input = {
            ...appointment,
            timeZone: 'Etc/GMT-1',
            date: { start: first, end: first },
            time: { start: { hour: 0, minute: 0 }, end: { hour: 1, minute: 0 } },
        };
        expect(() => serializeEntryIcs(input, false)).to.throw(RangeError, 'ICS DTSTART');
    });
});

describe('Time zone policy for ingestion and direct ICS export', () => {
    for (const timeZone of ['local', 'UTC+1', '']) {
        it(`rejects the non-IANA zone ${JSON.stringify(timeZone)} on an ordinary day`, () => {
            expect(() => serializeEntryIcs({ ...appointment, timeZone }, false)).to.throw(
                'Invalid IANA time zone',
            );
        });
    }

    for (const [timeZone, year, month, day, hour, minute] of [
        ['America/Caracas', 1889, 12, 31, 24, 0], // four-second gap at midnight
        ['Europe/Berlin', 2026, 3, 29, 2, 30], // gap
        ['Europe/Berlin', 2026, 10, 25, 2, 30], // fold
        ['Australia/Lord_Howe', 2026, 10, 4, 2, 15], // half-hour gap
        ['Australia/Lord_Howe', 2026, 4, 5, 1, 45], // half-hour fold
        ['Pacific/Apia', 2011, 12, 29, 24, 0], // next midnight was skipped
    ] as const) {
        it(`rejects ${timeZone} ${year}-${month}-${day} ${hour}:${minute} in ingestion and export`, () => {
            const civil = { year, month, day };
            const input = {
                ...appointment,
                timeZone,
                date: { start: civil, end: civil },
                time: { start: { hour: 0, minute: 0 }, end: { hour, minute } },
            };
            const reasons: string[] = [];
            expect(normalizeEntries([input], (issue) => reasons.push(issue.reason))).to.be.empty;
            expect(reasons).to.deep.equal(['Nonexistent or ambiguous zoned endpoint']);
            expect(() => serializeEntryIcs(input, false)).to.throw('nonexistent or ambiguous');
            const floating = { ...input, timeZone: undefined };
            expect(normalizeEntries([floating])).to.have.length(1);
            expect(serializeEntryIcs(floating, false)).to.match(/DTEND:\d{8}T\d{6}\r\n/);
        });
    }

    for (const [timeZone, year, month, day, hour, minute, utc] of [
        ['America/Scoresbysund', 2021, 10, 30, 23, 59, '20211030T235900Z'],
        ['America/Cambridge_Bay', 2000, 4, 2, 1, 59, '20000402T075900Z'],
        ['America/Caracas', 1890, 1, 1, 0, 1, '18900101T042840Z'],
    ] as const) {
        it(`resolves a valid ${timeZone} point near a transition regardless of today's offset`, () => {
            const civil = { year, month, day };
            const clock = { hour, minute };
            const input = {
                ...appointment,
                timeZone,
                date: { start: civil, end: civil },
                time: { start: clock, end: clock },
            };
            const now = Date.now;
            try {
                for (const currentMonth of [0, 6]) {
                    Date.now = () => Date.UTC(2026, currentMonth, 15);
                    expect(normalizeEntries([input])).to.have.length(1);
                    expect(serializeEntryIcs(input, false)).to.include(`DTSTART:${utc}\r\n`);
                }
            } finally {
                Date.now = now;
            }
        });
    }

    it('resolves both endpoints after the Berlin spring transition, including 24:00', () => {
        const civil = { year: 2026, month: 3, day: 30 };
        const input = {
            ...appointment,
            timeZone: 'Europe/Berlin',
            date: { start: civil, end: civil },
            time: { start: { hour: 2, minute: 30 }, end: { hour: 24, minute: 0 } },
        };
        expect(normalizeEntries([input])).to.have.length(1);
        const ics = serializeEntryIcs(input, false);
        expect(ics).to.include('DTSTART:20260330T003000Z\r\n');
        expect(ics).to.include('DTEND:20260330T220000Z\r\n');
    });

    it('accepts epoch zero as a valid instant', () => {
        const epoch = { year: 1970, month: 1, day: 1 };
        const input = {
            ...appointment,
            timeZone: 'UTC',
            date: { start: epoch, end: epoch },
            time: { start: { hour: 0, minute: 0 }, end: { hour: 1, minute: 0 } },
        };
        expect(normalizeEntries([input])).to.have.length(1);
        expect(serializeEntryIcs(input, false)).to.include('DTSTART:19700101T000000Z\r\n');
    });

    it('keeps floating times local and exports IANA-zoned times as UTC', () => {
        expect(serializeEntryIcs(appointment, false)).to.include('DTSTART:20260315T090000\r\n');
        expect(
            serializeEntryIcs({ ...appointment, timeZone: 'America/New_York' }, false),
        ).to.include('DTSTART:20260315T130000Z\r\n');
    });
});
