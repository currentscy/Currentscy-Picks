/* V4.0.4 verifies live game-tab composition, not just UI strings.
 * A sample injury can affect the evidence path while never appearing
 * as a player name on Prediction/Matchup/Players.
 */
const test=require('node:test'),assert=require('node:assert/strict');
const {readFileSync}=require('node:fs'),vm=require('node:vm');
const html=readFileSync('index.html','utf8');
const src=html.slice(html.lastIndexOf('<script>')+8,html.lastIndexOf('</script>'));
function extract(begin,end){
 const a=src.indexOf('function '+begin+'(');
 const b=src.indexOf(end,a+15);
 assert.ok(a>=0&&b>a,'function boundary '+begin);
 return src.slice(a,b);
}
const sections=[
 extract('nflOfficialInjuryReference','/* All eligible game predictions'),
 src.slice(src.indexOf('const archivedGameForecasts=new Map();'),src.indexOf('function gamePage()')),
 extract('liveBanner','setInterval('),
 extract('playerPortrait','function gameTeamColor('),
 extract('gameTeamColor','function premiumParlayLeg('),
 src.slice(src.indexOf('const scriptTacticalCache=new Map();'),src.indexOf('function playerCatalogPanel(')),
 src.slice(src.indexOf('const soccerPlayerArchives=new Map();'),src.indexOf('function matchupParlaysPanel(')),
 extract('gamePage','function nflTouchdownPanel('),
 extract('playerPicksSection','function predictionInsights('),
 extract('predictionFold','function technicalDetails('),
 // Include the real cache and key dependencies introduced by cross-competition form.
 src.slice(src.indexOf('const recentMatchupCache=new Map();'),src.indexOf('function recentMatchupComparison('))
];
const state={tab:'Prediction',game:'401888888'};
const sp={id:'nfl',name:'NFL'};
const game={id:state.game,name:'Detroit Lions at Atlanta Falcons',
 date:'2099-12-06T18:00:00Z',status:'Scheduled',completed:false,
 competitors:[
 {homeAway:'away',team:{id:'8',displayName:'Detroit Lions',shortDisplayName:'Lions',abbreviation:'DET',color:'0076b6'}},
 {homeAway:'home',team:{id:'1',displayName:'Atlanta Falcons',shortDisplayName:'Falcons',abbreviation:'ATL',color:'a71930'}}
 ]};
const p={awayScore:28,homeScore:18,winner:'Detroit Lions',method:'Historical offense/defense baseline',
 comparison:{awayScored:27.8,homeScored:14.6,awayAllowed:18.8,homeAllowed:26.6,awayRest:9,homeRest:6}};
const evidence={status:'ready',injuries:[{team:'Atlanta Falcons',players:[{
 name:'Injury-Only Example',status:'Out',detail:'Reported availability only'}]}],
 teamData:[],related:[]};
const context={URLSearchParams,
 liveTeamSports:['nfl','nba','ncaa','ncaab','nhl','mlb','soccer'],liveDetail:()=>null,
 soccerLeague:'eng.1',playerLogsCache:{},queueMicrotask:()=>{},predictionRecentForm:()=>'<section aria-label="Recent form">Last 5 games</section>',
 window:{CurrentscyHistoricalPlayerResearch:require('../dashboard/historical-player-research.js'),CurrentscyProductionForecast:require('../ai-core/production-forecast.js'),NFLGameLearning:{render:()=>'<section>Late-game tendency research</section>'},CurrentscyPostgame:{game:()=>'<section>Verified archived postgame diagnosis</section>'}},
 isCompletedGame:g=>g.completed===true||/final|post|complete/i.test(String(g.status||'')),
 state,getSport:()=>sp,scheduleCache:{nfl:[game]},sharedNFLBoards:new Map(),publishedDailyBoards:new Map(),dailyWinnerSnapshots:new Map(),ncaaDailyState:{board:null},
 predictionCache:{nfl:{[game.id]:p}},
 gameEvidenceCache:{['nfl:'+game.id]:evidence},
 esc:value=>String(value).replace(/[&<>"]/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[x])),
 aiFirstPanel:()=>'<section aria-label="AI Matchup Foundation">AI reasoning</section>',
 aiMatchupPanel:()=>'<p>AI detail</p>',
 periodScorePanel:()=>'<section class="period-score-panel">Projected cumulative score</section>',
 playerPicksPanel:()=>'<p>Player picks from verified game logs</p>',
 nflTouchdownPanel:()=>'<section>Anytime touchdown history</section>',
 playerLogPanel:()=>'<div id="stats">Sortable QB/RB/WR statistics</div>',
 matchupCompact:()=>'<div>Matchup breakdown</div>',
 technicalDetails:()=>'<div>Model details</div>',
 predictionHistoryPanel:()=>'<div>Model history</div>'
};
vm.createContext(context);
new vm.Script(sections.join('\n')+'\nthis.renderGame=gamePage;',{
 filename:'isolated-game-tabs.js'
}).runInContext(context);
const page=tab=>{state.tab=tab;return context.renderGame()};
test('Prediction keeps AI and winner/score but NO player picks, TD watchlist or injury list',()=>{
 const out=page('Prediction');
 assert.match(out,/AI Matchup Foundation/);
 assert.match(out,/<details class="prediction-fold" data-pred-fold="research">/);
 assert.ok(out.indexOf('Projected score')<out.indexOf('AI Matchup Foundation'));
 assert.match(out,/Projected score/);assert.match(out,/Projected matchup script/);assert.match(out,/Last 5 games/);assert.ok(out.indexOf('Projected score')<out.indexOf('Last 5 games'));
 assert.doesNotMatch(out,/Projected cumulative score/); // unsupported NFL checkpoint panel is hidden
 assert.match(out,/Detroit Lions/);
 assert.doesNotMatch(out,/Player projection watchlist/);
 assert.doesNotMatch(out,/Anytime touchdown history/);
 assert.doesNotMatch(out,/Significant injury impact/);
 assert.doesNotMatch(out,/Injury-Only Example/);
});
test('Players contains the original sortable statistics, picks and touchdown analysis',()=>{
 const out=page('Players');
 assert.match(out,/Player statistics/);assert.doesNotMatch(out,/Last 5 games/);
 assert.match(out,/Sortable QB\/RB\/WR statistics/);
 assert.match(out,/Player projection watchlist/);
 assert.match(out,/Player picks from verified game logs/);
 assert.match(out,/Anytime touchdown history/);
 assert.doesNotMatch(out,/Injury-Only Example/);
});
test('Injuries is the only tab showing detailed player-specific injury status',()=>{
 const out=page('Injuries');
 assert.match(out,/Injury-Only Example/);
 assert.match(out,/Out/);
 assert.match(out,/Reported availability only/);
 assert.match(out,/Official NFL injury reports/);
 assert.doesNotMatch(out,/Player projection watchlist/);
});
test('Matchup retains its own analysis but no duplicated injury roster',()=>{
 const out=page('Matchup');
 assert.match(out,/Matchup breakdown/);assert.doesNotMatch(out,/Last 5 games/);
 assert.doesNotMatch(out,/Injury-Only Example/);
 assert.doesNotMatch(out,/injury-summary/);
});
test('injury inputs still reach AI evidence and player eligibility checks',()=>{
 assert.match(src,/function currentAIEvidence/);
 assert.match(src,/e\?\.injuries/);
 assert.match(src,/function playerProjectionCandidates/);
 assert.match(src,/unavailable\.has\(team\.team\.toLowerCase\(\)\+'\|'\+a\.name\.toLowerCase\(\)\)/);
});


test('Soccer owns goal/assist research in Players and collapse profiles in Matchup only',()=>{
 sp.id='soccer';sp.name='Soccer';
 context.soccerLeague='eng.1';
 context.scheduleCache.soccer=[game];
 context.predictionCache.soccer={[game.id]:p};
 context.gameEvidenceCache['soccer:'+game.id]=evidence;
 context.window.SoccerLiveLearning={
  render:()=>'<p>Live event forecast</p>',
  players:()=>'<section>Goal + assist research · up to 3 candidates</section>',
  trends:()=>'<section>Late-game team tendencies</section>'};
 const prediction=page('Prediction');
 const players=page('Players');
 const matchup=page('Matchup');
 const injuries=page('Injuries'),parlays=page('Parlays');
 assert.match(parlays,/Moderate · 0 supported players/);assert.doesNotMatch(parlays,/Conservative · 10|Aggressive · 3/);
 assert.match(prediction,/Live event forecast/);
 assert.doesNotMatch(prediction,/Goal \+ assist research/);
 assert.doesNotMatch(prediction,/Late-game team tendencies/);
 assert.match(players,/Goal \+ assist research/);
 assert.doesNotMatch(players,/Late-game team tendencies/);
 assert.match(matchup,/Late-game team tendencies/);
 assert.doesNotMatch(matchup,/Goal \+ assist research/);
 assert.doesNotMatch(injuries,/Goal \+ assist research|Late-game team tendencies|Official NFL injury reports/);
});

test('Postgame is separate and offered for started or completed games, never a future game',()=>{assert.doesNotMatch(page('Prediction'),/data-tab="Postgame"/);const oldDate=game.date,oldStatus=game.status;try{game.date='2026-12-01T18:00:00Z';game.status='Final';game.completed=true;assert.match(page('Prediction'),/data-tab="Postgame"/);const out=page('Postgame');assert.match(out,/Verified archived postgame diagnosis/);assert.doesNotMatch(out,/Player projection watchlist|Injury-Only Example|Projected score/)}finally{game.date=oldDate;game.status=oldStatus;game.completed=false;state.tab='Prediction'}});

test('advanced tactical evidence is optional in Matchup, not a standalone tab or Prediction clutter',()=>{sp.id='nfl';sp.name='NFL';context.window.CurrentscyTacticalUI={disclosure:()=>'<details data-pred-fold="archived-tactical"><summary>Advanced tactical evidence</summary></details>'};const prediction=page('Prediction'),matchup=page('Matchup');assert.doesNotMatch(prediction,/data-tab="Tactical"|Advanced tactical evidence/);assert.match(matchup,/Advanced tactical evidence/);assert.doesNotMatch(matchup,/data-tab="Tactical"|<details[^>]* open/);assert.doesNotMatch(page('Injuries'),/Advanced tactical evidence/);assert.match(page('Tactical'),/Projected score/)});

test('archived NBA prediction is restored after tipoff from the exact saved fixture, with wrong identities and late captures rejected',()=>{
 const rows=JSON.parse(readFileSync('research-ledger/pick-audit/predictions/nba/20261205.json','utf8'));
 const board=JSON.parse(readFileSync('research-ledger/daily/nba/20261205.json','utf8'));
 const entry=board.entries.find(e=>e.id==='401909453'),fixture=entry.game;
 assert.ok(entry);
 const load=vm.runInContext('archivedForecastFromRows',context);
 const now=Date.parse('2026-12-06T03:23:00Z'),p=load('nba',fixture,'nba',rows,now);
 assert.equal(p.awayScore,105);assert.equal(p.homeScore,107);assert.equal(p.archived,true);
 assert.equal(load('nba',{...fixture,id:'different'},'nba',rows,now),null);
 assert.equal(load('nba',fixture,'nba',rows.map(r=>({...r,capturedAt:'2026-12-06T03:01:00Z'})),now),null);
 assert.equal(load('nba',{...fixture,competitors:fixture.competitors.map(c=>({...c,team:{...c.team,id:'wrong'}}))},'nba',rows,now),null);
 const prior={...state},oldSp={...sp};
 try{
  sp.id='nba';sp.name='NBA';state.game=fixture.id;state.tab='Prediction';
  context.scheduleCache.nba=[{...fixture,completed:true,status:'Final'}];context.predictionCache.nba={};
  const cache=vm.runInContext('archivedGameForecasts',context),key=vm.runInContext('archivedForecastKey',context)('nba',fixture);
  cache.set(key,{status:'ready',forecast:p});
  const out=page('Prediction');
  assert.match(out,/Saved pregame score/);assert.match(out,/>105</);assert.match(out,/>107</);assert.doesNotMatch(out,/Insufficient verified completed games/);
 }finally{Object.assign(state,prior);Object.assign(sp,oldSp)}
});

test('verified scoreboard stays consistent across game tabs and indicates stale observations',()=>{
 const old=context.liveDetail,oldDate=game.date,oldSport=sp.id,oldName=sp.name;
 try{sp.id='nfl';sp.name='NFL';game.date='2026-12-01T18:00:00Z';const observation={away:10,home:21,awayId:'8',homeId:'1',period:2,clock:'10:12',final:false,observedAt:new Date().toISOString()};context.liveDetail=()=>({observation});const banner=out=>out.match(/<section class="game-banner cp-live-banner"[\s\S]*?<\/section>/)?.[0];const a=banner(page('Prediction'));assert.ok(a);assert.match(a,/10:12/);assert.match(a,/Q2/);assert.match(a,/21/);assert.equal(banner(page('Players')),a);assert.equal(banner(page('Matchup')),a);assert.equal(banner(page('Injuries')),a);observation.observedAt=new Date(Date.now()-180000).toISOString();assert.match(banner(page('Prediction')),/LAST OBSERVED/);observation.final=true;assert.match(banner(page('Postgame')),/FINAL/)}finally{context.liveDetail=old;game.date=oldDate;sp.id=oldSport;sp.name=oldName;state.tab='Prediction'}
});

test('soccer preserves authoritative score and separates fractional goals, scoring chances and earlier research checkpoints',()=>{
 const oldSp={...sp},oldPrediction=context.predictionCache.soccer,oldFloor=context.window.CurrentscySoccerScoreFloor,oldIntegrity=context.window.CurrentscyFormIntegrityV69,oldState={...state};
 try{
  sp.id='soccer';sp.name='Soccer';state.game=game.id;context.scheduleCache.soccer=[game];
  context.window.CurrentscySoccerScoreFloor=require('../ai-core/soccer-score-floor.js');
  context.window.CurrentscyFormIntegrityV69=require('../ai-core/form-integrity-v69.js');
  context.predictionCache.soccer={[game.id]:{awayScore:2,homeScore:1,winner:game.competitors[0].team.displayName,comparison:{awayScored:2,homeScored:.4,awayAllowed:.6,homeAllowed:3,awaySample:5,homeSample:5},soccerIntelligence:{awayXg:2.5,homeXg:.5,awayWin:.81,homeWin:.15,draw:.04}}};
  const out=page('Prediction');
  assert.match(out,/Projected score · provisional/);
  assert.match(out,/Model expected goals/);assert.match(out,/Chance to score 1\+ goal/);
  assert.match(out,/>0.50</);assert.match(out,/>39%</);assert.match(out,/>1<\/strong>/);
  assert.match(out,/Scoreline total/);assert.match(out,/Expected total goals/);assert.match(out,/Separate scoreline research checkpoint/);assert.match(out,/Previous low-goal policy: 2–0/);
 }finally{Object.assign(sp,oldSp);Object.assign(state,oldState);context.predictionCache.soccer=oldPrediction;context.window.CurrentscySoccerScoreFloor=oldFloor;context.window.CurrentscyFormIntegrityV69=oldIntegrity}
});

test('opening a game directly uses the published NFL weekly and NCAA nested daily checkpoints before independent analysis',async()=>{
 const P=context.window.CurrentscyProductionForecast,W=require('../dashboard/weekly-picks.js'),capture='2025-12-06T00:00:00Z',fixture={...game,id:'direct-test',date:'2025-12-07T18:00:00Z'},day='20251207',forecast={...p,rankScore:.8,winnerId:'8',capturedAt:capture},oldEvidence=context.evidenceJSON,oldDay=context.pacificDay,oldW=context.window.CurrentscyWeeklyPicks;
 try{
  context.window.CurrentscyWeeklyPicks=W;context.pacificDay=()=>day;
  for(const scope of ['nfl','ncaa','nba','ncaab','nhl','mlb','soccer']){
   const g={...fixture,id:'direct-'+scope},key=scope==='soccer'?'soccer:eng.1':scope,record={scope:key,kind:'matchup',gameId:g.id,kickoff:g.date,capturedAt:capture,winner:'Atlanta Falcons',winnerId:'1',rankScore:.8,sides:[{side:'away',id:'8'},{side:'home',id:'1'}],projected:{8:10,1:21}},official={...forecast,productionFixture:P.fixtureKey(key,g)},board={scope:key,entries:[scope==='ncaa'?{game:g,forecast:official}:{game:g,id:g.id,date:g.date,capturedAt:capture,forecast:official}]},requested=[];
   const expected=scope==='nfl'?'weekly/nfl/'+W.footballWeekKey(g.date):scope==='ncaa'?'ncaa/daily-top':'daily/'+key.replace(':','-')+'/'+day;
   context.evidenceJSON=async url=>{requested.push(url);if(url.includes('/pick-audit/'))return [record];if(url.includes('/'+expected+'.json'))return board;throw Error('Unexpected route')};
   await vm.runInContext('loadArchivedGameForecast',context)(scope,g);
   const archive=vm.runInContext('archivedGameForecasts',context).get(P.fixtureKey(key,g));
   assert.equal(archive.forecast.winner,'Detroit Lions',scope);assert.equal(archive.independentForecast.winner,'Atlanta Falcons',scope);
   assert.equal(requested.length,2);assert.ok(requested.some(x=>x.includes('/'+expected+'.json')));
  }
 }finally{context.evidenceJSON=oldEvidence;context.pacificDay=oldDay;context.window.CurrentscyWeeklyPicks=oldW}
});

test('soccer matchup rest values render at a readable precision without changing the forecast',()=>{
 const previous=context.window.CurrentscyTacticalComparison;
 try{
  context.window.CurrentscyTacticalComparison=require('../dashboard/tactical-comparison.js');
  const prediction={...p,comparison:{...p.comparison,awayRest:13.9166666667,homeRest:14.1145833333}};
  const render=vm.runInContext('predictionExtras',context),out=render({id:'soccer'},game,prediction,evidence);
  assert.match(out,/>13\.9<\/b><span>Days since known match<\/span><b[^>]*>14\.1<\/b>/);
  assert.doesNotMatch(out,/13\.916666|14\.114583/);
  assert.equal(prediction.comparison.awayRest,13.9166666667);
 }finally{context.window.CurrentscyTacticalComparison=previous}
});
test('completed dashboard separates preliminary scoreboard grades from settled shared outcomes',()=>{
 const fields={'.grade-hits':{},'.grade-misses':{},'.grade-other':{}};
 const summary={querySelector:k=>fields[k]},panel={querySelectorAll:()=>[],querySelector:()=>summary};
 const ctx=vm.createContext({completedGrade:(_sp,g)=>g.grade});
 const paint=new vm.Script(extract('completedGradeReceipt','async function paintCompletedGrades')+'\npaintGradeCards').runInContext(ctx);
 const groups=[{status:'hit',pick:'A',sharedSettled:true},{status:'miss',pick:'B',sharedSettled:true},{status:'hit',pick:'A'},{status:'miss',pick:'B'},{status:'miss',pick:'B'}].map((grade,i)=>({g:{id:String(i),grade},sp:'soccer',scope:'soccer:esp.1',evidence:{audit:{ok:true,rows:[]},results:{rows:[]}}}));
 paint(panel,groups);
 assert.equal(fields['.grade-hits'].textContent,'1 settled hit');
 assert.equal(fields['.grade-misses'].textContent,'1 settled miss');
 assert.match(fields['.grade-other'].textContent,/2 settled · 3 pending settlement · 1 preliminary hit \/ 2 preliminary miss/);
});

test('personalized narrative uses exact-team pregame season, form and named context without changing score',()=>{
 const fixture={...game,date:'2099-12-06T18:00:00Z',completed:false,status:'Scheduled'},key='nfl:'+fixture.id,e0=context.gameEvidenceCache[key],f0=context.multiWindowForm;
 try{
  context.multiWindowForm=(_sport,_g,c)=>({direction:c.homeAway==='away'?'improving':'declining',windows:{10:{n:10,w:c.homeAway==='away'?7:2,l:c.homeAway==='away'?3:8,d:0},5:{n:5,w:c.homeAway==='away'?4:1,l:c.homeAway==='away'?1:4,d:0}}});
  context.gameEvidenceCache[key]={status:'ready',updated:Date.now(),injuries:[],teamData:fixture.competitors.map((c,i)=>({team:c.team.displayName,season:{n:10,w:5,l:5,d:0,scored:23,allowed:20},rosterAvailable:true,leadersAvailable:true,roster:[{id:String(i+1),name:'Exact Player '+i}],leaders:[{category:'Passing yards',athletes:[{id:String(i+1),name:'Exact Player '+i,value:'2,000'}]}]}))};
  const script=vm.runInContext('matchupScriptPanel',context)({id:'nfl'},fixture,p);
  assert.match(script,/28–18/);assert.match(script,/7W 3L, improving/);assert.match(script,/2W 8L, declining/);assert.match(script,/27\.8/);assert.match(script,/26\.6/);assert.match(script,/Season schedule/);assert.match(script,/Exact Player 0/);assert.match(script,/Exact Player 1/);
  assert.equal(p.awayScore,28);assert.equal(p.homeScore,18);
  const closed=vm.runInContext('matchupScriptPanel',context)({id:'nfl'},{...fixture,date:'2026-01-01T18:00:00Z',completed:true,status:'Final'},p);
  assert.doesNotMatch(closed,/Exact Player|Season schedule/);
 }finally{context.gameEvidenceCache[key]=e0;context.multiWindowForm=f0}
});

test('actual game script reads cached scheme packet and named matched player profile even with zero tier-qualified players',()=>{
 const P=context.window.CurrentscyProductionForecast,S=require('../ai-core/sharp-money-v2.js'),T=require('../ai-core/tactical-intelligence.js'),U=require('../dashboard/tactical-intelligence-ui.js'),now=Date.now(),s=P.scoreScript('nfl',game,p),capturedAt=new Date(now-100).toISOString(),key=U.fixture('nfl',game),metric=(k,away,home,awayAgainst,homeAgainst)=>({key:k,away,home,awayAgainst,homeAgainst,sample:[5,5]});
 const packet={...key,version:T.VERSION,schemaVersion:1,capturedAt,productionChanged:false,metrics:[metric('epaDropback',.10,-.05,.03,.12),metric('rush',4.6,3.9,3.3,4.5)],reportedQb:{away:{id:'qb',name:'Verified QB',depthStatus:'reported QB1',observedAt:capturedAt}}};
 const profile={policy:'pregame-player-profile-v1',script:s,capturedAt,rows:[{playerId:'runner',teamId:s.awayId,name:'Verified Runner',metric:'rushYds',mean:74,recent:80,sample:10,recentSample:5,projected:82,scriptMargin:10},{playerId:'receiver',teamId:s.homeId,name:'Verified Receiver',metric:'recYds',mean:55,recent:58,sample:10,recentSample:5,projected:61,scriptMargin:-10}]};
 const board={sport:'nfl',gameId:game.id,kickoff:game.date,awayId:s.awayId,homeId:s.homeId,capturedAt,personnelVerified:true,scriptContext:s,scriptTiers:S.scriptTiers([],{script:s,now:now-100}),scriptPlayerProfiles:profile,legs:[]};
 const old={T:context.window.CurrentscyTacticalIntelligence,U:context.window.CurrentscyTacticalUI,S:context.window.CurrentscySharpMoneyV2,boards:context.matchupParlayBoards,key:context.parlayKey};
 try{context.window.CurrentscyTacticalIntelligence=T;context.window.CurrentscyTacticalUI=U;context.window.CurrentscySharpMoneyV2=S;context.matchupParlayBoards=new Map([[game.id,{status:'ready',board}]]);context.parlayKey=(_sport,g)=>g.id;context.__packet=packet;context.__at=now;vm.runInContext("scriptTacticalCache.set('nfl|"+game.id+"|"+game.date+"',{packet:__packet,at:__at,pending:false})",context);
 const rendered=vm.runInContext('matchupScriptPanel',context)(sp,game,p);
 assert.match(rendered,/Verified QB/);assert.match(rendered,/more permissive run defense/);assert.match(rendered,/strong run front/);assert.match(rendered,/plausible|opening/);assert.doesNotMatch(rendered,/EPA\/dropback/);
 assert.match(rendered,/Verified Runner.*82.0 rushing yards/);assert.match(rendered,/Verified Receiver.*61.0 receiving yards/);assert.match(rendered,/28–18/);assert.match(rendered,/Projected final:/);assert.doesNotMatch(rendered,/Last 10:|Season records:|Scenario, not a guaranteed outcome/);assert.equal(rendered.split('28–18').length-1,1);assert.equal(board.scriptTiers.tiers.every(t=>t.legs.length===0),true);
 }finally{context.window.CurrentscyTacticalIntelligence=old.T;context.window.CurrentscyTacticalUI=old.U;context.window.CurrentscySharpMoneyV2=old.S;context.matchupParlayBoards=old.boards;context.parlayKey=old.key;vm.runInContext('scriptTacticalCache.clear()',context)}
});

 test('newer valid pregame analysis replaces rather than duplicates the entire prediction panel',()=>{
  const P=context.window.CurrentscyProductionForecast,now=Date.now(),oldSp={...sp},oldState={...state},old=context.predictionCache.nfl[game.id],cache=vm.runInContext('archivedGameForecasts',context),key=P.fixtureKey('nfl',game),oldArchive=cache.get(key),oldEvidence=context.window.NFLWinnerEvidence,oldPacket=context.window.CURRENTSCY_NFL_EVIDENCE;
  try{context.window.NFLWinnerEvidence={valid:()=>true,render:()=>'<p>Verified tactical data</p>'};context.window.CURRENTSCY_NFL_EVIDENCE={[game.id]:{}};sp.id='nfl';sp.name='NFL';state.game=game.id;
   const original=P.checkpoint('nfl',game,{...p,archived:true,winnerId:'8'},now-3000),revised=P.checkpoint('nfl',game,{...p,awayScore:30,homeScore:19,winnerId:'8',archived:true,analysisRevision:P.ANALYSIS_REVISION},now-2000),current=P.checkpoint('nfl',game,{...p,awayScore:31,homeScore:20,winnerId:'8',analysisRevision:P.ANALYSIS_REVISION},now-1000);
   cache.set(key,{status:'ready',forecast:original,independentForecast:original,updatedAnalysis:revised,at:now});context.predictionCache.nfl[game.id]=current;
   const out=page('Prediction');assert.match(out,/Updated pregame analysis/);assert.match(out,/>31<\/strong>/);assert.match(out,/>51<\/b>/);assert.match(out,/31–20/);assert.doesNotMatch(out,/Separate analytical checkpoint|Archived matchup checkpoint|independent-checkpoint/);
   for(const marker of ['Tactical stats','Live forecast &amp; late-game tendencies','AI research &amp; simulation details','Key matchup factors','Projected matchup script'])assert.equal(out.split(marker).length-1,1,marker);
   assert.equal(cache.get(key).forecast.awayScore,28);
   const load=vm.runInContext('archivedForecastFromRows',context),row=(score,at)=>({scope:'nfl',kind:'analysis',gameId:game.id,kickoff:game.date,capturedAt:new Date(at).toISOString(),winner:p.winner,winnerId:'8',sides:[{side:'away',id:'8'},{side:'home',id:'1'}],projected:{8:score,1:18},analysisRevision:P.ANALYSIS_REVISION});
   assert.equal(load('nfl',game,'nfl',[row(28,now-3000),row(32,now-1000),row(50,now+1)],now,false,true).awayScore,32);
  }finally{Object.assign(sp,oldSp);Object.assign(state,oldState);context.predictionCache.nfl[game.id]=old;context.window.NFLWinnerEvidence=oldEvidence;context.window.CURRENTSCY_NFL_EVIDENCE=oldPacket;if(oldArchive)cache.set(key,oldArchive);else cache.delete(key)}
 });

test('soccer player research evaluates supported individual outcomes independently of the integer score',()=>{
 const g={id:'zero-test',date:'2099-12-06T18:00:00Z',competitors:[{homeAway:'away',team:{id:'a',abbreviation:'ARS',displayName:'Away Club'}},{homeAway:'home',team:{id:'h',abbreviation:'FUL',displayName:'Home Club'}}]};
 const R=require('../dashboard/historical-player-research.js'),old=context.window.CurrentscyHistoricalPlayerResearch,oldQueue=context.queueMicrotask;
 let loads=0;context.window.CurrentscyHistoricalPlayerResearch={...R,soccerModerate:()=>{throw Error('Selection attempted before player history was loaded')}};
 context.queueMicrotask=()=>{loads++};
 try{
  const html=context.soccerScriptTierPanel({id:'soccer'},g,{awayScore:0,homeScore:0,winner:'Draw'},null,{goals:{away:1.1,home:.8}});
  assert.match(html,/No qualifying verified goal or assist expectations/);assert.equal(loads,1);assert.doesNotMatch(html,/Projected 0–0: no goals or assists forecast/);
  context.window.CurrentscyHistoricalPlayerResearch=R;
  const one=context.soccerScriptTierPanel({id:'soccer'},g,{awayScore:2,homeScore:0,winner:'Away Club'},null,{goals:{away:2.5,home:.8}});
  assert.doesNotMatch(one,/Home Club projected to score zero goals/);assert.match(one,/No qualifying verified goal or assist expectations/);assert.equal(loads,2);
  const oldData=context.playerLogsCache['soccer:'+g.id];try{context.playerLogsCache['soccer:'+g.id]={status:'ready',researchScope:context.window.CurrentscyProductionForecast.actualScope('soccer:'+context.soccerLeague,g),teams:[]};context.window.CurrentscyHistoricalPlayerResearch={...R,soccerModerate:()=>[{playerId:'123',name:'Exact Soccer Player',metric:'goals',expected:1.4,hits:9,sample:10,roleContext:{policy:'soccer-observed-role-formation-v1',comparableGames:10}}]};const populated=context.soccerScriptTierPanel({id:'soccer'},g,{awayScore:0,homeScore:0,winner:'Draw'},null,{goals:{away:2.5,home:.8}});assert.match(populated,/comparable reported role \/ formation history/);assert.match(populated,/soccerPresentation=/);assert.match(populated,/Exact\+Soccer\+Player/);assert.match(populated,/sandbox=""/);assert.doesNotMatch(populated,/>Exact Soccer Player</);}finally{if(oldData)context.playerLogsCache['soccer:'+g.id]=oldData;else delete context.playerLogsCache['soccer:'+g.id]}

 }finally{context.window.CurrentscyHistoricalPlayerResearch=old;context.queueMicrotask=oldQueue}
});

test('soccer match-day player tab is enabled only for the three requested competitions, including global schedule fixtures',()=>{
 const oldId=sp.id,oldName=sp.name,oldLeague=context.soccerLeague,oldPath=game.sourcePath,oldTab=state.tab;
 try{sp.id='soccer';sp.name='Soccer';context.scheduleCache.soccer=[game];context.predictionCache.soccer={[game.id]:p};context.gameEvidenceCache['soccer:'+game.id]=evidence;
 for(const league of ['eng.1','uefa.champions','fifa.world','eng.2','esp.1','ita.1','ger.1','fra.1','fifa.friendly','fifa.cwc','ksa.1']){
  const allowed=['eng.1','uefa.champions','fifa.world'].includes(league);
  for(const selected of [league,'all']){
   context.soccerLeague=selected;game.sourcePath='soccer/'+league;
   const out=page('Parlays');assert.equal(out.includes('data-tab="Parlays"'),allowed,league+' '+selected);assert.equal(out.includes('Moderate ·'),allowed);
   assert.match(out,/data-tab="Players"/);assert.match(out,/data-tab="Prediction"/);
  }
 }
 }finally{sp.id=oldId;sp.name=oldName;context.soccerLeague=oldLeague;state.tab=oldTab;if(oldPath===undefined)delete game.sourcePath;else game.sourcePath=oldPath;}
});

test('full roster research renders every current listed athlete without implying each has a forecast',()=>{
 const cap=new Date(Date.now()-100).toISOString(),r={policy:'full-team-roster-coverage-v1',sport:sp.id,gameId:game.id,kickoff:game.date,capturedAt:cap,teams:[{teamId:'8',name:'Lions',rosterVerified:true,rosterCount:2,activeCount:2,players:[{id:'a',name:'Supported Player',position:'WR',rosterStatus:'active',status:'contextual forecast',games:10,metrics:{receptions:{n:10,mean:4,recent:5}},forecastMetrics:['receptions','recYds']},{id:'b',name:'Reserve Player',position:'WR',rosterStatus:'active',status:'no matched history',games:0,metrics:{},forecastMetrics:[]}]},{teamId:'1',name:'Falcons',rosterVerified:true,rosterCount:1,activeCount:1,players:[{id:'c',name:'Defensive Player',position:'LB',rosterStatus:'active',status:'recorded history only',games:4,metrics:{sacks:{n:4,mean:1,recent:1}},forecastMetrics:[]}]}]},board={sport:sp.id,gameId:game.id,kickoff:game.date,capturedAt:cap,rosterCoverage:r},old=context.matchupParlayBoards,key=context.parlayKey;
 try{context.parlayKey=(_s,g)=>g.id;context.matchupParlayBoards=new Map([[game.id,{board}]]);const panel=vm.runInContext('fullRosterCoveragePanel',context)(sp,game);assert.match(panel,/3 listed athletes/);assert.match(panel,/Supported Player/);assert.match(panel,/Receptions, Rec yards/);assert.match(panel,/Reserve Player/);assert.match(panel,/no matched history/);assert.match(panel,/Defensive Player/);assert.match(panel,/Sacks: 1 average/);assert.doesNotMatch(panel,/100%/)}finally{context.matchupParlayBoards=old;context.parlayKey=key}
});

test('soccer final player tier restores only an exact immutable pregame board',async()=>{
 const g={id:'401999999',date:'2026-12-06T18:00:00Z',completed:true,status:'Final',sourcePath:'soccer/eng.1',competitors:[{homeAway:'away',team:{id:'a',abbreviation:'ARS',displayName:'Away Club'}},{homeAway:'home',team:{id:'h',abbreviation:'FUL',displayName:'Home Club'}}]};
 const keyFn=vm.runInContext('soccerPlayerArchiveKey',context),cache=vm.runInContext('soccerPlayerArchives',context),load=vm.runInContext('loadSoccerPlayerArchive',context),scope='soccer:eng.1',key=keyFn(scope,g),oldFetch=context.evidenceJSON,oldLeague=context.soccerLeague;
 const board={policy:'soccer-player-archive-v1',id:key,scope,gameId:g.id,kickoff:g.date,capturedAt:'2026-12-06T17:30:00Z',sides:[{side:'away',id:'a'},{side:'home',id:'h'}],score:{away:0,home:0},goals:{away:1.6,home:.8},selectedRows:[{playerId:'123',teamId:'a',side:'away',name:'Exact Soccer Player',metric:'goals',expected:1.2,hits:9,sample:10}]};
 try{context.soccerLeague='eng.1';context.evidenceJSON=async()=>board;await load(scope,g);assert.equal(cache.get(key).status,'ready');
 const html=context.soccerScriptTierPanel({id:'soccer'},g,{awayScore:0,homeScore:0,winner:'Draw'},null,{goals:{away:0,home:0}});assert.match(html,/Saved pregame player forecast/);assert.match(html,/Exact\+Soccer\+Player/);assert.doesNotMatch(html,/Projected 0–0/);
 cache.delete(key);context.evidenceJSON=async()=>({...board,capturedAt:'2026-12-06T18:01:00Z'});await load(scope,g);assert.equal(cache.get(key).status,'missing');assert.match(context.soccerScriptTierPanel({id:'soccer'},g,{awayScore:2,homeScore:1,winner:'Away Club'},null,{goals:{away:2,home:1}}),/No archived soccer player tier available/);
 }finally{cache.delete(key);context.evidenceJSON=oldFetch;context.soccerLeague=oldLeague}
});

test('NHL fixture shows and opens one three-tier research tab without creating retrospective picks',()=>{
 const oldId=sp.id,oldName=sp.name,oldTab=state.tab,oldDate=game.date,oldCompleted=game.completed;
 try{sp.id='nhl';sp.name='NHL';context.scheduleCache.nhl=[game];context.predictionCache.nhl={[game.id]:p};context.gameEvidenceCache['nhl:'+game.id]=evidence;
  const pre=page('Parlays');assert.match(pre,/data-tab="Parlays"/);assert.match(pre,/NHL player parlays/);for(const title of ['Conservative · 10','Moderate · 5','Aggressive · 3'])assert.equal(pre.split(title).length,2);
  game.date='2020-01-01T18:00:00Z';game.completed=true;vm.runInContext("nhlMatchupArchives.set('nhl:'+state.game+':2020-01-01T18:00:00Z',{at:Date.now(),loading:false})",context);
  const post=page('Parlays');assert.match(post,/No original pregame three-tier board was archived/);assert.match(post,/No retroactive picks/);assert.doesNotMatch(post,/Conservative · 10|Moderate · 5|Aggressive · 3/);assert.match(post,/data-tab="Postgame"/);
  assert.match(src,/selected==='Parlays'&&!\['nfl','nba','nhl','soccer'\]/);
 }finally{sp.id=oldId;sp.name=oldName;state.tab=oldTab;game.date=oldDate;game.completed=oldCompleted;vm.runInContext('nhlMatchupArchives.clear()',context);}
});

test('NHL matchup board browser verifies an actual captured model and rejects wrong fixture, duplicate or late capture',()=>{
 const N=require('./nhl-daily-player-archive.cjs'),I=require('../ai-core/player-intelligence-v647.js'),S=require('../ai-core/sharp-money-v2.js');
 const now=Date.now(),g={id:'100',date:new Date(now+3600000).toISOString(),state:'pre',competitors:[{homeAway:'away',team:{id:'a'}},{homeAway:'home',team:{id:'b'}}]};
 const row={gameId:g.id,date:g.date,playerId:'p',teamId:'a',threshold:1,direction:'under',metric:'goals',name:'P',label:'Under 1 goals',hit:10,sample:10,recentHit:5,injuryVerified:true,rank:.8};
 row.intelligence=I.analyze({sport:'nhl',metric:'goals',line:1,direction:'under',gameId:g.id,playerId:'p',teamId:'a',kickoff:g.date,now,availabilityVerified:true,rows:Array.from({length:10},(_,i)=>({gameId:'old'+i,date:new Date(now-(i+1)*86400000).toISOString(),value:0,workload:15}))});
 const b=N.captureMatchup(g,[{gameId:g.id,teamId:'a',injuryVerified:true,historyGames:10,picks:[row]},{gameId:g.id,teamId:'b',injuryVerified:true,historyGames:10,picks:[]}],now),old=context.window.CurrentscySharpMoneyV2;
 try{context.window.CurrentscySharpMoneyV2=S;const valid=vm.runInContext('nhlMatchupValid',context);assert.equal(valid(b,g,now),true);assert.equal(valid({...b,awayId:'wrong'},g,now),false);assert.equal(valid({...b,capturedAt:g.date},g,now+7200000),false);assert.equal(valid({...b,tiers:[[b.tiers[0][0],b.tiers[0][0]],[],[]]},g,now),false)}finally{context.window.CurrentscySharpMoneyV2=old;}
});

test('NHL saved tied score remains immutable and never displays a projected draw',()=>{
 const oldSp={...sp},prior={...state},oldDate=game.date,oldComplete=game.completed;
 const cache=vm.runInContext('archivedGameForecasts',context);
 try{sp.id='nhl';sp.name='NHL';game.date='2020-01-01T18:00:00Z';game.completed=true;context.scheduleCache.nhl=[game];
  const key=vm.runInContext('archivedForecastKey',context)('nhl',game),saved={awayScore:3,homeScore:3,winner:'Draw / tied projection',archived:true,localOnly:true,capturedAt:'2020-01-01T15:00:00Z'};
  cache.set(key,{status:'ready',forecast:saved,at:Date.now()});
  const out=page('Prediction');assert.match(out,/Original unresolved pregame score/);assert.match(out,/No valid final winner recorded/);assert.match(out,/NHL games require a winner/);assert.doesNotMatch(out,/Draw \/ tied projection/);assert.equal(saved.winner,'Draw / tied projection');
 }finally{cache.clear();Object.assign(sp,oldSp);Object.assign(state,prior);game.date=oldDate;game.completed=oldComplete;}
});
