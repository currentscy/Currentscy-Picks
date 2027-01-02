/* Application data stays sports-only. The external display has no data bridge. */
(function(root){
 'use strict';
 const fields=new Set(['modeledCents','modelEquivalentCents','moneyFlow','marketIntelligence','flowSignals','marketReview','publicMoney','sharpMoney','handle_pct','bets_pct','handlePct','ticketPct','market','markets','marketComparison','marketOdds','marketFavorite','marketProbability','marketProbabilities','marketDisagreement','marketValue','marketQuotes','quote','quotes','quoteAudit','eventTicker','seriesTicker','ticker','event_ticker','series_ticker','yes_ask_dollars','yes_bid_dollars','no_ask_dollars','no_bid_dollars','asks','ask','bid','midpoint','priceGap','leagueQuotes','recoverySelection','marketSelection','marketGap','upsetMarket','marketSide','winnerMarket','marketMatched','marketSnapshot','modelIncludesMarket','historicalGap','quoteObservedAt','yes_ask','yes_bid','no_ask','no_bid','last_price_dollars']);
 function flowRow(v){
  return v?.displayPolicy==='flow-v1'||v?.version==='flow-v1'||v?.source==='propline-draftkings'||v?.source==='DraftKings via PropLine';
 }
 function exchangeRow(v){
  return flowRow(v)||v?.kind==='upset'||/^kalshi\b/i.test(v?.feed||'')||/^KX[A-Z]{2,}[A-Z0-9]*-/.test(v?.id)||
   ['market_comparison','market_snapshot','market_disagreement'].some(t=>v?.type===t||v?.category===t||v?.diagnostic?.key===t)||
   /^(?:https?:\/\/(?:[a-z0-9-]+\.)*)?kalshi\b/i.test(v?.source||'');
 }
 // Removing a price cannot undo a rank penalty or an already blended forecast.
 // Exclude those samples from training, without changing the historical ledger.
 function influenced(v){
  return !!(v?.marketIntelligence||v?.flowSignals||v?.moneyFlow||v?.marketReview||v?.marketComparison||v?.recoverySelection?.marketSide||v?.modelIncludesMarket||
   v?.soccerHybrid?.parts?.some?.(p=>p?.name==='market')||v?.quotesAvailable===true||v?.quote?.ticker||v?.market?.ticker||
   v?.legs?.some?.(p=>p?.quote?.ticker||p?.market?.ticker)||v?.upsetMarket);
 }
 // Removing a market marker must not turn an already influenced winner
 // forecast into an apparently independent historical prediction.
 function invalidForecast(v){
  return !!(v&&typeof v==='object'&&!Array.isArray(v)&&(
   ['matchup','top','analysis','tactical_trial'].includes(v.kind)||v.productionFixture!=null||
   v.winnerId!=null||v.winner!=null&&(v.rankScore!=null||v.awayScore!=null||v.homeScore!=null||v.modelVersion!=null)
  )&&influenced(v));
 }
 function eligibleForLearning(v){
  return !exchangeRow(v)&&!flowRow(v?.forecast)&&!influenced(v)&&!influenced(v?.forecast)&&!influenced(v?.p)&&!exchangeRow(v?.p);
 }
 function learningRows(rows){
  return sportsOnly(rows.filter(eligibleForLearning));
 }
 function sportsOnly(data){
  if(typeof data==='string'&&/\bKX[A-Z]{2,}[A-Z0-9]*-|\bkalshi\b/i.test(data))return null;
  if(!data||typeof data!=='object')return data;
  if(Array.isArray(data))return data.filter(v=>!exchangeRow(v)&&!invalidForecast(v)&&!influenced(v?.forecast)).map(sportsOnly);
  if(exchangeRow(data)||invalidForecast(data))return null;
  const clean={};
  for(const [key,value] of Object.entries(data)){
   if(key==='__proto__'||key==='constructor'||key==='prototype')continue;
   if(key==='market'&&typeof value==='string'&&value==='home-win'){clean[key]=value;continue}
   if(key==='market'||key==='quote'){clean[key]=null;continue}
   if(fields.has(key)||/kalshi/i.test(key)||exchangeRow(value)||invalidForecast(value))continue;
   // Old soccer records shared a source label even if no market existed.
   if(key==='source'&&value==='ESPN summary + Kalshi public events'){clean.source='ESPN summary';continue}
   if(key==='series'&&Array.isArray(value)){clean[key]=value.filter(x=>typeof x!=='string'||!x.startsWith('KX'));continue}
   clean[key]=sportsOnly(value);
  }
  return clean;
 }
 function prohibited(input,base){
  const u=new URL(input?.url||input,base),host=u.hostname.toLowerCase().replace(/\.$/,'');
  const path=decodeURIComponent(u.pathname);
  return /(^|\.)prop-line\.com$/.test(host)||/(^|\.)kalshi\.(com|co)$/.test(host)||/\/(nfl-player-markets|basketball-markets|player-market-catalog|api\/kalshi)(\/|$)/i.test(path)||
   /\/research-ledger\/(winner-markets\.json|upsets\/|tennis\/(fixture-discovery|market-comparison)\.json|unified-competition\/market-captures\/|(?:weekly|daily)-player-picks\/[^/]+\/quotes\/|matchup-decisions\/market-)/.test(path);
 }
 function guarded(request,base){
  return async function(input,opts){
   if(prohibited(input,base))return Response.json({ok:false,status:'disabled'},{status:403});
   const url=new URL(input?.url||input,base);
   const response=await request(input,opts);
   if(!response.ok||!url.pathname.includes('/research-ledger/')||!url.pathname.endsWith('.json'))return response;
   const row=sportsOnly(await response.json());
   return Response.json(row,{status:response.status,headers:{'Cache-Control':'no-store'}});
  };
 }
 if(typeof module!=='undefined'&&module.exports)module.exports={sportsOnly,learningRows,prohibited,guarded,eligibleForLearning};
 else if(root.fetch){
  root.fetch=guarded(root.fetch.bind(root),root.location.href);
  root.CurrentscyMarketAccess=Object.freeze({sportsOnly,enabled:false});
 }
})(globalThis);
