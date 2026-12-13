# Kalendus

[![npm version](https://img.shields.io/npm/v/%40jpahd%2Fkalendus)](https://www.npmjs.com/package/@jpahd/kalendus)
[![CI status](https://github.com/pders01/kalendus/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/pders01/kalendus/actions/workflows/ci.yml)

Kalendus is a **calendar web component** built with Lit and TypeScript. Add `<lms-calendar>` to a web page or framework app for Day, Week, Month, and Year views.

The calendar adapts to its container, from a single day's agenda on a phone to a seven-day schedule on a desktop. It handles keyboard navigation, overlapping appointments, and right-to-left layouts. Your app supplies the entries and controls editing and storage.

[Documentation](https://pders01.github.io/kalendus/) · [Quick start](#quick-usage) · [Watch the demo (21s)](https://pders01.github.io/kalendus/assets/demo.gif) · [Release notes](https://pders01.github.io/kalendus/docs/release-notes/)

[![Play the 21-second Kalendus showcase: Week, Year, Month, and Day views in light and dark themes](https://pders01.github.io/kalendus/assets/demo-preview.png)](https://pders01.github.io/kalendus/assets/demo.gif)

## Installation

```sh
bun add @jpahd/kalendus 'lit@^3.0.0'
```

Lit 3 is the only peer dependency. TypeScript declarations are included.

[Plain HTML](https://pders01.github.io/kalendus/docs/integration-guide/#vanilla-js--html) · [React](https://pders01.github.io/kalendus/docs/integration-guide/#react) · [Lit](https://pders01.github.io/kalendus/docs/integration-guide/#lit--web-components)

## Quick Usage

Import the package once in your browser entry point to register the element. This example opens November 2026 in Month view with a 45-minute appointment on the 17th.

```ts
import '@jpahd/kalendus';
import type { CalendarEntry } from '@jpahd/kalendus';

const date = { day: 17, month: 11, year: 2026 };
const entries: CalendarEntry[] = [
    {
        id: 'studio-check-in',
        kind: 'timed',
        heading: 'Studio check-in',
        date: { start: date, end: date },
        time: { start: { hour: 9, minute: 0 }, end: { hour: 9, minute: 45 } },
    },
];

const calendar = document.createElement('lms-calendar');
calendar.heading = 'My Calendar';
calendar.activeDate = date;
calendar.entries = entries;
document.body.append(calendar);
```

Assign dates and entries as JavaScript properties, not HTML attributes. To update the schedule, assign a new array to `calendar.entries`.

Select **Studio check-in** to inspect the appointment or download it as an iCalendar (`.ics`) file. On a narrow screen, select November 17 first to see the day's agenda.

## Working with Kalendus

- **Load only the dates in view.** Subscribe to [`calendar-state-change`](https://pders01.github.io/kalendus/docs/events/#calendar-state-change) before appending the element. Each range includes its start date and excludes its end date.
- **Set event boundaries.** A `timed` meeting that ends at 10:00 leaves 10:00 free. An `all-day` holiday that ends on Friday includes Friday. See [dates, times, and time zones](https://pders01.github.io/kalendus/docs/library-usage/#data-contracts).
- **Read a busy schedule.** Day and Week place overlapping appointments side by side. When columns get too narrow, [grouped appointments](https://pders01.github.io/kalendus/docs/layout-and-positioning/#entry-overlap-handling) open as a list. Shaded bands distinguish occupied times from gaps between meetings.
- **Connect an editor.** The optional `@jpahd/kalendus/entry-interactions` module supports [empty slots](https://pders01.github.io/kalendus/docs/events/#empty-slot-activation), [time ranges](https://pders01.github.io/kalendus/docs/events/#single-day-time-range-selection), and [move and resize requests](https://pders01.github.io/kalendus/docs/events/#entry-change-requests-opt-in). Enable only the interactions you need.
- **Use your own controls.** Replace the [built-in toolbar](https://pders01.github.io/kalendus/docs/library-usage/#external-toolbar) or call [`revealEntry(id)`](https://pders01.github.io/kalendus/docs/library-usage/#reveal-an-entry-by-id) to focus a search result without opening it.

### Year View Controls

Once the element is registered, you can configure a view in HTML. This calendar shows a heatmap and opens Day view when someone selects a date:

```html
<lms-calendar view-mode="year" year-drill-target="day" year-density-mode="heatmap"></lms-calendar>
```

### Styling and Theming

The default appearance follows the page's color scheme. Import a [built-in theme](https://pders01.github.io/kalendus/docs/theming/#built-in-themes) or override individual [CSS custom properties](https://pders01.github.io/kalendus/docs/css-tokens/).

```js
import '@jpahd/kalendus/themes/midnight.css';
```

### Supported Locales

Each calendar inherits the page language unless you set its `locale`. Right-to-left layouts follow the locale automatically. The week starts on Monday regardless of language; set `firstDayOfWeek` to change it (`0` for Sunday through `6` for Saturday).

<details>
<summary>Locale codes and recommended week starts</summary>

<!-- GENERATED:LOCALE_TABLE:START -->

| Code      | Language           | Recommended Week Start |
| --------- | ------------------ | ---------------------- |
| `en`      | English            | Sunday                 |
| `ar`      | Arabic             | Saturday               |
| `bn`      | Bangla             | Sunday                 |
| `cs`      | Czech              | Monday                 |
| `da`      | Danish             | Monday                 |
| `de`      | German             | Monday                 |
| `de-DE`   | German (Germany)   | Monday                 |
| `el`      | Greek              | Monday                 |
| `es`      | Spanish            | Monday                 |
| `fi`      | Finnish            | Monday                 |
| `fr`      | French             | Monday                 |
| `he`      | Hebrew             | Sunday                 |
| `hi`      | Hindi              | Sunday                 |
| `id`      | Indonesian         | Sunday                 |
| `it`      | Italian            | Monday                 |
| `ja`      | Japanese           | Sunday                 |
| `ko`      | Korean             | Sunday                 |
| `nb`      | Norwegian Bokmål   | Monday                 |
| `nl`      | Dutch              | Monday                 |
| `pl`      | Polish             | Monday                 |
| `pt`      | Portuguese         | Sunday                 |
| `ru`      | Russian            | Monday                 |
| `sv`      | Swedish            | Monday                 |
| `th`      | Thai               | Sunday                 |
| `tr`      | Turkish            | Monday                 |
| `uk`      | Ukrainian          | Monday                 |
| `vi`      | Vietnamese         | Monday                 |
| `zh-Hans` | Simplified Chinese | Sunday                 |

<!-- GENERATED:LOCALE_TABLE:END -->

`de-DE` shares the German catalog with `de`. See [localization](https://pders01.github.io/kalendus/docs/library-usage/#localization) for regional formatting, aliases, and fallback behavior.

</details>

## Storybook

From a [repository checkout](https://github.com/pders01/kalendus), install the workspace dependencies and open Storybook:

```sh
bun install --frozen-lockfile
bun run storybook
```

Start with **Integrations → Appointment creation** to try selecting a time range, or **Visual review → Viewport matrix** to compare layouts at different sizes.

## Development

| Command                   | Purpose                                       |
| ------------------------- | --------------------------------------------- |
| `bun run build`           | Build the library and TypeScript declarations |
| `bun run test`            | Run unit tests                                |
| `bun run test:components` | Run browser component tests                   |
| `bun run docs:serve`      | Preview the documentation locally             |

See the [developer guide](https://pders01.github.io/kalendus/docs/developer-guide/) for browser setup, testing, and contributions.

The optional [API server](https://pders01.github.io/kalendus/docs/api-server/) and [Expo bridge](https://github.com/pders01/kalendus/tree/main/expo-bridge) are separate projects in this repository. Neither is required to use the calendar.

## License

[MIT](https://github.com/pders01/kalendus/blob/main/LICENSE)
