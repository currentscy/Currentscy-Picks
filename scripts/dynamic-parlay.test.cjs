const test=require('node:test'),assert=require('node:assert/strict'),D=require('../dashboard/dynamic-parlay.js'),P=require('../dashboard/matchup-parlays.js'),V=require('../dashboard/matchup-board.js');
const now=Date.parse('2026-12-15T16:00:00Z'),date='2026-12-16T04:00:00Z';
function leg(i,opts={}){return {gameId:'g'+i,playerId:'p'+i,teamId:'t'+i,metric:'pts',line:10,direction:'over',date,score:.83-i*.001,hit:9,sample:10,recentHit:4,recentSample:5,...opts}}
function ask(i,price){return {ticker:'KXTEST-G'+i,eventTicker:'KXTEST',side:'YES',ask:price,source:'Kalshi public market endpoint',checkedAt:new Date(now).toISOString(),closeTime:date}}
test('three-leg format allows a bounded harder milestone only with >=85% observed frequency and >=80% recent evidence',()=>{
 const a=leg(1,{quote:ask(1,.88)}),hard=leg(1,{line:12,score:a.score-.015,quote:ask(12,.85)}),tooHard=leg(1,{line:15,score:a.score-.01,hit:8}),weakRank=leg(1,{line:14,score:a.score-.05});
 const board=D.select([a,hard,tooHard,weakRank,leg(2),leg(3)],{now});
 assert.equal(board.legCount,3);assert.equal(board.tier,'Moderately aggressive');assert.equal(board.legs.find(p=>p.playerId===a.playerId).line,12);assert.equal(board.jointProbability,null);assert.equal(board.expectedValue,null);assert.ok(D.valid(board,board.legs));
});
test('longer cards are progressively stricter; selection never pads weak picks',()=>{
 for(const [n,hit,recent,tier] of [[3,9,4,'Moderately aggressive'],[5,9,4,'Balanced'],[7,9,5,'Conservative'],[10,10,5,'Extremely conservative']]){
  const rows=Array.from({length:n},(_,i)=>leg(i,{hit:hit*3,sample:30,recentHit:recent,quote:ask(i,.77)})),board=D.select(rows,{now});assert.equal(board.legCount,n);assert.equal(board.tier,tier);assert.ok(D.valid(board,board.legs));
 }
 const x=D.select(Array.from({length:10},(_,i)=>leg(i,{hit:i<3?9:8})));assert.equal(x.legCount,3);
 assert.equal(D.select([leg(1),leg(2,{hit:7})]).legCount,0);
 assert.equal(D.select([leg(1),leg(2,{questionable:true})]).legCount,0);
});
test('generic board diversifies games, rejects duplicate identities, does not fabricate quote or combo edge',()=>{
 const a=leg(1),b=leg(2,{gameId:a.gameId}),c=leg(3),q=D.select([a,b,c]);assert.equal(q.legCount,2);assert.equal(new Set(q.legs.map(p=>p.gameId)).size,2);
 assert.equal(D.select([a,{...a,teamId:'wrong'},c]).legCount,0);
 assert.equal(D.valid({...q,expectedValue:.12},q.legs),false);assert.equal(D.valid({...q,legCount:8},q.legs),false);
});
test('game-specific tier requires stress robustness, and conflict callback can shorten board',()=>{
 const x=i=>leg(i,{gameId:'g',confidence:.83,quote:ask(i,.8),selectionQuality:{passed:true,sample:10,stressHits:9,stressRate:.9},recentHit:5});
 const board=D.select(Array.from({length:7},(_,i)=>x(i)),{kind:'matchup',now,compatible:(a,b,n)=>n<6});
 assert.equal(board.legCount,5);assert.equal(board.tier,'Balanced');assert.equal(D.select([x(1),{...x(2),selectionQuality:{passed:true,sample:10,stressHits:7,stressRate:.7}}],{kind:'matchup'}).legCount,0);
});
test('production matchup rank maintains identity and quality checks and records dynamic policy',()=>{
 const p=i=>({gameId:'g',playerId:String(i),teamId:i%2?'a':'b',name:'Player '+i,position:'QB',metric:'passYds',threshold:250,direction:'over',hit:10,sample:10,recentHit:5,recentSample:5,matchupInputs:{values:Array(10).fill(300),workloads:Array(10).fill(30),opponentAllowed:140,opponentBaseline:140,opponentGames:10,available:true}});
 const pool=Array.from({length:7},(_,i)=>p(i));const r=P.rank({sport:'nfl',gameId:'g',candidates:pool,qualityGate:true,dynamicPolicy:true});
 assert.equal(r.legs.length,5);assert.ok(D.valid(r.dynamicParlay,r.legs));assert.equal(r.dynamicParlay.tier,'Balanced');assert.equal(r.selectionAudit.selected,5);assert.equal(P.rank({sport:'nfl',gameId:'g',candidates:[p(1)],qualityGate:true,dynamicPolicy:true}).dynamicParlay.legCount,0);
});
test('league archive keeps original rankings and grades distinct dynamic legs only once',()=>{
 const pool=[leg(1),leg(2),leg(3),leg(4,{date:'2026-12-15T14:00:00Z'})],games=pool.map(p=>({id:p.gameId,date:p.date,competitors:[{team:{id:p.teamId}},{team:{id:'opp'+p.gameId}}]})),frozen={capturedAt:new Date(now).toISOString(),games:games.map(g=>({id:g.id,date:g.date,awayId:g.competitors[0].team.id,homeId:g.competitors[1].team.id})),picks:[pool[0]],dynamicParlay:D.leagueBoard(pool,[pool[0]],games,now)};
 assert.equal(frozen.dynamicParlay.legCount,1);assert.equal(frozen.picks.length,1);assert.equal(D.allPicks(frozen).length,1);assert.ok(D.validLeague(frozen));assert.equal(D.validLeague({...frozen,games:[]}),false);assert.equal(frozen.dynamicParlay.legs[0].quote,null);
});
test('NBA archive scans full pool (not only original ranking); late capture forbidden',()=>{
 const {capture}=require('./nba-daily-player-archive.cjs'),pool=[leg(1),leg(2,{score:.97}),leg(3)],games=pool.map(p=>({id:p.gameId,date,state:'pre',competitors:[{homeAway:'away',team:{id:p.teamId}},{homeAway:'home',team:{id:'opp'+p.gameId}}]}));
 const r={status:'ready',partial:false,scannedGames:3,usableTeams:6,injuryChecked:Object.fromEntries(games.map(g=>[g.id,true])),picks:[pool[0]],pool},b=capture('20261215',games,r,now);
 assert.equal(b.picks.length,1);assert.equal(b.dynamicParlay.legCount,1);assert.equal(b.dynamicParlay.legs[0].playerId,'p2');assert.equal(D.allPicks(b).length,2);assert.equal(capture('20261215',games,r,Date.parse(date)),null);
});
test('size audit measures individual and whole-card success separately, never treats void as win',()=>{
 const Q=require('./dynamic-parlay-audit.cjs'),g={},d={legCount:3,tier:'Moderately aggressive'};
 Q.record(g,'league:nba',d,['hit','hit','miss']);Q.record(g,'league:nba',d,['hit','hit','hit']);Q.record(g,'league:nba',d,['hit',null,'void']);
 const r=Q.finish(g)['league:nba|3'];assert.equal(r.gradedLegs,7);assert.equal(r.hitLegs,6);assert.equal(r.fullyGradedBoards,2);assert.equal(r.allCorrectBoards,1);assert.equal(r.allLegAccuracy,.5);assert.equal(r.legAccuracy,6/7);assert.equal(r.pendingBoards,1);assert.equal(r.voidLegs,1);
});
test('archive retains dynamic policy, validation matches archived keys not browser guesses',()=>{
 const A=require('./matchup-board.cjs'),g={id:'g',date,competitors:[{homeAway:'away',team:{id:'a'}},{homeAway:'home',team:{id:'b'}}]},fixture={awayId:'a',homeId:'b',date};
 const candidates=[1,2,3].map(i=>({gameId:'g',playerId:String(i),teamId:i%2?'a':'b',name:'QB '+i,position:'QB',metric:'passYds',threshold:250,direction:'over',hit:10,sample:10,recentHit:5,recentSample:5,date,matchupInputs:{values:Array(10).fill(300),workloads:Array(10).fill(30),opponentAllowed:140,opponentBaseline:140,opponentGames:10,available:true}}));
 const r=P.rank({sport:'nfl',gameId:'g',fixture,candidates,qualityGate:true,pricedOnly:true,dynamicPolicy:true,quoteFor:p=>({ticker:'KX-'+p.playerId,side:'YES',ask:.9,source:'Kalshi public market endpoint',checkedAt:new Date(now-1000).toISOString(),closeTime:date})});
 const b=A.archive('nfl',g,r,now,{personnelVerified:true,quotesAvailable:true,selectionValidation:'independent-selection-v1'});
 const sports=P.rank({sport:'nfl',gameId:'g',fixture,candidates,qualityGate:true,dynamicPolicy:true});
 const live=A.archive('nfl',g,sports,now,{sportsOnly:true,modelVersion:'matchup-v5.1-sports',personnelVerified:true,quotesAvailable:false,selectionValidation:'independent-selection-v1'});
 assert.ok(V.valid(live,'nfl',g,now));
 const audit=require('./parlay-audit-v448.cjs').statisticalReport([live],[],now);
 assert.equal(audit.sports.nfl.boards,1);assert.equal(audit.sports.nfl.marketPending,0);
 assert.equal(V.valid({...live,personnelVerified:false},'nfl',g,now),false);
 assert.equal(V.valid({...live,legs:live.legs.map(p=>({...p,quote:ask(1,.8)}))},'nfl',g,now),false);
 assert.equal(b.dynamicParlay.legCount,3);assert.ok(V.valid(b,'nfl',g,now));assert.match(b.modelVersion,/dynamic/);assert.equal(V.valid({...b,dynamicParlay:{...b.dynamicParlay,legCount:10}},'nfl',g,now),false);
});
test('league production ignores stale quotes and offline simulations remain isolated',()=>{
 const quoted=(i,ask)=>leg(i,{quote:{ticker:'KXTEST-G'+i,eventTicker:'KXTEST',side:'YES',ask,source:'Kalshi public market endpoint',checkedAt:new Date(now).toISOString(),closeTime:date}});
 const pool=[1,2,3,4].map(i=>({...quoted(i,.875),hit:7,sample:8})),games=pool.map(p=>({id:p.gameId,date,competitors:[{team:{id:p.teamId}}]}));
 const card=()=>D.leagueBoard(pool.map(({quote,...p})=>p),pool,games,now).legs.map(p=>p.playerId);
 assert.deepEqual(card(),['p1']);
 pool[3].quote.ask=.70;
 assert.equal(D.byPrice(pool,now)[0].playerId,'p4');
 assert.deepEqual(card(),['p1']);
 assert.equal(pool[3].score,.826);
 assert.equal(D.priceAdjustment(pool[3],now+90001),0);
 pool[3].quote.side='NO';
 assert.deepEqual(card(),['p1']);
});
test('quality first: ten eligible legs can yield two, three or no recommendations',()=>{
 const rows=Array.from({length:10},(_,i)=>leg(i,{hit:10,recentHit:5,score:i<2?.92:.79}));
 assert.equal(D.select(rows,{now}).legCount,2);
 assert.equal(D.select(rows.map(p=>({...p,score:.9})),{now}).legCount,3);
 assert.equal(D.select([leg(1,{quote:ask(1,.96)}),leg(2)],{now}).legCount,0);
});
test('harder lines require verified price improvement and a tighter margin for three picks',()=>{
 const a=leg(1,{quote:ask(1,.88)}),b=leg(1,{line:12,score:a.score-.03,quote:ask(12,.85)});
 const lineFor=pool=>D.select(pool,{now}).legs.find(p=>p.playerId==='p1').line;
 assert.equal(lineFor([a,b,leg(2)]),12);
 assert.equal(lineFor([a,b,leg(2),leg(3)]),10);
 assert.equal(lineFor([a,{...b,quote:null},leg(2)]),10);
});
test('same seven-player matchup chooses four, five or seven as evidence changes',()=>{
 const card=(price,tail=.9)=>D.select(Array.from({length:7},(_,i)=>leg(i,{
  gameId:'same',confidence:i<4?.9:tail,hit:27,sample:30,recentHit:5,
  selectionQuality:{passed:true,sample:10,stressHits:9,stressRate:.9},quote:ask(i,price)
 })),{kind:'matchup',now});
 const shorter=card(.84,.85),balanced=card(.84),strong=card(.76);
 for(const board of [shorter,balanced,strong]){
  assert.equal(board.targetLegs,10);assert.equal(board.preferredMinimum,5);
  assert.deepEqual(board.viableSizes,[2,3,4,5,6,7]);
  assert.ok(D.valid(board,board.legs));
 }
 assert.deepEqual([shorter,balanced,strong].map(b=>b.legCount),[4,5,7]);
});
test('unpriced leaders cannot hide a fully supported five-leg alternative',()=>{
 const pool=Array.from({length:6},(_,i)=>leg(i,{hit:9,score:.9,quote:i?ask(i,.86):null}));
 const b=D.select(pool,{now});
 assert.equal(b.legCount,5);assert.ok(b.legs.every(p=>p.quote));
});
test('ten-leg target is attainable on ten-game history but never forces unsupported legs',()=>{
 const pool=Array.from({length:12},(_,i)=>leg(i,{gameId:'same',confidence:.92,hit:10,recentHit:5,
  selectionQuality:{passed:true,sample:10,stressHits:10,stressRate:1},quote:ask(i,.85)}));
 for(const [count,expected] of [[12,10],[9,9],[5,5],[3,3],[2,2],[1,0]]){
  const b=D.select(pool.slice(0,count),{kind:'matchup',now});
  assert.equal(b.legCount,expected);assert.ok(D.valid(b,b.legs));
 }
 assert.equal(D.select(pool,{kind:'matchup',now,compatible:(a,b,n)=>n<6}).legCount,5);
});

