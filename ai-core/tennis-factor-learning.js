/* Tennis factor competition; immutable pre-match input, one validated change per tour. */
(function(root){'use strict';
const VERSION='tennis-expanded-factor-v2',LABELS=Object.freeze(['Serve and return','Court surface','Opponent-adjusted form','Comparable opponent strength','Historical strength','Rest interval','Deciding-set record',"Head-to-head","Official ranking","First-set form","Straight-set performance","Comeback performance","Recent workload"]),finite=Number.isFinite,ts=Date.parse;
const deps=()=>({T:root.CurrentscyTennis||(typeof require==='function'?require('./tennis.js'):null),P:root.CurrentscyFactorPolicy||(typeof require==='function'?require('./factor-policy.js'):null)});
function input(p){
 const {T}=deps(),t=p?.target,f=p?.features,k=t?.id?.match(/^tennis\/(atp|wta):/)?.[1],at=ts(p?.asOf);
 if(!T||!k||t.tourVerified!==k||p.version!==T.VERSION||p.matchId!==t.id||!finite(t.stamp)||!finite(at)||at>=t.stamp||!T.confirmedPair(t.ids,t.names)||!Array.isArray(f)||!f.length||new Set(f.map(x=>x.label)).size!==f.length||!f.every(x=>LABELS.includes(x.label)&&finite(x.weight)&&x.weight>0&&finite(x.value)&&Math.abs(x.value)<=1)||p.summaries?.length!==2||!p.summaries.every(s=>Number.isInteger(s.n)&&s.n>=10)||!finite(p.coverage)||p.coverage<50||Math.abs(f.filter(x=>!x.provisional).reduce((a,x)=>a+x.weight,0)-p.coverage)>1e-9||f.filter(x=>x.provisional).reduce((a,x)=>a+x.weight,0)>p.coverage*.028+1e-9||![0,1].includes(p.winner)||!finite(p.score)||Math.abs(T.featureScore(f)-p.score)>1e-12||Math.abs(p.score)<.08||p.winner!==(p.score>0?0:1))return null;
 return {k,at,kick:t.stamp,ids:t.ids,features:f,side:p.winner};
}
// Retain only original factor evidence when a format/integrated model becomes
// the published forecast. The original forecast's ID still owns settlement.
function rememberBaseline(p,base){
 const i=input(base);
 if(!i||p===base||p?.version===base.version||!p?.forecastId||p.matchId!==base.matchId||p.target?.stamp!==i.kick||p.asOf!==base.asOf||p.target?.ids?.length!==2||!i.ids.every((id,j)=>id===p.target.ids[j]))return p;
 return {...p,factorBaseline:{version:base.version,winner:base.winner,score:base.score,coverage:base.coverage,summaries:base.summaries.map(s=>({n:s.n})),features:base.features.map(f=>({label:f.label,value:f.value,weight:f.weight,...(f.provisional?{provisional:true}:{})}))}};
}
function learningInput(p){
 if(input(p))return p;
 const {T}=deps(),b=p?.factorBaseline;
 if(!T||!b||b.version!==T.VERSION||!p.forecastId||![0,1].includes(p.winner)||!p.formatProduction&&!p.integratedProduction&&!p.tennisFactorLearning&&!p.individualLearning?.activationId&&!['opponentContext','wtaSample'].includes(p.modelCompetition?.chosen))return null;
 const q={...p,...b,forecastId:p.forecastId,target:p.target,matchId:p.matchId,asOf:p.asOf};
 return input(q)?q:null;
}
function candidate(p,factor,multiplier){
 const {T,P}=deps(),i=input(p),f=i?.features.find(x=>x.label===factor);
 if(!i||!f||!P||!P.candidateWeights({[factor]:f.weight},[factor]).some(x=>Math.abs(x.multiplier-multiplier)<1e-12))return null;
 if(factor==='Court surface'&&(!p.target.surface||p.target.surfaceInferred))return null;
 const weights={[factor]:f.weight*multiplier},score=T.featureScore(i.features,weights);
 if(!finite(score))return null;
 return Math.abs(score)<.08?{side:i.side,score:p.score,weights,retained:true}:{side:score>0?0:1,score,weights,retained:false};
}
function pairs(forecasts,outcomes,now){
 const {T}=deps(),by=new Map(),bad=new Set();
 for(const r of outcomes||[]){if(!r?.forecastId||r.exceptional||!finite(r.stamp)||!finite(ts(r.observedAt))||ts(r.observedAt)<r.stamp||ts(r.observedAt)>now||!Array.isArray(r.ids)||r.ids.length!==2||new Set(r.ids).size!==2||!r.ids.includes(r.actualWinner))continue;const old=by.get(r.forecastId);if(old&&(old.actualWinner!==r.actualWinner||old.stamp!==r.stamp))bad.add(r.forecastId);else if(!old||ts(r.observedAt)<ts(old.observedAt))by.set(r.forecastId,r)}
 const seen=new Set(),out=[];for(const published of [...(forecasts||[])].sort((a,b)=>ts(a.asOf)-ts(b.asOf))){const p=learningInput(published);if(!p)continue;const i=input(p),r=by.get(p.forecastId);if(!i||!r||bad.has(p.forecastId)||seen.has(p.matchId)||!T.settlementMatch(p,r,now))continue;seen.add(p.matchId);out.push({p,...i,kick:r.stamp,observed:ts(r.observedAt),actual:i.ids.indexOf(r.actualWinner)})}
 return out.sort((a,b)=>a.kick-b.kick||a.p.matchId.localeCompare(b.p.matchId));
}
// Squared signed-margin error is a ranking loss, not a calibrated probability or Brier score.
function metrics(rows,factor,multiplier){let n=0,b=0,c=0,baselineLoss=0,candidateLoss=0;for(const x of rows){const q=candidate(x.p,factor,multiplier);if(!q)continue;const sign=x.actual===0?1:-1;n++;b+=Number(x.side===x.actual);c+=Number(q.side===x.actual);baselineLoss+=(1-sign*x.p.score)**2;candidateLoss+=(1-sign*q.score)**2}return {n,baselineHits:b,candidateHits:c,accuracyDelta:n?(c-b)/n:null,baselineLoss:n?baselineLoss/n:null,candidateLoss:n?candidateLoss/n:null,delta:n&&baselineLoss>1e-12?(baselineLoss-candidateLoss)/baselineLoss:null}}
function active(config,k,now){const {P}=deps(),v=config?.profiles?.[k];return config?.adapter===VERSION&&v?.profile===k&&LABELS.includes(v.factor)&&[.95,.975,1.025,1.05].includes(v.multiplier)&&v.validation?.metric==='signed-margin-loss-relative-v1'&&v.validation?.trainAccuracyDelta>=0&&v.validation?.holdoutAccuracyDelta>=0&&P?.valid(config,v,now)?v:null}
function report(forecasts,outcomes,prior,now){
 const {P}=deps(),all=pairs(forecasts,outcomes,now),profiles={};
 for(const k of ['atp','wta']){
  const prev=prior?.adapter===VERSION?prior.profiles?.[k]:null,rows=all.filter(x=>x.k===k),base={profile:k,state:'hold',factor:null,multiplier:1,validation:null};
  if(prev?.state==='active'){
   const v=active({schemaVersion:1,adapter:VERSION,generatedAt:new Date(now).toISOString(),profiles:{[k]:prev}},k,now);
   if(v){const monitor=metrics(rows.filter(x=>x.at>ts(v.activatedAt)&&candidate(x.p,v.factor,v.multiplier)).slice(-50),v.factor,v.multiplier);profiles[k]=monitor.n===50&&(monitor.delta<=-.03||monitor.accuracyDelta<=-.03)?{...v,state:'rolled_back',monitor,rolledBackAt:new Date(now).toISOString()}: {...v,monitor};continue}
   profiles[k]={...base,reason:'Invalid prior policy'};continue;
  }
  // A rollback starts a fresh learning epoch. Never train on pre-rollback captures.
  const rollbackCutoff=prev?.state==='rolled_back'?ts(prev.rolledBackAt):ts(prev?.epochStart);
  const cutoff=Math.max(finite(rollbackCutoff)?rollbackCutoff:-Infinity,prev?.state!=='rolled_back'&&finite(ts(prev?.validation?.lastResultAt))&&prev?.validation?.holdout>=P.RULES.minHoldout?ts(prev.validation.lastResultAt):-Infinity);
  if(finite(rollbackCutoff))base.epochStart=new Date(rollbackCutoff).toISOString();
  if(prev?.state==='rolled_back'&&(!finite(rollbackCutoff)||rows.filter(x=>x.at>cutoff).length<P.RULES.minTrain)){profiles[k]=prev;continue}
  const available=rows.filter(x=>x.at>cutoff),trials=[];
  // Once training selects a challenger, resume that exact competition on
  // independent holdout results instead of replaying all factor trials.
  const pin=prev?.state!=='rolled_back'&&prev?.candidate&&prev.validation?.holdout<P.RULES.minHoldout?prev:null;
  const specs=pin?P.candidateWeights({[pin.candidate.factor]:1},[pin.candidate.factor]).filter(q=>q.multiplier===pin.candidate.multiplier&&LABELS.includes(pin.candidate.factor)).map(q=>({factor:pin.candidate.factor,multiplier:q.multiplier})):LABELS.flatMap(factor=>P.candidateWeights({[factor]:1},[factor]).map(q=>({factor,multiplier:q.multiplier})));
  for(const {factor,multiplier} of specs){
   const eligible=available.filter(x=>candidate(x.p,factor,multiplier)),train=eligible.slice(0,P.RULES.minTrain),m=metrics(train,factor,multiplier);trials.push({factor,multiplier,train,m,eligible:eligible.length})
  }
  const best=pin?null:trials.filter(t=>t.m.n===P.RULES.minTrain&&t.m.delta>0&&t.m.accuracyDelta>=0).sort((a,b)=>b.m.delta-a.m.delta||Math.abs(a.multiplier-1)-Math.abs(b.multiplier-1)||LABELS.indexOf(a.factor)-LABELS.indexOf(b.factor)||a.multiplier-b.multiplier)[0];
  const counts=Object.fromEntries(LABELS.map(f=>[f,pin?available.filter(x=>candidate(x.p,f,.95)).length:Math.max(0,...trials.filter(t=>t.factor===f).map(t=>t.eligible))]));
  const pinned=pin?trials.find(t=>t.m.n===P.RULES.minTrain&&JSON.stringify(t.train.map(x=>x.p.matchId))===JSON.stringify(pin.validation.trainIds)&&finite(ts(pin.validation.trainingReadyAt))&&t.train.every(x=>x.observed<=ts(pin.validation.trainingReadyAt))&&(!pin.validation.trainMetrics||Object.keys(t.m).every(key=>t.m[key]===pin.validation.trainMetrics[key]))):null;
  if(pin&&!pinned){profiles[k]={...pin,state:'hold',counts,trainingTrials:trials.length,reason:'Pinned training data changed; no promotion'};continue}
  const b=pinned||best;
  if(!b){profiles[k]={...base,counts,trainingTrials:trials.length,validation:prev?.state==='rolled_back'?null:prev?.validation||null,reason:'Awaiting positive training evidence'};continue}
  const ready=pin?ts(pin.validation.trainingReadyAt):Math.max(...trials.flatMap(t=>t.train.map(x=>x.observed))),hold=available.filter(x=>x.at>ready&&x.kick>ready&&candidate(x.p,b.factor,b.multiplier)).slice(0,P.RULES.minHoldout),hm=metrics(hold,b.factor,b.multiplier),validation={metric:'signed-margin-loss-relative-v1',train:b.m.n,holdout:hm.n,trainingDelta:b.m.delta,delta:hm.delta,trainAccuracyDelta:b.m.accuracyDelta,holdoutAccuracyDelta:hm.accuracyDelta,trainingReadyAt:new Date(ready).toISOString(),trainMetrics:b.m,holdoutMetrics:hm,equalCoverage:true,productionParity:true,trainIds:b.train.map(x=>x.p.matchId),holdoutIds:hold.map(x=>x.p.matchId),lastResultAt:hold.length?new Date(Math.max(...hold.map(x=>x.observed))).toISOString():null};
  const v={...base,counts,trainingTrials:trials.length,candidate:{factor:b.factor,multiplier:b.multiplier},factor:b.factor,multiplier:b.multiplier,validation,reason:'Awaiting independent holdout'};
  if(hm.n===P.RULES.minHoldout){if(b.m.delta>0&&b.m.accuracyDelta>=0&&hm.delta>=P.RULES.minImprovement&&hm.accuracyDelta>=0){v.state='active';v.activationId=VERSION+'|'+k+'|'+new Date(now).toISOString();v.activatedAt=new Date(now).toISOString();v.reason='Independent holdout passed'}else v.reason='Independent holdout failed; next trial requires new data'}
  profiles[k]=v;
 }
 return {schemaVersion:1,adapter:VERSION,generatedAt:new Date(now).toISOString(),factors:LABELS,profiles,note:'Archived-input replay; ATP/WTA separate, one factor at a time; relative signed-margin loss improvement with no winner-accuracy regression; no probability claim.'}
}
function apply(p,rows,config,now){const {T}=deps(),i=input(p),v=i&&active(config,i.k,now);if(!v||i.kick<=now||i.at!==now)return p;const q=candidate(p,v.factor,v.multiplier);if(!q||q.retained)return p;const next=T.build(p.target,rows,now,q.weights);if(next.winner!==q.side||Math.abs(next.score-q.score)>1e-12)return p;return {...next,version:T.VERSION+'+'+VERSION,forecastId:p.matchId+'|'+T.VERSION+'+'+VERSION,tennisFactorLearning:{baseVersion:T.VERSION,profile:i.k,factor:v.factor,multiplier:v.multiplier,activationId:v.activationId,baseline:{winner:p.winner,score:p.score,projected:p.projected},candidate:{winner:next.winner,score:next.score,projected:next.projected}}}}
const api={VERSION,LABELS,input,rememberBaseline,learningInput,candidate,pairs,metrics,active,report,apply};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyTennisFactorLearning=api;
})(typeof window!=='undefined'?window:globalThis);
