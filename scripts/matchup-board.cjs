/* Shared publication and settlement of actual NFL/NBA player decisions.
 * Each capture is immutable. No full box scores or raw histories in this ledger.
 */
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),A=require('./pick-audit.cjs'),H=require('../matchup-history.js'),N=require('../nfl-player-picks.js'),M=require('../nfl-market-compare.js'),B=require('../basketball-picks.js'),D=require('../basketball-data.js'),P=require('../matchup-parlays.js'),V=require('../matchup-board.js'),E=require('../nfl-winner-evidence.js'),L=require('./postgame-learning.cjs');
const W=require('./player-workload.cjs'),F=require('./defender-matchups.cjs'),K=require('./kalshi-contract-audit.cjs');
const ROOT=path.join(__dirname,'../research-ledger'),DIR=path.join(ROOT,'matchup-decisions'),BASE='https://site.api.espn.com/apis/site/v2/sports/',WORKER='https://currentscy-picks-api.johnnybawmie.workers.dev',routes={nfl:'football/nfl',nba:'basketball/nba'},finite=Number.isFinite,ts=Date.parse;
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
 const pack=items=>items.map((p,rank)=>({key:P.key(p),rank:rank+1,playerId:String(p.playerId),teamId:String(p.teamId),name:p.name,position:p.position,role:P.roleLabel(p),metric:p.metric,line:p.line,direction:p.direction,label:p.label,hit:p.hit,sample:p.sample,recentHit:p.recentHit,recentSample:p.recentSample,confidence:p.confidence,context:p.context,...(sport==='nfl'&&p.teamForecastContext?{teamForecastContext:p.teamForecastContext}:{}),...(sport==='nfl'&&p.tacticalWeights?{defensiveAdaptive:{policy:'nfl-defensive-adaptive-v1',weights:p.tacticalWeights,evidence:p.tacticalWeightEvidence||{},adjustment:p.context?.tacticalAdjustment||0}}:{}),...(sport==='nfl'&&p.offensiveWeights?{offensiveAdaptive:{policy:'nfl-offensive-adaptive-v1',weights:p.offensiveWeights,evidence:p.offensiveWeightEvidence||{}},...p.context?.offensiveTrials}:{}),selectionQuality:p.selectionQuality||null,workloadExpectation:p.workloadExpectation||null,...(sport==='nfl'?{recoveryEvidence:recoveryEvidence(p,g,now)}:{}),defenderMatchup:p.defenderMatchup||null,coverageTrial:p.coverageTrial||null,qbTrial:p.qbTrial||null,pocketTrial:p.pocketTrial||null,runTrial:p.runTrial||null,schemeTrial:p.schemeTrial||null,targetAreaTrial:p.targetAreaTrial||null,targetAreaEvidence:p.targetAreaSignal||null,defensivePersonnel:p.defensivePersonnel||null,personnelTrial:p.personnelTrial||null,situationTrial:p.situationTrial||null,situationEvidence:p.situationSignal||null,coachingTrial:p.coachingTrial||null,coachingEvidence:p.coachingSignal||null,receivingTracking:p.receivingTracking||null,coverageTrends:p.coverageTrends||null,priorQbScheme:p.position==='QB'?p.tacticalEvidence?.own?.priorQbSchemeContext?.[String(p.playerId)]||null:null,runContact:p.runMatchupSignal?.contact||null,runScheme:p.runMatchupSignal?{scheme:p.runMatchupSignal.scheme||null,blocking:p.runMatchupSignal.blocking||null,runStop:p.runMatchupSignal.runStop||null}:null,frontMatchup:p.frontMatchup||null,lineupStatus:p.lineupStatus||'not confirmed',quote:p.quote?{...p.quote,updated:p.quote.updated||p.quote.updatedAt||null}:null,gap:p.gap,samePlayer:p.samePlayer,reason:P.summary(p).slice(0,16).map(x=>x.slice(0,350))}));
 const baseline=pack(ranked.legs),alt=ranked.shadow?.legs,candidate=Array.isArray(alt)&&alt.length===baseline.length&&baseline.length?pack(alt):null,activationId=candidate&&ranked.shadowActivationId||null,legs=activationId?candidate:baseline;
 const capturedAt=new Date(now).toISOString(),id=crypto.createHash('sha256').update([sport,g.id,g.date,capturedAt].join('|')).digest('hex').slice(0,32);
 return {id,schemaVersion:1,modelVersion:ranked.dynamicParlay?'matchup-v4.2.26-dynamic-v1':'matchup-v4.2.26',sport,gameId:String(g.id),kickoff:g.date,capturedAt,...i,legs,dependencies:(activationId?ranked.shadow:ranked).dependencies||[],jointHistory:(activationId?ranked.shadow:ranked).jointHistory||null,dependencySummary:(activationId?ranked.shadow:ranked).dependencySummary||null,qualityRejected:ranked.qualityRejected||0,correlationRejected:ranked.correlationRejected||0,...(candidate?{selectionShadow:{policy:'stress-quality-1.05-v1',baselineKeys:baseline.map(x=>x.key),baselineLegs:baseline,candidateLegs:candidate,active:!!activationId,activationId}}:{}),selectionAudit:(activationId?ranked.shadow:ranked).selectionAudit||null,...((activationId?ranked.shadow:ranked).dynamicParlay?{dynamicParlay:(activationId?ranked.shadow:ranked).dynamicParlay}:{}),correlationExclusions:ranked.correlationExclusions||[],unpriced:ranked.unpriced||0,research:(ranked.research||[]).map(p=>({name:p.name,label:p.label,confidence:p.confidence,...(p.marketStatus?{marketStatus:p.marketStatus}:{})})),...meta};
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
 const signature=x=>{const {id,capturedAt,...rest}=x;return JSON.stringify(rest)};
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
async function generate(sport,g,charting={status:'not_configured',rows:[]},researchOnly=false){
 const now=Date.now(),hist=read(path.join(ROOT,'matchup-history',sport,g.id+'.json'),null);
 if(!H.valid(hist,sport,g,now))return null;
 const sum=await get(BASE+routes[sport]+'/summary?event='+g.id);if(!verifiedSummary(g,sum))return null;
 const sides=H.sides(g),pred=(sport==='nfl'?canonicalFootballForecast(g,now):null)||forecast(sport,g)||(sport==='nfl'?contextForecast(g,now):null),fixture=D.fixtureFromGame(g,pred),teams=new Map(hist.teams.map(x=>[String(x.id),x]));
 let candidates=[],quoteFor=()=>null,quotesAvailable=false,personnelVerified=false,nflSnapshot=null,nflContext=null;
 if(sport==='nfl'){
  const day=M.pacificDay(g.date),context={date:g.date,awayAbbr:sides.away.abbreviation,homeAbbr:sides.home.abbreviation};
  const [ps,q]=await Promise.all([Promise.all([sides.away,sides.home].map(t=>personnel(g,t,sum))),researchOnly?Promise.resolve(null):require('./nfl-market-snapshot.cjs').nflMarkets(day,get)]);
  nflContext=context;nflSnapshot=researchOnly?null:q?.ok===true?q:{status:'unavailable'};const markets=M.snapshotState(nflSnapshot,day,Date.now())==='ready'?nflSnapshot.markets:[];personnelVerified=ps.every(x=>x.reported&&x.depthVerified);const provider=require('./football-v47-client.cjs').load(g,now),R=require('../ai-core/nfl-replacement-impact.js'),impact={};
  for(const [i,side] of ['away','home'].entries()){const p=ps[i],team=teams.get(String(p.id));const r=R.build({depth:p.depth,reported:p.players,provider:provider?.sides?.[side],games:team?.games||[],now:Date.now(),kickoff:g.date,checked:p.reported&&p.depthVerified});impact[side]=r;
   // Positive matched status is conservative; a conflicting report never elevates a replacement.
   for(const [id,v] of Object.entries(r.availability||{})){if(!['out','uncertain'].includes(v.status))continue;const d=p.depth.find(x=>String(x.id)===id);if(d)p.players.push({id,name:d.name,status:v.status==='out'?'Out':'Questionable',questionableThisWeek:v.status==='uncertain'});}
  }
  const ev=tactical(g),pairFeedback=read(path.join(DIR,'football-player-pair-feedback.json'),null),tacticalAudits=Object.fromEntries(Object.entries({...TACTICAL_AUDITS,...OFFENSIVE_AUDITS}).map(([k,v])=>[k,read(path.join(DIR,v+'.json'),null)]));
  if(personnelVerified)candidates=N.candidates({fixtures:[fixture],teams,personnel:{[g.id]:{teams:ps}},now:Date.now(),matchupOnly:true,linesFor:p=>M.availableLines(p,context,markets)}).pool.map(p=>{const s=String(p.teamId)===fixture.awayId?'away':'home';const evidence=ev?{own:ev[s],opponent:ev[s==='away'?'home':'away'],observedAt:ev.observedAt,authorizedRouteReady:ev.authorizedRouteReady===true}:null,own=ps.find(x=>x.id===String(p.teamId)),opp=ps.find(x=>x.id!==String(p.teamId));const replacement=R.playerImpact(impact[s],p.playerId,p.metric,g.date,Date.now());return {...p,replacementImpact:replacement,replacementEvaluatedAt:Date.now(),matchupInputs:{...p.matchupInputs,roleChanged:p.matchupInputs?.roleChanged&&!replacement},pairWeightMode:researchOnly?'research':'priced',pairWeightAt:now,pairWeightPolicy:pairFeedback?.policies?.['nfl-player:'+(researchOnly?'research':'priced')+':'+p.metric]||null,teamForecastContext:pred?.teamForecastContext||null,tacticalEvidence:evidence,offensiveLine:F.offensiveLine(own,evidence&&!(process.env.NFL_FULL_ROUTE_ENABLED==='true'||process.env.NFL_FULL_ROUTE_EXPORT||process.env.NFL_FULL_ROUTE_URL&&process.env.NFL_FULL_ROUTE_TOKEN)?{...evidence,own:{...evidence.own,authorizedBlocking:null}}:evidence,Date.now(),g.date),qbMatchupSignal:qbSignal(p,own,evidence),pocketMatchupSignal:pocketSignal(p,own,evidence),runMatchupSignal:runSignal(p,own,evidence),schemeMatchupSignal:schemeSignal(p,own,evidence),hybridRouteSignal:hybridRouteSignal(p,own,evidence),authorizedRouteSignal:hybridRouteSignal(p,own,evidence,true),targetAreaSignal:targetAreaSignal(p,own,evidence),defensivePersonnel:F.personnelImpact(p,opp,evidence,Date.now(),g.date),situationSignal:situationSignal(p,own,evidence),coachingSignal:coachingSignal(p,own,evidence),tacticalWeights:tacticalWeightSnapshot(tacticalAudits,p.metric,researchOnly,now).weights,tacticalWeightEvidence:tacticalWeightSnapshot(tacticalAudits,p.metric,researchOnly,now).evidence,offensiveWeights:tacticalWeightSnapshot(tacticalAudits,p.metric,researchOnly,now,true).weights,offensiveWeightEvidence:tacticalWeightSnapshot(tacticalAudits,p.metric,researchOnly,now,true).evidence,receivingTracking:['recYds','receptions'].includes(p.metric)?evidence?.own?.receivingTracking?.[String(p.playerId)]||null:null,coverageTrends:['passYds','passCmp','recYds','receptions'].includes(p.metric)?evidence?.opponent?.coverageTrends||null:null,frontMatchup:p.position==='QB'||p.metric==='rushYds'?F.frontMatchup(own,opp,evidence):null,defenderMatchup:F.projected(p,own,opp,evidence,charting.rows.filter(x=>ts(x.observedAt)<ts(g.date))),lineupStatus:own?.starters.includes(String(p.playerId))?'reported starter':'depth chart verified; starter not confirmed'}});
  // A fresh independently matched positive injury designation may withhold a pick; absence never means healthy.
  candidates=candidates.filter(p=>{const side=String(p.teamId)===fixture.awayId?'away':'home';return !['out','uncertain'].includes(impact[side]?.availability?.[String(p.playerId)]?.status)&&!provider?.sides?.[side]?.riskyStarterIds.includes(String(p.playerId));});
  quoteFor=p=>M.inspectPlayerStat(p,context,nflSnapshot).quote;
  quotesAvailable=candidates.some(p=>!!quoteFor(p));
 }else{
  const ps=await Promise.all([sides.away,sides.home].map(async t=>{const id=String(t.id),a=V.injuryRows(sum,id),b=V.injuryRows(await get(BASE+routes.nba+'/teams/'+id+'/injuries'),id,true);return {checked:a.checked||b.checked,rows:V.merge(a.rows,b.rows,F.inactive(sum,id)).map(x=>({...x,teamId:id}))}}));
  const q=researchOnly?{markets:[]}:await D.markets(g.date);quotesAvailable=!!q.markets?.length;personnelVerified=ps.every(x=>x.checked);
  if(personnelVerified)candidates=B.select({sport,fixtures:[fixture],teams,injuries:{[g.id]:ps.flatMap(x=>x.rows)},injuryChecked:{[g.id]:true},markets:q.markets||[],now:Date.now(),matchupOnly:true}).pool;
  // Keep the stronger availability designation even if another source returned an innocuous status.
  candidates=candidates.filter(p=>!ps.flatMap(x=>x.rows).some(x=>x.teamId===String(p.teamId)&&((x.id&&String(x.id)===String(p.playerId))||x.name.toLowerCase()===p.name.toLowerCase())&&(B.unavailable(x.status)||B.questionable(x.status)||/limited|did not practice/i.test(x.status))));
  quoteFor=p=>p.market;
 }
 candidates=candidates.map(p=>({...p,workloadExpectation:W.expected(p,teams.get(String(p.teamId))),lineupStatus:p.lineupStatus||(F.lineup(sum,p.teamId).includes(String(p.playerId))?'reported starter':'starter not confirmed')}));
 if(researchOnly){const at=Date.now(),stage=V.researchStage(g.date,at),ranked=P.rank({sport,gameId:g.id,fixture,candidates,pricedOnly:false,qualityGate:true,dynamicPolicy:true,factorResearch:sport==='nfl'});if(!stage||!personnelVerified||!ranked.legs.length)return null;const meta={modelVersion:'matchup-v4.2.26-dynamic-research-v1',researchOnly:true,selectionValidation:'independent-selection-v1',researchStage:stage,personnelVerified,quotesAvailable:false,coverageConnector:charting.status,historyObservedAt:hist.generatedAt,gameScriptSource:pred?.teamForecastContext?'canonical frozen football team forecast':pred?.contextOnly?'verified recent team-score context (not weekly winner forecast)':pred?'archived winner-board forecast':'not available',...(pred?.contextOnly?{gameScriptContext:pred}:{})};const b=archive(sport,g,ranked,at,meta);if(b&&sport==='nfl'&&ranked.factorCandidates?.length)b.factorResearchBoard=archiveFactorResearch(g,ranked.factorCandidates,at,meta);return b;}
 // Validate only candidates actually selected by the research board; reject and reselect
 // when an exact market is closed, ambiguous or unavailable. No price-based ordering.
 const original=quoteFor,checked=new Map(),failed=new Map(),series=sport==='nfl'?M.SERIES:B.SERIES,token=sport==='nfl'?M.dateToken(g.date):B.marketDate(g.date);
 const quoteKey=(p,q)=>P.key(p)+'|'+String(p.teamId)+'|'+q.ticker+'|'+q.side;
 const rank=(selectionPolicy=null)=>P.rank({sport,gameId:g.id,fixture,candidates,selectionPolicy,quoteFor:p=>{const q=original(p);return q&&!failed.has(quoteKey(p,q))?checked.get(quoteKey(p,q))||q:null},pricedOnly:true,qualityGate:true,dynamicPolicy:true,previewQuotes:true});
 let ranked=rank();for(let round=0;round<5;round++){
  const pending=[...new Map([...ranked.legs,...rank('stress-quality-1.05-v1').legs,...(ranked.review||[])].map(p=>[quoteKey(p,p.quote),p])).values()].filter(p=>!checked.has(quoteKey(p,p.quote))).slice(0,6);if(!pending.length)break;
  await Promise.all(pending.map(async p=>{const q=p.quote,m=(await get(K.BASE+encodeURIComponent(q.ticker)))?.market,verified=K.validate(p,q,m,fixture,series[p.metric],token,Date.now());if(verified)checked.set(quoteKey(p,q),verified);else failed.set(quoteKey(p,q),m?'detail_rejected':'detail_source_unavailable')}));ranked=rank();
 }
 // No fallback to unverified cached quotes; remaining candidates are research only.
 const verifiedRank=selectionPolicy=>P.rank({sport,gameId:g.id,fixture,candidates,selectionPolicy,quoteFor:p=>{const q=original(p);return q&&!failed.has(quoteKey(p,q))?checked.get(quoteKey(p,q))||null:null},pricedOnly:true,qualityGate:true,dynamicPolicy:true});ranked=verifiedRank(null);const shadow=verifiedRank('stress-quality-1.05-v1');if(shadow.legs.length===ranked.legs.length&&ranked.legs.length){ranked.shadow=shadow;const policy=require('./player-selection-learning.cjs').active(read(path.join(ROOT,'stabilization/player-selection-report.json'),null),sport,Date.now()),first=read(file('predictions',sport,g.id),[]).filter(x=>x.kickoff===g.date&&x.legs?.length).sort((a,b)=>ts(a.capturedAt)-ts(b.capturedAt))[0];if(!ranked.dynamicParlay&&policy&&(!first||first.selectionShadow?.activationId===policy.activationId))ranked.shadowActivationId=policy.activationId;}
 const marketStatus=p=>{
  const inspection=M.inspectPlayerStat(p,nflContext,nflSnapshot);
  const q=inspection.quote;
  return q?(checked.has(quoteKey(p,q))?'verified':failed.get(quoteKey(p,q))||'detail_not_checked'):inspection.state;
 };
 if(sport==='nfl')ranked.research=(ranked.research||[]).map(p=>({...p,marketStatus:marketStatus(p)}));
 const states={};
 if(sport==='nfl')for(const p of candidates){const s=marketStatus(p);states[s]=(states[s]||0)+1;}
 const quoteAudit={checked:checked.size,rejected:failed.size,source:'direct public Kalshi contract details',combinedPriceVerified:false,...(sport==='nfl'?{snapshotStatus:M.snapshotState(nflSnapshot,M.pacificDay(g.date)),snapshotFetchedAt:nflSnapshot?.fetchedAt||null,seriesIssues:Array.isArray(nflSnapshot?.issues)?nflSnapshot.issues.slice(0,12):[],candidateStates:states}:{} )};
 return archive(sport,g,ranked,Date.now(),{selectionValidation:'independent-selection-v1',personnelVerified,quotesAvailable,quoteAudit,coverageConnector:charting.status,gameScriptSource:pred?.teamForecastContext?'canonical frozen football team forecast':pred?.contextOnly?'verified recent team-score context (not weekly winner forecast)':pred?'archived winner-board forecast':'not available',...(pred?.contextOnly?{gameScriptContext:pred}:{}),historyObservedAt:hist.generatedAt});
}
function grade(board,summary,now=Date.now()){
 const g={id:board.gameId,date:board.kickoff,competitors:[{homeAway:'away',team:{id:board.awayId}},{homeAway:'home',team:{id:board.homeId}}]};
 if(!verifiedSummary(g,summary,true)||now<ts(board.kickoff)||!routes[board.sport]||board.capturedAt&&(!finite(ts(board.capturedAt))||ts(board.capturedAt)>=ts(board.kickoff)))return null;
 const nfl=board.sport==='nfl',all=nfl?N.parseBox(summary):null;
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
 if(!finite(actual)||!Number.isInteger(actual)||!yardage&&actual<0||conflicts(p,fields))return {key:p.key,status:'unverified',reason:'Metric missing, invalid or conflicting; never infer zero',observedAt:new Date(now).toISOString()};
 const hit=p.direction==='under'?actual<p.line:actual>=p.line;return {key:p.key,status:hit?'hit':'miss',actual,workload:W.compare(p,v),observedAt:new Date(now).toISOString(),reason:'Official box score '+(hit?'met':'missed')+' archived threshold',marketSettlement:false}});
 return {id:board.id,sport:board.sport,gameId:board.gameId,observedAt:new Date(now).toISOString(),source:BASE+routes[board.sport]+'/summary?event='+board.gameId,legs:gradeLegs(board.legs),...(board.selectionShadow?.policy==='stress-quality-1.05-v1'?{selectionShadow:{policy:board.selectionShadow.policy,legs:gradeLegs(board.selectionShadow.candidateLegs),baselineLegs:gradeLegs(board.selectionShadow.baselineLegs||board.legs)}}:{})};
}
async function reviewLeg(board,p,r,summary){const fake={eventId:board.gameId,kickoff:board.kickoff,sides:[{id:board.awayId,side:'away'},{id:board.homeId,side:'home'}],winner:p.name+' '+p.label,reason:p.reason.slice(0,5).join('; '),playerId:p.playerId,playerName:p.name,playerWorkload:r.workload||null},result={status:r.status,review:p.name+' actual '+r.actual+'; forecast '+p.label+'; pregame projected mean '+p.context.projectedMean+'. '+r.reason};return L.aiReview(fake,result,summary)}
function learning(boards,results){
 const by=new Map(results.map(r=>[r.id,r])),seen=new Set(),groups={};
 for(const b of boards.sort((a,b)=>ts(a.capturedAt)-ts(b.capturedAt))){if(!finite(ts(b.capturedAt))||ts(b.capturedAt)>=ts(b.kickoff))continue;const r=by.get(b.id);if(!r||ts(r.observedAt)<ts(b.kickoff))continue;for(const p of b.legs){const x=r.legs.find(x=>x.key===p.key),key=b.sport+'|'+b.modelVersion+'|'+b.gameId+'|'+p.key;if(!x||!['hit','miss'].includes(x.status)||seen.has(key))continue;seen.add(key);const k=b.sport+'|'+b.modelVersion;(groups[k]||=[]).push({game:b.gameId,kickoff:b.kickoff,score:p.confidence,history:p.hit/p.sample,hit:Number(x.status==='hit')})}}
 return Object.fromEntries(Object.entries(groups).map(([k,v])=>{const games=[...new Set(v.sort((a,b)=>ts(a.kickoff)-ts(b.kickoff)).map(x=>x.game))],cut=Math.max(0,games.length-Math.max(30,Math.ceil(games.length*.3))),trainSet=new Set(games.slice(0,cut)),train=v.filter(x=>trainSet.has(x.game)),hold=v.filter(x=>!trainSet.has(x.game)),bins=[.68,.76,.85].map((lo,i)=>{const hi=[.76,.85,1.01][i],a=train.filter(x=>x.score>=lo&&x.score<hi),z=hold.filter(x=>x.score>=lo&&x.score<hi);return {lo,hi,trainN:a.length,trainHit:a.length?a.reduce((s,x)=>s+x.hit,0)/a.length:null,holdoutN:z.length,holdoutHit:z.length?z.reduce((s,x)=>s+x.hit,0)/z.length:null}});return [k,{games:games.length,legs:v.length,hits:v.reduce((s,x)=>s+x.hit,0),trainGames:cut,holdoutGames:games.length-cut,bins,active:false,scope:'First archived selection per game and line; empirical score bands, not probabilities; no automatic promotion'}]}));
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
 const allBoards=[...scan('predictions'),...scan('research-predictions'),...scan('factor-predictions')],allResults=[...scan('results'),...scan('research-results'),...scan('factor-results')];
 for(const [field,name] of Object.entries({...TACTICAL_AUDITS,...OFFENSIVE_AUDITS}))write(path.join(DIR,name+'.json'),coverageTrialReport(allBoards,allResults,now,field));
 write(path.join(DIR,'football-player-pair-feedback.json'),require('./football-player-pair-feedback.cjs').compute(allBoards.filter(b=>!b.factorResearchPolicy),allResults,now));
}
async function gradeOnly(now=Date.now()){
 let graded=0;for(const [boardKind,resultKind] of [['predictions','results'],['research-predictions','research-results'],['factor-predictions','factor-results']]){
 const boards=scan(boardKind),results=scan(resultKind),due=GR.due(boards,results,now,60);
 for(let i=0;i<due.length;i+=6)await Promise.all(due.slice(i,i+6).map(async b=>{const j=await get(BASE+routes[b.sport]+'/summary?event='+encodeURIComponent(b.gameId)),r=grade(b,j,Date.now());if(r){saveGrade(file(resultKind,b.sport,b.gameId),r);graded++}}));}
 const boards=scan('research-predictions'),results=scan('research-results');write(path.join(DIR,'research-checkpoint-audit.json'),require('./parlay-audit-v448.cjs').researchReport(boards,results,Date.now()));
 write(path.join(DIR,'grading-completeness.json'),{schemaVersion:1,generatedAt:new Date().toISOString(),priced:GR.coverage(scan('predictions'),scan('results'),Date.now()),research:GR.coverage(boards,results,Date.now())});console.log(JSON.stringify({gradeOnly:true,graded}));
}
async function main(){
 if(process.argv.includes('--grade-only'))return gradeOnly();
 if(process.argv.includes('--final-only')){const charting=await F.loadExact(Date.now(),id=>get(BASE+routes.nfl+'/summary?event='+encodeURIComponent(id)));return researchCheckpoints(Date.now(),charting,'final');}
 const PC=require('./player-probability-calibration.cjs'),probabilityPath=path.join(DIR,'player-probability-calibration.json'),probabilityManifest=read(probabilityPath,null);
 let published=0,graded=0,reviews=0;const now=Date.now(),charting=await F.loadExact(now,id=>get(BASE+routes.nfl+'/summary?event='+encodeURIComponent(id))),code=x=>new Date(x).toISOString().slice(0,10).replace(/-/g,'');
 // Time-sensitive final snapshots must run before expensive market generation or historical settlement.
 await researchCheckpoints(Date.now(),charting,'final');
 graded+=await prepareNflFeedback(Date.now());
 for(const sport of Object.keys(routes)){const games=new Map();for(const day of [code(now),code(now+86400000)]){const q=await get(BASE+routes[sport]+'/scoreboard?dates='+day+'&limit=100');for(const e of q?.events||[])if(e.status?.type?.state==='pre'&&ts(e.date)>now&&ts(e.date)<now+36*3600000)games.set(String(e.id),{id:String(e.id),date:e.date,competitors:e.competitions?.[0]?.competitors})}
 const list=[...games.values()];for(let i=0;i<list.length;i+=3)await Promise.all(list.slice(i,i+3).map(async g=>{try{const b=await generate(sport,g,charting);if(b&&V.valid(b,sport,g,Date.now())){b.probabilityCohort=PC.VERSION;PC.capture(b,probabilityManifest,Date.now());if(append(file('predictions',sport,g.id),b))published++}else if(b){console.warn('Board withheld by independent selection gate',sport,g.id)}}catch(e){console.warn('Board unavailable',sport,g.id,String(e.message).slice(0,100))}}));}
 const boards=scan('predictions');let results=scan('results');const reviewed=new Set(scan('reviews').map(x=>x.id));
 for(const b of GR.due(boards,results,now)){const s=await get(BASE+routes[b.sport]+'/summary?event='+b.gameId),r=grade(b,s);if(r){saveGrade(file('results',b.sport,b.gameId),r);graded++}}results=scan('results');
 // V4.2.28: dedicated diagnosis workflow consumes archived per-leg results.
 // Contract settlement is separate from the ESPN stat result. Recheck unresolved
 // tickers in later scheduled runs; preserve earlier observations.
 const settlements=scan('market-results'),doneMarkets=new Set(settlements.map(x=>x.id)),pending=[];
 const resultMap=new Map(results.map(x=>[x.id,x]));
 for(const b of boards.filter(x=>ts(x.kickoff)+3*3600000<now))for(const p of b.legs||[]){const id=b.id+'|'+p.key;if(p.quote?.ticker&&!doneMarkets.has(id))pending.push({b,p,id})}
 for(let i=0;i<Math.min(pending.length,180);i+=8)await Promise.all(pending.slice(i,Math.min(i+8,180)).map(async ({b,p,id})=>{
  const market=(await get(K.BASE+encodeURIComponent(p.quote.ticker)))?.market,settled=K.settlement(p,market);if(!settled)return;
  const stat=resultMap.get(b.id)?.legs.find(x=>x.key===p.key);
  const row={id,boardId:b.id,gameId:b.gameId,sport:b.sport,key:p.key,ticker:p.quote.ticker,side:p.quote.side,ask:p.quote.ask,midpoint:p.quote.midpoint??null,capturedAt:b.capturedAt,observedAt:new Date().toISOString(),statStatus:stat?.status||'unverified',...settled};
  // Writes are synchronous in one runner; conflict-safe append preserves all records.
  append(file('market-results',b.sport,b.gameId),row);settlements.push(row);
 }));
 write(path.join(DIR,'market-accuracy.json'),{schemaVersion:1,generatedAt:new Date().toISOString(),overall:K.metrics(settlements),sports:Object.fromEntries(Object.keys(routes).map(s=>[s,K.metrics(settlements.filter(x=>x.sport===s))])),scope:'Unique ticker and side; first archived quote, official finalized contract result, no combo settlement or profit claim'});
 write(probabilityPath,PC.build(boards,results,probabilityManifest,Date.now()));
 const audit=require('./parlay-audit-v448.cjs').report(boards,results,settlements,Date.now());write(path.join(DIR,'parlay-audit.json'),audit);console.log(JSON.stringify({parlayAudit:audit.sports}));
 write(path.join(DIR,'learning.json'),{schemaVersion:1,generatedAt:new Date().toISOString(),models:learning(boards,results),active:false});console.log(JSON.stringify({published,graded,reviewAttempts:reviews,boards:boards.length,results:results.length,coverageConnector:charting.status}));
 await researchCheckpoints(Date.now(),charting,'final');
 await researchCheckpoints(Date.now(),charting,'early');
 await researchCheckpoints(Date.now(),charting,'grade');
 refreshTacticalAudits();
 write(path.join(DIR,'grading-completeness.json'),{schemaVersion:1,generatedAt:new Date().toISOString(),priced:GR.coverage(scan('predictions'),scan('results'),Date.now()),research:GR.coverage(scan('research-predictions'),scan('research-results'),Date.now())});
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});
module.exports={redundantCapture,personnel,archiveFactorResearch,recoveryEvidence,canonicalFootballForecast,contextForecast,tacticalWeightSnapshot,prepareNflFeedback,refreshTacticalAudits,archive,grade,learning,verifiedSummary,coverageTrialReport,coachingWeight,tacticalWeight,qbSignal,pocketSignal,runSignal,schemeSignal,targetAreaSignal,situationSignal};
