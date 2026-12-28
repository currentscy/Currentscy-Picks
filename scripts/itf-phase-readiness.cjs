/* V6.9 ITF phase: verified chronology and auditable coverage. No extra API
 * calls, no new ledger files, no automatic weight promotion. */
'use strict';
const DAY=86400000,finite=Number.isFinite,ts=Date.parse;
function profiles(ids,byPlayer,stamp,now,surface){
 const cut=Math.min(stamp,now)-2*DAY;
 return ids.map(id=>{
  const rows=(byPlayer.get(id)||[]).filter(r=>r.completed===true&&!r.exceptional&&[0,1].includes(r.winner)&&r.ids?.includes(id)&&finite(r.stamp)&&r.stamp<cut).sort((a,b)=>b.stamp-a.stamp||a.id.localeCompare(b.id));
  const seen=new Set(),unique=rows.filter(r=>r.id&&!seen.has(r.id)&&seen.add(r.id));
  const results=unique.map(r=>r.ids[r.winner]===id?'W':'L'),windows={};
  for(const n of [3,5,10,20]){const x=results.slice(0,n);windows[n]={observed:x.length,wins:x.filter(v=>v==='W').length,sequence:x.join('')}}
  const recent=results.slice(0,3),older=results.slice(3,6),wins=x=>x.filter(v=>v==='W').length;
  const momentum=older.length===3?(wins(recent)-wins(older))/3:null;
  const same=surface?unique.filter(r=>r.surface===surface):[],measured=unique.filter(r=>Object.values(r.stats?.[r.ids.indexOf(id)]||{}).filter(v=>finite(v)&&v>=0&&v<=1).length>=3);
  return {id,available:unique.length,windows,momentum,sameSurface:surface?{observed:same.length,wins:same.filter(r=>r.ids[r.winner]===id).length}:null,measured:measured.length,latest:unique[0]?.stamp??null,observedAt:new Date(now).toISOString(),cutoff:cut,descriptiveOnly:true};
 });
}
const counts=(rows)=>({fixtures:rows.length,verifiedBoth:rows.filter(r=>r.linkedPlayers===2).length,eligible:rows.filter(r=>r.modelEligible===true).length,blockedByIdentity:rows.filter(r=>r.linkedPlayers!==2||r.state==='identity-conflict').length,blockedByModel:rows.filter(r=>r.linkedPlayers===2&&!r.modelEligible).length});
function readiness(report,live,cito,now){
 const fixtures=(report?.coverage||[]).filter(r=>r.providerTour==='itf'&&finite(r.stamp)&&r.stamp>now),archives=(report?.forecasts||[]).filter(p=>p.target?.providerTour==='itf'&&p.shadowOnly===false&&[0,1].includes(p.winner)&&finite(ts(p.asOf))&&ts(p.asOf)<p.target.stamp&&ts(p.asOf)<=now);
 const by=new Map(archives.map(p=>[p.matchId,p])),settled=[],seen=new Set();
 for(const r of report?.settlement?.results||[]){const p=by.get(r.matchId);if(!p||seen.has(r.matchId)||r.stamp!==p.target.stamp||r.predicted!==p.winner||![0,1].includes(r.actual)||!['hit','miss'].includes(r.status)||r.status!==(r.actual===r.predicted?'hit':'miss')||!finite(ts(r.observedAt))||ts(r.observedAt)<r.stamp||ts(r.observedAt)>now||r.providerIds?.length!==2||p.target.providerIds?.length!==2||!r.providerIds.every((id,i)=>id===p.target.providerIds[i]))continue;seen.add(r.matchId);settled.push({...r,gender:p.target.providerGender,surface:p.target.surface||null})}
 const buckets={};for(const r of fixtures){const k=(r.providerGender||'unknown')+'|'+(r.surface||'unknown');(buckets[k]||=[]).push(r)}
 const summary=x=>({settled:x.length,hits:x.filter(r=>r.status==='hit').length,scoreVerified:x.filter(r=>r.scoreProof&&Array.isArray(r.actualSets)).length});
 const outcomes={};for(const r of settled){const k=(r.gender||'unknown')+'|'+(r.surface||'unknown');(outcomes[k]||=[]).push(r)}
 const current=counts(fixtures),status={liveTennis:live?.upcomingStatus===200&&live.schemaValid===true&&finite(ts(live.observedAt))&&now-ts(live.observedAt)>=0&&now-ts(live.observedAt)<6*3600000,cito:cito?.lowerTour?.status===200&&finite(ts(cito.observedAt))&&now-ts(cito.observedAt)>=0&&now-ts(cito.observedAt)<36*3600000};
 const blockers=[!status.liveTennis?'live-fixtures-unavailable':null,!status.cito?'cito-itf-unavailable':null,!current.fixtures?'no-current-itf-fixtures':null,current.blockedByIdentity?'current-identity-gaps':null,current.blockedByModel?'current-model-abstentions':null,!current.eligible?'no-current-supported-forecasts':null,!settled.length?'no-verified-itf-settlements':null,'representative-coverage-target-and-calibration-review-required'].filter(Boolean);
 return {version:'itf-phase-12a',current,byCohort:Object.fromEntries(Object.entries(buckets).map(([k,v])=>[k,counts(v)])),archivedForecasts:archives.length,settlement:summary(settled),settlementByCohort:Object.fromEntries(Object.entries(outcomes).map(([k,v])=>[k,summary(v)])),sources:status,blockers,phaseComplete:false,calibrationPromoted:false,notes:'Counts only exact pregame model captures and verified ordinary finals. Descriptive form and hit rate are not calibrated probabilities. Coverage thresholds require representative slate review.'};
}
module.exports={profiles,readiness};
