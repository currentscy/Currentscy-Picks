'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),I=require('../ai-core/player-intelligence-v647.js'),N=require('../dashboard/nfl-player-picks.js'),M=require('./matchup-board.cjs'),IV=require('./player-intelligence-validation.cjs'),G=require('./matchup-grade-reconcile.cjs');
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
 const P=require('../dashboard/matchup-parlays.js'),V=require('../dashboard/matchup-board.js'),game={id:gameId,date:kickoff,competitors:[{homeAway:'away',team:{id:'a'}},{homeAway:'home',team:{id:'b'}}]},fixture={awayId:'a',homeId:'b',date:kickoff};
 const values=[35,31,28,24,27,29,26,29,28,23],candidate={gameId,date:kickoff,playerId:'p',teamId:'a',name:'Player',position:'G',metric:'pts',line:15,direction:'over',hit:10,sample:10,recentHit:5,recentSample:5,matchupInputs:{values,datedValues:rows(values),workloads:Array(10).fill(30),opponentAllowed:100,opponentBaseline:100,opponentGames:10,available:true}};
 candidate.roleEvidence=I.roleProfile({sport:'nba',gameId,kickoff,now,playerId:'p',teamId:'a',position:'G',metric:'minutes',rows:rows(Array(10).fill(30)).map(x=>({...x,minutes:x.value}))});
 const rank=P.rank({sport:'nba',gameId,fixture,candidates:[candidate],qualityGate:true,dynamicPolicy:true,conservativePolicy:true,sharpPolicy:true,now});
 const meta={modelVersion:'matchup-sharp-money-v1',sportsOnly:true,personnelVerified:true,quotesAvailable:false,selectionValidation:'independent-selection-v1'};
 const old=M.archive('nba',game,rank,now,meta),b=M.archive('nba',game,rank,now,{...meta,intelligenceCandidates:[candidate],intelligenceTeams:new Map()});
 assert.deepEqual(b.legs.map(({intelligence,...p})=>p),old.legs);assert.ok(V.valid(b,'nba',game,now));assert.ok(b.legs[0].intelligence.contextVerified);
 const final={header:{competitions:[{id:gameId,date:kickoff,competitors:game.competitors,status:{type:{completed:true}}}]},boxscore:{players:[{team:{id:'a'},statistics:[{labels:['MIN','PTS'],athletes:[{athlete:{id:'p',displayName:'Player'},stats:['30','25']}]}]}]}};
 const end=Date.parse(kickoff)+4*3600000,result=M.grade(b,final,end);
 assert.equal(result.legs[0].status,'hit');const y=IV.build([b,b],[result,result],end);
 assert.equal(y.groups[I.groupKey(b.legs[0].intelligence)].n,1);assert.equal(Object.values(y.roleShiftScores)[0].n,1);
 assert.deepEqual(IV.build([old],[result],end).groups,{});
 assert.deepEqual(IV.build([b],[{...result,source:'unverified'}],end).groups,{});
 for(const polluted of [{...result,modelIncludesMarket:true},{...result,legs:result.legs.map(q=>({...q,quote:{ticker:'KXNBA-EXAMPLE'}}))}]){
  const v=IV.build([b],[polluted],end);
  assert.deepEqual(v.groups,{});assert.deepEqual(v.milestoneScores,{});
 }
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

test('Phase 2 role profile binds actual opportunities and starter changes; adverse change only, no fabricated promotion',()=>{
 const id='phase2-target',kick='2026-12-20T20:00:00Z',asOf=Date.parse('2026-12-20T16:00:00Z');
 const rows=Array.from({length:12},(_,i)=>({gameId:'history-'+i,date:new Date(asOf-(i+1)*86400000).toISOString(),minutes:i<5?15.5:30.5,fga:i<5?6:12,started:i>=5}));
 const args={sport:'nba',gameId:id,kickoff:kick,now:asOf,teamId:'team',playerId:'player',position:'G',metric:'minutes',rows,secondary:['fga']};
 const r=I.roleProfile(args);assert.equal(r.gameId,id);assert.equal(r.teamId,'team');assert.equal(r.playerId,'player');assert.equal(r.trend,'declining');assert.equal(r.lineup.changed,true);assert.equal(r.stable,false);assert.equal(r.currentLineupConfirmed,false);
 assert.equal(I.roleImpact(r,'over','fga').adjustment,-.025);assert.equal(I.roleImpact(r,'under','fga').adjustment,0);
 const polluted=I.roleProfile({...args,rows:[...rows,{...rows[0],minutes:99},{gameId:id,date:new Date(asOf-1000).toISOString(),minutes:500}]});
 assert.notEqual(polluted.recent,99);assert.equal(I.roleProfile({...args,now:Date.parse(kick)}),null);
 const replay=I.roleReplay(rows,'minutes',id,kick,asOf);assert.ok(replay.n>0&&Number.isFinite(replay.recentMAE));assert.equal(replay.prospective,false);
});

test('Phase 2 individual sports use observed workload/activity by exact player and bout, not synthetic positional roles',()=>{
 const T=require('../ai-core/tennis.js'),U=require('../ai-core/ufc.js'),B=require('../ai-core/boxing.js');
 const d=86400000,at=Date.parse('2026-12-20T12:00Z'),target={id:'tennis/atp:target',stamp:at+d,ids:['a','b'],names:['A','B'],surface:'Hard',bestOf:3};
 const matches=Array.from({length:12},(_,i)=>[0,1].map(k=>({id:'m'+i+':'+k,stamp:at-(i+1)*d+k*1000,ids:[k?'b':'a','op'+i+k],winner:k?1:0,completed:true,surface:'Hard',bestOf:3,sets:k?[[2,3],[6,6]]:[[6,6],[2,3]],stats:[{hold:i<5?.55:.9,return:.4,firstServe:.6},{hold:.7,return:.4,firstServe:.6}]}))).flat();
 const t=T.build(target,matches,at);assert.equal(t.summaries[0].roleEvidence.playerId,'a');assert.equal(t.summaries[0].roleEvidence.trends.hold.trend,'declining');assert.ok(t.setScores.every(x=>x===null));
 const history=Array.from({length:10},(_,i)=>({boutKey:'b'+i,date:new Date(at-(i+1)*30*d).toISOString(),stats:{seconds:600,sa:i<5?40:80,ta:2}}));
 const g={id:'future-bout',date:new Date(at+d).toISOString()},u=U.measuredRole({fighterId:'verified-fighter',history},g,at);
 assert.equal(u.gameId,g.id);assert.equal(u.trends.strikesAttemptedPerMinute.trend,'declining');assert.equal(U.measuredRole({fighterId:'x',history:[]},g,at),null);assert.equal(U.measuredRole({fighterId:'x',history},g,Date.parse(g.date)),null);
 const b={id:'boxing-fixture',rapidId:'rapid-fixture',start:at+d,day:new Date(at+d).toISOString().slice(0,10),rounds:10},bHistory=history.map((x,i)=>({id:x.boutKey,ids:['a','opp'+i],day:x.date.slice(0,10),observedAt:new Date(at-d).toISOString(),rounds:10,method:'stoppage',endRound:i<5?3:8,winner:0}));
 const profile=B.profile(bHistory,'a',b,at);assert.equal(profile.roleEvidence.trend,'declining');assert.equal(profile.roleEvidence.metric,'endRound');assert.equal(B.profile(bHistory,'wrong',b,at).roleEvidence,undefined);
});

test('Phase 4 pairs measured workloads by event, keeps ties together and scores each direction',()=>{
 const data=rows([55,80,70,68,64,50,41,35,22,10]).map((r,i)=>({...r,workload:i<5?18:8}));
 const a=forecast([],{rows:data}),b=forecast([],{rows:data,direction:'under'});
 assert.deepEqual(a.workloadConversion.lower,{n:5,hits:1});
 assert.deepEqual(b.workloadConversion.upper,{n:5,hits:0});
 assert.equal(a.workloadConversion.metric,'rushAtt');
 for(const x of [a,b]){
  assert.ok(I.ladderValid(x));
  for(const r of x.milestones){
   assert.equal(r.hits,data.filter(d=>x===a?d.value>=r.line:d.value<r.line).length);
   assert.ok(r.stress<=r.enhanced[x===a?'yes':'no']);
  }
 }
 assert.equal(forecast([],{rows:[...data,{...data[0],workload:3}]}).workloadConversion.n,9);
 assert.equal(forecast([],{rows:data.map((r,i)=>i<3?{...r,workload:null}:r)}).workloadConversion,undefined);
 const bad=structuredClone(a);bad.milestones[0].stress=1.2;assert.equal(I.ladderValid(bad),false);
});
test('Recovered NBA turnover labels flow through research, settlement and exact-line validation',()=>{
 const B=require('../dashboard/basketball-picks.js'),V=require('../dashboard/v647-dashboard.js');
 const stats=value=>({boxscore:{players:[{team:{id:'a'},statistics:[{labels:['MIN','TO'],athletes:[{athlete:{id:'p',displayName:'Guard'},stats:['30:00',value]}]}]}]}});
 const p={gameId,date:kickoff,teamId:'a',playerId:'p',name:'Guard',position:'G',matchupInputs:{available:true}};
 const team={games:rows([2,3,2,1,4,3,1,0,0,1]).map(r=>({...r,players:B.parseBox(stats(r.value),'a')}))};
 const [row]=M.advancedResearch('nba',{id:gameId},[p],new Map([['a',team]]),[],now,null);
 assert.equal(row.metric,'turnovers');assert.equal(row.intelligence.workloadConversion.n,10);
 assert.equal(B.parseBox(stats('—'),'a')[0].stats.turnovers,undefined);
 const pick={...row,date:kickoff,gameId},capturedAt=new Date(now).toISOString(),end=Date.parse(kickoff)+3600000;
 const game={id:gameId,date:kickoff,awayId:'a',homeId:'b'},observedAt=new Date(end).toISOString();
 const board={policy:'nba-daily-player-v1',day:'20261227',capturedAt,games:[game],picks:[pick]};
 const final={...stats(2),header:{competitions:[{id:gameId,date:kickoff,status:{type:{completed:true}},competitors:['a','b'].map((id,i)=>({homeAway:i?'home':'away',team:{id}}))}]}};
 const grade=M.grade({id:'grade',sport:'nba',gameId,kickoff,awayId:'a',homeId:'b',legs:[pick]},final,end);
 assert.equal(grade.legs[0].actual,2);
 const result={day:board.day,capturedAt,generatedAt:observedAt,legs:grade.legs};
 const run=(b,r)=>IV.build([],[],end,[],[],[1,2].map(()=>({sport:'nba',board:b,result:r}))).milestoneScores;
 const scores=run(board,result);
 assert.deepEqual(Object.values(scores).map(x=>[x.n,x.hits]),[[1,1],[1,1],[1,0],[1,0]]);
 assert.match(V.performance({milestoneScores:scores,generatedAt:observedAt},'nba'),/Milestones against final results/);
 for(const row of Object.values(scores)){assert.equal(row.observedRate,row.hits/row.n);assert.ok(row.meanForecast>0&&row.meanForecast<1);assert.equal(row.observedInterval.length,2);assert.ok(Number.isFinite(row.ece)&&Number.isFinite(row.baselineLogLoss));}
 assert.match(V.performance({milestoneScores:scores,generatedAt:observedAt},'nba'),/Mean pregame estimate/);
 assert.deepEqual(run(board,{...result,legs:[...result.legs,...result.legs]}),{});
 assert.deepEqual(run(board,{...result,generatedAt:kickoff}),{});
 assert.deepEqual(run({...board,picks:[{...pick,teamId:'b'}]},result),{});
 assert.deepEqual(run({...board,picks:[{...pick,quote:{ticker:'X'}}]},result),{});
});

test('Phase 4 quarantines both timestamps of conflicting events and rejects partial stress ladders',()=>{
 const data=rows([60,62,64,66,68,70,72,74,76,78,80,82]);
 const conflicting={...data[0],date:data[1].date,value:99};
 const actual=I.cleanRows([...data,conflicting],'rushYds',gameId,kickoff,now);
 assert.equal(actual.length,10);assert.ok(actual.every(r=>!['old0','old1'].includes(r.gameId)));
 const x=forecast([],{rows:data});assert.ok(I.ladderValid(x));
 const bad=structuredClone(x);delete bad.milestones[0].stress;delete bad.milestones[0].hits;
 assert.equal(I.ladderValid(bad),false);
 assert.equal(I.ladderValid({...x,direction:'invalid'}),false);
 assert.equal(I.ladderValid({...x,mode:'invalid'}),false);
});

test('Phase 4 selected probabilities and alternate milestones must agree before prospective scoring',()=>{
 const x=forecast([70,71,72,73,74,65,53,47,41,33],{playerId:'p',teamId:'a'});
 const b={sport:'nfl',gameId,kickoff,capturedAt:new Date(now).toISOString()},p={gameId,date:kickoff,playerId:'p',teamId:'a',metric:'rushYds',line:50,direction:'over'};
 const S=require('../ai-core/sharp-money-v2.js');
 assert.ok(I.probabilitySummaryValid(x));assert.ok(IV.verifiedForecast(b,p,x));assert.ok(S.forecast(p,x,now));
 const forged={...x,enhancedProbability:.99,estimatedEdge:.99-x.baselineProbability};
 const incomplete={...x,milestones:x.milestones.filter(r=>r.line===x.line||r.line===75)};
 for(const bad of [forged,incomplete,{...x,stressProbability:1.5},{...x,historicalInterval:[.95,.05]},{...x,baseline:{yes:.5,no:.4,push:.1}}]){
  assert.equal(IV.verifiedForecast(b,p,bad),false);assert.equal(S.forecast(p,bad,now),false);
 }
 assert.equal(IV.verifiedForecast(b,p,{...x,modelIncludesMarket:true}),false);
 // A genuinely legacy archive without per-line evidence can still be read.
 const legacy={...x,milestones:x.milestones.map(({hits,stress,...r})=>r)};
 assert.ok(I.ladderValid(legacy));assert.ok(IV.verifiedForecast(b,p,legacy));
 assert.equal(IV.verifiedForecast({...b,kickoff:'invalid'},p,x),false);
});
test('Phase 4 contradicting final statistics remain quarantined even if an earlier forecast is visited last',()=>{
 const values=[20,21,22,23,24,25,26,27,28,29],end=Date.parse(kickoff)+3600000;
 const make=(at,actual)=>{
  const x=I.analyze(input(values,{sport:'nba',metric:'pts',line:15,playerId:'p',teamId:'a',now:at}));
  const p={key:gameId+':p:pts:15:over',gameId,date:kickoff,playerId:'p',teamId:'a',metric:'pts',line:15,direction:'over',intelligence:x};
  const capturedAt=new Date(at).toISOString(),day='20261227',observedAt=new Date(end).toISOString();
  return {sport:'nba',board:{policy:'nba-daily-player-v1',day,capturedAt,games:[{id:gameId,date:kickoff,awayId:'a',homeId:'b'}],picks:[p]},
   result:{day,capturedAt,generatedAt:observedAt,legs:[{key:p.key,status:'hit',actual,observedAt,marketSettlement:false}]}};
 };
 const older=make(now,20),later=make(now+1000,20),conflict=make(now+2000,21);
 const score=slates=>IV.build([],[],end,[],[],slates).milestoneScores;
 assert.ok(Object.values(score([later,older])).every(x=>x.n===1));
 assert.ok(Object.keys(score([later,older])).length>0);
 for(const order of [[later,conflict,older],[conflict,later,older],[older,later,conflict]])assert.deepEqual(score(order),{});
});

test('Phase 4 workload conversion is matched production per measured exposure, no impossible zero opportunity',()=>{
 const data=rows([60,50,40,30,20,10,0,40,50,60]).map((r,i)=>({...r,workload:i===0?0:i===6?0:10}));
 const x=forecast([],{rows:data});assert.equal(x.sample,10);assert.equal(x.workloadConversion.n,9);
 assert.equal(x.workloadConversion.perOpportunity,300/80);
 assert.equal(x.workloadConversion.mean,80/9);
});

test('role and stat samples exclude contradictory identity, non-participation and later evidence across sports',()=>{
 const history=rows(Array(8).fill(11)).map(x=>({...x,minutes:25,started:true,teamId:'a',playerId:'5'}));
 const args={gameId,kickoff,now,playerId:5,teamId:'a',metric:'minutes'};
 const wrong=[{playerId:'6'},{athleteId:'6'},{teamId:'h'},{completed:false},{didNotPlay:true},{participated:false},{observedAt:kickoff},{observedAt:'unknown'},{sport:'other'}];
 for(const sport of ['nba','ncaab','nfl','ncaa','mlb','nhl','soccer','ufc','boxing','tennis']){
  for(const changes of wrong){
   const mixed=[{...history[0],...changes},...history.slice(1),null];
   const role=I.roleProfile({...args,sport,rows:mixed});
   assert.equal(role.stable,false,sport);assert.equal(role.lineup,undefined,sport);
   if(sport==='nba')assert.equal(I.analyze({...args,sport,metric:'pts',line:10,rows:mixed}),null);
  }
  assert.equal(I.roleProfile({...args,sport,rows:history}).sample,8,sport);
 }
});

test('P06.05 measured opportunity shifts distinguish a repeated new workload from single-game extremes without altering incumbent risk',()=>{
 const P=require('../dashboard/matchup-parlays.js');
 const broad=I.workloadRole(rows([13,13,13,13,13,8,8,8,8,8]),gameId,kickoff,now,'targets');
 const spike=I.workloadRole(rows([30,8,8,8,8,8,8,8,8,8]),gameId,kickoff,now,'targets');
 const drop=I.workloadRole(rows([2,2,2,2,2,8,8,8,8,8]),gameId,kickoff,now,'targets');
 assert.equal(broad.shiftEvidence.status,'repeated-change');assert.equal(broad.shiftEvidence.support,5);assert.equal(drop.shiftEvidence.status,'repeated-change');
 assert.equal(spike.trend,'expanding');assert.equal(spike.shiftEvidence.status,'single-game-sensitive');
 assert.deepEqual(I.roleImpact(broad,'under'),I.roleImpact(spike,'under'));
 assert.match(P.roleLabel({position:'WR',roleEvidence:spike}),/spike-sensitive/);
 assert.match(P.roleLabel({position:'WR',roleEvidence:broad}),/repeated workload/);
 assert.match(P.summary({roleEvidence:spike}).join(' '),/mean shift sensitive to one game/);
 assert.equal(I.workloadRole(rows([12,12,8,8,12,8,8,8,8,8]),gameId,kickoff,now,'targets').shiftEvidence.status,'mixed-change');
 const raw=rows([8,8,30,8,8,8,8,8,8,8,8,8,8,8]).map(x=>({...x,targets:x.value})),replay=I.roleReplay(raw,'targets',gameId,kickoff,now);
 assert.ok(replay.n>0);assert.equal(Object.values(replay.shiftReplay).reduce((n,g)=>n+g.n,0),replay.n);assert.equal(replay.prospective,false);
});

test('workload shift evaluation requires exact frozen athlete/team/game identity and does not infer a cohort from legacy records',()=>{
 const r=I.roleProfile({sport:'nfl',gameId,kickoff,now,playerId:'p',teamId:'a',position:'WR',metric:'targets',rows:rows([30,8,8,8,8,8,8,8,8,8]).map(x=>({...x,targets:x.value}))});
 const b={sport:'nfl',gameId,kickoff,modelVersion:'matchup-sharp-money-v2'},p={playerId:'p',teamId:'a',metric:'receptions',direction:'over',roleEvidence:r};
 assert.equal(IV.roleShift(b,p),'nfl|matchup-sharp-money-v2|receptions|over|targets|expanding|single-game-sensitive');
 assert.equal(IV.roleShift(b,{...p,teamId:'b'}),null);assert.equal(IV.roleShift({...b,kickoff:new Date(Date.parse(kickoff)+1000).toISOString()},p),null);
 assert.equal(IV.roleShift(b,{...p,roleEvidence:{...r,shiftEvidence:null}}),null);
 assert.deepEqual(IV.build([],[],now).roleShiftScores,{});
});
test('repeated high probabilities arise from finite-sample smoothing, never requested tier or quote',()=>{
 const a=forecast(Array(10).fill(100)),b=forecast(Array(10).fill(150),{line:60,tier:'moderate',targetProbability:.88,marketPrice:.30});
 assert.ok(Math.abs(a.enhancedProbability-b.enhancedProbability)<1e-12);
 assert.equal(Math.round(a.enhancedProbability*1000)/10,95.1);
 assert.notEqual(forecast(Array(10).fill(100),{rows:rows([100,100,100,100,100,100,100,100,100,20])}).enhancedProbability,a.enhancedProbability);
 assert.equal(a.validationStatus,'unvalidated estimate');
 assert.equal(a.elite.stars,0);
});
