'use strict';
// Prospective, independent, fixed-policy comparison. No changes to production probabilities or boards.
const T=require('../ai-core/tactical-intelligence.js'),I=require('./basketball-lineup-context.cjs');
const VERSION='basketball-accuracy-v1',ts=Date.parse,finite=Number.isFinite;
const scopes=['nba','ncaab'],zones=['rim','short','mid','three'];
function candidate(g,packet,now){
 if(!scopes.includes(g.scope)||!T.valid(packet,g,now)||now>=ts(g.kickoff))return null;
 const context=I.build(g,packet,now),pair=T.sides(g);
 if(!context?.sides.away||!context?.sides.home)return null;
 const a=context.sides.away,h=context.sides.home;
 const common=zones.filter(z=>a.shotMatchups.some(x=>x.zone===z)&&h.shotMatchups.some(x=>x.zone===z));
 if(common.length<2)return null;
 function estimate(side){
  const rows=side.shotMatchups.filter(x=>common.includes(x.zone)),coverage=rows.reduce((n,x)=>n+x.ownAttemptShare,0);
  if(coverage<.65||coverage>1.000001)return null;
  return {pointsPerAttempt:rows.reduce((n,x)=>n+x.ownAttemptShare*(x.zone==='three'?3:2)*(x.ownFgPct+x.opponentAllowedFgPct)/2,0)/coverage,coverage};
 }
 const away=estimate(a),home=estimate(h);if(!away||!home)return null;
 const edge=away.pointsPerAttempt-home.pointsPerAttempt;
 if(Math.abs(edge)<.025)return null;
 const side=edge>0?'away':'home';
 return {version:VERSION,policy:'paired-zone-shot-efficiency-v1',scope:g.scope,gameId:String(g.gameId),kickoff:g.kickoff,capturedAt:packet.capturedAt,side,winnerId:pair[side].id,edge,away,home,commonZones:common,productionChanged:false,calibrated:false};
}
function grade(packet,p,r,now){
 const g={...p,scope:T.scopeOf(p)};
 if(!p||p.kind!=='matchup'||!T.valid(packet,g,now)||packet.baseline?.id!==p.id||packet.baseline.winnerId!==p.winnerId||packet.baseline.modelVersion!==p.modelVersion||ts(p.capturedAt)>ts(packet.capturedAt)||!r||r.id!==p.id||!['hit','miss'].includes(r.status)||!finite(ts(r.observedAt))||ts(r.observedAt)<ts(packet.kickoff)||ts(r.observedAt)>now||!String(r.source||'').startsWith(T.BASE+T.route(g.scope)+'/'))return null;
 const q=candidate(g,packet,ts(packet.capturedAt)),stored=packet.basketballAccuracyCandidate;
 if(!q||JSON.stringify(q)!==JSON.stringify(stored))return null;
 const pair=T.sides(g),actual=r.actualWinnerId;
 if(![pair.away.id,pair.home.id].includes(actual)||(actual===p.winnerId)!==(r.status==='hit'))return null;
 return {baselineHit:Number(actual===p.winnerId),candidateHit:Number(actual===q.winnerId),changed:q.winnerId!==p.winnerId};
}
function report(packets,predictions,results,now){
 const ps=new Map(predictions.map(x=>[x.id,x])),rs=new Map(results.map(x=>[x.id,x])),groups=Object.fromEntries(scopes.map(scope=>[scope,{captured:0,pending:0,settled:0,baselineHits:0,candidateHits:0,changed:0,changedWins:0,changedLosses:0,invalid:0,activation:'shadow-only'}])),seen=new Set();
 for(const x of [...packets].sort((a,b)=>ts(a.capturedAt)-ts(b.capturedAt)||String(a.id).localeCompare(String(b.id)))){
  if(!groups[x.scope]||!x.basketballAccuracyCandidate||!x.baseline)continue;
  const p=ps.get(x.baseline.id);if(!p||!T.valid(x,{...p,scope:T.scopeOf(p)},now))continue;
  const q=candidate({...p,scope:T.scopeOf(p)},x,ts(x.capturedAt));if(!q||JSON.stringify(q)!==JSON.stringify(x.basketballAccuracyCandidate))continue;
  const key=[x.scope,x.gameId,x.kickoff].join('|');if(seen.has(key))continue;seen.add(key);
  const g=groups[x.scope];g.captured++;
  const r=rs.get(p.id);if(!r){g.pending++;continue}
  const row=grade(x,p,r,now);if(!row){g.invalid++;continue}
  g.settled++;g.baselineHits+=row.baselineHit;g.candidateHits+=row.candidateHit;g.changed+=Number(row.changed);g.changedWins+=Number(row.changed&&row.candidateHit);g.changedLosses+=Number(row.changed&&row.baselineHit);
 }
 for(const g of Object.values(groups)){g.baselineAccuracy=g.settled?g.baselineHits/g.settled:null;g.candidateAccuracy=g.settled?g.candidateHits/g.settled:null}
 return {version:VERSION,generatedAt:new Date(now).toISOString(),groups,cohort:'first prospectively stored eligible fixture candidate; matched baseline and outcome',productionChanged:false,activation:'shadow-only; independent prospective holdout and explicit promotion required'};
}
module.exports={VERSION,candidate,grade,report};
