/* Shared publication and settlement of actual NFL/NBA player decisions.
 * Each capture is immutable. No full box scores or raw histories in this ledger.
 */
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),A=require('./pick-audit.cjs'),H=require('../dashboard/matchup-history.js'),N=require('../dashboard/nfl-player-picks.js'),B=require('../dashboard/basketball-picks.js'),D=require('../dashboard/basketball-data.js'),P=require('../dashboard/matchup-parlays.js'),V=require('../dashboard/matchup-board.js'),E=require('../dashboard/nfl-winner-evidence.js'),L=require('./postgame-learning.cjs');
const weekly=require('../dashboard/weekly-picks.js'),League=require('./league-matchups.cjs'),PF=require('../ai-core/production-forecast.js'),ST=require('../ai-core/sharp-money-v2.js');
const I=require('../ai-core/player-intelligence-v647.js'),IV=require('./player-intelligence-validation.cjs');
const W=require('./player-workload.cjs'),F=require('./defender-matchups.cjs'),RC=require('./roster-coverage.cjs');
const ROOT=path.join(__dirname,'../research-ledger'),DIR=path.join(ROOT,'matchup-decisions'),BASE='https://site.api.espn.com/apis/site/v2/sports/',WORKER='https://currentscy-picks-api.johnnybawmie.workers.dev',routes={nfl:'football/nfl',nba:'basketball/nba'},finite=Number.isFinite,ts=Date.parse;
const intelligencePath=path.join(DIR,'player-intelligence-v647-validation.json'),adaptivePath=path.join(DIR,'v647-performance.json'),AV=require('./v647-performance.cjs');
const file=(kind,sport,id)=>path.join(DIR,kind,sport,String(id)+'.json');
const read=(p,d)=>A.read(p,d),write=A.write,cache=new Map();
function get(url){if(!cache.has(url))cache.set(url,(async()=>{try{const r=await fetch(url,{signal:AbortSignal.timeout(12000),headers:{Accept:'application/json'}});return r.ok?await r.json():null}catch{return null}})());return cache.get(url)}
function verifiedSummary(g,j,final=false){const c=j?.header?.competitions?.[0],i=V.identity(g),v=V.identity({competitors:c?.competitors});return !!i&&!!v&&String(c.id||j.header?.id)===String(g.id)&&Math.abs(ts(c.date)-ts(g.date))<=15*60000&&v.awayId===i.awayId&&v.homeId===i.homeId&&(final?c.status?.type?.completed===true&&!/cancel|postpon|abandon|suspend|forfeit|no.contest/i.test([c.status.type.name,c.status.type.description,c.status.type.detail].join(' ')):c.status?.type?.state==='pre'&&c.status?.type?.completed!==true)}
// Archive newly collected participation and route recovery evidence for future
// validation. This is descriptive only and does not alter any scoring weight.
function recoveryEvidence(p,g,now){
 const e=p.tacticalEvidence,at=ts(e?.observedAt),kick=ts(g.date),id=String(p.playerId);
 if(!e?.own||!finite(at)||!finite(kick)||at>now||at>=kick||now-at>=72*3600000)return null;
 const q=e.own.skillParticipation?.[id],r=e.own.routeRecoveryReadiness?.[id],out={observedAt:e.observedAt,scope:'Historical snap and target context, not confirmed future participation or assignments'};
 if(q?.source==='PFR snap counts via nflverse'&&q.games===5&&q.recentGames===2&&q.priorGames===3&&Number.isInteger(q.totalSnaps)&&q.totalSnaps>=30&&[q.recentShare,q.priorShare,q.baselineShare].every(v=>finite(v)&&v>=0&&v<=1)&&Math.abs(q.baselineShare-(2*q.recentShare+3*q.priorShare)/5)<1e-9)
  out.snapShare={source:q.source,games:q.games,totalSnaps:q.totalSnaps,recentShare:q.recentShare,priorShare:q.priorShare,baselineShare:q.baselineShare};
 if(r&&['eligible','direct','fine','coarse','unsupported'].every(k=>Number.isInteger(r[k])&&r[k]>=0)&&r.eligible>0&&r.eligible===r.direct+r.fine+r.coarse+r.unsupported)
  out.routeContext={eligible:r.eligible,direct:r.direct,fine:r.fine,coarse:r.coarse,unsupported:r.unsupported};
 return out.snapShare||out.routeContext?out:null;
}
function archive(sport,g,ranked,now,meta={}){
 const i=V.identity(g);if(!i||!finite(now)||now>=ts(g.date))return null;
 const {intelligenceReport=null,intelligenceCandidates=null,intelligenceTeams=null,scriptContext=null,roleProductionReport=null,...savedMeta}=meta;
 const enabled=(meta.sportsOnly===true||meta.modelVersion==='matchup-sharp-money-research-v2'&&meta.researchOnly===true)&&meta.personnelVerified===true&&Array.isArray(intelligenceCandidates)&&intelligenceTeams instanceof Map;
 const pack=items=>items.map((p,rank)=>({...(enabled?{intelligence:ranked.dynamicParlay?.policy==='sharp-money-v2'&&Object.hasOwn(p,'intelligence')?p.intelligence:I.fromCandidate(sport,p,now,intelligenceReport,true)}:{}),key:P.key(p),rank:rank+1,playerId:String(p.playerId),teamId:String(p.teamId),name:p.name,position:p.position,role:P.roleLabel(p),...(p.roleEvidence?{roleEvidence:p.roleEvidence}:{}),metric:p.metric,line:p.line,direction:p.direction,label:p.label,hit:p.hit,sample:p.sample,recentHit:p.recentHit,recentSample:p.recentSample,confidence:p.confidence,context:p.context,...(sport==='nfl'&&p.teamForecastContext?{teamForecastContext:p.teamForecastContext}:{}),...(sport==='nfl'&&p.tacticalWeights?{defensiveAdaptive:{policy:'nfl-defensive-adaptive-v1',weights:p.tacticalWeights,evidence:p.tacticalWeightEvidence||{},adjustment:p.context?.tacticalAdjustment||0}}:{}),...(sport==='nfl'&&p.offensiveWeights?{offensiveAdaptive:{policy:'nfl-offensive-adaptive-v1',weights:p.offensiveWeights,evidence:p.offensiveWeightEvidence||{}},...p.context?.offensiveTrials}:{}),selectionQuality:p.selectionQuality||null,workloadExpectation:p.workloadExpectation||null,...(sport==='nfl'?{recoveryEvidence:recoveryEvidence(p,g,now)}:{}),defenderMatchup:p.defenderMatchup||null,coverageTrial:p.coverageTrial||null,qbTrial:p.qbTrial||null,pocketTrial:p.pocketTrial||null,runTrial:p.runTrial||null,schemeTrial:p.schemeTrial||null,targetAreaTrial:p.targetAreaTrial||null,targetAreaEvidence:p.targetAreaSignal||null,defensivePersonnel:p.defensivePersonnel||null,personnelTrial:p.personnelTrial||null,situationTrial:p.situationTrial||null,situationEvidence:p.situationSignal||null,coachingTrial:p.coachingTrial||null,coachingEvidence:p.coachingSignal||null,receivingTracking:p.receivingTracking||null,coverageTrends:p.coverageTrends||null,priorQbScheme:p.position==='QB'?p.tacticalEvidence?.own?.priorQbSchemeContext?.[String(p.playerId)]||null:null,runContact:p.runMatchupSignal?.contact||null,runScheme:p.runMatchupSignal?{scheme:p.runMatchupSignal.scheme||null,blocking:p.runMatchupSignal.blocking||null,runStop:p.runMatchupSignal.runStop||null}:null,frontMatchup:p.frontMatchup||null,lineupStatus:p.lineupStatus||'not confirmed',quote:p.quote?{...p.quote,updated:p.quote.updated||p.quote.updatedAt||null}:null,gap:p.gap,samePlayer:p.samePlayer,reason:P.summary(p).slice(0,16).map(x=>x.slice(0,350))}));
 const baseline=pack(ranked.legs),alt=ranked.shadow?.legs,candidate=Array.isArray(alt)&&alt.length===baseline.length&&baseline.length?pack(alt):null,activationId=candidate&&ranked.shadowActivationId||null,legs=activationId?candidate:baseline;
 const capturedAt=new Date(now).toISOString(),id=crypto.createHash('sha256').update([sport,g.id,g.date,capturedAt].join('|')).digest('hex').slice(0,32);
 const roleRows=enabled?W.roleRows(sport,g,intelligenceCandidates,legs,now,roleProductionReport):[];
 // A forward-qualified changed-role production estimate may inform the same
 // independent game script; it does not enter the selection pool or rankings.
 const roleProfiles=scriptContext?roleRows.filter(p=>p.roleProductionForecast&&p.scriptMargin===(p.teamId===scriptContext.awayId?scriptContext.score.margin:-scriptContext.score.margin)).map(p=>({playerId:p.playerId,teamId:p.teamId,name:p.name,metric:p.metric,mean:p.roleProduction.baselineMean,recent:p.roleProduction.recentMean,sample:p.roleProduction.sample,recentSample:5,projected:p.roleProductionForecast.expected,scriptMargin:p.scriptMargin,forecastKind:'qualified-role-production'})):[];
 const scriptProfiles=ranked.scriptPlayerProfiles&&roleProfiles.length?{...ranked.scriptPlayerProfiles,rows:[scriptContext.awayId,scriptContext.homeId].flatMap(id=>{const existing=ranked.scriptPlayerProfiles.rows.filter(p=>p.teamId===id),extra=roleProfiles.filter(p=>p.teamId===id&&!existing.some(x=>x.playerId===p.playerId&&x.metric===p.metric)).slice(0,2);return [...existing.slice(0,12-extra.length),...extra]})}:ranked.scriptPlayerProfiles;
 return {id,schemaVersion:1,modelVersion:ranked.dynamicParlay?'matchup-v4.2.26-dynamic-v1':'matchup-v4.2.26',sport,gameId:String(g.id),kickoff:g.date,capturedAt,...i,legs,dependencies:(activationId?ranked.shadow:ranked).dependencies||[],jointHistory:(activationId?ranked.shadow:ranked).jointHistory||null,dependencySummary:(activationId?ranked.shadow:ranked).dependencySummary||null,qualityRejected:ranked.qualityRejected||0,correlationRejected:ranked.correlationRejected||0,...(candidate?{selectionShadow:{policy:'stress-quality-1.05-v1',baselineKeys:baseline.map(x=>x.key),baselineLegs:baseline,candidateLegs:candidate,active:!!activationId,activationId}}:{}),selectionAudit:(activationId?ranked.shadow:ranked).selectionAudit||null,...((activationId?ranked.shadow:ranked).dynamicParlay?{dynamicParlay:(activationId?ranked.shadow:ranked).dynamicParlay}:{}),...(Array.isArray((activationId?ranked.shadow:ranked).higherThresholds)?{higherThresholds:(activationId?ranked.shadow:ranked).higherThresholds}:{}),correlationExclusions:ranked.correlationExclusions||[],unpriced:ranked.unpriced||0,research:(ranked.research||[]).map(p=>({name:p.name,label:p.label,confidence:p.confidence,...(p.marketStatus?{marketStatus:p.marketStatus}:{})})),...(enabled?{intelligenceVersion:I.VERSION,playerIntelligenceResearch:[...new Map([...advancedResearch(sport,g,intelligenceCandidates,intelligenceTeams,legs,now,intelligenceReport),...roleRows,...(ranked.scriptResearchRows||[]).filter(x=>!legs.some(p=>p.key===x.key))].map(x=>[x.key,x])).values()]}:{}),...(enabled&&ST.validScriptTiers(ranked.scriptTiers,scriptContext,now)?{scriptContext,scriptTiers:ranked.scriptTiers,...(scriptProfiles?{scriptPlayerProfiles:scriptProfiles}:{})}:{}),...savedMeta};
}
// Additional verified, non-card player categories. One row per team and metric,
// chosen on evidence completeness, not on the most flattering probability.
function advancedResearch(sport,g,candidates,teams,legs,now,report){
 const metrics=sport==='nfl'?{QB:['passAtt','passTD'],RB:['rushAtt','rushTD','targets','recTD'],FB:['rushAtt','rushTD','targets','recTD'],WR:['targets','recTD'],TE:['targets','recTD']}:{all:['stl','blk','fga','fta','threeAtt','turnovers']};
 const used=new Set(legs.map(p=>p.key)),players=new Map(),best=new Map();
 for(const p of candidates){const id=String(p.teamId)+'|'+String(p.playerId);if(!players.has(id)&&!p.questionable&&!p.questionableThisWeek&&!p.promoted&&!p.matchupInputs?.roleChanged&&p.matchupInputs?.available===true)players.set(id,p)}
 for(const p of players.values())for(const metric of metrics[sport==='nfl'?p.position:'all']||[]){
  const line=I.METRICS[sport][metric][0],x=I.fromTeam(sport,{...p,direction:'over'},metric,line,teams.get(String(p.teamId)),now,report,true);
  if(!x)continue;const key=[String(g.id),p.playerId,metric,line,'over'].join(':'),group=String(p.teamId)+'|'+metric,old=best.get(group);
  if(used.has(key))continue;
  const row={key,playerId:String(p.playerId),teamId:String(p.teamId),name:p.name,position:p.position,metric,line,direction:'over',label:line+'+ '+({passTD:'passing touchdowns',rushTD:'rushing touchdowns',recTD:'receiving touchdowns',passAtt:'pass attempts',rushAtt:'carries',targets:'targets',turnovers:'turnovers',stl:'steals',blk:'blocks',fga:'field goal attempts',fta:'free throw attempts',threeAtt:'three-point attempts'}[metric]||metric),intelligence:x};
  if(!old||x.sample>old.intelligence.sample||x.sample===old.intelligence.sample&&row.playerId.localeCompare(old.playerId)<0)best.set(group,row);
 }
 return [...best.values()].sort((a,b)=>a.teamId.localeCompare(b.teamId)||a.metric.localeCompare(b.metric)).slice(0,24);
}
// Keep supplemental evidence outside the public parlay and checkpoint ledgers.
function archiveFactorResearch(g,legs,now,meta){
 if(!legs.length||legs.length>8||meta?.personnelVerified!==true||meta?.researchOnly!==true||V.researchStage(g.date,now)!==meta.researchStage)return null;
 const b=archive('nfl',g,{legs:legs.map(p=>({...p,quote:null})),research:[]},now,{...meta,modelVersion:'nfl-factor-research-v1',factorResearchPolicy:'nfl-factor-research-v1'});
 if(!b||!b.legs.every(p=>p.selectionQuality?.passed===true&&p.quote===null&&[b.awayId,b.homeId].includes(p.teamId)))return null;
 b.id=crypto.createHash('sha256').update(b.id+'|factor-research-v1').digest('hex').slice(0,32);
 return b;
}
const GR=require('./matchup-grade-reconcile.cjs');
function saveGrade(dest,row){const rows=read(dest,[]),i=rows.findIndex(x=>x.id===row.id);if(i<0)rows.push(row);else rows[i]=GR.merge(rows[i],row);write(dest,rows);}
// Suppress exact equivalent public snapshots only inside a short overlap
// window. No changes to quotes, evidence, probability captures, stage or model
// version are ignored. Never discard the first capture or extend its freshness.
function redundantCapture(rows,b,now){
 if(!b||b.researchOnly||!Number.isFinite(now)||!Number.isFinite(ts(b.capturedAt))||ts(b.capturedAt)>now||ts(b.capturedAt)>=ts(b.kickoff))return false;
 const signature=x=>{const {id,capturedAt,...rest}=x;return JSON.stringify(rest,function(k,v){return k==='capturedAt'&&(this?.version===I.VERSION||this?.policy==='sharp-money-v2')?undefined:v})};
 const key=signature(b);
 return (rows||[]).some(x=>x&&!x.researchOnly&&x.sport===b.sport&&x.gameId===b.gameId&&x.kickoff===b.kickoff&&Number.isFinite(ts(x.capturedAt))&&ts(x.capturedAt)<=ts(b.capturedAt)&&ts(b.capturedAt)-ts(x.capturedAt)<20*60000&&now-ts(x.capturedAt)<20*60000&&signature(x)===key);
}
function append(dest,row){const rows=read(dest,[]);if(rows.some(x=>x.id===row.id))return false;if(dest.includes(path.sep+'predictions'+path.sep)&&redundantCapture(rows,row,Date.now()))return false;rows.push(row);write(dest,rows);return true}
// Use the same frozen canonical team score for ranked and non-ranked games.
function canonicalFootballForecast(g,now=Date.now(),records=null){
 const i=V.identity(g),kick=ts(g.date);if(!i||!finite(kick)||now>=kick)return null;
 const rows=records||read(path.join(A.root,'predictions','nfl',A.dateKey(g.date)+'.json'),[]);
 const {canonicalTeamRecord}=require('./unified-nfl-integration-audit.cjs'),seen=new Map(),conflicts=new Set();
 for(const p of rows){if(!p?.id)continue;const serialized=JSON.stringify(p);if(seen.has(p.id)&&seen.get(p.id)!==serialized)conflicts.add(p.id);else seen.set(p.id,serialized);}
 for(const p of rows.filter(p=>p?.scope==='nfl'&&['matchup','tactical_trial'].includes(p.kind)&&String(p.gameId)===String(g.id)&&ts(p.kickoff)===kick&&finite(ts(p.capturedAt))&&ts(p.capturedAt)<=now&&ts(p.capturedAt)<kick).sort((a,b)=>ts(b.capturedAt)-ts(a.capturedAt)||String(a.id).localeCompare(String(b.id)))){
  const a=p.sides?.find(s=>s.side==='away'),h=p.sides?.find(s=>s.side==='home'),q=p.scoreIntegrity?.hybrid;
  if(conflicts.has(p.id)||String(a?.id)!==String(i.awayId)||String(h?.id)!==String(i.homeId)||!canonicalTeamRecord(p))continue;
  return {awayScore:q.combined.away,homeScore:q.combined.home,modelVersion:p.modelVersion,teamForecastContext:{policy:q.policy,predictionId:p.id,gameId:String(g.id),kickoff:g.date,capturedAt:p.capturedAt,awayId:i.awayId,homeId:i.homeId,awayScore:q.combined.away,homeScore:q.combined.home,pairWeight:q.pairWeight?.selected||null}};
 }return null;
}
function forecast(sport,g){const dir=path.join(ROOT,sport==='nfl'?'weekly/nfl':'daily/nba');if(!fs.existsSync(dir))return null;for(const name of fs.readdirSync(dir).filter(x=>x.endsWith('.json')).sort().reverse().slice(0,4)){const board=read(path.join(dir,name),{}),e=board.entries?.find(x=>String(x.id)===String(g.id)&&ts(x.date)===ts(g.date));if(e?.forecast&&ts(e.capturedAt||board.observedAt)<ts(g.date))return e.forecast}return null}
// A non-Top-5 NBA matchup still has a canonical individual pregame forecast.
// Use the same exact identity and original/revision precedence as the public page.
function canonicalBasketballForecast(g,now=Date.now(),records=null,boardForecast=null){
 const i=PF.identity(g),kick=ts(g.date);if(!i||!finite(kick)||now>=kick)return null;
 const rows=records||read(path.join(A.root,'predictions','nba',A.dateKey(g.date)+'.json'),[]);
 const convert=x=>({awayScore:x.projected[i.awayId],homeScore:x.projected[i.homeId],winner:x.winner,winnerId:x.winnerId,rankScore:x.rankScore,modelVersion:x.modelVersion,productionFixture:PF.fixtureKey('nba',g),archived:true,kind:x.kind,capturedAt:x.capturedAt,analysisRevision:x.analysisRevision,comparison:x.comparison});
 const valid=kinds=>PF.archiveRows('nba',g,rows,now,kinds).filter(x=>Number.isSafeInteger(x.projected?.[i.awayId])&&Number.isSafeInteger(x.projected?.[i.homeId])&&x.projected[i.awayId]>=0&&x.projected[i.homeId]>=0).map(convert).filter(x=>PF.scoreScript('nba',g,x));
 const originals=valid(['top','matchup']);
 const original=originals.sort((a,b)=>Number(b.kind==='top')-Number(a.kind==='top')||ts(a.capturedAt)-ts(b.capturedAt))[0]||null;
 const revised=valid(['analysis']).filter(x=>x.analysisRevision===PF.ANALYSIS_REVISION).sort((a,b)=>ts(b.capturedAt)-ts(a.capturedAt))[0]||null;
 return PF.presentation('nba',g,{archive:boardForecast||original,revised,now});
}
function contextForecast(g,now=Date.now(),cache=null){
 const R=require('./nfl-tactical-refresh.cjs'),row=(cache||R.load()).games?.[String(g.id)],q=row?.scoreContext;
 if(!R.valid(g,row,now)||q?.method!=='verified-recent-team-score-context-v1'||q.contextOnly!==true||![q.awayScore,q.homeScore].every(v=>finite(v)&&v>=0)||!['away','home'].every(k=>Number.isInteger(q.comparison?.[k]?.sample)&&q.comparison[k].sample>=3))return null;
 return {...q,observedAt:row.observedAt};
}
function tactical(g,now=Date.now()){
 const refresh=require('./nfl-tactical-refresh.cjs'),cache=refresh.load(),current=cache.games?.[String(g.id)],choices=[];
 if(refresh.valid(g,current,now))choices.push({playerTactics:current.playerTactics,observedAt:current.observedAt,authorizedRouteReady:refresh.authorizedRouteReady(cache,g,current,now)});
 const dir=path.join(ROOT,'nfl-winner-evidence');
 if(fs.existsSync(dir))for(const name of fs.readdirSync(dir).filter(x=>x.endsWith('.json')).sort().reverse().slice(0,3)){
  const ev=read(path.join(dir,name),{}).games?.[String(g.id)],a=ev?.advanced,t=ts(a?.observedAt);
  if(E.valid(g,ev,now)&&finite(t)&&t<=now&&now-t<72*3600000&&t<ts(g.date)&&a.playerTactics?.away&&a.playerTactics?.home)choices.push(a)
 }
 const a=choices.sort((x,y)=>ts(y.observedAt)-ts(x.observedAt))[0];
 return a?{...a.playerTactics,observedAt:a.observedAt,authorizedRouteReady:a.authorizedRouteReady===true}:null
}
// Only the verified, available effective QB1 may supply receiver preference evidence.
function qbSignal(p,own,evidence){
 if(!['WR','TE','RB','FB'].includes(p.position)||!['recYds','receptions'].includes(p.metric)||!own?.reported||!own.depthVerified)return null;
 const depth=own.depth||[],qbs=depth.filter(d=>d.pos==='QB'&&d.id&&F.allowed(d,own.players||[])).filter(d=>{const role=N.gameRole(depth,own,d);return role.effective===1&&!role.unverifiedAbove});
 if(qbs.length!==1)return null;
 const qbId=String(qbs[0].id),signal=evidence?.own?.qbMatchupSignals?.[qbId],receiver=signal?.receivers?.[String(p.playerId)];
 if(!receiver)return null;
 const {receivers,...summary}=signal;
 return {...summary,...receiver,qbId,evidenceObservedAt:evidence.observedAt||null};
}
function pocketSignal(p,own,evidence){
 if(p.position!=='QB'||!['passYds','passCmp'].includes(p.metric)||!own?.reported||!own.depthVerified)return null;
 const depth=own.depth||[],qbs=depth.filter(d=>d.pos==='QB'&&d.id&&F.allowed(d,own.players||[])).filter(d=>{const role=N.gameRole(depth,own,d);return role.effective===1&&!role.unverifiedAbove});
 if(qbs.length!==1||String(qbs[0].id)!==String(p.playerId))return null;
 const q=evidence?.own?.pocketMatchupSignals?.[String(p.playerId)],metric=q?.metrics?.[p.metric];if(!metric)return null;
 const {metrics,...summary}=q;return {...summary,...metric,evidenceObservedAt:evidence.observedAt||null};
}
function runSignal(p,own,evidence){
 if(!['RB','FB'].includes(p.position)||p.metric!=='rushYds'||!own?.reported||!own.depthVerified)return null;
 const player=(own.depth||[]).find(d=>String(d.id)===String(p.playerId)&&['RB','FB'].includes(d.pos));
 if(!player||!F.allowed(player,own.players||[]))return null;
 const q=evidence?.own?.runMatchupSignals?.[String(p.playerId)];
 const contact=evidence?.own?.runnerContactProfiles?.[String(p.playerId)]||null;
 const scheme=evidence?.own?.schemeContext?.['NFL Next Gen Trends']||null,blocking=evidence?.own?.schemeContext?.['ESPN Analytics']||null,runStop=evidence?.opponent?.schemeContext?.['ESPN Analytics']||null;
 return q||contact||scheme||blocking||runStop?{...(q||{}),contact,scheme,blocking,runStop,evidenceObservedAt:evidence.observedAt||null}:null;
}
function hybridRouteSignal(p,own,evidence,authorized=false){
 if(authorized&&(evidence?.authorizedRouteReady!==true||(process.env.NFL_FULL_ROUTE_ENABLED!=='true'&&!process.env.NFL_FULL_ROUTE_EXPORT&&!(process.env.NFL_FULL_ROUTE_URL&&process.env.NFL_FULL_ROUTE_TOKEN))))return null;
 if(!own?.reported||!own.depthVerified||!['passYds','passCmp','recYds','receptions'].includes(p.metric))return null;
 const depth=own.depth||[],qbs=depth.filter(d=>d.pos==='QB'&&d.id&&F.allowed(d,own.players||[])).filter(d=>{const role=N.gameRole(depth,own,d);return role.effective===1&&!role.unverifiedAbove});
 if(qbs.length!==1||!depth.some(d=>String(d.id)===String(p.playerId)&&F.allowed(d,own.players||[])))return null;
 const q=(authorized?evidence?.own?.authorizedRouteConcepts:evidence?.own?.hybridRouteFamilies)?.[String(p.playerId)]?.[p.metric];
 return q&&String(q.qbId)===String(qbs[0].id)&&(authorized||q.team===evidence.own.team)?{...q,evidenceObservedAt:evidence.observedAt}:null;
}
function schemeSignal(p,own,evidence){
 const qbMetric=p.position==='QB'&&['passYds','passCmp'].includes(p.metric),recMetric=['WR','TE','RB','FB'].includes(p.position)&&['recYds','receptions'].includes(p.metric);
 if((!qbMetric&&!recMetric)||!own?.reported||!own.depthVerified||!evidence?.own)return null;
 const depth=own.depth||[],qbs=depth.filter(d=>d.pos==='QB'&&d.id&&F.allowed(d,own.players||[])).filter(d=>{const role=N.gameRole(depth,own,d);return role.effective===1&&!role.unverifiedAbove});
 if(qbs.length!==1||qbMetric&&String(qbs[0].id)!==String(p.playerId))return null;
 if(recMetric&&!depth.some(d=>String(d.id)===String(p.playerId)&&F.allowed(d,own.players||[])))return null;
 const qbId=String(qbs[0].id),q=evidence.own.coverageSchemeSignals?.[qbId],metric=q?.players?.[String(p.playerId)]?.[p.metric];
 if(!metric)return null;
 const {players,...rest}=q;return {...rest,...metric,qbId,evidenceObservedAt:evidence.observedAt||null};
}
function targetAreaSignal(p,own,evidence){
 if(!['WR','TE','RB','FB'].includes(p.position)||!['recYds','receptions'].includes(p.metric)||!own?.reported||!own.depthVerified)return null;
 const depth=own.depth||[],qbs=depth.filter(d=>d.pos==='QB'&&d.id&&F.allowed(d,own.players||[])).filter(d=>{const role=N.gameRole(depth,own,d);return role.effective===1&&!role.unverifiedAbove});
 if(qbs.length!==1||!depth.some(d=>String(d.id)===String(p.playerId)&&F.allowed(d,own.players||[])))return null;
 const qbId=String(qbs[0].id),q=evidence?.own?.targetAreaSignals?.[qbId]?.[String(p.playerId)];
 if(!q)return null;
 const {metrics,...rest}=q;
 return {...rest,...(metrics?.[p.metric]||{}),qbId,evidenceObservedAt:evidence.observedAt||null};
}
function situationSignal(p,own,evidence){
 if(!['passYds','passCmp','recYds','receptions','rushYds'].includes(p.metric)||!own?.reported||!own.depthVerified||!evidence?.own||!evidence?.opponent)return null;
 const depth=own.depth||[],player=depth.find(d=>String(d.id)===String(p.playerId)&&F.allowed(d,own.players||[]));
 if(!player)return null;
 if(['passYds','passCmp'].includes(p.metric)){const role=N.gameRole(depth,own,player);if(player.pos!=='QB'||role.effective!==1||role.unverifiedAbove)return null;}
 const q=evidence.own.situationalMatchupSignals?.[String(p.playerId)]?.[p.metric]||null;
 const all=evidence.opponent.situationalDefense||{},keys=['thirdDown','thirdShort','thirdMedium','thirdLong','fourthDown','redZone','goalLine','twoMinuteFirstHalf','twoMinuteSecondHalf','finalFiveMinutes','closeFinalTwoMinutes','offenseTrailing','offenseLeading','oneScoreOrTied'];
 const context=Object.fromEntries(keys.filter(k=>all[k]).map(k=>{const v=all[k];return [k,{plays:v.plays,games:v.games,efficiency:v[p.metric]||null,firstDown:v.firstDown||null,offensiveTd:v.offensiveTd||null,epa:v.epa||null,success:v.success||null,box:v.box||null,blitz:v.blitz||null,sackRate:v.sackRate||null}]}));
 return q||Object.keys(context).length?{...(q||{}),context,redZoneDrives:evidence.opponent.redZoneDrives||null,evidenceObservedAt:evidence.observedAt||null}:null;
}
function coachingSignal(p,own,evidence){
 if(!['passYds','passCmp','recYds','receptions','rushYds'].includes(p.metric)||!own?.reported||!own.depthVerified||!evidence?.opponent)return null;
 const player=(own.depth||[]).find(d=>String(d.id)===String(p.playerId)&&F.allowed(d,own.players||[]));if(!player)return null;
 if(['passYds','passCmp'].includes(p.metric)){const role=N.gameRole(own.depth,own,player);if(player.pos!=='QB'||role.effective!==1||role.unverifiedAbove)return null;}
 const c=evidence.opponent.coachingAdjustments;if(!c||c.games<3)return null;
 const rate=evidence.own?.offensiveTendencies?.dropbackRate;
 const style=rate?.n>=30&&finite(rate.value)?rate.value>=.65?'passHeavy':rate.value<=.45?'runHeavy':'balanced':null;
 const {opponentStyles,...defense}=c;
 return {defense,offenseStyle:style,styleEvidence:style?opponentStyles?.[style]||null:null,evidenceObservedAt:evidence.observedAt||null};
}
async function personnel(g,t,summary){
 const base=BASE+routes.nfl+'/',id=String(t.id),[d,inj,w]=await Promise.all([get(base+'teams/'+id+'/depthcharts'),get(base+'teams/'+id+'/injuries'),get(WORKER+'/nfl-week-personnel?event='+g.id+'&team='+id)]);
 const a=V.injuryRows(inj,id,true),b=V.injuryRows(summary,id),official=V.official(g,t.abbreviation),worker=w?.ok&&String(w.gameId)===String(g.id)&&String(w.teamId)===id&&finite(ts(w.fetchedAt))&&Date.now()-ts(w.fetchedAt)<60*60000&&ts(w.fetchedAt)<=Date.now()?w:null;
 const depth=N.depthRoles(d);if(!depth.length&&worker?.depthVerified)depth.push(...(worker.depth||[]));
 return {id,depth,depthVerified:depth.length>0,reported:a.checked||b.checked,players:V.merge(worker?.players||[],a.rows,b.rows,F.inactive(summary,id),official),defensiveDepth:F.depth(d),starters:F.lineup(summary,id),statusFetchedAt:new Date().toISOString()};
}
const TACTICAL_AUDITS={"coverageTrial":"coverage-shadow-audit","qbTrial":"qb-shadow-audit","pocketTrial":"pocket-shadow-audit","runTrial":"run-defense-shadow-audit","schemeTrial":"coverage-scheme-shadow-audit","targetAreaTrial":"target-area-shadow-audit","personnelTrial":"defensive-personnel-shadow-audit","situationTrial":"situational-defense-shadow-audit","coachingTrial":"coaching-adjustments-shadow-audit"},TACTICAL_POLICIES={"coverageTrial":"coverage-residual-shadow-v1","qbTrial":"qb-target-mix-shadow-v1","pocketTrial":"pass-protection-shadow-v1","runTrial":"run-defense-shadow-v1","schemeTrial":"coverage-scheme-shadow-v1","targetAreaTrial":"target-area-shadow-v1","personnelTrial":"defensive-personnel-shadow-v1","situationTrial":"situational-defense-shadow-v1","coachingTrial":"coaching-adjustments-shadow-v1"};
const OFFENSIVE_AUDITS={offensiveWorkloadTrial:'offensive-workload-audit',offensiveScriptTrial:'offensive-script-audit',offensiveQbEfficiencyTrial:'offensive-qb-efficiency-audit',offensiveRbEfficiencyTrial:'offensive-rb-efficiency-audit',offensiveWrEfficiencyTrial:'offensive-wr-efficiency-audit',offensiveWrShareTrial:'offensive-wr-share-audit',offensiveTeEfficiencyTrial:'offensive-te-efficiency-audit',offensiveTeShareTrial:'offensive-te-share-audit',offensiveTeParticipationTrial:'offensive-te-participation-audit',offensiveTeHistoricalRoleTrial:'offensive-te-historical-role-audit',offensiveLinePassTrial:'offensive-line-pass-audit',offensiveLineRunTrial:'offensive-line-run-audit',offensiveSchemeTrial:'offensive-scheme-audit',offensiveRouteFamilyTrial:'offensive-route-family-audit',offensiveFullRouteTrial:'offensive-full-route-audit'},OFFENSIVE_POLICIES={offensiveWorkloadTrial:'nfl-offensive-workload-v1',offensiveScriptTrial:'nfl-offensive-script-v1',offensiveQbEfficiencyTrial:'nfl-offensive-qb-efficiency-v1',offensiveRbEfficiencyTrial:'nfl-offensive-rb-efficiency-v1',offensiveWrEfficiencyTrial:'nfl-offensive-wr-efficiency-v1',offensiveWrShareTrial:'nfl-offensive-wr-share-v1',offensiveTeEfficiencyTrial:'nfl-offensive-te-efficiency-v1',offensiveTeShareTrial:'nfl-offensive-te-share-v1',offensiveTeParticipationTrial:'nfl-offensive-te-participation-v1',offensiveTeHistoricalRoleTrial:'nfl-offensive-te-historical-role-v1',offensiveLinePassTrial:'nfl-offensive-line-pass-v1',offensiveLineRunTrial:'nfl-offensive-line-run-v1',offensiveSchemeTrial:'nfl-offensive-scheme-v1',offensiveRouteFamilyTrial:'nfl-offensive-route-family-v1',offensiveFullRouteTrial:'nfl-offensive-full-route-v1'};
function tacticalWeight(report,field,metric,researchOnly,now=Date.now()){
 if(report?.policy!==(TACTICAL_POLICIES[field]||OFFENSIVE_POLICIES[field])||!finite(ts(report.generatedAt))||ts(report.generatedAt)>now)return 1;
 const g=report.groups?.[(researchOnly?'research':'priced')+'|'+metric],r=g?.feedback||g;
 if(!r||!finite(r.games)||r.games<=0||!finite(r.gameWeightedDelta)||!finite(r.baselineMAE)||r.baselineMAE<0)return 1;
 const strength=Math.max(-1,Math.min(1,-r.gameWeightedDelta/Math.max(r.baselineMAE,1e-6)));
 const latest=ts(r.latest?.observedAt),generated=ts(report.generatedAt),observed=finite(latest)?latest:generated;
 if(observed>now||observed>generated)return 1;
 const recency=2**(-(now-observed)/(45*86400000));
 return 1+.75*strength*r.games/(r.games+10)*recency;
}
// Phase 10: trace the exact nine weights used by each immutable NFL forecast.
function tacticalWeightSnapshot(reports,metric,researchOnly,now=Date.now(),offensive=false){
 const weights={},evidence={},mode=researchOnly?'research':'priced';
 for(const field of Object.keys(offensive?OFFENSIVE_AUDITS:TACTICAL_AUDITS)){
  const report=reports?.[field],valid=report?.policy===(TACTICAL_POLICIES[field]||OFFENSIVE_POLICIES[field])&&finite(ts(report.generatedAt))&&ts(report.generatedAt)<=now;
  const group=valid?report.groups?.[mode+'|'+metric]:null,r=group?.feedback||group;
  const usable=!!r&&finite(r.games)&&r.games>0&&finite(r.gameWeightedDelta)&&finite(r.baselineMAE)&&r.baselineMAE>=0;
  weights[field]=tacticalWeight(report,field,metric,researchOnly,now);
  evidence[field]={games:usable?r.games:0,method:usable?(r.method||'nominal paired'):'initial weight',generatedAt:valid?report.generatedAt:null,...(usable&&r.latest?{feedbackBoardId:r.latest.boardId,feedbackGameId:r.latest.gameId,feedbackObservedAt:r.latest.observedAt}:{})};
 }
 return {policy:offensive?'nfl-offensive-adaptive-v1':'nfl-defensive-adaptive-v1',mode,metric,weights,evidence};
}
function coachingWeight(report,metric,researchOnly,now=Date.now()){return tacticalWeight(report,'coachingTrial',metric,researchOnly,now);}
async function generate(sport,g,charting={status:'not_configured',rows:[]},researchOnly=false,onLeaguePool=null){
 const now=Date.now(),hist=read(path.join(ROOT,'matchup-history',sport,g.id+'.json'),null);
 if(!H.valid(hist,sport,g,now))return null;
 const sum=await get(BASE+routes[sport]+'/summary?event='+g.id);if(!verifiedSummary(g,sum))return null;
 const sides=H.sides(g),pred=(sport==='nfl'?canonicalFootballForecast(g,now):canonicalBasketballForecast(g,now,null,forecast(sport,g)))||forecast(sport,g)||(sport==='nfl'?contextForecast(g,now):null),fixture=D.fixtureFromGame(g,pred),scriptContext=PF.scoreScript(sport,g,pred),teams=new Map(hist.teams.map(x=>[String(x.id),x]));
 let candidates=[],personnelVerified=false,rosterReports={};
 const rosters=new Map(await Promise.all([sides.away,sides.home].map(async t=>{const id=String(t.id);return [id,RC.parseRoster(await get(BASE+routes[sport]+'/teams/'+encodeURIComponent(id)+'/roster'),id)]})));
 if(sport==='nfl'){
  const ps=await Promise.all([sides.away,sides.home].map(t=>personnel(g,t,sum)));
  personnelVerified=ps.every(x=>x.reported&&x.depthVerified);const provider=require('./football-v47-client.cjs').load(g,now),R=require('../ai-core/nfl-replacement-impact.js'),impact={};
  for(const [i,side] of ['away','home'].entries()){const p=ps[i],team=teams.get(String(p.id));const r=R.build({depth:p.depth,reported:p.players,provider:provider?.sides?.[side],games:team?.games||[],now:Date.now(),kickoff:g.date,checked:p.reported&&p.depthVerified});impact[side]=r;
   // Positive matched status is conservative; a conflicting report never elevates a replacement.
   for(const [id,v] of Object.entries(r.availability||{})){if(!['out','uncertain'].includes(v.status))continue;const d=p.depth.find(x=>String(x.id)===id);if(d)p.players.push({id,name:d.name,status:v.status==='out'?'Out':'Questionable',questionableThisWeek:v.status==='uncertain'});}
  }
  rosterReports=Object.fromEntries(ps.map(x=>[x.id,x.players]));
  const ev=tactical(g),pairFeedback=read(path.join(DIR,'football-player-pair-feedback.json'),null),tacticalAudits=Object.fromEntries(Object.entries({...TACTICAL_AUDITS,...OFFENSIVE_AUDITS}).map(([k,v])=>[k,read(path.join(DIR,v+'.json'),null)]));
  if(personnelVerified)candidates=League.nflCandidates({fixtures:[fixture],teams,personnel:{[g.id]:{teams:ps}},now:Date.now(),matchupOnly:true},!!onLeaguePool,!!scriptContext).map(p=>{const s=String(p.teamId)===fixture.awayId?'away':'home';const evidence=ev?{own:ev[s],opponent:ev[s==='away'?'home':'away'],observedAt:ev.observedAt,authorizedRouteReady:ev.authorizedRouteReady===true}:null,own=ps.find(x=>x.id===String(p.teamId)),opp=ps.find(x=>x.id!==String(p.teamId));const replacement=R.playerImpact(impact[s],p.playerId,p.metric,g.date,Date.now());return {...p,replacementImpact:replacement,replacementEvaluatedAt:Date.now(),matchupInputs:{...p.matchupInputs,roleChanged:p.matchupInputs?.roleChanged===true&&!(replacement&&p.promoted&&p.roleEvidence?.trend==='stable'&&!p.roleEvidence?.lineup?.changed&&!Object.values(p.roleEvidence?.trends||{}).some(x=>['expanding','declining'].includes(x.trend)))},pairWeightMode:researchOnly?'research':'priced',pairWeightAt:now,pairWeightPolicy:pairFeedback?.policies?.['nfl-player:'+(researchOnly?'research':'priced')+':'+p.metric]||null,teamForecastContext:pred?.teamForecastContext||null,tacticalEvidence:evidence,offensiveLine:F.offensiveLine(own,evidence&&!(process.env.NFL_FULL_ROUTE_ENABLED==='true'||process.env.NFL_FULL_ROUTE_EXPORT||process.env.NFL_FULL_ROUTE_URL&&process.env.NFL_FULL_ROUTE_TOKEN)?{...evidence,own:{...evidence.own,authorizedBlocking:null}}:evidence,Date.now(),g.date),qbMatchupSignal:qbSignal(p,own,evidence),pocketMatchupSignal:pocketSignal(p,own,evidence),runMatchupSignal:runSignal(p,own,evidence),schemeMatchupSignal:schemeSignal(p,own,evidence),hybridRouteSignal:hybridRouteSignal(p,own,evidence),authorizedRouteSignal:hybridRouteSignal(p,own,evidence,true),targetAreaSignal:targetAreaSignal(p,own,evidence),defensivePersonnel:F.personnelImpact(p,opp,evidence,Date.now(),g.date),situationSignal:situationSignal(p,own,evidence),coachingSignal:coachingSignal(p,own,evidence),tacticalWeights:tacticalWeightSnapshot(tacticalAudits,p.metric,researchOnly,now).weights,tacticalWeightEvidence:tacticalWeightSnapshot(tacticalAudits,p.metric,researchOnly,now).evidence,offensiveWeights:tacticalWeightSnapshot(tacticalAudits,p.metric,researchOnly,now,true).weights,offensiveWeightEvidence:tacticalWeightSnapshot(tacticalAudits,p.metric,researchOnly,now,true).evidence,receivingTracking:['recYds','receptions'].includes(p.metric)?evidence?.own?.receivingTracking?.[String(p.playerId)]||null:null,coverageTrends:['passYds','passCmp','recYds','receptions'].includes(p.metric)?evidence?.opponent?.coverageTrends||null:null,frontMatchup:p.position==='QB'||p.metric==='rushYds'?F.frontMatchup(own,opp,evidence):null,defenderMatchup:F.projected(p,own,opp,evidence,charting.rows.filter(x=>ts(x.observedAt)<ts(g.date))),lineupStatus:own?.starters.includes(String(p.playerId))?'reported starter':'depth chart verified; starter not confirmed'}});
  // A fresh independently matched positive injury designation may withhold a pick; absence never means healthy.
  candidates=candidates.filter(p=>{const side=String(p.teamId)===fixture.awayId?'away':'home';return !['out','uncertain'].includes(impact[side]?.availability?.[String(p.playerId)]?.status)&&!provider?.sides?.[side]?.riskyStarterIds.includes(String(p.playerId));});
 }else{
  const ps=await Promise.all([sides.away,sides.home].map(async t=>{const id=String(t.id),a=V.injuryRows(sum,id),b=V.injuryRows(await get(BASE+routes.nba+'/teams/'+id+'/injuries'),id,true);return {checked:a.checked||b.checked,rows:[...a.rows,...b.rows,...F.inactive(sum,id)].map(x=>({...x,teamId:id}))}}));
  personnelVerified=ps.every(x=>x.checked);
  rosterReports=Object.fromEntries([sides.away,sides.home].map((t,i)=>[String(t.id),ps[i].rows]));
  if(personnelVerified)candidates=B.select({sport,fixtures:[fixture],teams,injuries:{[g.id]:ps.flatMap(x=>x.rows)},injuryChecked:{[g.id]:true},markets:[],now:Date.now(),matchupOnly:true,scriptLadder:!!scriptContext}).pool;
  // Keep the stronger availability designation even if another source returned an innocuous status.
  candidates=candidates.filter(p=>!ps.flatMap(x=>x.rows).some(x=>x.teamId===String(p.teamId)&&(x.id?String(x.id)===String(p.playerId):x.name.toLowerCase()===p.name.toLowerCase())&&(B.unavailable(x.status)||B.questionable(x.status)||/limited|did not practice/i.test(x.status))));
 }
 // A current exact-ID roster listing marked non-active cannot supply a prop.
 candidates=candidates.filter(p=>{const roster=rosters.get(String(p.teamId)),row=roster?.find(r=>r.id===String(p.playerId));return row?!['not active','status conflict'].includes(row.status):sport==='nfl'||!roster});
 candidates=candidates.map(p=>({...p,workloadExpectation:W.expected(p,teams.get(String(p.teamId))),lineupStatus:p.lineupStatus||(F.lineup(sum,p.teamId).includes(String(p.playerId))?'reported starter':'starter not confirmed')}));
 if(researchOnly){
  const at=Date.now(),stage=V.researchStage(g.date,at);
  if(!stage||!personnelVerified)return null;
  const intelligenceReport=read(intelligencePath,null),adaptiveReport=read(adaptivePath,null);
  const ranked=P.rank({sport,gameId:g.id,fixture,candidates,scriptContext,sharpV2:true,now:at,intelligenceReport,jointValidation:adaptiveReport?.joint,adaptiveReport,pricedOnly:false,qualityGate:true,dynamicPolicy:true,conservativePolicy:true,sharpPolicy:true,factorResearch:sport==='nfl'});
  if(!ranked.legs.length&&!ranked.scriptTiers?.tiers.some(t=>t.legs.length))return null;
  const rosterCoverage=RC.rosterCoverage({sport,fixture,teams,rosters,reports:rosterReports,candidates,ranked,now:at});
  const meta={modelVersion:'matchup-sharp-money-research-v2',researchOnly:true,selectionValidation:'independent-selection-v1',researchStage:stage,personnelVerified,quotesAvailable:false,coverageConnector:charting.status,historyObservedAt:hist.generatedAt,gameScriptSource:pred?.teamForecastContext?'canonical frozen football team forecast':pred?.contextOnly?'verified recent team-score context (not weekly winner forecast)':pred?'archived team matchup forecast':'not available',...(pred?.contextOnly?{gameScriptContext:pred}:{})};const b=archive(sport,g,ranked,at,{...meta,rosterCoverage,scriptContext,intelligenceReport,roleProductionReport:adaptiveReport?.roleProduction,intelligenceCandidates:candidates,intelligenceTeams:teams});if(b&&sport==='nfl'&&ranked.factorCandidates?.length)b.factorResearchBoard=archiveFactorResearch(g,ranked.factorCandidates,at,meta);return b;}
 // v5.1 uses the same quality and dependence checks without requiring prices.
 if(!personnelVerified)return null;
 const options={sport,gameId:g.id,fixture,pricedOnly:false,qualityGate:true,dynamicPolicy:true,conservativePolicy:true,sharpPolicy:true};
 if(onLeaguePool){
  onLeaguePool(P.rank({...options,candidates,leaguePoolOnly:true}).leaguePool);
  if(sport==='nfl')candidates=candidates.filter(p=>!p.leagueOnly||p.scriptEligible).map(p=>p.leagueOnly?{...p,scriptOnly:true}:p);
 }
 const at=Date.now(),intelligenceReport=read(intelligencePath,null),adaptiveReport=read(adaptivePath,null);
 const ranked=P.rank({...options,candidates,scriptContext,sharpV2:true,now:at,intelligenceReport,jointValidation:adaptiveReport?.joint,adaptiveReport});
 const quoteAudit={status:'disabled',checked:0,rejected:0,combinedPriceVerified:false};
 const rosterCoverage=RC.rosterCoverage({sport,fixture,teams,rosters,reports:rosterReports,candidates,ranked,now:at});
 return archive(sport,g,ranked,at,{rosterCoverage,modelVersion:'matchup-sharp-money-v2',sportsOnly:true,selectionValidation:'independent-selection-v1',personnelVerified,quotesAvailable:false,quoteAudit,coverageConnector:charting.status,gameScriptSource:pred?.teamForecastContext?'canonical frozen football team forecast':pred?.contextOnly?'verified recent team-score context (not weekly winner forecast)':pred?'archived team matchup forecast':'not available',...(pred?.contextOnly?{gameScriptContext:pred}:{}),historyObservedAt:hist.generatedAt,scriptContext,intelligenceReport,roleProductionReport:adaptiveReport?.roleProduction,intelligenceCandidates:candidates,intelligenceTeams:teams});
}
// A missing row alone cannot establish zero. For receptions only, require a
// positive return, complete team passing totals and every catch accounted for.
// A total from a receiving table alone cannot prove the table is complete.
function receptionBalance(summary,p){
 if(p.metric!=='receptions'||!p.playerId||!p.teamId)return null;
 const id=String(p.playerId),team=String(p.teamId);
 const unique=xs=>xs.length===1?xs[0]:null;
 const sides=summary.boxscore?.players||[],side=unique(sides.filter(s=>String(s.team?.id)===team));
 const stats=side?.statistics;
 if(!Array.isArray(stats))return null;
 const hasId=r=>String(r.athlete?.id)===id;
 if(sides.some(s=>s!==side&&s.statistics?.some(t=>t.athletes?.some(hasId))))return null;
 const inactive=r=>r.didNotPlay||r.dnp||r.inactive;
 if(stats.some(t=>t.athletes?.some(r=>hasId(r)&&inactive(r))))return null;
 const kind=t=>String(t.name||t.displayName||'').toLowerCase().replace(/[^a-z]/g,'');
 const receiving=unique(stats.filter(t=>kind(t)==='receiving'));
 const nat=v=>/^[0-9]{1,3}$/.test(String(v))&&['string','number'].includes(typeof v)?Number(v):null;
 const column=(s,re)=>unique((s.labels||s.keys||[]).flatMap((v,i)=>re.test(String(v))?[i]:[]));
 const returns=stats.filter(t=>/^(kickoff|kick|punt)returns?$/.test(kind(t)));
 const played=returns.some(t=>{
  const i=column(t,/^(no|ret|kr|pr|returns|kickReturns|puntReturns|kickoffReturns)$/i);
  return i!==null&&t.athletes?.some(r=>hasId(r)&&nat(r.stats?.[i])>0);
 });
 if(!played||!receiving?.athletes?.length||receiving.athletes.some(hasId))return null;
 const index=column(receiving,/^(rec|receptions|catches)$/i);
 if(index===null)return null;
 const seen=new Set();let catches=0;
 for(const r of receiving.athletes){
  const rid=String(r.athlete?.id||''),v=nat(r.stats?.[index]);
  if(!rid||seen.has(rid)||inactive(r)||v===null)return null;
  seen.add(rid);catches+=v;
 }
 const teamRow=unique((summary.boxscore.teams||[]).filter(s=>String(s.team?.id)===team));
 const total=unique((teamRow?.statistics||[]).filter(x=>/^completionAttempts?$/i.test(x.name)));
 const match=String(total?.displayValue??'').match(/^(\d{1,3})[-/](\d{1,3})$/);
 if(!match||catches<=0||catches!==Number(match[1])||catches>Number(match[2]))return null;
 const passing=unique(stats.filter(t=>kind(t)==='passing'));
 if(!passing?.athletes?.length)return null;
 const passIndex=column(passing,/^(C\/?ATT|CMP\/?ATT|completions\/passingAttempts)$/i);
 if(passIndex===null)return null;
 let cmp=0,att=0;
 const passers=new Set();
 for(const r of passing.athletes){
  const rid=String(r.athlete?.id||''),v=String(r.stats?.[passIndex]).match(/^(\d{1,3})[-/](\d{1,3})$/);
  if(!rid||passers.has(rid)||inactive(r)||!v||Number(v[1])>Number(v[2]))return null;
  passers.add(rid);cmp+=Number(v[1]);att+=Number(v[2]);
 }
 return cmp===catches&&att===Number(match[2])?{policy:'nfl-receptions-balance-v1',completions:cmp,credited:catches,participation:'return'}:null;
}
function grade(board,summary,now=Date.now()){
 const g={id:board.gameId,date:board.kickoff,competitors:[{homeAway:'away',team:{id:board.awayId}},{homeAway:'home',team:{id:board.homeId}}]};
 if(!verifiedSummary(g,summary,true)||now<ts(board.kickoff)||!routes[board.sport]||board.capturedAt&&(!finite(ts(board.capturedAt))||ts(board.capturedAt)>=ts(board.kickoff)))return null;
 const Z=require('./nfl-opportunity-validation.cjs'),zeroTrials=Z.rows(board),zeroOpportunityResults=zeroTrials.length?Z.grade(board,summary,N.parseHistoryBox(summary),now):[];
 const nfl=board.sport==='nfl',all=nfl?N.parseBox(summary):null,T=require('../ai-core/tactical-intelligence.js'),flow=board.legs?.some(p=>p.context?.tacticalScenario)||board.playerIntelligenceResearch?.some(p=>p.context?.tacticalScenario)?T.scoreFlow(board.sport,summary.header?.competitions?.[0],summary.plays):null;
 const conflicts=(p,keys)=>{
  const sides=(summary?.boxscore?.players||[]).filter(x=>String(x.team?.id)===String(p.teamId));
  if(sides.length!==1)return true;
  const values=new Map(keys.map(k=>[k,new Set()]));
  for(const section of sides[0].statistics||[])for(const row of section.athletes||[]){
   if(String(row.athlete?.id)!==String(p.playerId))continue;
   const one={boxscore:{players:[{...sides[0],statistics:[{...section,athletes:[row]}]}]}};
   const parsed=nfl?N.parseBox(one)[0]?.players:B.parseBox(one,p.teamId);
   const stats=parsed?.[0]?.stats||{};
   for(const k of keys)if(finite(stats[k]))values.get(k).add(stats[k]);
  }
  return [...values.values()].some(x=>x.size>1);
 };
 const gradeLegs=items=>items.map(p=>{const players=nfl?all.find(x=>x.teamId===p.teamId)?.players:B.parseBox(summary,p.teamId),person=players?.find(x=>String(x.id)===p.playerId),v=person?.stats,actual=p.metric==='pra'&&v&&['pts','reb','ast'].every(k=>finite(v[k]))?v.pts+v.reb+v.ast:v?.[p.metric];const yardage=['passYds','rushYds','recYds'].includes(p.metric),fields=p.metric==='pra'?['pts','reb','ast']: [p.metric];
 if(!person||!nfl&&!(v?.minutes>0))return {key:p.key,status:'unverified',reason:'Participation not established; never infer zero',observedAt:new Date(now).toISOString()};
 if(nfl&&actual==null&&['over','under'].includes(p.direction)&&Number.isInteger(p.line)&&p.line>0&&[board.awayId,board.homeId].includes(p.teamId)){
  const reconciliation=receptionBalance(summary,p);
  if(reconciliation)return {key:p.key,status:p.direction==='under'?'hit':'miss',actual:0,marketSettlement:false,observedAt:new Date(now).toISOString(),reconciliation,
   reason:'Return participation confirmed. Other receivers accounted for all '+reconciliation.completions+' team completions.'};
 }
 if(!finite(actual)||!Number.isInteger(actual)||!yardage&&actual<0||conflicts(p,fields))return {key:p.key,status:'unverified',reason:'Metric missing, invalid or conflicting; never infer zero',observedAt:new Date(now).toISOString()};
 const hit=p.direction==='under'?actual<p.line:actual>=p.line,t=p.context?.tacticalScenario,e=t?.evidence,state=flow&&e?.playerId===String(p.playerId)&&e.teamId===String(p.teamId)&&e.gameId===String(board.gameId)&&e.metric===p.metric&&Date.parse(e.kickoff)===Date.parse(board.kickoff)?T.flowFor(board.sport,flow,p.teamId):null,usage=e&&v?.[e.mode];return {key:p.key,status:hit?'hit':'miss',actual,...(state?{tacticalOutcome:{state:state.state,early:state.early,observedOpportunity:finite(usage)&&usage>=0?usage:null,actualFinalMargin:state.finalMargin,lateSwing:state.lateSwing}}:{}),workload:W.compare(p,v),observedAt:new Date(now).toISOString(),reason:'Official box score '+(hit?'met':'missed')+' archived threshold',marketSettlement:false}});
 return {id:board.id,sport:board.sport,gameId:board.gameId,observedAt:new Date(now).toISOString(),source:BASE+routes[board.sport]+'/summary?event='+board.gameId,legs:gradeLegs(board.legs),...(zeroTrials.length?{zeroOpportunityResults}:{}),...(ST.validScriptTiers(board.scriptTiers,board.scriptContext,now)?{scriptTierResults:gradeLegs(GR.scriptGradeRows(board))}:{}),...(board.intelligenceVersion===I.VERSION&&Array.isArray(board.playerIntelligenceResearch)?{playerIntelligenceResearch:gradeLegs(board.playerIntelligenceResearch)}:{}),...(Array.isArray(board.higherThresholds)?{higherThresholds:gradeLegs(board.higherThresholds)}:{}),...(board.selectionShadow?.policy==='stress-quality-1.05-v1'?{selectionShadow:{policy:board.selectionShadow.policy,legs:gradeLegs(board.selectionShadow.candidateLegs),baselineLegs:gradeLegs(board.selectionShadow.baselineLegs||board.legs)}}:{})};
}
async function reviewLeg(board,p,r,summary){const fake={eventId:board.gameId,kickoff:board.kickoff,sides:[{id:board.awayId,side:'away'},{id:board.homeId,side:'home'}],winner:p.name+' '+p.label,reason:p.reason.slice(0,5).join('; '),playerId:p.playerId,playerName:p.name,playerWorkload:r.workload||null},result={status:r.status,review:p.name+' actual '+r.actual+'; forecast '+p.label+'; pregame projected mean '+p.context.projectedMean+'. '+r.reason};return L.aiReview(fake,result,summary)}
function learning(boards,results){
 const by=new Map(results.map(r=>[r.id,r])),seen=new Set(),groups={};
 for(const b of boards.sort((a,b)=>ts(a.capturedAt)-ts(b.capturedAt))){if(!finite(ts(b.capturedAt))||ts(b.capturedAt)>=ts(b.kickoff))continue;const r=by.get(b.id);if(!r||ts(r.observedAt)<ts(b.kickoff))continue;for(const p of b.legs){const x=r.legs.find(x=>x.key===p.key),key=b.sport+'|'+b.modelVersion+'|'+b.gameId+'|'+p.key;if(!x||!['hit','miss'].includes(x.status)||seen.has(key))continue;seen.add(key);const k=b.sport+'|'+b.modelVersion;(groups[k]||=[]).push({game:b.gameId,kickoff:b.kickoff,score:p.confidence,history:p.hit/p.sample,hit:Number(x.status==='hit')})}}
 return Object.fromEntries(Object.entries(groups).map(([k,v])=>{const games=[...new Set(v.sort((a,b)=>ts(a.kickoff)-ts(b.kickoff)).map(x=>x.game))],cut=Math.max(0,games.length-Math.max(30,Math.ceil(games.length*.3))),trainSet=new Set(games.slice(0,cut)),train=v.filter(x=>trainSet.has(x.game)),hold=v.filter(x=>!trainSet.has(x.game)),bins=[.68,.76,.85].map((lo,i)=>{const hi=[.76,.85,1.01][i],a=train.filter(x=>x.score>=lo&&x.score<hi),z=hold.filter(x=>x.score>=lo&&x.score<hi);return {lo,hi,trainN:a.length,trainHit:a.length?a.reduce((s,x)=>s+x.hit,0)/a.length:null,holdoutN:z.length,holdoutHit:z.length?z.reduce((s,x)=>s+x.hit,0)/z.length:null}});return [k,{games:games.length,legs:v.length,hits:v.reduce((s,x)=>s+x.hit,0),trainGames:cut,holdoutGames:games.length-cut,bins,active:false,scope:'First archived selection per game and line; empirical score bands, not probabilities; no automatic promotion'}]}));
}
function settledPlayerSlates(){
 const rows=[];
 for(const sport of ['nfl','nba','nhl']){
  const dir=path.join(ROOT,sport==='nfl'?'weekly-player-picks':'daily-player-picks',sport);
  if(!fs.existsSync(path.join(dir,'results')))continue;
  for(const name of fs.readdirSync(path.join(dir,'results')).filter(n=>n.endsWith('.json')).sort().slice(-90)){
   const board=read(path.join(dir,'predictions',name),null),result=read(path.join(dir,'results',name),null);
   if(board&&result)rows.push({sport,board,result});
  }
 }
 return rows;
}
function scan(kind){const out=[];for(const sport of Object.keys(routes)){const dir=path.join(DIR,kind,sport);if(fs.existsSync(dir))for(const n of fs.readdirSync(dir).filter(x=>x.endsWith('.json')))out.push(...read(path.join(dir,n),[]))}return out}
// Compare the same prospectively archived player/metric against the same final
// box score. Select the board before checking outcomes; do not pool yards and catches.
function coverageTrialReport(boards,results,now=Date.now(),field='coverageTrial'){
 const policy=TACTICAL_POLICIES[field]||OFFENSIVE_POLICIES[field],metrics=OFFENSIVE_POLICIES[field]?['passYds','passCmp','recYds','receptions','rushYds']:field==='coachingTrial'||field==='situationTrial'?['passYds','passCmp','recYds','receptions','rushYds']:field==='personnelTrial'?['passYds','passCmp','recYds','receptions','rushYds']:field==='schemeTrial'?['passYds','passCmp','recYds','receptions']:field==='runTrial'?['rushYds']:field==='pocketTrial'?['passYds','passCmp']:['recYds','receptions'],groups={},by=new Map();
 // Freeze one eligible forecast per physical game/player/metric/mode independently.
 // Select by pregame capture time, never by whether its result happened to be available.
 for(const b of boards){if(b.factorResearchPolicy&&(b.factorResearchPolicy!=='nfl-factor-research-v1'||b.researchOnly!==true||!P.FACTOR_RESEARCH_FIELDS.includes(field)))continue;const captured=ts(b.capturedAt),kickoff=ts(b.kickoff);if(b.sport!=='nfl'||!finite(captured)||!finite(kickoff)||captured>=kickoff||captured>now)continue;
  for(const p of b.legs||[]){const t=p[field];if(!p.playerId||!metrics.includes(p.metric)||t?.policy!==policy)continue;
   const key=[b.gameId,b.kickoff,b.researchOnly?'research':'priced',p.playerId,p.metric].join('|'),old=by.get(key);
   if(!old||(!b.factorResearchPolicy&&old.b.factorResearchPolicy)||!!b.factorResearchPolicy===!!old.b.factorResearchPolicy&&(captured>ts(old.b.capturedAt)||captured===ts(old.b.capturedAt)&&(String(b.id)<String(old.b.id)||b.id===old.b.id&&String(p.key)<String(old.p.key))))by.set(key,{b,p});
  }
 }
 const indexed=new Map(results.map(r=>[r.id,r]));
 for(const {b,p:chosen} of by.values()){
  const r=indexed.get(b.id),at=ts(r?.observedAt),valid=r?.sport==='nfl'&&String(r.gameId)===String(b.gameId)&&r.source===BASE+routes.nfl+'/summary?event='+b.gameId&&finite(at)&&at>=ts(b.kickoff)&&at<=now;
  const seen=new Set();
  for(const p of [chosen]){const t=p[field];if(t?.policy!==policy||!metrics.includes(p.metric)||seen.has(p.playerId+'|'+p.metric))continue;seen.add(p.playerId+'|'+p.metric);const key=(b.researchOnly?'research':'priced')+'|'+p.metric,g=groups[key]??={eligible:0,paired:0,graded:0,baselineAbsError:0,trialAbsError:0,gameErrors:{}};
   g.eligible++;const active=t.status==='paired_active'&&t.active===true;if(!active&&(t.status!=='paired_shadow'||t.active!==false)||!finite(t.baselineMean)||!finite(t.trialMean))continue;g.paired++;if(active)g.activePairs=(g.activePairs||0)+1;
   const matches=valid?(r.legs||[]).filter(x=>x.key===p.key):[],a=matches.length===1?matches[0]:null,observedAt=a?.observedAt||r?.observedAt;
   if(!a||!finite(a.actual)||!['hit','miss'].includes(a.status)||a.marketSettlement!==false||!finite(ts(observedAt))||ts(observedAt)<ts(b.kickoff)||ts(observedAt)>at||ts(observedAt)>now)continue;
   const ba=Math.abs(a.actual-t.baselineMean),ca=Math.abs(a.actual-t.trialMean);g.graded++;g.baselineAbsError+=ba;g.trialAbsError+=ca;if(active&&finite(t.appliedMean)){g.appliedGraded=(g.appliedGraded||0)+1;g.appliedAbsError=(g.appliedAbsError||0)+Math.abs(a.actual-t.appliedMean);}const id=b.gameId+'|'+b.kickoff,z=g.gameErrors[id]??={n:0,b:0,c:0,kickoff:ts(b.kickoff)};z.n++;z.b+=ba;z.c+=ca;const trace={boardId:b.id,gameId:String(b.gameId),kickoff:b.kickoff,capturedAt:b.capturedAt,resultId:r.id,observedAt,source:r.source,playerId:p.playerId,metric:p.metric,actual:a.actual,baselineMean:t.baselineMean,trialMean:t.trialMean,weightAtCapture:finite(t.weight)?t.weight:null};z.trace??=trace;if(active&&finite(t.withoutMean)&&finite(t.combinedMean)){z.mn=(z.mn||0)+1;z.mb=(z.mb||0)+Math.abs(a.actual-t.withoutMean);z.mc=(z.mc||0)+Math.abs(a.actual-t.combinedMean);z.marginalTrace??={...trace,baselineMean:t.withoutMean,trialMean:t.combinedMean};}
  }
 }
 for(const g of Object.values(groups)){const games=Object.values(g.gameErrors);g.games=games.length;g.baselineMAE=g.graded?g.baselineAbsError/g.graded:null;g.trialMAE=g.graded?g.trialAbsError/g.graded:null;g.appliedMAE=g.appliedGraded?g.appliedAbsError/g.appliedGraded:null;g.gameWeightedDelta=games.length?games.reduce((n,x)=>n+(x.c-x.b)/x.n,0)/games.length:null;const ordered=games.sort((a,b)=>a.kickoff-b.kickoff),train=ordered.slice(0,100),hold=ordered.slice(100,150),meanDelta=x=>x.length?x.reduce((n,z)=>n+(z.c-z.b)/z.n,0)/x.length:null;g.train={games:train.length,delta:meanDelta(train)};g.holdout={games:hold.length,delta:meanDelta(hold)};const recent=ordered.slice(-60),marginal=recent.filter(x=>x.mn>0),feedback=marginal.length?marginal:recent;g.feedback={games:feedback.length,baselineMAE:feedback.length?feedback.reduce((n,x)=>n+(marginal.length?x.mb/x.mn:x.b/x.n),0)/feedback.length:null,gameWeightedDelta:feedback.length?feedback.reduce((n,x)=>n+(marginal.length?(x.mc-x.mb)/x.mn:(x.c-x.b)/x.n),0)/feedback.length:null,method:marginal.length?'leave-one-factor-out':'nominal paired',latest:feedback.length?(marginal.length?feedback.at(-1).marginalTrace:feedback.at(-1).trace):null};delete g.gameErrors;}
 const report={schemaVersion:1,policy,generatedAt:new Date(now).toISOString(),groups,productionWeightsChanged:false,activeEvidenceApplied:Object.values(groups).some(g=>g.activePairs>0),activationAuthorized:true,note:'Bounded active tactical evidence; game-level rolling 60 outcome feedback, shrinkage toward initial weight, leave-one-factor-out when available. No causal or calibrated parlay probability claim.'};
 for(const [key,g] of Object.entries(groups)){const [mode,metric]=key.split('|');g.nextWeight=tacticalWeight(report,field,metric,mode==='research',now);const trace=g.feedback.latest;g.feedbackStatus=!trace?'awaiting_verified_outcome':g.nextWeight===1?'neutral_feedback':'non_neutral_feedback';g.nextForecast=null;if(trace){const after=boards.filter(b=>b.sport==='nfl'&&(!b.factorResearchPolicy||b.researchOnly===true&&P.FACTOR_RESEARCH_FIELDS.includes(field))&&(b.researchOnly?'research':'priced')===mode&&String(b.gameId)!==trace.gameId&&ts(b.capturedAt)>=ts(trace.observedAt)&&ts(b.capturedAt)<ts(b.kickoff)&&ts(b.capturedAt)<=now).sort((a,b)=>ts(a.capturedAt)-ts(b.capturedAt));for(const b of after){const leg=b.legs?.find(p=>{const a=OFFENSIVE_POLICIES[field]?p.offensiveAdaptive:p.defensiveAdaptive,e=a?.evidence?.[field];return p.metric===metric&&p[field]?.active===true&&finite(a?.weights?.[field])&&a.weights[field]!==1&&e?.feedbackBoardId===trace.boardId&&e?.feedbackGameId===trace.gameId&&ts(e.feedbackObservedAt)===ts(trace.observedAt)&&ts(e.generatedAt)>=ts(trace.observedAt)&&ts(e.generatedAt)<=ts(b.capturedAt)&&finite(p.context?.projectedMean)});if(!leg)continue;const a=OFFENSIVE_POLICIES[field]?leg.offensiveAdaptive:leg.defensiveAdaptive;g.nextForecast={boardId:b.id,gameId:String(b.gameId),capturedAt:b.capturedAt,kickoff:b.kickoff,playerId:leg.playerId,weight:a.weights[field],projectedMean:leg.context.projectedMean,policyGeneratedAt:a.evidence[field].generatedAt};g.feedbackStatus='subsequent_forecast_verified';report.productionWeightsChanged=true;break}}}
 return report;
}
async function researchCheckpoints(now,charting,phase='all'){let published=0,graded=0;const days=Array.from({length:phase==='final'?2:15},(_,i)=>new Date(now+i*86400000).toISOString().slice(0,10).replace(/-/g,''));
 if(phase!=='grade')for(const sport of Object.keys(routes)){const games=new Map();for(let i=0;i<days.length;i+=5)await Promise.all(days.slice(i,i+5).map(async day=>{const q=await get(BASE+routes[sport]+'/scoreboard?dates='+day+'&limit=100');for(const e of q?.events||[])if(e.status?.type?.state==='pre'&&V.researchStage(e.date,Date.now()))games.set(String(e.id),{id:String(e.id),date:e.date,competitors:e.competitions?.[0]?.competitors})}));
 const priority=g=>V.researchStage(g.date)==='pregame'?0:V.researchStage(g.date)==='one-week'?1:2;const pending=[...games.values()].filter(g=>!V.researchCheckpoints(read(file('research-predictions',sport,g.id),[]),sport,g).some(b=>b.researchStage===V.researchStage(g.date))).sort((a,b)=>priority(a)-priority(b)||ts(a.date)-ts(b.date));const final=pending.filter(g=>priority(g)===0),due=phase==='final'?final:phase==='early'?pending.filter(g=>priority(g)!==0).slice(0,18):[...final,...pending.filter(g=>priority(g)!==0).slice(0,18)];
 for(let i=0;i<due.length;i+=3)await Promise.all(due.slice(i,i+3).map(async g=>{try{const b=await generate(sport,g,charting,true);if(b&&V.researchValid(b,sport,g)&&!V.researchCheckpoints(read(file('research-predictions',sport,g.id),[]),sport,g).some(x=>x.researchStage===b.researchStage)){const supplement=b.factorResearchBoard;delete b.factorResearchBoard;append(file('research-predictions',sport,g.id),b);if(supplement)append(file('factor-predictions','nfl',g.id),supplement);published++}}catch(e){console.warn('Research checkpoint unavailable',sport,g.id,String(e.message).slice(0,100))}}));}
 if(phase==='final'||phase==='early'){console.log(JSON.stringify({researchPhase:phase,researchPublished:published}));return;}
 const boards=scan('research-predictions');let results=scan('research-results');for(const b of GR.due(boards,results,now)){const j=await get(BASE+routes[b.sport]+'/summary?event='+b.gameId),r=grade(b,j);if(r){saveGrade(file('research-results',b.sport,b.gameId),r);graded++}}results=scan('research-results');
 write(path.join(DIR,'research-checkpoint-audit.json'),require('./parlay-audit-v448.cjs').researchReport(boards,results,Date.now()));console.log(JSON.stringify({researchPublished:published,researchGraded:graded,researchBoards:boards.length,researchResults:results.length}));}
// Phase 9: settle due NFL boards before generating new predictions so fresh
// game-level feedback can affect the next board in the same scheduled run.
async function prepareNflFeedback(now,{scanRows=scan,fetchSummary=b=>get(BASE+routes.nfl+'/summary?event='+b.gameId),gradeBoard=grade,saveResult=(kind,b,r)=>saveGrade(file(kind,b.sport,b.gameId),r),refresh=refreshTacticalAudits}={}){
 let graded=0;
 for(const [boardKind,resultKind] of [['predictions','results'],['research-predictions','research-results'],['factor-predictions','factor-results']]){
  const due=GR.due(scanRows(boardKind).filter(b=>b.sport==='nfl'),scanRows(resultKind),now);
  for(const b of due){const r=gradeBoard(b,await fetchSummary(b),now);if(r){saveResult(resultKind,b,r);graded++}}
 }
 await refresh(now);
 return graded;
}
function refreshTacticalAudits(now=Date.now()){
 const allBoards=require('../dashboard/market-access.js').learningRows([...scan('predictions'),...scan('research-predictions'),...scan('factor-predictions')]),allResults=[...scan('results'),...scan('research-results'),...scan('factor-results')];
 for(const [field,name] of Object.entries({...TACTICAL_AUDITS,...OFFENSIVE_AUDITS}))write(path.join(DIR,name+'.json'),coverageTrialReport(allBoards,allResults,now,field));
 write(path.join(DIR,'football-player-pair-feedback.json'),require('./football-player-pair-feedback.cjs').compute(allBoards.filter(b=>!b.factorResearchPolicy),allResults,now));
}
async function settleLeague(now=Date.now()){
 const boards=scan('league-predictions').flatMap(League.settlementBoards);
 const due=GR.due(boards,scan('league-results'),now,60);
 for(let i=0;i<due.length;i+=6)await Promise.all(due.slice(i,i+6).map(async b=>{
  const result=grade(b,await get(BASE+routes[b.sport]+'/summary?event='+encodeURIComponent(b.gameId)),Date.now());
  if(result)saveGrade(file('league-results',b.sport,b.day),result);
 }));
}
async function gradeOnly(now=Date.now()){
 await settleLeague(now);
 let graded=0;for(const [boardKind,resultKind] of [['predictions','results'],['research-predictions','research-results'],['factor-predictions','factor-results']]){
 const boards=scan(boardKind),results=scan(resultKind),due=GR.due(boards,results,now,60);
 for(let i=0;i<due.length;i+=6)await Promise.all(due.slice(i,i+6).map(async b=>{const j=await get(BASE+routes[b.sport]+'/summary?event='+encodeURIComponent(b.gameId)),r=grade(b,j,Date.now());if(r){saveGrade(file(resultKind,b.sport,b.gameId),r);graded++}}));}
 const boards=scan('research-predictions'),results=scan('research-results');write(path.join(DIR,'research-checkpoint-audit.json'),require('./parlay-audit-v448.cjs').researchReport(boards,results,Date.now()));
 write(path.join(DIR,'grading-completeness.json'),{schemaVersion:1,generatedAt:new Date().toISOString(),priced:GR.coverage(scan('predictions'),scan('results'),Date.now()),research:GR.coverage(boards,results,Date.now())});console.log(JSON.stringify({gradeOnly:true,graded}));
}
// Keep the whole next active NFL gameweek, including Sunday and Monday.
// No early board is promoted unless the existing sports-only generation gates pass.
function nflUpcomingWeek(games){
 const ordered=games.slice().sort((a,b)=>ts(a.date)-ts(b.date));if(!ordered.length)return [];
 const key=weekly.footballWeekKey(ordered[0].date);
 return ordered.filter(g=>weekly.footballWeekKey(g.date)===key).slice(0,16);
}
// Recompute derived feedback from the immutable local archive without provider
// reads, new forecasts, grading requests or changes to frozen selections.
function refreshIntelligenceReports(boards=scan('predictions'),results=scan('results'),evaluatedAt=Date.now()){
 const researchBoards=scan('research-predictions'),researchResults=scan('research-results'),validation=IV.build(boards,results,evaluatedAt,researchBoards,researchResults,settledPlayerSlates(),read(intelligencePath,null));
 write(intelligencePath,validation);
 write(adaptivePath,AV.build(boards,results,scan('league-predictions'),scan('league-results'),evaluatedAt,validation,researchBoards,researchResults,read(adaptivePath,null)?.roleProduction));
 return {reportsOnly:true,boards:boards.length,results:results.length,researchBoards:researchBoards.length,researchResults:researchResults.length};
}
async function main(){
 if(process.argv.includes('--reports-only')){console.log(JSON.stringify(refreshIntelligenceReports()));return;}

 if(process.argv.includes('--grade-only'))return gradeOnly();
 if(process.argv.includes('--final-only')){const charting=await F.loadExact(Date.now(),id=>get(BASE+routes.nfl+'/summary?event='+encodeURIComponent(id)));return researchCheckpoints(Date.now(),charting,'final');}
 const PC=require('./player-probability-calibration.cjs'),probabilityPath=path.join(DIR,'player-probability-calibration.json'),probabilityManifest=read(probabilityPath,null);
 let published=0,graded=0,reviews=0;const now=Date.now(),charting=await F.loadExact(now,id=>get(BASE+routes.nfl+'/summary?event='+encodeURIComponent(id))),code=x=>new Date(x).toISOString().slice(0,10).replace(/-/g,'');
 // Time-sensitive final snapshots must run before expensive market generation or historical settlement.
 await researchCheckpoints(Date.now(),charting,'final');
 graded+=await prepareNflFeedback(Date.now());
 for(const sport of Object.keys(routes)){
  const games=new Map(),scheduled=new Map(),verified=new Map(),dayKey=B.ptDay(now);
  let complete=true;
  for(const day of sport==='nfl'?new Set([dayKey,...Array.from({length:9},(_,i)=>code(now+i*86400000))]):new Set([dayKey,code(now),code(now+86400000)])){
   const q=await get(BASE+routes[sport]+'/scoreboard?dates='+day+'&limit=100');
   if(!Array.isArray(q?.events)){complete=false;continue}
   for(const e of q.events){
    if(/cancel|postpon/i.test(e.status?.type?.description||''))continue;
    if(!e.id||!finite(ts(e.date))){complete=false;continue}
    const g={id:String(e.id),date:e.date,competitors:e.competitions?.[0]?.competitors};
    const pre=e.status?.type?.state==='pre'&&ts(g.date)>now;
    if(B.ptDay(g.date)===dayKey)scheduled.set(g.id,{...g,started:!pre});
    if(pre&&ts(g.date)<now+(sport==='nfl'?8*86400000:36*3600000))games.set(g.id,g);
   }
  }
  const dest=file('league-predictions',sport,dayKey),prior=read(dest,[]);
  const collect=complete&&League.nextEdition(sport,[...scheduled.values()],Date.now(),prior);
  const list=sport==='nfl'?nflUpcomingWeek([...games.values()]):[...games.values()];
  for(let i=0;i<list.length;i+=3)await Promise.all(list.slice(i,i+3).map(async g=>{
   try{
    let pool=[];
    const b=await generate(sport,g,charting,false,collect&&scheduled.has(g.id)?rows=>{pool=rows}:null);
    if(b&&V.valid(b,sport,g,Date.now())){
     if(collect&&scheduled.has(g.id))verified.set(g.id,{board:b,pool});
     b.probabilityCohort=PC.VERSION;PC.capture(b,probabilityManifest,Date.now());
     if(append(file('predictions',sport,g.id),b))published++;
    }else if(b)console.warn('Board withheld by independent selection gate',sport,g.id);
   }catch(e){console.warn('Board unavailable',sport,g.id,String(e.message).slice(0,100))}
  }));
  if(collect&&dayKey===B.ptDay(Date.now())){
   const board=League.capture(sport,[...scheduled.values()],verified,Date.now(),prior,read(intelligencePath,null),{phase4:true,adaptiveReport:read(adaptivePath,null)});
   if(board&&append(dest,board))console.log(JSON.stringify({league:board.id,games:board.games.length,scheduled:board.scheduled,
     screened:board.screened,individual:board.picks.length,dynamic:board.legs.length}));
  }
 }
 await settleLeague();
 const boards=scan('predictions');let results=scan('results');const reviewed=new Set(scan('reviews').map(x=>x.id));
 for(const b of GR.due(boards,results,now)){const s=await get(BASE+routes[b.sport]+'/summary?event='+b.gameId),r=grade(b,s);if(r){saveGrade(file('results',b.sport,b.gameId),r);graded++}}results=scan('results');
 // V4.2.28: dedicated diagnosis workflow consumes archived per-leg results.
 write(path.join(DIR,'market-accuracy.json'),{schemaVersion:1,status:'disabled'});
 // Grade every saved board, but learn only from independently selected player legs.
 const independent=require('../dashboard/market-access.js').learningRows(boards);
 write(probabilityPath,PC.build(independent,results,probabilityManifest,Date.now()));
 refreshIntelligenceReports(boards,results);
 const audit=require('./parlay-audit-v448.cjs').statisticalReport(boards,results,Date.now());write(path.join(DIR,'parlay-audit.json'),audit);console.log(JSON.stringify({parlayAudit:audit.sports}));
 write(path.join(DIR,'learning.json'),{schemaVersion:1,generatedAt:new Date().toISOString(),models:learning(independent,results),active:false});console.log(JSON.stringify({published,graded,reviewAttempts:reviews,boards:boards.length,results:results.length,coverageConnector:charting.status}));
 await researchCheckpoints(Date.now(),charting,'final');
 await researchCheckpoints(Date.now(),charting,'early');
 await researchCheckpoints(Date.now(),charting,'grade');
 refreshTacticalAudits();
 write(path.join(DIR,'grading-completeness.json'),{schemaVersion:1,generatedAt:new Date().toISOString(),priced:GR.coverage(scan('predictions'),scan('results'),Date.now()),research:GR.coverage(scan('research-predictions'),scan('research-results'),Date.now())});
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});
module.exports={nflUpcomingWeek,generate,settledPlayerSlates,advancedResearch,redundantCapture,personnel,archiveFactorResearch,recoveryEvidence,canonicalFootballForecast,canonicalBasketballForecast,contextForecast,tacticalWeightSnapshot,prepareNflFeedback,refreshTacticalAudits,archive,grade,learning,verifiedSummary,coverageTrialReport,coachingWeight,tacticalWeight,qbSignal,pocketSignal,runSignal,schemeSignal,targetAreaSignal,situationSignal};

