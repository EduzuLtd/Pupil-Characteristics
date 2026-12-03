runTests(function () {
  var C = window.PC_CALC;

  assert('PC_CALC exists', !!C);
  assertEqual('CANONICAL_PHASES length', C.CANONICAL_PHASES.length, 8);
  assertEqual('CANONICAL_PHASES[0]', C.CANONICAL_PHASES[0], 'Independent school');
  assertEqual('CANONICAL_PHASES[2]', C.CANONICAL_PHASES[2], 'State-funded alternative provision');
  assertEqual('CANONICAL_PHASES last', C.CANONICAL_PHASES[7], 'Total');
  assertEqual('METRICS keys', C.METRICS.map(function (m) { return m.key; }).join(','),
    'senEhc,senSupport,fsmEligible,eal,attendance,absence,authorisedAbsence,unauthorisedAbsence');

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
  // suppressed component (explicit null) -> not a number, even though `other` is fine
  assertEqual('lang pct suppressed english component',
    C.computeLangPercent({ english: null, other: 100, unknown: 0 }), null);
  // absent component (undefined) still counts as 0
  assertEqual('lang pct only other present',
    C.computeLangPercent({ other: 100 }), 100);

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

  assertEqual('canonicalPhase Primary alias', C.canonicalPhase('Primary'), 'State-funded primary');
  assertEqual('canonicalPhase Secondary alias', C.canonicalPhase('Secondary'), 'State-funded secondary');
  assertEqual('canonicalPhase Special alias', C.canonicalPhase('Special'), 'State-funded special school');
  assertEqual('canonicalPhase All schools unaliased', C.canonicalPhase('All schools'), 'All schools');

  var attPivot = C.pivotRows('attendance', window.PC_FIX.attendanceRows);
  assertClose('pivot attendance primary', attPivot.get('State-funded primary').attendance.n, 95.5, 1e-9);
  assertClose('pivot absence primary', attPivot.get('State-funded primary').absence.n, 4.5, 1e-9);
  assertClose('pivot authorised primary', attPivot.get('State-funded primary').authorisedAbsence.n, 3.19, 1e-9);
  assertClose('pivot unauthorised primary', attPivot.get('State-funded primary').unauthorisedAbsence.n, 1.3, 1e-9);
  assertClose('pivot attendance special (aliased)', attPivot.get('State-funded special school').attendance.n, 87.75, 1e-9);
  assertEqual('pivot attendance suppressed secondary', attPivot.get('State-funded secondary').attendance.n, null);
  assert('pivot attendance keeps All schools unaliased, not merged into Total', attPivot.has('All schools') && !attPivot.has('Total'));

  // pivotRows duplicate-detection, same pattern as the existing sen/language checks
  var attDupThrew = false;
  try {
    C.pivotRows('attendance', [
      { filters: { attendance_reason: 'Overall attendance', education_phase: 'Primary' },
        values: { session_percent: { n: 95.5, raw: '95.5' } } },
      { filters: { attendance_reason: 'Overall attendance', education_phase: 'Primary' },
        values: { session_percent: { n: 10, raw: '10' } } }
    ]);
  } catch (e) { attDupThrew = /duplicate attendance row/.test(e.message); }
  assert('pivotRows throws on conflicting duplicate attendance row', attDupThrew);

  // latestWeek: must sort by (period, code) together — code alone would misorder
  // across a calendar-year rollover (period rolls 2026->2027 in January while
  // code resets to W2 — DfE's real codes are NOT zero-padded, confirmed live:
  // dataset 63629501 version 3.20 has "W2".."W9" then "W10".."W30", so a string
  // compare of codes within the SAME period is also wrong ("W9" > "W30").
  var rollover = [
    { period: '2026', code: 'W50', label: '2026 Week 50' },
    { period: '2027', code: 'W5', label: '2027 Week 5' },
    { period: '2026', code: 'W49', label: '2026 Week 49' }
  ];
  assertEqual('latestWeek picks the later period, not the lexically later code',
    C.latestWeek(rollover).label, '2027 Week 5');
  assertEqual('latestWeek within one period picks the highest code',
    C.latestWeek(rollover.slice(0, 1).concat(rollover.slice(2))).label, '2026 Week 50');
  assertEqual('latestWeek compares unpadded codes numerically, not lexically',
    C.latestWeek([
      { period: '2026', code: 'W9', label: '2026 Week 9' },
      { period: '2026', code: 'W10', label: '2026 Week 10' }
    ]).label, '2026 Week 10');

  // pivotRows duplicate-detection (I4): a collapsed cross-product would otherwise
  // write two differing values to one (phase, slot) and silently keep the last.
  var senDupRows = [
    { filters: { phase_type_grouping: 'State-funded secondary', sen_provision: 'Education, health and care plan' },
      values: { pupil_percent: { n: 3.5, raw: '3.5' } } },
    { filters: { phase_type_grouping: 'State-funded secondary', sen_provision: 'Education, health and care plan' },
      values: { pupil_percent: { n: 9.9, raw: '9.9' } } }
  ];
  var senDupThrew = false;
  try { C.pivotRows('sen', senDupRows); } catch (e) { senDupThrew = /duplicate sen row/.test(e.message); }
  assert('pivotRows throws on conflicting duplicate sen row', senDupThrew);

  var senSameOk = true;
  try {
    C.pivotRows('sen', [senDupRows[0], senDupRows[0]]);
  } catch (e) { senSameOk = false; }
  assert('pivotRows tolerates identical duplicate sen row', senSameOk);

  var langDupThrew = false;
  try {
    C.pivotRows('language', [
      { filters: { phase_type_grouping: 'State-funded secondary', first_language: 'Unknown' },
        values: { pupil_count: { n: 100, raw: '100' } } },
      { filters: { phase_type_grouping: 'State-funded secondary', first_language: 'Unknown' },
        values: { pupil_count: { n: 200, raw: '200' } } }
    ]);
  } catch (e) { langDupThrew = /duplicate language row/.test(e.message); }
  assert('pivotRows throws on conflicting duplicate language slot', langDupThrew);

  // assembleTable
  var table = C.assembleTable({ sen: senPivot, fsm: fsmPivot, language: langPivot, attendance: attPivot });
  var secondary = table.filter(function (r) { return r.phase === 'State-funded secondary'; })[0];
  assert('table has secondary row', !!secondary);
  assertEqual('secondary cell count', secondary.cells.length, 8);
  assertClose('secondary senEhc cell', secondary.cells[0].n, 3.51088699954, 1e-9);
  assertClose('secondary eal cell', secondary.cells[3].n, 15.73451865519085, 1e-7);

  var tableWithAtt = C.assembleTable({ sen: senPivot, fsm: fsmPivot, language: langPivot, attendance: attPivot });
  assert('assembleTable has no All schools row', !tableWithAtt.some(function (r) { return r.phase === 'All schools'; }));
  var totalRow = tableWithAtt.filter(function (r) { return r.phase === 'Total'; })[0];
  assert('Total row attendance cell is n/a, not merged from All schools', !totalRow || totalRow.cells[4].n === null);

  var nursery = table.filter(function (r) { return r.phase === 'State-funded nursery'; })[0];
  assert('empty phase omitted (nursery)', !nursery);
  var independent = table.filter(function (r) { return r.phase === 'Independent school'; })[0];
  assert('independent row present', !!independent);
  assertEqual('independent fsm cell is n/a', independent.cells[2].raw, 'n/a');
  assertEqual('table rows in canonical order first', table[0].phase, 'Independent school');

  // assembleTable (I5): a phase label that maps to no canonical row is warned
  // about (console.warn) but does not break the table.
  var weirdSen = new Map();
  weirdSen.set('State-funded secondary', { senEhc: { n: 1, raw: '1' }, senSupport: { n: 2, raw: '2' } });
  weirdSen.set('Brand-new phase label', { senEhc: { n: 9, raw: '9' } });
  var warnCalls = [];
  var origWarn = console.warn;
  console.warn = function (m) { warnCalls.push(String(m)); };
  var weirdTable;
  try {
    weirdTable = C.assembleTable({ sen: weirdSen, fsm: new Map(), language: new Map(), attendance: new Map() });
  } finally {
    console.warn = origWarn;
  }
  assert('assembleTable warns on unmapped phase label',
    warnCalls.some(function (w) {
      return /unmapped phase label/.test(w) && /Brand-new phase label/.test(w);
    }));
  assert('assembleTable still builds mapped rows despite unmapped phase',
    weirdTable.some(function (r) { return r.phase === 'State-funded secondary'; }));
  assert('assembleTable drops the unmapped phase from output',
    !weirdTable.some(function (r) { return r.phase === 'Brand-new phase label'; }));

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

  assert('allFilterOptionIds phase non-empty', E.allFilterOptionIds(M, 'phase_type_grouping').length >= 1);
  assertEqual('allFilterOptionIds unknown column', E.allFilterOptionIds(M, 'no_such_col').length, 0);

  var body = E.buildQueryBody({
    eqFilterIds: ['fA', 'fB'],
    inFilterIdGroups: [['g1', 'g2']],
    location: { level: 'LA', id: 'locX' },
    timePeriod: { period: '2025/2026', code: 'AY' },
    indicatorIds: ['indX'],
    pageSize: 50
  });
  assertEqual('buildQueryBody and-clause count', body.criteria.and.length, 6);
  assertEqual('buildQueryBody eq first', body.criteria.and[0].filters.eq, 'fA');
  assertEqual('buildQueryBody in group', body.criteria.and[2].filters.in.join(','), 'g1,g2');
  assertEqual('buildQueryBody geographicLevels clause', body.criteria.and[3].geographicLevels.eq, 'LA');
  assertEqual('buildQueryBody location', body.criteria.and[4].locations.eq.id, 'locX');
  assertEqual('buildQueryBody time', body.criteria.and[5].timePeriods.eq.period, '2025/2026');
  assertEqual('buildQueryBody pageSize', body.pageSize, 50);
  assertEqual('buildQueryBody indicators', body.indicators.join(','), 'indX');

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

  // decodeRows (M4): option ids are only unique within their own filter — two
  // filters can reuse the same opaque id for different labels. Decode must key
  // by filter id, not by a flat option-id map.
  var collideMeta = {
    filters: [
      { id: 'fCol1', column: 'col_a', options: [{ id: 'DUP', label: 'A-label' }] },
      { id: 'fCol2', column: 'col_b', options: [{ id: 'DUP', label: 'B-label' }] }
    ],
    indicators: [{ id: 'iX', column: 'val' }]
  };
  var collideRows = E.decodeRows(collideMeta, {
    results: [{ geographicLevel: 'NAT', timePeriod: { period: '2025/2026' },
      filters: { fCol1: 'DUP', fCol2: 'DUP' }, values: { iX: '5' } }]
  });
  assertEqual('decodeRows resolves colliding option id per filter (col_a)',
    collideRows[0].filters.col_a, 'A-label');
  assertEqual('decodeRows resolves colliding option id per filter (col_b)',
    collideRows[0].filters.col_b, 'B-label');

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
  assertEqual('latestPeriods default n is 7', C.latestPeriods(tp).length, 7);
  var lpShort = C.latestPeriods(tp.slice(0, 3), 5);
  assertEqual('latestPeriods short input', lpShort.length, 3);
  assert('latestPeriods short input still ascending', lpShort[0].period < lpShort[2].period);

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
  // First year suppressed: no index for it, but the line still starts (at 100)
  // from the first year that DOES have data.
  assertEqual('assembleTrend suppressed first year -> indexed null', supPrim.indexed[0], null);
  assertEqual('assembleTrend indexes to first available year', supPrim.indexed[1], 100);
  assertEqual('assembleTrend suppressed cell keeps publisher symbol', supPrim.cells[0].raw, 'c');

  // Ragged start (e.g. an LA with no 2019/20 row): the phase is indexed to its
  // OWN earliest year with data, so the line plots instead of vanishing.
  var raggedPivot = new Map();
  raggedPivot.set('State-funded primary', {
    '2019/2020': { n: null, raw: 'n/a' },
    '2020/2021': { n: 5000, raw: '5000' },
    '2021/2022': { n: 5250, raw: '5250' }
  });
  var raggedTrend = C.assembleTrend(raggedPivot, ['2019/2020', '2020/2021', '2021/2022']);
  var raggedPrim = raggedTrend.rows.filter(function (r) { return r.phase === 'State-funded primary'; })[0];
  assertEqual('assembleTrend ragged: pre-data year is null', raggedPrim.indexed[0], null);
  assertEqual('assembleTrend ragged: first data year = 100', raggedPrim.indexed[1], 100);
  assertEqual('assembleTrend ragged: later year relative to first', raggedPrim.indexed[2], 105);
  assertEqual('assembleTrend ragged: changePct over available years', raggedPrim.changePct, 5);

  // Fractional index: 3659508 / 3567378 = 1.02583… -> 102.6 after 1-dp rounding.
  var fracPivot = new Map();
  fracPivot.set('State-funded primary', {
    '2021/2022': { n: 3567378, raw: '3567378' },
    '2022/2023': { n: 3659508, raw: '3659508' }
  });
  var fracTrend = C.assembleTrend(fracPivot, ['2021/2022', '2022/2023']);
  var fracPrim = fracTrend.rows.filter(function (r) { return r.phase === 'State-funded primary'; })[0];
  assertEqual('assembleTrend fractional index', fracPrim.indexed[1], 102.6);

  // changePct: (last - first) / first * 100, 1 dp; null when either endpoint is missing/zero.
  assertEqual('assembleTrend changePct 100->110', primRow.changePct, 10);
  var chgPivot = new Map();
  chgPivot.set('State-funded primary', {
    '2021/2022': { n: 4655513, raw: '4655513' },
    '2025/2026': { n: 4470363, raw: '4470363' }
  });
  var chgTrend = C.assembleTrend(chgPivot, ['2021/2022', '2025/2026']);
  var chgPrim = chgTrend.rows.filter(function (r) { return r.phase === 'State-funded primary'; })[0];
  assertEqual('assembleTrend changePct primary 5yr', chgPrim.changePct, -4);
  var chgSec = chgTrend.rows.filter(function (r) { return r.phase === 'State-funded secondary'; })[0];
  assertEqual('assembleTrend changePct missing endpoints is null', chgSec.changePct, null);
  assertEqual('assembleTrend changePct null with only one data year', supPrim.changePct, null);

  // changeFrom / changeTo expose the actual span the % change was measured over.
  assertEqual('assembleTrend changeFrom (full window)', chgPrim.changeFrom, '2021/2022');
  assertEqual('assembleTrend changeTo (full window)', chgPrim.changeTo, '2025/2026');
  assertEqual('assembleTrend ragged changeFrom = first data year', raggedPrim.changeFrom, '2020/2021');
  assertEqual('assembleTrend ragged changeTo = last data year', raggedPrim.changeTo, '2021/2022');
  assertEqual('assembleTrend changeFrom null when no data', chgSec.changeFrom, null);

  var ns = C.niceScale(88, 123);
  assert('niceScale covers min', ns.min <= 88);
  assert('niceScale covers max', ns.max >= 123);
  assert('niceScale ticks ascending', ns.ticks.length >= 2 && ns.ticks[0] < ns.ticks[ns.ticks.length - 1]);
  var nsFlat = C.niceScale(100, 100);
  assert('niceScale handles flat input', nsFlat.max > nsFlat.min && nsFlat.ticks.length >= 2);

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
  // Alpha's 3 finite points -> 1 polyline; Beta's null in the middle splits it
  // into two single-point runs -> 0 polylines. Exactly 1 in total.
  assertEqual('renderLineChart drew exactly one polyline', chHost.querySelectorAll('polyline').length, 1);
  assert('renderLineChart legend shows both labels',
    /Alpha/.test(chHost.textContent) && /Beta/.test(chHost.textContent));
  assert('renderLineChart shows x labels', /A/.test(chHost.textContent) && /C/.test(chHost.textContent));

  // Legend geometry regression: the full 7-phase config must not clip. Every
  // <text> in the SVG (legend rows included) must end within the viewBox width.
  var legHost = document.createElement('div');
  document.body.appendChild(legHost);
  try {
    var realYears = ['2021/22', '2022/23', '2023/24', '2024/25', '2025/26'];
    CH.renderLineChart(legHost, {
      xLabels: realYears,
      yLabel: 'Index (earliest year = 100)',
      series: C.PUPIL_NUMBER_PHASES.map(function (phase, i) {
        return {
          label: phase,
          color: CH.PALETTE[i % CH.PALETTE.length],
          points: [0, 1, 2, 3, 4].map(function (x) { return { x: x, y: 100 + x * (i + 1) }; })
        };
      })
    });
    var legSvg = legHost.querySelector('svg');
    var vbW = parseFloat(legSvg.getAttribute('viewBox').split(/\s+/)[2]);
    var vbH = parseFloat(legSvg.getAttribute('viewBox').split(/\s+/)[3]);
    var legendSet = {};
    C.PUPIL_NUMBER_PHASES.forEach(function (p) { legendSet[p] = 1; });
    var texts = legSvg.querySelectorAll('text');
    var overflow = [];
    var lowestLegendY = 0;
    var legendSeen = 0;
    for (var ti = 0; ti < texts.length; ti++) {
      if (!legendSet[texts[ti].textContent]) { continue; }
      legendSeen += 1;
      var bb = texts[ti].getBBox();
      if (bb.x + bb.width > vbW + 0.5) {
        overflow.push(texts[ti].textContent + ' -> ' + (bb.x + bb.width).toFixed(1));
      }
      if (bb.y + bb.height > lowestLegendY) { lowestLegendY = bb.y + bb.height; }
    }
    assertEqual('7-phase legend: all 7 labels rendered', legendSeen, 7);
    assertEqual('7-phase legend: every legend label within viewBox width', overflow.join('; '), '');
    assert('7-phase legend: viewBox height contains the last legend row', vbH >= lowestLegendY);

    // x-axis year labels must also stay inside the viewBox (the last one,
    // "2025/26", is anchored at the right edge and used to overrun it).
    var yearSet = {};
    realYears.forEach(function (y) { yearSet[y] = 1; });
    var xOverflow = [];
    for (var xi = 0; xi < texts.length; xi++) {
      if (!yearSet[texts[xi].textContent]) { continue; }
      var xb = texts[xi].getBBox();
      if (xb.x < -0.5 || xb.x + xb.width > vbW + 0.5) {
        xOverflow.push(texts[xi].textContent + ' -> [' + xb.x.toFixed(1) + ', ' + (xb.x + xb.width).toFixed(1) + ']');
      }
    }
    assertEqual('x-axis year labels within viewBox width', xOverflow.join('; '), '');
  } finally {
    document.body.removeChild(legHost);
  }
});
