const test=require('node:test'),assert=require('node:assert/strict'),D=require('../ai-core/ncaa-daily.js');
const now=Date.parse('2026-12-05T03:42:00Z'),game=(id,date,status='Scheduled')=>({id,date,status,competitors:[{homeAway:'away',team:{id:'a'+id,displayName:'Away '+id}},{homeAway:'home',team:{id:'b'+id,displayName:'Home '+id}}]}),p=(id,rank=.7)=>({winner:'Away '+id,awayScore:30,homeScore:20,rankScore:rank,historySample:4});
test('today only, up to five highest-ranked matchups; Saturday excluded on Friday',()=>{const gs=Array.from({length:7},(_,i)=>game('g'+i,'2026-12-05T04:00:00Z')),tomorrow=game('tomorrow','2026-12-05T18:00:00Z');gs.push(tomorrow);const fs=Object.fromEntries(gs.map((g,i)=>[g.id,p(g.id,.6+i*.05)])),b=D.build(gs,fs,now);assert.equal(b.entries.length,5);assert.equal(b.entries[0].game.id,'g6');assert.equal(b.scheduled,7);assert.equal(b.days,1);assert.equal(D.current(b,now),true);assert.equal(D.current({...b,days:7},now),false)});
test('past, final, postponed, placeholder, tie and unverified history are excluded from picks',()=>{const gs=[game('past','2026-12-04T18:00:00Z'),game('final','2026-12-05T04:00:00Z','Final'),game('post','2026-12-05T04:00:00Z','Postponed'),game('tied','2026-12-05T04:00:00Z'),game('small','2026-12-05T04:00:00Z'),game('ok','2026-12-05T04:00:00Z')];const fs=Object.fromEntries(gs.map(g=>[g.id,p(g.id)]));fs.tied.homeScore=30;fs.small.historySample=1;assert.equal(D.build(gs,fs,now).entries.length,1)});
test('no games today means no tomorrow substitution and no invented fifth pick',()=>{const g=game('bowl','2026-12-13T18:00:00Z');const b=D.build([g],{bowl:p('bowl')},now);assert.equal(b.days,1);assert.equal(b.entries.length,0)});
test('midnight Pacific invalidates old board in winter and summer; past picks remain valid same day',()=>{const g=game('late','2026-12-05T04:00:00Z'),b=D.build([g],{late:p('late')},now);assert.equal(D.current(b,Date.parse('2026-12-05T07:59:00Z')),true);assert.equal(D.current(b,Date.parse('2026-12-05T08:00:00Z')),false);assert.ok(D.day('2026-07-01T06:59:59Z')!==D.day('2026-07-01T07:00:00Z'))});
test('server imports the exact same browser forecast functions',()=>{const f=require('./ncaa-daily.cjs');assert.equal(typeof f.fetchSchedule,'function');assert.equal(typeof f.buildForecasts,'function')});

test('a rescheduled or changed team cannot inherit an old pick',()=>{const g=game('a','2026-12-05T18:00:00Z');assert.equal(D.sameGame(g,g),true);assert.equal(D.sameGame(g,{...g,date:'2026-12-06T18:00:00Z'}),false);assert.equal(D.sameGame(g,{...g,competitors:[]}),false)});

test('canonical NCAA forecast recovers empty grouped Saturdays, rejects invalid finals, and emits pregame forecast',async()=>{
 const fs=require('node:fs'),path=require('node:path'),html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8'),start=html.indexOf('async function buildForecasts(id'),end=html.indexOf('/* V3.6.27:',start);
 const now=Date.now(),day=Math.floor(now/86400000)*86400000,cache={},calls=[];
 const win={CurrentscyWeeklyPicks:{pacificDate:()=>day},CurrentscyNCAADaily:{future:g=>Date.parse(g.date)>now}};
 const cs=[{homeAway:'away',team:{id:'a',displayName:'Away'}},{homeAway:'home',team:{id:'h',displayName:'Home'}}];
 const fetcher=async url=>{const u=new URL(url),d=u.searchParams.get('dates');calls.push(u);if(u.searchParams.has('groups'))return {ok:true,json:async()=>({events:[]})};const date=d.slice(0,4)+'-'+d.slice(4,6)+'-'+d.slice(6,8)+'T12:00:00Z';const event={id:d,date,status:{type:{completed:true,name:'STATUS_FINAL'}},competitions:[{competitors:cs.map((c,i)=>({...c,score:i?'14':'28'}))}]};return {ok:true,json:async()=>({events:[event,{...event,id:d+'bad',status:{type:{completed:true,name:'STATUS_FORFEIT'}},competitions:[{competitors:cs.map((c,i)=>({...c,score:i?'0':'99'}))}]}]})}};
 const build=new Function('window','adapters','predictionCache','isCompletedGame','savePregameForecasts','reconcileForecastHistory','pacificDay','fetch',html.slice(start,end)+';return buildForecasts')(win,{ncaa:'football/college-football'},cache,()=>false,()=>{},()=>{},()=>day,fetcher);
 await build('ncaa',[{id:'fixture',date:new Date(now+3*86400000).toISOString(),competitors:cs}]);
 assert.ok(cache.ncaa.fixture);assert.equal(cache.ncaa.fixture.historySample,5);assert.equal(cache.ncaa.fixture.comparison.awayScored,28);assert.equal(cache.ncaa.fixture.comparison.homeScored,14);assert.ok(calls.filter(u=>!u.searchParams.has('groups')).length<=6);
});

test('canonical NCAA forecast supplements deficient teams with verified team schedule finals',async()=>{
 const fs=require('node:fs'),path=require('node:path'),html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8'),start=html.indexOf('async function buildForecasts(id'),end=html.indexOf('/* V3.6.27:',start);
 const now=Date.now(),day=Math.floor(now/86400000)*86400000,cache={},calls=[];
 const win={CurrentscyWeeklyPicks:{pacificDate:()=>day},CurrentscyNCAADaily:{future:g=>Date.parse(g.date)>now}};
 const cs=[{homeAway:'away',team:{id:'a',displayName:'Away'}},{homeAway:'home',team:{id:'h',displayName:'Home'}}];
 const events=Array.from({length:5},(_,i)=>{const date=new Date(now-(i+1)*7*86400000).toISOString();return {id:'final'+i,date,competitions:[{date,status:{type:{completed:true,name:'STATUS_FINAL'}},competitors:cs.map((c,j)=>({...c,score:{value:j?14:28}}))}]}});
 const fetcher=async url=>{calls.push(url);return {ok:true,json:async()=>({events:url.includes('/teams/')?[...events,{...events[0],id:'future',date:new Date(now+86400000).toISOString(),competitions:[{...events[0].competitions[0],date:new Date(now+86400000).toISOString()}]}]:[]})}};
 const build=new Function('window','adapters','predictionCache','isCompletedGame','savePregameForecasts','reconcileForecastHistory','pacificDay','fetch',html.slice(start,end)+';return buildForecasts')(win,{ncaa:'football/college-football'},cache,()=>false,()=>{},()=>{},()=>day,fetcher);
 await build('ncaa',[{id:'fixture',date:new Date(now+3*86400000).toISOString(),competitors:cs}]);
 assert.ok(cache.ncaa.fixture);assert.equal(cache.ncaa.fixture.historySample,5);assert.equal(cache.ncaa.fixture.comparison.awayScored,28);assert.equal(win.CURRENTSCY_NCAA_HISTORY_HEALTH.recovered,5);assert.equal(win.CURRENTSCY_NCAA_HISTORY_HEALTH.requested,2);assert.equal(calls.filter(u=>u.includes('/teams/')).length,2);
});

test('canonical NCAA forecast uses cross-checked secondary finals without treating them as ESPN settlements',async()=>{
 const fs=require('node:fs'),path=require('node:path'),html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8'),start=html.indexOf('async function buildForecasts(id'),end=html.indexOf('/* V3.6.27:',start);
 const now=Date.now(),day=Math.floor(now/86400000)*86400000,cache={},settlement=[];
 const cs=[{homeAway:'away',team:{id:'a',displayName:'Away'}},{homeAway:'home',team:{id:'h',displayName:'Home'}}],sdv={},official={};
 for(let i=0;i<5;i++){const id='final'+i,kickoff=new Date(day-(i+1)*7*86400000+3600000).toISOString();sdv[id]={kickoff,awayId:'a',homeId:'h',scores:[28,14],teams:{a:{},h:{}}};official[id]={espnGameId:id,date:new Date(Date.parse(kickoff)-86400000).toISOString().slice(0,10),sides:{away:{score:28,name:'Away'},home:{score:14,name:'Home'}}};}
 official.final4.sides.home.score=99;
 const win={CurrentscyWeeklyPicks:{pacificDate:()=>day},CurrentscyNCAADaily:{future:g=>Date.parse(g.date)>now},CURRENTSCY_NCAA_SDV:{version:'ncaa-sdv-v1',season:2026,generatedAt:new Date(now-1000).toISOString(),games:sdv},CURRENTSCY_NCAA_OFFICIAL:{version:'ncaa-official-stats-v1',season:2026,generatedAt:new Date(now-1000).toISOString(),games:official}};
 const fetcher=async()=>({ok:true,json:async()=>({events:[]})});
 const build=new Function('window','adapters','predictionCache','isCompletedGame','savePregameForecasts','reconcileForecastHistory','pacificDay','fetch',html.slice(start,end)+';return buildForecasts')(win,{ncaa:'football/college-football'},cache,()=>false,()=>{},(_id,games)=>settlement.push(...games),()=>day,fetcher);
 await build('ncaa',[{id:'fixture',date:new Date(now+3*86400000).toISOString(),competitors:cs}]);
 assert.ok(cache.ncaa.fixture);assert.equal(cache.ncaa.fixture.historySample,4);assert.equal(cache.ncaa.fixture.comparison.awayScored,28);assert.equal(win.CURRENTSCY_NCAA_HISTORY_HEALTH.secondaryRecovered,4);assert.equal(win.CURRENTSCY_NCAA_HISTORY_HEALTH.secondaryConflicts,1);assert.deepEqual(settlement.map(g=>g.id),['fixture']);
});

test('public NCAA history recovers verified secondary form, rejects conflicts and post-cutoff results',async()=>{
 const fs=require('node:fs'),path=require('node:path'),html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8'),start=html.indexOf('async function trendFetchHistory('),end=html.indexOf('function trendLoadTeams(',start),load=new Function(html.slice(start,end)+';return trendFetchHistory')();
 const wall=Date.now(),cutoff=wall-86400000,day=Math.floor(cutoff/86400000)*86400000,sdv={},official={};
 for(let i=0;i<7;i++){const id='f'+i,kickoff=new Date(day-(i+1)*86400000+3600000).toISOString();sdv[id]={kickoff,awayId:'a',homeId:'h',scores:[28,14],teams:{a:{},h:{}}};official[id]={espnGameId:id,date:new Date(Date.parse(kickoff)-86400000).toISOString().slice(0,10),sides:{away:{score:28,name:'Away'},home:{score:14,name:'Home'}}};}
 official.f5.sides.home.score=99;sdv.f6.kickoff=new Date(wall).toISOString();
 const calls=[],get=async url=>{calls.push(url);return {ok:true,json:async()=>url.includes('sportsdataverse.json')?{version:'ncaa-sdv-v1',season:2026,generatedAt:new Date(wall-1000).toISOString(),games:sdv}:url.includes('official-stats.json')?{version:'ncaa-official-stats-v1',season:2026,generatedAt:new Date(wall-1000).toISOString(),games:official}:{events:[]}}};
 const q=await load('ncaa','football/college-football',cutoff,get,['a','h']);assert.equal(q.secondaryRecovered,5);assert.equal(q.secondaryExcluded,1);assert.equal(q.records.get('a').length,5);assert.ok(q.records.get('a').every(x=>x.source==='sportsdataverse+ncaa-official'&&x.scored===28&&Date.parse(x.date)<cutoff&&x.quarters===null));assert.equal(calls.filter(x=>x.includes('research-ledger')).length,2);assert.ok(calls.length<=51);
});


test('NCAA frozen Top Winners never overwrite the live canonical forecast or disappear when it differs',()=>{
 const fs=require('node:fs'),path=require('node:path'),html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
 const start=html.indexOf('function ncaaDailyApply(){'),end=html.indexOf('async function ncaaDailyLoad(){',start);
 assert.ok(start>=0&&end>start);
 const now=Date.parse('2026-12-05T03:42:00Z'),g=game('g','2026-12-05T04:00:00Z'),frozen=D.build([g],{g:p('g')},now);
 const canonical={...p('g',.8),awayScore:35,ncaaOffense:{defensiveContext:{scoringEffect:false}}};
 const schedule={ncaa:[g]},forecasts={ncaa:{g:canonical}},state={board:frozen};
 const F=new Function('window','ncaaDailyState','scheduleCache','predictionCache','Date',html.slice(start,end)+';return {ncaaDailyApply,ncaaDailyBoard}')({CurrentscyProductionForecast:require('../ai-core/production-forecast.js'),CurrentscyNCAADaily:{...D,current:b=>D.current(b,now)}},state,schedule,forecasts,{now:()=>now});
 F.ncaaDailyApply();
 assert.equal(forecasts.ncaa.g,canonical);
 assert.equal(F.ncaaDailyBoard([g]).entries[0].forecast.awayScore,30);
 assert.equal(forecasts.ncaa.g.awayScore,35);
 delete forecasts.ncaa.g;
 F.ncaaDailyApply();assert.deepEqual(forecasts.ncaa.g,frozen.entries[0].forecast);
 schedule.ncaa=[{...g,date:'2026-12-05T05:00:00Z'}];delete forecasts.ncaa.g;
 F.ncaaDailyApply();assert.equal(forecasts.ncaa.g,undefined);
 assert.equal(F.ncaaDailyBoard(schedule.ncaa).entries.length,0);
});
