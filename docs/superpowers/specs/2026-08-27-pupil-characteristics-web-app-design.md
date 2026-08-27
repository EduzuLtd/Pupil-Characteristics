# Pupil Characteristics by Region — Web App Design

**Date:** 2026-08-27
**Status:** Approved for planning
**Supersedes:** the static workbook `Pupil characteristics by Region V1.xlsx`

## 1. Goal

Replace the Excel workbook (three hidden static data sheets of 95k–591k rows,
three pivot caches, one Summary sheet) with a small dynamic web app that pulls
the same figures live from the DfE **Explore Education Statistics (EES)** public
API.

The app reproduces the workbook's **Summary** sheet exactly: choose an academic
year and a geography, see a table of school-phase rows against a fixed set of
published pupil-characteristic metrics.

## 2. Non-goals (v1)

- Charts.
- Side-by-side comparison of multiple geographies.
- Parliamentary-constituency geography (the API supports it; the workbook does
  not use it).
- CSV export.
- Authentication, saved state, or any backend/database.
- Any build step, bundler, or framework.

## 3. Source workbook behaviour being replicated

The Summary sheet has three dropdowns — Academic year, Region, Local authority —
and derives the geographic level:

```
LA set      -> "Local authority"
else Region set -> "Regional"
else            -> "National"
```

It then shows a table: **rows = school phase type**, **columns = metrics**. The
workbook had five metric columns; per stakeholder decision on 2026-08-27, the
"FSM eligible – taking free school meal on census date" column is dropped. Four
remain (see §5).

Workbook conventions carried over:

- Phase rows with no published data for the current selection are omitted.
- `n/a` is shown where a phase type is not reported in a given source dataset
  (e.g. independent schools appear only in the SEN dataset).
- Percentages are the published values from the source data, except EAL which is
  computed (the API dataset for it carries counts only — see §5).

## 4. API facts established (verified against the live API, 2026-08-27)

- **Base URL:** `https://api.education.gov.uk/statistics/v1`
- **CORS:** cross-origin `GET` and `POST` (including the JSON pre-flight) from a
  browser on an unrelated origin succeed and return readable JSON. A pure
  static client-side app can call the API directly; no proxy or serverless
  function is needed.
- **Datasets** (IDs live in `config.js`; they can change when DfE republishes —
  see §10):

  | Purpose | Dataset title | ID |
  |---|---|---|
  | SEN | *Pupils in all schools, by type of SEN provision – 2016 to 2025 – 2026 format* | `019df85e-ab00-7458-a4ff-b381997776cb` |
  | FSM | *Pupil characteristics - number of pupils by fsm eligibility* | `019e7404-df19-71ce-90a8-f2e3db7dd7fa` |
  | First language (EAL) | *School characteristics by first language* | `019e7444-74bf-776b-ac5d-77b929ebfcba` |

  SEN belongs to the "Special educational needs in England" publication
  (`f657afb4-8f4a-427d-a683-15f11a2aefb5`); FSM and first language belong to
  "Schools, pupils and their characteristics"
  (`a91d9e05-be82-474c-85ae-4913158406d0`).

- **All three datasets** expose academic years 2015/16 through 2025/26 and
  geographic levels National / Regional / Local authority / Parliamentary
  constituency.

- **Metadata endpoint:** `GET /data-sets/{id}/meta` returns:
  - `filters`: `[{ id, column, label, options: [{ id, label }] }]`
  - `indicators`: `[{ id, column, label }]`
  - `geographicLevels`: `[{ code, label }]`
  - `locations`: `[{ level: { code, label }, options: [{ id, label, code, oldCode }] }]`
  - `timePeriods`: `[{ code, period, label }]`  (e.g. `code:"AY"`, `period:"2025/2026"`, `label:"2025/26"`)

  Queries must be built from the opaque `id` values in this metadata, and
  responses reference the same opaque ids, so `ees.js` keeps label↔id maps per
  dataset.

- **Query endpoint:** `POST /data-sets/{id}/query` with body:

  ```json
  {
    "criteria": { "and": [
      { "filters":     { "eq": "<optionId>" } },
      { "filters":     { "in": ["<optionId>", "<optionId>"] } },
      { "locations":   { "eq": { "level": "LA", "id": "<locationId>" } } },
      { "timePeriods": { "eq": { "period": "2025/2026", "code": "AY" } } }
    ]},
    "indicators": ["<indicatorId>"],
    "page": 1,
    "pageSize": 200
  }
  ```

  Verified: `filters.eq` / `filters.in` work; `locations.eq` **must** be the
  `{ level, id }` object form (a bare id string 400s; adding a stray `label`
  key 400s; the object form returns exactly one row per geography as expected);
  `timePeriods.eq` takes `{ period, code }`.

- **Response shape:** `{ paging: { page, pageSize, totalResults, totalPages },
  results: [{ timePeriod: { code, period }, geographicLevel, locations: {...},
  filters: { "<filterId>": "<optionId>", ... }, values: { "<indicatorId>":
  "<stringNumber>" } }] }`. Numeric values are strings.

- **Verified figure:** National, state-funded secondary, EHC plan, 2025/26 →
  `pupil_percent = 3.5253…` %.

## 5. Metric → query mapping

Canonical phase list (table rows), in workbook order:

```
Independent school            (SEN dataset only)
Non-maintained special school
State-funded alternative provision   -- see label note
State-funded nursery
State-funded primary
State-funded secondary
State-funded special school
Total
```

Phase-label note: the SEN dataset uses `State-funded alternative provision`; the
FSM and first-language datasets use `State-funded AP school`. `app.js` maps both
onto one canonical key.

| Column | Metric | Dataset | Indicator | Fixed filters | Notes |
|---|---|---|---|---|---|
| 1 | SEN – % with an EHC plan | SEN | `pupil_percent` | `sen_provision = Education, health and care plan`; `hospital_school = Total`; `establishment_type = Total` | |
| 2 | SEN – % SEN support / SEN without an EHC plan | SEN | `pupil_percent` | `sen_provision = SEN support / SEN without an EHC plan`; `hospital_school = Total`; `establishment_type = Total` | |
| 3 | FSM – % eligible (performance-table metric) | FSM | `pupil_percent` | `fsm_breakdown = FSM eligible - performance table metric`; `fsm_eligibility = FSM eligible` | Independent schools not in this dataset → `n/a` row cell |
| 4 | EAL – % first language other than English | First language | `pupil_count` (computed %) | every school-characteristic dimension pinned to `Total`: `academy_flag`, `denomination`, `admissions_policy`, `sex_of_school_description`, `urban_rural`, `type_of_establishment` | dataset has no percentage indicator; query all three `first_language` values and compute `other ÷ (English + other + Unknown) × 100`. Denominator **includes `Unknown`** — verified 2026-08-27 against the workbook (Hertfordshire LA, 2025/26, state-funded secondary: 15009 / (79867 + 15009 + 513) × 100 = 15.7345 %, matching the workbook cell exactly; excluding `Unknown` gives 15.82 %, which does not). |

Columns 1 and 2 come from **one** SEN query (`sen_provision in [both]`, all
phases). Column 3 is **one** FSM query (all phases). Column 4 is **one**
first-language query (all phases, all three languages). So a table render is
**three** `POST /query` calls.

## 6. Geography selection

- **Year** select: options from `timePeriods` meta, newest first, default newest.
- **Region** select: `All` + the nine options from the `REG` location group.
- **LA** select: `All` + the `LA` location group, narrowed to the chosen region
  where a region is selected. Region membership for each LA is taken from a
  static lookup baked into the app (region → LA names); the EES location metadata
  does not nest LAs under regions.
- Derivation of the query location:
  - LA ≠ All → `{ level: "LA", id: <la option id> }`
  - else Region ≠ All → `{ level: "REG", id: <region option id> }`
  - else → `{ level: "NAT", id: <national option id> }`

## 7. Architecture

No build. Plain files loaded in order; each exposes globals the next uses —
mirrors the ICFP web app.

| File | Responsibility |
|---|---|
| `index.html` | markup: three `<select>`s, a results `<table>`, a status banner `<div>`; `<script>` tags in order |
| `styles.css` | styling |
| `config.js` | `window.PC_CONFIG = { apiBase, datasets: { sen, fsm, language } }` |
| `ees.js` | **only file that talks to the API.** `loadAllMeta()`, `runQuery(datasetId, { filters, locations, timePeriod, indicators, pageSize })`, label↔id resolvers, response decoder, in-memory + `sessionStorage` cache |
| `app.js` | state; `deriveGeoLevel()`; `buildCriteria()`; `pivotRows()`; `canonicalPhase()`; `computeLangPercent()`; `render()`; debounced event wiring |
| `tests.html` + `tests.js` | browser-console assertions for the pure functions |
| `serve.ps1` | local static server (copy from ICFP `serve.ps1`) |
| `netlify.toml` | publish dir = repo root, no build command |
| `README.md` | what it is, how to run, how to refresh dataset IDs, how EAL % is computed |

### Pure functions (unit-tested)

- `deriveGeoLevel(regionSel, laSel)` → `"NAT" | "REG" | "LA"`
- `canonicalPhase(datasetKey, apiPhaseLabel)` → canonical phase key
- `computeLangPercent(threeLanguageRows)` → number
- `pivotRows(datasetKey, decodedRows, meta)` → `{ canonicalPhase: { metricKey: value } }`
- `assembleTable(senPivot, fsmPivot, langPivot)` → ordered rows with `n/a` gaps
  and empty-row omission

## 8. Data flow

1. **Boot:** `loadAllMeta()` fetches `/meta` for the three datasets in parallel;
   builds label↔id maps; caches raw meta in `sessionStorage` keyed by dataset id.
2. Populate the Year / Region / LA selectors from meta + the static region→LA
   lookup. Default: newest year, Region = All, LA = All.
3. **On selector change** (debounced ~250 ms):
   a. `deriveGeoLevel` + resolve the location option id.
   b. Build and fire the three `POST /query` calls in parallel, each requesting
      all phases for the selected geography + year.
   c. Decode responses (opaque ids → labels) and `pivotRows` each.
   d. `assembleTable` → `render()`.
4. **Cache:** memoize each decoded query result in memory by
   `(datasetId, geoLevel, geoId, year)` for the session; a repeat selection
   renders with no network call.

## 9. Error handling & edge cases

- Network / non-2xx / malformed response → amber non-blocking banner
  ("Couldn't reach the DfE statistics API — try again"); keep the last good
  table on screen. Pattern copied from the ICFP app's `guarded()` + banner.
- A query returns zero rows for a phase/metric → that cell renders `n/a`; not an
  error.
- Phase type absent from a dataset (e.g. Independent in FSM / first language) →
  `n/a` for those cells.
- A phase row whose every cell is `n/a` → row omitted (workbook behaviour).
- Suppressed / low-count published values (`c`, `x`, `z`, `low`, or null) →
  render the published symbol, not a number.
- Early years where a dataset has no data → `n/a` cells.
- Debounce rapid selector changes; ignore a stale in-flight response if a newer
  selection has been made (request sequence number).

## 10. Repo & deploy

- **New standalone git repo** (this folder becomes the repo root), pushed to
  GitHub under `EduzuLtd` (suggested name `eduzu-pupil-characteristics`).
- **New Netlify site**, publish dir = repo root, no build command
  (`netlify.toml` with `command = "true"`), auto-deploy on push to `main`.
- Local dev: `serve.ps1` → `http://localhost:<port>`.
- **Dataset ID refresh:** documented in README —
  `GET /publications/{publicationId}/data-sets` lists current datasets with
  titles and ids; copy the matching ids into `config.js`. Optional future
  nicety: resolve ids at boot by matching dataset title.

## 11. Open items to resolve during implementation

1. ~~**EAL denominator**~~ — RESOLVED 2026-08-27: denominator includes
   `first_language = Unknown` (see §5, verified against the workbook).
2. **`filters.in` returning all phases in one call** — verified working for
   `sen_provision in [both]` on 2026-08-27; assume the same for
   `phase_type_grouping in [all]`. If a single call ever misbehaves, fall back
   to one call per phase.
3. **National / Regional location id wiring** — the `{ level, id }` form is
   verified for `LA`; confirm the `NAT` and `REG` option ids from meta resolve
   the same way (low risk).
4. **Region → LA lookup** — bake in a static map (9 regions → LA names); confirm
   LA naming matches the EES location labels exactly (e.g.
   "Kingston upon Hull, City of").

## 12. Implementation outline (full plan follows separately)

1. `git init` this folder; scaffold files; first commit (includes this spec).
2. `config.js` + `ees.js`: meta load, caching, query, decode. Verify against
   live API with a scratch HTML page.
3. Pure functions in `app.js` + `tests.html`.
4. `index.html` + `styles.css` + wiring + render.
5. Reconcile 3–4 table cells against the workbook; resolve open item 1.
6. `serve.ps1`, `netlify.toml`, `README.md`.
7. New GitHub repo + Netlify site.
