---
title: 'Architecture'
description: Understand how the Lit components, view state and data model work together.
---

# Architecture

This describes the current source. For the implementation shipped in 0.15.1, see the [tagged source](https://github.com/pders01/kalendus/tree/v0.15.1).

## Component Structure

The root owns navigation, data, and disclosure state. It renders a shared header, one active view, and the inspector. Month renders its own weekday labels and can show a selected-date list; the opt-in accordion replaces its grid with Agenda. Day and Week share time-grid measurement and receive slotted entries. Year renders counts and drill-down controls, not entry cards.

Selected source files:

```
src/
├── lms-calendar.ts              # Main calendar component & global types
├── entry-interactions.ts        # Opt-in move and resize requests
├── contracts.ts                 # Committed state, half-open range, entry requests
├── locales/                     # Canonical JSON source/catalogs; see its README
├── components/
│   ├── Header.ts                # Navigation and view controls
│   ├── CurrentDateController.ts # Refresh today's date across midnight
│   ├── dateNavigation.ts        # Keyboard date navigation
│   ├── Month.ts                 # Weekday labels, date grid and preview capacity
│   ├── Week.ts                  # Weekly time-based view
│   ├── Day.ts                   # Daily detailed view
│   ├── Year.ts                  # Year overview with drill targets and density modes
│   ├── Entry.ts                 # Individual event component
│   ├── Context.ts               # Registered separately; not used for Month labels
│   ├── TimeGridSizingController.ts # Shared Day/Week measurement and styles
│   ├── Menu.ts                  # Non-modal inspector
│   ├── entryExport.ts           # Cancelable export and error reporting
│   └── serializeEntryIcs.ts     # On-demand single-event ICS generation
├── lib/
│   ├── calendarModel.ts         # Civil-date validation, identity, bounded expansion
│   ├── messages.ts              # Per-instance catalog resolution/loading and phrase helpers
│   ├── localization.ts          # Locale-parameterized date/time formatting
│   ├── ViewStateController.ts   # Per-instance view mode & date state
│   ├── timedEntryChange.ts      # Validate move and resize proposals
│   ├── timedLayout.ts           # Timed boxes and dense-group disclosure
│   ├── LayoutCalculator.ts      # Overlap detection & box layout
│   ├── SlotManager.ts           # Position CSS and accessibility labels
│   ├── entrySlots.ts            # Shared slot names and unpadded date keys
│   ├── monthPreviews.ts         # Sparse preview lanes
│   ├── monthSpans.ts            # Compact multi-day tracks
│   ├── agendaEntries.ts         # Ordered, bounded event lists
│   ├── allDayLayout.ts          # All-day event row allocation
│   ├── weekStartHelper.ts       # Week start offset & locale mapping
│   ├── weekDisplayContext.ts    # Condensed week display logic
│   ├── colorParser.ts           # Color parsing & contrast utils
│   └── getColorTextWithContrast.ts
└── generated/
    ├── locale-codes.ts          # Source & target locale definitions
    └── locales/                 # Generated translation templates (hash ID → string)
        ├── ar.ts, bn.ts, cs.ts, da.ts, de-DE.ts, de.ts, el.ts
        ├── es.ts, fi.ts, fr.ts, he.ts, hi.ts, id.ts, it.ts
        ├── ja.ts, ko.ts, nb.ts, nl.ts, pl.ts, pt.ts, ru.ts
        └── sv.ts, th.ts, tr.ts, uk.ts, vi.ts, zh-Hans.ts
```

## Key Technologies

- **Lit 3.x**: The calendar's only runtime peer provides reactive properties, templates and decorators.
- **TypeScript**: Type-safe development with strict mode
- **Native dates and Intl**: Gregorian display, civil-date arithmetic, ISO weeks and ICS formatting use native APIs. UTC carries floating date and time fields without applying the host time zone.
- **Zoned events**: Ingestion and ICS export share a synchronous resolver in `calendarModel.ts`. It caches `Intl.DateTimeFormat` instances, not offsets. It samples offsets a day either side of the requested wall time, then checks each distinct candidate against the zone's rules. Exactly one instant must match: gaps and repeated times are rejected.
- **iCalendar export**: the single-event RFC 5545 serializer loads on demand; browser tests parse its files with `ts-ics`.
- **@lit/localize** (build-time only): Template extraction and generation via `lit-localize` CLI

## Design Patterns

- **Per-instance state:** `ViewStateController` (a Lit `ReactiveController`) holds each calendar's view mode and active date. The root owns its entry/layout caches, disclosure state, and requested locale and direction. Locale catalog loading and locale-keyed formatter caches are shared; they do not set a global active locale.
- **Requested state vs. commit:** Owners set `activeDate` and `viewMode`. `visibleRange` reads the last root-committed half-open civil-date range; `calendar-state-change` reports the initial and changed snapshots after the root renders. This is not a descendant layout-ready signal: child updates and geometry observers can still settle afterward, and a Week width change can commit a new range.
- **Cancelable requests:** `entry-activate` and `export-entry` carry canonical original records. Cancel synchronously to replace the built-in action. Legacy action notifications remain, but are not a fetch-range API. See [Events](./events.md).
- **Composition and layout:** The root supplies data and slots entries into the view grids. CSS container queries drive header reflow; `ResizeObserver` drives geometry-dependent layout. [CSS custom properties](./css-tokens.md) are the supported theming surface, not a contract for child DOM or measured geometry.

On an `entries` change the root normalizes and sorts a separate array, retaining caller objects for canonical requests. Only per-day expansion is clipped to the visible range and segment budget. Locale catalogs are generated from canonical JSON, never edited directly. The inspector is non-modal, using a top-layer popover with a portal/dialog fallback and no focus trap.

The source tree above describes implementation modules, not import paths. Use [Library Usage](./library-usage.md) for the public package root (`@jpahd/kalendus`), built-in theme exports, and the opt-in `@jpahd/kalendus/entry-interactions` subpath. Helpers such as `LayoutCalculator`, `SlotManager`, and `calendarModel` are internal.

For deeper internals, see the [Developer Guide](developer-guide.md), [Rendering Pipeline](rendering-pipeline.md), and [canonical locale workflow](https://github.com/pders01/kalendus/blob/main/src/locales/README.md).
