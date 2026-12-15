'use strict';
const M=require('../ai-core/tennis.js'),D=require('../ai-core/tennis-daily.js');
const finite=Number.isFinite,ts=Date.parse;
function eligible(f,m,now){
 const cap=ts(f?.asOf),start=f?.target?.stamp;
 return f?.matchId===m.id&&!f.competitionShadow&&!f.shadowOnly&&[0,1].includes(f.winner)&&finite(cap)&&finite(start)&&cap<start&&cap<m.stamp&&cap<=now&&Math.abs(start-m.stamp)<=12*3600000&&D.day(start)===D.day(m.stamp)&&f.target.ids?.length===2&&m.ids?.length===2&&new Set(f.target.ids).size===2&&f.target.ids.every(id=>m.ids.includes(id));
}
// Keep discovery-only fixtures separate from verified primary match results.
function discoveryCoverage(snapshots,prior,now){
 const day=D.day(now),by=new Map();
 const key=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
 function accept(x,feed,observedAt){
  const start=ts(x?.start),at=ts(observedAt),names=x?.playerNames;
  if(!['liveTennis','kalshi'].includes(feed)||!x?.id||!finite(start)||D.day(start)!==day||!finite(at)||at>now||!Array.isArray(names)||names.length!==2||!names.every(n=>key(n))||key(names[0])===key(names[1]))return;
  const k=feed+'|'+x.id,old=by.get(k);if(old&&ts(old.observedAt)>at)return;
  by.set(k,{id:String(x.id),feed,playerNames:names,tour:x.tour||'Unknown',start:x.start,observedAt,modelEligible:x.modelEligible===true,surface:x.surface||null,bestOf:[3,5].includes(x.bestOf)?x.bestOf:null});
 }
 if(prior?.day===day)for(const x of prior.matches||[])accept(x,x.feed,x.observedAt);
 for(const feed of ['liveTennis','kalshi']){
  const s=snapshots?.[feed],at=ts(s?.observedAt);
  if(!finite(at)||at>now||now-at>36*3600000)continue;
  for(const x of s.matches||[])accept(x,feed,s.observedAt);
 }
 const matches=[...by.values()].sort((a,b)=>ts(a.start)-ts(b.start)||a.id.localeCompare(b.id)||a.feed.localeCompare(b.feed)),feeds={},tours={};
 const pairs=new Map();for(const x of matches){feeds[x.feed]=(feeds[x.feed]||0)+1;const k=x.playerNames.map(key).sort().join('|');const p=pairs.get(k)||{tours:new Set(),eligible:false};p.tours.add(x.tour);p.eligible||=x.modelEligible;pairs.set(k,p)}
 for(const p of pairs.values())for(const t of p.tours)tours[t]=(tours[t]||0)+1;
 return {day,sourceRows:matches.length,feeds,distinctExactNamePairs:pairs.size,pairingsByTour:tours,discoveryOnlyPairs:[...pairs.values()].filter(p=>!p.eligible).length,modelEligiblePairs:[...pairs.values()].filter(p=>p.eligible).length,matches,verifiedFinals:null,calendarCompletenessVerified:false,note:'Source snapshots retained for this Pacific day. Exact name pair counts are approximate, not verified distinct matches or outcomes; discovery eligibility is not forecast or result coverage.'};
}
function report(matches,forecasts,outcomes,health,now=Date.now(),snapshots=null,prior=null){
 const day=D.day(now),tours={};
 for(const tour of ['atp','wta']){
  const h=health[tour]||{},by=new Map(),conflicts=new Set(),rows=[];
  for(const m of matches||[]){
   if(!m?.id?.startsWith('tennis/'+tour+':')||!finite(m.stamp)||D.day(m.stamp)!==day)continue;
   const old=by.get(m.id);
   if(old&&(old.ids?.slice().sort().join('|')!==m.ids?.slice().sort().join('|')||old.completed&&m.completed&&(old.ids?.[old.winner]!==m.ids?.[m.winner]||old.exceptional!==m.exceptional)))conflicts.add(m.id);
   if(!old||m.completed&&!old.completed)by.set(m.id,m);
  }
  for(const m of by.values()){
   const f=(forecasts||[]).filter(x=>eligible(x,m,now)).sort((a,b)=>ts(a.asOf)-ts(b.asOf)||String(a.forecastId).localeCompare(String(b.forecastId)))[0],settled=(outcomes||[]).filter(x=>x.forecastId===(f?.forecastId||f?.matchId+'|'+f?.version)&&x.matchId===m.id&&x.ids?.length===2&&x.ids.every(id=>m.ids.includes(id))&&finite(ts(x.observedAt))&&ts(x.observedAt)>=m.stamp&&ts(x.observedAt)<=now);
   const final=m.completed===true&&!m.exceptional&&[0,1].includes(m.winner),winner=final?m.ids[m.winner]:null,verified=final&&!conflicts.has(m.id);
   // The daily board and archived learning must agree. Source results without
   // a matching immutable settlement remain explicitly ungraded.
   const proof=verified&&f?D.settlement(f,settled,now):null,settlementOK=proof&&['hit','miss'].includes(proof.status)&&proof.actual===f.target.names[f.target.ids.indexOf(winner)];
   const e=settlementOK?M.evaluate([f],[m]).overall:null;
   const status=conflicts.has(m.id)?'conflicting_fixture':m.exceptional?'excluded_exceptional':verified?f?(e?.n?e.correct?'hit':'miss':'unverified_forecast'):'final_without_pregame_prediction':m.completed?'final_without_verified_winner':m.stamp>now?'scheduled':'awaiting_final';
   rows.push({matchId:m.id,names:m.names,stamp:m.stamp,status,forecastId:f?.forecastId||null,capturedAt:f?.asOf||null,predictedWinner:f?f.target.ids[f.winner]:null,actualWinner:winner,actualSets:verified?m.sets||null:null,statisticsAvailable:verified&&m.stats?.length===2&&m.stats.every(s=>Object.keys(s||{}).length>0),settlement:verified&&f?(settlementOK?'verified':'missing_or_conflicting'):'not_applicable',evaluation:e});
  }
  const count=s=>rows.filter(r=>r.status===s).length;
  const totals={discovered:rows.length,hit:count('hit'),miss:count('miss'),finalWithoutPrediction:count('final_without_pregame_prediction'),finalUnverified:count('final_without_verified_winner')+count('unverified_forecast')+count('conflicting_fixture'),exceptional:count('excluded_exceptional'),scheduled:count('scheduled'),awaitingFinal:count('awaiting_final'),missingSettlement:rows.filter(r=>r.settlement==='missing_or_conflicting').length,finalWithStats:rows.filter(r=>r.statisticsAvailable).length};
  totals.graded=totals.hit+totals.miss;totals.accuracy=totals.graded?totals.hit/totals.graded:null;
  const evaluation=rows.reduce((a,r)=>{for(const k of ['setN','setCorrect','scoreN','scoreCorrect','gameScoreN','gameScoreCorrect'])a[k]=(a[k]||0)+(r.evaluation?.[k]||0);return a;},{});
  tours[tour]={sourceState:h.dailyOK===true?h.dailyCapped?'capped':h.dailySourceEvents===0&&rows.length?'empty_daily_feed_retained_history':'retrieved':'unavailable',source:h.dailySource||null,normalizedSinglesOnly:true,sourceEventCount:h.dailySourceEvents??null,sourceNormalizedCount:h.dailyNormalized??null,...totals,evaluation,matches:rows.sort((a,b)=>a.stamp-b.stamp)};
 }
 return {schemaVersion:1,generatedAt:new Date(now).toISOString(),day,tours,discoveryCoverage:discoveryCoverage(snapshots,prior?.discoveryCoverage,now),calendarCompletenessVerified:false,note:'Pacific date; union of normalized confirmed singles from daily source queries and verified retained source history. Forecast selection is frozen by capture time; missing predictions or statistics are not invented. Not proof of global tour, doubles or ITF coverage.'};
}
module.exports={report,eligible,discoveryCoverage};
