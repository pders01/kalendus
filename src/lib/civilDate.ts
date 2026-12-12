/** UTC carries Gregorian fields without host-zone changes, not an event instant. */
export function civilDate(day: number, month: number, year: number): Date {
    const date = new Date(0);
    // Date.UTC would remap years 0–99 to 1900–1999.
    date.setUTCFullYear(year, month - 1, day);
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

/** Sunday = 0 through Saturday = 6, matching firstDayOfWeek. */
export function getCivilWeekday(day: number, month: number, year: number): number {
    return civilDate(day, month, year).getUTCDay();
}
