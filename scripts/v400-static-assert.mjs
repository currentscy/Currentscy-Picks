/* V4.1.0 deterministic web build checks (no credentials, no network).
 * Guarantees AI-first markup exists while older navigation remains intact.
 */
import {readFileSync} from 'node:fs';
import {Script} from 'node:vm';
const read=p=>readFileSync(p,'utf8');
const html=read('index.html');
const inline=html.slice(html.lastIndexOf('<script>')+8,html.lastIndexOf('</script>'));
const must=(value,name)=>{if(!value)throw Error('V4.1.0 static failure: '+name)};
must(/BUILD V4\.(?:1\.[2-9]|2\.\d+|3\.\d+|4\.\d+)\b/.test(html),'visible build number');
must(html.includes('src="./ai-core/evidence.js"'),'evidence source');
must(html.includes('src="./ai-core/tactics.js"'),'AI tactical model source');
must(html.includes('src="./ai-core/tactical-intelligence.js?v=430"')&&html.includes('src="./tactical-intelligence-ui.js?v=442"')&&inline.includes('window.CurrentscyTacticalUI.disclosure()')&&inline.includes('window.CurrentscyTacticalUI.mount(')&&!inline.includes("'Parlays','Tactical'"),'V4.4.2 optional tactical disclosure integration');
must(html.includes('src="./calibration-ui.js?v=440"')&&html.includes('src="./ai-core/probability-calibration.js?v=440"')&&inline.includes("state.sportTab==='Backtesting'"),'V4.4.0 calibration dashboard');
must(html.includes('src="./weekly-picks.js"'),'NFL weekly selector source');
must(html.includes('src="./period-score.js"'),'sport scoring timeline source');
must(html.includes('href="./period-score.css"'),'sport scoring timeline styles');
must(html.includes('href="./nfl-game-learning.css"'),'NFL game learning styles');
must(html.includes('src="./nfl-game-learning.js"'),'NFL game learning script');
must(/src="\.\/soccer-game-learning\.js(?:\?v=\d+)?"/.test(html),'soccer event-sensitive predictions script');
must(/src="\.\/soccer-research\.js(?:\?v=\d+)?"/.test(html),'soccer goal-assist and comeback analysis');
must(html.includes('href="./soccer-research.css"'),'soccer player research styling');
must(inline.includes('window.SoccerLiveLearning.players(g,soccerLeague)'),'soccer goal/assist analysis belongs in Players');
must(inline.includes('window.SoccerLiveLearning.trends(g,soccerLeague)'),'soccer halftime collapses belong in Matchup');
must(read('soccer-research.js').includes('validatedAsPlayerAppearances:false'),'team game counts are never called player appearances');
must(html.includes('href="./soccer-game-learning.css"'),'soccer event-sensitive prediction styles');
must(inline.includes("window.SoccerLiveLearning.render(g,soccerLeague)"),'confirmed soccer incidents mounted on Prediction tab');
must(inline.includes('setInterval(refreshSoccerGameLearning,120000)'),'soccer score and incident update polling wired');
must(read('soccer-game-learning.js').includes('injury reported explicitly'),'soccer tactical substitution is not falsely labeled injury');
must(read('scripts/soccer-in-game.py').includes('injury-explicit-in-source'),'soccer incident collector marks injury only on source evidence');
must(read('nfl-game-learning.js').includes('fourth-quarter scoring excludes overtime'),'overtime excluded from pure Q4 scoring metrics');
must(read('scripts/nfl-in-game.py').includes('overtimeFinalsIncluded'),'historical OT games included in audit');
must(inline.includes("window.NFLGameLearning.render(g)"),'game renders actual in-game research');
must(inline.includes("window.NFLGameLearning.load("),'NFL learns new saved states during game page visit');
must(inline.includes('setInterval(refreshNFLGameLearning,120000)'),'NFL game page periodically checks for updated halftime forecast');
must(inline.includes('refreshNFLGameLearning();'),'NFL game page checks upon returning to foreground');
must(html.includes('src="./research-ledger-bridge.js"'),'historical AI review source');
must(html.indexOf('src="./ai-core/tactics.js"')<html.indexOf('src="./research-ledger-bridge.js"'),'dependency order');
must(inline.includes("state.tab==='Prediction'?finalPanel+")&&inline.includes("predictionFold('research','AI research & simulation details',ai+diag+method+sim)")&&inline.includes('aiFirstPanel(sp,g,p,e)'),'score-first compact forecast with accessible AI research');
must(inline.includes('function startCurrentGameAI()'),'legacy live worker integration');
must(inline.includes('function startResearchBridge()'),'async research re-render');
must(inline.includes('function buildForecasts('),'baseline score fallback');
must(inline.includes("sports.push({id:'ncaab'"),'NCAA basketball navigation');
must(inline.includes("const sports=[{id:'nfl'"),'full sports navigation');
must(inline.includes('function gamePage()'),'game page');
must(inline.includes('function periodScorePanel('),'universal sport period panel');
must(inline.includes('CurrentscyPeriodScore?.predictHistorical(id,a,h,{kickoff:g.date})'),'actual period model integrated with the forecast');
must(inline.includes('forecasts[g.id]={eventSimulation,periodModel,nflScenario'),'event simulation and historical evidence saved with forecast');
must(inline.includes("period.kind==='period-model'"),'period estimates displayed only with real per-period data');
must(inline.includes('This period only: '),'quarter-only markets differentiated from halftime scoreboard');
must(!inline.includes("period.kind==='cumulative'"),'removed proportional period-score fallback');
must(inline.includes("const period=sp.id!=='nfl'&&p?.periodModel?periodScorePanel(sp,g,p):''")&&inline.includes("predictionFold('period','Period score projections',period)"),'supported period panel available in compact disclosure');
must(!inline.includes('Quarter scoring · historical share allocation'),'no misleading quarter-only scoring rows');
must(inline.includes('Cumulative scoring checkpoints'),'legacy expanded AI uses cumulative scores');
must(inline.includes("state.tab==='Players'?(sp.id==='soccer'?")&&inline.includes('window.SoccerLiveLearning.players(g,soccerLeague)')&&inline.includes('window.SoccerLiveLearning.loadFixture(fixture,league'),'player picks routed to selected fixture Players tab');
must(inline.includes("if(state.sport==='soccer')tabs?.querySelector('[data-stab=\"Player Picks\"]')?.remove()"),'no standalone soccer player picks tab');
must(inline.includes("if(state.sportTab==='Trends')return trendsSportPage()")&&inline.includes('async function trendFetchHistory(')&&inline.includes('trendHistoryCards(sp,source)'),'all-sports Trends uses independent completed history');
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
must(inline.includes("id==='nfl'?23:14"),'extended NFL schedule to include last week Monday night');
must(inline.includes('pacific>=nflStart+dates.length*86400000'),'NFL schedule includes entire next gameweek after Monday final');
must(!inline.includes('pacific>=nflStart+16*86400000'),'no truncated NFL fetch window');
must(!inline.includes('up to five highest-ranked games today'),'old NFL daily heading removed');
must(inline.includes('function openSport('),'sport navigation');
must(inline.includes('function aiMatchupPanel('),'old AI explanation preserved');
must(!read('ai-core/tactics.js').includes('GEMINI_API_KEY'),'no secret exposed to browser');
must(!read('ai-core/tactics.js').includes('GROQ_API_KEY'),'no secret exposed to browser');
new Script(inline,{filename:'index-inline.js'});
for(const p of ['soccer-research.js','period-score.js','weekly-picks.js','ai-core/evidence.js','ai-core/tactics.js','research-ledger-bridge.js','ai-core/ufc.js','ai-core/tactical-intelligence.js','tactical-intelligence-ui.js']){
 new Script(read(p),{filename:p});
}
// Execute the production form calculator against a deterministic sample.
const formSource=inline.slice(inline.indexOf('function trendForm('),inline.indexOf('function trendTennisLoad('));
const form=new Script(formSource+';trendForm').runInNewContext();
const rows=[{date:'2026-01-01',scored:2,allowed:1,quarters:[1,1],opponentQuarters:[1,0]},{date:'2026-01-02',scored:1,allowed:1},{date:'2026-01-03',scored:0,allowed:2},{date:'2026-01-04',scored:null,allowed:0}];
const f=form(rows);must(f.n===3&&f.form==='L · D · W'&&f.wins===1&&f.draws===1&&f.losses===1&&f.periods===1&&form([])===null,'Trends form calculation and missing-data gate');
// V4.4.5: test actual paging and collapsed-card renderer for every sport.
const pagingSource=inline.slice(inline.indexOf('const TREND_PAGE_SIZE='),inline.indexOf('function trendsSportPage('));
const pacificDaySource=inline.slice(inline.indexOf('function pacificDay('),inline.indexOf('\n',inline.indexOf('function pacificDay(')));
const ctx={esc:String,trendTeamKey:x=>x,trendRecords:new Map(),trendForm:()=>null,trendSide:()=>'<div>Verified fighter or singles detail</div>'};
const testTrends=new Script(pacificDaySource+'\n'+pagingSource+';({trendPageWindow,trendCompareCard,trendControls})').runInNewContext(ctx);
const games=Array.from({length:20},(_,i)=>({id:String(i),date:'2026-12-06T18:00:00Z',competitors:[{homeAway:'away',team:{id:'1',displayName:'Away'}},{homeAway:'home',team:{id:'2',displayName:'Home'}}]}));
games.push({...games[0],id:'evening',date:'2026-12-07T07:30:00Z'},{...games[0],id:'next',date:'2026-12-07T08:30:00Z'});
const first=testTrends.trendPageWindow(games),last=testTrends.trendPageWindow(games,'20261206',3),next=testTrends.trendPageWindow(games,'20261207',3);
must(first.visible.length===6&&first.pages===4&&first.items.length===21&&last.visible.length===3&&next.visible.length===1&&next.page===0,'Pacific date grouping, six-game limit and no lost fixtures');
must(new Set(Array.from({length:4},(_,i)=>testTrends.trendPageWindow(games,'20261206',i).visible).flat().map(g=>g.id)).size===21,'every selected-day fixture remains reachable');
must(testTrends.trendControls(first).includes('data-trend-page="1"')&&testTrends.trendControls(first).includes('id="trend-date-select"'),'date and page navigation rendered');
for(const id of ['nfl','nba','ncaa','ncaab','nhl','mlb','soccer','tennis','ufc']){
 const closed=testTrends.trendCompareCard({id},games[0]),open=testTrends.trendCompareCard({id},games[0],true);
 must(/<details class="panel trend-card" data-trend-fixture="0">/.test(closed)&&/<details class="panel trend-card" data-trend-fixture="0" open>/.test(open)&&closed.includes('data-game="0"'),'compact expandable matchup: '+id);
}
must(inline.includes('window.visible.map(g=>trendCompareCard')&&inline.includes('if(other!==el)other.open=false')&&inline.includes('data-trend-history'),'bounded accordion and collapsed history wired to shared Trends page');
const print={version:'V4.1.0',status:'static-syntax-and-navigation-pass',
 modules:['evidence','tactics','research bridge'],scoreModelReplaced:false,providerTrustIndependentlyAudited:false};
console.log(JSON.stringify(print));
