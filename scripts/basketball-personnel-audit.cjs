'use strict';
const T=require('../ai-core/tactical-intelligence.js'),ts=Date.parse,finite=Number.isFinite;
function report(packets,upcoming,now=Date.now()){
 const groups=Object.fromEntries(['nba','ncaab'].map(scope=>[scope,{upcoming:0,freshFixtures:0,nearTipFixtures:0,nearTipFresh:0,withBothInjuryReports:0,withBothReportedFives:0,withAnyInjuryEntries:0,missingOrConflictingInjurySides:0,emptyReportsNotClearance:0,conflictingStarterSides:0,independentlyConfirmedFives:0}]));
 const latest=new Map(),key=g=>[g.scope,String(g.gameId),ts(g.kickoff)].join('|');
 for(const p of packets){if(!groups[p.scope]||p.personnel?.version!=='basketball-personnel-v1'||!T.valid(p,p,now))continue;const k=key(p),old=latest.get(k);if(!old||ts(p.capturedAt)>ts(old.capturedAt))latest.set(k,p)}
 const seen=new Set();
 for(const x of upcoming){const g=x.g,k=key(g),s=groups[g.scope],tip=ts(g.kickoff);if(!s||!finite(tip)||tip<=now||seen.has(k))continue;seen.add(k);s.upcoming++;const urgent=tip-now<=90*60000;if(urgent)s.nearTipFixtures++;
  const p=latest.get(k),at=ts(p?.personnel?.observedAt);if(!p||!T.valid(p,g,now)||!finite(at)||at>ts(p.capturedAt)||at>now||now-at>(urgent?30:120)*60000)continue;
  const pair=T.sides(g),sides=['away','home'].map(side=>p.personnel.sides?.[side]).filter((v,i)=>v?.teamId===pair[i?'home':'away'].id);if(sides.length!==2)continue;
  s.freshFixtures++;if(urgent)s.nearTipFresh++;
  if(sides.every(v=>v.injuryReportPresent===true))s.withBothInjuryReports++;
  if(sides.every(v=>v.starterStatus==='source_reported_five'&&v.reportedStarters?.length===5))s.withBothReportedFives++;
  if(sides.some(v=>v.injuries?.length))s.withAnyInjuryEntries++;
  s.missingOrConflictingInjurySides+=sides.filter(v=>!v.injuryReportPresent).length;s.emptyReportsNotClearance+=sides.filter(v=>v.injuryReportStatus==='empty_report_not_clearance').length;s.conflictingStarterSides+=sides.filter(v=>v.starterStatus==='conflicting').length;
 }
 return {version:'basketball-personnel-v1',generatedAt:new Date(now).toISOString(),groups,productionChanged:false,independentConfirmationAvailable:false,note:'Counts include only fresh identity-checked upcoming snapshots. Missing or empty injury reports are not medical clearance. Source-reported starters are not independently confirmed.'};
}
module.exports={report};
