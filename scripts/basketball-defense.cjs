'use strict';
// Shared NBA/NCAAB defensive context. Source-reported position groups, never individual assignments.
const T=require('../ai-core/tactical-intelligence.js'),B=require('../dashboard/basketball-picks.js'),H=require('../dashboard/matchup-history.js');
const VERSION='basketball-defense-v1',ts=Date.parse,finite=Number.isFinite,scopes=['nba','ncaab'],positions=['G','F','C'];
function historical(g,summary,now){
 if(!scopes.includes(g.scope))return null;
 const c=T.identity(g,summary,true),base=T.historical(g,summary,now);if(!c||!base)return null;
 const allowed={};
 for(const id of base.ids){
  const opp=base.ids.find(x=>x!==id),rows=B.parseBox(summary,opp),score=c.competitors.find(x=>String(x.team?.id||x.id)===opp)?.score;
  const expected=score!==null&&score!==undefined&&score!==''?Number(score):NaN;
  if(!finite(expected)||expected<0||!rows.length||rows.some(p=>!finite(p.stats.minutes)&&(p.stats.pts||0)>0||p.stats.minutes===0&&(p.stats.pts||0)>0))continue;
  const active=rows.filter(p=>finite(p.stats.minutes)&&p.stats.minutes>0);
  if(active.length<5||active.some(p=>!H.position(p.position)||!finite(p.stats.pts)||p.stats.pts<0)||active.reduce((s,p)=>s+p.stats.pts,0)!==expected)continue;
  const totals=Object.fromEntries(positions.map(p=>[p,{points:0,minutes:0}]));
  for(const p of active){const v=totals[H.position(p.position)];v.points+=p.stats.pts;v.minutes+=p.stats.minutes}
  // Reject obviously incomplete minute ledgers, allowing rounding and overtime.
  const minutes=active.reduce((s,p)=>s+p.stats.minutes,0),reg=g.scope==='nba'?240:200;
  if(minutes<reg-10||minutes>reg+150)continue;
  const pace=base.values[opp]?.pace;
  allowed[id]={opponentId:opp,points:expected,estimatedPossessions:finite(pace)&&pace>0?pace:null,positions:totals};
 }
 return Object.keys(allowed).length?{id:base.id,scope:g.scope,kickoff:base.kickoff,observedAt:base.observedAt,ids:base.ids,source:base.source,version:VERSION,allowed}:null;
}
function build(g,history,positionHistory,rotations,now=Date.now()){
 const pair=T.sides(g),kick=ts(g.kickoff);
 if(!scopes.includes(g.scope)||!pair||!finite(kick)||!finite(now)||now>=kick)return null;
 const agg=T.aggregate(g,history,now),sides={};
 const unique=new Map(),conflicts=new Set();
 for(const x of positionHistory||[]){
  const start=ts(x.kickoff),at=ts(x.observedAt);
  if(x.version!==VERSION||x.scope!==g.scope||x.id===String(g.gameId)||!finite(start)||!finite(at)||start>=at||at>now||start>=kick||now-start>45*86400000||x.ids?.length!==2||x.ids[0]===x.ids[1]||x.source!==T.BASE+T.route(g.scope)+'/summary?event='+encodeURIComponent(x.id))continue;
  const old=unique.get(x.id);if(old&&(ts(old.kickoff)!==start||old.ids.join('|')!==x.ids.join('|')||JSON.stringify(old.allowed)!==JSON.stringify(x.allowed)))conflicts.add(x.id);else if(!old)unique.set(x.id,x)
 }
 for(const side of ['away','home']){
  const id=pair[side].id,team={};
  for(const [key,field] of [['ortg','pointsAllowedPer100'],['efg','effectiveFgAllowed'],['three','threePointPctAllowed'],['orb','offensiveReboundsAllowed'],['ft','freeThrowAttemptsAllowed'],['to','opponentTurnovers']]){
   const x=agg[side][key];if(x?.n>=3&&finite(x.against))team[field]={value:x.against,games:x.n,eventIds:x.events};
  }
  const rows=[...unique.values()].filter(x=>!conflicts.has(x.id)&&x.ids.includes(id)).sort((a,b)=>ts(b.kickoff)-ts(a.kickoff)).slice(0,5).filter(x=>{
   const a=x.allowed?.[id];return a&&a.opponentId===x.ids.find(y=>y!==id)&&finite(a.points)&&a.points>=0&&positions.every(p=>finite(a.positions?.[p]?.points)&&a.positions[p].points>=0&&finite(a.positions[p].minutes)&&a.positions[p].minutes>=0)&&positions.reduce((s,p)=>s+a.positions[p].points,0)===a.points;
  });
  const positionGroups=rows.length>=3?positions.flatMap(p=>{
   const points=rows.reduce((s,x)=>s+x.allowed[id].positions[p].points,0),minutes=rows.reduce((s,x)=>s+x.allowed[id].positions[p].minutes,0);
   if(minutes<30)return [];
   return [{position:p,games:rows.length,pointsAllowedPerGame:points/rows.length,pointsAllowedPer40Minutes:40*points/minutes,opponentMinutes:minutes}]
  }):[];
  const rot=rotations?.sides?.[side],rt=ts(rotations?.observedAt),lineups=g.scope==='ncaab'&&rotations?.version==='ncaab-cbbd-rotations-v1'&&rotations.productionChanged===false&&rotations.gameId===String(g.gameId)&&ts(rotations.kickoff)===kick&&finite(rt)&&rt<=now&&now-rt<=48*3600000&&rot?.teamId===id?(rot.lineups||[]).filter(x=>x.games>=2&&finite(x.oppPossessions)&&x.oppPossessions>=20&&finite(x.oppPoints)&&x.oppPoints>=0&&x.players?.length===5).map(x=>({players:x.players,games:x.games,possessions:x.oppPossessions,defensiveRating:100*x.oppPoints/x.oppPossessions})):[];
  if(Object.keys(team).length||positionGroups.length||lineups.length)sides[side]={teamId:id,team,positionGroups,positionGameIds:positionGroups.length?rows.map(x=>x.id):[],lineups};
 }
 return Object.keys(sides).length?{version:VERSION,scope:g.scope,gameId:String(g.gameId),kickoff:g.kickoff,observedAt:new Date(now).toISOString(),sides,individualAssignments:'unverified',productionChanged:false}:null;
}
module.exports={VERSION,historical,build};
