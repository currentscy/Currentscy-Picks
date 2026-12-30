/* Existing NFL score validation: freeze research comparisons independently of published picks. */
'use strict';
const M=require('../dashboard/live-intelligence-v450.js'),N=require('../dashboard/score-research-v453.js');
const ts=Date.parse,finite=Number.isFinite,score=x=>Number.isInteger(x)&&x>=0;
const fields={[M.VERSION]:'scoreChallenger',[N.VERSION]:'scoreChallenger453'};
function ids(p){const a=p?.sides?.filter(x=>x.side==='away')||[],h=p?.sides?.filter(x=>x.side==='home')||[];return p?.sides?.length===2&&a.length===1&&h.length===1&&a[0].id&&h[0].id&&a[0].id!==h[0].id?[a[0].id,h[0].id]:null}
function key(p,version,tier){return [version,tier,p.id].join('|')}
function pilotTrace(p){
 const t=p?.scorePilot,v=p?.scoreChallenger453,a=ids(p),next=N.pilotScores(v);
 if(!a||p.modelVersion!==N.PILOT||t?.policy!==N.PILOT||t.gameId!==p.gameId||ts(t.kickoff)!==ts(p.kickoff)||!finite(ts(t.capturedAt))||ts(t.capturedAt)>ts(p.capturedAt)||t.awayId!==a[0]||t.homeId!==a[1]||v?.version!==N.VERSION||v.active!==false||v.awayId!==a[0]||v.homeId!==a[1]||ts(v.kickoff)!==ts(p.kickoff)||!finite(ts(v.capturedAt))||ts(v.capturedAt)>ts(t.capturedAt)||t.baseline?.away!==v.baselineAway||t.baseline?.home!==v.baselineHome||t.blend!==.5||t.maxChange!==7||!next||t.applied?.away!==next.away||t.applied?.home!==next.home||p.projected?.[a[0]]!==next.away||p.projected?.[a[1]]!==next.home||p.winnerId!==(next.away>next.home?a[0]:a[1]))return null;
 return t;
}
function comparisonBase(p,a){const t=pilotTrace(p);return t?{away:t.baseline.away,home:t.baseline.home,modelVersion:t.baseline.modelVersion}: {away:p.projected?.[a[0]],home:p.projected?.[a[1]],modelVersion:p.modelVersion}}
function capture(original,fresh,now){
 const a=ids(original),b=ids(fresh);
 if(!a||!b||a[0]!==b[0]||a[1]!==b[1]||original.scope!=='nfl'||fresh.scope!=='nfl'||original.kind!=='matchup'||fresh.kind!=='matchup'||original.id!==fresh.id||original.gameId!==fresh.gameId||!finite(ts(original.kickoff))||ts(original.kickoff)!==ts(fresh.kickoff)||!finite(ts(original.capturedAt))||!finite(ts(fresh.capturedAt))||ts(original.capturedAt)>ts(fresh.capturedAt)||ts(fresh.capturedAt)>now||ts(fresh.capturedAt)>=ts(fresh.kickoff))return [];
 const out=[],base=comparisonBase(fresh,a);
 for(const [version,field] of Object.entries(fields)){
  const v=fresh[field];
  if(!v||v.version!==version||v.active!==false||v.awayId!==a[0]||v.homeId!==a[1]||ts(v.kickoff)!==ts(fresh.kickoff)||!finite(ts(v.capturedAt))||ts(v.capturedAt)>ts(fresh.capturedAt)||![v.away,v.home,v.baselineAway,v.baselineHome].every(score)||base.away!==v.baselineAway||base.home!==v.baselineHome)continue;
  const tiers=['available'];if(version===N.VERSION&&Array.isArray(v.missing)&&v.missing.length===0)tiers.push('complete');
  for(const tier of tiers)out.push({id:key(original,version,tier),predictionId:original.id,gameId:original.gameId,kickoff:original.kickoff,originalCapturedAt:original.capturedAt,capturedAt:fresh.capturedAt,baselineModelVersion:base.modelVersion,baselineSource:original.capturedAt===fresh.capturedAt?'original_archived_prediction':'contemporaneous_production_calculation',tier,version,awayId:a[0],homeId:a[1],candidate:v});
 }
 return out;
}
function valid(c,p,now){
 const a=ids(p),v=c?.candidate;
 if(!a||p.scope!=='nfl'||p.kind!=='matchup'||!fields[c?.version]||!['available','complete'].includes(c.tier)||c.id!==key(p,c.version,c.tier)||c.predictionId!==p.id||c.gameId!==p.gameId||c.originalCapturedAt!==p.capturedAt||ts(c.kickoff)!==ts(p.kickoff)||!finite(ts(c.capturedAt))||!finite(ts(p.capturedAt))||ts(c.capturedAt)<ts(p.capturedAt)||ts(c.capturedAt)>now||ts(c.capturedAt)>=ts(p.kickoff)||c.awayId!==a[0]||c.homeId!==a[1]||!c.baselineModelVersion||!['original_archived_prediction','contemporaneous_production_calculation'].includes(c.baselineSource)||!v||v.version!==c.version||v.active!==false||v.awayId!==a[0]||v.homeId!==a[1]||ts(v.kickoff)!==ts(p.kickoff)||!finite(ts(v.capturedAt))||ts(v.capturedAt)>ts(c.capturedAt)||![v.away,v.home,v.baselineAway,v.baselineHome].every(score))return false;
 const base=comparisonBase(p,a);if(c.baselineSource==='original_archived_prediction'&&(c.capturedAt!==p.capturedAt||v.baselineAway!==base.away||v.baselineHome!==base.home))return false;
 return c.tier!=='complete'||c.version===N.VERSION&&Array.isArray(v.missing)&&!v.missing.length;
}
function grade(c,p,r,now){
 if(!valid(c,p,now)||!r||r.id!==p.id||!['hit','miss'].includes(r.status)||!String(r.source||'').startsWith('https://site.api.espn.com/')||!finite(ts(r.observedAt))||ts(r.observedAt)<ts(p.kickoff)||ts(r.observedAt)>now)return null;
 const a=r.actual?.[c.awayId],h=r.actual?.[c.homeId];if(!score(a)||!score(h))return null;
 const winner=a===h?null:a>h?c.awayId:c.homeId;if(r.actualWinnerId!==winner||(p.winnerId===winner)!==(r.status==='hit'))return null;
 return {...c.candidate,gameId:c.gameId,actualAway:a,actualHome:h};
}
function pilotReport(predictions,rs,now){
 const unique=new Map();
 for(const p of [...predictions].sort((a,b)=>ts(a.capturedAt)-ts(b.capturedAt))){const t=pilotTrace(p);if(!t||ts(p.capturedAt)>=ts(p.kickoff)||ts(p.capturedAt)>now)continue;const key=p.gameId+'|'+new Date(ts(p.kickoff)).toISOString();if(!unique.has(key))unique.set(key,{p,t})}
 const rows=[],pending=[];
 for(const {p,t} of unique.values()){const r=rs.get(p.id),c=capture(p,p,now).find(x=>x.version===N.VERSION&&x.tier==='available'),x=c&&grade(c,p,r,now);if(x){rows.push({...x,away:t.applied.away,home:t.applied.home,observedAt:r.observedAt})}else if(r?.status!=='void')pending.push(p.gameId)}
 rows.sort((a,b)=>ts(a.observedAt)-ts(b.observedAt)||ts(a.kickoff)-ts(b.kickoff)||String(a.gameId).localeCompare(String(b.gameId)));
 const metric=xs=>{if(!xs.length)return null;let b=0,c=0,bm=0,cm=0,bw=0,cw=0;for(const x of xs){b+=Math.abs(x.baselineAway-x.actualAway)+Math.abs(x.baselineHome-x.actualHome);c+=Math.abs(x.away-x.actualAway)+Math.abs(x.home-x.actualHome);const actual=x.actualHome-x.actualAway,base=x.baselineHome-x.baselineAway,pilot=x.home-x.away;bm+=Math.abs(base-actual);cm+=Math.abs(pilot-actual);bw+=Number(Math.sign(base)===Math.sign(actual));cw+=Number(Math.sign(pilot)===Math.sign(actual))}const n=xs.length;return {games:n,baselineMAE:b/(2*n),pilotMAE:c/(2*n),baselineMarginMAE:bm/n,pilotMarginMAE:cm/n,baselineWinnerAccuracy:bw/n,pilotWinnerAccuracy:cw/n}};
 const evaluated=rows.slice(0,N.PILOT_GAMES),checkpoints=[10,20,30,40,50].filter(n=>evaluated.length>=n).map(n=>metric(evaluated.slice(0,n)));
 const rollback=checkpoints.find(x=>x.pilotMAE>x.baselineMAE*1.2||x.pilotWinnerAccuracy<x.baselineWinnerAccuracy-.20);
 const metrics=metric(evaluated),state=rollback?'rolled_back':evaluated.length>=N.PILOT_GAMES?'review_required':'trial';
 return {policy:N.PILOT,state,target:N.PILOT_GAMES,captured:unique.size,settled:evaluated.length,pending:pending.length,totalSettled:rows.length,metrics,checkpoints,rollbackAt:rollback?.games||null,reason:rollback?'Trial exceeded early deterioration limit':state==='review_required'?'50 verified games completed; no further trial forecasts until review':'User-directed bounded production trial; not validated or calibrated',automaticPermanentActivation:false};
}
function report(predictions,results,captures,version,now){
 const ps=predictions.filter(p=>p.scope==='nfl'&&p.kind==='matchup'),by=new Map(ps.map(p=>[p.id,p])),rs=results instanceof Map?results:new Map(results.map(r=>[r.id,r]));
 const embedded=ps.flatMap(p=>capture(p,p,now)),all=[...embedded,...captures].filter(c=>c.version===version).sort((a,b)=>ts(a.capturedAt)-ts(b.capturedAt)||a.id.localeCompare(b.id));
 const chosen=new Map();let invalid=0;for(const c of all){if(!valid(c,by.get(c.predictionId),now)){invalid++;continue}const k=[c.gameId,c.kickoff,c.tier].join('|');if(!chosen.has(k))chosen.set(k,c)}
 const available=[...chosen.values()].filter(c=>c.tier==='available'),complete=[...chosen.values()].filter(c=>c.tier==='complete'),paired=xs=>xs.map(c=>grade(c,by.get(c.predictionId),rs.get(c.predictionId),now)).filter(Boolean),pairs=paired(available),full=paired(complete),missing={};
 for(const c of available)for(const reason of Array.isArray(c.candidate.missing)?c.candidate.missing:[])missing[reason]=(missing[reason]||0)+1;
 const captured=new Set(available.map(c=>c.predictionId)),settled=ps.filter(p=>['hit','miss'].includes(rs.get(p.id)?.status)),fullEval={...M.evaluate(full),version};
 return {generatedAt:new Date(now).toISOString(),...M.evaluate(pairs),version,...(version===N.VERSION?{completeFeatureSamples:full.length,completeFeatureValidation:fullEval,eligibleForReview:fullEval.eligibleForReview,pilot:{...pilotReport(ps,rs,now),state:'retired',reason:'Closed to new forecasts; historical outcomes retained for audit'}}:{}),active:false,captureAudit:{archivedMatchups:ps.length,archivedSettledMatchups:settled.length,embeddedCandidates:embedded.filter(c=>c.version===version&&c.tier==='available').length,validCapturedFixtures:available.length,completeCapturedFixtures:complete.length,awaitingFinal:available.filter(c=>!rs.has(c.predictionId)).length,settledButUnqualified:available.filter(c=>rs.has(c.predictionId)&&!grade(c,by.get(c.predictionId),rs.get(c.predictionId),now)).length,settledWithoutCapture:settled.filter(p=>!captured.has(p.id)).length,invalidCaptures:invalid,missingFeatures:missing,baselineSources:Object.fromEntries(['original_archived_prediction','contemporaneous_production_calculation'].map(k=>[k,available.filter(c=>c.baselineSource===k).length]))},note:'First valid pre-kickoff comparison per fixture and tier. Later challengers use a separately frozen contemporaneous production baseline, not a rewrite of the original prediction. No hindsight predictions or automatic activation.'};
}
module.exports={capture,valid,grade,report,pilotReport,pilotTrace};
