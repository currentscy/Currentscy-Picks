/* Supplement older Worker catalogs with the official passing-completions
 * series. The result only seeds the existing individual contract validator. */
'use strict';
const M=require('../dashboard/nfl-market-compare.js'),series=M.SERIES.passCmp;
async function completions(){return null}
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
async function nflMarkets(){return {ok:false,status:'disabled',markets:[]}}
module.exports={nflMarkets,supplement};
