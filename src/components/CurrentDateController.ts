import type { ReactiveController, ReactiveControllerHost } from 'lit';

export function localMinute(date: Date) {
    return date.getHours() * 60 + date.getMinutes();
}

/** Refresh at local midnight, or each minute for an opted-in Day/Week clock. */
export class CurrentDateController implements ReactiveController {
    date = new Date();
    private timer?: ReturnType<typeof setTimeout>;
    private tracking = false;
    constructor(
        private host: ReactiveControllerHost & { isConnected: boolean; showNowIndicator?: boolean },
    ) {
        host.addController(this);
    }
    hostConnected() {
        document.addEventListener('visibilitychange', this.refresh);
        this.refresh();
    }
    hostUpdate() {
        if (this.host.isConnected && this.tracking !== !!this.host.showNowIndicator) this.refresh();
    }
    hostDisconnected() {
        document.removeEventListener('visibilitychange', this.refresh);
        clearTimeout(this.timer);
    }
    private refresh = () => {
        clearTimeout(this.timer);
        const now = new Date();
        this.tracking = !!this.host.showNowIndicator;
        if (this.tracking || this.date.toDateString() !== now.toDateString()) {
            this.date = now;
            this.host.requestUpdate();
        }
        const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
        const delay = this.tracking
            ? 60000 - (now.getTime() % 60000)
            : midnight.getTime() - now.getTime();
        this.timer = setTimeout(this.refresh, delay + 50);
    };
}
