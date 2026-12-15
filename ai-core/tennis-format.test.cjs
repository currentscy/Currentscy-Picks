const test=require('node:test'),assert=require('node:assert/strict'),F=require('./tennis-format.js');
const DAY=86400000,now=Date.parse('2026-12-12T20:00Z'),target={id:'tennis/atp:target',stamp:now+DAY,ids:['a','b'],names:['Alpha Player','Beta Player'],surface:'Hard',bestOf:3,tournament:'ATP Challenger'};
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' != '+b);
test('format rules distinguish standard, Grand Slam final set and Next Gen no-ad',()=>{
 const standard=F.rules(target),slam=F.rules({...target,bestOf:5,tournament:'Wimbledon'}),next=F.rules({...target,tournament:'Next Gen ATP Finals',bestOf:5});
 assert.equal(standard.finalTie,7);assert.equal(slam.finalTie,10);assert.equal(next.tieAt,3);assert.equal(next.noAd,true);assert.equal(F.rules({...target,bestOf:null}),null);assert.equal(F.rules({...target,tournament:'Laver Cup'}),null);
 assert.equal(F.validSet(7,5,standard),true);assert.equal(F.validSet(6,5,standard),false);assert.equal(F.validSet(4,3,next),true);assert.equal(F.validSet(5,3,next),false);
});
test('hold and tiebreak masses are symmetric and normalized',()=>{
 near(F.hold(.5),.5);near(F.hold(.5,true),.5);assert.ok(F.hold(.65)>F.hold(.65,true));near(F.tie(.65,.65,0,7),.5);near(F.tie(.65,.65,1,10),.5);
 const r=F.rules(target);for(const first of [0,1])near(F.setMass(r,.63,.59,first).reduce((a,b)=>a+b.mass,0),1);
 const s=F.simulateMatch(r,.63,.59);near(s.distribution.reduce((a,b)=>a+b.mass,0),1);near(s.sets[0].playedMass,1);near(s.sets[1].playedMass,1);assert.ok(s.sets[2].playedMass<1);assert.equal(s.winner,0);
});
test('result verification rejects extra sets, retirements and invalid scores',()=>{
 const m={...target,completed:true,winner:0,sets:[[6,7],[4,6]]};assert.equal(F.result(m).sets[1].tiebreak,true);
 assert.equal(F.result({...m,sets:[[6,7,6],[4,6,2]]}),null);assert.equal(F.result({...m,exceptional:true}),null);assert.equal(F.result({...m,winner:1}),null);assert.equal(F.result({...m,sets:[[6,6],[4,5]]}),null);
});
test('set-history fallback requires evidence and never supplies unobserved tiebreak probabilities',()=>{
 const row=(id,ids,winner,i)=>({...target,id:'tennis/atp:'+id,ids,names:ids,stamp:now-(40-i)*DAY,completed:true,winner,sets:winner===0?[[6,6],[3,4]]:[[3,4],[6,6]]});
 const rows=Array.from({length:12},(_,i)=>[row('a'+i,['a','x'+i],0,i),row('b'+i,['b','y'+i],1,i)]).flat(),e=F.histories(target,rows,now);
 assert.equal(e.players[0].matches,12);assert.equal(e.players[1].sets.w,0);const s=F.empiricalMatch(e.rules,e.players);near(s.distribution.reduce((a,b)=>a+b.mass,0),1);assert.equal(s.winner,0);assert.equal(s.sets[0].conditionalTiebreak,null);
 const baseline={version:'baseline',winner:0,projected:'2–0',sets:[0,0,null],score:.3};const p=F.challenge(target,rows,now,baseline);assert.equal(p.method,'format-matched-set-history');assert.equal(p.calibrated,false);
 const v=F.evaluate([p],[{...target,completed:true,winner:0,sets:[[6,6],[3,4]]}]);assert.equal(v.totals.candidateHits,1);assert.equal(v.totals.tiebreakN,0);assert.equal(F.challenge(target,rows.slice(0,2),now,baseline),null);
});

test('score-path model stops at match completion and counts tiebreak games correctly',()=>{
 const C=require('./tennis-score-competition.js'),r=F.rules(target),a=C.pathModel(r,server=>[{a:6,b:4,next:server,mass:1,tiebreak:false}]),b=C.pathModel(r,server=>[{a:7,b:6,next:1-server,mass:1,tiebreak:true}]);
 assert.equal(a.exact,'2–0');assert.equal(a.total,20);assert.equal(a.anyTie,0);assert.equal(a.sets[2].playedMass,0);assert.equal(b.total,26);assert.equal(b.anyTie,1);
 const q=C.fromServe({method:'serve-point-scoring',evidence:{servePointInputs:[.65,.59],decidingPointAdjustment:.005}},r);assert.ok(q.total>=12&&q.total<=39);near(q.sets[0].playedMass,1);assert.ok(q.sets[2].playedMass<1);
});
test('score competition grades actual sets only and rejects conflicting scores',()=>{
 const C=require('./tennis-score-competition.js'),M=require('./tennis.js'),history=Array.from({length:20},(_,i)=>({id:'tennis/atp:'+i,stamp:now-(5+i)*DAY,ids:i%2?['a','x'+i]:['b','x'+i],names:[i%2?'Alpha Player':'Beta Player','Opponent Player '+i],winner:0,completed:true,exceptional:false,bestOf:3,surface:'Hard',sets:[[6,6],[4,3]],stats:[{},{}]})),base={version:M.VERSION,forecastId:target.id+'|'+M.VERSION,matchId:target.id,target,asOf:new Date(now).toISOString(),winner:0,score:.2,coverage:75,summaries:[{n:20},{n:20}],projected:'2–0',sets:[0,0,null],setScores:[null,null,null]};
 const p=C.attach(base,base,history,null,null,now),o={forecastId:p.forecastId,matchId:p.matchId,stamp:target.stamp,ids:target.ids,actualWinner:'a',actualSets:[[6,4,7],[4,6,6]],observedAt:new Date(target.stamp+3600000).toISOString(),source:'https://site.api.espn.com/apis/site/v2/sports/tennis/atp/scoreboard'};
 assert.equal(p.winner,0);assert.deepEqual(p.scoreCompetition.models.empirical.samples,[10,10]);assert.deepEqual(C.actual(p,o),{exact:'2–1',total:33,tiebreak:1,set1:0,games1:'6–4',set2:1,games2:'4–6',set3:0,games3:'7–6'});assert.ok(C.rows([p],[o],target.stamp+7200000).length>0);assert.equal(C.rows([p],[o,{...o,actualSets:[[6,6],[4,4]]}],target.stamp+7200000).length,0);assert.match(M.scoreCompetitionPanel(p),/Expected total games/);
});
test('score challenger requires independent holdout and rolls back on fresh deterioration',()=>{
 const C=require('./tennis-score-competition.js'),row=(i,t,actual)=>({id:'match-'+i,profile:'total-test',metric:'total',incumbent:'empirical',at:t,settled:t+2000,actual,picks:{empirical:20,serve:26}});
 const train=Array.from({length:100},(_,i)=>row(i,now-(101-i)*DAY,26)),first=C.report(train,null,now);assert.equal(first.profiles['total-test'].state,'holdout');
 const hold=Array.from({length:50},(_,i)=>row(i+100,now+(i+1)*DAY,26)),activated=now+51*DAY,next=C.report([...train,...hold],first,activated);assert.equal(next.profiles['total-test'].state,'active');
 const fresh=Array.from({length:50},(_,i)=>row(i+150,activated+(i+1)*DAY,20)),rolled=C.report([...train,...hold,...fresh],next,activated+51*DAY);assert.equal(rolled.profiles['total-test'].state,'rolled_back');
});

test('score competition independently grades verified lower-tour results and skips absent sets',()=>{
 const C=require('./tennis-score-competition.js'),t={...target,id:'live-tennis:1000',providerTour:'itf',providerGender:'atp',providerIds:['101','102'],sourceMatchId:'1000'},asOf=new Date(now).toISOString();
 const p={matchId:t.id,forecastId:t.id+'|test',target:t,asOf,winner:0,shadowOnly:false,scoreCompetition:{version:C.VERSION,capturedAt:asOf,format:F.rules(t).key,metrics:Object.fromEntries(['exact','total','tiebreak','set1','set3','games1'].map(k=>[k,{profile:k,incumbent:'empirical',chosen:'empirical',picks:{empirical:{exact:'2–0',total:20,tiebreak:0,set1:0,set3:1,games1:'6–4'}[k]}}]))}};
 const o={matchId:t.id,stamp:t.stamp,asOf,observedAt:new Date(t.stamp+3600000).toISOString(),predicted:0,actual:0,status:'hit',source:'live-tennis-detail',providerIds:t.providerIds,actualSets:[[6,6],[4,4]],scoreProof:{valuebetennis:'v1',cito:'c1'}};
 const at=t.stamp+7200000,result=C.rows([p],[],at,[o]);assert.equal(result.length,5);assert.equal(result.find(r=>r.metric==='total').actual,20);assert.ok(!result.some(r=>r.metric==='set3'));
 assert.equal(C.rows([p],[],at,[{...o,scoreProof:{valuebetennis:'v1'}}]).length,0);
 assert.equal(C.rows([p],[],at,[{...o,providerIds:['102','101']}]).length,0);
 assert.equal(C.rows([p],[],at,[o,{...o,actualSets:[[6,6],[3,4]]}]).length,0);
 assert.equal(C.rows([{...p,shadowOnly:true}],[],at,[o]).length,0);
});
