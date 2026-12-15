/* One prospective winner-model competition per comparable fixture context. */
'use strict';
const M=require('./tennis.js'),C=require('./tennis-learning-checkpoint.js'),L=require('./paired-model-learning.js');
const VERSION='tennis-model-competition-v1',RULES=Object.freeze({train:100,holdout:50,minDisagreements:15,minDelta:.05,alpha:.025,monitor:50}),finite=Number.isFinite,ts=Date.parse;
function eligible(p,base,now){
 const t=p?.target,b=base?.target;
 return !!(t&&b&&p.matchId===base.matchId&&t.id===b.id&&t.stamp===b.stamp&&t.stamp>now&&p.asOf===base.asOf&&ts(p.asOf)===now&&M.confirmedPair(t.ids,t.names)&&t.ids.every((x,i)=>x===b.ids[i])&&[0,1].includes(p.winner)&&finite(p.score)&&Math.abs(p.score)>=.08&&Math.abs(p.score)<=1&&p.winner===(p.score>0?0:1)&&finite(p.coverage)&&p.coverage>=50&&p.coverage<=100&&p.summaries?.length===2&&p.summaries.every(s=>s.n>=10));
}
function context(t){
 const tour=t?.id?.match(/^tennis\/(atp|wta):/)?.[1]||t?.providerGender;
 if(!['atp','wta'].includes(tour))return null;
 const level=t.providerTour||(/challenger|wta[_ ]?125|\b125\b/i.test(t.tier||'')?'challenger':'main');
 return [tour,level,t.surfaceInferred?'unknown':t.surface||'unknown',t.bestOf||'unknown'].join('|');
}
function select(base,alternatives,policy,now){
 if(!eligible(base,base,now))return base;
 const scope=context(base.target);if(!scope)return base;
 const models={baseline:{p:base,signature:base.version}};
 for(const [name,v] of Object.entries(alternatives||{})){
  if(!['format','integrated','factor','individual','opponentContext','wtaSample'].includes(name)||!v?.signature||!eligible(v.model,base,now)||v.model.version===base.version)continue;
  models[name]={p:v.model,signature:String(v.signature)};
 }
 const keys=Object.keys(models).sort(),profile=scope+'|'+C.digest(keys.map(k=>[k,models[k].signature])),old=policy?.version===VERSION&&finite(ts(policy.observedAt))&&ts(policy.observedAt)<=now?policy.profiles?.[profile]:null;
 const rivals=keys.filter(k=>k!==old?.champion),validated=old?.state==='active'&&old.lock?.candidate===old.champion&&old.holdout===RULES.holdout&&finite(ts(old.lock.at))&&finite(ts(old.activatedAt))&&ts(old.lock.at)<ts(old.activatedAt)&&ts(old.activatedAt)<=now&&rivals.length>0&&rivals.every(k=>old.validation?.some(v=>v.rival===k&&v.n===RULES.holdout&&v.disagreements>=RULES.minDisagreements&&v.delta>=RULES.minDelta&&v.p<RULES.alpha/rivals.length));
 const chosen=validated&&models[old.champion]?old.champion:'baseline';
 const capture={version:VERSION,profile,scope,chosen,signatures:Object.fromEntries(keys.map(k=>[k,models[k].signature])),picks:Object.fromEntries(keys.map(k=>[k,models[k].p.winner])),policyActivatedAt:chosen==='baseline'?null:old.activatedAt};
 return {...models[chosen].p,modelCompetition:capture};
}
function rows(forecasts,outcomes,now,lowerResults=[]){
 const by=new Map(),bad=new Set(),lower=new Map(),lowerBad=new Set(),fixtureResults=new Map(),fixtureBad=new Set(),D=require('./tennis-daily.js');
 for(const o of outcomes||[]){if(!o?.forecastId||!o.matchId||!Array.isArray(o.ids)||o.ids.length!==2||!finite(ts(o.observedAt))||ts(o.observedAt)>now||ts(o.observedAt)<o.stamp)continue;const sig=C.digest([!!o.exceptional,o.actualWinner,[...o.ids].sort()]),prior=fixtureResults.get(o.matchId);if(prior&&prior!==sig)fixtureBad.add(o.matchId);else fixtureResults.set(o.matchId,sig);const old=by.get(o.forecastId);if(old&&(old.actualWinner!==o.actualWinner||!!old.exceptional!==!!o.exceptional||old.matchId!==o.matchId))bad.add(o.forecastId);else if(!old||ts(o.observedAt)<ts(old.observedAt))by.set(o.forecastId,o)}
 for(const o of lowerResults||[]){const old=lower.get(o.matchId);if(old&&(C.digest([old.actual,old.stamp,old.asOf,old.providerIds,old.status,old.predicted])!==C.digest([o.actual,o.stamp,o.asOf,o.providerIds,o.status,o.predicted])))lowerBad.add(o.matchId);else lower.set(o.matchId,o)}
 const out=new Map(),conflicts=new Set();
 for(const p of forecasts||[]){
  const c=p.modelCompetition,t=p.target,at=ts(p.asOf);if(c?.version!==VERSION||!t||p.competitionShadow||p.shadowOnly||fixtureBad.has(p.matchId)||c.scope!==context(t)||!finite(at)||at>=t.stamp||!c.picks||!c.signatures)continue;
  const keys=Object.keys(c.picks).sort();if(keys.length<2||!keys.includes('baseline')||!keys.every(k=>[0,1].includes(c.picks[k])&&typeof c.signatures[k]==='string')||c.picks[c.chosen]!==p.winner||c.profile!==c.scope+'|'+C.digest(keys.map(k=>[k,c.signatures[k]])))continue;
  let actual,settled,stamp;
  if(p.matchId?.startsWith('live-tennis:')){
   const o=lower.get(p.matchId);if(lowerBad.has(p.matchId)||!o||!['hit','miss'].includes(D.lowerSettlement(p,o,now).status))continue;
   actual=o.actual;settled=ts(o.observedAt);stamp=o.stamp;
  }else{
   const o=by.get(p.forecastId);if(!o||bad.has(p.forecastId)||o.exceptional||!M.settlementMatch(p,o,now))continue;actual=t.ids.indexOf(o.actualWinner);settled=ts(o.observedAt);stamp=o.stamp;
  }
  if(![0,1].includes(actual)||!finite(settled)||settled<stamp||settled>now||at>=stamp)continue;
  const row={id:p.matchId,profile:c.profile,scope:c.scope,at,stamp,settled,actual,picks:c.picks};
  const old=out.get(row.id);if(old&&C.digest(old)!==C.digest(row))conflicts.add(row.id);else out.set(row.id,row);
 }
 return [...out.values()].filter(r=>!conflicts.has(r.id)).sort((a,b)=>a.settled-b.settled||a.id.localeCompare(b.id));
}
function compare(rows,champion,rival){
 const m=L.metrics(rows.map(r=>({oldHit:+(r.picks[rival]===r.actual),newHit:+(r.picks[champion]===r.actual)})));
 return {rival,n:m.n,hits:m.newHits,rivalHits:m.oldHits,delta:m.accuracyDelta,disagreements:m.disagreements,p:m.pNew,pRival:m.pOld};
}
function report(rows,prior,now){
 const profiles={},readiness={};
 for(const row of rows||[]){for(const [candidate,pick] of Object.entries(row.picks||{})){if(candidate==='baseline')continue;const k=row.scope+'|'+candidate,z=readiness[k]??={paired:0,baselineHits:0,candidateHits:0,disagreements:0};z.paired++;z.baselineHits+=+(row.picks.baseline===row.actual);z.candidateHits+=+(pick===row.actual);z.disagreements+=+(pick!==row.picks.baseline)}}
 for(const key of new Set([...rows.map(r=>r.profile),...Object.keys(prior?.profiles||{})])){
  const all=rows.filter(r=>r.profile===key),prev=prior?.version===VERSION?prior.profiles?.[key]:null,names=Object.keys(all[0]?.picks||{}).sort(),base={scope:all[0]?.scope||prev?.scope||null,n:all.length,state:'collecting',champion:'baseline',candidates:names,counts:Object.fromEntries(names.map(k=>[k,all.filter(r=>r.picks[k]===r.actual).length]))};
  if(prev?.state==='rolled_back'||prev?.state==='rejected'||prev?.state==='quarantined'){profiles[key]={...prev,n:all.length,counts:base.counts};continue}
  let lock=prev?.lock;
  if(lock){
   const ready=ts(lock.at),train=all.filter(r=>r.settled<=ready).slice(0,RULES.train);
   if(!finite(ready)||ready>now||train.length!==RULES.train||C.digest(train)!==lock.digest){profiles[key]={...base,state:'quarantined',lock,reason:'Locked training evidence changed'};continue}
  }else{
   const train=all.slice(0,RULES.train);
   if(train.length<RULES.train){profiles[key]=base;continue}
   const scores=names.map(k=>({k,hits:train.filter(r=>r.picks[k]===r.actual).length})).sort((a,b)=>b.hits-a.hits||a.k.localeCompare(b.k));
   if(scores[0].k==='baseline'||scores[0].hits<=scores[1].hits){profiles[key]={...base,reason:'No unique challenger leader on training cohort'};continue}
   lock={at:new Date(now).toISOString(),digest:C.digest(train),candidate:scores[0].k,training:scores};
  }
  const after=all.filter(r=>r.at>ts(lock.at)),hold=after.slice(0,RULES.holdout),rivals=names.filter(k=>k!==lock.candidate),validation=rivals.map(k=>compare(hold,lock.candidate,k));
  const pass=hold.length===RULES.holdout&&validation.every(v=>v.disagreements>=RULES.minDisagreements&&v.delta>=RULES.minDelta&&v.p<RULES.alpha/rivals.length);
  const fixed={...base,lock,holdout:hold.length,validation,holdoutDigest:C.digest(hold)};
  if(prev?.state==='active'&&(!pass||prev.holdoutDigest!==fixed.holdoutDigest)){profiles[key]={...fixed,state:'quarantined',reason:'Validated holdout evidence changed'};continue}
  if(!pass){profiles[key]={...fixed,state:hold.length===RULES.holdout?'rejected':'holdout',reason:'Awaiting independent superiority against every eligible rival'};continue}
  const activatedAt=prev?.activatedAt||new Date(now).toISOString(),fresh=all.filter(r=>r.at>ts(activatedAt)),blocks=Math.floor(fresh.length/RULES.monitor),reviewed=prev?.monitorReviewed||0;let monitor=prev?.monitor||[],rollback=false,monitorReviewed=reviewed;
  for(let i=reviewed;i<blocks;i++){monitor=rivals.map(k=>compare(fresh.slice(i*RULES.monitor,(i+1)*RULES.monitor),lock.candidate,k));monitorReviewed=i+1;const alpha=RULES.alpha/((i+1)*(i+2)*rivals.length);if(monitor.some(v=>v.disagreements>=RULES.minDisagreements&&v.delta<=-RULES.minDelta&&v.pRival<alpha)){rollback=true;break}}
  profiles[key]={...fixed,state:rollback?'rolled_back':'active',champion:rollback?'baseline':lock.candidate,activatedAt,monitor,monitorReviewed,reason:rollback?'Fresh paired results favor a rival':'Prospective holdout passed against all eligible rivals'};
 }
 return {version:VERSION,observedAt:new Date(now).toISOString(),profiles,readiness,rules:RULES,note:'Winner accuracy on common fixtures only; no probability claim. Unvalidated contexts use baseline. Historical forecasts immutable.'};
}
module.exports={VERSION,RULES,select,rows,report,context};
