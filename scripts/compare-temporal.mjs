// Optional migration probe: run with a Temporal-capable Bun, not the library's CI floor.
import { zonedEndpointMillis } from '../src/lib/calendarModel.ts';

if (!globalThis.Temporal) throw new Error('This comparison requires native Temporal (Bun 1.4+).');

const zones = [
    'UTC',
    'Europe/Berlin',
    'America/New_York',
    'Asia/Kathmandu',
    'Australia/Lord_Howe',
    'Pacific/Apia',
];
const dates = [
    '0001-01-01',
    '0099-02-28',
    '1900-03-01',
    '1970-01-01',
    '2000-02-29',
    '2011-12-29',
    '2011-12-30', // Apia skipped a civil date
    '2026-03-08',
    '2026-11-01', // New York
    '2026-03-29',
    '2026-03-30',
    '2026-10-25', // Berlin
    '2026-04-05',
    '2026-10-04', // Lord Howe half-hour transitions
    '9999-12-31',
];

function temporalMillis(date, time, timeZone) {
    // Normalize end-only 24:00 as a calendar operation before resolving the zone.
    const target = time.hour === 24 ? date.add({ days: 1 }) : date;
    const { year, month, day } = target;
    try {
        return Temporal.ZonedDateTime.from(
            { year, month, day, hour: time.hour % 24, minute: time.minute, timeZone },
            { overflow: 'reject', disambiguation: 'reject' },
        ).epochMilliseconds;
    } catch (error) {
        if (error instanceof RangeError) return undefined;
        throw error;
    }
}

let checked = 0;
let rejected = 0;
let mismatches = 0;
for (const iso of dates) {
    const plain = Temporal.PlainDate.from(iso);
    const { year, month, day } = plain;
    for (const zone of zones) {
        for (let minute = 0; minute <= 1440; minute += 15) {
            const time = { hour: Math.floor(minute / 60), minute: minute % 60 };
            const native = temporalMillis(plain, time, zone);
            const model = zonedEndpointMillis({ year, month, day }, time, zone);
            checked++;
            if (native === undefined) rejected++;
            if (model !== native) {
                if (mismatches < 10) console.error({ iso, time, zone, model, native });
                mismatches++;
            }
        }
    }
}
console.log({ checked, rejected, mismatches });
if (mismatches) process.exitCode = 1;
