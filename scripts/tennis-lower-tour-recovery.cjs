/* Persistent lower-tour fixtures and bounded multi-provider result recovery. */
'use strict';
const B=require('./tennis-lower-tour-identity.cjs'),DAY=86400000,iso=t=>new Date(t).toISOString(),ts=Date.parse,finite=Number.isFinite;
const name=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^\p{L}\p{N} ]/gu,' ').trim().split(/\s+/).sort().join(' ');
const pair=a=>a.map(name).sort().join('|'),fixtureKey=f=>f.gender+'|'+pair(f.names),groupFixtures=fixtures=>{const groups=new Map();for(const f of fixtures){const k=fixtureKey(f);(groups.get(k)||groups.set(k,[]).get(k)).push(f)}return groups},same=(a,b)=>a?.length===2&&b?.length===2&&new Set(a).size===2&&a.every(x=>b.includes(x)),gender=s=>['men','male'].includes(s)?'atp':['women','female'].includes(s)?'wta':null;
function track(prior,rows,now){
 const fixtures={},conflicts=new Set(prior?.conflicts||[]);
 for(const [id,f] of Object.entries(prior?.fixtures||{}))if(f.stamp>=now-120*DAY)fixtures[id]=f;
 for(const r of rows||[]){if(!/^\d+$/.test(r.id)||!['itf','challenger'].includes(r.tour)||!gender(r.gender)||!same(r.ids,r.ids)||!r.names?.every(n=>name(n).includes(' '))||!finite(r.stamp)||r.stamp<=now)continue;
 const old=fixtures[r.id];
 if(old&&(!same(old.ids,r.ids)||old.gender!==gender(r.gender)||old.tour!==r.tour||!r.ids.every((id,i)=>name(r.names[i])===name(old.names[old.ids.indexOf(id)])))){conflicts.add(r.id);continue}
 if(old&&old.stamp!==r.stamp){
  // Only accept a bounded provider reschedule observed before either start.
  // Retain original time for audit; existing forecasts are never rewritten.
  const original=old.originalStamp??old.stamp;
  if(conflicts.has(r.id)||prior?.detail?.[r.id]||!finite(original)||now>=Math.min(original,old.stamp,r.stamp)||Math.abs(r.stamp-original)>12*3600000||(old.tournament&&r.tournament&&old.tournament!==r.tournament)||(old.surface&&r.surface&&old.surface!==r.surface)||(old.bestOf&&r.bestOf&&old.bestOf!==r.bestOf)){conflicts.add(r.id);continue}
  fixtures[r.id]={...old,stamp:r.stamp,originalStamp:original,rescheduledAt:iso(now),scheduleChanges:(old.scheduleChanges||0)+1};continue;
 }
 fixtures[r.id]=old||{id:r.id,ids:r.ids,names:r.names,stamp:r.stamp,gender:gender(r.gender),tour:r.tour,tier:r.tier,tournament:r.tournament,surface:r.surface,bestOf:r.bestOf,firstSeen:iso(now)};
 }
 return {schemaVersion:1,observedAt:iso(now),fixtures,conflicts:[...conflicts],detail:prior?.detail||{},blockedMonth:prior?.blockedMonth||null};
}
function plan(state,remaining,now,priorCoverage=null){
 if(!Number.isInteger(remaining)||remaining<15||state.blockedMonth===iso(now).slice(0,7))return [];
 const bad=new Set(state.conflicts||[]),fixtures=Object.values(state.fixtures),detail=state.detail||{},budget=Math.min(12,remaining-10);
 const eligible=fixtures.filter(f=>!bad.has(f.id)&&f.stamp<now-8*3600000&&f.stamp>=now-14*DAY&&(!detail[f.id]||(!detail[f.id].final&&!detail[f.id].terminal&&detail[f.id].attempts<3&&now-ts(detail[f.id].at)>=DAY)));
 const fifo=(a,b)=>((detail[a.id]?.attempts||0)-(detail[b.id]?.attempts||0))||a.stamp-b.stamp||String(a.id).localeCompare(String(b.id));
 const active=new Set(),known=new Map(),key=(f,id)=>f.gender+'|'+id,need=new Map();
 // Prior verified proof progress is a scheduling hint, never an identity assignment.
 for(const r of priorCoverage?.coverage||[]){const f=state.fixtures[r.matchId?.replace(/^live-tennis:/,'')];if(!f||r.stamp!==f.stamp||f.stamp<=now||bad.has(f.id)||r.providerIds?.length!==2||!r.providerIds.every((id,i)=>id===f.ids[i]))continue;for(let i=0;i<2;i++){const n=r.anchorProgress?.[i];if(n&&!n.ambiguous&&Number.isInteger(n.distinctOpponents))need.set(key(f,f.ids[i]),n.distinctOpponents)}}
 for(const f of fixtures)if(!bad.has(f.id)&&f.stamp>now&&f.stamp<=now+14*DAY)for(const id of f.ids)active.add(key(f,id));
 for(const [id,d] of Object.entries(detail)){const f=d.final;if(!f||bad.has(id)||d.terminal||!same(f.ids,f.ids))continue;for(let i=0;i<2;i++){const k=key(f,f.ids[i]),op=key(f,f.ids[1-i]);(known.get(k)||known.set(k,new Set()).get(k)).add(op)}}
 // Reserve some FIFO slots for general settlement, then prioritize evidence
 // for upcoming players lacking two distinct opponent records. This is
 // scheduling only: bridge() still requires independent result anchors.
 const ordered=eligible.sort(fifo),selected=ordered.slice(0,Math.min(budget,Math.max(1,Math.floor(budget/4)))),used=new Set(selected.map(f=>f.id));
 // Prioritize settlement for actual frozen forecasts, not just the oldest general
 // fixtures. Without this reservation a persistent backlog can starve every
 // forecast of a result even though the data provider is connected.
 const settled=new Set((priorCoverage?.settlement?.results||[]).map(r=>r.matchId));
 const pendingForecasts=new Set();
 for(const p of priorCoverage?.forecasts||[]){
  const t=p.target,f=state.fixtures[t?.sourceMatchId];
  if(!f||bad.has(f.id)||p.shadowOnly!==false||settled.has(p.matchId)||p.matchId!=='live-tennis:'+f.id||
   ![0,1].includes(p.winner)||!finite(ts(p.asOf))||ts(p.asOf)>=t.stamp||ts(p.asOf)>now||
   t.stamp!==f.stamp||t.providerGender!==f.gender||t.providerTour!==f.tour||!same(t.providerIds,f.ids))continue;
  pendingForecasts.add(f.id);
 }
 const settlementSlots=Math.max(1,Math.floor(budget/2));
 for(const f of ordered.filter(x=>pendingForecasts.has(x.id)&&!used.has(x.id)).slice(0,Math.min(settlementSlots,budget-selected.length))){
  selected.push(f);used.add(f.id);
 }
 const credit=f=>{for(let i=0;i<2;i++){const k=key(f,f.ids[i]),op=key(f,f.ids[1-i]),s=known.get(k)||known.set(k,new Set()).get(k);if(!s.has(op)&&need.has(k))need.set(k,need.get(k)+1);s.add(op)}};
 const score=f=>f.ids.reduce((n,id,i)=>{const k=key(f,id),op=key(f,f.ids[1-i]),s=known.get(k);return n+((active.has(k)&&!s?.has(op)&&(need.has(k)?need.get(k)<2:(s?.size||0)<2))?(need.get(k)===1?3:1):0)},0);
 selected.forEach(credit);
 while(selected.length<budget&&selected.length<ordered.length){const candidate=ordered.filter(f=>!used.has(f.id)).sort((a,b)=>score(b)-score(a)||fifo(a,b))[0];if(!candidate)break;selected.push(candidate);used.add(candidate.id);credit(candidate)}
 return selected;
}
function accept(state,f,response,now){
 const old=state.detail[f.id]||{},x=response.body?.data??response.body;
 const status=response.status,r=B.normalizeFinal(x,now,0),valid=r&&r.id===f.id&&r.stamp===f.stamp&&r.gender===f.gender&&same(r.ids,f.ids)&&r.ids.every((id,i)=>name(r.names[i])===name(f.names[f.ids.indexOf(id)]));
 const terminal=x?.status==='completed'&&x?.outcome&&x.outcome!=='completed';
 state.detail[f.id]={at:iso(now),status,attempts:(old.attempts||0)+1,final:valid?{...r,source:'live-tennis-detail'}:null,terminal:!!terminal};
 if(terminal||r&&!valid)state.detail[f.id].attempts=3;
 if([401,403,429].includes(status))state.blockedMonth=iso(now).slice(0,7);
 return !!valid;
}
function citoRows(items,prior,now,extractRates=null){
 const map=new Map(),bad=new Set(prior?.conflicts||[]);
 for(const x of prior?.rows||[])if(x.stamp>=now-120*DAY)map.set(x.id,x);
 for(const x of items||[]){const g=String(x.tour||'').toLowerCase(),id=String(x.id??x.match_id??''),ids=[x.winner_id??x.winner?.id,x.loser_id??x.loser?.id].map(v=>String(v??'')),names=[x.winner?.name,x.loser?.name],stamp=ts(x.match_date+'T00:00:00Z');
 if(!['atp','wta'].includes(g)||!id||!same(ids,ids)||ids.some(v=>!v.startsWith(g+'_'))||!names.every(n=>name(n).includes(' '))||String(x.status).toUpperCase()!=='COMPLETED'||String(x.outcome).toUpperCase()!=='COMPLETED'||x.is_doubles!==false||x.winner_partner_id||x.loser_partner_id||x.date_is_tournament_start===true||!finite(stamp)||stamp>=now||stamp<now-120*DAY)continue;
 const r={id,ids,names,stamp,gender:g,winner:0,observedAt:iso(now)},old=map.get(id);
 if(old&&(old.stamp!==stamp||old.ids.join('|')!==ids.join('|')||names.some((n,i)=>name(n)!==name(old.names[i])))){bad.add(id);continue}
 // Store only compact measured rates, not raw responses. Score orientation is
 // winner-first; a complete matching score is required before downstream use.
 const score=String(x.score||'').trim(),parsed=require('../ai-core/tennis-sources.js').completedSets(score,0);
 const sets=parsed?.sets,surface=require('../ai-core/tennis.js').surface(x.surface);
 // A completed score is result evidence even when the provider has not
 // collected point statistics. Keep the compact score independently.
 if(sets)r.score={sets,surface:surface||null,observedAt:iso(now)};
 if(extractRates&&x.stats_available===true&&sets?.length===2&&sets[0].length>=2){
  const stats=['winner','loser'].map(side=>extractRates({...x.stats?.[side],...x.point_stats?.[side]}));
  if(stats.every(s=>Object.keys(s).length))r.measured={sets,surface:surface||null,stats,observedAt:iso(now)};
 }
 if(!old){map.set(id,r);continue}
 const priorScore=old.score||old.measured,scoreNow=r.score;
 if(old.scoreConflict||priorScore&&scoreNow&&(JSON.stringify(priorScore.sets)!==JSON.stringify(scoreNow.sets)||priorScore.surface&&scoreNow.surface&&priorScore.surface!==scoreNow.surface)){
  const {score,measured,...rest}=old;map.set(id,{...rest,scoreConflict:true,statsConflict:true});continue;
 }
 const saved=scoreNow&&!old.score?{...old,score:scoreNow}:old;
 if(old.statsConflict||!r.measured){map.set(id,saved);continue}
 const o=old.measured,m=r.measured;
 if(o&&o.stats.some((s,i)=>Object.keys(s).some(k=>finite(m.stats[i]?.[k])&&Math.abs(s[k]-m.stats[i][k])>.03))){const {measured,...rest}=saved;map.set(id,{...rest,statsConflict:true});continue}
 map.set(id,{...saved,measured:m});
 }
 return {schemaVersion:1,observedAt:iso(now),rows:[...map.values()].filter(x=>!bad.has(x.id)).sort((a,b)=>b.stamp-a.stamp).slice(0,10000),conflicts:[...bad]};
}
// Score settlement is stricter than winner settlement: require two
// independent complete score records, aligned to the frozen provider IDs.
function corroborateScores(rows,index,primary,cito,now){
 const F=require('../ai-core/tennis-format.js'),by=new Map(),cb=new Map(),citoBad=new Set(cito?.conflicts||[]);
 const insert=(map,k,v)=>(map.get(k)||map.set(k,[]).get(k)).push(v);
 for(const p of primary||[]){const g=p.id?.match(/^tennis\/(atp|wta):/)?.[1];if(g&&p.completed&&!p.exceptional&&[0,1].includes(p.winner)&&finite(p.stamp)&&p.stamp<now&&same(p.ids,p.ids)&&p.names?.length===2&&String(p.source||'').startsWith('https://site.api.espn.com/apis/site/v2/sports/tennis/'+g+'/'))insert(by,g+'|'+pair(p.names),p)}
 for(const p of cito?.rows||[]){const score=p.score||(!p.statsConflict?p.measured:null);if(!citoBad.has(p.id)&&!p.scoreConflict&&score&&finite(ts(score.observedAt))&&ts(score.observedAt)>=p.stamp&&ts(score.observedAt)<=now)insert(cb,p.gender+'|'+pair(p.names),{...p,score})}
 const align=(p,r,sets=p.sets)=>{
  if(![0,1].includes(p.winner)||name(p.names[p.winner])!==name(r.names[r.winner])||!Array.isArray(sets)||sets.length!==2)return null;
  const out=r.names.map(n=>sets[p.names.findIndex(x=>name(x)===name(n))]);
  if(!out.every(a=>Array.isArray(a)&&a.length>=2&&a.every(Number.isInteger)))return null;
  const bestOf=out[0].length===out[1].length&&out[0].filter((x,i)=>x>out[1][i]).length===3||out[1].filter((x,i)=>x>out[0][i]).length===3?5:3;
  const m={id:'live-tennis:'+r.id,providerTour:r.tour,stamp:r.stamp,ids:r.ids,names:r.names,winner:r.winner,completed:true,exceptional:false,bestOf,sets:out};
  return F.result(m)?out:null;
 };
 return rows.map(r=>{
  const key=r.gender+'|'+pair(r.names),near=p=>Math.abs(p.stamp-r.stamp)<DAY;
  const a=(index.byPair.get(key)||[]).filter(near),b=(by.get(key)||[]).filter(near),d=(cb.get(key)||[]).filter(near);
  if(a.length!==1)return r;const sets=align(a[0],r);if(!sets)return r;
  const unique=new Map(b.map(p=>[JSON.stringify([p.id,p.stamp,p.ids,p.winner,p.sets]),p]));
  if(unique.size>1||d.length>1)return r;
  const proof={valuebetennis:a[0].id};
  for(const [source,p] of [['espn',[...unique.values()][0]],['cito',d[0]]]){if(!p)continue;const s=align(p,r,source==='cito'?p.score.sets:p.sets);if(!s){if(source==='espn'&&(!p.sets?.[0]?.length||!p.sets?.[1]?.length))continue;return r}if(JSON.stringify(s)!==JSON.stringify(sets))return r;proof[source]=p.id}
  if(!proof.espn&&!proof.cito)return r;
  return {...r,sets,scoreProof:proof};
 });
}
function evidence(state,cito,secondary,bulk,now,primary=[]){
 const index=B.historyIndex(secondary,now),bad=new Set(state?.conflicts||[]),fixtures=Object.values(state?.fixtures||{}),groups=groupFixtures(fixtures),out=new Map(),conflicts=new Set(bulk?.conflicts||[]);
 const add=r=>{if(!r||bad.has(r.id)||conflicts.has(r.id))return;const old=out.get(r.id);if(old&&(!same(old.ids,r.ids)||old.ids[old.winner]!==r.ids[r.winner]||old.stamp!==r.stamp))conflicts.add(r.id);else out.set(r.id,old||r)};
 for(const r of bulk?.rows||[])add(r);
 for(const [id,d] of Object.entries(state?.detail||{}))if(!bad.has(id))add(d.final);
 // A missing detail can be recovered only with a frozen provider fixture and two matching independent result records.
 const citoIndex=new Map(),citoBad=new Set(cito?.conflicts||[]);for(const r of cito?.rows||[]){if(citoBad.has(r.id)||!finite(ts(r.observedAt))||ts(r.observedAt)>now||ts(r.observedAt)<r.stamp||!finite(r.stamp)||r.stamp>=now-2*DAY||!same(r.ids,r.ids)||!['atp','wta'].includes(r.gender)||![0,1].includes(r.winner)||!r.names?.every(n=>name(n).includes(' '))||r.names.length!==2)continue;const k=r.gender+'|'+pair(r.names);(citoIndex.get(k)||citoIndex.set(k,[]).get(k)).push(r)}
 for(const f of fixtures){if(bad.has(f.id)||state?.detail?.[f.id]?.terminal||!finite(ts(f.firstSeen))||ts(f.firstSeen)>=f.stamp||f.stamp>=now-2*DAY)continue;
 const key=f.gender+'|'+pair(f.names);if((groups.get(fixtureKey(f))||[]).filter(x=>Math.abs(x.stamp-f.stamp)<2*DAY).length!==1)continue;
 const a=(index.byPair.get(key)||[]).filter(x=>Math.abs(x.stamp-f.stamp)<DAY),b=(citoIndex.get(key)||[]).filter(x=>Math.abs(x.stamp-f.stamp)<DAY);
 if(a.length!==1||b.length!==1||name(a[0].names[a[0].winner])!==name(b[0].names[b[0].winner]))continue;
 const winner=f.names.findIndex(n=>name(n)===name(a[0].names[a[0].winner]));if(winner<0)continue;
 add({id:f.id,ids:f.ids,names:f.names,stamp:f.stamp,gender:f.gender,tour:f.tour,winner,observedAt:iso(now),source:'cito+valuebetennis',proof:{cito:b[0].id,valuebetennis:a[0].id}});
 }
 const fallback=espnEvidence(state,secondary,primary,now,index);for(const id of fallback.conflicts)conflicts.add(id);for(const row of fallback.rows)add(row);
 return {rows:corroborateScores([...out.values()].filter(r=>!conflicts.has(r.id)),index,primary,cito,now),conflicts:[...conflicts]};
}
// Recover a frozen lower-tour fixture from two independent completed result
// sources. Never infer a provider ID from a name alone.
function espnEvidence(state,secondary,primary,now,existingIndex=null){
 const ix=existingIndex||B.historyIndex(secondary,now),fixtures=Object.values(state?.fixtures||{}),groups=groupFixtures(fixtures),bad=new Set(state?.conflicts||[]),rows=[],conflicts=[],by=new Map();
 for(const r of primary||[]){
  const g=r.id?.match(/^tennis\/(atp|wta):/)?.[1];
  if(!g||!String(r.source||'').startsWith('https://site.api.espn.com/apis/site/v2/sports/tennis/'+g+'/')||!r.completed||r.exceptional||![0,1].includes(r.winner)||!finite(r.stamp)||r.stamp>=now-2*DAY||r.names?.length!==2||!same(r.ids,r.ids))continue;
  const k=g+'|'+pair(r.names);(by.get(k)||by.set(k,[]).get(k)).push(r);
 }
 for(const f of fixtures){
  if(bad.has(f.id)||state?.detail?.[f.id]?.terminal||!finite(ts(f.firstSeen))||ts(f.firstSeen)>=f.stamp||f.stamp>=now-2*DAY||f.stamp<now-120*DAY)continue;
  const k=f.gender+'|'+pair(f.names);
  if((groups.get(fixtureKey(f))||[]).filter(x=>Math.abs(x.stamp-f.stamp)<2*DAY).length!==1)continue;
  const a=(ix.byPair.get(k)||[]).filter(x=>Math.abs(x.stamp-f.stamp)<DAY),b=(by.get(k)||[]).filter(x=>Math.abs(x.stamp-f.stamp)<DAY);
  const unique=new Map(b.map(x=>[JSON.stringify([x.id,x.stamp,x.ids,x.winner]),x]));
  if(a.length!==1||unique.size!==1)continue;
  const x=a[0],y=[...unique.values()][0];if(name(x.names[x.winner])!==name(y.names[y.winner])){conflicts.push(f.id);continue}
  const surface=require('../ai-core/tennis.js').surface;
  const courts=[surface(f.surface),surface(x.surface),y.surfaceInferred?null:surface(y.surface)].filter(Boolean);
  if(new Set(courts).size>1){conflicts.push(f.id);continue}
  const winner=f.names.findIndex(n=>name(n)===name(x.names[x.winner]));if(winner<0)continue;
  rows.push({id:f.id,ids:f.ids,names:f.names,stamp:f.stamp,gender:f.gender,tour:f.tour,winner,observedAt:iso(now),source:'espn+valuebetennis',proof:{espn:y.id,valuebetennis:x.id}});
 }
 return {rows,conflicts};
}
function settle(forecasts,source,now){
 const finals=new Map(),bad=new Set(source?.conflicts||[]),results=[];
 for(const r of source?.rows||[]){if(!r?.id||!same(r.ids,r.ids)||![0,1].includes(r.winner))continue;const old=finals.get(r.id);if(old&&(!same(old.ids,r.ids)||old.stamp!==r.stamp||old.gender!==r.gender||old.ids[old.winner]!==r.ids[r.winner]))bad.add(r.id);else if(!old)finals.set(r.id,r)}
 for(const p of forecasts||[]){const t=p.target,r=finals.get(t?.sourceMatchId);if(!r||bad.has(r.id)||!finite(ts(p.asOf))||ts(p.asOf)>=t.stamp||r.stamp!==t.stamp||r.stamp>=now||!finite(ts(r.observedAt))||ts(r.observedAt)<r.stamp||ts(r.observedAt)>now||r.gender!==t.providerGender||!same(r.ids,t.providerIds)||![0,1].includes(p.winner))continue;const actual=t.providerIds.indexOf(r.ids[r.winner]);if(actual<0)continue;const actualSets=r.scoreProof&&r.sets?.length===2?t.providerIds.map(id=>r.sets[r.ids.indexOf(id)]):null;results.push({matchId:p.matchId,stamp:t.stamp,asOf:p.asOf,observedAt:r.observedAt,predicted:p.winner,actual,status:actual===p.winner?'hit':'miss',source:r.source||'live-tennis-history',proof:r.proof||null,providerIds:t.providerIds.slice(),...(actualSets?{actualSets,scoreProof:r.scoreProof}:{})})}
 return {settled:results.length,hits:results.filter(r=>r.status==='hit').length,misses:results.filter(r=>r.status==='miss').length,results};
}
module.exports={track,plan,accept,citoRows,evidence,espnEvidence,settle};
