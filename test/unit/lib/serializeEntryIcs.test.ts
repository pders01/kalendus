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

describe('Time zone policy for ingestion and direct ICS export', () => {
    for (const timeZone of ['local', 'UTC+1', '']) {
        it(`rejects the non-IANA zone ${JSON.stringify(timeZone)} on an ordinary day`, () => {
            expect(() => serializeEntryIcs({ ...appointment, timeZone }, false)).to.throw(
                'Invalid IANA time zone',
            );
        });
    }

    for (const [timeZone, year, month, day, hour, minute] of [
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
