'use strict';
// Read-only inventory and release review gate. It cannot activate a model or change a board.
const scopes=['nba','ncaab'],kinds=['matchup','top','upset'],ts=Date.parse,finite=Number.isFinite;
function audit({tactical,cross,accuracy,workload,files=[],now=Date.now()}={}){
 const required=['scripts/collect-tactical-intelligence.cjs','scripts/basketball-defense.cjs','scripts/basketball-shooting.cjs','scripts/basketball-coaching.cjs','scripts/basketball-lineups.cjs','scripts/ncaab-rotation-evidence.cjs','scripts/basketball-lineup-context.cjs','scripts/basketball-accuracy.cjs','scripts/basketball-cross-engine.cjs','scripts/basketball-preselection.cjs','scripts/workload-standard.cjs','scripts/daily-winners.cjs','scripts/upset-picks.cjs','dashboard/tactical-intelligence-ui.js'];
 const present=new Set(files),missingModules=required.filter(x=>!present.has(x));
 const fresh=(r,version)=>r?.productionChanged===false&&(!version||r.version===version)&&finite(ts(r.generatedAt))&&ts(r.generatedAt)<=now&&now-ts(r.generatedAt)<=48*3600000;
 const reports={tactical:fresh(tactical),cross:fresh(cross,'basketball-cross-engine-v1'),accuracy:fresh(accuracy,'basketball-accuracy-v1'),workload:fresh(workload)};
 const groups={};
 for(const scope of scopes){
  const t=tactical?.groups?.[scope],c=cross?.coverage?.[scope],a=accuracy?.groups?.[scope],w=workload?.groups?.[scope];
  const comparisons=Object.values(cross?.groups||{}).filter(x=>x?.scope===scope);
  const boards={};
  for(const kind of kinds){
   const rows=comparisons.filter(x=>x.kind===kind),qualified=rows.filter(x=>{
    const train=x.linkedSelectionTime?.training,hold=x.linkedSelectionTime?.holdout;
    return train?.n>=60&&hold?.n>=30&&train.candidateHits>train.baselineHits&&hold.candidateHits>hold.baselineHits&&hold.changed>=10&&x.productionEligible===false;
   });
   boards[kind]={fixtures:c?.[kind]??null,policies:rows.length,settledPolicyComparisons:rows.reduce((n,x)=>n+(x.settled||0),0),selectionTimeSettledPolicyComparisons:rows.reduce((n,x)=>n+(x.selectionTime?.settled||0),0),linkedSelectionTimeCaptures:rows.reduce((n,x)=>n+(x.linkedSelectionTime?.captured||0),0),linkedSelectionTimeSettled:rows.reduce((n,x)=>n+(x.linkedSelectionTime?.settled||0),0),reviewCandidates:qualified.map(x=>({policy:x.policy,modelVersion:x.modelVersion})),state:!rows.length?'missing_capture':qualified.length?'manual_review_required':'hold'};
  }
  const evidence={tacticalFixtures:t?.fixtures??null,shootingFixtures:t?.withShooting??null,defenseFixtures:t?.withBasketballDefense??null,coachingFixtures:t?.withCoaching??null,qualifiedLineupFixtures:t?.withQualifiedLineups??null,integratedFixtures:t?.withLineupContext??null,workloadFixtures:w?.workloadFixtures??null,workloadSettledGames:w?.workload?.games??null,workloadHoldoutGames:w?.policy?.holdout?.games??null,shootingChallengerSettled:a?.settled??null,completeInjuryReportMissing:t?.missing?.['Complete injury reports']??0,completeStartingPersonnelMissing:t?.missing?.['Complete source-reported starting personnel']??0};
  const blockers=[...(!Object.values(reports).every(Boolean)?['missing_or_stale_ledger']:[]),...(missingModules.length?['missing_module']:[]),...(!evidence.qualifiedLineupFixtures?['missing_qualified_lineups']:[]),...kinds.filter(k=>boards[k].state!=='manual_review_required').map(k=>'selection_time_validation_'+k),...(!evidence.workloadHoldoutGames?['workload_holdout']:[]),...(evidence.completeInjuryReportMissing>0?['incomplete_injury_evidence']:[]),...(evidence.completeStartingPersonnelMissing>0?['incomplete_starting_personnel']:[])];
  groups[scope]={evidence,boards,blockers,productionEligible:false,state:'hold'};
 }
 return {version:'basketball-system-audit-v1',generatedAt:new Date(now).toISOString(),reports,modules:{required:required.length,missing:missingModules},groups,engineeringInventoryComplete:!missingModules.length&&Object.values(reports).every(Boolean),productionChanged:false,automaticActivation:false,productionEligible:false,limitations:['Historical fixture counts are archive coverage, not verified upcoming availability.','Comparisons across policies can reuse fixtures; policy counts are not independent sample counts.','Review thresholds are conservative screening, not statistical proof; no automatic weight or board changes.','Board selection-time evidence and probability calibration require separate validation.']};
}
module.exports={audit};
