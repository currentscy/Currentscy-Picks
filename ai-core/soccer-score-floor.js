/* Soccer scoreline policy. Keep the 1X2 model, canonical forecast and existing learning checkpoints independent. */
(function(root){'use strict';
const VERSION='soccer-score-floor-v1',THRESHOLD=.85,finite=Number.isFinite,stamp=Date.parse,validScore=n=>Number.isInteger(n)&&n>=0;
function identity(g){
 const k=stamp(g?.date),cs=g?.competitors||[],a=cs.find(x=>x.homeAway==='away'),h=cs.find(x=>x.homeAway==='home');
 const awayId=String(a?.team?.id||''),homeId=String(h?.team?.id||'');
 return g?.id&&finite(k)&&cs.length===2&&awayId&&homeId&&awayId!==homeId?{gameId:String(g.id),kickoff:new Date(k).toISOString(),awayId,homeId}:null;
}
function evidence(p,comparison,side){
 const model=p?.comparison||{},current=comparison||{},sample=current[side+'Sample'],mean=current[side+'Scored'];
 const supported=(m,n)=>finite(m)&&m>=0&&Number.isInteger(n)&&n>=3&&n<=5;
 const originalSample=model[side+'Sample']??p?.historySample;
 const recent=supported(mean,sample)?{mean,sample}:supported(model[side+'Scored'],originalSample)?{mean:model[side+'Scored'],sample:originalSample}:null;
 const xg=p?.soccerIntelligence?.[side+'Xg'];
 return {recent,xg:finite(xg)&&xg>=0?xg:null};
}
function isLow(e){return e?.recent?.mean<THRESHOLD||finite(e?.xg)&&e.xg<THRESHOLD;}
function scoreline(base,away,home){return {away:isLow(away)?0:base.away,home:isLow(home)?0:base.home};}
function project(g,p,comparison,now=Date.now()){
 const id=identity(g);
 if(!id||!finite(now)||now>=stamp(id.kickoff)||g.completed===true||/final|complete|postpon|cancel|abandon|suspend/i.test(g.status||'')||![p?.awayScore,p?.homeScore].every(validScore))return null;
 const base={away:p.awayScore,home:p.homeScore},away=evidence(p,comparison,'away'),home=evidence(p,comparison,'home'),applied=scoreline(base,away,home);
 if(base.away===applied.away&&base.home===applied.home)return null;
 return {version:VERSION,threshold:THRESHOLD,...id,capturedAt:new Date(now).toISOString(),base,applied,away,home};
}
function valid(trace,id,base,limit){
 if(!trace||trace.version!==VERSION||trace.threshold!==THRESHOLD||!id||!finite(limit)||!finite(stamp(trace.capturedAt))||stamp(trace.capturedAt)>=stamp(id.kickoff)||stamp(trace.capturedAt)>limit)return false;
 if(['gameId','kickoff','awayId','homeId'].some(k=>trace[k]!==id[k])||!base||!['away','home'].every(k=>validScore(base[k])&&trace.base?.[k]===base[k]))return false;
 const validEvidence=e=>e&&((e.recent===null)||(finite(e.recent?.mean)&&e.recent.mean>=0&&Number.isInteger(e.recent.sample)&&e.recent.sample>=3&&e.recent.sample<=5))&&(e.xg===null||finite(e.xg)&&e.xg>=0);
 if(!validEvidence(trace.away)||!validEvidence(trace.home))return false;
 const applied=scoreline(base,trace.away,trace.home);
 return ['away','home'].every(k=>trace.applied?.[k]===applied[k])&&(base.away!==applied.away||base.home!==applied.home);
}
function saved(g,p,now=Date.now()){
 const id=identity(g),base={away:p?.awayScore,home:p?.homeScore};
 return valid(p?.soccerScoreFloor,id,base,now)?p.soccerScoreFloor:null;
}
// Evaluate only pregame-captured, identity-matched scoreline alternatives against regulation finals.
function evaluate(p,r,now=Date.now()){
 const a=p?.sides?.find(s=>s.side==='away')?.id,h=p?.sides?.find(s=>s.side==='home')?.id,base={away:p?.projected?.[a],home:p?.projected?.[h]},id={gameId:p?.gameId,kickoff:p?.kickoff,awayId:a,homeId:h};
 const t=p?.soccerScoreFloor,at=stamp(p?.capturedAt),observed=stamp(r?.observedAt);
 if(typeof p?.scope!=='string'||!p.scope.startsWith('soccer:')||!['matchup','top'].includes(p.kind)||r?.id!==p.id||r.regulationVerified!==true||!['hit','miss'].includes(r.status)||!finite(observed)||observed<stamp(p.kickoff)||observed>now||!valid(t,id,base,at)||![r.actual?.[a],r.actual?.[h]].every(validScore))return null;
 const actual={away:r.actual[a],home:r.actual[h]},error=x=>Math.abs(x.away-actual.away)+Math.abs(x.home-actual.home),exact=x=>x.away===actual.away&&x.home===actual.home;
 return {version:VERSION,base:t.base,applied:t.applied,actual,baseError:error(t.base),appliedError:error(t.applied),baseExact:exact(t.base),appliedExact:exact(t.applied),automaticPromotion:false};
}
const outcome=s=>s.away===s.home?'draw':s.away>s.home?'away':'home';
const api={VERSION,THRESHOLD,identity,project,valid,saved,evaluate,outcome};
if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscySoccerScoreFloor=api;
})(typeof window!=='undefined'?window:globalThis);
