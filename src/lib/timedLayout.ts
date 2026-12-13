import type { ExpandedCalendarEntry } from './calendarModel.js';
import { getMinimumDisplayMinutes, layoutColumns, type GridConfig } from './LayoutCalculator.js';

type TimedSegment = Pick<ExpandedCalendarEntry, 'segmentId' | 'time'>;

/** Lay out one day's timed segments, returning boxes in input order. */
export function layoutTimedEntries(
    entries: readonly TimedSegment[],
    geometry: Pick<GridConfig, 'minuteHeight' | 'eventMinHeight'>,
    useMarkers: boolean,
) {
    const latestLabelStart = Math.max(0, 1440 - Math.ceil(getMinimumDisplayMinutes(geometry)));
    const events = entries.map((entry) => {
        const { start, end } = entry.time!;
        const startMinute = start.hour * 60 + start.minute;
        // Only the label collision envelope moves. The segment and its canonical
        // endpoints still drive duration marks, accessibility and disclosure.
        const labelStart = useMarkers ? Math.min(startMinute, latestLabelStart) : startMinute;
        return {
            id: entry.segmentId,
            startTime: { hour: Math.floor(labelStart / 60), minute: labelStart % 60 },
            endTime: end,
        };
    });
    const { boxes } = layoutColumns(events, geometry);
    return { boxes, entries, minuteHeight: geometry.minuteHeight };
}

type TimedLayout = ReturnType<typeof layoutTimedEntries>;

interface Disclosure {
    indices: number[];
    leading?: number;
    inset: number;
}

/** A minimum-height preview can bridge a real gap into a later cluster.
 * Keep that preview at its true start and use slack inside the disclosure
 * for its trailing edge. Never move a meeting or shorten either target. */
function separateLeadingEntry({ boxes, entries, minuteHeight }: TimedLayout, group: Disclosure) {
    const { indices } = group;
    if (indices.length < 3) return;
    const first = indices.reduce((a, b) => (boxes[a].y <= boxes[b].y ? a : b));
    const head = boxes[first];
    const endY = (index: number) => {
        const { end } = entries[index].time!;
        return (end.hour * 60 + end.minute) * minuteHeight;
    };
    let next = Infinity;
    let last = 0;
    for (const index of indices) {
        if (index === first) continue;
        next = Math.min(next, boxes[index].y);
        last = Math.max(last, endY(index));
    }
    // Allow a pixel for independent CSS rounding of the two targets.
    const inset = head.y + head.height - next + 1;
    // Keep the button close to its labelled start, and inside the real range.
    if (
        endY(first) >= next ||
        inset > head.height / 2 ||
        last - next - inset < Math.max(44, head.height)
    )
        return;
    group.leading = first;
    group.inset = inset;
    indices.splice(indices.indexOf(first), 1);
}

/** Groups that need disclosure, with segment indices in render order. */
export function getDenseTimedGroups(
    layout: TimedLayout,
    columnWidth: number,
    minimumLaneWidth: number,
) {
    const groups = new Map<number, Disclosure>();
    layout.boxes.forEach((box, index) => {
        const lanes = box.columnCount ?? 1;
        if (lanes > 1 && columnWidth / lanes < minimumLaneWidth) {
            let group = groups.get(box.group);
            if (!group) {
                group = { indices: [], inset: 0 };
                groups.set(box.group, group);
            }
            group.indices.push(index);
        }
    });
    if (columnWidth < 2 * minimumLaneWidth) {
        for (const group of groups.values()) separateLeadingEntry(layout, group);
    }
    return groups;
}

/** Compare the amount of detail hidden behind group buttons at the same width. */
export function gainsTimedDetail(
    entries: readonly TimedSegment[],
    fit: number,
    detail: number,
    eventMinHeight: number,
    columnWidth: number,
    minimumLaneWidth: number,
): boolean {
    const cost = (minuteHeight: number) => {
        const layout = layoutTimedEntries(entries, { minuteHeight, eventMinHeight }, false);
        let hiddenPairs = 0;
        for (const { indices } of getDenseTimedGroups(
            layout,
            columnWidth,
            minimumLaneWidth,
        ).values())
            hiddenPairs += indices.length * (indices.length - 1);
        return hiddenPairs;
    };
    const fitted = cost(fit);
    return fitted > 0 && cost(detail) < fitted;
}
