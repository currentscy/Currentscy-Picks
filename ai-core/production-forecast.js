/* V4.8.15 — Public consumers use the already validated production forecast.
 * The caller's sport engine owns activation and evidence gating. This boundary
 * must never select a nested research baseline or promote a challenger.
 */
(function(root){'use strict';
function production(p){
 return !!p&&typeof p==='object'&&!Array.isArray(p)&&!p.marketComparison&&!p.recoverySelection?.marketSide&&!p.soccerHybrid?.parts?.some?.(x=>x.name==='market')&&!p.competitionShadow&&!p.researchOnly&&!p.shadowOnly&&p.productionEligible!==false;
}
function eligible(sport,p){return production(p)&&(sport!=='ufc'||p.eligible===true)}
function forBoard(sport,forecasts){
 return Object.fromEntries(Object.entries(forecasts||{}).filter(([,p])=>eligible(sport,p)));
}
function frozen(entry,g,now=Date.now()){
 const k=Date.parse(g?.date),at=Date.parse(entry?.capturedAt),eg=entry?.game;
 if(!production(entry?.forecast)||!eg||String(entry.id??eg.id)!==String(g?.id)||String(eg.id)!==String(g?.id)||!Number.isFinite(k)||Date.parse(entry.date??eg.date)!==k||Date.parse(eg.date)!==k||!Number.isFinite(at)||at>=k||at>now||/cancel|postpon|abandon|suspend/i.test(g.status||''))return null;
 const ids=x=>{const cs=x?.competitors;if(!Array.isArray(cs)||cs.length!==2||['away','home'].some(s=>cs.filter(c=>c.homeAway===s).length!==1))return ['',''];return ['away','home'].map(s=>String(cs.find(c=>c.homeAway===s)?.team?.id??''))};
 const a=ids(g),b=ids(eg);
 if(!a[0]||!a[1]||a[0]===a[1]||a.some((x,i)=>x!==b[i]))return null;
 const p=entry.forecast;if(p.gameId!=null&&String(p.gameId)!==String(g.id)||p.kickoff!=null&&Date.parse(p.kickoff)!==k||p.capturedAt!=null&&(!Number.isFinite(Date.parse(p.capturedAt))||Date.parse(p.capturedAt)>at)||p.winnerId!=null&&String(p.winnerId)!=='draw'&&!a.includes(String(p.winnerId)))return null;
 return {...entry.forecast,capturedAt:entry.capturedAt};
}
// Return the first exact saved checkpoint in caller-defined authority order.
function fromBoards(boards,g,now=Date.now(),scope=null){
 for(const b of boards||[]){if(scope&&b?.scope&&b.scope!==scope)continue;for(const e of b?.entries||[]){const p=frozen(e,g,now);if(p)return p}}return null;
}
function tennisEntry(e,g,now=Date.now()){
 const p=e?.model,t=p?.target,k=Date.parse(g?.date),at=Date.parse(p?.asOf),ids=(g?.competitors||[]).map(x=>String(x.team?.id??''));
 if(!production(p)||!t||String(e.matchId)!==String(g?.id)||String(p.matchId)!==String(g?.id)||String(t.id)!==String(g?.id)||!Number.isFinite(k)||e.stamp!==k||t.stamp!==k||!Number.isFinite(at)||at>=k||at>now||ids.length!==2||!ids.every(Boolean)||ids[0]===ids[1]||![e.ids,t.ids].every(v=>Array.isArray(v)&&v.length===2&&v.every((id,i)=>String(id)===ids[i]))||![0,1].includes(p.winner)||e.winner!==t.names?.[p.winner])return null;
 return p;
}
// Keep different checkpoints and richer evidence accessible without changing the official pick.
function comparisons(primary,entries){
 if(!primary)return [];
 const signature=p=>JSON.stringify([p.winner,p.winnerId,p.awayScore,p.homeScore,p.modelVersion||p.version,p.capturedAt,p.scorePilot,p.scoreIntegrity,p.ncaaOffense,p.soccerIntelligence,p.nflIntelligence,p.eventSimulation,p.periodModel,p.contextualApplication]);
 const seen=new Set([signature(primary)]),out=[];
 for(const e of entries||[]){const p=e?.forecast;if(!p||!Number.isFinite(p.awayScore)||!Number.isFinite(p.homeScore)||p.awayScore<0||p.homeScore<0)continue;const k=signature(p);if(seen.has(k))continue;seen.add(k);out.push(e)}
 return out;
}
const api={eligible,forBoard,frozen,fromBoards,tennisEntry,comparisons};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyProductionForecast=api;
})(typeof window!=='undefined'?window:globalThis);
