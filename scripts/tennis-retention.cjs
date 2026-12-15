/* Tennis retention: history is working input, not a persistent database. */
'use strict';
const DAY=86400000,MAX_FIXTURES=128,MAX_PROOFS=128;
const finite=Number.isFinite;
function compact(rows,forecastIds,now){
 const ids=new Set(forecastIds||[]),unique=new Map();
 for(const r of rows||[]){
  if(!r?.id||!finite(r.stamp)||r.ids?.length!==2||r.ids[0]===r.ids[1])continue;
  if(r.completed&&ids.has(r.id)||!r.completed&&!r.exceptional&&r.stamp>now&&r.stamp<=now+14*DAY)unique.set(r.id,r);
 }
 const upcoming=[...unique.values()].filter(r=>!r.completed).sort((a,b)=>a.stamp-b.stamp).slice(0,MAX_FIXTURES);
 const proofs=[...unique.values()].filter(r=>r.completed).sort((a,b)=>b.stamp-a.stamp).slice(0,MAX_PROOFS);
 return [...upcoming,...proofs].map(r=>({...r,stats:[{},{}]}));
}
function outcomeRows(outcomes,forecasts,now){
 const by=new Map((forecasts||[]).map(f=>[f.forecastId||f.matchId+'|'+f.version,f])),rows=new Map(),bad=new Set();
 for(const o of outcomes||[]){
  const f=by.get(o.forecastId),t=f?.target,at=Date.parse(o.observedAt);
  if(!t||o.exceptional)continue;
  const verified=/^tennis\/(atp|wta):/.test(f.matchId)?require('../ai-core/tennis.js').settlementMatch({...f,forecastId:o.forecastId},o,now):o.matchId===f.matchId&&o.stamp===t.stamp&&finite(at)&&at>=t.stamp&&at<=now&&finite(Date.parse(f.asOf))&&Date.parse(f.asOf)<t.stamp&&o.ids?.length===2&&new Set(o.ids).size===2&&t.ids?.length===2&&t.ids.every(id=>o.ids.includes(id))&&o.ids.includes(o.actualWinner);
  if(!verified)continue;
  const r={...t,id:o.matchId,stamp:o.stamp,ids:o.ids,names:o.ids.map(id=>t.names[t.ids.indexOf(id)]),completed:true,exceptional:false,winner:o.ids.indexOf(o.actualWinner),sets:o.actualSets||[[],[]],stats:[{},{}],source:o.source};
  const old=rows.get(r.id);if(old&&old.ids[old.winner]!==r.ids[r.winner])bad.add(r.id);else rows.set(r.id,r);
 }
 return [...rows.values()].filter(r=>!bad.has(r.id));
}
// Only low-frequency descriptive summaries qualify for timestamp-only
// suppression. Never suppress health, settlement, forecast or quote writes.
function unchangedSummary(file,old,next){
 if(!['supplement-atp.json','supplement-wta.json','working-evidence-summary.json'].includes(file))return false;
 if(!old||!next||typeof old!=='object'||typeof next!=='object')return false;
 const a=Date.parse(old.observedAt),b=Date.parse(next.observedAt);
 if(!finite(a)||!finite(b)||b<a||b-a>=6*3600000)return false;
 const {observedAt:oa,...x}=old,{observedAt:ob,...y}=next;
 return JSON.stringify(x)===JSON.stringify(y);
}
module.exports={compact,outcomeRows,MAX_FIXTURES,MAX_PROOFS,unchangedSummary};
