const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const P=require('./phase5-production-audit.cjs'),S=require('./phase5-live-site-check.cjs'),A=require('./pick-audit.cjs'),D=require('./discover-soccer-competitions.cjs'),F=require('./settle-pick-audit.cjs');
const now=Date.parse('2026-12-15T16:00:00Z'),at=new Date(now-3600000).toISOString();
test('expanded cup scopes preserve safe path identities, reject traversal and settle global picks against exact cup route',()=>{
 for(const slug of ['eng.league_cup','esp.copa_del_rey','ita.coppa_italia'])assert.equal(A.scopePath('soccer:'+slug),'soccer-'+slug);
 for(const slug of ['../x','eng..cup','eng/cup','eng.__cup','eng.cup_'])assert.throws(()=>A.scopePath('soccer:'+slug));
 const kickoff='2026-12-15T10:00:00Z',sides=[{id:'1',name:'Away',side:'away'},{id:'2',name:'Home',side:'home'}],p={scope:'soccer:all',sourcePath:'soccer/eng.league_cup',gameId:'g1',eventId:'g1',kickoff,capturedAt:'2026-12-15T08:00:00Z',sides,winnerId:'1',kind:'top'};
 const event={id:'g1',date:kickoff,competitions:[{id:'g1',date:kickoff,status:{period:2,type:{name:'STATUS_FINAL',completed:true,description:'Final'}},competitors:sides.map((s,i)=>({team:{id:s.id},homeAway:s.side,score:String(2-i)}))}]};
 const b={url:'https://site.api.espn.com/apis/site/v2/sports/soccer/eng.league_cup/scoreboard',data:{events:[event]}};
 assert.equal(F.finalFrom(p,[b],now)?.status,'hit');
 assert.equal(F.finalFrom({...p,scope:'soccer:eng.league_cup'},[b],now)?.status,'hit');
 assert.equal(F.finalFrom({...p,sourcePath:'soccer/eng..league_cup'},[b],now),null);
 assert.equal(F.finalFrom(p,[{...b,url:b.url.replace('eng.league_cup','eng.1')}],now),null);
});
test('catalog recovery only accepts recent unique archived mappings; leaves quotes unavailable',()=>{
 const prior={schemaVersion:1,observedAt:at,competitions:[{id:'eng.league_cup',label:'English League Cup',series:['KXEFLGAME','KXBADPROP','KXSHAREDGAME']},{id:'esp.copa_del_rey',label:'Copa del Rey',series:['KXCOPAGAME','KXSHAREDGAME']}]};
 const v=D.catalogCrosswalk(null,[],prior,now);
 assert.equal(v.status,'archived-crosswalk');assert.equal(v.observedAt,at);assert.equal(v.seriesCount,null);assert.deepEqual(v.mapped,{'eng.league_cup':['KXEFLGAME'],'esp.copa_del_rey':['KXCOPAGAME']});
 assert.equal(D.catalogCrosswalk(null,[],{...prior,kalshiCatalogObservedAt:'2026-12-01T00:00:00Z'},now).status,'unavailable');assert.equal(D.catalogCrosswalk(null,[],{...prior,observedAt:new Date(now+1000).toISOString()},now).status,'unavailable');
 assert.equal(D.catalogCrosswalk([{ticker:'KXTESTGAME',title:'Fake Match',tags:['Soccer']}],[],prior,now).status,'live');
});
test('audit distinguishes missing, empty, published, stale and invalid data; no zero-sample accuracy',()=>{
 assert.equal(P.board(null,'20261215').status,'missing');assert.equal(P.board({day:'20261215',entries:[]},'20261215').status,'empty');assert.equal(P.board({key:'20261215',status:'no-upcoming',entries:[]},'20261215').status,'no-upcoming');
 assert.equal(P.board({day:'20261214',entries:[1]},'20261215').status,'invalid-or-stale');assert.equal(P.counts(null).accuracy,null);assert.equal(P.counts({total:10,graded:10,hits:9,misses:0,pending:0,void:0}).status,'invalid-counts');assert.equal(P.counts({total:10,graded:9,hits:8,misses:1,pending:1,void:0}).accuracy,8/9);
 assert.equal(P.freshness(new Date(now+1000).toISOString(),now),'future-timestamp');assert.equal(P.freshness('2026-12-13T00:00:00Z',now),'stale');
});
test('all nine sport families and missing league/player boards stay visible under incomplete evidence',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'phase5-'));try{
  fs.mkdirSync(path.join(root,'research-ledger/soccer-registry'),{recursive:true});fs.writeFileSync(path.join(root,'research-ledger/soccer-registry/latest.json'),JSON.stringify({day:'20261215',observedAt:at,today:['eng.league_cup'],competitions:[],failed:[{}],unmapped:[]}));
  const v=P.build(root,now,()=>({trackedBytes:100}));assert.deepEqual(Object.keys(v.sports),P.SPORTS);assert.equal(v.coverageComplete,false);assert.equal(v.sports.nhl.players.status,'missing');assert.equal(v.soccer.today[0].upsets.status,'disabled');assert.ok(v.blockers.includes('soccer: current league board missing'));assert.equal(v.storage.trackedBytes,100);
 }finally{fs.rmSync(root,{recursive:true,force:true})}
});
test('post-deploy smoke detects mismatching bytes and network failure',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'phase5-smoke-'));
 const fixture=file=>file==='market-cards/index.json'?JSON.stringify({displayPolicy:'flow-v1',version:1,generatedAt:now/1000,reviews:[],leagues:{}}):file;
 try{for(const file of S.ASSETS){fs.mkdirSync(path.dirname(path.join(root,file)),{recursive:true});fs.writeFileSync(path.join(root,file),fixture(file))}
 const rows=await S.compare(root,'https://example.org/',async url=>{const file=new URL(url).pathname.slice(1);if(file==='dashboard/market-favorite.js')return Buffer.from('old');if(file==='dashboard/upset-ui.js')throw Error('HTTP 503');return Buffer.from(fixture(file))});
 assert.equal(rows.filter(r=>r.ok).length,S.ASSETS.length-2);assert.equal(rows.find(r=>r.file==='dashboard/market-favorite.js').ok,false);assert.match(rows.find(r=>r.file==='dashboard/upset-ui.js').error,/503/);
 const file='market-cards/index.json';
 fs.writeFileSync(path.join(root,file),JSON.stringify({...JSON.parse(fixture(file)),reviews:[{tickets:75}]}));
 await assert.rejects(S.compare(root,'https://example.org/',async()=>Buffer.alloc(0)),/Invalid market display index/);
 }finally{fs.rmSync(root,{recursive:true,force:true})}
});

test('all sports distinguish an empty exchange slate from missing, malformed or stale series',()=>{
 const id='KXNBAGAME',ticker=id+'-26DEC15TEST',q={ticker:ticker+'-A',yes_bid_dollars:.32,yes_ask_dollars:.36};
 const event={event_ticker:ticker,quoteObservedAt:at,markets:[q,{...q,ticker:ticker+'-B'}]};
 const snapshot={schemaVersion:1,generatedAt:at,series:{[id]:{observedAt:at,events:[event]},KXMLBGAME:{observedAt:at,events:[]}}};
 const report=P.marketCoverage(snapshot,null,now);
 assert.deepEqual(Object.keys(report),P.SPORTS);
 assert.equal(report.nba.status,'priced-events');assert.equal(report.nba.events,1);
 assert.equal(report.mlb.status,'no-open-events');assert.deepEqual(report.nfl.invalid,['KXNFLGAME']);
 assert.equal(P.marketCoverage(snapshot,null,now+7*3600000).nba.status,'incomplete');
 q.yes_bid_dollars=.63;assert.deepEqual(P.marketCoverage(snapshot,null,now).nba.invalid,[id]);
});

test('a healthy series is counted separately from an exact pregame card match',()=>{
 const ticker='KXEPLGAME-26DEC15AB',date=new Date(now+3600000).toISOString(),league='eng.1';
 const mk=(homeAway,id,displayName)=>({homeAway,team:{id,displayName}});
 const game={id:'72',date,statusState:'pre',competitors:[mk('away','1','West'),mk('home','2','East')]};
 const registry={schemaVersion:1,observedAt:at,competitions:[{id:league,label:'Premier League',series:['KXEPLGAME'],games:[{id:game.id,date,game,league}]}]};
 const event={event_ticker:ticker,title:'West vs East',quoteObservedAt:at,markets:['West','East','Tie'].map((label,i)=>({ticker:ticker+'-'+i,yes_sub_title:label,yes_bid_dollars:.32,yes_ask_dollars:.34}))};
 const q={schemaVersion:1,generatedAt:at,series:{KXEPLGAME:{observedAt:at,events:[event]}}};
 assert.equal(P.soccerFixturePrices(q,registry,now).matched,1);
 event.title='West vs Other';
 const missing=P.soccerFixturePrices(q,registry,now);
 assert.equal(missing.matched,0);assert.deepEqual(missing.unmatched,[{league,gameId:'72'}]);
 assert.equal(P.soccerFixturePrices(q,null,now).matched,null);
});
