/* Daily Top Winners: run the existing browser model before kickoff, on GitHub Actions. */
const fs=require('node:fs'),path=require('node:path'),audit=require('./pick-audit.cjs');
const upset=require('./upset-picks.cjs');
const root=path.join(__dirname,'..'),html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const weekly=require('../weekly-picks.js'),D=require('../ai-core/ncaa-daily.js'),events=require('../ai-core/events.js'),period=require('../period-score.js');
const U=require('../ai-core/ufc.js'),C=require('../ai-core/ufc-career.js');
const window={CurrentscyWeeklyPicks:weekly,CurrentscyNCAADaily:D,CurrentscyEvents:events,CurrentscyPeriodScore:period,CurrentscyUFC:U,CurrentscyUFCCareer:C};
window.CurrentscyFixtureRecovery=require('../fixture-data-recovery.js');
window.NFLMatchupIntelligence=require('../nfl-matchup-intelligence.js');
window.NFLWinnerEvidence=require('../nfl-winner-evidence.js');
window.CurrentscyLive450=require('../live-intelligence-v450.js');
window.CurrentscyScore453=require('../score-research-v453.js');
window.CurrentscySoccerEvidence=require('../soccer-evidence.js');
window.CurrentscySoccerProductionLearning=require('../ai-core/soccer-production-learning.js');
window.CurrentscyIndividualProductionLearning=require('../ai-core/individual-production-learning.js');
const adapters={nfl:'football/nfl',nba:'basketball/nba',ncaab:'basketball/mens-college-basketball',nhl:'hockey/nhl',mlb:'baseball/mlb',soccer:'soccer/eng.1',ufc:'mma/ufc'};
const scope=process.argv[2]||'nba',sport=scope.split(':')[0],soccerLeague=scope.split(':')[1]||'eng.1',soccerLoadToken=0;
if(sport==='soccer')adapters.soccer='soccer/'+soccerLeague;
const predictionCache={},isCompletedGame=g=>g.completed===true||/final|post|complete/i.test(String(g.status||''));
const read=(p,d)=>{try{return JSON.parse(fs.readFileSync(path.join(root,p),'utf8'))}catch(_){return d}};
window.CurrentscyNFLProductionLearning=require('../ai-core/nfl-production-learning.js');window.CURRENTSCY_NFL_LEARNING_POLICY=read('research-ledger/stabilization/nfl-policy.json',null);
window.CURRENTSCY_SCORE_PILOT_REPORT=read('research-ledger/live-intelligence/score-validation-v453.json',null);
window.CURRENTSCY_SCORE_PILOT_ARCHIVED=new Set();
if(sport==='nfl'){const folder=path.join(root,'research-ledger/pick-audit/predictions/nfl');if(fs.existsSync(folder))for(const file of fs.readdirSync(folder).filter(x=>x.endsWith('.json')))for(const p of read('research-ledger/pick-audit/predictions/nfl/'+file,[]))if(p.kind==='matchup'&&Number.isFinite(Date.parse(p.kickoff)))window.CURRENTSCY_SCORE_PILOT_ARCHIVED.add(String(p.gameId)+'|'+new Date(p.kickoff).toISOString())}
const nflWithoutTrial=f=>Object.fromEntries(Object.entries(f||{}).map(([k,p])=>[k,p.scorePilot?p.nflWeeklyBaseline:p]));
window.CurrentscyProductionLearning=require('../ai-core/production-learning.js');window.CURRENTSCY_PRODUCTION_POLICY=read('research-ledger/stabilization/production-policy.json',null);
window.CURRENTSCY_SOCCER_LEARNING_POLICY=read('research-ledger/stabilization/soccer-policy.json',null);
window.CURRENTSCY_INDIVIDUAL_POLICY=read('research-ledger/stabilization/individual-policy.json',null);
const ufcProfiles={fighters:read('research-ledger/ufc/latest.json',{}).fighters||[],careers:read('research-ledger/ufc/career.json',{}).fighters||[]};
function segment(a,b){const i=html.indexOf(a),j=html.indexOf(b,i+1);if(i<0||j<i)throw Error('Missing browser model boundary '+a);return html.slice(i,j)}
const source=segment('function pacificDay(value)','async function loadTodayPicks')+'\n'+segment('async function individualSchedule(id)','/* V3.6.27:')+'\n'+segment('function topWinnersForDay(','let selectedUfcCard=null;')+'\n'+segment('function ufcRecord(x)','function ufcCareerRows(')+'\n'+segment('function ufcProjection(g)','function ufcMatchupPanel(')+'\nreturn {pacificDay,fetchSchedule,buildForecasts,topWinnersForDay,ufcProjection,forecasts:predictionCache};';
// Headless model execution deliberately has no browser document or recent-form UI cache.
function make(fetcher=globalThis.fetch,Clock=Date){
 const timed=(url,opts={})=>fetcher(url,{...opts,signal:opts.signal||AbortSignal.timeout(15000)});
 const evidenceJSON=async url=>{const day=weekly.pacificDate(Clock.now()),code=x=>new Date(x).toISOString().slice(0,10).replace(/-/g,'');const res=await timed(url.replace(/dates=\d+-\d+/,'dates='+code(day)+'-'+code(day+86400000)));if(!res.ok)throw Error('HTTP '+res.status);return res.json()};
 return new Function('window','adapters','predictionCache','isCompletedGame','savePregameForecasts','reconcileForecastHistory','soccerLeague','soccerLoadToken','ufcProfiles','fetch','evidenceJSON','Date',source)(window,adapters,predictionCache,isCompletedGame,()=>{},()=>{},soccerLeague,soccerLoadToken,ufcProfiles,timed,evidenceJSON,Clock);
}
const api=make();
// Only a stricter threshold can be adopted; never alter frozen predictions or loosen the initial quality gate.
function learnedSoccerThreshold(report,scope,now){
 const fallback=.65,generated=Date.parse(report?.generatedAt);
 if(!scope.startsWith('soccer:')||report?.schemaVersion!==1||!Number.isFinite(generated)||generated>now||now-generated>48*3600000)return fallback;
 const t=report.scopes?.[scope]?.currentModelThreshold;
 if(t?.eligible!==true||![t.threshold,t.trainCount,t.trainAccuracy,t.holdoutCount,t.holdoutAccuracy,t.holdoutLower95,t.baselineHoldoutAccuracy].every(Number.isFinite)||t.threshold<=fallback||t.threshold>1||t.trainCount<30||t.trainAccuracy<.9||t.holdoutCount<30||t.holdoutAccuracy<.9||t.holdoutLower95<.8||t.holdoutAccuracy<=t.baselineHoldoutAccuracy)return fallback;
 return t.threshold;
}
function buildBoard(games,forecasts,now,report=null,limit=5){
 const minRank=sport==='soccer'?learnedSoccerThreshold(report,scope,now):null;
 const day=api.pacificDay(now),ranked=api.topWinnersForDay(games.filter(g=>forecasts[g.id]?.winner&&(minRank===null||forecasts[g.id].rankScore>=minRank)),forecasts,now,sport,limit);
 return {day,scope,...(sport==='soccer'?{modelVersion:'soccer-v4.2.14',selectionPolicy:{minRank,learned:minRank>.65}}:{}),observedAt:new Date(now).toISOString(),scheduled:games.length,entries:ranked.map(g=>({id:g.id,date:g.date,identity:(g.competitors||[]).map(x=>String(x.team?.id||'')).join(':'),...(sport==='soccer'?{venueIdentity:['away','home'].map(side=>String(g.competitors.find(c=>c.homeAway===side).team.id)).join(':')}:{}),capturedAt:new Date(now).toISOString(),game:g,forecast:forecasts[g.id]})),calibrated:false};
}
async function main(){
 if(!adapters[sport])throw Error('Unknown daily scope '+scope);
 if(sport==='nfl')return nflWeekly();
 const start=Date.now(),day=api.pacificDay(start),file=path.join(root,'research-ledger/daily',scope.replace(':','-'),day+'.json');
 let prior;try{prior=JSON.parse(fs.readFileSync(file,'utf8'))}catch(_){}
 // Existing board remains immutable; continue collecting newly eligible matchup forecasts.
 const result=await api.fetchSchedule(sport),next=new Date(weekly.pacificDate(start)+86400000).toISOString().slice(0,10).replace(/-/g,'');
 if(sport==='ufc'&&result.cards?.length){const dest=path.join(root,'research-ledger/ufc/schedule.json');fs.writeFileSync(dest,JSON.stringify(result)+'\n');console.log(JSON.stringify({ufcCards:result.cards.length,bouts:result.games.length,partialRequests:result.failedDays.length}));}
 if(result.failedDays.some(d=>sport==='ufc'?!result.cards?.length:d===day||d===next))throw Error('Incomplete daily schedule '+scope);
 const games=result.games.filter(g=>api.pacificDay(g.date)===day);
 const future=games.filter(g=>Date.parse(g.date)>Date.now()&&!isCompletedGame(g)&&!/cancel|postpon|abandon|suspend/i.test(g.status||''));
 if(sport==='soccer'&&future.length){try{window.CURRENTSCY_SOCCER_EVIDENCE=await require('./soccer-evidence.cjs').collect(soccerLeague,future)}catch(e){console.warn('Soccer evidence collection failed',e.message)}}
 // Pinned soccer board does not prevent later matchup capture.
 if(future.length){
  if(sport==='ufc'){predictionCache.ufc=Object.fromEntries(future.map(g=>[g.id,api.ufcProjection(g)]).filter(([,p])=>p?.eligible||p?.individualLearning))}
  else await api.buildForecasts(sport,future);
 }
 const now=Date.now();if(api.pacificDay(now)!==day)throw Error('Pacific date changed during forecast collection');
 const boardForecasts=sport==='soccer'?window.CurrentscySoccerProductionLearning.boardForecasts(predictionCache[sport]):sport==='ufc'?Object.fromEntries(Object.entries(window.CurrentscyIndividualProductionLearning.boardForecasts(predictionCache[sport])).filter(([,p])=>p.eligible)):Object.fromEntries(Object.entries(predictionCache[sport]||{}).map(([k,p])=>[k,p.productionBoardBaseline||p]));
 const pinned=prior?.day===day&&prior.entries?.length,report=read('research-ledger/pick-audit/report.json',null),board=pinned?prior:buildBoard(games,boardForecasts,now,report);
 if(!pinned&&board.entries.length){const pool=buildBoard(games,boardForecasts,now,report,Infinity);board.entries=require('./capture-selection.cjs').choose(scope,'top',day,pool.entries,board.entries,now)}
 await upset.publish(scope,day,future,boardForecasts,window.CURRENTSCY_SOCCER_EVIDENCE,predictionCache[sport]||{}).catch(e=>console.warn('Upset publication:',e.message));
 if(!board.entries.length&&future.length&&sport!=='soccer'&&sport!=='ufc')throw Error('No supported pregame predictions yet for '+scope);
 if(sport==='soccer'&&future.length&&!Object.keys(predictionCache[sport]||{}).length)throw Error('Soccer forecast inputs unavailable; retry rather than declare no qualifying picks');
 fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,JSON.stringify(board)+'\n');audit.teamBoard(scope,board,predictionCache[sport]||{},future);console.log(JSON.stringify({scope,day,scheduled:games.length,picks:board.entries.map(e=>e.forecast.winner)}));
}
function prepareNFLWeek(cohort,forecasts,games,now){const file=path.join(root,'research-ledger/stabilization/nfl-weeks.json'),rows=audit.read(file,[]),M=window.CurrentscyNFLProductionLearning,L=require('./nfl-production-learning.cjs');let record=rows.some(x=>x.weekKey===cohort.weekKey)?null:L.freezeWeek(cohort,forecasts,now),weeklyF=M.weeklyForecasts(forecasts,!!record?.activationId),selection=weekly.selectNFLWeekly(games,weeklyF,now);if(record&&JSON.stringify(selection.ranked.map(g=>String(g.id)))!==JSON.stringify(record.activationId?record.candidate:record.baseline)){record=null;weeklyF=M.weeklyForecasts(forecasts,false);selection=weekly.selectNFLWeekly(games,weeklyF,now)}return {weeklyF,selection,record,file,rows}}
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
  // Research only: prohibit the bounded production trial from affecting early shadow captures.
  const saved=window.CURRENTSCY_SCORE_PILOT_REPORT;window.CURRENTSCY_SCORE_PILOT_REPORT=null;
  try{await api.buildForecasts('nfl',fixtures);const forecasts=predictionCache.nfl||{};audit.teamBoard('nfl',{weekKey:next.weekKey,observedAt:new Date().toISOString(),entries:[]},forecasts,fixtures);}
  finally{window.CURRENTSCY_SCORE_PILOT_REPORT=saved;}
 }catch(e){console.warn('Next-week NFL research capture:',e.message)}
}
async function nflWeekly(){
 const result=await api.fetchSchedule('nfl'),now=Date.now();if(result.failedDays.length)throw Error('Incomplete NFL schedule; weekly board unchanged');
 const cohort=weekly.cohort(result.games,now);if(!cohort.weekKey||cohort.allFinal||!cohort.slate.length)return;
 const file=path.join(root,'research-ledger/weekly/nfl',cohort.weekKey+'.json');let prior;try{prior=JSON.parse(fs.readFileSync(file,'utf8'))}catch(_){}
 const future=cohort.slate.filter(g=>Date.parse(g.date)>Date.now()&&!isCompletedGame(g));if(future.length){try{window.CURRENTSCY_NFL_EVIDENCE=await require('./nfl-winner-evidence.cjs').collect(future,cohort.weekKey)}catch(e){console.warn('NFL evidence collection:',e.message)}}
 if(prior?.entries?.length||prior?.modelVersion==='nfl-v4.2.15'){if(future.length){await api.buildForecasts('nfl',future);audit.teamBoard('nfl',{...prior,observedAt:new Date().toISOString()},predictionCache.nfl||{},future);await upset.publish('nfl',cohort.weekKey,future,nflWithoutTrial(predictionCache.nfl),window.CURRENTSCY_NFL_EVIDENCE,predictionCache.nfl||{}).catch(e=>console.warn('Upset publication:',e.message))}else {audit.teamBoard('nfl',prior);await captureNextNFLWeek(result.games,cohort,now)}return}
 if(!future.length){await captureNextNFLWeek(result.games,cohort,now);return;}
 await api.buildForecasts('nfl',future);const captured=Date.now(),f=predictionCache.nfl||{},prepared=prepareNFLWeek(cohort,f,result.games,captured),{weeklyF,selection}=prepared;if(selection.weekKey!==cohort.weekKey)return;
 const board={weekKey:cohort.weekKey,weekNumber:cohort.weekNumber,scope:'nfl',modelVersion:'nfl-v4.2.15',observedAt:new Date(captured).toISOString(),entries:selection.ranked.filter(g=>weeklyF[g.id]?.winner&&g.competitors?.some(c=>c.team?.displayName===weeklyF[g.id].winner)).map(g=>({id:g.id,date:g.date,game:g,capturedAt:new Date(captured).toISOString(),forecast:weeklyF[g.id]})),calibrated:false};
 if(!board.entries.length&&!Object.keys(f).length)return;fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,JSON.stringify(board)+'\n');if(prepared.record){prepared.rows.push({...prepared.record,publishedSelection:board.entries.map(e=>String(e.id))});audit.write(prepared.file,prepared.rows)}audit.teamBoard('nfl',board,f,future);await upset.publish('nfl',cohort.weekKey,future,nflWithoutTrial(f),window.CURRENTSCY_NFL_EVIDENCE,f).catch(e=>console.warn('Upset publication:',e.message));
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});
module.exports={make,buildBoard,api,learnedSoccerThreshold,nextResearchWeek};
