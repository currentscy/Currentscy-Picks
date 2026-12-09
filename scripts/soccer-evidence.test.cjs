const test=require('node:test'),assert=require('node:assert/strict'),E=require('../soccer-evidence.js');
const g={id:'1',date:'2026-12-05T20:00:00Z',competitors:[{homeAway:'away',team:{id:'2',displayName:'Manchester City',shortDisplayName:'Man City'}},{homeAway:'home',team:{id:'3',displayName:'Brentford'}}]},at='2026-12-05T18:00:00Z',ticker='KXEPLGAME-26DEC05BREMCI';
function event(){return {event_ticker:ticker,series_ticker:'KXEPLGAME',title:'Brentford vs Manchester City',markets:[['Manchester City',.45,.47],['Brentford',.28,.30],['Draw',.25,.27]].map(([yes_sub_title,bid,ask],i)=>({event_ticker:ticker,ticker:ticker+'-'+i,status:'active',yes_sub_title,yes_bid_dollars:bid,yes_ask_dollars:ask}))}}
test('exact three-way match normalized, no cross-date or duplicate match',()=>{const q=E.marketFor(g,'eng.1',[event()],at);assert.ok(q);assert.ok(Math.abs(q.normalized.away-.46/1.01)<.001);assert.equal(E.marketFor(g,'eng.1',[event(),event()],at),null);assert.equal(E.marketFor(g,'eng.1',[event()],g.date),null);const e=event();e.title='Brentford vs Liverpool';assert.equal(E.marketFor(g,'eng.1',[e],at),null)});
test('market disagreement stays independent and requires real corroboration',()=>{const p={soccerIntelligence:{awayWin:.204,homeWin:.592,draw:.204,outcomeSide:'home'}},ev={market:E.marketFor(g,'eng.1',[event()],at)};assert.equal(E.compare(p,ev).material,true);assert.equal(E.corroboration(p,ev),false)});
test('unreported metrics remain absent; zero values are valid',()=>{const rows=[1,2,3].map(i=>({gameId:String(i),stats:{xg:1.5,shots:0},against:{xg:1,shots:2}}));const x=E.aggregate(rows);assert.equal(x.xg.n,3);assert.equal(x.shots.for,0);assert.equal(x.ppda,undefined);assert.equal(E.aggregate(rows.slice(0,2)).xg,undefined)});
test('no roster inferred from squad or post-kickoff',()=>{const summary={header:{competitions:[{id:'1',date:g.date,competitors:g.competitors}]},rosters:[{team:{id:'2'},roster:Array.from({length:11},(_,i)=>({athlete:{id:String(i+1),displayName:'P'+i},starter:true}))}]};assert.equal(E.lineup(summary,g,at).away.players.length,11);assert.equal(E.lineup(summary,g,g.date),null);assert.equal(E.lineup({...summary,rosters:[]},g,at),null)});

test('soccer separates attack and defense and treats possession as descriptive',()=>{const e={gameId:'1',kickoff:g.date,awayId:'2',homeId:'3',observedAt:at,history:{away:{shots:{for:13,against:6},possession:{for:60,against:40}},home:{shots:{for:10,against:12},possession:{for:45,against:55}}}};const html=E.render(g,null,e);assert.match(html,/Attacking performance/);assert.match(html,/Defensive performance/);assert.match(html,/Shots allowed/);assert.match(html,/Style &amp; activity/);assert.doesNotMatch(html,/13\.0 \/ 6\.0/)});

test('rescheduled or misidentified cached evidence cannot suppress historical collection',()=>{
 const {needsHistory}=require('./soccer-evidence.cjs'),now=Date.parse(at);
 const prior={gameId:'1',kickoff:g.date,awayId:'2',homeId:'3',observedAt:at,history:{away:{shots:{n:3}},home:{shots:{n:3}}}};
 assert.equal(needsHistory([g],{'1':prior},now),false);
 for(const bad of [{...prior,kickoff:'2026-12-05T21:00:00Z'},{...prior,awayId:'99'},{...prior,observedAt:g.date},{...prior,history:{away:{},home:prior.history.home}}])
  assert.equal(needsHistory([g],{'1':bad},now),true);
});
