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
