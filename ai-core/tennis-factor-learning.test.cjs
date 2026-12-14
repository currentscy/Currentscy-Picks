const test=require('node:test'),assert=require('node:assert/strict'),T=require('./tennis.js'),F=require('./tennis-factor-learning.js'),H=require('../scripts/tennis-recovery-v453.cjs');
const now=Date.parse('2026-12-09T20:00:00Z'),day=86400000;
function forecast(i=0){const stamp=now-(200-i)*day,id='tennis/atp:'+i,features=F.LABELS.slice(0,7).map((label,i)=>({label,weight:[25,20,20,15,10,5,5][i],value:[.8,.1,.4,-.3,.2,-.1,.5][i]})),score=T.featureScore(features);return {version:T.VERSION,forecastId:id+'|'+T.VERSION,matchId:id,target:{id,stamp,ids:['a','b'],names:['A','B'],tourVerified:'atp',surface:'Hard',bestOf:3},asOf:new Date(stamp-3600000).toISOString(),features,score,coverage:100,winner:0,summaries:[{n:20},{n:20}],sets:[0,0,null],projected:'2–0'}}
test('all seven factors have four bounded candidates and missing evidence stays neutral',()=>{const p=forecast();for(const f of F.LABELS.slice(0,7)){for(const m of [.95,.975,1.025,1.05]){const c=F.candidate(p,f,m);assert.ok(c);assert.equal(Object.keys(c.weights).length,1)}assert.equal(F.candidate(p,f,1.2),null)}assert.equal(F.candidate({...p,target:{...p.target,surfaceInferred:true}},'Court surface',1.05),null);assert.equal(F.candidate({...p,target:{...p.target,tourVerified:'wta'}},'Rest interval',1.05),null)});
test('settlement requires matching tour, original identity and pre-match archive',()=>{const p=forecast(),r={forecastId:p.forecastId,matchId:p.matchId,stamp:p.target.stamp,ids:['b','a'],actualWinner:'a',observedAt:new Date(p.target.stamp+3600000).toISOString(),source:'https://site.api.espn.com/apis/site/v2/sports/tennis/atp/scoreboard'};assert.equal(F.pairs([p],[r],now).length,1);assert.equal(F.pairs([p],[{...r,source:r.source.replace('/atp/','/wta/')}],now).length,0);assert.equal(F.pairs([p],[r,{...r,actualWinner:'b'}],now).length,0);assert.equal(F.report([p],[r],null,now).profiles.atp.state,'hold')});
test('historical coverage splits capped ranges and preserves completed score and winner',()=>{assert.deepEqual(H.splitRange('20261201-20261207'),['20261201-20261204','20261205-20261207']);const m={stamp:now,ids:['a','b'],winner:0,completed:true,exceptional:false,sets:[[6,6],[4,3]],stats:[{},{}]};const n=H.merge(m,{...m,ids:['b','a'],winner:null,sets:[[],[]]});assert.deepEqual(n.sets,[[4,3],[6,6]]);assert.equal(n.winner,1)});
test('set totals are not graded from incomplete or unequal score arrays',()=>{const p=forecast(),r={...p.target,id:p.matchId,completed:true,winner:0,sets:[[6,6],[4]]};assert.equal(T.evaluate([p],[r]).overall.scoreN,0);assert.equal(T.evaluate([p],[{...r,sets:[[6,6],[4,3]]}]).overall.scoreCorrect,1)});
test('promotion requires shared evidence and never activates stale policies',()=>{const p={profile:'atp',state:'active',factor:'Rest interval',multiplier:1.05,activationId:'test',activatedAt:new Date(now).toISOString(),validation:{metric:'signed-margin-loss-relative-v1',train:100,holdout:50,trainingDelta:.03,delta:.06,trainAccuracyDelta:0,holdoutAccuracyDelta:0,equalCoverage:true,productionParity:true,lastResultAt:new Date(now-day).toISOString()}},c={schemaVersion:1,adapter:F.VERSION,generatedAt:new Date(now).toISOString(),profiles:{atp:p}};assert.ok(F.active(c,'atp',now));assert.equal(F.active(c,'wta',now),null);assert.equal(F.active(c,'atp',now+49*3600000),null);assert.equal(F.active({...c,profiles:{atp:{...p,validation:{...p.validation,holdout:49}}}},'atp',now),null)});

test('small bounded changes can pass independent rank-loss validation without inventing probability or requiring winner flips',()=>{const ps=Array.from({length:151},(_,i)=>{const p=forecast(i),features=p.features.map(f=>({...f,value:f.label==='Rest interval'?-1:.98}));return {...p,features,score:T.featureScore(features)}}),rs=ps.map(p=>({forecastId:p.forecastId,matchId:p.matchId,stamp:p.target.stamp,ids:p.target.ids,actualWinner:'a',observedAt:new Date(p.target.stamp+3600000).toISOString(),source:'https://site.api.espn.com/apis/site/v2/sports/tennis/atp/scoreboard'})),policy=F.report(ps,rs,null,now),v=policy.profiles.atp;assert.equal(v.state,'active');assert.equal(v.factor,'Rest interval');assert.equal(v.multiplier,.95);assert.equal(v.validation.train,100);assert.equal(v.validation.holdout,50);assert.equal(v.validation.holdoutAccuracyDelta,0);assert.ok(v.validation.delta>=.05);assert.ok(F.active(policy,'atp',now));assert.equal(policy.profiles.wta.state,'hold');assert.ok(v.validation.holdoutIds.every(id=>!v.validation.trainIds.includes(id)))});

test('supplemental observed factors are small, learnable and future ranks excluded',()=>{const rows=Array.from({length:20},(_,i)=>({id:'m'+i,stamp:now-(20-i)*day,ids:['a','b'],names:['A','B'],completed:true,winner:i%4?0:1,bestOf:3,sets:i%4?[[6,6],[4,3]]:[[4,3],[6,6]],surface:'Hard'})),target={id:'tennis/atp:new',stamp:now+day,ids:['a','b'],names:['A','B'],tourVerified:'atp',surface:'Hard',bestOf:3,worldRanks:[10,40],rankDates:[now-day,now-day]},p=T.build(target,rows,now);assert.ok(p.supplementalWeight<=p.coverage*.028+1e-10);assert.ok(F.candidate(p,'Official ranking',1.05));assert.ok(F.candidate(p,'Head-to-head',.95));assert.ok(!T.build({...target,rankDates:[now+day,now+day]},rows,now).features.some(f=>f.label==='Official ranking'));});

test('promoted forecasts retain compact baseline learning input under the original settlement identity',()=>{
 const base=forecast(),published={...base,version:base.version+'+tennis-format-v1',forecastId:base.matchId+'|format',winner:1,score:-.2,formatProduction:{method:'format'}};
 const p=F.rememberBaseline(published,base),result={forecastId:p.forecastId,matchId:p.matchId,stamp:p.target.stamp,ids:p.target.ids,actualWinner:'a',observedAt:new Date(p.target.stamp+3600000).toISOString(),source:'https://site.api.espn.com/apis/site/v2/sports/tennis/atp/scoreboard'};
 assert.equal(p.winner,1);assert.equal(p.factorBaseline.winner,0);assert.deepEqual(p.factorBaseline.summaries,[{n:20},{n:20}]);assert.equal(p.factorBaseline.target,undefined);
 const pairs=F.pairs([p],[result],now);assert.equal(pairs.length,1);assert.equal(pairs[0].side,0);assert.equal(pairs[0].p.score,base.score);assert.equal(pairs[0].p.forecastId,p.forecastId);
 assert.equal(F.pairs([published],[result],now).length,0);assert.equal(F.rememberBaseline({...published,asOf:new Date(Date.parse(base.asOf)+1).toISOString()},base).factorBaseline,undefined);
});
test('learning checkpoints reuse the same policy, invalidate on changed evidence, and retain validation timestamps',()=>{
 const C=require('./tennis-learning-checkpoint.js');let calls=0;
 const compute=()=>{calls++;return {generatedAt:new Date(now).toISOString(),profiles:{atp:{state:'active',activatedAt:new Date(now-day).toISOString(),validation:{lastResultAt:new Date(now-2*day).toISOString()}}}}};
 const key=C.digest(['rules',1]),first=C.evaluate(null,key,now,compute,{settled:1}),second=C.evaluate(first.policy,key,now+1000,compute,{settled:1});
 assert.equal(calls,1);assert.equal(second.reused,true);assert.deepEqual(second.policy,first.policy);
 const refreshed=C.evaluate(first.policy,key,now+day,compute,{refreshFactor:true});
 assert.equal(refreshed.reused,true);assert.equal(refreshed.policy.profiles.atp.activatedAt,first.policy.profiles.atp.activatedAt);assert.equal(refreshed.policy.checkpoint.evaluatedAt,first.policy.checkpoint.evaluatedAt);assert.notEqual(refreshed.policy.generatedAt,first.policy.generatedAt);
 assert.equal(C.evaluate(first.policy,C.digest(['rules',2]),now+day,compute).reused,false);assert.equal(calls,2);
});
test('paired checkpoints retain only compact settled proofs, ignore pending fixtures, and quarantine contradictory results',()=>{
 const C=require('./tennis-learning-checkpoint.js'),stamp=now-3*day,c={matchId:'tennis/atp:proof',stamp,ids:['a','b'],asOf:new Date(stamp-1000).toISOString()},result={id:c.matchId,stamp,ids:['a','b'],completed:true,winner:0,bestOf:3,sets:[[6,6],[4,3]],stats:[{large:'discard'},{}]},future={...c,matchId:'pending',stamp:now+day};
 const e=C.pairedEvidence([c],[result],null,now);assert.equal(e.results.length,1);assert.equal(e.proofs.length,1);assert.equal(e.proofs[0].stats,undefined);
 const prior={checkpoint:{proofs:e.proofs}},again=C.pairedEvidence([future,c],[],prior,now);
 assert.equal(C.pairedKey(e,'code'),C.pairedKey(again,'code'));
 assert.notEqual(C.pairedKey(e,'code'),C.pairedKey(e,'new code'));
 const archive=C.pairedEvidence([c],[result],prior,now,new Set([c.matchId]));assert.equal(archive.proofs.length,0);assert.equal(archive.results.length,1);
 const conflict=C.pairedEvidence([c],[{...result,winner:1}],prior,now);assert.equal(conflict.results.length,0);assert.deepEqual(conflict.excluded,[c.matchId]);assert.equal(conflict.proofs.length,2);
 const tooRecent=C.pairedEvidence([{...c,stamp:now-day}],[{...result,stamp:now-day}],null,now);assert.equal(tooRecent.results.length,0);
});

test('pinned challenger resumes holdout using only its original training trial',()=>{
 const ps=Array.from({length:151},(_,i)=>{const p=forecast(i),features=p.features.map(f=>({...f,value:f.label==='Rest interval'?-1:.98}));return {...p,features,score:T.featureScore(features)}}),rs=ps.map(p=>({forecastId:p.forecastId,matchId:p.matchId,stamp:p.target.stamp,ids:p.target.ids,actualWinner:'a',observedAt:new Date(p.target.stamp+3600000).toISOString(),source:'https://site.api.espn.com/apis/site/v2/sports/tennis/atp/scoreboard'}));
 const first=F.report(ps.slice(0,100),rs.slice(0,100),null,now),v=first.profiles.atp;assert.equal(v.state,'hold');assert.equal(v.trainingTrials,F.LABELS.length*4);assert.equal(v.validation.holdout,0);
 const resumed=F.report(ps.slice(0,110),rs.slice(0,110),first,now),w=resumed.profiles.atp;assert.equal(w.state,'hold');assert.equal(w.trainingTrials,1);assert.equal(w.validation.holdout,10);assert.deepEqual(w.candidate,v.candidate);assert.deepEqual(w.validation.trainIds,v.validation.trainIds);
 const final=F.report(ps,rs,resumed,now).profiles.atp;assert.equal(final.state,'active');assert.equal(final.trainingTrials,1);assert.equal(final.validation.holdout,50);assert.deepEqual(final.validation.trainIds,v.validation.trainIds);
});

test('prospective calibration locks training before independent forecasts and never publishes unvalidated probabilities',()=>{
 const C=require('./tennis-calibration-learning.js'),profile='atp|'+T.VERSION,lockAt=now,make=(i,at,edge,correct)=>({id:'cal-'+i,profile,tour:'atp',version:T.VERSION,at,stamp:at+1000,settled:at+2000,edge,correct,actual:correct?0:1,winner:0,coverage:75,surface:'Hard',tier:'Main tour',features:[{label:'Court surface',value:.4,weight:20}],projected:null,actualScore:null});
 const train=Array.from({length:100},(_,i)=>make(i,now-(101-i)*day,i<50?.1:.4,Number(i<50?i%2===0:i<98))),first=C.report(train,null,lockAt);
 assert.equal(first.profiles[profile].state,'holdout');assert.equal(first.profiles[profile].holdout,0);
 const oldCapture=make(999,now-1000,.4,1);assert.equal(C.report([...train,oldCapture],first,now+day).profiles[profile].holdout,0);
 const hold=Array.from({length:50},(_,i)=>make(100+i,now+(i+1)*day,i<25?.1:.4,Number(i<25?i%2===0:i<49)));
 const next=C.report([...train,...hold],first,now+51*day).profiles[profile];
 assert.equal(next.state,'validated-shadow');assert.equal(next.validation.n,50);assert.ok(next.validation.brier<next.validation.baselineBrier);assert.equal(next.productionEligible,false);assert.deepEqual(next.lock,first.profiles[profile].lock);
 const changed=train.map((x,i)=>i===0?{...x,correct:1-x.correct}:x);assert.equal(C.report([...changed,...hold],first,now+51*day).profiles[profile].state,'quarantined');
 const monitor=Array.from({length:50},(_,i)=>make(200+i,now+(i+52)*day,i<25?.1:.4,0));assert.equal(C.report([...train,...hold,...monitor],{version:C.VERSION,profiles:{[profile]:next}},now+103*day).profiles[profile].state,'rolled_back');
});
test('calibration accepts only matching immutable settlements and rejects contradictory outcomes',()=>{
 const C=require('./tennis-calibration-learning.js'),p=forecast(),r={forecastId:p.forecastId,matchId:p.matchId,stamp:p.target.stamp,ids:p.target.ids,actualWinner:'a',observedAt:new Date(p.target.stamp+3600000).toISOString(),source:'https://site.api.espn.com/apis/site/v2/sports/tennis/atp/scoreboard'};
 const rows=C.pairs([p,p],[r,r],now);assert.equal(rows.length,1);assert.equal(rows[0].correct,1);assert.equal(C.pairs([p],[r,{...r,actualWinner:'b'}],now).length,0);assert.equal(C.pairs([p],[{...r,stamp:r.stamp+1}],now).length,0);assert.equal(C.pairs([p],[{...r,exceptional:true}],now).length,0);
 const diag=C.diagnostics(Array.from({length:10},()=>({...rows[0],actual:1,correct:0,winner:0,features:[{label:'Court surface',value:.5,weight:20}]})));assert.equal(diag.alerts[0].factor,'Court surface');assert.equal(diag.factors['Court surface'].wrongDirection,10);
});
test('rollback cannot reuse pre-rollback training samples',()=>{
 const p=forecast(),r={forecastId:p.forecastId,matchId:p.matchId,stamp:p.target.stamp,ids:p.target.ids,actualWinner:'a',observedAt:new Date(p.target.stamp+3600000).toISOString(),source:'https://site.api.espn.com/apis/site/v2/sports/tennis/atp/scoreboard'},old={profile:'atp',state:'rolled_back',rolledBackAt:new Date(now-day).toISOString()};
 assert.deepEqual(F.report([p],[r],{adapter:F.VERSION,profiles:{atp:old}},now).profiles.atp,old);
});
