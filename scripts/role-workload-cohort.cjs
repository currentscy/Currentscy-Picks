/* Independent role-conditioned workload challenger on frozen, paired official observations.
 * No market input, no new provider requests, no change to predictions. */
'use strict';
const VERSION='role-workload-cohort-v1',finite=Number.isFinite,ts=Date.parse,clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const TRAIN=30,HOLD=20,FORWARD=30,MIN_PER_GAME=1,MIN_ROWS=50,GAIN=.05;
function candidate(p){
 if(p?.n!==5||!finite(p.baseline)||p.baseline<=0||!finite(p.last3)||p.last3<0)return null;
 const earlier=(p.baseline*5-p.last3*3)/2;
 if(!(earlier>0))return null;
 const ratio=p.last3/earlier,trend=ratio>=1.25?'expanding':ratio<=.8?'declining':null;
 if(!trend)return null;
 return {trend,mean:clamp(p.last3,p.baseline*.75,p.baseline*1.25)};
}
const key=x=>[x.teamId,x.playerId,x.metric].join('|');
function unique(rows,fn){const map=new Map(),bad=new Set();for(const x of rows||[]){const k=fn(x);if(map.has(k))bad.add(k);else map.set(k,x)}for(const k of bad)map.delete(k);return map}
function groups(captures,paired){
 const originals=unique(captures,c=>c?.id),out={};
 for(const g of paired||[]){
  const c=originals.get(g.id);if(!c||c.scope!==g.scope||c.gameId!==g.gameId||c.kickoff!==g.kickoff||c.capturedAt!==g.capturedAt||!finite(ts(g.kickoff))||!finite(ts(g.capturedAt))||!finite(ts(g.observedAt))||ts(g.capturedAt)>=ts(g.kickoff)||ts(g.observedAt)<=ts(g.kickoff))continue;
  const expected=unique(c.expectations,key),actual=unique(g.metrics,key),by={};
  for(const [k,r] of actual){
   const p=expected.get(k),q=candidate(p);if(!q||!finite(r.actual)||r.actual<0||p.baseline!==r.baseline||p.candidate!==r.candidate||!finite(p.candidate)||Math.abs(p.candidate/p.baseline-1)>.0500001)continue;
   const s=g.scope+'|'+p.metric+'|'+q.trend,e=v=>Math.abs(r.actual-v)/p.baseline;
   (by[s]??=[]).push({base:e(p.baseline),incumbent:e(p.candidate),candidate:e(q.mean)});
  }
  for(const [s,m] of Object.entries(by))if(m.length>=MIN_PER_GAME)(out[s]??=[]).push({id:g.id,gameId:g.gameId,kickoff:g.kickoff,capturedAt:g.capturedAt,observedAt:g.observedAt,rows:m});
 }
 return out;
}
function measure(games){
 const n=games.length,observations=games.reduce((s,g)=>s+g.rows.length,0),avg=k=>n?games.reduce((s,g)=>s+g.rows.reduce((v,r)=>v+r[k],0)/g.rows.length,0)/n:null;
 const baselineError=avg('base'),incumbentError=avg('incumbent'),candidateError=avg('candidate');
 return {games:n,observations,baselineError,incumbentError,candidateError,gainOverBaseline:baselineError>0?(baselineError-candidateError)/baselineError:null,gainOverIncumbent:incumbentError>0?(incumbentError-candidateError)/incumbentError:null};
}
const passes=(m,min)=>m?.games>=min&&m.observations>=MIN_ROWS&&finite(m.gainOverBaseline)&&finite(m.gainOverIncumbent)&&m.gainOverBaseline>=GAIN&&m.gainOverIncumbent>=GAIN;
// Extend a chronological prefix only for the predeclared evidence count,
// never because the measured result is disappointing.
function prefix(rows,min){
 let n=0,i=0;
 while(i<rows.length&&(i<min||n<MIN_ROWS)){n+=rows[i].rows.length;i++}
 return rows.slice(0,i);
}
function gate(rows,prior,now){
 const sorted=rows.slice().sort((a,b)=>ts(a.kickoff)-ts(b.kickoff)||a.id.localeCompare(b.id));
 const train=prefix(sorted,TRAIN),boundary=train.length>=TRAIN&&train.reduce((n,g)=>n+g.rows.length,0)>=MIN_ROWS?Math.max(...train.map(x=>ts(x.observedAt))):Infinity;
 const hold=prefix(sorted.filter(x=>ts(x.capturedAt)>boundary),HOLD),t=measure(train),h=measure(hold);
 const current={state:'hold',train:t,holdout:h,productionChanged:false};
 const validPrior=prior?.version===VERSION&&finite(ts(prior.frozenAt))&&ts(prior.frozenAt)<=now&&passes(prior.train,TRAIN)&&passes(prior.holdout,HOLD);
 if(validPrior&&['prospective','advisory-qualified','rejected','rolled_back'].includes(prior.state)){
  if(['rejected','rolled_back'].includes(prior.state))return prior;
  const after=sorted.filter(x=>ts(x.capturedAt)>ts(prior.frozenAt)),forward=measure(prefix(after,FORWARD));
  if(prior.state==='advisory-qualified'){
   const monitor=measure(prefix(after.filter(x=>ts(x.capturedAt)>ts(prior.qualifiedAt)).reverse(),FORWARD));
   return monitor.games>=FORWARD&&monitor.observations>=MIN_ROWS&&(monitor.gainOverBaseline<=-.03||monitor.gainOverIncumbent<=-.03)?{...prior,monitor,state:'rolled_back',rolledBackAt:new Date(now).toISOString()}:{...prior,monitor};
  }
  if(forward.games<FORWARD||forward.observations<MIN_ROWS)return {...prior,forward};
  return passes(forward,FORWARD)?{...prior,forward,state:'advisory-qualified',qualifiedAt:new Date(now).toISOString()}:{...prior,forward,state:'rejected',rejectedAt:new Date(now).toISOString()};
 }
 return passes(t,TRAIN)&&passes(h,HOLD)?{...current,version:VERSION,state:'prospective',frozenAt:new Date(now).toISOString(),forward:measure([])}:{...current,version:VERSION};
}
function report(captures,paired,previous,now){
 const clusters=groups(captures,paired),policies={};
 for(const [k,rows] of Object.entries(clusters))policies[k]=gate(rows,previous?.version===VERSION?previous.policies?.[k]:null,now);
 // Preserve previously frozen decisions even if evidence is temporarily unavailable; never qualify from missing observations.
 for(const [k,p] of Object.entries(previous?.version===VERSION?previous.policies||{}:{}))if(!policies[k]&&['prospective','advisory-qualified','rejected','rolled_back'].includes(p.state))policies[k]=gate([],p,now);
 return {version:VERSION,trainGames:TRAIN,holdoutGames:HOLD,prospectiveGames:FORWARD,minimumRows:MIN_ROWS,minimumRelativeImprovement:GAIN,policies,productionChanged:false};
}
module.exports={VERSION,candidate,groups,measure,gate,report};
