import type { DateTime } from 'luxon';

import { normalizeLocale } from './messages.js';

/** CalendarDate is always Gregorian, even for locales defaulting to another era. */
export const DISPLAY_CALENDAR = 'gregory' as const;

const _digits = new Map<string, readonly string[]>();
function localizeDigits(value: string, locale: string): string {
    const canonical = normalizeLocale(locale);
    let digits = _digits.get(canonical);
    if (!digits) {
        const formatter = new Intl.NumberFormat(canonical, { useGrouping: false });
        digits = Array.from({ length: 10 }, (_, digit) => formatter.format(digit));
        _digits.set(canonical, digits);
    }
    // Some WebKit Intl builds ignore numberingSystem for Gregorian dates.
    // Replace only ASCII digits, preserving Intl's ordering, literals and bidi.
    return value.replace(/[0-9]/g, (digit) => digits![Number(digit)]);
}

function createDateFormatter(canonical: string, options: Intl.DateTimeFormatOptions) {
    return new Intl.DateTimeFormat(canonical, {
        ...options,
        calendar: DISPLAY_CALENDAR,
        // WebKit may choose Latin digits for an explicit Gregorian date
        // despite the locale's NumberFormat using native numerals.
        numberingSystem: new Intl.NumberFormat(canonical).resolvedOptions().numberingSystem,
        timeZone: 'UTC',
    });
}

// Each date shape shares one cache across call sites, keyed by canonical locale.
function dateFormatter(options: Intl.DateTimeFormatOptions) {
    const cache = new Map<string, Intl.DateTimeFormat>();
    return (locale: string) => {
        const canonical = normalizeLocale(locale);
        let formatter = cache.get(canonical);
        if (!formatter) {
            formatter = createDateFormatter(canonical, options);
            cache.set(canonical, formatter);
        }
        return formatter;
    };
}
const dayMonth = { day: 'numeric', month: 'short' } as const;
const getDayMonthFormatter = dateFormatter(dayMonth);
const getFullDateFormatter = dateFormatter({ ...dayMonth, year: 'numeric' });
const getTimeFormatter = dateFormatter({ hour: 'numeric', minute: '2-digit' });
const getShortMonthFormatter = dateFormatter({ month: 'short' });
const getLongMonthFormatter = dateFormatter({ month: 'long' });
const getMonthYearFormatter = dateFormatter({ month: 'short', year: 'numeric' });
const getYearFormatter = dateFormatter({ year: 'numeric' });

/** Civil dates use UTC only as a formatting carrier, never as an event instant. */
function civilDate(day: number, month: number, year: number): Date {
    const date = new Date(0);
    date.setUTCFullYear(year, month - 1, day);
    date.setUTCHours(0, 0, 0, 0);
    if (
        !Number.isInteger(day) ||
        !Number.isInteger(month) ||
        !Number.isInteger(year) ||
        date.getUTCFullYear() !== year ||
        date.getUTCMonth() !== month - 1 ||
        date.getUTCDate() !== day
    ) {
        throw new RangeError('Invalid civil date');
    }
    return date;
}

/** Week labels currently use ISO-8601, independent of configured firstDayOfWeek.
 * Monday is the component default; locale week starts are recommendations only.
 */
export const WEEK_NUMBERING_POLICY = 'iso8601' as const;

export function getISOWeek(
    day: number,
    month: number,
    year: number,
): Readonly<{ weekNumber: number; weekYear: number }> {
    const date = civilDate(day, month, year);
    // Each ISO week belongs to the year of its Thursday. The first Thursday
    // always falls in January 1–7, so count whole UTC weeks since January 1.
    const thursday = date.setUTCDate(day + 4 - (date.getUTCDay() || 7));
    const weekYear = date.getUTCFullYear();
    const yearStart = date.setUTCMonth(0, 1);
    const weekNumber = 1 + Math.floor((thursday - yearStart) / (7 * 86_400_000));
    return Object.freeze({ weekNumber, weekYear });
}

/**
 * Format a DateTime with the given locale
 */
export function formatDateTime(dateTime: DateTime, format: string, locale = 'en'): string {
    return dateTime
        .setLocale(normalizeLocale(locale))
        .reconfigure({ outputCalendar: DISPLAY_CALENDAR })
        .toFormat(format);
}

/** Get a standalone month name, abbreviated unless requested otherwise. */
export function getLocalizedMonth(
    month: number,
    locale = 'en',
    width: 'short' | 'long' = 'short',
): string {
    const getFormatter = width === 'short' ? getShortMonthFormatter : getLongMonthFormatter;
    return localizeDigits(getFormatter(locale).format(civilDate(1, month, 2024)), locale);
}

/**
 * Format day + abbreviated month using the locale's natural ordering.
 * e.g., "1. Feb." (de), "1 feb" (es), "2月1日" (zh/ja)
 */
export function getLocalizedDayMonth(
    day: number,
    month: number,
    year: number,
    locale = 'en',
): string {
    const date = civilDate(day, month, year);
    return localizeDigits(getDayMonthFormatter(locale).format(date), locale);
}

/** Structured day/month display without imposing an English word order. */
export function getLocalizedDayMonthParts(
    day: number,
    month: number,
    year: number,
    locale = 'en',
): Intl.DateTimeFormatPart[] {
    return getDayMonthFormatter(locale)
        .formatToParts(civilDate(day, month, year))
        .map((part) => ({ ...part, value: localizeDigits(part.value, locale) }));
}

const _weekdayCache = new Map<string, readonly string[]>();

/** Standalone short weekday, indexed by ISO day (Monday = 1, Sunday = 7). */
export function getLocalizedWeekdayShort(weekday: number, locale = 'en'): string {
    const canonical = normalizeLocale(locale);
    let names = _weekdayCache.get(canonical);
    if (!names) {
        // January 1, 2024 was a Monday. Cache the seven labels, not the formatter.
        const formatter = createDateFormatter(canonical, { weekday: 'short' });
        names = Array.from({ length: 7 }, (_, i) => formatter.format(Date.UTC(2024, 0, i + 1)));
        _weekdayCache.set(canonical, names);
    }
    return names[weekday - 1];
}

/**
 * Format a time (hour + minute) using the locale's preferred notation.
 * e.g., "3:30 PM" (en), "15:30" (de), "下午3:30" (zh-CN)
 */
export function formatLocalizedTime(hour: number, minute: number, locale = 'en'): string {
    if (
        !Number.isInteger(hour) ||
        hour < 0 ||
        hour > 24 ||
        !Number.isInteger(minute) ||
        minute < 0 ||
        minute > 59 ||
        (hour === 24 && minute !== 0)
    ) {
        throw new RangeError('Invalid wall time');
    }
    const d = new Date(Date.UTC(2000, 0, 1, hour, minute));
    return localizeDigits(getTimeFormatter(locale).format(d), locale);
}

/**
 * Format a time range with an en-dash separator.
 * e.g., "9:00 AM – 5:00 PM" (en), "09:00 – 17:00" (de)
 */
export function formatLocalizedTimeRange(
    startHour: number,
    startMinute: number,
    endHour: number,
    endMinute: number,
    locale = 'en',
): string {
    const start = formatLocalizedTime(startHour, startMinute, locale);
    const end = formatLocalizedTime(endHour, endMinute, locale);
    // LRI (U+2066) ... PDI (U+2069) isolate the range so the BiDi algorithm
    // doesn't reverse "9:00 – 9:30" into "9:30 – 9:00" in RTL contexts.
    return `\u2066${start} \u2013 ${end}\u2069`;
}

/**
 * Format a full date (day + month + year) using the locale's natural ordering.
 * e.g., "Feb 1, 2026" (en), "1. Feb. 2026" (de), "2026年2月1日" (ja)
 */
export function formatLocalizedDate(
    day: number,
    month: number,
    year: number,
    locale = 'en',
): string {
    return localizeDigits(getFullDateFormatter(locale).format(civilDate(day, month, year)), locale);
}

/** Complete month/year phrase, including locale order, suffixes and numerals. */
export function formatLocalizedMonthYear(month: number, year: number, locale = 'en'): string {
    return localizeDigits(getMonthYearFormatter(locale).format(civilDate(1, month, year)), locale);
}

/** Year label with locale numerals and date grammar (e.g. Japanese 年). */
export function formatLocalizedYear(year: number, locale = 'en'): string {
    return localizeDigits(getYearFormatter(locale).format(civilDate(1, 1, year)), locale);
}

/** Inclusive civil-date interval. Intl elides shared fields without inventing word order.
 * UTC is a carrier only; no host timezone or locale-default calendar may change dates.
 */
export function formatLocalizedDateInterval(
    start: Readonly<{ day: number; month: number; year: number }>,
    end: Readonly<{ day: number; month: number; year: number }>,
    locale = 'en',
): string {
    const first = civilDate(start.day, start.month, start.year);
    const last = civilDate(end.day, end.month, end.year);
    if (first > last) throw new RangeError('Date interval ends before it starts');
    const formatter = getFullDateFormatter(locale);
    // formatRange is widely available, but the library's ES2020 declaration target
    // does not include it. Preserve a complete-date fallback for older Intl engines.
    const rangeFormatter = formatter as Intl.DateTimeFormat & {
        formatRange?: (start: Date, end: Date) => string;
    };
    const range =
        first.getTime() === last.getTime()
            ? formatter.format(first)
            : (rangeFormatter.formatRange?.(first, last) ??
              `${formatter.format(first)} – ${formatter.format(last)}`);
    return `\u2068${localizeDigits(range, locale)}\u2069`;
}
