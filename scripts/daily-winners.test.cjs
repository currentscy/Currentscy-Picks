const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {make,buildBoard,api}=require('./daily-winners.cjs');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const now=Date.parse('2026-12-05T08:00:00Z');
class Clock extends Date{constructor(...args){super(...(args.length?args:[now]))}static now(){return now}}
const teams=[{homeAway:'away',team:{id:'1',displayName:'Away'}},{homeAway:'home',team:{id:'2',displayName:'Home'}}];
const match=(id,date,done=false)=>({id,date,status:{type:{completed:done,description:done?'Final':'Scheduled'}},competitions:[{competitors:teams.map((x,i)=>({...x,score:done?(i?'80':'110'):undefined}))}]});
const upcoming=match('today','2026-12-05T20:00:00Z');
const historic=[1,2,3,4,5].map(n=>match('prior'+n,new Date(now-n*86400000+3600000).toISOString(),true));
const fake=async url=>({ok:true,json:async()=>({events:[...historic,upcoming].filter(e=>e.date.slice(0,10).replace(/-/g,'')===new URL(url).searchParams.get('dates'))})});
test('midnight Pacific runner produces actual-model forecast from verified-shaped past fixtures, not a mock rank',async()=>{
 const f=make(fake,Clock),r=await f.fetchSchedule('nba');
 assert.deepEqual(r.failedDays,[]);assert.equal(r.games.length,1);assert.equal(r.games[0].id,'today');
 await f.buildForecasts('nba',r.games);assert.equal(f.forecasts.nba.today.winner,'Away');assert.ok(f.forecasts.nba.today.rankScore>0.5);
 const b=buildBoard(r.games,f.forecasts.nba,now);assert.equal(b.day,'20261205');assert.equal(b.entries.length,1);assert.equal(b.entries[0].forecast.winner,'Away');assert.ok(Date.parse(b.entries[0].capturedAt)<Date.parse(b.entries[0].date));
});
test('date boundary uses Pacific in winter and summer; late or canceled games never get fresh picks',()=>{
 assert.equal(api.pacificDay('2026-12-05T07:59:59Z'),'20261204');assert.equal(api.pacificDay(now),'20261205');
 assert.equal(api.pacificDay('2026-07-05T06:59:59Z'),'20260704');assert.equal(api.pacificDay('2026-07-05T07:00:00Z'),'20260705');
 const g={id:'today',date:upcoming.date,status:'Scheduled',competitors:teams},f={today:{winner:'Away',rankScore:.8}};
 assert.equal(buildBoard([g],f,now).entries.length,1);assert.equal(buildBoard([g],f,Date.parse(g.date)).entries.length,0);assert.equal(buildBoard([{...g,status:'Canceled'}],f,now).entries.length,0);
 assert.equal(buildBoard([{...g,date:'2026-12-06T08:30:00Z'}],f,now).entries.length,0);
});
test('published board renders after final on a fresh browser, and never carries into tomorrow',()=>{
 const start=html.indexOf('const dailyWinnerSnapshots='),end=html.indexOf('async function loadPublishedDaily()',start);
 const rank=html.slice(html.indexOf('function topWinnersForDay('),html.indexOf('let selectedUfcCard=null;'));
 const source=rank+'\n'+html.slice(start,end);
 const g={id:'today',date:upcoming.date,status:'Scheduled',competitors:teams},b=buildBoard([g],{today:{winner:'Away',rankScore:.8}},now);
 const f=new Function('pacificDay','window','localStorage','scheduleHealth','scheduleCache','isCompletedGame','soccerLeague',source+'\nreturn {dailyWinnerBoard,publishedDailyBoards};')(api.pacificDay,{CurrentscyWeeklyPicks:require('../dashboard/weekly-picks.js'),CurrentscyProductionForecast:require('../ai-core/production-forecast.js')},{getItem:()=>null,setItem:()=>{}},{nba:{failedDays:[]}},{nba:[]},g=>g.completed===true,'eng.1');
 f.publishedDailyBoards.set('nba',b);const cache={};const later=Date.parse('2026-12-06T02:00:00Z');
 const result=f.dailyWinnerBoard('nba',[{...g,status:'Final',completed:true}],cache,later);assert.equal(result.length,1);assert.equal(result[0].dailyForecast.winner,'Away');assert.equal(cache.today,undefined);
 assert.equal(f.dailyWinnerBoard('nba',[],{},later).length,1);
 assert.equal(f.dailyWinnerBoard('nba',[g],{},Date.parse('2026-12-06T08:00:00Z')).length,0);
});

test('UFC default scoreboard and calendar survive rejected date ranges and retain announced cards',async()=>{
 const event={id:'card1',name:'Confirmed test fight card',date:'2026-12-05T20:00:00Z',competitions:[{id:'bout1',date:'2026-12-05T20:00:00Z',status:{type:{description:'Scheduled'}},competitors:[{athlete:{id:'101',displayName:'First Fighter'}},{athlete:{id:'102',displayName:'Second Fighter'}}]}]};
 const fakeUfc=async url=>{if(url.includes('?'))throw Error('Range unavailable');return {ok:true,json:async()=>({leagues:[{calendar:[{label:'Announced test card',startDate:'2026-12-12T20:00:00Z',event:{$ref:'https://sports.core.api.espn.com/v2/sports/mma/leagues/ufc/events/222'}}]}],events:[event]})}};
 const r=await make(fakeUfc,Clock).fetchSchedule('ufc');
 assert.equal(r.cards.length,2);assert.equal(r.games.length,1);assert.equal(r.games[0].id,'mma/ufc:bout1');assert.equal(r.games[0].competitors[0].team.displayName,'First Fighter');assert.ok(r.failedDays.length);
});

test('soccer gate requires explicit sides, enough samples, strong rank and low draw risk',()=>{const src=html.slice(html.indexOf('function soccerSides('),html.indexOf('function soccerMatchupProjection('));const gate=new Function(src+';return soccerQuality')();const g={competitors:teams};const p={modelVersion:'soccer-v4.2.11',winnerId:'1',rankScore:.7,soccerIntelligence:{outcomeSide:'away',awayWin:.7,homeWin:.12,draw:.18,awayGames:10,homeGames:10,awayVenueGames:4,homeVenueGames:4,sensitivityFloor:.61}};assert.equal(gate(g,p),true);assert.equal(gate({competitors:[...teams].reverse()},p),true);assert.equal(gate(g,{...p,rankScore:.6}),false);assert.equal(gate(g,{...p,soccerIntelligence:{...p.soccerIntelligence,draw:.29,awayWin:.65,homeWin:.06}}),false);assert.equal(gate({competitors:[teams[0],teams[0]]},p),false);assert.equal(gate(g,{...p,soccerIntelligence:{...p.soccerIntelligence,sensitivityFloor:.4}}),false)});

test('soccer history displays one top record per match without merging ledger counters',()=>{const src=html.slice(html.indexOf('function compactSoccerAuditRows('),html.indexOf('function soccerAuditResult('));const dedupe=new Function(src+';return compactSoccerAuditRows')();const a={gameId:'a',kickoff:'2026-12-05',kind:'matchup'},b={...a,kind:'top'},c={...a,gameId:'c'};assert.deepEqual(dedupe([a,b,c]),[b,c]);assert.deepEqual(dedupe([b,a,c],'a'),[b])});

test('background soccer threshold only tightens after current-model chronological validation',()=>{const {learnedSoccerThreshold}=require('./daily-winners.cjs');const scope='soccer:eng.1',x={eligible:true,threshold:.78,trainCount:40,trainAccuracy:.95,holdoutCount:40,holdoutAccuracy:.95,holdoutLower95:.83,baselineHoldoutAccuracy:.8};const r={schemaVersion:1,generatedAt:new Date(now).toISOString(),scopes:{[scope]:{currentModelThreshold:x}}};assert.equal(learnedSoccerThreshold(r,scope,now),.78);assert.equal(learnedSoccerThreshold(r,'nba',now),.65);assert.equal(learnedSoccerThreshold(r,scope,now+3*86400000),.65);assert.equal(learnedSoccerThreshold({...r,scopes:{[scope]:{currentModelThreshold:{...x,holdoutCount:5}}}},scope,now),.65);assert.equal(learnedSoccerThreshold({...r,scopes:{[scope]:{currentModelThreshold:{...x,threshold:.5}}}},scope,now),.65)});
test('prediction audit stays off public render path while individual soccer status is retained',()=>{const start=html.indexOf('function renderUnsafe(){'),end=html.indexOf('function render(){',start+1);assert.ok(start>=0&&end>start,'public render implementation boundaries');const render=html.slice(start,end);assert.doesNotMatch(render,/insertAdjacentHTML\('beforeend',pickAuditPanel/);assert.match(render,/soccerAuditForGame/);const p=html.slice(html.indexOf('function predictionHistoryPanel('),html.indexOf('function legacyLocalPredictionHistoryPanel('));assert.match(p,/return ''/)});

test('next NFL week can be researched before the displayed week closes',()=>{const {nextResearchWeek}=require('./daily-winners.cjs'),t=Date.parse('2026-12-08T04:00Z'),games=[{id:'current',date:'2026-12-08T01:15Z',week:13,status:'In Progress'},{id:'next',date:'2026-12-11T01:15Z',week:14,status:'Scheduled'}];const current=require('../dashboard/weekly-picks.js').cohort(games,t);assert.equal(current.weekNumber,13);assert.equal(nextResearchWeek(games,current,t).weekNumber,14);assert.equal(nextResearchWeek(games.slice(0,1),current,t),null);});

test('NFL weekly publication retries an empty board but preserves existing selections',()=>{
 const {frozenNFLWeekly}=require('./daily-winners.cjs');
 assert.equal(frozenNFLWeekly(null),false);
 assert.equal(frozenNFLWeekly({modelVersion:'nfl-v4.2.15',entries:[]}),false);
 assert.equal(frozenNFLWeekly({modelVersion:'nfl-v4.7',entries:[]}),false);
 assert.equal(frozenNFLWeekly({modelVersion:'nfl-v4.2.15',entries:[{id:'g'}]}),true);
 assert.equal(frozenNFLWeekly({modelVersion:'nfl-v4.7',entries:[{id:'g'}]}),true);
});

test('daily soccer publication reuses only verified, current, complete competition schedules',()=>{
 const {registeredSchedule}=require('./daily-winners.cjs');
 const league='ita.coppa_italia',game={id:'101',date:upcoming.date,competitors:teams,statusState:'pre',completed:false};
 const c={id:league,label:'Coppa Italia',series:[],coverage:'visibility-window',windowDays:7,failedDates:[],games:[{league,id:game.id,date:game.date,game}]};
 const snapshot={schemaVersion:1,day:'20261205',observedAt:new Date(now).toISOString(),competitions:[c]};
 assert.deepEqual(registeredSchedule(snapshot,league,now).games,[game]);
 assert.equal(registeredSchedule(snapshot,league,now+1800000),null);
 assert.equal(registeredSchedule(snapshot,'ita.1',now),null);
 assert.equal(registeredSchedule({...snapshot,day:'20261204'},league,now),null);
 for(const patch of [{coverage:'partial-window'},{windowDays:1},{failedDates:['20261205']},{games:[c.games[0],c.games[0]]}]){
  assert.equal(registeredSchedule({...snapshot,competitions:[{...c,...patch}]},league,now),null);
 }
});

test('professional and NCAA leagues run one forecast runtime with isolated evidence and exact sport routes',async()=>{
 const f=make(fake,Clock,{scope:'nba'}),college=make(fake,Clock,{scope:'ncaab'}),football=make(fake,Clock,{scope:'ncaa'});
 assert.notEqual(f.forecasts,college.forecasts);assert.notEqual(f.runtime,college.runtime);
 assert.equal(f.runtime.CurrentscyEvents,football.runtime.CurrentscyEvents);
 assert.equal(f.runtime.CurrentscyProductionLearning,football.runtime.CurrentscyProductionLearning);
 assert.equal(f.runtime.CurrentscyTacticalIntelligence,college.runtime.CurrentscyTacticalIntelligence);
 assert.ok(football.runtime.CurrentscyNCAAOffense);
 assert.ok(football.runtime.CurrentscyContextualLessons);
 for(const [runner,scope] of [[f,'nba'],[college,'ncaab']]){
  const r=await runner.fetchSchedule(scope);await runner.buildForecasts(scope,r.games);
  assert.equal(runner.forecasts[scope].today.winner,'Away');
  assert.equal(runner.forecasts[scope].today.productionFixture,JSON.stringify([scope,'today',Date.parse(upcoming.date),'1','2']));
 }
 assert.deepEqual(f.forecasts.nba.today.comparison,college.forecasts.ncaab.today.comparison);
 assert.equal(f.forecasts.ncaab,undefined);
});

test('NBA and NCAA basketball use verified half-time counter-response in the exact browser/headless score input',async()=>{
 const M=require('../ai-core/production-learning.js'),T=require('../ai-core/tactical-intelligence.js');
 for(const scope of ['nba','ncaab']){
  const rows=[];
  for(const [side,id] of ['1','2'].entries())for(let i=0;i<10;i++){
   const other=String(100+side*20+i),date=new Date(now-(i+1)*86400000+3600000).toISOString();
   const leading=side===0?i<7:i<4,margin=leading?15:-15,swing=leading?12:-18;
   const early=scope==='nba'?[25,25]:[40],tail=scope==='nba'?[25,25]:[40],otherEarly=early.map((v,j)=>j===0?v-margin:v),otherTail=tail.map((v,j)=>j===0?v-swing:v);
   const scores=[early.concat(tail),otherEarly.concat(otherTail)];
   const competitors=[{homeAway:'away',team:{id,displayName:id==='1'?'Away':'Home'}},{homeAway:'home',team:{id:other,displayName:'Opponent '+other}}].map((x,j)=>({...x,score:String(scores[j].reduce((a,b)=>a+b,0)),linescores:scores[j].map(value=>({value}))}));
   rows.push({id:scope+'-'+id+'-'+i,date,status:{type:{completed:true,description:'Final'}},competitions:[{competitors,status:{type:{completed:true,description:'Final'}}}]});
  }
  const all=[...rows,upcoming],fake=async url=>({ok:true,json:async()=>({events:all.filter(e=>e.date.slice(0,10).replace(/-/g,'')===new URL(url).searchParams.get('dates'))})});
  const f=make(fake,Clock,{scope}),schedule=await f.fetchSchedule(scope);await f.buildForecasts(scope,schedule.games);
  const p=f.forecasts[scope].today,c=p?.basketballCounter;assert.ok(c,`missing active score-response context ${scope}`);assert.equal(c.scope,scope);assert.equal(c.checkpoint,scope==='nba'?2:1);assert.ok(Math.abs(c.marginAdjustment)>0);
  assert.ok(Math.abs(c.marginAdjustment)<=(scope==='nba'?1.5:1));assert.equal(c.awayAdjustment,-c.homeAdjustment);
  const x=p.productionLearning?.input;assert.ok(x);assert.equal(x.counterA,c.awayAdjustment);assert.equal(x.counterH,c.homeAdjustment);
  assert.equal(M.predict(x,1,null,scope).rankScore,p.rankScore);assert.notEqual(M.predict({...x,counterA:0,counterH:0},1,null,scope).rankScore,p.rankScore);
  const g=schedule.games[0],flow=rows.map(e=>T.scoreboardFlow(scope,e,T.BASE+T.route(scope)+'/scoreboard',now)).filter(Boolean);
  assert.equal(M.basketballCounter(scope,g,flow.slice(0,7),now),null);
  assert.equal(M.basketballCounter(scope,g,flow.map(r=>({...r,source:'https://invalid.example'})),now),null);
  assert.equal(M.basketballCounter(scope,g,flow.map(r=>({...r,observedAt:new Date(now+1000).toISOString()})),now),null);
  assert.equal(M.basketballCounter(scope,g,flow,Date.parse(g.date)),null);
  const audited=require('./pick-audit.cjs').makeRecord(scope,g,p,now);assert.ok(audited?.basketballCounter);assert.equal(audited.basketballCounter.gameId,'today');
 }
});

test('shared browser/headless team engine excludes contradictory final-score records before forecasting',async()=>{
 const old=historic[0],conflict={...old,competitions:[{competitors:old.competitions[0].competitors.map((c,i)=>({...c,score:i?'80':'999'}))}]};
 const clean=historic.slice(1),extra=match('replacement',new Date(now-6*86400000+3600000).toISOString(),true);
 const build=async(rows)=>{const fetcher=async url=>({ok:true,json:async()=>({events:[...rows,upcoming].filter(e=>e.date.slice(0,10).replace(/-/g,'')===new URL(url).searchParams.get('dates'))})});const f=make(fetcher,Clock,{scope:'nba'});const r=await f.fetchSchedule('nba');await f.buildForecasts('nba',r.games);return f.forecasts.nba.today;};
 const baseline=await build([...clean,extra]),reconciled=await build([...clean,extra,old,conflict]),reversed=await build([...clean,extra,conflict,old]);
 assert.ok(baseline);for(const p of [reconciled,reversed]){assert.ok(p);assert.equal(p.awayScore,baseline.awayScore);assert.equal(p.homeScore,baseline.homeScore);assert.equal(p.rankScore,baseline.rankScore);}
});

test('independently verified final conflict quarantines earlier or later copies in the real shared forecast path',async()=>{
 const old=match('conflicting-provider-final',historic[0].date,true),bad={...old,competitions:[{competitors:old.competitions[0].competitors.map((c,i)=>({...c,score:i?'80':'999'}))}]};
 const clean=historic.slice(1),extra=match('replacement',new Date(now-6*86400000+3600000).toISOString(),true);
 const report={version:'provider-verification-v452',generatedAt:new Date(now-60000).toISOString(),providers:{balldontlie:{credentialResponseVerified:true,finalEvidence:[{eventId:old.id,providerGameId:'bdl-1',kickoff:old.date,awayId:'1',homeId:'2',awayScore:110,homeScore:80,observedAt:new Date(now-60000).toISOString()}]}}};
 const build=async rows=>{
  const fetcher=async url=>({ok:true,json:async()=>({events:[...rows,upcoming].filter(e=>e.date.slice(0,10).replace(/-/g,'')===new URL(url).searchParams.get('dates'))})});
  const runtime=make(fetcher,Clock,{scope:'nba'}).runtime;runtime.CURRENTSCY_PROVIDER_VERIFICATION=report;
  const f=make(fetcher,Clock,{scope:'nba',runtime});const r=await f.fetchSchedule('nba');await f.buildForecasts('nba',r.games);return f.forecasts.nba.today;
 };
 const baseline=await build([...clean,extra]);
 for(const copies of [[old,bad],[bad,old],[old,bad,old]]){
  const p=await build([...clean,extra,...copies]);assert.ok(p);assert.equal(p.awayScore,baseline.awayScore);assert.equal(p.homeScore,baseline.homeScore);assert.equal(p.rankScore,baseline.rankScore);assert.deepEqual(p.historyProviderChecks?.balldontlie,{verified:0,conflict:1});
 }
 const verified=await build([...clean,extra,old]);assert.deepEqual(verified.historyProviderChecks?.balldontlie,{verified:1,conflict:0});
});

test('actual daily publisher excludes mismatched forecast metadata and ambiguous reused schedule IDs before ranking',()=>{
 const g={id:'today',date:upcoming.date,status:'Scheduled',competitors:teams},p={winner:'Away',rankScore:.8,capturedAt:new Date(now-500).toISOString()};
 const good=buildBoard([g,g],{today:p},now);assert.equal(good.entries.length,1);assert.equal(good.entries[0].forecast.capturedAt,p.capturedAt);
 assert.equal(buildBoard([g],{today:{...p,gameId:'wrong'}},now).entries.length,0);
 assert.equal(buildBoard([g,{...g,date:'2026-12-05T22:00:00Z'}],{today:p},now).entries.length,0);
});
