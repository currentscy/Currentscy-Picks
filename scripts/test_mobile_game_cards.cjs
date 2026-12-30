// V3.7.4 regression: NFL and NCAA Top 5 cards must keep mobile team names readable.
// This checks the rendered markup contract and the winning CSS selectors.
// A live Safari visual smoke test is still required after GitHub Pages deployment.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const css=html.slice(html.indexOf('/* V3.7.4 mobile matchup-card hotfix:'),
                     html.indexOf('</style><style id="soccer-league-select-style">'));
test('the responsive two-column layout keeps rankings separate from team names',()=>{
 assert.ok(css.length>800,'mobile card styles exist');
 assert.match(css,/\.game-row \.rowtop\s*\{[^}]*display:grid/s);
 assert.match(css,/grid-template-columns:\s*minmax\(26px,36px\)\s+minmax\(0,1fr\)/);
 assert.match(css,/\.game-row \.rank\{[^}]*grid-column:1/s);
 assert.match(css,/\.game-row \.team\{[^}]*grid-column:2/s);
 assert.match(css,/\.game-row \.prob\{[^}]*grid-column:2;grid-row:2/s);
});
test('the layout stops teams and predicted winner from letter-by-letter wrapping',()=>{
 assert.match(css,/\.game-row \.team\{[^}]*overflow-wrap:normal;word-break:normal/s);
 assert.match(css,/\.game-row \.matchup-team \.name\{[^}]*word-break:normal;overflow-wrap:break-word/s);
 assert.match(css,/\.game-row \.prob\{[^}]*min-width:0;max-width:100%/s);
 assert.match(css,/@media\(max-width:390px\)\{[\s\S]*\.game-row \.rowtop\{grid-template-columns:28px minmax\(0,1fr\)/);
});
test('All Games and Top Winners continue using the same safe game card',()=>{
 assert.match(html,/state\.sportTab==='Top Winners'\?ranked:activeGames/);
 const markup=require('../dashboard/game-card.js').row({id:'fixture',rank:1,team:'Teams'});
 assert.match(markup,/class="game-row"/);
 assert.match(markup,/class="rowtop"/);
 assert.match(markup,/class="team"/);
 assert.match(markup,/class="prob"/);
 assert.match(html,/window\.CurrentscyGameCard\.row\(\{id:g\.id,rank:i\+1/);
 assert.match(html,/matchupTeams\(g\)/);
});

test('V4.8.11 NBA Player Picks renders end-of-day even with stale browser module and no archive',async()=>{
 const vm=require('node:vm'),now=Date.parse('2026-12-15T05:31:00Z'),kick='2026-12-15T02:00:00Z',day='20261214';
 const src=html.slice(html.indexOf('const basketballPickBoards={};'),html.indexOf('function nhlRankTargets('));
 const g={id:'g',date:kick,name:'NBA fixture'},micro=[],store=new Map(),errors=[];
 const clock=class extends Date{constructor(...x){super(...(x.length?x:[now]))}static now(){return now}};
 const context=vm.createContext({Date:clock,pacificDay:v=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(v)).replaceAll('-',''),window:{BasketballPicks:{},BasketballData:{},CurrentscyMatchupBoard:{}},scheduleCache:{nba:[g]},predictionCache:{},state:{page:'sport',sport:'nba',sportTab:'Player Picks'},render:()=>{},queueMicrotask:fn=>micro.push(fn),localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)},esc:String,playerPortrait:()=>'',fetch:async()=>{throw Error('Unexpected fetch')}});
 context.liveLegActual=()=>null;context.nflMarketStatusLabel=()=>'';context.liveKalshiQuote=()=>null;
 vm.runInContext(src+html.slice(html.indexOf('function premiumParlayLeg('),html.indexOf('function matchupParlaysPanel(')),context);
 assert.doesNotThrow(()=>vm.runInContext("loadBasketballBoard('nba')",context));
 assert.match(vm.runInContext("basketballBoardHTML({id:'nba'})",context),/Archive module unavailable/);
 // Same-day snapshot still renders independently of the old module.
 store.set('currentscy-basketball-day-v1:nba',JSON.stringify({day,capturedAt:Date.parse(kick)-60000,picks:[{gameId:'g',playerId:'p',date:kick,name:'Saved player',label:'Saved threshold'}]}));
 vm.runInContext("delete basketballPickBoards.nba;loadBasketballBoard('nba')",context);
 assert.match(vm.runInContext("basketballBoardHTML({id:'nba'})",context),/Saved player/);
 // Fresh module: shared archive resolves and grades render.
 context.window.CurrentscyMatchupBoard.completedBasketballArchive=()=>({board:{researchOnly:true,researchStage:'pregame'},legs:[{pick:{name:'Archived player',label:'Saved line'},grade:{status:'hit',actual:20}}]});
 context.fetch=async()=>({ok:true,json:async()=>[]});context.AbortSignal=AbortSignal;
 vm.runInContext("delete basketballPickBoards.nba;loadBasketballBoard('nba')",context);
 await new Promise(resolve=>setImmediate(resolve));
 assert.match(vm.runInContext("basketballBoardHTML({id:'nba'})",context),/1 correct/);
 assert.match(vm.runInContext("basketballBoardHTML({id:'nba'})",context),/Archived player/);
 assert.match(vm.runInContext("basketballBoardHTML({id:'nba'})",context),/result-hit/);
 assert.match(vm.runInContext("basketballBoardHTML({id:'nba'})",context),/✓ HIT/);
 const card=(grade,closed)=>vm.runInContext('basketballPlayerCard({name:"Player",label:"10+ points",gameId:"g"},0,{id:"nba"},'+JSON.stringify(grade)+','+closed+')',context);
 assert.match(card({status:'miss',actual:7},true),/result-miss/);assert.match(card({status:'miss',actual:7},true),/✕ MISS/);
 assert.match(card(null,true),/result-pending/);assert.doesNotMatch(card(null,false),/result-(hit|miss|pending)/);
 assert.match(card(null,false),/cp-premium-leg/);assert.doesNotMatch(card(null,false),/Kalshi price/);
 assert.doesNotMatch(vm.runInContext('basketballPlayerCard({name:"Saved",label:"10+ points",gameId:"g",date:"2026-12-15T02:00:00Z",quote:{ask:.72,side:"YES",checkedAt:"2026-12-15T00:00:00Z"}},0,{id:"nba"},null,true)',context),/72¢/);
});
