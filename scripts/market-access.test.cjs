const test=require('node:test'),assert=require('node:assert/strict');
const {sportsOnly,guarded,prohibited}=require('../market-access.js');
const D=require('../dynamic-parlay.js');
test('v5.1 keeps all exchange transports offline, including proxies and saved data',async()=>{
 const base='https://example.org/Currentscy-Picks/',seen=[];
 const get=guarded(async u=>{seen.push(u);return Response.json({score:2,forecast:{market:{ask:.6},quote:{ticker:'example'},marketComparison:{x:1}}})},base);
 for(const url of ['https://EXTERNAL-api.kalshi.com/trade-api/v2/markets','https://example.org/nfl-player-markets?date=20261216','/basketball-markets','/api/kalshi/markets','research-ledger/winner-markets.json','research-ledger/tennis/market-comparison.json','research-ledger/upsets/nfl/a.json','research-ledger/daily-player-picks/nba/quotes/demo.json']){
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
  assert.equal((await require('../basketball-data.js').markets()).status,'disabled');
  await assert.rejects(require('./winner-markets.cjs').collectSeries('demo'),/disabled/);
  assert.deepEqual(requests,[]);
 }finally{globalThis.fetch=old}
});
test('sports-only production card can reach ten, shorten or pass without consulting old prices',()=>{
 const now=Date.parse('2026-12-15T12:00Z'),date=new Date(now+3600000).toISOString();
 const rows=Array.from({length:12},(_,i)=>({date,gameId:String(i),playerId:'p'+i,teamId:'t'+i,metric:'pts',line:10,score:.9,hit:10,sample:10,recentHit:5,recentSample:5}));
 for(const [n,expected] of [[12,10],[5,5],[3,3],[1,0]]){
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
test('only the official user-opened informational sports ticker, with no outbound links or data bridge',()=>{
 const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
 const frames=html.match(/<iframe[^>]+>/gi)||[];
 assert.equal(frames.length,1);
 const url=new URL(frames[0].match(/src="([^"]+)"/)[1].replaceAll('&amp;','&'));
 assert.equal(url.href,'https://widgets.kalshi.com/banner?category=Sports&colorTheme=light&logocolor=%2300B67A&utm_medium=widget&links=none');
 assert.match(frames[0],/sandbox="allow-scripts allow-same-origin"/);
 assert.match(frames[0],/referrerpolicy="no-referrer"/);
 assert.match(html,/<template><iframe/);
 assert.match(html,/if\(panel.open\)host.append/);
 assert.doesNotMatch(html.replace(frames[0],''),/kalshi\.com|trade-api|api\/kalshi/i);
 for(const url of ['https://widgets.kalshi.com/banner','https://kalshi.com/category/sports']){
  assert.equal(prohibited(url,'https://example.org/'),true);
 }
 assert.doesNotMatch(html,/addEventListener\(['"]message['"]|\.contentWindow|\.contentDocument|\.postMessage\(/);
});
test('policy inputs skip market-ranked historical samples and strip comparison metadata without rewriting saved results',()=>{
 const {learningRows}=require('../market-access.js');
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
