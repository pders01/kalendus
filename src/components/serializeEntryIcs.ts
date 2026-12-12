import {
    isSyntheticEntryId,
    isValidCalendarDate,
    isValidCalendarTime,
    isValidTimeZone,
    zonedEndpointMillis,
} from '../lib/calendarModel.js';
import { civilDate } from '../lib/civilDate.js';
import type { CalendarEntry } from '../lms-calendar.js';

const CRLF = '\r\n';
const generatedUids = new WeakMap<object, string>();

function portableUid(entry: CalendarEntry, eventId: string | undefined, identity: object): string {
    const id = eventId && !isSyntheticEntryId(entry, eventId) ? eventId : entry.id;
    if (id) return `${encodeURIComponent(id)}@lms-calendar`;
    let uid = generatedUids.get(identity);
    if (!uid) {
        // Available even in non-secure browser contexts. Use a separate namespace from caller IDs.
        const random = crypto.getRandomValues(new Uint32Array(4));
        const hex = Array.from(random, (part) => part.toString(16).padStart(8, '0')).join('');
        uid = `${hex}@generated.lms-calendar`;
        generatedUids.set(identity, uid);
    }
    return uid;
}

function escapeText(value: string): string {
    return value.replace(/\r\n?|[\\,;\n]/g, (part) =>
        part.startsWith('\r') || part === '\n' ? '\\n' : '\\' + part,
    );
}

/** RFC 5545 counts octets, including the space starting each continuation. */
function foldLine(line: string): string {
    let result = '';
    let octets = 0;
    for (const char of line) {
        const point = char.codePointAt(0)!;
        const size = point <= 0x7f ? 1 : point <= 0x7ff ? 2 : point <= 0xffff ? 3 : 4;
        if (octets + size > 75) {
            result += CRLF + ' ';
            octets = 1;
        }
        result += char;
        octets += size;
    }
    return result;
}

/** RFC 5545 basic format uses Gregorian ASCII digits and whole seconds. */
function icsValue(date: Date, dateOnly = false): string {
    return date
        .toISOString()
        .slice(0, dateOnly ? 10 : 19)
        .replace(/[-:]/g, '');
}

function hasFourDigitYear(date: Date): boolean {
    const year = date.getUTCFullYear();
    return year >= 1 && year <= 9999;
}

/** Positive intervals only. UTC midnights keep DATE durations in whole days.
 * Historical zone offsets can contribute seconds even for minute-aligned inputs.
 */
function icsDuration(start: Date, end: Date): string {
    const total = (end.getTime() - start.getTime()) / 1000;
    const days = Math.floor(total / 86400);
    const hours = Math.floor(total / 3600) % 24;
    const minutes = Math.floor(total / 60) % 60;
    const seconds = total % 60;
    const time =
        (hours ? `${hours}H` : '') +
        (minutes ? `${minutes}M` : '') +
        (seconds ? `${seconds}S` : '');
    return `P${days ? `${days}D` : ''}${time ? `T${time}` : ''}`;
}

/** Serialize one VEVENT. Floating endpoints have no UTC suffix; zoned ones use UTC.
 * Like ingestion, reject nonexistent and ambiguous local wall times.
 */
export function serializeEntryIcs(
    entry: CalendarEntry,
    allDay: boolean,
    eventId?: string,
    identity: object = entry,
): string {
    const {
        timeZone,
        date: { start: startDate, end: endDate },
    } = entry;
    if (!isValidCalendarDate(startDate) || !isValidCalendarDate(endDate))
        throw new Error('Invalid event date interval');
    const start = civilDate(startDate.day, startDate.month, startDate.year);
    const end = civilDate(endDate.day, endDate.month, endDate.year);
    if (end < start) throw new Error('Invalid event date interval');
    if (allDay) {
        end.setUTCDate(end.getUTCDate() + 1);
    } else {
        if (timeZone !== undefined && !isValidTimeZone(timeZone))
            throw new Error('Invalid IANA time zone');
        if (!entry.time) throw new Error('Timed events require a time interval');
        if (!isValidCalendarTime(entry.time.start) || !isValidCalendarTime(entry.time.end, true))
            throw new Error('Invalid event time');
        if (timeZone === undefined) {
            // UTC carries floating fields without host-zone shifts, including 24:00 rollover.
            start.setUTCHours(entry.time.start.hour, entry.time.start.minute);
            end.setUTCHours(entry.time.end.hour, entry.time.end.minute);
        } else {
            const startMillis = zonedEndpointMillis(startDate, entry.time.start, timeZone);
            const endMillis = zonedEndpointMillis(endDate, entry.time.end, timeZone);
            if (startMillis === undefined || endMillis === undefined)
                throw new Error('Invalid, nonexistent or ambiguous event time or time zone');
            start.setTime(startMillis);
            end.setTime(endMillis);
        }
        if (end < start) throw new Error('Event end precedes start');
    }
    const format = (value: Date) =>
        allDay
            ? `;VALUE=DATE:${icsValue(value, true)}`
            : `:${icsValue(value)}${timeZone ? 'Z' : ''}`;
    if (!hasFourDigitYear(start)) throw new RangeError('ICS DTSTART is outside years 1–9999');
    let endProperty: string | undefined;
    // A DTSTART-only timed event has zero duration; equal DTEND is invalid.
    if (end > start) {
        endProperty = hasFourDigitYear(end)
            ? `DTEND${format(end)}`
            : `DURATION:${icsDuration(start, end)}`;
    }
    return [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//LMS Calendar//EN',
        'BEGIN:VEVENT',
        `UID:${escapeText(portableUid(entry, eventId, identity))}`,
        `DTSTAMP:${icsValue(new Date())}Z`,
        `DTSTART${format(start)}`,
        ...(endProperty ? [endProperty] : []),
        `SUMMARY:${escapeText(entry.heading ?? '')}`,
        `DESCRIPTION:${escapeText(entry.content ?? '')}`,
        'STATUS:CONFIRMED',
        'END:VEVENT',
        'END:VCALENDAR',
        '',
    ]
        .map(foldLine)
        .join(CRLF);
}

/** Run browser download setup only after the cancelable default action is accepted. */
export function saveEntryIcs(
    entry: CalendarEntry,
    allDay: boolean,
    eventId?: string,
    heading?: string,
    identity: object = entry,
) {
    const ics = serializeEntryIcs(entry, allDay, eventId, identity);
    const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${(heading || 'event').replace(/[\\/:*?"<>|]/g, '-')}.ics`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
}
