/* Frozen prospective pairs, verified regulation outcomes, league-level reversible default. */
'use strict';
const D=require('../ai-core/soccer-draw-risk.js'),R=require('../ai-core/soccer-accuracy-recovery.js'),K=['home','away','draw'];
const Learning=require('../ai-core/paired-model-learning.js');
const tail=(wins,n)=>{let p=2**(-n),s=0;for(let k=0;k<=n;k++){if(k>=wins)s+=p;p*= (n-k)/(k+1)}return s};
const loss=(p,y)=>K.reduce((s,k)=>s+(p[k]-Number(k===y))**2,0);
function report(predictions,results,prior,now){
 const by=new Map(predictions.map(p=>[p.id,p])),groups={},leagues={};
 for(const r of R.rows(predictions.filter(p=>p.modelVersion===D.MODEL),results,now)){
  const t=by.get(r.id)?.soccerDrawRisk,at=Date.parse(t?.observedAt);
  if(t?.version!==D.VERSION||!D.valid(t.baseline)||!D.valid(t.candidate)||!D.valid(r.prob)||typeof t.active!=='boolean'||!Number.isFinite(at)||at>r.at||at>=r.kick||!Number.isFinite(t.multiplier)||t.multiplier<1.05||t.multiplier>1.6)continue;
  const den=1+t.baseline.draw*(t.multiplier-1);
  if(K.some(k=>Math.abs(t.candidate[k]-t.baseline[k]*(k==='draw'?t.multiplier:1)/den)>1e-8||Math.abs(r.prob[k]-(t.active?t.candidate:t.baseline)[k])>1e-8)||r.chosen!==D.pick(r.prob))continue;
  (groups[r.league]??=[]).push({...r,t});
 }
 for(const l of new Set([...Object.keys(groups),...Object.keys(prior?.leagues||{})])){
  const rows=(groups[l]||[]).map(r=>({id:r.id,at:r.at,stamp:r.kick,settled:r.settled,actual:r.actual,oldHit:+(D.pick(r.t.baseline)===r.actual),newHit:+(D.pick(r.t.candidate)===r.actual),oldBrier:loss(r.t.baseline,r.actual),newBrier:loss(r.t.candidate,r.actual),oldLog:-Math.log(Math.max(1e-8,r.t.baseline[r.actual])),newLog:-Math.log(Math.max(1e-8,r.t.candidate[r.actual])),oldDrawBrier:(r.t.baseline.draw-Number(r.actual==='draw'))**2,newDrawBrier:(r.t.candidate.draw-Number(r.actual==='draw'))**2}));
  leagues[l]=Learning.decide(rows,prior?.version===D.VERSION?prior.leagues?.[l]:null,now,{candidate:'draw',lossPairs:[['oldBrier','newBrier'],['oldLog','newLog']]});
 }
 return {schemaVersion:1,version:D.VERSION,generatedAt:new Date(now).toISOString(),default:'draw',leagues,rules:{...Learning.RULES,requireBrierAndLogloss:true},calibrated:false};
}
module.exports={report};
