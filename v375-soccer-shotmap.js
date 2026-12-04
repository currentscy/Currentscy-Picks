/* V3.7.5 — Arsenal season shot-map UI, isolated from predictions. */
(() => {
  'use strict';
  const API_BASE = 'https://currentscy-picks-api.johnnybawmie.workers.dev';
  const SIX_HOURS = 6 * 60 * 60 * 1000;
  const requestCache = new Map();
  let conceded = false;
  let drawId = 0;
  const season = () => {
    const d = new Date();
    return d.getUTCFullYear() - (d.getUTCMonth() < 7 ? 1 : 0);
  };
  const n = x => Number.isFinite(Number(x)) ? Number(x) : 0;
  const f = x => n(x).toFixed(2);
  const htmlSafe = value => String(value ?? '').replace(/[&<>"']/g,
    char => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[char]));

  function load(against) {
    const key = season() + ':' + Number(against);
    let entry = requestCache.get(key);
    if (entry && Date.now() - entry.created < SIX_HOURS) return entry.promise;
    const u = new URL(API_BASE + '/soccer-shot-map');
    u.searchParams.set('team', 'ARS');
    u.searchParams.set('season', String(season()));
    u.searchParams.set('against', against ? '1' : '0');
    const promise = fetch(u.toString(), {headers: {Accept: 'application/json'}})
      .then(async response => {
        const body = await response.json();
        if (!response.ok || !body.ok) throw new Error(body?.error || 'Provider unavailable');
        if (!body.totals || !body.grid) throw new Error('Invalid shot-map response');
        return body;
      }).catch(error => {
        requestCache.delete(key);
        throw error;
      });
    requestCache.set(key, {created: Date.now(), promise});
    return promise;
  }

  function pitchSVG(data) {
    const {grid} = data;
    const cols = n(grid.columns), rows = n(grid.rows);
    if (cols < 1 || rows < 1 || cols > 30 || rows > 30) return '';
    const dots = (grid.cells || []).filter(c =>
      c && n(c.shots) > 0 && Number.isFinite(Number(c.x)) && Number.isFinite(Number(c.y))
      && n(c.x) >= 0 && n(c.x) < cols && n(c.y) >= 0 && n(c.y) < rows
    ).map(c => {
      const cx = 26 + (n(c.x) + .5) * 372 / cols;
      const cy = 22 + (n(c.y) + .5) * 276 / rows;
      const radius = Math.min(16, 2.5 + Math.sqrt(n(c.shots)) * 2.5);
      const gold = n(c.goals) ? '<circle cx="' + cx + '" cy="' + cy +
        '" r="' + Math.max(2.2, Math.min(radius * .65, 2 + Math.sqrt(n(c.goals)) * 2)) +
        '" fill="#f6ca60" stroke="#070d0b" stroke-width=".9"/>' : '';
      return '<g><circle cx="' + cx + '" cy="' + cy +
        '" r="' + radius + '" fill="#80c5f1" fill-opacity=".58" stroke="#d4ebf8" stroke-opacity=".6" stroke-width=".8"/>' +
        gold + '</g>';
    }).join('');

    return '<svg class="v375-pitch" viewBox="0 0 424 320" role="img" aria-label="Arsenal attacking-half shot-location map. Each blue circle represents a group of nearby shots; gold centers indicate goals.">' +
      '<rect x="26" y="22" width="372" height="276" fill="#163a30" stroke="#cae6db" stroke-width="2"/>' +
      '<path d="M 26 78 H 143 V 242 H 26 M 26 123 H 65 V 197 H 26" fill="none" stroke="#d6e9dd" stroke-width="1.6"/>' +
      '<circle cx="104" cy="160" r="2.5" fill="#e4f5e9"/>' +
      '<path d="M 143 121 A 55 55 0 0 1 143 199" fill="none" stroke="#d6e9dd" stroke-width="1.6"/>' +
      '<path d="M 26 145 H 13 V 175 H 26" fill="none" stroke="#fff1cb" stroke-width="3"/>' +
      '<g>' + dots + '</g><text x="30" y="14" fill="#a8c7b9" font-size="11">GOAL</text>' +
      '<text x="337" y="14" fill="#a8c7b9" font-size="11">MIDFIELD</text></svg>';
  }

  function resultHTML(data) {
    const t = data.totals;
    const delta = n(t.goals) - n(t.xg);
    const sign = delta > 0 ? '+' : '';
    const max = Math.max(1, n(t.goals), n(t.xg));
    const goalLabel = data.against ? 'Goals conceded' : 'Goals scored';
    const xgLabel = data.against ? 'Expected goals against (xGA)' : 'Expected goals (xG)';
    const deltaText = data.against
      ? (delta > .005 ? 'Conceding above xGA' : delta < -.005 ? 'Conceding below xGA' : 'Matching xGA')
      : (delta > .005 ? 'Finishing above xG' : delta < -.005 ? 'Finishing below xG' : 'Matching xG');

    return '<div class="v375-metrics">' +
      '<div><small>' + goalLabel + '</small><b>' + n(t.goals).toFixed(0) + '</b></div>' +
      '<div><small>' + xgLabel + '</small><b>' + f(t.xg) + '</b></div>' +
      '<div><small>Goals − ' + (data.against ? 'xGA' : 'xG') + '</small><b>' +
      sign + delta.toFixed(2) + '</b></div>' +
      '<div><small>Shots / on target</small><b>' + n(t.shots).toFixed(0) + ' / ' + n(t.on_target).toFixed(0) + '</b></div>' +
      '</div>' +
      '<div class="v375-graphics"><div class="v375-pitch-col">' + pitchSVG(data) +
      '<div class="v375-legend"><span><i class="v375-blue"></i>Grouped shot locations</span>' +
      '<span><i class="v375-gold"></i>Goals in group</span></div></div>' +
      '<div class="v375-chart"><h4>' + htmlSafe(goalLabel) + ' vs ' + htmlSafe(data.against ? 'xGA' : 'xG') + '</h4>' +
      '<div class="v375-barline"><span>' + htmlSafe(goalLabel) + '</span><b>' + n(t.goals).toFixed(0) + '</b>' +
      '<div class="v375-track"><div class="v375-bar v375-bar-goal" style="width:' +
      (100 * n(t.goals) / max).toFixed(2) + '%"></div></div></div>' +
      '<div class="v375-barline"><span>' + htmlSafe(xgLabel) + '</span><b>' + f(t.xg) + '</b>' +
      '<div class="v375-track"><div class="v375-bar v375-bar-xg" style="width:' +
      (100 * n(t.xg) / max).toFixed(2) + '%"></div></div></div>' +
      '<p class="v375-evaluation">' + deltaText + ' by ' + Math.abs(delta).toFixed(2) + ' goals</p>' +
      '<p class="v375-note">Actual season totals from StrikerAPI. Bubbles group nearby shot locations; they are not individual shot markers. ' +
      (n(t.shots) > n(t.located) ? (n(t.shots) - n(t.located)) + ' shots have no plotted location.' : '') +
      '</p></div></div>';
  }

  function show(card, against) {
    const token = ++drawId;
    const content = card.querySelector('.v375-content');
    content.innerHTML = '<p class="v375-loading">Loading verified StrikerAPI shot locations…</p>';
    for (const b of card.querySelectorAll('[data-v375-mode]')) {
      b.classList.toggle('selected', (b.dataset.v375Mode === 'against') === against);
      b.setAttribute('aria-pressed', String((b.dataset.v375Mode === 'against') === against));
    }
    load(against).then(data => {
      if (!card.isConnected || token !== drawId) return;
      content.innerHTML = resultHTML(data);
    }).catch(error => {
      if (!card.isConnected || token !== drawId) return;
      content.innerHTML = '<p class="v375-unavailable">Shot-map data is unavailable: ' +
        htmlSafe(error.message) +
        '. The rest of the soccer page remains available.</p>' +
        '<button type="button" class="v375-retry">Retry shot map</button>';
      content.querySelector('.v375-retry').onclick = () => show(card, against);
    });
  }

  window.v375MountShotMap = function mountArsenalShotMap() {
    if (typeof state === 'undefined' || state.page !== 'sport' ||
        state.sport !== 'soccer' || soccerLeague !== 'eng.1') return;
    const chooser = document.querySelector('.soccer-league-picker');
    if (!chooser || document.getElementById('v375-arsenal-shot-map')) return;
    const card = document.createElement('section');
    card.className = 'v375-card';
    card.id = 'v375-arsenal-shot-map';
    card.innerHTML = '<div class="v375-title"><div><small>PREMIER LEAGUE • ' +
      season() + '/' + String(season() + 1).slice(-2) +
      '</small><h3>Arsenal · Shot Map & xG</h3></div>' +
      '<span class="v375-source">STRIKERAPI</span></div>' +
      '<div class="v375-actions"><button type="button" data-v375-mode="for">Shots for</button>' +
      '<button type="button" data-v375-mode="against">Shots conceded</button></div>' +
      '<div class="v375-content" aria-live="polite"></div>';
    chooser.insertAdjacentElement('afterend', card);
    for (const b of card.querySelectorAll('[data-v375-mode]')) {
      b.addEventListener('click', () => {
        conceded = b.dataset.v375Mode === 'against';
        show(card, conceded);
      });
    }
    show(card, conceded);
  };
})();
