(async function () {
  var out = [];
  function log(msg) { out.push(msg); document.getElementById('out').textContent = out.join('\n'); }
  try {
    var E = window.PC_EES;
    var C = window.PC_CONFIG;
    var R = window.PC_REGIONS;
    var metas = await E.loadAllMeta();
    log('loadAllMeta OK: sen filters=' + metas.sen.filters.length +
        ' fsm filters=' + metas.fsm.filters.length +
        ' language filters=' + metas.language.filters.length);

    // Live cross-check: every region / LA name in regions.js must exist in EACH
    // dataset's location metadata. (Historical extras in the API that are not in
    // our map are fine; our-map-not-in-API is a failure.)
    var mappedLAs = [];
    R.REGIONS.forEach(function (r) { mappedLAs = mappedLAs.concat(R.REGION_TO_LAS[r]); });
    var metaNames = { sen: metas.sen, fsm: metas.fsm, language: metas.language };
    var crossCheckFailed = false;
    Object.keys(metaNames).forEach(function (key) {
      if (crossCheckFailed) { return; }
      var meta = metaNames[key];
      var apiLA = {};
      E.locationOptions(meta, 'LA').forEach(function (o) { apiLA[o.label] = 1; });
      var apiREG = {};
      E.locationOptions(meta, 'REG').forEach(function (o) { apiREG[o.label] = 1; });
      var missingLA = mappedLAs.filter(function (n) { return !apiLA[n]; });
      var missingREG = R.REGIONS.filter(function (n) { return !apiREG[n]; });
      if (missingLA.length || missingREG.length) {
        crossCheckFailed = true;
        log('SMOKE FAIL: ' + key + ' missing LA/REG: ' +
            missingLA.concat(missingREG).join(', '));
      }
    });
    if (crossCheckFailed) { return; }
    log('REGION/LA CROSS-CHECK OK: ' + mappedLAs.length +
        ' LA names + ' + R.REGIONS.length + ' region names present in all 3 metas');

    var natLabel = E.locationOptions(metas.sen, 'NAT')[0].label;
    log('NAT location label = "' + natLabel + '"');

    var body = E.buildQueryBody({
      eqFilterIds: [
        E.resolveFilterOptionId(metas.sen, 'hospital_school', 'Total'),
        E.resolveFilterOptionId(metas.sen, 'establishment_type', 'Total'),
        E.resolveFilterOptionId(metas.sen, 'phase_type_grouping', 'State-funded secondary'),
        E.resolveFilterOptionId(metas.sen, 'sen_provision', 'Education, health and care plan')
      ],
      location: { level: 'NAT', id: E.locationOptions(metas.sen, 'NAT')[0].id },
      timePeriod: { period: '2025/2026', code: 'AY' },
      indicatorIds: [E.resolveIndicatorId(metas.sen, 'pupil_percent')],
      pageSize: 5
    });
    var j = await E.runQuery(C.datasets.sen, body);
    var rows = E.decodeRows(metas.sen, j);
    var ehc = rows[0] && rows[0].values.pupil_percent.n;
    log('SEN query OK: ' + rows.length + ' row(s); national secondary EHC % = ' + ehc);

    if (rows.length !== 1) {
      log('SMOKE FAIL: expected exactly 1 national row after geographicLevels fix, got ' + rows.length);
      return;
    }
    if (!(ehc > 3.5 && ehc < 3.6)) {
      log('SMOKE FAIL: national secondary EHC % out of expected 3.5-3.6 band: ' + ehc);
      return;
    }

    // Multiphase LA-level check: geographicLevels + locations must scope to Hertfordshire LA only.
    var hertsId = E.resolveLocationId(metas.sen, 'LA', 'Hertfordshire');
    var mpBody = E.buildQueryBody({
      eqFilterIds: [
        E.resolveFilterOptionId(metas.sen, 'hospital_school', 'Total'),
        E.resolveFilterOptionId(metas.sen, 'establishment_type', 'Total')
      ],
      inFilterIdGroups: [
        [
          E.resolveFilterOptionId(metas.sen, 'sen_provision', 'Education, health and care plan'),
          E.resolveFilterOptionId(metas.sen, 'sen_provision', 'SEN support / SEN without an EHC plan')
        ],
        E.allFilterOptionIds(metas.sen, 'phase_type_grouping')
      ],
      location: { level: 'LA', id: hertsId },
      timePeriod: { period: '2025/2026', code: 'AY' },
      indicatorIds: [E.resolveIndicatorId(metas.sen, 'pupil_percent')],
      pageSize: 40
    });
    var mpJson = await E.runQuery(C.datasets.sen, mpBody);
    var mpRows = E.decodeRows(metas.sen, mpJson);

    if (!mpRows.length) {
      log('SMOKE FAIL: multiphase LA query returned no rows');
      return;
    }
    var nonLa = mpRows.filter(function (r) { return r.geographicLevel !== 'LA'; });
    if (nonLa.length) {
      log('SMOKE FAIL: multiphase query returned ' + nonLa.length +
          ' non-LA row(s) — geographicLevels clause not filtering');
      return;
    }
    var secEhc = mpRows.filter(function (r) {
      return r.filters.phase_type_grouping === 'State-funded secondary' &&
             r.filters.sen_provision === 'Education, health and care plan';
    })[0];
    if (!secEhc) {
      log('SMOKE FAIL: multiphase query missing State-funded secondary / EHC row');
      return;
    }
    if (Math.abs(secEhc.values.pupil_percent.n - 3.51088699954) > 1e-6) {
      log('SMOKE FAIL: multiphase secondary EHC % = ' + secEhc.values.pupil_percent.n +
          ' — value drifted vs the workbook baseline (3.51088699954); reconcile against the source');
      return;
    }
    log('MULTIPHASE OK: ' + mpRows.length + ' LA row(s); secondary EHC % = ' +
        secEhc.values.pupil_percent.n);

    // --- Pupil-numbers trend view: one query, 7 phases x latest 7 years ---
    var pnMeta = await E.loadMeta(C.datasets.pupilNumbers);
    var pnPeriods = window.PC_CALC.latestPeriods(E.timePeriodOptions(pnMeta), 7);
    if (pnPeriods.length !== 7) {
      log('SMOKE FAIL: expected 7 recent periods for pupilNumbers, got ' + pnPeriods.length);
      return;
    }
    var pnTotalId = E.resolveFilterOptionId(pnMeta, 'phase_type_grouping', 'Total');
    var pnPhaseIds = E.allFilterOptionIds(pnMeta, 'phase_type_grouping')
      .filter(function (id) { return id !== pnTotalId; });
    var pnPins = (pnMeta.filters || [])
      .filter(function (f) { return f.column !== 'phase_type_grouping'; })
      .map(function (f) { return E.resolveFilterOptionId(pnMeta, f.column, 'Total'); });
    var pnBody = E.buildQueryBody({
      eqFilterIds: pnPins,
      inFilterIdGroups: [pnPhaseIds],
      location: { level: 'NAT', id: E.locationOptions(pnMeta, 'NAT')[0].id },
      timePeriodsIn: pnPeriods,
      indicatorIds: [E.resolveIndicatorId(pnMeta, 'total_pupil_count')]
    });
    var pnJson = await E.runQuery(C.datasets.pupilNumbers, pnBody);
    var pnRows = E.decodeRows(pnMeta, pnJson);
    if (pnRows.length !== pnPhaseIds.length * 7) {
      log('SMOKE FAIL: pupilNumbers expected ' + (pnPhaseIds.length * 7) + ' rows, got ' + pnRows.length);
      return;
    }
    var pnTrend = window.PC_CALC.assembleTrend(
      window.PC_CALC.pivotPupilCounts(pnRows),
      pnPeriods.map(function (p) { return p.period; })
    );
    var prim = pnTrend.rows.filter(function (r) { return r.phase === 'State-funded primary'; })[0];
    var latestPrim = prim.cells[prim.cells.length - 1].n;
    if (!(latestPrim > 4300000 && latestPrim < 4700000)) {
      log('SMOKE FAIL: State-funded primary latest count out of band (4.3M-4.7M): ' + latestPrim);
      return;
    }
    if (prim.indexed[0] !== 100) {
      log('SMOKE FAIL: trend indexed base is not 100: ' + prim.indexed[0]);
      return;
    }
    log('PUPIL NUMBERS OK: ' + pnRows.length + ' rows; primary latest = ' +
        latestPrim.toLocaleString('en-GB') + '; indexed[0] = 100');

    // --- Attendance: live year-to-date %, relationship checks only (this feed
    // changes every week it is run, unlike the annual SEN/FSM/EAL anchors above) ---
    var attMeta = metas.attendance;
    var attWeek = window.PC_CALC.latestWeek(E.timePeriodOptions(attMeta));
    var attReasonIds = [
      E.resolveFilterOptionId(attMeta, 'attendance_reason', 'Overall attendance'),
      E.resolveFilterOptionId(attMeta, 'attendance_reason', 'Overall absence'),
      E.resolveFilterOptionId(attMeta, 'attendance_reason', 'All authorised'),
      E.resolveFilterOptionId(attMeta, 'attendance_reason', 'All unauthorised')
    ];
    var attPhaseIds = [
      E.resolveFilterOptionId(attMeta, 'education_phase', 'Primary'),
      E.resolveFilterOptionId(attMeta, 'education_phase', 'Secondary'),
      E.resolveFilterOptionId(attMeta, 'education_phase', 'Special')
    ];
    var attConstrained = ['attendance_reason', 'education_phase', 'time_frame', 'attendance_status', 'attendance_type'];
    var attPins = (attMeta.filters || [])
      .filter(function (f) { return attConstrained.indexOf(f.column) === -1; })
      .map(function (f) { return E.resolveFilterOptionId(attMeta, f.column, 'Total'); });
    var attBody = E.buildQueryBody({
      eqFilterIds: [E.resolveFilterOptionId(attMeta, 'time_frame', 'Year to date')].concat(attPins),
      inFilterIdGroups: [attReasonIds, attPhaseIds],
      location: { level: 'NAT', id: E.locationOptions(attMeta, 'NAT')[0].id },
      timePeriod: attWeek,
      indicatorIds: [E.resolveIndicatorId(attMeta, 'session_percent')]
    });
    var attJson = await E.runQuery(C.datasets.attendance, attBody);
    var attRows = E.decodeRows(attMeta, attJson);
    var attPivot = window.PC_CALC.pivotRows('attendance', attRows);

    var attPhases = ['State-funded primary', 'State-funded secondary', 'State-funded special school'];
    for (var pIdx = 0; pIdx < attPhases.length; pIdx++) {
      var ap = attPhases[pIdx];
      var cell = attPivot.get(ap);
      if (!cell) {
        log('SMOKE FAIL: attendance pivot missing phase ' + ap);
        return;
      }
      var a = cell.attendance.n, abs = cell.absence.n, auth = cell.authorisedAbsence.n, unauth = cell.unauthorisedAbsence.n;
      if (!(a > 0 && a <= 100)) {
        log('SMOKE FAIL: attendance % out of (0,100] for ' + ap + ': ' + a);
        return;
      }
      if (Math.abs((a + abs) - 100) > 0.5) {
        log('SMOKE FAIL: attendance + absence not ~100 for ' + ap + ': ' + (a + abs));
        return;
      }
      if (Math.abs((auth + unauth) - abs) > 0.5) {
        log('SMOKE FAIL: authorised + unauthorised not ~absence for ' + ap + ': ' + (auth + unauth) + ' vs ' + abs);
        return;
      }
    }
    log('ATTENDANCE OK: week ' + attWeek.label + '; primary attendance % = ' + attPivot.get('State-funded primary').attendance.n);

    log('SMOKE PASS');
  } catch (e) {
    log('SMOKE FAIL: ' + (e && e.stack || e));
  }
})();
