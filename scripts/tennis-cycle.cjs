'use strict';
const HOUR=3600000,ts=Date.parse,iso=t=>new Date(t).toISOString();
const fresh=(at,now,hours)=>Number.isFinite(ts(at))&&ts(at)<=now&&now-ts(at)<hours*HOUR;
const good=x=>x?.source==='Live Tennis'&&x.id==='live-tennis:'+x.sourceMatchId&&/^\d+$/.test(x.sourceMatchId)&&x.modelEligible===false&&
 ['itf','challenger'].includes(x.providerTour)&&x.providerPlayerIds?.length===2&&new Set(x.providerPlayerIds).size===2&&
 x.playerNames?.length===2&&ts(x.start)===ts(x.providerStart)&&ts(x.observedAt)<ts(x.start);
function trackedListings(tracked,now){
 // Preserve recently started listings for comparison only. Never use this list as forecast input.
 const bad=new Set(tracked?.conflicts||[]);
 return Object.values(tracked?.fixtures||{}).filter(f=>!bad.has(f.id)&&f.stamp<=now&&f.stamp>=now-18*HOUR&&ts(f.firstSeen)<f.stamp)
 .map(f=>({id:'live-tennis:'+f.id,source:'Live Tennis',sourceMatchId:f.id,providerTour:f.tour,providerGender:f.gender==='atp'?'men':'women',providerPlayerIds:f.ids,playerNames:f.names,
 title:f.names.join(' vs '),start:iso(f.stamp),providerStart:iso(f.stamp),observedAt:f.firstSeen,modelEligible:false,tour:f.tour==='itf'?'ITF':f.gender==='atp'?'ATP Challenger':'WTA Challenger',surface:f.surface,tournament:f.tournament,bestOf:f.bestOf})).filter(good);
}
function listings(feed,tracked,now){
 const rows=fresh(feed?.observedAt,now,6)?(feed.matches||[]).filter(x=>good(x)&&fresh(x.observedAt,now,6)&&ts(x.start)>now&&ts(x.start)<=now+14*24*HOUR):[];
 return [...rows,...trackedListings(tracked,now)].slice(0,240);
}
function same(row,x){
 return row?.matchId===x.id&&row.stamp===ts(x.start)&&row.ids?.length===2&&row.ids.every((id,i)=>id===x.providerPlayerIds[i])&&row.names?.every((n,i)=>n===x.playerNames[i]);
}
function report({fixtures,lower,prior,tracked,live,cito,health,now}){
 const entries=[],conflicts=new Set(tracked?.conflicts||[]);
 for(const x of fixtures){
  const stamp=ts(x.start),closed=stamp<=now;
  const previous=(prior?.entries||[]).find(v=>same(v,x)&&ts(v.checkedAt)<stamp&&ts(v.checkedAt)<=now);
  if(previous&&closed&&!conflicts.has(x.sourceMatchId)){entries.push(previous);continue}
  const result=(lower?.coverage||[]).find(c=>c.matchId===x.id&&c.stamp===stamp&&(!c.providerIds||c.providerIds.length===2&&c.providerIds.every((v,i)=>v===x.providerPlayerIds[i])));
  const status=conflicts.has(x.sourceMatchId)?'identity-conflict':result&&ts(lower.observedAt)<stamp?result.state:closed?'closed':!lower?'source-unavailable':result?.state||'unchecked';
  const row={matchId:x.id,ids:x.providerPlayerIds,names:x.playerNames,stamp,checkedAt:result&&ts(lower.observedAt)<stamp?lower.observedAt:iso(now),state:status};
  if(result&&status===result.state)Object.assign(row,{linkedPlayers:result.linkedPlayers,anchors:result.anchorProgress?.map(v=>v.ambiguous?null:v.distinctOpponents),blockers:result.blockers,history:result.historySamples,measured:result.measuredSamples,coverage:result.modelCoverage});
  if(result?.linkedPlayers===2&&result.providerIds?.length===2&&result.providerIds.every((v,i)=>v===x.providerPlayerIds[i])&&result.profiles?.length===2&&status===result.state)row.profiles=result.profiles;
  if(previous&&!result&&!closed&&!conflicts.has(x.sourceMatchId)){entries.push(previous);continue}
  entries.push(row);
 }
 const sources={ESPN:{available:['atp','wta'].every(t=>health?.[t]?.dailyOK===true),observedAt:iso(now)},
  'Live Tennis':{available:live?.upcomingStatus===200&&live.schemaValid===true&&fresh(live.observedAt,now,6),observedAt:live?.observedAt||null},
  Cito:{available:fresh(cito?.observedAt,now,36)&&cito?.tennis?.some(x=>x.status===200&&x.schemaValid===true)===true,observedAt:cito?.observedAt||null}};
 return {schemaVersion:1,observedAt:iso(now),sources,entries,itfReadiness:lower?.itfReadiness||null,started:fixtures.filter(x=>ts(x.start)<=now)};
}
module.exports={listings,report,good,same,fresh};
