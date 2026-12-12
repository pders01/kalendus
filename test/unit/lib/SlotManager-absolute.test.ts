import { expect } from 'chai';

import { LayoutCalculator } from '../../../src/lib/LayoutCalculator.js';
import {
    SlotManager,
    type PositionConfig,
    type LayoutDimensions,
} from '../../../src/lib/SlotManager.js';
import { getWeekDates } from '../../../src/lib/weekStartHelper.js';
import type { CalendarDate } from '../../../src/lms-calendar.js';

describe('SlotManager — absolute positioning path', () => {
    let sm: SlotManager;

    beforeEach(() => {
        sm = new SlotManager();
    });

    describe('_calculateDayPosition (via calculatePosition)', () => {
        it('should return useAbsolutePosition:true and slotName:"timed" for timed entries', () => {
            const config: PositionConfig = {
                viewMode: 'day',
                date: { year: 2026, month: 2, day: 28 },
                time: { start: { hour: 9, minute: 0 }, end: { hour: 10, minute: 0 } },
            };
            const pos = sm.calculatePosition(config);
            expect(pos.useAbsolutePosition).to.be.true;
            expect(pos.slotName).to.equal('timed');
        });

        it('should return slotName:"all-day" for all-day entries (unchanged path)', () => {
            const config: PositionConfig = {
                viewMode: 'day',
                date: { year: 2026, month: 2, day: 28 },
                isAllDay: true,
            };
            const pos = sm.calculatePosition(config);
            expect(pos.useAbsolutePosition).to.be.undefined;
            expect(pos.slotName).to.equal('all-day');
        });
    });

    describe('_calculateWeekPosition (via calculatePosition)', () => {
        const activeDate = { year: 2026, month: 3, day: 2 }; // Monday

        it('should return useAbsolutePosition:true and timed-YYYY-M-D slot for timed entries', () => {
            const config: PositionConfig = {
                viewMode: 'week',
                date: { year: 2026, month: 3, day: 3 }, // Tuesday
                time: { start: { hour: 14, minute: 30 }, end: { hour: 15, minute: 0 } },
                activeDate,
                firstDayOfWeek: 1,
            };
            const pos = sm.calculatePosition(config);
            expect(pos.useAbsolutePosition).to.be.true;
            expect(pos.slotName).to.equal('timed-2026-3-3');
            expect(pos.dayIndex).to.equal(1); // Tuesday = index 1 in Mon-start week
        });

        it('should keep all-day events on old slot-based path', () => {
            const config: PositionConfig = {
                viewMode: 'week',
                date: { year: 2026, month: 3, day: 4 }, // Wednesday
                isAllDay: true,
                activeDate,
                firstDayOfWeek: 1,
            };
            const pos = sm.calculatePosition(config);
            expect(pos.useAbsolutePosition).to.be.undefined;
            expect(pos.slotName).to.equal('all-day-2026-3-4');
            expect(pos.isAllDay).to.be.true;
        });
    });

    describe('generatePositionCSS — absolute path', () => {
        it('should produce correct position:absolute CSS for timed entries', () => {
            const position = {
                slotName: 'timed',
                useAbsolutePosition: true,
            };
            const layout: LayoutDimensions = {
                width: 80,
                x: 10,
                zIndex: 5,
                opacity: 0.9,
            };
            const time = { start: { hour: 9, minute: 30 }, end: { hour: 10, minute: 45 } };

            const css = sm.generatePositionCSS(position, layout, time);

            // startMinute = 9*60+30 = 570
            // endMinute = 10*60+45 = 645
            // duration = 645-570 = 75
            expect(css).to.include('position: absolute');
            expect(css).to.include('top: calc(570 * var(--minute-height))');
            expect(css).to.include('height: calc(75 * var(--minute-height))');
            expect(css).to.include('width: 80%');
            expect(css).to.include('inset-inline-start: 10%');
            expect(css).to.include('z-index: 5');
            expect(css).to.include('opacity: 0.9');
            expect(css).to.include('grid-column: unset');
            expect(css).to.include('grid-row: unset');
            expect(css).to.include('margin-inline-start: 0');
        });

        it('should clamp short events to minimum 20 minutes', () => {
            const position = {
                slotName: 'timed',
                useAbsolutePosition: true,
            };
            const layout: LayoutDimensions = { width: 100, x: 0, zIndex: 1, opacity: 1 };
            const time = { start: { hour: 10, minute: 0 }, end: { hour: 10, minute: 5 } };

            const css = sm.generatePositionCSS(position, layout, time);
            // Duration = 5, clamped to 20
            expect(css).to.include('height: calc(20 * var(--minute-height))');
        });
    });

    describe('Month view — unchanged', () => {
        it('should produce date-based slot for month view', () => {
            const config: PositionConfig = {
                viewMode: 'month',
                date: { year: 2026, month: 2, day: 28 },
            };
            const pos = sm.calculatePosition(config);
            expect(pos.slotName).to.equal('2026-2-28');
            expect(pos.useAbsolutePosition).to.be.undefined;
        });
    });

    describe('validated geometry and focus order', () => {
        const date = { year: 2026, month: 3, day: 2 };
        const time = { start: { hour: 9, minute: 0 }, end: { hour: 10, minute: 0 } };

        it('never emits positive tabindex for day, week or all-day entries', () => {
            for (const viewMode of ['day', 'week', 'month'] as const) {
                for (const isAllDay of [true, false]) {
                    expect(
                        sm.calculateAccessibility({
                            viewMode,
                            date,
                            activeDate: date,
                            time,
                            isAllDay,
                        }).tabIndex,
                    ).to.equal(0);
                }
            }
        });

        it('reports impossible dates, clock values, reversed intervals and missing active weeks', () => {
            const base: PositionConfig = { viewMode: 'week', date, activeDate: date, time };
            for (const config of [
                { ...base, date: { year: 2026, month: 2, day: 30 } },
                { ...base, time: { start: { hour: 25, minute: 0 }, end: { hour: 26, minute: 0 } } },
                { ...base, time: { start: time.end, end: time.start } },
                { ...base, activeDate: undefined },
                { ...base, firstDayOfWeek: 9 },
            ]) {
                expect(() => sm.calculatePosition(config as PositionConfig)).to.throw(RangeError);
            }
        });

        it('rejects dates outside the full or condensed week instead of using column zero', () => {
            const outside = { year: 2026, month: 3, day: 10 };
            expect(sm.getWeekDayIndex(outside, date)).to.equal(-1);
            expect(sm.getIndexInDates(outside, [date])).to.equal(-1);
            for (const viewMode of ['day', 'week'] as const) {
                expect(() =>
                    sm.calculatePosition({ viewMode, date: outside, activeDate: date, time }),
                ).to.throw(RangeError, 'outside');
            }
            expect(() =>
                sm.calculatePosition({
                    viewMode: 'week',
                    date: { ...date, day: 3 },
                    activeDate: date,
                    time,
                    weekDates: [date],
                }),
            ).to.throw(RangeError, 'outside');
        });

        it('preserves the column of a valid entry alongside civil-boundary padding', () => {
            for (const [activeDate, firstDayOfWeek, side] of [
                [{ year: 1, month: 1, day: 1 }, 2, 'start'],
                [{ year: 9999, month: 12, day: 31 }, 1, 'end'],
            ] as const) {
                const full = getWeekDates(activeDate, firstDayOfWeek);
                const weekDates = side === 'start' ? full.slice(4) : full.slice(3, 6);
                const index = weekDates.findIndex((date) => date.day === activeDate.day);
                const padding = weekDates.find((date) => date.year !== activeDate.year)!;
                expect(padding.year).to.equal(side === 'start' ? 0 : 10000);
                const config: PositionConfig = {
                    viewMode: 'week',
                    date: activeDate,
                    activeDate,
                    weekDates,
                    firstDayOfWeek,
                    time,
                };
                expect(sm.calculatePosition(config).dayIndex).to.equal(index);
                expect(() => sm.calculatePosition({ ...config, date: padding })).to.throw(
                    RangeError,
                    'Invalid entry date',
                );
                expect(() => sm.calculatePosition({ ...config, activeDate: padding })).to.throw(
                    RangeError,
                    'Invalid active date',
                );
                const malformed = { ...padding, day: 32 };
                const offWeek = { ...padding, day: side === 'start' ? 1 : 9 };
                for (const date of [malformed, offWeek, { ...padding, day: String(padding.day) }]) {
                    const dates = [...weekDates, date as CalendarDate];
                    expect(() => sm.calculatePosition({ ...config, weekDates: dates })).to.throw(
                        RangeError,
                        'Invalid visible week dates',
                    );
                }
            }
        });

        it('uses the calculator duration authority including non-default scale/minimum', () => {
            const calculator = new LayoutCalculator({ minuteHeight: 2, eventMinHeight: 60 });
            const short = { start: { hour: 9, minute: 0 }, end: { hour: 9, minute: 5 } };
            const box = calculator.calculateLayout([
                { id: 'x', heading: '', color: '', startTime: short.start, endTime: short.end },
            ]).boxes[0];
            const position = sm.calculatePosition({ viewMode: 'day', date, time: short });
            const css = sm.generatePositionCSS(position, box, short);
            expect(box.durationMinutes).to.equal(30);
            expect(css).to.include('height: calc(30 * var(--minute-height))');
        });

        it('keeps one-based grid line endpoints correct for a full hour and point events', () => {
            const position = { slotName: 'legacy' };
            const layout = { width: 100, x: 0, zIndex: 1, opacity: 1 };
            expect(sm.generatePositionCSS(position, layout, time)).to.include(
                '--start-slot: 541/601',
            );
            expect(
                sm.generatePositionCSS(position, layout, { start: time.start, end: time.start }),
            ).to.include('--start-slot: 541/542');
        });
    });

    it('accepts 24:00 only as the exclusive end of a timed slot', () => {
        const date = { year: 2026, month: 3, day: 2 };
        const midnight = { hour: 24, minute: 0 };
        const time = { start: { hour: 23, minute: 59 }, end: midnight };
        const config: PositionConfig = { viewMode: 'day', date, time };
        expect(sm.calculatePosition(config).slotName).to.equal('timed');
        for (const invalid of [
            { start: midnight, end: midnight },
            { ...time, end: { hour: 24, minute: 1 } },
        ]) {
            expect(() => sm.calculatePosition({ ...config, time: invalid })).to.throw(
                RangeError,
                'Invalid time interval',
            );
        }
    });
});
