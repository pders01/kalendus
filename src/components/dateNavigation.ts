import { daysInGregorianMonth, isValidCalendarDate } from '../lib/calendarModel.js';
import { getCivilWeekday } from '../lib/civilDate.js';
import {
    addDisplayDays,
    addDisplayMonths,
    getWeekStartOffset,
    type FirstDayOfWeek,
} from '../lib/weekStartHelper.js';
import type { CalendarDate } from '../lms-calendar.js';

/** Civil-date keyboard navigation shared by the two date grids (not spatial dashboards). */
export function keyboardDate(
    event: KeyboardEvent,
    date: CalendarDate,
    firstDayOfWeek: FirstDayOfWeek,
    rtl: boolean,
): CalendarDate | undefined {
    if (event.altKey || event.metaKey || event.defaultPrevented) return undefined;
    if (event.ctrlKey && !['Home', 'End'].includes(event.key)) return undefined;
    if (event.shiftKey && !['PageUp', 'PageDown'].includes(event.key)) return undefined;

    let target: CalendarDate;
    switch (event.key) {
        case 'ArrowLeft':
            target = addDisplayDays(date, rtl ? 1 : -1);
            break;
        case 'ArrowRight':
            target = addDisplayDays(date, rtl ? -1 : 1);
            break;
        case 'ArrowUp':
            target = addDisplayDays(date, -7);
            break;
        case 'ArrowDown':
            target = addDisplayDays(date, 7);
            break;
        case 'Home':
        case 'End': {
            const end = event.key === 'End';
            const { year, month, day } = date;
            if (event.ctrlKey) {
                target = { year, month, day: end ? daysInGregorianMonth(year, month) : 1 };
            } else {
                const offset = getWeekStartOffset(
                    getCivilWeekday(day, month, year),
                    firstDayOfWeek,
                );
                target = addDisplayDays(date, (end ? 6 : 0) - offset);
            }
            break;
        }
        case 'PageUp':
        case 'PageDown': {
            const months = event.shiftKey ? 12 : 1;
            target = addDisplayMonths(date, event.key === 'PageUp' ? -months : months);
            break;
        }
        default:
            return undefined;
    }
    return isValidCalendarDate(target) ? target : undefined;
}
