import type { CalendarEntryRequest } from './contracts.js';
import {
    civilDayDifference,
    isValidCalendarDate,
    isValidCalendarTime,
    normalizeEntries,
} from './lib/calendarModel.js';
import { timedSlotPrefix } from './lib/entrySlots.js';
import { proposeTimedEntryChange, type TimedEntryOperation } from './lib/timedEntryChange.js';
import { dragThreshold, trackTimelineDrags } from './lib/timelineDrag.js';
import type Calendar from './lms-calendar.js';
import type {
    CalendarDate,
    CalendarEntry,
    CalendarTime,
    CalendarTimeInterval,
} from './lms-calendar.js';

export type EntryOperation = TimedEntryOperation;

/** A proposed edit, not a notification that any data has changed. */
export interface EntryChangeRequest extends CalendarEntryRequest {
    operation: EntryOperation;
    proposed: CalendarEntry;
    source: 'pointer' | 'api';
}

export interface EntryInteractionOptions {
    /** Pointer movement increment in minutes, relative to the original time. Default: 15. */
    snapMinutes?: number;
    /** Synchronous application policy for the original entry and operation. */
    canChange?: (entry: CalendarEntry, operation: EntryOperation) => boolean;
}

export interface EntryInteractions {
    /** Propose an edit to a current record from app-owned controls, without a drag. */
    requestChange(entry: CalendarEntry, operation: EntryOperation, deltaMinutes: number): boolean;
    /** Cancel an active gesture and remove listeners and visual affordances. */
    dispose(): void;
}

export interface SlotActivation {
    date: CalendarDate;
    time: CalendarTime;
    /** Viewport snapshot of the selected time band, not a live DOM reference. */
    anchorRect: DOMRectReadOnly;
    source: 'pointer' | 'api';
}

export interface SlotActivationOptions {
    /** Pointer slots start at midnight and repeat every N minutes. Default: 15. */
    snapMinutes?: number;
}

export interface SlotActivationController {
    /** Activate an exact start from app-owned controls in a rendered Day or Week column. */
    activate(date: CalendarDate, time: CalendarTime): boolean;
    dispose(): void;
}

export interface TimeRangeSelection {
    date: CalendarDate;
    /** Ordered civil endpoints on that date. Only end may be 24:00. */
    time: CalendarTimeInterval;
    anchorRect: DOMRectReadOnly;
    source: 'pointer' | 'api';
}

export interface TimeRangeSelectionOptions {
    /** Pointer boundary interval from midnight, in minutes. Default: 15. */
    snapMinutes?: number;
}

export interface TimeRangeSelectionController {
    /** Select exact endpoints from host-owned controls, without dragging or snapping. */
    select(date: CalendarDate, time: CalendarTimeInterval): boolean;
    dispose(): void;
}

declare global {
    interface HTMLElementEventMap {
        'time-range-select': CustomEvent<TimeRangeSelection>;
        'slot-activate': CustomEvent<SlotActivation>;
        'entry-change-request': CustomEvent<EntryChangeRequest>;
    }
}

type Card = HTMLElementTagNameMap['lms-calendar-entry'];
type Grid = HTMLElementTagNameMap['lms-calendar-day'] | HTMLElementTagNameMap['lms-calendar-week'];
type Column = { element: HTMLElement; date: CalendarDate };

const attached = new WeakSet<Calendar>();
const slotOwners = new WeakSet<Calendar>();
const rangeOwners = new WeakSet<Calendar>();
const columnSelector = '.timed-content, .day-column';
const dayMinutes = 1440;
const move: EntryOperation = { kind: 'move' };
const editAttribute = 'data-kalendus-edit';
const gripAttribute = 'data-kalendus-grips';

const styles = `
    lms-calendar-entry[${editAttribute}=move] { cursor: grab; }
    lms-calendar-entry[${editAttribute}=resize] { cursor: ns-resize; }
    lms-calendar-entry[${gripAttribute}]::after {
        content: '';
        position: absolute;
        inset-block: 1px;
        inset-inline: 0;
        margin-inline: auto;
        inline-size: min(36%, var(--entry-resize-grip-width, 24px));
        border-radius: 2px;
        border-block: 2px solid var(--entry-resize-grip-color, currentColor);
        pointer-events: none;
    }
    lms-calendar-entry[${gripAttribute}=start]::after { border-block-end: 0; }
    lms-calendar-entry[${gripAttribute}=end]::after { border-block-start: 0; }
`;

function relativeMinute(origin: CalendarDate, date: CalendarDate, time: CalendarTime) {
    return civilDayDifference(origin, date) * dayMinutes + time.hour * 60 + time.minute;
}

function columnDate(grid: Grid, element: HTMLElement) {
    const name = element.querySelector('slot')?.name;
    if (name === 'timed') return grid.activeDate;
    if (!name?.startsWith(timedSlotPrefix)) return undefined;
    const [year, month, day] = name.slice(timedSlotPrefix.length).split('-').map(Number);
    const date = { year, month, day };
    return isValidCalendarDate(date) ? date : undefined;
}

function cardFrom(event: Event, calendar: Calendar) {
    return event
        .composedPath()
        .find(
            (node): node is Card =>
                node instanceof HTMLElement &&
                node.localName === 'lms-calendar-entry' &&
                node.getRootNode() === calendar.shadowRoot,
        );
}

function gripAt(
    card: Card,
    entry: CalendarEntry,
    date: CalendarDate,
    y: number,
    allows: (entry: CalendarEntry, operation: EntryOperation) => boolean,
) {
    const { top, bottom, height } = card.getBoundingClientRect();
    const hit = Math.min(8, height / 4);
    const start = relativeMinute(date, entry.date.start, entry.time!.start);
    const end = relativeMinute(date, entry.date.end, entry.time!.end);
    const resizeStart = { kind: 'resize', edge: 'start' } as const;
    const resizeEnd = { kind: 'resize', edge: 'end' } as const;
    const hasStart = start >= 0 && start < dayMinutes && allows(entry, resizeStart);
    const hasEnd = end > 0 && end <= dayMinutes && allows(entry, resizeEnd);
    const operation =
        hasStart && y - top < hit
            ? resizeStart
            : hasEnd && bottom - y < hit
              ? resizeEnd
              : allows(entry, move)
                ? move
                : undefined;
    return {
        operation,
        grips: hasStart && hasEnd ? 'both' : hasStart ? 'start' : hasEnd ? 'end' : '',
    };
}

function gridFor(card: Card) {
    const grid = card.closest('lms-calendar-day, lms-calendar-week') as Grid | null;
    const column = card.assignedSlot?.parentElement;
    const scroller = column?.closest<HTMLElement>('.timeline');
    if (!grid || !column || !scroller || card.displayMode === 'time-mark') return undefined;
    const date = columnDate(grid, column);
    return date && { grid, column, scroller, date };
}

function minuteAt(y: number, column: DOMRect, unclamped: boolean) {
    const minute = ((y - column.top) * dayMinutes) / column.height;
    return unclamped ? minute : Math.max(0, Math.min(dayMinutes, minute));
}

function snapInterval(minutes?: number) {
    const snap = minutes ?? 15;
    if (!Number.isInteger(snap) || snap < 1 || snap > dayMinutes) {
        throw new RangeError('snapMinutes must be an integer from 1 to 1440');
    }
    return snap;
}

function activeGrid(calendar: Calendar, signal: AbortSignal) {
    if (
        signal.aborted ||
        !calendar.isConnected ||
        calendar.loading ||
        calendar.error ||
        calendar.isUpdatePending ||
        calendar.shadowRoot?.querySelector('#timed-panel, slot[name="entries-error"]')
    )
        return;
    const view = calendar.shadowRoot?.querySelector<Grid>('lms-calendar-day, lms-calendar-week');
    return view?.isUpdatePending ? undefined : view;
}

function columnFor(calendar: Calendar, signal: AbortSignal, date: CalendarDate) {
    if (!isValidCalendarDate(date)) return;
    const view = activeGrid(calendar, signal);
    if (!view?.shadowRoot) return;
    for (const element of view.shadowRoot.querySelectorAll<HTMLElement>(columnSelector)) {
        const current = columnDate(view, element);
        if (current && !civilDayDifference(date, current)) return { element, date: current };
    }
    return undefined;
}

function isEmpty(column: HTMLElement, y: number, pointerY?: number) {
    // A count spans collision boxes, not one continuous appointment. Check
    // the actual button and busy bands, leaving the space between them free.
    const overlaps = (item: Element) => {
        const { top, bottom } = item.getBoundingClientRect();
        // The late-night marker label can start above its duration mark.
        const start =
            item.getAttribute('data-display-mode') === 'time-mark'
                ? item.shadowRoot!.querySelector('.main')!.getBoundingClientRect().top
                : top;
        // Allow subpixel layout rounding at shared endpoints.
        return (
            (y >= start - 0.05 && y < bottom - 0.05) ||
            (pointerY !== undefined && pointerY >= start && pointerY < bottom)
        );
    };
    for (const item of column.querySelector('slot')!.assignedElements()) {
        if (
            item.matches('.time-group-range')
                ? Array.from(item.children).some(overlaps)
                : overlaps(item)
        )
            return false;
    }
    return true;
}

function bandRect(box: DOMRect, start: number, end: number) {
    const scale = box.height / dayMinutes;
    return new DOMRectReadOnly(box.left, box.top + start * scale, box.width, (end - start) * scale);
}

const atMinute = (minute: number) => ({ hour: Math.floor(minute / 60), minute: minute % 60 });

/** Enable empty timeline activation independently of permission to edit existing cards. */
export function enableSlotActivation(
    calendar: Calendar,
    options: SlotActivationOptions = {},
): SlotActivationController {
    if (slotOwners.has(calendar))
        throw new Error('Slot activation already enabled on this calendar');
    const snap = snapInterval(options.snapMinutes);
    slotOwners.add(calendar);
    const scope = new AbortController();
    const { signal } = scope;
    let press:
        | { column: HTMLElement; pointerId: number; x: number; y: number; box: DOMRect }
        | undefined;
    const reset = () => {
        press = undefined;
    };

    function activate(
        column: HTMLElement,
        date: CalendarDate,
        minute: number,
        box: DOMRect,
        pointerY?: number,
    ) {
        if (!box.height || !box.width) return false;
        const anchorRect = bandRect(box, minute, Math.min(dayMinutes, minute + snap));
        if (!isEmpty(column, anchorRect.top, pointerY)) return false;
        calendar.dispatchEvent(
            new CustomEvent<SlotActivation>('slot-activate', {
                bubbles: true,
                composed: true,
                detail: {
                    date: { ...date },
                    time: atMinute(minute),
                    anchorRect,
                    source: pointerY === undefined ? 'api' : 'pointer',
                },
            }),
        );
        return true;
    }

    // Require a direct background press AND a native click. Never capture the
    // pointer or cancel a browser scroll, card gesture, or keyboard action.
    calendar.addEventListener(
        'pointerdown',
        (event) => {
            reset();
            const column = event.composedPath()[0];
            if (
                event.isPrimary &&
                event.button === 0 &&
                !event.defaultPrevented &&
                column instanceof HTMLElement &&
                column.matches(columnSelector) &&
                column.getRootNode() === activeGrid(calendar, signal)?.shadowRoot
            ) {
                press = {
                    column,
                    pointerId: event.pointerId,
                    x: event.clientX,
                    y: event.clientY,
                    box: column.getBoundingClientRect(),
                };
            }
        },
        { signal },
    );
    const moved = (event: MouseEvent) =>
        press && Math.hypot(event.clientX - press.x, event.clientY - press.y) >= dragThreshold;
    calendar.addEventListener(
        'pointermove',
        (event) => {
            if (press?.pointerId === event.pointerId && moved(event)) reset();
        },
        { signal },
    );
    calendar.addEventListener('pointercancel', reset, { signal });
    // Touch pointers leave on release, before the synthesized click.
    calendar.addEventListener(
        'pointerleave',
        (event) => {
            if (event.pointerType === 'mouse') reset();
        },
        { signal },
    );
    calendar.addEventListener('calendar-state-change', reset, { signal });
    calendar.addEventListener(
        'keydown',
        (event) => {
            if (event.key === 'Escape') reset();
        },
        { signal },
    );
    calendar.addEventListener(
        'click',
        (event) => {
            const down = press;
            const dragged = moved(event);
            reset();
            if (
                !down ||
                dragged ||
                event.defaultPrevented ||
                event.button !== 0 ||
                !event.detail ||
                event.composedPath()[0] !== down.column
            )
                return;
            const view = activeGrid(calendar, signal);
            if (!view || down.column.getRootNode() !== view.shadowRoot) return;
            const date = columnDate(view, down.column);
            const box = down.column.getBoundingClientRect();
            if (
                !date ||
                box.top !== down.box.top ||
                box.height !== down.box.height ||
                box.left !== down.box.left ||
                box.width !== down.box.width ||
                event.clientX < box.left ||
                event.clientX >= box.right ||
                event.clientY < box.top ||
                event.clientY >= box.bottom
            )
                return;
            const minute = Math.floor(minuteAt(event.clientY, box, false) / snap) * snap;
            activate(down.column, date, minute, box, event.clientY);
        },
        { signal },
    );

    return {
        activate(date, time) {
            if (!isValidCalendarTime(time)) return false;
            const target = columnFor(calendar, signal, date);
            return (
                !!target &&
                activate(
                    target.element,
                    target.date,
                    time.hour * 60 + time.minute,
                    target.element.getBoundingClientRect(),
                )
            );
        },
        dispose() {
            if (signal.aborted) return;
            reset();
            scope.abort();
            slotOwners.delete(calendar);
        },
    };
}

function previewBand({ element, date }: Column, candidate: CalendarEntry) {
    const start = relativeMinute(date, candidate.date.start, candidate.time!.start);
    const end = relativeMinute(date, candidate.date.end, candidate.time!.end);
    if (start >= dayMinutes || end < 0 || (end === 0 && start < 0)) return undefined;
    return drawBand(element, start, end, 'data-kalendus-change-preview');
}

function drawBand(element: HTMLElement, start: number, end: number, attribute: string) {
    const marker = element.ownerDocument.createElement('div');
    const inset = (Math.max(0, start) * 100) / dayMinutes;
    const size = ((Math.min(dayMinutes, end) - Math.max(0, start)) * 100) / dayMinutes;
    marker.toggleAttribute(attribute, true);
    marker.setAttribute('aria-hidden', 'true');
    marker.style.cssText = `position:absolute;pointer-events:none;z-index:999;inset-inline:0;inset-block-start:${inset}%;block-size:max(2px,${size}%);box-sizing:border-box;border:2px solid Highlight;background:color-mix(in srgb, Highlight 22%, transparent)`;
    element.append(marker);
    return marker;
}

// Midnight is a boundary even when snap does not divide the day evenly.
function nearestBoundary(minute: number, snap: number) {
    const floor = Math.floor(minute / snap) * snap;
    const ceil = Math.min(floor + snap, dayMinutes);
    return minute - floor < ceil - minute ? floor : ceil;
}

/** Select a single-day civil interval without creating a record or enabling edits. */
export function enableTimeRangeSelection(
    calendar: Calendar,
    options: TimeRangeSelectionOptions = {},
): TimeRangeSelectionController {
    if (rangeOwners.has(calendar))
        throw new Error('Time range selection already enabled on this calendar');
    const snap = snapInterval(options.snapMinutes);
    rangeOwners.add(calendar);
    const scope = new AbortController();
    const { signal } = scope;

    function select(
        column: HTMLElement,
        date: CalendarDate,
        start: number,
        end: number,
        source: TimeRangeSelection['source'],
    ) {
        const box = column.getBoundingClientRect();
        if (!box.width || !box.height || end <= start) return false;
        calendar.dispatchEvent(
            new CustomEvent<TimeRangeSelection>('time-range-select', {
                bubbles: true,
                composed: true,
                detail: {
                    date: { ...date },
                    time: { start: atMinute(start), end: atMinute(end) },
                    anchorRect: bandRect(box, start, end),
                    source,
                },
            }),
        );
        return true;
    }

    trackTimelineDrags(calendar, signal, (event) => {
        const column = event.composedPath()[0];
        if (
            event.defaultPrevented ||
            !(column instanceof HTMLElement) ||
            !column.matches(columnSelector)
        )
            return;
        const view = activeGrid(calendar, signal);
        if (!view || column.getRootNode() !== view.shadowRoot) return;
        const date = columnDate(view, column);
        const box = column.getBoundingClientRect();
        if (
            !date ||
            event.clientY < box.top ||
            event.clientY >= box.bottom ||
            !isEmpty(column, event.clientY)
        )
            return;
        const originY = event.clientY - box.top;
        const origin = minuteAt(event.clientY, box, false);
        const anchor = nearestBoundary(origin, snap);
        let preview: HTMLElement | undefined;
        let formatter: Intl.DateTimeFormat | undefined;
        let interval: { start: number; end: number } | undefined;
        return {
            handle: column,
            column,
            pane: view.parentElement!,
            scroller: column.closest<HTMLElement>('.timeline')!,
            current() {
                const rect = column.getBoundingClientRect();
                return (
                    rect.height === box.height &&
                    rect.width === box.width &&
                    activeGrid(calendar, signal) === view
                );
            },
            update(pointer) {
                const rect = column.getBoundingClientRect();
                // Compare column-relative pixels so scrolling counts, without
                // rounding a threshold-length drag through fractional minutes.
                if (!pointer || Math.abs(pointer.clientY - rect.top - originY) < dragThreshold) {
                    preview?.remove();
                    interval = undefined;
                    return;
                }
                const edge = nearestBoundary(minuteAt(pointer.clientY, rect, false), snap);
                const start =
                    anchor === edge ? Math.floor(origin / snap) * snap : Math.min(anchor, edge);
                const end =
                    anchor === edge ? Math.min(start + snap, dayMinutes) : Math.max(anchor, edge);
                if (interval?.start === start && interval.end === end) return;
                interval = { start, end };
                preview?.remove();
                preview = drawBand(column, start, end, 'data-kalendus-range-preview');
                const label = column.ownerDocument.createElement('span');
                label.dir = 'ltr';
                label.style.cssText =
                    'display:block;position:sticky;inset-block-start:0;background:Highlight;color:HighlightText;font-size:0.875em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap';
                formatter ??= new Intl.DateTimeFormat(calendar.locale, {
                    hour: 'numeric',
                    minute: '2-digit',
                    timeZone: 'UTC',
                });
                label.textContent = `${formatter.format(start * 60000)} – ${formatter.format(end * 60000)}`;
                preview.append(label);
            },
            clear() {
                preview?.remove();
            },
            commit() {
                if (interval) select(column, date, interval.start, interval.end, 'pointer');
            },
        };
    });
    return {
        select(date, time) {
            if (!isValidCalendarTime(time?.start) || !isValidCalendarTime(time?.end, true))
                return false;
            const target = columnFor(calendar, signal, date);
            return (
                !!target &&
                select(
                    target.element,
                    target.date,
                    time.start.hour * 60 + time.start.minute,
                    time.end.hour * 60 + time.end.minute,
                    'api',
                )
            );
        },
        dispose() {
            if (signal.aborted) return;
            scope.abort();
            rangeOwners.delete(calendar);
        },
    };
}

/**
 * Opt into proposing changes to explicit timed cards in Day and Week. Import
 * this subpath separately; read-only calendars do not load the gesture code.
 */
export function enableEntryInteractions(
    calendar: Calendar,
    options: EntryInteractionOptions = {},
): EntryInteractions {
    if (attached.has(calendar))
        throw new Error('Entry interactions already enabled on this calendar');
    const snap = snapInterval(options.snapMinutes);
    attached.add(calendar);
    const scope = new AbortController();
    const document = calendar.ownerDocument;
    const style = document.createElement('style');
    style.textContent = styles;
    const ensureStyle = () => {
        if (!scope.signal.aborted && !style.isConnected) calendar.shadowRoot?.append(style);
    };
    void calendar.updateComplete.then(ensureStyle, () => {});
    let hovered: Card | undefined;

    function clearHover() {
        hovered?.removeAttribute(editAttribute);
        hovered?.removeAttribute(gripAttribute);
        hovered = undefined;
    }

    function allowed(entry: CalendarEntry, operation: EntryOperation) {
        return (
            !scope.signal.aborted &&
            calendar.isConnected &&
            entry.kind === 'timed' &&
            Array.isArray(calendar.entries) &&
            calendar.entries.includes(entry) &&
            (options.canChange?.(entry, operation) ?? true)
        );
    }

    function notify(
        entry: CalendarEntry,
        operation: EntryOperation,
        proposed: CalendarEntry,
        source: EntryChangeRequest['source'],
        eventId = entry.id,
    ) {
        calendar.dispatchEvent(
            new CustomEvent<EntryChangeRequest>('entry-change-request', {
                bubbles: true,
                composed: true,
                detail: { entry, eventId, operation: { ...operation }, proposed, source },
            }),
        );
    }

    calendar.addEventListener(
        'pointermove',
        (event) => {
            if (event.pointerType === 'touch' || dragging()) return;
            const card = cardFrom(event, calendar);
            const entry = card?.canonicalEntry;
            const surface = card && gridFor(card);
            if (hovered !== card) clearHover();
            if (!card || entry?.kind !== 'timed' || !entry.time || !surface) return;
            const { grips, operation } = gripAt(card, entry, surface.date, event.clientY, allowed);
            if (!grips && !operation) {
                clearHover();
                return;
            }
            ensureStyle();
            hovered = card;
            if (operation) card.setAttribute(editAttribute, operation.kind);
            else card.removeAttribute(editAttribute);
            if (grips) card.setAttribute(gripAttribute, grips);
            else card.removeAttribute(gripAttribute);
        },
        { signal: scope.signal },
    );
    calendar.addEventListener('pointerleave', clearHover, { signal: scope.signal });
    calendar.addEventListener(
        'calendar-state-change',
        (event) => {
            if (event.composedPath()[0] === calendar) clearHover();
        },
        { signal: scope.signal },
    );
    const dragging = trackTimelineDrags(calendar, scope.signal, (event) => {
        const card = cardFrom(event, calendar);
        const entry = card?.canonicalEntry;
        if (!card || entry?.kind !== 'timed' || !entry.time) return;
        const surface = gridFor(card);
        if (!surface) return;
        const { grid, column, scroller, date } = surface;
        const picked = gripAt(card, entry, date, event.clientY, allowed).operation;
        if (!picked) return;
        const operation: EntryOperation = picked;
        const pane = grid.parentElement!;
        const columns = [...scroller.querySelectorAll<HTMLElement>(columnSelector)].flatMap(
            (element): Column[] => {
                const date = columnDate(grid, element);
                return date ? [{ element, date }] : [];
            },
        );

        // End grips can start on either side of midnight. Preserve the full
        // pointer displacement through the visual tail before validation.
        const unclamped = operation.kind === 'resize' && operation.edge === 'end';
        const originalMinute = minuteAt(event.clientY, column.getBoundingClientRect(), unclamped);
        let markers: HTMLElement[] = [];
        let lastDelta = NaN;
        let proposed: CalendarEntry | undefined;
        const clearPreview = () => {
            markers.forEach((marker) => marker.remove());
            markers = [];
        };
        return {
            handle: card,
            pane,
            scroller,
            current: () =>
                card.canonicalEntry === entry && card.assignedSlot?.parentElement === column,
            update(pointer) {
                let delta = NaN;
                if (pointer) {
                    const { clientX: x, clientY: y } = pointer;
                    for (const target of columns) {
                        const box = target.element.getBoundingClientRect();
                        if (x < box.left || x >= box.right || box.height <= 0) continue;
                        delta =
                            civilDayDifference(date, target.date) * dayMinutes +
                            Math.round((minuteAt(y, box, unclamped) - originalMinute) / snap) *
                                snap;
                        break;
                    }
                }

                if (Object.is(delta, lastDelta)) return;
                lastDelta = delta;
                proposed = Number.isNaN(delta)
                    ? undefined
                    : proposeTimedEntryChange(entry, operation, delta);
                clearPreview();
                if (proposed) {
                    for (const target of columns) {
                        const marker = previewBand(target, proposed);
                        if (marker) markers.push(marker);
                    }
                }
            },
            clear() {
                clearPreview();
                clearHover();
            },
            commit() {
                if (proposed && allowed(entry, operation))
                    notify(entry, operation, proposed, 'pointer', card.eventId);
            },
        };
    });

    return {
        requestChange(entry, operation, deltaMinutes) {
            if (!allowed(entry, operation)) return false;
            // Unlike pointer editing, there is no rendered card to prove this
            // record survived ingestion (e.g. first valid duplicate ID wins).
            if (
                !normalizeEntries(calendar.entries).some(({ sourceEntry }) => sourceEntry === entry)
            )
                return false;
            const proposed = proposeTimedEntryChange(entry, operation, deltaMinutes);
            if (!proposed) return false;
            notify(entry, operation, proposed, 'api');
            return true;
        },
        dispose() {
            if (scope.signal.aborted) return;
            clearHover();
            scope.abort();
            style.remove();
            attached.delete(calendar);
        },
    };
}
