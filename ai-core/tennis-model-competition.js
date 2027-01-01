/* One prospective winner-model competition per comparable fixture context. */
'use strict';
const M=require('./tennis.js'),C=require('./tennis-learning-checkpoint.js'),L=require('./paired-model-learning.js');
const VERSION='tennis-model-competition-v1',PAIR_VERSION='tennis-baseline-pair-v1',CANDIDATES=['format','integrated','factor','individual','opponentContext','wtaSample'],RULES=Object.freeze({train:100,holdout:50,minDisagreements:15,minDelta:.05,alpha:.025,monitor:50}),finite=Number.isFinite,ts=Date.parse;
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
  if(!CANDIDATES.includes(name)||!v?.signature||!eligible(v.model,base,now)||v.model.version===base.version)continue;
  models[name]={p:v.model,signature:String(v.signature)};
 }
 const keys=Object.keys(models).sort(),profile=scope+'|'+C.digest(keys.map(k=>[k,models[k].signature])),old=policy?.version===VERSION&&finite(ts(policy.observedAt))&&ts(policy.observedAt)<=now?policy.profiles?.[profile]:null;
 const rivals=keys.filter(k=>k!==old?.champion),validated=old?.state==='active'&&old.lock?.candidate===old.champion&&old.holdout===RULES.holdout&&finite(ts(old.lock.at))&&finite(ts(old.activatedAt))&&ts(old.lock.at)<ts(old.activatedAt)&&ts(old.activatedAt)<=now&&rivals.length>0&&rivals.every(k=>old.validation?.some(v=>v.rival===k&&v.n===RULES.holdout&&v.disagreements>=RULES.minDisagreements&&v.delta>=RULES.minDelta&&v.p<RULES.alpha/rivals.length));
 // Different availability of other challengers must not fragment the evidence
 // for the same baseline/candidate pair. The original all-rival champion
 // still takes precedence; a paired champion must be unique for this fixture.
 const pairCandidates=keys.filter(name=>name!=='baseline'&&pairActive(policy,scope,name,models.baseline.signature,models[name].signature,now));
 const paired=!validated&&pairCandidates.length===1?pairCandidates[0]:null;
 const chosen=validated&&models[old.champion]?old.champion:paired||'baseline';
 const capture={version:VERSION,profile,scope,chosen,signatures:Object.fromEntries(keys.map(k=>[k,models[k].signature])),picks:Object.fromEntries(keys.map(k=>[k,models[k].p.winner])),policyActivatedAt:chosen==='baseline'?null:paired?policy.pairProfiles[pairKey(scope,paired,models.baseline.signature,models[paired].signature)].activatedAt:old.activatedAt,...(paired?{pairPolicy:PAIR_VERSION}:{} )};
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
  const row={id:p.matchId,profile:c.profile,scope:c.scope,at,stamp,settled,actual,picks:c.picks,signatures:c.signatures};
  const old=out.get(row.id);if(old&&C.digest(old)!==C.digest(row))conflicts.add(row.id);else out.set(row.id,row);
 }
 return [...out.values()].filter(r=>!conflicts.has(r.id)).sort((a,b)=>a.settled-b.settled||a.id.localeCompare(b.id));
}
function compare(rows,champion,rival){
 const m=L.metrics(rows.map(r=>({oldHit:+(r.picks[rival]===r.actual),newHit:+(r.picks[champion]===r.actual)})));
 return {rival,n:m.n,hits:m.newHits,rivalHits:m.oldHits,delta:m.accuracyDelta,disagreements:m.disagreements,p:m.pNew,pRival:m.pOld};
}
function pairKey(scope,name,base,candidate){return scope+'|'+C.digest([PAIR_VERSION,name,base,candidate]);}
// Retain the legacy cohort digest schema: adding signatures for the paired
// learner cannot invalidate a previously locked multi-rival champion.
const legacyRows=rows=>rows.map(({signatures,...r})=>r);
function pairActive(policy,scope,name,base,candidate,now){
 const q=policy?.pairVersion===PAIR_VERSION&&finite(ts(policy.observedAt))&&ts(policy.observedAt)<=now?policy.pairProfiles?.[pairKey(scope,name,base,candidate)]:null;
 return !!(q?.state==='active'&&q.scope===scope&&q.name===name&&q.base===base&&q.candidate===candidate&&q.training?.n===RULES.train&&q.training.delta>0&&q.validation?.n===RULES.holdout&&q.validation.delta>=RULES.minDelta&&q.validation.disagreements>=RULES.minDisagreements&&q.validation.p<RULES.alpha/CANDIDATES.length&&finite(ts(q.lock?.at))&&finite(ts(q.activatedAt))&&ts(q.lock.at)<ts(q.activatedAt)&&ts(q.activatedAt)<=now);
}
function pairReport(rows,prior,now){
 const groups=new Map(),profiles={},seen=new Map(),bad=new Set();
 for(const r of rows||[]){
  if(!r?.scope||!r.id||!finite(r.at)||!finite(r.stamp)||!finite(r.settled)||!(r.at<r.stamp&&r.stamp<=r.settled&&r.settled<=now)||![0,1].includes(r.actual)||![0,1].includes(r.picks?.baseline)||typeof r.signatures?.baseline!=='string')continue;
  for(const name of CANDIDATES){if(![0,1].includes(r.picks[name])||typeof r.signatures[name]!=='string')continue;
   const base=r.signatures.baseline,candidate=r.signatures[name],k=pairKey(r.scope,name,base,candidate),id=k+'|'+r.id;
   const x={id:r.id,scope:r.scope,name,base,candidate,at:r.at,stamp:r.stamp,settled:r.settled,actual:r.actual,picks:{baseline:r.picks.baseline,[name]:r.picks[name]}};
   if(seen.has(id)&&C.digest(seen.get(id))!==C.digest(x))bad.add(id);else seen.set(id,x);
  }
 }
 for(const [id,x] of seen)if(!bad.has(id)){const k=pairKey(x.scope,x.name,x.base,x.candidate);(groups.get(k)||groups.set(k,[]).get(k)).push(x)}
 for(const key of new Set([...groups.keys(),...Object.keys(prior?.pairVersion===PAIR_VERSION?prior.pairProfiles||{}:{})])){
  const all=(groups.get(key)||[]).sort((a,b)=>a.settled-b.settled||a.id.localeCompare(b.id)),old=prior?.pairVersion===PAIR_VERSION?prior.pairProfiles?.[key]:null,first=all[0]||old;
  const {scope,name,base,candidate}=first,common={scope,name,base,candidate,n:all.length,state:'collecting'},train=all.slice(0,RULES.train),training=compare(train,name,'baseline');
  if(['rejected','rolled_back','quarantined'].includes(old?.state)){profiles[key]={...old,n:all.length};continue}
  if(train.length<RULES.train){profiles[key]=old?.lock?{...old,n:all.length,state:'quarantined',reason:'Locked pair evidence missing'}:{...common,training};continue}
  const ready=Math.max(...train.map(x=>x.settled)),lock={at:new Date(ready).toISOString(),digest:C.digest(train)};
  if(old?.lock&&C.digest(old.lock)!==C.digest(lock)){profiles[key]={...old,n:all.length,state:'quarantined',reason:'Locked pair training evidence changed'};continue}
  if(training.delta<=0||training.disagreements<RULES.minDisagreements){profiles[key]={...common,training,lock,state:'rejected',reason:'No meaningful training advantage over baseline'};continue}
  // Later predictions were independently frozen before their matches and
  // after the entire training cohort had settled. No choice of test period.
  const hold=all.filter(x=>x.at>ready&&x.stamp>ready).slice(0,RULES.holdout),validation=compare(hold,name,'baseline'),holdoutDigest=C.digest(hold);
  const pass=hold.length===RULES.holdout&&validation.disagreements>=RULES.minDisagreements&&validation.delta>=RULES.minDelta&&validation.p<RULES.alpha/CANDIDATES.length,fixed={...common,lock,training,validation,holdoutDigest};
  if(old?.state==='active'&&(!pass||old.holdoutDigest!==holdoutDigest)){profiles[key]={...fixed,state:'quarantined',reason:'Validated pair holdout changed'};continue}
  if(!pass){profiles[key]={...fixed,state:hold.length===RULES.holdout?'rejected':'holdout'};continue}
  const activatedAt=old?.activatedAt||new Date(now).toISOString(),fresh=all.filter(x=>x.at>ts(activatedAt)),blocks=Math.floor(fresh.length/RULES.monitor);let reviewed=old?.monitorReviewed||0,monitor=old?.monitor||null,rollback=false;
  for(let i=reviewed;i<blocks;i++){monitor=compare(fresh.slice(i*RULES.monitor,(i+1)*RULES.monitor),name,'baseline');reviewed=i+1;if(monitor.disagreements>=RULES.minDisagreements&&monitor.delta<=-RULES.minDelta&&monitor.pRival<RULES.alpha/(CANDIDATES.length*(i+1)*(i+2))){rollback=true;break}}
  profiles[key]={...fixed,state:rollback?'rolled_back':'active',activatedAt,monitor,monitorReviewed:reviewed};
 }
 return profiles;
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
   if(!finite(ready)||ready>now||train.length!==RULES.train||C.digest(legacyRows(train))!==lock.digest){profiles[key]={...base,state:'quarantined',lock,reason:'Locked training evidence changed'};continue}
  }else{
   const train=all.slice(0,RULES.train);
   if(train.length<RULES.train){profiles[key]=base;continue}
   const scores=names.map(k=>({k,hits:train.filter(r=>r.picks[k]===r.actual).length})).sort((a,b)=>b.hits-a.hits||a.k.localeCompare(b.k));
   if(scores[0].k==='baseline'||scores[0].hits<=scores[1].hits){profiles[key]={...base,reason:'No unique challenger leader on training cohort'};continue}
   lock={at:new Date(now).toISOString(),digest:C.digest(legacyRows(train)),candidate:scores[0].k,training:scores};
  }
  const after=all.filter(r=>r.at>ts(lock.at)),hold=after.slice(0,RULES.holdout),rivals=names.filter(k=>k!==lock.candidate),validation=rivals.map(k=>compare(hold,lock.candidate,k));
  const pass=hold.length===RULES.holdout&&validation.every(v=>v.disagreements>=RULES.minDisagreements&&v.delta>=RULES.minDelta&&v.p<RULES.alpha/rivals.length);
  const fixed={...base,lock,holdout:hold.length,validation,holdoutDigest:C.digest(legacyRows(hold))};
  if(prev?.state==='active'&&(!pass||prev.holdoutDigest!==fixed.holdoutDigest)){profiles[key]={...fixed,state:'quarantined',reason:'Validated holdout evidence changed'};continue}
  if(!pass){profiles[key]={...fixed,state:hold.length===RULES.holdout?'rejected':'holdout',reason:'Awaiting independent superiority against every eligible rival'};continue}
  const activatedAt=prev?.activatedAt||new Date(now).toISOString(),fresh=all.filter(r=>r.at>ts(activatedAt)),blocks=Math.floor(fresh.length/RULES.monitor),reviewed=prev?.monitorReviewed||0;let monitor=prev?.monitor||[],rollback=false,monitorReviewed=reviewed;
  for(let i=reviewed;i<blocks;i++){monitor=rivals.map(k=>compare(fresh.slice(i*RULES.monitor,(i+1)*RULES.monitor),lock.candidate,k));monitorReviewed=i+1;const alpha=RULES.alpha/((i+1)*(i+2)*rivals.length);if(monitor.some(v=>v.disagreements>=RULES.minDisagreements&&v.delta<=-RULES.minDelta&&v.pRival<alpha)){rollback=true;break}}
  profiles[key]={...fixed,state:rollback?'rolled_back':'active',champion:rollback?'baseline':lock.candidate,activatedAt,monitor,monitorReviewed,reason:rollback?'Fresh paired results favor a rival':'Prospective holdout passed against all eligible rivals'};
 }
 return {version:VERSION,observedAt:new Date(now).toISOString(),profiles,readiness,pairVersion:PAIR_VERSION,pairProfiles:pairReport(rows,prior,now),rules:RULES,note:'Winner accuracy on common fixtures only; no probability claim. Unvalidated contexts use baseline. Historical forecasts immutable.'};
}
module.exports={VERSION,PAIR_VERSION,RULES,select,rows,report,context,pairKey,pairActive,pairReport};
