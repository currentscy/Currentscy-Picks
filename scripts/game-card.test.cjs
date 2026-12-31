'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const G=require('../dashboard/game-card.js');
const html=fs.readFileSync('index.html','utf8'),upset=fs.readFileSync('dashboard/upset-ui.js','utf8');
test('row preserves ranked and unranked fixtures, escaped route IDs and supplied evidence',()=>{
 const card=G.row({id:'cup:1"&<',rank:1,team:'<b>Club A vs Club B</b>',summary:'Draw model 29%',footer:'<span>Verified final</span>',colors:{away:'#012345',home:'#abcdef'}});
 assert.match(card,/data-game="cup:1&quot;&amp;&lt;"/);
 assert.match(card,/class="rank">1/);assert.match(card,/Club A vs Club B/);assert.match(card,/Draw model 29%/);assert.match(card,/Verified final/);
 assert.match(card,/--away-color:#012345;--home-color:#abcdef/);
 assert.doesNotMatch(G.row({id:1}),/class="rank"/);
 assert.match(G.row({id:1}),/View →/);
});
test('special navigation and settlement variants retain the original event contracts',()=>{
 for(const [route,attr] of [['game','data-game'],['ufcCard','data-ufc-card'],['tennisDiscovery','data-tennis-discovery']]){
  const markup=G.row({id:'event-1',route});
  assert.match(markup,new RegExp(attr+'="event-1"'));
  assert.match(markup,/^<button type="button"/);
 }
 assert.match(G.row({id:'match',entry:0,variant:'tennisDaily',grade:'hit'}),/tennis-daily-card.*data-upset-entry="0".*data-grade="hit"/);
 assert.match(G.shell({id:'match',variant:'upset',savedPick:'home',body:'Kalshi midpoint 31%'}),/v374-winner-card upset-full-card.*data-saved-pick="home".*Kalshi midpoint 31%/);
 assert.match(G.shell({id:'match',variant:'completed',body:'Final 0–0'}),/completed-game.*Final 0–0/);
});
test('unknown route and variants fail closed; metadata and color values cannot inject attributes',()=>{
 assert.equal(G.row({id:'x',route:'onclick'}),'');
 assert.equal(G.row({id:'x',variant:'" onclick="x'}),'');
 assert.equal(G.row({id:null}),'');
 const out=G.shell({id:'"><script>',savedPick:'" onclick="x',colors:{away:'red;display:none',home:'#00FF00'}});
 assert.match(out,/&quot;&gt;&lt;script&gt;/);
 assert.doesNotMatch(out,/ onclick="|display:none/);
 assert.match(out,/--away-color:#a6adbb;--home-color:#00FF00/);
});
test('all current fixture list paths share one card contract and load before consumers',()=>{
 assert.ok(html.indexOf('src="./dashboard/game-card.js?')<html.indexOf('src="./dashboard/upset-explanation.js?'));
 assert.ok(html.indexOf('src="./dashboard/game-card.js?')<html.indexOf('src="./dashboard/upset-ui.js?'));
 for(const marker of ["variant:'winner'","variant:'completed'","route:'ufcCard'","route:'tennisDiscovery'","variant:'tennisDaily'","colors:{away:teamColor(g.competitors"]){assert.ok(html.includes(marker),marker);}
 assert.match(upset,/CurrentscyGameCard\.row\(\{id:e\.id,entry:i/);
 assert.match(upset,/CurrentscyGameCard\.shell\(\{id:e\.id,entry:i,variant:'globalWinner'/);
 assert.doesNotMatch(html,/<button[^>]*class="game-row(?: |")/);
 assert.doesNotMatch(upset,/<button[^>]*class="game-row(?: |")/);
 // Test browser script loading independently without Node module globals.
 const env={window:{}};vm.runInNewContext(fs.readFileSync('dashboard/game-card.js','utf8'),env);
 assert.equal(env.window.CurrentscyGameCard.row({id:'fixture'}),G.row({id:'fixture'}));
});

test('actual team and individual sport list adapters render their fixture through the shared card',()=>{
 const extract=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)+a.length));
 const source=extract('function sportPage()','// V4.2.6: one Pacific')+
  extract('function ufcSportPage()','function calibrationSportPage()')+
  extract('function tennisChecks()', 'function tennisReviewHTML(')+
  extract('function tennisSportPage()','function tennisDailyLoad()');
 const sports=['nfl','nba','ncaa','ncaab','nhl','mlb','soccer','ufc','tennis'].map(id=>({id,name:id.toUpperCase(),color:'#ffffff'}));
 const fixture={id:'fixture-123',date:new Date(Date.now()+3600000).toISOString(),name:'Sample matchup',status:'Scheduled',sourcePath:'tennis/atp',sourceEventId:'fight-card',competitors:[{homeAway:'away',team:{id:'101',displayName:'Away',color:'345678'}},{homeAway:'home',team:{id:'102',displayName:'Home',color:'123456'}}]};
 const state={sport:'nfl',sportTab:'All Games',page:'sport'};
 const ctx={window:{CurrentscyGameCard:G,CurrentscyUpsetUI:{active:()=>false},CurrentscyTennisDaily:{day:()=>123,current:()=>false}},
  state,sports,getSport:()=>sports.find(s=>s.id===state.sport),scheduleCache:Object.fromEntries(sports.map(s=>[s.id,[fixture]])),
  scheduleHealth:{ufc:{cards:[{id:'fight-card',name:'Sample fight event',date:fixture.date}]}},predictionCache:{soccer:{[fixture.id]:{winner:'Away',rankScore:.72,awayScore:2,homeScore:1,soccerIntelligence:{draw:.26}}}},
  soccerLeagues:[['eng.1','Premier League']],soccerLeague:'eng.1',selectedUfcCard:'fight-card',
  sharedNFLBoard:()=>({ranked:[]}),dailyWinnerBoard:(_sport,g)=>g,dailyTopResult:()=>'<span>Original settlement evidence</span>',
  confirmedTennisGame:()=>true,tennisDiscoveryState:{checking:true},tennisDailyState:{},tennisListScore:()=>'<span>Verified score detail</span>',tennisDiscoveryPanel:()=>'',ufcLoadProfiles:()=>{},
  isCompletedGame:g=>g.completed===true,esc:String,teamColor:comp=>'#'+comp.team.color,leagueMark:()=>'',matchupTeams:()=>'<span>Away vs Home</span>',Date};
 vm.createContext(ctx);vm.runInContext(source,ctx);
 for(const sport of sports.map(s=>s.id)){
  state.sport=sport;
  const rendered=vm.runInContext('sportPage()',ctx);
  assert.match(rendered,/data-game="fixture-123"/,sport);
  assert.match(rendered,/Away vs Home/,sport);
  assert.match(rendered,/View →/,sport);
 }
 state.sport='soccer';state.sportTab='Top Winners';
 const ranked=vm.runInContext('sportPage()',ctx);
 assert.match(ranked,/72\/100 rank · 2–1 · Draw model 26%/);
 assert.match(ranked,/Original settlement evidence/);
 state.sport='ufc';state.sportTab='All Games';ctx.selectedUfcCard=null;
 assert.match(vm.runInContext('sportPage()',ctx),/data-ufc-card="fight-card"/);
});

test('completed cards open the correct league and local sport, even with no saved forecast',()=>{
 const route=html.slice(html.indexOf('function openCompletedResult('),html.indexOf('async function refreshCompletedGames('));
 const activate=upset.slice(upset.indexOf('function activate('),upset.indexOf('const warningCache='));
 const state={page:'sport',sport:'soccer',sportTab:'All Games'},game={id:'final-1',completed:true},upcoming={id:'next-1',completed:false};
 const scheduleCache={soccer:[{id:'other',completed:true}]},predictionCache={soccer:{}},adapters={},calls=[],handlers=[];
 const ctx={state,scheduleCache,predictionCache,adapters,soccerLeague:'old',soccerLoadToken:0,completedTapUntil:450,shown:[{id:game.id,league:'por.taca.portugal',game,date:'2026-12-31T11:00:00Z'},{id:upcoming.id,league:'por.taca.portugal',game:upcoming,date:'2027-01-01T11:00:00Z'}],isCompletedGame:g=>g.completed===true,globalGamesActive:()=>state.page==='sport'&&state.sport==='soccer'&&state.sportTab==='All Games',document:{addEventListener:(name,fn,capture)=>handlers.push({name,fn,capture})},render:()=>calls.push('render'),safeUI:(_,fn)=>fn(),loadGameEvidence:(s,id)=>calls.push('evidence:'+s+':'+id),loadPlayerLogs:(s,id)=>calls.push('logs:'+s+':'+id),queueMicrotask:()=>assert.fail('completed navigation must not generate a forecast')};
 vm.createContext(ctx);vm.runInContext(activate+';window={CurrentscyUpsetUI:{activate}};'+route,ctx);
 function click(data){let prevented=false,stopped=false;handlers[0].fn({target:{closest:()=>({dataset:data})},preventDefault:()=>{prevented=true},stopPropagation:()=>{stopped=true}});assert.ok(prevented&&stopped);}
 click({game:'wrong',upsetEntry:'0'});assert.equal(state.page,'sport');
 click({game:'next-1',upsetEntry:'1'});assert.equal(state.page,'sport');
 click({game:'final-1',upsetEntry:'0'});assert.equal(state.page,'game');assert.equal(state.game,'final-1');assert.equal(state.tab,'Prediction');assert.equal(ctx.soccerLeague,'por.taca.portugal');assert.equal(adapters.soccer,'soccer/por.taca.portugal');assert.equal(scheduleCache.soccer[0],game);assert.equal(ctx.completedTapUntil,0);assert.deepEqual(calls,['render','evidence:soccer:final-1','logs:soccer:final-1']);
 for(const sport of ['nfl','nba','ncaa','ncaab','nhl','mlb','soccer','ufc','tennis']){
  state.page='sport';state.sport=sport;scheduleCache[sport]=[game];calls.length=0;
  click({game:'final-1'});assert.equal(state.page,'game',sport);assert.equal(state.game,'final-1',sport);assert.equal(calls[1],'evidence:'+sport+':final-1');assert.equal(calls.length,sport==='mlb'?2:3);
 }
});
