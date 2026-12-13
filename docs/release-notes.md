---
title: 'Release Notes'
description: Find published versions, changes and upgrade instructions for Kalendus.
---

# Release Notes

## 0.15.1

Published on npm as [`@jpahd/kalendus@0.15.1`](https://www.npmjs.com/package/@jpahd/kalendus/v/0.15.1). The [v0.15.1 source tag](https://github.com/pders01/kalendus/tree/v0.15.1) identifies the tested release commit. The optional server and Expo bridge remain source integrations.

### Upgrading from 0.15.0

No application changes are required. Lit `^3.0.0` remains the only runtime peer. If you use the optional interaction controllers, update them together with the calendar so both agree on which slots are free.

- **Day and Week:** [Grouped appointments](./layout-and-positioning.md#entry-overlap-handling) shade the times they occupy. Select a shaded band or the count to open the list above all-day cards. Uncovered gaps remain available for [slot activation](./events.md#empty-slot-activation) and range starts.
- **Search results:** [`revealEntry()`](./library-usage.md#reveal-an-entry-by-id) briefly outlines the focused appointment, even after a tap or mouse click. The outline disappears without moving focus or opening the inspector.
- **Month:** A shorter agenda header leaves more room for the first appointment in compact calendars without shrinking date buttons.
- **Year:** A [single column](./layout-and-positioning.md#year-view-grid-columns) opens at the active month. Narrow touch layouts prioritize all seven dates. Press **F2** on a date to reach the week number and **Escape** to return.

## 0.15.0

Published on npm as [`@jpahd/kalendus@0.15.0`](https://www.npmjs.com/package/@jpahd/kalendus/v/0.15.0). The [v0.15.0 source tag](https://github.com/pders01/kalendus/tree/v0.15.0) identifies the tested release commit. The optional server and Expo bridge remain source integrations.

### Upgrading from 0.14.0

No application changes are required. Lit `^3.0.0` remains the only runtime peer. The built-in toolbar stays on, and the calendar does not select empty times or create appointments by default.

- **Bundled applications:** Import only the controllers you need from `@jpahd/kalendus/entry-interactions`. Selecting a start time, selecting a range and moving or resizing existing entries are independent options.
- **Static pages and WebViews:** Replace `kalendus.iife.js` to use the new calendar methods. The standalone build includes Lit but not the optional interaction controllers.
- **Expo bridge:** Regenerate the inline shell from the matching source revision when upgrading. The shell keeps the browser's new `anchorRect` out of native activation messages. Protocol v2 still delivers `{ entry, eventId? }`.

### Connecting an application

- Use an [external toolbar](./library-usage.md#external-toolbar) with `navigate()` and the localized `rangeTitle`. Keep using `calendar-state-change` and its exclusive-end range to load data.
- [Position the timeline](./library-usage.md#timeline-positioning) on first display, jump to a time on demand or show the current local time without moving the user's scroll position.
- [Reveal an entry by ID](./library-usage.md#reveal-an-entry-by-id) to focus a loaded appointment without opening the inspector. For your own inspector, [entry activation](./events.md#entry-activate) now supplies an optional viewport rectangle.
- Start a draft from an [empty slot](./events.md#empty-slot-activation) by click or tap, or [select a range](./events.md#single-day-time-range-selection) by dragging within one day. Provide labeled form controls for exact times and keyboard access. Touch scrolling stays native. Your app checks availability and permissions and saves the appointment.

### Day and Week improvements

- [Dense schedules](./layout-and-positioning.md#entry-overlap-handling) can show a short first appointment separately from a later group without reducing either target.
- In shallow Week views, opening and closing an [all-day list](./layout-and-positioning.md#all-day-events) keeps keyboard focus visible. Escape now closes the list. Timed lists keep the focused row in view when resizing changes which part of the panel scrolls.
- [Timed styling](./css-tokens.md#timed-integration-tokens) supports per-entry tint, compact resize grips and a custom current-time color. The grip's hit area is unchanged.

## 0.14.0

Published on npm as [`@jpahd/kalendus@0.14.0`](https://www.npmjs.com/package/@jpahd/kalendus/v/0.14.0). The [v0.14.0 source tag](https://github.com/pders01/kalendus/tree/v0.14.0) identifies the tested release commit. The optional server and Expo bridge remain source integrations.

### Upgrading from 0.13.0

Lit `^3.0.0` is now the only runtime peer. The public API, event payloads and plain date and time objects are unchanged. Kalendus does not require native Temporal or a polyfill.

- **Bundled applications:** Upgrade the calendar before removing Luxon. If you added `luxon` or `@types/luxon` solely for Kalendus, you can then remove them. Keep them if other code still needs them.
- **Static pages and WebViews:** Replace the standalone `kalendus.iife.js` with the new build. It still includes Lit and is about 23% smaller after gzip compression than the 0.13.0 build.

### Dates and time zones

- Gregorian calendar arithmetic, ISO week numbers, localized labels and ICS serialization now use native JavaScript APIs.
- Event validation and ICS export use the same Intl time-zone rules. Valid times near transitions no longer depend on the current season. Historical offsets retain seconds, so even a gap shorter than a minute can invalidate an endpoint.
- Skipped and repeated local times are rejected rather than silently shifted. An end of `24:00` still means midnight on the next civil date. Floating times remain independent of the host time zone.

## 0.13.0

Published on npm as [`@jpahd/kalendus@0.13.0`](https://www.npmjs.com/package/@jpahd/kalendus/v/0.13.0). The [v0.13.0 source tag](https://github.com/pders01/kalendus/tree/v0.13.0) identifies the tested release commit. The optional server and Expo bridge remain source integrations.

No application changes are required when upgrading from 0.12.0. The public API and peer ranges are unchanged: Lit `^3.0.0` and Luxon `^3.4.4`. Kalendus does not require native Temporal or a polyfill.

### Compact layouts

- **Toolbar:** on narrow screens, the title and view switcher have separate rows. Date navigation reserves space for the localized Today label without shrinking touch targets.
- **Year:** smaller side insets let a full week fit in more touch layouts. When it still needs horizontal scrolling, edge shadows indicate where more dates are available. Date targets remain at least 44 CSS pixels on touch screens.
- **Month and Agenda:** compact counts have a contrasting background. Agenda rows can show the time and title side by side in narrower containers, leaving more room for events.

### Bundle and time-zone handling

- The production builds omit unused positioning helpers, reuse color parsing and compact indentation inside Lit opening tags without changing text spacing. See [Investigate bundle size](./developer-guide.md#investigate-bundle-size) to measure a build.
- Entry validation and single-event ICS export now share the same time-zone checks. Both reject skipped or repeated local times and resolve an end of `24:00` as midnight on the next civil date. Floating times still export without a UTC suffix.

## 0.12.0

Published on npm as [`@jpahd/kalendus@0.12.0`](https://www.npmjs.com/package/@jpahd/kalendus/v/0.12.0). The [v0.12.0 source tag](https://github.com/pders01/kalendus/tree/v0.12.0) identifies the tested release commit. The optional server and Expo bridge remain source integrations; they were not published as separate packages.

### New public API

- **App-owned timed edits.** `@jpahd/kalendus/entry-interactions` is a new opt-in module. Enable it for desktop move and resize gestures on explicit timed Day and Week cards. App-owned buttons or forms can call `requestChange()` with the current accepted source record without dragging. An `entry-change-request` is a proposal, not a write: the app decides whether to adopt it and owns authorization, persistence, and reconciliation for saved changes. Read-only calendars do not load the gesture code.
- **Scrollable time-grid detail.** Day and Week fit all 24 hours when the grid can do so without merging timed cards that could be shown separately. Remaining timed groups open in context alongside the live timeline. Set `scroll-time-grid` or `calendar.scrollTimeGrid = true` to keep the scrollable detail scale. Narrow Week adapts its visible day count; set `--week-min-day-width: 0` to retain a fixed configured count.

### Upgrade from 0.11.0

- A definite height now bounds the **whole calendar** in all four views. Sized Month scrolls its grid or selected-date list inside the view; remove the height to let Month grow in page flow. Day, Week, and Year have bounded fallbacks without a height. Within a sized embed, the toolbar stays separate from view scrolling except when the embed is too short for both.
- Counts depend on the view: the default wide Month `+N` still drills into Day; Day/Week timed collision counts keep the timeline mounted; Week all-day totals can replace it with a scoped list without navigating. When a timed list closes, focus returns to its trigger if visible, or to the timeline otherwise. Changes to a timed group's members or schedule, or its date leaving the visible range, close its list. Day/Week list disclosures do not change the committed range.
- **Committed state:** `activeDate` and `viewMode` expose requested navigation, while `visibleRange` returns the last committed range after first render. Fetch from `calendar-state-change` for a consistent snapshot. Civil ranges are half-open and clipped to years 1–9999; the exclusive end may be `10000-01-01`, so do not validate both ends as four-digit years or compare that sentinel lexically.
- **ICS:** for entries without IDs, a generated UID stays stable for the same source object in the same runtime. Supply a stable ID across refetches. A positive-duration end outside ICS years 1–9999 uses `DURATION` in place of `DTEND`; a UTC start outside those years reports `export-error`. Import behavior in external calendar clients is a separate check.
- **Entry validation:** non-array payloads now report a collection issue at index `-1` (except Lit's `null` reset). Entries without a string `heading` are rejected. Use `heading: ''` for the localized untitled presentation without changing the canonical entry returned by callbacks.
- **TypeScript declarations:** emitted template types now refer to `lit`, not to a direct consumer-resolved `lit-html` import. The packed check covers strict Bundler and NodeNext consumers with locked peers; `--minimum-peers` repeats both declaration and runtime checks with the declared direct peer floors.
- **Optional server:** the source workspace/local tarball still accepts its own floating-time API format. Map edit proposals to your persistence contract and validate them there. Custom REST fetch no longer silently falls back to native SSE; configure a stream transport or explicitly opt in to cookie-safe native SSE. Read `streamState` separately from REST results.
- **Expo bridge v2:** update the copied wrapper/protocol and regenerate the inline shell together from the intended source revision; do not reuse existing ignored build artifacts. Protocol v2 adds `calendarId` and `navigationRevision`; a mixed v1/v2 pair cannot complete the handshake even if neither field is used. `onEntriesInvalid` reports bounded, record-free diagnostics for calendar rejection after transport validation. Bridge readiness does not confirm individual entry acceptance or settled layout. Follow the [source bridge guide](https://github.com/pders01/kalendus/blob/main/expo-bridge/README.md) and verify native behavior separately.

See [Events Reference](./events.md#entry-change-requests-opt-in) and [Height and Scrolling](./layout-and-positioning.md#height-and-scrolling).

## 0.11.0

Use the [0.11.0 documentation](https://github.com/pders01/kalendus/tree/v0.11.0) when following a recipe for this version. It keeps dates and events readable on small screens and gives consumers explicit contracts for fetching entries, opening details, and exporting events.

### What changed

- **One toolbar across views.** Day, Week, Month, and Year share navigation and view switching. Day and Week retain readable time labels and a reachable timeline in shallow embeds. Classic scrollbar gutters line up the date header, all-day band, and timeline where `scrollbar-gutter` is supported.
- **Month stays in context.** Compact selection keeps Month open with a selected-day list. The optional Agenda accordion groups all-day and timed events and lets readers expand descriptions and download `.ics` files inline. Wide Month and sparse Week use one all-day bar per visible span rather than repeating the title on every day. Month mounts only previews that fit; `+N` still reflects the actual hidden events.
- **Readable details and overviews.** The inspector is non-modal, scrolls long details, and returns focus to its invoker when appropriate. Condensed Week limits its visible dates to the available width. Year fits its mini-months to the embed; dot, heatmap, and count modes describe event density, not availability.
- **Theme and locale consistency.** Neutral colors follow the host color scheme, while built-in themes remain opt-in. Time and detail text inherit the calendar font unless explicitly overridden. UI catalogs retain their prior translations and cover the new controls and messages. Calendar dates stay Gregorian and the week-start policy remains explicit.
- **Canonical export.** The `.ics` download uses the source event rather than a clipped preview. The export writes exclusive all-day DATE ends, preserves floating or zoned time semantics, and folds lines by UTF-8 length.

### Upgrade from 0.10.2

| If you use…                                | What to check                                                                                                                                                                                                                                                                                                                                  |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Luxon as a peer**                        | Use Luxon `^3.4.4`; Lit remains `^3.0.0`. Bundled pages that load the IIFE do not install these peers separately.                                                                                                                                                                                                                              |
| **Month date clicks**                      | The default `month-day-behavior="auto"` uses contextual selection in a compact Month. With `month-presentation="auto"`, set `month-day-behavior="day"` to drill into Day. Explicit `presence` and `previews` still select inline. `month-agenda-presentation="accordion"` is opt-in and does not add a fifth public view mode.                 |
| **Timed or multi-day records**             | Prefer explicit `kind: 'timed'` or `kind: 'all-day'`, and stable IDs. Omitted `kind` still uses legacy inference. See the [0.11.0 data contracts](https://github.com/pders01/kalendus/blob/v0.11.0/docs/library-usage.md#data-contracts) for midnight, time-zone, and endpoint rules.                                                          |
| **Range-based loading and custom actions** | Load from `calendar-state-change` using its half-open `detail.range`. Listen for and synchronously cancel `entry-activate` or `export-entry` to replace default details or downloads. See the [0.11.0 Events Reference](https://github.com/pders01/kalendus/blob/v0.11.0/docs/events.md).                                                      |
| **Custom fonts and colors**                | Neutral styling still inherits from the embed, and the built-in themes are opt-in. If you want a separate time face, keep or set the explicit tokens in the [0.11.0 Typography guide](https://github.com/pders01/kalendus/blob/v0.11.0/docs/theming.md#typography).                                                                            |
| **The optional server and SSE adapter**    | Source/local tarball only. No calendar route is implicitly public. Default streams send invalidations, not event records. Update clients to use `onInvalidate` and refetch on `onReconcile`; `onSync` receives only record-bearing events. See the [0.11.0 source guide](https://github.com/pders01/kalendus/blob/v0.11.0/docs/api-server.md). |
| **Expo / React Native**                    | Rebuild the self-contained inline shell using the [0.11.0 native bridge guide](https://github.com/pders01/kalendus/blob/v0.11.0/expo-bridge/README.md). The development shell is not a Metro asset; make native SDK, packaging, and device verification separate checks.                                                                       |

For the current release, start with [Library Usage](./library-usage.md) and the Storybook [review scenarios](./developer-guide.md#review-calendar-layouts). Browser automation and viewport emulation don't replace physical-device, shipping Safari, or assistive-technology review.
