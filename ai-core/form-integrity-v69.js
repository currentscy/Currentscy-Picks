/* V6.9: chronological evidence and consistent display, isolated from market inputs.
 * These descriptive features are not promoted to forecast weights without replay validation. */
(function(root){'use strict';
const VERSION='v6.9-form-integrity-1',finite=Number.isFinite, stamp=x=>typeof x==='number'?x:Date.parse(x);
const validScore=x=>Number.isSafeInteger(x)&&x>=0;
const key=x=>String(x??'');
const mean=xs=>xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:null;
const rates={W:1,D:1/3,L:0};
function reconcile(rows,{fixtureId,kickoff,now=Date.now()}={}){
 const end=stamp(kickoff),cut=Math.min(end,now);
 if(!finite(end)||!finite(now)||!key(fixtureId))return {rows:[],excluded:0};
 const byId=new Map(),badIds=new Set();let invalid=0;
 for(const r of Array.isArray(rows)?rows:[]){
  const id=key(r?.id),at=stamp(r?.at),result=r?.result;
  if(!id||id===key(fixtureId)||!finite(at)||at>=cut||!Object.hasOwn(rates,result)){invalid++;continue}
  const scored=validScore(r.scored)&&validScore(r.allowed)?r.scored:null,allowed=scored!==null?r.allowed:null;
  if(scored!==null&&(scored>allowed?'W':scored<allowed?'L':'D')!==result){invalid++;continue}
  const q={id,at,result,scored,allowed};
  const old=byId.get(id);
  if(old&&(old.at!==at||old.result!==result||old.scored!==null&&scored!==null&&(old.scored!==scored||old.allowed!==allowed)))badIds.add(id);
  else if(!old||old.scored===null&&scored!==null)byId.set(id,q);
 }
 const byTime=new Map(),badTimes=new Set();
 for(const [id,r] of byId){if(badIds.has(id)){badTimes.add(r.at);continue}
  const old=byTime.get(r.at);
  // Same competitor and starting time can be duplicate listings. Conflicting
  // results or scores are excluded rather than choosing a source by arrival order.
  if(old&&(old.result!==r.result||old.scored!==null&&r.scored!==null&&(old.scored!==r.scored||old.allowed!==r.allowed)))badTimes.add(r.at);
  else if(!old||old.scored===null&&r.scored!==null)byTime.set(r.at,r);
 }
 return {rows:[...byTime.values()].filter(r=>!badTimes.has(r.at)).sort((a,b)=>b.at-a.at||a.id.localeCompare(b.id)),excluded:invalid+badTimes.size};
}
function summarize(rows,options){
 const r=reconcile(rows,options),all=r.rows;
 const window=n=>{const a=all.slice(0,n),outcomes=a.map(x=>x.result),scores=a.filter(x=>x.scored!==null);
  return {n:a.length,w:outcomes.filter(x=>x==='W').length,d:outcomes.filter(x=>x==='D').length,l:outcomes.filter(x=>x==='L').length,
   resultIndex:mean(outcomes.map(x=>rates[x])),scored:mean(scores.map(x=>x.scored)),allowed:mean(scores.map(x=>x.allowed)),scoreSample:scores.length};};
 const results=all.slice(0,10).map(x=>x.result),last3=window(3),prior3=all.slice(3,6),delta=all.length>=6?last3.resultIndex-mean(prior3.map(x=>rates[x.result])):null;
 let length=0;while(length<results.length&&results[length]===results[0])length++;
 const direction=delta===null?'insufficient-sample':delta>=.25?'improving':delta<=-.25?'declining':'mixed-or-stable';
 const last5=window(5),last10=window(10);
 const classification=length>=3&&results[0]==='W'?'winning-streak':length>=3&&results[0]==='L'?'losing-streak':last5.n>=3&&last5.w/last5.n>=.8?'strong':last5.n>=3&&last5.l/last5.n>=.8?'poor':last5.n>=3&&last5.l===0?'unbeaten':last5.n>=3&&last5.w===0?'winless':last5.n<3?'insufficient-sample':direction==='improving'?'improving':direction==='declining'?'declining':'mixed';
 return {version:VERSION,classification,results,available:all.length,excluded:r.excluded,windows:Object.fromEntries([3,5,10,20].map(n=>[n,window(n)])),direction,delta,streak:results.length?{result:results[0],length}:null};
}
function soccerView(p,trace=null){
 if(!validScore(p?.awayScore)||!validScore(p?.homeScore))return null;
 const score={away:p.awayScore,home:p.homeScore},scorelineTotal=score.away+score.home;
 const intel=p.soccerIntelligence;
 // Archived floor traces can reconstruct the same original model means without
 // borrowing newer observations. The caller must validate the trace identity.
 const matching=trace?.base?.away===score.away&&trace?.base?.home===score.home;
 const a=intel?.awayXg??(matching?trace.away?.xg:null),h=intel?.homeXg??(matching?trace.home?.xg:null);
 const goals=[a,h].every(x=>finite(x)&&x>=0&&x<=10)?{away:a,home:h,total:a+h,awayScoreChance:-Math.expm1(-a),homeScoreChance:-Math.expm1(-h)}:null;
 const probs=[intel?.awayWin??p.outcomeModel?.away,intel?.draw??p.outcomeModel?.draw,intel?.homeWin??p.outcomeModel?.home];
 const outcome=probs.every(x=>finite(x)&&x>=0&&x<=1)&&Math.abs(probs.reduce((s,x)=>s+x,0)-1)<=1e-6?{away:probs[0],draw:probs[1],home:probs[2]}:null;
 return {version:VERSION,score,scorelineTotal,goals,outcome,scorelineSide:score.away===score.home?'draw':score.away>score.home?'away':'home'};
}
// Input is the already deduplicated and time-filtered player history from the
// existing probability engine. This feature is descriptive and cannot alter its probabilities.
function playerForm(history,line,direction='over',mode='threshold',metric=null){
 if(!Array.isArray(history)||!Number.isSafeInteger(line)||line<1||!['over','under'].includes(direction)||!['threshold','strict'].includes(mode))return null;
 const rows=history.filter(r=>finite(r?.date)&&Number.isSafeInteger(r?.value)&&(r.value>=0||['passYds','rushYds','recYds'].includes(metric))).slice().sort((a,b)=>b.date-a.date);
 if(rows.length!==history.length||!rows.length||new Set(rows.map(r=>r.date)).size!==rows.length)return null;
 const result=v=>mode==='strict'&&v===line?'P':(direction==='under'?v<line:mode==='strict'?v>line:v>=line)?'H':'M';
 const window=n=>{const xs=rows.slice(0,n).map(r=>r.value),m=xs.map(result);
 return {n:xs.length,mean:mean(xs),hits:m.filter(x=>x==='H').length,misses:m.filter(x=>x==='M').length,pushes:m.filter(x=>x==='P').length};};
 const recent=rows.slice(0,3).map(r=>r.value),prior=rows.slice(3,6).map(r=>r.value);
 return {version:VERSION,results:rows.slice(0,10).map(r=>result(r.value)),windows:Object.fromEntries([3,5,10,20].map(n=>[n,window(n)])),
  productionDelta:prior.length===3?mean(recent)-mean(prior):null};
}
const api={VERSION,reconcile,summarize,soccerView,playerForm};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
root.CurrentscyFormIntegrityV69=api;
})(typeof window!=='undefined'?window:globalThis);
