'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const K = require('../dashboard/nfl-kickoff.js');
const A = require('./nfl-kickoff-picks.cjs');
const stored = require('../research-ledger/nfl/kickoff-history.json');
const rows = K.decode(stored);
const game = (id, line, a, h) => [String(id),2026,1796692500+id,'BAL','PIT',a,h,line,0,1,0,0,4,8];

test('night windows respect Eastern dates before and after the clock change',()=>{
  for (const time of ['2026-09-15T00:15Z','2026-12-08T01:15Z'])
    assert.equal(K.slot(Date.parse(time)).window, 'Monday night');
  for (const [date,expected] of [['2026-12-06T14:30Z','Morning'],['2026-12-06T18:00Z','Sunday early'],
    ['2026-12-06T20:00Z','Sunday afternoon'],['2026-12-07T00:00Z','Sunday night'],
    ['2026-12-08T00:00Z','Monday night'],['2026-12-07T23:59Z','Monday'],
    ['2026-11-27T01:15Z','Thursday night'],['2026-12-19T18:00Z','Saturday']])
    assert.equal(K.slot(Date.parse(date)).window,expected);
  assert.ok(K.slot(Date.parse('2026-11-27T01:15Z')).holiday);
  assert.ok(K.inWindow(K.slot(Date.parse('2026-09-15T01:00Z')),'Late starts'));
  assert.equal(K.slot(NaN),null);
});

test('positive spread favors home, negative favors away, ties and pushes are distinct',()=>{
  const games = K.decode({version:1,games:[game(1,3,17,20),game(2,-2.5,24,21),game(3,3,20,20),
    game(4,-3,21,27),game(5,0,23,21),game(6,null,3,6)]});
  const stat = K.stats(games);
  assert.deepEqual(games.map(g=>g.favorite),['PIT','BAL','PIT','BAL',null,null]);
  assert.deepEqual([stat.win.won,stat.win.n,stat.win.tied,stat.cover.won,stat.cover.n,stat.cover.tied],[2,3,1,1,3,1]);
  assert.deepEqual([stat.missing,stat.even],[1,1]);
  assert.equal(K.rate([null,0]).p,null);
  assert.equal(K.rate([]).range,null);
  assert.ok(stat.win.range[0] < stat.win.p && stat.win.range[1] > stat.win.p);
  const f={window:'Monday night',team:'BAL',role:'As favorite',situation:'Favorite on short rest'};
  assert.deepEqual(K.groups(games,f).selected.map(g=>g.id),['2','4']);
});

test('the historical baseline reproduces independent schedule counts with disjoint comparisons',()=>{
  const historical = rows.filter(g=>g.date <= '2026-12-20');
  assert.equal(historical.length,1647);
  assert.equal(historical.filter(g=>g.season<2026 && !g.post).length,1359);
  assert.equal(historical.filter(g=>g.post).length,65);
  assert.equal(historical.filter(g=>g.abroad).length,33);
  assert.equal(new Set(historical.flatMap(g=>[g.away,g.home])).size,32);
  for (const [window,n,wins,covers,pushes] of [['Monday night',109,64,52,2],['Sunday night',105,68,49,1],['Thursday night',99,69,47,5]]) {
    const {selected,rest}=K.groups(historical,{stage:'Regular season',window});
    const s=K.stats(selected);
    assert.deepEqual([s.games,s.win.won,s.cover.won,s.cover.tied],[n,wins,covers,pushes]);
    assert.equal(new Set([...selected,...rest].map(g=>g.id)).size,1582);
    assert.equal(selected.length+rest.length,1582);
  }
  const games = K.groups(rows,{window:'All kickoffs',team:'BAL',role:'As underdog',season:'2025',stage:'Regular season',band:'Up to 3'}).selected;
  assert.ok(games.length && games.every(g=>g.season===2025 && g.favorite!=='BAL' && Math.abs(g.line)<=3 && !g.post));
});

test('missing money shares stay missing and bad or duplicate data cannot be tallied',()=>{
  assert.equal(stored.splits,null);
  assert.equal(K.support(rows,'spread',70).money,null);
  const row=game(1,-3,24,21);
  for (const games of [[row,row],[row,['2',...row.slice(1)]],[game(1,'-3',24,21)],[game(1,3,-1,22)]])
    assert.throws(()=>K.decode({version:1,games}));
});

test('pre-kickoff winner comparison skips affected models, duplicate settlements, late and invalid records',()=>{
  const p={scope:'nfl',kind:'matchup',id:'x',gameId:'12',kickoff:'2026-12-08T01:15Z',
    capturedAt:'2026-12-07T20:15Z',sides:[{id:'33',side:'away'},{id:'23',side:'home'}],winnerId:'33'};
  const r={id:'x',actualWinnerId:'33',status:'hit',observedAt:'2026-12-08T05:00Z',actual:{33:30,23:14}};
  const now=Date.parse('2026-12-09T00:00Z');
  const valid=A.picks([p,p],[r],now);
  assert.equal(valid.length,1);
  assert.deepEqual([valid[0].pick,valid[0].away,valid[0].home],[-1,'BAL','PIT']);
  for (const mod of [{capturedAt:p.kickoff},{scope:'nba'},{kind:'top'},{marketComparison:{}},{modelIncludesMarket:true},
      {sides:[...p.sides,p.sides[0]]},{winnerId:'12'}])
    assert.deepEqual(A.picks([{...p,...mod}],[r],now),[]);
  for (const results of [[r,r],[{...r,status:'miss'}],[{...r,observedAt:p.kickoff}],[{...r,actualWinnerId:'23'}]])
    assert.deepEqual(A.picks([p],results,now),[]);
});

test('paired shares stay market-specific, flip for away favorites and use the last observation',()=>{
  const games=K.decode({version:1,games:[game(1,-2,24,21),game(2,3,12,14)],picks:{1:-1,2:-1},
    splits:{1:{spread:{first:[60,90],last:[20,60],observations:2}},2:{spread:{first:[75,40],last:[75,40],observations:1}}}});
  const s=K.support(games,'spread',70);
  assert.deepEqual([s.n,s.money,s.tickets,s.movement,s.strong.won,s.strong.n],[2,77.5,40,40,1,2]);
  assert.equal(K.support(games,'moneyline',70).n,0);
  assert.equal(K.support(games,'spread',90).strong.p,null);
  assert.equal(K.stats(games).agree.won,1);
  assert.equal(K.stats(games).oppose.lost,1);
});

test('only the NFL display loads history and no data returns to the picks pipeline',()=>{
  const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
  const html=read('index.html');
  assert.match(html,/if\(state.sport==='nfl'\)safeUI\('NFL history'/);
  assert.match(html,/state.tab==='Prediction'[\s\S]*?KickoffUI\?\.mount\(view,game\)/);
  assert.doesNotMatch(read('dashboard/nfl-kickoff-ui.js'),/localStorage|predictionCache|marketComparison|\.postMessage|method:\s*['"]POST/);
  assert.doesNotMatch(read('dashboard/nfl-kickoff.js'),/document|fetch\(/);
  assert.doesNotMatch(read('scripts/daily-winners.cjs')+read('dashboard/nfl-winner-evidence.js')+read('dashboard/matchup-parlays.js'),/nfl-kickoff|kickoff-history|CurrentscyKickoff/);
  const safe = require('../dashboard/market-access.js').sportsOnly(stored);
  assert.deepEqual(K.decode(safe),rows);
});
