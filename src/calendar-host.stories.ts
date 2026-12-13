import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { LitElement, css, html } from 'lit';
import { customElement, query, state } from 'lit/decorators.js';
import { expect, waitFor } from 'storybook/test';

import type Calendar from './lms-calendar.js';
import type {
    CalendarEntry,
    CalendarEntryRequest,
    CalendarState,
    ViewMode,
} from './lms-calendar.js';
import './lms-calendar.js';

function todaysProgramme(): CalendarEntry[] {
    const now = new Date();
    const date = { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
    const sessions = [
        [
            'Opening rounds',
            9,
            'Meet at the main desk to collect keys and check the reading rooms.',
            '#10675c',
        ],
        ['School visit', 11, 'Welcome the class at the courtyard entrance.', '#7345a1'],
        ['Print workshop', 14, 'Set up the two presses in the makerspace.', '#a44818'],
        ['Catalog review', 16, 'Check the incoming donation list.', '#10675c'],
        ['Reader advisory', 16, 'Meet in the fiction section.', '#7345a1'],
        ['Volunteer briefing', 16, 'Welcome the new volunteers.', '#a44818'],
    ] as const;
    return sessions.map(([heading, hour, content, color]) => ({
        id: heading,
        heading,
        content,
        color,
        kind: 'timed',
        date: { start: date, end: date },
        time: { start: { hour, minute: 0 }, end: { hour: hour + 1, minute: 0 } },
    }));
}

// A Storybook-only host. All interactions use the public calendar element, not its shadow tree.
@customElement('example-staff-schedule')
class StaffSchedule extends LitElement {
    @query('lms-calendar') private calendar!: Calendar;
    @query('dialog') private inspector!: HTMLDialogElement;
    @state() private period = '';
    @state() private view: ViewMode = 'week';
    @state() private selected?: CalendarEntry;
    @state() private missing = false;
    private entries = todaysProgramme();

    protected override firstUpdated() {
        // Keep one tab stop on browsers without native toolbar arrow navigation.
        const toolbar = this.renderRoot.querySelector<HTMLElement>('[role=toolbar]')!;
        if ('focusGroup' in HTMLElement.prototype) {
            toolbar.setAttribute('focusgroup', 'toolbar wrap');
            return;
        }
        const buttons = [...toolbar.querySelectorAll('button')];
        const activate = (button: HTMLButtonElement) => {
            for (const item of buttons) item.tabIndex = item === button ? 0 : -1;
        };
        activate(buttons[0]);
        toolbar.addEventListener('focusin', (event) => activate(event.target as HTMLButtonElement));
        toolbar.addEventListener('keydown', (event) => {
            const index = buttons.indexOf(event.target as HTMLButtonElement);
            const next = {
                ArrowRight: index + 1,
                ArrowLeft: index - 1,
                Home: 0,
                End: buttons.length - 1,
            }[event.key];
            if (next === undefined) return;
            event.preventDefault();
            buttons[(next + buttons.length) % buttons.length].focus();
        });
    }

    // An activation rect is a snapshot. On resize let the browser center the
    // dialog instead of following a stale position or closing it mid-read.
    private centerDialog = () => {
        this.inspector.style.marginBlockStart = this.inspector.style.marginInlineStart = '';
        window.removeEventListener('resize', this.centerDialog);
    };

    override disconnectedCallback() {
        window.removeEventListener('resize', this.centerDialog);
        super.disconnectedCallback();
    }

    private async inspect(event: CustomEvent<CalendarEntryRequest>) {
        event.preventDefault(); // Cancel synchronously, before waiting for the host to render.
        const { entry, anchorRect } = event.detail;
        this.selected = entry;
        await this.updateComplete;
        if (!this.isConnected) return;
        const dialog = this.inspector;
        this.centerDialog();
        dialog.showModal();
        // Prefer a position below the trigger. Otherwise keep the native centered dialog.
        if (
            anchorRect &&
            anchorRect.bottom >= 0 &&
            anchorRect.bottom + dialog.offsetHeight + 24 <= window.innerHeight
        ) {
            window.addEventListener('resize', this.centerDialog, { once: true });
            const center = anchorRect.x + (anchorRect.width - dialog.offsetWidth) / 2;
            dialog.style.marginBlockStart = `${anchorRect.bottom + 12}px`;
            dialog.style.marginInlineStart = `${Math.max(12, Math.min(center, document.documentElement.clientWidth - dialog.offsetWidth - 12))}px`;
        }
    }

    private async findAppointment(event: SubmitEvent) {
        event.preventDefault();
        const id = new FormData(event.currentTarget as HTMLFormElement).get('appointment');
        this.missing = !(await this.calendar.revealEntry(String(id)));
    }

    private async jumpToNow() {
        if (this.view !== 'day' && this.view !== 'week') this.calendar.viewMode = 'day';
        this.calendar.navigate('today');
        await this.calendar.scrollToTime('now');
    }

    static override styles = css`
        :host {
            display: block;
            max-inline-size: 76rem;
            margin-inline: auto;
            font: 1rem/1.4 system-ui;
            color: #172f39;
        }
        header,
        .finder,
        [role='toolbar'],
        [role='group'] {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 0.25rem;
        }
        header {
            justify-content: space-between;
            gap: 0.75rem;
            margin-block-end: 1rem;
        }
        h2,
        h3 {
            margin: 0;
        }
        h2 {
            font-size: 0.875rem;
            color: #10675c;
        }
        h3 {
            font-size: 1.3rem;
        }
        .finder {
            margin-block-end: 0.75rem;
        }
        select,
        button {
            min-block-size: 44px;
            max-inline-size: 100%;
            min-inline-size: 44px;
            padding-inline: 0.6rem;
            font: inherit;
            border: 1px solid #bbc9ce;
            border-radius: 0.45rem;
            color: inherit;
            background: white;
            cursor: pointer;
        }
        button:hover {
            background: #e2efee;
        }
        @media (forced-colors: active) {
            button[aria-pressed='true'] {
                border: 3px double ButtonText;
            }
        }
        button[aria-pressed='true'] {
            color: white;
            background: #10675c;
            border-color: #10675c;
        }
        button:focus-visible {
            outline: 2px solid #172f39;
            outline-offset: 2px;
        }
        [role='separator'] {
            block-size: 1.5rem;
            border-inline-start: 1px solid #bbc9ce;
            margin-inline: 0.25rem;
        }
        lms-calendar {
            height: 36rem;
            --entry-timed-tint: 9%;
            --now-indicator-color: #bb392c;
        }
        dialog {
            box-sizing: border-box;
            max-block-size: 90%;
            inline-size: min(22rem, 90%);
            border: none;
            border-radius: 0.75rem;
            padding: 1rem;
            color: inherit;
            overscroll-behavior: contain;
        }
        dialog::backdrop {
            background: #10283755;
            overflow: hidden;
            overscroll-behavior: contain;
        }
    `;

    override render() {
        return html`<section aria-labelledby="schedule" dir="ltr" lang="en">
            <header>
                <div><h2 id="schedule">Staff schedule</h2><h3>${this.period}</h3></div>
                <div role="toolbar" aria-label="Schedule controls" aria-controls="calendar">
                    <div role="group" aria-label="Dates">
                        <button type="button" @click=${() => this.calendar.navigate('previous')}>Previous</button>
                        <button type="button" @click=${() => this.calendar.navigate('today')}>Today</button>
                        <button type="button" @click=${() => this.calendar.navigate('next')}>Next</button>
                    </div>
                    <span role="separator" aria-orientation="vertical"></span>
                    <div role="group" aria-label="View">
                        ${(['day', 'week', 'month', 'year'] as const).map(
                            (view) => html`
                            <button type="button" aria-pressed=${view === this.view ? 'true' : 'false'}
                                @click=${() => (this.calendar.viewMode = view)}>${view[0].toUpperCase() + view.slice(1)}</button>`,
                        )}
                    </div>
                    <button type="button" @click=${this.jumpToNow}>Now</button>
                </div>
            </header>
            <form class="finder" @submit=${this.findAppointment}>
                <label for="appointment">Today's schedule</label>
                <select id="appointment" name="appointment">
                    ${this.entries.map((entry) => html`<option value=${entry.id!}>${entry.heading}</option>`)}
                </select>
                <button type="submit">Show appointment</button>
                <span role="status">${this.missing ? 'Appointment unavailable.' : ''}</span>
            </form>
            <lms-calendar id="calendar" locale="en" header-mode="external" view-mode="week"
                .entries=${this.entries} scroll-time-grid show-now-indicator .initialScrollTime=${{ hour: 8, minute: 30 }}
                @calendar-state-change=${(event: CustomEvent<CalendarState>) => {
                    this.period = this.calendar.rangeTitle;
                    this.view = event.detail.viewMode;
                }}
                @locale-ready=${() => (this.period = this.calendar.rangeTitle)}
                @entry-activate=${this.inspect}></lms-calendar>
            <dialog aria-labelledby="meeting" @close=${this.centerDialog}>
                <h3 id="meeting">${this.selected?.heading}</h3>
                <p>${this.selected?.content}</p>
                <form method="dialog"><button autofocus>Close</button></form>
            </dialog>
        </section>`;
    }
}

export default {
    title: 'Integrations/Staff schedule',
    parameters: { controls: { disable: true } },
} satisfies Meta;

export const ExternalToolbar: StoryObj = {
    render: () =>
        html`
            <example-staff-schedule></example-staff-schedule>
        `,
    play: async ({ canvasElement }) => {
        const host = canvasElement.querySelector<StaffSchedule>('example-staff-schedule')!;
        const root = host.shadowRoot!;
        const calendar = root.querySelector('lms-calendar')!;
        await waitFor(() => {
            expect(calendar.rangeTitle).not.toBe('');
            expect(root.querySelector('header h3')?.textContent).toBe(calendar.rangeTitle);
            expect(root.querySelector('[aria-pressed=true]')?.textContent).toBe('Week');
        });
    },
};
