import { LitElement, css, html, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';

import {
    formatLocalizedDate,
    formatLocalizedDateInterval,
    formatLocalizedMonthYear,
    formatLocalizedYear,
} from '../lib/localization.js';
import { getMessages } from '../lib/messages.js';
import type { ViewMode } from '../lib/ViewStateController.js';
import { getWeekDates, type FirstDayOfWeek } from '../lib/weekStartHelper.js';

/** The Week title describes its full week, not the condensed fetch window. */
export function formatRangeTitle(
    view: ViewMode,
    date: CalendarDate,
    locale: string,
    firstDay: FirstDayOfWeek,
    dates?: CalendarDate[],
) {
    if (view === 'week') {
        const week = dates?.length ? dates : getWeekDates(date, firstDay);
        return formatLocalizedDateInterval(week[0], week[week.length - 1], locale);
    }
    if (view === 'day') return formatLocalizedDate(date.day, date.month, date.year, locale);
    if (view === 'month') return formatLocalizedMonthYear(date.month, date.year, locale);
    return formatLocalizedYear(date.year, locale);
}

function todayDate(): CalendarDate {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
}

@customElement('lms-calendar-header')
export default class Header extends LitElement {
    @property({ type: String })
    heading?: string;

    @property({ type: Object })
    activeDate?: CalendarDate;

    @property({ type: String })
    viewMode: ViewMode = 'month';

    @property({ type: Object })
    expandedDate?: CalendarDate;

    @property({ attribute: false }) agenda = false;

    @property({ type: Number })
    firstDayOfWeek: FirstDayOfWeek = 1;

    /** Optional condensed-week dates, otherwise derived from the configured week start. */
    @property({ attribute: false })
    visibleDates?: CalendarDate[];

    @property({ type: String })
    locale = 'en';

    @property({ type: Number })
    localeVersion = 0;

    static override styles = css`
        :host {
            display: block;
            container-type: inline-size;
        }

        .controls {
            box-sizing: border-box;
            min-block-size: var(--header-height, 3.5em);
            display: grid;
            grid-template: 'info' 'identity' 'navigation' 'views' / minmax(0, 1fr);
            align-items: center;
            gap: 0.35em;
            padding: 0.35em 0.5em;
            border-block-end: 1px solid var(--separator-light);
        }

        .info,
        .calendar-title {
            /* Resolve the shared inset before scaling the text on either line. */
            padding-inline-start: var(
                --header-info-padding-inline-start,
                var(--header-info-padding-left, 1em)
            );
            display: grid;
            min-inline-size: 0;
            overflow-wrap: anywhere;
            text-align: start;
        }
        .info {
            grid-area: info;
        }

        /* Let the title and switcher each use the full phone width. */
        @container (min-width: 20em) {
            .controls {
                grid-template:
                    'info navigation' 'identity identity' 'views views'
                    / minmax(0, 1fr) minmax(min-content, 9em);
                gap: 0.25em 0.5em;
                padding-block: 0.5em;
            }
            .context {
                grid-template-columns: repeat(4, minmax(0, 1fr));
            }
            button[name='today'] {
                white-space: nowrap;
            }
        }

        @container (min-width: 40em) {
            .controls {
                grid-template:
                    'info navigation' 'identity navigation' 'views views'
                    / minmax(0, 1fr) minmax(0, 12em);
                gap: 0.25em 1em;
                padding-block: 0.75em;
            }
        }

        @container (min-width: 64em) {
            .controls {
                grid-template:
                    'info navigation views' 'identity navigation views'
                    / minmax(0, 1fr) minmax(0, 14em) minmax(0, 20em);
            }
        }

        /* Reserve space for the longest period without exposing inactive labels. */
        .period-title {
            display: grid;
            align-items: center;
            margin: 0;
            font-size: 1.25em;
            font-weight: 700;
            line-height: 1.3;
            color: var(--separator-dark, CanvasText);
        }

        .calendar-title {
            grid-area: identity;
            margin: 0;
            font-weight: 400;
            line-height: 1.4;
            color: var(--header-text-color, CanvasText);
        }
        .calendar-title > span {
            font-size: 0.875em;
        }

        .view-detail {
            grid-area: 1 / 1;
            visibility: hidden;
        }
        .view-detail.active {
            visibility: visible;
        }
        button {
            box-sizing: border-box;
            min-inline-size: 24px;
            min-block-size: 24px;
            padding: 0.5em 0.6em;
            overflow-wrap: anywhere;
            margin: 0;
            border: none;
            background: none;
            font: inherit;
            font-size: 0.875em;
            color: var(--header-text-color, var(--_muted-color, CanvasText));
            cursor: pointer;
            border-radius: var(--border-radius-sm);
            transition:
                background-color var(--transition-speed) ease,
                color var(--transition-speed) ease;
        }

        button:hover {
            background: var(--hover-bg);
            color: var(--hover-color, var(--header-text-color, var(--_muted-color, CanvasText)));
        }

        .context {
            grid-area: views;
            display: grid;
            min-inline-size: 0;
            background: var(--context-bg);
            border-radius: var(--border-radius-sm);
            padding: 0.15em;
        }

        .context button {
            padding-inline: 0.25em;
            border-radius: calc(var(--border-radius-sm) - 1px);
            color: var(--context-text-color, var(--header-text-color, var(--_muted-color, CanvasText)));
        }

        .context button[data-active] {
            font-weight: 700;
            text-decoration: underline;
            text-underline-offset: 0.25em;
            background: var(--active-indicator-bg);
            color: var(--separator-dark, CanvasText);
            box-shadow: var(--active-indicator-shadow);
        }

        .buttons {
            grid-area: navigation;
            display: grid;
            grid-template-columns: auto minmax(min-content, 1fr) auto;
            padding-inline-end: var(
                --header-buttons-padding-inline-end,
                var(--header-buttons-padding-right, 1em)
            );
            gap: 0.25em;
        }

        /* The switcher already names itself. Use the same compact tracks in
           every view, retaining the identity row only for a supplied title. */
        @container (width < 40em) {
            .without-title .calendar-title {
                display: none;
            }
            .period-title {
                min-block-size: 2lh;
            }
        }
        @container (width < 20em) {
            .context {
                grid-template-columns: repeat(2, minmax(0, 1fr));
            }
        }

        button:focus-visible {
            outline: 2px solid currentColor;
            outline-offset: 2px;
        }
        @media (pointer: coarse) {
            button {
                min-block-size: 44px;
                min-inline-size: 44px;
            }
        }
        @media (forced-colors: active) {
            button:focus-visible {
                outline-color: Highlight;
            }
        }
    `;

    override render(): TemplateResult<1> {
        const date = this.activeDate ?? todayDate();
        const msg = getMessages(this.locale);
        const title = (view: ViewMode) =>
            formatRangeTitle(view, date, this.locale, this.firstDayOfWeek, this.visibleDates);

        return html`<div class=${this.heading ? 'controls' : 'controls without-title'}>
            <div class="info">
                <h2 class="period-title">
                <span class="view-detail${this.viewMode === 'day' || this.agenda ? ' active' : ''}">
                    ${title('day')}
                </span>
                <span class="view-detail${this.viewMode === 'week' ? ' active' : ''}">
                    <span class="week-range">${title('week')}</span>
                </span>
                <span class="view-detail${this.viewMode === 'month' && !this.agenda ? ' active' : ''}">
                    ${title('month')}
                </span>
                <span class="view-detail${this.viewMode === 'year' ? ' active' : ''}">
                    <span class="year">${title('year')}</span>
                </span>
                </h2>
            </div>
            <p class="calendar-title"><span>${this.heading || msg.calendarView}</span></p>
            <div class="buttons" role="group" aria-label=${msg.date} @click=${this._dispatchSwitchDate}>
                <button type="button" name="previous" aria-label="${msg.previous}">«</button>
                <button type="button" name="today" @click=${this._handleTodayClick}>
                    ${msg.today}
                </button>
                <button type="button" name="next" aria-label="${msg.next}">»</button>
            </div>
            <div class="context" role="group" aria-label="${msg.calendarView}" @click=${this._dispatchSwitchView}>
                ${(['day', 'week', 'month', 'year'] as const).map(
                    (view) => html`
                    <button type="button" class="btn-change-view" data-context=${view}
                        ?data-active=${this.viewMode === view} aria-pressed=${this.viewMode === view ? 'true' : 'false'}>
                        ${msg[view]}
                    </button>`,
                )}
            </div>
        </div>`;
    }

    private _handleTodayClick(e: Event) {
        e.stopPropagation(); // Prevent triggering _dispatchSwitchDate

        const event = new CustomEvent('jumptoday', {
            detail: { date: todayDate() },
            bubbles: true,
            composed: true,
        });
        this.dispatchEvent(event);
    }

    private _dispatchSwitchDate(e: Event) {
        const target =
            e.target instanceof Element ? e.target.closest<HTMLButtonElement>('button') : null;
        if (!target || !['previous', 'next'].includes(target.name)) return;
        const direction = target.name;
        const event = new CustomEvent('switchdate', {
            detail: { direction },
            bubbles: true,
            composed: true,
        });
        this.dispatchEvent(event);
    }

    private _dispatchSwitchView(e: Event) {
        const target =
            e.target instanceof Element ? e.target.closest<HTMLButtonElement>('button') : null;
        const view = target?.dataset.context;
        if (!view) return;
        const event = new CustomEvent('switchview', {
            detail: { view },
            bubbles: true,
            composed: true,
        });
        this.dispatchEvent(event);
    }
}
