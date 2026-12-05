/* Frozen, prospective experimental factor challenger. No live model mutation. */
'use strict';
const VERSION='factor-shadow-defense-5pct-v1',finite=Number.isFinite,ts=Date.parse;
const labels=new Set(['Recent defensive advantage','Opponent-adjusted defense']);
function archiveValid(p,now){return !!(p?.id&&p.scope&&p.modelVersion&&['top','matchup'].includes(p.kind)&&p.gameId&&p.sides?.length===2&&p.sides.every(x=>typeof x.id==='string'&&x.id)&&p.sides[0].id!==p.sides[1].id&&[...p.sides.map(x=>x.id),'draw'].includes(p.winnerId)&&finite(ts(p.kickoff))&&finite(ts(p.capturedAt))&&ts(p.capturedAt)<=now&&now<ts(p.kickoff))}
function challenge(p,now){
 if(!archiveValid(p,now))return null;
 const factors=(p.factors||[]).filter(f=>typeof f.label==='string'&&p.sides.some(x=>x.id===f.favors)&&finite(f.strength)&&f.strength>0);
 const ids=p.sides.map(x=>x.id),score=w=>ids.map(id=>factors.filter(x=>x.favors===id).reduce((n,x)=>n+Math.min(1,x.strength)*(w&&labels.has(x.label)?1.05:1),0)),choose=s=>Math.abs(s[0]-s[1])<1e-9?null:ids[s[0]>s[1]?0:1];
 const base=choose(score(false)),adjusted=choose(score(true)),supported=ids.includes(p.winnerId)&&base===p.winnerId&&factors.some(x=>labels.has(x.label))&&adjusted!==null;
 return {id:VERSION+'|'+p.id,policy:VERSION,predictionId:p.id,scope:p.scope,kind:p.kind,modelVersion:p.modelVersion,gameId:p.gameId,sourcePath:p.sourcePath||null,kickoff:p.kickoff,originalCapturedAt:p.capturedAt,capturedAt:new Date(now).toISOString(),baseline:p.winnerId,candidate:supported?adjusted:p.winnerId,eligibleFactorOverlay:supported,changed:supported&&adjusted!==p.winnerId,weightPolicy:{defensiveFactorMultiplier:1.05,allOtherFactors:1},productionParity:false}
}
function grade(c,p,r,now){
 if(!c||!p||!r||c.id!==VERSION+'|'+p.id||c.predictionId!==p.id||r.id!==p.id||c.policy!==VERSION||c.scope!==p.scope||c.kind!==p.kind||c.modelVersion!==p.modelVersion||c.gameId!==p.gameId||c.kickoff!==p.kickoff||c.baseline!==p.winnerId||c.originalCapturedAt!==p.capturedAt||!finite(ts(c.capturedAt))||ts(c.capturedAt)<ts(p.capturedAt)||ts(c.capturedAt)>=ts(p.kickoff)||!finite(ts(r.observedAt))||ts(r.observedAt)<ts(p.kickoff)||ts(r.observedAt)>now||!['hit','miss'].includes(r.status))return null;
 const actual=r.actualOutcome==='draw'?'draw':r.actualWinnerId;if(![...p.sides.map(x=>x.id),'draw'].includes(actual)||!p.sides.map(x=>x.id).concat('draw').includes(c.candidate)||(c.baseline===actual)!==(r.status==='hit'))return null;
 // Reproduce the frozen challenger from the exact archived inputs.
 const expected=challenge(p,ts(c.capturedAt));if(!expected||expected.candidate!==c.candidate||expected.eligibleFactorOverlay!==c.eligibleFactorOverlay)return null;
 return {...c,actual,baselineHit:c.baseline===actual,candidateHit:c.candidate===actual,resultObservedAt:r.observedAt}
}
function report(captures,predictions,results,now){
 const ps=new Map(predictions.map(p=>[p.id,p])),rs=new Map(results.map(r=>[r.id,r])),groups={},seen=new Set();
 for(const c of [...captures].sort((a,b)=>ts(a.capturedAt)-ts(b.capturedAt)||a.id.localeCompare(b.id))){
 const p=ps.get(c.predictionId),r=rs.get(c.predictionId);if(!p||!finite(ts(c.capturedAt))||ts(c.capturedAt)>=ts(p.kickoff)||ts(c.capturedAt)>now)continue;
 const expected=challenge(p,ts(c.capturedAt));if(!expected||expected.id!==c.id||expected.candidate!==c.candidate||expected.baseline!==c.baseline||expected.eligibleFactorOverlay!==c.eligibleFactorOverlay)continue;
 const key=[p.scope,p.kind,p.modelVersion].join('|'),physical=key+'|'+p.gameId+'|'+p.kickoff;if(seen.has(physical))continue;seen.add(physical);
 const g=groups[key]||={scope:p.scope,kind:p.kind,modelVersion:p.modelVersion,captured:0,paired:0,pending:0,ungraded:0,eligibleFactorOverlay:0,changed:0,baselineHits:0,candidateHits:0,wins:0,losses:0};
 g.captured++;g.eligibleFactorOverlay+=Number(c.eligibleFactorOverlay);g.changed+=Number(c.changed);const x=grade(c,p,r,now);
 if(!x){g[ts(p.kickoff)>now?'pending':'ungraded']++;continue}g.paired++;g.baselineHits+=Number(x.baselineHit);g.candidateHits+=Number(x.candidateHit);g.wins+=Number(x.candidateHit&&!x.baselineHit);g.losses+=Number(x.baselineHit&&!x.candidateHit)
 }
 for(const g of Object.values(groups)){g.baselineAccuracy=g.paired?g.baselineHits/g.paired:null;g.candidateAccuracy=g.paired?g.candidateHits/g.paired:null;g.delta=g.paired?(g.candidateHits-g.baselineHits)/g.paired:null;g.sampleGate=g.paired>=50;g.improvementGate=g.sampleGate&&g.delta>=.05;g.productionEligible=false}
 return {schemaVersion:1,generatedAt:new Date(now).toISOString(),policy:VERSION,groups,active:false,productionParity:false,note:'Fixed exploratory +5% defensive-factor overlay on archived winner predictions only. Unchanged baseline when factor agreement is absent. Not exact production formula, not trained or automatically promoted.'}
}
module.exports={VERSION,archiveValid,challenge,grade,report};
