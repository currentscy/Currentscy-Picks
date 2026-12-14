'use strict';
// Pregame-only aggregates of completed, cross-checked provider games. Native player IDs are not ESPN IDs.
const ts=Date.parse,finite=Number.isFinite;
function build(g,d,now=Date.now()){
 const kick=ts(g?.kickoff),at=ts(d?.generatedAt);
 if(g?.scope!=='ncaab'||g.sides?.length!==2||!finite(kick)||kick<=now||d?.version!=='ncaab-cbbd-rotations-v1'||d.productionChanged!==false||!finite(at)||at>now||now-at>48*3600000)return null;
 const sides={};
 for(const t of g.sides){
  if(!['away','home'].includes(t.side)||!t.id)return null;
  const games=Object.entries(d.games||{}).filter(([id,r])=>id===r.gameId&&finite(ts(r.kickoff))&&ts(r.kickoff)<ts(r.finalObservedAt)&&ts(r.finalObservedAt)<=ts(r.observedAt)&&ts(r.observedAt)<=at&&ts(r.kickoff)<now&&now-ts(r.kickoff)<=30*86400000&&Object.values(r.sides||{}).filter(v=>v.teamId===t.id).length===1).sort((a,b)=>ts(b[1].kickoff)-ts(a[1].kickoff)).slice(0,5);
  const units=new Map(),players=new Map(),used=[];
  for(const [id,r] of games){
   const v=Object.values(r.sides).find(x=>x.teamId===t.id);
   if(!Array.isArray(v.lineups)||!Array.isArray(v.players))continue;
   const valid=v.lineups.filter(x=>x.players?.length===5&&x.players.every(y=>/^\d+$/.test(y.id)&&typeof y.name==='string')&&new Set(x.players.map(y=>y.id)).size===5&&[x.seconds,x.possessions,x.oppPossessions,x.points,x.oppPoints].every(z=>finite(z)&&z>=0)&&x.seconds>0&&x.seconds<=5400);
   if(!valid.length||valid.reduce((a,x)=>a+x.seconds,0)>5400)continue;
   used.push(id);
   for(const x of valid){const key=x.players.map(y=>y.id).sort().join('|'),u=units.get(key)||{players:x.players,games:0,seconds:0,possessions:0,oppPossessions:0,points:0,oppPoints:0};for(const k of ['seconds','possessions','oppPossessions','points','oppPoints'])u[k]+=x[k];u.games++;units.set(key,u)}
   for(const x of v.players){if(!/^\d+$/.test(x.id)||typeof x.name!=='string'||!finite(x.seconds)||x.seconds<=0||x.seconds>5400||!Number.isInteger(x.stints)||x.stints<1)continue;const u=players.get(x.id)||{id:x.id,name:x.name,games:0,seconds:0,stints:0};u.games++;u.seconds+=x.seconds;u.stints+=x.stints;players.set(x.id,u)}
  }
  const lineups=[...units.values()].sort((a,b)=>b.seconds-a.seconds).slice(0,5).map(u=>({...u,netRating:u.games>=2&&u.possessions>=20&&u.oppPossessions>=20?100*(u.points/u.possessions-u.oppPoints/u.oppPossessions):null}));
  if(used.length)sides[t.side]={teamId:t.id,gameIds:used,games:used.length,lineups,players:[...players.values()].sort((a,b)=>b.seconds/b.games-a.seconds/a.games).slice(0,12).map(u=>({...u,meanMinutes:u.seconds/u.games/60,meanStints:u.stints/u.games}))};
 }
 return Object.keys(sides).length?{version:d.version,observedAt:d.generatedAt,gameId:String(g.gameId),kickoff:g.kickoff,sides,productionChanged:false}:null;
}
module.exports={build};
