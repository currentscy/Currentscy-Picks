'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),F=require('../dashboard/market-favorite.js'),fs=require('node:fs'),vm=require('node:vm');
const now=Date.parse('2026-12-15T20:00:00Z'),game={id:'g',date:new Date(now+3600000).toISOString(),status:'Scheduled',competitors:[{homeAway:'away',team:{id:'a',displayName:'Alpha'}},{homeAway:'home',team:{id:'b',displayName:'Beta'}}]},pick={winnerId:'a',winner:'Alpha',rankScore:.91};
const make=(sp,values,at=now)=>{const eventTicker='KXTESTGAME-26DEC15AB';return {source:'Kalshi public markets',eventTicker,observedAt:new Date(at).toISOString(),quotes:Object.fromEntries((sp==='soccer'?['away','home','draw']:['away','home']).map((k,i)=>[k,{ticker:eventTicker+'-'+k.toUpperCase(),bid:values[i]-.01,ask:values[i]+.01}]))}};
test('all nine sports use the same verified bid/ask and disagreement rule without mutating rank or forecast',()=>{
 for(const sp of ['nfl','nba','ncaa','ncaab','nhl','mlb','soccer','tennis','ufc']){
  const q=make(sp,sp==='soccer'?[.25,.50,.25]:[.35,.65]),copy=JSON.stringify(pick);
  const a=F.fromQuotes(game,pick,sp,q,now),label=F.describe(a,k=>k);
  assert.equal(a.disagreement,true,sp);assert.equal(label.star,true,sp);
  assert.match(label.title,/★ Model–Kalshi disagreement/);assert.match(label.rates,/bid .*ask/);assert.match(label.info,/not model probability/);
  assert.equal(JSON.stringify(pick),copy);
  assert.equal(F.fromQuotes(game,{winnerId:'b'},sp,q,now).disagreement,false);
  assert.equal(F.fromQuotes(game,null,sp,q,now).disagreement,false);
  assert.equal(F.fromQuotes(game,{...pick,eligible:false},sp,q,now).disagreement,false);
 }
});
test('soccer uses three independent outcomes; no star for tied prices, missing draw or unverified team',()=>{
 const q=make('soccer',[.25,.25,.50]);
 assert.equal(F.fromQuotes(game,pick,'soccer',q,now).favorite,'draw');
 assert.equal(F.fromQuotes(game,{winner:'Draw most likely'},'soccer',q,now).disagreement,false);
 assert.equal(F.fromQuotes(game,{winner:'Drawmore FC'},'soccer',q,now).chosen,null);
 delete q.quotes.draw;assert.equal(F.fromQuotes(game,pick,'soccer',q,now),null);
 assert.equal(F.fromQuotes(game,pick,'nfl',make('nfl',[.5,.5]),now).disagreement,false);
});
test('fail closed for stale prices, post-start, wrong event, non-Kalshi, duplicate/out-of-range quotes',()=>{
 const q=make('nba',[.35,.65]);
 for(const m of [{...q,source:'Sportsbook'},{...q,observedAt:new Date(now-91000).toISOString()},
 {...q,quotes:{...q.quotes,away:{...q.quotes.away,ticker:'KXWRONG-26DEC15-X'}}},
 {...q,quotes:{...q.quotes,away:{...q.quotes.away,ticker:q.quotes.home.ticker}}},
 {...q,quotes:{...q.quotes,away:{...q.quotes.away,bid:.01}}},
 {...q,quotes:{...q.quotes,away:{...q.quotes.away,ask:2}}}])assert.equal(F.fromQuotes(game,pick,'nba',m,now),null);
 assert.equal(F.fromQuotes({...game,completed:true},pick,'nba',q,now),null);
 assert.equal(F.fromQuotes(game,pick,'nba',q,now+7200000),null);
 const odds=F.disagreement(game,pick,'nba',{source:'Example sportsbook',values:{away:.35,home:.65},favorite:'home',observedAt:now});
 assert.equal(F.describe(odds).star,false);assert.match(F.describe(odds).info,/not Kalshi/);
});
test('archived normalized rates are not misrepresented as bid or ask; NFL two-outcome scalar is supported',()=>{
 const eventTicker='KXNFLGAME-26DEC15AB',observedAt=new Date(now).toISOString(),p={...pick,marketComparison:{side:'away',market:.32,marketFavorite:'home',eventTicker,observedAt}};
 const d=F.archivedKalshi(game,p,'nfl',now+7200000),label=F.describe(d);
 assert.ok(Math.abs(d.values.home-.68)<1e-9);assert.equal(label.star,true);assert.match(label.info,/not contract prices/);assert.doesNotMatch(label.rates,/¢/);
 assert.equal(F.archivedKalshi(game,{...p,marketComparison:{...p.marketComparison,marketFavorite:'away'}},'nfl',now),null);
 const soc={...pick,marketComparison:{market:{away:.26,home:.42,draw:.32},eventTicker:'KXEPLGAME-26DEC15AB',observedAt}};
 assert.equal(F.archivedKalshi(game,soc,'soccer',now).favorite,'home');
});
test('saved tennis uses exact original model, event, participants, quote and timestamp; real archived rows remain readable',()=>{
 const repo=JSON.parse(fs.readFileSync('research-ledger/tennis/market-comparison.json','utf8'));
 for(const m of repo.rows||[]){
  const p={matchId:m.matchId,forecastId:m.forecastId,asOf:m.asOf,winner:m.modelWinner,target:{stamp:m.stamp,ids:m.ids,names:m.names}};
  const d=F.savedTennis(p,m,Date.parse(m.savedAt)+1);assert.ok(d,m.id);
  assert.match(F.describe(d).title,/saved pregame/);assert.equal(d.disagreement,d.chosen!==d.favorite&&d.favorite!==null);
  assert.equal(F.savedTennis({...p,winner:1-p.winner},m,Date.parse(m.savedAt)+1),null);
  assert.equal(F.savedTennis({...p,target:{...p.target,ids:[...p.target.ids].reverse()}},m,Date.parse(m.savedAt)+1),null);
 }
 // Synthetic quote ensures the assertion still runs when the ledger is empty.
 const m={matchId:'tennis/wta:g',forecastId:'fixture-model',stamp:Date.parse(game.date),ids:['a','b'],names:['Alpha','Beta'],asOf:new Date(now-60000).toISOString(),savedAt:new Date(now+1000).toISOString(),observedAt:new Date(now).toISOString(),quoteTiming:'later-pregame',modelWinner:0,eventTicker:'KXWTAMATCH-26DEC15AB',quotes:[{ticker:'KXWTAMATCH-26DEC15AB-A',bid:.3,ask:.32},{ticker:'KXWTAMATCH-26DEC15AB-B',bid:.68,ask:.7}]};
 const p={matchId:m.matchId,forecastId:m.forecastId,asOf:m.asOf,winner:0,target:{stamp:m.stamp,ids:m.ids,names:m.names}};
 assert.equal(F.savedTennis(p,m,now+1000).disagreement,true);
 assert.equal(F.savedTennis(p,{...m,savedAt:new Date(m.stamp+1).toISOString()},m.stamp+10),null);
});
test('actual game-card display uses explicit unavailable status and never assigns sportsbook a star',()=>{
 const src=fs.readFileSync('dashboard/upset-ui.js','utf8'),a=src.indexOf('function marketCardPanel('),b=src.indexOf('function paintMarkets(',a);
 const el=()=>({dataset:{},style:{},children:[],isConnected:true,append(x){this.children.push(x)},replaceChildren(){this.children=[]}});
 const node=el();node.querySelector=()=>node.children[0]||null;
 const ctx={document:{createElement:el}};vm.createContext(ctx);vm.runInContext(src.slice(a,b),ctx);
 const spread={text:'Beta -3.5',source:'Example sportsbook'};
 ctx.marketCardPanel(node,game,null,spread,false);
 assert.equal(node.children[0].dataset.disagreement,'false');assert.match(node.children[0].children[0].textContent,/Kalshi price unavailable/);
 assert.match(node.children[0].children[1].textContent,/Spread: Beta -3.5 · Example sportsbook/);
 const d=F.fromQuotes(game,pick,'nba',make('nba',[.35,.65]),now);
 ctx.marketCardPanel(node,game,d,spread,false);
 assert.equal(node.children[0].dataset.disagreement,'true');assert.match(node.children[0].children[0].textContent,/★ Model vs market favorite: Beta/);assert.match(node.children[0].children[1].textContent,/Alpha 36¢.*Beta 66¢/);assert.equal(node.children.length,1);
 const withoutModel=F.fromQuotes(game,null,'nba',make('nba',[.35,.65]),now);
 ctx.marketCardPanel(node,game,withoutModel,spread,false);
 assert.equal(node.children[0].dataset.disagreement,'false');assert.match(node.children[0].children[0].textContent,/Alpha 36¢/);
 ctx.marketCardPanel(node,game,{source:'Example sportsbook',disagreement:true},spread,false);
 assert.equal(node.children[0].dataset.disagreement,'false');assert.match(node.children[0].children[0].textContent,/Kalshi price unavailable/);
 assert.match(node.children[0].children[1].textContent,/Example sportsbook/);
});
test('the public board cannot fetch the exchange directly; the approved catalog is display-only',()=>{
 const source=fs.readFileSync('dashboard/upset-ui.js','utf8');
 assert.doesNotMatch(source,/kalshi\.com|winner-markets\.json|marketCatalog\(/);
 assert.match(source,/Market-based upsets are paused/);
 assert.match(source,/workers\.dev\/game-card-quotes/);
 const display=source.slice(source.indexOf('const quoteCache='),source.indexOf('function decorate(view)'));
 assert.doesNotMatch(display,/predictionCache[^;\n]*=(?![=>])|buildForecasts\(|localStorage|marketComparison\s*=/);
 assert.match(display,/let p=null;try\{p=cardForecast/);
});
test('NFL historical inputs stay readable offline with ask and timestamp, never presented as current catalog data',()=>{
 const saved=make('nfl',[.84,.16],now-7200000);
 const d=F.fromQuotes(game,pick,'nfl',saved,now,true);
 assert.equal(d.archived,true);assert.match(F.describe(d).info,/85¢.*15¢/);assert.match(F.describe(d).title,/saved pregame/);
 assert.equal(F.fromQuotes(game,pick,'nfl',saved,now),null);
 const source=fs.readFileSync('dashboard/upset-ui.js','utf8');
 const display=source.slice(source.indexOf('const quoteCache='),source.indexOf('function decorate(view)'));
 assert.doesNotMatch(display,/archivedKalshi\(|savedMarket\(|CURRENTSCY_NFL_EVIDENCE/);
});
