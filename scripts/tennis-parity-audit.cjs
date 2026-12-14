/* Tennis parity audit: persisted evidence, not raw source row counts or claimed model coverage. */
'use strict';
const fs=require('node:fs'),path=require('node:path');
const M=require('../ai-core/tennis.js');
const ROOT=path.join(__dirname,'../research-ledger/tennis');
const finite=Number.isFinite;
function read(name,fallback=null){try{return JSON.parse(fs.readFileSync(path.join(ROOT,name),'utf8'))}catch(_){return fallback}}
function auditTour(tour,rows){
 const byId=new Map(),conflicts=new Set(),names=new Map(),years={},tiers={},surfaces={};
 let invalid=0,exceptional=0,unresolved=0;
 for(const x of rows||[]){
  if(!x?.id||!x.id.startsWith('tennis/'+tour+':')||!finite(x.stamp)||!M.confirmedPair(x.ids,x.names)){invalid++;continue}
  const old=byId.get(x.id);
  if(old&&(old.ids.slice().sort().join('|')!==x.ids.slice().sort().join('|')||old.completed&&x.completed&&(old.ids[old.winner]!==x.ids[x.winner]||old.exceptional!==x.exceptional)))conflicts.add(x.id);
  if(!old||x.completed&&!old.completed)byId.set(x.id,x);
 }
 const count=()=>({finals:0,tourVerified:0,verifiedSurface:0,knownFormat:0,bothPlayersStats:0,bothPlayersServeReturn:0});
 const total=count(),players=new Set(),verifiedPlayers=new Set();
 for(const x of byId.values()){
  if(conflicts.has(x.id)||!x.completed)continue;
  if(x.exceptional){exceptional++;continue}
  if(![0,1].includes(x.winner)){unresolved++;continue}
  const year=String(new Date(x.stamp).getUTCFullYear()),y=years[year]??=count();
  for(const z of [total,y]){
   z.finals++;
   z.tourVerified+=Number(x.tourVerified===tour);
   z.verifiedSurface+=Number(!!x.surface&&x.surfaceInferred!==true);
   z.knownFormat+=Number([3,5].includes(x.bestOf));
   z.bothPlayersStats+=Number(x.stats?.length===2&&x.stats.every(s=>Object.values(s||{}).some(finite)));
   z.bothPlayersServeReturn+=Number(x.stats?.length===2&&x.stats.every(s=>['firstServe','secondServe','hold','return','breakConvert','breakSave'].filter(k=>finite(s?.[k])).length>=3));
  }
  const tier=x.tier||'unknown',surf=x.surface&&x.surfaceInferred!==true?(x.surfaceDetail||x.surface):'unknown';
  tiers[tier]=(tiers[tier]||0)+1;surfaces[surf]=(surfaces[surf]||0)+1;
  x.ids.forEach((id,i)=>{players.add(id);if(x.tourVerified===tour)verifiedPlayers.add(id);const ns=names.get(id)||new Set();ns.add(x.names[i]);names.set(id,ns)});
 }
 return {total,years,tiers,surfaces,players:players.size,verifiedPlayers:verifiedPlayers.size,idsWithMultipleDisplayNames:[...names.values()].filter(s=>s.size>1).length,invalid,exceptional,unresolved,conflictingIds:[...conflicts].sort(),verifiedPlayerIds:[...verifiedPlayers]};
}
function report(input,now=Date.now()){
 const tours={};for(const tour of ['atp','wta'])tours[tour]=auditTour(tour,input.histories?.[tour]?.rows||[]);
 const cross=tours.atp.verifiedPlayerIds.filter(x=>tours.wta.verifiedPlayerIds.includes(x));
 for(const v of Object.values(tours))delete v.verifiedPlayerIds;
 const e=input.evaluation||{},d=input.daily||{},h=input.health||{},s=input.serve||{},i=input.integrated||{},l=input.lower||{};
 const backtests=Object.fromEntries(['atp','wta'].map(t=>[t,{targets:e.backtest?.[t]?.targetCount??null,eligible:e.backtest?.[t]?.eligible??null,holdout:e.backtest?.[t]?.holdout??null,blockers:e.backtest?.[t]?.blockers??null}]));
 return {version:'tennis-parity-audit-v1',generatedAt:new Date(now).toISOString(),model:h.model||null,
  sourceTimes:{health:h.observedAt||null,evaluation:e.observedAt||null,daily:d.generatedAt||null,atp:input.histories?.atp?.observedAt||null,wta:input.histories?.wta?.observedAt||null},
  tours,crossTourVerifiedIdOverlap:cross,calendarCompletenessVerified:false,
  retention:{historyRows:Object.fromEntries(['atp','wta'].map(t=>[t,input.histories?.[t]?.rows?.length??null])),supplementRows:Object.fromEntries(['atp','wta'].map(t=>[t,input.supplements?.[t]?.rows?.length??null])),transientResearch:input.working||null},
  live:{archivedForecasts:h.forecastCount??null,archivedOutcomes:h.outcomeCount??null,gradedCurrent:e.overall?.n??null,currentHits:e.overall?.correct??null,
   daily:Object.fromEntries(['atp','wta'].map(t=>[t,d.tours?.[t]?{discovered:d.tours[t].discovered,graded:d.tours[t].graded,finalWithoutPrediction:d.tours[t].finalWithoutPrediction,finalWithStats:d.tours[t].finalWithStats}:null])),
   discoveryPairs:d.discoveryCoverage?.distinctExactNamePairs??null,discoveryEligible:d.discoveryCoverage?.modelEligiblePairs??null},
  validation:{backtests,calibration:e.calibration||null,serveReturnPlayersWithFiveSamples:Object.fromEntries(['atp','wta'].map(t=>[t,s.coverage?.[t]?.playersWithFivePointSamples??null])),
   integratedCaptures:i.captures?.length??null,integratedActiveForecasts:i.activeForecasts??null,lowerTourVerifiedLinks:l.verifiedPlayerLinks??null,lowerTourForecasts:l.forecasts?.length??null},
  status:'audit_only',productionChanged:false,
  limitations:['Observed normalized singles only, not independently verified calendar completeness.','Counts from persisted history may differ from transient enriched model inputs.','Tour verification is provider evidence, not independent athlete identity proof.','Daily discovery name-pair counts are not verified match identities.','No forecast accuracy claim from ungraded or retrospective data.']};
}
function main(){
 const v=report({histories:{atp:read('history-atp.json'),wta:read('history-wta.json')},supplements:{atp:read('supplement-atp.json'),wta:read('supplement-wta.json')},working:read('working-evidence-summary.json'),evaluation:read('evaluation.json'),daily:read('daily-coverage.json'),health:read('health.json'),serve:read('serve-return-shadow.json'),integrated:read('integrated-learning.json'),lower:read('lower-tour-shadow.json')});
 fs.mkdirSync(ROOT,{recursive:true});fs.writeFileSync(path.join(ROOT,'parity-audit.json'),JSON.stringify(v)+'\n');console.log(JSON.stringify(v));
}
if(require.main===module)main();
module.exports={auditTour,report};
