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
// Candidate dates are search hints only; a name match never establishes identity.
function sparsePlan(primary,secondary,tour,now,limit=4){
 const name=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^\p{L}\p{N} ]/gu,' ').trim().split(/\s+/).sort().join(' ');
 const counts=new Map(),targets=new Map(),dayMap=new Map(),idsByName=new Map();
 for(const m of primary||[]){if(m.completed&&!m.exceptional&&[0,1].includes(m.winner)&&m.stamp<now-2*DAY)for(const id of m.ids||[])counts.set(id,(counts.get(id)||0)+1)}
 for(const m of primary||[])if(!m.completed&&!m.exceptional&&m.stamp>now&&m.stamp<=now+14*DAY)for(let i=0;i<2;i++){const id=m.ids?.[i],n=name(m.names?.[i]);if(id&&n.split(' ').length>=2&&(counts.get(id)||0)<10){const a=targets.get(n)||new Set();a.add(id);targets.set(n,a)}}
 for(const r of secondary||[]){if(r.genre!==tour)continue;for(let i=1;i<=2;i++){const n=name(r['joueur'+i]),id=String(r['joueur'+i+'_id']||'');if(!targets.has(n)||!id)continue;const a=idsByName.get(n)||new Set();a.add(id);idsByName.set(n,a)}}
 const candidates=new Map();
 for(const r of secondary||[]){if(r.genre!==tour||!r.match_id||!/^\d/.test(String(r.score||'').trim())||/ret|walkover|w\/o|abandon|default/i.test(r.score))continue;
 const raw=String(r.date||'').trim().replace(' ','T'),t=Date.parse(raw+(/Z$|[+-]\d\d:\d\d$/.test(raw)?'':'Z'));if(!Number.isFinite(t)||t>=now-122*DAY||t<now-365*DAY)continue;
 for(let i=1;i<=2;i++){const n=name(r['joueur'+i]),ids=targets.get(n);if(ids?.size!==1||idsByName.get(n)?.size!==1)continue;const id=[...ids][0],opp=String(r['joueur'+(3-i)+'_id']||'');if(!opp||opp===String(r['joueur'+i+'_id']))continue;
 const d=Math.floor(t/DAY)*DAY,k=code(d-DAY)+'-'+code(d+DAY),a=candidates.get(k)||new Map(),os=a.get(id)||new Set();os.add(opp);a.set(id,os);candidates.set(k,a)}
 }
 const selected=[],covered=new Map();
 while(selected.length<Math.max(0,Math.min(6,limit))){let best=null,weight=0;
 for(const [range,players] of candidates){if(selected.includes(range))continue;let w=0;for(const [id,opps] of players){const prior=covered.get(id)||new Set();w+=[...opps].filter(x=>!prior.has(x)).length*(10-(counts.get(id)||0))/(1+prior.size)}if(w>weight||w===weight&&w>0&&range>best){best=range;weight=w}}
 if(!best)break;selected.push(best);for(const [id,opps] of candidates.get(best)){const a=covered.get(id)||new Set();for(const x of opps)a.add(x);covered.set(id,a)}
 }
 return {ranges:selected,sparsePlayers:[...targets.values()].filter(x=>x.size===1).length,candidatePlayers:covered.size};
}
function merge(old,m){if(!old)return m;if(old.completed){const same=old.stamp===m.stamp&&old.ids?.length===2&&m.ids?.length===2&&old.ids.every(x=>m.ids.includes(x));const sameWinner=old.winner==null||m.winner==null||old.ids[old.winner]===m.ids[m.winner];if(!same||!sameWinner||!m.completed||old.exceptional!==m.exceptional)return old}
 const aligned=old.ids?.length===2&&m.ids?.length===2&&m.ids.every(x=>old.ids.includes(x)),oldSets=aligned?m.ids.map(id=>old.sets?.[old.ids.indexOf(id)]||[]):[[],[]],newSets=m.sets||[],completePair=sets=>Array.isArray(sets)&&sets.length===2&&sets.every(Array.isArray)&&sets[0].length>0&&sets[0].length===sets[1].length&&sets.every(a=>a.every(Number.isFinite));
 const sets=old.completed&&completePair(oldSets)&&(!completePair(newSets)||newSets[0].length<oldSets[0].length||JSON.stringify(newSets)!==JSON.stringify(oldSets))?oldSets:newSets;
 const winner=old.completed&&m.winner==null&&aligned&&[0,1].includes(old.winner)?m.ids.indexOf(old.ids[old.winner]):m.winner;
 return {...old,...m,sets,winner,surface:m.surface||old.surface||null,tourVerified:m.tourVerified||old.tourVerified||null,surfaceInferred:m.surface?false:old.surfaceInferred||false,tier:m.tier||old.tier||null,eventId:m.eventId||old.eventId||'',stats:m.stats.map((x,i)=>({...old.stats?.[old.ids?.indexOf(m.ids[i])],...x}))}}
function coverage(rows,tour){const valid=rows.filter(x=>x.completed&&!x.exceptional&&[0,1].includes(x.winner)&&x.tourVerified===tour&&Number.isFinite(x.stamp));return {tourVerifiedFinals:valid.length,observedMatchDates:new Set(valid.map(x=>code(x.stamp))).size,earliest:valid.length?new Date(Math.min(...valid.map(x=>x.stamp))).toISOString():null,latest:valid.length?new Date(Math.max(...valid.map(x=>x.stamp))).toISOString():null,calendarCompletenessVerified:false}}
function splitRange(key){const m=String(key).match(/^(\d{4})(\d{2})(\d{2})-(\d{4})(\d{2})(\d{2})$/);if(!m)return [];const a=Date.UTC(+m[1],+m[2]-1,+m[3]),b=Date.UTC(+m[4],+m[5]-1,+m[6]);if(b<=a)return [];const mid=a+Math.floor((b-a)/DAY/2)*DAY;return [code(a)+'-'+code(mid),code(mid+DAY)+'-'+code(b)]}
module.exports={plan,sparsePlan,merge,coverage,splitRange};
