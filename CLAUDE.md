# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

`EduzuLtd/Pupil-Characteristics` — a **no-build static web app** (`app/`) that
reproduces the "Pupil characteristics by Region" Excel workbook. All data is
pulled **live from the DfE Explore Education Statistics (EES) public API** at
request time — no stored data, no backend, no database.

Two views, chosen by a toggle (`#viewToggle`):

- **Characteristics** — pick an academic year and a geography (National / Region /
  Local authority); see school-phase rows against four published metrics
  (SEN EHC %, SEN support %, FSM eligible %, first-language-not-English %).
- **Pupil numbers** — total pupil headcount by phase over the **seven most recent
  academic years** (derived live from metadata, so it auto-advances), a
  first-to-last **% change** column, and an SVG line chart with each phase
  **indexed to 100** at the earliest year. A "Show phases" checkbox row
  (+ Select all / Clear all) filters both the table and the chart. Region / LA
  carry over from the other view; the Academic year selector is hidden here.

The parent directory (`../`) contains a `CLAUDE.md` for an unrelated project
(the ICFP dashboard). It is not part of this repo; ignore it here.

## Commands

No build step, no linter, no package manager (Node/npm are **not** available in
this environment — do not reach for them).

- **Run locally:** `powershell -NoProfile -ExecutionPolicy Bypass -File serve.ps1`
  → serves `app/` at http://localhost:8891 (`-Port N` to change; `pwsh` also
  works if PowerShell 7 is installed). `serve.ps1` sends `Cache-Control:
  no-store` and 403s any path outside `app/`.
- **Tests:** open http://localhost:8891/tests.html in a browser. It is an
  in-page assertion harness (`app/tests.js` + `app/tests.main.js`) — green when
  the last line reads `… 0 failed` and the tab title becomes
  `TESTS: N passed, 0 failed`. There is no CLI runner and no per-test filter;
  every assertion prints its own `PASS`/`FAIL` line, and to isolate one you
  edit `app/tests.main.js`. The positive count is not load-bearing — `0 failed`
  and no `FAIL` line is the gate. `tests.html` loads `config.js`, `calc.js`,
  `trendchart.js`, `regions.js`, `ees.js`, the fixtures, then the harness — **not
  `app.js`**, so `app.js` is verified live/in the smoke test, not unit-tested.
- **Live smoke test:** open http://localhost:8891/smoke.html — hits the real EES
  API end-to-end, prints `SMOKE PASS` / `SMOKE FAIL`. It cross-checks every name
  in `regions.js` against all three characteristics datasets' live location
  metadata, guards the workbook reconciliation values (see below), and runs one
  pupil-numbers query (7 phases × latest 7 years = 49 rows). Run it after any
  change to `ees.js`, `calc.js`, `app.js`, `regions.js`, or `config.js`.
- **Verify UI/logic in the console:**
  `PC_APP.STATE.region = 'East of England'; PC_APP.STATE.la = 'Hertfordshire';
  await PC_APP.refresh();` then read `PC_APP.STATE.lastTable`. For the trend view:
  `PC_APP.setView('pupilNumbers')` then, after a moment, read
  `PC_APP.STATE.lastTrend`
  (`{ periods, rows:[{ phase, cells, indexed, changePct, changeFrom, changeTo }] }`).
- **Deploy:** push to `main` → Netlify auto-deploys `app/` (`netlify.toml`:
  `publish = "app"`, `command = "true"`). Commit/push only when asked.

## Architecture

`app/index.html` loads six plain scripts **in this order**, each exposing a
`window.PC_*` global the next relies on:

1. **`config.js` → `PC_CONFIG`** — `{ apiBase, datasets: { sen, fsm, language,
   pupilNumbers } }`. The `datasets` values are EES dataset UUIDs. DfE reissues
   them on republish; the refresh procedure is in `README.md`.
2. **`calc.js` → `PC_CALC`** — pure functions, no DOM/network, the only
   thoroughly unit-tested code:
   - *Characteristics view:* `deriveGeoLevel`, `canonicalPhase` (+ `PHASE_ALIASES`),
     `computeLangPercent`, `pivotRows`, `assembleTable`; constants
     `CANONICAL_PHASES`, `METRICS` (`METRICS` drives the columns).
   - *Pupil numbers view:* `latestPeriods` (n most recent time periods, ascending),
     `pivotPupilCounts`, `assembleTrend` (adds per-row `indexed[]` and
     `changePct`), `niceScale` (chart y-axis); constant `PUPIL_NUMBER_PHASES`
     (the 7 phases shown, **no "Total" row**).
3. **`trendchart.js` → `PC_CHART`** — `renderLineChart(hostEl, spec)` builds one
   inline `<svg>` string (no listeners, no library); `PALETTE` is 7 hex colours
   index-aligned to `PUPIL_NUMBER_PHASES` so a phase keeps its colour whichever
   others are filtered out. Depends on `PC_CALC.niceScale`.
4. **`ees.js` → `PC_EES`** — **the only file that calls `fetch`.** Loads each
   dataset's `/meta` once (cached in `sessionStorage`), builds queries, decodes
   responses. EES identifies every filter option, location, and indicator by an
   opaque 5-char id; `decodeRows` inverts those back to human labels using that
   dataset's `/meta`. Nothing downstream ever sees an opaque id.
5. **`regions.js` → `PC_REGIONS`** — `{ REGIONS (9), REGION_TO_LAS }`. A static
   region→LA-name map, because EES location metadata has no parent-region field.
   Every name must match the EES location label exactly (e.g.
   `"Kingston upon Hull, City of"`); `smoke.html` fails if one drifts.
6. **`app.js` → `PC_APP`** — `STATE` (incl. `view`, `lastTable`, `lastTrend`,
   `selectedPhases`, `seq`), `init()`, selector + toggle + phase-checkbox wiring,
   `refresh()` (a dispatcher on `STATE.view`), `renderTable()` / `renderTrend()`,
   the status banner.

### Render flows

- **Characteristics:** three parallel `POST /data-sets/{id}/query` calls (SEN,
  FSM, first-language) → `PC_EES.decodeRows` → `PC_CALC.pivotRows` per dataset →
  `PC_CALC.assembleTable` → `renderTable`.
- **Pupil numbers:** lazy `loadMeta(pupilNumbers)` on first switch, then **one**
  query — `phase_type_grouping` varied to the 7 non-`Total` ids, `timePeriods.in`
  the 7 latest periods, everything else pinned to `Total`, indicator
  `total_pupil_count` — → `decodeRows` → `pivotPupilCounts` → `assembleTrend` →
  `renderTrend` (table + `PC_CHART.renderLineChart`). Ticking phase checkboxes
  re-renders from `STATE.lastTrend` with **no** refetch.

Selector changes are debounced (~250 ms); the toggle refreshes immediately. A
stale in-flight response is discarded via `STATE.seq` (the toggle bumps it too).
On failure the amber `#banner` shows and the last good render is restored (each
table carries a `<caption>` naming the selection that produced it).

## EES API specifics that are easy to get wrong

- Base URL `https://api.education.gov.uk/statistics/v1`. CORS is open for GET and
  POST from the browser — no proxy needed.
- **Geography filtering:** a `{ locations: { eq: { level, id } } }` clause alone
  does **not** filter — a National query comes back with all ~706 geographies, a
  Regional query with the region plus its LAs. Every query must **also** carry
  `{ geographicLevels: { eq: level } }`. `PC_EES.buildQueryBody` emits both.
- **Time clause:** `buildQueryBody` emits `{ timePeriods: { eq: … } }` by default;
  pass `opts.timePeriodsIn` (array of `{period, code}`) for the trend query and it
  emits `{ timePeriods: { in: [ … ] } }` instead.
- **Pin every non-varied dimension to `Total`.** `app.js` derives the set of
  filter columns to pin from `/meta` (`totalPins`) rather than hard-coding it, so
  a new DfE dimension throws (→ banner) instead of silently producing a
  cross-product that `pivotRows` / `pivotPupilCounts` would collapse to an
  arbitrary sub-slice.
- **Three EES datasets, three publications' worth of quirks.** SEN is a different
  publication from FSM and first-language and labels alternative provision
  `"State-funded alternative provision"`; the FSM, first-language and
  pupil-numbers datasets call it `"State-funded AP school"`. `canonicalPhase` /
  `PHASE_ALIASES` bridge them. The pupil-numbers dataset ("School characteristics
  by year, sex and attendance pattern") is a fourth dataset in the same
  "Schools, pupils and their characteristics" publication; only its
  `total_pupil_count` indicator is used.
- **EAL % is computed**, not fetched: the first-language dataset has no
  percentage indicator, so `computeLangPercent` does
  `other / (English + other + Unknown) × 100`. The denominator **includes
  "Unknown"** — reconciled against the workbook, do not "simplify" it.
- **Suppressed values** (`c`, `x`, `z`, `low`, `""`) decode to `{ n: null }`.
  `computeLangPercent` returns `null` if any *present* component count is `null`;
  an *absent* component key still counts as 0. `assembleTrend` keeps the
  publisher's symbol for a suppressed cell; it indexes each phase line to that
  phase's **first year that has a value** (not the fixed first column), so an
  LA missing the earliest year — e.g. Gateshead has no 2019/20 row — still
  plots. `changePct` is that phase's first-available → last-available year
  (`changeFrom` / `changeTo` name that span; `renderTrend` prints it in the
  Change cell only when it is narrower than the view's 7-year window), or
  `null` if the phase has fewer than two years of data.
- **Reconciliation anchors** (guarded by `smoke.html`):
  - Hertfordshire LA, 2025/26, `State-funded secondary` → senEhc `3.51088699954`,
    senSupport `13.50994349453`, fsmEligible `17.2617965564703`, eal `≈15.7345`.
  - National, latest 7 years, `State-funded primary` → latest `total_pupil_count`
    in the 4.3M–4.7M band, `indexed[0] === 100`.
  A change here means something regressed.
- `runQuery` throws if `paging.totalResults > pageSize` (silent truncation) or if
  the response carries `warnings`.

## Test fixtures

- `app/fixtures.js` (`PC_FIX`) — hand-written **decoded** rows for `calc.js`
  tests; fully synthetic.
- `app/fixtures_raw.js` (`PC_FIXRAW`) — a trimmed **real** capture of one SEN
  `/meta` + one query response, for `decodeRows` tests. Regenerate it with the
  snippet in `docs/superpowers/plans/2026-08-27-pupil-characteristics-web-app.md`
  (Task 5) if the API shape changes.

## Adding a metric / column

- **Characteristics table:** `PC_CALC.METRICS` (in `calc.js`) defines the columns.
  A new metric needs its entry in `METRICS`, a query body in `app.js` (`senBody` /
  `fsmBody` / `languageBody`, or a new one) with the right dataset + filter
  constraints, and a branch in `pivotRows` mapping decoded rows to the metric key.
- **Pupil numbers view:** `PUPIL_NUMBER_PHASES` (in `calc.js`) is the row set;
  `pupilNumbersBody` (in `app.js`) is the single query; `pivotPupilCounts` +
  `assembleTrend` shape the data; `renderTrend` builds the table and the chart
  `spec`. `assembleTrend` rows carry `cells[]`, `indexed[]` and `changePct`.

## Known deviation

Query-result memoisation (by `datasetId|geoLevel|geoId|year`) is deliberately
**not** implemented — only `/meta` is cached. `docs/superpowers/specs/` and
`docs/superpowers/plans/` hold the full design specs and implementation plans;
they are kept out of the deployed site by `publish = "app"`.
