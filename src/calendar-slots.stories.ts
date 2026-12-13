import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { LitElement, css, html } from 'lit';
import { customElement, query, state } from 'lit/decorators.js';
import { expect, waitFor } from 'storybook/test';

import {
    enableSlotActivation,
    enableTimeRangeSelection,
    type TimeRangeSelection,
    type TimeRangeSelectionController,
    type SlotActivation,
    type SlotActivationController,
} from './entry-interactions.js';
import type Calendar from './lms-calendar.js';
import type { CalendarState } from './lms-calendar.js';
import './lms-calendar.js';

const wednesday = { year: 2026, month: 9, day: 2 };
const pad = (n: number) => String(n).padStart(2, '0');
const iso = ({ year, month, day }: CalendarDate) =>
    `${String(year).padStart(4, '0')}-${pad(month)}-${pad(day)}`;

// A consumer using only the public element, opt-in module and native form controls.
@customElement('example-slot-picker')
class SlotPicker extends LitElement {
    @query('lms-calendar') private calendar!: Calendar;
    @query('dialog') private editor!: HTMLDialogElement;
    @state() private draft?: Pick<TimeRangeSelection, 'date' | 'time'>;
    @state() private status = '';
    @state() private current?: CalendarState;
    @state() private appointments: CalendarEntry[] = [];
    private slots?: SlotActivationController;
    private ranges?: TimeRangeSelectionController;

    override connectedCallback() {
        super.connectedCallback();
        void this.updateComplete.then(() => {
            if (!this.isConnected) return;
            this.slots ??= enableSlotActivation(this.calendar);
            this.ranges ??= enableTimeRangeSelection(this.calendar);
        });
    }

    override disconnectedCallback() {
        this.slots?.dispose();
        this.slots = undefined;
        this.ranges?.dispose();
        this.ranges = undefined;
        super.disconnectedCallback();
    }

    private choose(event: SubmitEvent) {
        event.preventDefault();
        const data = new FormData(event.currentTarget as HTMLFormElement);
        const [year, month, day] = String(data.get('date')).split('-').map(Number);
        const [hour, minute] = String(data.get('time')).split(':').map(Number);
        const date = { year, month, day };
        const start = { hour, minute };
        const end = String(data.get('end'));
        if (!end) {
            if (!this.slots?.activate(date, start))
                this.status = 'Choose an empty time on a date shown in Day or Week.';
            return;
        }
        const [h, m] = end.split(':').map(Number);
        if (
            !this.ranges?.select(date, {
                start,
                end: { hour: end === '00:00' ? 24 : h, minute: m },
            })
        ) {
            this.status = 'Choose a displayed date and an end later than the start.';
        }
    }

    private async edit({ detail }: CustomEvent<SlotActivation | TimeRangeSelection>) {
        const { date, time } = detail;
        if ('start' in time) this.draft = { date, time };
        else {
            // Only a single tap needs a host-selected default duration.
            const end = Math.min(1440, time.hour * 60 + time.minute + 30);
            this.draft = {
                date,
                time: { start: time, end: { hour: Math.floor(end / 60), minute: end % 60 } },
            };
        }
        this.status = '';
        await this.updateComplete;
        if (this.isConnected) this.editor.showModal();
    }

    private save(event: SubmitEvent) {
        const { date, time } = this.draft!;
        const heading = String(new FormData(event.currentTarget as HTMLFormElement).get('heading'));
        this.appointments = [
            ...this.appointments,
            {
                id: `appointment-${this.appointments.length}`,
                kind: 'timed',
                heading,
                date: { start: date, end: date },
                time,
            },
        ];
        this.status = `Added ${heading} to this preview.`;
        void this.calendar.scrollToTime(time.start);
    }

    static override styles = css`
        :host {
            display: block;
            font: 1rem/1.5 system-ui;
            max-inline-size: 76rem;
            margin-inline: auto;
        }
        form {
            display: flex;
            flex-wrap: wrap;
            align-items: end;
            gap: 0.75rem;
        }
        label {
            display: grid;
            gap: 0.25rem;
            min-inline-size: 0;
        }
        input,
        button {
            box-sizing: border-box;
            max-inline-size: 100%;
            min-block-size: 44px;
            padding-inline: 0.65rem;
            font: inherit;
            border: 1px solid;
            border-radius: 0.4rem;
        }
        button {
            cursor: pointer;
        }
        button[type='submit'] {
            background: #10675c;
            color: white;
        }
        dialog {
            max-inline-size: min(24rem, 85%);
            box-sizing: border-box;
            border: none;
            border-radius: 0.75rem;
        }
        dialog::backdrop {
            background: #10283755;
        }
        dialog label {
            flex-basis: 100%;
        }
        lms-calendar {
            height: 36rem;
        }
    `;

    override render() {
        const format = (time: CalendarTime) => `${pad(time.hour)}:${pad(time.minute)}`;
        return html`<p>Tap an empty time for 30 minutes or drag within one day. The grid snaps to 15 minutes.
            For exact times, use the form. An end of 00:00 means midnight at the end of the day.</p>
            <form @submit=${this.choose}>
                <label>Date <input name="date" type="date" required .value=${iso(this.current?.activeDate ?? wednesday)}></label>
                <label>Start time <input name="time" type="time" required value="09:30"></label>
                <label>End time (optional) <input name="end" type="time"></label>
                <button type="submit">Start draft</button>
            </form>
            <p role="status">${this.status}</p>
            <lms-calendar locale="en" view-mode="week" .activeDate=${wednesday} .entries=${this.appointments}
                scroll-time-grid .initialScrollTime=${{ hour: 8, minute: 0 }}
                @calendar-state-change=${(event: CustomEvent<CalendarState>) => {
                    this.current = event.detail;
                }}
                @slot-activate=${this.edit} @time-range-select=${this.edit}></lms-calendar>
            <dialog aria-labelledby="title" @close=${() => this.editor.querySelector('form')!.reset()}>
                <h2 id="title">New appointment</h2>
                <p>${this.draft ? `${iso(this.draft.date)} at ${format(this.draft.time.start)} – ${format(this.draft.time.end)}` : ''}</p>
                <form method="dialog" @submit=${this.save}>
                    <label>Title <input name="heading" required autofocus></label>
                    <button type="submit">Add appointment</button>
                    <button type="button" @click=${() => this.editor.close()}>Cancel</button>
                </form>
            </dialog>`;
    }
}

export default {
    title: 'Integrations/Appointment creation',
    parameters: { controls: { disable: true } },
} satisfies Meta;

export const EmptySlots: StoryObj = {
    render: () =>
        html`
            <example-slot-picker></example-slot-picker>
        `,
    play: async ({ canvasElement }) => {
        const host = canvasElement.querySelector<SlotPicker>('example-slot-picker')!;
        await waitFor(() =>
            expect(host.shadowRoot!.querySelector('lms-calendar')?.visibleRange.start).toBeTruthy(),
        );
    },
};
