/* Lazy, display-only history panel. Same-origin data on expansion only. */
(function (root) {
  'use strict';
  const K = root.CurrentscyKickoff, M = root.CurrentscyNFLMoney;
  let request, last;
  const pct = p => p == null ? '—' : (100*p).toFixed(1)+'%';
  const fraction = r => r.n ? r.won+'/'+r.n : '—';
  const optionName = {
    'Sunday early':'Sunday early · noon–3', 'Sunday afternoon':'Sunday afternoon · 3–7',
    'All nights':'All nights · 7 PM+', 'Late starts':'Late starts · 9 PM+', Morning:'Morning · before noon',
    '51':'Majority', '60':'60%+', '70':'70%+', '80':'80%+', '90':'90%+', 'All seasons':'All seasons', 'Regular season':'Regular season'
  };

  const fetchData=async file=>{
    const r=await fetch('./research-ledger/nfl/'+file+'.json?v=611',{cache:'no-cache'});
    if (!r.ok) throw Error('Unavailable');
    return r.json();
  };
  let loaded=0;
  function load() {
    if (!request || Date.now()-loaded>300000) {
      loaded=Date.now();
      request=Promise.all([fetchData('kickoff-history'),fetchData('money-trends').catch(()=>null),
        fetchData('money-now').catch(()=>null)]).then(([data,summary,live])=>{
        const games=K.decode(data);
        return {games,fallback:data.fallback,splits:!!data.splits,trends:M.inputs(summary,games),summary,live};
      }).catch(error=>{request=null;throw error});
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
  function offline(rows, f) {
    const heading = '<h4>SportsDataIO export</h4>';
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
  const signed=n=>(n>0?'+':'')+n;
  const now=()=>Math.floor(Date.now()/1000);
  const eastern=at=>new Date(at*1000).toLocaleString('en-US',{month:'short',day:'numeric',
    hour:'numeric',minute:'2-digit',timeZone:'America/New_York'})+' ET';
  function shares(g,v,label,change) {
    const side=v.side ?? (v.line ? Math.sign(v.line) : 0);
    const team=(code,dir)=>{
      const m=dir===1?v.money:100-v.money, t=dir===1?v.tickets:100-v.tickets;
      return '<tr><th scope="row">'+code+(side===dir?' <small>Favorite</small>':'')+'</th>'+
        '<td><b>'+m+'%</b></td><td>'+t+'%</td><td>'+signed(m-t)+'</td></tr>';
    };
    return '<table><caption>'+label+' · '+eastern(v.at)+'</caption><thead><tr><th>Team</th><th>Money</th>'+
      '<th>Tickets</th><th>Gap</th></tr></thead><tbody>'+team(g.away,-1)+team(g.home,1)+'</tbody></table>'+
      '<small>Gap = money share minus ticket share in percentage points.'+
      (change!=null?' '+g.home+' money change since first entry '+signed(change)+' points.':'')+'</small>';
  }
  function pregame(box,info,game,kind) {
    box.replaceChildren();
    const g=M.identity(game);
    if (!g || game.statusState!=='pre' || game.completed || now()>=g.start) return;
    const draw=()=>{
      const at=now(), book=M.live(info.live,g,kind,at), personal=M.note(M.read(),g,kind,at);
      if (at>=g.start) {box.replaceChildren();return}
      const spread=kind==='spread';
      box.innerHTML='<h4>'+g.away+' at '+g.home+' · '+(spread?'Spread':'Moneyline')+'</h4>'+
        (book ? shares(g,book,'DraftKings via PropLine') :
        '<p class="kh-muted">'+M.feedStatus(info.live,info.summary,at,g.start)+'</p>')+
        (personal?shares(g,personal.last,'My entry',personal.first.at===personal.last.at?null:
          personal.last.money-personal.first.money):'')+
        '<details class="kh-enter"><summary>'+(personal?'Update my entry':'Record my own percentages')+'</summary>'+
        '<p>Optional personal backup only. Automatic collection does not require an entry. If used, enter the home side from the same sportsbook and bet type.</p>'+
        '<form><div class="kh-grid">'+['Money','Tickets'].map(x=>'<label>'+g.home+' '+x.toLowerCase()+' %'+
          '<input type="number" inputmode="numeric" name="'+x+'" required min="0" max="100" step="1"></label>').join('')+'</div>'+
        (spread?'<label>'+g.home+' spread including sign (− if favored, + if underdog)'+
          '<input type="number" name="Line" min="-60" max="60" required step="0.5"></label>':'')+
        '<p class="kh-preview" aria-live="polite"></p>'+
        '<small>Saved on this browser only. The first and latest entries are kept separately from verified data. Entries close at kickoff.</small>'+
        '<div class="kh-grid"><button class="kh-save" type="submit">Save entry</button>'+
        (personal?'<button type="button" data-remove>Clear entry</button>':'')+'</div></form></details>';
      const form=box.querySelector('form'), hint=form.querySelector('.kh-preview');
      const vals=()=>({money:form.elements.Money.valueAsNumber,tickets:form.elements.Tickets.valueAsNumber,
        line:spread?-form.elements.Line.valueAsNumber:null});
      form.oninput=()=>{
        const v=vals();
        hint.textContent=[v.money,v.tickets].every(n=>Number.isInteger(n)&&n>=0&&n<=100)?
          g.away+' · '+(100-v.money)+'% money · '+(100-v.tickets)+'% tickets':'';
      };
      form.onsubmit=e=>{
        e.preventDefault();
        const v=vals();
        if (spread && !v.line) {hint.textContent='Pick’em has no favorite. Enter a nonzero spread.';return}
        if (M.save(g,kind,v)) draw();
        else hint.textContent='Entry unavailable. Check the kickoff, values and browser storage.';
      };
      const remove=box.querySelector('[data-remove]');
      if (remove) remove.onclick=()=>{if(M.save(g,kind,null)) draw()};
    };
    draw();
  }
  function trend(selected,rest,info,f) {
    const kind=f.type.toLowerCase(), threshold=Number(f.threshold), spread=kind==='spread';
    if (info.splits) return offline(selected,f);
    const source=f.origin==='My entries'?'My entries':'DraftKings via PropLine';
    const map=source==='My entries'?info.personal:info.trends;
    const x=M.compare(selected,map,kind,threshold,f.team), y=M.compare(rest,map,kind,threshold,f.team);
    const focus=f.team==='All teams'?'Favorite':f.team;
    const label=threshold===51?'majority':threshold+'%+';
    const heading='<h4>'+source+' · '+f.window+'</h4>';
    if (!x.n) {
      const msg=source==='My entries'?'No matching saved entries yet. Use a scheduled matchup to save your readings before kickoff.':
        (!info.trends.size?M.feedStatus(info.live,info.summary,now())+' No verified historical shares yet.':
        'No verified pregame shares match these filters.');
      return heading+'<p>'+msg+'</p><small>'+ (y.n?y.n+' matched games in other kickoff windows. ':'')+
        'Unavailable shares are excluded. Spreads cannot tell us how much was wagered.</small>';
    }
    const rate=r=>r.n?'<b>'+fraction(r)+'</b> · '+pct(r.p):'—';
    const line=(name,r)=>'<tr><th scope="row">'+name+'</th><td>'+rate(r)+'</td></tr>';
    const rateTable=(title,list)=>'<table><caption>'+title+'</caption><tbody>'+list.map(([name,r])=>line(name,r)).join('')+'</tbody></table>';
    return heading+'<p>'+x.n+' of '+selected.length+' games matched · '+f.type+' · '+label+'</p>'+
      (x.n<30?'<p class="kh-warn">Small sample. Treat these rates as descriptive.</p>':'')+
      rateTable(focus+(spread?' covered':' won')+' when…',[
        ['Money backed '+(focus==='Favorite'?'favorite':focus),x.forMoney],
        ['Money backed opponent',x.againstMoney],['Tickets backed '+(focus==='Favorite'?'favorite':focus),x.forBets],
        ['Tickets backed opponent',x.againstBets],['Money led tickets by 10+ points',x.gap],
        ['Money for, most tickets against',x.conflict]])+
      rateTable('Money-backed side '+(spread?'covered':'won'),[[f.window,x.majority],['Other kickoffs',y.majority]])+
      '<details><summary>Movement and pick accuracy</summary>'+
      rateTable(focus+(spread?' covered':' won')+' when…',[
        ['Money share rose',x.gained],['Money share fell',x.lost],
        ...(spread?[['Most tickets for, line moved away',x.reverse]]:[])])+
      rateTable('Currentscy winner picks correct',[['Agreed with money',x.agree],['Opposed money',x.disagree]])+
      '<small>Movement compares the first and last paired readings before kickoff. Winner accuracy uses only verified independent picks.</small></details>'+
      '<small>Rates exclude pushes and ties as applicable. '+(spread?'Covers use the last observed spread. Games with different favorites at that line and in the schedule are excluded. ':'')+
      'Shares describe one source. A larger average bet does not identify who placed it.</small>';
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
      trend(selected,rest,info,f)+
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
    info={...info,personal:M.notes(M.read(),rows,now())};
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
    const moneyBox=document.createElement('section'), switches=document.createElement('div'), current=document.createElement('div');
    moneyBox.className='kh-money';
    switches.className='kh-grid';
    moneyBox.innerHTML='<h4>Historical money &amp; ticket filters</h4>';
    moneyBox.append(switches);
    if (!root.CurrentscyMoneyFlowUI) moneyBox.append(current);
    const reference=document.createElement('details');
    reference.innerHTML='<summary>Published research · 2023–25</summary>'+
      '<p>In a separate DraftKings study, teams with most of the spread money covered 138 of 288 times (47.9%). Teams with most of the tickets covered 137 of 285 times (48.1%).</p>'+
      '<small>This combines Wednesday, Thursday, Saturday, Sunday night and Monday night. The filters below apply only to Currentscy’s records. '+
      '<a href="https://vsin.com/nfl/nfl-betting-splits-systems-update-for-the-2026-season/" target="_blank" rel="noopener noreferrer">VSiN · Steve Makinen, study 7</a></small>';
    moneyBox.append(reference);
    field('type','Bet type',['Spread','Moneyline'],null,switches);
    field('threshold','Support',['51','60','70','80','90'],'51',switches);
    if (!info.splits && info.personal.size) field('origin','History source',['DraftKings','My entries'],info.trends.size?'DraftKings':'My entries',switches);
    let rendered;
    function update() {
      role.hidden = values.team === 'All teams';
      const active = [values.situation,values.band,role.hidden ? null : values.role].filter(x=>x && ![K.situations[0],K.bands[0],'Either role'].includes(x));
      extra.querySelector('summary').textContent = ['More filters',...active].join(' · ');
      reference.hidden=values.type!=='Spread';
      if (!root.CurrentscyMoneyFlowUI && rendered!==values.type) {rendered=values.type;pregame(current,info,game,values.type.toLowerCase())}
      output.innerHTML = report(rows,values,info,matchup);
    }
    const source = document.createElement('p');
    source.className = 'kh-source';
    source.innerHTML = (info.fallback ? 'Saved history · ' : '')+'Finals through '+rows.at(-1).date+
      ' · Adapted from <a href="https://github.com/nflverse/nflverse-data/releases/tag/schedules" target="_blank" rel="noopener">nflverse / Lee Sharpe</a> · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>';
    update();
    const controls = document.createElement('details');
    controls.className = 'kh-history-controls';
    controls.innerHTML = '<summary>Historical filters</summary>';
    controls.append(filters,extra,moneyBox);
    body.replaceChildren(controls,output,source);
    if (!root.CurrentscyMoneyFlowUI && game && now()<Date.parse(game.date)/1000) {
      const tick=()=>{
        if (!body.isConnected || !controls.contains(moneyBox)) return;
        if (now()>=Date.parse(game.date)/1000) {current.replaceChildren();return}
        if (!current.querySelector('details[open]') && info.live?.status==='connected') pregame(current,info,game,values.type.toLowerCase());
        root.setTimeout(tick,30000);
      };
      root.setTimeout(tick,Math.min(30000,Date.parse(game.date)-Date.now()+20));
    }
  }
  function mount(view, game) {
    const target = view.querySelector(game ? '.game-layout .score-card' : '#status');
    if (!target || !K || !M) return;
    const key = game ? game.id+'|'+game.date+'|'+game.statusState : 'league';
    if (last?.key === key) { target.after(last.panel); return; }
    const when = game && K.slot(Date.parse(game.date));
    const panel = document.createElement('details'), body = document.createElement('div');
    panel.className = 'nfl-kickoff';
    panel.innerHTML = '<summary><span>Historical favorites by kickoff<small>'+
      (when ? when.window+' · ' : '')+'Completed NFL games · kickoff trends</small></span></summary>';
    body.className = 'kh-body';
    panel.append(body);
    async function open() {
      if (!panel.open || (body.childElementCount && Date.now()-loaded<300000)) return;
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
