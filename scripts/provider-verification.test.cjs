const test=require('node:test'),assert=require('node:assert/strict'),M=require('./provider-verification.cjs');
const now=Date.parse('2026-12-06T20:00Z'),date=new Date(now).toISOString(),team=(id,homeAway)=>({team:{id},homeAway}),c={id:'g',date,status:{type:{completed:false,state:'pre'}},competitors:[team('a','away'),team('b','home')]},e={id:'g',date,competitions:[c]};
test('HTTP 200 is not sufficient; fixture payload and source identity are required',()=>{assert.equal(M.schedule({events:[]},'nfl',now-1,now+1).state,'empty-schedule');assert.equal(M.schedule({},'nfl',now-1,now+1).state,'invalid-schema');assert.equal(M.schedule({events:[{...e,competitions:[]}]},'nfl',now-1,now+1).state,'unverified-payload');const s=M.schedule({events:[e]},'nfl',now-1,now+1);assert.equal(s.state,'verified-payload');assert.ok(M.sameFixture(s.fixtures[0],{header:{competitions:[c]}},'nfl'));assert.equal(M.sameFixture(s.fixtures[0],{header:{competitions:[{...c,competitors:[team('x','away'),team('b','home')]}]}},'nfl'),false)});
test('duplicates and wrong tour cannot create verified coverage',()=>{assert.equal(M.schedule({events:[e,e]},'nfl',now-1,now+1).count,1);assert.equal(M.schedule({events:[e,{...e,competitions:[{...c,competitors:[team('x','away'),team('b','home')]}]}]},'nfl',now-1,now+1).state,'conflict');assert.equal(M.schedule({events:[e]},'tennis-atp',now-1,now+1).count,0)});
test('observation freshness is not provider freshness, old cache and future timestamps rejected',()=>{const r={meta:{state:'reachable',httpStatus:200,observedAt:date,responseAgeSeconds:0,cors:'*'}};assert.equal(M.probeResult(r,{state:'verified-payload'},now).providerDataTimestampVerified,false);assert.equal(M.probeResult(r,{state:'verified-payload',sourceTimestamp:new Date(now-3600000).toISOString()},now).state,'stale-payload');assert.equal(M.probeResult(r,{state:'verified-payload',sourceTimestamp:new Date(now+3600000).toISOString()},now).state,'stale-payload');assert.equal(M.probeResult({meta:{...r.meta,responseAgeSeconds:10000}},{state:'verified-payload'},now).state,'stale-payload')});
test('configuration and independent verification remain distinct',()=>{assert.equal(M.inspectHealth({ok:true,configured:false},'ai').state,'not-configured');assert.equal(M.inspectHealth({ok:true,configured:true,providers:{groq:true}},'ai').inferenceVerified,false);assert.equal(M.inspectHealth({ok:true,verified:false},'ufc').state,'partial-payload');assert.equal(M.scopeState([{state:'empty-schedule'}],{state:'verified-payload'},null),'historical-route-verified-current-unconfirmed');assert.equal(M.day(Date.parse('2026-12-07T02:00Z')),'20261206')});
test('transport errors and invalid JSON are explicit',async()=>{const mock=(status,data)=>async()=>({status,ok:status===200,headers:{get:()=>null},json:async()=>data});assert.equal((await M.request('https://example.test',mock(429,{}))).meta.state,'rate-limited');assert.equal((await M.request('https://example.test',async()=>({status:200,ok:true,headers:{get:()=>null},json:async()=>{throw Error('bad')}}))).meta.state,'invalid-json')});

test('gateway retrieval freshness cannot prove upstream data time',()=>{const r={meta:{state:'reachable',responseAgeSeconds:0}};assert.equal(M.probeResult(r,{state:'verified-payload',sourceTimestamp:date,timestampKind:'gateway-retrieval'},now).providerDataTimestampVerified,false);assert.equal(M.probeResult(r,{state:'verified-payload',sourceTimestamp:date,timestampKind:'provider-data'},now).providerDataTimestampVerified,true)});

test('connection UI shows stale and missing information without fabricating verification',()=>{const U=require('../dashboard/provider-verification-ui.js');assert.match(U.render(null,'nfl',false,null,now),/unavailable/);const r={version:M.VERSION,generatedAt:new Date(now-7*3600000).toISOString(),scopes:{nfl:{state:'unverified',currentFixtures:0}},providers:{'direct-groq':{state:'rate-limited'}},summary:{competitionFeeds:18}};const h=U.render(r,'nfl',false,null,now);assert.match(h,/Audit stale/);assert.match(h,/rate limited/);assert.match(h,/No model weights changed/)});

 test('V4.5.3.2 historical audit checks original and Pacific date without weakening exact identity',()=>{const old={id:'nfl:g',start:Date.parse('2026-12-05T03:00:00Z'),ids:['a','b'],source:'https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?dates=20261204'};assert.deepEqual(M.historicalDates(old),['20261204','20261205']);const good={gameId:'g',start:old.start,ids:['a','b'],completed:true};assert.equal(M.matchHistorical(old,[{...good,ids:['a','c']},good]),good);assert.equal(M.matchHistorical(old,[{...good,completed:false},{...good,start:old.start+1}]),undefined)});

 test('V4.5.3.2 failed providers trigger bounded free-source discovery and validated payload checks',()=>{const p=M.freeSourcePlan({'striker':{state:'upstream-unavailable'},'sportsdb':{state:'verified-payload'},'api-football':{state:'verified-payload'},'ufc-independent':{state:'partial-payload'}},now);assert.ok(p.some(x=>x.id==='openfootball-en.1'));assert.ok(p.some(x=>x.id==='fight-canon-release'));assert.ok(!p.some(x=>x.id==='sportsdb-public'));const s=p.find(x=>x.kind==='fixtures');assert.match(s.url,/2026-27/);assert.equal(M.validateFreeSource(s,{matches:[{team1:'A',team2:'B',date:'2026-12-01',score:{ft:[1,0]}}]},now).state,'candidate-payload-verified');assert.equal(M.validateFreeSource(s,{matches:[{team1:'A',team2:'A',date:'2026-12-01',score:{ft:[1,0]}}]},now).state,'unverified-payload');assert.deepEqual(M.freeSourcePlan(Object.fromEntries(['striker','sportsdb','api-football','ufc-independent'].map(k=>[k,{state:'verified-payload'}])),now),[])});

test('V88 directories require two distinct NBA identities and cannot promote player statistics',()=>{
 const fixture={participants:[{name:'Team A'},{name:'Team B'}]},data=fixture.participants.map(({name},i)=>({id:i+1,full_name:name}));
 const probe=rows=>M.nbaDirectory('balldontlie',{data:rows},fixture);
 assert.equal(probe(data).state,'verified-payload');assert.equal(probe(data).productionEligible,false);
 assert.equal(probe([...data,data[0]]).state,'identity-unconfirmed');
 assert.equal(probe([data[0],{...data[1],id:1}]).state,'identity-unconfirmed');
 const teams=data.map(t=>({strTeam:t.full_name,idTeam:t.id,idLeague:'4387',strSport:'Basketball'}));
 assert.equal(M.nbaDirectory('sportsdb-nba',{teams},fixture).state,'verified-payload');
 teams[0].idLeague='wrong';assert.equal(M.nbaDirectory('sportsdb-nba',{teams},fixture).state,'identity-unconfirmed');
});

test('NBA team searches match each opponent separately, reject partial responses and contain no credentials',async()=>{
 const fixture={participants:[{name:'Team A'},{name:'Team B'}]},urls=[];
 const get=async url=>{
  urls.push(url);
  const name=new URL(url).searchParams.get('t');
  return {meta:{state:'reachable',httpStatus:200},data:{teams:[{idTeam:name.endsWith('A')?1:2,strTeam:name,idLeague:'4387',strSport:'Basketball'}]}};
 };
 const result=await M.nbaTeamSearch(fixture,get,now);
 assert.equal(result.state,'verified-payload');assert.equal(result.productionEligible,false);
 assert.equal(urls.length,2);assert.equal(urls[0].endsWith('searchteams.php?t=Team%20A'),true);
 assert.equal((await M.nbaTeamSearch(fixture,()=>get(urls[0]),now)).state,'identity-unconfirmed');
 assert.equal((await M.nbaTeamSearch(fixture,async()=>({meta:{state:'rate-limited',httpStatus:429}}),now)).state,'rate-limited');
});

test('BALLDONTLIE confirms exact NBA fixture sides and time, quarantines mismatched finals',()=>{
 const start='2026-12-28T03:00:00Z',event={id:'espn-1',date:start,competitors:[{homeAway:'away',team:{id:'espn-away',displayName:'LA Clippers'}},{homeAway:'home',team:{id:'espn-home',displayName:'Boston Celtics'}}]};
 const fixture={start:Date.parse(start),participants:event.competitors.map(x=>({side:x.homeAway,name:x.team.displayName}))};
 const row={id:123,datetime:start,status:'Final',visitor_team:{id:10,full_name:'Los Angeles Clippers'},home_team:{id:2,full_name:'Boston Celtics'},visitor_team_score:110,home_team_score:112};
 const data={data:[row]};
 assert.equal(M.bdlGameMatch(data,fixture),row);
 assert.equal(M.bdlGameMatch({data:[row,{...row,id:456}]},fixture),null);
 assert.equal(M.bdlGameMatch({data:[{...row,datetime:'2026-12-28T04:00:00Z'}]},fixture),null);
 assert.equal(M.bdlGameMatch({data:[{...row,home_team:row.visitor_team,visitor_team:row.home_team}]},fixture),null);
 assert.equal(M.bdlFinalCheck(data,event,'espn-away',{scoreFor:110,scoreAgainst:112}),'verified');
 assert.equal(M.bdlFinalCheck(data,event,'espn-home',{scoreFor:112,scoreAgainst:110}),'verified');
 assert.equal(M.bdlFinalCheck(data,event,'espn-home',{scoreFor:113,scoreAgainst:110}),'conflict');
 assert.equal(M.bdlFinalCheck({data:[{...row,status:'Halftime'}]},event,'espn-home',{scoreFor:112,scoreAgainst:110}),'unconfirmed');
 assert.equal(M.bdlFinalCheck(data,event,'other',{scoreFor:112,scoreAgainst:110}),'unconfirmed');
 const u=new URL(M.bdlSlateUrl(M.bdlDays(Date.parse(start))));assert.equal(u.hostname,'api.balldontlie.io');assert.equal(u.searchParams.getAll('dates[]').length,3);
});

test('shared request manager coalesces concurrent identical requests, preserves credentials and original observation time',async()=>{
 const calls=[];const manager=M.createRequestManager({clock:()=>now,fetcher:async(url,opts)=>{calls.push([url,opts.headers.authorization]);return new Response(JSON.stringify({data:[1]}),{headers:{'x-ratelimit-remaining':'5'}})}});
 const opts={headers:{Authorization:'test-only-key'}},url='https://example.test/games?dates[]=1&dates[]=2';
 const [a,b]=await Promise.all([manager.get(url,opts),manager.get(url,{headers:{authorization:'test-only-key'}})]);
 assert.equal(a,b);assert.equal(a.meta.observedAt,date);assert.equal(manager.metrics.network,1);assert.equal(manager.metrics.reused,1);
 await manager.get(url,{headers:{Authorization:'another-test-key'}});assert.equal(calls.length,2);assert.equal(manager.metrics.byHost['example.test'].quotaRemaining,5);
 assert.doesNotMatch(JSON.stringify(manager.metrics),/test-only-key|another-test-key|dates/);
});
test('rate limit suppresses more routes only in the same provider scope; a restricted entitlement does not poison other routes',async()=>{
 let time=now,called=0;const manager=M.createRequestManager({clock:()=>time,maxRequests:4,fetcher:async(url)=>{called++;return new Response('{}',{status:url.includes('/limited')?429:url.includes('/restricted')?403:200,headers:{'retry-after':'120'}})}});
 await manager.get('https://paid.test/limited');
 assert.equal((await manager.get('https://paid.test/other')).meta.requestSuppressed,true);
 assert.equal((await manager.get('https://free.test/restricted')).meta.state,'authorization-blocked');
 assert.equal((await manager.get('https://free.test/available')).meta.state,'reachable');
 time+=121000;assert.equal((await manager.get('https://paid.test/other')).meta.state,'reachable');
 assert.equal((await manager.get('https://paid.test/next')).meta.state,'request-budget-exhausted');assert.equal(called,4);assert.equal(manager.metrics.suppressed,2);
});
test('range scoreboard batches five dates; capped or invalid range falls back to individual dates',async()=>{
 const {upcomingBoards}=require('./precompute-matchup-history.cjs'),days=Array.from({length:15},(_,i)=>'202612'+String(i+1).padStart(2,'0')),urls=[];
 const rows=await upcomingBoards('https://example.test/',days,async u=>{urls.push(u);return {events:[{id:new URL(u).searchParams.get('dates')}]}});assert.equal(urls.length,3);assert.equal(rows.length,3);
 urls.length=0;const fallback=await upcomingBoards('https://example.test/',days.slice(0,5),async u=>{urls.push(u);return u.includes('limit=500')?{events:Array(500).fill({})}:{events:[{id:u}]}});assert.equal(urls.length,6);assert.equal(fallback.length,5);
});
test('existing collector health is reused without pretending schedules are forecast validation',()=>{
 const stamp=date,records={'tennis/live-tennis-health.json':{observedAt:stamp,authStatus:200,upcomingStatus:200,schemaValid:true,upcoming:75,matched:0,remainingDay:50},
 'boxing/latest.json':{observedAt:stamp,status:{primarySchedule:{status:200,valid:true,rows:36},rapidSchedule:{status:'permission-cooldown',lastHttpStatus:403}},fixtures:[]}};
 const r=M.collectorEvidence((k,d)=>records[k]||d,now);
 assert.equal(r['live-tennis'].state,'partial-payload');assert.equal(r['live-tennis'].matched,0);assert.equal(r.boxing.state,'partial-payload');assert.equal(r['boxing-rapidapi'].state,'authorization-blocked');assert.equal(r['boxing-rapidapi'].httpStatus,403);
 assert.equal(r.propline.state,'display-only');assert.equal(M.collectorEvidence((k,d)=>records[k]||d,now+3*86400000).boxing.state,'unverified-or-stale');
});

test('BALLDONTLIE final evidence reaches the production NBA history gate without duplicate records',()=>{
 const P=require('../ai-core/production-forecast.js'),kick=now-3600000,stamp=new Date(kick).toISOString(),observedAt=new Date(now-1000).toISOString();
 const fixture={eventId:'99',start:kick,completed:true,participants:[{side:'away',id:'1',name:'LA Clippers'},{side:'home',id:'2',name:'Boston Celtics'}]};
 const row={id:123,datetime:stamp,status:'Final',visitor_team:{id:10,full_name:'Los Angeles Clippers'},home_team:{id:2,full_name:'Boston Celtics'},visitor_team_score:110,home_team_score:112};
 const finalEvidence=M.bdlFinalEvidence({data:[row]},[fixture,fixture],observedAt);
 assert.equal(finalEvidence.length,1);
 const report={version:'provider-verification-v452',generatedAt:observedAt,providers:{balldontlie:{credentialResponseVerified:true,finalEvidence}}};
 const event={id:'99',date:stamp,competitions:[{competitors:[{homeAway:'away',team:{id:'1'},score:'110'},{homeAway:'home',team:{id:'2'},score:'112'}]}]};
 assert.equal(P.nbaHistoryCheck(report,event,now),'verified');
 const mismatch=structuredClone(report);mismatch.providers.balldontlie.finalEvidence[0].homeScore=113;
 assert.equal(P.nbaHistoryCheck(mismatch,event,now),'conflict');
 assert.equal(P.nbaHistoryCheck(report,{...event,id:'88'},now),'unknown');
 assert.equal(P.nbaHistoryCheck(report,event,now+7*3600000),'unknown');
 assert.equal(M.bdlFinalEvidence({data:[{...row,status:'In Progress'}]},[fixture],observedAt).length,0);
});

test('API-Sports soccer final checks use exact competition, participants and regulation status',()=>{
 const P=require('../ai-core/production-forecast.js'),kick=now-3600000,stamp=new Date(kick).toISOString(),observedAt=new Date(now-1000).toISOString();
 const f={sport:'soccer-england',eventId:'1234',start:kick,completed:true,participants:[{side:'away',id:'1',name:'Arsenal'},{side:'home',id:'2',name:'Chelsea'}]};
 const group=M.footballPlan([f],now)[0],row={league:{id:39},fixture:{id:100,date:stamp,status:{short:'FT'}},teams:{away:{id:20,name:'Arsenal'},home:{id:40,name:'Chelsea'}},goals:{away:1,home:1}};
 const finalEvidence=M.footballFinalEvidence([row],group,observedAt);assert.equal(finalEvidence.length,1);
 const report={version:'provider-verification-v452',generatedAt:observedAt,providers:{'api-football':{credentialResponseVerified:true,finalEvidence}}};
 const game={id:'1234',date:stamp,competitions:[{competitors:[{homeAway:'away',team:{id:'1'},score:'1'},{homeAway:'home',team:{id:'2'},score:'1'}]}]};
 assert.equal(P.independentHistoryCheck(report,game,'soccer:eng.1',now),'verified');
 assert.equal(P.independentHistoryCheck(report,game,'soccer:esp.1',now),'unknown');
 assert.equal(P.independentHistoryCheck(report,{...game,competitions:[{competitors:[game.competitions[0].competitors[0],{...game.competitions[0].competitors[1],score:'2'}]}]},'soccer:eng.1',now),'conflict');
 assert.equal(M.footballFinalEvidence([{...row,league:{id:140}}],group,observedAt).length,0);
 assert.equal(M.footballFinalEvidence([{...row,fixture:{...row.fixture,status:{short:'PEN'}}}],group,observedAt).length,0);
});

test('native NHL and MLB final sources use the same exact model-history boundary',()=>{
 const P=require('../ai-core/production-forecast.js'),kick=now-3600000,stamp=new Date(kick).toISOString(),observedAt=new Date(now-1000).toISOString();
 for(const sport of ['nhl','mlb']){
  const names=sport==='nhl'?['Boston Bruins','Toronto Maple Leafs']:['New York Yankees','Boston Red Sox'];
  const f={eventId:'1234',start:kick,completed:true,participants:[{side:'away',id:'1',name:names[0]},{side:'home',id:'2',name:names[1]}]};
  const data=sport==='nhl'?{games:[{id:100,gameState:'OFF',startTimeUTC:stamp,awayTeam:{id:20,placeName:{default:'Boston'},commonName:{default:'Bruins'},score:2},homeTeam:{id:40,placeName:{default:'Toronto'},commonName:{default:'Maple Leafs'},score:3}}]}:
  {dates:[{games:[{gamePk:100,gameDate:stamp,status:{abstractGameState:'Final',detailedState:'Final'},teams:{away:{team:{id:20,name:names[0]},score:2},home:{team:{id:40,name:names[1]},score:3}}}]}]};
  const finalEvidence=M.nativeFinalEvidence(data,[f],sport,observedAt);assert.equal(finalEvidence.length,1);
  const report={version:'provider-verification-v452',generatedAt:observedAt,providers:{[sport+'-native']:{credentialResponseVerified:true,finalEvidence}}};
  const game={id:'1234',date:stamp,competitions:[{competitors:[{homeAway:'away',team:{id:'1'},score:'2'},{homeAway:'home',team:{id:'2'},score:'3'}]}]};
  assert.equal(P.independentHistoryCheck(report,game,sport,now),'verified');
  assert.equal(P.independentHistoryCheck(report,{...game,competitions:[{competitors:[game.competitions[0].competitors[0],{...game.competitions[0].competitors[1],score:'4'}]}]},sport,now),'conflict');
  assert.equal(M.nativeFinalEvidence(data,[{...f,completed:false}],sport,observedAt).length,0);
 }
});

test('SportsGameOdds only uses finalized actual NBA scores with exact identity, never market values',async()=>{
 const P=require('../ai-core/production-forecast.js'),kick=now-3600000,stamp=new Date(kick).toISOString(),observedAt=new Date(now-1000).toISOString();
 const f={completed:true,eventId:'123',start:kick,participants:[{side:'away',id:'1',name:'Boston Celtics'},{side:'home',id:'2',name:'Toronto Raptors'}]};
 const row={id:'sgo123',league:'NBA',start:stamp,finalized:true,away:{id:'BOS',name:'Boston Celtics'},home:{id:'TOR',name:'Toronto Raptors'},awayScore:111,homeScore:105,odds:{arbitrary:999}};
 const get=async url=>({meta:{state:'reachable',httpStatus:200,observedAt},data:{ok:true,provider:new URL(url).pathname.split('/').at(-1),data:new URL(url).pathname.endsWith('sportsgameodds')?[row,{...row,id:'sgo124',finalized:false}]:[]}});
 const providers=await M.universalConnections(get,'test-only',[f]);assert.equal(providers.sportsgameodds.finalEvidence.length,1);
 assert.equal(Object.hasOwn(providers.sportsgameodds.finalEvidence[0],'odds'),false);
 const report={version:'provider-verification-v452',generatedAt:observedAt,providers};
 const event={id:'123',date:stamp,competitions:[{competitors:[{homeAway:'away',team:{id:'1'},score:111},{homeAway:'home',team:{id:'2'},score:105}]}]};
 assert.equal(P.nbaHistoryCheck(report,event,now),'verified');
 report.providers.balldontlie={credentialResponseVerified:true,finalEvidence:[{...providers.sportsgameodds.finalEvidence[0],homeScore:106}]};
 assert.equal(P.nbaHistoryCheck(report,event,now),'conflict');
});

test('Highlightly soccer regulation result is used only with exact competition and two verified teams',()=>{
 const P=require('../ai-core/production-forecast.js'),kick=now-3600000,stamp=new Date(kick).toISOString(),observedAt=new Date(now-1000).toISOString();
 const f={sport:'soccer-england',eventId:'765',start:kick,completed:true,participants:[{side:'away',id:'1',name:'Arsenal'},{side:'home',id:'2',name:'Chelsea'}]};
 const group=M.footballPlan([f],now)[0],r={id:10,country:{name:'England'},league:{id:99,name:'Premier League'},date:stamp,homeTeam:{id:20,name:'Chelsea'},awayTeam:{id:30,name:'Arsenal'},state:{description:'Finished',score:{current:'2 - 2'}}};
 const rows=M.highlightlyFinalEvidence({data:[r]},group,observedAt);assert.equal(rows.length,1);
 assert.equal(M.highlightlyFinalEvidence({data:[{...r,league:{id:99,name:'Championship'}}]},group,observedAt).length,0);
 assert.equal(M.highlightlyFinalEvidence({data:[{...r,state:{description:'Finished after penalties',score:{current:'2 - 2'}}}]},group,observedAt).length,0);
 const report={version:'provider-verification-v452',generatedAt:observedAt,providers:{highlightly:{credentialResponseVerified:true,finalEvidence:rows}}};
 const game={id:'765',date:stamp,competitions:[{competitors:[{homeAway:'away',team:{id:'1'},score:'2'},{homeAway:'home',team:{id:'2'},score:'2'}]}]};
 assert.equal(P.independentHistoryCheck(report,game,'soccer:eng.1',now),'verified');
 assert.equal(P.independentHistoryCheck(report,game,'soccer:esp.1',now),'unknown');
 game.competitions[0].competitors[1].score='3';
 assert.equal(P.independentHistoryCheck(report,game,'soccer:eng.1',now),'conflict');
});

test('SportStats and SportScore use validated actual scores and exact soccer scope in the same production gate',()=>{
 const P=require('../ai-core/production-forecast.js'),kick=now-3600000,stamp=new Date(kick).toISOString(),observedAt=new Date(now-1000).toISOString();
 const f={sport:'soccer-england',eventId:'765',start:kick,completed:true,participants:[{side:'away',id:'1',name:'Arsenal'},{side:'home',id:'2',name:'Chelsea'}]};
 const group=M.footballPlan([f],now)[0];
 const ss={code:'m9087',league_code:'l30',league_name:'England: Premier League',start_at:stamp,status:'FT',status_code:'final',home_team:{code:'t1',name:'Chelsea',score:1},away_team:{code:'t2',name:'Arsenal',score:2}};
 const sc={id:'real-event',competition:'English Premier League',status:'finished',time:stamp,home:'Chelsea',away:'Arsenal',home_id:'home-1',away_id:'away-2',home_score:'1',away_score:'2'};
 const x=M.sportStatsFinalEvidence([ss],group,observedAt),y=M.sportScoreFinalEvidence({matches:[sc]},group,observedAt);
 assert.equal(x.length,1);assert.equal(y.length,1);
 assert.equal(M.sportStatsFinalEvidence([{...ss,league_code:'l999'}],group,observedAt).length,0);
 assert.equal(M.sportScoreFinalEvidence({matches:[{...sc,away_id:null}]},group,observedAt).length,0);
 const report={version:'provider-verification-v452',generatedAt:observedAt,providers:{sportstats:{credentialResponseVerified:true,finalEvidence:x},sportscore:{credentialResponseVerified:true,finalEvidence:y}}};
 const game={id:'765',date:stamp,competitions:[{competitors:[{homeAway:'away',team:{id:'1'},score:'2'},{homeAway:'home',team:{id:'2'},score:'1'}]}]};
 assert.equal(P.independentHistoryCheck(report,game,'soccer:eng.1',now),'verified');
 // Each provider must independently reach the same production function; overlapping evidence cannot compensate for a broken route.
 for(const source of ['sportstats','sportscore']){
  const isolated={...report,providers:{[source]:report.providers[source]}};
  assert.equal(P.independentHistoryCheck(isolated,game,'soccer:eng.1',now),'verified');
  assert.equal(P.independentHistoryCheck(isolated,game,'soccer:esp.1',now),'unknown');
  assert.equal(P.independentHistoryCheck(isolated,game,'soccer:eng.1',now+7*3600000),'unknown');
  const rows=isolated.providers[source].finalEvidence;
  const duplicate={...isolated,providers:{[source]:{credentialResponseVerified:true,finalEvidence:[...rows,...rows]}}};
  assert.equal(P.independentHistoryCheck(duplicate,game,'soccer:eng.1',now),'unknown');
 }
 y[0].homeScore=3;assert.equal(P.independentHistoryCheck(report,game,'soccer:eng.1',now),'conflict');
});

test('API-Football quota and plan cooldowns survive verification runs without fabricating outcomes',async()=>{
 const stamp=new Date(now).toISOString(),f={sport:'soccer-england',eventId:'765',start:now-3600000,completed:true,participants:[]},other={...f,sport:'soccer-spain',eventId:'766'};
 let calls=0;const get=async()=>{calls++;return {meta:{state:'reachable',observedAt:stamp,httpStatus:200},data:{errors:{plan:'not included'},response:[]}}};
 const initial=await M.footballHistory([f,{...f,start:now-25*3600000,eventId:'767'},other],get,now,'fake',null);
 assert.equal(calls,2);assert.equal(initial.requests,2);assert.equal(initial.finalEvidence.length,0);assert.ok(initial.diagnostics.some(x=>x.dates?.length===2));
 const prev={version:M.VERSION,generatedAt:stamp,providers:{'api-football':{historyDiagnostics:initial.diagnostics}}};
 calls=0;const next=await M.footballHistory([f,other],get,now+60000,'fake',null,prev);
 assert.equal(calls,0);assert.equal(next.requests,0);assert.equal(next.credentialResponseVerified,false);assert.equal(next.finalEvidence.length,0);
 assert.equal(next.diagnostics[0].cooldownUntil,initial.diagnostics[0].cooldownUntil);
 const quota=await M.footballHistory([f,other],async()=>({meta:{state:'reachable',observedAt:stamp,httpStatus:200},data:{errors:{requests:'limit hit'},response:[]}}),now,'fake',null);
 assert.equal(quota.requests,1);assert.equal(quota.diagnostics[0].diagnostic.category,'quota');
 calls=0;await M.footballHistory([f,other],get,now+13*3600000,'fake',null,prev);assert.ok(calls>0);
});

test('historical diagnostic reuse retains exact immutable identity and original observation',()=>{
 const start=now-2*86400000,old={id:'nba:765',start,ids:['1','2']},stamp=new Date(now-3600000).toISOString();
 const history={state:'verified-payload',fixtureId:'765',fixtureStart:start,participantIds:['1','2'],observedAt:stamp,date:M.historicalDates(old)[0]};
 const detail={state:'verified-payload',fixtureId:'765',historical:true,observedAt:stamp};
 const p={version:M.VERSION,scopes:{nba:{history,detail}}};
 assert.deepEqual(M.reusableHistorical(p,'nba',old,now),{...history,reusedFromPriorReport:true});
 assert.deepEqual(M.reusableHistoricalDetail(p,'nba',old,now),{...detail,reusedFromPriorReport:true});
 assert.equal(M.reusableHistorical(p,'nba',{...old,ids:['1','3']},now),null);
 assert.equal(M.reusableHistorical(p,'nba',{...old,start:start+1000},now),null);
 assert.equal(M.reusableHistorical(p,'nba',old,now+86400000),null);
 assert.equal(M.reusableHistoricalDetail({...p,scopes:{nba:{history,detail:{...detail,historical:false}}}},'nba',old,now),null);
});

test('non-production candidate checks reuse only verified identical sources, not fresh data or forecast evidence',()=>{
 const spec={id:'catalog',url:'https://data.example/catalog'},row={state:'catalog-verified-key-required',observedAt:new Date(now-60000).toISOString(),source:spec.url,productionEligible:false};
 const p={version:M.VERSION,freeAlternatives:{catalog:row}};
 assert.deepEqual(M.reusableCandidate(p,spec,now),{...row,reusedFromPriorReport:true});
 assert.equal(M.reusableCandidate(p,{...spec,url:'https://data.example/new'},now),null);
 assert.equal(M.reusableCandidate(p,spec,now+86400000),null);
 assert.equal(M.reusableCandidate({...p,freeAlternatives:{catalog:{...row,state:'authorization-blocked'}}},spec,now),null);
});

test('BALLDONTLIE bounded player workload checks require the exact completed NBA fixture and both provider identities',async()=>{
 const kickoff='2026-12-05T18:00:00Z',at='2026-12-06T00:00:00Z',stamp=Date.parse(at),f={eventId:'g',gameId:'g',start:Date.parse(kickoff),completed:true,ids:['a','b'],participants:[{id:'a',side:'away',name:'Boston Celtics'},{id:'b',side:'home',name:'New York Knicks'}]},m={id:111,datetime:kickoff,status:'Final',visitor_team:{id:2,full_name:'Boston Celtics'},home_team:{id:20,full_name:'New York Knicks'},visitor_team_score:101,home_team_score:104};
 const names=['Test Player','Other Player'],officialIds=['100','200'],teamIds=['a','b'],providerIds=[12,13];
 const summary={header:{competitions:[{id:'g',date:kickoff,status:{type:{completed:true,state:'post'}},competitors:[{homeAway:'away',team:{id:'a'},score:'101'},{homeAway:'home',team:{id:'b'},score:'104'}]}]},boxscore:{players:teamIds.map((id,i)=>({team:{id},statistics:[{keys:['min','fg','ft'],athletes:[{athlete:{id:officialIds[i],displayName:names[i]},stats:['30','5-10','2-4']}]}]}))}};
 const data={data:providerIds.map((id,i)=>({game:{id:111},team:{id:i?20:2},player:{id,first_name:names[i].split(' ')[0],last_name:'Player'},min:'30',fga:i?12:10,fta:4})),meta:{per_page:100}};
 const rows=M.bdlWorkloadEvidence(data,f,m,summary,at);assert.equal(rows.length,6);assert.equal(rows.filter(x=>x.status==='verified').length,5);assert.equal(rows.find(x=>x.status==='conflict').playerId,'200');
 assert.equal(M.bdlWorkloadEvidence({...data,meta:{next_cursor:1}},f,m,summary,at).length,0);
 assert.equal(M.bdlWorkloadEvidence(data,{...f,gameId:'wrong'},m,summary,at).length,0);
 assert.equal(M.bdlWorkloadEvidence(data,f,{...m,visitor_team_score:102},summary,at).length,0);
 assert.equal(M.bdlWorkloadEvidence({...data,data:[...data.data,data.data[0]]},f,m,summary,at).filter(x=>x.playerId==='100').length,0);
 const slate={data:{data:[m]},meta:{state:'reachable',quota:{remaining:4}}};let calls=[];
 const get=async url=>{calls.push(url);return url.includes('balldontlie')?{data,meta:{state:'reachable',httpStatus:200,observedAt:at}}:{data:summary,meta:{state:'reachable',httpStatus:200,observedAt:at}}};
 const r=await M.bdlWorkloadProbe(slate,[f],get,stamp,'existing-test-key',null);assert.equal(r.state,'verified-paired-workload');assert.equal(r.verified,5);assert.equal(calls.length,2);assert.ok(calls[0].includes('game_ids%5B%5D=111'));assert.equal(r.evidence.length,6);
 calls=[];const prior={providers:{balldontlie:{workload:r}}};assert.equal((await M.bdlWorkloadProbe(slate,[f],get,stamp+1000,'key',prior)).requests,0);
 assert.equal((await M.bdlWorkloadProbe(slate,[f],get,stamp,'key',{providers:{balldontlie:{workload:{state:'authorization-blocked',observedAt:at}}}})).requests,0);
 assert.equal((await M.bdlWorkloadProbe({...slate,meta:{...slate.meta,quota:{remaining:1}}},[f],get,stamp,'key',null)).requests,0);assert.equal(calls.length,0);
});

test('official compact NHL score identity uses exact nickname and abbreviation, rejects contradictions',()=>{
 const kick=now-3600000,stamp=new Date(kick).toISOString(),observedAt=new Date(now-1000).toISOString();
 const f={eventId:'401893044',start:kick,completed:true,participants:[{side:'away',id:'11',name:'New Jersey Devils'},{side:'home',id:'25',name:'Anaheim Ducks'}]};
 const a={id:1,abbrev:'NJD',name:{default:'Devils'},score:1},h={id:24,abbrev:'ANA',name:{default:'Ducks'},score:3};
 const row={id:2026020652,gameState:'OFF',startTimeUTC:stamp,awayTeam:a,homeTeam:h};
 const read=(r=row,fixtures=[f])=>M.nativeFinalEvidence({games:[r]},fixtures,'nhl',observedAt);
 assert.equal(read().length,1);
 assert.equal(read()[0].awayId,'11');
 assert.equal(read()[0].homeScore,3);
 for(const awayTeam of [{...a,abbrev:'NYR'},{...a,name:{default:'Rangers'}},{...a,abbrev:undefined},{...a,name:undefined},{...a,id:24},{...a,placeName:{default:'New York'},commonName:{default:'Rangers'}}])assert.equal(read({...row,awayTeam}).length,0);
 assert.equal(read({...row,gameState:'LIVE'}).length,0);
 assert.equal(read({...row,startTimeUTC:new Date(kick+3600000).toISOString()}).length,0);
 assert.equal(read(row,[{...f,participants:f.participants.map(p=>({...p,side:p.side==='away'?'home':'away'}))}]).length,0);
 assert.equal(M.nativeFinalEvidence({games:[row,row]},[f],'nhl',observedAt).length,0);
});

test('CFBD live probe follows the football season across January and July, never verifies a wrong-season payload',()=>{
 const dates=[['2026-12-31T23:59:59Z',2026],['2027-01-01T00:00:00Z',2026],['2027-06-30T23:59:59Z',2026],['2027-07-01T00:00:00Z',2027],['2027-12-31T23:59:59Z',2027]];
 for(const [stamp,season] of dates){
  const p=M.cfbdProbeSpec(Date.parse(stamp)),u=new URL(p.url);
  assert.equal(p.season,season);assert.equal(u.searchParams.get('year'),String(season));
  assert.equal(u.searchParams.get('type'),'games');assert.equal(u.searchParams.get('team'),'Alabama');
  const j={ok:true,source:'CFBD',year:season,type:'games',items:[{id:123,homeTeam:'Alabama',awayTeam:'Georgia'}],verifiedAt:stamp};
  assert.equal(p.inspect(j).state,'verified-payload');assert.equal(p.inspect(j).season,season);
  assert.equal(p.inspect({...j,year:season+1}).state,'unverified-payload');
  assert.equal(p.inspect({...j,items:[]}).state,'empty-payload');
  assert.equal(p.inspect({...j,items:[{}]}).state,'unverified-payload');
 }
});

test('unchanged fully verified native final slate reuses original observations without requests; corrections or missing evidence force refresh',async()=>{
 for(const sport of ['nhl','mlb']){
  const kick=now-3600000,stamp=new Date(kick).toISOString(),observedAt=new Date(now-1000).toISOString();
  const names=sport==='nhl'?['Boston Bruins','Toronto Maple Leafs']:['New York Yankees','Boston Red Sox'];
  const f={eventId:'1234',start:kick,completed:true,nativeFinalScores:{away:2,home:3},participants:[{side:'away',id:'1',name:names[0]},{side:'home',id:'2',name:names[1]}]};
  const data=sport==='nhl'?{games:[{id:100,gameState:'OFF',startTimeUTC:stamp,awayTeam:{id:20,placeName:{default:'Boston'},commonName:{default:'Bruins'},score:2},homeTeam:{id:40,placeName:{default:'Toronto'},commonName:{default:'Maple Leafs'},score:3}}]}:
   {dates:[{games:[{gamePk:100,gameDate:stamp,status:{abstractGameState:'Final',detailedState:'Final'},teams:{away:{team:{id:20,name:names[0]},score:2},home:{team:{id:40,name:names[1]},score:3}}}]}]};
  let calls=0;const get=async()=>{calls++;return {meta:{state:'reachable',observedAt},data}};
  const first=await M.nativeHistory([f],sport,get,now);assert.equal(calls,1);assert.equal(first.finalEvidence.length,1);
  const report={version:'provider-verification-v452',providers:{[sport+'-native']:first}};
  calls=0;const again=await M.nativeHistory([f,f],sport,get,now+60000,report);assert.equal(calls,0);assert.equal(again.requests,0);assert.equal(again.reusedFromPriorReport,true);assert.deepEqual(again.finalEvidence,first.finalEvidence);
  for(const [fixtures,at,previous] of [
   [[{...f,nativeFinalScores:{away:2,home:4}}],now+60000,report],
   [[{...f,nativeFinalScores:undefined}],now+60000,report],
   [[{...f,start:kick+1000}],now+60000,report],
   [[{...f,participants:f.participants.map(p=>({...p,side:p.side==='away'?'home':'away'}))}],now+60000,report],
   [[f,{...f,eventId:'2222'}],now+60000,report],
   [[f],now+3*3600000,report],
   [[f],now+60000,{...report,providers:{[sport+'-native']:{...first,finalEvidence:[]}}}],
   [[f],now+60000,{...report,providers:{[sport+'-native']:{...first,states:['received','upstream-unavailable']}}}],
  ]){calls=0;const result=await M.nativeHistory(fixtures,sport,get,at,previous);assert.ok(calls>0);assert.notEqual(result.reusedFromPriorReport,true);}
 }
});

test('native scoreboard exposes numeric final scores only for completed native fixtures',()=>{
 const teams=[{homeAway:'away',team:{id:'1',displayName:'Boston Bruins'},score:'2'},{homeAway:'home',team:{id:'2',displayName:'Toronto Maple Leafs'},score:'3'}];
 const final={...c,competitors:teams,status:{type:{completed:true,state:'post'}}};
 assert.deepEqual(M.fixture(final,e,'nhl').nativeFinalScores,{away:2,home:3});
 assert.equal(M.fixture({...final,status:{type:{completed:false,state:'in'}}},e,'nhl').nativeFinalScores,undefined);
 assert.equal(M.fixture(final,e,'nba').nativeFinalScores,undefined);
 assert.equal(M.fixture({...final,competitors:[{...teams[0],score:''},teams[1]]},e,'nhl').nativeFinalScores.away,null);
});

test('offseason MLB uses one exact archived final and preserves original observations without repeated calls',async()=>{
 const kick=now-50*86400000,stamp=new Date(kick).toISOString(),checked=new Date(now-1000).toISOString(),day=M.day(kick);
 const old={id:'mlb:123',sport:'mlb',start:kick,ids:['1','2'],outcome:'0',source:'https://site.api.espn.com/apis/site/v2/sports/baseball/mlb/scoreboard?dates='+day};
 const history={state:'verified-payload',observedAt:checked,fixtureId:'123',fixtureStart:kick,participantIds:['1','2'],date:day};
 const teams=[{homeAway:'away',team:{id:'1',displayName:'Tampa Bay Rays'},score:'3'},{homeAway:'home',team:{id:'2',displayName:'Cleveland Guardians'},score:'1'}];
 const board={events:[{id:'123',date:stamp,competitions:[{date:stamp,competitors:teams,status:{type:{completed:true,state:'post'}}}]}]};
 const game={gamePk:849817,gameDate:stamp,status:{abstractGameState:'Final',detailedState:'Final'},teams:{away:{team:{id:139,name:'Tampa Bay Rays'},score:3},home:{team:{id:114,name:'Cleveland Guardians'},score:1}}};
 let calls=0;const get=async u=>{calls++;return {meta:{state:'reachable',observedAt:checked},data:u.includes('statsapi.mlb.com')?{dates:[{games:[game]}]}:board}};
 const first=await M.mlbHistoricalSample(old,history,get,now);assert.equal(calls,2);assert.equal(first.state,'verified-payload');assert.equal(first.finalEvidence.length,1);assert.equal(first.historicalSample,true);assert.equal(first.requests,1);
 const report={version:'provider-verification-v452',generatedAt:checked,providers:{'mlb-native':first}};
 const P=require('../ai-core/production-forecast.js');assert.equal(P.independentHistoryCheck(report,board.events[0],'mlb',now),'verified');
 calls=0;const again=await M.mlbHistoricalSample(old,history,get,now+60000,report);assert.equal(calls,0);assert.equal(again.requests,0);assert.equal(again.reusedFromPriorReport,true);assert.deepEqual(again.finalEvidence,first.finalEvidence);
 calls=0;assert.equal((await M.mlbHistoricalSample({...old,outcome:'1'},history,get,now,report)).state,'historical-scoreboard-unconfirmed');assert.equal(calls,1);
 calls=0;assert.equal((await M.mlbHistoricalSample(old,{...history,fixtureId:'999'},get,now,report)).state,'historical-fixture-unconfirmed');assert.equal(calls,0);
 const changed=await M.mlbHistoricalSample(old,history,async u=>({meta:{state:'reachable',observedAt:checked},data:u.includes('statsapi.mlb.com')?{dates:[{games:[{...game,teams:{...game.teams,home:{...game.teams.home,score:2}}}]}]}:board}),now);
 assert.equal(changed.state,'score-conflict');assert.equal(P.independentHistoryCheck({...report,providers:{'mlb-native':changed}},board.events[0],'mlb',now),'conflict');
 calls=0;const future=await M.mlbHistoricalSample(old,{...history,observedAt:new Date(now+86400001).toISOString()},get,now+86400001,report);assert.equal(calls,2);assert.equal(future.reusedFromPriorReport,undefined);
});

test('source final is never credited to two canonical games, even across observations',()=>{
 const kick=now-3600000,stamp=new Date(kick).toISOString(),at=new Date(now-1000).toISOString(),later=new Date(now).toISOString();
 const f={eventId:'g1',completed:true,start:kick,participants:[{side:'away',id:'1',name:'Boston Celtics'},{side:'home',id:'2',name:'Toronto Raptors'}]};
 const raw={id:'source-1',start:stamp,away:{id:'BOS',name:'Boston Celtics',score:111},home:{id:'TOR',name:'Toronto Raptors',score:105}};
 const good=M.matchFinalRows([raw],[f],'nba',at),other={...f,eventId:'g2'};
 assert.equal(good.length,1);
 assert.equal(M.matchFinalRows([raw],[f,f],'nba',at).length,1);
 assert.deepEqual(M.matchFinalRows([raw],[f,other],'nba',at),[]);
 const bdl={id:123,datetime:stamp,status:'Final',visitor_team:{id:10,full_name:'Boston Celtics'},home_team:{id:20,full_name:'Toronto Raptors'},visitor_team_score:111,home_team_score:105};
 assert.equal(M.bdlFinalEvidence({data:[bdl]},[f,other],at).length,0);
 const a=good[0],duplicate={...a,observedAt:later};
 assert.deepEqual(M.uniquelyMappedFinals([a,duplicate]),[duplicate]);
 assert.deepEqual(M.uniquelyMappedFinals([a,{...a,eventId:'g2',observedAt:later}]),[]);
 assert.deepEqual(M.uniquelyMappedFinals([a,{...duplicate,homeScore:106},{...a,eventId:'g2'}]),[]);
 assert.deepEqual(M.uniquelyMappedFinals([a,{...duplicate,awayId:'3'}]),[]);
 const P=require('../ai-core/production-forecast.js'),game={id:'g1',date:stamp,competitions:[{competitors:[{homeAway:'away',team:{id:'1'},score:'111'},{homeAway:'home',team:{id:'2'},score:'105'}]}]};
 const report=rows=>({version:M.VERSION,generatedAt:later,providers:{sportsgameodds:{credentialResponseVerified:true,finalEvidence:rows}}});
 assert.equal(P.independentHistoryCheck(report([a]),game,'nba',now),'verified');
 assert.equal(P.independentHistoryCheck(report([a,{...a,eventId:'g2'}]),game,'nba',now),'unknown');
 assert.equal(P.independentHistoryCheck(report([a,{...a,awayId:'3'}]),game,'nba',now),'unknown');
 const missing=structuredClone(game);missing.competitions[0].competitors[0].score=null;
 assert.equal(P.independentHistoryCheck(report([a]),missing,'nba',now),'unknown');
});

test('provider UI identifies current and archived exact finals and original observations without overstating coverage',()=>{
 const U=require('../dashboard/provider-verification-ui.js'),stamp=new Date(now-3600000).toISOString();
 const r={version:M.VERSION,generatedAt:new Date(now).toISOString(),summary:{competitionFeeds:18},requestEfficiency:{network:81,reused:0,suppressed:0,historicalDiagnosticsReused:24,nativeFinalDiagnosticsReused:0,nativeHistoricalSampleReused:1,candidateDiagnosticsReused:8,providerCooldownSuppressed:1},providers:{
  'nhl-native':{state:'verified-payload',coverage:'Official league final results only',requests:1,finalEvidence:[{observedAt:stamp}]},
  'mlb-native':{state:'verified-payload',coverage:'One archived MLB final; no recent fixture coverage',historicalSample:true,requests:0,reusedFromPriorReport:true,checkedAt:stamp,finalEvidence:[{observedAt:stamp}]},
  'balldontlie':{state:'verified-payload',coverage:'NBA game identity, schedule and final scores; not player-stat entitlement',quota:{remaining:4},finalEvidence:[]},
  'sportsgameodds':{state:'authenticated-payload',finalEvidence:[{observedAt:stamp}]},
  'highlightly':{state:'verified-payload',scope:'soccer-italy',records:5,finalEvidence:[{observedAt:stamp}]},
  'sportstats':{state:'verified-payload',scope:'soccer-italy',finalEvidence:[]},
  'sportscore':{state:'verified-payload',scope:'<script>',finalEvidence:[]},
  'kalshi-direct':{state:'disabled'},'nfl-player-markets':{state:'disabled'},'basketball-markets':{state:'disabled'}
 }};
 const mlb=U.render(r,'mlb',false,null,now);
 for(const x of ['Official MLB','1 exact matched finals','Archived sample (not current fixtures)','Reused prior observation','0 source requests',stamp,'Archived native samples: 1','Kalshi feeds disabled','Historical checks: 24'])assert.ok(mlb.includes(x),x);
 assert.ok(!mlb.includes('Official NHL'));assert.ok(!mlb.includes('Verified provider data timestamp:'));
 const nhl=U.render(r,'nhl',false,null,now);assert.match(nhl,/Official NHL/);assert.match(nhl,/Official league final results only/);assert.doesNotMatch(nhl,/Archived sample \(not current fixtures\)/);
 const nba=U.render(r,'nba',false,null,now);assert.match(nba,/not player-stat entitlement/);assert.match(nba,/0 exact matched finals/);assert.match(nba,/4 quota remaining/);assert.match(nba,/SportsGameOdds · NBA final scores only/);
 const soccer=U.render(r,'soccer',true,null,now);for(const x of ['Highlightly','SportStatsAPI','SportScore','Sample scope: Italy','&lt;script&gt;','0 exact matched finals'])assert.ok(soccer.includes(x),x);
 assert.ok(!soccer.includes('<script>'));
});

test('limited provider slates reuse only complete identical score and identity evidence; no new quota or timestamp',()=>{
 const kick=now-3600000,f={eventId:'g1',start:kick,completed:true,participants:[{id:'a',side:'away',name:'A'},{id:'b',side:'home',name:'B'}],settlementScores:{away:110,home:101}};
 const observedAt=new Date(now-60000).toISOString(),row={scope:'nba',eventId:'g1',kickoff:new Date(kick).toISOString(),awayId:'a',homeId:'b',awayScore:110,homeScore:101,providerGameId:'p1',observedAt};
 const old={state:'authenticated-payload',credentialResponseVerified:true,observedAt,quota:{remaining:2},finalEvidence:[row],requests:1};
 const report={version:M.VERSION,providers:{sportsgameodds:old}};
 const reused=M.reusableFinalSlate(report,'sportsgameodds',[f,f],'nba',now);
 assert.equal(reused.requests,0);assert.equal(reused.reusedFromPriorReport,true);assert.equal(reused.independentLiveProbe,false);assert.equal(reused.quota,undefined);assert.equal(reused.observedAt,observedAt);assert.deepEqual(reused.finalEvidence,[row]);
 for(const fs of [[{...f,settlementScores:{away:110,home:102}}],[{...f,settlementScores:undefined}],[{...f,participants:[{id:'c',side:'away'},{id:'b',side:'home'}]}],[f,{...f,eventId:'g2'}],[]])assert.equal(M.reusableFinalSlate(report,'sportsgameodds',fs,'nba',now),null);
 assert.equal(M.reusableFinalSlate(report,'sportsgameodds',[f],'nba',now+5*3600000),null);
 assert.equal(M.reusableFinalSlate({...report,version:'old'},'sportsgameodds',[f],'nba',now),null);
 const bdl={...old,state:'verified-payload',fixtureIdentityVerified:true,fixtureIdentity:M.fixtureIdentity(f),workload:{state:'authorization-blocked',requests:1},finalEvidence:[Object.fromEntries(Object.entries(row).filter(([k])=>k!=='scope'))]};
 const bdlReport={version:M.VERSION,providers:{balldontlie:bdl}};
 assert.equal(M.reusableBDL(bdlReport,[f],f,now).workload.requests,0);
 assert.equal(M.reusableBDL(bdlReport,[f],{...f,eventId:'g2'},now),null);
 assert.equal(M.reusableBDL({...bdlReport,providers:{balldontlie:{...bdl,workload:{state:'unknown'}}}},[f],f,now),null);
});
test('three soccer sources reuse exact verified finals instead of requesting the same slate again',async()=>{
 const f={sport:'soccer-italy',eventId:'1',start:now-2*3600000,completed:true,participants:[{id:'a',name:'A',side:'away'},{id:'b',name:'B',side:'home'}],settlementScores:{away:1,home:1}};
 const observedAt=new Date(now-60000).toISOString(),row={scope:'soccer:ita.1',eventId:'1',kickoff:new Date(f.start).toISOString(),awayId:'a',homeId:'b',awayScore:1,homeScore:1,providerGameId:'p1',observedAt};
 const old={state:'verified-payload',credentialResponseVerified:true,scope:'soccer-italy',observedAt,finalEvidence:[row],requests:1};
 const report={version:M.VERSION,providers:Object.fromEntries(['highlightly','sportstats','sportscore'].map(k=>[k,old]))};
 let calls=[];const get=async(url)=>{calls.push(String(url));return {meta:{state:'reachable',httpStatus:200,observedAt},data:{ok:true,provider:'sportsgameodds',data:[]}}};
 const output=await M.universalConnections(get,'token',[],[f],now,report);
 assert.equal(calls.length,1);assert.match(calls[0],/sportsgameodds/);
 for(const k of ['highlightly','sportstats','sportscore']){assert.equal(output[k].requests,0);assert.deepEqual(output[k].finalEvidence,[row]);}
 calls=[];await M.universalConnections(get,'token',[],[{...f,settlementScores:{away:2,home:1}}],now,report);assert.equal(calls.length,4);
});

test('API-Football reuses settled league/date evidence only on a scheduled check and respects scope and corrections',async()=>{
 const f={sport:'soccer-italy',eventId:'g1',start:now-2*3600000,completed:true,participants:[{id:'a',name:'A',side:'away'},{id:'b',name:'B',side:'home'}],settlementScores:{away:1,home:1}};
 const stamp=new Date(now-60000).toISOString(),kickoff=new Date(f.start).toISOString(),row={scope:'soccer:ita.1',eventId:'g1',kickoff,awayId:'a',homeId:'b',awayScore:1,homeScore:1,providerGameId:'p1',observedAt:stamp};
 const prior={version:M.VERSION,providers:{'api-football':{historyVerification:'verified-payload',credentialResponseVerified:true,finalEvidence:[row],historyDiagnostics:[{scope:'soccer-italy',date:kickoff.slice(0,10),season:2026,route:'direct',state:'reachable',httpStatus:200}]}}};
 let calls=0;const get=async()=>{calls++;return {meta:{state:'reachable',httpStatus:200,observedAt:stamp},data:{response:[]}}};
 const result=await M.footballHistory([f],get,now,'key',null,prior,true);assert.equal(calls,0);assert.equal(result.requests,0);assert.deepEqual(result.finalEvidence,[row]);assert.equal(result.diagnostics[0].reusedFromPriorReport,true);
 await M.footballHistory([f],get,now,'key',null,prior,false);assert.equal(calls,1);
 calls=0;await M.footballHistory([{...f,settlementScores:{away:2,home:1}}],get,now,'key',null,prior,true);assert.equal(calls,1);
});

test('source push verification tests locally without consuming external sports or AI quota',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const workflow=fs.readFileSync(path.join(__dirname,'../.github/workflows/provider-verification.yml'),'utf8');
 assert.match(workflow,/Test existing AI credentials directly[^\n]*\n\s+if: github.event_name == 'workflow_dispatch'/);
 assert.match(workflow,/if: github.event_name != 'push'\n\s+run: node scripts\/provider-verification.cjs/);
 const U=require('../dashboard/provider-verification-ui.js');
 assert.match(U.render({version:M.VERSION,generatedAt:new Date(now).toISOString(),providers:{},scopes:{},requestEfficiency:{network:70,reused:0,suppressed:0,finalProviderSlatesReused:6}},'nba',false,null,now),/Limited-provider final slates: 6/);
});

test('API-Football batches selected dates by league and season without losing matched finals',async()=>{
 const stamp=new Date(now).toISOString();
 const f={sport:'soccer-england',eventId:'g1',start:now-3600000,completed:true,participants:[{id:'a',name:'Arsenal',side:'away'},{id:'b',name:'Chelsea',side:'home'}],settlementScores:{away:1,home:1}};
 const g={...f,eventId:'g2',start:now-25*3600000};
 const other={...f,sport:'soccer-spain',eventId:'g3'};
 const row=(x,league,id)=>({league:{id:league},fixture:{id,date:new Date(x.start).toISOString(),status:{short:'FT'}},teams:{away:{id:20,name:'Arsenal'},home:{id:40,name:'Chelsea'}},goals:{away:1,home:1}});
 const calls=[];
 const get=async u=>{calls.push(new URL(u));return {meta:{state:'reachable',httpStatus:200,observedAt:stamp},data:{response:u.searchParams.get('league')==='39'?[row(f,39,100),row(g,39,101)]:[row(other,140,102)]}}};
 const result=await M.footballHistory([f,g,other],get,now,'key',null);
 assert.equal(result.requests,2);assert.deepEqual(result.finalEvidence.map(x=>x.eventId).sort(),['g1','g2','g3']);
 const batch=calls.find(u=>u.searchParams.get('league')==='39');
 assert.equal(batch.searchParams.get('date'),null);assert.equal(batch.searchParams.get('from'),new Date(g.start).toISOString().slice(0,10));assert.equal(batch.searchParams.get('to'),new Date(f.start).toISOString().slice(0,10));assert.equal(batch.searchParams.get('season'),'2026');
 const prior={version:M.VERSION,providers:{'api-football':{historyVerification:result.state,credentialResponseVerified:true,finalEvidence:result.finalEvidence,historyDiagnostics:result.diagnostics}}};
 calls.length=0;const reused=await M.footballHistory([f,g,other],get,now,'key',null,prior,true);
 assert.equal(calls.length,0);assert.equal(reused.finalEvidence.length,3);
 const boundary=Date.parse('2027-07-02T12:00Z');
 const split=M.footballBatchPlan([{...f,start:boundary-12*3600000},{...g,start:boundary-48*3600000}],boundary);
 assert.deepEqual(split.map(x=>x.season).sort(),[2026,2027]);
});
