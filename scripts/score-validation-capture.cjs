/* Existing NFL score validation: freeze research comparisons independently of published picks. */
'use strict';
const M=require('../live-intelligence-v450.js'),N=require('../score-research-v453.js');
const ts=Date.parse,finite=Number.isFinite,score=x=>Number.isInteger(x)&&x>=0;
const fields={[M.VERSION]:'scoreChallenger',[N.VERSION]:'scoreChallenger453'};
function ids(p){const a=p?.sides?.filter(x=>x.side==='away')||[],h=p?.sides?.filter(x=>x.side==='home')||[];return p?.sides?.length===2&&a.length===1&&h.length===1&&a[0].id&&h[0].id&&a[0].id!==h[0].id?[a[0].id,h[0].id]:null}
function key(p,version,tier){return [version,tier,p.id].join('|')}
function capture(original,fresh,now){
 const a=ids(original),b=ids(fresh);
 if(!a||!b||a[0]!==b[0]||a[1]!==b[1]||original.scope!=='nfl'||fresh.scope!=='nfl'||original.kind!=='matchup'||fresh.kind!=='matchup'||original.id!==fresh.id||original.gameId!==fresh.gameId||!finite(ts(original.kickoff))||ts(original.kickoff)!==ts(fresh.kickoff)||!finite(ts(original.capturedAt))||!finite(ts(fresh.capturedAt))||ts(original.capturedAt)>ts(fresh.capturedAt)||ts(fresh.capturedAt)>now||ts(fresh.capturedAt)>=ts(fresh.kickoff))return [];
 const out=[];
 for(const [version,field] of Object.entries(fields)){
  const v=fresh[field];
  if(!v||v.version!==version||v.active!==false||v.awayId!==a[0]||v.homeId!==a[1]||ts(v.kickoff)!==ts(fresh.kickoff)||!finite(ts(v.capturedAt))||ts(v.capturedAt)>ts(fresh.capturedAt)||![v.away,v.home,v.baselineAway,v.baselineHome].every(score)||fresh.projected?.[a[0]]!==v.baselineAway||fresh.projected?.[a[1]]!==v.baselineHome)continue;
  const tiers=['available'];if(version===N.VERSION&&Array.isArray(v.missing)&&v.missing.length===0)tiers.push('complete');
  for(const tier of tiers)out.push({id:key(original,version,tier),predictionId:original.id,gameId:original.gameId,kickoff:original.kickoff,originalCapturedAt:original.capturedAt,capturedAt:fresh.capturedAt,baselineModelVersion:fresh.modelVersion,baselineSource:original.capturedAt===fresh.capturedAt?'original_archived_prediction':'contemporaneous_production_calculation',tier,version,awayId:a[0],homeId:a[1],candidate:v});
 }
 return out;
}
function valid(c,p,now){
 const a=ids(p),v=c?.candidate;
 if(!a||p.scope!=='nfl'||p.kind!=='matchup'||!fields[c?.version]||!['available','complete'].includes(c.tier)||c.id!==key(p,c.version,c.tier)||c.predictionId!==p.id||c.gameId!==p.gameId||c.originalCapturedAt!==p.capturedAt||ts(c.kickoff)!==ts(p.kickoff)||!finite(ts(c.capturedAt))||!finite(ts(p.capturedAt))||ts(c.capturedAt)<ts(p.capturedAt)||ts(c.capturedAt)>now||ts(c.capturedAt)>=ts(p.kickoff)||c.awayId!==a[0]||c.homeId!==a[1]||!c.baselineModelVersion||!['original_archived_prediction','contemporaneous_production_calculation'].includes(c.baselineSource)||!v||v.version!==c.version||v.active!==false||v.awayId!==a[0]||v.homeId!==a[1]||ts(v.kickoff)!==ts(p.kickoff)||!finite(ts(v.capturedAt))||ts(v.capturedAt)>ts(c.capturedAt)||![v.away,v.home,v.baselineAway,v.baselineHome].every(score))return false;
 if(c.baselineSource==='original_archived_prediction'&&(c.capturedAt!==p.capturedAt||v.baselineAway!==p.projected?.[a[0]]||v.baselineHome!==p.projected?.[a[1]]))return false;
 return c.tier!=='complete'||c.version===N.VERSION&&Array.isArray(v.missing)&&!v.missing.length;
}
function grade(c,p,r,now){
 if(!valid(c,p,now)||!r||r.id!==p.id||!['hit','miss'].includes(r.status)||!String(r.source||'').startsWith('https://site.api.espn.com/')||!finite(ts(r.observedAt))||ts(r.observedAt)<ts(p.kickoff)||ts(r.observedAt)>now)return null;
 const a=r.actual?.[c.awayId],h=r.actual?.[c.homeId];if(!score(a)||!score(h))return null;
 const winner=a===h?null:a>h?c.awayId:c.homeId;if(r.actualWinnerId!==winner||(p.winnerId===winner)!==(r.status==='hit'))return null;
 return {...c.candidate,gameId:c.gameId,actualAway:a,actualHome:h};
}
function report(predictions,results,captures,version,now){
 const ps=predictions.filter(p=>p.scope==='nfl'&&p.kind==='matchup'),by=new Map(ps.map(p=>[p.id,p])),rs=results instanceof Map?results:new Map(results.map(r=>[r.id,r]));
 const embedded=ps.flatMap(p=>capture(p,p,now)),all=[...embedded,...captures].filter(c=>c.version===version).sort((a,b)=>ts(a.capturedAt)-ts(b.capturedAt)||a.id.localeCompare(b.id));
 const chosen=new Map();let invalid=0;for(const c of all){if(!valid(c,by.get(c.predictionId),now)){invalid++;continue}const k=[c.gameId,c.kickoff,c.tier].join('|');if(!chosen.has(k))chosen.set(k,c)}
 const available=[...chosen.values()].filter(c=>c.tier==='available'),complete=[...chosen.values()].filter(c=>c.tier==='complete'),paired=xs=>xs.map(c=>grade(c,by.get(c.predictionId),rs.get(c.predictionId),now)).filter(Boolean),pairs=paired(available),full=paired(complete),missing={};
 for(const c of available)for(const reason of Array.isArray(c.candidate.missing)?c.candidate.missing:[])missing[reason]=(missing[reason]||0)+1;
 const captured=new Set(available.map(c=>c.predictionId)),settled=ps.filter(p=>['hit','miss'].includes(rs.get(p.id)?.status)),fullEval={...M.evaluate(full),version};
 return {generatedAt:new Date(now).toISOString(),...M.evaluate(pairs),version,...(version===N.VERSION?{completeFeatureSamples:full.length,completeFeatureValidation:fullEval,eligibleForReview:fullEval.eligibleForReview}:{}),active:false,captureAudit:{archivedMatchups:ps.length,archivedSettledMatchups:settled.length,embeddedCandidates:embedded.filter(c=>c.version===version&&c.tier==='available').length,validCapturedFixtures:available.length,completeCapturedFixtures:complete.length,awaitingFinal:available.filter(c=>!rs.has(c.predictionId)).length,settledButUnqualified:available.filter(c=>rs.has(c.predictionId)&&!grade(c,by.get(c.predictionId),rs.get(c.predictionId),now)).length,settledWithoutCapture:settled.filter(p=>!captured.has(p.id)).length,invalidCaptures:invalid,missingFeatures:missing,baselineSources:Object.fromEntries(['original_archived_prediction','contemporaneous_production_calculation'].map(k=>[k,available.filter(c=>c.baselineSource===k).length]))},note:'First valid pre-kickoff comparison per fixture and tier. Later challengers use a separately frozen contemporaneous production baseline, not a rewrite of the original prediction. No hindsight predictions or automatic activation.'};
}
module.exports={capture,valid,grade,report};
