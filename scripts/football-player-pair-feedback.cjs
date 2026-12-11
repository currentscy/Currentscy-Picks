'use strict';
const W=require('../ai-core/football-pair-weights.js'),F=require('./ncaa-qb-feedback.cjs'),finite=Number.isFinite,ts=Date.parse,clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function unique(rows){const m=new Map(),bad=new Set();for(const x of rows||[]){if(!x?.id)continue;if(m.has(x.id)&&F.predictionHash(m.get(x.id))!==F.predictionHash(x))bad.add(x.id);else m.set(x.id,x);}for(const k of bad)m.delete(k);return m;}
function compute(boards,results,now=Date.now()){
 const rs=unique(results),bs=unique(boards),seen=new Set(),groups=new Map(),allowed=new Set(['protection','run','coverage','situation']);
 for(const b of [...bs.values()].sort((a,b)=>ts(a.capturedAt)-ts(b.capturedAt)||a.id.localeCompare(b.id))){
  const kick=ts(b.kickoff),cap=ts(b.capturedAt),r=rs.get(b.id),at=ts(r?.observedAt),mode=b.researchOnly?'research':'priced';
  if(b.sport!=='nfl'||b.personnelVerified!==true||!b.gameId||!finite(kick)||!finite(cap)||cap>=kick||!finite(at)||at<kick||at>now||r?.sport!=='nfl'||String(r.gameId)!==String(b.gameId)||r.source!=='https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event='+b.gameId)continue;
  for(const p of b.legs||[]){
   const t=p.context?.unifiedTactical?.pairWeightTrace,xs=r.legs?.filter(x=>x.key===p.key)||[],x=xs[0],scope='nfl-player:'+mode+':'+p.metric;
   if(t?.policy!=='nfl-player-residual-pairs-v1'||xs.length!==1||!finite(x.actual)||!['hit','miss'].includes(x.status)||x.marketSettlement!==false||!finite(t.combinedMean)||!finite(t.neutralMean)||!finite(p.context.projectedMean)||Math.abs(t.combinedMean-p.context.projectedMean)>1e-6||!p.playerId)continue;
   const active=t.selected,rows=t.pairRemovals||[],keys=rows.filter(z=>Array.isArray(z.factors)&&z.factors.length===2).map(z=>W.key(...z.factors));
   for(const z of rows){
    if(!Array.isArray(z.factors)||z.factors.length!==2||z.factors[0]===z.factors[1]||!z.factors.every(k=>allowed.has(k))||![z.withoutA,z.withoutB,z.withoutBoth].every(finite))continue;
    const key=W.key(...z.factors),uid=[scope,key,b.gameId,kick,p.playerId].join('|');if(keys.filter(k=>k===key).length!==1||seen.has(uid)||active&&active.key!==key)continue;
    if(active&&(!finite(active.weight)||!finite(active.signal)||!Number.isInteger(active.games)||active.games<1||active.games>60||Math.abs(active.weight-W.weight(active.games,active.signal))>1e-10||!finite(ts(active.generatedAt))||ts(active.generatedAt)>cap||!finite(ts(active.latestResultAt))||ts(active.latestResultAt)>ts(active.generatedAt)))continue;
    const e=q=>Math.abs(q-x.actual),full=e(t.neutralMean),a=e(z.withoutA),d=e(z.withoutB),j=e(z.withoutBoth),den=Math.max(1,full,a,d,j),signal=clamp((j-a-d+full)/den+(active?Math.sign(active.weight-1)*clamp((full-e(t.combinedMean))/den,-1,1):0),-1,1);
    seen.add(uid);const g=groups.get(scope+'\u0000'+key)||{scope,key,games:new Map()},fid=b.gameId+'|'+kick,row=g.games.get(fid)||{kick,at,n:0,sum:0};row.n++;row.sum+=signal;row.at=Math.max(row.at,at);g.games.set(fid,row);groups.set(scope+'\u0000'+key,g);
   }
  }
 }
 const policies={};for(const g of groups.values()){const v=[...g.games.values()].sort((a,b)=>a.kick-b.kick).slice(-60),games=v.length,signal=v.reduce((n,x)=>n+x.sum/x.n,0)/games,p=policies[g.scope]??={version:W.VERSION,scope:g.scope,generatedAt:new Date(now).toISOString(),pairs:{}};p.pairs[g.key]={games,signal,weight:W.weight(games,signal),latestResultAt:new Date(Math.max(...v.map(x=>x.at))).toISOString()};}
 return {version:'nfl-player-residual-pair-feedback-v1',generatedAt:new Date(now).toISOString(),policies,method:'Separate research and priced metric cohorts; one observation per player/fixture/pair, equal game weighting, archived official stat results, no market settlement'};
}
module.exports={compute};
