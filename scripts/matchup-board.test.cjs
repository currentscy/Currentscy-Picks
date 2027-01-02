const test=require('node:test'),assert=require('node:assert/strict'),V=require('../dashboard/matchup-board.js'),P=require('../dashboard/matchup-parlays.js'),A=require('./matchup-board.cjs');
const g={id:'401873098',date:'2026-12-06T18:00:00Z',competitors:[{homeAway:'away',team:{id:'1'}},{homeAway:'home',team:{id:'2'}}]},now=Date.parse('2026-12-05T21:00Z');
test('official report overrides misleading healthy row',()=>{const rows=V.merge([{id:'3',name:'Jahan Dotson',status:'Active'}],V.official(g,'ATL',now));assert.equal(rows.find(x=>x.name==='Jahan Dotson').status,'Out');assert.equal(V.official({...g,id:'other'},'ATL',now).length,0)});
test('injury payload validates team and preserves game designation',()=>{const x=V.injuryRows({injuries:[{team:{id:'1'},injuries:[{athlete:{id:'p',displayName:'Player'},status:'Active',gameStatus:'Out'}]}]},'1');assert.equal(x.checked,true);assert.match(x.rows[0].status,/Out/);assert.equal(V.injuryRows({injuries:[{team:{id:'2'},injuries:[]}]},'1').checked,false)});
test('only actual priced lines occupy canonical board; score remains independent',()=>{const base={gameId:g.id,playerId:'p',teamId:'1',name:'Player',position:'WR',metric:'recYds',threshold:50,direction:'over',label:'50+ receiving yards',hit:9,sample:10,recentHit:5,recentSample:5,matchupInputs:{values:Array(10).fill(60),workloads:Array(10).fill(8),opponentAllowed:140,opponentBaseline:140,opponentGames:10,available:true}};const r=P.rank({sport:'nfl',gameId:g.id,candidates:[base,{...base,playerId:'q'}],quoteFor:p=>p.playerId==='p'?{ticker:'real',side:'YES',ask:.8}:null,pricedOnly:true});assert.equal(r.legs.length,1);assert.equal(r.unpriced,1);assert.equal(r.legs[0].confidence,P.evaluate(base,'nfl').score);const b=A.archive('nfl',g,r,now);assert.ok(V.valid(b,'nfl',g,now));assert.equal(V.valid(b,'nfl',g,now+96*60000),false);assert.equal(A.archive('nfl',g,r,Date.parse(g.date)),null);assert.equal(b.legs[0].matchupInputs,undefined);assert.equal(V.latest([b],'nfl',g,now).id,b.id)});
test('settle only completed exact fixture; missing player not counted as under hit',()=>{const b={id:'b',sport:'nfl',gameId:g.id,kickoff:g.date,awayId:'1',homeId:'2',legs:[{key:'p',playerId:'p',teamId:'1',metric:'recYds',line:50,direction:'under'}]},j={header:{competitions:[{id:g.id,date:g.date,competitors:g.competitors,status:{type:{completed:true}}}]},boxscore:{players:[]}};assert.equal(A.grade(b,j,Date.parse(g.date)+14400000).legs[0].status,'unverified');assert.equal(A.grade(b,{header:{competitions:[]}},Date.parse(g.date)+14400000),null)});

test('research horizons are independent, pregame-only and never exchange verified',()=>{
 const kick=Date.parse(g.date),day=86400000;
 assert.equal(V.researchStage(g.date,kick-14*day),'two-week');assert.equal(V.researchStage(g.date,kick-7*day),'one-week');assert.equal(V.researchStage(g.date,kick-24*3600000),null);assert.equal(V.researchStage(g.date,kick-90*60000),'pregame');assert.equal(V.researchStage(g.date,kick),null);assert.equal(V.researchStage(g.date,kick-15*day),null);
 const base={gameId:g.id,playerId:'p',teamId:'1',name:'Player',position:'WR',metric:'recYds',threshold:50,direction:'over',label:'50+ receiving yards',hit:10,sample:10,recentHit:5,recentSample:5,matchupInputs:{values:Array(10).fill(80),workloads:Array(10).fill(8),opponentAllowed:140,opponentBaseline:140,opponentGames:10,available:true}};
 const ranked=P.rank({sport:'nfl',gameId:g.id,candidates:[base],pricedOnly:false,qualityGate:true});assert.equal(ranked.legs.length,1);
 const make=(at,stage)=>A.archive('nfl',g,ranked,at,{researchOnly:true,researchStage:stage,personnelVerified:true,quotesAvailable:false});
 const early=make(kick-13*day,'two-week'),second=make(kick-12*day,'two-week'),week=make(kick-7*day,'one-week'),late=make(kick-90*60000,'pregame');
 assert.equal(early.legs[0].quote,null);assert.equal(V.valid(early,'nfl',g,kick-13*day),false);assert.equal(V.researchValid(early,'nfl',g,kick+day),true);assert.equal(V.researchValid({...early,researchStage:'pregame'},'nfl',g,kick+day),false);assert.deepEqual(V.researchCheckpoints([second,late,week,early],'nfl',g,kick+day).map(b=>b.id),[early.id,week.id,late.id]);
 const at=new Date(kick+4*3600000).toISOString(),results=[{id:early.id,sport:'nfl',gameId:g.id,source:'https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event='+g.id,observedAt:at,legs:[{key:early.legs[0].key,status:'hit',actual:60,marketSettlement:false,observedAt:at}]}];const audit=require('./parlay-audit-v448.cjs').researchReport([early,second,week,late],results,kick+day);assert.equal(audit.sports.nfl['two-week'].boards,1);assert.equal(audit.sports.nfl['two-week'].hits,1);assert.equal(audit.sports.nfl['one-week'].graded,0);assert.equal(audit.marketVerified,false);
});


test('rolling NFL tactical evidence rejects stale, mismatched and post-kickoff observations',()=>{
 const R=require('./nfl-tactical-refresh.cjs'),ev={gameId:g.id,kickoff:g.date,awayId:'1',homeId:'2',observedAt:new Date(now-3600000).toISOString(),playerTactics:{away:{receivingTracking:{p:{metrics:{separation:{value:3,n:24,games:3,denominator:'targets'}}}}},home:{}}};
 assert.ok(R.valid(g,ev,now));assert.ok(!R.valid(g,{...ev,awayId:'9'},now));assert.ok(!R.valid(g,{...ev,observedAt:new Date(now-73*3600000).toISOString()},now));assert.ok(!R.valid(g,{...ev,observedAt:g.date},Date.parse(g.date)+1));assert.ok(!R.valid(g,{...ev,playerTactics:{away:{}}},now));
 const p={gameId:g.id,playerId:'p',teamId:'1',name:'Player',position:'WR',metric:'recYds',threshold:50,direction:'over',label:'50+ receiving yards',hit:10,sample:10,recentHit:5,recentSample:5,matchupInputs:{values:Array(10).fill(80),workloads:Array(10).fill(8),opponentAllowed:140,opponentBaseline:140,opponentGames:10,available:true}};
 const orig=P.rank({sport:'nfl',gameId:g.id,candidates:[p],pricedOnly:false}),ranked=P.rank({sport:'nfl',gameId:g.id,candidates:[{...p,receivingTracking:ev.playerTactics.away.receivingTracking.p}],pricedOnly:false});
 assert.equal(ranked.legs[0].confidence,orig.legs[0].confidence);
 const board=A.archive('nfl',g,ranked,now,{researchOnly:true,researchStage:'one-week',personnelVerified:true,quotesAvailable:false});
 assert.equal(board.legs[0].receivingTracking.metrics.separation.value,3);
 assert.ok(board.legs[0].reason.some(x=>x.includes('NGS receiver tracking')));
 assert.equal(board.legs[0].matchupInputs,undefined);
});


test('Phase 8 coaching evidence actively adjusts ranking, is sample gated and archived',()=>{
 const base={gameId:g.id,playerId:'p',teamId:'1',name:'Player',position:'WR',metric:'recYds',threshold:50,direction:'over',label:'50+ receiving yards',hit:10,sample:10,recentHit:5,recentSample:5,matchupInputs:{values:Array(10).fill(80),workloads:Array(10).fill(8),opponentAllowed:140,opponentBaseline:140,opponentGames:10,available:true}};
 const signal={defense:{games:4,halftime:{recYds:{before:10,after:5,games:4,matchedN:40},epa:{before:.3,after:-.1,games:4,matchedN:40}}},evidenceObservedAt:new Date(now-3600000).toISOString()};
 const a=P.rank({sport:'nfl',gameId:g.id,candidates:[base]}),b=P.rank({sport:'nfl',gameId:g.id,candidates:[{...base,coachingSignal:signal}]});
 assert.ok(b.legs[0].confidence<a.legs[0].confidence);assert.equal(b.legs[0].coachingTrial.active,true);assert.ok(b.legs[0].context.projectedMean<a.legs[0].context.projectedMean);assert.ok(Math.abs(b.legs[0].context.projectedMean-b.legs[0].coachingTrial.appliedMean)<1e-9);
 const up={...signal,defense:{...signal.defense,halftime:{recYds:{before:5,after:10,games:4,matchedN:40}}}};
 const stronger=P.rank({sport:'nfl',gameId:g.id,candidates:[{...base,coachingSignal:up,coachingWeight:1.5}]});
 assert.ok(stronger.legs[0].confidence>a.legs[0].confidence);assert.ok(stronger.legs[0].context.projectedMean>a.legs[0].context.projectedMean);
 const weaker=P.rank({sport:'nfl',gameId:g.id,candidates:[{...base,coachingSignal:signal,coachingWeight:.25}]});assert.ok(weaker.legs[0].context.projectedMean>b.legs[0].context.projectedMean);
 assert.equal(P.coachingTrial({...base,coachingSignal:{defense:{halftime:{recYds:{before:10,after:5,games:2,matchedN:40}}}}},'nfl',b.legs[0].context),null);
 const board=A.archive('nfl',g,b,now);assert.equal(board.legs[0].coachingTrial.policy,'coaching-adjustments-shadow-v1');
 assert.equal(board.legs[0].coachingEvidence.defense.games,4);
});

 test('Coaching weights adapt up or down without a promotion gate, default to one',()=>{
 const report={policy:'coaching-adjustments-shadow-v1',generatedAt:new Date(now-1000).toISOString(),groups:{'priced|recYds':{games:1,gameWeightedDelta:-5,baselineMAE:10},'priced|receptions':{games:1,gameWeightedDelta:1,baselineMAE:2}}};
 assert.ok(A.coachingWeight(report,'recYds',false,now)>1);assert.ok(A.coachingWeight(report,'receptions',false,now)<1);assert.equal(A.coachingWeight(report,'passYds',false,now),1);assert.equal(A.coachingWeight(report,'recYds',true,now),1);assert.equal(A.coachingWeight(report,'recYds',false,now-2000),1);
 });


test('Phase 10 closes the NFL defensive feedback loop from archived forecast to next live projection',()=>{
 const base={gameId:g.id,playerId:'p',teamId:'1',name:'Player',position:'WR',metric:'recYds',threshold:50,direction:'over',label:'50+ receiving yards',hit:10,sample:10,recentHit:5,recentSample:5,matchupInputs:{values:Array(10).fill(80),workloads:Array(10).fill(8),opponentAllowed:140,opponentBaseline:140,opponentGames:10,available:true},coachingSignal:{defense:{halftime:{recYds:{before:10,after:5,games:4,matchedN:40}}}}};
 const initial=A.tacticalWeightSnapshot({},base.metric,false,now);
 assert.equal(Object.keys(initial.weights).length,9);assert.ok(Object.values(initial.weights).every(w=>w===1));
 const rank=s=>P.rank({sport:'nfl',gameId:g.id,candidates:[{...base,tacticalWeights:s.weights,tacticalWeightEvidence:s.evidence}]});
 const board=A.archive('nfl',g,rank(initial),now),leg=board.legs[0],later=Date.parse(g.date)+4*3600000;
 assert.deepEqual(leg.defensiveAdaptive.weights,initial.weights);assert.equal(leg.coachingTrial.active,true);
 const result=actual=>({id:board.id,sport:'nfl',gameId:g.id,source:'https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event='+g.id,observedAt:new Date(later).toISOString(),legs:[{key:leg.key,status:'hit',actual,marketSettlement:false}]});
 const good=A.coverageTrialReport([board],[result(leg.coachingTrial.combinedMean)],later,'coachingTrial'),bad=A.coverageTrialReport([board],[result(leg.coachingTrial.withoutMean)],later,'coachingTrial');
 const up=A.tacticalWeightSnapshot({coachingTrial:good},base.metric,false,later),down=A.tacticalWeightSnapshot({coachingTrial:bad},base.metric,false,later);
 assert.ok(up.weights.coachingTrial>1);assert.ok(down.weights.coachingTrial<1);
 assert.equal(down.evidence.coachingTrial.games,1);assert.equal(down.evidence.coachingTrial.method,'leave-one-factor-out');
 assert.ok(rank(down).legs[0].context.projectedMean>leg.context.projectedMean);
 assert.ok(rank(up).legs[0].context.projectedMean<leg.context.projectedMean);
 assert.equal(A.tacticalWeightSnapshot({coachingTrial:good},base.metric,true,later).weights.coachingTrial,1);
 assert.equal(A.tacticalWeightSnapshot({coachingTrial:good},base.metric,false,now).weights.coachingTrial,1);
 assert.equal(A.coverageTrialReport([board],[{...result(80),source:'wrong'}],later,'coachingTrial').groups['priced|recYds'].graded,0);
 const next={...g,id:'next',date:new Date(later+7*86400000).toISOString()};const nextRank=P.rank({sport:'nfl',gameId:next.id,candidates:[{...base,gameId:next.id,tacticalWeights:down.weights,tacticalWeightEvidence:down.evidence}]});
 const nextBoard=A.archive('nfl',next,nextRank,later);assert.equal(nextBoard.legs[0].defensiveAdaptive.weights.coachingTrial,down.weights.coachingTrial);assert.ok(Date.parse(nextBoard.capturedAt)>=Date.parse(down.evidence.coachingTrial.generatedAt));
});


test('NFL offense phase 1 learns workload and game script independently from real-stat settlement records',()=>{
 const p={gameId:g.id,playerId:'p',teamId:'1',name:'Player',position:'WR',metric:'recYds',threshold:50,direction:'over',label:'50+ receiving yards',hit:10,sample:10,recentHit:5,recentSample:5,matchupInputs:{values:Array(10).fill(80),workloads:[10,10,10,10,10,6,6,6,6,6],opponentAllowed:140,opponentBaseline:140,opponentGames:10,available:true,margin:-10}};
 const start=A.tacticalWeightSnapshot({},p.metric,false,now,true);
 assert.deepEqual(start.weights,{offensiveWorkloadTrial:1,offensiveScriptTrial:1,offensiveQbEfficiencyTrial:1,offensiveRbEfficiencyTrial:1,offensiveWrEfficiencyTrial:1,offensiveWrShareTrial:1,offensiveTeEfficiencyTrial:1,offensiveTeShareTrial:1,offensiveTeParticipationTrial:1,offensiveTeHistoricalRoleTrial:1,offensiveLinePassTrial:1,offensiveLineRunTrial:1,offensiveSchemeTrial:1,offensiveRouteFamilyTrial:1,offensiveFullRouteTrial:1});
 const rank=s=>P.rank({sport:'nfl',gameId:g.id,candidates:[{...p,offensiveWeights:s.weights,offensiveWeightEvidence:s.evidence}]});
 const first=A.archive('nfl',g,rank(start),now),leg=first.legs[0],later=Date.parse(g.date)+4*3600000;
 assert.ok(leg.offensiveWorkloadTrial.active);assert.ok(leg.offensiveScriptTrial.active);
 assert.equal(leg.offensiveAdaptive.weights.offensiveWorkloadTrial,1);
 const result=actual=>({id:first.id,sport:'nfl',gameId:g.id,source:'https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event='+g.id,observedAt:new Date(later).toISOString(),legs:[{key:leg.key,status:'hit',actual,marketSettlement:false}]});
 const field='offensiveWorkloadTrial',t=leg[field],good=A.coverageTrialReport([first],[result(t.combinedMean)],later,field),bad=A.coverageTrialReport([first],[result(t.withoutMean)],later,field);
 const up=A.tacticalWeightSnapshot({[field]:good},p.metric,false,later,true),down=A.tacticalWeightSnapshot({[field]:bad},p.metric,false,later,true);
 assert.ok(up.weights[field]>1);assert.ok(down.weights[field]<1);
 assert.ok(rank(up).legs[0].context.projectedMean>leg.context.projectedMean);
 assert.ok(rank(down).legs[0].context.projectedMean<leg.context.projectedMean);
 assert.equal(up.weights.offensiveScriptTrial,1);
 assert.equal(A.tacticalWeightSnapshot({[field]:good},p.metric,true,later,true).weights[field],1);
 assert.equal(A.tacticalWeightSnapshot({[field]:good},p.metric,false,now,true).weights[field],1);
 assert.equal(Object.keys(A.tacticalWeightSnapshot({},p.metric,false,now).weights).length,9);
 const nba=P.evaluate(p,'nba'),nbaWeighted=P.evaluate({...p,offensiveWeights:up.weights},'nba');
 assert.deepEqual(nba,nbaWeighted);assert.deepEqual(nba.offensiveTrials,{});
 const neutral=P.evaluate({...p,matchupInputs:{...p.matchupInputs,margin:0,workloads:Array(10).fill(8)}},'nfl');
 assert.deepEqual(neutral.offensiveTrials,{});
});

test('NFL offense phase 2 learns QB efficiency without counting extra pass attempts or fabricating timing',()=>{
 const games=Array.from({length:10},(_,i)=>({gameId:String(i+1),value:i<5?270:210,opportunities:30}));
 const p={gameId:g.id,playerId:'q',teamId:'1',name:'QB',position:'QB',metric:'passYds',threshold:180,direction:'over',label:'180+ passing yards',hit:10,sample:10,recentHit:5,recentSample:5,matchupInputs:{values:games.map(x=>x.value),workloads:games.map(x=>x.opportunities),qbEfficiencyGames:games,opponentAllowed:250,opponentBaseline:250,opponentGames:10,available:true,margin:0}};
 const field='offensiveQbEfficiencyTrial',initial=A.tacticalWeightSnapshot({},p.metric,false,now,true),rank=s=>P.rank({sport:'nfl',gameId:g.id,candidates:[{...p,offensiveWeights:s.weights,offensiveWeightEvidence:s.evidence}]});
 const board=A.archive('nfl',g,rank(initial),now),leg=board.legs[0],trial=leg[field];assert.ok(trial.active);assert.equal(trial.evidence.baseline,8);assert.equal(trial.evidence.latest,9);assert.equal(leg.context.workload,0);assert.ok(trial.combinedMean>trial.withoutMean);
 const later=Date.parse(g.date)+4*3600000,result=actual=>({id:board.id,sport:'nfl',gameId:g.id,source:'https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event='+g.id,observedAt:new Date(later).toISOString(),legs:[{key:leg.key,status:'hit',actual,marketSettlement:false}]});
 const snapshot=actual=>A.tacticalWeightSnapshot({[field]:A.coverageTrialReport([board],[result(actual)],later,field)},p.metric,false,later,true),up=snapshot(trial.combinedMean),down=snapshot(trial.withoutMean);
 assert.ok(up.weights[field]>1);assert.ok(down.weights[field]<1);assert.ok(rank(up).legs[0].context.projectedMean>leg.context.projectedMean);assert.ok(rank(down).legs[0].context.projectedMean<leg.context.projectedMean);
 assert.equal(up.weights.offensiveWorkloadTrial,1);assert.equal(P.qbEfficiency(p,'nba'),null);
 const bad=rows=>P.qbEfficiency({...p,matchupInputs:{...p.matchupInputs,qbEfficiencyGames:rows}},'nfl');
 assert.equal(bad(games.slice(0,5)),null);assert.equal(bad(games.map((x,i)=>i===0?{...x,opportunities:null}:x)),null);assert.equal(bad(games.map(x=>({...x,gameId:'duplicate'}))),null);
 assert.equal(P.qbEfficiency({...p,metric:'passCmp'},'nfl'),null);
 assert.equal(P.qbEfficiency({...p,position:'WR'},'nfl'),null);
});

test('NFL offense phase 4 learns RB efficiency independently by metric and preserves workload and defense',()=>{
 const rows=Array.from({length:10},(_,i)=>({gameId:String(i+1),value:i<5?100:60,opportunities:20}));
 const p={gameId:g.id,playerId:'rb',teamId:'1',name:'RB',position:'RB',metric:'rushYds',threshold:50,direction:'over',label:'50+ rushing yards',hit:10,sample:10,recentHit:5,recentSample:5,matchupInputs:{values:rows.map(x=>x.value),workloads:rows.map(x=>x.opportunities),rbEfficiencyGames:rows,opponentAllowed:100,opponentBaseline:100,opponentGames:10,available:true,margin:0}};
 const field='offensiveRbEfficiencyTrial',initial=A.tacticalWeightSnapshot({},p.metric,false,now,true),rank=s=>P.rank({sport:'nfl',gameId:g.id,candidates:[{...p,offensiveWeights:s.weights,offensiveWeightEvidence:s.evidence}]});
 const board=A.archive('nfl',g,rank(initial),now),leg=board.legs[0],trial=leg[field];
 assert.ok(trial.active);assert.equal(trial.evidence.baseline,4);assert.equal(trial.evidence.latest,5);assert.equal(leg.context.workload,0);assert.equal(leg.offensiveAdaptive.weights[field],1);assert.ok(trial.combinedMean>trial.withoutMean);
 const later=Date.parse(g.date)+4*3600000,result=actual=>({id:board.id,sport:'nfl',gameId:g.id,source:'https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event='+g.id,observedAt:new Date(later).toISOString(),legs:[{key:leg.key,status:'hit',actual,marketSettlement:false}]});
 const report=actual=>A.coverageTrialReport([board],[result(actual)],later,field),snapshot=actual=>A.tacticalWeightSnapshot({[field]:report(actual)},p.metric,false,later,true),up=snapshot(trial.combinedMean),down=snapshot(trial.withoutMean);
 assert.ok(up.weights[field]>1);assert.ok(down.weights[field]<1);assert.ok(rank(up).legs[0].context.projectedMean>leg.context.projectedMean);assert.ok(rank(down).legs[0].context.projectedMean<leg.context.projectedMean);assert.equal(up.weights.offensiveWorkloadTrial,1);assert.equal(up.weights.offensiveQbEfficiencyTrial,1);
 assert.equal(A.tacticalWeightSnapshot({[field]:report(trial.combinedMean)},'receptions',false,later,true).weights[field],1);
 const testRows=(metric,rr,position='RB',sport='nfl')=>P.rbEfficiency({...p,position,metric,matchupInputs:{...p.matchupInputs,rbEfficiencyGames:rr}},sport);
 const targets=rows.map((r,i)=>({...r,opportunities:5,value:i<5?4:2}));assert.equal(testRows('receptions',targets).latest,.8);assert.equal(testRows('recYds',targets).opportunity,'targets');
 assert.equal(testRows('receptions',rows),null);assert.equal(testRows('rushYds',rows.map((r,i)=>i===0?{...r,opportunities:null}:r)),null);assert.equal(testRows('rushYds',rows.map(r=>({...r,gameId:'duplicate'}))),null);assert.equal(testRows('rushYds',rows,'WR'),null);assert.equal(testRows('rushYds',rows,'RB','nba'),null);
 const zero=rows.map((r,i)=>i===0?{...r,value:0,opportunities:0}:r);assert.ok(testRows('rushYds',zero));
});

test('NFL offense phase 3 learns receiver efficiency and matched target share without duplicating workload',()=>{
 const rows=Array.from({length:10},(_,i)=>({gameId:String(i+1),value:i<5?100:60,opportunities:10}));
 const p={gameId:g.id,playerId:'wr',teamId:'1',name:'WR',position:'WR',metric:'recYds',threshold:50,direction:'over',label:'50+ receiving yards',hit:10,sample:10,recentHit:5,recentSample:5,receivingRole:{rank:1,shareTrend:{baselineShare:100/250,recentShare:50/100,games:10,recentOwn:50,priorOwn:50,recentTotal:100,priorTotal:150}},matchupInputs:{values:rows.map(x=>x.value),workloads:rows.map(x=>x.opportunities),wrEfficiencyGames:rows,opponentAllowed:100,opponentBaseline:100,opponentGames:10,available:true,margin:0}};
 const initial=A.tacticalWeightSnapshot({},p.metric,false,now,true),rank=s=>P.rank({sport:'nfl',gameId:g.id,candidates:[{...p,offensiveWeights:s.weights,offensiveWeightEvidence:s.evidence}]});
 const board=A.archive('nfl',g,rank(initial),now),leg=board.legs[0],eff='offensiveWrEfficiencyTrial',share='offensiveWrShareTrial';
 assert.ok(leg[eff].active);assert.ok(leg[share].active);assert.equal(leg[eff].evidence.baseline,8);assert.equal(leg[eff].evidence.latest,10);assert.equal(leg.context.workload,0);assert.equal(leg[share].evidence.baselineShare,.4);assert.ok(leg[share].combinedMean>leg[share].withoutMean);
 assert.equal(leg.context.projectedMean,P.evaluate({...p,receivingRole:null},'nfl').projectedMean);
 const later=Date.parse(g.date)+4*3600000,result=actual=>({id:board.id,sport:'nfl',gameId:g.id,source:'https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event='+g.id,observedAt:new Date(later).toISOString(),legs:[{key:leg.key,status:'hit',actual,marketSettlement:false}]});
 for(const field of [eff,share]){
  const snapshot=actual=>A.tacticalWeightSnapshot({[field]:A.coverageTrialReport([board],[result(actual)],later,field)},p.metric,false,later,true),up=snapshot(leg[field].combinedMean),down=snapshot(leg[field].withoutMean);
  assert.ok(up.weights[field]>1);assert.ok(down.weights[field]<1);assert.ok(rank(up).legs[0].context.projectedMean>leg.context.projectedMean);assert.ok(rank(down).legs[0].context.projectedMean<leg.context.projectedMean);assert.equal(up.weights.offensiveRbEfficiencyTrial,1);
 }
 assert.equal(P.wrEfficiency({...p,position:'TE'},'nfl'),null);assert.equal(P.wrEfficiency(p,'nba'),null);assert.equal(P.wrShare({...p,receivingRole:{shareTrend:{...p.receivingRole.shareTrend,recentOwn:49}}},'nfl'),null);
 const broken=rows.map((r,i)=>i===0?{...r,opportunities:null}:r);assert.equal(P.wrEfficiency({...p,matchupInputs:{...p.matchupInputs,wrEfficiencyGames:broken}},'nfl'),null);
 const catches=rows.map((r,i)=>({...r,value:i<5?8:6}));assert.equal(P.wrEfficiency({...p,metric:'receptions',matchupInputs:{...p.matchupInputs,wrEfficiencyGames:catches}},'nfl').latest,.8);
});

test('NFL offense phase 5 learns TE receiving efficiency and opportunity share independently',()=>{
 const rows=Array.from({length:10},(_,i)=>({gameId:String(i+1),value:i<5?80:48,opportunities:8}));
 const p={gameId:g.id,playerId:'te',teamId:'1',name:'TE',position:'TE',metric:'recYds',threshold:40,direction:'over',label:'40+ receiving yards',hit:10,sample:10,recentHit:5,recentSample:5,matchupInputs:{values:rows.map(x=>x.value),workloads:rows.map(x=>x.opportunities),teEfficiencyGames:rows,teOpportunityShare:{baselineShare:80/350,recentShare:40/150,games:10,recentOwn:40,priorOwn:40,recentTotal:150,priorTotal:200,denominator:'team pass attempts'},opponentAllowed:80,opponentBaseline:80,opponentGames:10,available:true,margin:0}};
 const initial=A.tacticalWeightSnapshot({},p.metric,false,now,true),rank=s=>P.rank({sport:'nfl',gameId:g.id,candidates:[{...p,offensiveWeights:s.weights,offensiveWeightEvidence:s.evidence}]});
 const board=A.archive('nfl',g,rank(initial),now),leg=board.legs[0],eff='offensiveTeEfficiencyTrial',share='offensiveTeShareTrial';
 assert.ok(leg[eff].active);assert.ok(leg[share].active);assert.equal(leg[eff].evidence.baseline,8);assert.equal(leg[eff].evidence.latest,10);assert.equal(leg.context.workload,0);
 assert.equal(leg.context.projectedMean,P.evaluate({...p,matchupInputs:{...p.matchupInputs,teOpportunityShare:null}},'nfl').projectedMean);
 const later=Date.parse(g.date)+4*3600000,result=actual=>({id:board.id,sport:'nfl',gameId:g.id,source:'https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event='+g.id,observedAt:new Date(later).toISOString(),legs:[{key:leg.key,status:'hit',actual,marketSettlement:false}]});
 for(const field of [eff,share]){
  const snapshot=actual=>A.tacticalWeightSnapshot({[field]:A.coverageTrialReport([board],[result(actual)],later,field)},p.metric,false,later,true),up=snapshot(leg[field].combinedMean),down=snapshot(leg[field].withoutMean);
  assert.ok(up.weights[field]>1);assert.ok(down.weights[field]<1);assert.ok(rank(up).legs[0].context.projectedMean>leg.context.projectedMean);assert.ok(rank(down).legs[0].context.projectedMean<leg.context.projectedMean);assert.equal(up.weights.offensiveWrEfficiencyTrial,1);
 }
 assert.equal(P.teEfficiency({...p,position:'WR'},'nfl'),null);assert.equal(P.teEfficiency(p,'nba'),null);assert.equal(P.teShare({...p,matchupInputs:{...p.matchupInputs,teOpportunityShare:{...p.matchupInputs.teOpportunityShare,denominator:'routes'}}},'nfl'),null);
 const broken=rows.map((r,i)=>i===0?{...r,opportunities:null}:r);assert.equal(P.teEfficiency({...p,matchupInputs:{...p.matchupInputs,teEfficiencyGames:broken}},'nfl'),null);
 const catches=rows.map((r,i)=>({...r,value:i<5?6:4}));assert.equal(P.teEfficiency({...p,metric:'receptions',matchupInputs:{...p.matchupInputs,teEfficiencyGames:catches}},'nfl').latest,.75);
});

test('expanded phase 5 learns measured TE snap participation without double counting workload',()=>{
 const p={gameId:g.id,playerId:'te',teamId:'1',name:'TE',position:'TE',metric:'recYds',threshold:40,direction:'over',label:'40+ receiving yards',hit:10,sample:10,recentHit:5,recentSample:5,matchupInputs:{values:Array(10).fill(70),workloads:Array(10).fill(8),opponentAllowed:80,opponentBaseline:80,opponentGames:10,available:true,margin:0},tacticalEvidence:{own:{offensiveParticipation:{te:{games:5,recentGames:2,priorGames:3,recentShare:.8,priorShare:.4,baselineShare:.56,totalSnaps:168,source:'PFR snap counts via nflverse'}}}}};
 const field='offensiveTeParticipationTrial',initial=A.tacticalWeightSnapshot({},p.metric,false,now,true),rank=s=>P.rank({sport:'nfl',gameId:g.id,candidates:[{...p,offensiveWeights:s.weights,offensiveWeightEvidence:s.evidence}]});
 const board=A.archive('nfl',g,rank(initial),now),leg=board.legs[0],trial=leg[field];assert.ok(trial.active);assert.equal(leg.context.workload,0);assert.equal(leg.context.projectedMean,P.evaluate({...p,tacticalEvidence:null},'nfl').projectedMean);assert.ok(trial.combinedMean>trial.withoutMean);
 const later=Date.parse(g.date)+4*3600000,result=actual=>({id:board.id,sport:'nfl',gameId:g.id,source:'https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event='+g.id,observedAt:new Date(later).toISOString(),legs:[{key:leg.key,status:'hit',actual,marketSettlement:false}]});
 const snapshot=actual=>A.tacticalWeightSnapshot({[field]:A.coverageTrialReport([board],[result(actual)],later,field)},p.metric,false,later,true),up=snapshot(trial.combinedMean),down=snapshot(trial.withoutMean);
 assert.ok(up.weights[field]>1);assert.ok(down.weights[field]<1);assert.ok(rank(up).legs[0].context.projectedMean>leg.context.projectedMean);assert.ok(rank(down).legs[0].context.projectedMean<leg.context.projectedMean);assert.equal(up.weights.offensiveTeShareTrial,1);
 assert.equal(P.teParticipation({...p,position:'WR'},'nfl'),null);assert.equal(P.teParticipation(p,'nba'),null);assert.equal(P.teParticipation({...p,tacticalEvidence:null},'nfl'),null);
});

test('hybrid TE prior role is bounded, discounted and learns from verified results',()=>{
 const current={games:5,recentGames:2,priorGames:3,recentShare:.6,priorShare:.6,baselineShare:.6,totalSnaps:180,source:'PFR snap counts via nflverse'};
 const prior={team:'BAL',currentTeam:'BAL',season:2025,teamChanged:false,coachingContinuity:'verified_same',dropbackPresence:.8,runPresence:.4,overallPresence:.6,dropbacks:150,runs:150,chartedPlays:300,eligiblePlays:300,games:10,currentSnapShare:.6,usageDrift:0,schemeDrift:{dropbackRate:.05,playActionRate:.05},source:'Prior nflverse participation and current PFR snaps / FTN charting'};
 const p={gameId:g.id,date:g.date,playerId:'te',teamId:'1',name:'TE',position:'TE',depthVerified:true,metric:'recYds',threshold:40,direction:'over',label:'40+ receiving yards',hit:10,sample:10,recentHit:5,recentSample:5,matchupInputs:{values:Array(10).fill(70),workloads:Array(10).fill(8),opponentAllowed:80,opponentBaseline:80,opponentGames:10,available:true,margin:0},tacticalEvidence:{own:{team:'BAL',offensiveParticipation:{te:current},historicalTeParticipation:{te:prior}}}};
 const q=(h=prior,s=current)=>({...p,tacticalEvidence:{own:{team:'BAL',offensiveParticipation:{te:s},historicalTeParticipation:{te:h}}}});
 const normal=P.teHistoricalRole(p,'nfl');assert.ok(normal.nominal>0&&normal.nominal<=.015);
 assert.ok(P.teHistoricalRole(q({...prior,team:'CHI',teamChanged:true}),'nfl').nominal<normal.nominal);
 assert.ok(P.teHistoricalRole(q({...prior,coachingContinuity:'changed'}),'nfl').nominal<normal.nominal);
 assert.ok(P.teHistoricalRole(q({...prior,coachingContinuity:'unknown'}),'nfl').nominal<normal.nominal);
 assert.ok(P.teHistoricalRole(q({...prior,schemeDrift:{dropbackRate:.4}}),'nfl').nominal<normal.nominal);
 assert.ok(P.teHistoricalRole(q({...prior,currentSnapShare:.3,usageDrift:.3},{...current,recentShare:.3,priorShare:.3,baselineShare:.3}),'nfl').nominal<normal.nominal);
 assert.equal(P.teHistoricalRole(q(prior,{...current,dropbackPresence:{rate:.8}}),'nfl'),null);
 assert.equal(P.teHistoricalRole({...p,promoted:true},'nfl'),null);assert.equal(P.teHistoricalRole({...p,questionableThisWeek:true},'nfl'),null);assert.equal(P.teHistoricalRole({...p,depthVerified:false},'nfl'),null);assert.equal(P.teHistoricalRole(p,'nba'),null);
 const field='offensiveTeHistoricalRoleTrial',initial=A.tacticalWeightSnapshot({},p.metric,false,now,true),rank=s=>P.rank({sport:'nfl',gameId:g.id,candidates:[{...p,offensiveWeights:s.weights,offensiveWeightEvidence:s.evidence}]});
 const board=A.archive('nfl',g,rank(initial),now),leg=board.legs[0],trial=leg[field];assert.ok(trial.active);assert.ok(trial.combinedMean>trial.withoutMean);
 const later=Date.parse(g.date)+4*3600000,result=actual=>({id:board.id,sport:'nfl',gameId:g.id,source:'https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event='+g.id,observedAt:new Date(later).toISOString(),legs:[{key:leg.key,status:'hit',actual,marketSettlement:false}]});
 const snapshot=actual=>A.tacticalWeightSnapshot({[field]:A.coverageTrialReport([board],[result(actual)],later,field)},p.metric,false,later,true),up=snapshot(trial.combinedMean),down=snapshot(trial.withoutMean);
 assert.ok(up.weights[field]>1);assert.ok(down.weights[field]<1);assert.ok(rank(up).legs[0].context.projectedMean>leg.context.projectedMean);assert.ok(rank(down).legs[0].context.projectedMean<leg.context.projectedMean);assert.equal(up.weights.offensiveTeParticipationTrial,1);
});

test('phase 6 projects five distinct line roles and learns pass/run associations separately',()=>{
 const F=require('./defender-matchups.cjs'),slots=['LT','LG','C','RG','RT'],depth=slots.map((slot,i)=>({slot,id:String(i+1),name:'Lineman '+i,rank:1})),at=new Date(now).toISOString();
 const games=Array.from({length:5},(_,i)=>({gameId:'line'+i,shares:Object.fromEntries(depth.map(x=>[x.id,i<2?.95:.4])),passN:40,nonSackN:i<2?39:30,runN:20,runYards:i<2?120:60}));
 const evidence={observedAt:at,own:{offensiveLine:{games,source:'PFR snap counts, nflverse PBP and FTN weekly charting'}}},own={reported:true,statusFetchedAt:at,defensiveDepth:depth,players:[]};
 const line=F.offensiveLine(own,evidence,now,g.date);assert.equal(line.status,'projected_five');assert.equal(line.projected.length,5);
 assert.equal(F.offensiveLine({...own,players:[{id:'1',status:'Questionable'}]},evidence,now,g.date).status,'unresolved_line');
 assert.equal(F.offensiveLine({...own,defensiveDepth:depth.slice(1)},evidence,now,g.date).status,'unresolved_line');
 assert.equal(F.offensiveLine({...own,defensiveDepth:depth.map((x,i)=>i===1?{...x,id:'1'}:x)},evidence,now,g.date).status,'unresolved_line');
 const replacement=F.offensiveLine({...own,players:[{id:'1',status:'Out'}],defensiveDepth:[...depth,{slot:'LT',id:'6',name:'Backup',rank:2}]},evidence,now,g.date);assert.equal(replacement.changes[0].replacement,'6');
 assert.equal(F.offensiveLine(own,evidence,now+2*3600000,g.date),null);
 const p={gameId:g.id,playerId:'qb',teamId:'1',name:'QB',position:'QB',metric:'passYds',threshold:180,direction:'over',label:'180+ passing yards',hit:10,sample:10,recentHit:5,recentSample:5,offensiveLine:line,matchupInputs:{values:Array(10).fill(250),workloads:Array(10).fill(30),opponentAllowed:250,opponentBaseline:250,opponentGames:10,available:true,margin:0}};
 const form=P.offensiveLineForm(p,'nfl');assert.ok(form.nominal>0);assert.equal(form.field,'offensiveLinePassTrial');
 assert.equal(P.offensiveLineForm({...p,offensiveLine:replacement},'nfl'),null);assert.equal(P.offensiveLineForm(p,'nba'),null);
 assert.equal(P.offensiveLineForm({...p,position:'WR',metric:'recYds'},'nfl').field,'offensiveLinePassTrial');
 assert.equal(P.offensiveLineForm({...p,position:'RB',metric:'rushYds'},'nfl').field,'offensiveLineRunTrial');
 const field=form.field,initial=A.tacticalWeightSnapshot({},p.metric,false,now,true),rank=s=>P.rank({sport:'nfl',gameId:g.id,candidates:[{...p,offensiveWeights:s.weights,offensiveWeightEvidence:s.evidence}]});
 const board=A.archive('nfl',g,rank(initial),now),leg=board.legs[0],trial=leg[field];assert.ok(trial.active);assert.ok(trial.combinedMean>trial.withoutMean);
 const later=Date.parse(g.date)+4*3600000,result=actual=>({id:board.id,sport:'nfl',gameId:g.id,source:'https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event='+g.id,observedAt:new Date(later).toISOString(),legs:[{key:leg.key,status:'hit',actual,marketSettlement:false}]});
 const snapshot=actual=>A.tacticalWeightSnapshot({[field]:A.coverageTrialReport([board],[result(actual)],later,field)},p.metric,false,later,true),up=snapshot(trial.combinedMean),down=snapshot(trial.withoutMean);
 assert.ok(up.weights[field]>1);assert.ok(down.weights[field]<1);assert.ok(rank(up).legs[0].context.projectedMean>leg.context.projectedMean);assert.ok(rank(down).legs[0].context.projectedMean<leg.context.projectedMean);assert.equal(up.weights.offensiveLineRunTrial,1);
});

test('phase 7 learns one own-offense scheme contrast without stacking related flags',()=>{
 const q={condition:'motion',baseline:8,projected:9.2,baselineRate:.5,recentRate:.8,onMean:10,offMean:6,knownN:100,eligibleN:100,recentN:40,priorN:60,onN:50,offN:50,games:5,recentGames:2,priorGames:3,source:'nflverse PBP / FTN weekly charting / optional current participation'};
 const p={gameId:g.id,playerId:'qb',teamId:'1',name:'QB',position:'QB',depthVerified:true,metric:'passYds',threshold:180,direction:'over',label:'180+ passing yards',hit:10,sample:10,recentHit:5,recentSample:5,matchupInputs:{values:Array(10).fill(250),workloads:Array(10).fill(30),opponentAllowed:250,opponentBaseline:250,opponentGames:10,available:true,margin:0},tacticalEvidence:{own:{offensiveScheme:{qb:{passYds:{motion:q,shotgun:{...q,condition:'shotgun',recentRate:.6,projected:8.4}}}}}}};
 const form=P.offensiveSchemeForm(p,'nfl');assert.equal(form.condition,'motion');assert.ok(form.nominal>0);
 assert.equal(P.offensiveSchemeForm(p,'nba'),null);assert.equal(P.offensiveSchemeForm({...p,questionableThisWeek:true},'nfl'),null);
 assert.equal(P.offensiveSchemeForm({...p,tacticalEvidence:{own:{offensiveScheme:{qb:{passYds:{motion:{...q,eligibleN:150}}}}}}},'nfl'),null);
 const qbRows=Array.from({length:10},(_,i)=>({gameId:String(i),opportunities:30,value:250}));
 const paired={...p,matchupInputs:{...p.matchupInputs,qbEfficiencyGames:qbRows}};
 assert.ok(Math.abs(P.evaluate(paired,'nfl').projectedMean-P.evaluate({...paired,tacticalEvidence:null},'nfl').projectedMean)<1e-9);
 const field='offensiveSchemeTrial',initial=A.tacticalWeightSnapshot({},p.metric,false,now,true),rank=s=>P.rank({sport:'nfl',gameId:g.id,candidates:[{...p,offensiveWeights:s.weights,offensiveWeightEvidence:s.evidence}]});
 const board=A.archive('nfl',g,rank(initial),now),leg=board.legs[0],trial=leg[field];assert.ok(trial.active);assert.ok(trial.combinedMean>trial.withoutMean);
 const later=Date.parse(g.date)+4*3600000,result=actual=>({id:board.id,sport:'nfl',gameId:g.id,source:'https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event='+g.id,observedAt:new Date(later).toISOString(),legs:[{key:leg.key,status:'hit',actual,marketSettlement:false}]});
 const snapshot=actual=>A.tacticalWeightSnapshot({[field]:A.coverageTrialReport([board],[result(actual)],later,field)},p.metric,false,later,true),up=snapshot(trial.combinedMean),down=snapshot(trial.withoutMean);
 assert.ok(up.weights[field]>1);assert.ok(down.weights[field]<1);assert.ok(rank(up).legs[0].context.projectedMean>leg.context.projectedMean);assert.ok(rank(down).legs[0].context.projectedMean<leg.context.projectedMean);assert.equal(up.weights.offensiveLinePassTrial,1);
});

test('expanded phase 7 learns estimated primary-route families separately from measured scheme',()=>{
 const q={season:2025,team:'BAL',qbId:'qb',playerId:'qb',metric:'passYds',historyN:100,historyGames:10,coachingContinuity:'verified_same',families:{vertical:{mean:10,n:50,games:5},settle:{mean:6,n:50,games:5}},recent:{n:40,eligible:40,games:2,direct:0,mix:{vertical:.8,settle:.2},yield:9.2},prior:{n:60,eligible:60,games:3,direct:0,mix:{vertical:.3,settle:.7},yield:7.2},baseline:8,projected:9.2,source:'nflverse prior primary-route tags / current PBP and FTN'};
 const p={gameId:g.id,date:g.date,playerId:'qb',teamId:'1',name:'QB',position:'QB',depthVerified:true,metric:'passYds',threshold:180,direction:'over',label:'180+ passing yards',hit:10,sample:10,recentHit:5,recentSample:5,matchupInputs:{values:Array(10).fill(250),workloads:Array(10).fill(30),opponentAllowed:250,opponentBaseline:250,opponentGames:10,available:true,margin:0},hybridRouteSignal:q};
 const form=P.offensiveRouteForm(p,'nfl');assert.ok(form.nominal>0&&form.nominal<=.015);
 assert.ok(P.offensiveRouteForm({...p,hybridRouteSignal:{...q,coachingContinuity:'changed'}},'nfl').nominal<form.nominal);
 assert.ok(P.offensiveRouteForm({...p,hybridRouteSignal:{...q,recent:{...q.recent,direct:40},prior:{...q.prior,direct:60}}},'nfl').nominal>form.nominal);
 assert.equal(P.offensiveRouteForm({...p,hybridRouteSignal:{...q,qbId:'other'}},'nfl'),null);
 assert.equal(P.offensiveRouteForm({...p,hybridRouteSignal:{...q,recent:{...q.recent,eligible:60}}},'nfl'),null);
 assert.equal(P.offensiveRouteForm({...p,questionableThisWeek:true},'nfl'),null);assert.equal(P.offensiveRouteForm(p,'nba'),null);
 const qbRows=Array.from({length:10},(_,i)=>({gameId:String(i),opportunities:30,value:250})),paired={...p,matchupInputs:{...p.matchupInputs,qbEfficiencyGames:qbRows}};
 assert.ok(Math.abs(P.evaluate(paired,'nfl').projectedMean-P.evaluate({...paired,hybridRouteSignal:null},'nfl').projectedMean)<1e-9);
 const field='offensiveRouteFamilyTrial',initial=A.tacticalWeightSnapshot({},p.metric,false,now,true),rank=s=>P.rank({sport:'nfl',gameId:g.id,candidates:[{...p,offensiveWeights:s.weights,offensiveWeightEvidence:s.evidence}]});
 const board=A.archive('nfl',g,rank(initial),now),leg=board.legs[0],trial=leg[field];assert.ok(trial.active);assert.ok(trial.combinedMean>trial.withoutMean);
 const later=Date.parse(g.date)+4*3600000,result=actual=>({id:board.id,sport:'nfl',gameId:g.id,source:'https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event='+g.id,observedAt:new Date(later).toISOString(),legs:[{key:leg.key,status:'hit',actual,marketSettlement:false}]});
 const snapshot=actual=>A.tacticalWeightSnapshot({[field]:A.coverageTrialReport([board],[result(actual)],later,field)},p.metric,false,later,true),up=snapshot(trial.combinedMean),down=snapshot(trial.withoutMean);
 assert.ok(up.weights[field]>1);assert.ok(down.weights[field]<1);assert.ok(rank(up).legs[0].context.projectedMean>leg.context.projectedMean);assert.ok(rank(down).legs[0].context.projectedMean<leg.context.projectedMean);assert.equal(up.weights.offensiveSchemeTrial,1);
});

test('authorized full-route concept takes precedence and learns independently',()=>{
 const q={concept:'Mesh',provider:'Synthetic test provider',qbId:'qb',playerId:'qb',metric:'passYds',baseline:8,projected:9.2,baselineRate:.5,recentRate:.8,onMean:10,offMean:6,knownN:100,eligibleN:100,recentN:40,priorN:60,onN:50,offN:50,games:5,source:'authorized complete-route charting'};
 const p={gameId:g.id,date:g.date,playerId:'qb',teamId:'1',name:'QB',position:'QB',depthVerified:true,metric:'passYds',threshold:180,direction:'over',label:'180+ passing yards',hit:10,sample:10,recentHit:5,recentSample:5,matchupInputs:{values:Array(10).fill(250),workloads:Array(10).fill(30),opponentAllowed:250,opponentBaseline:250,opponentGames:10,available:true,margin:0},authorizedRouteSignal:q};
 assert.ok(P.authorizedRouteForm(p,'nfl').nominal>0);assert.equal(P.authorizedRouteForm(p,'nba'),null);
 assert.equal(P.authorizedRouteForm({...p,authorizedRouteSignal:{...q,eligibleN:150}},'nfl'),null);
 assert.equal(P.authorizedRouteForm({...p,authorizedRouteSignal:{...q,qbId:'other'}},'nfl'),null);
 const hybrid={season:2025,team:'BAL',qbId:'qb',playerId:'qb',metric:'passYds',historyN:100,historyGames:10,coachingContinuity:'verified_same',families:{vertical:{mean:10,n:50,games:5},settle:{mean:6,n:50,games:5}},recent:{n:40,eligible:40,games:2,direct:0,mix:{vertical:.8,settle:.2},yield:9.2},prior:{n:60,eligible:60,games:3,direct:0,mix:{vertical:.3,settle:.7},yield:7.2},baseline:8,projected:9.2,source:'nflverse prior primary-route tags / current PBP and FTN'};
 const field='offensiveFullRouteTrial',initial=A.tacticalWeightSnapshot({},p.metric,false,now,true),rank=s=>P.rank({sport:'nfl',gameId:g.id,candidates:[{...p,hybridRouteSignal:hybrid,offensiveWeights:s.weights,offensiveWeightEvidence:s.evidence}]});
 const board=A.archive('nfl',g,rank(initial),now),leg=board.legs[0],trial=leg[field];assert.ok(trial.active);assert.equal(leg.offensiveRouteFamilyTrial,undefined);
 assert.ok(P.evaluate({...p,authorizedRouteSignal:null,hybridRouteSignal:hybrid},'nfl').offensiveTrials.offensiveRouteFamilyTrial.active);
 const later=Date.parse(g.date)+4*3600000,result=actual=>({id:board.id,sport:'nfl',gameId:g.id,source:'https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event='+g.id,observedAt:new Date(later).toISOString(),legs:[{key:leg.key,status:'hit',actual,marketSettlement:false}]});
 const snapshot=actual=>A.tacticalWeightSnapshot({[field]:A.coverageTrialReport([board],[result(actual)],later,field)},p.metric,false,later,true),up=snapshot(trial.combinedMean),down=snapshot(trial.withoutMean);
 assert.ok(up.weights[field]>1);assert.ok(down.weights[field]<1);assert.ok(rank(up).legs[0].context.projectedMean>leg.context.projectedMean);assert.equal(up.weights.offensiveRouteFamilyTrial,1);
});

// Phase 10: licensed route readiness is independent of public tactical cache fallback.
test('licensed concepts require fresh successful exact-fixture collection',()=>{
 const R=require('./nfl-tactical-refresh.cjs');
 const observedAt=new Date(now-3600000).toISOString(),fixture={...g,competitors:[{homeAway:'away',team:{id:'1',abbreviation:'ATL'}},{homeAway:'home',team:{id:'2',abbreviation:'SEA'}}]};
 const e={gameId:g.id,kickoff:g.date,awayId:'1',homeId:'2',observedAt,playerTactics:{away:{},home:{}}};
 const cache={routeConfigured:true,generatedAt:observedAt,sources:{'Authorized full-route charting':{state:'provided',validatedPlays:100}}};
 assert.ok(R.valid(fixture,e,now));assert.equal(R.authorizedRouteReady(cache,fixture,e,now),true);
 assert.equal(R.authorizedRouteReady({...cache,routeConfigured:false},fixture,e,now),false);
 assert.equal(R.authorizedRouteReady({...cache,sources:{'Authorized full-route charting':{state:'unavailable'}}},fixture,e,now),false);
 assert.equal(R.authorizedRouteReady({...cache,sources:{'Authorized full-route charting':{state:'provided',validatedPlays:0}}},fixture,e,now),false);
 assert.equal(R.authorizedRouteReady(cache,fixture,{...e,observedAt:new Date(now-7200000).toISOString()},now),false);
 assert.equal(R.authorizedRouteReady(cache,fixture,e,now+6*3600000),false);
 assert.equal(R.authorizedRouteReady(cache,{...fixture,id:'wrong'},e,now),false);
});

test('offense phase 8 uses observed score-state script once, preserves missing-data and NBA behavior',()=>{
 const p={gameId:g.id,playerId:'p',teamId:'1',name:'Player',position:'WR',metric:'recYds',threshold:50,direction:'over',label:'50+ receiving yards',hit:10,sample:10,recentHit:5,recentSample:5,matchupInputs:{values:Array(10).fill(80),workloads:Array(10).fill(8),opponentAllowed:140,opponentBaseline:140,opponentGames:10,available:true,margin:10}};
 const evidence={own:{offensiveTendencies:{closeEarlyPass:{value:.5,n:100},leadingEarlyPass:{value:.65,n:100},trailingEarlyPass:{value:.75,n:100}}},observedAt:new Date(now).toISOString()};
 const baseline=P.evaluate(p,'nfl'),actual=P.evaluate({...p,tacticalEvidence:evidence},'nfl');
 assert.ok(baseline.script<0);assert.ok(actual.script>0);assert.ok(actual.script<=.06);
 assert.equal(actual.offensiveTrials.offensiveScriptTrial.evidence.condition,'leading early');
 assert.equal(actual.offensiveSituationalScript.baselineN,100);
 assert.equal(actual.offensiveTrials.offensiveScriptTrial.withoutMean,baseline.offensiveTrials.offensiveScriptTrial.withoutMean);
 const inadequate={...evidence,own:{offensiveTendencies:{...evidence.own.offensiveTendencies,leadingEarlyPass:{value:.65,n:2}}}};
 assert.deepEqual(P.evaluate({...p,tacticalEvidence:inadequate},'nfl'),baseline);
 assert.deepEqual(P.evaluate({...p,tacticalEvidence:evidence},'nba'),P.evaluate(p,'nba'));
 const rb=P.evaluate({...p,metric:'rushYds',position:'RB',tacticalEvidence:evidence},'nfl');assert.ok(rb.script<0);
 const next=P.evaluate({...p,tacticalEvidence:evidence,offensiveWeights:{offensiveScriptTrial:1.5}},'nfl');assert.ok(next.projectedMean>actual.projectedMean);
});

test('phases 9–10 trace the exact pregame forecast, verified result and later non-neutral archive',()=>{
 const p={gameId:g.id,playerId:'p',teamId:'1',name:'Player',position:'WR',metric:'recYds',threshold:50,direction:'over',label:'50+ receiving yards',hit:10,sample:10,recentHit:5,recentSample:5,matchupInputs:{values:Array(10).fill(80),workloads:[10,10,10,10,10,6,6,6,6,6],opponentAllowed:140,opponentBaseline:140,opponentGames:10,available:true,margin:-10}};
 const field='offensiveWorkloadTrial',rank=(fixture,weights)=>P.rank({sport:'nfl',gameId:fixture.id,candidates:[{...p,gameId:fixture.id,offensiveWeights:weights.weights,offensiveWeightEvidence:weights.evidence}]});
 const initial=A.tacticalWeightSnapshot({},p.metric,false,now,true),first=A.archive('nfl',g,rank(g,initial),now),leg=first.legs[0],at=Date.parse(g.date)+4*3600000;
 const result={id:first.id,sport:'nfl',gameId:g.id,source:'https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event='+g.id,observedAt:new Date(at).toISOString(),legs:[{key:leg.key,status:'hit',actual:leg[field].combinedMean,marketSettlement:false}]};
 const key='priced|recYds',r=A.coverageTrialReport([first],[result],at,field);
 assert.equal(r.groups[key].feedback.latest.boardId,first.id);assert.equal(r.groups[key].feedback.latest.actual,result.legs[0].actual);
 assert.equal(r.groups[key].feedbackStatus,'non_neutral_feedback');assert.equal(r.productionWeightsChanged,false);
 const weights=A.tacticalWeightSnapshot({[field]:r},p.metric,false,at,true);
 assert.equal(weights.evidence[field].feedbackBoardId,first.id);
 const next={...g,id:'later',date:new Date(at+7*86400000).toISOString()},b=A.archive('nfl',next,rank(next,weights),at+60000);
 const done=A.coverageTrialReport([first,b],[result],at+120000,field);
 assert.equal(done.groups[key].feedbackStatus,'subsequent_forecast_verified');assert.equal(done.groups[key].nextForecast.boardId,b.id);assert.equal(done.productionWeightsChanged,true);
 const wrong=A.coverageTrialReport([first,b],[{...result,source:'unverified'}],at+120000,field);
 assert.equal(wrong.groups[key].feedback.latest,null);assert.equal(wrong.productionWeightsChanged,false);
 assert.equal(A.coverageTrialReport([first,b],[result],at-1,field).productionWeightsChanged,false);
});

test('non-ranked NFL fixture obtains separate verified score context without future or mismatched evidence',()=>{
 const R=require('./nfl-tactical-refresh.cjs'),fixture={...g,competitors:[{homeAway:'away',team:{id:'1',abbreviation:'ATL'}},{homeAway:'home',team:{id:'2',abbreviation:'SEA'}}]};
 const recent=(team,scored,allowed)=>[1,2,3].map(i=>({id:team+i,away:team,home:'OPP',awayScore:scored,homeScore:allowed}));
 const inputs={away:'ATL',home:'SEA',history:{away:recent('ATL',28,20),home:recent('SEA',14,24)}};
 const q=R.gameScriptContext(inputs);assert.equal(q.awayScore,26);assert.equal(q.homeScore,17);assert.equal(q.contextOnly,true);
 assert.equal(R.gameScriptContext({...inputs,history:{...inputs.history,away:inputs.history.away.slice(0,2)}}),null);
 const row={gameId:g.id,kickoff:g.date,awayId:'1',homeId:'2',observedAt:new Date(now-60000).toISOString(),playerTactics:{away:{},home:{}},scoreContext:q};
 const cache={games:{[g.id]:row}};
 assert.equal(A.contextForecast(fixture,now,cache).awayScore,26);
 assert.equal(A.contextForecast({...fixture,id:'wrong'},now,cache),null);
 assert.equal(A.contextForecast(fixture,now-120000,cache),null);
 assert.equal(A.contextForecast(fixture,now,{games:{[g.id]:{...row,observedAt:new Date(now-73*3600000).toISOString()}}}),null);
});


test('Phase 1 NFL market matching distinguishes exact threshold and side from unavailable evidence',()=>{
 const M=require('../dashboard/nfl-market-compare.js'),fixture={date:'2026-12-13T18:00:00Z',awayAbbr:'BAL',homeAbbr:'TB'},now=Date.parse('2026-12-13T17:00:00Z');
 const p={name:'Cade Otton',metric:'receptions',date:fixture.date,threshold:5,direction:'under',hit:8,sample:10},ticker='KXNFLREC-26DEC13BALTB-OTTON-5',market={ticker,event_ticker:'KXNFLREC-26DEC13BALTB',status:'active',yes_sub_title:'Cade Otton 5+ receptions',yes_ask_dollars:'0.42',no_ask_dollars:'0.61'};
 const snap={ok:true,date:M.pacificDay(fixture.date),fetchedAt:new Date(now).toISOString(),markets:[market],partial:false};
 const inspect=(x=p,s=snap)=>M.inspectPlayerStat(x,fixture,s,now);
 assert.equal(inspect().state,'snapshot_quote');assert.equal(inspect().quote.side,'NO');assert.equal(inspect().quote.ask,.61);
 assert.equal(inspect({...p,direction:'over'}).quote.ask,.42);
 assert.equal(inspect({...p,threshold:4}).state,'no_exact_market');
 assert.equal(inspect({...p,name:'Cade Ott'}).state,'no_exact_market');
 assert.equal(inspect({...p,date:'2026-12-14T18:00:00Z'}).state,'invalid_selection');
 assert.equal(inspect(p,{...snap,markets:[{...market,event_ticker:'KXNFLREC-26DEC13BALCIN'}]}).state,'no_exact_market');
 assert.equal(inspect(p,{...snap,markets:[{...market,no_ask_dollars:null}]}).state,'no_side_quote');
 assert.equal(inspect(p,{...snap,markets:[market,{...market,ticker:ticker+'-ALT'}]}).state,'ambiguous_market');
 assert.equal(inspect(p,{...snap,markets:[{...market,yes_sub_title:'Cade Otton 5+ or 6+ receptions'}]}).state,'no_exact_market');
 assert.equal(inspect(p,{...snap,markets:[],partial:true,issues:['KXNFLREC: unavailable']}).state,'incomplete_series');
 assert.equal(inspect(p,{...snap,markets:[],partial:true,issues:['KXNFLTD: unavailable']}).state,'no_exact_market');
 assert.equal(inspect(p,{...snap,fetchedAt:new Date(now-301000).toISOString()}).state,'stale_snapshot');
 assert.equal(inspect(p,{status:'unavailable'}).state,'source_unavailable');
 assert.equal(inspect(p,null).state,'not_checked');
 assert.equal(inspect({...p,sample:0}).quote.historicalDifference,null);
 assert.equal(inspect({...p,metric:'passCmp'}).state,'no_exact_market');
 assert.equal(inspect({...p,metric:'unsupported'}).state,'unsupported_metric');
 assert.equal(M.numericStrike('Cade Otton over 4.50 receptions'),5);
});


test('Phase 2 independently reduces older coaching and coverage source reliability',()=>{
 const date='2026-12-13T18:00:00Z',p={date,metric:'receptions'};
 const profile=(currentSeason,profileWindow,gameDates)=>({...p,defenderMatchup:{candidates:[{profile:{currentSeason,profileWindow,gameDates}}]}});
 const recent=P.tacticalSourceWeight(profile(true,'last5'), 'coverageTrial').factor,prior=P.tacticalSourceWeight(profile(false,'licensed receiver-defender history',['2025-11-01']), 'coverageTrial').factor;
 assert.equal(recent,1);assert.ok(prior<recent);assert.ok(prior<=.45);
 const coach=gameDates=>({...p,coachingSignal:{defense:{halftime:{receptions:{gameDates}}}}});
 assert.ok(P.tacticalSourceWeight(coach(['2026-12-06','2026-11-29']), 'coachingTrial').factor>P.tacticalSourceWeight(coach(['2026-09-13','2026-09-20']), 'coachingTrial').factor);
 assert.equal(P.tacticalSourceWeight(coach(['2026-12-14']), 'coachingTrial').factor,0);
 assert.equal(P.tacticalSourceWeight(coach(undefined), 'coachingTrial').factor,.65);
 const report={policy:'coaching-adjustments-shadow-v1',generatedAt:new Date(now).toISOString(),groups:{'priced|recYds':{games:20,gameWeightedDelta:-5,baselineMAE:10,latest:{observedAt:new Date(now-1000).toISOString()}}}};
 assert.ok(A.coachingWeight(report,'recYds',false,now)>A.coachingWeight(report,'recYds',false,now+90*86400000));
 assert.equal(A.coachingWeight({...report,generatedAt:new Date(now-2000).toISOString()},'recYds',false,now),1);
});


test('Phase 3 score-state volume scenario adjusts receiving and rushing opportunities using one script factor',()=>{
 const date='2026-12-13T18:00Z',observedAt='2026-12-12T18:00Z',states={leading:{plays:100,games:4,dropbacks:35,attempts:30,designedCarries:65},neutral:{plays:100,games:4,dropbacks:60,attempts:55,designedCarries:40},trailing:{plays:100,games:4,dropbacks:80,attempts:75,designedCarries:20}},profile={policy:'nfl-observed-game-script-v1',games:5,plays:300,states};
 const p={date,position:'WR',metric:'receptions',matchupInputs:{margin:14,workloads:[8,8,8,8,8]},tacticalEvidence:{observedAt,own:{gameScriptProfile:profile}}};
 const lead=P.quantifiedGameScript(p,'nfl'),trail=P.quantifiedGameScript({...p,matchupInputs:{...p.matchupInputs,margin:-14}},'nfl'),neutral=P.quantifiedGameScript({...p,matchupInputs:{...p.matchupInputs,margin:0}},'nfl');
 assert.ok(lead.scenarioTeamVolume.attempts<trail.scenarioTeamVolume.attempts);assert.ok(lead.scenarioPlayerOpportunities<8);assert.ok(trail.scenarioPlayerOpportunities>8);assert.equal(neutral.adjustment,0);
 assert.ok(lead.adjustment<0);assert.ok(trail.adjustment>0);assert.ok(Math.abs(lead.adjustment)<=.06);
 const rush=P.quantifiedGameScript({...p,position:'RB',metric:'rushYds'},'nfl');assert.ok(rush.adjustment>0);assert.ok(rush.scenarioPlayerOpportunities>8);
 assert.ok(Math.abs(Object.values(lead.stateMix).reduce((n,r)=>n+r.scenario,0)-1)<1e-9);
 assert.equal(P.quantifiedGameScript({...p,tacticalEvidence:{...p.tacticalEvidence,observedAt:date}},'nfl'),null);
 assert.equal(P.quantifiedGameScript({...p,matchupInputs:{...p.matchupInputs,margin:null}},'nfl'),null);
 assert.equal(P.quantifiedGameScript({...p,tacticalEvidence:{observedAt,own:{gameScriptProfile:{...profile,plays:999}}}},'nfl'),null);
 assert.equal(P.quantifiedGameScript(p,'nba'),null);
 const candidate={...p,gameId:g.id,playerId:'p',teamId:'1',threshold:3,direction:'over',matchupInputs:{...p.matchupInputs,values:Array(10).fill(8),opponentAllowed:100,opponentBaseline:100,opponentGames:10,available:true}};
 const evaluated=P.evaluate(candidate,'nfl');assert.ok(evaluated);assert.equal(evaluated.offensiveSituationalScript.policy,'nfl-score-state-volume-v1');assert.equal(evaluated.script,lead.adjustment);assert.equal(evaluated.offensiveTrials.offensiveScriptTrial.evidence.policy,'nfl-score-state-volume-v1');
});


test('Phase 5 evaluates independent selection identity before admitting verified legs',()=>{
 const fixture={date:g.date,awayId:'1',homeId:'2'},p={gameId:g.id,date:g.date,playerId:'p',teamId:'1',name:'Player Name',position:'WR',metric:'receptions',threshold:3,direction:'over',hit:10,sample:10,recentHit:5,recentSample:5,matchupInputs:{values:Array(10).fill(7),workloads:Array(10).fill(8),opponentAllowed:100,opponentBaseline:100,opponentGames:10,available:true}},q={ticker:'market',source:'Kalshi public market endpoint',side:'YES',ask:.7,checkedAt:new Date(now).toISOString(),closeTime:g.date};
 const rank=candidates=>P.rank({sport:'nfl',gameId:g.id,fixture,candidates,pricedOnly:true,qualityGate:true,quoteFor:x=>x.playerId==='p'?q:null});
 const r=rank([p,{...p,playerId:'q'},{...p,playerId:'x',teamId:'3'},{...p,playerId:'z',date:'2026-12-07T18:00Z'},{...p,playerId:'y',line:4}]);
 assert.equal(r.legs.length,1);assert.equal(r.unpriced,1);assert.equal(r.selectionAudit.identityRejected,3);assert.equal(r.selectionAudit.candidates.length,2);assert.equal(r.selectionAudit.candidates.find(x=>x.playerId==='q').status,'research_only');
 assert.equal(rank([p,{...p,teamId:'2'}]).legs.length,0);
 const b=A.archive('nfl',g,r,now,{selectionValidation:'independent-selection-v1',personnelVerified:true,quotesAvailable:true});
 assert.equal(V.valid(b,'nfl',g,now),true);
 assert.equal(V.valid({...b,legs:[...b.legs,b.legs[0]]},'nfl',g,now),false);
 assert.equal(V.valid({...b,legs:[{...b.legs[0],quote:{...q,checkedAt:g.date}}]},'nfl',g,now),false);
 assert.equal(V.valid({...b,legs:[{...b.legs[0],quote:{...q,source:'snapshot'}}]},'nfl',g,now),false);
 assert.equal(V.valid({...b,legs:[{...b.legs[0],key:'wrong'}]},'nfl',g,now),false);
 assert.equal(V.valid({...b,selectionAudit:{...b.selectionAudit,candidates:[]}},'nfl',g,now),false);
});


test('Phase 6 verified zero is distinct from missing and conflicting NFL statistics',()=>{
 const at=Date.parse(g.date)+4*3600000,p={key:'leg',playerId:'p',teamId:'1',metric:'receptions',line:3,direction:'under'},b={id:'board',sport:'nfl',gameId:g.id,kickoff:g.date,awayId:'1',homeId:'2',legs:[p]};
 const athlete={id:'p',displayName:'Player Name',position:{abbreviation:'WR'}},row=value=>({athlete,stats:[value]}),summary=values=>({header:{competitions:[{id:g.id,date:g.date,competitors:g.competitors,status:{type:{completed:true}}}]},boxscore:{players:[{team:{id:'1'},statistics:[{name:'receiving',labels:['REC'],athletes:values.map(row)}]}]}});
 assert.equal(A.grade(b,summary(['0']),at).legs[0].status,'hit');
 assert.equal(A.grade(b,summary(['0']),at).legs[0].actual,0);
 assert.equal(A.grade(b,summary(['—']),at).legs[0].status,'unverified');
 assert.equal(A.grade(b,summary(['0','4']),at).legs[0].status,'unverified');
 assert.equal(A.grade(b,summary(['-1']),at).legs[0].status,'unverified');
 assert.equal(A.grade(b,summary([]),at).legs[0].status,'unverified');
});


test('revised boards preserve independent player feedback and original leg observation time',()=>{
 const field='coachingTrial',trial={policy:'coaching-adjustments-shadow-v1',status:'paired_active',active:true,baselineMean:75,trialMean:80,withoutMean:75,combinedMean:80,appliedMean:80,weight:1},kick='2026-12-06T18:00:00Z',at='2026-12-06T22:00:00Z',later='2026-12-07T00:00:00Z',now=Date.parse(later)+1000;
 const leg=(id)=>({key:id,playerId:id,metric:'recYds',[field]:trial}),board=(id,capturedAt,legs)=>({id,sport:'nfl',gameId:'g',kickoff:kick,capturedAt,legs}),a=board('a','2026-12-06T14:00:00Z',[leg('p')]),b=board('b','2026-12-06T15:00:00Z',[leg('q')]);
 const result=(board,legs)=>({id:board.id,sport:'nfl',gameId:'g',source:'https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event=g',observedAt:later,legs:legs.map(key=>({key,status:'hit',actual:80,marketSettlement:false,observedAt:at}))});
 const r=A.coverageTrialReport([a,b],[result(a,['p']),result(b,['q'])],now,field).groups['priced|recYds'];
 assert.equal(r.graded,2);assert.equal(r.games,1);assert.equal(r.feedback.latest.observedAt,at);
 const c=board('c','2026-12-06T16:00:00Z',[leg('p')]),missing=A.coverageTrialReport([a,b,c],[result(a,['p']),result(b,['q'])],now,field).groups['priced|recYds'];
 assert.equal(missing.eligible,2);assert.equal(missing.graded,1);assert.equal(missing.feedback.latest.boardId,'b');
 const future={...result(a,['p']),legs:[{...result(a,['p']).legs[0],observedAt:'2026-12-08T00:00:00Z'}]};
 assert.equal(A.coverageTrialReport([a],[future],now,field).groups['priced|recYds'].graded,0);
});


test('historical scheme evidence is bounded and cannot imply current assignments',()=>{
 const p={schemeMatchupSignal:{currentSeason:false,source:'historical charted coverage with verified coordinator lineage',offenseHeadCoach:'HC',opponentCoordinator:'DC',opponentPriorTeam:'DEN'}};
 assert.equal(P.tacticalSourceWeight(p,'schemeTrial').factor,.35);
 assert.equal(P.tacticalSourceWeight({schemeMatchupSignal:{...p.schemeMatchupSignal,opponentCoordinator:null}},'schemeTrial').factor,0);
 assert.equal(P.tacticalSourceWeight({schemeMatchupSignal:{currentSeason:true}},'schemeTrial').factor,1);
});

test('recovered NFL workload and route context are archived without changing score or accepting stale evidence',()=>{
 const snap={source:'PFR snap counts via nflverse',games:5,recentGames:2,priorGames:3,totalSnaps:150,recentShare:.8,priorShare:.4,baselineShare:.56};
 const route={eligible:10,direct:0,fine:8,coarse:1,unsupported:1};
 const base={gameId:g.id,playerId:'p',teamId:'1',name:'Player',position:'WR',metric:'recYds',threshold:50,direction:'over',label:'50+ receiving yards',hit:9,sample:10,recentHit:5,recentSample:5,matchupInputs:{values:Array(10).fill(60),workloads:Array(10).fill(8),opponentAllowed:140,opponentBaseline:140,opponentGames:10,available:true}};
 const p={...base,tacticalEvidence:{observedAt:new Date(now-60000).toISOString(),own:{skillParticipation:{p:snap},routeRecoveryReadiness:{p:route}}}};
 assert.equal(P.evaluate(p,'nfl').score,P.evaluate(base,'nfl').score);
 const recovered=A.recoveryEvidence(p,g,now);assert.equal(recovered.snapShare.totalSnaps,150);assert.deepEqual(recovered.routeContext,route);
 const ranked=P.rank({sport:'nfl',gameId:g.id,candidates:[p],quoteFor:()=>({ticker:'real',side:'YES',ask:.8}),pricedOnly:true});
 assert.deepEqual(A.archive('nfl',g,ranked,now).legs[0].recoveryEvidence,recovered);
 assert.equal(A.recoveryEvidence({...p,tacticalEvidence:{...p.tacticalEvidence,observedAt:new Date(now+1000).toISOString()}},g,now),null);
 assert.equal(A.recoveryEvidence({...p,tacticalEvidence:{...p.tacticalEvidence,observedAt:new Date(now-73*3600000).toISOString()}},g,now),null);
 assert.equal(A.recoveryEvidence({...p,tacticalEvidence:{...p.tacticalEvidence,own:{skillParticipation:{p:{...snap,baselineShare:.9}},routeRecoveryReadiness:{p:{...route,eligible:11}}}}},g,now),null);
});

test('canonical NFL player forecast uses the same outcome gate as the integration audit',()=>{
 const p={id:'team',scope:'nfl',kind:'matchup',gameId:g.id,kickoff:g.date,capturedAt:new Date(now-60000).toISOString(),sides:[{side:'away',id:'1'},{side:'home',id:'2'}],winnerId:'2',projected:{'1':20,'2':24},scoreIntegrity:{hybrid:{policy:'nfl-hybrid-team-v1',combined:{away:20,home:24}}},nflIntelligence:{tacticalPolicy:'nfl-hybrid-team-v1',outcome:{away:.4,home:.6},modelWin:.6}};
 const good=A.canonicalFootballForecast(g,now,[p]);assert.equal(good.teamForecastContext.predictionId,p.id);
 assert.equal(A.canonicalFootballForecast(g,now,[{...p,winnerId:'1'}]),null);
 assert.equal(A.canonicalFootballForecast(g,now,[{...p,nflIntelligence:{...p.nflIntelligence,modelWin:.5}}]),null);
 assert.equal(A.canonicalFootballForecast(g,now,[{...p,nflIntelligence:{...p.nflIntelligence,outcome:{away:.5,home:.6}}}]),null);
 assert.equal(A.canonicalFootballForecast(g,now,[p,{...p,winnerId:'1'}]),null);
 assert.equal(A.canonicalFootballForecast(g,now,[p,p]).awayScore,20);
});

test('supplemental NFL factor capture is separate, bounded and research-only',()=>{
 const field='offensiveWrShareTrial',t={policy:'nfl-offensive-wr-share-v1',status:'paired_active',active:true,weight:1,baselineMean:75,trialMean:80,appliedMean:80,combinedMean:80,withoutMean:75};
 const candidate=id=>({gameId:g.id,playerId:id,teamId:'1',name:'Receiver '+id,position:'WR',metric:'recYds',threshold:50,line:50,direction:'over',label:'50+ yards',hit:10,sample:10,recentHit:5,confidence:.9,quote:null,selectionQuality:{passed:true},offensiveWeights:{[field]:1},context:{projectedMean:80,offensiveTrials:{[field]:t}}});
 const p=candidate('p'),q=candidate('q'),r=candidate('r'),u=candidate('u');
 const pool=[p,q,{...q,line:60,threshold:60},r,u,{...candidate('bad'),selectionQuality:{passed:false}}];
 const legs=P.factorResearchCandidates(pool,[p]);
 assert.deepEqual(legs.map(x=>x.playerId),['q','r']);
 const at=Date.parse(g.date)-3600000,meta={researchOnly:true,researchStage:'pregame',personnelVerified:true};
 const b=A.archiveFactorResearch(g,legs,at,meta);
 assert.equal(b.factorResearchPolicy,'nfl-factor-research-v1');
 assert.equal(b.researchOnly,true);assert.equal(b.legs.length,2);
 assert.notEqual(b.id,A.archive('nfl',g,{legs,research:[]},at,meta).id);
 assert.equal(A.archiveFactorResearch(g,legs,at,{...meta,researchOnly:false}),null);
 const later=Date.parse(g.date)+4*3600000,res={id:b.id,sport:'nfl',gameId:g.id,source:'https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event='+g.id,observedAt:new Date(later).toISOString(),legs:b.legs.map(p=>({key:p.key,status:'hit',actual:80,marketSettlement:false}))};
 const report=A.coverageTrialReport([b],[res],later,field);
 assert.equal(report.groups['research|recYds'].graded,2);
 assert.ok(A.tacticalWeightSnapshot({[field]:report},'recYds',true,later,true).weights[field]>1);
 assert.equal(A.tacticalWeightSnapshot({[field]:report},'recYds',false,later,true).weights[field],1);
 const regular=A.archive('nfl',g,{legs:[q],research:[]},at-1000,meta);
 const regularResult={...res,id:regular.id,legs:[{key:regular.legs[0].key,status:'hit',actual:80,marketSettlement:false}]};
 assert.equal(A.coverageTrialReport([regular,b],[regularResult,res],later,field).groups['research|recYds'].graded,2);
 assert.equal(A.coverageTrialReport([{...b,researchOnly:false}],[res],later,field).groups['priced|recYds'],undefined);
});

test('V4.8.10 NBA end-of-day uses immutable research boards and only exact verified grades',()=>{
 const game={...g,id:'nba-game'},kick=Date.parse(game.date),at=new Date(kick+4*3600000).toISOString(),now=Date.parse(at)+1000;
 const p={key:'nba-game:p:pts:15:over',playerId:'p',teamId:'1',metric:'pts',line:15,direction:'over',confidence:.8,quote:null,selectionQuality:{passed:true}};
 const b={id:'research',schemaVersion:1,sport:'nba',gameId:game.id,kickoff:game.date,capturedAt:new Date(kick-3600000).toISOString(),awayId:'1',homeId:'2',researchOnly:true,researchStage:'pregame',personnelVerified:true,legs:[p]};
 const q={key:p.key,status:'hit',actual:17,observedAt:at,marketSettlement:false},r={id:b.id,sport:'nba',gameId:game.id,source:'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event='+game.id,observedAt:at,legs:[q]};
 const run=(rows=[r],boards=[b])=>V.completedBasketballArchive(game,[],boards,[],rows,now);
 assert.equal(run().legs[0].grade.actual,17);
 assert.equal(run([{...r,legs:[q,q]}]).legs[0].grade,null);
 assert.equal(run([{...r,legs:[{...q,status:'miss'}]}]).legs[0].grade,null);
 assert.equal(run([{...r,source:'wrong'}]).legs[0].grade,null);
 assert.equal(run([], [{...b,capturedAt:game.date}]),null);
 const snapshot={day:'2026-12-06',capturedAt:kick-1000,picks:[{gameId:game.id,playerId:'p',date:game.date}]};
 assert.equal(V.validDailyBasketballSnapshot(snapshot,snapshot.day,now),true);
 assert.equal(V.validDailyBasketballSnapshot(snapshot,'2026-12-07',now),false);
 assert.equal(V.validDailyBasketballSnapshot({...snapshot,capturedAt:kick},snapshot.day,now),false);
});

test('overlapping identical public captures are skipped without extending original freshness',()=>{
 const p={id:'old',sport:'nfl',gameId:g.id,kickoff:g.date,capturedAt:new Date(now).toISOString(),modelVersion:'current',legs:[{key:'p',confidence:.72,quote:{ticker:'a',ask:.6,updated:new Date(now).toISOString()}}]},at=now+5*60000,b={...p,id:'new',capturedAt:new Date(at).toISOString()};
 assert.equal(A.redundantCapture([p],b,at),true);
 assert.equal(A.redundantCapture([p],{...b,legs:[{...b.legs[0],quote:{...b.legs[0].quote,ask:.61}}]},at),false);
 assert.equal(A.redundantCapture([p],{...b,modelVersion:'new-engine'},at),false);
 assert.equal(A.redundantCapture([p],{...b,researchOnly:true},at),false);
 assert.equal(A.redundantCapture([p],b,now+20*60000),false);
 assert.equal(A.redundantCapture([p],{...b,capturedAt:new Date(now-1000).toISOString()},at),false);
 assert.equal(A.redundantCapture([],b,at),false);
});

test('passing completions require exact player, stat, date, line and an independent contract check',async()=>{
 const M=require('../dashboard/nfl-market-compare.js'),K=require('./kalshi-contract-audit.cjs'),{supplement}=require('./nfl-market-snapshot.cjs');
 const at=Date.now(),date=new Date(at+48*3600000).toISOString(),day=M.pacificDay(date),token=M.dateToken(date);
 const e='KXNFLPASSCOMP-'+token+'SFLAC',market={event_ticker:e,ticker:e+'-PLAYER-16',status:'active',yes_sub_title:'Test Quarterback: 16+',yes_ask_dollars:'0.64',no_ask_dollars:'0.37',close_time:date,market_type:'binary',strike_type:'greater',floor_strike:15.5};
 const fixture={date,awayAbbr:'SF',homeAbbr:'LAC'},p={date,metric:'passCmp',name:'Test Quarterback',threshold:16,direction:'over'};
 const b={ok:true,date:day,markets:[],fetchedAt:new Date(at).toISOString()};
 const v=await supplement(b,day,async()=>[market,{...market,event_ticker:'KXNFLPASSCOMP-19JAN01SFLAC'},{...market,event_ticker:e+'XYZ'}]);
 assert.equal(v.markets.length,1);assert.equal(b.markets.length,0);
 assert.equal(await supplement(v,day,async()=>assert.fail('no duplicate request')),v);
 const seed=M.inspectPlayerStat(p,fixture,v).quote;
 assert.equal(seed.ask,.64);assert.equal(K.validate(p,seed,market,fixture,M.SERIES.passCmp,token).ticker,market.ticker);
 for(const bad of [{metric:'passYds'},{threshold:14},{name:'Other Quarterback'}])assert.equal(M.inspectPlayerStat({...p,...bad},fixture,v).quote,null);
 assert.equal(K.validate(p,seed,{...market,floor_strike:16.5},fixture,M.SERIES.passCmp,token),null);
 const offline=await supplement(b,day,async()=>null);
 assert.equal(M.inspectPlayerStat(p,fixture,offline).state,'incomplete_series');
 assert.equal(M.inspectPlayerStat({...p,metric:'passYds'},fixture,offline).state,'no_exact_market');
});

test('Phase 3 tactical learning retains earliest exact scenario capture even when display mix has hit-rate enrichment',()=>{
 const H=require('../dashboard/matchup-history.js'),I=require('../ai-core/player-intelligence-v647.js'),IV=require('./player-intelligence-validation.cjs'),assert=require('node:assert/strict'),now=Date.parse('2026-12-28T17:00Z'),kickoff='2026-12-29T00:00:00.000Z',end=Date.parse(kickoff)+3600000,iso=n=>new Date(n).toISOString();
 const scope='nba',gameId='fixture',p={key:'fixture:p:pts:15:over',playerId:'p',teamId:'a',metric:'pts',line:15,direction:'over',confidence:.7,quote:null,roleEvidence:{stable:true}};
 const states=['trailing','competitive','leading'].map((state,i)=>({state,ownCount:[3,3,4][i],opponentCount:[2,4,4][i],events:Array.from({length:[3,3,4][i]},(_,j)=>'own'+i+j),opportunityMultiplier:[.9,1,1.1][i],probability:([3,3,4][i]+[2,4,4][i])/20}));
 const e={policy:'verified-player-tactical-scenarios-v1',sport:scope,gameId,kickoff,teamId:'a',opponentId:'b',playerId:'p',metric:'pts',mode:'fga',observedAt:iso(now-1000),scenarios:{ownSample:10,opponentSample:10,opponentEvents:Array.from({length:10},(_,i)=>'opp'+i),baselineOpportunity:14,states}};
 const q=H.scenarioAdjustments(e,{...p,sport:scope,gameId,date:kickoff,opponentId:'b'},now);assert.ok(q?.mix);
 const create=(id,at,method='tactical')=>{
  const values=[28,25,27,23,22,20,24,21,19,18],g={id:gameId,date:kickoff,competitors:[{homeAway:'away',team:{id:'a'}},{homeAway:'home',team:{id:'b'}}]},candidate={...p,gameId,date:kickoff,opponentId:'b',name:'Player',position:'F',threshold:15,label:'15+ points',hit:10,sample:10,recentHit:5,recentSample:5,tacticalScenario:method==='tactical'?e:null,matchupInputs:{values,datedValues:values.map((value,i)=>({gameId:'prior'+i,date:iso(now-(i+1)*86400000),value})),workloads:Array(10).fill(30),opponentAllowed:100,opponentBaseline:100,opponentGames:10,available:true}};
  const ranked=P.rank({sport:scope,gameId,fixture:{awayId:'a',homeId:'b',date:kickoff},candidates:[candidate],qualityGate:true,dynamicPolicy:true,conservativePolicy:true,sharpPolicy:true,sharpV2:true,now:at});
  const board=A.archive(scope,g,ranked,at,{modelVersion:'matchup-sharp-money-v2',sportsOnly:true,personnelVerified:true,quotesAvailable:false,selectionValidation:'independent-selection-v1',intelligenceCandidates:[candidate],intelligenceTeams:new Map()});assert.ok(V.valid(board,scope,g,at));assert.ok(board.legs.length);return {...board,id};
 };
 const early=create('old',now,'legacy'),first=create('first',now+1000),later=create('late',now+2000);
 const result={id:first.id,sport:scope,gameId,source:'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event='+gameId,observedAt:iso(end),legs:[{key:p.key,status:'hit',actual:20,observedAt:iso(end),marketSettlement:false}]};
 assert.equal(IV.tacticalCaptures([early,first,later],end)[0].b.id,'first');
 const key=I.groupKey(first.legs[0].intelligence);assert.equal(IV.build([early,first,later],[result],end).groups[key].n,1);
 assert.equal(IV.build([early,first,later],[{...result,modelIncludesMarket:true}],end).groups[key],undefined);
 assert.equal(IV.build([early,first,later],[{...result,legs:result.legs.map(q=>({...q,quote:{ticker:'KXNBA-EXAMPLE'}}))}],end).groups[key],undefined);
 assert.equal(IV.build([early,first,later],[{...result,id:later.id}],end).groups[key],undefined);
 const corrupt=structuredClone(first);corrupt.legs[0].context.tacticalScenario.mix[0].multiplier=1.25;assert.equal(IV.tacticalCaptures([corrupt],end).length,0);
});

test('Opponent counter-response and offensive style alter individual forecast within the existing coaching budget',()=>{
 const ctx={opponent:0,workload:0,script:0,projectedMean:80},base={metric:'recYds',date:'2026-12-31T22:00:00Z'},v={before:8,after:8,games:8,matchedN:150};
 const signal={defense:{games:10,halftime:{recYds:v},baseline:{recYds:{value:8,n:300}}}};
 const plain=P.coachingTrial({...base,coachingSignal:signal},'nfl',ctx);
 const contrast=(after,value)=>({...signal,offenseStyle:'passHeavy',styleEvidence:{games:5,metrics:{recYds:{value,n:150}}},defense:{...signal.defense,earlyFailureResponse:{recYds:{before:8,after,games:5,matchedN:90,gameDates:['2026-11-01','2026-11-08','2026-11-15','2026-11-22','2026-11-29']}}}});
 const strong=P.coachingTrial({...base,coachingSignal:contrast(4,4)},'nfl',ctx),weak=P.coachingTrial({...base,coachingSignal:contrast(12,12)},'nfl',ctx);
 assert.ok(strong.appliedMean<plain.appliedMean&&weak.appliedMean>plain.appliedMean);
 assert.deepEqual(strong.opponentResponses.map(x=>x.kind),['halftime','earlyFailureResponse','offenseStyle:passHeavy']);
 assert.ok(Math.abs(strong.adjustment)<=.05&&Math.abs(weak.adjustment)<=.05);
 const stale=contrast(4,4);stale.styleEvidence.games=1;stale.defense.earlyFailureResponse.recYds.gameDates[0]='2027-01-01';
 assert.equal(P.coachingTrial({...base,coachingSignal:stale},'nfl',ctx).appliedMean,plain.appliedMean);
});

test('full roster research covers both teams including reserves and players without a supported threshold',()=>{
 const C=require('./roster-coverage.cjs'),now=Date.parse('2026-12-31T22:00Z'),date='2027-01-01T01:15Z',fixture={id:'coverage',date,awayId:'a',homeId:'h'},athlete=(id,name,position,status='active')=>({id,displayName:name,position:{abbreviation:position},status:{type:status}});
 const ra=C.parseRoster({team:{id:'a'},athletes:[{position:'offense',items:[athlete('1','First Receiver','WR'),athlete('2','Emerging Receiver','WR')]},{position:'defense',items:[athlete('3','Defender','LB')]},{position:'injuredReserveOrOut',items:[athlete('4','Unavailable','QB')]}]},'a');
 const rh=C.parseRoster({team:{id:'h'},athletes:[athlete('5','Home Player','G'),athlete('6','Reserve Player','F')]},'h');assert.equal(ra.length,4);assert.equal(rh.length,2);assert.equal(C.parseRoster({team:{id:'wrong'},athletes:[]},'h'),null);
 const teams=new Map([['a',{name:'Away',games:[{gameId:'older',date:'2026-12-20T20:00Z',players:[{id:'1',name:'First Receiver',pos:'WR',stats:{receptions:3,recYds:41}},{id:'2',name:'Emerging Receiver',pos:'WR',stats:{receptions:2,recYds:28}},{id:'3',name:'Defender',pos:'LB',stats:{sacks:1,qbHits:2}},{id:'9',name:'Former Player',pos:'WR',stats:{receptions:1}}]}]}],['h',{name:'Home',games:[]}]]);
 const ranked={scriptTiers:{evaluatedGroups:[['a','1','receptions'],['a','1','recYds']],tiers:[]}},report=C.rosterCoverage({sport:'nfl',fixture,teams,rosters:new Map([['a',ra],['h',rh]]),candidates:[{teamId:'a',playerId:'2'}],ranked,now});
 assert.equal(report.teams[0].rosterCount,4);assert.equal(report.teams[1].rosterCount,2);const find=id=>report.teams.flatMap(t=>t.players).find(p=>p.id===id);
 assert.deepEqual(find('1').forecastMetrics,['recYds','receptions']);assert.equal(find('2').status,'context/role not yet verified');assert.equal(find('3').metrics.sacks.mean,1);assert.equal(find('4').status,'availability concern');assert.equal(find('5').status,'no matched history');assert.equal(find('9').rosterStatus,'historical only');
 assert.equal(C.rosterCoverage({sport:'nfl',fixture,teams,rosters:new Map(),ranked,now:Date.parse(date)}),null);
});

test('NFL roster box research parses defense and special team stats without creating threshold markets',()=>{
 const N=require('../dashboard/nfl-player-picks.js'),mk=(name,keys,athlete,stats)=>({name,keys,athletes:[{athlete,stats}]}),a={id:'10',displayName:'Defender',position:{abbreviation:'LB'}},k={id:'11',displayName:'Kicker',position:{abbreviation:'PK'}},game={boxscore:{players:[{team:{id:'a'},statistics:[mk('defensive',['totalTackles','sacks','QBHits'],a,['7','1.5','2']),mk('kicking',['fieldGoalsMade/fieldGoalAttempts','totalKickingPoints'],k,['2/3','6'])]}]}};
 const p=N.parseBox(game)[0].players;assert.deepEqual(p[0].stats,{tackles:7,sacks:1.5,qbHits:2});assert.deepEqual(p[1].stats,{fieldGoalsMade:2,fieldGoalsAttempted:3,kickingPoints:6});
});
test('NBA non-ranked fixture uses the same archived score as the public matchup',()=>{
 const g={id:'nba-test',date:new Date(now+3600000).toISOString(),competitors:[{homeAway:'away',team:{id:'1',displayName:'Away'}},{homeAway:'home',team:{id:'2',displayName:'Home'}}]},P=require('../ai-core/production-forecast.js');
 const base={id:'original',scope:'nba',kind:'matchup',gameId:g.id,kickoff:g.date,capturedAt:new Date(now-3000).toISOString(),sides:[{side:'away',id:'1'},{side:'home',id:'2'}],winnerId:'1',winner:'Away',projected:{1:108,2:104},productionFixture:P.fixtureKey('nba',g)};
 assert.equal(A.canonicalBasketballForecast(g,now,[base]).awayScore,108);
 assert.equal(A.canonicalBasketballForecast(g,now,[{...base,gameId:'different'}]),null);
 assert.equal(A.canonicalBasketballForecast(g,now,[{...base,capturedAt:g.date}]),null);
 const revised={...base,id:'revision',kind:'analysis',analysisRevision:P.ANALYSIS_REVISION,capturedAt:new Date(now-1000).toISOString(),projected:{1:110,2:105}};
 assert.equal(A.canonicalBasketballForecast(g,now,[base,revised]).awayScore,110);
 assert.equal(A.canonicalBasketballForecast(g,Date.parse(g.date),[base,revised]),null);
});

test('changed-role production research freezes aligned exposure and conversion, without entering selections',()=>{
 const W=require('./player-workload.cjs'),a=Array.from({length:10},(_,i)=>({gameId:'prior'+i,date:new Date(now-(i+1)*86400000).toISOString(),value:i<5?80:40,workload:i<5?8:4}));
 const p={sport:'nfl',gameId:g.id,date:g.date,playerId:'92',teamId:'1',name:'Receiver',metric:'recYds',position:'WR',threshold:25,direction:'over',sample:10,hit:10,recentHit:5,recentSample:5,
 roleEvidence:{policy:'matched-workload-role-v1',sport:'nfl',gameId:g.id,kickoff:g.date,playerId:'92',teamId:'1',metric:'targets',trend:'expanding'},matchupInputs:{roleChanged:true,available:true,values:a.map(x=>x.value),datedValues:a,workloads:a.map(x=>x.workload),margin:4}};
 const t=W.roleTrial('nfl',p,now);assert.ok(t);assert.equal(t.baselineMean,60);assert.equal(t.incumbentMean,1000/15);assert.equal(t.trialMean,75);assert.equal(t.expectedWorkload,7.5);assert.equal(t.efficiency,10);
 assert.equal(W.roleTrial('nfl',{...p,roleEvidence:{...p.roleEvidence,teamId:'2'}},now),null);assert.equal(W.roleTrial('nfl',{...p,matchupInputs:{...p.matchupInputs,datedValues:a.slice(0,7)}},now),null);
 const ranked=P.rank({sport:'nfl',gameId:g.id,fixture:{awayId:'1',homeId:'2',date:g.date},candidates:[p],qualityGate:true,dynamicPolicy:true,conservativePolicy:true,sharpPolicy:true,sharpV2:true,now});
 assert.equal(ranked.legs.length,0);
 const meta={modelVersion:'matchup-sharp-money-v2',sportsOnly:true,personnelVerified:true,quotesAvailable:false,selectionValidation:'independent-selection-v1',intelligenceCandidates:[p],intelligenceTeams:new Map()};
 const b=A.archive('nfl',g,ranked,now,meta);assert.ok(V.valid(b,'nfl',g,now));const row=b.playerIntelligenceResearch.find(x=>x.evidenceType==='role-production-validation');assert.ok(row);assert.equal(row.roleProductionForecast,undefined);assert.equal(row.quote,undefined);assert.equal(row.intelligence,undefined);assert.ok(W.validRoleTrial(b,row));
 const final={header:{competitions:[{id:g.id,date:g.date,competitors:g.competitors,status:{type:{completed:true}}}]},boxscore:{players:[{team:{id:'1'},statistics:[{name:'receiving',keys:['receptions','receivingYards','receivingTargets'],athletes:[{athlete:{id:'92',displayName:'Receiver',position:{abbreviation:'WR'}},stats:['5','75','8']}]}]}]}},end=Date.parse(g.date)+4*3600000,result=A.grade(b,final,end);
 const official=result.playerIntelligenceResearch.find(x=>x.key===row.key);assert.equal(official.actual,75);assert.equal(official.marketSettlement,false);
 const report=W.roleReport([b],[result],null,end);assert.equal(report.coverage.graded,1);assert.equal(report.policies['nfl|recYds|expanding'].state,'hold');
 assert.equal(W.roleReport([b],[{...result,source:'incorrect'}],null,end).coverage.graded,0);
 const m={games:35,observations:70,baselineError:.4,incumbentError:.3,candidateError:.2,gainOverBaseline:.5,gainOverIncumbent:(.3-.2)/.3},policy={version:'role-workload-cohort-v1',state:'advisory-qualified',train:m,holdout:m,forward:m,frozenAt:new Date(now-86400000).toISOString(),qualifiedAt:new Date(now-2000).toISOString()},pr={version:W.ROLE_VERSION,generatedAt:new Date(now-1000).toISOString(),policies:{'nfl|recYds|expanding':policy}};
 assert.equal(W.qualifiedRole(t,pr,now).expected,75);assert.equal(W.qualifiedRole(t,{...pr,policies:{'nfl|recYds|expanding':{...policy,state:'rolled_back'}}},now),null);
 const next=A.archive('nfl',g,ranked,now,{...meta,roleProductionReport:pr});assert.equal(next.playerIntelligenceResearch.find(x=>x.evidenceType==='role-production-validation').roleProductionForecast.expected,75);assert.equal(next.legs.length,0);
});

test('NFL publisher keeps every remaining fixture in the same Thursday–Monday gameweek',()=>{
 const {nflUpcomingWeek}=require('./matchup-board.cjs'),fixtures=[...Array.from({length:2},(_,i)=>({date:'2027-01-02T21:30Z',id:'sat'+i})),...Array.from({length:12},(_,i)=>({date:'2027-01-03T21:30Z',id:'sun'+i})),{date:'2027-01-05T01:15Z',id:'mon'},{date:'2027-01-10T21:30Z',id:'next'}];
 const actual=nflUpcomingWeek(fixtures);assert.equal(actual.length,15);assert.equal(actual.at(-1).id,'mon');
});

// Verified NFL opportunity observations are descriptive, not model inputs.
(()=>{
const test=require('node:test'),assert=require('node:assert/strict'),R=require('./roster-coverage.cjs');
const kick=Date.parse('2027-01-02T21:30:00Z'),now=kick-3600000;
const row=(id,day,stats,zero,extra={})=>({gameId:String(id),teamId:'28',opponentId:'30',scope:'nfl',date:`2026-12-${day}T00:00:00Z`,observedAt:'2027-01-01T00:00:00Z',source:`https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event=${id}`,players:[{id:'p',name:'Player',pos:'RB',stats,...(zero?{zeroOpportunityEvidence:{receiving:{policy:'official-complete-section-v1',fields:['targets','receptions','recYds']}}}:{})}],...extra});
test('verified zero opportunities contribute only to separate descriptive participation history',()=>{const a=row(1,20,{rushAtt:4,targets:4,receptions:3,recYds:30}),b=row(2,27,{rushAtt:5},true),c=row(3,25,{rushAtt:3});const teams=new Map([['28',{games:[a,b,c]}],['30',{games:[]}]]);const before=JSON.stringify([...teams]);const p=R.rosterCoverage({sport:'nfl',fixture:{id:'f',awayId:'28',homeId:'30',date:new Date(kick).toISOString()},teams,rosters:new Map(),now}).teams[0].players[0];assert.deepEqual(p.metrics.recYds,{n:1,mean:30,recent:30});assert.deepEqual(p.verifiedOpportunityHistory.recYds,{n:2,mean:15,recent:15,verifiedZeros:1});assert.equal(p.status,'recorded history only');assert.deepEqual(p.forecastMetrics,[]);assert.equal(JSON.stringify([...teams]),before);});
test('unverified or contradictory zero observations cannot enter research',()=>{const z=row(2,27,{rushAtt:5},true),a=row(1,20,{targets:3,receptions:2,recYds:30});for(const invalid of [{...z,teamId:'29'},{...z,scope:'nba'},{...z,source:'https://other.example'},{...z,observedAt:new Date(kick).toISOString()},{...z,players:[{...z.players[0],stats:{rushAtt:0}}]},{...z,players:[{...z.players[0],stats:{rushAtt:5,targets:1}}]},{...z,players:[{...z.players[0],stats:{rushAtt:'5'}}]},{...z,players:[z.players[0],z.players[0]]}])assert.equal(R.opportunityHistory([a,invalid],'28',now,kick).size,0);assert.equal(R.opportunityHistory([a,z,z],'28',now,kick).size,0);assert.equal(R.opportunityHistory([a,z,{...z,gameId:'3',source:z.source.replace('event=2','event=3')}],'28',now,kick).size,0);});

})();
