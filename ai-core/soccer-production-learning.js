/* League-specific, three-outcome production learning; frozen original boards remain independent. */
(function(root){
'use strict';
const sharedPolicy=()=>root.CurrentscyFactorPolicy||(typeof require==='function'?require('./factor-policy.js'):null);
const VERSION='soccer-production-v1',BASE='soccer-v4.2.14',POLICY='attack-defense-1.05-v1',leagues=(root.CurrentscySoccerRegistry||(typeof require==='function'?require('../dashboard/soccer-competition-registry.js'):null))?.candidates.map(c=>c.id)||['eng.1','esp.1','ita.1','ger.1','fra.1','uefa.champions','uefa.europa','usa.1','mex.1'],finite=Number.isFinite,ts=Date.parse,clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function soccerPoisson(lambda,max=16){const p=[Math.exp(-lambda)];for(let k=1;k<=max;k++)p.push(p[k-1]*lambda/k);return p}
function soccerOutcome(awayXg,homeXg){
 const a=soccerPoisson(awayXg),h=soccerPoisson(homeXg);let away=0,draw=0,home=0,mode=0,modeA=0,modeH=0;
 for(let i=0;i<a.length;i++)for(let j=0;j<h.length;j++){const p=a[i]*h[j];if(i>j)away+=p;else if(i<j)home+=p;else draw+=p;if(p>mode){mode=p;modeA=i;modeH=j}}
 const total=away+home+draw;return {away:away/total,home:home/total,draw:draw/total,modeAway:modeA,modeHome:modeH};
}
function soccerRepresentativeScore(awayXg,homeXg,outcome){
 const a=soccerPoisson(awayXg),h=soccerPoisson(homeXg);
 const result=outcome.home>=Math.max(outcome.away,outcome.draw)?'home':outcome.away>=Math.max(outcome.home,outcome.draw)?'away':'draw';
 let best={away:outcome.modeAway,home:outcome.modeHome,p:-1};
 for(let i=0;i<a.length;i++)for(let j=0;j<h.length;j++){
  if((result==='home'&&j<=i)||(result==='away'&&i<=j)||(result==='draw'&&i!==j))continue;
  const p=a[i]*h[j];if(p>best.p)best={away:i,home:j,p};
 }
 return {away:best.away,home:best.home,result};
}

function predict(x,multiplier=1){
 if(![1,1.05].includes(multiplier)||!x||![x.layerAway,x.layerHome].every(finite)||![x.away,x.home].every(a=>Array.isArray(a)&&a.length===9&&a.every(v=>finite(v)&&v>0)))return null;
 // The first three terms are league mean, attack, opponent defense. Preserve original multiplication order.
 const goal=(a,layer)=>{const terms=a.slice();if(multiplier!==1){terms[1]=1+multiplier*(terms[1]-1);terms[2]=1+multiplier*(terms[2]-1)}return Math.max(.15,clamp(terms.reduce((n,v)=>n*v),.15,4.8)+layer)};
 const awayXg=goal(x.away,x.layerAway),homeXg=goal(x.home,x.layerHome);if(![awayXg,homeXg].every(finite)||Math.max(awayXg,homeXg)>10)return null;
 const o=soccerOutcome(awayXg,homeXg),s=soccerRepresentativeScore(awayXg,homeXg,o),side=s.result,stress=soccerOutcome(Math.max(.15,awayXg+(side==='away'?-.20:.20)),Math.max(.15,homeXg+(side==='home'?-.20:.20)));
 return {awayXg,homeXg,awayScore:s.away,homeScore:s.home,side,rankScore:o[side],away:o.away,home:o.home,draw:o.draw,sensitivityFloor:stress[side]};
}
function same(a,b){return !!a&&!!b&&a.side===b.side&&a.awayScore===b.awayScore&&a.homeScore===b.homeScore&&['awayXg','homeXg','rankScore','away','home','draw','sensitivityFloor'].every(k=>finite(a[k])&&finite(b[k])&&Math.abs(a[k]-b[k])<1e-12)}
function active(config,league,now){const m=config?.leagues?.[league],v=m?.validation;if(!leagues.includes(league)||config?.schemaVersion!==1||config.adapter!==VERSION||!finite(ts(config.generatedAt))||ts(config.generatedAt)>now||now-ts(config.generatedAt)>48*3600000||m?.state!=='active'||m.policy!==POLICY||m.baseVersion!==BASE||m.league!==league||m.multiplier!==1.05||!m.activationId||!finite(ts(m.activatedAt))||ts(m.activatedAt)>now||!v||!finite(v.train)||!finite(v.holdout)||v.train<100||v.holdout<50||!finite(v.trainingDelta)||v.trainingDelta<=0||!finite(v.delta)||v.delta<.05||v.equalCoverage!==true||v.productionParity!==true||!finite(v.holdoutMetrics?.actualDraws)||v.holdoutMetrics.actualDraws<5||!finite(v.holdoutMetrics?.baselineDrawHits)||!finite(v.holdoutMetrics?.candidateDrawHits)||v.holdoutMetrics.candidateDrawHits<v.holdoutMetrics.baselineDrawHits||!finite(v.holdoutMetrics?.baselineBrier)||!finite(v.holdoutMetrics?.candidateBrier)||v.holdoutMetrics.candidateBrier>v.holdoutMetrics.baselineBrier||!finite(v.holdoutMetrics?.baselineError)||!finite(v.holdoutMetrics?.candidateError)||v.holdoutMetrics.candidateError>v.holdoutMetrics.baselineError||!finite(ts(v.lastResultAt))||ts(v.lastResultAt)>ts(m.activatedAt))return null;return sharedPolicy()?.valid(config,m,now)?m:null}
function pair(input){const baseline=predict(input),candidate=predict(input,1.05);return baseline&&candidate?{baseline,candidate}:null}
function apply(league,g,p,input,config,now=Date.now()){
 const m=p?.soccerIntelligence;if(!leagues.includes(league)||!g?.id||!finite(ts(g.date))||now>=ts(g.date)||p?.modelVersion!==BASE||!m)return p;
 const a=g.competitors?.find(c=>c.homeAway==='away')?.team,h=g.competitors?.find(c=>c.homeAway==='home')?.team;if(!a?.id||!h?.id||String(a.id)===String(h.id)||!a.displayName||!h.displayName)return p;
 const x=pair(input),b={awayXg:m.awayXg,homeXg:m.homeXg,awayScore:p.awayScore,homeScore:p.homeScore,side:m.outcomeSide,rankScore:p.rankScore,away:m.awayWin,home:m.homeWin,draw:m.draw,sensitivityFloor:m.sensitivityFloor},id=s=>s==='draw'?'draw':String((s==='away'?a:h).id);
 if(!x||!same(b,x.baseline)||p.winnerId!==id(b.side))return p;
 const policy=active(config,league,now),c=policy?x.candidate:x.baseline,trace={adapter:VERSION,policy:POLICY,league,gameId:String(g.id),kickoff:new Date(ts(g.date)).toISOString(),capturedAt:new Date(now).toISOString(),awayId:String(a.id),homeId:String(h.id),input,baseline:x.baseline,candidate:x.candidate,activationId:policy?.activationId||null};
 const out={...p,soccerLearning:trace,soccerBoardBaseline:p};if(!policy)return out;
 // No stale market comparison on a changed forecast; board uses original market evidence.
 return {...out,awayScore:c.awayScore,homeScore:c.homeScore,margin:Math.abs(c.awayScore-c.homeScore),rankScore:c.rankScore,winProbability:c.rankScore,winnerId:id(c.side),winner:c.side==='draw'?'Draw most likely':(c.side==='away'?a:h).displayName,modelVersion:BASE+'+'+POLICY,marketComparison:null,soccerIntelligence:{...m,awayXg:c.awayXg,homeXg:c.homeXg,awayWin:c.away,homeWin:c.home,draw:c.draw,outcomeSide:c.side,sensitivityFloor:c.sensitivityFloor},reason:'Validated league-specific attack/defense policy: '+a.displayName+' vs '+h.displayName+' · modeled goals '+c.awayXg.toFixed(2)+'–'+c.homeXg.toFixed(2)+'. Verified tactical inputs unchanged.',risk:'Draw model '+Math.round(c.draw*100)+'%; adverse-goal scenario '+Math.round(c.sensitivityFloor*100)+'% (uncalibrated).',method:p.method+' Validated league-specific adjustment.'}
}
function boardForecasts(f){return Object.fromEntries(Object.entries(f||{}).map(([k,p])=>[k,p.soccerBoardBaseline||p]))}
const api={VERSION,BASE,POLICY,leagues,predict,same,pair,active,apply,boardForecasts,soccerOutcome,soccerRepresentativeScore};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscySoccerProductionLearning=api;
})(typeof window!=='undefined'?window:globalThis);
