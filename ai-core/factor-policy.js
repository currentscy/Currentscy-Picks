/* Shared evidence policy: common guardrails, native sport models retain ownership of factors. */
(function(root){'use strict';
const RULES=Object.freeze({minTrain:100,minHoldout:50,minImprovement:.05,maxStep:.05,maxAgeMs:48*3600000});
const sports=Object.freeze(['nfl','nba','ncaa','ncaab','nhl','mlb','soccer','tennis','ufc']);
const factors=Object.freeze(['attack','defense','recentForm','opponentQuality','restRecovery','venueSurface','travel','availability','personnelWorkload','tacticalMatchup','coaching','efficiency','gameState']);
const finite=Number.isFinite,ts=Date.parse;
function valid(config,entry,now,options={}){
 const v=entry?.validation,generated=ts(config?.generatedAt),activated=ts(entry?.activatedAt),settled=ts(v?.lastResultAt);
 if(!finite(now)||config?.schemaVersion!==1||!finite(generated)||generated>now||now-generated>RULES.maxAgeMs||entry?.state!=='active'||!entry.activationId||!finite(activated)||activated>now||!finite(settled)||settled>activated||!finite(entry.multiplier)||Math.abs(entry.multiplier-1)>RULES.maxStep+1e-12||!v||![v.train,v.holdout,v.trainingDelta,v.delta].every(finite)||v.train<RULES.minTrain||v.holdout<RULES.minHoldout||v.trainingDelta<=0||v.delta<RULES.minImprovement||v.equalCoverage!==true)return false;
 if(options.requireParity!==false&&v.productionParity!==true)return false;
 // Sport adapters must retain any stronger score, draw, calibration or identity checks.
 return true;
}
function candidateWeights(current,observed){
 if(!current||typeof current!=='object'||!Array.isArray(observed))return [];
 return [...new Set(observed)].filter(k=>Object.prototype.hasOwnProperty.call(current,k)&&finite(current[k])&&current[k]>0).flatMap(factor=>[.95,.975,1.025,1.05].map(multiplier=>({factor,multiplier,weights:{...current,[factor]:current[factor]*multiplier}})));
}
const api={RULES,sports,factors,valid,candidateWeights};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyFactorPolicy=api;
})(typeof window!=='undefined'?window:globalThis);
