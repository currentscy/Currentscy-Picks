/* V4.0.8 deterministic web build checks (no credentials, no network).
 * Guarantees AI-first markup exists while older navigation remains intact.
 */
import {readFileSync} from 'node:fs';
import {Script} from 'node:vm';
const read=p=>readFileSync(p,'utf8');
const html=read('index.html');
const inline=html.slice(html.lastIndexOf('<script>')+8,html.lastIndexOf('</script>'));
const must=(value,name)=>{if(!value)throw Error('V4.0.8 static failure: '+name)};
must(html.includes('BUILD V4.0.8'),'visible build number');
must(html.includes('src="./ai-core/evidence.js"'),'evidence source');
must(html.includes('src="./ai-core/tactics.js"'),'AI tactical model source');
must(html.includes('src="./weekly-picks.js"'),'NFL weekly selector source');
must(html.includes('src="./period-score.js"'),'sport scoring timeline source');
must(html.includes('href="./period-score.css"'),'sport scoring timeline styles');
must(html.includes('href="./nfl-game-learning.css"'),'NFL game learning styles');
must(html.includes('src="./nfl-game-learning.js"'),'NFL game learning script');
must(read('nfl-game-learning.js').includes('fourth-quarter scoring excludes overtime'),'overtime excluded from pure Q4 scoring metrics');
must(read('scripts/nfl-in-game.py').includes('overtimeFinalsIncluded'),'historical OT games included in audit');
must(inline.includes("window.NFLGameLearning.render(g)"),'game renders actual in-game research');
must(inline.includes("window.NFLGameLearning.load("),'NFL learns new saved states during game page visit');
must(inline.includes('setInterval(refreshNFLGameLearning,120000)'),'NFL game page periodically checks for updated halftime forecast');
must(inline.includes('refreshNFLGameLearning();'),'NFL game page checks upon returning to foreground');
must(html.includes('src="./research-ledger-bridge.js"'),'historical AI review source');
must(html.indexOf('src="./ai-core/tactics.js"')<html.indexOf('src="./research-ledger-bridge.js"'),'dependency order');
must(inline.includes("const detail=state.tab==='Prediction'?finalPanel+aiFirstPanel("),'AI-first forecast panel');
must(inline.includes('function startCurrentGameAI()'),'legacy live worker integration');
must(inline.includes('function startResearchBridge()'),'async research re-render');
must(inline.includes('function buildForecasts('),'baseline score fallback');
must(inline.includes("sports.push({id:'ncaab'"),'NCAA basketball navigation');
must(inline.includes("const sports=[{id:'nfl'"),'full sports navigation');
must(inline.includes('function gamePage()'),'game page');
must(inline.includes('function periodScorePanel('),'universal sport period panel');
must(inline.includes('CurrentscyPeriodScore?.predictHistorical(id,a,h,{kickoff:g.date})'),'actual period model integrated with the forecast');
must(inline.includes('forecasts[g.id]={periodModel,nflScenario'),'independently modeled periods saved with forecast');
must(inline.includes("period.kind==='period-model'"),'period estimates displayed only with real per-period data');
must(inline.includes('This period only: '),'quarter-only markets differentiated from halftime scoreboard');
must(!inline.includes("period.kind==='cumulative'"),'removed proportional period-score fallback');
must(inline.includes(')+periodScorePanel(sp,g,p)+'),'period panel mounted after score in prediction');
must(!inline.includes('Quarter scoring · historical share allocation'),'no misleading quarter-only scoring rows');
must(inline.includes('Cumulative scoring checkpoints'),'legacy expanded AI uses cumulative scores');
must(inline.includes("state.tab==='Players'?'<section"),'player picks routed to Players tab');
must(inline.includes("gameEvidencePanel(sp,g)+'</section>'+playerPicksSection(sp,g)"),'player stats and picks share Players tab');
must(!inline.includes("+predictionExtras(sp,g,p,e)+playerPicksSection(sp,g)"),'no player picks in Prediction');
must(!inline.includes("heading('Significant injury impact')"),'no duplicated injuries inside Prediction');
must(inline.includes("if(state.tab==='Injuries')"),'separate injuries tab still exists');
must(inline.includes("sp.id==='nfl'?(nflWeek?.ranked||[]):topWinnersForDay"),'NFL picks weekly, other sports daily');
must(inline.includes('five weekly matchups · refresh after the last game is final'),'NFL final-result heading');
must(inline.includes('CurrentscyWeeklyPicks?.weeklyBoard('),'NFL weekly snapshot selector');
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
for(const p of ['period-score.js','weekly-picks.js','ai-core/evidence.js','ai-core/tactics.js','research-ledger-bridge.js']){
 new Script(read(p),{filename:p});
}
const print={version:'V4.0.8',status:'static-syntax-and-navigation-pass',
 modules:['evidence','tactics','research bridge'],scoreModelReplaced:false,providerTrustIndependentlyAudited:false};
console.log(JSON.stringify(print));
