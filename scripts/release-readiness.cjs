/* Release engineering readiness is separate from empirical model qualification. */
'use strict';
const finite=Number.isFinite,ts=Date.parse,states=['hold','active','rolled_back','retired'];
function check(spec,manifest,now){
 const [file,version,versionField,group,keys,authorize,category]=spec;
 const fresh=manifest?.schemaVersion===1&&manifest[versionField]===version&&finite(ts(manifest.generatedAt))&&ts(manifest.generatedAt)<=now&&now-ts(manifest.generatedAt)<=48*3600000;
 return keys.map(key=>{const x=manifest?.[group]?.[key],v=x?.validation,train=typeof v?.train==='number'?v.train:v?.train?.games,holdout=typeof v?.holdout==='number'?v.holdout:v?.holdout?.games;
 const shape=states.includes(x?.state)&&finite(train)&&train>=0&&finite(holdout)&&holdout>=0&&(x.state!=='retired'||(file==='nfl-policy.json'&&finite(ts(x.retiredAt))&&ts(x.retiredAt)<=now));
 let state=!fresh?'missing-or-stale':!shape?'invalid':x.state,actualActive=false;
 if(state==='active'){try{actualActive=!!authorize(manifest,key)}catch(_){}if(!actualActive)state='invalid-active'}
 if(state==='rolled_back'&&(!finite(ts(x.rolledBackAt))||ts(x.rolledBackAt)>now))state='invalid-rollback';
 return {file,category,key,state,train:finite(train)?train:null,holdout:finite(holdout)?holdout:null,actualActive,captured:finite(x?.captured)?x.captured:null,settled:finite(x?.settled)?x.settled:null}});
}
function readiness(policies,diagnosis,replay,now,expected=62){
 const missing=policies.filter(x=>!states.includes(x.state)),unique=new Set(policies.map(x=>x.file+'|'+x.key)),counts=Object.fromEntries(['model','selection','player'].map(k=>[k,policies.filter(x=>x.category===k).length]));
 const integrity=policies.length===expected&&unique.size===expected&&missing.length===0;
 const initialDiagnosis=diagnosis&&finite(diagnosis.total)&&finite(diagnosis.diagnosed)&&diagnosis.total===diagnosis.diagnosed;
 const summary=Object.values(replay?.sports||{}).map(x=>x.calendarCoverage).filter(Boolean),checkedDays=summary.reduce((s,x)=>s+x.checkedDays,0),targetDays=summary.reduce((s,x)=>s+x.targetDays,0);
 const empirical=policies.filter(x=>x.actualActive).length,blocked=policies.filter(x=>x.state==='hold').length,rolledBack=policies.filter(x=>x.state==='rolled_back').length,retired=policies.filter(x=>x.state==='retired').length;
 const historicalComplete=summary.length===18&&summary.every(x=>x.datasetCompletenessVerified===true);
 const failedReviewComplete=!!initialDiagnosis&&diagnosis?.pendingMissAI===0;
 const sampledControlsComplete=!!initialDiagnosis&&diagnosis?.pendingHitControlAI===0;
 const detailedEvidenceComplete=!!initialDiagnosis&&diagnosis?.summaryUnavailable===0;
 const phase3Blockers=[...(!integrity?['policy_integrity']:[]),...(!initialDiagnosis?['initial_diagnosis']:[]),...(!failedReviewComplete?['failed_prediction_AI_reviews']:[]),...(!sampledControlsComplete?['sampled_success_AI_reviews']:[]),...(!detailedEvidenceComplete?['missing_final_evidence']:[]),...(!(integrity&&empirical===expected-retired)?['independent_policy_qualification']:[])];
 return {schemaVersion:1,version:'V4.2.28.1-release-gate',releaseVersion:'V4.5.3.2',phase3Complete:phase3Blockers.length===0,phase3Blockers,failedReviewComplete,sampledControlsComplete,detailedEvidenceComplete,pendingMissAI:diagnosis?.pendingMissAI??null,pendingHitControlAI:diagnosis?.pendingHitControlAI??null,generatedAt:new Date(now).toISOString(),engineeringReady:integrity&&!!initialDiagnosis,policyIntegrity:integrity,policyCount:policies.length,expectedPolicies:expected,counts,active:empirical,held:blocked,rolledBack,retired,invalid:missing.map(x=>({key:x.key,category:x.category,state:x.state})),initialDiagnosisComplete:!!initialDiagnosis,pendingAI:diagnosis?.pendingAI??null,missingDetailedSummaries:diagnosis?.summaryUnavailable??null,historical:{requiredForRelease:false,verifiedResults:replay?.observedFinals??null,checkedDays,targetDays,feedsWithCalendarCoverage:summary.length,coverageComplete:summary.length===18&&summary.every(x=>x.datasetCompletenessVerified===true)},empiricalValidationComplete:integrity&&empirical===expected-retired,mayDevelopNextVersion:phase3Blockers.length===0,liveActivation:'Only per-policy prospective validation can change weights; held and rolled-back policies retain baseline.',limitations:['Multi-season completeness is not established by querying calendar dates.','AI review and detailed summary recovery depend on provider and source availability.','Additional independent tactical weights are outside the initial 62-policy inventory and require separately versioned prospective validation.']};
}
module.exports={check,readiness};
