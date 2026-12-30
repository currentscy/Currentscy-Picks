const test=require('node:test'),assert=require('node:assert/strict');
const {compact,collectSeries}=require('./winner-markets.cjs'),F=require('../dashboard/market-favorite.js');
const U=require('../dashboard/upset-picks.js'),S=require('../dashboard/soccer-evidence.js'),N=require('../dashboard/nfl-winner-evidence.js');
const now=Date.parse('2026-12-16T17:00:00Z'),date=new Date(now+3600000).toISOString(),iso=new Date(now).toISOString();
function fixture(away,home){
 return {id:'game',date,competitors:[away,home].map((displayName,i)=>({homeAway:i?'home':'away',team:{id:String(i+1),displayName}}))};
}
function event(series,labels){
 const event_ticker=series+'-26DEC16AB';
 return {title:labels.slice(0,2).join(' vs '),series_ticker:series,event_ticker,markets:labels.map((label,i)=>({
  ticker:event_ticker+'-'+i,event_ticker,status:'active',yes_sub_title:label,yes_bid_dollars:labels.length===3?'0.32':'0.49',yes_ask_dollars:labels.length===3?'0.34':'0.51'
 }))};
}
const packet=(id,e)=>({schemaVersion:1,generatedAt:iso,series:{[id]:{observedAt:iso,events:[compact(e,id,now)]}}});
test('all nine adapters preserve independent winner quotes including soccer draw',()=>{
 for(const sport of ['nfl','nba','nhl','ncaa','ncaab','ufc','mlb','tennis','soccer']){
  const id=sport==='nfl'?'KXNFLGAME':sport==='soccer'?S.SERIES['eng.1'][0]:U.SERIES[sport][0];
  const labels=['West','East'];if(sport==='soccer')labels.push('Tie');
  const e=event(id,labels),p=packet(id,e),g=fixture(...labels);
  const [c]=F.snapshotCatalogs(p,[id],now);
  const m=sport==='nfl'?N.marketFor(g,c.events,iso):sport==='soccer'?S.marketFor(g,'eng.1',c.events,iso):U.marketFor(g,sport,c.events,iso);
  const d=F.fromQuotes(g,{winnerId:'1'},sport,m,now,true);
  assert.equal(d?.archived,true,sport);assert.equal(Object.keys(d.quotes).length,labels.length);
  assert.equal(d.observedAt,now);assert.match(F.describe(d).rates,/ask/);
 }
});
test('incomplete, stale, future and cross-series catalogs cannot supply prices',async()=>{
 const id='KXNBAGAME',e=event(id,['West','East']),p=packet(id,e);
 assert.equal(F.snapshotCatalogs(p,[id],now+21600001),null);
 assert.equal(F.snapshotCatalogs(p,[id],now-1),null);
 assert.equal(F.snapshotCatalogs(p,[id,'KXOTHER'],now),null);
 p.series[id].events[0].event_ticker='KXOTHER-26DEC16AB';
 assert.equal(F.snapshotCatalogs(p,[id],now),null);
 assert.equal(compact({...e,markets:[{...e.markets[0],yes_ask_size_fp:'0'},e.markets[1]]},id,now),null);
 const fetcher=async()=>({ok:true,json:async()=>({events:[e],cursor:'repeated'})});
 await assert.rejects(collectSeries(id,fetcher,()=>now),/conflict|Incomplete/);
 await assert.rejects(collectSeries(id,async()=>({ok:false,status:403})),/403/);
});
test('cup prices must be regulation outcomes with an independent tie',()=>{
 const id=S.SERIES['eng.1'][0],e=event(id,['West','East','Tie']),g=fixture('West','East');
 e.title+=': Regulation Time Moneyline';
 for(const q of e.markets)q.yes_sub_title='Reg Time: '+q.yes_sub_title;
 assert.equal(S.marketFor(g,'eng.1',[e],iso).quotes.draw.ask,.34);
 e.markets[0].rules_primary='including extra time';
 assert.equal(S.marketFor(g,'eng.1',[e],iso),null);assert.equal(compact(e,id,now),null);
});
test('team aliases remain scoped and opposite sides cannot be duplicated',()=>{
 const e=event('KXNFLGAME',['New York G','Los Angeles R']),g=fixture('New York Giants','Los Angeles Rams');
 assert.ok(N.marketFor(g,[e],iso));assert.equal(N.marketFor(fixture('New York Jets','Los Angeles Rams'),[e],iso),null);
 const a=fixture('UAlbany Great Danes','St. Bonaventure');a.competitors[0].team.id='399';
 assert.ok(U.marketFor(a,'ncaab',[event('KXNCAAMBGAME',['University at Albany','St. Bonaventure'])],iso));
});
test('day feed only refreshes the correct saved player contract and side',()=>{
 const day='20261216',q={ticker:'KXNBA-26DEC16AB-P10',eventTicker:'KXNBA-26DEC16AB',side:'NO',checkedAt:iso,closeTime:date};
 const m={ticker:q.ticker,event_ticker:q.eventTicker,status:'active',yes_ask_dollars:'0.44',no_ask_dollars:'0.57'};
 const b={ok:true,date:day,fetchedAt:iso,markets:[m]};
 assert.equal(F.playerSnapshot(b,q,day,now).ask,.57);
 assert.equal(F.playerSnapshot(b,q,day,now+300001),null);
 for(const bad of [{date:'20261215'},{markets:[m,m]},{markets:[{...m,event_ticker:'OTHER'}]},{markets:[{...m,status:'settled'}]}])assert.equal(F.playerSnapshot({...b,...bad},q,day,now),null);
});
test('NFL weekly history refresh includes Sunday and Monday before Thursday kickoff',()=>{
 const {weeklyRefresh}=require('./precompute-matchup-history.cjs'),week='2026-12-14';
 const g={...fixture('A','B'),date:'2026-12-22T01:00:00Z'};
 const games=Array.from({length:7},(_,i)=>({gameId:i+1,date:'2026-12-01T12:00:00Z',players:[{}],allowed:{}}));
 const data={schemaVersion:1,sport:'nfl',gameId:g.id,kickoff:g.date,awayId:'1',homeId:'2',generatedAt:iso,teams:['1','2'].map(id=>({id,games}))};
 assert.equal(weeklyRefresh(g,now,week,null),true);
 assert.equal(weeklyRefresh(g,now,week,data),false);
 assert.equal(weeklyRefresh(g,now+5*3600000,week,data),true);
 assert.equal(weeklyRefresh(g,now,'2026-12-21',null),false);
 assert.equal(weeklyRefresh(g,Date.parse(g.date),week,null),false);
});
test('verified alternatives from other games are available to the parlay without changing frozen player slots',async()=>{
 const {verifySlate}=require('./league-player-quote-archive.cjs');
 const pool=Array.from({length:45},(_,i)=>({gameId:i+1,playerId:i+1,teamId:i+1,direction:'over',metric:'pts',line:10,score:.9,date,hit:10,sample:10,recentHit:5,recentSample:5}));
 pool[1].questionable=true;
 const result=await verifySlate({pool,picks:pool.slice(0,1)},()=>({quote:{ask:.6}}),async(p,q)=>p.gameId===3?null:q);
 assert.equal(result.picks.length,1);assert.equal(result.verified.length,31);
 assert.ok(result.verified.some(p=>p.gameId===10));assert.ok(!result.verified.some(p=>[2,3].includes(p.gameId)));
});
test('WTA tour and singles grouping can verify missing gender without admitting wrong tour or doubles',()=>{
 const P=require('./provider-verification.cjs');
 const c={id:'123',date:iso,status:{type:{completed:false}},competitors:['1','2'].map(id=>({id,type:'athlete',athlete:{displayName:'Player '+id}}))};
 const payload={leagues:[{slug:'wta'}],events:[{id:'e',groupings:[{grouping:{slug:'womens-singles'},competitions:[c]}]}]};
 const n=(tour='wta')=>P.schedule(payload,'tennis-'+tour,now-1,now+1).count;
 assert.equal(n(),1);assert.equal(n('atp'),0);
 c.competitors[0].athlete.gender='male';assert.equal(n(),0);
 delete c.competitors[0].athlete.gender;
 payload.events[0].groupings[0].grouping.slug='womens-doubles';assert.equal(n(),0);
});
test('thin cup coverage remains visible without invalidating other competitions',()=>{
 const G=require('./global-soccer-picks.cjs'),day='20261216';
 const board=id=>({scope:'soccer:'+id,day,entries:[]});
 const b=G.combine('daily',day,{'eng.league_cup':{...board('eng.league_cup'),status:'insufficient-evidence'},'eng.1':{...board('eng.1'),entries:[{game:{id:'1',date},id:'1',date,capturedAt:iso,forecast:{rankScore:.84}}]}},now,5,['eng.1','eng.league_cup']);
 assert.equal(b.status,'ready');assert.deepEqual(b.insufficientEvidence,['eng.league_cup']);assert.equal(b.entries.length,1);
 assert.equal(require('./phase5-production-audit.cjs').board({week:'2026-12-14',picks:[{}]},'2026-12-14','picks').status,'published');
});

test('numbered UFC cards and short tennis titles still need both full contract identities',()=>{
 const g=fixture('Sage Jones','Toni Peters');
 const u=event('KXUFCFIGHT',['Sage Jones','Toni Peters']);
 u.title='335: Sage Jones vs Toni Peters';
 assert.ok(U.marketFor(g,'ufc',[u],iso));
 assert.equal(U.marketFor(g,'ufc',[{...u,title:'PFL: Sage Jones vs Toni Peters'}],iso),null);
 const t=event('KXWTAMATCH',['Sage Jones','Toni Peters']);
 t.title='Jones vs Peters';
 assert.ok(U.marketFor(g,'tennis',[t],iso));
 assert.equal(U.marketFor(g,'tennis',[{...t,title:'Jones vs Smith'}],iso),null);
 t.markets[0].yes_sub_title='Sam Jones';
 assert.equal(U.marketFor(g,'tennis',[t],iso),null);
 u.markets[0].yes_ask_size_fp='0.00';
 assert.equal(U.marketFor(g,'ufc',[u],iso),null);
});
test('additional tennis fixtures display an independent market without manufacturing a model pick',()=>{
 const id='KXWTACHALLENGERMATCH-26DEC16AB',playerNames=['Sage Jones','Toni Peters'];
 const winnerMarket={eventTicker:id,observedAt:iso,source:'Kalshi public markets',quotes:playerNames.map((name,i)=>({name,ticker:id+'-'+i,bid:.49,ask:.51}))};
 const x={id,modelEligible:false,milestoneIds:['abc'],tour:'WTA Challenger',start:date,playerNames,winnerMarket};
 const d=F.tennisListing(x,now);
 assert.equal(d.chosen,null);assert.equal(d.disagreement,false);assert.match(F.describe(d).rates,/ask 51¢/);
 for(const bad of [{milestoneIds:[]},{tour:'ATP Challenger'},{playerNames:playerNames.slice().reverse()},{start:iso},{winnerMarket:{...winnerMarket,observedAt:new Date(now-7200001).toISOString()}}])assert.equal(F.tennisListing({...x,...bad},now),null);
});
test('Pages and main reads prefer later verified data and tolerate one unavailable source',async()=>{
 const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
 const code=html.slice(html.indexOf('async function latestLedgerJSON('),html.indexOf('async function tennisLatestJSON('));
 const load=(site,main)=>new Function('fetch','AbortSignal',code+';return latestLedgerJSON')(async url=>{
  const x=url.startsWith('./')?site:main;
  if(!x)throw Error('unavailable');
  return {ok:true,json:async()=>x};
 },AbortSignal);
 const old={generatedAt:'2020-01-01',ok:true},fresh={generatedAt:'2020-01-02',ok:true};
 const read=(a,b)=>load(a,b)('research-ledger/winner-markets.json',x=>x.ok);
 assert.equal(await read(old,fresh),fresh);
 assert.equal(await read(fresh,old),fresh);
 assert.equal(await read(null,fresh),fresh);
 assert.equal(await read(old,{...fresh,ok:false}),old);
 assert.equal(await read(old,{ok:true,generatedAt:'2999-01-01'}),old);
 assert.equal(await read(null,null),null);
});

test('Dutch cup aliases require the right club ticker',()=>{
 const league='ned.cup',id='KXKNVBCUPGAME',g=fixture('PSV Eindhoven','Vitesse');
 const prior=S.SERIES[league];S.SERIES[league]=[id];
 try{
  g.competitors[0].team.id='148';
  const e=event(id,['Eindhoven','Vitesse','Tie']);
  e.markets[0].ticker=e.event_ticker+'-PSV';
  assert.ok(S.marketFor(g,league,[e],iso));
  e.markets[0].ticker=e.event_ticker+'-FC';
  assert.equal(S.marketFor(g,league,[e],iso),null);
 }finally{if(prior)S.SERIES[league]=prior;else delete S.SERIES[league]}
});

test('an expanded schedule refreshes missing or outdated series, and reuses a fresh full catalog',()=>{
 const W=require('./winner-markets.cjs');
 const current=Date.now(),generatedAt=new Date(current).toISOString(),kick=new Date(current+3600000).toISOString();
 const registry={schemaVersion:1,observedAt:generatedAt,competitions:[{id:'eng.3',label:'League One',series:['KXEFLL1GAME'],games:[{id:'1',league:'eng.3',date:kick,game:{id:'1',date:kick,statusState:'pre'}}]}]};
 const snapshot={schemaVersion:1,generatedAt,failed:[],series:Object.fromEntries(W.seriesList(null,current).map(k=>[k,{observedAt:generatedAt,events:[]}]))};
 assert.equal(W.needsRefresh(snapshot,null,current),false);
 assert.equal(W.needsRefresh(snapshot,registry,current),true);
 snapshot.series.KXEFLL1GAME={observedAt:generatedAt,events:[]};
 assert.equal(W.needsRefresh(snapshot,registry,current),false);
 assert.equal(W.needsRefresh(snapshot,registry,current+15*60000),true);
 assert.equal(W.needsRefresh({...snapshot,failed:['KXNFLGAME']},registry,current),true);
 assert.equal(W.needsRefresh(null,null,current),true);
});
test('college exchange names stay bound to the school ID and correct opponent',()=>{
 for(const [id,school,label] of [['2447','Nicholls','Nicholls St.'],['3134','Champion Christian','Champion Christian College']]){
  const g=fixture(school,'Houston Christian'),e=event('KXNCAAMBGAME',[label,'Houston Christian']);
  g.competitors[0].team.id=id;assert.ok(U.marketFor(g,'ncaab',[e],iso));
  g.competitors[0].team.id='999';assert.equal(U.marketFor(g,'ncaab',[e],iso),null);
 }
});
