/* NFL exact production simulator and independent weekly ranking policy. */
(function(root){
'use strict';
const sharedPolicy=()=>root.CurrentscyFactorPolicy||(typeof require==='function'?require('./factor-policy.js'):null);
const VERSION='nfl-production-v1',BASE='nfl-v4.2.15',SCORE='drive-scoring-frequency-1.05-v1',RANK='tactical-agreement-1.05-v1',finite=Number.isFinite,ts=Date.parse;
const deps=()=>({events:root.CurrentscyEvents||(typeof require==='function'?require('./events.js'):null),winner:root.NFLWinnerEvidence||(typeof require==='function'?require('../dashboard/nfl-winner-evidence.js'):null)});
function configActive(config,policy,now){const x=config?.policies?.[policy],v=x?.validation;if(config?.schemaVersion!==1||config.adapter!==VERSION||!finite(ts(config.generatedAt))||ts(config.generatedAt)>now||now-ts(config.generatedAt)>48*3600000||x?.state!=='active'||x.policy!==policy||x.multiplier!==1.05||!x.activationId||!finite(ts(x.activatedAt))||ts(x.activatedAt)>now||!v||v.train<100||v.holdout<50||!finite(v.trainingDelta)||v.trainingDelta<=0||!finite(v.delta)||v.delta<.05||v.equalCoverage!==true||!finite(ts(v.lastResultAt))||ts(v.lastResultAt)>ts(x.activatedAt))return null;return sharedPolicy()?.valid(config,x,now,{requireParity:false})?x:null}
const slim=p=>({winnerId:p.winnerId,awayScore:p.awayScore,homeScore:p.homeScore,rankScore:p.rankScore,eligible:p.nflIntelligence?.eligible===true});
function same(a,b){return !!a&&!!b&&a.winnerId===b.winnerId&&a.awayScore===b.awayScore&&a.homeScore===b.homeScore&&a.eligible===b.eligible&&finite(a.rankScore)&&finite(b.rankScore)&&Math.abs(a.rankScore-b.rankScore)<1e-12}
function evaluate(g,input,now){
 const {events,winner}=deps(),b=input?.base,e=input?.evidence;if(!winner||!b||!finite(ts(g.date))||!finite(now)||now>=ts(g.date))return null;
 const base=winner.assess(g,b,e,now),rank=winner.assess(g,b,e,now,1.05);
 if(!base.winnerId||base.modelVersion!==BASE||!finite(base.rankScore))return null;
 const rankSupported=winner.valid(g,e,now)&&base.nflIntelligence?.factorCount>=3;
 let score=null,driveSupported=false;
 if(input.drive&&events){const original=events.simulate('nfl',input.drive),next=events.simulate('nfl',input.drive,1.05);
 if(original&&next&&original.away===b.awayScore&&original.home===b.homeScore&&Math.abs(Math.max(original.awayWin,original.homeWin)-b.rankScore)<1e-12&&next.away!==next.home){
 const candidate=winner.assess(g,{...b,awayScore:next.away,homeScore:next.home,margin:Math.abs(next.away-next.home),rankScore:Math.max(next.awayWin,next.homeWin),winProbability:Math.max(next.awayWin,next.homeWin),eventSimulation:next},e,now);
 if(candidate.winnerId){score=candidate;driveSupported=true}
 }}
 return {base,rank:rankSupported?rank:base,score:score||base,rankSupported,driveSupported}
}
function apply(g,p,e,drive,config,now=Date.now()){
 const {winner}=deps();if(!winner)return p;const base=winner.assess(g,p,e,now);if(!base.winnerId||now>=ts(g.date)||!finite(ts(g.date)))return base;
 // Freeze only the inputs actually consumed by the exact existing models.
 const input={base:{awayScore:p.awayScore,homeScore:p.homeScore,rankScore:p.rankScore,winProbability:p.winProbability,margin:p.margin,reason:p.reason,...(p.scoreIntegrity?{scoreIntegrity:{conflict:p.scoreIntegrity.conflict===true}}:{})},evidence:winner.valid(g,e,now)?JSON.parse(JSON.stringify(e)):null,drive:drive?JSON.parse(JSON.stringify(drive)):null};
 const pair=evaluate(g,input,now);if(!pair||!same(slim(base),slim(pair.base)))return base;
 const scorePolicy=pair.driveSupported?configActive(config,SCORE,now):null,rankPolicy=pair.rankSupported?configActive(config,RANK,now):null;
 const score=scorePolicy?{...base,...pair.score,modelVersion:BASE+'+'+SCORE}:base;
 // Weekly selections intentionally continue using the original scoring model, so the two policies never contaminate each other's tests.
 const weekly=rankPolicy?{...base,...pair.rank}:base;
 const trace={adapter:VERSION,gameId:String(g.id),kickoff:new Date(ts(g.date)).toISOString(),capturedAt:new Date(now).toISOString(),input,baseline:slim(pair.base),score:slim(pair.score),rank:slim(pair.rank),driveSupported:pair.driveSupported,rankSupported:pair.rankSupported,scoreActivationId:scorePolicy?.activationId||null,rankActivationId:rankPolicy?.activationId||null};
 return {...score,nflLearning:trace,nflWeeklyBaseline:base,nflWeeklyForecast:{...weekly,nflLearningRankPolicy:rankPolicy?.activationId||null},...(scorePolicy?{method:score.method+' Validated scoring-frequency adjustment.',nflScenario:null}: {})}
}
function weeklyForecasts(forecasts,allowRank=false){return Object.fromEntries(Object.entries(forecasts||{}).map(([k,p])=>[k,(allowRank?p.nflWeeklyForecast:p.nflWeeklyBaseline)||p]))}
function rankSelection(rows,field){return [...rows].filter(x=>x[field]?.eligible===true).sort((a,b)=>b[field].rankScore-a[field].rankScore||ts(a.kickoff)-ts(b.kickoff)).slice(0,5).map(x=>x.gameId)}
const api={VERSION,BASE,SCORE,RANK,configActive,slim,same,evaluate,apply,weeklyForecasts,rankSelection};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyNFLProductionLearning=api;
})(typeof window!=='undefined'?window:globalThis);
