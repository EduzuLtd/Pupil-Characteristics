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
});
