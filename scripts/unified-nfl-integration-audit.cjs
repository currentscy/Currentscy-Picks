'use strict';
// Read-only acceptance audit. No prediction, weight or provider requests are made.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const ROOT=path.join(__dirname,'..','research-ledger','matchup-decisions');
const OFF={offensiveWorkloadTrial:'offensive-workload',offensiveScriptTrial:'offensive-script',offensiveQbEfficiencyTrial:'offensive-qb-efficiency',offensiveRbEfficiencyTrial:'offensive-rb-efficiency',offensiveWrEfficiencyTrial:'offensive-wr-efficiency',offensiveWrShareTrial:'offensive-wr-share',offensiveTeEfficiencyTrial:'offensive-te-efficiency',offensiveTeShareTrial:'offensive-te-share',offensiveTeParticipationTrial:'offensive-te-participation',offensiveTeHistoricalRoleTrial:'offensive-te-historical-role',offensiveLinePassTrial:'offensive-line-pass',offensiveLineRunTrial:'offensive-line-run',offensiveSchemeTrial:'offensive-scheme',offensiveRouteFamilyTrial:'offensive-route-family',offensiveFullRouteTrial:'offensive-full-route'};
const DEF={coverageTrial:'coverage-shadow',qbTrial:'qb-shadow',pocketTrial:'pocket-shadow',runTrial:'run-defense-shadow',schemeTrial:'coverage-scheme-shadow',targetAreaTrial:'target-area-shadow',personnelTrial:'defensive-personnel-shadow',situationTrial:'situational-defense-shadow',coachingTrial:'coaching-adjustments-shadow'};
const OVERLAP={passProtection:['offensiveLinePassTrial','pocketTrial'],runFront:['offensiveLineRunTrial','offensiveRbEfficiencyTrial','runTrial'],coverageAndRoutes:['offensiveSchemeTrial','offensiveRouteFamilyTrial','offensiveFullRouteTrial','schemeTrial','coverageTrial','targetAreaTrial'],qbTargets:['offensiveQbEfficiencyTrial','qbTrial'],opportunityAndScript:['offensiveWorkloadTrial','offensiveWrShareTrial','offensiveTeShareTrial','offensiveTeParticipationTrial','offensiveTeHistoricalRoleTrial','offensiveScriptTrial','situationTrial']};
const finite=Number.isFinite,stamp=Date.parse;
function effect(t,mean){return t?.active===true&&finite(t.combinedMean)&&finite(t.withoutMean)&&finite(mean)&&Math.abs(t.combinedMean-mean)<1e-6&&Math.abs(t.combinedMean-t.withoutMean)>1e-6;}
function validBoard(b,now){return b?.sport==='nfl'&&b.id&&b.gameId&&finite(stamp(b.capturedAt))&&finite(stamp(b.kickoff))&&stamp(b.capturedAt)<stamp(b.kickoff)&&stamp(b.capturedAt)<=now&&Array.isArray(b.legs);}
function verifyTrace(field,group,boards,results,now){
 const t=group?.feedback?.latest,n=group?.nextForecast;if(!t||!n||String(t.gameId)===String(n.gameId))return false;
 const b=boards.find(x=>x.id===t.boardId),next=boards.find(x=>x.id===n.boardId),r=results.find(x=>x.id===t.resultId);
 if(!validBoard(b,now)||!validBoard(next,now)||!!b.researchOnly!==!!next.researchOnly||!r||r.sport!=='nfl'||String(r.gameId)!==String(b.gameId)||r.id!==b.id||String(t.gameId)!==String(b.gameId)||String(n.gameId)!==String(next.gameId)||r.source!=='https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event='+b.gameId||!finite(stamp(r.observedAt))||stamp(r.observedAt)>now||!finite(stamp(t.observedAt))||stamp(t.observedAt)>stamp(r.observedAt)||!(stamp(t.observedAt)>=stamp(b.kickoff)&&stamp(t.observedAt)<=stamp(next.capturedAt)))return false;
 const old=b.legs.find(p=>String(p.playerId)===String(t.playerId)&&p.metric===t.metric&&p[field]?.active===true&&r.legs?.some(z=>z.key===p.key&&z.marketSettlement===false&&['hit','miss'].includes(z.status)&&finite(z.actual)&&z.actual===t.actual&&(z.observedAt||r.observedAt)===t.observedAt));
 if(!old||!effect(old[field],old.context?.projectedMean))return false;
 return next.legs.some(p=>{const a=OFF[field]?p.offensiveAdaptive:p.defensiveAdaptive,e=a?.evidence?.[field];return String(p.playerId)===String(n.playerId)&&p.metric===t.metric&&effect(p[field],p.context?.projectedMean)&&finite(n.weight)&&n.weight!==1&&a?.weights?.[field]===n.weight&&p[field].weight===n.weight&&e?.feedbackBoardId===b.id&&String(e.feedbackGameId)===String(b.gameId)&&e.feedbackObservedAt===t.observedAt&&stamp(e.generatedAt)>=stamp(t.observedAt)&&stamp(e.generatedAt)<=stamp(next.capturedAt)&&p.context.projectedMean===n.projectedMean;});
}
// Recover verified historical feedback links directly from immutable archives.
// A rolling report's newest settlement must not erase an earlier proven link.
// This verifies application, not accuracy improvement or the optimal weight.
function historicalFeedback(field,boards,results,now){
 const unique=rows=>{const map=new Map(),bad=new Set();for(const row of rows||[]){if(!row?.id)continue;if(map.has(row.id)&&JSON.stringify(map.get(row.id))!==JSON.stringify(row))bad.add(row.id);else map.set(row.id,row);}for(const id of bad)map.delete(id);return map;};
 const byBoard=unique(boards.filter(b=>validBoard(b,now))),byResult=unique(results);
 for(const next of byBoard.values())for(const p of next.legs){
  const a=OFF[field]?p.offensiveAdaptive:p.defensiveAdaptive,e=a?.evidence?.[field],weight=a?.weights?.[field];
  if(!effect(p[field],p.context?.projectedMean)||!finite(weight)||weight===1||p[field].weight!==weight||!e?.feedbackBoardId||!e.feedbackObservedAt)continue;
  const b=byBoard.get(e.feedbackBoardId),r=byResult.get(e.feedbackBoardId);
  if(!b||!r||!!b.researchOnly!==!!next.researchOnly||String(b.gameId)!==String(e.feedbackGameId)||String(b.gameId)===String(next.gameId))continue;
  for(const old of b.legs){
   if(old.metric!==p.metric||!effect(old[field],old.context?.projectedMean))continue;
   const matches=(r.legs||[]).filter(z=>z.key===old.key);if(matches.length!==1)continue;
   const z=matches[0],observedAt=z.observedAt||r.observedAt;
   if(observedAt!==e.feedbackObservedAt)continue;
   const trace={feedback:{latest:{boardId:b.id,gameId:String(b.gameId),resultId:r.id,observedAt,playerId:old.playerId,metric:old.metric,actual:z.actual}},nextForecast:{boardId:next.id,gameId:String(next.gameId),playerId:p.playerId,weight,projectedMean:p.context.projectedMean}};
   if(verifyTrace(field,trace,[b,next],[r],now))return trace;
  }
 }
 return null;
}
// Shared canonical team record gate for archive audit and player consumers.
function canonicalTeamRecord(p){
 const a=p?.sides?.find(s=>s.side==='away'),h=p?.sides?.find(s=>s.side==='home'),q=p?.scoreIntegrity?.hybrid,o=p?.nflIntelligence?.outcome;
 if(p?.scope!=='nfl'||!['matchup','top','tactical_trial'].includes(p.kind)||!p.id||!a?.id||!h?.id||String(a.id)===String(h.id)||q?.policy!=='nfl-hybrid-team-v1'||p.nflIntelligence?.tacticalPolicy!==q.policy||!o||![o.away,o.home].every(v=>finite(v)&&v>=0&&v<=1)||Math.abs(o.away+o.home-1)>1e-9||![q.combined?.away,q.combined?.home].every(v=>finite(v)&&v>=0)||q.combined.away!==p.projected?.[a.id]||q.combined.home!==p.projected?.[h.id]||q.combined.away===q.combined.home)return false;
 const winner=q.combined.away>q.combined.home?'away':'home';
 return String(p.winnerId)===String(winner==='away'?a.id:h.id)&&finite(p.nflIntelligence.modelWin)&&Math.abs(o[winner]-p.nflIntelligence.modelWin)<=1e-9;
}
// Distinguish a common team forecast from distinct decision objectives. Validate
// against immutable archives rather than assuming an engine name establishes parity.
function teamPath(predictions,boards,now){
 const byId=new Map(),hybrid=[],bad=new Set(),counts={matchup:0,top:0,tactical_trial:0,upset:0};
 for(const p of predictions||[]){if(!p?.id||p.scope!=='nfl'||!finite(stamp(p.capturedAt))||!finite(stamp(p.kickoff))||stamp(p.capturedAt)>=stamp(p.kickoff)||stamp(p.capturedAt)>now||!p.gameId)continue;
  if(byId.has(p.id)&&JSON.stringify(byId.get(p.id))!==JSON.stringify(p))bad.add(p.id);else byId.set(p.id,p);
 }
 const side=p=>{const a=p.sides?.find(s=>s.side==='away'),h=p.sides?.find(s=>s.side==='home');return a&&h&&a.id!==h.id?[String(a.id),String(h.id)]:null};
 const outcome=p=>{const o=p.nflIntelligence?.outcome;return p.nflIntelligence?.tacticalPolicy==='nfl-hybrid-team-v1'&&o&&[o.away,o.home].every(x=>finite(x)&&x>=0&&x<=1)&&Math.abs(o.away+o.home-1)<1e-9?o:null};
 for(const p of byId.values()){
  if(bad.has(p.id)||!side(p)||!outcome(p)||!Object.hasOwn(counts,p.kind))continue;
  if(p.kind==='upset'){counts.upset++;continue}
  if(!canonicalTeamRecord(p))continue;
  counts[p.kind]++;hybrid.push(p);
 }
 // Weekly top decisions must match an independently captured game forecast.
 // A top record cannot verify itself, and later forecasts cannot verify older picks.
 const weekly={verified:0,unmatched:0,invalid:0};
 for(const p of byId.values()){
  if(p.kind!=='top'||bad.has(p.id)||!(p.nflIntelligence?.tacticalPolicy==='nfl-hybrid-team-v1'||p.scoreIntegrity?.hybrid?.policy==='nfl-hybrid-team-v1'))continue;
  if(!canonicalTeamRecord(p)){weekly.invalid++;continue;}
  const ids=side(p),o=outcome(p),matches=hybrid.some(q=>q.id!==p.id&&q.kind!=='top'&&String(q.gameId)===String(p.gameId)&&stamp(q.kickoff)===stamp(p.kickoff)&&stamp(q.capturedAt)<=stamp(p.capturedAt)&&side(q).join('|')===ids.join('|')&&q.projected[ids[0]]===p.projected[ids[0]]&&q.projected[ids[1]]===p.projected[ids[1]]&&Math.abs(outcome(q).away-o.away)<1e-9&&Math.abs(outcome(q).home-o.home)<1e-9);
  weekly[matches?'verified':'unmatched']++;
 }
 const verified=new Set(hybrid.map(p=>p.id)),links={legsWithContext:0,verifiedLegs:0,unverifiedLegs:0,verifiedBoards:0},upset={matchingSharedOutcome:0,unmatched:0,verifiedScoreLineage:0,missingScoreLineage:0,invalidScoreLineage:0};
 for(const b of boards.filter(b=>validBoard(b,now))){let matched=false;
  for(const leg of b.legs){const x=leg.teamForecastContext;if(!x)continue;links.legsWithContext++;const p=byId.get(x.predictionId),s=p&&side(p);
   const ok=x.policy==='nfl-hybrid-team-v1'&&p&&verified.has(p.id)&&String(b.gameId)===String(p.gameId)&&String(x.gameId)===String(p.gameId)&&stamp(x.kickoff)===stamp(b.kickoff)&&stamp(p.kickoff)===stamp(b.kickoff)&&stamp(x.capturedAt)===stamp(p.capturedAt)&&stamp(p.capturedAt)<=stamp(b.capturedAt)&&String(x.awayId)===s[0]&&String(x.homeId)===s[1]&&String(b.awayId)===s[0]&&String(b.homeId)===s[1]&&x.awayScore===p.projected[s[0]]&&x.homeScore===p.projected[s[1]];
   if(ok){links.verifiedLegs++;matched=true}else links.unverifiedLegs++;
  }if(matched)links.verifiedBoards++;
 }
 for(const p of byId.values())if(!bad.has(p.id)&&p.kind==='upset'&&outcome(p)&&side(p)){
  const o=outcome(p),ids=side(p),matches=hybrid.filter(q=>q.gameId===p.gameId&&stamp(q.kickoff)===stamp(p.kickoff)&&stamp(q.capturedAt)<=stamp(p.capturedAt)&&side(q).join('|')===ids.join('|')&&Math.abs(outcome(q).away-o.away)<1e-9&&Math.abs(outcome(q).home-o.home)<1e-9),trace=p.scoreIntegrity?.hybrid,selected=ids.indexOf(String(p.winnerId)),estimate=selected===0?o.away:o.home;
  upset[matches.length?'matchingSharedOutcome':'unmatched']++;
  if(!trace){upset.missingScoreLineage++;continue}
  if(trace.policy==='nfl-hybrid-team-v1'&&selected>=0&&finite(p.modelEstimate)&&Math.abs(p.modelEstimate-estimate)<1e-9&&finite(p.rankScore)&&Math.abs(p.rankScore-estimate)<1e-9&&matches.some(q=>trace.combined?.away===q.projected[ids[0]]&&trace.combined?.home===q.projected[ids[1]]))upset.verifiedScoreLineage++;else upset.invalidScoreLineage++;
 }
 return {hybridRecords:counts,sharedTeamForecast:links,weekly,upset,conflictingRecordIds:bad.size,note:'Winner and upset selection have distinct objectives; player legs consume verified frozen team context when available. No synthetic parity or historical rewrite.'};
}
// Production evidence acceptance is separate from implementation, calibration and UI checks.
// Count only fresh, pregame, two-sided research records; an old or partial cache cannot pass.
function productionReadiness(snapshot,summary,archive,now){
 const expected=Array.from({length:30},(_,i)=>String(i+1)).concat(['33','34']),allowed=new Set(expected),teams=new Set();
 let validFixtures=0,invalidFixtures=0,expiredFixtures=0;
 for(const [id,g] of Object.entries(snapshot.games||{})){
  const at=stamp(g?.observedAt),kick=stamp(g?.kickoff),a=String(g?.awayId),h=String(g?.homeId),t=g?.playerTactics;
  if(String(g?.gameId)!==id||!allowed.has(a)||!allowed.has(h)||a===h||!finite(at)||!finite(kick)||at>=kick||at>now||!t?.away?.team||!t?.home?.team||t.away.team===t.home.team||!Number.isInteger(t.away.games)||!Number.isInteger(t.home.games)||Math.min(t.away.games,t.home.games)<3){invalidFixtures++;continue;}
  if(kick<=now||now-at>=72*3600000){expiredFixtures++;continue;}
  validFixtures++;teams.add(a);teams.add(h);
 }
 const missingTeamIds=expected.filter(id=>!teams.has(id)),checks={
  currentTeamEvidence:missingTeamIds.length===0&&invalidFixtures===0?'verified':'incomplete',
  gameForecastArchive:archive.hybridRecords.matchup+archive.hybridRecords.tactical_trial>0&&archive.conflictingRecordIds===0?'verified':'incomplete',
  playerParlayLineage:archive.sharedTeamForecast.verifiedLegs>0&&archive.sharedTeamForecast.unverifiedLegs===0?'verified-sample':'incomplete',
  weeklyWinnerLineage:archive.weekly.verified>0&&archive.weekly.invalid===0&&archive.weekly.unmatched===0?'verified-sample':'incomplete',
  upsetLineage:archive.upset.verifiedScoreLineage>0&&archive.upset.invalidScoreLineage===0&&archive.upset.missingScoreLineage===0&&archive.upset.unmatched===0?'verified-sample':'incomplete',
  activeTacticalFactors:summary.effectiveArchivedFactors===summary.configuredFactors?'verified':'incomplete',
  adaptiveApplication:summary.verifiedLaterFeedbackFactors===summary.configuredFactors?'verified':'incomplete',
  coverageSchemeEvidence:snapshot.schemeReadiness?.currentCharted>0||snapshot.schemeReadiness?.historicalLineage>0?'verified-sample':'incomplete',
  browserAcceptance:'not-tested',deploymentAcceptance:'not-tested'
 };
 return {status:'not-accepted',checks,teamEvidence:{verifiedTeams:teams.size,expectedTeams:expected.length,missingTeamIds,validFixtures,invalidFixtures,expiredFixtures},blockers:Object.entries(checks).filter(([,v])=>v==='incomplete'||v==='not-tested').map(([k])=>k),scope:'Archive and rolling data evidence only; sample verification is not all-fixture or browser acceptance.'};
}
function inspect({reports={},boards=[],results=[],factorBoards=[],factorResults=[],snapshot={},teamPredictions=[],now=Date.now()}){
 const pre=boards.filter(b=>validBoard(b,now)),factors={};
 for(const [field,name] of Object.entries({...OFF,...DEF})){
  const r=reports[field],groups=Object.values(r?.groups||{}),eligible=groups.reduce((s,g)=>s+(g.eligible||0),0),graded=groups.reduce((s,g)=>s+(g.graded||0),0);
  const supplemental=['offensiveWrShareTrial','offensiveLineRunTrial','schemeTrial','personnelTrial'].includes(field)?factorBoards.filter(b=>validBoard(b,now)&&b.researchOnly===true&&b.factorResearchPolicy==='nfl-factor-research-v1'):[];
  const evidenceBoards=[...pre,...supplemental],evidenceResults=[...results,...factorResults.filter(r=>supplemental.some(b=>b.id===r.id))];
  const captured=evidenceBoards.flatMap(b=>b.legs.map(p=>({b,p}))).filter(({p})=>effect(p[field],p.context?.projectedMean));
  const latestVerified=groups.some(g=>verifyTrace(field,g,evidenceBoards,evidenceResults,now)),historical=latestVerified?null:historicalFeedback(field,evidenceBoards,evidenceResults,now);
  factors[field]={audit:name+'-audit.json',reportAvailable:!!r,reportApplied:r?.activeEvidenceApplied===true,eligible,graded,effectiveArchivedLegs:captured.length,effectiveArchivedGames:new Set(captured.map(x=>String(x.b.gameId))).size,verifiedLaterFeedback:latestVerified||!!historical,feedbackVerification:latestVerified?'current-report':historical?'historical-archive':'not-verified',...(historical?{historicalFeedbackTrace:historical}:{})};
 }
 const overlap={};for(const [family,fields] of Object.entries(OVERLAP)){let sameLegs=0,maxMarginalSum=0;for(const b of pre)for(const p of b.legs){const active=fields.filter(f=>effect(p[f],p.context?.projectedMean));if(active.length<2)continue;sameLegs++;const base=Math.abs(p.context.projectedMean);if(base>0)maxMarginalSum=Math.max(maxMarginalSum,active.reduce((s,f)=>s+Math.abs(p[f].combinedMean-p[f].withoutMean)/base,0));}overlap[family]={sameLegs,maxMarginalSum,interpretation:'co-occurrence screening only; not an independent causal effect or proof of duplicate evidence'};}
 const teams=[...new Set(Object.values(snapshot.games||{}).flatMap(g=>[g.awayId,g.homeId]).filter(Boolean).map(String))].sort((a,b)=>Number(a)-Number(b)),expected=Array.from({length:30},(_,i)=>String(i+1)).concat(['33','34']);
 const summary={configuredFactors:Object.keys(factors).length,reportApplied:Object.values(factors).filter(x=>x.reportApplied).length,effectiveArchivedFactors:Object.values(factors).filter(x=>x.effectiveArchivedLegs>0).length,verifiedLaterFeedbackFactors:Object.values(factors).filter(x=>x.verifiedLaterFeedback).length};
 const archive=teamPath(teamPredictions,pre,now),acceptance=productionReadiness(snapshot,summary,archive,now);
 return {schemaVersion:1,generatedAt:new Date(now).toISOString(),summary,factors,overlap,productionAcceptance:acceptance,teamCoverage:{uniqueTeams:teams.length,expected:32,missingTeamIds:expected.filter(x=>!teams.includes(x)),snapshotFixtures:Object.keys(snapshot.games||{}).length,observedAt:snapshot.generatedAt||null,scope:'rolling tactical fixture snapshot, not all-team browser acceptance'},providers:{fullRoute:snapshot.sources?.['Authorized full-route charting']?.state||'unknown',currentParticipation:snapshot.sources?.['Current participation']?.state||'unknown',privateDiagnostics:snapshot.multiProviderReadiness||{state:'not-reported'}},crossEngine:{playerAndParlay:'shared scoring pathway',weeklyWinnersUpsetsScores:'shared guarded team outcome; separate ranking objectives',archiveVerification:archive},productionWeightsChanged:false,complete:false,limitations:['Archive counts may include multiple pregame revisions; unique game count is provided separately.','Nonzero leave-one-factor-out contribution and chronological feedback trace do not establish counterfactual weight improvement or calibrated accuracy.','Overlap screening does not establish independence.','No provider authentication, browser interaction or new production model promotion is performed by this audit.']};
}
function read(file,fallback){try{return JSON.parse(fs.readFileSync(file,'utf8'));}catch(e){if(e.code==='ENOENT')return fallback;throw e;}}
function scan(kind){const d=path.join(ROOT,kind,'nfl');if(!fs.existsSync(d))return [];return fs.readdirSync(d).filter(x=>x.endsWith('.json')).flatMap(x=>read(path.join(d,x),[]));}
function main(){const board=require('./matchup-board.cjs'),now=Date.now();for(const [map,off] of [[OFF,true],[DEF,false]])assert.deepEqual(Object.keys(board.tacticalWeightSnapshot({},'recYds',false,now,off).weights).sort(),Object.keys(map).sort(),'factor inventory drift');const reports=Object.fromEntries(Object.entries({...OFF,...DEF}).map(([f,n])=>[f,read(path.join(ROOT,n+'-audit.json'),null)]));const r=inspect({reports,boards:[...scan('predictions'),...scan('research-predictions')],results:[...scan('results'),...scan('research-results')],factorBoards:scan('factor-predictions'),factorResults:scan('factor-results'),snapshot:read(path.join(ROOT,'nfl-tactical-current.json'),{}),teamPredictions:(()=>{const dir=path.join(ROOT,'..','pick-audit','predictions','nfl');return fs.existsSync(dir)?fs.readdirSync(dir).filter(x=>x.endsWith('.json')).flatMap(x=>read(path.join(dir,x),[])):[]})(),now});fs.writeFileSync(path.join(ROOT,'unified-nfl-integration-audit.json'),JSON.stringify(r,null,2)+'\n');console.log(JSON.stringify({unifiedNflIntegration:r.summary,teamCoverage:r.teamCoverage}));}
if(require.main===module)main();
module.exports={inspect,effect,verifyTrace,historicalFeedback,teamPath,canonicalTeamRecord,productionReadiness,OFF,DEF};
