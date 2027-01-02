const test=require('node:test'),assert=require('node:assert/strict');
const {sportsOnly,guarded,prohibited}=require('../dashboard/market-access.js');
const D=require('../dashboard/dynamic-parlay.js');
test('v5.1 keeps all exchange transports offline, including proxies and saved data',async()=>{
 const base='https://example.org/Currentscy-Picks/',seen=[];
 const get=guarded(async u=>{seen.push(u);return Response.json({score:2,forecast:{market:{ask:.6},quote:{ticker:'example'},marketComparison:{x:1}}})},base);
 for(const url of ['https://EXTERNAL-api.kalshi.com/trade-api/v2/markets','https://example.org/nfl-player-markets?date=20261216','/basketball-markets','/player-market-catalog','/api/kalshi/markets','research-ledger/winner-markets.json','research-ledger/tennis/market-comparison.json','research-ledger/upsets/nfl/a.json','research-ledger/daily-player-picks/nba/quotes/demo.json']){
  assert.equal(prohibited(url,base),true);assert.equal((await get(url)).status,403);
 }
 assert.equal(seen.length,0);
 const response=await get('research-ledger/soccer-evidence/demo.json');
 assert.deepEqual(await response.json(),{score:2,forecast:{market:null,quote:null}});
 assert.equal(seen.length,1);
 assert.deepEqual(sportsOnly([{kind:'upset'},{kind:'matchup',history:[1,2],quote:null}]),[{kind:'matchup',history:[1,2],quote:null}]);
});
test('scheduled collectors cannot use a real exchange endpoint',async()=>{
 const old=globalThis.fetch,requests=[];
 globalThis.fetch=async u=>{requests.push(u);throw Error('unexpected request')};
 try{
  assert.equal((await require('./tennis-fixture-discovery.cjs').collect()).status,'disabled');
  assert.equal((await require('./soccer-evidence.cjs').marketEvents('eng.1')).status,'disabled');
  assert.equal((await require('./nfl-market-snapshot.cjs').nflMarkets('20261216',globalThis.fetch)).status,'disabled');
  assert.equal((await require('../dashboard/basketball-data.js').markets()).status,'disabled');
  await assert.rejects(require('./winner-markets.cjs').collectSeries('demo'),/disabled/);
  assert.deepEqual(requests,[]);
 }finally{globalThis.fetch=old}
});
test('sports-only production card chooses a single or exceptional doubles without consulting old prices',()=>{
 const now=Date.parse('2026-12-15T12:00Z'),date=new Date(now+3600000).toISOString();
 const rows=Array.from({length:12},(_,i)=>({date,gameId:String(i),playerId:'p'+i,teamId:'t'+i,metric:'pts',line:10,score:.9,hit:10,sample:10,recentHit:5,recentSample:5}));
 for(const [n,expected] of [[12,2],[5,2],[3,2],[1,1]]){
  const pool=rows.slice(0,n),games=pool.map(p=>({id:p.gameId,date,competitors:[{team:{id:p.teamId}}]}));
  const card=D.leagueBoard(pool,pool,games,now);
  assert.equal(card.legCount,expected);
  const quotes=pool.map(p=>({...p,quote:{source:'Kalshi public market endpoint',checkedAt:new Date(now).toISOString(),side:'YES',ticker:'demo',ask:.98,closeTime:date}}));
  assert.deepEqual(D.leagueBoard(quotes,quotes,games,now),card);
  assert.equal(card.jointProbability,null);
 }
});
test('public board rejects shadow and ineligible forecasts in every sport',()=>{
 const P=require('../ai-core/production-forecast.js');
 for(const sport of require('./phase5-production-audit.cjs').SPORTS){
  const ok={eligible:true},forecasts={ok,shadow:{...ok,competitionShadow:true},research:{...ok,researchOnly:true},bad:{...ok,productionEligible:false}};
  assert.deepEqual(P.forBoard(sport,forecasts),{ok});
 }
});
test('Pages redaction removes old quotes, preserves scores and leaves the source ledger intact',()=>{
 const {publish}=require('./pages-sports-only.cjs'),fs=require('node:fs'),path=require('node:path');
 const tmp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'sports-site-'));
 try{
  const site=path.join(tmp,'_site'),dir=path.join(site,'research-ledger');
  fs.mkdirSync(dir,{recursive:true});
  const file=path.join(dir,'game.json'),source=path.join(tmp,'original.json');
  fs.writeFileSync(source,JSON.stringify({points:31,quote:{ask:.5,ticker:'KXTEST-A'},marketComparison:{market:{home:.52}}}));
  fs.linkSync(source,file);
  assert.deepEqual(publish(site),{checked:1,cleaned:1});
  assert.deepEqual(JSON.parse(fs.readFileSync(file)),{points:31,quote:null});
  assert.match(fs.readFileSync(source,'utf8'),/KXTEST/);
  assert.throws(()=>publish(tmp),/generated/);
  fs.writeFileSync(path.join(dir,'winner-markets.json'),'{}');
  assert.throws(()=>publish(site),/Dedicated market/);
 }finally{fs.rmSync(tmp,{recursive:true,force:true})}
});
test('only expressly approved isolated player catalog frame is allowed; exchange ingestion stays disabled',()=>{
 const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
 assert.doesNotMatch(html,/trade-api|sports-prices|ticker-host/i);
 assert.equal((html.match(/<iframe\b/g)||[]).length,1);assert.match(html,/\/player-market-catalog\?/);assert.match(html,/<iframe[^>]+sandbox=""[^>]+referrerpolicy="no-referrer"/);assert.doesNotMatch(html,/sandbox="[^"]*allow-same-origin|sandbox="[^"]*allow-scripts/);
 assert.equal(prohibited('/player-market-catalog','https://example.org/'),true);
 for(const url of ['https://widgets.kalshi.com/banner','https://kalshi.com/category/sports']){
  assert.equal(prohibited(url,'https://example.org/'),true);
 }
 assert.doesNotMatch(html,/addEventListener\(['"]message['"]|\.contentWindow|\.contentDocument|\.postMessage\(/);
});
test('policy inputs skip market-ranked historical samples and strip comparison metadata without rewriting saved results',()=>{
 const {learningRows}=require('../dashboard/market-access.js');
 const ordinary={id:'1',kind:'matchup',rankScore:.65,points:27};
 const rows=[ordinary,{...ordinary,id:'2',marketComparison:{material:true}},{...ordinary,id:'3',soccerHybrid:{parts:[{name:'market'}]}},
  {kind:'upset'},{feed:'Kalshi'},{source:'https://api.kalshi.com/'},{legs:[{quote:{ticker:'old'}}]},
  {forecast:{recoverySelection:{marketSide:'away'}}},{id:'4',actual:5,marketProbability:.4,kalshiPrice:44,quote:null}];
 const before=structuredClone(rows);
 assert.deepEqual(learningRows(rows),[ordinary,{id:'4',actual:5,quote:null}]);
 assert.deepEqual(before,rows);
 assert.deepEqual(require('../ai-core/production-forecast.js').forBoard('soccer',{one:ordinary,two:rows[1],three:rows[2]}),{one:ordinary});
});
test('keyed tactical records preserve sports facts while excluding whole exchange rows',()=>{
 const source='ESPN summary + Kalshi public events';
 const sports={gameId:'42',source,history:{home:{shots:8}},market:{ask:.7}};
 const input={games:{42:sports,other:{source:'Kalshi public events',ask:.1}},groups:{clean:{scope:'nba'},discard:{kind:'upset',scope:'nba'}}};
 assert.deepEqual(sportsOnly(input),{games:{42:{gameId:'42',source:'ESPN summary',history:sports.history,market:null}},groups:{clean:{scope:'nba'}}});
 assert.equal(input.games[42].source,source);
});


test('legacy synthetic prices are removed only from published copies',()=>{
 const archived={intelligence:{modeledCents:{enhanced:75},enhancedProbability:.75}};
 assert.deepEqual(sportsOnly(archived),{intelligence:{enhancedProbability:.75}});
 assert.equal(archived.intelligence.modeledCents.enhanced,75);
});

test('expressly approved public card feed is read-only, bounded and never enters sports learning',async()=>{
 const {gameCardQuotes}=await import('../worker/game-card-market.mjs');
 const now=Date.parse('2026-12-31T20:00:00Z'),iso=t=>new Date(t).toISOString(),series='KXNFLGAME',ticker=series+'-26DEC31BALCIN',calls=[];
 const event={event_ticker:ticker,series_ticker:series,title:'Baltimore vs Cincinnati',markets:['BAL','CIN'].map((name,i)=>({ticker:ticker+'-'+name,event_ticker:ticker,yes_sub_title:i?'Cincinnati':'Baltimore',status:'active',market_type:'binary',open_time:iso(now-3600000),close_time:iso(now+3600000),updated_time:iso(now-1000),yes_bid_dollars:i?'.82':'.16',yes_ask_dollars:i?'0.84':'0.18'}))};
 // API amounts use ordinary decimal strings, including the leading zero.
 event.markets[0].yes_bid_dollars='0.16';event.markets[1].yes_bid_dollars='0.82';
 const opts={cache:null,clock:()=>now,fetcher:async (url,o)=>{calls.push({url:String(url),method:o.method});return Response.json({events:[event],cursor:''})}};
 const base='https://currentscy-picks-api.johnnybawmie.workers.dev/game-card-quotes';
 assert.equal((await gameCardQuotes(new Request(base+'?series=UNSUPPORTED'),null,opts)).status,400);
 assert.equal((await gameCardQuotes(new Request(base+'?series='+series,{method:'POST'}),null,opts)).status,405);
 assert.equal(calls.length,0);
 const r=await gameCardQuotes(new Request(base+'?series='+series),null,opts),data=await r.json();
 assert.equal(r.status,200);assert.equal(data.events.length,1);assert.equal(data.events[0].markets[0].yes_ask_dollars,.18);
 assert.equal(new URL(calls[0].url).hostname,'external-api-read.kalshi.com');assert.equal(calls[0].method,'GET');
 const g={id:'1',date:'2027-01-01T01:15:00Z',competitors:[{homeAway:'away',team:{id:'33',displayName:'Baltimore Ravens',location:'Baltimore'}},{homeAway:'home',team:{id:'4',displayName:'Cincinnati Bengals',location:'Cincinnati'}}]};
 const N=require('../dashboard/nfl-winner-evidence.js'),F=require('../dashboard/market-favorite.js'),q=N.marketFor(g,data.events,data.observedAt);
 const disagrees=F.fromQuotes(g,{winner:'Baltimore Ravens'},'nfl',q,now);
 assert.equal(disagrees.disagreement,true);assert.equal(disagrees.favorite,'home');
 assert.equal(F.fromQuotes(g,{winner:'Cincinnati Bengals'},'nfl',q,now).disagreement,false);
 assert.equal(F.fromQuotes(g,{winner:'Baltimore Ravens'},'nfl',q,now+91000),null);
 assert.equal(F.fromQuotes(g,null,'nfl',q,now).disagreement,false);
 assert.deepEqual(sportsOnly({points:7,marketComparison:disagrees}),{points:7});
 const live=Date.parse(g.date)+60000,liveQuote=N.marketFor(g,data.events,iso(live),true);
 assert.equal(F.fromQuotes(g,null,'nfl',liveQuote,live,false,true).live,true);
 assert.equal(F.fromQuotes(g,null,'nfl',liveQuote,live),null);
});

test('approved catalog uses HTML-only cross-origin sandbox with exact event identity and no model input',async()=>{
 const {playerMarketCatalog,catalogRows}=await import('../worker/player-market-catalog.mjs'),now=Date.parse('2026-12-31T20:00:00Z'),kick='2027-01-01T01:15:00Z',series='KXNFLREC',event=series+'-26DEC31BALCIN',m={event_ticker:event,ticker:event+'-P1',status:'active',yes_sub_title:'J. Example: 4+ receptions',yes_ask_dollars:'0.44',no_ask_dollars:'0.56',open_time:new Date(now-10000).toISOString(),close_time:kick},e={event_ticker:event,series_ticker:series,markets:[m]};
 assert.deepEqual(catalogRows([e],series,'26DEC31','BAL','CIN',now),[{label:m.yes_sub_title,yes:44,no:56}]);assert.deepEqual(catalogRows([e],series,'26DEC31','BAL','BUF',now),[]);assert.deepEqual(catalogRows([e,e],series,'26DEC31','BAL','CIN',now),[]);
 const seen=[],opts={clock:()=>now,cache:null,fetcher:async(url,o)=>{seen.push([url,o.method]);return Response.json({events:new URL(url).searchParams.get('series_ticker')===series?[e]:[],cursor:''})}},url='https://currentscy-picks-api.johnnybawmie.workers.dev/player-market-catalog?'+new URLSearchParams({sport:'nfl',away:'BAL',home:'CIN',kickoff:kick});
 const response=await playerMarketCatalog(new Request(url),null,opts),html=await response.text();assert.equal(response.status,200);assert.match(response.headers.get('content-type'),/text\/html/);assert.equal(response.headers.get('access-control-allow-origin'),null);assert.match(response.headers.get('content-security-policy'),/sandbox/);assert.match(html,/44¢/);assert.match(html,/56¢/);assert.doesNotMatch(html,/<script|<form|<a /i);assert.equal(seen.length,6);assert.ok(seen.every(x=>x[1]==='GET'));assert.equal((await playerMarketCatalog(new Request(url,{method:'POST'}),null,opts)).status,405);
});

test('final catalog availability checks only exact contract identity, never price; original model targets remain untouched',async()=>{
 const {catalogAvailability}=await import('../worker/player-market-catalog.mjs'),primary=['Jane Example','pts',10,'over'],alt=['Alex Example','pts',12,'under'],tiers=[{id:'moderate',primary:[primary],alternatives:[alt]}],listed={rows:[{label:'Alex Example: 12+ points',yes:1,no:99}],partial:false};
 const base=structuredClone(tiers),a=catalogAvailability(tiers,'nba',new Map([['KXNBAPTS',listed]]));assert.equal(a[0].rows[0].status,'not-listed');assert.deepEqual(a[0].rows[0].alternative,alt);
 assert.deepEqual(catalogAvailability(tiers,'nba',new Map([['KXNBAPTS',{...listed,rows:[{...listed.rows[0],yes:99,no:1}]}]])),a);
 assert.equal(catalogAvailability(tiers,'nba',new Map([['KXNBAPTS',{...listed,partial:true}]]))[0].rows[0].alternative,null);
 assert.equal(catalogAvailability(tiers,'nba',new Map([['KXNBAPTS',{...listed,rows:[{label:'Jane Example: 10+ points',yes:null,no:null},...listed.rows]}]]))[0].rows[0].status,'listed');assert.deepEqual(tiers,base);
});
test('catalog substitutions can only use pre-ranked reserves for their compatible slot and keep prices out',async()=>{
 const {catalogAvailability}=await import('../worker/player-market-catalog.mjs');
 const first=['Jane Example','pts',10,'over'],second=['Alex Example','pts',14,'over'],alt=['Jane Example','pts',12,'over',[0]];
 const tiers=[{id:'moderate',primary:[first,second],alternatives:[alt]}],before=structuredClone(tiers);
 const market={rows:[{label:'Jane Example: 12+ points',yes:1,no:99}],partial:false};
 const x=catalogAvailability(tiers,'nba',new Map([['KXNBAPTS',market]]))[0].rows;
 assert.deepEqual(x[0].alternative,alt.slice(0,4));assert.equal(x[1].alternative,null);
 assert.deepEqual(tiers,before);
 assert.deepEqual(catalogAvailability(tiers,'nba',new Map([['KXNBAPTS',{...market,rows:[{...market.rows[0],yes:99,no:1}]}]]))[0].rows,x);
 assert.equal(catalogAvailability(tiers,'nba',new Map([['KXNBAPTS',{...market,partial:true}]]))[0].rows[0].alternative,null);
});

test('ranked catalog presentation preserves sports ranking and labels exact read-only asks only',async()=>{
 const {playerMarketCatalog,catalogQuote}=await import('../worker/player-market-catalog.mjs'),now=Date.parse('2026-12-31T23:50:00Z'),kick='2027-01-01T01:15:00Z',series='KXNFLREC',event=series+'-26DEC31BALCIN',market=(name,ticker,yes,no)=>({event_ticker:event,ticker:event+'-'+ticker,status:'active',yes_sub_title:name+': 4+ receptions',yes_ask_dollars:yes,no_ask_dollars:no,open_time:new Date(now-10000).toISOString(),close_time:kick}),e={event_ticker:event,series_ticker:series,markets:[market('Jane Example','P1','0.44','0.56'),market('Jane Example Jr.','P2','0.80','0.20')]},seen=[];
 const tiers=[{id:'conservative',primary:[['Jane Example','receptions',4,'over'],['Jane Example Jr.','receptions',4,'under'],['Absent Player','receptions',4,'over']],alternatives:[]},{id:'moderate',primary:[['Jane Example','receptions',4,'over']],alternatives:[]},{id:'aggressive',primary:[],alternatives:[]}],presentation=[[['123',.95,0],['789',.94,0],['456',.89,0]],[['123',.949,0]],[]],url='https://currentscy-picks-api.johnnybawmie.workers.dev/player-market-catalog?'+new URLSearchParams({sport:'nfl',away:'BAL',home:'CIN',kickoff:kick,targets:JSON.stringify(tiers),presentation:JSON.stringify(presentation)});
 const opts={clock:()=>now,cache:null,fetcher:async(url,o)=>{seen.push([url,o.method]);return Response.json({events:new URL(url).searchParams.get('series_ticker')===series?[e]:[],cursor:''})}};
 const r=await playerMarketCatalog(new Request(url),null,opts),html=await r.text();assert.equal(r.status,200);assert.match(html,/Conservative · 10/);assert.match(html,/ENGINE EST\./);assert.match(html,/95%/);assert.match(html,/Unvalidated/);assert.match(html,/Estimate target met/);assert.doesNotMatch(html.split('Full read-only catalog and availability')[0],/Below target|Above target/);assert.match(html,/85–90%/);assert.match(html,/width:46px;height:46px/);assert.match(html,/44¢/);assert.match(html,/56¢/);assert.match(html,/1\/10 exact catalog contracts priced/);assert.doesNotMatch(html.split('Full read-only catalog and availability')[0],/Absent Player/);assert.match(html,/headshots\/nfl\/players\/full\/123.png/);assert.doesNotMatch(html,/<script|<form|<a /i);assert.equal(seen.length,6);assert.ok(seen.every(([u,m])=>m==='GET'&&!u.includes('Jane')&&!u.includes('presentation')));assert.equal(r.headers.get('access-control-allow-origin'),null);
 const row={label:'Jane Example: 4+ receptions',yes:44,no:56};assert.equal(catalogQuote(tiers[0].primary[0],'nfl',new Map([[series,{rows:[row],partial:true}]])),null);assert.equal(catalogQuote(tiers[0].primary[0],'nfl',new Map([[series,{rows:[{...row,label:'Jane Example Jr.: 4+ receptions'}],partial:false}]])),null);assert.equal(catalogQuote(['Jane Example','receptions',4,'under'],'nfl',new Map([[series,{rows:[row],partial:false}]])),56);
});

test('catalog follows only the official read-host redirect and excludes unlisted rows while preserving independent reserves',async()=>{
 const {playerMarketCatalog}=await import('../worker/player-market-catalog.mjs'),now=Date.parse('2026-12-31T23:50:00Z'),kick='2027-01-01T01:15Z',series='KXNFLREC',event=series+'-26DEC31BALCIN',m={event_ticker:event,ticker:event+'-P1',status:'active',yes_sub_title:'Alex Example: 4+',yes_ask_dollars:'0.02',no_ask_dollars:'0.98',open_time:new Date(now-10000).toISOString(),close_time:kick},e={event_ticker:event,series_ticker:series,markets:[m]};
 const tiers=[{id:'conservative',primary:[['Missing Player','receptions',4,'over']],alternatives:[['Alex Example','receptions',4,'under',[0]]]},{id:'moderate',primary:[],alternatives:[]},{id:'aggressive',primary:[],alternatives:[]}],presentation=[[['1',.99,0],['2',.96,0]],[],[]],seen=[];
 const u='https://currentscy-picks-api.johnnybawmie.workers.dev/player-market-catalog?'+new URLSearchParams({sport:'nfl',away:'BAL',home:'CIN',kickoff:kick,targets:JSON.stringify(tiers),presentation:JSON.stringify(presentation)});
 const r=await playerMarketCatalog(new Request(u),null,{clock:()=>now,cache:null,fetcher:async(url,o)=>{const x=new URL(url);seen.push(x.host);if(x.host==='external-api-read.kalshi.com')return new Response(null,{status:301,headers:{location:'https://external-api.kalshi.com/trade-api/v2/events'+x.search}});return Response.json({events:x.searchParams.get('series_ticker')===series?[e]:[],cursor:''})}});
 const card=(await r.text()).split('Full read-only catalog and availability')[0];assert.match(card,/0\/10 exact catalog contracts priced/);assert.doesNotMatch(card,/Alex Example|Missing Player|>99%|98¢/);assert.equal(seen.length,12);
});

test('soccer exact match-day catalog shows only independently supported goals or assists with portraits',async()=>{
 const {playerMarketCatalog}=await import('../worker/player-market-catalog.mjs'),now=Date.parse('2026-12-30T17:00Z'),kick='2026-12-30T20:00Z',series='KXEPLGOAL',event=series+'-26DEC30FULARS',market={event_ticker:event,ticker:event+'-P1',status:'active',yes_sub_title:'Exact Soccer Player: 1+',yes_ask_dollars:'0.55',no_ask_dollars:'0.46',open_time:new Date(now-10000).toISOString(),close_time:kick},e={event_ticker:event,series_ticker:series,markets:[market]},rows=[['Exact Soccer Player','goals','123',1.4,9,10],['Unlisted Player','assists','456',1.2,8,9]],seen=[];
 const url='https://currentscy-picks-api.johnnybawmie.workers.dev/player-market-catalog?'+new URLSearchParams({sport:'soccer:eng.1',away:'ARS',home:'FUL',kickoff:kick,soccerPresentation:JSON.stringify(rows)});
 const resp=await playerMarketCatalog(new Request(url),null,{clock:()=>now,cache:null,fetcher:async(u)=>{seen.push(u);return Response.json({events:new URL(u).searchParams.get('series_ticker')===series?[e]:[],cursor:''})}});
 const html=await resp.text(),card=html.split('Full read-only catalog and availability')[0];assert.equal(resp.status,200);assert.match(card,/Moderate · 1 confirmed players/);assert.match(card,/Exact Soccer Player/);assert.match(card,/headshots\/soccer\/players\/full\/123.png/);assert.match(card,/55¢/);assert.match(card,/9\/10/);assert.doesNotMatch(card,/Unlisted Player/);assert.equal(seen.length,2);assert.ok(seen.every(u=>!u.includes('soccerPresentation')&&!u.includes('Player')));
});

test('multiple independent threshold variants may be reserves but only one compatible listed variant fills a slot',async()=>{
 const {catalogAvailability}=await import('../worker/player-market-catalog.mjs');
 const tiers=[{id:'conservative',primary:[['Jane Example','pts',2,'over'],['Alex Example','pts',3,'over']],alternatives:[['Jane Example','pts',40,'under',[0]],['Jane Example','pts',35,'under',[0]],['Alex Example','pts',30,'under',[1]]]}];
 const rows=[{label:'Jane Example: 40+',yes:1,no:99},{label:'Jane Example: 35+',yes:7,no:93},{label:'Alex Example: 30+',yes:10,no:90}];
 const result=catalogAvailability(tiers,'nba',new Map([['KXNBAPTS',{rows,partial:false}]]));assert.deepEqual(result[0].rows.map(r=>r.alternative),[['Jane Example','pts',40,'under'],['Alex Example','pts',30,'under']]);assert.deepEqual(catalogAvailability(tiers,'nba',new Map([['KXNBAPTS',{rows:rows.map(r=>({...r,yes:r.no,no:r.yes})),partial:false}]])),result);
});
test('compact independent ladder supplies exact catalog alternatives beyond the small ranked reserve list',async()=>{
 const {playerMarketCatalog}=await import('../worker/player-market-catalog.mjs'),now=Date.parse('2026-12-31T23:50Z'),kick='2027-01-01T01:15Z',series='KXNFLREC',event=series+'-26DEC31BALCIN',m=(name,line,ticker)=>({event_ticker:event,ticker:event+'-'+ticker,status:'active',yes_sub_title:name+': '+line+'+',yes_ask_dollars:'0.42',no_ask_dollars:'0.59',open_time:new Date(now-10000).toISOString(),close_time:kick}),e={event_ticker:event,series_ticker:series,markets:[m('Jane Example',12,'P1'),m('Alex Example',8,'P2')]};
 const targets=[{id:'conservative',primary:[['Jane Example','receptions',20,'under'],['Alex Example','receptions',1,'over']],alternatives:[]},{id:'moderate',primary:[],alternatives:[]},{id:'aggressive',primary:[],alternatives:[]}],presentation=[[['123',.99,0],['456',.96,0]],[],[]],encode=n=>n.map(v=>v.toString(36)).join('.'),ladder=[['Jane Example','123','receptions',encode([12,1,9700,0,1,0,0])],['Alex Example','456','receptions',encode([8,1,9600,0,2,0,0])]];
 const url='https://currentscy-picks-api.johnnybawmie.workers.dev/player-market-catalog?'+new URLSearchParams({sport:'nfl',away:'BAL',home:'CIN',kickoff:kick,targets:JSON.stringify(targets),presentation:JSON.stringify(presentation),ladder:JSON.stringify(ladder)});
 const r=await playerMarketCatalog(new Request(url),null,{clock:()=>now,cache:null,fetcher:async(u)=>Response.json({events:new URL(u).searchParams.get('series_ticker')===series?[e]:[],cursor:''})});
 const card=(await r.text()).split('Full read-only catalog and availability')[0];assert.match(card,/2\/10 exact catalog contracts priced/);assert.match(card,/Under 12 receptions/);assert.match(card,/Under 8 receptions/);assert.match(card,/97%/);assert.doesNotMatch(card,/Under 20 receptions/);assert.match(card,/59¢/);
});

test('positive estimate comparison is isolated from sports ranking and substitutes only exact compatible priced alternatives',async()=>{
 const {playerMarketCatalog,catalogAvailability}=await import('../worker/player-market-catalog.mjs'),now=Date.parse('2026-12-31T23:50Z'),kick='2027-01-01T01:15Z',series='KXNFLREC',event=series+'-26DEC31BALCIN',market=(name,line,ticker,yes,no)=>({event_ticker:event,ticker:event+'-'+ticker,status:'active',yes_sub_title:name+': '+line+'+',yes_ask_dollars:yes,no_ask_dollars:no,open_time:new Date(now-10000).toISOString(),close_time:kick});
 const e={event_ticker:event,series_ticker:series,markets:[market('Mark Andrews',8,'M','0.02','0.98'),market('Other Player',6,'O','0.30','0.70')]};
 const tiers=[{id:'conservative',primary:[],alternatives:[]},{id:'moderate',primary:[['Mark Andrews','receptions',8,'under']],alternatives:[['Other Player','receptions',6,'under',[0]]]},{id:'aggressive',primary:[],alternatives:[]}],presentation=[[],[['123',.898,0],['456',.875,0]],[]],url='https://currentscy-picks-api.johnnybawmie.workers.dev/player-market-catalog?'+new URLSearchParams({sport:'nfl',away:'BAL',home:'CIN',kickoff:kick,targets:JSON.stringify(tiers),presentation:JSON.stringify(presentation)});
 const original=JSON.stringify({tiers,presentation}),r=await playerMarketCatalog(new Request(url),null,{clock:()=>now,cache:null,fetcher:async(u)=>Response.json({events:new URL(u).searchParams.get('series_ticker')===series?[e]:[],cursor:''})});
 const html=(await r.text()).split('Full read-only catalog and availability')[0],moderate=html.split('Moderate · 5')[1].split('Aggressive · 3')[0],parts=moderate.split('Other catalog-confirmed estimates');
 assert.match(parts[0],/1\/5 exact catalog contracts priced/);assert.match(parts[0],/Other Player/);assert.match(parts[0],/87\.5%/);assert.match(parts[0],/70¢/);assert.match(parts[0],/\+17\.5 pp/);assert.doesNotMatch(parts[0],/Mark Andrews/);
 assert.equal(parts.length,1);assert.equal((moderate.match(/<table>/g)||[]).length,1);
 assert.equal(JSON.stringify({tiers,presentation}),original);
});

test('sports-only sanitization must not launder previously market-influenced winner forecasts',()=>{
 const independent={winner:'Away',winnerId:'a',rankScore:.8,gameId:'one'},contaminated={...independent,gameId:'other',marketComparison:{material:true}},marketFlag={...independent,kind:'matchup',modelIncludesMarket:true};
 const input={forecasts:{ordinary:independent,invalid:contaminated},entries:[{game:{id:'one'},forecast:independent},{game:{id:'other'},forecast:contaminated}],history:[marketFlag,independent],snapshot:{forecast:contaminated}};
 const prior=structuredClone(input),out=sportsOnly(input);assert.deepEqual(out.forecasts,{ordinary:independent});assert.equal(out.entries.length,1);assert.deepEqual(out.history,[independent]);assert.equal(out.snapshot.forecast,undefined);assert.deepEqual(input,prior);
 const P=require('../ai-core/production-forecast.js');for(const delta of [{modelIncludesMarket:true},{moneyFlow:{amount:20}},{marketIntelligence:{label:'market-based'}},{marketReview:{signal:'favorite'}},{flowSignals:[1]}])assert.equal(P.eligible('nfl',{...independent,...delta}),false);
 assert.equal(P.eligible('nfl',independent),true);
});
