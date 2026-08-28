(function () {
  // 7 distinct hues, legible on light and dark backgrounds; index-aligned to PUPIL_NUMBER_PHASES.
  var PALETTE = ['#1f77b4', '#d62728', '#2ca02c', '#9467bd', '#ff7f0e', '#17becf', '#8c564b'];

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function renderLineChart(hostEl, spec) {
    var W = spec.width || 640;
    var padL = 52, padR = 14, padT = 12;
    // Plot area + x-axis label band are fixed; total height grows with the
    // number of legend rows so the last row always sits inside the viewBox.
    var plotH = spec.plotH || 242;
    var plotW = W - padL - padR;
    var n = spec.xLabels.length;

    var allY = [];
    spec.series.forEach(function (s) {
      s.points.forEach(function (p) {
        if (typeof p.y === 'number' && isFinite(p.y)) { allY.push(p.y); }
      });
    });
    var yMin = allY.length ? Math.min.apply(null, allY) : 0;
    var yMax = allY.length ? Math.max.apply(null, allY) : 100;
    var sc = window.PC_CALC.niceScale(yMin, yMax);

    function xAt(i) { return padL + (n <= 1 ? plotW / 2 : (i / (n - 1)) * plotW); }
    function yAt(v) { return padT + plotH - ((v - sc.min) / (sc.max - sc.min)) * plotH; }

    // --- Legend layout first: measure each item (swatch + gap + label + gap),
    // wrap BEFORE drawing when it would overrun the right edge, and count rows so
    // the SVG height below can grow to contain them.
    var legend = [];
    var lx = padL, ly = padT + plotH + 36;
    var legendRows = 1;
    spec.series.forEach(function (s) {
      var itemW = 14 + Math.max(60, String(s.label).length * 6.2) + 14;
      if (lx + itemW > W - padR) { lx = padL; ly += 16; legendRows += 1; }
      legend.push('<rect x="' + lx + '" y="' + (ly - 8) + '" width="10" height="10" fill="' + esc(s.color) + '"/>');
      legend.push('<text x="' + (lx + 14) + '" y="' + ly + '" class="tc-axis">' + esc(s.label) + '</text>');
      lx += itemW;
    });

    var H = padT + plotH + 24 + legendRows * 16 + 8;

    var out = [];
    out.push('<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(spec.yLabel) + '">');

    sc.ticks.forEach(function (t) {
      var y = yAt(t).toFixed(1);
      out.push('<line x1="' + padL + '" y1="' + y + '" x2="' + (W - padR) + '" y2="' + y + '" class="tc-grid"/>');
      out.push('<text x="' + (padL - 6) + '" y="' + (yAt(t) + 3).toFixed(1) + '" text-anchor="end" class="tc-axis">' + esc(t) + '</text>');
    });

    spec.xLabels.forEach(function (lab, i) {
      // First/last labels sit on the plot edges — anchor them inward so a wide
      // label (e.g. "2025/26") does not overrun the viewBox.
      var anchor = i === 0 ? 'start' : (i === n - 1 ? 'end' : 'middle');
      out.push('<text x="' + xAt(i).toFixed(1) + '" y="' + (padT + plotH + 16) + '" text-anchor="' + anchor + '" class="tc-axis">' + esc(lab) + '</text>');
    });

    var midY = padT + plotH / 2;
    out.push('<text x="12" y="' + midY.toFixed(1) + '" text-anchor="middle" class="tc-axis" transform="rotate(-90 12 ' + midY.toFixed(1) + ')">' + esc(spec.yLabel) + '</text>');

    spec.series.forEach(function (s) {
      var segs = [], cur = [];
      s.points.forEach(function (p) {
        if (typeof p.y === 'number' && isFinite(p.y)) {
          cur.push(xAt(p.x).toFixed(1) + ',' + yAt(p.y).toFixed(1));
        } else if (cur.length) { segs.push(cur); cur = []; }
      });
      if (cur.length) { segs.push(cur); }
      segs.forEach(function (pts) {
        if (pts.length >= 2) {
          out.push('<polyline points="' + pts.join(' ') + '" fill="none" stroke="' + esc(s.color) + '" stroke-width="2"/>');
        }
      });
      var last = null;
      for (var k = s.points.length - 1; k >= 0; k--) {
        if (typeof s.points[k].y === 'number' && isFinite(s.points[k].y)) { last = s.points[k]; break; }
      }
      if (last) {
        out.push('<circle cx="' + xAt(last.x).toFixed(1) + '" cy="' + yAt(last.y).toFixed(1) + '" r="2.5" fill="' + esc(s.color) + '"/>');
      }
    });

    out.push(legend.join(''));

    out.push('</svg>');
    hostEl.innerHTML = out.join('');
  }

  window.PC_CHART = { PALETTE: PALETTE, renderLineChart: renderLineChart };
})();
