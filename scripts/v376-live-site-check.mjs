/* V4.1.0 deployment smoke test: public GitHub Pages + archived AI review asset.
 * Does NOT require or reveal any account secrets. It does not deploy Cloudflare.
 */
import {readFileSync} from 'node:fs';
import workloadValidation from './workload-standard.cjs';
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
// The provider can return an HTML outage page. Check both the response
// status and schema before using a scoreboard or team schedule as proof.
async function readESPNSchedule(url){
 const first=await get(url);
 let p=first;
 if([502,503,504].includes(first.status)||first.status===200&&/^\s*</.test(first.text)){
  p=await get(url.replace('https://site.api.espn.com/','https://site.web.api.espn.com/'));
 }
 if(p.status!==200)throw Error('Schedule HTTP '+p.status+' '+url);
 const data=JSON.parse(p.text);
 if(!Array.isArray(data?.events))throw Error('Missing schedule events '+url);
 return data;
}
async function run(){
 const expectedHTML=readFileSync('index.html','utf8'),readBuild=html=>html.match(/<div class="build-number">BUILD ([Vv][56]\.\d+(?:\.\d+)*|V4\.(?:1\.(?:[2-9]|\d{2,})|[2-9]\d*(?:\.\d+)*))<\/div>/)?.[1]||null,expectedVersion=readBuild(expectedHTML);
 if(!expectedVersion)throw Error('Missing or invalid checked-out build label');
 const recentAsset=expectedHTML.match(/src="\.\/(dashboard\/matchup-recent-evidence\.js\?v=[^"\s]+)"/)?.[1];if(!recentAsset)throw Error('Expected recent-matchup asset missing from checked-out HTML');
 const parlayAsset=expectedHTML.match(/src="\.\/(dashboard\/matchup-parlays\.js\?v=[^"\s]+)"/)?.[1],expectedParlay=readFileSync('dashboard/matchup-parlays.js','utf8');
 if(!parlayAsset)throw Error('Expected versioned parlay asset missing from checked-out HTML');
 const weeklyAsset=expectedHTML.match(/src="\.\/(dashboard\/weekly-picks\.js(?:\?[^"\s]+)?)"/)?.[1];if(!weeklyAsset)throw Error('Expected weekly selector missing');
 const revisionBlocks=[['async function trendFetchHistory(','function trendLoadTeams('],['async function buildForecasts(id','/* V3.6.27:'],['const trendFixtureRequests=','function sportPage('],['const archivedGameForecasts=new Map();','function nflTouchdownPanel('],['.prediction-form.panel{','</style>']];
 const revisionSlice=(html,a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i+1);return i>=0&&j>i?html.slice(i,j):null};
 const matchesRevision=html=>revisionBlocks.every(([a,b])=>!!revisionSlice(html,a,b)&&revisionSlice(html,a,b)===revisionSlice(expectedHTML,a,b));
 const mounted=['dashboard/ai-matchup-ui.js','ai-core/ai-context.js','ai-core/margin-learning.js','dashboard/money-flow.js','ai-core/production-forecast.js'].map(path=>{const re=new RegExp('src="\\./('+path.replaceAll('.','\\.')+'\\?v=[^"\\s]+)"');const asset=expectedHTML.match(re)?.[1];if(!asset)throw Error('Expected versioned asset absent: '+path);return {path,asset,body:readFileSync(path,'utf8')}});
 let page,client,reviews,accuracyUI,workloadUI,workloadReport,playerResearch,parlayJS,aiPage,contextPage,marginPage,moneyFlowPage,forecastPage;
 const expectedAccuracy=readFileSync('dashboard/calibration-ui.js','utf8'),expectedWorkload=readFileSync('dashboard/workload-standard-ui.js','utf8'),expectedPlayerResearch=readFileSync('dashboard/historical-player-research.js','utf8');
 let ready=false;
 for(let attempt=1;attempt<=18;attempt++){
  [page,client,reviews,accuracyUI,workloadUI,workloadReport,playerResearch,parlayJS,aiPage,contextPage,marginPage,moneyFlowPage,forecastPage]=await Promise.all([
   get(website+'index.html?verify='+Date.now()),get(website+'dashboard/research-ledger-bridge.js'),
   get(website+'research-ledger/ai/game-reviews.json'),get(website+'dashboard/calibration-ui.js?v=451&verify='+Date.now()),get(website+'dashboard/workload-standard-ui.js?v=449&verify='+Date.now()),get(website+'research-ledger/workload-standard/report.json?verify='+Date.now()),get(website+'dashboard/historical-player-research.js?verify='+Date.now()),get(website+parlayAsset+'&verify='+Date.now()),...mounted.map(x=>get(website+x.asset+'&verify='+Date.now()))
  ]);
  if(page.status===200&&[aiPage,contextPage,marginPage,moneyFlowPage,forecastPage].every((x,i)=>x?.status===200&&x.text===mounted[i].body&&page.text.includes('src="./'+mounted[i].asset+'"'))&&readBuild(page.text)===expectedVersion&&page.text.includes('src="./'+parlayAsset+'"')&&parlayJS.status===200&&parlayJS.text===expectedParlay&&
     client.status===200&&client.text.includes('CurrentscyResearch')&&
     reviews.status===200&&accuracyUI.status===200&&accuracyUI.text===expectedAccuracy&&workloadUI.status===200&&workloadUI.text===expectedWorkload&&workloadReport.status===200&&workloadReport.text.includes('"revision":"participation-v2"')&&page.text.includes('CurrentscyWorkloadUI.mount')&&page.text.includes('src="./'+recentAsset+'"')&&page.text.includes('BUILD '+expectedVersion)&&page.text.includes('function predictionRecentForm(')&&page.text.includes('function archivedForecastFromRows(')&&matchesRevision(page.text)&&playerResearch.status===200&&playerResearch.text===expectedPlayerResearch&&page.text.includes('const base=+today,step=1;')&&page.text.includes('window.SoccerLiveLearning.loadFixture(fixture,league')){ready=true;break;}
  if(attempt<18)await pause(12000);
 }
 if(!ready)throw Error('Published website did not yet match the tested source; stop before external sports-provider verification.');
 let review=null;
 try{review=JSON.parse(reviews.text)}catch{}
 const result={
  version:readBuild(page?.text||''),publicSiteStatus:page?.status,
  versionVisible:readBuild(page?.text||'')===expectedVersion,
  browserBridgeStatus:client?.status,archivedAIReportStatus:reviews?.status,
  archiveVersion:review?.version||null,
  successfulAIReviews:review?.successfulAIReviews??null,
  aiProviders:Array.isArray(review?.providersUsed)?review.providersUsed:[],
  filesPublished:page?.status===200&&client?.status===200&&reviews?.status===200,
  limitations:'Site and archive checks do not prove independent evidence verification or live Cloudflare API-key bindings'
 };
 const [tactics,evidence,weekly,period,detailCSS,learning,soccerLearning,soccerStatus,soccerCurrent,soccerForecasts,soccerResearch]=await Promise.all([
  get(website+'ai-core/tactics.js'),get(website+'ai-core/evidence.js'),get(website+weeklyAsset+(weeklyAsset.includes('?')?'&':'?')+'verify='+Date.now()),get(website+'dashboard/period-score.js'),get(website+'dashboard/game-details.css'),get(website+'dashboard/nfl-game-learning.js'),get(website+'dashboard/soccer-game-learning.js'),get(website+'research-ledger/live/soccer-live-status.json'),get(website+'research-ledger/live/soccer-latest.json'),get(website+'research-ledger/live/soccer-forecasts.json'),get(website+'dashboard/soccer-research.js?v=4432')
 ]);
 result.sportPeriodTimelinePublished=period.status===200&&detailCSS.status===200&&
  period.text.includes('CurrentscyPeriodScore')&&period.text.includes('End Q1')&&
  period.text.includes('length:9')&&period.text.includes(' inning')&&period.text.includes('Round 1')&&
  period.text.includes('predictHistorical')&&period.text.includes('historical-per-period-matchup')&&
  page.text.includes('src="./dashboard/period-score.js"')&&page.text.includes('periodScorePanel(sp,g,p)')&&
  page.text.includes('CurrentscyPeriodScore?.predictHistorical(id,a,h,{kickoff:g.date})')&&
  page.text.includes('This period only: ')&&
  !page.text.includes('Quarter scoring · historical share allocation');
 result.nflLearningModulePublished=learning.status===200&&learning.text.includes('NFLGameLearning')&&
  learning.text.includes('New prediction after actual halftime')&&
  learning.text.includes('fourth-quarter scoring excludes overtime')&&
  page.text.includes('src="./dashboard/nfl-game-learning.js"')&&page.text.includes('window.NFLGameLearning.render(g)');
 let soccerLiveData=null,soccerGames=null,soccerSaved=null;
 try{soccerLiveData=JSON.parse(soccerStatus.text);soccerGames=JSON.parse(soccerCurrent.text);soccerSaved=JSON.parse(soccerForecasts.text)}catch{}
 result.soccerEventLearnerPublished=soccerLearning.status===200&&detailCSS.status===200&&
  soccerLearning.text.includes('SoccerLiveLearning')&&
  soccerLearning.text.includes('injury reported explicitly')&&
  /src="\.\/dashboard\/soccer-game-learning\.js(?:\?v=\d+)?"/.test(page.text)&&
  page.text.includes('window.SoccerLiveLearning.render(g,soccerLeague)')&&
  page.text.includes('refreshSoccerGameLearning');
 result.soccerPlayerAndTendencyResearchPublished=soccerResearch.status===200&&detailCSS.status===200&&
  soccerResearch.text.includes('CurrentscySoccerResearch')&&
  soccerResearch.text.includes('teamMatchesWithOutcome')&&
  /src="\.\/dashboard\/soccer-research\.js(?:\?v=\d+)?"/.test(page.text)&&
  page.text.includes('window.SoccerLiveLearning.players(g,soccerLeague)')&&
  page.text.includes('window.SoccerLiveLearning.trends(g,soccerLeague)');
 result.soccerRecorderPublished=soccerStatus.status===200&&soccerCurrent.status===200&&soccerForecasts.status===200&&
  !!soccerLiveData?.observedAt&&!!soccerGames?.games&&Array.isArray(soccerSaved);
 result.soccerStoredReforecasts=Array.isArray(soccerSaved)?soccerSaved.length:null;
 result.gameTabsOwnedByCorrectSections=page.status===200&&
  page.text.includes("state.tab==='Players'?(sp.id==='soccer'?")&&page.text.includes('window.SoccerLiveLearning.loadFixture(fixture,league')&&
  page.text.includes("gameEvidencePanel(sp,g)+'</section>'+playerPicksSection(sp,g)")&&
  !page.text.includes("heading('Significant injury impact')");
 result.nflWeeklySelectorStatus=weekly.status;
 result.nflWeeklySelectorPublished=weekly.status===200&&weekly.text.includes('CurrentscyWeeklyPicks')&&weekly.text.includes('footballWeekKey')&&weekly.text.includes('mergeNFLWeekResults')&&weekly.text.includes('weeklyBoard')&&page.text.includes('src="./'+weeklyAsset+'"')&&weekly.text===readFileSync('dashboard/weekly-picks.js','utf8')&&page.text.includes('refreshNFLWeekAfterFinal');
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
 // Execute the deployed historical loader against real ESPN records for every team sport.
 const localHTML=readFileSync('index.html','utf8'),localSoccer=readFileSync('dashboard/soccer-research.js','utf8');
 const loaderStart=localHTML.indexOf('async function trendFetchHistory('),loaderEnd=localHTML.indexOf('function trendLoadTeams(',loaderStart);
 const formStart=localHTML.indexOf('function trendForm('),formEnd=localHTML.indexOf('function trendTennisLoad(',formStart);
 const pubLoaderStart=page.text.indexOf('async function trendFetchHistory('),pubLoaderEnd=page.text.indexOf('function trendLoadTeams(',pubLoaderStart);
 result.dailyTrendsRevisionPublished=pubLoaderStart>=0&&page.text.slice(pubLoaderStart,pubLoaderEnd)===localHTML.slice(loaderStart,loaderEnd);
 result.soccerHistoryRevisionPublished=soccerResearch.status===200&&soccerResearch.text===localSoccer;
 const now=Date.now(),coverage={};
 if(loaderStart>=0&&loaderEnd>loaderStart&&formStart>=0&&formEnd>formStart){
  if(!result.dailyTrendsRevisionPublished)throw Error('Public history loader differs from checked-out version');
  const loadHistory=new Function(page.text.slice(pubLoaderStart,pubLoaderEnd)+';return trendFetchHistory')();
  const publicFetch=(url,opts)=>fetch(new URL(url,website),opts);
  const form=new Function(localHTML.slice(formStart,formEnd)+';return trendForm')();
  const sports={nfl:['football/nfl'],nba:['basketball/nba'],ncaa:['football/college-football'],ncaab:['basketball/mens-college-basketball'],nhl:['hockey/nhl'],mlb:['baseball/mlb'],soccer:['soccer/ger.1']};
  // Limit concurrent sports; each loader already batches network requests.
  for(const [sport,paths] of Object.entries(sports)){
   try{const x=await loadHistory(sport,paths[0],now,publicFetch);const qualified=[...x.records.values()].map(rows=>({name:rows[0]?.teamName,form:form(rows)})).filter(r=>r.form?.n>=3);coverage[sport]={status:qualified.length?'pass':'fail',teams:x.records.size,qualified:qualified.length,successfulRequests:x.successfulRequests,failedRequests:x.failedDays,secondaryRecovered:x.secondaryRecovered||0,secondaryExcluded:x.secondaryExcluded||0,example:qualified[0]||null}}
   catch(e){coverage[sport]={status:'fail',reason:String(e)}}
  }
 }
 // A transient Pages error should not require rerunning an entire collector.
 // Retry the same public artifact once, retaining every content check.
 const readJSON=async path=>{
  const read=()=>get(website+path+'?verify='+Date.now());
  let p=await read();
  if([502,503,504].includes(p.status)){await pause(1000);p=await read()}
  if(p.status!==200)throw Error('HTTP '+p.status+' '+path);
  return JSON.parse(p.text)
 };
 // Verify the actual public UI and review, independent of the runner's build.
 // Report only counts. Do not copy market values into Actions or sports data.
 try{
  const {default:I}=await import('../dashboard/market-intelligence.js');
  const {default:access}=await import('../dashboard/market-access.js');
  const names=['dashboard/market-access.js','dashboard/market-intelligence.js','dashboard/money-flow.js','dashboard/money-flow.css'];
  const [d,...assets]=await Promise.all([readJSON('market-cards/index.json'),...names.map(n=>get(website+n+'?verify='+Date.now()))]);
  if(!names.every((n,i)=>assets[i].status===200&&assets[i].text===readFileSync(n,'utf8')&&page.text.includes('./'+n+'?v='))||
     !page.text.includes('CurrentscyMoneyFlowUI?.mount(view,sport,game,')||page.text.indexOf('./dashboard/market-intelligence.js?')>page.text.indexOf('./dashboard/money-flow.js?'))
    throw Error('Market display assets differ from the release');
  const clock=Date.now()/1000;
  if(d.version!==1||d.phase!==2||d.displayPolicy!==I.POLICY||!Number.isSafeInteger(d.generatedAt)||d.generatedAt>clock+5||
     !d.leagues||!Array.isArray(d.reviews)||d.reviews.length>1500||access.sportsOnly(d)!==null||
     /"(?:offers|weights|shares|money|tickets|line|price|board|point|players|headline|handle_pct|bets_pct|dk_event_id|api_key)"\s*:/.test(JSON.stringify(d)))
    throw Error('Invalid public market index');
  const reviews=new Map();
  let comparisons=0,possible=0;
  const ratings={insufficient:0,public:0,potential:0,strong:0,'very-strong':0};
  let priced=0,compared=0;
  for(const row of d.reviews){
   const keys=Object.keys(row.summary);
   if(!/^[a-f0-9]{32}$/.test(row.card)||reviews.has(row.card)||!keys.length||d.leagues[row.scope]?.type!=='splits'||
      access.eligibleForLearning(row)||row.start<d.generatedAt-14*86400)throw Error('Invalid market review');
   const summaries=keys.map(k=>{
    const original=row.summary[k],signal=I.review(original,k,row.scope,row.start);
    if(!signal||access.eligibleForLearning(original)||signal.capturedAt>d.generatedAt||signal.possible!==original.possible)
     throw Error('Unverified market signal');
    if(signal.evidence){
     const e=signal.evidence;
     if(access.eligibleForLearning(e)||JSON.stringify(e)!==JSON.stringify(original.evidence))throw Error('Invalid evidence level');
     if(row.start>clock&&clock-signal.asOf<7200){
      ratings[e.tier]++;
      if(e.available.length)priced++;
      if(e.compared.length)compared++;
     }
    }
    return signal;
   });
   if(summaries.some(s=>s.firstAt<s.asOf))comparisons++;
   if(summaries.some(s=>s.possible))possible++;
   reviews.set(row.card,row);
  }
  const matches=Object.entries(d.leagues).filter(([,league])=>league.type==='splits').flatMap(([scope,league])=>league.games.map(g=>({...g,scope})));
  if(matches.some(m=>reviews.get(m.card)?.scope!==m.scope||reviews.get(m.card)?.start!==m.start))throw Error('Missing fixture review');
  const current=matches.find(m=>m.start>clock&&m.asOf<=clock&&clock-m.asOf<7200);
  if(current){
   const card=await readJSON('market-cards/'+current.card+'.json');
   const {scope,card:id,asOf,capturedAt,start}=current;
   if(card.version!==I.POLICY||card.type!=='splits'||card.card!==id||card.scope!==scope||card.start!==start||
      card.asOf!==asOf||card.capturedAt!==capturedAt||!Object.keys(card.offers).length)throw Error('Market card version mismatch');
   for(const [kind,offer] of Object.entries(card.offers)){
    const observation=I.observe(scope,id,kind,offer,asOf,capturedAt,start);
    const signal=I.analyze(card.first[kind],observation);
    if(!signal||access.eligibleForLearning(signal))throw Error('Invalid pregame market card');
    const saved=reviews.get(id).summary[kind];
    const rated=I.review(card.signals?.[kind],kind,scope,start);
    if(!rated?.evidence||!saved||saved.asOf<asOf||saved.asOf===asOf&&(
       JSON.stringify(rated.evidence)!==JSON.stringify(saved.evidence)||
       ['bets','handle','bigger','toward','possible','basis','reverse'].some(k=>saved[k]!==signal[k])))
     throw Error('Market card and retained direction disagree');
   }
  }
  result.marketFoundation={splitCards:matches.length,reviews:reviews.size,comparisons,possible,ratings,priced,compared,checkedFreshCard:!!current};
  result.marketFoundationVerified=true;
 }catch(e){result.marketFoundationVerified=false;result.marketFoundation={error:String(e)}}
 try{
  const history=await readJSON('research-ledger/nfl/kickoff-history.json');
  const {default:K}=await import('../dashboard/nfl-kickoff.js');
  const games=K.decode(history);
  const {default:M}=await import('../dashboard/nfl-kickoff-money.js');
  const [trends,live]=await Promise.all(['money-trends','money-now'].map(file=>readJSON('research-ledger/nfl/'+file+'.json')));
  const mapped=M.inputs(trends,games);
  result.nflMoney={status:live.status,history:mapped.size,current:Object.keys(live.games).length};
  result.nflMoneyVerified=trends.version===1 && mapped.size===Object.keys(trends.results).length &&
    live.version===1 && ['inactive','connected','idle','unavailable'].includes(live.status) &&
    (live.status==='connected'||!Object.keys(live.games).length) &&
    page.text.includes('src="./dashboard/nfl-kickoff-money.js?v=') && !/api[_-]?key|handle_pct|dk_event_id/i.test(JSON.stringify([trends,live]));
  const {selected}=K.groups(games,{window:'Monday night',stage:'Regular season'});
  const group=K.stats(selected);
  result.nflKickoffHistory={games:games.length,mondayGames:group.games,decidedSpreads:group.cover.n,
    pregamePicks:K.stats(games).ai.n,through:games.at(-1).date};
  result.nflKickoffVerified=page.text.includes('CurrentscyKickoffUI?.mount(view,game)')&&
    games.length>=1647&&group.games>=109&&group.cover.n>=107&&history.splits===null&&result.nflMoneyVerified;
 }catch(e){result.nflKickoffVerified=false;result.nflKickoffHistory={error:String(e)}}
 try{
  const [atp,wta]=await Promise.all(['atp','wta'].map(t=>readJSON('research-ledger/tennis/history-'+t+'.json')));
  const counts=[atp,wta].map(x=>x.rows.filter(r=>r.completed===true&&!r.exceptional&&r.stamp<now&&[0,1].includes(r.winner)&&r.ids?.length===2).length);
  coverage.tennis={status:counts.every(n=>n>0)?'pass':'fail',atp:counts[0],wta:counts[1],observedAt:[atp.observedAt,wta.observedAt]};
 }catch(e){coverage.tennis={status:'fail',reason:String(e)}}
 try{
  const [career,profiles]=await Promise.all(['career','latest'].map(t=>readJSON('research-ledger/ufc/'+t+'.json')));
  const fighters=career.fighters.filter(f=>f.recentBouts?.filter(b=>Date.parse(b.date)<now&&/^[WLD]$/.test(b.result)).length>=2);
  coverage.ufc={status:fighters.length&&profiles.fighters.length?'pass':'fail',careerFighters:fighters.length,ufcProfiles:profiles.fighters.length,example:fighters[0]?.name};
 }catch(e){coverage.ufc={status:'fail',reason:String(e)}}
 result.liveTrendsCoverage=coverage;
 result.allNineSportsVerified=['nfl','nba','ncaa','ncaab','nhl','mlb','soccer','tennis','ufc'].every(k=>coverage[k]?.status==='pass');
 try{
  const archive=await readJSON('research-ledger/live/soccer-games.json'),root={};
  new Function('window',localSoccer)(root);
  const R=root.CurrentscySoccerResearch;
  const code=t=>new Date(t).toISOString().slice(0,10).replace(/-/g,'');
  const pages=await Promise.all(Array.from({length:15},(_,i)=>get('https://site.api.espn.com/apis/site/v2/sports/soccer/ger.1/scoreboard?dates='+code(now+i*86400000)+'&limit=500')));
  if(!pages.some(p=>p.status===200))throw Error('Bundesliga daily schedule unavailable');
  const events=pages.filter(p=>p.status===200).flatMap(p=>JSON.parse(p.text).events||[]);
  const scheduled=e=>e.status?.type?.completed!==true&&Date.parse(e.date)>now&&e.competitions?.[0]?.competitors?.length===2&&
    !/postpon|cancel|suspend|abandon/i.test(String(e.status?.type?.name||''));
  let upcoming=events.filter(scheduled);
  // The soccer scoreboard expects single dates. During a winter break
  // check the next three weeks in small batches and stop at the first fixture.
  for(let day=15;!upcoming.length&&day<36;day+=3){
   const next=await Promise.allSettled([day,day+1,day+2].map(offset=>
    readESPNSchedule('https://site.api.espn.com/apis/site/v2/sports/soccer/ger.1/scoreboard?dates='+code(now+offset*86400000)+'&limit=500')));
   upcoming=next.flatMap(page=>page.status==='fulfilled'?page.value.events:[]).filter(scheduled)
    .sort((a,b)=>Date.parse(a.date)-Date.parse(b.date));
  }
  const target=upcoming.find(e=>e.competitions[0].competitors.some(c=>String(c.team?.id)==='133')&&e.competitions[0].competitors.some(c=>String(c.team?.id)==='124'))||upcoming[0];
  if(!target)throw Error('No upcoming Bundesliga fixture for live match test');
  const fixture={id:target.id,date:target.date,competitors:target.competitions[0].competitors};
  const rows=await R.fetchMatchHistory('ger.1',fixture,archive);
  const a=fixture.competitors.find(c=>c.homeAway==='away'),h=fixture.competitors.find(c=>c.homeAway==='home');
  const watch=R.playerWatchlist(rows,'ger.1',fixture.date,a.team.id,h.team.id);
  const ids=[String(a.team.id),String(h.team.id)],valid=watch.candidates.every(p=>ids.includes(p.teamId));
  const rendered=R.renderPlayers(rows,'ger.1',fixture);
  result.soccerFixtureCoverage={fixture:target.name,id:target.id,date:target.date,teams:watch.teams.map(t=>({id:t.teamId,completedTeamMatches:t.completedTeamMatches})),candidates:watch.candidates.map(c=>({name:c.name,teamId:c.teamId,teamMatches:c.observedTeamMatches,contributions:c.teamMatchesWithOutcome})),scopeVerified:valid,rendered:rendered.includes('Goal + assist research')};
  result.soccerFixtureVerified=valid&&watch.teams.every(t=>t.completedTeamMatches>=5)&&watch.candidates.length>0&&result.soccerFixtureCoverage.rendered;
 }catch(e){result.soccerFixtureVerified=false;result.soccerFixtureCoverage={error:String(e)}}
 const extract=(html,a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i+1);return i>=0&&j>i?html.slice(i,j):null};
 const blocks=[['function trendCompareCard(','function trendsSportPage('],['const archivedGameForecasts=new Map();','function nflTouchdownPanel('],['.trend-card.panel{','</style>']];
 result.mobileAndArchiveRevisionPublished=result.version===expectedVersion&&matchesRevision(page.text);
 result.historicalPlayerResearchPublished=playerResearch.status===200&&playerResearch.text===expectedPlayerResearch&&page.text.includes('dashboard/historical-player-research.js');
 result.mobileAndArchiveBlocks=Object.fromEntries(revisionBlocks.map(([a,b])=>[a,!!revisionSlice(page.text,a,b)&&revisionSlice(page.text,a,b)===revisionSlice(expectedHTML,a,b)]));
 try{
  const [audit,board]=await Promise.all([readJSON('research-ledger/pick-audit/predictions/nba/20261205.json'),readJSON('research-ledger/daily/nba/20261205.json')]);
  const entry=board.entries.find(x=>x.id==='401909453');
  // Execute the deployed reader with the same exact deployed dependency as the browser.
  const asset=forecastPage,root={};
  if(asset.status!==200||asset.text!==readFileSync('ai-core/production-forecast.js','utf8'))throw Error('Production forecast module does not match main');
  new Function('window',asset.text)(root);
  const fn=new Function('window',extract(page.text,'function archivedForecastFromRows(','async function loadArchivedGameForecast(')+';return archivedForecastFromRows')(root);
  const p=fn('nba',entry.game,'nba',audit,Date.parse('2026-12-06T03:23:00Z'));
  const rejected=fn('nba',entry.game,'nba',audit.map(x=>({...x,capturedAt:'2026-12-06T03:01:00Z'})),Date.parse('2026-12-06T03:23:00Z'))===null;
  result.archivedNBAFixture={id:entry.id,away:p?.awayScore,home:p?.homeScore,capturedAt:p?.capturedAt,lateCaptureRejected:rejected};
  result.archivedNBAFixtureVerified=p?.awayScore===105&&p?.homeScore===107&&p.archived===true&&rejected;
 }catch(e){result.archivedNBAFixtureVerified=false;result.archivedNBAFixture={error:String(e)}}
 // Test deployed match-specific multi-window form using the actual live history loader and published module.
 try{
  const source=extract(page.text,'const trendFixtureRequests=','function sportPage(');
  const hist=new Function('return '+extract(page.text,'async function trendFetchHistory(','function trendLoadTeams('))();
  const formAsset=expectedHTML.match(/src="\.\/(ai-core\/form-integrity-v69\.js\?v=[^"\s]+)"/)?.[1];
  if(!formAsset||!page.text.includes('src="./'+formAsset+'"'))throw Error('Published form module reference missing');
  const formJS=await get(website+formAsset+'&verify='+Date.now()),root={};
  if(formJS.status!==200||formJS.text!==readFileSync('ai-core/form-integrity-v69.js','utf8'))throw Error('Published form module differs from checked-out source');
  new Function('window',formJS.text)(root);
  const records=new Map(),tennis=new Map();
  const api=new Function('window','esc','trendTeamKey','trendRecords','trendTennis','ufcCareer','queueMicrotask',source+';return {multiWindowForm,predictionRecentForm}')(root,String,x=>x,records,tennis,c=>c.career,()=>{});
  const data=await hist('nba','basketball/nba',now);
  records.set('nba',data);
  const teams=[...data.records.entries()].filter(([id,rows])=>rows.length>=5&&new Set(rows.map(x=>Date.parse(x.date))).size===rows.length&&rows.every(x=>x.gameId&&Number.isSafeInteger(x.scored)&&Number.isSafeInteger(x.allowed))).sort((a,b)=>b[1].length-a[1].length).slice(0,2);
  if(teams.length!==2)throw Error('Insufficient NBA records');
  const fixture={id:'verification',date:new Date(now+86400000).toISOString(),sourcePath:'tennis/atp',competitors:teams.map(([id,rows],i)=>({homeAway:i?'home':'away',team:{id,displayName:rows[0].teamName}}))};
  const expected=fixture.competitors.map(c=>data.records.get(c.team.id).filter(x=>Date.parse(x.date)<now).sort((a,b)=>Date.parse(b.date)-Date.parse(a.date)) .slice(0,10).map(x=>x.scored>x.allowed?'W':x.scored<x.allowed?'L':'D').join(''));
  const actual=fixture.competitors.map(c=>api.multiWindowForm('nba',fixture,c,now).results.join(''));
  const sample=api.predictionRecentForm({id:'nba'},fixture);
  result.matchRecentForm={expected,actual,teams:fixture.competitors.map(c=>c.team.displayName),rows:(sample.match(/class="prediction-form-row v69-form-row"/g)||[]).length};
  result.compactTrendsVerified=expected.every((v,i)=>v.length>=5&&v.length<=10&&v===actual[i])&&result.matchRecentForm.rows===2&&sample.includes('Last 10 games')&&!page.text.includes('function trendsSportPage(')&&page.text.includes("view.querySelectorAll('[data-stab=\"Trends\"]').forEach(b=>b.remove())")&&page.text.includes('+predictionRecentForm(sp,g)+predictionExtras(sp,g,p,e)');
 }catch(e){result.compactTrendsVerified=false;result.matchRecentForm={error:String(e)}}
 try{
  const published=await readJSON('research-ledger/calibration/report.json'),root={CurrentscyCalibration:{VERSION:published.version}};
  new Function('window',accuracyUI.text)(root);
  const U=root.CurrentscyCalibrationUI,html=U.renderReport(published,null,'soccer',true,'eng.1');
  const all=Object.values(published.historical||{}),weekly=all.reduce((n,x)=>n+x.walkForwardScored,0),monthly=all.reduce((n,x)=>n+x.previousMonthlyScored,0);
  result.modelAccuracy={revision:published.replayVersion,weekly,monthly,fixed:published.totals.fixedReplay,scopes:all.length,checked:all.every(x=>x.fixedReplay?.n===x.eligibleReconstructed&&x.walkForwardScored<=x.eligibleReconstructed&&x.walkForwardScored>=x.previousMonthlyScored&&x.method==='weekly-plus-month-start'&&x.folds.every(f=>f.train>=100&&Date.parse(f.trainThrough)<Date.parse(f.start)))};
  result.modelAccuracyVerified=accuracyUI.text===expectedAccuracy&&page.text.includes(expectedHTML.match(/calibration-ui\.js\?v=\d+/)?.[0]||'missing-calibration-asset')&&published.replayVersion==='weekly-walk-forward-v447'&&result.modelAccuracy.checked&&all.length===18&&weekly>=monthly&&html.includes('Advanced Model Analysis')&&html.includes('Actual archived prediction accuracy')&&html.includes('Premier League')&&html.includes('Historical simulation');
 }catch(e){result.modelAccuracyVerified=false;result.modelAccuracy={error:String(e)}}
 try{
 let audit;for(let attempt=0;attempt<5;attempt++){try{audit=await readJSON('research-ledger/matchup-decisions/parlay-audit.json');if(audit.version==='parlay-audit-v448')break}catch(e){if(attempt===4)throw e}if(attempt<4)await pause(5000)}
 const root={CurrentscyCalibration:{VERSION:'calibration-v4.4.0'}};
 new Function('window',accuracyUI.text)(root);
 const html=root.CurrentscyCalibrationUI.renderParlayAudit(audit,'nba'),all=Object.values(audit.sports||{});
 result.parlayAudit={version:audit.version,sports:audit.sports};
 result.parlayPublication={asset:parlayAsset,status:parlayJS?.status??null,htmlReferencesAsset:page.text.includes('src="./'+parlayAsset+'"'),scriptMatches:parlayJS?.text===expectedParlay};
 result.parlayAuditVerified=audit.version==='parlay-audit-v448'&&all.length===2&&all.every(x=>x.statHits<=x.statLegs&&x.fullTenPerfect<=x.fullTenSettled&&x.fullTenSettled<=x.fullTenBoards&&(!x.market||x.market.hits<=x.market.settled)&&x.estimablePairs+x.unresolvedPairs===x.pairs)&&audit.comboProbabilityVerified===false&&html.includes('Full 10-leg boards')&&html.includes('Player stat results')&&html.includes('Selection quality')&&!/Kalshi|contracts pending|ask error/i.test(html)&&!!parlayAsset&&page.text.includes(parlayAsset)&&parlayJS?.status===200&&parlayJS.text===expectedParlay;
 }catch(e){result.parlayAuditVerified=false;result.parlayAudit={error:String(e)}}
 try{
 const q=JSON.parse(workloadReport.text),root={CurrentscyCalibration:{VERSION:'calibration-v4.4.0'}};
 new Function('window',accuracyUI.text)(root);const groups=Object.values(q.groups||{}),html=root.CurrentscyCalibrationUI.renderWorkloadStandard(q,'nba',false,null);
 result.workloadStandard={version:q.version,scopes:groups.length,fixtures:groups.reduce((n,x)=>n+x.fixtures,0),workloadFixtures:groups.reduce((n,x)=>n+x.workloadFixtures,0),history:groups.reduce((n,x)=>n+x.historyRecords,0),policies:q.existingLearning,health:q.health};
 result.workloadPublication={scriptStatus:workloadUI.status,scriptMatches:workloadUI.text===expectedWorkload,reportRevision:q.revision,gameMount:page.text.includes('CurrentscyWorkloadUI.mount')};
 result.workloadStandardVerified=workloadUI.status===200&&workloadUI.text===readFileSync('dashboard/workload-standard-ui.js','utf8')&&page.text.includes('CurrentscyWorkloadUI.mount')&&q.version==='workload-v449'&&q.revision==='participation-v2'&&workloadValidation.validGroups(q.groups)&&q.productionChanged===false&&html.includes('Workload &amp; lineup validation')&&page.text.includes(expectedHTML.match(/calibration-ui\.js\?v=\d+/)?.[0]||'missing-calibration-asset');
 }catch(e){result.workloadStandardVerified=false;result.workloadStandard={error:String(e)}}
 try{
 const js=await get(website+recentAsset+'&verify='+Date.now()),root={};new Function('window',js.text)(root);const M=root.CurrentscyMatchupRecent,now=Date.now(),data=await readESPNSchedule('https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?dates=20261206&limit=100'),e=data.events.find(x=>x.competitions?.[0]?.competitors?.some(c=>String(c.team?.id)==='8')&&x.competitions?.[0]?.competitors?.some(c=>String(c.team?.id)==='1')),g=e&&{id:e.id,date:e.date,competitors:e.competitions[0].competitors};if(!g)throw Error('DET ATL fixture not returned');const history=await M.load('nfl',g,null,now),cmp=M.comparison('nfl',g,history,now);result.recentMatchup={fixture:g.id,comparison:cmp,scriptMatches:js.text===readFileSync('dashboard/matchup-recent-evidence.js','utf8')};result.recentMatchupVerified=js.status===200&&result.recentMatchup.scriptMatches&&page.text.includes('src="./'+recentAsset+'"')&&['away','home'].every(k=>cmp[k+'Sample']>=3&&Number.isFinite(cmp[k+'Scored'])&&Number.isFinite(cmp[k+'Rest']));
 }catch(e){result.recentMatchupVerified=false;result.recentMatchup={error:String(e)}}
 try{const q=await readJSON('research-ledger/data-reliability/report.json'),root={CurrentscyCalibration:{VERSION:'calibration-v4.4.0'}};new Function('window',accuracyUI.text)(root);const html=root.CurrentscyCalibrationUI.renderReliability(q,'nfl',false,null);result.dataReliability={version:q.version,totals:q.totals,scopes:Object.keys(q.groups||{}).length,complete:q.complete};result.dataReliabilityVerified=['data-reliability-v4411','data-reliability-v451'].includes(q.version)&&Object.keys(q.groups).length===18&&Object.values(q.groups).every(x=>x.calendar.checkedDays<=x.calendar.targetDays&&x.dataComplete===false)&&q.productionChanged===false&&html.includes('Data &amp; prediction reliability')}catch(e){result.dataReliabilityVerified=false;result.dataReliability={error:String(e)}}
 try{const fixtureAsset=expectedHTML.match(/src="\.\/(dashboard\/fixture-data-recovery\.js\?v=[^"\s]+)"/)?.[1];if(!fixtureAsset)throw Error('Fixture recovery asset not referenced by expected release');const js=await get(website+fixtureAsset+'&verify='+Date.now()),aiAsset=mounted[0].asset,contextAsset=mounted[1].asset,ai=aiPage,ctx=contextPage,root={};new Function('window',js.text)(root);const M=root.CurrentscyFixtureRecovery,now=Date.now(),b=await readESPNSchedule('https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/scoreboard?dates=20261206&groups=50&limit=500'),e=b.events.find(x=>x.competitions?.[0]?.competitors?.some(c=>String(c.team?.id)==='57')&&x.competitions?.[0]?.competitors?.some(c=>String(c.team?.id)==='261'));const history={};if(e){const g={id:e.id,date:e.date,competitors:e.competitions[0].competitors};for(const c of g.competitors){const u='https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/teams/'+c.team.id+'/schedule',v=await readESPNSchedule(u);history[c.team.displayName]=M.completedRows(v,String(c.team.id),Math.min(now,Date.parse(g.date))).length}}result.fixtureRecovery={fixture:e?.id||null,history,scriptMatches:js.text===readFileSync('dashboard/fixture-data-recovery.js','utf8'),aiMatches:ai?.text===readFileSync('dashboard/ai-matchup-ui.js','utf8'),contextMatches:ctx?.text===readFileSync('ai-core/ai-context.js','utf8')};result.fixtureRecoveryVerified=js.status===200&&ai?.status===200&&ctx?.status===200&&result.fixtureRecovery.scriptMatches&&result.fixtureRecovery.aiMatches&&result.fixtureRecovery.contextMatches&&page.text.includes(aiAsset)&&page.text.includes(contextAsset)&&page.text.includes('src="./'+fixtureAsset+'"')&&page.text.includes('CurrentscyFixtureRecovery.recoverCollege')&&page.text.includes("['nfl','nba','ncaa','ncaab','nhl','mlb','soccer'].includes(sp.id)||!p||!window.CurrentscyAI");
 }catch(e){result.fixtureRecoveryVerified=false;result.fixtureRecovery={error:String(e)}}
 try{
 const asset=expectedHTML.match(/src="\.\/(ai-core\/ncaa-offense\.js\?v=[^"\s]+)"/)?.[1],js=asset?await get(website+asset+'&verify='+Date.now()):null,feedback=await readJSON('research-ledger/ncaa/qb-feedback.json');
 const production=await readJSON('research-ledger/ncaa/offense-phase10.json'),coverage=production.fixtureCoverage,forecasts=production.forecasts||[],at=Date.parse(production.generatedAt);
 result.ncaaPhase10={asset,scriptStatus:js?.status,scriptMatches:js?.text===readFileSync('ai-core/ncaa-offense.js','utf8'),feedbackVersion:feedback.provenanceVersion,generatedAt:production.generatedAt,fixtureCoverage:coverage,forecastRevisions:[...new Set(forecasts.map(x=>x.scoringRevision))],historyRecovery:production.historyRecovery,ledgerFresh:Number.isFinite(at)&&at<=Date.now()&&Date.now()-at<48*3600000,forecastIntegrity:!!coverage&&coverage.windowDays===7&&coverage.requestedDays===8&&Array.isArray(coverage.failedDays)&&coverage.failedDays.length===0&&Number.isInteger(coverage.upcoming)&&coverage.upcoming>=0&&coverage.forecasted===coverage.upcoming&&Array.isArray(coverage.missing)&&coverage.missing.length===0&&forecasts.length>=coverage.forecasted&&forecasts.every(x=>x.scoringRevision==='ncaa-active-scoring-v5'&&x.weightTrace&&Date.parse(x.capturedAt)<Date.parse(x.kickoff))};
 result.ncaaPhase10Verified=!!asset&&page.text.includes(asset)&&js?.status===200&&result.ncaaPhase10.scriptMatches&&feedback.provenanceVersion==='ncaa-phase9-v1'&&result.ncaaPhase10.ledgerFresh&&result.ncaaPhase10.forecastIntegrity;
 }catch(e){result.ncaaPhase10Verified=false;result.ncaaPhase10={error:String(e)}}
 console.log(JSON.stringify(result,null,2));
 if(!result.marketFoundationVerified||!result.nflKickoffVerified||!result.ncaaPhase10Verified||!result.historicalPlayerResearchPublished||!result.fixtureRecoveryVerified||!result.dataReliabilityVerified||!result.recentMatchupVerified||!result.workloadStandardVerified||!result.parlayAuditVerified||!result.modelAccuracyVerified||!result.compactTrendsVerified||!result.mobileAndArchiveRevisionPublished||!result.archivedNBAFixtureVerified||!result.dailyTrendsRevisionPublished||!result.soccerHistoryRevisionPublished||!result.allNineSportsVerified||!result.soccerFixtureVerified||!result.versionVisible||!result.filesPublished||!result.aiFoundationPublished||!result.nflWeeklySelectorPublished||!result.gameTabsOwnedByCorrectSections||!result.sportPeriodTimelinePublished||!result.nflLearningModulePublished||!result.soccerEventLearnerPublished||!result.soccerPlayerAndTendencyResearchPublished||!result.soccerRecorderPublished||!['V3.7.6','V4.0.0'].includes(review?.version)||
    !(review?.successfulAIReviews>0))process.exitCode=1;
}
await run();

