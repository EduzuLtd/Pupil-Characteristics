# Pupil Characteristics by Region

A no-build static web app that reproduces the `Pupil characteristics by Region`
Excel workbook. It pulls SEN, free-school-meal, first-language and attendance
figures **live** from the DfE [Explore Education Statistics](https://explore-education-statistics.service.gov.uk/)
public API, for a chosen academic year and geography (National / Region / Local
authority).

The app itself lives in [`app/`](app/) (that's what Netlify publishes); `serve.ps1`,
`netlify.toml`, `README.md` and `docs/` stay at the repo root.

## Run locally

```
powershell -NoProfile -ExecutionPolicy Bypass -File serve.ps1
```

(`pwsh -File serve.ps1` also works if PowerShell 7 is installed.) It serves the
`app/` directory.

Open http://localhost:8891/ — the app calls the EES API directly from the browser
(CORS is enabled on the API).

## Tests

Open http://localhost:8891/tests.html — pure functions in `app/calc.js` and
`app/ees.js` are checked with an in-page assertion harness. Green when the last
line reads `… 0 failed`. `smoke.html` runs one live query end-to-end.

## How it works

The app has two views, chosen by a toggle:

- **Characteristics** — the phase × pupil-characteristics table (SEN EHC %, SEN
  support %, FSM eligible %, first-language-not-English %, plus attendance /
  absence / authorised / unauthorised absence %) for one academic year. The four
  attendance columns are year-to-date and always reflect the latest published
  week, independent of the Academic year selector above them (see below).
- **Pupil numbers** — total pupil headcount by school phase over the seven most
  recent academic years (derived from live metadata, so it auto-advances), with a
  line chart of each phase indexed to 100 at the earliest year.

| File | Role |
|---|---|
| `app/config.js` | API base URL + the five EES dataset IDs |
| `app/ees.js` | the only file that calls the API: meta load + cache, query, decode |
| `app/calc.js` | pure logic: geo-level derivation, phase-label mapping, pivots, table + trend assembly |
| `app/trendchart.js` | hand-built static SVG line chart for the Pupil numbers view |
| `app/regions.js` | static region → local-authority lookup |
| `app/app.js` | selectors + view toggle → queries → table / chart render |

### The metrics

| Column | Source | Definition |
|---|---|---|
| SEN: EHC plan | SEN dataset | `pupil_percent`, `sen_provision = Education, health and care plan`, `hospital_school = Total`, `establishment_type = Total` |
| SEN: SEN support | SEN dataset | as above, `sen_provision = SEN support / SEN without an EHC plan` |
| FSM eligible | FSM dataset | `pupil_percent`, `fsm_breakdown = FSM eligible - performance table metric`, `fsm_eligibility = FSM eligible` |
| First language other than English | first-language dataset | computed: `other ÷ (English + other + Unknown) × 100` (the dataset has no percentage indicator); all school-characteristic dimensions pinned to `Total` |
| Attendance / absence / authorised / unauthorised absence | attendance dataset | `session_percent`, `attendance_reason = Overall attendance / Overall absence / All authorised / All unauthorised`, `time_frame = Year to date` (a DfE-precomputed cumulative figure, not computed here); `attendance_status`/`attendance_type` are left unconstrained (each `attendance_reason` maps 1:1 to one value of each) |

## Refreshing dataset IDs

DfE occasionally republishes datasets under new IDs. To update:

1. `GET https://api.education.gov.uk/statistics/v1/publications/f657afb4-8f4a-427d-a683-15f11a2aefb5/data-sets`
   (SEN) and `.../publications/a91d9e05-be82-474c-85ae-4913158406d0/data-sets`
   (Schools, pupils and their characteristics).
2. Find the datasets titled like *"Pupils in all schools, by type of SEN provision"*,
   *"…number of pupils by fsm eligibility"*, and *"School characteristics by first language"*.
   Also find *"School characteristics by year, sex and attendance pattern"* for
   the Pupil numbers view; its `id` goes in `app/config.js` as `datasets.pupilNumbers`.
3. Put their `id` values into `app/config.js`.
4. Reload `tests.html` and `smoke.html` to confirm.

**The attendance dataset (`datasets.attendance`, "Reasons for absence and attendance") works
differently** — unlike the other four, DfE republishes it under the *same* id every week and just
bumps an internal `version` field (confirmed: `4.4`→`4.5` between two checks minutes apart in the
same session). It normally needs no manual refresh. It also only ever holds the current academic
year's published weeks (currently 11, `2026 Week 37`–`2026 Week 47`) — there is no multi-year
history for it, unlike the other four.

## Deploy

Push to `main` on GitHub → Netlify auto-deploys (`netlify.toml`: publish `app`, no build).

## Licence

Provided free of charge by Eduzu Ltd — Educational Services
(phelme@eduzu.org.uk). Released under the MIT Licence; see [`LICENSE`](LICENSE).
Data is Crown copyright from the DfE Explore Education Statistics service, used
under the Open Government Licence v3.0.
