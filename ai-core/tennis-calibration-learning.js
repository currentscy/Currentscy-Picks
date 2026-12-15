/* Prospective calibration and mistake diagnostics from immutable tennis captures.
   No raw historical source rows or retrospective picks are retained here. */
'use strict';
const C=require('./tennis-learning-checkpoint.js'),M=require('./tennis.js'),F=require('./tennis-format.js');
const VERSION='tennis-calibration-learning-v1',RULES=Object.freeze({train:100,holdout:50,minBand:20,minBrierImprovement:.05,maxCalibrationGap:.12,minMistakeSamples:10});
const finite=Number.isFinite,ts=Date.parse,band=x=>x<.12?'0.08–0.12':x<.20?'0.12–0.20':x<.35?'0.20–0.35':'0.35+';
const sum=(a,f)=>a.reduce((n,x)=>n+f(x),0);
function pairs(forecasts,outcomes,now,lowerResults=[]){
 const by=new Map(),bad=new Set(),fixtureResults=new Map(),conflict=new Set();
 for(const o of outcomes||[]){
  if(!o?.forecastId||!o.matchId||!finite(o.stamp)||!finite(ts(o.observedAt))||ts(o.observedAt)<o.stamp||ts(o.observedAt)>now||o.ids?.length!==2||new Set(o.ids).size!==2)continue;
  const tour=o.matchId.match(/^tennis\/(atp|wta):/)?.[1];
  if(!tour||!String(o.source||'').startsWith('https://site.api.espn.com/apis/site/v2/sports/tennis/'+tour+'/')||!o.exceptional&&!o.ids.includes(o.actualWinner))continue;
  const fixture=JSON.stringify([o.matchId,[...o.ids].sort()]),signature=JSON.stringify([!!o.exceptional,o.actualWinner]),previous=fixtureResults.get(fixture);
  if(previous&&previous!==signature)conflict.add(fixture);else fixtureResults.set(fixture,signature);
  const old=by.get(o.forecastId);
  if(old&&(old.fixture!==fixture||old.signature!==signature))bad.add(o.forecastId);
  else if(!old||ts(o.observedAt)<ts(old.o.observedAt))by.set(o.forecastId,{o,fixture,signature});
 }
 const rows=[],seen=new Set();
 for(const p of [...(forecasts||[])].sort((a,b)=>ts(a.asOf)-ts(b.asOf)||String(a.forecastId).localeCompare(String(b.forecastId)))){
  const t=p.target,v=by.get(p.forecastId),o=v?.o,tour=p.matchId?.match(/^tennis\/(atp|wta):/)?.[1],at=ts(p.asOf);
  if(!tour||typeof p.version!=='string'||!t||t.id!==p.matchId||!M.confirmedPair(t.ids,t.names)||!o||bad.has(p.forecastId)||conflict.has(v.fixture)||o.exceptional||!M.settlementMatch(p,o,now)||![0,1].includes(p.winner)||!finite(p.score)||Math.abs(p.score)<.08||Math.abs(p.score)>1||!finite(p.coverage)||p.coverage<50||p.coverage>100||p.summaries?.length!==2||!p.summaries.every(s=>s.n>=10))continue;
  const profile=tour+'|'+p.version,id=JSON.stringify([profile,v.fixture]);if(seen.has(id))continue;seen.add(id);
  const actual=t.ids.indexOf(o.actualWinner),features=(p.features||[]).filter(f=>typeof f.label==='string'&&finite(f.value)&&Math.abs(f.value)<=1&&finite(f.weight)&&f.weight>0).map(f=>({label:f.label,value:f.value,weight:f.weight}));
  const r=F.result({...t,ids:o.ids,completed:true,exceptional:false,winner:o.ids.indexOf(o.actualWinner),sets:o.actualSets}),score=r?(t.ids[0]===o.ids[0]?r.score:[...r.score].reverse()).join('–'):null;
  rows.push({id,profile,tour,version:p.version,at,stamp:o.stamp,settled:ts(o.observedAt),edge:Math.abs(p.score),correct:+(p.winner===actual),actual,winner:p.winner,coverage:p.coverage,surface:t.surface||'Unknown',tier:t.tier||'Unknown',features,projected:p.projected||null,actualScore:score});
 }
 // Lower tours have their own immutable provider-identity settlement proof.
 // Never pool them with main-tour calibration or infer missing scores.
 const lower=new Map(),lowerBad=new Set(),D=require('./tennis-daily.js');
 for(const o of lowerResults||[]){if(!o?.matchId)continue;const old=lower.get(o.matchId),signature=C.digest([o.stamp,o.asOf,o.actual,o.predicted,o.providerIds,o.status,o.actualSets]);if(old&&old.signature!==signature)lowerBad.add(o.matchId);else if(!old||ts(o.observedAt)<ts(old.o.observedAt))lower.set(o.matchId,{o,signature})}
 for(const p of [...(forecasts||[])].sort((a,b)=>ts(a.asOf)-ts(b.asOf)||String(a.forecastId).localeCompare(String(b.forecastId)))){
  const t=p.target,o=lower.get(p.matchId)?.o,at=ts(p.asOf);
  if(!p.matchId?.startsWith('live-tennis:')||!t||!['atp','wta'].includes(t.providerGender)||!['itf','challenger'].includes(t.providerTour)||p.shadowOnly!==false||p.competitionShadow||typeof p.version!=='string'||!o||lowerBad.has(p.matchId)||!finite(p.score)||Math.abs(p.score)<.08||Math.abs(p.score)>1||!finite(p.coverage)||p.coverage<50||p.coverage>100||p.summaries?.length!==2||!p.summaries.every(s=>s.n>=10))continue;
  const grade=D.lowerSettlement(p,o,now);if(!['hit','miss'].includes(grade.status))continue;
  const tour=t.providerGender+'-'+t.providerTour,profile=tour+'|'+p.version,id=JSON.stringify([profile,p.matchId,[...t.providerIds].sort()]);if(seen.has(id))continue;seen.add(id);
  const features=(p.features||[]).filter(f=>typeof f.label==='string'&&finite(f.value)&&Math.abs(f.value)<=1&&finite(f.weight)&&f.weight>0).map(f=>({label:f.label,value:f.value,weight:f.weight}));
  const r=o.scoreProof?.valuebetennis&&(o.scoreProof.espn||o.scoreProof.cito)?F.result({...t,completed:true,exceptional:false,winner:o.actual,sets:o.actualSets}):null;
  rows.push({id,profile,tour,version:p.version,at,stamp:o.stamp,settled:ts(o.observedAt),edge:Math.abs(p.score),correct:+(grade.status==='hit'),actual:o.actual,winner:p.winner,coverage:p.coverage,surface:t.surfaceInferred?'Unknown':t.surface||'Unknown',tier:t.providerTour,features,projected:p.projected||null,actualScore:r?r.score.join('–'):null});
 }
 return rows.sort((a,b)=>a.settled-b.settled||a.id.localeCompare(b.id));
}
function fit(rows){
 const buckets={};for(const r of rows){const b=buckets[band(r.edge)]??={n:0,hits:0};b.n++;b.hits+=r.correct}
 return {n:rows.length,hits:sum(rows,r=>r.correct),prior:(sum(rows,r=>r.correct)+2)/(rows.length+4),bands:Object.fromEntries(Object.entries(buckets).map(([k,b])=>[k,{...b,estimate:(b.hits+2)/(b.n+4)}]))};
}
function estimate(fit,r){const b=fit?.bands?.[band(r.edge)];return b?.n>=RULES.minBand?b.estimate:null}
function score(rows,model){
 const scored=rows.map(r=>({r,q:estimate(model,r)})).filter(x=>x.q!==null),n=scored.length,bands={};
 for(const {r,q} of scored){const b=bands[band(r.edge)]??={n:0,hits:0,sum:0};b.n++;b.hits+=r.correct;b.sum+=q}
 const brier=n?sum(scored,({r,q})=>(q-r.correct)**2)/n:null,baseline=n?sum(scored,({r})=>(model.prior-r.correct)**2)/n:null,neutral=n?sum(scored,({r})=>(.5-r.correct)**2)/n:null;
 return {n,total:rows.length,brier,baselineBrier:baseline,neutralBrier:neutral,relativeImprovement:baseline>0?(baseline-brier)/baseline:null,calibrationGap:n?sum(Object.values(bands),b=>Math.abs(b.hits-b.sum))/n:null,bands:Object.fromEntries(Object.entries(bands).map(([k,b])=>[k,{n:b.n,hits:b.hits,meanEstimate:b.sum/b.n}]))};
}
function diagnostics(rows){
 const groups={},factors={};let exactN=0,exactHits=0;
 for(const r of rows){
  for(const key of ['edge:'+band(r.edge),'coverage:'+(r.coverage<65?'50–64':r.coverage<80?'65–79':'80+'),'surface:'+r.surface,'tier:'+r.tier]){
   const b=groups[key]??={n:0,hits:0};b.n++;b.hits+=r.correct;
  }
  if(r.projected&&r.actualScore){exactN++;exactHits+=+(r.projected===r.actualScore)}
  for(const f of r.features){if(!f.value)continue;const b=factors[f.label]??={n:0,wrongDirection:0,missesSupportingPick:0,hitsSupportingPick:0};b.n++;const side=f.value>0?0:1;b.wrongDirection+=+(side!==r.actual);if(side===r.winner){b.missesSupportingPick+=1-r.correct;b.hitsSupportingPick+=r.correct}}
 }
 const alerts=Object.entries(factors).filter(([,b])=>b.n>=RULES.minMistakeSamples&&b.wrongDirection/b.n>=.6).map(([factor,b])=>({factor,n:b.n,wrongDirection:b.wrongDirection,reason:'Repeated direction disagreement; investigate, not a proven cause'})).sort((a,b)=>b.wrongDirection/b.n-a.wrongDirection/a.n||a.factor.localeCompare(b.factor));
 return {n:rows.length,hits:sum(rows,r=>r.correct),exactSets:{n:exactN,hits:exactHits},groups,factors,alerts};
}
function report(rows,prior,now){
 const profiles={},keys=new Set([...rows.map(r=>r.profile),...Object.keys(prior?.profiles||{})]);
 for(const key of keys){
  const all=rows.filter(r=>r.profile===key),prev=prior?.version===VERSION?prior.profiles?.[key]:null,diag=diagnostics(all),base={diagnostics:diag,state:'collecting',productionEligible:false};
  let lock=prev?.lock;
  if(lock){
   const at=ts(lock.lockedAt),train=all.filter(r=>r.settled<=at).slice(0,RULES.train);
   if(!finite(at)||at>now||train.length!==RULES.train||C.digest(train)!==lock.digest){profiles[key]={...base,state:'quarantined',lock,reason:'Locked training evidence changed; do not promote'};continue}
  }else{
   const train=all.slice(0,RULES.train);
   if(train.length<RULES.train){profiles[key]={...base,train:train.length,holdout:0};continue}
   lock={lockedAt:new Date(now).toISOString(),digest:C.digest(train),model:fit(train)};
  }
  // Only forecasts captured after the lock can test this mapping.
  const at=ts(lock.lockedAt),hold=all.filter(r=>r.at>at),eligible=hold.filter(r=>estimate(lock.model,r)!==null),fixed=eligible.slice(0,RULES.holdout),validation=score(fixed,lock.model),monitor=score(eligible.slice(RULES.holdout).slice(-RULES.holdout),lock.model);
  const pass=validation.n===RULES.holdout&&validation.relativeImprovement>=RULES.minBrierImprovement&&validation.brier<validation.neutralBrier&&validation.calibrationGap<=RULES.maxCalibrationGap;
  const rollback=monitor.n===RULES.holdout&&(monitor.brier>=monitor.neutralBrier||monitor.relativeImprovement<-.03||monitor.calibrationGap>RULES.maxCalibrationGap);
  const state=prev?.state==='rolled_back'||pass&&rollback?'rolled_back':validation.n<RULES.holdout?'holdout':pass?'validated-shadow':'rejected';
  profiles[key]={...base,state,train:RULES.train,holdout:hold.length,lock,validation,monitor,reason:state==='validated-shadow'?'Independent prospective validation passed; still shadow only':state==='rolled_back'?'Fresh monitoring cohort deteriorated':state==='rejected'?'Fixed holdout failed; no public probability': 'Awaiting new independently settled forecasts'};
 }
 return {version:VERSION,observedAt:new Date(now).toISOString(),profiles,rules:RULES,productionEligible:false,note:'Separate tour/model calibration. Factor diagnostics measure association, not causal blame. No public probabilities are activated.'};
}
module.exports={VERSION,RULES,pairs,fit,estimate,score,diagnostics,report};
