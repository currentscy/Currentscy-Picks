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
