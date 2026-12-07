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
      stat('AUC ' + v.odds_auc_old_to_new + ' / ' + v.odds_auc_new_to_old, 'peer odds, held out');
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
      'a Huber size curve fitted on the tokenized peers, times damped peer launch odds. ' +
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
      wf('Curve value', money(r.curve_value_usd), 'log10(mcap) = ' + v.curve_intercept + ' + ' + v.curve_slope + ' · log10(TVL)') +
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
      '<p>Median absolute residual of the curve on its ' + v.curve_peers + ' peers; held-out error ' + v.base_fold_old_to_new + ' / ' + v.base_fold_new_to_old + ' dex.</p></div>' +
      '</div>' +
      '<div class="grid2"><div class="panel"><h3>On the size curve</h3><div id="scatter"></div>' +
      '<p class="note">Each dot is a tokenized peer (TVL vs market cap). The line is the fitted curve; the amber dot is ' + esc(r.name) + ' at its implied value.</p></div>' +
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

  function drawScatter(el, row) {
    var W = 560, H = 300, pad = 34;
    var pts = R.peers.filter(function (p) { return p.mcap_usd > 0 && p.tvl_usd > 0; });
    var xs = pts.map(function (p) { return Math.log10(p.tvl_usd); });
    var ys = pts.map(function (p) { return Math.log10(p.mcap_usd); });
    xs.push(Math.log10(row.tvl_usd)); ys.push(Math.log10(row.implied_value_usd));
    var x0 = Math.min.apply(null, xs) - 0.2, x1 = Math.max.apply(null, xs) + 0.2;
    var y0 = Math.min.apply(null, ys) - 0.2, y1 = Math.max.apply(null, ys) + 0.2;
    var v = R.validation;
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
    var cx0 = X(x0), cy0 = Y(v.curve_intercept + v.curve_slope * x0);
    var cx1 = X(x1), cy1 = Y(v.curve_intercept + v.curve_slope * x1);
    s += '<line x1="' + cx0 + '" y1="' + cy0 + '" x2="' + cx1 + '" y2="' + cy1 + '" stroke="#4cc9d8" stroke-width="2"/>';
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
    function termRow(t) {
      return '<tr><td>' + esc(t.term) + '</td><td class="num">' + t.fold_old_to_new.toFixed(3) + '</td><td class="num">' + t.fold_new_to_old.toFixed(3) + '</td>' +
        '<td>' + (t.kept ? '<span class="pos">kept</span>' : '<span class="warn">dropped — must improve both folds</span>') + '</td></tr>';
    }
    view.innerHTML = '<h2>Method — how the radar is built</h2>' +
      '<p class="lede">Everything below is computed by <code>main.ts</code> from the sealed snapshot at run time. ' +
      'No protocol name is special-cased; the same functions score every row.</p>' +
      '<h3>1 · Value: a size curve fitted on the peers</h3>' +
      '<div class="panel"><dl class="kv">' +
      '<dt>Curve</dt><dd>log10(market cap) = ' + v.curve_intercept + ' + ' + v.curve_slope + ' × log10(TVL)</dd>' +
      '<dt>Fit</dt><dd>Huber-robust regression (δ = 0.35) on ' + v.curve_peers + ' tokenized peers with a market cap</dd>' +
      '<dt>Residual</dt><dd>median |residual| ' + v.curve_median_abs_resid_dex + ' dex on the full fit</dd>' +
      '<dt>Held out</dt><dd>median error ' + v.base_fold_old_to_new + ' dex (older half fits, newer tests) and ' + v.base_fold_new_to_old + ' dex (reverse)</dd>' +
      '</dl></div>' +
      '<h3>2 · Term gate: every extra term must earn its place twice</h3>' +
      '<p class="lede">Each candidate term is fitted on one time fold and tested on the other, both ways round. ' +
      'It joins the curve only when it cuts the median held-out error on <b>both</b> folds. ' +
      'On this snapshot none of them does — so the value is the curve alone, and the table says so instead of hiding it.</p>' +
      '<div class="tablewrap"><table><thead><tr><th>Term</th><th class="num">Error old → new (dex)</th><th class="num">Error new → old (dex)</th><th>Verdict</th></tr></thead><tbody>' +
      '<tr><td>base curve (no extra term)</td><td class="num">' + v.base_fold_old_to_new.toFixed(3) + '</td><td class="num">' + v.base_fold_new_to_old.toFixed(3) + '</td><td><span class="pos">baseline</span></td></tr>' +
      v.terms.map(termRow).join('') +
      '</tbody></table></div>' +
      '<h3>3 · Odds: launch odds from the peers\u2019 record</h3>' +
      '<div class="panel"><dl class="kv">' +
      '<dt>Model</dt><dd>logistic P(token | profile) over all ' + R.protocols_total + ' protocols</dd>' +
      '<dt>Features</dt><dd>' + esc(v.odds_features.join(', ')) + '</dd>' +
      '<dt>Held-out AUC</dt><dd>' + v.odds_auc_old_to_new + ' (older fits, newer tests) / ' + v.odds_auc_new_to_old + ' (reverse)</dd>' +
      '<dt>Damping</dt><dd>odds enter as √odds: the AUC is modest, so the curve carries the ranking and the odds tilt it</dd>' +
      '</dl></div>' +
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
      '<p class="lede">Each rank carries a bootstrap range: the curve is refit on 200 resamples of its peers (seeded, deterministic), ' +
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
