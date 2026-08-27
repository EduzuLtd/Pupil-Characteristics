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
    seq: 0
  };

  function el(id) { return document.getElementById(id); }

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
    STATE.year = { period: years[0].period, code: years[0].code };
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
    else { label = EES.locationOptions(meta, 'NAT')[0].label; }
    return { level: level, id: EES.resolveLocationId(meta, level, label) };
  }

  function senBody(meta) {
    return EES.buildQueryBody({
      eqFilterIds: [
        EES.resolveFilterOptionId(meta, 'hospital_school', 'Total'),
        EES.resolveFilterOptionId(meta, 'establishment_type', 'Total')
      ],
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
    return EES.buildQueryBody({
      eqFilterIds: [
        EES.resolveFilterOptionId(meta, 'fsm_breakdown', 'FSM eligible - performance table metric'),
        EES.resolveFilterOptionId(meta, 'fsm_eligibility', 'FSM eligible')
      ],
      inFilterIdGroups: [EES.allFilterOptionIds(meta, 'phase_type_grouping')],
      location: currentLocation(meta),
      timePeriod: STATE.year,
      indicatorIds: [EES.resolveIndicatorId(meta, 'pupil_percent')]
    });
  }

  function languageBody(meta) {
    var totals = ['academy_flag', 'denomination', 'admissions_policy',
      'sex_of_school_description', 'urban_rural', 'type_of_establishment']
      .map(function (c) { return EES.resolveFilterOptionId(meta, c, 'Total'); });
    return EES.buildQueryBody({
      eqFilterIds: totals,
      inFilterIdGroups: [EES.allFilterOptionIds(meta, 'phase_type_grouping')],
      location: currentLocation(meta),
      timePeriod: STATE.year,
      indicatorIds: [EES.resolveIndicatorId(meta, 'pupil_count')]
    });
  }

  function refresh() {
    var mySeq = ++STATE.seq;
    clearBanner();
    var m = STATE.metas;
    return Promise.all([
      EES.runQuery(CFG.datasets.sen, senBody(m.sen)),
      EES.runQuery(CFG.datasets.fsm, fsmBody(m.fsm)),
      EES.runQuery(CFG.datasets.language, languageBody(m.language))
    ]).then(function (res) {
      if (mySeq !== STATE.seq) { return; }
      var pivots = {
        sen: CALC.pivotRows('sen', EES.decodeRows(m.sen, res[0])),
        fsm: CALC.pivotRows('fsm', EES.decodeRows(m.fsm, res[1])),
        language: CALC.pivotRows('language', EES.decodeRows(m.language, res[2]))
      };
      STATE.lastTable = CALC.assembleTable(pivots);
      renderTable(STATE.lastTable);
    }).catch(function (e) {
      if (mySeq !== STATE.seq) { return; }
      showBanner('Couldn’t load data from the DfE statistics API — ' + (e && e.message || e) + '. Showing the last result.');
    });
  }

  function fmtCell(cell) {
    if (typeof cell.n === 'number') { return cell.n.toFixed(1) + '%'; }
    return cell.raw || 'n/a';
  }

  function renderTable(rows) {
    var host = el('results');
    if (!rows || rows.length === 0) {
      host.innerHTML = '<p>No data reported for this selection.</p>';
      return;
    }
    var head = '<thead><tr><th>Phase type</th>' +
      CALC.METRICS.map(function (mm) { return '<th>' + mm.label + '</th>'; }).join('') +
      '</tr></thead>';
    var body = '<tbody>' + rows.map(function (r) {
      return '<tr><th scope="row">' + r.phase + '</th>' +
        r.cells.map(function (c) {
          var full = (typeof c.n === 'number') ? ' title="' + c.raw + '"' : '';
          return '<td' + full + '>' + fmtCell(c) + '</td>';
        }).join('') + '</tr>';
    }).join('') + '</tbody>';
    host.innerHTML = '<table>' + head + body + '</table>';
  }

  var debounceTimer = null;
  function debouncedRefresh() {
    if (debounceTimer) { clearTimeout(debounceTimer); }
    debounceTimer = setTimeout(refresh, 250);
  }

  function wire() {
    el('year').addEventListener('change', function (e) {
      var parts = e.target.value.split('|');
      STATE.year = { period: parts[0], code: parts[1] };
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
      if (boot) { boot.textContent = 'Failed to start: ' + (e && e.message || e); }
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
