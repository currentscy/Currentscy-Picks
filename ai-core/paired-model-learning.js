/* Shared paired decision engine; inputs must be independently verified pregame captures.
   Fixed review checkpoints and post-switch fresh cohorts avoid repeated reuse of the same evidence. */
'use strict';
const VERSION='paired-model-learning-v1',RULES=Object.freeze({minPairs:40,minDisagreements:15,minAccuracyDelta:.05,oneSidedP:.025,rolling:100,reviewStep:20});
const finite=Number.isFinite;
function tail(w,n){let p=2**(-n),s=0;for(let k=0;k<=n;k++){if(k>=w)s+=p;p*= (n-k)/(k+1)}return Math.min(1,s)}
function metrics(rows){
 const n=rows.length,oldHits=rows.reduce((s,r)=>s+r.oldHit,0),newHits=rows.reduce((s,r)=>s+r.newHit,0),oldOnly=rows.filter(r=>r.oldHit&&!r.newHit).length,newOnly=rows.filter(r=>r.newHit&&!r.oldHit).length,d=oldOnly+newOnly;
 const lossKeys=['oldBrier','newBrier','oldLog','newLog','oldDrawBrier','newDrawBrier','oldMarginLoss','newMarginLoss'],loss={};
 for(const k of lossKeys){const v=rows.filter(r=>finite(r[k]));loss[k]=v.length===n&&n?v.reduce((a,r)=>a+r[k],0)/n:null}
 return {n,oldHits,newHits,oldOnly,newOnly,disagreements:d,pOld:d?tail(oldOnly,d):1,pNew:d?tail(newOnly,d):1,accuracyDelta:n?(newHits-oldHits)/n:null,...loss,oldDraw:rows.filter(r=>r.actual==='draw'&&r.oldHit).length,newDraw:rows.filter(r=>r.actual==='draw'&&r.newHit).length,draws:rows.filter(r=>r.actual==='draw').length};
}
function decide(input,prior,now,options={}){
 const candidate=options.candidate||'candidate',previous=prior?.state==='baseline'?'baseline':candidate,by=new Map(),bad=new Set();
 for(const r of input||[]){if(!r?.id||!finite(r.at)||!finite(r.stamp)||!finite(r.settled)||r.at>=r.stamp||r.settled<r.stamp||r.settled>now||![0,1].includes(r.oldHit)||![0,1].includes(r.newHit))continue;const old=by.get(r.id);if(old&&JSON.stringify(old)!==JSON.stringify(r))bad.add(r.id);else by.set(r.id,r)}
 const rows=[...by.values()].filter(r=>!bad.has(r.id)).sort((a,b)=>a.settled-b.settled||a.id.localeCompare(b.id)),switchAt=finite(prior?.switchAt)&&prior.switchAt<=now?prior.switchAt:null,cohort=rows.filter(r=>switchAt===null||r.at>switchAt),lastReview=prior?.learningVersion===VERSION&&Number.isInteger(prior.reviewedCount)?prior.reviewedCount:0;
 const current=metrics(rows.slice(-RULES.rolling)),reviewAt=cohort.length>=RULES.minPairs?RULES.minPairs+Math.floor((cohort.length-RULES.minPairs)/RULES.reviewStep)*RULES.reviewStep:0;
 const review=metrics(cohort.slice(0,reviewAt).slice(-RULES.rolling)),eligible=reviewAt>lastReview&&review.n>=RULES.minPairs&&review.disagreements>=RULES.minDisagreements;
 // Conservative alpha spending across repeated scheduled reviews within one decision epoch.
 const reviewIndex=reviewAt?1+(reviewAt-RULES.minPairs)/RULES.reviewStep:0,alpha=reviewIndex?RULES.oneSidedP/(reviewIndex*(reviewIndex+1)):0;
 const guard=(a,b)=>!options.lossPairs?.some(([x,y])=>!finite(review[a?x:y])||!finite(review[a?y:x])||review[a?x:y]>review[a?y:x]);
 const revert=eligible&&review.accuracyDelta<=-RULES.minAccuracyDelta&&review.pOld<alpha&&guard(true),restore=eligible&&review.accuracyDelta>=RULES.minAccuracyDelta&&review.pNew<alpha&&guard(false);
 const state=previous===candidate&&revert?'baseline':previous==='baseline'&&restore?candidate:previous,changed=state!==previous;
 return {...current,state,learningVersion:VERSION,reason:changed?(state==='baseline'?'verified incumbent advantage':'verified candidate recovery'):eligible?'review completed; no sufficient contrary evidence':'collecting fresh paired evidence or waiting for checkpoint',switchAt:changed?now:switchAt,reviewedCount:changed?0:Math.max(lastReview,reviewAt),cohortN:cohort.length,review,reviewAlpha:alpha,conflicts:bad.size,latest:rows.at(-1)?.stamp??null,decisionChanged:changed};
}
module.exports={VERSION,RULES,tail,metrics,decide};
