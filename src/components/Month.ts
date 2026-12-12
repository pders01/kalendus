import { LitElement, css, html, nothing, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { ifDefined } from 'lit/directives/if-defined.js';
import { repeat } from 'lit/directives/repeat.js';
import { styleMap } from 'lit/directives/style-map.js';

import { isValidCalendarDate } from '../lib/calendarModel.js';
import { parseColorWithDefault } from '../lib/colorParser.js';
import { dateSlotKey } from '../lib/entrySlots.js';
import {
    formatLocalizedDate,
    getLocalizedDayMonthParts,
    getLocalizedWeekdayShort,
} from '../lib/localization.js';
import { getMessageFormatters, getMessages, normalizeLocale } from '../lib/messages.js';
import type { MonthSpan } from '../lib/monthSpans.js';
import {
    type FirstDayOfWeek,
    getMonthCalendarArray,
    getWeekdayOrder,
} from '../lib/weekStartHelper.js';
import { CurrentDateController } from './CurrentDateController.js';
import { keyboardDate } from './dateNavigation.js';

@customElement('lms-calendar-month')
export default class Month extends LitElement {
    @property({ attribute: false }) activeDate: CalendarDate = (() => {
        const now = new Date();
        return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
    })();
    @property({ type: Number }) firstDayOfWeek: FirstDayOfWeek = 1;
    @property({ type: String }) locale = 'en';
    @property({ type: Number }) localeVersion = 0;
    /** Optional ceiling; by default the available cell height determines density. */
    @property({ type: Number }) maxVisibleRows?: number;
    /** Counts for dates represented by summaries rather than slotted entries. */
    @property({ attribute: false }) entryCounts: Readonly<Record<string, number>> = {};
    /** @internal Sparse preview rows from the owner. Only occupancy is read; entryCounts supplies totals. */
    @property({ attribute: false }) previewRows?: Readonly<Record<string, readonly unknown[]>>;
    /** Compact date units use presence markers; the owner renders contextual events. */
    @property({ type: Boolean, reflect: true }) compact = false;
    @property({ attribute: false }) selectedDate?: CalendarDate;
    /** Decorative continuity tracks; date controls own selection and hit targets. */
    @property({ attribute: false }) spans: readonly (readonly MonthSpan[])[] = [];
    @property({ attribute: false }) trace: readonly MonthSpan['entry'][] = [];
    @state() private _focusedDate?: CalendarDate;
    @state() private _displayDate?: CalendarDate;
    @state() private _counts: Record<string, number> = {};
    @state() private _summaries: Record<string, boolean> = {};
    @state() private _hiddenCounts: Record<string, number> = {};
    private _today = new CurrentDateController(this);
    private _resizeObserver?: ResizeObserver;
    private _frame = 0;
    private _capacityKey = '{}';

    static override styles = css`
        :host {
            display: block;
            flex: 0 0 auto;
            min-height: 0;
            min-inline-size: 0;
        }
        .month-strip {
            position: relative;
            display: grid;
            overflow-x: auto;
        }
        .row-metrics {
            position: absolute;
            inset-block-start: 0;
            inset-inline-start: 0;
            visibility: hidden;
            inline-size: min(100%, var(--month-day-gap, 1px));
            block-size: max(24px, var(--all-day-row-height, 1.5rem));
        }
        .month {
            min-inline-size: 17.5em;
            display: grid;
            /* Week rows grow in a tall embed but keep their readable minimum. */
            --_week-floor: var(--_month-week-min, 6em);
            --_week-default: var(--_month-week-min, 6.5em);
            grid-template-rows: min-content repeat(
                    6,
                    minmax(max(var(--_week-floor), var(--month-week-height, var(--_week-default))), 1fr)
                );
            overflow: visible;
        }
        .week,
        .weekdays {
            display: grid;
            grid-template-columns: repeat(7, minmax(0, 1fr));
            min-height: 0;
        }
        .week {
            contain: size;
        }
        .weekday {
            text-align: center;
            font-size: 0.8em;
            /* Line box plus padding is 1.4em at the Month host's font size. */
            line-height: 1.25;
            padding-block: 0.25em;
        }
        .day {
            position: relative;
            display: flex;
            flex-direction: column;
            min-width: 0;
            min-height: 0;
            overflow: hidden;
            border-block-end: 1px solid var(--separator-light);
            border-inline-end: 1px solid var(--separator-light);
        }
        .day:last-child {
            border-inline-end: none;
        }
        button {
            box-sizing: border-box;
            font: inherit;
            color: inherit;
            background: transparent;
            border: 0;
            cursor: pointer;
            min-block-size: 24px;
            min-inline-size: 24px;
        }
        button:disabled {
            cursor: default;
        }
        button:focus-visible {
            outline: 2px solid var(--entry-focus-color, Highlight);
            outline-offset: -2px;
        }
        .indicator {
            position: relative;
            align-self: flex-start;
            flex-shrink: 0;
            display: inline-flex;
            align-items: center;
            gap: 0.15em;
            margin: 0;
            padding: 2px 0.25em;
            text-align: start;
            border-radius: var(--month-indicator-border-radius);
            white-space: nowrap;
        }
        .indicator[data-traced-date]::after {
            content: '';
            position: absolute;
            inset-inline: 0;
            inset-block-end: 0;
            border-block-end: 2px solid currentColor;
            pointer-events: none;
        }
        .indicator[data-traced-date~='start']::after {
            inset-inline-start: 0.35em;
        }
        .indicator[data-traced-date~='end']::after {
            inset-inline-end: 0.35em;
        }
        .date-value {
            display: inline-flex;
            justify-content: center;
            align-items: center;
            min-inline-size: max(24px, 1.65em);
            min-block-size: max(24px, 1.65em);
            border-radius: 50%;
        }
        .month-name {
            font-size: 0.75em;
        }
        .day[data-outside-month] .indicator {
            color: var(--header-text-color, inherit);
        }
        .indicator.current .date-value {
            background: var(--current-day-bg, CanvasText);
            color: var(--current-day-color, Canvas);
            font-weight: var(--indicator-font-weight, bold);
        }
        .activity {
            inline-size: 4px;
            block-size: 4px;
            border-radius: 50%;
            background: currentColor;
            visibility: hidden;
        }
        .activity[data-active] {
            visibility: visible;
        }
        .activity[data-count-summary] {
            background: color-mix(in srgb, currentColor 12%, transparent);
            border-radius: 1em;
            inline-size: auto;
            min-inline-size: 1.6em;
            padding-inline: 0.25em;
            text-align: center;
            block-size: auto;
            font-size: max(12px, 0.75em);
            line-height: 1.1;
        }
        :host([compact]) .month {
            min-inline-size: max(19.25em, 308px);
            block-size: auto;
            height: auto;
            grid-template-rows: min-content repeat(6, max(44px, 2.75em));
            padding-block: 0.35em 0.6em;
        }
        .indicator[data-spans] .activity {
            visibility: hidden;
        }
        .span-marks {
            position: absolute;
            inset-inline: 0;
            inset-block-end: 2px;
            block-size: 7px;
            pointer-events: none;
        }
        .span-mark {
            position: absolute;
            inset-inline: 0;
            block-size: 3px;
            box-sizing: border-box;
            border-block-start: 1px solid currentColor;
            background: var(--span-color);
        }
        .span-mark:not([data-before]) {
            inset-inline-start: 6px;
            border-start-start-radius: 2px;
            border-end-start-radius: 2px;
            border-inline-start: 1px solid currentColor;
        }
        .span-mark:not([data-after]) {
            inset-inline-end: 6px;
            border-start-end-radius: 2px;
            border-end-end-radius: 2px;
            border-inline-end: 1px solid currentColor;
        }
        :host([compact]) .day {
            border: 0;
        }
        :host([compact]) .indicator {
            align-self: stretch;
            flex: 1;
            flex-direction: column;
            justify-content: center;
            gap: 3px;
            min-block-size: 44px;
            border-radius: var(--border-radius-sm, 4px);
        }
        .day[aria-selected='true'] .indicator {
            box-shadow: inset 0 0 0 1px var(--primary-color, Highlight);
            background: var(--focus-bg, transparent);
        }
        :host([compact]) .entries {
            display: none;
        }
        .entries {
            display: grid;
            grid-auto-rows: max(24px, var(--all-day-row-height, 1.5rem));
            gap: var(--month-day-gap, 1px);
            min-height: 0;
            flex: 1;
            overflow: hidden;
            align-content: start;
        }
        [data-previews] :is(.day, .entries) {
            overflow: visible;
        }
        [data-previews] .indicator {
            max-inline-size: 100%;
            overflow: hidden;
        }
        .entries {
            grid-template-columns: minmax(0, 1fr);
        }
        slot {
            display: contents;
        }
        ::slotted(lms-calendar-entry) {
            grid-row: calc(var(--all-day-row, var(--month-entry-row, 0)) + 1);
            grid-column: 1;
            inline-size: var(--_span-width, 100%);
            margin: 0;
            min-block-size: 24px;
            max-block-size: max(24px, var(--all-day-row-height, 1.5rem));
        }
        ::slotted([data-month-overflow]) {
            display: none !important;
        }
        .summary {
            flex-shrink: 0;
            align-self: flex-start;
            max-inline-size: calc(100% - 4px);
            margin: 0 2px;
            padding: 0.15em 0.35em;
            text-align: start;
            border: 0;
            border-radius: var(--border-radius-sm, 4px);
            background: transparent;
            color: var(--text-color, CanvasText);
            font-size: 0.75em;
            line-height: 1.2;
            white-space: normal;
            overflow-wrap: anywhere;
            text-decoration: underline;
            text-underline-offset: 0.15em;
        }
        .summary:hover {
            background: var(--hover-bg, var(--separator-light));
        }
        .summary[hidden] {
            display: none;
        }
        .sr-only {
            position: absolute;
            inline-size: 1px;
            block-size: 1px;
            overflow: hidden;
            clip-path: inset(50%);
            white-space: nowrap;
        }
        @media (pointer: coarse) {
            .month {
                --_week-default: max(68px, var(--_month-week-min, 7em));
                --_week-floor: var(--_week-default);
            }
            .indicator,
            .summary {
                min-block-size: 32px;
            }
        }
        @media (forced-colors: active) {
            .activity:not([data-count-summary]) {
                box-sizing: border-box;
                border: 2px solid ButtonText;
            }
            .span-mark {
                border-color: CanvasText;
                background: CanvasText;
            }
            button:focus-visible {
                outline-color: Highlight;
            }
            .current .date-value {
                background: Highlight;
                color: HighlightText;
                outline: 1px solid CanvasText;
            }
            .day[aria-selected='true'] .indicator {
                outline: 1px solid CanvasText;
                outline-offset: -2px;
            }
        }
    `;

    override willUpdate(changed: Map<string, unknown>) {
        if (changed.has('activeDate')) {
            const previous = changed.get('activeDate') as CalendarDate | undefined;
            if (previous && dateSlotKey(previous) === dateSlotKey(this.activeDate)) return;
            this._displayDate = undefined;
            this._focusedDate = this.activeDate;
        }
    }

    override connectedCallback() {
        super.connectedCallback();
        void this.updateComplete.then(() => {
            if (this.isConnected) this._observe();
        });
    }
    override disconnectedCallback() {
        super.disconnectedCallback();
        this._resizeObserver?.disconnect();
        this._resizeObserver = undefined;
        cancelAnimationFrame(this._frame);
        this._frame = 0;
        for (const entry of this.querySelectorAll('[data-month-overflow]'))
            entry.removeAttribute('data-month-overflow');
    }
    private _observe() {
        if (this._resizeObserver) return;
        this._resizeObserver = new ResizeObserver(() => this._scheduleEntries());
        this._resizeObserver.observe(this);
        const grid = this.renderRoot.querySelector('.month');
        if (grid) this._resizeObserver.observe(grid);
        // Row-height and gap tokens can change without resizing the outer grid.
        const rowMetrics = this.renderRoot.querySelector('.row-metrics');
        if (rowMetrics) this._resizeObserver.observe(rowMetrics);
        this._scheduleEntries();
    }
    override updated() {
        this._scheduleEntries();
    }
    private _scheduleEntries = () => {
        if (this._frame || !this.isConnected) return;
        this._frame = requestAnimationFrame(() => {
            this._frame = 0;
            this._syncEntries();
        });
    };
    private _syncEntries() {
        const counts: Record<string, number> = {};
        const summaries: Record<string, boolean> = {};
        const hiddenCounts: Record<string, number> = {};
        const capacities: Record<string, number> = {};
        const writes: Array<() => void> = [];
        const managed = this.previewRows;
        const ceiling = Number.isFinite(this.maxVisibleRows)
            ? Math.max(0, Math.floor(this.maxVisibleRows!))
            : Number.POSITIVE_INFINITY;
        for (const cell of this.renderRoot.querySelectorAll<HTMLElement>('.day')) {
            const key = cell.dataset.date!;
            const slots = cell.querySelectorAll('slot');
            const entries = managed
                ? []
                : slots[0]
                      .assignedElements()
                      .filter((el): el is HTMLElement => el instanceof HTMLElement);
            const previews = managed?.[key];
            const count = managed ? (this.entryCounts[key] ?? 0) : entries.length;
            const projectedSummary = slots[1]
                .assignedNodes()
                .some((node) => node.nodeType === Node.ELEMENT_NODE || !!node.textContent?.trim());
            counts[key] = count;
            summaries[key] = projectedSummary;
            if (this.compact) {
                if (entries.length)
                    writes.push(() => {
                        for (const entry of entries) entry.removeAttribute('data-month-overflow');
                    });
                continue;
            }
            if (!count && !projectedSummary) continue;

            const rows = entries.map((entry, index) => {
                const explicit = entry.style.getPropertyValue('--all-day-row') || entry.style.order;
                const row = explicit ? Number(explicit) : index;
                return Number.isFinite(row) && row >= 0 ? Math.floor(row) : index;
            });
            const area = getComputedStyle(cell.querySelector('.entries')!);
            const rowHeight = parseFloat(area.gridAutoRows) || 24;
            const gap = parseFloat(area.rowGap) || 0;
            const indicator = cell.querySelector<HTMLElement>('.indicator')!;
            const summary = cell.querySelector<HTMLElement>('.summary')!;
            const margins = (style: CSSStyleDeclaration) =>
                (parseFloat(style.marginBlockStart) || 0) + (parseFloat(style.marginBlockEnd) || 0);
            const badge = getComputedStyle(indicator);
            // Keep fractional row sizes; rounded client/offset heights can admit
            // a preview that covers the edge of the 24px overflow button.
            const available =
                parseFloat(getComputedStyle(cell).height) -
                parseFloat(badge.height) -
                margins(badge);
            const fit = (height: number) =>
                Math.max(0, Math.min(ceiling, Math.floor((height + gap) / (rowHeight + gap))));
            // Decide overflow before reserving a footer. Measuring the flexed entries
            // area would create a feedback loop as the footer appears/disappears.
            let capacity = fit(available);
            if (
                projectedSummary ||
                (previews?.length ?? 0) > capacity ||
                rows.some((row) => row >= capacity)
            ) {
                const style = getComputedStyle(summary);
                capacity = fit(
                    available -
                        Math.max(
                            parseFloat(style.height) || 0,
                            parseFloat(style.minBlockSize) || 24,
                        ) -
                        margins(style),
                );
            }

            if (managed) {
                capacities[key] = capacity;
                let visible = 0;
                if (previews) {
                    for (let row = 0; row < Math.min(capacity, previews.length); row++)
                        if (previews[row] !== undefined) visible++;
                }
                hiddenCounts[key] = count - visible;
            } else {
                hiddenCounts[key] = rows.filter((row) => row >= capacity).length;
                writes.push(() => {
                    entries.forEach((entry, index) => {
                        entry.style.setProperty('--month-entry-row', String(rows[index]));
                        entry.toggleAttribute('data-month-overflow', rows[index] >= capacity);
                    });
                });
            }
        }
        // Keep reads ahead of slot writes so a dense date doesn't invalidate the
        // layout measured for the next date. Managed previews never need slot writes.
        for (const write of writes) write();
        const focused = this.shadowRoot?.activeElement;
        if (focused instanceof HTMLElement && focused.matches('.summary')) {
            const key = focused.dataset.date!;
            if (!hiddenCounts[key] && !summaries[key])
                this.renderRoot
                    .querySelector<HTMLElement>(`.indicator[data-date="${key}"]`)
                    ?.focus({ preventScroll: true });
        }
        if (JSON.stringify(counts) !== JSON.stringify(this._counts)) this._counts = counts;
        if (JSON.stringify(summaries) !== JSON.stringify(this._summaries))
            this._summaries = summaries;
        if (JSON.stringify(hiddenCounts) !== JSON.stringify(this._hiddenCounts))
            this._hiddenCounts = hiddenCounts;
        const capacityKey = JSON.stringify(capacities);
        if (capacityKey !== this._capacityKey) {
            this._capacityKey = capacityKey;
            this.dispatchEvent(new CustomEvent('preview-capacity-change', { detail: capacities }));
        }
    }

    /** @internal Focus target when the preview for a focused entry no longer fits. */
    public previewFocusTarget(key: string) {
        return (
            (this.compact
                ? null
                : this.renderRoot.querySelector<HTMLElement>(
                      `.summary[data-date="${key}"]:not([hidden])`,
                  )) ?? this.renderRoot.querySelector<HTMLElement>(`.indicator[data-date="${key}"]`)
        );
    }

    public async focusDate(date: CalendarDate = this.activeDate) {
        this._focusedDate = date;
        await this.updateComplete;
        const button = this.renderRoot.querySelector<HTMLButtonElement>(
            `button[data-date="${dateSlotKey(date)}"]`,
        );
        button?.focus();
        button?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }

    private _renderSpans(spans: readonly MonthSpan[], column: number) {
        if (!spans.length) return nothing;
        return html`<span class="span-marks" aria-hidden="true">
            ${spans.map((span) => {
                const index = span.entry.continuation.index + column - span.startColumn;
                const [r, g, b] = parseColorWithDefault(span.entry.color);
                return html`<span class="span-mark" data-span-id=${span.entry.sourceId}
                    ?data-before=${index > 0}
                    ?data-after=${index < span.entry.continuation.total - 1}
                    style=${styleMap({ insetBlockStart: `${span.row * 4}px`, '--span-color': `rgb(${r}, ${g}, ${b})` })}></span>`;
            })}
        </span>`;
    }

    override render(): TemplateResult<1> {
        const displayed = this._displayDate ?? this.activeDate;
        const dates = getMonthCalendarArray(displayed, this.firstDayOfWeek);
        const today = this._today.date;
        const current = `${today.getFullYear()}-${today.getMonth() + 1}-${today.getDate()}`;
        let focused = dateSlotKey(this._focusedDate ?? displayed);
        // A changed week start can remove a focused spillover date.
        if (!dates.some((date) => dateSlotKey(date) === focused)) focused = dateSlotKey(displayed);
        const selected = this.selectedDate ? dateSlotKey(this.selectedDate) : undefined;
        const tracedDates = new Set(this.trace.map((entry) => dateSlotKey(entry.date.start)));
        const format = getMessageFormatters(this.locale);
        const number = new Intl.NumberFormat(normalizeLocale(this.locale));
        // Two tracks are a display capacity, not a relevance ranking. Once they
        // cannot show every lifetime, use date totals consistently for the whole
        // displayed compact Month; an aggregate is not a continuous event.
        const countsOnly =
            this.compact && this.spans.some((week) => week.some((span) => span.row > 1));
        return html`${this.trace.length ? html`<span class="sr-only" id="traced-event">${this.trace[0].heading || getMessages(this.locale).noTitle}</span>` : nothing}
        <div class="month-strip"><div class="row-metrics" aria-hidden="true"></div><div class="month" ?data-previews=${!!this.previewRows} data-span-presentation=${countsOnly ? 'counts' : 'individual'} role="grid" aria-label=${formatLocalizedDate(1, displayed.month, displayed.year, this.locale)}>
            <div class="weekdays" role="row">${getWeekdayOrder(this.firstDayOfWeek).map((day) => html`<span class="weekday" role="columnheader">${getLocalizedWeekdayShort(day, this.locale)}</span>`)}</div>
            ${Array.from(
                { length: 6 },
                (_, week) => html`<div class="week" role="row">
                ${repeat(dates.slice(week * 7, week * 7 + 7), dateSlotKey, (date, column) => {
                    const key = dateSlotKey(date);
                    const traced = tracedDates.has(key);
                    const index = week * 7 + column;
                    const traceEdges = traced
                        ? `${column === 0 || !tracedDates.has(dateSlotKey(dates[index - 1])) ? 'start' : ''} ${column === 6 || !tracedDates.has(dateSlotKey(dates[index + 1])) ? 'end' : ''}`
                        : nothing;
                    const spans =
                        this.compact && !countsOnly
                            ? (this.spans[week] ?? []).filter(
                                  (span) => span.startColumn <= column && span.endColumn >= column,
                              )
                            : [];
                    const isToday = key === current;
                    const count = this.entryCounts[key] ?? this._counts[key] ?? 0;
                    const hiddenCount = this._hiddenCounts[key] ?? 0;
                    const dateLabel = formatLocalizedDate(
                        date.day,
                        date.month,
                        date.year,
                        this.locale,
                    );
                    const overflowLabel = `+${number.format(hiddenCount)}`;
                    const outside = date.month !== displayed.month || date.year !== displayed.year;
                    const selectable = isValidCalendarDate(date);
                    return html`<div class="day" role="gridcell" data-date=${key} ?data-outside-month=${outside}
                        aria-selected=${ifDefined(selected ? (key === selected ? 'true' : 'false') : undefined)} @click=${this._backgroundClick}>
                        <button type="button" style=${ifDefined(countsOnly ? 'gap:0' : undefined)} class="indicator ${isToday ? 'current' : ''} ${date.day === 1 ? 'month-boundary' : ''}" data-date=${key} ?data-spans=${spans.length > 0}
                            data-traced-date=${traceEdges} aria-describedby=${traced ? 'traced-event' : nothing}
                            ?disabled=${!selectable} tabindex=${selectable && key === focused ? 0 : -1} aria-current=${isToday ? 'date' : 'false'}
                            aria-label=${this.compact || this.selectedDate ? `${dateLabel}, ${format.eventCount(count)}` : dateLabel}
                            @focus=${() => {
                                this._focusedDate = date;
                            }} @keydown=${this._handleKeydown} @click=${this._activateDate}>
                            ${
                                !this.compact && date.day === 1
                                    ? getLocalizedDayMonthParts(
                                          date.day,
                                          date.month,
                                          date.year,
                                          this.locale,
                                      ).map((part) =>
                                          part.type === 'day'
                                              ? html`<span class="date-value">${part.value}</span>`
                                              : html`<span class="month-name">${part.value}</span>`,
                                      )
                                    : html`<span class="date-value">${number.format(date.day)}</span>`
                            }
                            ${this.compact ? html`<span class="activity" aria-hidden="true" ?data-active=${count > 0} ?data-count-summary=${countsOnly}>${countsOnly ? number.format(count) : nothing}</span>${this._renderSpans(spans, column)}` : nothing}
                        </button>
                        <div class="entries"><slot name=${key} @slotchange=${this._scheduleEntries}></slot></div>
                        <button type="button" class="summary" ?disabled=${!selectable} ?hidden=${!selectable || this.compact || (!hiddenCount && !this._summaries[key])} data-date=${key}
                            @click=${this._activateSummary}
                            aria-labelledby=${`summary-label-${key} summary-date-${key}`}
                            aria-describedby=${count ? `summary-description-${key}` : nothing}>
                            <span id=${`summary-label-${key}`}><slot name=${`summary-${key}`} @slotchange=${this._scheduleEntries}>${overflowLabel}</slot></span>
                            <span class="sr-only" id=${`summary-date-${key}`}>${dateLabel}</span>
                            <span class="sr-only" id=${`summary-description-${key}`}>${count ? format.eventCount(count) : ''}</span>
                        </button>
                    </div>`;
                })}
            </div>`,
            )}
        </div></div>`;
    }
    private _dateFromElement(element: HTMLElement): CalendarDate {
        const [year, month, day] = element.dataset.date!.split('-').map(Number);
        return { year, month, day };
    }
    private _emitDate(type: 'expand' | 'date-summary', date: CalendarDate) {
        if (!isValidCalendarDate(date)) return;
        this.dispatchEvent(
            new CustomEvent(type, { detail: { date }, bubbles: true, composed: true }),
        );
    }
    private _activateDate(event: Event) {
        event.stopPropagation();
        this._emitDate('expand', this._dateFromElement(event.currentTarget as HTMLElement));
    }
    private _activateSummary(event: Event) {
        event.stopPropagation();
        this._emitDate('date-summary', this._dateFromElement(event.currentTarget as HTMLElement));
    }
    private _backgroundClick(event: Event) {
        if (
            event
                .composedPath()
                .some(
                    (node) =>
                        node instanceof HTMLElement &&
                        (node.tagName === 'LMS-CALENDAR-ENTRY' || node.tagName === 'BUTTON'),
                )
        )
            return;
        this._emitDate('expand', this._dateFromElement(event.currentTarget as HTMLElement));
    }
    private async _handleKeydown(event: KeyboardEvent) {
        const date = this._dateFromElement(event.currentTarget as HTMLElement);
        const next = keyboardDate(
            event,
            date,
            this.firstDayOfWeek,
            getComputedStyle(this).direction === 'rtl',
        );
        if (!next) return;
        event.preventDefault();
        const dates = getMonthCalendarArray(
            this._displayDate ?? this.activeDate,
            this.firstDayOfWeek,
        );
        if (
            event.key === 'PageUp' ||
            event.key === 'PageDown' ||
            !dates.some((candidate) => dateSlotKey(candidate) === dateSlotKey(next))
        ) {
            this._displayDate = next;
            this.dispatchEvent(
                new CustomEvent('date-navigate', {
                    detail: { date: next },
                    bubbles: true,
                    composed: true,
                }),
            );
        }
        await this.focusDate(next);
    }
}
