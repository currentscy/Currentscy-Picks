const test=require('node:test'),assert=require('node:assert/strict'),M=require('./provider-verification.cjs');
const now=Date.parse('2026-12-06T20:00Z'),date=new Date(now).toISOString(),team=(id,homeAway)=>({team:{id},homeAway}),c={id:'g',date,status:{type:{completed:false,state:'pre'}},competitors:[team('a','away'),team('b','home')]},e={id:'g',date,competitions:[c]};
test('HTTP 200 is not sufficient; fixture payload and source identity are required',()=>{assert.equal(M.schedule({events:[]},'nfl',now-1,now+1).state,'empty-schedule');assert.equal(M.schedule({},'nfl',now-1,now+1).state,'invalid-schema');assert.equal(M.schedule({events:[{...e,competitions:[]}]},'nfl',now-1,now+1).state,'unverified-payload');const s=M.schedule({events:[e]},'nfl',now-1,now+1);assert.equal(s.state,'verified-payload');assert.ok(M.sameFixture(s.fixtures[0],{header:{competitions:[c]}},'nfl'));assert.equal(M.sameFixture(s.fixtures[0],{header:{competitions:[{...c,competitors:[team('x','away'),team('b','home')]}]}},'nfl'),false)});
test('duplicates and wrong tour cannot create verified coverage',()=>{assert.equal(M.schedule({events:[e,e]},'nfl',now-1,now+1).count,1);assert.equal(M.schedule({events:[e,{...e,competitions:[{...c,competitors:[team('x','away'),team('b','home')]}]}]},'nfl',now-1,now+1).state,'conflict');assert.equal(M.schedule({events:[e]},'tennis-atp',now-1,now+1).count,0)});
test('observation freshness is not provider freshness, old cache and future timestamps rejected',()=>{const r={meta:{state:'reachable',httpStatus:200,observedAt:date,responseAgeSeconds:0,cors:'*'}};assert.equal(M.probeResult(r,{state:'verified-payload'},now).providerDataTimestampVerified,false);assert.equal(M.probeResult(r,{state:'verified-payload',sourceTimestamp:new Date(now-3600000).toISOString()},now).state,'stale-payload');assert.equal(M.probeResult(r,{state:'verified-payload',sourceTimestamp:new Date(now+3600000).toISOString()},now).state,'stale-payload');assert.equal(M.probeResult({meta:{...r.meta,responseAgeSeconds:10000}},{state:'verified-payload'},now).state,'stale-payload')});
test('configuration and independent verification remain distinct',()=>{assert.equal(M.inspectHealth({ok:true,configured:false},'ai').state,'not-configured');assert.equal(M.inspectHealth({ok:true,configured:true,providers:{groq:true}},'ai').inferenceVerified,false);assert.equal(M.inspectHealth({ok:true,verified:false},'ufc').state,'partial-payload');assert.equal(M.scopeState([{state:'empty-schedule'}],{state:'verified-payload'},null),'historical-route-verified-current-unconfirmed');assert.equal(M.day(Date.parse('2026-12-07T02:00Z')),'20261206')});
test('transport errors and invalid JSON are explicit',async()=>{const mock=(status,data)=>async()=>({status,ok:status===200,headers:{get:()=>null},json:async()=>data});assert.equal((await M.request('https://example.test',mock(429,{}))).meta.state,'rate-limited');assert.equal((await M.request('https://example.test',async()=>({status:200,ok:true,headers:{get:()=>null},json:async()=>{throw Error('bad')}}))).meta.state,'invalid-json')});

test('gateway retrieval freshness cannot prove upstream data time',()=>{const r={meta:{state:'reachable',responseAgeSeconds:0}};assert.equal(M.probeResult(r,{state:'verified-payload',sourceTimestamp:date,timestampKind:'gateway-retrieval'},now).providerDataTimestampVerified,false);assert.equal(M.probeResult(r,{state:'verified-payload',sourceTimestamp:date,timestampKind:'provider-data'},now).providerDataTimestampVerified,true)});

test('connection UI shows stale and missing information without fabricating verification',()=>{const U=require('../provider-verification-ui.js');assert.match(U.render(null,'nfl',false,null,now),/unavailable/);const r={version:M.VERSION,generatedAt:new Date(now-7*3600000).toISOString(),scopes:{nfl:{state:'unverified',currentFixtures:0}},providers:{'direct-groq':{state:'rate-limited'}},summary:{competitionFeeds:18}};const h=U.render(r,'nfl',false,null,now);assert.match(h,/Audit stale/);assert.match(h,/rate limited/);assert.match(h,/No model weights changed/)});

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
