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

  function num(v) { return (typeof v === 'number' && isFinite(v)) ? v : 0; }

  function computeLangPercent(counts) {
    counts = counts || {};
    if (counts.other == null) { return null; }
    var other = num(counts.other);
    var denom = num(counts.english) + other + num(counts.unknown);
    if (denom === 0) { return null; }
    return (other / denom) * 100;
  }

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

  window.PC_CALC = {
    CANONICAL_PHASES: CANONICAL_PHASES,
    PHASE_ALIASES: PHASE_ALIASES,
    METRICS: METRICS,
    deriveGeoLevel: deriveGeoLevel,
    canonicalPhase: canonicalPhase,
    computeLangPercent: computeLangPercent,
    pivotRows: pivotRows,
    assembleTable: assembleTable
  };
})();
