# Pupil Numbers Trend View — Design

**Date:** 2026-08-29
**Status:** Draft for review
**Adds to:** the existing single-view Pupil Characteristics app (`app/`)

## 1. Goal

Add a second view to the app: **total pupil numbers by school phase over the
five most recent academic years**, as a table plus a line chart of the trend.
The current phase × pupil-characteristics table becomes one of two views,
selected by a toggle. Geography selection (Region / Local authority) is shared
with the existing view.

## 2. Non-goals

- Year-group / age / sex breakdowns (a different EES dimension — shelved).
- User-configurable year range, phase selection, or chart options.
- Chart interactivity (hover tooltips, clickable legend) — static SVG only.
- Any charting library, build step, or new runtime dependency.
- Persisting the selected view across reloads.

## 3. Decisions (from brainstorming)

| Question | Decision |
|---|---|
| Where it lives | A **view toggle**: "Characteristics" (current table) ↔ "Pupil numbers" (new). One view rendered at a time. |
| Year range | **The five most recent academic years**, derived at request time from the dataset's live `/meta` `timePeriods`. Auto-advances when DfE publishes a new year. The Academic year dropdown is **hidden** in this view. |
| Phases shown | The **seven individual phases**, no combined "Total" row: Independent school, Non-maintained special school, State-funded alternative provision, State-funded nursery, State-funded primary, State-funded secondary, State-funded special school. |
| Table | Rows = phase, columns = the 5 years, cells = pupil headcount. |
| Chart | Line chart beneath the table. **Each phase indexed to 100 at the earliest of the 5 years** — shows proportional change, not headcount. Seven lines, a legend, axis labels. Static (hand-built inline SVG). |
| Geography | Region / LA selectors apply, exactly as in the current view. |

## 4. Data source

**Dataset:** "School characteristics by year, sex and attendance pattern" —
`019e7403-0e46-7122-9bc2-3252d775517c` (EES "Schools, pupils and their
characteristics" publication).

- Indicator: **`total_pupil_count`** ("Count of pupils of all ages").
- Filter varied: `phase_type_grouping` — the 7 phase option ids **excluding
  `Total`**. (This dataset's label for alternative provision is
  `"State-funded AP school"`; `canonicalPhase` maps it to
  `"State-funded alternative provision"`, as elsewhere.)
- Time varied: the 5 most recent `timePeriods` from `/meta`.
- Every other filter column pinned to its `Total` option (via the existing
  meta-derived `totalPins` helper in `app.js`).
- Geography: `geographicLevels` + `locations` clause pair, same as every other
  query (a `locations` clause alone does not filter — see the main design doc).
- Coverage verified 2026-08-27: NAT/REG/LA/PCON, academic years 2015/16–2025/26.

**One query returns the whole view** — 7 phases × 5 years = 35 rows, each a
single `total_pupil_count`. Verified live (National, 2021/22–2025/26): e.g.
state-funded primary 4,655,513 → 4,470,363; state-funded special 142,028 →
173,286; state-funded secondary 3,567,378 → 3,659,508.

## 5. Architecture

New/changed units, each with one responsibility:

| File | Change |
|---|---|
| `app/config.js` | add `PC_CONFIG.datasets.pupilNumbers = '019e7403-0e46-7122-9bc2-3252d775517c'` |
| `app/calc.js` | add pure fns `latestPeriods`, `pivotPupilCounts`, `assembleTrend`, `niceScale`, and the `PUPIL_NUMBER_PHASES` constant |
| `app/trendchart.js` (new) | `window.PC_CHART.renderLineChart(hostEl, spec)` — builds the inline SVG line chart |
| `app/ees.js` | no code change — the generic query/decode machinery already covers this dataset. Its `/meta` is lazy-loaded (`loadMeta(datasets.pupilNumbers)`) on first switch to the view and cached like the others. |
| `app/app.js` | `STATE.view`, the toggle + year-selector hide/show wiring, `pupilNumbersBody()`, `renderTrendTable()`, a `refresh()` branch on `STATE.view`, caption for the new view |
| `app/index.html` | the view toggle control; a `<div id="chart">` under `#results`; load `trendchart.js`; a note line for the new view |
| `app/styles.css` | toggle button styling (active state), chart/legend styling incl. dark-mode line colours |
| `app/tests.main.js` | assertions for the new pure fns + a DOM assertion for `renderLineChart` |
| `app/smoke.js` | one live pupil-numbers query check |
| `README.md` | document the second view; add the dataset id to "Refreshing dataset IDs" |

### 5.1 Pure functions (`calc.js`, unit-tested)

- **`PUPIL_NUMBER_PHASES: string[]`** — the seven canonical phase labels in
  display order (Independent school, Non-maintained special school, State-funded
  alternative provision, State-funded nursery, State-funded primary, State-funded
  secondary, State-funded special school).
- **`latestPeriods(timePeriodOptions, n = 5)`** → the `n` most recent
  `{ period, code }` objects, **ascending** by `period` (oldest first, for
  left-to-right display). Input is `PC_EES.timePeriodOptions(meta)`.
- **`pivotPupilCounts(decodedRows)`** → `Map<canonicalPhase, Record<period,
  {n:number|null, raw:string}>>`. Reads `row.filters.phase_type_grouping` →
  `canonicalPhase`, `row.period`, `row.values.total_pupil_count`. Rows whose
  canonical phase is not in `PUPIL_NUMBER_PHASES` are ignored.
- **`assembleTrend(pivot, periods)`** → `{ periods: string[], rows: [{ phase,
  cells: [{n,raw}], indexed: (number|null)[] }] }`. One entry per
  `PUPIL_NUMBER_PHASES` in order; `cells` aligned to `periods`; a missing cell is
  `{n:null, raw:'n/a'}`. `indexed[i] = round(cell[i].n / cell[0].n * 100, 1)`,
  or `null` when `cell[0].n` is `null`/`0` or `cell[i].n` is `null`. A phase whose
  every cell is null is still shown (as an all-`n/a` row) — the seven phases are
  fixed, not data-driven, unlike the characteristics table.
- **`niceScale(min, max, targetTicks = 4)`** → `{ min, max, step, ticks:
  number[] }` — a rounded axis range covering `[min, max]`. Used for the chart's
  indexed y-axis. Pure arithmetic, fully testable.

### 5.2 Chart module (`trendchart.js`)

`window.PC_CHART.renderLineChart(hostEl, spec)` where

```
spec = {
  series:  [{ label: string, color: string, points: [{ x: number, y: number|null }] }],
  xLabels: string[],          // 5 academic-year labels, e.g. "2021/22"
  yLabel:  string,            // "Index (earliest year = 100)"
  width:   number = 640,      // viewBox units; CSS scales it responsive
  height:  number = 320
}
```

- Builds one `<svg viewBox="0 0 W H">` string and sets `hostEl.innerHTML`.
- Plot area inset for axis labels. X positions evenly spaced across the 5
  `xLabels`; Y from `niceScale` over all finite `series` y-values.
- Each series → one `<polyline>` (skipping `null` points, breaking the line),
  plus a small circle at each point and a value label at the last point.
- Gridlines + tick labels for the y-axis; the 5 year labels on the x-axis.
- A legend (row of swatch + label pairs) rendered as SVG `<text>`/`<rect>` inside
  the same `<svg>` below the plot, or as an HTML `<ul>` under it — implementer's
  choice, kept simple.
- **Seven-colour palette**, defined once (in `trendchart.js` or as CSS custom
  properties), chosen for adequate contrast in both light and dark themes. Axis /
  gridline / text colours come from CSS custom properties so dark mode works.
- No event listeners. Re-render replaces `innerHTML` wholesale.

### 5.3 View state and flow (`app.js`)

- `STATE.view: 'characteristics' | 'pupilNumbers'` (default `'characteristics'`).
- Toggle control fires: set `STATE.view`, show/hide `#year` (hidden for
  `pupilNumbers`), show/hide `#chart`, `refresh()`.
- `refresh()` branches on `STATE.view`:
  - `characteristics` — the existing three-query path, unchanged.
  - `pupilNumbers`:
    1. `meta = await EES.loadMeta(CFG.datasets.pupilNumbers)` (cached).
    2. `periods = CALC.latestPeriods(EES.timePeriodOptions(meta))`.
    3. Build **one** query body: `eqFilterIds` = every filter column's `Total`
       **except** `phase_type_grouping`; `inFilterIdGroups` = `[[the 7 non-Total
       phase option ids]]`; `location` = `currentLocation(meta)`; a
       `timePeriods.in` clause carrying all 5 `{period, code}` objects (verified
       2026-08-27: one such call returns the full 7×5 = 35 rows). Indicator:
       `total_pupil_count`. `PC_EES.buildQueryBody` gains a `timePeriodsIn`
       option, or `app.js` appends the `{ timePeriods: { in: [...] } }` clause to
       the body it returns — implementer's choice, but the `timePeriods` clause
       is `in`, not `eq`, for this view.
    4. `rows = EES.decodeRows(meta, resp)` → `CALC.pivotPupilCounts(rows)` →
       `CALC.assembleTrend(pivot, periods.map(p => p.period))`.
    5. `renderTrendTable(trend)` into `#results`; build `spec` (one series per
       row using `indexed`, colour from the palette by index) →
       `PC_CHART.renderLineChart(chartEl, spec)`.
- `STATE.seq` stale-response guard and the `#banner` error path apply unchanged
  (on failure: banner, keep the last good table/chart).
- Caption for this view: `<earliest>–<latest> · <region label> · <la label>`,
  e.g. `2021/22–2025/26 · All (England) · All`. Escaped, same `esc()` helper.

## 6. UI details

- **Toggle:** two buttons (or a radio group styled as a segmented control) above
  the selectors, labelled "Characteristics" and "Pupil numbers"; the active one
  is visually marked and `aria-pressed` / `aria-current` set.
- The `#year` `<label>` is hidden (`hidden` attribute) while `pupilNumbers` is
  active; Region and LA stay.
- `#results` holds the trend table; `#chart` (new, directly below) holds the SVG,
  shown only in this view.
- **Note paragraph** gains a line, shown for this view: *"Chart lines are indexed
  to 100 at the earliest year shown — they compare proportional change between
  phases, not headcount. The table above has the actual pupil numbers."*
- Table number formatting: thousands separators (e.g. `4,470,363`); `n/a` for
  missing/suppressed.

## 7. Error handling & edge cases

- Query failure / non-2xx / `warnings` / truncation → existing `#banner` + keep
  last good render (both table and chart).
- Suppressed `total_pupil_count` (`c`/`x`/`z`/`low`/`""`) → cell `n/a`; that
  point is a gap in the line; `indexed` is `null` for that year and, if the base
  year is suppressed, for the whole phase.
- Fewer than 5 years available for a dataset (not expected — all have 11) →
  `latestPeriods` returns what exists; table and chart use that many columns.
- A phase absent from the response for a geography → all-`n/a` row, flat gap in
  the chart (line not drawn).

## 8. Testing

- **`tests.html`** — `latestPeriods` (picks newest 5, ascending), `pivotPupilCounts`
  (phase canonicalisation, period keying, ignores non-listed phases),
  `assembleTrend` (column alignment, `indexed` base = 100, relative values, null
  when base/point suppressed, all-`n/a` row still present), `niceScale` (sane
  min/max/step for representative ranges incl. a flat series), and a DOM check
  that `PC_CHART.renderLineChart` produces an `<svg>` with the expected
  `<polyline>` count and legend entries.
- **`smoke.html`** — one live pupil-numbers query: National, latest 5 years, 7
  phases → 35 rows; state-funded primary present with a 2025/26 value in a sane
  band (4.3M–4.7M); its `indexed[0] === 100`.
- **Manual** — toggle between views; switch Region/LA and confirm both table and
  chart update; confirm the Academic year dropdown hides in the trend view;
  check the chart in light and dark mode.

## 9. Constraints carried from the main design

No build step, no framework, no library. `ees.js` is the only file that calls
`fetch`. Every query sends both `geographicLevels` and `locations` clauses. Non-
varied filter dimensions are pinned to `Total` from `/meta`, not hard-coded.
Suppressed values render as symbols/`n/a`, never as numbers.
