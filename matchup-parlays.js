/* Matchup-only research board. Prices are exact read-only Kalshi asks; gaps are not calibrated expected value. */
(function(root){'use strict';
const finite=Number.isFinite;
function rank({sport,gameId,candidates,quoteFor=()=>null,sort='combined'}){
 if(!['nfl','nba'].includes(sport))return {legs:[],qualified:0,unpriced:0};
 const pool=[],seen=new Set();let unpriced=0;
 for(const p of candidates||[]){
  if(String(p.gameId)!==String(gameId)||!p.playerId||!p.teamId||p.questionable||p.questionableThisWeek||!finite(p.score)||!finite(p.hit)||!finite(p.sample)||p.sample<7||p.hit/p.sample<.7||!finite(p.recentHit)||p.recentHit<3||p.hit>p.sample||p.recentHit>5)continue;
  const line=sport==='nfl'?p.threshold:p.line,direction=p.direction||'over';
  if(!finite(line)||!p.metric||!['over','under'].includes(direction))continue;
  const k=[p.playerId,p.metric,line,direction].join(':');if(seen.has(k))continue;seen.add(k);
  const q=quoteFor(p);if(!q||!q.ticker||!finite(q.ask)||q.ask<=0||q.ask>=1){unpriced++;continue}
  const observed=p.hit/p.sample,gap=observed-q.ask,confidence=Math.max(0,Math.min(1,p.score)),combined=.7*confidence+.3*gap;
  pool.push({...p,line,direction,observed,gap,confidence,combined,quote:q});
 }
 // Preserve probability evidence and price separately. A positive historical gap is not a demonstrated edge.
 const order=(a,b)=>sort==='value'?b.gap-a.gap||b.confidence-a.confidence:sort==='probability'?b.confidence-a.confidence||b.gap-a.gap:b.combined-a.combined||b.observed-a.observed;
 pool.sort((a,b)=>order(a,b)||String(a.playerId).localeCompare(String(b.playerId))||a.metric.localeCompare(b.metric));
 const legs=[],byPlayer=new Map(),tickers=new Set();
 for(const p of pool){
  const prior=byPlayer.get(String(p.playerId))||[];
  if(prior.length>=2||tickers.has(p.quote.ticker))continue;
  // One line per player/metric; no contradictory or nested thresholds or PRA + component overlap.
  if(prior.some(x=>x.metric===p.metric||x.metric==='pra'&&['pts','reb','ast'].includes(p.metric)||p.metric==='pra'&&['pts','reb','ast'].includes(x.metric)))continue;
  legs.push({...p,samePlayer:prior.length>0});prior.push(p);byPlayer.set(String(p.playerId),prior);tickers.add(p.quote.ticker);if(legs.length===10)break;
 }
 const repeated=new Set(legs.filter(x=>x.samePlayer).map(x=>String(x.playerId)));return {legs:legs.map(x=>({...x,samePlayer:repeated.has(String(x.playerId))})),qualified:pool.length,unpriced,sort,correlated:legs.length>1,calibrated:false};
}
const api={rank};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyParlays=api;
})(typeof window!=='undefined'?window:globalThis);
