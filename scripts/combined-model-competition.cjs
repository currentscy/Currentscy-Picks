'use strict';
// Stage 2 Phase 14: compare all native alternatives on identical fixtures.
// Retrospective screening and independent prospective validation are separate.
// No policy activation, and no API calls: reuse existing frozen forecasts/results.
const crypto=require('node:crypto');
const fingerprint=rows=>crypto.createHash('sha256').update(JSON.stringify(rows)).digest('hex');
const VERSION='stage2-phase14-combined-competition-v1',finite=Number.isFinite,EPS=1e-9;
const avg=a=>a.length?a.reduce((n,v)=>n+v,0)/a.length:null;
const exactProof=p=>typeof p==='string'&&((p==='ncaa_exact_archived_trace'||p.startsWith('ncaa_exact_archived_trace:'))||p==='exact_final'||p.startsWith('exact_final:')||p.startsWith('exact_final_archived_trace'));
function clean(rows){
 const by=new Map(),bad=new Set();
 for(const r of rows||[]){
  if(typeof r.fixture!=='string'||!r.fixture||![r.kick,r.cap,r.observed].every(finite)||r.cap>=r.kick||r.observed<r.kick||!Array.isArray(r.losses)||r.losses.length<3||!r.losses.every(v=>finite(v)&&v>=0))continue;
  const old=by.get(r.fixture);
  if(old&&JSON.stringify(old)!==JSON.stringify(r))bad.add(r.fixture);else by.set(r.fixture,r);
 }
 return [...by].filter(([k])=>!bad.has(k)).map(([,r])=>r).sort((a,b)=>a.kick-b.kick||a.cap-b.cap||a.fixture.localeCompare(b.fixture));
}
function metrics(rows,index){
 const n=rows.length,full=avg(rows.map(r=>r.losses[0])),candidate=avg(rows.map(r=>r.losses[index]));
 const comparison=rows.length?Array.from({length:rows[0].losses.length},(_,i)=>avg(rows.map(r=>r.losses[index]-r.losses[i]))):[];
 return {n,fullLoss:full,candidateLoss:candidate,relativeImprovement:full>EPS?(full-candidate)/full:null,comparison,
 wins:rows.filter(r=>r.losses[index]<r.losses[0]-EPS).length,losses:rows.filter(r=>r.losses[index]>r.losses[0]+EPS).length,
 beatsAllAlternatives:comparison.length>0&&comparison.every((v,i)=>i===index||v<-EPS)};
}
function compete(rows,alternatives,proof,{developmentSize=20,holdoutSize=20,minimumGain=.02}={}){
 const cleanRows=clean(rows).filter(r=>r.losses.length===alternatives.length),development=cleanRows.slice(0,developmentSize);
 const ready=development.length===developmentSize?Math.max(...development.map(r=>r.observed)):Infinity;
 // Training candidate selection is completely independent of holdout outcomes.
 const candidates=alternatives.slice(1).map((name,i)=>({name,index:i+1,metrics:metrics(development,i+1)}))
 .sort((a,b)=>(a.metrics.candidateLoss??Infinity)-(b.metrics.candidateLoss??Infinity)||a.name.localeCompare(b.name));
 const best=candidates.find(x=>x.metrics.n===developmentSize&&x.metrics.relativeImprovement>=minimumGain&&x.metrics.wins>x.metrics.losses&&x.metrics.beatsAllAlternatives)||null;
 const later=cleanRows.slice(developmentSize).filter(r=>r.cap>ready);
 const holdout=best?later.slice(0,holdoutSize):[],validation=best?metrics(holdout,best.index):null;
 const validated=!!(validation&&validation.n===holdoutSize&&validation.relativeImprovement>=minimumGain&&validation.wins>validation.losses&&validation.beatsAllAlternatives);
 return {version:VERSION,proof,observations:cleanRows.length,development:development.length,holdout:holdout.length,excludedChronology:Number.isFinite(ready)?cleanRows.slice(developmentSize).length-later.length:0,
 candidate:best?.name||null,developmentFingerprint:development.length===developmentSize?fingerprint(development):null,holdoutFingerprint:holdout.length===holdoutSize?fingerprint(holdout):null,developmentMetrics:best?.metrics||null,holdoutMetrics:validation,
 state:!best?'held_development':!validated?'held_independent_validation':exactProof(proof)?'validated_exact_research_only':'validated_retrospective_only',
 trainingReadyAt:Number.isFinite(ready)?new Date(ready).toISOString():null,productionEligible:false,productionChanged:false};
}
function audit(cohorts,now=Date.now()){
 const results=cohorts.map(c=>({scope:c.scope,modelVersion:c.modelVersion,metric:c.metric,factors:c.factors,...compete(c.rows,c.alternatives,c.proof)}));
 const stats={cohorts:results.length,matchedObservations:results.reduce((n,x)=>n+x.observations,0),exactValidated:results.filter(x=>x.state==='validated_exact_research_only').length,retrospectiveValidated:results.filter(x=>x.state==='validated_retrospective_only').length,heldDevelopment:results.filter(x=>x.state==='held_development').length,heldIndependentValidation:results.filter(x=>x.state==='held_independent_validation').length};
 return {version:VERSION,generatedAt:new Date(now).toISOString(),stats,cohorts:results,productionChanged:false,method:'Fixed first 20 matched development fixtures; candidate selected solely on development. Next 20 with captures after all development results observed. Same native replay alternatives and loss metric. Require 2% improvement, more wins than losses, and improvement over every alternative. No automatic production changes.'};
}
module.exports={VERSION,clean,metrics,compete,audit};
