import type Calendar from '../lms-calendar.js';

export const dragThreshold = 5;

interface TimelineDrag {
    handle: HTMLElement;
    pane: HTMLElement;
    scroller: HTMLElement;
    /** Restrict selection to one day. Moves and resizes can cross columns. */
    column?: HTMLElement;
    current(): boolean;
    /** Outside the permitted area, clear the proposal but keep tracking the pointer. */
    update(pointer?: PointerEvent): void;
    clear(): void;
    commit(): void;
}

function clientEdges(element: HTMLElement) {
    const { top, left } = element.getBoundingClientRect();
    const x = left + element.clientLeft;
    const y = top + element.clientTop;
    return { left: x, right: x + element.clientWidth, top: y, bottom: y + element.clientHeight };
}

/** Constrain hit testing and edge scrolling to the visible portion of the timeline. */
function updateDrag(drag: TimelineDrag, pointer: PointerEvent, elapsed: number) {
    const { clientX: x, clientY: y } = pointer;
    const outer = clientEdges(drag.pane);
    const inner = clientEdges(drag.scroller);
    const top = Math.max(outer.top, inner.top);
    const bottom = Math.min(outer.bottom, inner.bottom);
    const column = drag.column?.getBoundingClientRect();
    if (
        x < Math.max(outer.left, inner.left) ||
        x >= Math.min(outer.right, inner.right) ||
        y < top ||
        y >= bottom ||
        (column && (x < column.left || x >= column.right))
    ) {
        drag.update();
        return;
    }
    const edge = Math.min(40, (bottom - top) / 3);
    if (elapsed && edge > 0) {
        const step = Math.max(0, 1 - (bottom - y) / edge) - Math.max(0, 1 - (y - top) / edge);
        if (step) drag.scroller.scrollTop += step * elapsed * 0.5;
    }
    drag.update(pointer);
}

/** Shared lifetime for mouse/pen gestures. No pointer capture or click suppression until a drag starts. */
export function trackTimelineDrags(
    calendar: Calendar,
    signal: AbortSignal,
    begin: (event: PointerEvent) => TimelineDrag | undefined,
) {
    const document = calendar.ownerDocument;
    const win = document.defaultView!;
    let cancel: (() => void) | undefined;
    let suppressClick = false;
    signal.addEventListener('abort', () => cancel?.(), { once: true });
    calendar.addEventListener(
        'calendar-state-change',
        (event) => {
            if (event.composedPath()[0] === calendar) cancel?.();
        },
        { signal },
    );
    calendar.addEventListener(
        'click',
        (event) => {
            if (!suppressClick || !event.detail) return;
            suppressClick = false;
            event.preventDefault();
            event.stopImmediatePropagation();
        },
        { capture: true, signal },
    );
    calendar.addEventListener(
        'pointerdown',
        (down) => {
            if (cancel) return;
            suppressClick = false;
            if (!down.isPrimary || down.button !== 0 || down.pointerType === 'touch') return;
            const drag = begin(down);
            if (!drag) return;
            const { handle } = drag;
            const { pointerId } = down;
            const entries = calendar.entries;
            const lifetime = new AbortController();
            const capture = { capture: true, signal: lifetime.signal } as const;
            let last = down;
            let started = false;
            let previousFrame = 0;
            const current = () =>
                handle.isConnected && calendar.entries === entries && drag.current();
            const cleanup = () => {
                cancel = undefined;
                lifetime.abort();
                win.cancelAnimationFrame(frame);
                drag.clear();
                if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId);
            };
            cancel = cleanup;
            const tick = (now: number) => {
                if (!current()) return cleanup();
                if (started)
                    updateDrag(drag, last, previousFrame ? Math.min(32, now - previousFrame) : 0);
                previousFrame = now;
                frame = win.requestAnimationFrame(tick);
            };
            let frame = win.requestAnimationFrame(tick);
            drag.scroller.addEventListener(
                'selectstart',
                (event) => event.preventDefault(),
                capture,
            );
            document.addEventListener(
                'pointermove',
                (event) => {
                    if (event.pointerId !== pointerId) return;
                    last = event;
                    // A horizontal movement only counts when changing days is possible.
                    const dx = drag.column ? 0 : event.clientX - down.clientX;
                    if (!started && Math.hypot(dx, event.clientY - down.clientY) >= dragThreshold) {
                        started = suppressClick = true;
                        try {
                            handle.setPointerCapture(pointerId);
                        } catch {
                            // Document listeners still track the gesture if capture was lost.
                        }
                    }
                    if (started && event.cancelable) event.preventDefault();
                },
                capture,
            );
            document.addEventListener(
                'pointerup',
                (event) => {
                    if (event.pointerId !== pointerId) return;
                    const finish = started && current();
                    if (finish) updateDrag(drag, event, 0);
                    cleanup();
                    if (finish) drag.commit();
                },
                capture,
            );
            const cancelPointer = (event: PointerEvent) => {
                if (event.pointerId === pointerId) cleanup();
            };
            document.addEventListener('pointercancel', cancelPointer, capture);
            handle.addEventListener('lostpointercapture', cancelPointer, capture);
            document.addEventListener(
                'keydown',
                (event) => {
                    if (event.key !== 'Escape') return;
                    if (started) {
                        event.preventDefault();
                        event.stopPropagation();
                    }
                    cleanup();
                },
                capture,
            );
            win.addEventListener('blur', cleanup, { signal: lifetime.signal });
        },
        { capture: true, signal },
    );
    return () => !!cancel;
}
