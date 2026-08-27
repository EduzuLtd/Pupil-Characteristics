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

    log('SMOKE PASS');
  } catch (e) {
    log('SMOKE FAIL: ' + (e && e.stack || e));
  }
})();
