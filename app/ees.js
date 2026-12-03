(function () {
  var CFG = window.PC_CONFIG;
  var SUPPRESSED = { 'c': 1, 'x': 1, 'z': 1, 'low': 1, '': 1 };

  function parseValue(raw) {
    if (raw == null) { return { n: null, raw: '' }; }
    var s = String(raw);
    if (Object.prototype.hasOwnProperty.call(SUPPRESSED, s.toLowerCase())) { return { n: null, raw: s }; }
    var n = Number(s);
    return isFinite(n) ? { n: n, raw: s } : { n: null, raw: s };
  }

  function findFilter(meta, column) {
    var f = (meta.filters || []).filter(function (x) { return x.column === column; })[0];
    if (!f) { throw new Error('meta: no filter column "' + column + '"'); }
    return f;
  }

  function resolveFilterOptionId(meta, column, label) {
    var f = findFilter(meta, column);
    var o = (f.options || []).filter(function (x) { return x.label === label; })[0];
    if (!o) { throw new Error('meta: filter "' + column + '" has no option "' + label + '"'); }
    return o.id;
  }

  function resolveIndicatorId(meta, column) {
    var i = (meta.indicators || []).filter(function (x) { return x.column === column; })[0];
    if (!i) { throw new Error('meta: no indicator column "' + column + '"'); }
    return i.id;
  }

  function levelGroup(meta, levelCode) {
    return (meta.locations || []).filter(function (l) { return l.level && l.level.code === levelCode; })[0];
  }

  function locationOptions(meta, levelCode) {
    var g = levelGroup(meta, levelCode);
    return g ? (g.options || []).map(function (o) { return { id: o.id, label: o.label, code: o.code }; }) : [];
  }

  function resolveLocationId(meta, levelCode, label) {
    var g = levelGroup(meta, levelCode);
    if (!g) { throw new Error('meta: no location level "' + levelCode + '"'); }
    var o = (g.options || []).filter(function (x) { return x.label === label; })[0];
    if (!o) { throw new Error('meta: level "' + levelCode + '" has no location "' + label + '"'); }
    return o.id;
  }

  function timePeriodOptions(meta) {
    return (meta.timePeriods || []).map(function (t) { return { period: t.period, code: t.code, label: t.label }; });
  }

  // every option id for a filter column; [] if the column is absent
  function allFilterOptionIds(meta, column) {
    var f = (meta.filters || []).filter(function (x) { return x.column === column; })[0];
    return f ? (f.options || []).map(function (o) { return o.id; }) : [];
  }

  function buildQueryBody(opts) {
    var and = [];
    (opts.eqFilterIds || []).forEach(function (id) { and.push({ filters: { eq: id } }); });
    (opts.inFilterIdGroups || []).forEach(function (group) { and.push({ filters: { in: group } }); });
    and.push({ geographicLevels: { eq: opts.location.level } });
    and.push({ locations: { eq: { level: opts.location.level, id: opts.location.id } } });
    if (opts.timePeriodsIn && opts.timePeriodsIn.length) {
      and.push({ timePeriods: { in: opts.timePeriodsIn.map(function (t) {
        return { period: t.period, code: t.code };
      }) } });
    } else {
      and.push({ timePeriods: { eq: { period: opts.timePeriod.period, code: opts.timePeriod.code } } });
    }
    return { criteria: { and: and }, indicators: opts.indicatorIds, page: 1, pageSize: opts.pageSize || 100 };
  }

  function decodeRows(meta, apiJson) {
    // Keyed by FILTER id, not option id: opaque 5-char option ids are only unique
    // within their own filter and can collide across filters.
    var filterById = {};
    (meta.filters || []).forEach(function (f) {
      var optionsById = {};
      (f.options || []).forEach(function (o) { optionsById[o.id] = o.label; });
      filterById[f.id] = { column: f.column, optionsById: optionsById };
    });
    var indIdToCol = {};
    (meta.indicators || []).forEach(function (i) { indIdToCol[i.id] = i.column; });

    return (apiJson.results || []).map(function (row) {
      var filters = {};
      Object.keys(row.filters || {}).forEach(function (fid) {
        var fdef = filterById[fid];
        if (!fdef) { return; }
        var label = fdef.optionsById[row.filters[fid]];
        if (label != null) { filters[fdef.column] = label; }
      });
      var values = {};
      Object.keys(row.values || {}).forEach(function (iid) {
        var col = indIdToCol[iid];
        if (col) { values[col] = parseValue(row.values[iid]); }
      });
      return {
        geographicLevel: row.geographicLevel,
        period: row.timePeriod && row.timePeriod.period,
        filters: filters,
        values: values
      };
    });
  }

  var META_MEM = {};

  function cacheGet(id) {
    if (META_MEM[id]) { return META_MEM[id]; }
    try {
      var s = window.sessionStorage.getItem('pc_meta_' + id);
      if (s) { META_MEM[id] = JSON.parse(s); return META_MEM[id]; }
    } catch (e) { /* sessionStorage unavailable */ }
    return null;
  }

  function cacheSet(id, meta) {
    META_MEM[id] = meta;
    try { window.sessionStorage.setItem('pc_meta_' + id, JSON.stringify(meta)); } catch (e) { /* ignore */ }
  }

  function loadMeta(datasetId) {
    var hit = cacheGet(datasetId);
    if (hit) { return Promise.resolve(hit); }
    return fetch(CFG.apiBase + '/data-sets/' + datasetId + '/meta').then(function (r) {
      if (!r.ok) { throw new Error('meta ' + datasetId + ': HTTP ' + r.status); }
      return r.json();
    }).then(function (meta) { cacheSet(datasetId, meta); return meta; });
  }

  function loadAllMeta() {
    var d = CFG.datasets;
    // The attendance dataset's meta load is isolated: unlike sen/fsm/language
    // (stable annual census datasets, allowed to fail together), it is
    // republished weekly and a failure here must not block the other three —
    // callers see `attendance: null` and degrade their attendance columns
    // instead of losing every metric.
    var attendanceMeta = loadMeta(d.attendance).catch(function (e) {
      console.warn('loadAllMeta: attendance meta failed to load: ' + (e && e.message || e));
      return null;
    });
    return Promise.all([loadMeta(d.sen), loadMeta(d.fsm), loadMeta(d.language), attendanceMeta]).then(function (a) {
      return { sen: a[0], fsm: a[1], language: a[2], attendance: a[3] };
    });
  }

  function runQuery(datasetId, body) {
    return fetch(CFG.apiBase + '/data-sets/' + datasetId + '/query', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).then(function (r) {
      return r.text().then(function (text) {
        var j = null;
        try { j = text ? JSON.parse(text) : null; } catch (e) { /* non-JSON body */ }

        if (!r.ok) {
          var detail = (j && j.errors) ? JSON.stringify(j.errors) : ('HTTP ' + r.status);
          throw new Error('query ' + datasetId + ': ' + detail);
        }
        if (!j) {
          throw new Error('query ' + datasetId + ': non-JSON response (HTTP ' + r.status + ')');
        }

        // Truncation guard: the whole result set must fit one page, or we would
        // render a table built from a partial answer.
        if (j.paging && j.paging.totalResults > j.paging.pageSize) {
          var msg = 'query ' + datasetId + ': ' + j.paging.totalResults +
            ' results exceed pageSize ' + j.paging.pageSize;
          if (j.warnings && j.warnings.length) {
            msg += ' (warnings: ' + JSON.stringify(j.warnings) + ')';
          }
          throw new Error(msg);
        }
        if (j.warnings && j.warnings.length) { console.warn(datasetId, j.warnings); }

        return j;
      });
    });
  }

  window.PC_EES = {
    parseValue: parseValue,
    loadMeta: loadMeta,
    loadAllMeta: loadAllMeta,
    runQuery: runQuery,
    resolveFilterOptionId: resolveFilterOptionId,
    resolveIndicatorId: resolveIndicatorId,
    resolveLocationId: resolveLocationId,
    locationOptions: locationOptions,
    timePeriodOptions: timePeriodOptions,
    allFilterOptionIds: allFilterOptionIds,
    buildQueryBody: buildQueryBody,
    decodeRows: decodeRows
  };
})();
