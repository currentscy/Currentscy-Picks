const test=require('node:test'),assert=require('node:assert/strict');
const D=require('../dashboard/dynamic-parlay.js'),P=require('../dashboard/matchup-parlays.js'),V=require('../dashboard/matchup-board.js'),A=require('./matchup-board.cjs'),M=require('../dashboard/market-access.js');
const now=Date.parse('2026-12-26T18:00:00Z'),date=new Date(now+86400000).toISOString();
const candidate=(i,opts={})=>({gameId:'g'+i,playerId:'p'+i,teamId:'t'+i,name:'Player '+i,metric:'pts',line:10,direction:'over',date,score:.88,hit:8,sample:10,recentHit:4,recentSample:5,...opts});
const card=(rows,opts={})=>D.sharp(rows,{now,...opts});
test('conservative fallback is a single, not a forced two- or ten-leg card',()=>{
 const rows=Array.from({length:30},(_,i)=>candidate(i));
 const b=card(rows);assert.equal(b.legCount,1);assert.equal(b.policy,D.SHARP_VERSION);
 assert.equal(b.targetLegs,null);assert.equal(b.preferredMinimum,null);assert.equal(b.tier,'Conservative single');assert.ok(D.valid(b,b.legs));
 assert.equal(card([candidate(1)]).legCount,1);
});
test('exceptional doubles and triples are possible without padding',()=>{
 const rows=Array.from({length:10},(_,i)=>candidate(i,{hit:10,sample:10,recentHit:5}));
 const b=card(rows);assert.equal(b.legCount,2);assert.ok(D.valid(b,b.legs));
 const t=card(rows.map(p=>({...p,hit:24,sample:24})));assert.equal(t.legCount,3);assert.ok(D.valid(t,t.legs));
 assert.equal(card([rows[0],candidate(55)]).legCount,1);
 assert.equal(card(rows,{max:1}).legCount,1);
 assert.equal(card(rows,{compatible:()=>false}).legCount,1);
 assert.equal(b.jointProbability,null);assert.equal(b.expectedValue,null);assert.equal(b.calibrated,false);
});
test('same-fixture multi-leg card requires measured joint support and distinct players',()=>{
 const rows=Array.from({length:8},(_,i)=>candidate(i,{gameId:'same',hit:10,recentHit:5,selectionQuality:{passed:true,sample:10,stressHits:10,stressRate:1}}));
 assert.equal(card(rows,{kind:'matchup'}).legCount,1);
 assert.equal(card(rows,{kind:'matchup',joint:()=>({commonGames:10,hits:8,rate:.8})}).legCount,1);
 const b=card(rows,{kind:'matchup',joint:()=>({commonGames:10,hits:10,rate:1})});
 assert.equal(b.legCount,2);assert.ok(D.valid(b,b.legs));assert.equal(D.valid({...b,jointEvidence:null},b.legs),false);
 assert.equal(card([rows[0],{...rows[0],metric:'ast'}],{kind:'matchup',joint:()=>({commonGames:10,hits:10,rate:1})}).legCount,1);
});
test('watchlist is visible without a falsely qualified or graded bet',()=>{
 const b=card([candidate(1,{hit:6,recentHit:2}),candidate(2,{questionable:true})]);
 assert.equal(b.legCount,0);assert.equal(b.watchlist.status,'unqualified-watchlist');assert.equal(b.watchlist.name,'Player 1');
 assert.ok(D.valid(b,b.legs));assert.equal(card([candidate(5,{date:new Date(now-1).toISOString()})]).watchlist,null);
});
test('no quote, market price or conflicting duplicate influences selection',()=>{
 const rows=[candidate(1),candidate(2,{score:.9})];
 const b=card(rows),dirty=rows.map(p=>({...p,quote:{source:'Kalshi public market endpoint',ask:.01,ticker:'KXTEST'},market:{ask:.01},gap:.9}));
 assert.deepEqual(card(dirty),b);assert.deepEqual(card([...rows].reverse()),b);
 assert.equal(card([...rows,{...rows[1],teamId:'wrong'}]).legs[0].playerId,'p1');
 assert.equal(D.valid({...b,expectedValue:.1},b.legs),false);assert.ok(D.valid(M.sportsOnly(b),M.sportsOnly(b).legs));
});
test('production matchup archives sharp decisions with old learning and settlement format intact',()=>{
 const g={id:'g',date,competitors:[{homeAway:'away',team:{id:'a'}},{homeAway:'home',team:{id:'b'}}]},fixture={awayId:'a',homeId:'b',date};
 const row=i=>candidate(i,{gameId:'g',teamId:i%2?'a':'b',position:'G',metric:'pts',line:15,hit:10,recentHit:5,
   matchupInputs:{values:Array(10).fill(30),datedValues:Array.from({length:10},(_,j)=>({gameId:'past'+j,value:30})),workloads:Array(10).fill(30),opponentAllowed:100,opponentBaseline:100,opponentGames:10,available:true}});
 const r=P.rank({sport:'nba',gameId:'g',fixture,candidates:Array.from({length:10},(_,i)=>row(i)),qualityGate:true,dynamicPolicy:true,conservativePolicy:true,sharpPolicy:true,now,quoteFor:()=>{throw Error('unauthorized input')}});
 assert.ok(r.legs.length>=1&&r.legs.length<=2);
 assert.equal(r.dynamicParlay.policy,D.SHARP_VERSION);
 const b=A.archive('nba',g,r,now,{modelVersion:'matchup-sharp-money-v1',sportsOnly:true,personnelVerified:true,quotesAvailable:false,selectionValidation:'independent-selection-v1'});
 assert.ok(V.valid(b,'nba',g,now));assert.ok(V.valid(M.sportsOnly(b),'nba',g,now));
 assert.ok(!V.valid({...b,modelVersion:'matchup-v5.2.1-sports-conservative-v2'},'nba',g,now));
 assert.equal(b.legs.length,r.dynamicParlay.legCount);
});
test('bounded search remains fast with thousands of candidates and does not force a long card',()=>{
 const rows=Array.from({length:5000},(_,i)=>candidate(i,{sample:24,hit:24,recentHit:5}));
 const start=performance.now(),b=card(rows,{compatible:()=>false});
 assert.equal(b.legCount,1);assert.ok(performance.now()-start<2000);
});
