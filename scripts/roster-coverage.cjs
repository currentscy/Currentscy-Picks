'use strict';
// Complete team-scoped roster enumeration. A roster entry is not a lineup
// confirmation or evidence for a player probability. Store compact counts only.
const metricKeys={nfl:['passYds','passCmp','rushYds','recYds','receptions','passAtt','rushAtt','targets','passTD','rushTD','recTD','tackles','sacks','qbHits','passesDefended','interceptions','tacklesForLoss','soloTackles','defTD','intTD','kickReturns','kickReturnYards','puntReturns','puntReturnYards','punts','puntYards','kickingPoints','fieldGoalsMade','fieldGoalsAttempted','extraPointsMade','extraPointsAttempted'],nba:['pts','reb','ast','threes','minutes','fga','threeAtt','fta','stl','blk','turnovers']};
function parseRoster(payload,teamId){
 if(String(payload?.team?.id||'')!==String(teamId)||!Array.isArray(payload.athletes))return null;
 const map=new Map(),conflicts=new Set();
 for(const group of payload.athletes){
  for(const a of Array.isArray(group.items)?group.items:group.id?[group]:[]){
   const id=String(a.id||''),name=String(a.displayName||a.fullName||'').trim(),position=String(a.position?.abbreviation||'').trim(),raw=String(a.status?.type||a.status?.name||'').toLowerCase(),category=String(group.position||'').toLowerCase();
   if(!id||!name)continue;
   const status=/injured|reserve|out|suspend|practice|inactive|pup/.test(raw+' '+category)?'not active':raw==='active'?'active':'roster listed';
   const row={id,name,position,status};
   if(map.has(id)&&JSON.stringify(map.get(id))!==JSON.stringify(row)){const prev=map.get(id);if(prev.name!==name)conflicts.add(id);else map.set(id,{id,name,position:prev.position===position?position:'',status:prev.status==='not active'||status==='not active'?'not active':'status conflict'})}else map.set(id,row);
  }
 }
 for(const id of conflicts)map.delete(id);
 return map.size&&map.size<=160?[...map.values()]:null;
}
// Independently recorded production summaries. A missing stat is unknown; only
// verified complete official sections may contribute a zero. This does not
// mutate historical stats or feed prediction/ranking probabilities.
const zeroFields={rushing:['rushAtt','rushYds'],receiving:['targets','receptions','recYds']};
const opportunityMetrics=Object.values(zeroFields).flat(),validOpportunity=(k,v)=>Number.isSafeInteger(v)&&(/Yds$/.test(k)||v>=0),positive=(v)=>Number.isSafeInteger(v)&&v>0;
function verifiedOpportunityGame(g,id,now,kick){
 const game=String(g?.gameId||''),at=Date.parse(g?.observedAt),date=Date.parse(g?.date);
 return !(!game||g.scope!=='nfl'||String(g.teamId)!==id||!g.opponentId||String(g.opponentId)===id||g.source!==`https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event=${game}`||!Number.isFinite(date)||!Number.isFinite(at)||at<date||at>now||at>=kick||date>=kick);
}
function verifiedZeroMetrics(g,p,id,now,kick){
 if(!verifiedOpportunityGame(g,id,now,kick))return [];
 const stats=p.stats||{},out=[];
 for(const [section,fields] of Object.entries(zeroFields)){
  const evidence=p.zeroOpportunityEvidence?.[section],active=section==='rushing'?positive(stats.targets)||positive(stats.passAtt):positive(stats.rushAtt)||positive(stats.passAtt);
  if(!active||evidence?.policy!=='official-complete-section-v1'||!Array.isArray(evidence.fields)||evidence.fields.length!==fields.length||!fields.every(k=>evidence.fields.includes(k)&&!Object.hasOwn(stats,k)))continue;
  out.push(...fields);
 }
 return out;
}
function opportunityHistory(games,id,now,kick){
 const byGame=new Map(),badGame=new Set(),byDate=new Map(),badDate=new Set();
 for(const g of games){if(!verifiedOpportunityGame(g,id,now,kick))continue;const key=String(g.gameId),date=Date.parse(g.date);if(byGame.has(key)){badGame.add(key);continue}byGame.set(key,g);if(byDate.has(date))badDate.add(date);else byDate.set(date,key)}
 const byPerson=new Map();
 for(const [key,g] of [...byGame].sort((a,b)=>Date.parse(b[1].date)-Date.parse(a[1].date))){if(badGame.has(key)||badDate.has(Date.parse(g.date)))continue;
  const seen=new Map();for(const p of g.players||[]){const pid=String(p.id||'');if(pid)seen.set(pid,(seen.get(pid)||0)+1)}
  for(const p of g.players||[]){const pid=String(p.id||'');if(seen.get(pid)!==1)continue;
   const z=verifiedZeroMetrics(g,p,id,now,kick),stats=p.stats||{};if(!z.length&&!opportunityMetrics.some(k=>validOpportunity(k,stats[k])))continue;
   if(!byPerson.has(pid))byPerson.set(pid,[]);byPerson.get(pid).push({stats,z});
  }
 }
 const result=new Map();for(const [pid,rows] of byPerson){const metrics={};for(const metric of opportunityMetrics){
  const data=rows.map(r=>validOpportunity(metric,r.stats[metric])?{v:r.stats[metric],zero:false}:r.z.includes(metric)?{v:0,zero:true}:null).filter(Boolean).slice(0,10),verifiedZeros=data.filter(r=>r.zero).length;
  if(verifiedZeros){const mean=a=>Math.round(a.reduce((sum,r)=>sum+r.v,0)/a.length*10)/10;metrics[metric]={n:data.length,verifiedZeros,mean:mean(data),recent:mean(data.slice(0,5))};const explicit=data.filter(r=>!r.zero);if(data.length>=8&&explicit.length>=5&&['rushYds','recYds','receptions'].includes(metric))metrics[metric].pairedMean={policy:'same-verified-history-window-v1',explicitN:explicit.length,explicit:explicit.reduce((n,r)=>n+r.v,0)/explicit.length,complete:data.reduce((n,r)=>n+r.v,0)/data.length};}
 }if(Object.keys(metrics).length)result.set(pid,metrics);}
 return result;
}
function rosterCoverage({sport,fixture,teams,rosters,reports={},candidates=[],ranked,now}){
 const kick=Date.parse(fixture?.date);if(!metricKeys[sport]||!Number.isFinite(now)||now>=kick||!fixture?.awayId||!fixture?.homeId)return null;
 const profiles=ranked?.scriptPlayerProfiles?.rows||[],tiers=ranked?.scriptTiers,forecastGroups=new Map();
 for(const [teamId,playerId,metric] of tiers?.evaluatedGroups||[]){const k=teamId+'|'+playerId;if(!forecastGroups.has(k))forecastGroups.set(k,new Set());forecastGroups.get(k).add(metric)}
 for(const x of [...(tiers?.tiers||[]).flatMap(t=>[...t.legs,...(t.reserves||[])]),...profiles]){const k=String(x.teamId)+'|'+String(x.playerId);if(!forecastGroups.has(k))forecastGroups.set(k,new Set());forecastGroups.get(k).add(x.metric)}
 const rows=[String(fixture.awayId),String(fixture.homeId)].map(id=>{
  const roster=rosters.get(id),team=teams.get(id),games=(team?.games||[]).filter(g=>g.gameId&&String(g.gameId)!==String(fixture.id)&&Number.isFinite(Date.parse(g.date))&&Date.parse(g.date)<now&&Date.parse(g.date)<kick).sort((a,b)=>Date.parse(b.date)-Date.parse(a.date)),history=new Map();
  for(const g of games)for(const p of g.players||[]){
   if(!p.id||!p.name)continue;const k=String(p.id),x=history.get(k)||{name:p.name,position:p.pos||p.position||'',games:new Map()};
   if(!x.games.has(String(g.gameId)))x.games.set(String(g.gameId),p.stats||{});
   history.set(k,x);
  }
  const opportunity=sport==='nfl'?opportunityHistory(games,id,now,kick):new Map();
  const listed=roster||[],known=new Set(listed.map(x=>x.id)),people=[...listed,...[...history].filter(([pid])=>!known.has(pid)).map(([pid,x])=>({id:pid,name:x.name,position:x.position,status:'historical only'}))];
  const players=people.map(p=>{
   const hist=history.get(p.id),box=[...(hist?.games||new Map()).values()],unavailable=(reports[id]||[]).some(x=>String(x.id||'')===p.id&&/out|inactive|reserve|suspend|doubtful|questionable|limited|did not practice/i.test(String(x.status||''))),cs=candidates.filter(x=>String(x.teamId)===id&&String(x.playerId)===p.id),forecastMetrics=[...(forecastGroups.get(id+'|'+p.id)||new Set())].sort(),counts={};
   for(const metric of metricKeys[sport]){const data=box.map(x=>x[metric]).filter(Number.isFinite).slice(0,10);if(data.length)counts[metric]={n:data.length,mean:Math.round(data.reduce((a,b)=>a+b,0)/data.length*10)/10,recent:Math.round(data.slice(0,5).reduce((a,b)=>a+b,0)/Math.min(5,data.length)*10)/10}}
   const status=unavailable||p.status==='not active'||p.status==='status conflict'?'availability concern':forecastMetrics.length?'contextual forecast':cs.length?'context/role not yet verified':box.length?'recorded history only':'no matched history';
   return {id:p.id,name:p.name,position:p.position,rosterStatus:p.status,games:box.length,status,metrics:counts,forecastMetrics,...(opportunity.has(p.id)?{verifiedOpportunityHistory:opportunity.get(p.id)}:{})};
  });
  return {teamId:id,name:team?.name||id,rosterVerified:Array.isArray(roster),rosterCount:listed.length,activeCount:listed.filter(x=>x.status==='active'||x.status==='roster listed').length,players};
 });
 return {policy:'full-team-roster-coverage-v1',sport,gameId:String(fixture.id),kickoff:fixture.date,capturedAt:new Date(now).toISOString(),teams:rows};
}
module.exports={parseRoster,rosterCoverage,verifiedZeroMetrics,opportunityHistory};
