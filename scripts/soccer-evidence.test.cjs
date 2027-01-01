const test=require('node:test'),assert=require('node:assert/strict'),E=require('../dashboard/soccer-evidence.js');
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

test('market validation rejects stale and mismatched fixture quotes and reused market tickers',()=>{
 const now=Date.parse(at),e=event(),m=E.marketFor(g,'eng.1',[e],at);assert.ok(E.validMarket(g,m,'eng.1',now));
 assert.equal(E.validMarket(g,m,'esp.1',now),false);
 assert.equal(E.validMarket(g,m,'eng.1',now+31*60000),false);
 assert.equal(E.validMarket({...g,date:'2026-12-05T21:00:00Z'},m,'eng.1',now),false);
 assert.equal(E.validMarket(g,{...m,normalized:{away:.1,home:.1,draw:.8}},'eng.1',now),false);
 e.markets[1].ticker=e.markets[0].ticker;assert.equal(E.marketFor(g,'eng.1',[e],at),null);
 const early=event();early.quoteObservedAt=new Date(now-31*60000).toISOString();assert.equal(E.marketFor(g,'eng.1',[early],at),null);
});
test('discovered mappings are replaceable and ambiguous series never enter either league',()=>{
 const now=Date.now(),snap=competitions=>({schemaVersion:1,observedAt:new Date(now).toISOString(),competitions});
 const c=(id,series)=>({id,label:id,series,games:[]});
 assert.equal(E.applyRegistry(snap([c('eng.2',['KXEFLCHAMPIONSHIPGAME','KXEFLSPREAD'])])),true);
 assert.deepEqual(E.SERIES['eng.2'],['KXEFLCHAMPIONSHIPGAME']);
 assert.equal(E.applyRegistry(snap([c('eng.2',['KXEFLCHAMPIONSHIPGAME']),c('eng.3',['KXEFLCHAMPIONSHIPGAME'])])),true);
 assert.deepEqual(E.SERIES['eng.2'],[]);assert.deepEqual(E.SERIES['eng.3'],[]);
 E.applyRegistry(snap([]));assert.equal(E.SERIES['eng.2'],undefined);
});
test('market catalog discards incomplete pages and conflicting duplicate events',async()=>{
 const {marketEvents}=require('./soccer-evidence.cjs'),e=event();
 const truncated=await marketEvents('eng.1',async()=>({events:[e],cursor:'repeat'}));assert.equal(truncated.complete,0);assert.equal(truncated.events.length,0);
 const conflict=await marketEvents('eng.1',async()=>({events:[e,{...e,title:'Wrong teams'}],cursor:''}));assert.equal(conflict.conflicts,1);assert.equal(conflict.events.length,0);
 const full=await marketEvents('eng.1',async()=>({events:[e,e],cursor:''}));assert.equal(full.complete,1);assert.equal(full.events.length,1);assert.ok(full.events[0].quoteObservedAt);
});

test('soccer exchange shorthands require the correct league, both clubs, date and ticker suffix',()=>{
 const registry={schemaVersion:1,observedAt:new Date().toISOString(),competitions:[{id:'ned.2',label:'Eerste Divisie',series:['KXEERSTEDIVGAME'],games:[]}]};
 E.applyRegistry(registry);
 const game={...g,competitors:[{homeAway:'home',team:{id:'9983',displayName:'Jong PSV'}},{homeAway:'away',team:{id:'3732',displayName:'FC Eindhoven'}}]};
 const series_ticker='KXEERSTEDIVGAME',event_ticker=series_ticker+'-26DEC05PSVEIN';
 const ev={series_ticker,event_ticker,title:'Jong Eindhoven vs FC Eindhoven',markets:event().markets.map((q,i)=>({...q,event_ticker,ticker:event_ticker+'-'+['PSV','EIN','TIE'][i],yes_sub_title:['Jong Eindhoven','FC Eindhoven','Tie'][i]}))};
 const match=()=>E.marketFor(game,'ned.2',[ev],at);
 assert.equal(match().quotes.home.ticker,event_ticker+'-PSV');
 assert.equal(E.marketFor(game,'ned.cup',[ev],at),null);
 assert.equal(E.marketFor({...game,date:'2026-12-06T20:00Z'},'ned.2',[ev],at),null);
 game.competitors[0].team.id='148';assert.equal(match(),null);game.competitors[0].team.id='9983';
 ev.markets[0].ticker=event_ticker+'-OTHER';assert.equal(match(),null);
 ev.markets[0].ticker=event_ticker+'-PSV';ev.markets[2].rules_primary='Including extra time';assert.equal(match(),null);
});

test('reported lineup identity rejects duplicate team rosters and cross-team starter identities',()=>{
 const roster=(id,prefix)=>({team:{id},roster:Array.from({length:11},(_,i)=>({athlete:{id:prefix+i,displayName:prefix+i},starter:true,position:{abbreviation:'F',displayName:'Center Forward'}}))});
 const away=roster('2','a'),home=roster('3','h'),summary={header:{competitions:[{id:g.id,date:g.date,competitors:g.competitors}]},rosters:[away,home]};
 const lineup=E.lineup(summary,g,at);assert.ok(E.validLineups(lineup));assert.equal(lineup.away.players[0].positionName,'Center Forward');
 assert.ok(E.lineupConflict({...summary,rosters:[away,away,home]},g));assert.equal(E.lineup({...summary,rosters:[away,away,home]},g,at),null);
 home.roster[0].athlete.id=away.roster[0].athlete.id;
 assert.ok(E.lineupConflict(summary,g));assert.equal(E.lineup(summary,g,at),null);
 assert.equal(require('../ai-core/soccer-tactical-interactions.js').build(summary,g,{away:[],home:[]},at,'eng.1'),null);
 const conflicting={...lineup,home:{...lineup.home,players:[{...lineup.home.players[0],id:lineup.away.players[0].id},...lineup.home.players.slice(1)]}};
 assert.equal(E.validLineups(conflicting),false);
});

test('historical xG requires distinct teams, matching competition, provider values and pregame observation',()=>{
 const game={...g,league:'esp.1'},observed='2026-12-06T12:00:00Z',target='2026-12-07T15:00:00Z';
 const a={team:{id:'2'},statistics:[{name:'provider_xgoal',abbreviation:'xG',displayValue:'0.00'}]};
 const b={team:{id:'3'},statistics:[{name:'expectedGoals',value:1.25}]};
 const input={header:{league:{slug:'esp.1'},competitions:[{...g,status:{type:{completed:true}}}]},boxscore:{teams:[a,b]}};
 const read=()=>E.historical(input,game,'2',observed,target);
 assert.equal(read().stats.xg,0);assert.equal(read().against.xg,1.25);
 a.statistics.push({name:'expectedGoals',value:2});assert.equal(read().stats.xg,null);
 a.statistics=[{name:'expectedGoals',value:'  '}];assert.equal(read().stats.xg,null);
 assert.equal(E.historical(input,game,'2',target,target),null);
 input.header.league.slug='eng.1';assert.equal(read(),null);
 input.header.league.slug='esp.1';input.boxscore.teams.push(a);assert.equal(read(),null);
});


test('verified Spanish, Italian and French fixture aliases bind league, team ID and market suffix',()=>{
 const cases=[
 ['esp.1','KXLALIGAGAME','RVCATM',['101','Rayo Vallecano','Vallecano','RVC'],['1068','Atlético Madrid','Atletico','ATM']],
 ['esp.1','KXLALIGAGAME','LEVVCF',['1538','Levante','Levante UD','LEV'],['94','Valencia','Valencia','VCF']],
 ['esp.1','KXLALIGAGAME','SANATH',['87','Racing Santander','Santander','SAN'],['93','Athletic Club','Bilbao','ATH']],
 ['esp.1','KXLALIGAGAME','RCCDEP',['85','Celta Vigo','Celta Vigo','RCC'],['90','Deportivo','Deportivo De La Coruna','DEP']],
 ['ita.1','KXSERIEAGAME','PARNAP',['115','Parma','Parma Calcio','PAR'],['114','Napoli','Napoli','NAP']],
 ['fra.1','KXLIGUE1GAME','STBOLM',['6997','Brest','Stade Brest 29','STB'],['176','Marseille','Marseille','OLM']],
 ['fra.1','KXLIGUE1GAME','LILRCS',['166','Lille','Lille','LIL'],['180','Strasbourg','Strasbourg Alsace','RCS']],
 ['fra.1','KXLIGUE1GAME','PARHAC',['6851','Paris FC','Paris FC','PAR'],['3236','Le Havre AC','Le Havre','HAC']]];
 for(const [league,series,code,a,h] of cases){const teams=[a,h],game={...g,competitors:teams.map(([id,displayName],i)=>({homeAway:i?'home':'away',team:{id,displayName}}))},event_ticker=series+'-26DEC05'+code,ev={series_ticker:series,event_ticker,title:a[2]+' vs '+h[2],markets:[...teams.map(x=>[x[2],x[3]]),['Tie','TIE']].map(([name,suffix],i)=>({...event().markets[i],event_ticker,ticker:event_ticker+'-'+suffix,yes_sub_title:name}))};
 assert.ok(E.marketFor(game,league,[ev],at),league+code);assert.equal(E.marketFor(game,'eng.1',[ev],at),null);const i=teams.findIndex(x=>x[1]!==x[2]);ev.markets[i].ticker=event_ticker+'-WRONG';assert.equal(E.marketFor(game,league,[ev],at),null);
 }
});
