/* Lazy, display-only history panel. One same-origin dataset per visit. */
(function (root) {
  'use strict';
  const K = root.CurrentscyKickoff;
  let request, last;
  const pct = p => p == null ? '—' : (100*p).toFixed(1)+'%';
  const fraction = r => r.n ? r.won+'/'+r.n : '—';
  const optionName = {
    'Sunday early':'Sunday early · noon–3', 'Sunday afternoon':'Sunday afternoon · 3–7',
    'All nights':'All nights · 7 PM+', 'Late starts':'Late starts · 9 PM+', Morning:'Morning · before noon',
    'All seasons':'All seasons', 'Regular season':'Regular season'
  };

  function load() {
    if (!request) {
      request = fetch('./research-ledger/nfl/kickoff-history.json?v=601', {cache:'no-cache'}).then(async response => {
        if (!response.ok) throw Error('Unavailable');
        const data = await response.json();
        return {games:K.decode(data), fallback:data.fallback, splits:!!data.splits};
      }).catch(error => { request = null; throw error; });
    }
    return request;
  }
  function card(title, r, exception) {
    const range = r.range ? r.range.map(x=>Math.round(100*x)+'%').join('–') : '—';
    return '<div class="kh-stat"><span>'+title+'</span><strong>'+pct(r.p)+'</strong>'+
      '<span>'+fraction(r)+' · '+r.tied+' '+exception+'</span><small>95% interval '+range+'</small></div>';
  }
  function table(title, items) {
    return '<table><caption>'+title+'</caption><thead><tr><th scope="col">Group</th><th scope="col">Won</th>'+
      '<th scope="col">Covered</th></tr></thead><tbody>'+items.map(([label,s])=>
      '<tr><th scope="row">'+label+'</th><td>'+fraction(s.win)+'<small>'+pct(s.win.p)+'</small></td>'+
      '<td>'+fraction(s.cover)+'<small>'+pct(s.cover.p)+'</small></td></tr>').join('')+'</tbody></table>';
  }
  function teamStats(rows, name) {
    const side = g=>g.home === name ? 1 : -1;
    return {win:K.rate(rows.map(g=>side(g)*Math.sign(g.margin))),
      cover:K.rate(rows.map(g=>g.line === null ? null : side(g)*Math.sign(g.margin-g.line)))};
  }
  function money(rows, f, enabled) {
    const heading = '<h4>Money &amp; tickets</h4>';
    if (!enabled) return heading+'<p>Shares unavailable. No authorized sportsbook feed is connected.</p>';
    const kind = f.type.toLowerCase(), x = K.support(rows,kind,Number(f.threshold));
    if (!x.n) return heading+'<p>No matching pregame shares for this selection.</p>';
    const fmt = v => v.toFixed(1)+'%';
    return heading+'<p>SportsDataIO · '+x.n+' matched games · average favorite share by game</p>'+
      '<p>Money <b>'+fmt(x.money)+'</b> · Tickets <b>'+fmt(x.tickets)+'</b>'+
      (x.changes ? ' · Money shift '+(x.movement > 0 ? '+' : '')+x.movement.toFixed(1)+' points across '+x.changes+' games' : '')+'</p>'+
      '<p>Favorite '+(kind === 'spread' ? 'covers at the historical spread' : 'wins')+' when at least '+f.threshold+
      '% of the money backed the favorite <b>'+fraction(x.strong)+'</b> or backed the underdog <b>'+fraction(x.against)+'</b>.</p>'+
      '<small>First to last paired pregame observation. The historical spread may differ from the sportsbook’s line. Dollar amounts are unavailable.</small>';
  }
  function report(rows, f, info, matchup) {
    const {selected,rest} = K.groups(rows,f), s = K.stats(selected);
    if (!s.games) return '<p>No completed games match these filters. Try another season or kickoff window.</p>';
    const comparison = [[f.window,s]];
    if (rest.length) comparison.push(['Other kickoffs',K.stats(rest)]);
    const teams = f.team === 'All teams' ? matchup : [f.team];
    const records = teams.map(t=>[t,teamStats(selected.filter(g=>g.away === t || g.home === t),t)]);
    const seasons = [...new Set(selected.map(g=>g.season))].sort((a,b)=>b-a);
    const perYear = seasons.map(y=>[y,K.stats(selected.filter(g=>g.season === y))]);
    return '<p class="kh-count">'+s.games+' completed '+(s.games === 1 ? 'game' : 'games')+
      ' · '+s.even+' pick’em · '+s.missing+' missing spreads</p>'+
      '<div class="kh-grid">'+card('Favorite won',s.win,'tied')+card('Favorite covered',s.cover,'pushed')+'</div>'+
      (Math.min(s.win.n,s.cover.n)<30 ? '<p class="kh-warn">Small sample. A few games can change these rates substantially.</p>' : '')+
      (comparison.length>1 ? table('Favorites with the same filters',comparison) : '')+
      (records.length ? table('Team results in these games',records) : '')+
      money(selected,f,info.splits)+
      '<h4>Currentscy pregame picks</h4><p>'+(s.ai.n ? 'Correct <b>'+fraction(s.ai)+'</b> · Backed favorite <b>'+
      fraction(s.agree)+'</b> · Backed underdog <b>'+fraction(s.oppose)+'</b>' : 'No verified independent picks in this group.')+'</p>'+
      (perYear.length>1 ? '<details><summary>By season</summary>'+table('Favorite results',perYear)+'</details>' : '')+
      '<details><summary>How to read this</summary><p>Kickoff times are Eastern. Night starts at 7 PM. Sunday early runs from noon to 3 PM and afternoon from 3 PM to 7 PM. These are time windows, independent of TV networks.</p>'+
      '<p>The team giving points is the favorite. It covers when its winning margin beats the spread. Ties are excluded from win rates and pushes from cover rates. Favorite rates also exclude pick’em and missing lines.</p>'+
      '<p>Short rest means five days or fewer. Holidays include Thanksgiving, Christmas Eve, Christmas Day and New Year’s Day. Neutral sites are excluded from home and away favorite filters.</p>'+
      '<p>Only the first independent pregame matchup pick with a verified settlement and matching final score is counted. Each fraction shows successes over decisions. A dash means there are no eligible decisions.</p>'+
      '<p>95% Wilson intervals describe each sample separately. The comparison keeps other filters fixed. Matchups and spread sizes vary, and past results do not establish a betting edge. These results never change picks.</p></details>';
  }
  function draw(body, info, game, when) {
    const today = K.slot(Date.now()).date;
    const before = when && when.date < today ? when.date : today;
    const rows = info.games.filter(g=>g.date < before && g.id !== String(game?.id));
    if (!rows.length) { body.textContent = 'No earlier completed games are available.'; return; }
    const teams = [...new Set(rows.flatMap(g=>[g.away,g.home]))].sort();
    const matchup = (game?.competitors || []).map(c=>c.team?.abbreviation).filter(t=>teams.includes(t));
    const seasons = [...new Set(rows.map(g=>String(g.season)))].sort().reverse();
    const filters = document.createElement('div'), output = document.createElement('div');
    const values = {};
    filters.className = 'kh-grid';
    output.setAttribute('aria-live','polite');
    function field(key, label, choices, initial, parent=filters) {
      const node = document.createElement('label'), select = document.createElement('select');
      node.textContent = label;
      select.dataset.kh = key;
      for (const v of choices) select.add(new Option(optionName[v] || v,v));
      select.value = initial || choices[0];
      values[key] = select.value;
      select.onchange = () => { values[key] = select.value; update(); };
      node.append(select);
      parent.append(node);
      return node;
    }
    field('window','Kickoff · ET',K.windows,when?.window);
    field('stage','Schedule',['Regular season','Playoffs','All games'],Number(game?.seasonType) === 3 ? 'Playoffs' : 'Regular season');
    field('team','Team',['All teams',...new Set([...matchup,...teams])]);
    field('season','Season',['All seasons',...seasons]);
    const extra = document.createElement('details'), options = document.createElement('div');
    extra.innerHTML = '<summary>More filters</summary>';
    options.className = 'kh-grid';
    extra.append(options);
    field('situation','Situation',K.situations,null,options);
    field('band','Favorite spread',K.bands,null,options);
    const role = field('role','Team role',['Either role','As favorite','As underdog'],null,options);
    if (info.splits) {
      field('type','Bet type',['Moneyline','Spread'],null,options);
      field('threshold','Minimum money %',['60','70','80','90'],'70',options);
    }
    function update() {
      role.hidden = values.team === 'All teams';
      const active = [values.situation,values.band,role.hidden ? null : values.role].filter(x=>x && ![K.situations[0],K.bands[0],'Either role'].includes(x));
      extra.querySelector('summary').textContent = ['More filters',...active].join(' · ');
      output.innerHTML = report(rows,values,info,matchup);
    }
    const source = document.createElement('p');
    source.className = 'kh-source';
    source.innerHTML = (info.fallback ? 'Saved history · ' : '')+'Finals through '+rows.at(-1).date+
      ' · Adapted from <a href="https://github.com/nflverse/nflverse-data/releases/tag/schedules" target="_blank" rel="noopener">nflverse / Lee Sharpe</a> · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>';
    update();
    body.replaceChildren(filters,extra,output,source);
  }
  function mount(view, game) {
    const target = view.querySelector(game ? '.game-layout .score-card' : '#status');
    if (!target || !K) return;
    const key = game ? game.id+'|'+game.date : 'league';
    if (last?.key === key) { target.after(last.panel); return; }
    const when = game && K.slot(Date.parse(game.date));
    const panel = document.createElement('details'), body = document.createElement('div');
    panel.className = 'nfl-kickoff';
    panel.innerHTML = '<summary><span>Favorites by kickoff<small>'+
      (when ? when.window+' · ' : '')+'Win rates, spreads &amp; team history</small></span></summary>';
    body.className = 'kh-body';
    panel.append(body);
    async function open() {
      if (!panel.open || body.childElementCount) return;
      body.innerHTML = '<p role="status">Loading NFL history…</p>';
      try { draw(body,await load(),game,when); }
      catch {
        body.innerHTML = '<p>History unavailable. <button type="button">Retry</button></p>';
        body.querySelector('button').onclick = () => { body.replaceChildren(); open(); };
      }
    }
    panel.addEventListener('toggle',open);
    last = {key,panel};
    target.after(panel);
  }
  root.CurrentscyKickoffUI = Object.freeze({mount});
})(globalThis);
