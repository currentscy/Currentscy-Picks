#!/usr/bin/env node
/* Legacy NBA record-only predictor retired in V6.9.
 * Existing stage3 predictions and results remain immutable. The active NBA
 * and NCAA basketball forecasts are published by scripts/daily-winners.cjs
 * from the shared browser scorer. Archived stage3 records settle in the
 * already-scheduled settle-archived-forecasts.py using stage1 finals.
 * Keep the historical outcome adapter for replay tests; no live calls, no
 * new record-only forecasts, and no rewrites of legacy history.
 */
'use strict';
function outcomesFor(event,predictions,observedAt,source){
 const comp=event.competitions?.[0];
 if(event.status?.type?.completed!==true)return [];
 const cs=comp?.competitors||[];
 const home=cs.find(c=>c.homeAway==='home'),away=cs.find(c=>c.homeAway==='away');
 const hs=Number(home?.score),as=Number(away?.score);
 if(!home||!away||home.score==null||away.score==null||!Number.isFinite(hs)||!Number.isFinite(as)||hs===as)return [];
 return predictions.filter(p=>p.gameKey==='nba:'+event.id).map(p=>({
  predictionId:p.predictionId,result:hs>as?1:0,verified:true,
  verifiedAt:observedAt,sourceUrl:source,
  verificationMethod:'ESPN completed scoreboard and numeric final score (single provider; not independently corroborated)',
  homeScore:hs,awayScore:as
 }));
}
if(require.main===module)console.log(JSON.stringify({status:'retired',production:'daily-winners.cjs',settlement:'settle-archived-forecasts.py',newPredictions:0,requests:0,writes:0}));
module.exports={outcomesFor};
