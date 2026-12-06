/* V4.1.0 deployment smoke test: public GitHub Pages + archived AI review asset.
 * Does NOT require or reveal any account secrets. It does not deploy Cloudflare.
 */
const website='https://currentscy.github.io/Currentscy-Picks/';
const worker='https://currentscy-picks-api.johnnybawmie.workers.dev';
async function get(url){
 const ctl=new AbortController(),t=setTimeout(()=>ctl.abort(),13000);
 try{
  const r=await fetch(url,{signal:ctl.signal,headers:{Accept:'application/json,text/html;q=.9'}});
  return {status:r.status,text:await r.text()};
 }catch(e){return {status:null,error:e.name==='AbortError'?'timeout':'network-unavailable',text:''}}
 finally{clearTimeout(t)}
}
const pause=ms=>new Promise(done=>setTimeout(done,ms));
async function run(){
 let page,client,reviews;
 for(let attempt=1;attempt<=9;attempt++){
  [page,client,reviews]=await Promise.all([
   get(website),get(website+'research-ledger-bridge.js'),
   get(website+'research-ledger/ai/game-reviews.json')
  ]);
  if(page.status===200&&/BUILD V4\.(?:1\.[2-9]|2\.\d+|3\.\d+|4\.\d+)\b/.test(page.text)&&
     client.status===200&&client.text.includes('CurrentscyResearch')&&
     reviews.status===200)break;
  if(attempt<9)await pause(12000);
 }
 let review=null;
 try{review=JSON.parse(reviews.text)}catch{}
 const result={
  version:page?.text.match(/BUILD (V4\.(?:1|2|3|4)\.\d+)\b/)?.[1]||null,publicSiteStatus:page?.status,
  versionVisible:/BUILD V4\.(?:1\.[2-9]|2\.\d+|3\.\d+|4\.\d+)\b/.test(page?.text||''),
  browserBridgeStatus:client?.status,archivedAIReportStatus:reviews?.status,
  archiveVersion:review?.version||null,
  successfulAIReviews:review?.successfulAIReviews??null,
  aiProviders:Array.isArray(review?.providersUsed)?review.providersUsed:[],
  filesPublished:page?.status===200&&client?.status===200&&reviews?.status===200,
  limitations:'Site and archive checks do not prove independent evidence verification or live Cloudflare API-key bindings'
 };
 const [tactics,evidence,weekly,period,periodCSS,learning,soccerLearning,soccerCSS,soccerStatus,soccerCurrent,soccerForecasts,soccerResearch,soccerResearchCSS]=await Promise.all([
  get(website+'ai-core/tactics.js'),get(website+'ai-core/evidence.js'),get(website+'weekly-picks.js'),get(website+'period-score.js'),get(website+'period-score.css'),get(website+'nfl-game-learning.js'),get(website+'soccer-game-learning.js'),get(website+'soccer-game-learning.css'),get(website+'research-ledger/live/soccer-live-status.json'),get(website+'research-ledger/live/soccer-latest.json'),get(website+'research-ledger/live/soccer-forecasts.json'),get(website+'soccer-research.js'),get(website+'soccer-research.css')
 ]);
 result.sportPeriodTimelinePublished=period.status===200&&periodCSS.status===200&&
  period.text.includes('CurrentscyPeriodScore')&&period.text.includes('End Q1')&&
  period.text.includes('length:9')&&period.text.includes(' inning')&&period.text.includes('Round 1')&&
  period.text.includes('predictHistorical')&&period.text.includes('historical-per-period-matchup')&&
  page.text.includes('src="./period-score.js"')&&page.text.includes('periodScorePanel(sp,g,p)')&&
  page.text.includes('CurrentscyPeriodScore?.predictHistorical(id,a,h,{kickoff:g.date})')&&
  page.text.includes('This period only: ')&&
  !page.text.includes('Quarter scoring · historical share allocation');
 result.nflLearningModulePublished=learning.status===200&&learning.text.includes('NFLGameLearning')&&
  learning.text.includes('New prediction after actual halftime')&&
  learning.text.includes('fourth-quarter scoring excludes overtime')&&
  page.text.includes('src="./nfl-game-learning.js"')&&page.text.includes('window.NFLGameLearning.render(g)');
 let soccerLiveData=null,soccerGames=null,soccerSaved=null;
 try{soccerLiveData=JSON.parse(soccerStatus.text);soccerGames=JSON.parse(soccerCurrent.text);soccerSaved=JSON.parse(soccerForecasts.text)}catch{}
 result.soccerEventLearnerPublished=soccerLearning.status===200&&soccerCSS.status===200&&
  soccerLearning.text.includes('SoccerLiveLearning')&&
  soccerLearning.text.includes('injury reported explicitly')&&
  /src="\.\/soccer-game-learning\.js(?:\?v=\d+)?"/.test(page.text)&&
  page.text.includes('window.SoccerLiveLearning.render(g,soccerLeague)')&&
  page.text.includes('refreshSoccerGameLearning');
 result.soccerPlayerAndTendencyResearchPublished=soccerResearch.status===200&&soccerResearchCSS.status===200&&
  soccerResearch.text.includes('CurrentscySoccerResearch')&&
  soccerResearch.text.includes('teamMatchesWithOutcome')&&
  page.text.includes('src="./soccer-research.js"')&&
  page.text.includes('window.SoccerLiveLearning.players(g,soccerLeague)')&&
  page.text.includes('window.SoccerLiveLearning.trends(g,soccerLeague)');
 result.soccerRecorderPublished=soccerStatus.status===200&&soccerCurrent.status===200&&soccerForecasts.status===200&&
  !!soccerLiveData?.observedAt&&!!soccerGames?.games&&Array.isArray(soccerSaved);
 result.soccerStoredReforecasts=Array.isArray(soccerSaved)?soccerSaved.length:null;
 result.gameTabsOwnedByCorrectSections=page.status===200&&
  page.text.includes("state.tab==='Players'?'<section")&&
  page.text.includes("gameEvidencePanel(sp,g)+'</section>'+playerPicksSection(sp,g)")&&
  !page.text.includes("heading('Significant injury impact')");
 result.nflWeeklySelectorStatus=weekly.status;
 result.nflWeeklySelectorPublished=weekly.status===200&&weekly.text.includes('CurrentscyWeeklyPicks')&&weekly.text.includes('footballWeekKey')&&weekly.text.includes('mergeNFLWeekResults')&&weekly.text.includes('weeklyBoard')&&page.text.includes('src="./weekly-picks.js"')&&page.text.includes('refreshNFLWeekAfterFinal');
 result.aiTacticalEngineStatus=tactics.status;
 result.evidenceGateStatus=evidence.status;
 result.aiFoundationPublished=tactics.status===200&&evidence.status===200&&
  tactics.text.includes('CurrentscyEngine')&&evidence.text.includes('CurrentscyEvidence');
 const health=await get(worker+'/ai-health');
 try{
  const p=JSON.parse(health.text);
  result.cloudflareAIHealthStatus=health.status;
  result.cloudflareConfigured=p.configured===true;
  result.cloudflareRevision=p.revision||null;
 }catch{result.cloudflareAIHealthStatus=health.status;result.cloudflareConfigured=false}
 console.log(JSON.stringify(result,null,2));
 if(!result.versionVisible||!result.filesPublished||!result.aiFoundationPublished||!result.nflWeeklySelectorPublished||!result.gameTabsOwnedByCorrectSections||!result.sportPeriodTimelinePublished||!result.nflLearningModulePublished||!result.soccerEventLearnerPublished||!result.soccerPlayerAndTendencyResearchPublished||!result.soccerRecorderPublished||!['V3.7.6','V4.0.0'].includes(review?.version)||
    !(review?.successfulAIReviews>0))process.exitCode=1;
}
await run();
