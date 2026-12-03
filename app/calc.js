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
    'State-funded AP school': 'State-funded alternative provision',
    'Primary': 'State-funded primary',
    'Secondary': 'State-funded secondary',
    'Special': 'State-funded special school'
  };

  var METRICS = [
    { key: 'senEhc', label: 'SEN EHC %' },
    { key: 'senSupport', label: 'SEN support %' },
    { key: 'fsmEligible', label: 'FSM eligible %' },
    { key: 'eal', label: 'First language not English %' },
    { key: 'attendance', label: 'Attendance % (latest, YTD)' },
    { key: 'absence', label: 'Absence % (latest, YTD)' },
    { key: 'authorisedAbsence', label: 'Authorised absence % (YTD)' },
    { key: 'unauthorisedAbsence', label: 'Unauthorised absence % (YTD)' }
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

  var ATTENDANCE_REASON_TO_METRIC = {
    'Overall attendance': 'attendance',
    'Overall absence': 'absence',
    'All authorised': 'authorisedAbsence',
    'All unauthorised': 'unauthorisedAbsence'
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

    if (datasetKey === 'attendance') {
      for (i = 0; i < decodedRows.length; i++) {
        row = decodedRows[i];
        var attMetricKey = ATTENDANCE_REASON_TO_METRIC[row.filters.attendance_reason];
        if (!attMetricKey) { continue; }
        phase = canonicalPhase(row.filters.education_phase);
        var attTarget = ensure(map, phase);
        assertNoConflict(attTarget, attMetricKey, row.values.session_percent, 'attendance', phase);
        attTarget[attMetricKey] = row.values.session_percent;
      }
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
        else if (m.key === 'attendance' || m.key === 'absence' || m.key === 'authorisedAbsence' || m.key === 'unauthorisedAbsence') { src = pivots.attendance.get(phase); }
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
    ['sen', 'fsm', 'language', 'attendance'].forEach(function (k) {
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
    n = n || 7;
    var sorted = (timePeriodOptions || []).slice().sort(function (a, b) {
      return a.period < b.period ? 1 : (a.period > b.period ? -1 : 0);
    });
    return sorted.slice(0, n).reverse();
  }

  // The single latest time period, sorted by (period, code) together — code
  // alone would misorder across a calendar-year rollover (the weekly attendance
  // dataset's `period` is the DfE calendar year, which rolls over mid-academic-
  // year while `code`, e.g. "W37", resets). DfE's week codes are NOT zero-padded
  // ("W2".."W9" then "W10".."W30" — confirmed live), so the code itself must be
  // compared as a number, not as a string ("W9" > "W30" lexically).
  function weekNum(code) { return parseInt(String(code).replace(/\D/g, ''), 10); }
  function latestWeek(timePeriodOptions) {
    var sorted = (timePeriodOptions || []).slice().sort(function (a, b) {
      if (a.period !== b.period) { return a.period < b.period ? 1 : -1; }
      return weekNum(b.code) - weekNum(a.code);
    });
    if (!sorted.length) { throw new Error('latestWeek: no time periods'); }
    var first = sorted[0];
    return { period: first.period, code: first.code, label: first.label || (first.period + ' ' + first.code) };
  }

  function pivotPupilCounts(decodedRows) {
    var map = new Map();
    var warned = {};
    (decodedRows || []).forEach(function (row) {
      var phase = canonicalPhase(row.filters && row.filters.phase_type_grouping);
      if (PUPIL_NUMBER_PHASES.indexOf(phase) === -1) {
        // Mirror assembleTable: surface phase labels whose figures are dropped.
        // 'Total' is excluded on purpose (the query never asks for it), so it is
        // not a surprise worth warning about.
        if (phase !== 'Total' && !warned[phase]) {
          warned[phase] = true;
          console.warn('pivotPupilCounts: unmapped phase label: ' + phase);
        }
        return;
      }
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
        // Cell present but suppressed by the publisher: keep its symbol (c/x/z),
        // as the Characteristics view does. A genuinely absent cell stays 'n/a'.
        if (c && c.n === null) { return { n: null, raw: c.raw }; }
        return { n: null, raw: 'n/a' };
      });
      // Index each phase to its OWN earliest year that has a value — not the
      // fixed first column — so a phase missing the first year (e.g. an LA with
      // no 2019/20 row) still plots, starting at 100 wherever its data begins.
      var firstIdx = -1, lastIdx = -1;
      for (var i = 0; i < cells.length; i++) {
        if (typeof cells[i].n === 'number' && isFinite(cells[i].n)) {
          if (firstIdx === -1) { firstIdx = i; }
          lastIdx = i;
        }
      }
      var base = firstIdx === -1 ? null : cells[firstIdx].n;
      var indexed = cells.map(function (c) {
        if (base == null || base === 0 || typeof c.n !== 'number' || !isFinite(c.n)) { return null; }
        return Math.round((c.n / base) * 1000) / 10;
      });
      // % change from the phase's first available year to its last, plus the two
      // period strings that span was measured over (so the table can show it when
      // it differs from the full window). null unless there are two data years.
      var changePct = (base != null && base !== 0 && firstIdx !== lastIdx)
        ? Math.round(((cells[lastIdx].n - base) / base) * 1000) / 10
        : null;
      return {
        phase: phase,
        cells: cells,
        indexed: indexed,
        changePct: changePct,
        changeFrom: firstIdx === -1 ? null : periods[firstIdx],
        changeTo: lastIdx === -1 ? null : periods[lastIdx]
      };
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

  window.PC_CALC = {
    CANONICAL_PHASES: CANONICAL_PHASES,
    PHASE_ALIASES: PHASE_ALIASES,
    METRICS: METRICS,
    PUPIL_NUMBER_PHASES: PUPIL_NUMBER_PHASES,
    deriveGeoLevel: deriveGeoLevel,
    canonicalPhase: canonicalPhase,
    computeLangPercent: computeLangPercent,
    pivotRows: pivotRows,
    assembleTable: assembleTable,
    latestPeriods: latestPeriods,
    latestWeek: latestWeek,
    pivotPupilCounts: pivotPupilCounts,
    assembleTrend: assembleTrend,
    niceScale: niceScale
  };
})();
