(function () {
  var results = [];
  function record(name, pass, detail) { results.push({ name: name, pass: pass, detail: detail || '' }); }

  window.assert = function (name, cond, detail) { record(name, !!cond, detail); };

  window.assertEqual = function (name, got, want) {
    record(name, got === want, 'got ' + JSON.stringify(got) + ' want ' + JSON.stringify(want));
  };

  window.assertClose = function (name, got, want, eps) {
    eps = (eps == null) ? 1e-9 : eps;
    var ok = (typeof got === 'number') && isFinite(got) && Math.abs(got - want) <= eps;
    record(name, ok, 'got ' + got + ' want ' + want + ' eps ' + eps);
  };

  window.runTests = function (fn) {
    try { fn(); } catch (e) { record('SUITE THREW', false, String((e && e.stack) || e)); }
    var failed = results.filter(function (r) { return !r.pass; });
    var lines = results.map(function (r) {
      return (r.pass ? 'PASS' : 'FAIL') + '  ' + r.name + (r.pass ? '' : '  -- ' + r.detail);
    });
    lines.push('');
    lines.push((results.length - failed.length) + ' passed, ' + failed.length + ' failed');
    var pre = document.createElement('pre');
    pre.textContent = lines.join('\n');
    document.body.appendChild(pre);
    document.title = 'TESTS: ' + (results.length - failed.length) + ' passed, ' + failed.length + ' failed';
  };
})();
