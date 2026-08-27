# Pupil Characteristics by Region — Web App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a no-build static web app that reproduces the `Pupil characteristics by Region V1.xlsx` Summary sheet, pulling figures live from the DfE Explore Education Statistics (EES) public API instead of from static pasted CSV data.

**Architecture:** Plain HTML/CSS/JS, no bundler/framework, loaded as ordered `<script>` tags — same pattern as the sibling `eduzu-icfp` project. `calc.js` holds pure functions (unit-tested in a browser page), `ees.js` is the only file that talks to the API (meta load + cache + query + decode), `regions.js` is a static region→LA lookup, `app.js` wires selectors → queries → table render. Three `POST /query` calls per table render. CORS to the EES API from the browser is confirmed working, so there is no backend.

**Tech Stack:** HTML5, ES2019 browser JavaScript (no modules), CSS. PowerShell `System.Net.HttpListener` for the local dev server. Netlify static hosting with a no-op build command. No Node/npm (not available in this environment) — tests run in a browser page.

**Spec:** `docs/superpowers/specs/2026-08-27-pupil-characteristics-web-app-design.md`

## Global Constraints

- **No build step, no framework, no bundler, no npm dependencies.** Files are served as-is.
- **No backend, no database, no auth.** Static files only.
- **`ees.js` is the only file that performs `fetch`.** Every other file is pure logic or DOM.
- **API base URL:** `https://api.education.gov.uk/statistics/v1` (in `config.js`, never hard-coded elsewhere).
- **Dataset IDs** (in `config.js`): SEN `019df85e-ab00-7458-a4ff-b381997776cb`, FSM `019e7404-df19-71ce-90a8-f2e3db7dd7fa`, first language `019e7444-74bf-776b-ac5d-77b929ebfcba`.
- **Local dev server port:** `8891`.
- **Query grammar** (verified against the live API 2026-08-27): `POST {apiBase}/data-sets/{id}/query`, body `{ criteria: { and: [ …clauses ] }, indicators: [ "<id>" ], page: 1, pageSize: <n> }`. Clauses: `{ filters: { eq: "<optionId>" } }`, `{ filters: { in: ["<optionId>", …] } }`, `{ locations: { eq: { level: "<LEVELCODE>", id: "<locationId>" } } }`, `{ timePeriods: { eq: { period: "2025/2026", code: "AY" } } }`. A bare location id string or a stray `label` key returns HTTP 400.
- **Metric definitions** (verified — reproduce exactly):
  - `senEhc` = SEN dataset, indicator `pupil_percent`, filters `sen_provision = "Education, health and care plan"`, `hospital_school = "Total"`, `establishment_type = "Total"`.
  - `senSupport` = SEN dataset, indicator `pupil_percent`, filters `sen_provision = "SEN support / SEN without an EHC plan"`, `hospital_school = "Total"`, `establishment_type = "Total"`.
  - `fsmEligible` = FSM dataset, indicator `pupil_percent`, filters `fsm_breakdown = "FSM eligible - performance table metric"`, `fsm_eligibility = "FSM eligible"`.
  - `eal` = first-language dataset, indicator `pupil_count`, every school-characteristic dimension (`academy_flag`, `denomination`, `admissions_policy`, `sex_of_school_description`, `urban_rural`, `type_of_establishment`) pinned to `"Total"`, `first_language` left unconstrained; percentage computed as `other ÷ (English + other + Unknown) × 100`.
- **Canonical phase order** (table rows): `Independent school`, `Non-maintained special school`, `State-funded alternative provision`, `State-funded nursery`, `State-funded primary`, `State-funded secondary`, `State-funded special school`, `Total`. The FSM and first-language datasets label alternative provision `"State-funded AP school"` — alias it to `"State-funded alternative provision"`.
- **Reconciliation gold values** — Hertfordshire LA, academic year 2025/26, `State-funded secondary` row: `senEhc ≈ 3.51088699954`, `senSupport ≈ 13.50994349453`, `fsmEligible ≈ 17.2617965564703`, `eal ≈ 15.7345186552` (= 15009 / (79867 + 15009 + 513) × 100).

---

## File structure

| File | Responsibility | Created in |
|---|---|---|
| `.gitignore` | ignore OS cruft | Task 1 |
| `serve.ps1` | local static file server on port 8891 | Task 1 |
| `netlify.toml` | Netlify: publish `.`, no-op build | Task 1 |
| `config.js` | `window.PC_CONFIG` — API base + dataset IDs | Task 1 |
| `index.html` | markup: 3 `<select>`s, results `<table>`, status banner; ordered `<script>` tags; `DOMContentLoaded` → `PC_APP.init()` | Task 1 (skeleton), Task 8 (final) |
| `styles.css` | styling | Task 1 (skeleton), Task 8 (final) |
| `calc.js` | `window.PC_CALC` — pure functions & constants: `CANONICAL_PHASES`, `PHASE_ALIASES`, `METRICS`, `deriveGeoLevel`, `canonicalPhase`, `computeLangPercent`, `pivotRows`, `assembleTable` | Tasks 2–4 |
| `ees.js` | `window.PC_EES` — `parseValue`, `resolveFilterOptionId`, `resolveIndicatorId`, `resolveLocationId`, `locationOptions`, `timePeriodOptions`, `buildQueryBody`, `decodeRows`, `loadMeta`, `loadAllMeta`, `runQuery` | Tasks 5–6 |
| `regions.js` | `window.PC_REGIONS` — `REGIONS` (9 names), `REGION_TO_LAS` (region → LA-name array) | Task 7 |
| `app.js` | `window.PC_APP` — `STATE`, `init`, `populateSelectors`, `regionLAOptions`, `currentLocation`, `refresh`, `renderTable`, `showBanner`, `clearBanner` | Task 8 |
| `README.md` | what it is, how to run, how to refresh dataset IDs, how the EAL % is computed | Task 1 (skeleton), Task 9 (final) |
| `tests.html` | loads app scripts + fixtures + `tests.js` + `tests.main.js`; renders PASS/FAIL and sets `document.title` | Task 2, extended per task |
| `tests.js` | assertion harness: `assert`, `assertEqual`, `assertClose`, `runTests` | Task 2 |
| `tests.main.js` | the test cases; calls `runTests` | Tasks 2–7 |
| `fixtures.js` | `window.PC_FIX` — synthetic **decoded** rows for `pivotRows`/`assembleTable` tests | Task 4 |
| `fixtures_raw.js` | `window.PC_FIXRAW` — one trimmed **real** meta + one trimmed **real** query response for `decodeRows` tests | Task 5 |
| `smoke.html` | live-API smoke check (not committed to test suite; manual) | Task 6 |

**How "run the tests" works (no CLI test runner):** start the dev server, then use the browser to open `http://localhost:8891/tests.html` and read the page text. The last line reads `N passed, M failed` and `document.title` becomes `TESTS: N passed, M failed`. A run is green when `M = 0` and no line starts with `FAIL`.

---

## Task 1: Repo scaffold, static server, config

**Files:**
- Create: `.gitignore`, `serve.ps1`, `netlify.toml`, `config.js`, `index.html`, `styles.css`, `README.md`

**Interfaces:**
- Consumes: nothing.
- Produces: `window.PC_CONFIG = { apiBase: string, datasets: { sen: string, fsm: string, language: string } }`. Dev server serving the repo root at `http://localhost:8891/` with `Cache-Control: no-store`.

- [ ] **Step 1: Initialise the repo**

Run in the project folder (`.../Claude Workings/National Characteristics`):

```bash
git init
```

- [ ] **Step 2: Write `.gitignore`**

```
.DS_Store
Thumbs.db
*.tmp
```

- [ ] **Step 3: Write `serve.ps1`**

```powershell
param([int]$Port = 8891)

$root = $PSScriptRoot
$listener = [System.Net.HttpListener]::new()
$listener.Prefixes.Add("http://localhost:$Port/")
$listener.Start()
Write-Host "Serving $root at http://localhost:$Port/  (Ctrl+C to stop)"

$mime = @{
  '.html' = 'text/html; charset=utf-8'
  '.js'   = 'text/javascript; charset=utf-8'
  '.css'  = 'text/css; charset=utf-8'
  '.json' = 'application/json; charset=utf-8'
  '.svg'  = 'image/svg+xml'
}

try {
  while ($listener.IsListening) {
    $ctx = $listener.GetContext()
    $rel = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath.TrimStart('/'))
    if ([string]::IsNullOrEmpty($rel)) { $rel = 'index.html' }
    $path = Join-Path $root $rel
    try {
      if (Test-Path -LiteralPath $path -PathType Leaf) {
        $bytes = [System.IO.File]::ReadAllBytes($path)
        $ext = [System.IO.Path]::GetExtension($path).ToLowerInvariant()
        $ctx.Response.ContentType = if ($mime.ContainsKey($ext)) { $mime[$ext] } else { 'application/octet-stream' }
        $ctx.Response.Headers.Add('Cache-Control', 'no-store')
        $ctx.Response.OutputStream.Write($bytes, 0, $bytes.Length)
      } else {
        $ctx.Response.StatusCode = 404
        $buf = [Text.Encoding]::UTF8.GetBytes("404 Not Found: $rel")
        $ctx.Response.OutputStream.Write($buf, 0, $buf.Length)
      }
    } catch {
      $ctx.Response.StatusCode = 500
      $buf = [Text.Encoding]::UTF8.GetBytes("500: $_")
      $ctx.Response.OutputStream.Write($buf, 0, $buf.Length)
    } finally {
      $ctx.Response.OutputStream.Close()
    }
  }
} finally {
  $listener.Stop()
}
```

- [ ] **Step 4: Write `netlify.toml`**

```toml
[build]
  command = "true"
  publish = "."
```

- [ ] **Step 5: Write `config.js`**

```javascript
window.PC_CONFIG = {
  apiBase: 'https://api.education.gov.uk/statistics/v1',
  datasets: {
    sen: '019df85e-ab00-7458-a4ff-b381997776cb',
    fsm: '019e7404-df19-71ce-90a8-f2e3db7dd7fa',
    language: '019e7444-74bf-776b-ac5d-77b929ebfcba'
  }
};
```

- [ ] **Step 6: Write `index.html` (skeleton)**

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Pupil Characteristics by Region</title>
  <link rel="stylesheet" href="styles.css">
</head>
<body>
  <h1>Pupil Characteristics by Region</h1>
  <p id="boot">Loading…</p>

  <script src="config.js"></script>
  <script src="calc.js"></script>
  <script src="regions.js"></script>
  <script src="ees.js"></script>
  <script src="app.js"></script>
  <script>
    document.addEventListener('DOMContentLoaded', function () {
      if (window.PC_APP && typeof window.PC_APP.init === 'function') {
        window.PC_APP.init();
      }
    });
  </script>
</body>
</html>
```

Note: `calc.js`, `regions.js`, `ees.js`, `app.js` do not exist yet — the browser will log 404s for them until later tasks. That is expected; the skeleton page still renders.

- [ ] **Step 7: Write `styles.css` (skeleton)**

```css
:root { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; }
body { margin: 2rem; color: #1a1a1a; }
h1 { font-size: 1.4rem; }
```

- [ ] **Step 8: Write `README.md` (skeleton)**

```markdown
# Pupil Characteristics by Region

Dynamic web app reproducing the `Pupil characteristics by Region` Excel workbook.
Pulls figures live from the DfE Explore Education Statistics (EES) public API.

## Run locally

```
pwsh -NoProfile -ExecutionPolicy Bypass -File serve.ps1
```

Then open http://localhost:8891/

## Status

Under construction — see `docs/superpowers/plans/2026-08-27-pupil-characteristics-web-app.md`.
```

- [ ] **Step 9: Start the dev server**

Run (background):

```bash
pwsh -NoProfile -ExecutionPolicy Bypass -File serve.ps1
```

- [ ] **Step 10: Verify the page loads**

In the browser, navigate to `http://localhost:8891/` and read the page text.
Expected: the heading `Pupil Characteristics by Region` and the text `Loading…` are present; HTTP status 200.

- [ ] **Step 11: Commit**

```bash
git add .gitignore serve.ps1 netlify.toml config.js index.html styles.css README.md docs/
git commit -m "chore: scaffold static app, dev server, config, and specs/plan"
```

---

## Task 2: `calc.js` — constants, `deriveGeoLevel`, `canonicalPhase`, test harness

**Files:**
- Create: `calc.js`, `tests.html`, `tests.js`, `tests.main.js`

**Interfaces:**
- Consumes: nothing.
- Produces on `window.PC_CALC`:
  - `CANONICAL_PHASES: string[]` — the 8 phase labels in the Global Constraints order.
  - `PHASE_ALIASES: Record<string,string>` — `{ "State-funded AP school": "State-funded alternative provision" }`.
  - `METRICS: {key:string,label:string}[]` — order: `senEhc`, `senSupport`, `fsmEligible`, `eal`.
  - `deriveGeoLevel(regionSel: string, laSel: string): "NAT"|"REG"|"LA"` — `laSel` truthy and not `"All"` → `"LA"`; else `regionSel` truthy and not `"All"` → `"REG"`; else `"NAT"`.
  - `canonicalPhase(label: string): string` — returns `PHASE_ALIASES[label] || label`.
- Produces on `window` (from `tests.js`): `assert(name, cond, detail?)`, `assertEqual(name, got, want)`, `assertClose(name, got, want, eps?)`, `runTests(fn)`.

- [ ] **Step 1: Write `tests.js` (assertion harness)**

```javascript
(function () {
  var results = [];
  function record(name, pass, detail) { results.push({ name: name, pass: pass, detail: detail || '' }); }

  window.assert = function (name, cond, detail) { record(name, !!cond, detail); };

  window.assertEqual = function (name, got, want) {
    record(name, got === want, 'got ' + JSON.stringify(got) + ' want ' + JSON.stringify(want));
  };

  window.assertClose = function (name, got, want, eps) {
    eps = (eps == null) ? 1e-9 : eps;
    var ok = (typeof got === 'number') && isFinite(got) && Math.abs(got - want) <= eps;
    record(name, ok, 'got ' + got + ' want ' + want + ' eps ' + eps);
  };

  window.runTests = function (fn) {
    try { fn(); } catch (e) { record('SUITE THREW', false, String((e && e.stack) || e)); }
    var failed = results.filter(function (r) { return !r.pass; });
    var lines = results.map(function (r) {
      return (r.pass ? 'PASS' : 'FAIL') + '  ' + r.name + (r.pass ? '' : '  -- ' + r.detail);
    });
    lines.push('');
    lines.push((results.length - failed.length) + ' passed, ' + failed.length + ' failed');
    var pre = document.createElement('pre');
    pre.textContent = lines.join('\n');
    document.body.appendChild(pre);
    document.title = 'TESTS: ' + (results.length - failed.length) + ' passed, ' + failed.length + ' failed';
  };
})();
```

- [ ] **Step 2: Write `tests.html`**

```html
<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>TESTS: pending</title></head>
<body>
  <script src="config.js"></script>
  <script src="calc.js"></script>
  <script src="tests.js"></script>
  <script src="tests.main.js"></script>
</body>
</html>
```

- [ ] **Step 3: Write `tests.main.js` with the failing tests**

```javascript
runTests(function () {
  var C = window.PC_CALC;

  assert('PC_CALC exists', !!C);
  assertEqual('CANONICAL_PHASES length', C.CANONICAL_PHASES.length, 8);
  assertEqual('CANONICAL_PHASES[0]', C.CANONICAL_PHASES[0], 'Independent school');
  assertEqual('CANONICAL_PHASES[2]', C.CANONICAL_PHASES[2], 'State-funded alternative provision');
  assertEqual('CANONICAL_PHASES last', C.CANONICAL_PHASES[7], 'Total');
  assertEqual('METRICS keys', C.METRICS.map(function (m) { return m.key; }).join(','),
    'senEhc,senSupport,fsmEligible,eal');

  assertEqual('deriveGeoLevel none', C.deriveGeoLevel('All', 'All'), 'NAT');
  assertEqual('deriveGeoLevel empty', C.deriveGeoLevel('', ''), 'NAT');
  assertEqual('deriveGeoLevel region', C.deriveGeoLevel('London', 'All'), 'REG');
  assertEqual('deriveGeoLevel la wins', C.deriveGeoLevel('London', 'Camden'), 'LA');
  assertEqual('deriveGeoLevel la only', C.deriveGeoLevel('All', 'Camden'), 'LA');

  assertEqual('canonicalPhase alias', C.canonicalPhase('State-funded AP school'),
    'State-funded alternative provision');
  assertEqual('canonicalPhase identity', C.canonicalPhase('State-funded primary'),
    'State-funded primary');
  assertEqual('canonicalPhase unknown passthrough', C.canonicalPhase('Total'), 'Total');
});
```

- [ ] **Step 4: Run the tests to verify they fail**

Start the dev server if not running (`pwsh -NoProfile -ExecutionPolicy Bypass -File serve.ps1`), then in the browser open `http://localhost:8891/tests.html` and read the page text.
Expected: a `FAIL` line for `PC_CALC exists` (or a `SUITE THREW` line), and the summary shows `0 passed` / non-zero `failed`.

- [ ] **Step 5: Write `calc.js`**

```javascript
(function () {
  var CANONICAL_PHASES = [
    'Independent school',
    'Non-maintained special school',
    'State-funded alternative provision',
    'State-funded nursery',
    'State-funded primary',
    'State-funded secondary',
    'State-funded special school',
    'Total'
  ];

  var PHASE_ALIASES = {
    'State-funded AP school': 'State-funded alternative provision'
  };

  var METRICS = [
    { key: 'senEhc', label: 'SEN: EHC plan (%)' },
    { key: 'senSupport', label: 'SEN: SEN support, no EHC plan (%)' },
    { key: 'fsmEligible', label: 'FSM eligible (%) — performance-table metric' },
    { key: 'eal', label: 'First language other than English (%)' }
  ];

  function isSet(v) { return !!v && v !== 'All'; }

  function deriveGeoLevel(regionSel, laSel) {
    if (isSet(laSel)) { return 'LA'; }
    if (isSet(regionSel)) { return 'REG'; }
    return 'NAT';
  }

  function canonicalPhase(label) {
    return PHASE_ALIASES[label] || label;
  }

  window.PC_CALC = {
    CANONICAL_PHASES: CANONICAL_PHASES,
    PHASE_ALIASES: PHASE_ALIASES,
    METRICS: METRICS,
    deriveGeoLevel: deriveGeoLevel,
    canonicalPhase: canonicalPhase
  };
})();
```

- [ ] **Step 6: Run the tests to verify they pass**

Reload `http://localhost:8891/tests.html` in the browser and read the page text.
Expected: every line starts with `PASS`; summary line reads `13 passed, 0 failed`; `document.title` is `TESTS: 13 passed, 0 failed`.

- [ ] **Step 7: Commit**

```bash
git add calc.js tests.html tests.js tests.main.js
git commit -m "feat: calc.js constants, deriveGeoLevel, canonicalPhase + browser test harness"
```

---

## Task 3: `calc.js` — `computeLangPercent`

**Files:**
- Modify: `calc.js`, `tests.main.js`

**Interfaces:**
- Consumes: `window.PC_CALC` from Task 2.
- Produces on `window.PC_CALC`:
  - `computeLangPercent(counts: { english:number|null, other:number|null, unknown:number|null }): number | null` — returns `other / (english + other + unknown) * 100`; treats `null`/`undefined` addends as `0`; returns `null` if `other` is `null`/`undefined` or the denominator is `0`.

- [ ] **Step 1: Add failing tests to `tests.main.js`**

Add inside the `runTests(function () { … })` body, after the existing assertions:

```javascript
  // computeLangPercent
  assertClose('lang pct herts secondary',
    C.computeLangPercent({ english: 79867, other: 15009, unknown: 513 }),
    15.73451865519085, 1e-9);
  assertClose('lang pct no unknown key',
    C.computeLangPercent({ english: 90, other: 10 }),
    10, 1e-9);
  assertEqual('lang pct zero denom',
    C.computeLangPercent({ english: 0, other: 0, unknown: 0 }), null);
  assertEqual('lang pct missing other',
    C.computeLangPercent({ english: 100, unknown: 5 }), null);
```

- [ ] **Step 2: Run the tests to verify the new ones fail**

Reload `http://localhost:8891/tests.html`. Expected: `FAIL` lines for the four `lang pct …` cases (`computeLangPercent` is not a function); earlier tests still `PASS`.

- [ ] **Step 3: Implement `computeLangPercent` in `calc.js`**

Add the function and export it:

```javascript
  function num(v) { return (typeof v === 'number' && isFinite(v)) ? v : 0; }

  function computeLangPercent(counts) {
    counts = counts || {};
    if (counts.other == null) { return null; }
    var other = num(counts.other);
    var denom = num(counts.english) + other + num(counts.unknown);
    if (denom === 0) { return null; }
    return (other / denom) * 100;
  }
```

Add `computeLangPercent: computeLangPercent` to the `window.PC_CALC = { … }` object.

- [ ] **Step 4: Run the tests to verify they pass**

Reload `http://localhost:8891/tests.html`. Expected: summary `17 passed, 0 failed`.

- [ ] **Step 5: Commit**

```bash
git add calc.js tests.main.js
git commit -m "feat: computeLangPercent (denominator includes first_language Unknown)"
```

---

## Task 4: `calc.js` — `pivotRows` and `assembleTable`

**Files:**
- Modify: `calc.js`, `tests.html`, `tests.main.js`
- Create: `fixtures.js`

**Interfaces:**
- Consumes: `window.PC_CALC` (`canonicalPhase`, `computeLangPercent`, `CANONICAL_PHASES`, `METRICS`).
- **Decoded row shape** (produced by `ees.js` in Task 5; used as `pivotRows` input here):
  ```
  {
    geographicLevel: "NAT" | "REG" | "LA" | string,
    period: "2025/2026",
    filters: { <column>: <label> },     // e.g. { phase_type_grouping: "State-funded secondary",
                                        //        sen_provision: "Education, health and care plan" }
    values:  { <column>: { n: number|null, raw: string } }   // e.g. { pupil_percent: { n: 3.51, raw: "3.51088699954" } }
  }
  ```
- Produces on `window.PC_CALC`:
  - `pivotRows(datasetKey: "sen"|"fsm"|"language", decodedRows: DecodedRow[]): Map<string, Record<string,{n:number|null,raw:string}>>` — keyed by canonical phase label; inner keys are metric keys (`senEhc`/`senSupport` for `sen`, `fsmEligible` for `fsm`, `eal` for `language`).
    - `sen`: for each row, `metricKey` = `senEhc` if `filters.sen_provision === "Education, health and care plan"`, `senSupport` if `filters.sen_provision === "SEN support / SEN without an EHC plan"`, else skip; cell = `values.pupil_percent`.
    - `fsm`: cell `fsmEligible` = `values.pupil_percent`.
    - `language`: group rows by canonical phase; within a group read `values.pupil_count.n` for `filters.first_language` equal to `"First language known or believed to be English"` / `"First language known or believed to be other than English"` / `"Unknown"`; cell `eal` = `{ n: computeLangPercent({english, other, unknown}), raw: String(n or '') }`.
  - `assembleTable(pivots: { sen:Map, fsm:Map, language:Map }): { phase:string, cells:{key:string,n:number|null,raw:string}[] }[]` — one entry per `CANONICAL_PHASES` in order; `cells` has one entry per `METRICS` in order; a missing cell is `{ key, n:null, raw:"n/a" }`; a phase whose four cells are all `n===null` is omitted.

- [ ] **Step 1: Write `fixtures.js` (synthetic decoded rows)**

```javascript
window.PC_FIX = {
  senRows: [
    { geographicLevel: 'LA', period: '2025/2026',
      filters: { phase_type_grouping: 'State-funded secondary', sen_provision: 'Education, health and care plan', hospital_school: 'Total', establishment_type: 'Total' },
      values: { pupil_percent: { n: 3.51088699954, raw: '3.51088699954' } } },
    { geographicLevel: 'LA', period: '2025/2026',
      filters: { phase_type_grouping: 'State-funded secondary', sen_provision: 'SEN support / SEN without an EHC plan', hospital_school: 'Total', establishment_type: 'Total' },
      values: { pupil_percent: { n: 13.50994349453, raw: '13.50994349453' } } },
    { geographicLevel: 'LA', period: '2025/2026',
      filters: { phase_type_grouping: 'Independent school', sen_provision: 'Education, health and care plan', hospital_school: 'Total', establishment_type: 'Total' },
      values: { pupil_percent: { n: 5.1, raw: '5.1' } } },
    { geographicLevel: 'LA', period: '2025/2026',
      filters: { phase_type_grouping: 'Total', sen_provision: 'Total', hospital_school: 'Total', establishment_type: 'Total' },
      values: { pupil_percent: { n: 0, raw: '0' } } }
  ],
  fsmRows: [
    { geographicLevel: 'LA', period: '2025/2026',
      filters: { phase_type_grouping: 'State-funded secondary', fsm_breakdown: 'FSM eligible - performance table metric', fsm_eligibility: 'FSM eligible' },
      values: { pupil_percent: { n: 17.2617965564703, raw: '17.2617965564703' } } },
    { geographicLevel: 'LA', period: '2025/2026',
      filters: { phase_type_grouping: 'State-funded AP school', fsm_breakdown: 'FSM eligible - performance table metric', fsm_eligibility: 'FSM eligible' },
      values: { pupil_percent: { n: 49.1, raw: '49.1' } } }
  ],
  langRows: [
    { geographicLevel: 'LA', period: '2025/2026',
      filters: { phase_type_grouping: 'State-funded secondary', first_language: 'First language known or believed to be English' },
      values: { pupil_count: { n: 79867, raw: '79867' } } },
    { geographicLevel: 'LA', period: '2025/2026',
      filters: { phase_type_grouping: 'State-funded secondary', first_language: 'First language known or believed to be other than English' },
      values: { pupil_count: { n: 15009, raw: '15009' } } },
    { geographicLevel: 'LA', period: '2025/2026',
      filters: { phase_type_grouping: 'State-funded secondary', first_language: 'Unknown' },
      values: { pupil_count: { n: 513, raw: '513' } } }
  ]
};
```

- [ ] **Step 2: Add `fixtures.js` to `tests.html`**

New `tests.html` (add the `fixtures.js` line before `tests.main.js`):

```html
<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>TESTS: pending</title></head>
<body>
  <script src="config.js"></script>
  <script src="calc.js"></script>
  <script src="fixtures.js"></script>
  <script src="tests.js"></script>
  <script src="tests.main.js"></script>
</body>
</html>
```

- [ ] **Step 3: Add failing tests to `tests.main.js`**

Append inside the `runTests` body:

```javascript
  // pivotRows
  var senPivot = C.pivotRows('sen', window.PC_FIX.senRows);
  assertClose('pivot sen EHC secondary', senPivot.get('State-funded secondary').senEhc.n, 3.51088699954, 1e-9);
  assertClose('pivot sen support secondary', senPivot.get('State-funded secondary').senSupport.n, 13.50994349453, 1e-9);
  assert('pivot sen has Independent', senPivot.has('Independent school'));

  var fsmPivot = C.pivotRows('fsm', window.PC_FIX.fsmRows);
  assertClose('pivot fsm secondary', fsmPivot.get('State-funded secondary').fsmEligible.n, 17.2617965564703, 1e-9);
  assert('pivot fsm aliased AP', fsmPivot.has('State-funded alternative provision'));

  var langPivot = C.pivotRows('language', window.PC_FIX.langRows);
  assertClose('pivot lang secondary', langPivot.get('State-funded secondary').eal.n, 15.73451865519085, 1e-7);

  // assembleTable
  var table = C.assembleTable({ sen: senPivot, fsm: fsmPivot, language: langPivot });
  var secondary = table.filter(function (r) { return r.phase === 'State-funded secondary'; })[0];
  assert('table has secondary row', !!secondary);
  assertEqual('secondary cell count', secondary.cells.length, 4);
  assertClose('secondary senEhc cell', secondary.cells[0].n, 3.51088699954, 1e-9);
  assertClose('secondary eal cell', secondary.cells[3].n, 15.73451865519085, 1e-7);
  var nursery = table.filter(function (r) { return r.phase === 'State-funded nursery'; })[0];
  assert('empty phase omitted (nursery)', !nursery);
  var independent = table.filter(function (r) { return r.phase === 'Independent school'; })[0];
  assert('independent row present', !!independent);
  assertEqual('independent fsm cell is n/a', independent.cells[2].raw, 'n/a');
  assertEqual('table rows in canonical order first', table[0].phase, 'Independent school');
```

- [ ] **Step 4: Run the tests to verify the new ones fail**

Reload `http://localhost:8891/tests.html`. Expected: `FAIL`/`SUITE THREW` for the `pivot …` and `table …` cases; earlier tests still `PASS`.

- [ ] **Step 5: Implement `pivotRows` and `assembleTable` in `calc.js`**

```javascript
  var SEN_PROVISION_TO_METRIC = {
    'Education, health and care plan': 'senEhc',
    'SEN support / SEN without an EHC plan': 'senSupport'
  };

  var LANG_KEY = {
    'First language known or believed to be English': 'english',
    'First language known or believed to be other than English': 'other',
    'Unknown': 'unknown'
  };

  function ensure(map, phase) {
    if (!map.has(phase)) { map.set(phase, {}); }
    return map.get(phase);
  }

  function pivotRows(datasetKey, decodedRows) {
    var map = new Map();
    var i, row, phase, cell;

    if (datasetKey === 'sen') {
      for (i = 0; i < decodedRows.length; i++) {
        row = decodedRows[i];
        var metricKey = SEN_PROVISION_TO_METRIC[row.filters.sen_provision];
        if (!metricKey) { continue; }
        phase = canonicalPhase(row.filters.phase_type_grouping);
        ensure(map, phase)[metricKey] = row.values.pupil_percent;
      }
      return map;
    }

    if (datasetKey === 'fsm') {
      for (i = 0; i < decodedRows.length; i++) {
        row = decodedRows[i];
        phase = canonicalPhase(row.filters.phase_type_grouping);
        ensure(map, phase).fsmEligible = row.values.pupil_percent;
      }
      return map;
    }

    if (datasetKey === 'language') {
      var byPhase = {};
      for (i = 0; i < decodedRows.length; i++) {
        row = decodedRows[i];
        phase = canonicalPhase(row.filters.phase_type_grouping);
        var slot = LANG_KEY[row.filters.first_language];
        if (!slot) { continue; }
        if (!byPhase[phase]) { byPhase[phase] = {}; }
        var v = row.values.pupil_count;
        byPhase[phase][slot] = (v && typeof v.n === 'number') ? v.n : null;
      }
      Object.keys(byPhase).forEach(function (p) {
        var counts = byPhase[p];
        var n = computeLangPercent(counts);
        ensure(map, p).eal = { n: n, raw: (n == null ? '' : String(n)) };
      });
      return map;
    }

    return map;
  }

  function assembleTable(pivots) {
    var out = [];
    CANONICAL_PHASES.forEach(function (phase) {
      var cells = METRICS.map(function (m) {
        var src;
        if (m.key === 'senEhc' || m.key === 'senSupport') { src = pivots.sen.get(phase); }
        else if (m.key === 'fsmEligible') { src = pivots.fsm.get(phase); }
        else { src = pivots.language.get(phase); }
        var cell = src && src[m.key];
        if (cell && typeof cell.n === 'number') { return { key: m.key, n: cell.n, raw: cell.raw }; }
        if (cell && cell.n === null) { return { key: m.key, n: null, raw: cell.raw || 'n/a' }; }
        return { key: m.key, n: null, raw: 'n/a' };
      });
      var allEmpty = cells.every(function (c) { return c.n === null; });
      if (!allEmpty) { out.push({ phase: phase, cells: cells }); }
    });
    return out;
  }
```

Add `pivotRows: pivotRows` and `assembleTable: assembleTable` to `window.PC_CALC`.

- [ ] **Step 6: Run the tests to verify they pass**

Reload `http://localhost:8891/tests.html`. Expected: summary `31 passed, 0 failed`.

- [ ] **Step 7: Commit**

```bash
git add calc.js fixtures.js tests.html tests.main.js
git commit -m "feat: pivotRows + assembleTable with synthetic fixtures"
```

---

## Task 5: `ees.js` — pure helpers (`parseValue`, resolvers, `buildQueryBody`, `decodeRows`)

**Files:**
- Create: `ees.js`, `fixtures_raw.js`
- Modify: `tests.html`, `tests.main.js`

**Interfaces:**
- Consumes: `window.PC_CONFIG`.
- **Meta shape** (from `GET {apiBase}/data-sets/{id}/meta`):
  ```
  {
    filters:    [ { id, column, label, options: [ { id, label } ] } ],
    indicators: [ { id, column, label } ],
    geographicLevels: [ { code, label } ],
    locations:  [ { level: { code, label }, options: [ { id, label, code, oldCode } ] } ],
    timePeriods:[ { code, period, label } ]
  }
  ```
- **Query response row shape** (from `POST …/query`): `{ timePeriod: { code, period }, geographicLevel, locations: {…}, filters: { <filterId>: <optionId> }, values: { <indicatorId>: <stringNumber> } }`.
- Produces on `window.PC_EES`:
  - `parseValue(raw: any): { n: number|null, raw: string }` — numeric string/number → `{ n: Number(raw), raw: String(raw) }`; one of `"c"`,`"x"`,`"z"`,`"low"`,`""`,`null`,`undefined` → `{ n: null, raw: String(raw == null ? '' : raw) }`.
  - `resolveFilterOptionId(meta, column: string, label: string): string` — throws `Error` if the column or option label is absent.
  - `resolveIndicatorId(meta, column: string): string` — throws if absent.
  - `resolveLocationId(meta, levelCode: string, label: string): string` — throws if absent.
  - `locationOptions(meta, levelCode: string): {id:string,label:string,code:string}[]` — `[]` if the level is absent.
  - `timePeriodOptions(meta): {period:string,code:string,label:string}[]`.
  - `buildQueryBody(opts): object` where `opts = { eqFilterIds?: string[], inFilterIdGroups?: string[][], location: {level:string,id:string}, timePeriod: {period:string,code:string}, indicatorIds: string[], pageSize?: number }` → `{ criteria: { and: [ …clauses ] }, indicators: opts.indicatorIds, page: 1, pageSize: opts.pageSize || 100 }`. Each `eqFilterIds[i]` → `{ filters: { eq: id } }`; each `inFilterIdGroups[i]` → `{ filters: { in: group } }`; then one `{ locations: { eq: { level, id } } }` and one `{ timePeriods: { eq: { period, code } } }`.
  - `decodeRows(meta, apiJson): DecodedRow[]` — for each `apiJson.results` row: build `filters` by inverting every `{filterId: optionId}` against `meta.filters` to `{ column: optionLabel }`; build `values` by mapping every `{indicatorId: raw}` against `meta.indicators` to `{ column: parseValue(raw) }`; carry `geographicLevel` and `period: row.timePeriod.period`. Unknown ids are skipped.

- [ ] **Step 1: Capture trimmed real fixtures into `fixtures_raw.js`**

Run this in the browser console on any page served from `http://localhost:8891/` (or paste into `smoke` later — it only needs `fetch`). Then paste the returned object as the value of `window.PC_FIXRAW` in a new file `fixtures_raw.js`.

```javascript
(async () => {
  const base = 'https://api.education.gov.uk/statistics/v1';
  const senId = '019df85e-ab00-7458-a4ff-b381997776cb';
  const meta = await fetch(`${base}/data-sets/${senId}/meta`).then(r => r.json());
  // trim meta to what tests need: keep filters (phase_type_grouping, sen_provision,
  // hospital_school, establishment_type), all indicators, NAT+LA locations, timePeriods
  const keepCols = ['phase_type_grouping', 'sen_provision', 'hospital_school', 'establishment_type'];
  const trimmedMeta = {
    filters: meta.filters.filter(f => keepCols.includes(f.column)),
    indicators: meta.indicators,
    geographicLevels: meta.geographicLevels,
    locations: meta.locations
      .filter(l => ['NAT', 'LA'].includes(l.level.code))
      .map(l => ({ level: l.level, options: l.level.code === 'NAT'
        ? l.options
        : l.options.filter(o => /^Hertfordshire$/.test(o.label)) })),
    timePeriods: meta.timePeriods
  };
  const F = {};
  trimmedMeta.filters.forEach(f => { F[f.column] = Object.fromEntries(f.options.map(o => [o.label, o.id])); });
  const ind = c => meta.indicators.find(i => i.column === c).id;
  const laId = meta.locations.find(l => l.level.code === 'LA').options.find(o => /^Hertfordshire$/.test(o.label)).id;
  const body = {
    criteria: { and: [
      { filters: { in: [F.sen_provision['Education, health and care plan'], F.sen_provision['SEN support / SEN without an EHC plan']] } },
      { filters: { eq: F.hospital_school['Total'] } },
      { filters: { eq: F.establishment_type['Total'] } },
      { filters: { eq: F.phase_type_grouping['State-funded secondary'] } },
      { locations: { eq: { level: 'LA', id: laId } } },
      { timePeriods: { eq: { period: '2025/2026', code: 'AY' } } }
    ]},
    indicators: [ind('pupil_percent')], page: 1, pageSize: 10
  };
  const resp = await fetch(`${base}/data-sets/${senId}/query`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json());
  return { trimmedMeta, resp };
})();
```

Write `fixtures_raw.js`:

```javascript
// Captured from the live EES API on <DATE>. Trimmed. Regenerate with the snippet
// in docs/superpowers/plans/2026-08-27-pupil-characteristics-web-app.md Task 5.
window.PC_FIXRAW = {
  senMeta: /* paste trimmedMeta here */,
  senQuery: /* paste resp here */
};
```

- [ ] **Step 2: Add fixtures + `ees.js` to `tests.html`**

```html
<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>TESTS: pending</title></head>
<body>
  <script src="config.js"></script>
  <script src="calc.js"></script>
  <script src="ees.js"></script>
  <script src="fixtures.js"></script>
  <script src="fixtures_raw.js"></script>
  <script src="tests.js"></script>
  <script src="tests.main.js"></script>
</body>
</html>
```

- [ ] **Step 3: Add failing tests to `tests.main.js`**

Append inside `runTests`:

```javascript
  // ees.js pure helpers
  var E = window.PC_EES;
  var M = window.PC_FIXRAW.senMeta;

  assertEqual('parseValue numeric', E.parseValue('3.5').n, 3.5);
  assertEqual('parseValue numeric raw kept', E.parseValue('3.50').raw, '3.50');
  assertEqual('parseValue suppressed c', E.parseValue('c').n, null);
  assertEqual('parseValue null', E.parseValue(null).n, null);

  assert('resolveIndicatorId pupil_percent', typeof E.resolveIndicatorId(M, 'pupil_percent') === 'string');
  assert('resolveFilterOptionId total', typeof E.resolveFilterOptionId(M, 'hospital_school', 'Total') === 'string');
  var threw = false;
  try { E.resolveFilterOptionId(M, 'hospital_school', 'Nope'); } catch (e) { threw = true; }
  assert('resolveFilterOptionId throws on miss', threw);
  assert('resolveLocationId Herts', typeof E.resolveLocationId(M, 'LA', 'Hertfordshire') === 'string');
  assert('locationOptions NAT non-empty', E.locationOptions(M, 'NAT').length >= 1);
  assertEqual('locationOptions unknown level', E.locationOptions(M, 'ZZZ').length, 0);
  assert('timePeriodOptions has 2025/2026',
    E.timePeriodOptions(M).some(function (t) { return t.period === '2025/2026'; }));

  var body = E.buildQueryBody({
    eqFilterIds: ['fA', 'fB'],
    inFilterIdGroups: [['g1', 'g2']],
    location: { level: 'LA', id: 'locX' },
    timePeriod: { period: '2025/2026', code: 'AY' },
    indicatorIds: ['indX'],
    pageSize: 50
  });
  assertEqual('buildQueryBody and-clause count', body.criteria.and.length, 5);
  assertEqual('buildQueryBody eq first', body.criteria.and[0].filters.eq, 'fA');
  assertEqual('buildQueryBody in group', body.criteria.and[2].filters.in.join(','), 'g1,g2');
  assertEqual('buildQueryBody location', body.criteria.and[3].locations.eq.id, 'locX');
  assertEqual('buildQueryBody time', body.criteria.and[4].timePeriods.eq.period, '2025/2026');
  assertEqual('buildQueryBody pageSize', body.pageSize, 50);
  assertEqual('buildQueryBody indicators', body.indicators.join(','), 'indX');

  var decoded = E.decodeRows(M, window.PC_FIXRAW.senQuery);
  assert('decodeRows returns rows', decoded.length >= 2);
  assert('decodeRows has phase label',
    decoded.every(function (r) { return r.filters.phase_type_grouping === 'State-funded secondary'; }));
  assert('decodeRows has both provisions',
    decoded.map(function (r) { return r.filters.sen_provision; }).sort().join('|') ===
    ['Education, health and care plan', 'SEN support / SEN without an EHC plan'].join('|'));
  assert('decodeRows value parsed to number',
    decoded.every(function (r) { return typeof r.values.pupil_percent.n === 'number'; }));
  var ehc = decoded.filter(function (r) { return r.filters.sen_provision === 'Education, health and care plan'; })[0];
  assertClose('decodeRows EHC value', ehc.values.pupil_percent.n, 3.51088699954, 1e-6);
  assertEqual('decodeRows period', ehc.period, '2025/2026');
```

- [ ] **Step 4: Run the tests to verify the new ones fail**

Reload `http://localhost:8891/tests.html`. Expected: `FAIL`/`SUITE THREW` for the `ees.js` cases; Task 2–4 tests still `PASS`.

- [ ] **Step 5: Write `ees.js`**

```javascript
(function () {
  var CFG = window.PC_CONFIG;
  var SUPPRESSED = { 'c': 1, 'x': 1, 'z': 1, 'low': 1, '': 1 };

  function parseValue(raw) {
    if (raw == null) { return { n: null, raw: '' }; }
    var s = String(raw);
    if (Object.prototype.hasOwnProperty.call(SUPPRESSED, s.toLowerCase())) { return { n: null, raw: s }; }
    var n = Number(s);
    return isFinite(n) ? { n: n, raw: s } : { n: null, raw: s };
  }

  function findFilter(meta, column) {
    var f = (meta.filters || []).filter(function (x) { return x.column === column; })[0];
    if (!f) { throw new Error('meta: no filter column "' + column + '"'); }
    return f;
  }

  function resolveFilterOptionId(meta, column, label) {
    var f = findFilter(meta, column);
    var o = (f.options || []).filter(function (x) { return x.label === label; })[0];
    if (!o) { throw new Error('meta: filter "' + column + '" has no option "' + label + '"'); }
    return o.id;
  }

  function resolveIndicatorId(meta, column) {
    var i = (meta.indicators || []).filter(function (x) { return x.column === column; })[0];
    if (!i) { throw new Error('meta: no indicator column "' + column + '"'); }
    return i.id;
  }

  function levelGroup(meta, levelCode) {
    return (meta.locations || []).filter(function (l) { return l.level && l.level.code === levelCode; })[0];
  }

  function locationOptions(meta, levelCode) {
    var g = levelGroup(meta, levelCode);
    return g ? (g.options || []).map(function (o) { return { id: o.id, label: o.label, code: o.code }; }) : [];
  }

  function resolveLocationId(meta, levelCode, label) {
    var g = levelGroup(meta, levelCode);
    if (!g) { throw new Error('meta: no location level "' + levelCode + '"'); }
    var o = (g.options || []).filter(function (x) { return x.label === label; })[0];
    if (!o) { throw new Error('meta: level "' + levelCode + '" has no location "' + label + '"'); }
    return o.id;
  }

  function timePeriodOptions(meta) {
    return (meta.timePeriods || []).map(function (t) { return { period: t.period, code: t.code, label: t.label }; });
  }

  function buildQueryBody(opts) {
    var and = [];
    (opts.eqFilterIds || []).forEach(function (id) { and.push({ filters: { eq: id } }); });
    (opts.inFilterIdGroups || []).forEach(function (group) { and.push({ filters: { in: group } }); });
    and.push({ locations: { eq: { level: opts.location.level, id: opts.location.id } } });
    and.push({ timePeriods: { eq: { period: opts.timePeriod.period, code: opts.timePeriod.code } } });
    return { criteria: { and: and }, indicators: opts.indicatorIds, page: 1, pageSize: opts.pageSize || 100 };
  }

  function decodeRows(meta, apiJson) {
    var optionIdToColLabel = {};
    (meta.filters || []).forEach(function (f) {
      (f.options || []).forEach(function (o) { optionIdToColLabel[o.id] = { column: f.column, label: o.label }; });
    });
    var indIdToCol = {};
    (meta.indicators || []).forEach(function (i) { indIdToCol[i.id] = i.column; });

    return (apiJson.results || []).map(function (row) {
      var filters = {};
      Object.keys(row.filters || {}).forEach(function (fid) {
        var hit = optionIdToColLabel[row.filters[fid]];
        if (hit) { filters[hit.column] = hit.label; }
      });
      var values = {};
      Object.keys(row.values || {}).forEach(function (iid) {
        var col = indIdToCol[iid];
        if (col) { values[col] = parseValue(row.values[iid]); }
      });
      return {
        geographicLevel: row.geographicLevel,
        period: row.timePeriod && row.timePeriod.period,
        filters: filters,
        values: values
      };
    });
  }

  window.PC_EES = {
    parseValue: parseValue,
    resolveFilterOptionId: resolveFilterOptionId,
    resolveIndicatorId: resolveIndicatorId,
    resolveLocationId: resolveLocationId,
    locationOptions: locationOptions,
    timePeriodOptions: timePeriodOptions,
    buildQueryBody: buildQueryBody,
    decodeRows: decodeRows,
    _cfg: CFG
  };
})();
```

- [ ] **Step 6: Run the tests to verify they pass**

Reload `http://localhost:8891/tests.html`. Expected: summary `55 passed, 0 failed` (exact count may differ if you added/removed asserts — the requirement is `0 failed`).

- [ ] **Step 7: Commit**

```bash
git add ees.js fixtures_raw.js tests.html tests.main.js
git commit -m "feat: ees.js pure helpers (parseValue, resolvers, buildQueryBody, decodeRows)"
```

---

## Task 6: `ees.js` — network functions (`loadMeta`, `loadAllMeta`, `runQuery`) + live smoke test

**Files:**
- Modify: `ees.js`
- Create: `smoke.html`, `smoke.js`

**Interfaces:**
- Consumes: `window.PC_CONFIG`, everything from Task 5.
- Produces on `window.PC_EES`:
  - `async loadMeta(datasetId: string): Promise<Meta>` — `GET {apiBase}/data-sets/{datasetId}/meta`. On success caches in memory and in `sessionStorage` under `pc_meta_<datasetId>`. On a later call returns the cached copy (memory first, then `sessionStorage`). Throws `Error` with status text on non-2xx.
  - `async loadAllMeta(): Promise<{sen:Meta, fsm:Meta, language:Meta}>` — `loadMeta` for each `PC_CONFIG.datasets` entry, in parallel.
  - `async runQuery(datasetId: string, body: object): Promise<ApiJson>` — `POST {apiBase}/data-sets/{datasetId}/query` with `Content-Type: application/json`. Throws `Error` (including any `apiJson.errors` detail) on non-2xx.

- [ ] **Step 1: Add the network functions to `ees.js`**

Insert before the `window.PC_EES = { … }` assignment, then add the three names to that object:

```javascript
  var META_MEM = {};

  function cacheGet(id) {
    if (META_MEM[id]) { return META_MEM[id]; }
    try {
      var s = window.sessionStorage.getItem('pc_meta_' + id);
      if (s) { META_MEM[id] = JSON.parse(s); return META_MEM[id]; }
    } catch (e) { /* sessionStorage unavailable */ }
    return null;
  }

  function cacheSet(id, meta) {
    META_MEM[id] = meta;
    try { window.sessionStorage.setItem('pc_meta_' + id, JSON.stringify(meta)); } catch (e) { /* ignore */ }
  }

  function loadMeta(datasetId) {
    var hit = cacheGet(datasetId);
    if (hit) { return Promise.resolve(hit); }
    return fetch(CFG.apiBase + '/data-sets/' + datasetId + '/meta').then(function (r) {
      if (!r.ok) { throw new Error('meta ' + datasetId + ': HTTP ' + r.status); }
      return r.json();
    }).then(function (meta) { cacheSet(datasetId, meta); return meta; });
  }

  function loadAllMeta() {
    var d = CFG.datasets;
    return Promise.all([loadMeta(d.sen), loadMeta(d.fsm), loadMeta(d.language)]).then(function (a) {
      return { sen: a[0], fsm: a[1], language: a[2] };
    });
  }

  function runQuery(datasetId, body) {
    return fetch(CFG.apiBase + '/data-sets/' + datasetId + '/query', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).then(function (r) {
      return r.json().then(function (j) {
        if (!r.ok) {
          var detail = (j && j.errors) ? JSON.stringify(j.errors) : ('HTTP ' + r.status);
          throw new Error('query ' + datasetId + ': ' + detail);
        }
        return j;
      });
    });
  }
```

- [ ] **Step 2: Write `smoke.js`**

```javascript
(async function () {
  var out = [];
  function log(msg) { out.push(msg); document.getElementById('out').textContent = out.join('\n'); }
  try {
    var E = window.PC_EES;
    var C = window.PC_CONFIG;
    var metas = await E.loadAllMeta();
    log('loadAllMeta OK: sen filters=' + metas.sen.filters.length +
        ' fsm filters=' + metas.fsm.filters.length +
        ' language filters=' + metas.language.filters.length);

    var natLabel = E.locationOptions(metas.sen, 'NAT')[0].label;
    log('NAT location label = "' + natLabel + '"');

    var body = E.buildQueryBody({
      eqFilterIds: [
        E.resolveFilterOptionId(metas.sen, 'hospital_school', 'Total'),
        E.resolveFilterOptionId(metas.sen, 'establishment_type', 'Total'),
        E.resolveFilterOptionId(metas.sen, 'phase_type_grouping', 'State-funded secondary'),
        E.resolveFilterOptionId(metas.sen, 'sen_provision', 'Education, health and care plan')
      ],
      location: { level: 'NAT', id: E.locationOptions(metas.sen, 'NAT')[0].id },
      timePeriod: { period: '2025/2026', code: 'AY' },
      indicatorIds: [E.resolveIndicatorId(metas.sen, 'pupil_percent')],
      pageSize: 5
    });
    var j = await E.runQuery(C.datasets.sen, body);
    var rows = E.decodeRows(metas.sen, j);
    log('SEN query OK: ' + rows.length + ' row(s); national secondary EHC % = ' +
        (rows[0] && rows[0].values.pupil_percent.n));
    log('SMOKE PASS');
  } catch (e) {
    log('SMOKE FAIL: ' + (e && e.stack || e));
  }
})();
```

- [ ] **Step 3: Write `smoke.html`**

```html
<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>smoke</title></head>
<body>
  <pre id="out">running…</pre>
  <script src="config.js"></script>
  <script src="calc.js"></script>
  <script src="ees.js"></script>
  <script src="smoke.js"></script>
</body>
</html>
```

- [ ] **Step 4: Run the smoke test against the live API**

Ensure the dev server is running. In the browser open `http://localhost:8891/smoke.html` and read the page text.
Expected: lines `loadAllMeta OK: …`, `NAT location label = "England"` (record the actual label — Task 8 relies on it), `SEN query OK: 1 row(s); national secondary EHC % = 3.5253…`, and a final `SMOKE PASS`. No `SMOKE FAIL`.

- [ ] **Step 5: Confirm the full browser test suite still passes**

Reload `http://localhost:8891/tests.html`. Expected: `0 failed`.

- [ ] **Step 6: Commit**

```bash
git add ees.js smoke.html smoke.js
git commit -m "feat: ees.js network layer (loadMeta cache, loadAllMeta, runQuery) + live smoke test"
```

---

## Task 7: `regions.js` — static region → LA lookup

**Files:**
- Create: `regions.js`
- Modify: `tests.html`, `tests.main.js`

**Interfaces:**
- Consumes: nothing.
- Produces on `window.PC_REGIONS`:
  - `REGIONS: string[]` — the 9 region names in this order: `North East`, `North West`, `Yorkshire and The Humber`, `East Midlands`, `West Midlands`, `East of England`, `London`, `South East`, `South West`.
  - `REGION_TO_LAS: Record<string, string[]>` — region name → array of LA names, each name exactly as it appears in EES location metadata.

Source: derived from `sen_phase_type_api.csv` (DfE EES, academic year 2025/26, `geographic_level = Local authority`). 153 LAs total.

- [ ] **Step 1: Write `regions.js`**

```javascript
window.PC_REGIONS = {
  REGIONS: [
    'North East', 'North West', 'Yorkshire and The Humber', 'East Midlands',
    'West Midlands', 'East of England', 'London', 'South East', 'South West'
  ],
  REGION_TO_LAS: {
    'North East': [
      'County Durham', 'Darlington', 'Gateshead', 'Hartlepool', 'Middlesbrough',
      'Newcastle upon Tyne', 'North Tyneside', 'Northumberland', 'Redcar and Cleveland',
      'South Tyneside', 'Stockton-on-Tees', 'Sunderland'
    ],
    'North West': [
      'Blackburn with Darwen', 'Blackpool', 'Bolton', 'Bury', 'Cheshire East',
      'Cheshire West and Chester', 'Cumberland', 'Halton', 'Knowsley', 'Lancashire',
      'Liverpool', 'Manchester', 'Oldham', 'Rochdale', 'Salford', 'Sefton', 'St. Helens',
      'Stockport', 'Tameside', 'Trafford', 'Warrington', 'Westmorland and Furness',
      'Wigan', 'Wirral'
    ],
    'Yorkshire and The Humber': [
      'Barnsley', 'Bradford', 'Calderdale', 'Doncaster', 'East Riding of Yorkshire',
      'Kingston upon Hull, City of', 'Kirklees', 'Leeds', 'North East Lincolnshire',
      'North Lincolnshire', 'North Yorkshire', 'Rotherham', 'Sheffield', 'Wakefield', 'York'
    ],
    'East Midlands': [
      'Derby', 'Derbyshire', 'Leicester', 'Leicestershire', 'Lincolnshire',
      'North Northamptonshire', 'Nottingham', 'Nottinghamshire', 'Rutland',
      'West Northamptonshire'
    ],
    'West Midlands': [
      'Birmingham', 'Coventry', 'Dudley', 'Herefordshire, County of', 'Sandwell',
      'Shropshire', 'Solihull', 'Staffordshire', 'Stoke-on-Trent', 'Telford and Wrekin',
      'Walsall', 'Warwickshire', 'Wolverhampton', 'Worcestershire'
    ],
    'East of England': [
      'Bedford', 'Cambridgeshire', 'Central Bedfordshire', 'Essex', 'Hertfordshire',
      'Luton', 'Norfolk', 'Peterborough', 'Southend-on-Sea', 'Suffolk', 'Thurrock'
    ],
    'London': [
      'Barking and Dagenham', 'Barnet', 'Bexley', 'Brent', 'Bromley', 'Camden',
      'City of London', 'Croydon', 'Ealing', 'Enfield', 'Greenwich', 'Hackney',
      'Hammersmith and Fulham', 'Haringey', 'Harrow', 'Havering', 'Hillingdon', 'Hounslow',
      'Islington', 'Kensington and Chelsea', 'Kingston upon Thames', 'Lambeth', 'Lewisham',
      'Merton', 'Newham', 'Redbridge', 'Richmond upon Thames', 'Southwark', 'Sutton',
      'Tower Hamlets', 'Waltham Forest', 'Wandsworth', 'Westminster'
    ],
    'South East': [
      'Bracknell Forest', 'Brighton and Hove', 'Buckinghamshire', 'East Sussex',
      'Hampshire', 'Isle of Wight', 'Kent', 'Medway', 'Milton Keynes', 'Oxfordshire',
      'Portsmouth', 'Reading', 'Slough', 'Southampton', 'Surrey', 'West Berkshire',
      'West Sussex', 'Windsor and Maidenhead', 'Wokingham'
    ],
    'South West': [
      'Bath and North East Somerset', 'Bournemouth, Christchurch and Poole',
      'Bristol, City of', 'Cornwall', 'Devon', 'Dorset', 'Gloucestershire',
      'Isles of Scilly', 'North Somerset', 'Plymouth', 'Somerset', 'South Gloucestershire',
      'Swindon', 'Torbay', 'Wiltshire'
    ]
  }
};
```

- [ ] **Step 2: Add `regions.js` to `tests.html`**

```html
<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>TESTS: pending</title></head>
<body>
  <script src="config.js"></script>
  <script src="calc.js"></script>
  <script src="regions.js"></script>
  <script src="ees.js"></script>
  <script src="fixtures.js"></script>
  <script src="fixtures_raw.js"></script>
  <script src="tests.js"></script>
  <script src="tests.main.js"></script>
</body>
</html>
```

- [ ] **Step 3: Add failing tests to `tests.main.js`**

Append inside `runTests`:

```javascript
  // regions.js
  var R = window.PC_REGIONS;
  assertEqual('REGIONS length', R.REGIONS.length, 9);
  assertEqual('REGIONS[6]', R.REGIONS[6], 'London');
  var total = R.REGIONS.reduce(function (acc, r) { return acc + R.REGION_TO_LAS[r].length; }, 0);
  assertEqual('total LA count', total, 153);
  assertEqual('London LA count', R.REGION_TO_LAS['London'].length, 33);
  assert('Hertfordshire in East of England',
    R.REGION_TO_LAS['East of England'].indexOf('Hertfordshire') !== -1);
  assert('every region has a non-empty LA array',
    R.REGIONS.every(function (r) {
      return Array.isArray(R.REGION_TO_LAS[r]) && R.REGION_TO_LAS[r].length > 0 &&
        R.REGION_TO_LAS[r].every(function (n) { return typeof n === 'string' && n.length > 0; });
    }));
  var flat = [];
  R.REGIONS.forEach(function (r) { flat = flat.concat(R.REGION_TO_LAS[r]); });
  assertEqual('no duplicate LA names', flat.length, new Set(flat).size);
```

- [ ] **Step 4: Run the tests to verify the new ones fail**

Reload `http://localhost:8891/tests.html`. Expected: `FAIL`/`SUITE THREW` for the `regions.js` cases if `regions.js` wasn't loaded yet, otherwise they pass immediately — in which case still confirm `0 failed` and skip to Step 6.

- [ ] **Step 5: (only if Step 4 showed failures) fix `regions.js`**

Correct any count or spelling mismatch flagged by the assertions, then reload.

- [ ] **Step 6: Cross-check LA names against live location metadata**

In the browser console on `http://localhost:8891/smoke.html` (after it has run), execute:

```javascript
(async () => {
  const E = window.PC_EES, R = window.PC_REGIONS;
  const meta = await E.loadMeta(window.PC_CONFIG.datasets.sen);
  const apiLA = new Set(E.locationOptions(meta, 'LA').map(o => o.label));
  const mine = [];
  R.REGIONS.forEach(r => R.REGION_TO_LAS[r].forEach(n => mine.push(n)));
  return {
    missingFromApi: mine.filter(n => !apiLA.has(n)),
    inApiNotMapped: [...apiLA].filter(n => !mine.includes(n))
  };
})();
```

Expected: `missingFromApi` is `[]`. If not, correct those names in `regions.js` to match the API labels exactly and re-run. `inApiNotMapped` may list a small number of abolished/aggregate entries (e.g. `Cumbria`, `Bournemouth`, `Poole`, `Northamptonshire`) — that is acceptable; they are historical and not offered in the current-year selector.

- [ ] **Step 7: Commit**

```bash
git add regions.js tests.html tests.main.js
git commit -m "feat: regions.js static region-to-LA lookup (153 LAs, EES 2025/26 labels)"
```

---

## Task 8: `app.js` + `index.html` + `styles.css` — wire up, render, banner, debounce

**Files:**
- Create: `app.js`
- Modify: `index.html`, `styles.css`

**Interfaces:**
- Consumes: `window.PC_CONFIG`, `window.PC_CALC`, `window.PC_EES`, `window.PC_REGIONS`.
- Produces on `window.PC_APP`:
  - `STATE: { metas: {sen,fsm,language}|null, year: {period,code}|null, region: string, la: string, lastTable: Row[]|null, seq: number }` where `Row = { phase:string, cells:{key:string,n:number|null,raw:string}[] }`.
  - `init(): void` — called on `DOMContentLoaded`. Loads all meta, populates the three selectors, wires `change` listeners, then calls `refresh()`.
  - `regionLAOptions(region: string): string[]` — `region === 'All'` → every LA name across all regions, sorted; else `PC_REGIONS.REGION_TO_LAS[region]` sorted.
  - `currentLocation(meta): { level:string, id:string }` — `level` from `PC_CALC.deriveGeoLevel(STATE.region, STATE.la)`; `id` via `PC_EES.resolveLocationId(meta, level, label)` where `label` is `STATE.la` for `LA`, `STATE.region` for `REG`, or `PC_EES.locationOptions(meta,'NAT')[0].label` for `NAT`.
  - `async refresh(): Promise<void>` — increments `STATE.seq`; builds and runs the three queries in parallel; if `STATE.seq` changed while awaiting, discards the result; else decodes, pivots, `assembleTable`, stores `STATE.lastTable`, calls `renderTable`. On any throw, calls `showBanner` and leaves the previous table on screen.
  - `renderTable(rows: Row[]): void` — fills `#results`.
  - `showBanner(msg: string): void`, `clearBanner(): void`.

- [ ] **Step 1: Write `app.js`**

```javascript
(function () {
  var CFG = window.PC_CONFIG;
  var CALC = window.PC_CALC;
  var EES = window.PC_EES;
  var REG = window.PC_REGIONS;

  var STATE = {
    metas: null,
    year: null,
    region: 'All',
    la: 'All',
    lastTable: null,
    seq: 0
  };

  function el(id) { return document.getElementById(id); }

  function showBanner(msg) {
    var b = el('banner');
    b.textContent = msg;
    b.hidden = false;
  }
  function clearBanner() {
    var b = el('banner');
    b.textContent = '';
    b.hidden = true;
  }

  function regionLAOptions(region) {
    var names;
    if (region === 'All') {
      names = [];
      REG.REGIONS.forEach(function (r) { names = names.concat(REG.REGION_TO_LAS[r]); });
    } else {
      names = (REG.REGION_TO_LAS[region] || []).slice();
    }
    return names.sort();
  }

  function fillSelect(sel, options, selectedValue) {
    sel.innerHTML = '';
    options.forEach(function (opt) {
      var o = document.createElement('option');
      o.value = opt.value;
      o.textContent = opt.label;
      if (opt.value === selectedValue) { o.selected = true; }
      sel.appendChild(o);
    });
  }

  function populateSelectors() {
    var years = EES.timePeriodOptions(STATE.metas.sen).slice().sort(function (a, b) {
      return a.period < b.period ? 1 : -1;
    });
    STATE.year = { period: years[0].period, code: years[0].code };
    fillSelect(el('year'), years.map(function (y) {
      return { value: y.period + '|' + y.code, label: y.label || y.period };
    }), years[0].period + '|' + years[0].code);

    fillSelect(el('region'),
      [{ value: 'All', label: 'All (England)' }].concat(REG.REGIONS.map(function (r) {
        return { value: r, label: r };
      })), 'All');

    refreshLASelect();
  }

  function refreshLASelect() {
    fillSelect(el('la'),
      [{ value: 'All', label: 'All' }].concat(regionLAOptions(STATE.region).map(function (n) {
        return { value: n, label: n };
      })),
      STATE.la);
  }

  function currentLocation(meta) {
    var level = CALC.deriveGeoLevel(STATE.region, STATE.la);
    var label;
    if (level === 'LA') { label = STATE.la; }
    else if (level === 'REG') { label = STATE.region; }
    else { label = EES.locationOptions(meta, 'NAT')[0].label; }
    return { level: level, id: EES.resolveLocationId(meta, level, label) };
  }

  // returns every option id for a filter column (used for "all phases" in one query)
  function findFilter(meta, column) {
    var f = meta.filters.filter(function (x) { return x.column === column; })[0];
    return f ? f.options.map(function (o) { return o.id; }) : [];
  }

  function senBody(meta) {
    return EES.buildQueryBody({
      eqFilterIds: [
        EES.resolveFilterOptionId(meta, 'hospital_school', 'Total'),
        EES.resolveFilterOptionId(meta, 'establishment_type', 'Total')
      ],
      inFilterIdGroups: [
        [
          EES.resolveFilterOptionId(meta, 'sen_provision', 'Education, health and care plan'),
          EES.resolveFilterOptionId(meta, 'sen_provision', 'SEN support / SEN without an EHC plan')
        ],
        findFilter(meta, 'phase_type_grouping')
      ],
      location: currentLocation(meta),
      timePeriod: STATE.year,
      indicatorIds: [EES.resolveIndicatorId(meta, 'pupil_percent')]
    });
  }

  function fsmBody(meta) {
    return EES.buildQueryBody({
      eqFilterIds: [
        EES.resolveFilterOptionId(meta, 'fsm_breakdown', 'FSM eligible - performance table metric'),
        EES.resolveFilterOptionId(meta, 'fsm_eligibility', 'FSM eligible')
      ],
      inFilterIdGroups: [findFilter(meta, 'phase_type_grouping')],
      location: currentLocation(meta),
      timePeriod: STATE.year,
      indicatorIds: [EES.resolveIndicatorId(meta, 'pupil_percent')]
    });
  }

  function languageBody(meta) {
    var totals = ['academy_flag', 'denomination', 'admissions_policy',
      'sex_of_school_description', 'urban_rural', 'type_of_establishment']
      .map(function (c) { return EES.resolveFilterOptionId(meta, c, 'Total'); });
    return EES.buildQueryBody({
      eqFilterIds: totals,
      inFilterIdGroups: [findFilter(meta, 'phase_type_grouping')],
      location: currentLocation(meta),
      timePeriod: STATE.year,
      indicatorIds: [EES.resolveIndicatorId(meta, 'pupil_count')]
    });
  }

  function refresh() {
    var mySeq = ++STATE.seq;
    clearBanner();
    var m = STATE.metas;
    return Promise.all([
      EES.runQuery(CFG.datasets.sen, senBody(m.sen)),
      EES.runQuery(CFG.datasets.fsm, fsmBody(m.fsm)),
      EES.runQuery(CFG.datasets.language, languageBody(m.language))
    ]).then(function (res) {
      if (mySeq !== STATE.seq) { return; }
      var pivots = {
        sen: CALC.pivotRows('sen', EES.decodeRows(m.sen, res[0])),
        fsm: CALC.pivotRows('fsm', EES.decodeRows(m.fsm, res[1])),
        language: CALC.pivotRows('language', EES.decodeRows(m.language, res[2]))
      };
      STATE.lastTable = CALC.assembleTable(pivots);
      renderTable(STATE.lastTable);
    }).catch(function (e) {
      if (mySeq !== STATE.seq) { return; }
      showBanner('Couldn’t load data from the DfE statistics API — ' + (e && e.message || e) + '. Showing the last result.');
    });
  }

  function fmtCell(cell) {
    if (typeof cell.n === 'number') { return cell.n.toFixed(1) + '%'; }
    return cell.raw || 'n/a';
  }

  function renderTable(rows) {
    var host = el('results');
    if (!rows || rows.length === 0) {
      host.innerHTML = '<p>No data reported for this selection.</p>';
      return;
    }
    var head = '<thead><tr><th>Phase type</th>' +
      CALC.METRICS.map(function (mm) { return '<th>' + mm.label + '</th>'; }).join('') +
      '</tr></thead>';
    var body = '<tbody>' + rows.map(function (r) {
      return '<tr><th scope="row">' + r.phase + '</th>' +
        r.cells.map(function (c) {
          var full = (typeof c.n === 'number') ? ' title="' + c.raw + '"' : '';
          return '<td' + full + '>' + fmtCell(c) + '</td>';
        }).join('') + '</tr>';
    }).join('') + '</tbody>';
    host.innerHTML = '<table>' + head + body + '</table>';
  }

  var debounceTimer = null;
  function debouncedRefresh() {
    if (debounceTimer) { clearTimeout(debounceTimer); }
    debounceTimer = setTimeout(refresh, 250);
  }

  function wire() {
    el('year').addEventListener('change', function (e) {
      var parts = e.target.value.split('|');
      STATE.year = { period: parts[0], code: parts[1] };
      debouncedRefresh();
    });
    el('region').addEventListener('change', function (e) {
      STATE.region = e.target.value;
      STATE.la = 'All';
      refreshLASelect();
      debouncedRefresh();
    });
    el('la').addEventListener('change', function (e) {
      STATE.la = e.target.value;
      debouncedRefresh();
    });
  }

  function init() {
    var boot = el('boot');
    EES.loadAllMeta().then(function (metas) {
      STATE.metas = metas;
      populateSelectors();
      wire();
      if (boot) { boot.hidden = true; }
      return refresh();
    }).catch(function (e) {
      if (boot) { boot.textContent = 'Failed to start: ' + (e && e.message || e); }
    });
  }

  window.PC_APP = {
    STATE: STATE,
    init: init,
    regionLAOptions: regionLAOptions,
    currentLocation: currentLocation,
    refresh: refresh,
    renderTable: renderTable,
    showBanner: showBanner,
    clearBanner: clearBanner
  };
})();
```

- [ ] **Step 2: Rewrite `index.html`**

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Pupil Characteristics by Region</title>
  <link rel="stylesheet" href="styles.css">
</head>
<body>
  <h1>Pupil Characteristics by Region</h1>
  <p class="src">Live data from the DfE <a href="https://explore-education-statistics.service.gov.uk/" rel="noopener">Explore Education Statistics</a> API.</p>

  <div id="banner" class="banner" role="status" hidden></div>

  <form id="filters" class="filters" autocomplete="off">
    <label>Academic year <select id="year"></select></label>
    <label>Region <select id="region"></select></label>
    <label>Local authority <select id="la"></select></label>
  </form>

  <p id="boot">Loading…</p>
  <div id="results"></div>

  <p class="note">
    Percentages are the published values, except “first language other than English”,
    which is computed as pupils with a first language other than English divided by all
    pupils (English + other + unknown). A phase type with no published data for the
    current selection is shown as <code>n/a</code> or omitted.
  </p>

  <script src="config.js"></script>
  <script src="calc.js"></script>
  <script src="regions.js"></script>
  <script src="ees.js"></script>
  <script src="app.js"></script>
  <script>
    document.addEventListener('DOMContentLoaded', function () {
      window.PC_APP.init();
    });
  </script>
</body>
</html>
```

- [ ] **Step 3: Rewrite `styles.css`**

```css
:root { font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color-scheme: light dark; }
body { margin: 2rem; max-width: 60rem; color: #1a1a1a; }
h1 { font-size: 1.4rem; margin-bottom: 0.25rem; }
.src { margin-top: 0; color: #555; font-size: 0.9rem; }
.filters { display: flex; flex-wrap: wrap; gap: 1rem; margin: 1rem 0; }
.filters label { display: flex; flex-direction: column; font-size: 0.85rem; gap: 0.25rem; }
.filters select { font-size: 1rem; padding: 0.3rem; min-width: 14rem; }
.banner { background: #fff3cd; border: 1px solid #ffe69c; padding: 0.6rem 0.8rem; border-radius: 4px; margin-bottom: 1rem; }
table { border-collapse: collapse; width: 100%; margin-top: 0.5rem; }
th, td { border: 1px solid #ccc; padding: 0.4rem 0.6rem; text-align: right; }
thead th, tbody th[scope="row"] { text-align: left; background: #f4f4f4; }
tbody th[scope="row"] { font-weight: 600; }
.note { color: #555; font-size: 0.85rem; margin-top: 1rem; }
code { background: #eee; padding: 0 0.2rem; }
@media (prefers-color-scheme: dark) {
  body { color: #eee; }
  .src, .note { color: #aaa; }
  thead th, tbody th[scope="row"] { background: #333; }
  th, td { border-color: #555; }
  .banner { background: #4a3f1e; border-color: #6b5a26; }
  code { background: #333; }
}
```

- [ ] **Step 4: Verify the app end-to-end in the browser**

Ensure the dev server is running. In the browser open `http://localhost:8891/` and:
1. Read the page — a table with a `Phase type` column and four metric columns should render for the default National view; the `Loading…` text is gone; no banner.
2. In the console, set the selection to Hertfordshire and re-run, then read the assembled table:

```javascript
(async () => {
  const A = window.PC_APP;
  A.STATE.region = 'East of England';
  A.STATE.la = 'Hertfordshire';
  await A.refresh();
  const row = A.STATE.lastTable.find(r => r.phase === 'State-funded secondary');
  return row.cells.map(c => [c.key, c.n]);
})();
```

Expected result (order `senEhc`, `senSupport`, `fsmEligible`, `eal`):
`[["senEhc", ~3.5109], ["senSupport", ~13.5099], ["fsmEligible", ~17.2618], ["eal", ~15.7345]]`
(each within 0.01 of the Global Constraints gold values).

- [ ] **Step 5: Verify selector interaction**

In the browser: change Region to `London` and confirm the LA select repopulates with London boroughs and the table re-renders; set LA back to `All` and confirm the table shows the regional figures; set Region to `All (England)` and confirm national figures return.

- [ ] **Step 6: Confirm the test suite still passes**

Reload `http://localhost:8891/tests.html`. Expected: `0 failed`.

- [ ] **Step 7: Commit**

```bash
git add app.js index.html styles.css
git commit -m "feat: app.js wiring, table render, banner, debounce; final index.html and styles"
```

---

## Task 9: Finalise README and set up hosting

**Files:**
- Modify: `README.md`

**Interfaces:**
- Consumes: the finished app.
- Produces: complete operator documentation; a GitHub repo and Netlify site (created with the user).

- [ ] **Step 1: Rewrite `README.md`**

```markdown
# Pupil Characteristics by Region

A no-build static web app that reproduces the `Pupil characteristics by Region`
Excel workbook. It pulls SEN, free-school-meal and first-language figures **live**
from the DfE [Explore Education Statistics](https://explore-education-statistics.service.gov.uk/)
public API, for a chosen academic year and geography (National / Region / Local
authority).

## Run locally

```
pwsh -NoProfile -ExecutionPolicy Bypass -File serve.ps1
```

Open http://localhost:8891/ — the app calls the EES API directly from the browser
(CORS is enabled on the API).

## Tests

Open http://localhost:8891/tests.html — pure functions in `calc.js` and `ees.js`
are checked with an in-page assertion harness. Green when the last line reads
`… 0 failed`. `smoke.html` runs one live query end-to-end.

## How it works

| File | Role |
|---|---|
| `config.js` | API base URL + the three EES dataset IDs |
| `ees.js` | the only file that calls the API: meta load + cache, query, decode |
| `calc.js` | pure logic: geo-level derivation, phase-label mapping, pivot, table assembly |
| `regions.js` | static region → local-authority lookup |
| `app.js` | selectors → queries → table render |

Three `POST /data-sets/{id}/query` calls populate one table render (SEN, FSM,
first language). Meta responses are cached in `sessionStorage`.

### The four metrics

| Column | Source | Definition |
|---|---|---|
| SEN: EHC plan | SEN dataset | `pupil_percent`, `sen_provision = Education, health and care plan`, `hospital_school = Total`, `establishment_type = Total` |
| SEN: SEN support | SEN dataset | as above, `sen_provision = SEN support / SEN without an EHC plan` |
| FSM eligible | FSM dataset | `pupil_percent`, `fsm_breakdown = FSM eligible - performance table metric`, `fsm_eligibility = FSM eligible` |
| First language other than English | first-language dataset | computed: `other ÷ (English + other + Unknown) × 100` (the dataset has no percentage indicator); all school-characteristic dimensions pinned to `Total` |

## Refreshing dataset IDs

DfE occasionally republishes datasets under new IDs. To update:

1. `GET https://api.education.gov.uk/statistics/v1/publications/f657afb4-8f4a-427d-a683-15f11a2aefb5/data-sets`
   (SEN) and `.../publications/a91d9e05-be82-474c-85ae-4913158406d0/data-sets`
   (Schools, pupils and their characteristics).
2. Find the datasets titled like *"Pupils in all schools, by type of SEN provision"*,
   *"…number of pupils by fsm eligibility"*, and *"School characteristics by first language"*.
3. Put their `id` values into `config.js`.
4. Reload `tests.html` and `smoke.html` to confirm.

## Deploy

Push to `main` on GitHub → Netlify auto-deploys (`netlify.toml`: publish `.`, no build).
```

- [ ] **Step 2: Commit the README**

```bash
git add README.md
git commit -m "docs: complete README (run, tests, metric definitions, dataset-ID refresh)"
```

- [ ] **Step 3: Create the GitHub repo and push — with the user**

This step creates a public-facing repository, so confirm the repo name and visibility with the user, then run (adjust name/visibility to their answer):

```bash
gh repo create EduzuLtd/eduzu-pupil-characteristics --private --source . --remote origin --push
```

- [ ] **Step 4: Set up the Netlify site — user action**

Ask the user to: in Netlify, "Add new site" → "Import an existing project" → pick
`EduzuLtd/eduzu-pupil-characteristics` → accept the settings from `netlify.toml`
(publish directory `.`, build command `true`) → deploy. Confirm the deployed URL
loads and renders a table.

- [ ] **Step 5: Final verification**

With the dev server running, in the browser confirm once more:
- `http://localhost:8891/tests.html` → `0 failed`.
- `http://localhost:8891/smoke.html` → `SMOKE PASS`.
- `http://localhost:8891/` → default table renders; switching year/region/LA updates it.

---

## Self-review notes

- **Spec §3 (workbook behaviour)** — geo-level derivation: Task 2 `deriveGeoLevel` + Task 8 `currentLocation`. Row omission / `n/a`: Task 4 `assembleTable`. Dropped fifth column: not implemented anywhere (correct — `METRICS` has four).
- **Spec §4 (API facts)** — CORS: relied on, smoke-tested Task 6. Query grammar: Task 5 `buildQueryBody` + tests. Meta shape: Task 5 resolvers + tests.
- **Spec §5 (metric mapping)** — Tasks 4 (`pivotRows`) + 8 (`senBody`/`fsmBody`/`languageBody`). EAL computed %: Task 3 `computeLangPercent` (denominator includes Unknown, verified value in the test).
- **Spec §6 (geography selection)** — Task 8 `populateSelectors`/`refreshLASelect`/`regionLAOptions`; region→LA from Task 7.
- **Spec §7 (architecture/files)** — file table above; note the spec folded pure functions into `app.js` §7 but this plan puts them in `calc.js` for isolated browser testing (a deliberate, minor deviation).
- **Spec §8 (data flow)** — Task 8 `init` → `loadAllMeta` → `populateSelectors` → `wire` → `refresh`; `refresh` runs three queries in parallel, decode → pivot → assemble → render; `sessionStorage` meta cache in Task 6; per-selection memoisation is **not** implemented (spec §8.4) — deferred as a non-functional optimisation; the seq-guard against stale responses **is** implemented.
- **Spec §9 (error handling)** — banner + keep-last-table: Task 8 `refresh().catch`. Suppressed values: Task 5 `parseValue`. Zero-row → `n/a`: Task 4. Debounce + stale-response guard: Task 8.
- **Spec §10 (repo/deploy)** — Task 1 (`netlify.toml`, `serve.ps1`) + Task 9 (GitHub, Netlify, dataset-ID refresh doc).
- **Spec §11 open items** — (1) resolved in spec. (2) `filters.in` for phases: used in Task 8, exercised by the Task 8 end-to-end check. (3) NAT/REG id wiring: `currentLocation` resolves by label for REG, by first option for NAT; smoke test Task 6 prints the NAT label. (4) region→LA name match: Task 7 Step 6 cross-check.
- **Memoisation note:** if repeated selections feel slow in review, add an in-memory `Map` keyed by `datasetId|level|id|period` around `runQuery` in a follow-up — out of scope for this plan.
