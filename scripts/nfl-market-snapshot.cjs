/* Supplement older Worker catalogs with the official passing-completions
 * series. The result only seeds the existing individual contract validator. */
'use strict';
const M=require('../nfl-market-compare.js'),series=M.SERIES.passCmp;
const source='https://external-api.kalshi.com/trade-api/v2/markets?series_ticker='+series+'&status=open&limit=1000';
let catalog;
async function completions(){
 if(!catalog||Date.now()-catalog.at>90000){
  catalog={at:Date.now(),promise:(async()=>{
   const r=await fetch(source,{cache:'no-store',signal:AbortSignal.timeout(10000)});
   if(!r.ok||Number(r.headers.get('age')||0)>90)return null;
   const body=await r.json();
   if(body.cursor||!Array.isArray(body.markets))return null;
   return body.markets;
  })().catch(()=>null)};
 }
 return catalog.promise;
}
async function supplement(snapshot,day,read=completions){
 if(!snapshot?.ok||M.snapshotState(snapshot,day)!=='ready'||
    snapshot.markets.some(m=>m?.event_ticker?.startsWith(series+'-')))return snapshot;
 const token=M.dateToken(day.slice(0,4)+'-'+day.slice(4,6)+'-'+day.slice(6)+'T12:00:00Z');
 if(!token)return snapshot;
 const all=await read();
 if(!Array.isArray(all))return {...snapshot,partial:true,issues:[...(snapshot.issues||[]),series+': unavailable']};
 const matches=all.filter(m=>typeof m?.event_ticker==='string'&&m.event_ticker.startsWith(series+'-'+token)&&
   typeof m.ticker==='string'&&m.ticker.startsWith(m.event_ticker+'-')&&
   ['active','open'].includes(m.status)&&!m.is_provisional&&!m.mve_collection_ticker);
 return {...snapshot,markets:snapshot.markets.concat(matches)};
}
async function nflMarkets(day,get){
 const worker=await get('https://currentscy-picks-api.johnnybawmie.workers.dev/nfl-player-markets?date='+day);
 return supplement(worker,day);
}
module.exports={nflMarkets,supplement};
