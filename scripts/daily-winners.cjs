/* Daily Top Winners: run the existing browser model before kickoff, on GitHub Actions. */
const fs=require('node:fs'),path=require('node:path'),audit=require('./pick-audit.cjs');
const upset=require('./upset-picks.cjs'),capture=require('./game-capture.cjs');
const ProductionForecast=require('../ai-core/production-forecast.js');
const root=path.join(__dirname,'..'),html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const weekly=require('../dashboard/weekly-picks.js'),D=require('../ai-core/ncaa-daily.js'),events=require('../ai-core/events.js'),period=require('../dashboard/period-score.js');
const U=require('../ai-core/ufc.js'),C=require('../ai-core/ufc-career.js');
const window={CurrentscyProductionForecast:ProductionForecast,CurrentscyWeeklyPicks:weekly,CurrentscyNCAADaily:D,CurrentscyEvents:events,CurrentscyPeriodScore:period,CurrentscyUFC:U,CurrentscyUFCCareer:C};
window.CurrentscyTacticalIntelligence=require('../ai-core/tactical-intelligence.js');
window.CurrentscyFixtureRecovery=require('../dashboard/fixture-data-recovery.js');
window.CurrentscyContextualLessons=require('../ai-core/contextual-lesson-retrieval.js');window.CURRENTSCY_CONTEXTUAL_MEMORY=audit.read(path.join(__dirname,'../research-ledger/postgame-diagnosis/learning-memory.json'),null);window.CURRENTSCY_CONTEXTUAL_POLICY=audit.read(path.join(__dirname,'../research-ledger/postgame-diagnosis/contextual-validation.json'),null);
window.NFLMatchupIntelligence=require('../dashboard/nfl-matchup-intelligence.js');
window.NFLWinnerEvidence=require('../dashboard/nfl-winner-evidence.js');
window.CurrentscyLive450=require('../dashboard/live-intelligence-v450.js');
window.CurrentscyScore453=require('../dashboard/score-research-v453.js');
window.CurrentscySoccerEvidence=require('../dashboard/soccer-evidence.js');
window.CurrentscyMatchupRecent=require('../dashboard/matchup-recent-evidence.js');
window.CurrentscySoccerProductionLearning=require('../ai-core/soccer-production-learning.js');
window.CurrentscySoccerContext=require('../ai-core/soccer-context.js');
window.CurrentscySoccerScoreFloor=require('../ai-core/soccer-score-floor.js');
window.CurrentscySoccerRecoveryCore=require('../ai-core/soccer-recovery-core.js');
window.CurrentscySoccerTactics=require('../ai-core/soccer-tactical-interactions.js');
window.CurrentscySoccerHybrid=require('../ai-core/soccer-hybrid.js');
window.CurrentscySoccerDrawRisk=require('../ai-core/soccer-draw-risk.js');
window.CurrentscyIndividualProductionLearning=require('../ai-core/individual-production-learning.js');
window.CurrentscyUFCFactors=require('../ai-core/ufc-factor-learning.js');
const adapters={nfl:'football/nfl',ncaa:'football/college-football',nba:'basketball/nba',ncaab:'basketball/mens-college-basketball',nhl:'hockey/nhl',mlb:'baseball/mlb',soccer:'soccer/eng.1',ufc:'mma/ufc'};
const scope=process.argv[2]||'nba',sport=scope.split(':')[0],soccerLeague=scope.split(':')[1]||'eng.1',soccerLoadToken=0;
if(sport==='soccer')adapters.soccer='soccer/'+soccerLeague;
const predictionCache={},isCompletedGame=g=>g.completed===true||/final|post|complete/i.test(String(g.status||''));
const read=(p,d)=>require('../dashboard/market-access.js').sportsOnly(audit.read(path.join(root,p),d));
window.CurrentscyProductionLearning=require('../ai-core/production-learning.js');window.CURRENTSCY_PRODUCTION_POLICY=read('research-ledger/stabilization/production-policy.json',null);
window.CURRENTSCY_PROVIDER_VERIFICATION=read('research-ledger/provider-verification/report.json',null);
window.CURRENTSCY_SOCCER_LEARNING_POLICY=read('research-ledger/stabilization/soccer-policy.json',null);
window.CURRENTSCY_SOCCER_HISTORICAL_PRIOR=read('research-ledger/stabilization/soccer-historical-prior.json',null);
window.CURRENTSCY_SOCCER_HYBRID_POLICY=read('research-ledger/stabilization/soccer-hybrid-policy.json',null);
window.CURRENTSCY_SOCCER_DRAW_POLICY=read('research-ledger/stabilization/soccer-draw-policy.json',null);
window.CURRENTSCY_SOCCER_INTERNATIONAL_DUTY=read('research-ledger/soccer-registry/international-duty.json',null);
window.CURRENTSCY_INDIVIDUAL_POLICY=read('research-ledger/stabilization/individual-policy.json',null);
const ufcProfiles={fighters:read('research-ledger/ufc/latest.json',{}).fighters||[],careers:(()=>{const j=read('research-ledger/ufc/career.json',{});return (j.fighters||[]).map(f=>({...f,bioObservedAt:j.observedAt||null}))})()};
function segment(a,b){const i=html.indexOf(a),j=html.indexOf(b,i+1);if(i<0||j<i)throw Error('Missing browser model boundary '+a);return html.slice(i,j)}
const source=segment('function pacificDay(value)','async function loadTodayPicks')+'\n'+segment('async function individualSchedule(','/* V3.6.27:')+'\n'+segment('function topWinnersForDay(','let selectedUfcCard=null;')+'\n'+segment('function ufcRecord(x)','function ufcCareerRows(')+'\n'+segment('function ufcProjection(g)','function ufcMatchupPanel(')+'\nreturn {pacificDay,fetchSchedule,buildForecasts,topWinnersForDay,ufcProjection,forecasts:predictionCache};';
// Headless model execution deliberately has no browser document or recent-form UI cache.
// Both football leagues and both basketball leagues run this exact production
// source and dependency registry; only the input adapter/policy differs.
function make(fetcher=globalThis.fetch,Clock=Date,options={}){
 const selected=options.scope||scope,league=selected.split(':')[1]||'eng.1';
 const runtime=options.runtime||{...window},cache=options.cache||{},routes={...adapters,soccer:'soccer/'+league};
 if(selected==='ncaa'){
  runtime.CurrentscyNCAAOffense=require('../ai-core/ncaa-offense.js');
  runtime.CurrentscyNCAAProductionLearning=require('../ai-core/ncaa-production-learning.js');
  runtime.CURRENTSCY_NCAA_LEARNING_POLICY=read('research-ledger/stabilization/ncaa-policy.json',null);
  runtime.CURRENTSCY_NCAA_QB_FEEDBACK=require('./ncaa-qb-feedback.cjs').fromLedger();
  for(const [key,file] of Object.entries({OFFICIAL:'official-stats',CFBD:'cfbd-evidence',SDV:'sportsdataverse',DEFENSE:'fbs-prospective-fixtures'}))runtime['CURRENTSCY_NCAA_'+key]=read('research-ledger/ncaa/'+file+'.json',null);
 }
 const timed=(url,opts={})=>fetcher(url,{...opts,signal:opts.signal||AbortSignal.timeout(15000)});
 const evidenceJSON=async url=>{const day=weekly.pacificDate(Clock.now()),code=x=>new Date(x).toISOString().slice(0,10).replace(/-/g,'');const res=await timed(url.replace(/dates=\d+-\d+/,'dates='+code(day)+'-'+code(day+86400000)));if(!res.ok)throw Error('HTTP '+res.status);return res.json()};
 const api=new Function('window','adapters','predictionCache','isCompletedGame','savePregameForecasts','reconcileForecastHistory','soccerLeague','soccerLoadToken','ufcProfiles','fetch','evidenceJSON','Date',source)(runtime,routes,cache,isCompletedGame,()=>{},()=>{},league,soccerLoadToken,options.ufcProfiles||ufcProfiles,timed,evidenceJSON,Clock);
 return {...api,runtime};
}
const api=make(globalThis.fetch,Date,{runtime:window,cache:predictionCache});
// Only a stricter threshold can be adopted; never alter frozen predictions or loosen the initial quality gate.
function learnedSoccerThreshold(report,scope,now){
 const fallback=.65,generated=Date.parse(report?.generatedAt);
 if(!scope.startsWith('soccer:')||report?.schemaVersion!==1||!Number.isFinite(generated)||generated>now||now-generated>48*3600000)return fallback;
 const t=report.scopes?.[scope]?.currentModelThreshold;
 if(t?.eligible!==true||![t.threshold,t.trainCount,t.trainAccuracy,t.holdoutCount,t.holdoutAccuracy,t.holdoutLower95,t.baselineHoldoutAccuracy].every(Number.isFinite)||t.threshold<=fallback||t.threshold>1||t.trainCount<30||t.trainAccuracy<.9||t.holdoutCount<30||t.holdoutAccuracy<.9||t.holdoutLower95<.8||t.holdoutAccuracy<=t.baselineHoldoutAccuracy)return fallback;
 return t.threshold;
}
function buildBoard(games,forecasts,now,report=null,limit=5){
 const minRank=sport==='soccer'?.65:null; // New provisional baseline must not inherit old-model learned thresholds.
 const candidates=ProductionForecast.boardCandidates(scope,games,forecasts,now),checked=candidates.forecasts;
 const day=api.pacificDay(now),ranked=api.topWinnersForDay(candidates.games.filter(g=>checked[g.id]?.winner&&(minRank===null||checked[g.id].rankScore>=minRank)),checked,now,sport,limit);
 return {day,scope,...(sport==='soccer'?{modelVersion:ranked.some(g=>forecasts[g.id]?.modelVersion===window.CurrentscySoccerHybrid.VERSION)?window.CurrentscySoccerHybrid.VERSION:window.CurrentscySoccerContext.VERSION,selectionPolicy:{minRank,learned:minRank>.65}}:{}),observedAt:new Date(now).toISOString(),scheduled:games.length,entries:ranked.map(g=>({id:g.id,date:g.date,identity:(g.competitors||[]).map(x=>String(x.team?.id||'')).join(':'),...(sport==='soccer'?{venueIdentity:['away','home'].map(side=>String(g.competitors.find(c=>c.homeAway===side).team.id)).join(':')}:{}),capturedAt:new Date(now).toISOString(),game:g,forecast:checked[g.id]})),calibrated:false};
}
// Discovery already validated the competition and fetched each day in
// its window. Reuse that short-lived receipt instead of asking the provider
// for the same schedule in every daily matrix job.
function registeredSchedule(snapshot,league,now,includeTomorrow=false){
 const R=require('../dashboard/soccer-competition-registry.js');
 if(!R.validSnapshot(snapshot,now)||snapshot.day!==api.pacificDay(now)||now-Date.parse(snapshot.observedAt)>=30*60000)return null;
 const matches=snapshot.competitions.filter(c=>c.id===league);
 if(matches.length!==1)return null;
 const c=matches[0];
 if(!Array.isArray(c.failedDates)||c.failedDates.length||
    !(c.coverage==='14-day'||c.coverage==='visibility-window'&&c.windowDays>=R.visibilityDays(league)))return null;
 const seen=new Set(),games=[];
 for(const e of c.games){
  if(api.pacificDay(e.date)!==snapshot.day&&!(includeTomorrow&&api.pacificDay(e.date)===api.pacificDay(now+86400000)))continue;
  const game=e.game;
  if(!/^\d+$/.test(game.id)||seen.has(String(game.id))||!window.CurrentscySoccerEvidence.sides(game))return null;
  if(Date.parse(game.date)>now&&(game.statusState!=='pre'||game.completed!==false))return null;
  seen.add(String(game.id));games.push(game);
 }
 return {games,failedDays:[],observedAt:snapshot.observedAt};
}
async function main(){
 if(!adapters[sport])throw Error('Unknown daily scope '+scope);
 if(sport==='nfl')return nflWeekly();
 if(sport==='ncaa')return require('./ncaa-daily.cjs').main();
 const start=Date.now(),day=api.pacificDay(start),file=path.join(root,'research-ledger/daily',scope.replace(':','-'),day+'.json');
 let prior;try{prior=JSON.parse(fs.readFileSync(file,'utf8'))}catch(_){}
 // Existing board remains immutable; continue collecting newly eligible matchup forecasts.
 const verified=sport==='soccer'?registeredSchedule(read('research-ledger/soccer-registry/latest.json',null),soccerLeague,start,true):null;
 const result=verified||await api.fetchSchedule(sport,sport==='soccer'),next=new Date(weekly.pacificDate(start)+86400000).toISOString().slice(0,10).replace(/-/g,'');
 if(sport==='ufc'&&result.cards?.length){const dest=path.join(root,'research-ledger/ufc/schedule.json');fs.writeFileSync(dest,JSON.stringify(result)+'\n');console.log(JSON.stringify({ufcCards:result.cards.length,bouts:result.games.length,partialRequests:result.failedDays.length}));}
 const partial=result.failedDays.some(d=>sport==='ufc'?!result.cards?.length:d===day||d===next);
 const games=result.games.filter(g=>api.pacificDay(g.date)===day);
 const observed=result.games.filter(g=>[day,next].includes(api.pacificDay(g.date)));
 capture.save(scope,observed,Date.now(),{partial,day});
 // Capture tomorrow before midnight where the existing schedule already supplies it.
 // Partial coverage may yield valid individual forecasts; it must not publish a definitive board.
 const future=observed.filter(g=>Date.parse(g.date)>Date.now()&&!isCompletedGame(g)&&!/cancel|postpon|abandon|suspend/i.test(g.status||''));
 if(sport==='soccer'&&future.length){try{window.CURRENTSCY_SOCCER_EVIDENCE=await require('./soccer-evidence.cjs').collect(soccerLeague,future)}catch(e){console.warn('Soccer evidence collection failed',e.message)}}
 // Capture basketball evidence before any headless forecast or board selection; frozen boards stay immutable.
 const preselection=['nba','ncaab'].includes(scope)?require('./basketball-preselection.cjs').capture(scope,future):{};
 // Pinned soccer board does not prevent later matchup capture.
 if(future.length){
  if(sport==='ufc'){predictionCache.ufc=Object.fromEntries(future.map(g=>[g.id,api.ufcProjection(g)]).filter(([,p])=>p?.eligible||p?.individualLearning||p?.ufcFactorLearning))}
  else await api.buildForecasts(sport,future);
 }
 if(['nba','ncaab'].includes(scope))for(const g of future){const p=predictionCache[sport]?.[g.id],ref=require('./basketball-preselection.cjs').link(scope,g,preselection[String(g.id)],Date.now());if(p&&ref)predictionCache[sport][g.id]={...p,basketballPreselection:ref,...(p.productionBoardBaseline?{productionBoardBaseline:{...p.productionBoardBaseline,basketballPreselection:ref}}:{})};}
 const now=Date.now();if(api.pacificDay(now)!==day)throw Error('Pacific date changed during forecast collection');
 const boardForecasts=ProductionForecast.forBoard(sport,predictionCache[sport]);
 capture.save(scope,observed,now,{partial,day,reason:g=>future.includes(g)?(audit.makeRecord(scope,g,predictionCache[sport]?.[g.id],now)?'pregame-record-created':'forecast-unavailable-or-ineligible'):null});
 if(partial){audit.teamBoard(scope,{day,observedAt:new Date(now).toISOString(),entries:[]},predictionCache[sport]||{},future);console.warn('Partial schedule; qualified matchup records retained, board unchanged:',scope);return;}
 const pinned=prior?.day===day&&prior.entries?.length,report=read('research-ledger/pick-audit/report.json',null),board=pinned?prior:buildBoard(games,boardForecasts,now,report);
 if(!pinned&&board.entries.length){const pool=buildBoard(games,boardForecasts,now,report,Infinity);board.entries=require('./capture-selection.cjs').choose(scope,'top',day,pool.entries,board.entries,now)}
 await upset.publish(scope,day,future.filter(g=>api.pacificDay(g.date)===day),boardForecasts,window.CURRENTSCY_SOCCER_EVIDENCE,predictionCache[sport]||{}).catch(e=>console.warn('Upset publication:',e.message));
 if(!board.entries.length&&future.length&&sport!=='soccer'&&sport!=='ufc'){audit.teamBoard(scope,{day,observedAt:new Date(now).toISOString(),entries:[]},predictionCache[sport]||{},future);console.warn('No qualified board; preserved individual forecasts and observed fixtures:',scope);return;}
 // A cup with little regulation history must not discard verified quotes or
 // suppress other competitions. An empty board remains eligible for retry.
 if(sport==='soccer'&&!pinned&&future.length){
  const modeled=future.filter(g=>predictionCache[sport]?.[g.id]).length;
  board.forecastCoverage={upcoming:future.length,modeled};
  if(!modeled){board.status='insufficient-evidence';console.warn('Missing forecast inputs for '+scope+'; retry on next refresh')}
 }
 fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,JSON.stringify(board)+'\n');audit.teamBoard(scope,board,predictionCache[sport]||{},future);console.log(JSON.stringify({scope,day,scheduled:games.length,picks:board.entries.map(e=>e.forecast.winner),...(sport==='soccer'?{history:window.CURRENTSCY_SOCCER_HISTORY_HEALTH||null}:{})}));
}
// Capture the next scheduled NFL week in shadow, without advancing the visible frozen board.
function nextResearchWeek(games,current,now){
 return weekly.groupWeeks(games).find(w=>w.weekKey>current.weekKey&&w.slate.some(g=>Date.parse(g.date)>now&&Date.parse(g.date)<=now+7*86400000&&!isCompletedGame(g)&&!/cancel|postpon|suspend|abandon/i.test(g.status||'')))||null;
}
async function captureNextNFLWeek(games,current,now){
 const next=nextResearchWeek(games,current,now);if(!next)return;
 const fixtures=next.slate.filter(g=>Date.parse(g.date)>Date.now()&&!isCompletedGame(g)&&!/cancel|postpon|suspend|abandon/i.test(g.status||''));
 if(!fixtures.length)return;
 try{
  window.CURRENTSCY_NFL_EVIDENCE=await require('./nfl-winner-evidence.cjs').collect(fixtures,next.weekKey);
  await api.buildForecasts('nfl',fixtures);const forecasts=predictionCache.nfl||{};
  audit.teamBoard('nfl',{weekKey:next.weekKey,observedAt:new Date().toISOString(),entries:[]},forecasts,fixtures);
 }catch(e){console.warn('Next-week NFL research capture:',e.message)}
}
// A real nonempty board stays frozen. An empty board is an availability
// observation, not a set of picks: retry while this official week is open.
function frozenNFLWeekly(board){return Array.isArray(board?.entries)&&board.entries.length>0;}
// Persist the complete scoreboard independently of whether this week's picks are frozen.
function saveNFLSchedule(result,now){
 if(result.failedDays?.length||result.requestedDays!==23||!Array.isArray(result.games)||!result.games.length)return;
 const monday=Date.parse(weekly.mondayKey(now)+'T00:00:00Z'),start=monday-7*86400000,code=t=>new Date(t).toISOString().slice(0,10).replace(/-/g,'');
 const file=path.join(root,'research-ledger/nfl/schedule.json');
 const games=result.games.map(({sportsbookOdds,sportsbookObservedAt,...g})=>g);
 fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,JSON.stringify({schemaVersion:1,source:'ESPN complete NFL scoreboard',observedAt:new Date(now).toISOString(),requestedDays:23,windowStart:code(start),windowEnd:code(start+22*86400000),games})+'\n');
}
async function nflWeekly(){
 const requestedAt=Date.now(),result=await api.fetchSchedule('nfl'),now=Date.now();
 capture.save('nfl',result.games,now,{partial:!!result.failedDays.length,day:api.pacificDay(now)});
 if(result.failedDays.length){
  const future=result.games.filter(g=>Date.parse(g.date)>Date.now()&&!isCompletedGame(g)&&api.pacificDay(g.date)<=api.pacificDay(now+86400000));
  if(future.length){await api.buildForecasts('nfl',future);audit.teamBoard('nfl',{observedAt:new Date().toISOString(),entries:[]},predictionCache.nfl||{},future);}
  console.warn('Incomplete NFL schedule; weekly board unchanged');return;
 }
 if(weekly.mondayKey(requestedAt)===weekly.mondayKey(now))saveNFLSchedule(result,now);
 const cohort=weekly.cohort(result.games,now);if(!cohort.weekKey||cohort.allFinal||!cohort.slate.length)return;
 const file=path.join(root,'research-ledger/weekly/nfl',cohort.weekKey+'.json');let prior;try{prior=JSON.parse(fs.readFileSync(file,'utf8'))}catch(_){}
 const future=cohort.slate.filter(g=>Date.parse(g.date)>Date.now()&&!isCompletedGame(g));if(future.length){try{window.CURRENTSCY_NFL_EVIDENCE=await require('./nfl-winner-evidence.cjs').collect(future,cohort.weekKey)}catch(e){console.warn('NFL evidence collection:',e.message)}}
 if(frozenNFLWeekly(prior)){if(future.length){await api.buildForecasts('nfl',future);audit.teamBoard('nfl',{...prior,observedAt:new Date().toISOString()},predictionCache.nfl||{},future);await upset.publish('nfl',cohort.weekKey,future,predictionCache.nfl||{},window.CURRENTSCY_NFL_EVIDENCE,predictionCache.nfl||{}).catch(e=>console.warn('Upset publication:',e.message))}else {audit.teamBoard('nfl',prior);await captureNextNFLWeek(result.games,cohort,now)}return}
 if(!future.length){await captureNextNFLWeek(result.games,cohort,now);return;}
 await api.buildForecasts('nfl',future);const captured=Date.now(),f=predictionCache.nfl||{},qualified=ProductionForecast.boardCandidates('nfl',result.games,f,captured),weeklyF=qualified.forecasts,selection=weekly.selectNFLWeekly(result.games,weeklyF,captured);if(selection.weekKey!==cohort.weekKey)return;
 const board={weekKey:cohort.weekKey,weekNumber:cohort.weekNumber,scope:'nfl',modelVersion:'nfl-v4.2.15',observedAt:new Date(captured).toISOString(),entries:selection.ranked.filter(g=>weeklyF[g.id]?.winner&&g.competitors?.some(c=>c.team?.displayName===weeklyF[g.id].winner)).map(g=>({id:g.id,date:g.date,game:g,capturedAt:new Date(captured).toISOString(),forecast:weeklyF[g.id]})),calibrated:false};
 if(!board.entries.length&&!Object.keys(f).length)return;fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,JSON.stringify(board)+'\n');audit.teamBoard('nfl',board,f,future,captured);await upset.publish('nfl',cohort.weekKey,future,f,window.CURRENTSCY_NFL_EVIDENCE,f).catch(e=>console.warn('Upset publication:',e.message));
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});
module.exports={registeredSchedule,make,buildBoard,api,learnedSoccerThreshold,nextResearchWeek,frozenNFLWeekly};
