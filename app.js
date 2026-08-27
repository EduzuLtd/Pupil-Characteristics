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
    lastTableCaption: '',
    seq: 0
  };

  function el(id) { return document.getElementById(id); }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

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
    STATE.year = {
      period: years[0].period,
      code: years[0].code,
      label: years[0].label || years[0].period
    };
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
    else {
      var nat = EES.locationOptions(meta, 'NAT')[0];
      if (!nat) { throw new Error('meta: no NAT (National) location option'); }
      label = nat.label;
    }
    return { level: level, id: EES.resolveLocationId(meta, level, label) };
  }

  // Pin every filter column in `meta` to its "Total" option, EXCEPT the columns
  // named in `skipCols` (the ones this query deliberately varies, plus any it
  // already constrains to a specific non-Total value). Derived from meta so a
  // newly-added DfE dimension is pinned automatically rather than silently
  // fanning out into a wrong cross-product. If a column that should be pinned has
  // no "Total" option, resolveFilterOptionId throws and the banner surfaces it.
  function totalPins(meta, skipCols) {
    var ids = [];
    (meta.filters || []).forEach(function (f) {
      if (skipCols.indexOf(f.column) !== -1) { return; }
      ids.push(EES.resolveFilterOptionId(meta, f.column, 'Total'));
    });
    return ids;
  }

  function senBody(meta) {
    return EES.buildQueryBody({
      // varied: phase_type_grouping, sen_provision
      eqFilterIds: totalPins(meta, ['phase_type_grouping', 'sen_provision']),
      inFilterIdGroups: [
        [
          EES.resolveFilterOptionId(meta, 'sen_provision', 'Education, health and care plan'),
          EES.resolveFilterOptionId(meta, 'sen_provision', 'SEN support / SEN without an EHC plan')
        ],
        EES.allFilterOptionIds(meta, 'phase_type_grouping')
      ],
      location: currentLocation(meta),
      timePeriod: STATE.year,
      indicatorIds: [EES.resolveIndicatorId(meta, 'pupil_percent')]
    });
  }

  function fsmBody(meta) {
    // varied: phase_type_grouping; explicitly constrained (non-Total): fsm_breakdown, fsm_eligibility
    var constrained = ['phase_type_grouping', 'fsm_breakdown', 'fsm_eligibility'];
    return EES.buildQueryBody({
      eqFilterIds: [
        EES.resolveFilterOptionId(meta, 'fsm_breakdown', 'FSM eligible - performance table metric'),
        EES.resolveFilterOptionId(meta, 'fsm_eligibility', 'FSM eligible')
      ].concat(totalPins(meta, constrained)),
      inFilterIdGroups: [EES.allFilterOptionIds(meta, 'phase_type_grouping')],
      location: currentLocation(meta),
      timePeriod: STATE.year,
      indicatorIds: [EES.resolveIndicatorId(meta, 'pupil_percent')]
    });
  }

  function languageBody(meta) {
    return EES.buildQueryBody({
      // varied: phase_type_grouping, first_language
      eqFilterIds: totalPins(meta, ['phase_type_grouping', 'first_language']),
      inFilterIdGroups: [EES.allFilterOptionIds(meta, 'phase_type_grouping')],
      location: currentLocation(meta),
      timePeriod: STATE.year,
      indicatorIds: [EES.resolveIndicatorId(meta, 'pupil_count')]
    });
  }

  function tableCaption() {
    var yearLabel = (STATE.year && (STATE.year.label || STATE.year.period)) || '';
    var regionLabel = STATE.region === 'All' ? 'All (England)' : STATE.region;
    var laLabel = STATE.la === 'All' ? 'All' : STATE.la;
    return yearLabel + ' · ' + regionLabel + ' · ' + laLabel;
  }

  function refresh() {
    var mySeq = ++STATE.seq;
    var m = STATE.metas;
    // Build the query bodies INSIDE the promise chain: the *Body() builders call
    // resolveFilterOptionId / resolveLocationId which throw synchronously on a
    // label miss. Wrapping here turns such a throw into a rejection the .catch
    // below can handle, instead of an uncaught exception that leaves a stale
    // table under the new selection.
    return Promise.resolve().then(function () {
      return Promise.all([
        EES.runQuery(CFG.datasets.sen, senBody(m.sen)),
        EES.runQuery(CFG.datasets.fsm, fsmBody(m.fsm)),
        EES.runQuery(CFG.datasets.language, languageBody(m.language))
      ]);
    }).then(function (res) {
      if (mySeq !== STATE.seq) { return; }
      var pivots = {
        sen: CALC.pivotRows('sen', EES.decodeRows(m.sen, res[0])),
        fsm: CALC.pivotRows('fsm', EES.decodeRows(m.fsm, res[1])),
        language: CALC.pivotRows('language', EES.decodeRows(m.language, res[2]))
      };
      STATE.lastTable = CALC.assembleTable(pivots);
      STATE.lastTableCaption = tableCaption();
      clearBanner();
      renderTable(STATE.lastTable);
    }).catch(function (e) {
      if (mySeq !== STATE.seq) { return; }
      showBanner('Couldn’t load data from the DfE statistics API — ' + (e && e.message || e) + '. Showing the last result.');
    });
  }

  function fmtCell(cell) {
    if (typeof cell.n === 'number') { return cell.n.toFixed(1) + '%'; }
    return esc(cell.raw || 'n/a');
  }

  function renderTable(rows) {
    var host = el('results');
    if (!rows || rows.length === 0) {
      host.innerHTML = '<p>No data reported for this selection.</p>';
      return;
    }
    var caption = STATE.lastTableCaption
      ? '<caption>' + esc(STATE.lastTableCaption) + '</caption>' : '';
    var head = '<thead><tr><th>Phase type</th>' +
      CALC.METRICS.map(function (mm) { return '<th>' + esc(mm.label) + '</th>'; }).join('') +
      '</tr></thead>';
    var body = '<tbody>' + rows.map(function (r) {
      return '<tr><th scope="row">' + esc(r.phase) + '</th>' +
        r.cells.map(function (c) {
          var full = (typeof c.n === 'number') ? ' title="' + esc(c.raw) + '"' : '';
          return '<td' + full + '>' + fmtCell(c) + '</td>';
        }).join('') + '</tr>';
    }).join('') + '</tbody>';
    host.innerHTML = '<table>' + caption + head + body + '</table>';
  }

  var debounceTimer = null;
  function debouncedRefresh() {
    if (debounceTimer) { clearTimeout(debounceTimer); }
    debounceTimer = setTimeout(refresh, 250);
  }

  function wire() {
    el('year').addEventListener('change', function (e) {
      var parts = e.target.value.split('|');
      var opt = e.target.selectedOptions && e.target.selectedOptions[0];
      STATE.year = {
        period: parts[0],
        code: parts[1],
        label: (opt && opt.textContent) || parts[0]
      };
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
      var msg = 'Failed to start: ' + (e && e.message || e);
      if (boot) { boot.hidden = false; boot.textContent = msg; }
      showBanner(msg);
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
