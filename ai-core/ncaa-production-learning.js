/* NCAA football: independent drive and score-fallback production policies. */
(function(root){
'use strict';
const VERSION='ncaa-production-v1',BASE='website-v4.2.9',DRIVE='ncaa-drive-scoring-1.05-v1',FALLBACK='ncaa-opponent-defense-1.05-v1',finite=Number.isFinite,ts=Date.parse;
const deps=()=>({events:root.CurrentscyEvents||(typeof require==='function'?require('./events.js'):null),scoring:root.CurrentscyProductionLearning||(typeof require==='function'?require('./production-learning.js'):null)});
function active(config,policy,now){const m=config?.policies?.[policy],v=m?.validation;if(![DRIVE,FALLBACK].includes(policy)||config?.adapter!==VERSION||config.schemaVersion!==1||!finite(ts(config.generatedAt))||ts(config.generatedAt)>now||now-ts(config.generatedAt)>48*3600000||m?.state!=='active'||m.policy!==policy||m.multiplier!==1.05||!m.activationId||!finite(ts(m.activatedAt))||ts(m.activatedAt)>now||!v||!finite(v.train)||!finite(v.holdout)||v.train<100||v.holdout<50||!finite(v.trainingDelta)||v.trainingDelta<=0||!finite(v.delta)||v.delta<.05||v.equalCoverage!==true||v.productionParity!==true||!finite(v.holdoutMetrics?.baselineError)||!finite(v.holdoutMetrics?.candidateError)||v.holdoutMetrics.candidateError>v.holdoutMetrics.baselineError||!finite(ts(v.lastResultAt))||ts(v.lastResultAt)>ts(m.activatedAt))return null;return m}
function compact(a,h,rank){return {awayScore:a,homeScore:h,margin:Math.abs(a-h),side:a===h?null:a>h?'away':'home',rankScore:rank}}
function same(a,b){return !!a&&!!b&&finite(a.rankScore)&&finite(b.rankScore)&&a.awayScore===b.awayScore&&a.homeScore===b.homeScore&&Math.abs(a.rankScore-b.rankScore)<1e-12}
function paired(input){const {events,scoring}=deps();if(!input)return null;let baseline,candidate,simulation=null,policy;
 if(input.mode==='drive'){if(!events||!input.drive)return null;const b=events.simulate('ncaa',input.drive),c=events.simulate('ncaa',input.drive,1.05);if(!b||!c)return null;baseline=compact(b.away,b.home,Math.max(b.awayWin,b.homeWin));candidate=compact(c.away,c.home,Math.max(c.awayWin,c.homeWin));simulation=c;policy=DRIVE}
 else if(input.mode==='fallback'){if(!scoring)return null;baseline=scoring.predict(input.scoring,1);candidate=scoring.predict(input.scoring,1.05);policy=FALLBACK}
 else return null;
 if(!baseline?.side||!candidate)return null;const retained=!candidate.side;if(retained){candidate=baseline;simulation=null}return {baseline,candidate,policy,retained,simulation}
}
function apply(g,p,scoring,drive,config,now=Date.now()){
 if(!g?.id||!finite(ts(g.date))||now>=ts(g.date)||!p||!finite(p.historySample)||p.historySample<3)return p;
 const away=g.competitors?.find(c=>c.homeAway==='away')?.team,home=g.competitors?.find(c=>c.homeAway==='home')?.team;if(!away?.id||!home?.id||String(away.id)===String(home.id))return p;
 const input=p.eventSimulation?{mode:'drive',drive}: {mode:'fallback',scoring},pair=paired(input);if(!pair||!same(pair.baseline,p)||p.winner!==(pair.baseline.side==='away'?away:home).displayName)return p;
 const m=active(config,pair.policy,now),chosen=m?pair.candidate:pair.baseline,team=chosen.side==='away'?away:home;
 const trace={adapter:VERSION,policy:pair.policy,gameId:String(g.id),kickoff:new Date(ts(g.date)).toISOString(),capturedAt:new Date(now).toISOString(),awayId:String(away.id),homeId:String(home.id),input,baseline:pair.baseline,candidate:pair.candidate,retained:pair.retained,activationId:m?.activationId||null};
 // Top 5 continues to use its unchanged original model until its own selection-level validation exists.
 const out={...p,ncaaLearning:trace,ncaaDailyBaseline:p};
 if(!m)return out;
 return {...out,awayScore:chosen.awayScore,homeScore:chosen.homeScore,margin:chosen.margin,rankScore:chosen.rankScore,winProbability:chosen.rankScore,winner:team.displayName,winnerId:String(team.id),modelVersion:BASE+'+'+pair.policy,eventSimulation:pair.simulation||p.eventSimulation,method:p.method+' Validated NCAA scoring policy.',reason:p.reason+' · NCAA-specific validated scoring adjustment.'}
}
function dailyForecasts(f){return Object.fromEntries(Object.entries(f||{}).map(([k,p])=>[k,p.ncaaDailyBaseline||p]))}
const api={VERSION,BASE,DRIVE,FALLBACK,active,compact,same,paired,apply,dailyForecasts};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyNCAAProductionLearning=api;
})(typeof window!=='undefined'?window:globalThis);
