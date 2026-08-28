# Pupil Numbers Trend View — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a second view to the app — total pupil numbers by school phase over the five most recent academic years, as a table plus a hand-built SVG line chart — selected by a Characteristics ↔ Pupil numbers toggle, sharing the existing Region / LA selectors.

**Architecture:** Reuse the existing `PC_EES` query/decode machinery and `PC_CALC` pure-function pattern. Four new pure functions in `calc.js` shape the data; a new `trendchart.js` (`window.PC_CHART`) builds the inline SVG; `app.js` gains a `STATE.view` branch in `refresh()` plus toggle wiring. One EES dataset, one query per render.

**Tech Stack:** Plain browser ES2019, no build, no framework, no chart library. PowerShell static server for local dev. Browser-based test harness (`tests.html`) and live smoke page (`smoke.html`) — Node/npm are not available.

**Spec:** `docs/superpowers/specs/2026-08-29-pupil-numbers-trend-view-design.md`

## Global Constraints

- No build step, no framework, no bundler, no npm dependencies, no chart library.
- `app/ees.js` is the ONLY file that calls `fetch`. `calc.js` and `trendchart.js` are pure of network; `calc.js` is pure of the DOM.
- New EES dataset: **`019e7403-0e46-7122-9bc2-3252d775517c`** ("School characteristics by year, sex and attendance pattern"), added to `PC_CONFIG.datasets` as `pupilNumbers`. Indicator column: `total_pupil_count`.
- Every query sends BOTH a `{ geographicLevels: { eq: level } }` and a `{ locations: { eq: { level, id } } }` clause (a `locations` clause alone does not filter). The trend query's time clause is `{ timePeriods: { in: [...] } }`, not `eq`.
- Non-varied filter dimensions are pinned to their `Total` option, **derived from `/meta`** via the existing `totalPins(meta, skipCols)` helper in `app.js` — never hard-coded.
- The trend view varies `phase_type_grouping` (the 7 option ids **excluding** `Total`) and time (the 5 most recent `timePeriods`). Everything else pinned to `Total`.
- Phases shown, in this order (`PUPIL_NUMBER_PHASES`): `Independent school`, `Non-maintained special school`, `State-funded alternative provision`, `State-funded nursery`, `State-funded primary`, `State-funded secondary`, `State-funded special school`. No "Total" row.
- The dataset labels alternative provision `"State-funded AP school"`; `PC_CALC.canonicalPhase` maps it to `"State-funded alternative provision"`.
- "The 5 most recent years" is derived at request time from the dataset's live `/meta` `timePeriods` — it must not be hard-coded, so it auto-advances when DfE publishes a new year.
- The Academic year dropdown is hidden while the Pupil numbers view is active; Region and LA stay and apply to both views.
- Chart: each phase line **indexed to 100 at the earliest of the 5 years** (proportional change, not headcount). 7 lines, a legend, axis labels. Static SVG — no event listeners.
- Suppressed values (`c`/`x`/`z`/`low`/`""`) decode to `{ n: null }` and render as `n/a` / a line gap — never as a number.
- Browser test pass condition: `tests.html` summary line reads `… 0 failed` and no line begins `FAIL`. The positive count is not load-bearing. `smoke.html` must end `SMOKE PASS` with no `SMOKE FAIL`.
- Run the dev server with `powershell -NoProfile -ExecutionPolicy Bypass -File serve.ps1` (from the repo root; serves `app/` on http://localhost:8891). `pwsh` is not installed in this environment. If port 8891 is taken, pass `-Port N` and use that port.
- Commit after each task. Do not push (the operator pushes).

---

## File structure

| File | Change | Task |
|---|---|---|
| `app/calc.js` | add `PUPIL_NUMBER_PHASES`, `latestPeriods`, `pivotPupilCounts`, `assembleTrend`, `niceScale`; export them | 1 |
| `app/tests.main.js` | add assertions for the above | 1 |
| `app/ees.js` | `buildQueryBody` gains an optional `timePeriodsIn` → emits a `timePeriods.in` clause instead of `eq` | 2 |
| `app/tests.main.js` | add `buildQueryBody` `timePeriodsIn` assertions | 2 |
| `app/trendchart.js` | **new** — `window.PC_CHART.renderLineChart(hostEl, spec)` + `PALETTE` | 3 |
| `app/tests.html` | load `trendchart.js` (after `calc.js`) | 3 |
| `app/tests.main.js` | add a DOM assertion for `renderLineChart` | 3 |
| `app/config.js` | add `datasets.pupilNumbers` | 4 |
| `app/app.js` | `STATE.view` + trend state; `pupilNumbersBody`, `phaseIdsExceptTotal`, `trendCaption`, `shortYear`, `refreshPupilNumbers`, `renderTrend`, `fmtCount`, `setView`, `applyViewUI`; `refresh()` branches; `wire()` + `init()` updates; exports | 4 |
| `app/index.html` | view toggle, `#yearLabel` id, `#chart` div, `#trendNote`, load `trendchart.js` | 4 |
| `app/styles.css` | toggle + chart styling incl. dark mode | 4 |
| `app/smoke.js` | add a live pupil-numbers query check | 5 |
| `README.md` | document the second view; add the dataset to "Refreshing dataset IDs" | 5 |

**Running the tests:** start the dev server, then open `http://localhost:8891/tests.html` in the browser (use the in-app browser tools: `preview_start` / `navigate` then `get_page_text`). Green when the page text ends `… 0 failed` and no line starts `FAIL`; the tab title becomes `TESTS: N passed, 0 failed`. `http://localhost:8891/smoke.html` runs the live checks and must print `SMOKE PASS`.

---

## Task 1: `calc.js` — trend-view pure functions

**Files:**
- Modify: `app/calc.js`
- Modify: `app/tests.main.js`

**Interfaces:**
- Consumes: `PC_CALC.canonicalPhase`, and the module-private `ensure`, `assertNoConflict`, `numOf` helpers already in `calc.js`.
- Produces on `window.PC_CALC`:
  - `PUPIL_NUMBER_PHASES: string[]` — the 7 canonical phase labels from Global Constraints, in that order.
  - `latestPeriods(timePeriodOptions, n = 5)` — `timePeriodOptions` is the array from `PC_EES.timePeriodOptions(meta)` (`[{period, code, label}]`). Returns the `n` most recent entries **ascending** by `period` (oldest first).
  - `pivotPupilCounts(decodedRows)` — `decodedRows` from `PC_EES.decodeRows` on the pupil-numbers query; each row is `{ period, geographicLevel, filters: { phase_type_grouping }, values: { total_pupil_count: {n, raw} } }`. Returns `Map<canonicalPhase, Record<period, {n:number|null, raw:string}>>`. Rows whose canonical phase is not in `PUPIL_NUMBER_PHASES` are skipped. Throws `pivotRows`-style on a conflicting duplicate `(phase, period)` write (reuse `assertNoConflict` with datasetKey `'pupilNumbers'`).
  - `assembleTrend(pivot, periods)` — `pivot` from `pivotPupilCounts`; `periods` is a `string[]` (period strings, ascending). Returns `{ periods: string[], rows: [{ phase: string, cells: [{n:number|null, raw:string}], indexed: (number|null)[] }] }`. One `rows` entry per `PUPIL_NUMBER_PHASES` in order; `cells`/`indexed` aligned to `periods`; a missing cell is `{n:null, raw:'n/a'}`. `indexed[i]` = `round(cells[i].n / cells[0].n * 100, 1dp)`, or `null` when `cells[0].n` is not a finite number, is `0`, or `cells[i].n` is not a finite number.
  - `niceScale(min, max, targetTicks = 4)` — returns `{ min, max, step, ticks: number[] }`, a rounded axis range covering `[min, max]` with `ticks` ascending from `min` to `max`. Handles `min === max` (degenerate) by widening to a non-zero range.

- [ ] **Step 1: Add the failing tests**

Append these assertions inside the `runTests(function () { … })` body in `app/tests.main.js`, after the existing `regions.js` block:

```javascript
  // === trend view: latestPeriods / PUPIL_NUMBER_PHASES / pivotPupilCounts / assembleTrend / niceScale ===
  var tp = [
    { period: '2019/2020', code: 'AY', label: '2019/20' },
    { period: '2023/2024', code: 'AY', label: '2023/24' },
    { period: '2021/2022', code: 'AY', label: '2021/22' },
    { period: '2025/2026', code: 'AY', label: '2025/26' },
    { period: '2020/2021', code: 'AY', label: '2020/21' },
    { period: '2022/2023', code: 'AY', label: '2022/23' },
    { period: '2024/2025', code: 'AY', label: '2024/25' }
  ];
  var lp = C.latestPeriods(tp, 5);
  assertEqual('latestPeriods count', lp.length, 5);
  assertEqual('latestPeriods oldest first', lp[0].period, '2021/2022');
  assertEqual('latestPeriods newest last', lp[4].period, '2025/2026');
  assertEqual('latestPeriods default n', C.latestPeriods(tp).length, 5);

  assertEqual('PUPIL_NUMBER_PHASES length', C.PUPIL_NUMBER_PHASES.length, 7);
  assert('PUPIL_NUMBER_PHASES excludes Total', C.PUPIL_NUMBER_PHASES.indexOf('Total') === -1);
  assertEqual('PUPIL_NUMBER_PHASES first', C.PUPIL_NUMBER_PHASES[0], 'Independent school');

  var pnRows = [
    { period: '2021/2022', filters: { phase_type_grouping: 'State-funded primary' }, values: { total_pupil_count: { n: 100, raw: '100' } } },
    { period: '2022/2023', filters: { phase_type_grouping: 'State-funded primary' }, values: { total_pupil_count: { n: 110, raw: '110' } } },
    { period: '2021/2022', filters: { phase_type_grouping: 'State-funded AP school' }, values: { total_pupil_count: { n: 50, raw: '50' } } },
    { period: '2021/2022', filters: { phase_type_grouping: 'Total' }, values: { total_pupil_count: { n: 999, raw: '999' } } }
  ];
  var pnPivot = C.pivotPupilCounts(pnRows);
  assertEqual('pivotPupilCounts primary 21/22', pnPivot.get('State-funded primary')['2021/2022'].n, 100);
  assert('pivotPupilCounts aliases AP', pnPivot.has('State-funded alternative provision'));
  assert('pivotPupilCounts drops Total', !pnPivot.has('Total'));

  var pnDupThrew = false;
  try {
    C.pivotPupilCounts([
      { period: '2021/2022', filters: { phase_type_grouping: 'State-funded primary' }, values: { total_pupil_count: { n: 1, raw: '1' } } },
      { period: '2021/2022', filters: { phase_type_grouping: 'State-funded primary' }, values: { total_pupil_count: { n: 2, raw: '2' } } }
    ]);
  } catch (e) { pnDupThrew = /duplicate pupilNumbers row/.test(e.message); }
  assert('pivotPupilCounts throws on conflicting duplicate', pnDupThrew);

  var trend = C.assembleTrend(pnPivot, ['2021/2022', '2022/2023']);
  assertEqual('assembleTrend periods', trend.periods.join(','), '2021/2022,2022/2023');
  assertEqual('assembleTrend row count', trend.rows.length, 7);
  var primRow = trend.rows.filter(function (r) { return r.phase === 'State-funded primary'; })[0];
  assertEqual('assembleTrend primary cell 0', primRow.cells[0].n, 100);
  assertEqual('assembleTrend primary indexed base = 100', primRow.indexed[0], 100);
  assertEqual('assembleTrend primary indexed grew to 110', primRow.indexed[1], 110);
  var secRow = trend.rows.filter(function (r) { return r.phase === 'State-funded secondary'; })[0];
  assertEqual('assembleTrend missing phase cell is n/a', secRow.cells[0].raw, 'n/a');
  assertEqual('assembleTrend missing phase indexed is null', secRow.indexed[0], null);

  var supPivot = new Map();
  supPivot.set('State-funded primary', { '2021/2022': { n: null, raw: 'c' }, '2022/2023': { n: 120, raw: '120' } });
  var supTrend = C.assembleTrend(supPivot, ['2021/2022', '2022/2023']);
  var supPrim = supTrend.rows.filter(function (r) { return r.phase === 'State-funded primary'; })[0];
  assertEqual('assembleTrend suppressed base -> indexed[1] null', supPrim.indexed[1], null);

  var ns = C.niceScale(88, 123);
  assert('niceScale covers min', ns.min <= 88);
  assert('niceScale covers max', ns.max >= 123);
  assert('niceScale ticks ascending', ns.ticks.length >= 2 && ns.ticks[0] < ns.ticks[ns.ticks.length - 1]);
  var nsFlat = C.niceScale(100, 100);
  assert('niceScale handles flat input', nsFlat.max > nsFlat.min && nsFlat.ticks.length >= 2);
```

- [ ] **Step 2: Run the tests — verify the new ones fail**

Start the dev server (`powershell -NoProfile -ExecutionPolicy Bypass -File serve.ps1`), open `http://localhost:8891/tests.html`, read the page text.
Expected: `FAIL` lines (or a `SUITE THREW` line) for the `latestPeriods` / `pivotPupilCounts` / `assembleTrend` / `niceScale` assertions; the pre-existing assertions still `PASS`.

- [ ] **Step 3: Implement in `app/calc.js`**

Add these inside the IIFE, before the `window.PC_CALC = { … }` assignment:

```javascript
  var PUPIL_NUMBER_PHASES = [
    'Independent school',
    'Non-maintained special school',
    'State-funded alternative provision',
    'State-funded nursery',
    'State-funded primary',
    'State-funded secondary',
    'State-funded special school'
  ];

  function latestPeriods(timePeriodOptions, n) {
    n = n || 5;
    var sorted = (timePeriodOptions || []).slice().sort(function (a, b) {
      return a.period < b.period ? 1 : (a.period > b.period ? -1 : 0);
    });
    return sorted.slice(0, n).reverse();
  }

  function pivotPupilCounts(decodedRows) {
    var map = new Map();
    (decodedRows || []).forEach(function (row) {
      var phase = canonicalPhase(row.filters && row.filters.phase_type_grouping);
      if (PUPIL_NUMBER_PHASES.indexOf(phase) === -1) { return; }
      var cell = row.values && row.values.total_pupil_count;
      if (!cell) { return; }
      var slot = ensure(map, phase);
      assertNoConflict(slot, row.period, cell, 'pupilNumbers', phase);
      slot[row.period] = cell;
    });
    return map;
  }

  function assembleTrend(pivot, periods) {
    var rows = PUPIL_NUMBER_PHASES.map(function (phase) {
      var byPeriod = pivot.get(phase) || {};
      var cells = periods.map(function (p) {
        var c = byPeriod[p];
        if (c && typeof c.n === 'number' && isFinite(c.n)) { return { n: c.n, raw: c.raw }; }
        return { n: null, raw: 'n/a' };
      });
      var base = cells[0] && cells[0].n;
      var indexed = cells.map(function (c) {
        if (typeof base !== 'number' || !isFinite(base) || base === 0 ||
            typeof c.n !== 'number' || !isFinite(c.n)) { return null; }
        return Math.round((c.n / base) * 1000) / 10;
      });
      return { phase: phase, cells: cells, indexed: indexed };
    });
    return { periods: periods.slice(), rows: rows };
  }

  function niceScale(min, max, targetTicks) {
    targetTicks = targetTicks || 4;
    if (!(max > min)) { max = min + 1; min = min - 1; }
    var rawStep = (max - min) / targetTicks;
    var mag = Math.pow(10, Math.floor(Math.log(rawStep) / Math.LN10));
    var norm = rawStep / mag;
    var step = (norm >= 5 ? 10 : norm >= 2 ? 5 : norm >= 1 ? 2 : 1) * mag;
    var niceMin = Math.floor(min / step) * step;
    var niceMax = Math.ceil(max / step) * step;
    var ticks = [];
    for (var t = niceMin; t <= niceMax + step * 1e-9; t += step) {
      ticks.push(Math.round(t * 1e6) / 1e6);
    }
    return { min: niceMin, max: niceMax, step: step, ticks: ticks };
  }
```

Then add to the `window.PC_CALC = { … }` object literal:

```javascript
    PUPIL_NUMBER_PHASES: PUPIL_NUMBER_PHASES,
    latestPeriods: latestPeriods,
    pivotPupilCounts: pivotPupilCounts,
    assembleTrend: assembleTrend,
    niceScale: niceScale
```

- [ ] **Step 4: Run the tests — verify they pass**

Reload `http://localhost:8891/tests.html`. Expected: page text ends `… 0 failed`, no `FAIL` line, title `TESTS: N passed, 0 failed`.

- [ ] **Step 5: Commit**

```bash
git add app/calc.js app/tests.main.js
git commit -m "feat: trend-view pure functions (latestPeriods, pivotPupilCounts, assembleTrend, niceScale)"
```

---

## Task 2: `ees.js` — `timePeriods.in` support in `buildQueryBody`

**Files:**
- Modify: `app/ees.js`
- Modify: `app/tests.main.js`

**Interfaces:**
- Consumes: nothing new.
- Produces: `PC_EES.buildQueryBody(opts)` accepts an optional `opts.timePeriodsIn: [{period, code}]`. When present and non-empty, the body's final clause is `{ timePeriods: { in: [ {period, code}, … ] } }` instead of `{ timePeriods: { eq: {period, code} } }`. When absent, behaviour is unchanged (`opts.timePeriod` → `eq` clause). Clause count and order are otherwise unchanged: eq filters, then in-groups, then `geographicLevels`, then `locations`, then the one time clause.

- [ ] **Step 1: Add the failing tests**

Append inside `runTests(...)` in `app/tests.main.js`, after the existing `buildQueryBody` assertions:

```javascript
  var bodyIn = E.buildQueryBody({
    eqFilterIds: ['fA'],
    inFilterIdGroups: [['g1', 'g2', 'g3']],
    location: { level: 'NAT', id: 'natX' },
    timePeriodsIn: [{ period: '2024/2025', code: 'AY' }, { period: '2025/2026', code: 'AY' }],
    indicatorIds: ['indX']
  });
  assertEqual('buildQueryBody timePeriodsIn clause count', bodyIn.criteria.and.length, 5);
  assert('buildQueryBody timePeriodsIn uses in',
    !!bodyIn.criteria.and[4].timePeriods && Array.isArray(bodyIn.criteria.and[4].timePeriods.in));
  assertEqual('buildQueryBody timePeriodsIn length', bodyIn.criteria.and[4].timePeriods.in.length, 2);
  assertEqual('buildQueryBody timePeriodsIn first period',
    bodyIn.criteria.and[4].timePeriods.in[0].period, '2024/2025');
  assertEqual('buildQueryBody timePeriodsIn first code',
    bodyIn.criteria.and[4].timePeriods.in[0].code, 'AY');
```

- [ ] **Step 2: Run the tests — verify the new ones fail**

Reload `http://localhost:8891/tests.html`. Expected: `FAIL` for `buildQueryBody timePeriodsIn …` (the current builder ignores `timePeriodsIn` and would throw on `opts.timePeriod.period` being undefined, surfacing as `SUITE THREW`). Pre-existing `buildQueryBody` assertions still `PASS`.

- [ ] **Step 3: Implement in `app/ees.js`**

Replace the `buildQueryBody` function with:

```javascript
  function buildQueryBody(opts) {
    var and = [];
    (opts.eqFilterIds || []).forEach(function (id) { and.push({ filters: { eq: id } }); });
    (opts.inFilterIdGroups || []).forEach(function (group) { and.push({ filters: { in: group } }); });
    and.push({ geographicLevels: { eq: opts.location.level } });
    and.push({ locations: { eq: { level: opts.location.level, id: opts.location.id } } });
    if (opts.timePeriodsIn && opts.timePeriodsIn.length) {
      and.push({ timePeriods: { in: opts.timePeriodsIn.map(function (t) {
        return { period: t.period, code: t.code };
      }) } });
    } else {
      and.push({ timePeriods: { eq: { period: opts.timePeriod.period, code: opts.timePeriod.code } } });
    }
    return { criteria: { and: and }, indicators: opts.indicatorIds, page: 1, pageSize: opts.pageSize || 100 };
  }
```

- [ ] **Step 4: Run the tests — verify they pass**

Reload `http://localhost:8891/tests.html`. Expected: `… 0 failed`, no `FAIL` line.

- [ ] **Step 5: Commit**

```bash
git add app/ees.js app/tests.main.js
git commit -m "feat: buildQueryBody supports a timePeriods.in clause"
```

---

## Task 3: `trendchart.js` — the SVG line chart module

**Files:**
- Create: `app/trendchart.js`
- Modify: `app/tests.html`
- Modify: `app/tests.main.js`

**Interfaces:**
- Consumes: `window.PC_CALC.niceScale` (so `trendchart.js` must load after `calc.js`).
- Produces on `window.PC_CHART`:
  - `PALETTE: string[]` — 7 hex colours, index-aligned to `PUPIL_NUMBER_PHASES`.
  - `renderLineChart(hostEl, spec)` — sets `hostEl.innerHTML` to one `<svg>` string. `spec = { series: [{ label: string, color: string, points: [{ x: number, y: number|null }] }], xLabels: string[], yLabel: string, width?: number, height?: number }`. `x` is a 0-based column index; a `null` `y` breaks the line into segments. Draws: y-axis gridlines + tick labels (from `niceScale` over all finite `y`), the x-axis labels, a rotated y-axis title, one `<polyline>` per contiguous run of finite points per series, a small endpoint circle per series, and a legend (swatch + label per series) below the plot. No event listeners. Re-render replaces `innerHTML` wholesale. Axis/grid colours come from CSS classes `tc-grid` / `tc-axis` (styled in Task 4).

- [ ] **Step 1: Load `trendchart.js` in `app/tests.html` and add the failing test**

New `app/tests.html` (adds one line — `trendchart.js` after `calc.js`):

```html
<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>TESTS: pending</title></head>
<body>
  <script src="config.js"></script>
  <script src="calc.js"></script>
  <script src="trendchart.js"></script>
  <script src="regions.js"></script>
  <script src="ees.js"></script>
  <script src="fixtures.js"></script>
  <script src="fixtures_raw.js"></script>
  <script src="tests.js"></script>
  <script src="tests.main.js"></script>
</body>
</html>
```

Append inside `runTests(...)` in `app/tests.main.js`:

```javascript
  // === trendchart.js ===
  var CH = window.PC_CHART;
  assert('PC_CHART exists', !!CH && typeof CH.renderLineChart === 'function');
  assertEqual('PC_CHART.PALETTE length', CH.PALETTE.length, 7);
  var chHost = document.createElement('div');
  CH.renderLineChart(chHost, {
    xLabels: ['A', 'B', 'C'],
    yLabel: 'Index',
    series: [
      { label: 'Alpha', color: '#111111', points: [{ x: 0, y: 100 }, { x: 1, y: 110 }, { x: 2, y: 92 }] },
      { label: 'Beta', color: '#222222', points: [{ x: 0, y: 100 }, { x: 1, y: null }, { x: 2, y: 105 }] }
    ]
  });
  assert('renderLineChart produced an svg', !!chHost.querySelector('svg'));
  assert('renderLineChart drew at least one polyline', chHost.querySelectorAll('polyline').length >= 1);
  assert('renderLineChart legend shows both labels',
    /Alpha/.test(chHost.textContent) && /Beta/.test(chHost.textContent));
  assert('renderLineChart shows x labels', /A/.test(chHost.textContent) && /C/.test(chHost.textContent));
```

- [ ] **Step 2: Run the tests — verify the new ones fail**

Start the dev server, open `http://localhost:8891/tests.html`, read the page text.
Expected: `FAIL`/`SUITE THREW` for `PC_CHART exists` and the `renderLineChart` assertions (the file does not exist yet — `<script src="trendchart.js">` 404s harmlessly and `window.PC_CHART` is undefined). Pre-existing assertions still `PASS`.

- [ ] **Step 3: Create `app/trendchart.js`**

```javascript
(function () {
  // 7 distinct hues, legible on light and dark backgrounds; index-aligned to PUPIL_NUMBER_PHASES.
  var PALETTE = ['#1f77b4', '#d62728', '#2ca02c', '#9467bd', '#ff7f0e', '#17becf', '#8c564b'];

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function renderLineChart(hostEl, spec) {
    var W = spec.width || 640, H = spec.height || 320;
    var padL = 52, padR = 14, padT = 12, padB = 66;
    var plotW = W - padL - padR, plotH = H - padT - padB;
    var n = spec.xLabels.length;

    var allY = [];
    spec.series.forEach(function (s) {
      s.points.forEach(function (p) {
        if (typeof p.y === 'number' && isFinite(p.y)) { allY.push(p.y); }
      });
    });
    var yMin = allY.length ? Math.min.apply(null, allY) : 0;
    var yMax = allY.length ? Math.max.apply(null, allY) : 100;
    var sc = window.PC_CALC.niceScale(yMin, yMax);

    function xAt(i) { return padL + (n <= 1 ? plotW / 2 : (i / (n - 1)) * plotW); }
    function yAt(v) { return padT + plotH - ((v - sc.min) / (sc.max - sc.min)) * plotH; }

    var out = [];
    out.push('<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(spec.yLabel) + '">');

    sc.ticks.forEach(function (t) {
      var y = yAt(t).toFixed(1);
      out.push('<line x1="' + padL + '" y1="' + y + '" x2="' + (W - padR) + '" y2="' + y + '" class="tc-grid"/>');
      out.push('<text x="' + (padL - 6) + '" y="' + (yAt(t) + 3).toFixed(1) + '" text-anchor="end" class="tc-axis">' + esc(t) + '</text>');
    });

    spec.xLabels.forEach(function (lab, i) {
      out.push('<text x="' + xAt(i).toFixed(1) + '" y="' + (padT + plotH + 16) + '" text-anchor="middle" class="tc-axis">' + esc(lab) + '</text>');
    });

    var midY = padT + plotH / 2;
    out.push('<text x="12" y="' + midY.toFixed(1) + '" text-anchor="middle" class="tc-axis" transform="rotate(-90 12 ' + midY.toFixed(1) + ')">' + esc(spec.yLabel) + '</text>');

    spec.series.forEach(function (s) {
      var segs = [], cur = [];
      s.points.forEach(function (p) {
        if (typeof p.y === 'number' && isFinite(p.y)) {
          cur.push(xAt(p.x).toFixed(1) + ',' + yAt(p.y).toFixed(1));
        } else if (cur.length) { segs.push(cur); cur = []; }
      });
      if (cur.length) { segs.push(cur); }
      segs.forEach(function (pts) {
        if (pts.length >= 2) {
          out.push('<polyline points="' + pts.join(' ') + '" fill="none" stroke="' + esc(s.color) + '" stroke-width="2"/>');
        }
      });
      var last = null;
      for (var k = s.points.length - 1; k >= 0; k--) {
        if (typeof s.points[k].y === 'number' && isFinite(s.points[k].y)) { last = s.points[k]; break; }
      }
      if (last) {
        out.push('<circle cx="' + xAt(last.x).toFixed(1) + '" cy="' + yAt(last.y).toFixed(1) + '" r="2.5" fill="' + esc(s.color) + '"/>');
      }
    });

    var lx = padL, ly = padT + plotH + 36;
    spec.series.forEach(function (s) {
      out.push('<rect x="' + lx + '" y="' + (ly - 8) + '" width="10" height="10" fill="' + esc(s.color) + '"/>');
      out.push('<text x="' + (lx + 14) + '" y="' + ly + '" class="tc-axis">' + esc(s.label) + '</text>');
      lx += 14 + Math.max(60, String(s.label).length * 6.2) + 14;
      if (lx > W - 110) { lx = padL; ly += 16; }
    });

    out.push('</svg>');
    hostEl.innerHTML = out.join('');
  }

  window.PC_CHART = { PALETTE: PALETTE, renderLineChart: renderLineChart };
})();
```

- [ ] **Step 4: Run the tests — verify they now pass**

Reload `http://localhost:8891/tests.html`. Expected: the `PC_CHART` / `renderLineChart` assertions now `PASS`; the page ends `… 0 failed` with no `FAIL` line. (If `PC_CHART` is undefined, check the `<script src="trendchart.js">` line is present in `tests.html` and ordered after `calc.js`.)

- [ ] **Step 5: Commit**

```bash
git add app/trendchart.js app/tests.html app/tests.main.js
git commit -m "feat: trendchart.js — static SVG line chart (PC_CHART.renderLineChart)"
```

---

## Task 4: `app.js` + `index.html` + `styles.css` — view toggle, trend query, table + chart render

**Files:**
- Modify: `app/config.js`
- Modify: `app/app.js`
- Modify: `app/index.html`
- Modify: `app/styles.css`

**Interfaces:**
- Consumes: `PC_CALC.{PUPIL_NUMBER_PHASES, latestPeriods, pivotPupilCounts, assembleTrend, niceScale, canonicalPhase}`, `PC_CHART.{PALETTE, renderLineChart}`, `PC_EES.{loadMeta, timePeriodOptions, buildQueryBody (with timePeriodsIn), resolveFilterOptionId, resolveIndicatorId, allFilterOptionIds, locationOptions, resolveLocationId, decodeRows, runQuery}`, and the existing `app.js` helpers `totalPins`, `currentLocation`, `esc`, `showBanner`, `clearBanner`, `debouncedRefresh`, `el`.
- Produces on `window.PC_APP`: existing exports plus `setView(view)` and `renderTrend(trend, caption)`. `STATE` gains `view` (`'characteristics'|'pupilNumbers'`, default `'characteristics'`), `pupilNumbersMeta`, `lastTrend`, `lastTrendCaption`.

- [ ] **Step 1: Add the dataset id to `app/config.js`**

```javascript
window.PC_CONFIG = {
  apiBase: 'https://api.education.gov.uk/statistics/v1',
  datasets: {
    sen: '019df85e-ab00-7458-a4ff-b381997776cb',
    fsm: '019e7404-df19-71ce-90a8-f2e3db7dd7fa',
    language: '019e7444-74bf-776b-ac5d-77b929ebfcba',
    pupilNumbers: '019e7403-0e46-7122-9bc2-3252d775517c'
  }
};
```

- [ ] **Step 2: Update `app/index.html`**

Apply four edits:

1. Add the toggle immediately after the `<p class="src">…</p>` line:

```html
  <div id="viewToggle" class="toggle" role="group" aria-label="View">
    <button type="button" data-view="characteristics" aria-pressed="true" class="active">Characteristics</button>
    <button type="button" data-view="pupilNumbers" aria-pressed="false">Pupil numbers</button>
  </div>
```

2. Give the Academic year label an id — change the line inside `<form id="filters">` from
   `<label>Academic year <select id="year"></select></label>` to
   `<label id="yearLabel">Academic year <select id="year"></select></label>`.

3. Add the chart container and the trend note directly after `<div id="results"></div>`:

```html
  <div id="chart" hidden></div>
  <p class="note" id="trendNote" hidden>
    Chart lines are indexed to 100 at the earliest year shown — they compare proportional
    change between phases, not headcount. The table above has the actual pupil numbers.
  </p>
```

4. Load `trendchart.js` — add `<script src="trendchart.js"></script>` immediately after `<script src="calc.js"></script>`.

- [ ] **Step 3: Update `app/styles.css`**

Append before the `@media (prefers-color-scheme: dark)` block:

```css
.toggle { display: inline-flex; margin: 0.75rem 0 0.25rem; border: 1px solid #ccc; border-radius: 4px; overflow: hidden; }
.toggle button { font: inherit; padding: 0.35rem 0.9rem; border: 0; background: #f4f4f4; color: inherit; cursor: pointer; }
.toggle button + button { border-left: 1px solid #ccc; }
.toggle button.active { background: #1f77b4; color: #fff; }
#chart { margin-top: 1rem; }
#chart svg { max-width: 100%; height: auto; display: block; }
.tc-grid { stroke: #ddd; stroke-width: 1; }
.tc-axis { fill: #555; font-size: 11px; font-family: inherit; }
```

And inside the existing `@media (prefers-color-scheme: dark)` block, add:

```css
  .toggle, .toggle button + button { border-color: #555; }
  .toggle button { background: #333; }
  .toggle button.active { background: #4a9fd8; color: #111; }
  .tc-grid { stroke: #444; }
  .tc-axis { fill: #aaa; }
```

- [ ] **Step 4: Update `app/app.js` — state, helpers, and the `refresh()` branch**

1. Extend `STATE` (the object at the top of the IIFE):

```javascript
  var STATE = {
    metas: null,
    year: null,
    region: 'All',
    la: 'All',
    lastTable: null,
    lastTableCaption: '',
    view: 'characteristics',
    pupilNumbersMeta: null,
    lastTrend: null,
    lastTrendCaption: '',
    seq: 0
  };
```

2. Add these helpers (place them after `tableCaption()`):

```javascript
  function shortYear(period) {
    var m = /^(\d{4})\/\d{2}(\d{2})$/.exec(period || '');
    return m ? (m[1] + '/' + m[2]) : (period || '');
  }

  function phaseIdsExceptTotal(meta) {
    var totalId = EES.resolveFilterOptionId(meta, 'phase_type_grouping', 'Total');
    return EES.allFilterOptionIds(meta, 'phase_type_grouping').filter(function (id) { return id !== totalId; });
  }

  function pupilNumbersBody(meta, periods) {
    return EES.buildQueryBody({
      eqFilterIds: totalPins(meta, ['phase_type_grouping']),
      inFilterIdGroups: [phaseIdsExceptTotal(meta)],
      location: currentLocation(meta),
      timePeriodsIn: periods,
      indicatorIds: [EES.resolveIndicatorId(meta, 'total_pupil_count')]
    });
  }

  function trendCaption(periods) {
    var lo = shortYear(periods[0].period);
    var hi = shortYear(periods[periods.length - 1].period);
    var regionLabel = STATE.region === 'All' ? 'All (England)' : STATE.region;
    var laLabel = STATE.la === 'All' ? 'All' : STATE.la;
    return lo + '–' + hi + ' · ' + regionLabel + ' · ' + laLabel;
  }

  function fmtCount(cell) {
    if (typeof cell.n === 'number') { return cell.n.toLocaleString('en-GB'); }
    return esc(cell.raw || 'n/a');
  }
```

3. Replace `refresh()` with a dispatcher and rename the current body to `refreshCharacteristics(mySeq)`:

```javascript
  function refresh() {
    var mySeq = ++STATE.seq;
    return STATE.view === 'pupilNumbers'
      ? refreshPupilNumbers(mySeq)
      : refreshCharacteristics(mySeq);
  }

  function refreshCharacteristics(mySeq) {
    var m = STATE.metas;
    return Promise.resolve().then(function () {
      return Promise.all([
        EES.runQuery(CFG.datasets.sen, senBody(m.sen)),
        EES.runQuery(CFG.datasets.fsm, fsmBody(m.fsm)),
        EES.runQuery(CFG.datasets.language, languageBody(m.language))
      ]);
    }).then(function (res) {
      if (mySeq !== STATE.seq) { return; }
      var pivots = {
        sen: CALC.pivotRows('sen', EES.decodeRows(m.sen, res[0])),
        fsm: CALC.pivotRows('fsm', EES.decodeRows(m.fsm, res[1])),
        language: CALC.pivotRows('language', EES.decodeRows(m.language, res[2]))
      };
      STATE.lastTable = CALC.assembleTable(pivots);
      STATE.lastTableCaption = tableCaption();
      clearBanner();
      renderTable(STATE.lastTable);
    }).catch(function (e) {
      if (mySeq !== STATE.seq) { return; }
      showBanner('Couldn’t load data from the DfE statistics API — ' + (e && e.message || e) + '. Showing the last result.');
    });
  }

  function refreshPupilNumbers(mySeq) {
    return Promise.resolve().then(function () {
      return EES.loadMeta(CFG.datasets.pupilNumbers);
    }).then(function (meta) {
      STATE.pupilNumbersMeta = meta;
      var periods = CALC.latestPeriods(EES.timePeriodOptions(meta), 5);
      return EES.runQuery(CFG.datasets.pupilNumbers, pupilNumbersBody(meta, periods))
        .then(function (resp) { return { meta: meta, periods: periods, resp: resp }; });
    }).then(function (ctx) {
      if (mySeq !== STATE.seq) { return; }
      var rows = EES.decodeRows(ctx.meta, ctx.resp);
      var pivot = CALC.pivotPupilCounts(rows);
      STATE.lastTrend = CALC.assembleTrend(pivot, ctx.periods.map(function (p) { return p.period; }));
      STATE.lastTrendCaption = trendCaption(ctx.periods);
      clearBanner();
      renderTrend(STATE.lastTrend, STATE.lastTrendCaption);
    }).catch(function (e) {
      if (mySeq !== STATE.seq) { return; }
      showBanner('Couldn’t load data from the DfE statistics API — ' + (e && e.message || e) + '. Showing the last result.');
    });
  }
```

4. Add `renderTrend()` (place after `renderTable()`):

```javascript
  function renderTrend(trend, caption) {
    var host = el('results');
    var chartHost = el('chart');
    if (!trend || !trend.rows.length) {
      host.innerHTML = '<p>No data reported for this selection.</p>';
      chartHost.innerHTML = '';
      return;
    }
    var cap = caption ? '<caption>' + esc(caption) + '</caption>' : '';
    var head = '<thead><tr><th>Phase type</th>' +
      trend.periods.map(function (p) { return '<th>' + esc(shortYear(p)) + '</th>'; }).join('') +
      '</tr></thead>';
    var body = '<tbody>' + trend.rows.map(function (r) {
      return '<tr><th scope="row">' + esc(r.phase) + '</th>' +
        r.cells.map(function (c) { return '<td>' + fmtCount(c) + '</td>'; }).join('') + '</tr>';
    }).join('') + '</tbody>';
    host.innerHTML = '<table>' + cap + head + body + '</table>';

    var series = trend.rows.map(function (r, i) {
      return {
        label: r.phase,
        color: window.PC_CHART.PALETTE[i % window.PC_CHART.PALETTE.length],
        points: r.indexed.map(function (v, x) { return { x: x, y: (typeof v === 'number' ? v : null) }; })
      };
    });
    window.PC_CHART.renderLineChart(chartHost, {
      xLabels: trend.periods.map(shortYear),
      yLabel: 'Index (earliest year = 100)',
      series: series
    });
  }
```

5. Add `setView()` / `applyViewUI()` (place after `renderTrend()`):

```javascript
  function applyViewUI() {
    var pn = STATE.view === 'pupilNumbers';
    var yl = el('yearLabel'); if (yl) { yl.hidden = pn; }
    el('chart').hidden = !pn;
    el('trendNote').hidden = !pn;
    var btns = document.querySelectorAll('#viewToggle button');
    for (var i = 0; i < btns.length; i++) {
      var on = btns[i].getAttribute('data-view') === STATE.view;
      btns[i].setAttribute('aria-pressed', on ? 'true' : 'false');
      btns[i].classList.toggle('active', on);
    }
  }

  function setView(view) {
    if (view !== 'characteristics' && view !== 'pupilNumbers') { return; }
    if (STATE.view === view) { return; }
    STATE.view = view;
    applyViewUI();
    // The incoming view re-renders from its own fetch (debounced ~250 ms); show a
    // transient placeholder so the other view's table is never left on screen
    // under the wrong caption.
    el('results').innerHTML = '<p>Loading…</p>';
    el('chart').innerHTML = '';
    debouncedRefresh();
  }
```

6. In `wire()`, add the toggle listener (after the `la` listener):

```javascript
    var vt = el('viewToggle');
    if (vt) {
      vt.addEventListener('click', function (e) {
        var b = (e.target && e.target.closest) ? e.target.closest('button[data-view]') : null;
        if (b) { setView(b.getAttribute('data-view')); }
      });
    }
```

7. In `init()`, call `applyViewUI()` once after `wire()` and before `return refresh();`:

```javascript
      populateSelectors();
      wire();
      applyViewUI();
      if (boot) { boot.hidden = true; }
      return refresh();
```

8. Extend the `window.PC_APP = { … }` export with:

```javascript
    setView: setView,
    renderTrend: renderTrend,
```

- [ ] **Step 5: Verify the existing view still works**

Start the dev server, open `http://localhost:8891/tests.html` — must still end `… 0 failed`. Then open `http://localhost:8891/` and confirm the Characteristics table renders as before, with the toggle visible and "Characteristics" active, `#chart` hidden.

- [ ] **Step 6: Verify the new view end-to-end (live data)**

In the browser on `http://localhost:8891/`, run in the console:

```javascript
(async () => {
  PC_APP.setView('pupilNumbers');
  await new Promise(r => setTimeout(r, 900));
  var t = PC_APP.STATE.lastTrend;
  var prim = t.rows.find(r => r.phase === 'State-funded primary');
  return {
    caption: PC_APP.STATE.lastTrendCaption,
    columns: t.periods.length,
    phases: t.rows.map(r => r.phase),
    primaryCells: prim.cells.map(c => c.n),
    primaryIndexed: prim.indexed,
    chartPolylines: document.querySelectorAll('#chart polyline').length,
    yearLabelHidden: document.getElementById('yearLabel').hidden
  };
})()
```

Expected: `columns` = 5; `phases` = the 7 `PUPIL_NUMBER_PHASES` in order; `primaryCells` five descending-ish numbers around 4.4–4.7 million; `primaryIndexed[0]` = 100; `chartPolylines` ≥ 5 (one per phase with a full series); `yearLabelHidden` = true. Take a screenshot of the page showing the table + chart.

- [ ] **Step 7: Verify interaction**

In the browser: switch Region to `London` → the trend table + chart update (numbers drop to London scale), caption shows `… · London · All`. Switch back to the `Characteristics` toggle → the phase × metrics table returns, `#chart` hidden, Academic year dropdown visible again.

- [ ] **Step 8: Commit**

```bash
git add app/config.js app/app.js app/index.html app/styles.css
git commit -m "feat: Pupil numbers view — toggle, 5-year table, indexed line chart"
```

---

## Task 5: live smoke check + README

**Files:**
- Modify: `app/smoke.js`
- Modify: `README.md`

**Interfaces:**
- Consumes: `PC_CONFIG.datasets.pupilNumbers`, `PC_CALC.{latestPeriods, pivotPupilCounts, assembleTrend}`, `PC_EES.*`. `smoke.html` already loads `config.js`, `calc.js`, `regions.js`, `ees.js` — no change needed there (`trendchart.js` is not needed for the smoke).

- [ ] **Step 1: Add the pupil-numbers check to `app/smoke.js`**

Insert this block immediately before the final `log('SMOKE PASS');` line (inside the `try`):

```javascript
    // --- Pupil-numbers trend view: one query, 7 phases x latest 5 years ---
    var pnMeta = await E.loadMeta(C.datasets.pupilNumbers);
    var pnPeriods = window.PC_CALC.latestPeriods(E.timePeriodOptions(pnMeta), 5);
    if (pnPeriods.length !== 5) {
      log('SMOKE FAIL: expected 5 recent periods for pupilNumbers, got ' + pnPeriods.length);
      return;
    }
    var pnTotalId = E.resolveFilterOptionId(pnMeta, 'phase_type_grouping', 'Total');
    var pnPhaseIds = E.allFilterOptionIds(pnMeta, 'phase_type_grouping')
      .filter(function (id) { return id !== pnTotalId; });
    var pnPins = (pnMeta.filters || [])
      .filter(function (f) { return f.column !== 'phase_type_grouping'; })
      .map(function (f) { return E.resolveFilterOptionId(pnMeta, f.column, 'Total'); });
    var pnBody = E.buildQueryBody({
      eqFilterIds: pnPins,
      inFilterIdGroups: [pnPhaseIds],
      location: { level: 'NAT', id: E.locationOptions(pnMeta, 'NAT')[0].id },
      timePeriodsIn: pnPeriods,
      indicatorIds: [E.resolveIndicatorId(pnMeta, 'total_pupil_count')]
    });
    var pnJson = await E.runQuery(C.datasets.pupilNumbers, pnBody);
    var pnRows = E.decodeRows(pnMeta, pnJson);
    if (pnRows.length !== pnPhaseIds.length * 5) {
      log('SMOKE FAIL: pupilNumbers expected ' + (pnPhaseIds.length * 5) + ' rows, got ' + pnRows.length);
      return;
    }
    var pnTrend = window.PC_CALC.assembleTrend(
      window.PC_CALC.pivotPupilCounts(pnRows),
      pnPeriods.map(function (p) { return p.period; })
    );
    var prim = pnTrend.rows.filter(function (r) { return r.phase === 'State-funded primary'; })[0];
    var latestPrim = prim.cells[prim.cells.length - 1].n;
    if (!(latestPrim > 4000000 && latestPrim < 4900000)) {
      log('SMOKE FAIL: State-funded primary latest count out of band (4.0M-4.9M): ' + latestPrim);
      return;
    }
    if (prim.indexed[0] !== 100) {
      log('SMOKE FAIL: trend indexed base is not 100: ' + prim.indexed[0]);
      return;
    }
    log('PUPIL NUMBERS OK: ' + pnRows.length + ' rows; primary latest = ' +
        latestPrim.toLocaleString('en-GB') + '; indexed[0] = 100');
```

- [ ] **Step 2: Run the smoke check**

Start the dev server, open `http://localhost:8891/smoke.html`, read the page text.
Expected: all the existing lines, then `PUPIL NUMBERS OK: 35 rows; primary latest = <~4,4xx,xxx>; indexed[0] = 100`, then `SMOKE PASS`. No `SMOKE FAIL`.

- [ ] **Step 3: Confirm the unit suite still passes**

Reload `http://localhost:8891/tests.html` → ends `… 0 failed`, no `FAIL`.

- [ ] **Step 4: Update `README.md`**

1. In the intro sentence's file table ("How it works"), add a row and a sentence about the two views. Replace the "How it works" table's intro paragraph and table with:

```markdown
The app has two views, chosen by a toggle:

- **Characteristics** — the phase × pupil-characteristics table (SEN EHC %, SEN
  support %, FSM eligible %, first-language-not-English %) for one academic year.
- **Pupil numbers** — total pupil headcount by school phase over the five most
  recent academic years (derived from live metadata, so it auto-advances), with a
  line chart of each phase indexed to 100 at the earliest year.

| File | Role |
|---|---|
| `app/config.js` | API base URL + the four EES dataset IDs |
| `app/ees.js` | the only file that calls the API: meta load + cache, query, decode |
| `app/calc.js` | pure logic: geo-level derivation, phase-label mapping, pivots, table + trend assembly |
| `app/trendchart.js` | hand-built static SVG line chart for the Pupil numbers view |
| `app/regions.js` | static region → local-authority lookup |
| `app/app.js` | selectors + view toggle → queries → table / chart render |
```

2. In "Refreshing dataset IDs", change "the three EES dataset IDs" wording if present, and add a bullet after the existing step 2:

```markdown
   Also find *"School characteristics by year, sex and attendance pattern"* for
   the Pupil numbers view; its `id` goes in `config.js` as `datasets.pupilNumbers`.
```

- [ ] **Step 5: Commit**

```bash
git add app/smoke.js README.md
git commit -m "test: live smoke check for the Pupil numbers view; docs: document the second view"
```

---

## Self-review notes

- **Spec §3 (decisions)** — toggle + shared Region/LA + hidden year dropdown: Task 4 (`applyViewUI`, `#viewToggle`). Latest-5 dynamic: `CALC.latestPeriods(EES.timePeriodOptions(meta))` in Task 1 + Task 4, never hard-coded. 7 phases no Total: `PUPIL_NUMBER_PHASES` (Task 1) + `phaseIdsExceptTotal` (Task 4). Table rows=phase × 5 year columns: `renderTrend` (Task 4). Chart indexed to 100: `assembleTrend.indexed` (Task 1) + `renderTrend` series build (Task 4). Static SVG + legend: `trendchart.js` (Task 3).
- **Spec §4 (data source)** — dataset id in `config.js` (Task 4 Step 1); indicator `total_pupil_count`; `totalPins(meta, ['phase_type_grouping'])` + `phaseIdsExceptTotal`; `geographicLevels`+`locations` via `buildQueryBody`; `timePeriods.in` via Task 2. One query = 35 rows: asserted in the smoke check (Task 5).
- **Spec §5.1 (pure fns)** — all four in Task 1 with the exact signatures. `niceScale` degenerate handling covered by the `niceScale(100,100)` test.
- **Spec §5.2 (chart module)** — Task 3. Palette in `trendchart.js`. `niceScale` dependency noted (load order). Legend rendered inside the SVG.
- **Spec §5.3 (view state/flow)** — Task 4 Step 4: `STATE.view`, toggle wiring, `refreshPupilNumbers` (lazy `loadMeta`, `latestPeriods`, one query, decode→pivot→assemble→render), `STATE.seq` guard preserved in both branches, banner-on-failure preserved.
- **Spec §6 (UI details)** — toggle markup + `aria-pressed`; `#yearLabel` hidden; `#chart` + `#trendNote` toggled; caption `<lo>–<hi> · region · la`; `toLocaleString('en-GB')` thousands separators; `n/a` for missing.
- **Spec §7 (errors/edge cases)** — `runQuery` already guards truncation/warnings/non-2xx; suppressed → `n/a` + line gap (`assembleTrend` null handling + `renderLineChart` segment breaking); missing phase → all-`n/a` row still present (`assembleTrend` iterates `PUPIL_NUMBER_PHASES`, not the data). View-switch shows a transient "Loading…" rather than a stale foreign table — a deliberate, minor deviation from "keep last good", which still holds for same-view geography changes (the `.catch` leaves `STATE.lastTrend` and the DOM untouched).
- **Spec §8 (testing)** — Task 1 covers `latestPeriods`/`pivotPupilCounts`/`assembleTrend`/`niceScale`; Task 3 the `renderLineChart` DOM check; Task 5 the live smoke (35 rows, primary band, `indexed[0]===100`). Manual toggle/region checks in Task 4 Steps 6–7.
- **Spec §9 (carried constraints)** — no build/library; `ees.js` sole fetch; both geo clauses; meta-derived `Total` pins; suppressed never numeric — all honoured above.
- **Deviation recorded:** the spec allowed the legend to be SVG or HTML; this plan builds it inside the SVG (Task 3) for a single self-contained element.
