(async function () {
  var out = [];
  function log(msg) { out.push(msg); document.getElementById('out').textContent = out.join('\n'); }
  try {
    var E = window.PC_EES;
    var C = window.PC_CONFIG;
    var metas = await E.loadAllMeta();
    log('loadAllMeta OK: sen filters=' + metas.sen.filters.length +
        ' fsm filters=' + metas.fsm.filters.length +
        ' language filters=' + metas.language.filters.length);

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
    log('SEN query OK: ' + rows.length + ' row(s); national secondary EHC % = ' +
        (rows[0] && rows[0].values.pupil_percent.n));
    log('SMOKE PASS');
  } catch (e) {
    log('SMOKE FAIL: ' + (e && e.stack || e));
  }
})();
