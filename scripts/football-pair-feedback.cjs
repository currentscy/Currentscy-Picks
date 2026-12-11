'use strict';
// Native, immutable pregame pair counterfactuals joined to verified final results.
// Score-error interaction is evidence, not a causal estimate.
const W=require('../ai-core/football-pair-weights.js'),F=require('./ncaa-qb-feedback.cjs');
const finite=Number.isFinite,ts=Date.parse,clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),pair=x=>Array.isArray(x)&&x.length===2&&x.every(v=>finite(v)&&v>=0&&v<=150),err=(a,b)=>(Math.abs(a[0]-b[0])+Math.abs(a[1]-b[1]))/2;
function unique(rows){const m=new Map(),bad=new Set();for(const x of rows||[]){if(!x?.id)continue;if(m.has(x.id)&&F.predictionHash(m.get(x.id))!==F.predictionHash(x))bad.add(x.id);else m.set(x.id,x);}for(const k of bad)m.delete(k);return m;}
function compute(scope,predictions,results,now=Date.now()){
 const N=require('./native-ablation.cjs'),V=require('./contextual-validation.cjs'),rs=unique(results),ps=unique(predictions),groups=new Map(),seen=new Set();
 for(const p of [...ps.values()].sort((a,b)=>ts(a.capturedAt)-ts(b.capturedAt)||a.id.localeCompare(b.id))){
  if(p.scope!==scope||!['matchup','tactical_trial'].includes(p.kind))continue;const r=rs.get(p.id);if(!r)continue;
  const z=N.football(p,r,now),q=scope==='nfl'?p.scoreIntegrity?.hybrid:p.ncaaOffense,policy=scope==='nfl'?'nfl-fixed-family-replay-v1':'ncaa-disjoint-marginal-replay-v1';
  if(!z||q?.jointRemovalPolicy!==policy||!pair(z.base)||!pair(z.actual)||scope==='nfl'&&!V.strictFinal(p,r,now))continue;
  const fs=new Map(z.factors.map(x=>[x.factor,x.without])),active=q.pairWeight?.selected,keys=new Set();
  for(const x of q.jointRemovals||[]){
   if(!Array.isArray(x.factors)||x.factors.length!==2||x.factors[0]===x.factors[1])continue;
   const k=W.key(...x.factors);if(keys.has(k)){keys.add('duplicate:'+k);continue;}keys.add(k);
  }
  for(const x of q.jointRemovals||[]){
   if(!Array.isArray(x.factors)||x.factors.length!==2||x.factors[0]===x.factors[1])continue;
   const k=W.key(...x.factors),id=k+'|'+p.gameId+'|'+ts(p.kickoff),a=fs.get(x.factors[0]),b=fs.get(x.factors[1]),j=scope==='nfl'?x.without?.expected:x.withoutExpected;
   if(keys.has('duplicate:'+k)||seen.has(id)||![a,b,j].every(pair))continue;
   // Do not mix another actively weighted pair into neutral interaction evidence.
   if(active&&active.key!==k)continue;
   const full=active? q.pairWeight.neutralExpected:z.base;if(!pair(full))continue;
   const loss=err(full,z.actual),la=err(a,z.actual),lb=err(b,z.actual),lj=err(j,z.actual);
   const interaction=lj-la-lb+loss,den=Math.max(1,loss,la,lb,lj),signal=clamp(interaction/den,-1,1);
   // If an applied pair worsens error against the frozen neutral forecast,
   // attenuate that signed weighting instead of reinforcing it.
   const adjustment=active?Math.sign(active.weight-1)*clamp((loss-err(z.base,z.actual))/den,-1,1):0;
   seen.add(id);const rows=groups.get(k)||[];rows.push({kick:ts(p.kickoff),at:ts(r.observedAt),signal:clamp(signal+adjustment,-1,1),applied:!!active});groups.set(k,rows);
  }
 }
 const pairs={};for(const [k,rows] of groups){const v=rows.sort((a,b)=>a.kick-b.kick).slice(-60),games=v.length,signal=v.reduce((s,x)=>s+x.signal,0)/games;pairs[k]={games,signal,weight:W.weight(games,signal),latestResultAt:new Date(Math.max(...v.map(x=>x.at))).toISOString(),appliedGames:v.filter(x=>x.applied).length};}
 return {version:W.VERSION,scope,generatedAt:new Date(now).toISOString(),pairs,method:'Strict final and actual frozen pair scores; shrunk interaction contrast, one bounded weaker-term adjustment; no causal or accuracy claim'};
}
module.exports={compute};
