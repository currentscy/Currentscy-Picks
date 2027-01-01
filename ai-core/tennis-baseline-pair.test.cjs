'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),C=require('./tennis-model-competition.js'),D=require('./tennis-learning-checkpoint.js');
const day=86400000,start=Date.parse('2026-01-01T00:00:00Z'),now=start+200*day,scope='wta|main|Hard|3',base='base-v',candidate='opponent-v';
function evidence(count=160,reverseFrom=Infinity){
 return Array.from({length:count},(_,i)=>{const stamp=start+(i+1)*day,at=stamp-3600000,actual=i>=reverseFrom?1:0,picks={baseline:1,opponentContext:0},signatures={baseline:base,opponentContext:candidate};
  if(i%2){picks.format=1;signatures.format='format-v'}
  const profile=scope+'|'+D.digest(Object.keys(picks).sort().map(k=>[k,signatures[k]]));
  return {id:'fixture'+i,profile,scope,at,stamp,settled:stamp+3600000,actual,picks,signatures};
 });
}
function models(at=now){
 const target={id:'tennis/wta:future',ids:['a1','b2'],names:['Alice Example','Betty Example'],stamp:at+day,bestOf:3,surface:'Hard',providerTour:'main'};
 const p={matchId:target.id,target,asOf:new Date(at).toISOString(),version:base,winner:1,score:-.2,coverage:80,summaries:[{n:20},{n:20}]};
 return {p,q:{...p,version:candidate,winner:0,score:.2}};
}
test('same challenger evidence survives changes to optional rival availability and reaches actual production selection',()=>{
 const rows=evidence(),report=C.report(rows,null,now),key=C.pairKey(scope,'opponentContext',base,candidate),pair=report.pairProfiles[key];
 assert.equal(pair.n,160);assert.equal(pair.state,'active');assert.equal(pair.training.n,100);assert.equal(pair.validation.n,50);
 assert.ok(Object.values(report.profiles).every(x=>x.n===80&&x.state==='collecting'));
 const {p,q}=models(),chosen=C.select(p,{opponentContext:{model:q,signature:candidate}},report,now);
 assert.equal(chosen.winner,0);assert.equal(chosen.modelCompetition.pairPolicy,C.PAIR_VERSION);
 assert.equal(C.select(p,{opponentContext:{model:q,signature:'changed-version'}},report,now).winner,1);
 const other={...p,target:{...p.target,surface:'Clay'}},otherQ={...q,target:other.target};
 assert.equal(C.select(other,{opponentContext:{model:otherQ,signature:candidate}},report,now).winner,1);
});
test('later contrary observations reject candidate and locked captures cannot be rewritten',()=>{
 const key=C.pairKey(scope,'opponentContext',base,candidate),rejected=C.report(evidence(160,100),null,now);
 assert.equal(rejected.pairProfiles[key].state,'rejected');
 const report=C.report(evidence(),null,now),changed=evidence().map((x,i)=>i===0?{...x,actual:1}:x);
 assert.equal(C.report(changed,report,now+day).pairProfiles[key].state,'quarantined');
 const {p,q}=models(),selected=C.select(p,{opponentContext:{model:q,signature:candidate}},rejected,now);assert.equal(selected.winner,1);
});
test('a later overlapping capture cannot masquerade as independent heldout evidence',()=>{
 const rows=evidence().map((x,i)=>i>=100?{...x,at:start+day}:x),report=C.report(rows,null,now),key=C.pairKey(scope,'opponentContext',base,candidate);
 assert.equal(report.pairProfiles[key].state,'holdout');assert.equal(report.pairProfiles[key].validation.n,0);
});
