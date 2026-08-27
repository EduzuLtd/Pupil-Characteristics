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
});
