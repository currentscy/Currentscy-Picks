/* Bounded date-range recovery; successful retrieval is not calendar completeness. */
'use strict';
const DAY=86400000,code=t=>new Date(t).toISOString().slice(0,10).replace(/-/g,'');
function plan(now,checks={},limit=6){
 const latest=Math.floor(now/DAY)*DAY-21*DAY,end=latest-((new Date(latest).getUTCDay()+1)%7)*DAY,start=end-713*DAY,fresh=[],retry=[],refresh=[];
 for(let d=end;d>=start;d-=7*DAY){
  const first=Math.max(start,d-6*DAY),key=code(first)+'-'+code(d),old=checks[key],at=Date.parse(old?.observedAt);
  if(!old||!Number.isFinite(at)){fresh.push(key);continue}
  const age=now-at;
  if(old.state==='nonempty'){if(age>=90*DAY)refresh.push(key);continue}
  if(age>=(old.state==='failed'?DAY:7*DAY))retry.push({key,at})
 }
 // Reserve a retry slot without letting inconclusive recent ranges starve unseen history.
 retry.sort((a,b)=>a.at-b.at||a.key.localeCompare(b.key));
 const n=Math.max(0,Math.floor(limit)),retrySlots=retry.length&&n>1?Math.min(retry.length,Math.max(1,Math.floor(n/4))):0;
 const out=[...refresh.slice(0,Math.max(0,n-retrySlots)),...fresh].slice(0,n-retrySlots);
 out.push(...retry.slice(0,retrySlots).map(x=>x.key));
 return [...out,...fresh,...retry.map(x=>x.key),...refresh].filter((x,i,arr)=>arr.indexOf(x)===i).slice(0,n)
}
function merge(old,m){if(!old)return m;if(old.completed){const same=old.stamp===m.stamp&&old.ids?.length===2&&m.ids?.length===2&&old.ids.every(x=>m.ids.includes(x));const sameWinner=old.winner==null||m.winner==null||old.ids[old.winner]===m.ids[m.winner];if(!same||!sameWinner||!m.completed||old.exceptional!==m.exceptional)return old}
 return {...old,...m,surface:m.surface||old.surface||null,tourVerified:m.tourVerified||old.tourVerified||null,surfaceInferred:m.surface?false:old.surfaceInferred||false,tier:m.tier||old.tier||null,eventId:m.eventId||old.eventId||'',stats:m.stats.map((x,i)=>({...old.stats?.[old.ids?.indexOf(m.ids[i])],...x}))}}
function coverage(rows,tour){const valid=rows.filter(x=>x.completed&&!x.exceptional&&[0,1].includes(x.winner)&&x.tourVerified===tour&&Number.isFinite(x.stamp));return {tourVerifiedFinals:valid.length,observedMatchDates:new Set(valid.map(x=>code(x.stamp))).size,earliest:valid.length?new Date(Math.min(...valid.map(x=>x.stamp))).toISOString():null,latest:valid.length?new Date(Math.max(...valid.map(x=>x.stamp))).toISOString():null,calendarCompletenessVerified:false}}
module.exports={plan,merge,coverage};
