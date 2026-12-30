/* V4.1.0 deterministic web build checks (no credentials, no network).
 * Guarantees AI-first markup exists while older navigation remains intact.
 */
import {readFileSync} from 'node:fs';
import {Script} from 'node:vm';
const read=p=>readFileSync(p,'utf8');
const html=read('index.html');
const inline=html.slice(html.lastIndexOf('<script>')+8,html.lastIndexOf('</script>'));
const must=(value,name)=>{if(!value)throw Error('V4.1.0 static failure: '+name)};
for(const m of html.matchAll(/<(?:script|link)\b[^>]*(?:src|href)=["']([^"']+)["']/gi)){
 const asset=m[1].split('?')[0];
 if(!asset.startsWith('./'))continue;
 const source=asset.slice(2);
 must(source.includes('/'),'local source organized in a protected folder: '+source);
 must(read(source).length>0,'local source exists: '+source);
}

must(/<div class="build-number">BUILD ([Vv][56]\.\d+(?:\.\d+)*|V4\.(?:1\.(?:[2-9]|\d{2,})|[2-9]\d*(?:\.\d+)*))<\/div>/.test(html),'visible build number');
must(html.includes('src="./ai-core/evidence.js"'),'evidence source');
must(html.includes('src="./ai-core/tactics.js"'),'AI tactical model source');
must(html.includes('src="./ai-core/tactical-intelligence.js?v=69-universal-1"')&&/src="\.\/dashboard\/tactical-intelligence-ui\.js\?v=[A-Za-z0-9-]+"/.test(html)&&inline.includes('window.CurrentscyTacticalUI.disclosure()')&&inline.includes('window.CurrentscyTacticalUI.mount(')&&!inline.includes("'Parlays','Tactical'"),'V4.4.2 optional tactical disclosure integration');
must(/src="\.\/dashboard\/calibration-ui\.js\?v=\d+"/.test(html)&&html.includes('src="./ai-core/probability-calibration.js?v=440"')&&inline.includes("state.sportTab==='Backtesting'"),'V4.4.0 calibration dashboard');
must(/src="\.\/dashboard\/weekly-picks\.js(?:\?v=[A-Za-z0-9-]+)?"/.test(html)&&read('dashboard/weekly-picks.js').includes('recoverSchedule')&&inline.includes('CurrentscyWeeklyPicks.recoverSchedule('),'NFL weekly selector and schedule recovery source');
must(html.includes('src="./dashboard/period-score.js"'),'sport scoring timeline source');
must(html.includes('href="./dashboard/game-details.css"')&&read('dashboard/game-details.css').includes('.period-score-panel'),'sport scoring timeline styles');
must(html.includes('href="./dashboard/game-details.css"')&&read('dashboard/game-details.css').includes('.tendency-card'),'NFL game learning styles');
must(html.includes('src="./dashboard/nfl-game-learning.js"'),'NFL game learning script');
must(/src="\.\/dashboard\/soccer-game-learning\.js(?:\?v=\d+)?"/.test(html),'soccer event-sensitive predictions script');
must(/src="\.\/dashboard\/soccer-research\.js(?:\?v=\d+)?"/.test(html),'soccer goal-assist and comeback analysis');
must(html.includes('href="./dashboard/game-details.css"')&&read('dashboard/game-details.css').includes('.soccer-research-card'),'soccer player research styling');
must(inline.includes('window.SoccerLiveLearning.players(g,soccerLeague)'),'soccer goal/assist analysis belongs in Players');
must(inline.includes('window.SoccerLiveLearning.trends(g,soccerLeague)'),'soccer halftime collapses belong in Matchup');
must(read('dashboard/soccer-research.js').includes('validatedAsPlayerAppearances:false'),'team game counts are never called player appearances');
must(html.includes('href="./dashboard/game-details.css"')&&read('dashboard/game-details.css').includes('.soccer-learning-card'),'soccer event-sensitive prediction styles');
must(inline.includes("window.SoccerLiveLearning.render(g,soccerLeague)"),'confirmed soccer incidents mounted on Prediction tab');
must(inline.includes('setInterval(refreshSoccerGameLearning,120000)'),'soccer score and incident update polling wired');
must(read('dashboard/soccer-game-learning.js').includes('injury reported explicitly'),'soccer tactical substitution is not falsely labeled injury');
must(read('scripts/soccer-in-game.py').includes('injury-explicit-in-source'),'soccer incident collector marks injury only on source evidence');
must(read('dashboard/nfl-game-learning.js').includes('fourth-quarter scoring excludes overtime'),'overtime excluded from pure Q4 scoring metrics');
must(read('scripts/nfl-in-game.py').includes('overtimeFinalsIncluded'),'historical OT games included in audit');
must(inline.includes("window.NFLGameLearning.render(g)"),'game renders actual in-game research');
must(inline.includes("window.NFLGameLearning.load("),'NFL learns new saved states during game page visit');
must(inline.includes('setInterval(refreshNFLGameLearning,120000)'),'NFL game page periodically checks for updated halftime forecast');
must(inline.includes('refreshNFLGameLearning();'),'NFL game page checks upon returning to foreground');
must(html.includes('src="./dashboard/research-ledger-bridge.js"'),'historical AI review source');
must(html.indexOf('src="./ai-core/tactics.js"')<html.indexOf('src="./dashboard/research-ledger-bridge.js"'),'dependency order');
must(inline.includes("state.tab==='Prediction'?(liveDetail(sp.id,g)?.observation?.final?'':finalPanel)+")&&inline.includes("predictionFold('research','AI research & simulation details',ai+diag+method+sim)")&&inline.includes('aiFirstPanel(sp,g,p,e)'),'score-first compact forecast with accessible AI research');
must(inline.includes('function startCurrentGameAI()'),'legacy live worker integration');
must(inline.includes('function startResearchBridge()'),'async research re-render');
must(inline.includes('function buildForecasts('),'baseline score fallback');
must(inline.includes("sports.push({id:'ncaab'"),'NCAA basketball navigation');
must(inline.includes("const sports=[{id:'nfl'"),'full sports navigation');
must(inline.includes('function gamePage()'),'game page');
must(inline.includes('function periodScorePanel('),'universal sport period panel');
must(inline.includes('CurrentscyPeriodScore?.predictHistorical(id,a,h,{kickoff:g.date})'),'actual period model integrated with the forecast');
must(inline.includes('forecasts[g.id]={eventSimulation,periodModel:scoreIntegrity?null:periodModel,nflScenario')&&inline.includes('...(scoreIntegrity?{scoreIntegrity,modelVersion:')&&inline.includes('if(scoreIntegrity){eventSimulation=null;footballLearningInput=null;}'),'preserve simulation evidence and prevent incompatible NFL period projections after score correction');
must(inline.includes("period.kind==='period-model'"),'period estimates displayed only with real per-period data');
must(inline.includes('This period only: '),'quarter-only markets differentiated from halftime scoreboard');
must(!inline.includes("period.kind==='cumulative'"),'removed proportional period-score fallback');
must(inline.includes("const period=sp.id!=='nfl'&&p?.periodModel?periodScorePanel(sp,g,p):''")&&inline.includes("predictionFold('period','Period score projections',period)"),'supported period panel available in compact disclosure');
must(!inline.includes('Quarter scoring · historical share allocation'),'no misleading quarter-only scoring rows');
must(inline.includes('Cumulative scoring checkpoints'),'legacy expanded AI uses cumulative scores');
must(inline.includes("state.tab==='Players'?(sp.id==='soccer'?")&&inline.includes('window.SoccerLiveLearning.players(g,soccerLeague)')&&inline.includes('window.SoccerLiveLearning.loadFixture(fixture,league'),'player picks routed to selected fixture Players tab');
must(inline.includes("if(state.sport==='soccer')tabs?.querySelector('[data-stab=\"Player Picks\"]')?.remove()"),'no standalone soccer player picks tab');
must(!inline.includes('function trendsSportPage(')&&inline.includes('async function trendFetchHistory(')&&inline.includes('predictionRecentForm(sp,g)'),'recent form only in game predictions');
must(inline.includes("gameEvidencePanel(sp,g)+'</section>'+playerPicksSection(sp,g)"),'player stats and picks share Players tab');
must(!inline.includes("+predictionExtras(sp,g,p,e)+playerPicksSection(sp,g)"),'no player picks in Prediction');
must(!inline.includes("heading('Significant injury impact')"),'no duplicated injuries inside Prediction');
must(inline.includes("if(state.tab==='Injuries')"),'separate injuries tab still exists');
must(inline.includes("sp.id==='nfl'?(nflWeek?.ranked||[]):sp.id==='ncaa'?"),'NFL weekly and NCAA rolling daily board');
must(inline.includes('five weekly matchups · refresh after the last game is final'),'NFL final-result heading');
must(inline.includes('weekly.selectNFLWeekly(games,forecasts,now)')&&inline.includes('sharedNFLBoards.get(base.weekKey)')&&inline.includes("ranked:[],pinned:false"),'NFL shared immutable weekly snapshot selector');
must(inline.includes('refreshNFLWeekAfterFinal'),'automatic last-game status verification');
must(!inline.includes('refreshNFLWeeklyAtMonday'),'no premature clock-based rollover');
must(inline.includes('mergeNFLWeekResults'),'source-verified game update');
must(inline.includes('const nflStartKey'),'NFL schedule includes previous and next weeks');
must(inline.includes("id==='nfl'?23:scheduleDays+1")&&inline.includes("Date.parse(nflStartKey+'T00:00:00Z')-7*86400000"),'extended NFL schedule to include last week Monday night');
must(inline.includes('pacific>=nflStart+dates.length*86400000'),'NFL schedule includes entire next gameweek after Monday final');
must(!inline.includes('pacific>=nflStart+16*86400000'),'no truncated NFL fetch window');
must(!inline.includes('up to five highest-ranked games today'),'old NFL daily heading removed');
must(inline.includes('function openSport('),'sport navigation');
must(inline.includes('function aiMatchupPanel('),'old AI explanation preserved');
must(!read('ai-core/tactics.js').includes('GEMINI_API_KEY'),'no secret exposed to browser');
must(!read('ai-core/tactics.js').includes('GROQ_API_KEY'),'no secret exposed to browser');
new Script(inline,{filename:'index-inline.js'});
for(const p of ['dashboard/soccer-research.js','dashboard/period-score.js','dashboard/weekly-picks.js','ai-core/evidence.js','ai-core/tactics.js','dashboard/research-ledger-bridge.js','ai-core/ufc.js','ai-core/tactical-intelligence.js','dashboard/tactical-intelligence-ui.js']){
 new Script(read(p),{filename:p});
}
// Execute the production form calculator against a deterministic sample.
const formSource=inline.slice(inline.indexOf('function trendForm('),inline.indexOf('function trendTennisLoad('));
const form=new Script(formSource+';trendForm').runInNewContext();
const rows=[{date:'2026-01-01',scored:2,allowed:1,quarters:[1,1],opponentQuarters:[1,0]},{date:'2026-01-02',scored:1,allowed:1},{date:'2026-01-03',scored:0,allowed:2},{date:'2026-01-04',scored:null,allowed:0}];
const f=form(rows);must(f.n===3&&f.form==='L · D · W'&&f.wins===1&&f.draws===1&&f.losses===1&&f.periods===1&&form([])===null,'Trends form calculation and missing-data gate');
// V4.4.6: actual recent-form renderer, per-fixture cutoff and all nine sports.
const recentSource=inline.slice(inline.indexOf('const trendFixtureRequests='),inline.indexOf('function sportPage('));
const ctx={window:{},esc:String,trendTeamKey:x=>x,trendRecords:new Map(),trendTennis:new Map(),ufcCareer:c=>c.career,queueMicrotask:()=>{}};
new Script(read('ai-core/form-integrity-v69.js'),{filename:'ai-core/form-integrity-v69.js'}).runInNewContext(ctx);
const recent=new Script(recentSource+';({multiWindowForm,predictionRecentForm})').runInNewContext(ctx);
const fixture={id:'target',date:'2099-12-06T18:00:00Z',sourcePath:'tennis/atp',competitors:[{homeAway:'away',team:{id:'1',displayName:'Away'}},{homeAway:'home',team:{id:'2',displayName:'Home'}}]};
const now=Date.parse('2026-12-06T00:00:00Z'),history=Array.from({length:7},(_,i)=>({date:new Date(now-(i+1)*86400000).toISOString(),gameId:String(i),scored:i%2?0:2,allowed:1}));
for(const id of ['nfl','nba','ncaa','ncaab','nhl','mlb','soccer']){
 ctx.trendRecords.set(id,{records:new Map([['1',[{date:'2099-12-07T00:00:00Z',scored:9,allowed:0},...history]],['2',history.slice(0,3)]])});
 must(recent.multiWindowForm(id,fixture,fixture.competitors[0],now).results.join('')==='WLWLWLW','latest ten or available and future exclusion '+id);
 must(recent.multiWindowForm(id,fixture,fixture.competitors[1],now).results.length===3,'partial samples retained '+id);
 const html=recent.predictionRecentForm({id},fixture);must(html.includes('Last 10 games')&&(html.match(/class="prediction-form-row v69-form-row"/g)||[]).length===2,'two compact rows '+id);
}
ctx.trendTennis.set('tennis/atp',{rows:[{id:'1',stamp:now-1000,completed:true,ids:['1','2'],winner:0},{id:'2',stamp:now-2000,completed:true,ids:['1','2'],winner:1},{id:'3',stamp:now-3000,completed:true,exceptional:true,ids:['1','2'],winner:0}]});
must(recent.multiWindowForm('tennis',fixture,fixture.competitors[0],now).results.join('')==='WL'&&recent.predictionRecentForm({id:'tennis'},fixture).includes('Last 10 matches'),'tennis completed results only');
fixture.competitors[0].career={recentBouts:[{fightId:1,date:'2026-10-10',result:'W'},{fightId:2,date:'2026-09-01',result:'L'}]};
must(recent.multiWindowForm('ufc',fixture,fixture.competitors[0],now).results.join('')==='WL'&&recent.predictionRecentForm({id:'ufc'},fixture).includes('Last 10 fights'),'UFC completed career bouts');
must(inline.includes("view.querySelectorAll('[data-stab=\"Trends\"]').forEach(b=>b.remove())")&&!inline.includes('TREND_PAGE_SIZE'),'no standalone Trends navigation or pagination');
must(inline.includes('ranked.dependencySummary.estimablePairs')&&inline.includes('ranked.qualityRejected')&&inline.includes('sensitivity exclusions')&&inline.includes('Model Accuracy'),'V4.4.8 compact correlation and quality diagnostics');
const print={version:'V4.1.0',status:'static-syntax-and-navigation-pass',
 modules:['evidence','tactics','research bridge'],scoreModelReplaced:false,providerTrustIndependentlyAudited:false};
console.log(JSON.stringify(print));

