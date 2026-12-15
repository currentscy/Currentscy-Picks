'use strict';
// Calibrate candidate winner confidence in a strictly later, independent cohort.
// No ranking score is assumed to be a probability. No automatic promotion.
const VERSION='basketball-calibration-v1',ts=Date.parse,finite=Number.isFinite;
const thresholds={'shooting-v1':.075,'historical-lineup-net-v1':8,'team-defense-v1':8,'tactical-agreement-v1':null,'rotation-reliability-v2':5};
const clamp=p=>Math.max(.01,Math.min(.99,p));
function bucket(policy,edge){if(!Object.hasOwn(thresholds,policy)||!finite(edge))return null;return thresholds[policy]===null?'agreement':Math.abs(edge)>=thresholds[policy]?'strong':'moderate'}
function metrics(rows,fn){
 const bins=Array.from({length:5},()=>({n:0,probabilitySum:0,hits:0}));let brier=0,logLoss=0,hits=0;
 for(const r of rows){const p=clamp(fn(r)),y=r.candidate;brier+=(p-y)**2;logLoss-=y*Math.log(p)+(1-y)*Math.log(1-p);hits+=Number((p>=.5)===!!y);const b=bins[Math.min(4,Math.floor(p*5))];b.n++;b.probabilitySum+=p;b.hits+=y}
 return {n:rows.length,brier:rows.length?brier/rows.length:null,logLoss:rows.length?logLoss/rows.length:null,accuracy:rows.length?hits/rows.length:null,ece:rows.length?bins.reduce((s,b)=>s+Math.abs(b.probabilitySum-b.hits),0)/rows.length:null,bins:bins.map(b=>({n:b.n,meanProbability:b.n?b.probabilitySum/b.n:null,observedRate:b.n?b.hits/b.n:null}))}
}
function evaluate(policy,rows){
 const unique=new Map(),bad=new Set();
 for(const r of rows||[]){const captured=ts(r.capturedAt),kick=ts(r.kickoff),observed=ts(r.observedAt),b=bucket(policy,r.edge);
  if(!r.fixtureKey||!b||![captured,kick,observed].every(finite)||captured>=kick||kick>=observed||![0,1].includes(r.candidate))continue;
  const old=unique.get(r.fixtureKey);if(old&&JSON.stringify(old)!==JSON.stringify(r))bad.add(r.fixtureKey);else if(!old)unique.set(r.fixtureKey,r)
 }
 const all=[...unique.values()].filter(r=>!bad.has(r.fixtureKey)).sort((a,b)=>ts(a.capturedAt)-ts(b.capturedAt)||a.fixtureKey.localeCompare(b.fixtureKey));
 const base={settled:all.length,conflictingFixtures:bad.size,training:0,holdout:0,productionEligible:false,automaticActivation:false};
 if(all.length<60)return {...base,state:'insufficient_training'};
 // Freeze the first 60 pregame captures, then allow evaluation only after every training result was observed.
 const train=all.slice(0,60),cut=Math.max(...train.map(r=>ts(r.observedAt))),hold=all.slice(60).filter(r=>ts(r.capturedAt)>cut);
 const rate=(train.reduce((n,r)=>n+r.candidate,0)+5)/(train.length+10),counts={};
 for(const r of train){const k=bucket(policy,r.edge),v=counts[k]||{n:0,hits:0};v.n++;v.hits+=r.candidate;counts[k]=v}
 const estimates=Object.fromEntries(Object.entries(counts).map(([k,v])=>[k,{...v,probability:thresholds[policy]===null?rate:(v.hits+10*rate)/(v.n+10)}]));
 const summary={...base,training:train.length,holdout:hold.length,excludedOverlapping:all.length-train.length-hold.length,trainingResultsThrough:new Date(cut).toISOString(),trainingBaseRate:rate,estimates};
 if(hold.length<30)return {...summary,state:'insufficient_independent_holdout'};
 const calibrated=metrics(hold,r=>estimates[bucket(policy,r.edge)]?.probability??rate),constant=metrics(hold,()=>rate),neutral=metrics(hold,()=>.5);
 return {...summary,calibrated,constant,neutral,state:calibrated.brier<Math.min(constant.brier,neutral.brier)&&calibrated.logLoss<Math.min(constant.logLoss,neutral.logLoss)?'manual_review_required':'hold_no_calibration_improvement'}
}
module.exports={VERSION,evaluate};
