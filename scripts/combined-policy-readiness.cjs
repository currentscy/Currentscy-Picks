'use strict';
// Stage 2 Phase 15: release-readiness and immutable candidate monitoring.
// Research-only gate; existing independently validated production policies are untouched.
const crypto=require('node:crypto'),VERSION='stage2-phase15-combined-readiness-v1',SOURCE=require('./combined-model-competition.cjs').VERSION,ts=Date.parse,finite=Number.isFinite;
const digest=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const key=c=>digest([c.scope,c.modelVersion,c.proof,c.metric,c.factors]);
const fingerprint=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const states=new Set(['held_development','held_independent_validation','validated_exact_research_only','validated_retrospective_only']);
function build(report,prior=null,now=Date.now()){
 const at=ts(report?.generatedAt),fresh=report?.version===SOURCE&&finite(at)&&at<=now&&now-at<=48*3600000&&report.productionChanged===false&&Array.isArray(report.cohorts);
 const entries={},blockers=[],coverage={};
 if(!fresh)blockers.push('competition_missing_stale_or_invalid');
 const validPrior=prior?.version===VERSION&&prior.productionChanged===false&&finite(ts(prior.generatedAt))&&ts(prior.generatedAt)<=now&&prior.entries&&typeof prior.entries==='object';
 const old=validPrior?prior.entries:{};
 if(prior&&!validPrior)blockers.push('invalid_prior_monitor');
 for(const c of fresh?report.cohorts:[]){
  if(typeof c.scope!=='string'||typeof c.modelVersion!=='string'||typeof c.metric!=='string'||typeof c.proof!=='string'||!Array.isArray(c.factors)||c.factors.length<2||c.factors.length>3||new Set(c.factors).size!==c.factors.length||!c.factors.every(x=>typeof x==='string')||!states.has(c.state)||c.productionEligible!==false||c.productionChanged!==false||!Number.isInteger(c.observations)||c.observations<0){blockers.push('invalid_cohort');continue;}
  const id=key(c);if(entries[id]){blockers.push('duplicate_cohort');continue;}
  const prev=old[id],hasCandidate=typeof c.candidate==='string'&&c.candidate.length>0,validTraining=hasCandidate&&c.development===20&&fingerprint(c.developmentFingerprint)&&finite(ts(c.trainingReadyAt))&&ts(c.trainingReadyAt)<=now;
  let state=c.observations<20?'insufficient_development':hasCandidate?'awaiting_independent_evidence':'no_development_winner';
  let pin=prev?.pin||null,holdoutPin=prev?.holdoutPin||null;
  if(hasCandidate&&!validTraining)state='invalid_training_evidence';
  if(validTraining&&!pin)pin={candidate:c.candidate,fingerprint:c.developmentFingerprint,trainingReadyAt:c.trainingReadyAt};
  if(pin&&(!validTraining||pin.candidate!==c.candidate||pin.fingerprint!==c.developmentFingerprint||pin.trainingReadyAt!==c.trainingReadyAt))state='training_integrity_conflict';
  if(prev?.state==='training_integrity_conflict'||prev?.state==='holdout_integrity_conflict')state=prev.state;
  if(!state.endsWith('conflict')&&validTraining&&c.holdout===20){
   if(!fingerprint(c.holdoutFingerprint))state='invalid_holdout_evidence';
   else if(holdoutPin&&holdoutPin!==c.holdoutFingerprint)state='holdout_integrity_conflict';
   else {holdoutPin=c.holdoutFingerprint;state=c.state==='validated_exact_research_only'?'qualified_research_only':c.state==='validated_retrospective_only'?'retrospective_only':'independent_test_failed';}
  }else if(!state.endsWith('conflict')&&holdoutPin)state='holdout_integrity_conflict';
  entries[id]={scope:c.scope,modelVersion:c.modelVersion,metric:c.metric,proof:c.proof,factors:c.factors,state,pin,holdoutPin,observations:c.observations,development:c.development,holdout:c.holdout,productionEligible:false};
  const q=coverage[c.scope]||={cohorts:0,matchedObservations:0,withCandidate:0,qualifiedResearch:0};q.cohorts++;q.matchedObservations+=c.observations;q.withCandidate+=Number(!!pin);q.qualifiedResearch+=Number(state==='qualified_research_only');
 }
 // Preserve pins if a report unexpectedly drops a cohort. Never silently forget a failed or missing candidate.
 for(const [id,v] of Object.entries(old))if(!entries[id]&&v.pin){entries[id]={...v,state:'missing_pinned_cohort',productionEligible:false};blockers.push('missing_pinned_cohort');}
 const values=Object.values(entries),counts={};for(const x of values)counts[x.state]=(counts[x.state]||0)+1;
 if(values.some(x=>/conflict|invalid|missing/.test(x.state)))blockers.push('candidate_integrity');
 if(fresh&&(!Number.isInteger(report.stats?.cohorts)||report.stats.cohorts!==report.cohorts.length||report.stats.matchedObservations!==report.cohorts.reduce((n,c)=>n+c.observations,0)))blockers.push('competition_totals_mismatch');
 const expectedScopes=['nfl','ncaa','nba','ncaab','nhl','mlb','soccer','tennis','ufc'];
 const sportCoverage=Object.fromEntries(expectedScopes.map(s=>{const matching=Object.entries(coverage).filter(([k])=>k===s||k.startsWith(s+':')).map(([,v])=>v),football=report?.combinedFootballCoverage?.[s];return [s,{cohorts:matching.reduce((n,x)=>n+x.cohorts,0),matchedObservations:matching.reduce((n,x)=>n+x.matchedObservations,0),combinedFootball:football||null,state:matching.some(x=>x.matchedObservations>0)?'evaluated':football?.captured>0?'captured_awaiting_settlement':'no_eligible_matched_evidence'}];}));
 return {version:VERSION,generatedAt:new Date(now).toISOString(),sourceGeneratedAt:report?.generatedAt||null,engineeringReady:fresh&&blockers.length===0&&values.length>0,blockers:[...new Set(blockers)],counts,cohorts:values.length,sportCoverage,entries,productionChanged:false,productionActivations:0,activationPolicy:'Research-only. Existing production policy validators remain authoritative; even a qualified candidate cannot activate through this monitor.'};
}
module.exports={VERSION,build,key};
