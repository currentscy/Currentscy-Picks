/* Exact shared scoring-model adapter. V4.2.28.1. No probability calibration claims. */
(function(root){
'use strict';
const sharedPolicy=()=>root.CurrentscyFactorPolicy||(typeof require==='function'?require('./factor-policy.js'):null);
const VERSION='team-score-defense-v1',BASE_VERSION='website-v4.2.9',POLICY='defense-weight-1.05-v1',sports=['nba','ncaab','nhl','mlb'],finite=Number.isFinite,ts=Date.parse;
function supported(scope){return sports.includes(scope)}
function inputValid(x){return x&&[x.as,x.aa,x.hs,x.ha,x.venueA,x.venueH,x.restA,x.strengthA,x.strengthH,x.scale].every(finite)&&x.scale>0&&[x.as,x.aa,x.hs,x.ha].every(v=>v>=0)}
function normalCdf(x){const t=1/(1+0.2316419*Math.abs(x)),d=0.3989422804014327*Math.exp(-x*x/2),v=1-d*(0.319381530*t-0.356563782*t*t+1.781477937*t*t*t-1.821255978*t*t*t*t+1.330274429*t*t*t*t*t);return x>=0?v:1-v}
function predict(x,multiplier=1,omit=null,scope=null){
 if(!inputValid(x)||![1,1.05].includes(multiplier))return null;
 const omitted=k=>Array.isArray(omit)?omit.includes(k):omit===k;
 // Both scoring inputs omitted leaves no defensible baseline.
 if(omitted('offense')&&omitted('defense'))return null;
 // Identical arithmetic to the production formula at multiplier 1.
 const baselineAway=omitted('offense')?x.ha:omitted('defense')?x.as:multiplier===1?(x.as+x.ha)/2:(x.as+multiplier*x.ha)/(1+multiplier),baselineHome=omitted('offense')?x.aa:omitted('defense')?x.hs:multiplier===1?(x.hs+x.aa)/2:(x.hs+multiplier*x.aa)/(1+multiplier);
 const adjAway=baselineAway+(omitted('venue')?0:x.venueA)+(omitted('rest')?0:x.restA)+(omitted('opponentStrength')?0:x.strengthA),adjHome=baselineHome+(omitted('venue')?0:x.venueH)-(omitted('rest')?0:x.restA)+(omitted('opponentStrength')?0:x.strengthH),homeChance=normalCdf((adjHome-adjAway)/x.scale),rankScore=Math.max(homeChance,1-homeChance);
 let awayScore=Math.max(0,Math.round(adjAway)),homeScore=Math.max(0,Math.round(adjHome));
 // The two basketball leagues share the existing production regulation-tie
 // rule. Old archived replay calls omit scope and retain their original result.
 if(['nba','ncaab'].includes(scope)&&awayScore===homeScore&&adjAway!==adjHome){if(adjAway>adjHome)awayScore++;else homeScore++;}
 return {awayScore,homeScore,margin:Math.abs(homeScore-awayScore),side:awayScore===homeScore?null:awayScore>homeScore?'away':'home',rankScore};
}
const ABLATION_FACTORS=Object.freeze(['offense','defense','venue','rest','opponentStrength']);
function ablate(x,factor,multiplier=1){return ABLATION_FACTORS.includes(factor)?predict(x,multiplier,factor):null;}
function same(a,b){return !!a&&!!b&&a.awayScore===b.awayScore&&a.homeScore===b.homeScore&&Math.abs(a.rankScore-b.rankScore)<1e-12}
function paired(x){const baseline=predict(x,1),raw=predict(x,1.05);if(!baseline?.side||!raw)return null;const candidate=raw.side?raw:baseline;return {baseline,candidate,retainedForCoverage:!raw.side}}
function activation(config,scope,now){
 if(!supported(scope)||config?.schemaVersion!==1||config.adapter!==VERSION||!finite(ts(config.generatedAt))||ts(config.generatedAt)>now||now-ts(config.generatedAt)>48*3600000)return null;
 const m=config.scopes?.[scope],v=m?.validation;
 if(m?.state!=='active'||m.policy!==POLICY||m.baseVersion!==BASE_VERSION||m.multiplier!==1.05||!m.activationId||!finite(ts(m.activatedAt))||ts(m.activatedAt)>now||!v||![v.train,v.holdout,v.trainingDelta,v.delta].every(finite)||v.train<100||v.holdout<50||v.trainingDelta<=0||v.delta<.05||v.equalCoverage!==true||v.productionParity!==true||!finite(ts(v.lastResultAt))||ts(v.lastResultAt)>ts(m.activatedAt))return null;
 return sharedPolicy()?.valid(config,m,now)?m:null;
}
function apply(scope,g,p,x,config,now=Date.now()){
 if(!supported(scope)||!g?.id||!finite(ts(g.date))||now>=ts(g.date)||!p)return p;
 const pair=paired(x),away=g.competitors?.find(c=>c.homeAway==='away')?.team,home=g.competitors?.find(c=>c.homeAway==='home')?.team;
 if(!pair||!away?.id||!home?.id||!away.displayName||!home.displayName||!same(pair.baseline,p)||p.winner!==(pair.baseline.side==='away'?away:home).displayName)return p;
 const active=activation(config,scope,now),chosen=active?pair.candidate:pair.baseline,team=chosen.side==='away'?away:home;
 const trace={adapter:VERSION,policy:POLICY,baseVersion:BASE_VERSION,scope,gameId:String(g.id),kickoff:new Date(ts(g.date)).toISOString(),capturedAt:new Date(now).toISOString(),awayId:String(away.id),homeId:String(home.id),input:{...x},baseline:pair.baseline,candidate:pair.candidate,retainedForCoverage:pair.retainedForCoverage,activationId:active?.activationId||null,chosen:active?'candidate':'baseline'};
 if(!active)return {...p,productionLearning:trace,productionBoardBaseline:p};
 return {...p,productionBoardBaseline:p,awayScore:chosen.awayScore,homeScore:chosen.homeScore,margin:chosen.margin,rankScore:chosen.rankScore,winProbability:chosen.rankScore,winner:team.displayName,winnerId:String(team.id),modelVersion:BASE_VERSION+'+'+POLICY,productionLearning:trace,reason:p.reason+' · Validated defense-weight policy '+POLICY+'.'};
}
const api={VERSION,BASE_VERSION,POLICY,sports,supported,predict,ABLATION_FACTORS,ablate,paired,same,activation,apply};
if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyProductionLearning=api;
})(typeof window!=='undefined'?window:globalThis);
