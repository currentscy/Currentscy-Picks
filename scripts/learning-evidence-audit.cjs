'use strict';
// Compact evidence inventory: distinguish investigation opportunities from
// AI-qualified hypotheses. This report never grants activation eligibility.
const D=require('./postgame-diagnosis.cjs'),ts=Date.parse,finite=Number.isFinite;
const VERSION='learning-evidence-optimization-v1',MetricMap=require('./contextual-metric-map.cjs');
function audit(jobs,records,now=Date.now()){
 const latest=new Map();for(const d of records||[]){const t=ts(d.diagnosedAt);if(!d.predictionId||!finite(t)||t>now)continue;const old=latest.get(d.predictionId);if(!old||t>ts(old.diagnosedAt))latest.set(d.predictionId,d);}
 const stats={misses:0,reviewed:0,fullEvidence:0,partialEvidence:0,exactMetricOpportunities:0,broadMetricOpportunities:0,qualifiedMapped:0,qualifiedAdvisory:0,qualifiedUnmapped:0},scopes={},seen=new Set(),opportunities=new Map();
 const label=x=>String(x.text||'').split(/ tactical research snapshot favored | favored | signed home edge /)[0].trim().toLowerCase();
 const add=(scope,key,origin,fixture,exact)=>{const id=[scope,key,origin,exact?'exact':'broad'].join('|'),x=opportunities.get(id)||{scope,diagnosticKey:key,origin,exactMetric:exact,fixtures:new Set()};x.fixtures.add(fixture);opportunities.set(id,x)};
 for(const {p,r} of jobs||[]){if(r.status!=='miss'||!D.valid(p,r,now)||seen.has(p.id))continue;seen.add(p.id);stats.misses++;const s=scopes[p.scope]||={misses:0,reviewed:0,fullEvidence:0,partialEvidence:0};s.misses++;const d=latest.get(p.id);if(!d)continue;
 if(d.aiStatus==='reviewed'){stats.reviewed++;s.reviewed++}if(d.attribution?.version===D.ATTRIBUTION_VERSION&&d.attribution.fullPacket===true){stats.fullEvidence++;s.fullEvidence++}else{stats.partialEvidence++;s.partialEvidence++}
 if(!d.verifiedSummary||d.modelVersion!==p.modelVersion||d.gameId!==p.gameId||d.outcome!==r.status||!Array.isArray(d.evidence))continue;
 const rows=d.evidence,options=D.depthCandidates({rows,verifiedSummary:true},p,r),fixture=[p.scope,p.gameId,ts(p.kickoff)].join('|');
 for(const o of options){if(!o.key.startsWith('paired_domain_'))continue;const refs=o.evidenceIds.map(id=>rows.find(x=>x.id===id)),signal=refs.find(x=>x?.type==='pregame_signal'),metric=refs.find(x=>x?.type==='paired_metric');if(!signal||!metric)continue;const exact=MetricMap.same(p.sport,label(signal),MetricMap.metricLabel(metric)),origin=/independent advisory comparison/.test(signal.text)?'advisory_snapshot':/^N\d+$/.test(signal.id)?'production_tactical_trace':/^S\d+$/.test(signal.id)?'archived_forecast_factor':'unknown';if(origin==='unknown')continue;add(p.scope,o.key,origin,fixture,exact);}
 const a=d.attribution;if(a?.version===D.ATTRIBUTION_VERSION&&a.eligibleForComparableTest&&a.fullPacket&&d.aiStatus==='reviewed')for(const f of d.findings||[]){if(!a.eligibleKeys.includes(f.diagnostic?.key))continue;const refs=f.evidenceIds.map(id=>rows.find(x=>x.id===id)),signal=refs.find(x=>x?.type==='pregame_signal'),metric=refs.find(x=>x?.type==='paired_metric');if(!signal||!metric)continue;if(/independent advisory comparison/.test(signal.text))stats.qualifiedAdvisory++;else if(label(signal)===MetricMap.metricLabel(metric).toLowerCase()&&!/^N\d+$/.test(signal.id))stats.qualifiedMapped++;else stats.qualifiedUnmapped++;}
 }
 const inventory=[...opportunities.values()].map(({fixtures,...x})=>({...x,distinctFixtures:fixtures.size})).sort((a,b)=>b.distinctFixtures-a.distinctFixtures||a.diagnosticKey.localeCompare(b.diagnosticKey));
 stats.exactMetricOpportunities=inventory.filter(x=>x.exactMetric).reduce((n,x)=>n+x.distinctFixtures,0);stats.broadMetricOpportunities=inventory.filter(x=>!x.exactMetric).reduce((n,x)=>n+x.distinctFixtures,0);
 return {version:VERSION,generatedAt:new Date(now).toISOString(),stats,scopes,inventory,productionChanged:false,scope:'Compact retained-evidence inventory, not full-game data or additional AI reviews; opportunity counts are fixture-feature pairs, not qualified lessons.'};
}
// Prioritize only new, independently supported exact-measurement questions
// in already reviewed misses. An advisory question remains advisory.
function opportunities(p,r,d){
 if(!d?.verifiedSummary||d.aiStatus!=='reviewed'||d.attribution?.fullPacket!==true||d.attribution?.eligibleForComparableTest||d.modelVersion!==p.modelVersion||d.gameId!==p.gameId||r.status!=='miss')return [];
 const rows=d.evidence||[],chosen=new Set((d.findings||[]).map(f=>f.diagnostic?.key));
 return D.depthCandidates({rows,verifiedSummary:true},p,r).filter(o=>{
 if(!o.key.startsWith('paired_domain_')||chosen.has(o.key))return false;
 const refs=o.evidenceIds.map(id=>rows.find(x=>x.id===id)),s=refs.find(x=>x?.type==='pregame_signal'),m=refs.find(x=>x?.type==='paired_metric');
 return s&&m&&MetricMap.same(p.sport,MetricMap.signalLabel(s),MetricMap.metricLabel(m));
 });
}
module.exports={VERSION,audit,opportunities};
