// Aperture — the dashboard. Renders window.RADAR (written by main.ts) with no network.
// Views: #/board[?q=&cat=&watch=1], #/detail/<slug>, #/live, #/ledger, #/method.

(function () {
  'use strict';
  var R = window.RADAR;
  var view = document.getElementById('view');
  var tabs = document.getElementById('tabs');
  document.getElementById('src').textContent = R.source + ' · as of ' + R.as_of;

  function money(n) {
    if (n === null || n === undefined) return '—';
    var abs = Math.abs(n);
    var sign = n < 0 ? '−' : '';
    if (abs >= 1e9) return sign + '$' + (abs / 1e9).toFixed(2) + 'B';
    if (abs >= 1e6) return sign + '$' + (abs / 1e6).toFixed(1) + 'M';
    if (abs >= 1e3) return sign + '$' + (abs / 1e3).toFixed(1) + 'K';
    return sign + '$' + abs.toFixed(0);
  }
  function moneyFull(n) {
    if (n === null || n === undefined) return '—';
    return '$' + Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function pct(n) {
    if (n === null || n === undefined) return '—';
    var cls = n > 0 ? 'pos' : n < 0 ? 'neg' : '';
    return '<span class="' + cls + '">' + (n > 0 ? '+' : '') + n.toFixed(1) + '%</span>';
  }
  function esc(s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function ageText(d) {
    if (d === null || d === undefined) return 'unknown';
    if (d < 30) return d + 'd';
    if (d < 365) return (d / 30).toFixed(0) + 'mo';
    return (d / 365).toFixed(1) + 'y';
  }
  var WATCH = null; // filled below from data when present

  function statCards() {
    var el = document.getElementById('stats');
    var v = R.validation;
    el.innerHTML =
      stat(R.board_size, 'ranked') +
      stat(R.watchlist_size, 'on watchlist') +
      stat(R.protocols_total, 'accounted') +
      stat(v.model_fold_old_to_new + ' / ' + v.model_fold_new_to_old + ' dex', 'value error, held out') +
      stat('AUC ' + v.odds_auc_old_to_new + ' / ' + v.odds_auc_new_to_old, 'peer odds, strict held out');
    function stat(b, label) { return '<div class="stat"><b>' + esc(b) + '</b><span>' + esc(label) + '</span></div>'; }
  }

  function parseHash() {
    var h = location.hash || '#/board';
    var parts = h.slice(2).split('?');
    var path = parts[0] || 'board';
    var q = {};
    (parts[1] || '').split('&').forEach(function (kv) {
      if (!kv) return;
      var i = kv.indexOf('=');
      q[decodeURIComponent(kv.slice(0, i))] = decodeURIComponent(kv.slice(i + 1));
    });
    return { path: path, q: q };
  }

  function setTab(name) {
    Array.prototype.forEach.call(tabs.querySelectorAll('a'), function (a) {
      a.classList.toggle('on', a.getAttribute('data-view') === name);
    });
  }

  // ---------------------------------------------------------------- board
  var sortKey = 'rank';
  var sortDir = 1;
  var boardState = { q: '', cat: '', watch: false };

  function boardRows() {
    var rows = R.rows.slice();
    if (boardState.watch && WATCH) rows = rows.filter(function (r) { return WATCH.has(r.slug); });
    if (boardState.cat) rows = rows.filter(function (r) { return (r.category || 'None') === boardState.cat; });
    if (boardState.q) {
      var q = boardState.q.toLowerCase();
      rows = rows.filter(function (r) {
        return r.name.toLowerCase().indexOf(q) >= 0 || r.slug.indexOf(q) >= 0 ||
          (r.category || '').toLowerCase().indexOf(q) >= 0;
      });
    }
    var key = sortKey;
    rows.sort(function (a, b) {
      var av = a[key], bv = b[key];
      if (av === null || av === undefined) av = -Infinity;
      if (bv === null || bv === undefined) bv = -Infinity;
      var d = av < bv ? -1 : av > bv ? 1 : (a.slug < b.slug ? -1 : 1);
      return d * sortDir;
    });
    return rows;
  }

  function renderBoard() {
    setTab('board');
    var cats = [];
    var seen = {};
    R.rows.forEach(function (r) {
      var c = r.category || 'None';
      if (!seen[c]) { seen[c] = 1; cats.push(c); }
    });
    cats.sort();
    var rows = boardRows();
    var html = '<h2>The board</h2>' +
      '<p class="lede">Every pre-token protocol that passes the integrity strip, ranked by <b>expected launch value</b> — ' +
      'a Huber size curve fitted on the tokenized peers (TVL, and how long the protocol has run), times damped peer launch odds. ' +
      'Click a row for its detail view, scatter plot and farm plan.</p>' +
      '<div class="toolbar">' +
      '<input type="search" id="fq" placeholder="Search name, slug or category…" value="' + esc(boardState.q) + '">' +
      '<select id="fcat"><option value="">All categories</option>' +
      cats.map(function (c) { return '<option' + (boardState.cat === c ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') +
      '</select>' +
      '<label><input type="checkbox" id="fwatch"' + (boardState.watch ? ' checked' : '') + '> Watchlist only</label>' +
      '<span class="count" id="fcount"></span></div>' +
      '<div class="tablewrap"><table><thead><tr>' +
      '<th data-k="rank">Rank</th><th data-k="name">Protocol</th><th data-k="category">Category</th>' +
      '<th data-k="tvl_usd" class="num">TVL</th><th data-k="change_7d" class="num">7d</th>' +
      '<th data-k="age_days" class="num">No token for</th><th data-k="launch_odds" class="num">Launch odds</th>' +
      '<th data-k="implied_value_usd" class="num">Implied value</th><th data-k="net_per_hour_usd" class="num">Net $/h</th>' +
      '<th class="num">Rank range</th></tr></thead><tbody id="tbody"></tbody></table></div>' +
      '<p class="note">Net $/h is pro-rata farm economics under stated assumptions (Method page): ' +
      '5% of implied value reaches farmers, 10,000 farmers split it, 8 transactions over 90 days, 6 hours of work. ' +
      'Negative means farming loses money at that split — the radar says so, instead of hiding it.</p>';
    view.innerHTML = html;
    var tbody = document.getElementById('tbody');
    function paint() {
      var rs = boardRows();
      document.getElementById('fcount').textContent = rs.length + ' of ' + R.rows.length + ' rows';
      tbody.innerHTML = rs.map(function (r) {
        var tag = WATCH && WATCH.has(r.slug)
          ? '<span class="pill watch">watchlist</span>'
          : '<span class="pill early">early</span>';
        return '<tr class="rowlink" data-slug="' + esc(r.slug) + '">' +
          '<td><span class="rank">#' + r.rank + '</span></td>' +
          '<td class="name">' + esc(r.name) + ' <small>' + esc(r.slug) + ' · ' + esc((r.chains || []).slice(0, 3).join(', ')) + '</small></td>' +
          '<td>' + esc(r.category || '—') + ' ' + tag + '</td>' +
          '<td class="num">' + money(r.tvl_usd) + '</td>' +
          '<td class="num">' + pct(r.change_7d) + '</td>' +
          '<td class="num">' + ageText(r.age_days) + '</td>' +
          '<td class="num">' + (r.launch_odds * 100).toFixed(0) + '%</td>' +
          '<td class="num"><b>' + money(r.implied_value_usd) + '</b></td>' +
          '<td class="num ' + (r.net_per_hour_usd >= 0 ? 'pos' : 'neg') + '">' + (r.net_per_hour_usd >= 0 ? '+' : '') + '$' + r.net_per_hour_usd.toFixed(2) + '</td>' +
          '<td class="num">#' + r.rank_lo + '–#' + r.rank_hi + '</td></tr>';
      }).join('') || '<tr><td colspan="10"><div class="empty">No protocols match this filter.</div></td></tr>';
    }
    paint();
    document.getElementById('fq').addEventListener('input', function (e) { boardState.q = e.target.value; paint(); });
    document.getElementById('fcat').addEventListener('change', function (e) { boardState.cat = e.target.value; paint(); });
    document.getElementById('fwatch').addEventListener('change', function (e) { boardState.watch = e.target.checked; paint(); });
    view.querySelectorAll('th[data-k]').forEach(function (th) {
      th.addEventListener('click', function () {
        var k = th.getAttribute('data-k');
        if (sortKey === k) sortDir = -sortDir; else { sortKey = k; sortDir = k === 'rank' ? 1 : -1; }
        paint();
      });
    });
    tbody.addEventListener('click', function (e) {
      var tr = e.target.closest('tr[data-slug]');
      if (tr) location.hash = '#/detail/' + tr.getAttribute('data-slug');
    });
  }

  // ---------------------------------------------------------------- detail
  function renderDetail(slug) {
    var r = null;
    R.rows.forEach(function (row) { if (row.slug === slug) r = row; });
    if (!r) { view.innerHTML = '<p class="empty">No ranked protocol named ' + esc(slug) + '.</p>'; return; }
    setTab('board');
    var v = R.validation;
    var sqrtOdds = Math.sqrt(r.launch_odds);
    var html = '<p><a href="#/board">← Back to the board</a></p>' +
      '<div class="detail-head"><h2>' + esc(r.name) + '</h2><span class="pill watch">rank #' + r.rank + '</span>' +
      '<span class="pill">' + esc(r.category || 'no category') + '</span><span class="pill">' + esc((r.chains || []).join(' · ') || 'no chain') + '</span></div>' +
      '<p class="lede">' + esc(r.slug) + ' records no token, has run ' + ageText(r.age_days) + ' with none, and holds ' +
      money(r.tvl_usd) + ' of TVL' + (r.change_7d === null ? '' : ' (' + (r.change_7d > 0 ? '+' : '') + r.change_7d.toFixed(1) + '% in 7 days)') + '.</p>' +
      '<div class="waterfall">' +
      wf('TVL', money(r.tvl_usd), 'the snapshot\u2019s own figure') +
      '<div class="wf op">× curve</div>' +
      wf('Curve value', money(r.curve_value_usd), 'the size curve at this TVL and age') +
      '<div class="wf op">× √odds</div>' +
      wf('Launch odds', (r.launch_odds * 100).toFixed(0) + '%', 'damped: √' + (r.launch_odds * 100).toFixed(0) + '% = ' + sqrtOdds.toFixed(2)) +
      '<div class="wf op">=</div>' +
      wf('Implied value', money(r.implied_value_usd), 'expected launch value', 'out') +
      '</div>' +
      '<div class="cards">' +
      '<div class="card"><h4>Rank range (bootstrap)</h4><div class="big">#' + r.rank_lo + ' – #' + r.rank_hi + '</div>' +
      '<p>200 resamples of the ' + v.curve_peers + ' fitted peers; the 10th–90th percentile of this protocol\u2019s rank.</p></div>' +
      '<div class="card"><h4>Net farm economics</h4><div class="big">' + (r.net_per_hour_usd >= 0 ? '+' : '') + '$' + r.net_per_hour_usd.toFixed(2) + ' / h</div>' +
      '<p>Pro-rata under stated assumptions; see the Method page. ' + (r.net_per_hour_usd < 0 ? 'At the assumed split this farm loses money.' : 'At the assumed split this farm pays.') + '</p></div>' +
      '<div class="card"><h4>Size-curve fit</h4><div class="big">' + v.curve_median_abs_resid_dex + ' dex</div>' +
      '<p>Median absolute residual of the curve on its ' + v.curve_peers + ' peers; held-out error ' + v.model_fold_old_to_new + ' / ' + v.model_fold_new_to_old + ' dex.</p></div>' +
      '<div class="card"><h4>Brand family</h4><div class="big">' + r.sibling_tokens + ' of ' + r.siblings + '</div>' +
      '<p>' + (r.siblings ? 'Sibling products in the snapshot that record a token. The odds read this, never ' + esc(r.name) + '’s own record.' : 'No sibling product in the snapshot: the odds rest on size, age, growth and chains alone.') + '</p></div>' +
      '</div>' +
      '<p class="note">' + esc(v.curve_formula) + '</p>' +
      '<div class="grid2"><div class="panel"><h3>On the size curve</h3><div id="scatter"></div>' +
      '<p class="note">Each dot is a tokenized peer (TVL vs market cap). The line is the fitted curve at ' + esc(r.name) + '’s own age; the amber dot is its implied value, below the line by the damped odds.</p>' +
      '<h3>What the model read</h3><dl class="kv">' +
      '<dt>TVL</dt><dd>' + moneyFull(r.tvl_usd) + ' across ' + (r.chains || []).length + ' chain' + ((r.chains || []).length === 1 ? '' : 's') + '</dd>' +
      '<dt>7-day growth</dt><dd>' + (r.change_7d === null ? 'unreported' : (r.change_7d > 0 ? '+' : '') + r.change_7d.toFixed(1) + '%') + '</dd>' +
      '<dt>No token for</dt><dd>' + (r.age_days === null ? 'no listing date, read as the oldest' : r.age_days + ' days since ' + esc(r.listed_at)) + '</dd>' +
      '<dt>Curve slope here</dt><dd>' + curveSlope(r).toFixed(2) + ' dex of value per dex of TVL at this age</dd>' +
      '<dt>Launch odds</dt><dd>' + (r.launch_odds * 100).toFixed(1) + '%, from a fit that never trained on this protocol</dd>' +
      '</dl></div>' +
      '<div class="panel"><h3>Farm plan</h3><ol class="steps">' +
      r.farm_steps.map(function (s) {
        var m = s.match(/^(.*?) Cost: (.*?)\. Time: (.*?)\.?$/);
        if (!m) return '<li>' + esc(s) + '</li>';
        return '<li>' + esc(m[1]) + '<br><span>Cost: ' + esc(m[2]) + ' · Time: ' + esc(m[3]) + '</span></li>';
      }).join('') + '</ol></div></div>';
    view.innerHTML = html;
    function wf(label, big, note, cls) {
      return '<div class="wf' + (cls ? ' ' + cls : '') + '"><span>' + label + '</span><b>' + big + '</b><span>' + note + '</span></div>';
    }
    drawScatter(document.getElementById('scatter'), r);
  }

  /** The fitted curve's slope at a row's own profile, from the grid main.ts evaluated it on. */
  function curveSlope(row) {
    var g = R.curve_grid, p = row.curve_pts, n = g.length - 1;
    return (p[n] - p[0]) / (g[n] - g[0]);
  }

  function drawScatter(el, row) {
    var W = 560, H = 300, pad = 34;
    var pts = R.peers.filter(function (p) { return p.mcap_usd > 0 && p.tvl_usd > 0; });
    var xs = pts.map(function (p) { return Math.log10(p.tvl_usd); });
    var ys = pts.map(function (p) { return Math.log10(p.mcap_usd); });
    xs.push(Math.log10(row.tvl_usd)); ys.push(Math.log10(row.implied_value_usd));
    var grid = R.curve_grid;
    var x0 = grid[0], x1 = grid[grid.length - 1];
    ys = ys.concat(row.curve_pts);
    var y0 = Math.min.apply(null, ys) - 0.2, y1 = Math.max.apply(null, ys) + 0.2;
    function X(x) { return pad + ((x - x0) / (x1 - x0)) * (W - 2 * pad); }
    function Y(y) { return H - pad - ((y - y0) / (y1 - y0)) * (H - 2 * pad); }
    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="Size curve scatter plot">';
    s += '<rect x="0" y="0" width="' + W + '" height="' + H + '" fill="#0d1524"/>';
    for (var g = Math.ceil(x0); g <= x1; g++) {
      s += '<line x1="' + X(g) + '" y1="' + pad + '" x2="' + X(g) + '" y2="' + (H - pad) + '" stroke="#1e2a3f"/>';
      s += '<text x="' + X(g) + '" y="' + (H - 14) + '" fill="#5b6d84" font-size="10" text-anchor="middle">10^' + g + '</text>';
    }
    for (var h = Math.ceil(y0); h <= y1; h++) {
      s += '<line x1="' + pad + '" y1="' + Y(h) + '" x2="' + (W - pad) + '" y2="' + Y(h) + '" stroke="#1e2a3f"/>';
      s += '<text x="8" y="' + (Y(h) + 3) + '" fill="#5b6d84" font-size="10">10^' + h + '</text>';
    }
    // The curve at this row's own profile, as main.ts evaluated it on the shared grid.
    s += '<polyline fill="none" stroke="#4cc9d8" stroke-width="2" points="' +
      row.curve_pts.map(function (y, i) { return X(grid[i]).toFixed(1) + ',' + Y(y).toFixed(1); }).join(' ') + '"/>';
    pts.forEach(function (p) {
      s += '<circle cx="' + X(Math.log10(p.tvl_usd)).toFixed(1) + '" cy="' + Y(Math.log10(p.mcap_usd)).toFixed(1) + '" r="2.5" fill="#8ba0b8" opacity="0.7"/>';
    });
    s += '<circle cx="' + X(Math.log10(row.tvl_usd)).toFixed(1) + '" cy="' + Y(Math.log10(row.implied_value_usd)).toFixed(1) + '" r="6" fill="#f5b942" stroke="#0a0f1a" stroke-width="2"/>';
    s += '<text x="' + (X(Math.log10(row.tvl_usd)) + 10) + '" y="' + (Y(Math.log10(row.implied_value_usd)) - 8) + '" fill="#f5b942" font-size="11">' + esc(row.name) + '</text>';
    s += '<text x="' + (W / 2) + '" y="' + (H - 2) + '" fill="#5b6d84" font-size="10" text-anchor="middle">TVL (log scale)</text>';
    s += '</svg>';
    el.innerHTML = s;
  }

  // ---------------------------------------------------------------- live
  function renderLive() {
    setTab('live');
    view.innerHTML = '<h2>Live tokens</h2>' +
      '<p class="lede">Protocols whose token already trades, by the market\u2019s own market cap — never mixed into the ranked board. ' +
      'These ' + R.live.length + ' are the largest; the curve is fitted on all ' + R.validation.curve_peers + ' peers that carry a market cap.</p>' +
      '<div class="tablewrap"><table><thead><tr><th>Protocol</th><th>Category</th><th class="num">TVL</th><th class="num">Market cap</th><th class="num">mcap / TVL</th><th class="num">7d</th></tr></thead><tbody>' +
      R.live.map(function (p) {
        return '<tr><td class="name">' + esc(p.name) + ' <small>' + esc(p.slug) + '</small></td><td>' + esc(p.category || '—') + '</td>' +
          '<td class="num">' + money(p.tvl_usd) + '</td><td class="num">' + money(p.mcap_usd) + '</td>' +
          '<td class="num">' + (p.mcap_usd && p.tvl_usd ? (p.mcap_usd / p.tvl_usd).toFixed(2) + '×' : '—') + '</td>' +
          '<td class="num">' + pct(p.change_7d) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }

  // ---------------------------------------------------------------- ledger
  function renderLedger() {
    setTab('ledger');
    var byReason = {};
    R.quarantine.forEach(function (q) { byReason[q.reason] = (byReason[q.reason] || 0) + 1; });
    var reasons = Object.keys(byReason).sort(function (a, b) { return byReason[b] - byReason[a]; });
    view.innerHTML = '<h2>The ledger — all ' + R.protocols_total + ' protocols accounted for</h2>' +
      '<p class="lede"><b>' + R.board_size + '</b> ranked on the board (watchlist ' + R.watchlist_size + ' + early ' + R.early_size + '), ' +
      '<b>' + R.quarantine_size + '</b> pre-token protocols quarantined below with their reason, and ' +
      '<b>' + (R.protocols_total - R.pre_token_total) + '</b> protocols whose token already trades, shown on the Live page. ' +
      'Nothing is silently dropped: a protocol the radar will not rank is listed here, with why.</p>' +
      '<div class="cards">' + reasons.map(function (r) {
        return '<div class="card"><h4>' + esc(r) + '</h4><div class="big">' + byReason[r] + '</div></div>';
      }).join('') + '</div>' +
      '<div class="tablewrap"><table><thead><tr><th>Protocol</th><th>Category</th><th class="num">TVL</th><th>Reason quarantined</th></tr></thead><tbody>' +
      R.quarantine.map(function (q) {
        return '<tr><td class="name">' + esc(q.name) + ' <small>' + esc(q.slug) + '</small></td><td>' + esc(q.category || '—') + '</td>' +
          '<td class="num">' + money(q.tvl_usd) + '</td><td>' + esc(q.reason) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }

  // ---------------------------------------------------------------- method
  function renderMethod() {
    setTab('method');
    var v = R.validation;
    function n3(x) { return x === null || x === undefined ? '—' : x.toFixed(3); }
    function termRow(t) {
      return '<tr><td>' + esc(t.term) + ' <small>round ' + t.round + ', vs ' + esc(t.against) + '</small></td>' +
        '<td class="num">' + n3(t.fold_old_to_new) + '</td><td class="num">' + n3(t.fold_new_to_old) + '</td><td class="num">' + n3(t.fold_random) + '</td>' +
        '<td>' + (t.kept ? '<span class="pos">kept</span>' : t.passed ? '<span class="warn">passed, not the round’s best — retested next round</span>' : '<span class="warn">dropped — must improve all three</span>') + '</td></tr>';
    }
    var st = v.stress;
    view.innerHTML = '<h2>Method — how the radar is built</h2>' +
      '<p class="lede">Everything below is computed by <code>main.ts</code> from the sealed snapshot at run time. ' +
      'No protocol name is special-cased; the same functions score every row.</p>' +
      '<h3>1 · Value: a size curve fitted on the peers</h3>' +
      '<div class="panel"><dl class="kv">' +
      '<dt>Curve</dt><dd>' + esc(v.curve_formula) + '</dd>' +
      '<dt>Reading it</dt><dd>age share = days since listing ÷ 1,500, capped at 1 (no listing date reads as oldest); 7.5 is log10 of $31.6M</dd>' +
      '<dt>Fit</dt><dd>Huber-robust regression (δ = 0.35) on ' + v.curve_peers + ' tokenized peers with a market cap</dd>' +
      '<dt>Residual</dt><dd>median |residual| ' + v.curve_median_abs_resid_dex + ' dex on the full fit (in-sample, shown for the record only)</dd>' +
      '<dt>Held out</dt><dd>median error ' + v.model_fold_old_to_new + ' dex (older half fits, newer tests), ' + v.model_fold_new_to_old + ' dex (reverse), ' + v.model_fold_random + ' dex (seeded random halves)</dd>' +
      '</dl></div>' +
      '<h3>2 · Term gate: every extra term must earn its place three times</h3>' +
      '<p class="lede">Each candidate term is fitted on one fold and tested on the other: older half → newer half, the reverse, and a seeded random half split. ' +
      'It may join only when it cuts the median held-out error on <b>all three</b>. Terms join one at a time, best first, and the rest are retested against the curve as it then stands. ' +
      'No number in this table is an in-sample fit. Kept on this snapshot: <b>' + esc(v.kept_terms.join(', ') || 'none, the base curve alone') + '</b>.</p>' +
      '<div class="tablewrap"><table><thead><tr><th>Term</th><th class="num">Error old → new (dex)</th><th class="num">Error new → old (dex)</th><th class="num">Error random halves (dex)</th><th>Verdict</th></tr></thead><tbody>' +
      '<tr><td>base curve (no extra term)</td><td class="num">' + n3(v.base_fold_old_to_new) + '</td><td class="num">' + n3(v.base_fold_new_to_old) + '</td><td class="num">' + n3(v.base_fold_random) + '</td><td><span class="pos">baseline</span></td></tr>' +
      v.terms.map(termRow).join('') +
      '<tr><td><b>kept curve</b></td><td class="num"><b>' + n3(v.model_fold_old_to_new) + '</b></td><td class="num"><b>' + n3(v.model_fold_new_to_old) + '</b></td><td class="num"><b>' + n3(v.model_fold_random) + '</b></td><td><span class="pos">what the board uses</span></td></tr>' +
      '</tbody></table></div>' +
      '<p class="note">Stress test, reported and not used to pick anything: on ' + st.splits + ' further seeded random halves the kept curve averages ' + n3(st.model_mean) +
      ' dex against the base curve’s ' + n3(st.base_mean) + ' and is the better of the two on ' + st.model_wins + ' of ' + st.splits + '. ' +
      'Read it plainly: a kept term’s gain is on the time split (fit on older protocols, test on newer ones: the direction a pre-token protocol is scored in), and on random splits it is about level with the base curve.</p>' +
      '<h3>3 · Odds: launch odds from the peers\u2019 record</h3>' +
      '<div class="panel"><dl class="kv">' +
      '<dt>Model</dt><dd>ridge logistic P(record carries a token | profile) over all ' + R.protocols_total + ' protocols; every encoder is learned on the fitting fold only</dd>' +
      '<dt>Features</dt><dd>' + esc(v.odds_features.join('; ')) + '</dd>' +
      '<dt>Brand family</dt><dd>products sharing the first word of a name or the head of a slug; derived from the snapshot, no name is listed in the code</dd>' +
      '<dt>Board odds</dt><dd>cross-fitted in 5 folds: the fit that scores a protocol never trained on it, and its sibling feature never reads its own record (AUC ' + v.odds_auc_crossfit + ' over all ' + R.protocols_total + ')</dd>' +
      '<dt>Damping</dt><dd>odds enter as √odds, so the curve carries the ranking and the odds tilt it</dd>' +
      '</dl></div>' +
      '<div class="tablewrap"><table><thead><tr><th>Held-out AUC</th><th class="num">Older fits, newer tests</th><th class="num">Newer fits, older tests</th><th class="num">Random halves (mean)</th></tr></thead><tbody>' +
      '<tr><td>Strict <small>sibling labels from the fitting fold only</small></td><td class="num">' + n3(v.odds_auc_old_to_new) + '</td><td class="num">' + n3(v.odds_auc_new_to_old) + '</td><td class="num">' + n3(v.odds_auc_random) + '</td></tr>' +
      '<tr><td>Previous set (aperture-2) <small>same strict checks, refitted here so the change is shown, not claimed</small></td><td class="num">' + n3(v.odds_previous.old_to_new) + '</td><td class="num">' + n3(v.odds_previous.new_to_old) + '</td><td class="num">' + n3(v.odds_previous.random) + '</td></tr>' +
      '<tr><td>Leave-one-out siblings <small>weights from the fitting fold; sibling labels from every other protocol, never its own: how the board is scored</small></td><td class="num">' + n3(v.odds_auc_loo_old_to_new) + '</td><td class="num">' + n3(v.odds_auc_loo_new_to_old) + '</td><td class="num">' + n3(v.odds_auc_loo_random) + '</td></tr>' +
      '</tbody></table></div>' +
      '<p class="note">The strict row is the conservative one and is the figure in the header. The second row is higher because a held-out protocol may read its siblings’ records from its own fold; both are printed so neither stands in for the other.</p>' +
      '<h4>Confirmation folds — no part in choosing the features</h4>' +
      '<p class="lede">The chain-identity groups were chosen on the time folds and random halves above, so these four checks are the honest retest: folds the choice never saw.</p>' +
      '<div class="tablewrap"><table><thead><tr><th>Check (strict AUC)</th><th class="num">Previous set</th><th class="num">This set</th></tr></thead><tbody>' +
      (v.odds_confirm || []).map(function (c) {
        return '<tr><td>' + esc(c.check) + '</td><td class="num">' + n3(c.previous) + '</td><td class="num"><b>' + n3(c.model) + '</b></td></tr>';
      }).join('') +
      '</tbody></table></div>' +
      '<h4>Ablation — one feature group left out (strict AUC)</h4>' +
      '<p class="lede">Each row refits without that group. The full set scores ' + n3(v.odds_auc_old_to_new) + ' / ' + n3(v.odds_auc_new_to_old) + ' / ' + n3(v.odds_auc_random) + '; a row below that line is a group the board would miss.</p>' +
      '<div class="tablewrap"><table><thead><tr><th>Group left out</th><th class="num">Older fits, newer tests</th><th class="num">Newer fits, older tests</th><th class="num">Random halves (mean)</th></tr></thead><tbody>' +
      (v.odds_ablation || []).map(function (a) {
        return '<tr><td>' + esc(a.group) + '</td><td class="num">' + n3(a.old_to_new) + '</td><td class="num">' + n3(a.new_to_old) + '</td><td class="num">' + n3(a.random) + '</td></tr>';
      }).join('') +
      '</tbody></table></div>' +
      '<h4>Calibration — cross-fitted board odds in five equal bins</h4>' +
      '<p class="lede">Protocols sorted by their cross-fitted odds, cut into five equal bins: mean predicted odds against the share that actually record a token.</p>' +
      '<div class="tablewrap"><table><thead><tr><th>Bin</th><th class="num">Protocols</th><th class="num">Mean predicted odds</th><th class="num">Observed token share</th></tr></thead><tbody>' +
      (v.odds_calibration || []).map(function (b, i) {
        return '<tr><td>' + (i + 1) + '</td><td class="num">' + b.n + '</td><td class="num">' + n3(b.predicted) + '</td><td class="num">' + n3(b.observed) + '</td></tr>';
      }).join('') +
      '</tbody></table></div>' +
      '<h3>4 · Farm economics (stated assumptions, not data)</h3>' +
      '<div class="panel"><dl class="kv">' +
      '<dt>Community share</dt><dd>5% of implied value reaches farmers</dd>' +
      '<dt>Split</dt><dd>10,000 farmers share it pro-rata</dd>' +
      '<dt>Work</dt><dd>8 transactions over 90 days, 6 hours of work</dd>' +
      '<dt>Gas</dt><dd>per-chain table (Ethereum $6.00, Solana $0.05, Base/Arbitrum/Optimism $0.30, others $0.10–$1.00)</dd>' +
      '<dt>Net $/h</dt><dd>(gross − gas) ÷ hours; negative where farming loses money at the assumed split</dd>' +
      '</dl><p class="note">Change any assumption and the board re-ranks: the numbers are derived, not decorated.</p></div>' +
      '<h3>5 · Integrity strip</h3>' +
      '<p class="lede">A protocol is ranked only when it records no token <b>and</b> passes the watchlist\u2019s own rule: ' +
      'no exchange, no bridge, no liquid staking or restaking, no versioned pool, no wrapped or staked product, no exchange-prefixed name. ' +
      'The ' + R.quarantine_size + ' protocols set aside are listed on the Ledger page with their reason — the giants a naive TVL sort would crown (exchanges, bridges, wrapped products) never reach the board.</p>' +
      '<h3>6 · Rank ranges</h3>' +
      '<p class="lede">Each rank carries a bootstrap range: the kept curve is refit on 200 resamples of its peers (seeded, deterministic), ' +
      'the board re-ranked each time, and the 10th–90th percentile of the rank is shown. Wide ranges are honest uncertainty, not noise to hide.</p>';
  }

  // ---------------------------------------------------------------- router
  function route() {
    var h = parseHash();
    if (h.path === 'board' || h.path === '') {
      if (h.q.q !== undefined) boardState.q = h.q.q;
      if (h.q.cat !== undefined) boardState.cat = h.q.cat;
      if (h.q.watch !== undefined) boardState.watch = h.q.watch === '1';
      renderBoard();
    } else if (h.path.indexOf('detail/') === 0) {
      renderDetail(h.path.slice(7));
    } else if (h.path === 'live') renderLive();
    else if (h.path === 'ledger') renderLedger();
    else if (h.path === 'method') renderMethod();
    else renderBoard();
    window.scrollTo(0, 0);
  }

  // The watchlist flags ride in the data when the program writes them.
  if (R.watchlist) WATCH = new Set(R.watchlist);
  statCards();
  window.addEventListener('hashchange', route);
  route();
})();
