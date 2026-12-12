'use strict';
// Stage 2 Phase 16: independent evidence triage, conservative statistical review.
// Read-only research; never changes live policies or consumes additional provider quota.
const fs=require('node:fs'),path=require('node:path'),C=require('./combined-model-competition.cjs'),R=require('./combined-policy-readiness.cjs');
const VERSION='stage2-phase16-evidence-gate-v1',SPORTS=['nfl','ncaa','nba','ncaab','nhl','mlb','soccer','tennis','ufc'];
const exact=p=>typeof p==='string'&&(/^(exact_final(?::|$)|exact_final_archived_trace(?::|$)|ncaa_exact_archived_trace(?::|$))/.test(p));
const integer=x=>Number.isInteger(x)&&x>=0;
function signP(w,l){
 if(!integer(w)||!integer(l)||w+l>20||!w||w<=l)return 1;
 const n=w+l;let coefficient=1,sum=0;
 for(let k=0;k<=n;k++){if(k>=w)sum+=coefficient;coefficient=coefficient*(n-k)/(k+1);}
 return Math.min(1,sum/2**n);
}
function build(report,gate,now=Date.now()){
 const blockers=[],entries=[],coverage={},at=Date.parse(report?.generatedAt);
 const fresh=report?.version===C.VERSION&&Number.isFinite(at)&&at<=now&&now-at<=48*3600000&&report.productionChanged===false&&Array.isArray(report.cohorts);
 const trusted=fresh&&gate?.version===R.VERSION&&gate.sourceGeneratedAt===report.generatedAt&&gate.productionChanged===false&&gate.productionActivations===0&&gate.engineeringReady===true;
 if(!trusted)blockers.push('phase14_or_phase15_not_verified');
 const cohorts=trusted?report.cohorts:[];
 // Correct across all screened cohorts, not only winners. No assumption of independence between cohorts.
 const familySize=Math.max(1,cohorts.length),alpha=.05/familySize;
 for(const c of cohorts){
  const id=R.key(c),p=gate.entries?.[id],sport=c.scope.split(':')[0],bucket=coverage[sport]||={cohorts:0,exactCohorts:0,matchedObservations:0,exactObservations:0,pinned:0,exactPinned:0};
  bucket.cohorts++;bucket.matchedObservations+=c.observations;
  if(exact(c.proof)){bucket.exactCohorts++;bucket.exactObservations+=c.observations;}
  if(!p||p.productionEligible!==false||p.observations!==c.observations||p.development!==c.development||p.holdout!==c.holdout){blockers.push('readiness_cohort_mismatch');continue;}
  if(!c.candidate)continue;
  bucket.pinned++;if(exact(c.proof))bucket.exactPinned++;
  const m=c.holdoutMetrics,validCounts=integer(m?.wins)&&integer(m?.losses)&&m.wins+m.losses<=20;
  const pinOK=p.pin?.candidate===c.candidate&&p.pin?.fingerprint===c.developmentFingerprint&&p.pin?.trainingReadyAt===c.trainingReadyAt;
  let state='awaiting_independent_fixtures',pValue=null;
  if(!pinOK){state='integrity_blocked';blockers.push('candidate_pin_mismatch');}
  else if(!exact(c.proof))state='retrospective_only';
  else if(c.holdout===20){
   if(!validCounts||m.n!==20||p.holdoutPin!==c.holdoutFingerprint||!/^[a-f0-9]{64}$/.test(c.holdoutFingerprint||'')){state='integrity_blocked';blockers.push('holdout_integrity_mismatch');}
   else {pValue=signP(m.wins,m.losses);
    state=p.state!=='qualified_research_only'||!Number.isFinite(m.relativeImprovement)||m.relativeImprovement<.02||m.beatsAllAlternatives!==true?'independent_test_failed':pValue>alpha?'insufficient_statistical_evidence':'eligible_for_existing_policy_review';}
  }
  entries.push({id,scope:c.scope,modelVersion:c.modelVersion,proof:c.proof,metric:c.metric,factors:c.factors,candidate:c.candidate,development:c.development,holdout:c.holdout,remainingIndependentFixtures:Math.max(0,20-c.holdout),state,pValue,adjustedAlpha:alpha,productionEligible:false});
 }
 const sports=Object.fromEntries(SPORTS.map(s=>{const b=coverage[s]||{cohorts:0,exactCohorts:0,matchedObservations:0,exactObservations:0,pinned:0,exactPinned:0},capture=gate?.sportCoverage?.[s]?.combinedFootball||null;
 return [s,{...b,capture,state:!trusted?'source_blocked':b.exactObservations?'exact_evidence_available':capture?.captured>0?'verify_and_settle_frozen_traces':b.matchedObservations?'retrospective_evidence_only':'no_eligible_matched_evidence'}];}));
 const counts={};for(const e of entries)counts[e.state]=(counts[e.state]||0)+1;
 return {version:VERSION,generatedAt:new Date(now).toISOString(),sourceGeneratedAt:report?.generatedAt||null,engineeringReady:trusted&&blockers.length===0&&cohorts.length>0,blockers:[...new Set(blockers)],familySize,alpha,counts,sports,entries,productionChanged:false,productionActivations:0,method:'Exact-proof candidates only; fixed 20 independent fixtures, paired one-sided sign test ignoring ties, Bonferroni correction over screened cohorts. Test assumes independent fixture signs; review must assess clustering, calibration and drift. Review is not activation; existing production validators remain authoritative.'};
}
function run(now=Date.now()){
 const dir=path.join(__dirname,'../research-ledger/postgame-diagnosis'),read=n=>JSON.parse(fs.readFileSync(path.join(dir,n),'utf8'));
 const out=build(read('combined-model-competition.json'),read('combined-policy-readiness.json'),now);
 if(!out.engineeringReady)throw Error('Phase 16 evidence gate blocked: '+out.blockers.join(','));
 const file=path.join(dir,'combined-evidence-gate.json'),tmp=file+'.tmp';
 fs.writeFileSync(tmp,JSON.stringify(out,null,2)+'\n');fs.renameSync(tmp,file);
 console.log(JSON.stringify({phase16:out.version,engineeringReady:out.engineeringReady,familySize:out.familySize,counts:out.counts,sports:out.sports,productionActivations:0}));return out;
}
if(require.main===module)run();
module.exports={VERSION,build,signP,exact,run};
