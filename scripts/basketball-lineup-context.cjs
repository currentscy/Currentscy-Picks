'use strict';
// Integrates verified team/lineup context without treating team trends as individual lineup causal effects.
const T=require('../ai-core/tactical-intelligence.js');
const VERSION='basketball-lineup-context-v1',ts=Date.parse,finite=Number.isFinite;
const zones=['rim','short','mid','three'];
function source(g,d,version,now){const at=ts(d?.observedAt);return d?.version===version&&d.productionChanged===false&&d.gameId===String(g.gameId)&&(!d.scope||d.scope===g.scope)&&ts(d.kickoff)===ts(g.kickoff)&&finite(at)&&at<=now&&at<ts(g.kickoff)&&now-at<=48*3600000?d:null}
const bounded=(x,a,b)=>finite(x)&&x>=a&&x<=b;
function build(g,packet,now=Date.now()){
 const pair=T.sides(g),kick=ts(g.kickoff);if(!['nba','ncaab'].includes(g.scope)||!pair||!finite(now)||!finite(kick)||now>=kick)return null;
 const shot=source(g,packet.basketballShooting,'basketball-shooting-v1',now),def=source(g,packet.basketballDefense,'basketball-defense-v1',now),coach=source(g,packet.basketballCoaching,'basketball-coaching-v1',now),line=source(g,g.scope==='nba'?packet.nbaLineups:packet.rotationEvidence,g.scope==='nba'?'nba-lineups-v1':'ncaab-cbbd-rotations-v1',now);
 const sides={};
 for(const side of ['away','home']){
  const other=side==='away'?'home':'away',id=pair[side].id,opp=pair[other].id;
  const own=shot?.sides?.[side]?.teamId===id?shot.sides[side]:null,opponent=shot?.sides?.[other]?.teamId===opp?shot.sides[other]:null;
  const defensive=def?.sides?.[other]?.teamId===opp?def.sides[other]:null,coaching=coach?.sides?.[side]?.teamId===id?coach.sides[side]:null,rotation=line?.sides?.[side]?.teamId===id?line.sides[side]:null;
  const shotMatchups=own?.games>=3&&opponent?.games>=3?zones.flatMap(zone=>{
   const a=own.offense?.zones?.[zone],b=opponent.allowed?.zones?.[zone];if(!a||!b||!Number.isInteger(a.attempts)||!Number.isInteger(b.attempts)||a.attempts<15||b.attempts<15||!bounded(a.fgPct,0,1)||!bounded(b.fgPct,0,1)||!bounded(a.share,0,1)||!bounded(b.share,0,1))return [];
   return [{zone,ownFgPct:a.fgPct,opponentAllowedFgPct:b.fgPct,ownAttemptShare:a.share,opponentAllowedAttemptShare:b.share,ownAttempts:a.attempts,opponentAttempts:b.attempts,ownGames:own.games,opponentGames:opponent.games}];
  }):[];
  const lineups=(rotation?.lineups||[]).filter(x=>x.players?.length===5&&new Set(x.players.map(p=>p.id)).size===5&&x.players.every(p=>p.id&&typeof p.name==='string')&&Number.isInteger(x.games)&&x.games>=2&&bounded(x.seconds,1,30000)).flatMap(x=>{
   if(g.scope==='nba'){if(x.seconds<600||!bounded(x.pointsPer48,0,1000)||!bounded(x.allowedPer48,0,1000))return [];return [{players:x.players,games:x.games,seconds:x.seconds,offense:x.pointsPer48,defense:x.allowedPer48,net:x.pointsPer48-x.allowedPer48,basis:'per48'}]}
   if(!bounded(x.possessions,20,1000)||!bounded(x.oppPossessions,20,1000)||!bounded(x.points,0,2000)||!bounded(x.oppPoints,0,2000))return [];
   const a=100*x.points/x.possessions,b=100*x.oppPoints/x.oppPossessions;return [{players:x.players,games:x.games,seconds:x.seconds,offense:a,defense:b,net:a-b,basis:'per100',possessions:x.possessions,oppPossessions:x.oppPossessions}]
  }).slice(0,5);
  const bench={};for(const k of ['participants','topFiveMinuteShare','outsideReportedStarterMinutes','entries','firstEntryMinute','lateRegulationEntries']){const v=coaching?.metrics?.[k];if(v?.games>=3&&bounded(v.value,0,k==='topFiveMinuteShare'?1:400))bench[k]={value:v.value,games:v.games}}
  const allowed=defensive?.team?.pointsAllowedPer100,opponentDefense=allowed?.games>=3&&bounded(allowed.value,0,250)?{value:allowed.value,games:allowed.games}:null;
  const workload=(rotation?.players||[]).filter(x=>typeof x.name==='string'&&x.games>=2&&bounded(x.meanMinutes,0,80)&&bounded(x.meanStints,0,150)).slice(0,8).map(x=>({name:x.name,games:x.games,meanMinutes:x.meanMinutes,meanStints:x.meanStints}));
  if(shotMatchups.length||lineups.length||Object.keys(bench).length||opponentDefense||workload.length)sides[side]={teamId:id,opponentId:opp,shotMatchups,lineups,bench,opponentDefense,workload,coverage:{shooting:shotMatchups.length>0,lineups:lineups.length>0,bench:Object.keys(bench).length>0,opponentDefense:!!opponentDefense,workload:workload.length>0}}
 }
 return Object.keys(sides).length?{version:VERSION,scope:g.scope,gameId:String(g.gameId),kickoff:g.kickoff,observedAt:new Date(now).toISOString(),sides,productionChanged:false,individualAssignments:'unverified',lineupSpecificShotLocations:false}:null
}
module.exports={VERSION,build};
