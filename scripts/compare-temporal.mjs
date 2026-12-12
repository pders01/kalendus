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

function compare(date, time, zone) {
    const native = temporalMillis(date, time, zone);
    const model = zonedEndpointMillis(date, time, zone);
    checked++;
    if (native === undefined) rejected++;
    if (model !== native) {
        if (mismatches < 10) console.error({ iso: date.toString(), time, zone, model, native });
        mismatches++;
    }
}

for (const iso of dates) {
    const plain = Temporal.PlainDate.from(iso);
    for (const zone of zones) {
        for (let minute = 0; minute <= 1440; minute += 15) {
            compare(plain, { hour: Math.floor(minute / 60), minute: minute % 60 }, zone);
        }
    }
}

// Exercise the assumptions behind the resolver's ±1 day offset samples against
// this runtime's actual rules, not a second copy of the time-zone database.
const day = 86_400_000;
const minute = 60_000;
const start = Temporal.Instant.from('0001-01-01T00:00Z');
const supported = Intl.supportedValuesOf('timeZone');
let transitions = 0;

function offsetMillis(point) {
    const offset = point.offsetNanoseconds / 1e6;
    if (Math.abs(offset) >= day) throw new Error(`Unexpected UTC offset: ${point}`);
    return offset;
}

for (const zone of supported) {
    let point = start.toZonedDateTimeISO(zone);
    let before = offsetMillis(point);
    let previous = -Infinity;
    while ((point = point.getTimeZoneTransition('next')) && point.year <= 2050) {
        const at = point.epochMilliseconds;
        if (at - previous <= 2 * day) throw new Error(`Transitions within 48 hours: ${point}`);
        transitions++;
        const after = offsetMillis(point);
        // Straddle both walls of the gap or fold at minute precision, even
        // when a historical transition occurred between two whole minutes.
        const lower = Math.ceil((at + Math.min(before, after)) / minute) * minute;
        const upper = Math.ceil((at + Math.max(before, after)) / minute) * minute;
        for (const wall of new Set([lower - minute, lower, upper - minute, upper])) {
            const local = Temporal.Instant.fromEpochMilliseconds(wall).toZonedDateTimeISO('UTC');
            const date = local.toPlainDate();
            compare(date, { hour: local.hour, minute: local.minute }, zone);
            if (wall % day === 0) {
                compare(date.subtract({ days: 1 }), { hour: 24, minute: 0 }, zone);
            }
        }
        previous = at;
        before = after;
    }
}

console.log({ zones: supported.length, transitions, checked, rejected, mismatches });
if (mismatches) process.exitCode = 1;
