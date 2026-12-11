/* V4.7.1 Phase 2: verified availability and observed replacement workload.
 * A bounded scenario, not a causal injury valuation or a guaranteed starter.
 * Never converts a missing box-score row into a zero.
 */
(function(root){'use strict';
const finite=Number.isFinite,ts=Date.parse,clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),mean=x=>x.reduce((n,v)=>n+v,0)/x.length,id=x=>typeof x==='string'&&/^\d{1,12}$/.test(x),positions=['QB','RB','FB','WR','TE'],policy='nfl-replacement-impact-v1';
const status=x=>{const s=String(x||'').trim().toLowerCase();return /^(out|ruled out|inactive|injured reserve|ir|suspended|pup)$/.test(s)?'out':/^(doubtful|questionable|game time decision|limited)$/.test(s)?'uncertain':/^(active|available|healthy|full participation)$/.test(s)?'available':null;};
function availability(depth,reported,provider,now,kick){
 const out={};for(const d of depth||[]){if(!id(String(d.id))||!positions.includes(d.pos))continue;const key=String(d.id),local=(reported||[]).filter(x=>String(x.id)===key).map(x=>status(x.status)).filter(Boolean);
  const external=(provider?.availability||[]).filter(x=>x.id===key&&x.position===d.pos&&x.rank===d.rank&&finite(ts(x.observedAt))&&ts(x.observedAt)<=now&&ts(x.observedAt)<kick&&now-ts(x.observedAt)<=6*3600000).map(x=>status(x.status)).filter(Boolean);
  const states=[...new Set([...local,...external])];if(states.includes('out')&&states.includes('available'))out[key]={status:'uncertain',conflict:true};else if(states.includes('out'))out[key]={status:'out',conflict:false};else if(states.includes('uncertain'))out[key]={status:'uncertain',conflict:false};else if(states.includes('available'))out[key]={status:'available',conflict:false};
 }return out;
}
const spec={QB:[['passAtt','passYds','passCmp']],RB:[['rushAtt','rushYds'],['targets','recYds','receptions']],FB:[['rushAtt','rushYds'],['targets','recYds','receptions']],WR:[['targets','recYds','receptions']],TE:[['targets','recYds','receptions']]};
function observations(games,player,op,metric,now,kick){
 const m=new Map();for(const g of games||[]){const at=ts(g.date),gameId=String(g.gameId||g.id||'');if(!gameId||!finite(at)||at>=now||at>=kick||g.completed===false)continue;
  const people=(g.players||[]).filter(x=>String(x.id)===player);if(people.length!==1)continue;const s=people[0].stats||{},n=s[op],v=s[metric];if(!finite(n)||n<=0||!finite(v)||v<0||n>100||v>700)continue;
  if(m.has(gameId))m.set(gameId,null);else m.set(gameId,{at,n,v});}
 return [...m.values()].filter(Boolean).sort((a,b)=>b.at-a.at).slice(0,10);
}
function profile(rows){if(rows.length<3)return null;const n=rows.reduce((a,r)=>a+r.n,0),v=rows.reduce((a,r)=>a+r.v,0);if(n<8)return null;return {games:rows.length,opportunities:n,mean:mean(rows.map(r=>r.n)),efficiency:v/n,max:Math.max(...rows.map(r=>r.n))};}
function build({depth=[],reported=[],provider=null,games=[],now=Date.now(),kickoff,checked=false}={}){
 const kick=ts(kickoff),empty={policy,changes:[],players:{},teamDelta:0};if(!checked||!finite(kick)||now>=kick)return empty;
 const a=availability(depth,reported,provider,now,kick),rows=depth.filter(d=>id(String(d.id))&&positions.includes(d.pos)&&Number.isInteger(d.rank)&&d.rank>=1&&d.rank<=4),changes=[],players={};let teamDelta=0;
 // A unique next-ranked eligible role is a projected replacement; no arbitrary choice among ties.
 for(const pos of positions){const group=rows.filter(x=>x.pos===pos),out=group.filter(x=>x.rank===1&&a[String(x.id)]?.status==='out');if(out.length!==1)continue;const lost=out[0],higher=group.filter(x=>x.rank>lost.rank&&!['out','uncertain'].includes(a[String(x.id)]?.status)).sort((x,y)=>x.rank-y.rank);if(!higher.length||higher.filter(x=>x.rank===higher[0].rank).length!==1)continue;const rep=higher[0],lostId=String(lost.id),repId=String(rep.id);if(repId===lostId||group.some(x=>x.rank>lost.rank&&x.rank<rep.rank&&a[String(x.id)]?.status!=='out'))continue;
  const change={lostId,replacementId:repId,position:pos,status:'projected replacement',metrics:{}};let yardsDelta=0;
  for(const [op,metric,...others] of spec[pos]){const old=profile(observations(games,lostId,op,metric,now,kick)),next=profile(observations(games,repId,op,metric,now,kick));if(!old||!next||next.mean<=0)continue;
   // Allocate only a fraction of observed vacated usage, capped by replacement's own observed capacity.
   const transfer=Math.max(0,Math.min(old.mean*.25,next.mean*.30,next.max-next.mean))*Math.min(old.games,next.games)/(Math.min(old.games,next.games)+5);
   if(!(transfer>0))continue;
   const uplift=clamp(transfer/next.mean,0,.12),gap=transfer*(next.efficiency-old.efficiency);
   const info={policy,lostId,replacementId:repId,position:pos,opportunity:op,starterGames:old.games,replacementGames:next.games,starterWorkload:old.mean,replacementWorkload:next.mean,starterEfficiency:old.efficiency,replacementEfficiency:next.efficiency,transferred:transfer,workloadAdjustment:uplift};
   for(const key of [metric,...others])change.metrics[key]=info;
   // Shrink further when the recent team baseline already reflects the absence.
   const total=new Set((games||[]).filter(g=>finite(ts(g.date))&&ts(g.date)<now&&ts(g.date)<kick).map(g=>String(g.gameId||g.id))).size,activeShare=total?Math.min(1,old.games/total):0;
   yardsDelta+=gap*activeShare;
  }
  if(Object.keys(change.metrics).length){changes.push(change);players[repId]={...(players[repId]||{}),...change.metrics};teamDelta+=clamp(yardsDelta/15,-.5,.5);}
 }
 return {policy,changes,players,teamDelta:clamp(teamDelta,-1,1),availability:a,observedAt:new Date(now).toISOString(),kickoff,method:'Partial workload redistribution, measured efficiency gap, conservative residual; no exact replacement starter or causal points claim'};
}
function validImpact(v,kickoff,now){const at=ts(v?.observedAt),kick=ts(kickoff);return v?.policy===policy&&ts(v.kickoff)===kick&&finite(at)&&at<=now&&at<kick&&now-at<=6*3600000&&finite(v.teamDelta)&&Math.abs(v.teamDelta)<=1&&Array.isArray(v.changes)&&v.changes.length<=5;}
function playerImpact(v,idValue,metric,kickoff,now){if(!validImpact(v,kickoff,now))return null;const x=v.players?.[String(idValue)]?.[metric];return x?.policy===policy&&x.replacementId===String(idValue)&&id(x.lostId)&&x.lostId!==x.replacementId&&finite(x.workloadAdjustment)&&x.workloadAdjustment>0&&x.workloadAdjustment<=.12&&x.starterGames>=3&&x.replacementGames>=3&&finite(x.transferred)&&x.transferred>0?{...x,observedAt:v.observedAt,kickoff:v.kickoff}:null;}
const api={policy,availability,build,validImpact,playerImpact};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyNFLReplacement=api;
})(typeof window!=='undefined'?window:globalThis);
