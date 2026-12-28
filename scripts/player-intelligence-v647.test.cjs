'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),I=require('../ai-core/player-intelligence-v647.js'),N=require('../nfl-player-picks.js'),M=require('./matchup-board.cjs'),IV=require('./player-intelligence-validation.cjs'),G=require('./matchup-grade-reconcile.cjs');
const kickoff='2026-12-27T21:00:00Z',now=Date.parse(kickoff)-3600000,gameId='g';
const rows=values=>values.map((value,i)=>({gameId:'old'+i,date:new Date(now-(i+1)*86400000).toISOString(),value}));
const input=(values,extra={})=>({sport:'nfl',metric:'rushYds',line:50,direction:'over',gameId,kickoff,now,rows:rows(values),availabilityVerified:true,roleStable:true,contextMultiplier:1.15,...extra});
const forecast=(v,e)=>I.analyze(input(v,e));
test('baseline versus enhanced, bounded scenarios, complementary YES/NO without model-equivalent prices',()=>{
 const a=forecast([65,65,65,65,65,65,65,65,45,45]),b=forecast([65,65,65,65,65,65,65,65,45,45],{direction:'under'});
 assert.ok(a.enhancedProbability>a.baselineProbability);assert.ok(Math.abs(a.baselineProbability+b.baselineProbability-1)<1e-12);
 assert.ok(Math.abs(a.enhancedProbability+b.enhancedProbability-1)<1e-12);
 assert.equal('modeledCents' in a,false);assert.ok(a.stressProbability<=a.enhancedProbability);
 assert.equal(a.elite.stars,0);assert.equal(a.validationStatus,'unvalidated estimate');
 assert.ok(a.milestones.every((x,i,l)=>!i||x.enhanced.yes<=l[i-1].enhanced.yes+1e-12));
});
test('integer strict threshold handles pushes separately; unavailable history not treated as misses',()=>{
 const x=forecast([50,50,50,40,60,55,40,60,50,50],{mode:'strict'});
 assert.ok(x.baseline.push>0);assert.ok(Math.abs(x.enhanced.yes+x.enhanced.no+x.enhanced.push-1)<1e-12);assert.equal('modeledCents' in x,false);
 const a=input([50,50,50,40,60,55,40,60,50,50]);a.rows.push({gameId:'future',date:kickoff,value:100},{gameId:'g',date:a.rows[0].date,value:100},{...a.rows[0],value:99},{...a.rows[1]},{gameId:'missing',date:a.rows[0].date,value:null});
 assert.equal(I.cleanRows(a.rows,a.metric,a.gameId,a.kickoff,a.now).length,9);
 assert.equal(I.analyze({...a,rows:a.rows.slice(0,6)}),null);
});
test('rare scoring counts use actual observations without scaling zeros or inferring touchdowns',()=>{
 const x=forecast([0,1,2,0,1,0,1,0,1,2],{metric:'rushTD',line:1});
 assert.equal(x.contextVerified,false);assert.equal(x.method,'recency-only');assert.equal(x.elite.stars,0);
 const f=N.parseBox({boxscore:{players:[{team:{id:'a'},statistics:[{name:'rushing',keys:['carries','yards','rushingTouchdowns'],athletes:[{athlete:{id:'p',displayName:'Player'},stats:['5','30','0']},{athlete:{id:'q',displayName:'Other'},stats:['4','22','—']}]}]}]}});
 assert.equal(f[0].players[0].stats.rushTD,0);assert.equal(f[0].players[1].stats.rushTD,undefined);
});
test('elite requires BOTH high estimate and positive difference, verified evidence and real prospective cohort',()=>{
 const x=forecast([70,70,70,70,70,70,70,70,47,47],{contextMultiplier:1.2});
 const report={version:I.VERSION,generatedAt:new Date(now-1).toISOString(),groups:{[I.groupKey(x)]:{n:120,hits:100,through:new Date(now-10000).toISOString(),baselineBrier:.13,enhancedBrier:.11,baselineLogLoss:.45,enhancedLogLoss:.40,ece:.04,tiers:{1:{n:45,hits:40,average:.89}}}}};
 // Isolate the classifier fixture from the prospective model output.
 const example={...x,enhancedProbability:.88,baselineProbability:.80,estimatedEdge:.08,stressProbability:.84,historicalInterval:[.55,.96]};
 assert.equal(I.classify(example,report,now).stars,1);
 assert.equal(I.classify({...example,enhancedProbability:.65,estimatedEdge:.20},report,now).stars,0);
 assert.equal(I.classify({...example,enhancedProbability:.94,estimatedEdge:-.02},report,now).stars,0);
 assert.equal(I.classify({...example,availabilityVerified:false},report,now).stars,0);
 assert.equal(I.classify(example,{...report,generatedAt:new Date(now+1).toISOString()},now).stars,0);
 assert.equal(I.classify(example,{...report,generatedAt:new Date(now-73*3600000).toISOString()},now).stars,0);
});
test('no market field or external quote can affect forecasts; no mutation',()=>{
 const a=input([70,70,70,70,70,70,70,70,47,47]),copy=JSON.stringify(a);
 assert.deepEqual(I.analyze(a),I.analyze({...a,quote:{ask:.01},marketProbability:.99,market:{price:.99}}));
 assert.equal(JSON.stringify(a),copy);
});
test('player intelligence supports verified basketball, hockey and soccer observations and withholds unsupported metrics',()=>{
 for(const [sport,metric] of [['nba','pts'],['ncaab','reb'],['nhl','shots'],['soccer:eng.1','goals']]){
  const x=I.analyze(input([1,2,3,2,2,1,0,2,2,3],{sport,metric,line:2,availabilityVerified:false}));assert.ok(x);assert.equal(x.elite.stars,0);
 }
 assert.equal(I.analyze(input(Array(10).fill(1),{sport:'tennis',metric:'unknown'})),null);
});
test('validated candidate path uses only matching context and dated history, never a ranking score',()=>{
 const values=[70,70,70,70,70,70,70,70,47,47],p={gameId,date:kickoff,metric:'rushYds',threshold:50,direction:'over',confidence:.99,matchupInputs:{available:true,values,datedValues:rows(values)},context:{projectedMean:values.reduce((s,v)=>s+v,0)/10*1.12}};
 const x=I.fromCandidate('nfl',p,now,null);assert.equal(x.contextVerified,true);assert.notEqual(x.enhancedProbability,.99);
 p.matchupInputs.datedValues=rows(values.slice(1));assert.equal(I.fromCandidate('nfl',p,now,null).contextVerified,false);
});
test('supplemental research remains outside the selected card, preserves explicit categories',()=>{
 const p={gameId,date:kickoff,teamId:'a',playerId:'p',name:'P',position:'RB',matchupInputs:{available:true}},team={games:rows(Array(10).fill(1)).map(r=>({...r,players:[{id:'p',stats:{rushAtt:12,rushTD:1,targets:3}}]}))};
 const r=M.advancedResearch('nfl',{id:gameId},[p],new Map([['a',team]]),[],now,null);
 assert.deepEqual(r.map(x=>x.metric).sort(),['rushAtt','rushTD','targets']);
 assert.ok(r.every(x=>x.intelligence.elite.stars===0));assert.equal(G.merge({id:'a',sport:'nfl',gameId,source:'espn',observedAt:kickoff,legs:[]},{id:'a',sport:'nfl',gameId,source:'espn',observedAt:kickoff,legs:[],playerIntelligenceResearch:[{key:r[0].key,status:'hit',actual:1,marketSettlement:false,observedAt:kickoff}]}).playerIntelligenceResearch.length,1);
});
test('legacy archive is not backfilled and validation ignores unverified or future captures',()=>{
 const r=IV.build([{id:'old',sport:'nfl',gameId,legs:[]}],[],now);assert.deepEqual(r.groups,{});
 assert.equal(IV.verifiedForecast({sport:'nfl',gameId,kickoff,capturedAt:new Date(now).toISOString()},{metric:'rushYds',line:50,direction:'over'},forecast(Array(10).fill(60))),true);
 assert.equal(IV.verifiedForecast({sport:'nfl',gameId,kickoff,capturedAt:new Date(now-1).toISOString()},{metric:'rushYds',line:50,direction:'over'},forecast(Array(10).fill(60))),false);
});
test('bounded workload: 1,000 forecasts finish within a generous 3 second budget',()=>{
 const a=input([70,70,70,70,70,70,70,70,47,47]),start=performance.now();
 for(let i=0;i<1000;i++)assert.ok(I.analyze(a));assert.ok(performance.now()-start<3000);
});
test('main archive captures intelligence beside unchanged Sharp Money legs; first verified final drives validation',()=>{
 const P=require('../matchup-parlays.js'),V=require('../matchup-board.js'),game={id:gameId,date:kickoff,competitors:[{homeAway:'away',team:{id:'a'}},{homeAway:'home',team:{id:'b'}}]},fixture={awayId:'a',homeId:'b',date:kickoff};
 const values=[35,31,28,24,27,29,26,29,28,23],candidate={gameId,date:kickoff,playerId:'p',teamId:'a',name:'Player',position:'G',metric:'pts',line:15,direction:'over',hit:10,sample:10,recentHit:5,recentSample:5,matchupInputs:{values,datedValues:rows(values),workloads:Array(10).fill(30),opponentAllowed:100,opponentBaseline:100,opponentGames:10,available:true}};
 const rank=P.rank({sport:'nba',gameId,fixture,candidates:[candidate],qualityGate:true,dynamicPolicy:true,conservativePolicy:true,sharpPolicy:true,now});
 const meta={modelVersion:'matchup-sharp-money-v1',sportsOnly:true,personnelVerified:true,quotesAvailable:false,selectionValidation:'independent-selection-v1'};
 const old=M.archive('nba',game,rank,now,meta),b=M.archive('nba',game,rank,now,{...meta,intelligenceCandidates:[candidate],intelligenceTeams:new Map()});
 assert.deepEqual(b.legs.map(({intelligence,...p})=>p),old.legs);assert.ok(V.valid(b,'nba',game,now));assert.ok(b.legs[0].intelligence.contextVerified);
 const final={header:{competitions:[{id:gameId,date:kickoff,competitors:game.competitors,status:{type:{completed:true}}}]},boxscore:{players:[{team:{id:'a'},statistics:[{labels:['MIN','PTS'],athletes:[{athlete:{id:'p',displayName:'Player'},stats:['30','25']}]}]}]}};
 const end=Date.parse(kickoff)+4*3600000,result=M.grade(b,final,end);
 assert.equal(result.legs[0].status,'hit');const y=IV.build([b,b],[result,result],end);
 assert.equal(y.groups[I.groupKey(b.legs[0].intelligence)].n,1);
 assert.deepEqual(IV.build([old],[result],end).groups,{});
 assert.deepEqual(IV.build([b],[{...result,source:'unverified'}],end).groups,{});
});
test('measured role change and stale records use exact, chronological opportunities',()=>{
 const data=rows([12,14,12,14,13,6,7,6,7,6]),role=I.workloadRole(data,gameId,kickoff,now,'targets');
 assert.equal(role.trend,'expanding');assert.equal(role.stable,false);assert.equal(role.sample,10);
 assert.equal(I.workloadRole([...data,{...data[0],value:2}],gameId,kickoff,now,'targets').sample,9);
 assert.equal(I.workloadRole(data.slice(0,7),gameId,kickoff,now,'targets'),null);
 assert.equal(I.workloadRole(data.map(x=>({...x,value:8})),gameId,kickoff,now,'targets').trend,'stable');
 const p={gameId,date:kickoff,playerId:'p',teamId:'a',metric:'rushYds',threshold:50,roleEvidence:role,matchupInputs:{available:true,values:Array(10).fill(60),datedValues:rows(Array(10).fill(60))},context:{projectedMean:66}};
 const x=I.fromCandidate('nfl',p,now,null);assert.equal(x.roleStable,false);assert.equal(x.contextVerified,false);assert.equal(x.elite.stars,0);
});
test('identity-bound distributions and selected ladders reject cross-player copying or impossible milestones',()=>{
 const S=require('../ai-core/sharp-money-v2.js'),p={gameId,date:kickoff,playerId:'p',teamId:'a',metric:'rushYds',line:50,direction:'over'},x=forecast([70,70,70,60,55,60,50,45,40,30],{playerId:'p',teamId:'a'});
 assert.ok(I.ladderValid(x));assert.ok(S.forecast(p,x,now));assert.equal(S.forecast({...p,playerId:'q'},x,now),false);assert.equal(S.forecast({...p,teamId:'b'},x,now),false);
 const bad={...x,milestones:x.milestones.map(r=>r.line===50?{...r,enhanced:{yes:1,no:0,push:0}}:r)};
 assert.equal(I.ladderValid(bad),false);assert.equal(S.forecast(p,bad,now),false);
 const data=rows(Array(10).fill(60));assert.equal(I.cleanRows([...data,{...data[0],gameId:'other'}],'rushYds',gameId,kickoff,now).length,9);
});
