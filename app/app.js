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
    view: 'characteristics',
    lastTrend: null,
    lastTrendCaption: '',
    selectedPhases: null,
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

  function attendanceBody(meta) {
    // varied: attendance_reason, education_phase; explicitly constrained (non-Total,
    // no Total option exists): time_frame. Left ENTIRELY unconstrained (no Total
    // option exists and none is needed — each attendance_reason value maps 1:1 to
    // exactly one value of each, confirmed against the live API): attendance_status,
    // attendance_type.
    var constrained = ['attendance_reason', 'education_phase', 'time_frame', 'attendance_status', 'attendance_type'];
    return EES.buildQueryBody({
      eqFilterIds: [
        EES.resolveFilterOptionId(meta, 'time_frame', 'Year to date')
      ].concat(totalPins(meta, constrained)),
      inFilterIdGroups: [
        [
          EES.resolveFilterOptionId(meta, 'attendance_reason', 'Overall attendance'),
          EES.resolveFilterOptionId(meta, 'attendance_reason', 'Overall absence'),
          EES.resolveFilterOptionId(meta, 'attendance_reason', 'All authorised'),
          EES.resolveFilterOptionId(meta, 'attendance_reason', 'All unauthorised')
        ],
        [
          EES.resolveFilterOptionId(meta, 'education_phase', 'Primary'),
          EES.resolveFilterOptionId(meta, 'education_phase', 'Secondary'),
          EES.resolveFilterOptionId(meta, 'education_phase', 'Special')
        ]
      ],
      location: currentLocation(meta),
      timePeriod: CALC.latestWeek(EES.timePeriodOptions(meta)),
      indicatorIds: [EES.resolveIndicatorId(meta, 'session_percent')]
    });
  }

  function tableCaption() {
    var yearLabel = (STATE.year && (STATE.year.label || STATE.year.period)) || '';
    var regionLabel = STATE.region === 'All' ? 'All (England)' : STATE.region;
    var laLabel = STATE.la === 'All' ? 'All' : STATE.la;
    return yearLabel + ' · ' + regionLabel + ' · ' + laLabel;
  }

  function shortYear(period) {
    var m = /^(\d{4})\/\d{2}(\d{2})$/.exec(period || '');
    return m ? (m[1] + '/' + m[2]) : (period || '');
  }

  function phaseIdsExceptTotal(meta) {
    var totalId = EES.resolveFilterOptionId(meta, 'phase_type_grouping', 'Total');
    return EES.allFilterOptionIds(meta, 'phase_type_grouping').filter(function (id) { return id !== totalId; });
  }

  function pupilNumbersBody(meta, periods) {
    return EES.buildQueryBody({
      eqFilterIds: totalPins(meta, ['phase_type_grouping']),
      inFilterIdGroups: [phaseIdsExceptTotal(meta)],
      location: currentLocation(meta),
      timePeriodsIn: periods,
      indicatorIds: [EES.resolveIndicatorId(meta, 'total_pupil_count')]
    });
  }

  function trendCaption(periods) {
    var lo = shortYear(periods[0].period);
    var hi = shortYear(periods[periods.length - 1].period);
    var regionLabel = STATE.region === 'All' ? 'All (England)' : STATE.region;
    var laLabel = STATE.la === 'All' ? 'All' : STATE.la;
    return lo + '–' + hi + ' · ' + regionLabel + ' · ' + laLabel;
  }

  function fmtCount(cell) {
    if (typeof cell.n === 'number') { return cell.n.toLocaleString('en-GB'); }
    return esc(cell.raw || 'n/a');
  }

  function fmtChange(v) {
    if (typeof v !== 'number' || !isFinite(v)) { return 'n/a'; }
    return (v > 0 ? '+' : '') + v.toFixed(1) + '%';
  }

  // The "Show phases" checkbox row. Each view keeps its OWN selection map at
  // STATE.selectedPhases[view] ({ <phase>: true|false }); a phase missing from
  // the map defaults to shown. Characteristics uses CANONICAL_PHASES (8, incl.
  // "Total"); Pupil numbers uses PUPIL_NUMBER_PHASES (7). Rebuilt on init and on
  // every view switch (from applyViewUI).
  function phasesForView() {
    return STATE.view === 'pupilNumbers' ? CALC.PUPIL_NUMBER_PHASES : CALC.CANONICAL_PHASES;
  }

  function phaseMap() {
    if (!STATE.selectedPhases) { STATE.selectedPhases = {}; }
    var v = STATE.view;
    return STATE.selectedPhases[v] || (STATE.selectedPhases[v] = {});
  }

  function renderActiveView() {
    if (STATE.view === 'pupilNumbers') {
      if (STATE.lastTrend) { renderTrend(STATE.lastTrend, STATE.lastTrendCaption); }
    } else if (STATE.lastTable) {
      renderTable(STATE.lastTable);
    }
  }

  function buildPhaseFilter() {
    var host = el('phaseFilter');
    if (!host) { return; }
    var map = phaseMap();
    var legend = host.querySelector('legend');
    host.innerHTML = '';
    if (legend) { host.appendChild(legend); }

    var toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.id = 'phaseAllToggle';
    toggle.className = 'phase-all';
    toggle.addEventListener('click', function () {
      var boxes = host.querySelectorAll('input[type="checkbox"]');
      var target = !allPhasesChecked();
      for (var i = 0; i < boxes.length; i++) { boxes[i].checked = target; }
      readPhaseFilter();
      syncPhaseAllToggle();
      renderActiveView();
    });
    host.appendChild(toggle);

    phasesForView().forEach(function (phase) {
      if (!(phase in map)) { map[phase] = true; }
      var label = document.createElement('label');
      var box = document.createElement('input');
      box.type = 'checkbox';
      box.value = phase;
      box.checked = map[phase] !== false;
      label.appendChild(box);
      label.appendChild(document.createTextNode(' ' + phase));
      host.appendChild(label);
    });
    syncPhaseAllToggle();
  }

  function allPhasesChecked() {
    var boxes = el('phaseFilter') ? el('phaseFilter').querySelectorAll('input[type="checkbox"]') : [];
    for (var i = 0; i < boxes.length; i++) { if (!boxes[i].checked) { return false; } }
    return boxes.length > 0;
  }

  function syncPhaseAllToggle() {
    var t = el('phaseAllToggle');
    if (t) { t.textContent = allPhasesChecked() ? 'Clear all' : 'Select all'; }
  }

  function readPhaseFilter() {
    var host = el('phaseFilter');
    if (!host) { return; }
    var map = phaseMap();
    var boxes = host.querySelectorAll('input[type="checkbox"]');
    for (var i = 0; i < boxes.length; i++) {
      map[boxes[i].value] = boxes[i].checked;
    }
  }

  function phaseSelected(phase) {
    var m = STATE.selectedPhases && STATE.selectedPhases[STATE.view];
    return !m || m[phase] !== false;
  }

  function refresh() {
    var mySeq = ++STATE.seq;
    return STATE.view === 'pupilNumbers'
      ? refreshPupilNumbers(mySeq)
      : refreshCharacteristics(mySeq);
  }

  function refreshCharacteristics(mySeq) {
    var m = STATE.metas;
    // Build the query bodies INSIDE the promise chain: the *Body() builders call
    // resolveFilterOptionId / resolveLocationId which throw synchronously on a
    // label miss. Wrapping here turns such a throw into a rejection the .catch
    // below can handle, instead of an uncaught exception that leaves a stale
    // table under the new selection.
    return Promise.resolve().then(function () {
      // The attendance dataset is republished weekly (unlike the annual SEN/FSM/
      // EAL census datasets) and is isolated in its own .catch: a failure there
      // — a query error, a label miss after a weekly DfE republish, latestWeek
      // throwing on an empty period list — must not blank out the other three,
      // stable metrics. It degrades to an empty Map (every cell n/a) instead.
      var attendancePivot = Promise.resolve().then(function () {
        if (!m.attendance) { throw new Error('attendance meta unavailable'); }
        return EES.runQuery(CFG.datasets.attendance, attendanceBody(m.attendance));
      }).then(function (res) {
        return CALC.pivotRows('attendance', EES.decodeRows(m.attendance, res));
      }).catch(function (e) {
        console.warn('attendance query failed, attendance columns will show n/a: ' + (e && e.message || e));
        return new Map();
      });
      return Promise.all([
        EES.runQuery(CFG.datasets.sen, senBody(m.sen)),
        EES.runQuery(CFG.datasets.fsm, fsmBody(m.fsm)),
        EES.runQuery(CFG.datasets.language, languageBody(m.language)),
        attendancePivot
      ]);
    }).then(function (res) {
      if (mySeq !== STATE.seq) { return; }
      var pivots = {
        sen: CALC.pivotRows('sen', EES.decodeRows(m.sen, res[0])),
        fsm: CALC.pivotRows('fsm', EES.decodeRows(m.fsm, res[1])),
        language: CALC.pivotRows('language', EES.decodeRows(m.language, res[2])),
        attendance: res[3]
      };
      STATE.lastTable = CALC.assembleTable(pivots);
      STATE.lastTableCaption = tableCaption();
      clearBanner();
      renderTable(STATE.lastTable);
    }).catch(function (e) {
      if (mySeq !== STATE.seq) { return; }
      showBanner('Couldn’t load data from the DfE statistics API — ' + (e && e.message || e) + '. Showing the last result.');
      // Never leave the transient "Loading…" placeholder on screen: restore the
      // last good table for this view, or state plainly that nothing loaded.
      if (STATE.lastTable) {
        renderTable(STATE.lastTable);
      } else {
        el('results').innerHTML = '<p>No data could be loaded.</p>';
      }
    });
  }

  function refreshPupilNumbers(mySeq) {
    return Promise.resolve().then(function () {
      return EES.loadMeta(CFG.datasets.pupilNumbers);
    }).then(function (meta) {
      var periods = CALC.latestPeriods(EES.timePeriodOptions(meta), 7);
      return EES.runQuery(CFG.datasets.pupilNumbers, pupilNumbersBody(meta, periods))
        .then(function (resp) { return { meta: meta, periods: periods, resp: resp }; });
    }).then(function (ctx) {
      if (mySeq !== STATE.seq) { return; }
      var rows = EES.decodeRows(ctx.meta, ctx.resp);
      var pivot = CALC.pivotPupilCounts(rows);
      STATE.lastTrend = CALC.assembleTrend(pivot, ctx.periods.map(function (p) { return p.period; }));
      STATE.lastTrendCaption = trendCaption(ctx.periods);
      clearBanner();
      renderTrend(STATE.lastTrend, STATE.lastTrendCaption);
    }).catch(function (e) {
      if (mySeq !== STATE.seq) { return; }
      showBanner('Couldn’t load data from the DfE statistics API — ' + (e && e.message || e) + '. Showing the last result.');
      // Never leave the transient "Loading…" placeholder on screen.
      if (STATE.lastTrend) {
        renderTrend(STATE.lastTrend, STATE.lastTrendCaption);
      } else {
        el('results').innerHTML = '<p>No data could be loaded.</p>';
        el('chart').innerHTML = '';
      }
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
    var shown = rows.filter(function (r) { return phaseSelected(r.phase); });
    if (!shown.length) {
      host.innerHTML = '<p>Select at least one phase to show.</p>';
      return;
    }
    var caption = STATE.lastTableCaption
      ? '<caption>' + esc(STATE.lastTableCaption) + '</caption>' : '';
    var head = '<thead><tr><th>Phase type</th>' +
      CALC.METRICS.map(function (mm) { return '<th>' + esc(mm.label) + '</th>'; }).join('') +
      '</tr></thead>';
    var body = '<tbody>' + shown.map(function (r) {
      return '<tr><th scope="row">' + esc(r.phase) + '</th>' +
        r.cells.map(function (c) {
          var full = (typeof c.n === 'number') ? ' title="' + esc(c.raw) + '"' : '';
          return '<td' + full + '>' + fmtCell(c) + '</td>';
        }).join('') + '</tr>';
    }).join('') + '</tbody>';
    host.innerHTML = '<table>' + caption + head + body + '</table>';
  }

  function renderTrend(trend, caption) {
    var host = el('results');
    var chartHost = el('chart');
    if (!trend || !trend.rows.length) {
      host.innerHTML = '<p>No data reported for this selection.</p>';
      chartHost.innerHTML = '';
      return;
    }
    var shown = trend.rows.filter(function (r) { return phaseSelected(r.phase); });
    if (!shown.length) {
      host.innerHTML = '<p>Select at least one phase to show.</p>';
      chartHost.innerHTML = '';
      return;
    }
    var winFrom = trend.periods[0];
    var winTo = trend.periods[trend.periods.length - 1];
    var cap = caption ? '<caption>' + esc(caption) + '</caption>' : '';
    var head = '<thead><tr><th>Phase type</th>' +
      trend.periods.map(function (p) { return '<th>' + esc(shortYear(p)) + '</th>'; }).join('') +
      '<th>Change</th>' +
      '</tr></thead>';
    var body = '<tbody>' + shown.map(function (r) {
      var chgClass = (typeof r.changePct === 'number' && isFinite(r.changePct))
        ? (r.changePct > 0 ? ' class="chg-pos"' : r.changePct < 0 ? ' class="chg-neg"' : '')
        : '';
      // Show the actual span only when it is narrower than the full window
      // (new / abolished LAs), otherwise the number alone.
      var span = '';
      if (r.changePct != null && (r.changeFrom !== winFrom || r.changeTo !== winTo)) {
        span = ' <span class="chg-span">(' + esc(shortYear(r.changeFrom) + '–' + shortYear(r.changeTo)) + ')</span>';
      }
      return '<tr><th scope="row">' + esc(r.phase) + '</th>' +
        r.cells.map(function (c) { return '<td>' + fmtCount(c) + '</td>'; }).join('') +
        '<td' + chgClass + '>' + esc(fmtChange(r.changePct)) + span + '</td>' +
        '</tr>';
    }).join('') + '</tbody>';
    host.innerHTML = '<table class="trend-table">' + cap + head + body + '</table>';

    // Colour each line by the phase's fixed position in PUPIL_NUMBER_PHASES, so a
    // phase keeps its colour regardless of which others are currently shown.
    var series = shown.map(function (r) {
      var ci = CALC.PUPIL_NUMBER_PHASES.indexOf(r.phase);
      return {
        label: r.phase,
        color: window.PC_CHART.PALETTE[(ci < 0 ? 0 : ci) % window.PC_CHART.PALETTE.length],
        points: r.indexed.map(function (v, x) { return { x: x, y: (typeof v === 'number' ? v : null) }; })
      };
    });
    window.PC_CHART.renderLineChart(chartHost, {
      xLabels: trend.periods.map(shortYear),
      yLabel: 'Index (first year with data = 100)',
      series: series
    });
  }

  function applyViewUI() {
    var pn = STATE.view === 'pupilNumbers';
    var yl = el('yearLabel'); if (yl) { yl.hidden = pn; }
    el('chart').hidden = !pn;
    el('trendNote').hidden = !pn;
    var pf = el('phaseFilter'); if (pf) { pf.hidden = false; }
    var cn = el('charNote'); if (cn) { cn.hidden = pn; }
    var h1 = el('pageTitle');
    if (h1) { h1.textContent = pn ? 'Pupil Numbers by Region' : 'Pupil Characteristics by Region'; }
    var btns = document.querySelectorAll('#viewToggle button');
    for (var i = 0; i < btns.length; i++) {
      var on = btns[i].getAttribute('data-view') === STATE.view;
      btns[i].setAttribute('aria-pressed', on ? 'true' : 'false');
      btns[i].classList.toggle('active', on);
    }
    // Rebuild the checkbox row for the active view (its own phase list + map).
    buildPhaseFilter();
  }

  function setView(view) {
    if (view !== 'characteristics' && view !== 'pupilNumbers') { return; }
    if (STATE.view === view) { return; }
    // Invalidate any in-flight request from the outgoing view so its response
    // can't render into the incoming view's chrome.
    ++STATE.seq;
    STATE.view = view;
    applyViewUI();
    // Show a transient placeholder so the other view's table is never left on
    // screen under the wrong caption.
    el('results').innerHTML = '<p>Loading…</p>';
    el('chart').innerHTML = '';
    // A toggle click is user intent, not typeahead — refresh now, don't wait on
    // the debounce timer. refresh() bumps STATE.seq again; still strictly rising.
    refresh();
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
    var vt = el('viewToggle');
    if (vt) {
      vt.addEventListener('click', function (e) {
        var b = (e.target && e.target.closest) ? e.target.closest('button[data-view]') : null;
        if (b) { setView(b.getAttribute('data-view')); }
      });
    }
    var pf = el('phaseFilter');
    if (pf) {
      pf.addEventListener('change', function () {
        readPhaseFilter();
        syncPhaseAllToggle();
        // Re-render the active view from the data already in hand — no refetch.
        renderActiveView();
      });
    }
  }

  function init() {
    var boot = el('boot');
    EES.loadAllMeta().then(function (metas) {
      STATE.metas = metas;
      populateSelectors();
      wire();
      applyViewUI();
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
    setView: setView,
    renderTrend: renderTrend,
    showBanner: showBanner,
    clearBanner: clearBanner
  };
})();
