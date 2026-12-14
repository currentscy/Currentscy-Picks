/* Frozen prospective pairs, verified regulation outcomes, league-level reversible default. */
'use strict';
const D=require('../ai-core/soccer-draw-risk.js'),R=require('../ai-core/soccer-accuracy-recovery.js'),K=['home','away','draw'];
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
  const rs=(groups[l]||[]).slice(-100),n=rs.length;
  let oldOnly=0,newOnly=0,oldHits=0,newHits=0,oldDraw=0,newDraw=0,oldBrier=0,newBrier=0,oldLog=0,newLog=0,oldDrawLoss=0,newDrawLoss=0;
  for(const r of rs){const a=+(D.pick(r.t.baseline)===r.actual),b=+(D.pick(r.t.candidate)===r.actual);oldHits+=a;newHits+=b;oldOnly+=+(a&&!b);newOnly+=+(b&&!a);oldDraw+=+(a&&r.actual==='draw');newDraw+=+(b&&r.actual==='draw');oldBrier+=loss(r.t.baseline,r.actual);newBrier+=loss(r.t.candidate,r.actual);oldLog-=Math.log(Math.max(1e-8,r.t.baseline[r.actual]));newLog-=Math.log(Math.max(1e-8,r.t.candidate[r.actual]));oldDrawLoss+=(r.t.baseline.draw-Number(r.actual==='draw'))**2;newDrawLoss+=(r.t.candidate.draw-Number(r.actual==='draw'))**2}
  const d=oldOnly+newOnly,oldP=d?tail(oldOnly,d):1,newP=d?tail(newOnly,d):1,enough=n>=40&&d>=15,previous=prior?.version===D.VERSION&&prior.leagues[l]?.state==='baseline'?'baseline':'draw';
  const revert=enough&&(oldHits-newHits)/n>=.05&&oldP<.025&&oldBrier<=newBrier&&oldLog<=newLog,restore=enough&&(newHits-oldHits)/n>=.05&&newP<.025&&newBrier<=oldBrier&&newLog<=oldLog;
  leagues[l]={state:revert?'baseline':restore?'draw':previous,n,oldOnly,newOnly,oldHits,newHits,oldDraw,newDraw,oldP,newP,oldBrier:n?oldBrier/n:null,newBrier:n?newBrier/n:null,oldLog:n?oldLog/n:null,newLog:n?newLog/n:null,oldDrawBrier:n?oldDrawLoss/n:null,newDrawBrier:n?newDrawLoss/n:null,reason:revert?'verified incumbent advantage':restore?'verified draw engine advantage':'retain default or previously proven state'};
 }
 return {schemaVersion:1,version:D.VERSION,generatedAt:new Date(now).toISOString(),default:'draw',leagues,rules:{minPairs:40,minDisagreements:15,minAccuracyDelta:.05,oneSidedP:.025,rolling:100,requireBrierAndLogloss:true},calibrated:false};
}
module.exports={report};
