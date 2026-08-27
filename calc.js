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

  // counts slots: a slot that is an explicit `null` means the component exists but
  // was suppressed by the publisher — the percentage is then not a number. A slot
  // that is `undefined` (absent) is treated as 0.
  function computeLangPercent(counts) {
    counts = counts || {};
    if (counts.other == null) { return null; }
    if (counts.english === null || counts.unknown === null) { return null; }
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

  function numOf(v) { return (v && typeof v === 'object') ? v.n : v; }

  // Reject a second write to (phase, slot) that carries a *different* value —
  // that means the query cross-product collapsed and pivotRows would otherwise
  // silently keep whichever row came last.
  function assertNoConflict(container, slot, newVal, datasetKey, phase) {
    if (Object.prototype.hasOwnProperty.call(container, slot)) {
      if (numOf(container[slot]) !== numOf(newVal)) {
        throw new Error('pivotRows: duplicate ' + datasetKey + ' row for ' + phase + '/' + slot);
      }
    }
  }

  function pivotRows(datasetKey, decodedRows) {
    var map = new Map();
    var i, row, phase;

    if (datasetKey === 'sen') {
      for (i = 0; i < decodedRows.length; i++) {
        row = decodedRows[i];
        var metricKey = SEN_PROVISION_TO_METRIC[row.filters.sen_provision];
        if (!metricKey) { continue; }
        phase = canonicalPhase(row.filters.phase_type_grouping);
        var senTarget = ensure(map, phase);
        assertNoConflict(senTarget, metricKey, row.values.pupil_percent, 'sen', phase);
        senTarget[metricKey] = row.values.pupil_percent;
      }
      return map;
    }

    if (datasetKey === 'fsm') {
      for (i = 0; i < decodedRows.length; i++) {
        row = decodedRows[i];
        phase = canonicalPhase(row.filters.phase_type_grouping);
        var fsmTarget = ensure(map, phase);
        assertNoConflict(fsmTarget, 'fsmEligible', row.values.pupil_percent, 'fsm', phase);
        fsmTarget.fsmEligible = row.values.pupil_percent;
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
        // row present but suppressed -> null (a real cohort we must not count as 0);
        // row absent -> slot stays undefined (treated as 0 by computeLangPercent).
        var slotVal = (v && typeof v.n === 'number') ? v.n : null;
        assertNoConflict(byPhase[phase], slot, slotVal, 'language', phase);
        byPhase[phase][slot] = slotVal;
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

    // Surface phase labels that arrived from the API but map to no canonical row —
    // their figures are being dropped from the table.
    var unmapped = {};
    ['sen', 'fsm', 'language'].forEach(function (k) {
      var mp = pivots[k];
      if (!mp || typeof mp.forEach !== 'function') { return; }
      mp.forEach(function (_v, phaseKey) {
        var canon = canonicalPhase(phaseKey);
        if (CANONICAL_PHASES.indexOf(canon) === -1) { unmapped[canon] = true; }
      });
    });
    var list = Object.keys(unmapped);
    if (list.length) {
      console.warn('assembleTable: unmapped phase label(s): ' + list.join(', '));
    }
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
