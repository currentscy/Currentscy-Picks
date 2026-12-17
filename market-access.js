/* v5.1. No license is on file. Old ledger rows must not re-enable a feed. */
(function(root){
 'use strict';
 const fields=new Set(['market','markets','marketComparison','marketOdds','marketFavorite','marketProbability','marketProbabilities','marketDisagreement','marketValue','marketQuotes','quote','quotes','quoteAudit','eventTicker','seriesTicker','ticker','event_ticker','series_ticker','yes_ask_dollars','yes_bid_dollars','no_ask_dollars','no_bid_dollars','asks','ask','bid','midpoint','priceGap','leagueQuotes','recoverySelection','marketSelection']);
 function sportsOnly(data){
  if(typeof data==='string'&&/\bKX[A-Z]{2,}[A-Z0-9]*-|kalshi.{0,32}(?:ask|bid|[0-9]+[¢%])/i.test(data))return null;
  if(!data||typeof data!=='object')return data;
  if(Array.isArray(data))return data.filter(v=>!(v?.kind==='upset'||v?.feed==='kalshi'||/^KX[A-Z]{2,}[A-Z0-9]*-/.test(v?.id)||['market_comparison','market_snapshot','market_disagreement'].some(t=>v?.type===t||v?.category===t||v?.diagnostic?.key===t)||/^kalshi\b/i.test(v?.source))).map(sportsOnly);
  const clean={};
  for(const [key,value] of Object.entries(data)){
   if(key==='__proto__'||key==='constructor'||key==='prototype')continue;
   if(key==='market'&&typeof value==='string'&&value==='home-win'){clean[key]=value;continue}
   if(key==='market'||key==='quote'){clean[key]=null;continue}
   if(fields.has(key)||/^kalshi/i.test(key))continue;
   if(key==='series'&&Array.isArray(value)){clean[key]=value.filter(x=>typeof x!=='string'||!x.startsWith('KX'));continue}
   clean[key]=sportsOnly(value);
  }
  return clean;
 }
 function prohibited(input,base){
  const u=new URL(input?.url||input,base),host=u.hostname.toLowerCase().replace(/\.$/,'');
  const path=decodeURIComponent(u.pathname);
  return /(^|\.)kalshi\.(com|co)$/.test(host)||/\/(nfl-player-markets|basketball-markets|api\/kalshi)(\/|$)/i.test(path)||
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
 if(typeof module!=='undefined'&&module.exports)module.exports={sportsOnly,prohibited,guarded};
 else if(root.fetch){
  root.fetch=guarded(root.fetch.bind(root),root.location.href);
  root.CurrentscyMarketAccess=Object.freeze({sportsOnly,enabled:false});
 }
})(globalThis);
