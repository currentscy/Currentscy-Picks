'use strict';
// Supplemental ESPN league injury endpoint. Same provider, not independent corroboration.
const T=require('../ai-core/tactical-intelligence.js'),ts=Date.parse,finite=Number.isFinite;
const VERSION='ncaab-league-availability-v1',SOURCE=T.BASE+'basketball/mens-college-basketball/injuries';
function parse(payload,now){
 const groups=Array.isArray(payload?.injuries)?payload.injuries:[],teams={},seen=new Set(),bad=new Set();
 for(const g of groups){
  const id=String(g.team?.id||'');if(!/^\d+$/.test(id)||!Array.isArray(g.injuries))continue;
  if(seen.has(id)){bad.add(id);continue}seen.add(id);
  const players=new Map(),conflicts=new Set();
  for(const x of g.injuries){const pid=String(x.athlete?.id||''),name=x.athlete?.displayName||x.athlete?.fullName,status=typeof x.status==='string'?x.status:x.status?.name||x.status?.description;
   if(!/^\d+$/.test(pid)||typeof name!=='string'||!name.trim()||typeof status!=='string'||!status.trim())continue;
   const row={id:pid,name:name.trim().slice(0,160),status:status.trim().slice(0,80)},old=players.get(pid);
   if(old&&old.status.toLowerCase()!==row.status.toLowerCase())conflicts.add(pid);else if(!old)players.set(pid,row)
  }
  for(const k of conflicts)players.delete(k);
  if(players.size)teams[id]={teamId:id,players:[...players.values()].slice(0,40),conflicts:conflicts.size};
 }
 for(const id of bad)delete teams[id];
 return {version:VERSION,generatedAt:new Date(now).toISOString(),source:SOURCE,teams,health:{state:!payload?'unavailable':!Array.isArray(payload.injuries)?'unrecognized_schema':Object.keys(teams).length?'reported_entries':groups.length?'no_qualified_entries':'empty_not_clearance',topLevelKeys:payload&&typeof payload==='object'?Object.keys(payload).slice(0,20):[],groups:groups.length,teams:Object.keys(teams).length},productionChanged:false};
}
function build(g,d,now){
 const pair=T.sides(g),at=ts(d?.generatedAt),kick=ts(g.kickoff);
 if(g.scope!=='ncaab'||!pair||!finite(at)||!finite(kick)||!finite(now)||at>now||now-at>90*60000||now>=kick||d?.version!==VERSION||d.source!==SOURCE||d.productionChanged!==false)return null;
 const sides={};
 for(const side of ['away','home']){const id=pair[side].id,v=d.teams?.[id];if(v?.teamId!==id||!Array.isArray(v.players)||!v.players.length)continue;sides[side]=v}
 return Object.keys(sides).length?{version:VERSION,scope:g.scope,gameId:String(g.gameId),kickoff:g.kickoff,observedAt:d.generatedAt,source:SOURCE,sides,independentlyConfirmed:false,fixtureSpecificReport:false,productionChanged:false}:null
}
module.exports={VERSION,SOURCE,parse,build};
