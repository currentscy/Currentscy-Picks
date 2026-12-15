const test=require('node:test'),assert=require('node:assert/strict'),M=require('../matchup-recent-evidence.js'),fs=require('node:fs');
const now=Date.parse('2026-12-06T06:00Z'),g={id:'upcoming',date:'2026-12-06T18:00Z',competitors:[{homeAway:'away',team:{id:'8'}},{homeAway:'home',team:{id:'1'}}]};
const event=(id,days,a,b,finished=true)=>({id,date:new Date(now-days*86400000).toISOString(),competitions:[{status:{type:{completed:finished}},competitors:[{homeAway:'away',team:{id:'8'},score:a},{homeAway:'home',team:{id:'1'},score:b}]}]});
test('object scores, true zero, no null or future games',()=>{const rows=M.normalize({events:[event('1',2,{value:24},{displayValue:'17'}),event('2',3,0,10),event('3',1,null,3),event('4',-1,10,20),event('5',1,4,6,false)]},'8',g,now);assert.equal(rows.length,2);const c=M.comparison('nfl',g,new Map([['8',rows]]),now);assert.equal(c.awayScored,12);assert.equal(c.awayAllowed,13.5);assert.equal(c.awaySample,2);assert.equal(c.awayVenueGames,2);assert.equal(c.awayRest,2);assert.equal(c.homeScored,undefined)});
test('duplicates do not inflate samples and contradictions are excluded',()=>{const a=M.normalize({events:[event('1',2,10,20),event('2',3,15,12)]},'8',g,now);assert.equal(M.clean([...a,a[0]],g,now).length,2);assert.equal(M.clean([...a,{...a[0],scored:30}],g,now).length,1)});
test('seven team sport routes; actual soccer fixture league',()=>{for(const sp of ['nfl','nba','ncaa','ncaab','nhl','mlb'])assert.ok(M.route(sp,g));assert.equal(M.route('soccer',{...g,sourcePath:'soccer/eng.1'},'esp.1'),'soccer/eng.1');assert.equal(M.route('tennis',g),null)});
test('schedule fetch independent of prediction',async()=>{const calls=[],r=await M.load('nfl',g,null,now,async url=>{calls.push(url);return {ok:true,json:async()=>({events:[event('1',2,24,17)]})}});assert.equal(calls.length,2);assert.equal(M.comparison('nfl',g,r,now).homeScored,17)});
test('website wires matchup independently',()=>{const s=fs.readFileSync('index.html','utf8');assert.match(s,/BUILD V4\.(?:[4-9]|[1-9]\d+)(?:\.\d+)*\b/);assert.match(s,/function matchupCompact[\s\S]*?queueMicrotask\(\(\)=>loadRecentMatchup/);assert.match(s,/Recent completed games:/)});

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
