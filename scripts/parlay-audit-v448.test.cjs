const test=require('node:test'),assert=require('node:assert/strict'),A=require('./parlay-audit-v448.cjs'),U=require('../dashboard/calibration-ui.js'),P=require('../dashboard/matchup-parlays.js'),K=require('./kalshi-contract-audit.cjs');
const kick='2026-12-06T00:30Z',cap='2026-12-05T23:00Z',end='2026-12-06T04:00Z',now=Date.parse(end)+1000;
const legs=Array.from({length:10},(_,i)=>({key:'g:p'+i+':pts:10:over',playerId:'p'+i,teamId:'a',metric:'pts',line:10,direction:'over',selectionQuality:{passed:true,stressRate:.9},quote:{source:'Kalshi public market endpoint',ticker:'t'+i,side:'YES',ask:.8,bid:.6,midpoint:.7,checkedAt:cap}}));
const b={id:'b',sport:'nba',gameId:'g',awayId:'a',homeId:'h',kickoff:kick,capturedAt:cap,legs,personnelVerified:true,quotesAvailable:true,dependencies:[{a:legs[0].key,b:legs[1].key,n:9,phi:.5}]};
const r={id:'b',sport:'nba',gameId:'g',source:'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=g',observedAt:end,legs:legs.map((p,i)=>({key:p.key,status:i===0?'miss':'hit',actual:i===0?9:12,marketSettlement:false,observedAt:end}))};
const m=legs.map((p,i)=>({id:b.id+'|'+p.key,boardId:b.id,sport:b.sport,gameId:b.gameId,key:p.key,ticker:p.quote.ticker,side:'YES',ask:.8,midpoint:.7,capturedAt:cap,settledAt:end,observedAt:end,status:'hit',result:'yes',settlementValue:1}));
test('first eligible board only; stats and contracts independently counted; no invented joint probability',()=>{const v=A.report([b,{...b,id:'later',capturedAt:'2026-12-05T23:01Z'}],[r],m,now).sports.nba;assert.equal(v.boards,1);assert.equal(v.statHits,9);assert.equal(v.fullTenPerfect,0);assert.equal(v.fullTenSettled,1);assert.equal(v.market.hits,10);assert.equal(v.market.disagreements,1);assert.equal(v.estimablePairs,1);assert.equal(v.unresolvedPairs,44);assert.equal(v.marketPerfectBoards,1)});
test('wrong fixture, late quote, duplicate ticker, conflicting records and incomplete boards never produce perfect result',()=>{assert.equal(A.validBoard({...b,capturedAt:kick},now),false);assert.equal(A.validBoard({...b,legs:[legs[0],legs[0]]},now),false);assert.equal(A.validBoard({...b,legs:[{...legs[0],quote:{...legs[0].quote,checkedAt:kick}}]},now),false);let v=A.report([b],[{...r,legs:r.legs.slice(1)}],m.slice(1),now).sports.nba;assert.equal(v.fullTenSettled,0);assert.equal(v.marketSettledBoards,0);assert.equal(v.marketPending,1);assert.equal(A.report([b],[r,{...r,source:'wrong'}],[],now).sports.nba.statLegs,0)});
test('unsettled and nonbinary contracts do not count as hits or misses',()=>{const v=A.report([b],[r],[{...m[0],status:'nonbinary_or_void',settlementValue:.5}],now).sports.nba;assert.equal(v.market.settled,0);assert.equal(v.marketNonbinary,1);assert.equal(v.marketPending,9);assert.equal(v.marketPerfectBoards,0)});
test('later statistical evidence reconciles prior unverified contract stat status',()=>{const v=A.report([b],[r],[{...m[0],statStatus:'unverified'}],now).sports.nba;assert.equal(v.market.comparable,1);assert.equal(v.market.disagreements,1)});
test('empty sample never implies 0% or 100%; report is read only',()=>{const q=A.report([],[],[],now),html=U.renderParlayAudit(q,'nfl');assert.equal(q.sports.nfl.statAccuracy,null);assert.match(html,/No results/);assert.doesNotMatch(html,/100\.0%/);assert.equal(q.comboProbabilityVerified,false)});
test('missing correlation remains unresolved, not independent',()=>{const a={gameId:'g',playerId:'p',teamId:'a',metric:'pts',line:10,direction:'over'},z=P.dependencySummary([a,{...a,playerId:'q'}]);assert.equal(z.pairs,1);assert.equal(z.estimablePairs,0);assert.equal(z.unresolvedPairs,1)});

test('valid negative football yardage grades a threshold rather than becoming a missing result',()=>{
 const p={...legs[0],key:'g:p0:rushYds:10:under',metric:'rushYds',direction:'under'};
 assert.equal(A.stat(b,p,{...r,legs:[{...r.legs[0],key:p.key,actual:-2,status:'hit'}]},now),'hit');
});
test('archive publisher reads actual immutable files and writes a report without a network call',()=>{
 const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'parlay-audit-'));
 try{for(const [kind,rows] of [['predictions',[b]],['results',[r]],['market-results',m]]){const d=path.join(dir,kind,'nba');fs.mkdirSync(d,{recursive:true});fs.writeFileSync(path.join(d,'g.json'),JSON.stringify(rows))}
 const q=A.publishArchive(dir,now);assert.equal(q.sports.nba.statHits,9);assert.equal(q.contractAccess,'disabled');assert.equal(q.sports.nba.market.settled,0);
 const html=U.renderParlayAudit(q,'nba');assert.match(html,/Player stat results/);assert.doesNotMatch(html,/Kalshi|contracts pending|ask error/i);
 assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir,'parlay-audit.json'),'utf8')),q);
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
});


test('audit separates future, result-window and due unresolved legs without changing graded accuracy',()=>{
 const at=Date.parse(cap)+60000,future=A.report([b],[],[],at).sports.nba;
 assert.equal(future.scheduledLegs,10);assert.equal(future.dueUnverifiedLegs,0);
 const waiting=A.report([b],[],[],Date.parse(kick)+3600000).sports.nba;
 assert.equal(waiting.awaitingResultWindowLegs,10);assert.equal(waiting.dueUnverifiedLegs,0);
 const due=A.report([b],[{...r,legs:r.legs.slice(1)}],[],now).sports.nba;
 assert.equal(due.dueUnverifiedLegs,1);assert.equal(due.statHits,9);assert.equal(due.dueMarketPending,10);
});
