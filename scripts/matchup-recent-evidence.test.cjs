const test=require('node:test'),assert=require('node:assert/strict'),M=require('../dashboard/matchup-recent-evidence.js'),fs=require('node:fs');
const now=Date.parse('2026-12-06T06:00Z'),g={id:'upcoming',date:'2026-12-06T18:00Z',competitors:[{homeAway:'away',team:{id:'8'}},{homeAway:'home',team:{id:'1'}}]};
const event=(id,days,a,b,finished=true)=>({id,date:new Date(now-days*86400000).toISOString(),competitions:[{status:{type:{completed:finished}},competitors:[{homeAway:'away',team:{id:'8'},score:a},{homeAway:'home',team:{id:'1'},score:b}]}]});
test('object scores, true zero, no null or future games',()=>{const rows=M.normalize({events:[event('1',2,{value:24},{displayValue:'17'}),event('2',3,0,10),event('3',1,null,3),event('4',-1,10,20),event('5',1,4,6,false)]},'8',g,now);assert.equal(rows.length,2);const c=M.comparison('nfl',g,new Map([['8',rows]]),now);assert.equal(c.awayScored,12);assert.equal(c.awayAllowed,13.5);assert.equal(c.awaySample,2);assert.equal(c.awayVenueGames,2);assert.equal(c.awayRest,2);assert.equal(c.homeScored,undefined)});
test('duplicates do not inflate samples and contradictions are excluded',()=>{const a=M.normalize({events:[event('1',2,10,20),event('2',3,15,12)]},'8',g,now);assert.equal(M.clean([...a,a[0]],g,now).length,2);assert.equal(M.clean([...a,{...a[0],scored:30}],g,now).length,1)});
test('seven team sport routes; actual soccer fixture league',()=>{for(const sp of ['nfl','nba','ncaa','ncaab','nhl','mlb'])assert.ok(M.route(sp,g));assert.equal(M.route('soccer',{...g,sourcePath:'soccer/eng.1'},'esp.1'),'soccer/eng.1');assert.equal(M.route('tennis',g),null)});
test('schedule fetch independent of prediction',async()=>{const calls=[],r=await M.load('nfl',g,null,now,async url=>{calls.push(url);return {ok:true,json:async()=>({events:[event('1',2,24,17)]})}});assert.equal(calls.length,2);assert.equal(M.comparison('nfl',g,r,now).homeScored,17)});
test('website wires matchup independently',()=>{const s=fs.readFileSync('index.html','utf8');assert.match(s,/BUILD (?:[Vv][56]\.\d+|V4\.(?:[4-9]|[1-9]\d+))(?:\.\d+)*\b/);assert.match(s,/function matchupCompact[\s\S]*?queueMicrotask\(\(\)=>loadRecentMatchup/);assert.match(s,/Recent completed games:/)});

test('cup routes and same-competition history recovery reject unverified and non-regulation results',async()=>{
 const league='eng.league_cup',path='soccer/'+league,fixture={...g,sourcePath:path};
 assert.equal(M.route('soccer',fixture,'eng.1'),path);
 const final=(id,patch={})=>({...event(id,2,{value:2},{displayValue:'1'}),league:{slug:league},...patch});
 const good=final('good'),bad=final('wrong',{league:{slug:'eng.1'}}),unknown=final('unknown',{league:null}),et=final('extra');
 et.competitions[0].status.type.description='Final after extra time';
 assert.equal(M.regulationEvent(et,now),null);
 assert.equal(M.regulationEvent(final('future',{date:g.date}),now),null);
 const calls=[],res=await M.recoverSoccerHistory(league,[fixture],new Map(),now,async url=>{calls.push(url);return {ok:true,json:async()=>({events:[good,good,bad,unknown,et]})}});
 assert.equal(res.requested,2);assert.equal(res.successful,2);assert.equal(calls.length,2);
 assert.deepEqual(res.events.map(x=>x.id),['good']);
 assert.equal(res.events[0].competitions[0].competitors[0].score,2);
 const enough=new Map(fixture.competitors.map(c=>[c.team.id,Array.from({length:5},(_,i)=>({date:new Date(now-(i+1)*86400000).toISOString()}))]));
 assert.equal((await M.recoverSoccerHistory(league,[fixture],enough,now,async()=>{throw Error('No request expected')})).requested,0);
});

test('rest counts club friendlies, cups and extra time without requiring five games',()=>{
 const match=(id,h,workloadPath,extraTime=false)=>({gameId:id,date:new Date(now-h*3600000).toISOString(),scored:1,allowed:1,workloadPath,extraTime});
 const friendly=match('friendly',24,'soccer/club.friendly'),cup=match('cup',72,'soccer/eng.league_cup',true),international=match('country',12,'soccer/fifa.friendly'),home=match('home',48,'soccer/uefa.champions',true);
 const records=new Map([['8',[friendly,friendly,cup,international]],['1',[home]]]),q=M.workload(g,records,now,'eng.1');
 assert.equal(q.awayRestHours,34);assert.equal(q.homeRestHours,57.5);assert.equal(q.awayMatches8d,2);assert.equal(q.awayExtraTime8d,1);assert.equal(q.awayCompetition,'soccer/club.friendly');
 assert.equal(M.workload(g,new Map([['8',[international]],['1',[home]]]),now,'eng.1'),null);
 assert.ok(M.workloadRoutes('eng.1').includes('soccer/club.friendly'));
 assert.ok(M.workloadRoutes('eng.1').includes('soccer/eng.league_cup'));
 assert.ok(M.workloadRoutes('fifa.world').includes('soccer/fifa.friendly'));
});
test('international workload uses actual minutes from confirmed club starters, no double counting',()=>{
 const xi=Array.from({length:11},(_,i)=>({id:String(i+100)})),rest={awayRestHours:70,awayRest:70/24,homeRestHours:70,homeRest:70/24,awayLatest:new Date(now-60*3600000).toISOString(),homeLatest:new Date(now-60*3600000).toISOString()};
 const ev={gameId:g.id,kickoff:g.date,observedAt:new Date(now).toISOString(),awayId:'8',homeId:'1',lineups:{away:{players:xi},home:{players:xi.map(x=>({id:'h'+x.id}))}}};
 const e={id:'national',league:'fifa.friendly',date:new Date(now-12*3600000).toISOString(),players:[['100',90],['101',45],['999',90]]};
 const snapshot={schemaVersion:1,observedAt:new Date(now).toISOString(),partial:true,events:[e,e]},q=M.playerDuty(g,'eng.1',rest,ev,snapshot,now);
 assert.equal(q.internationalDuty.away.matchedPlayers,2);assert.equal(q.internationalDuty.away.minutes,135);
 assert.ok(Math.abs(q.awayRestHours-(70-48*1.5/11))<1e-10);assert.equal(q.homeRestHours,70);
 assert.equal(M.playerDuty(g,'fifa.world',rest,ev,snapshot,now),rest);
 assert.equal(M.playerDuty(g,'eng.1',rest,ev,{...snapshot,observedAt:new Date(now-25*3600000).toISOString()},now),rest);
 const conflicting={...e,players:[['100',60]]};const b=M.playerDuty(g,'eng.1',rest,ev,{...snapshot,events:[e,conflicting]},now);
 assert.equal(b.internationalDuty.away.matchedPlayers,1);
});
