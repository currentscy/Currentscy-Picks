'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),N=require('./nhl-daily-player-archive.cjs');
const date='2026-12-16T01:00:00Z',now=Date.parse('2026-12-15T18:00:00Z'),g={id:'g',date,state:'pre',competitors:[{homeAway:'away',team:{id:'a'}},{homeAway:'home',team:{id:'b'}}]},p={gameId:'g',date,teamId:'a',playerId:'p',rank:.8,threshold:3,direction:'over',metric:'shots',recentHit:5,injuryVerified:true},teams=[{gameId:'g',teamId:'a',injuryVerified:true,historyGames:10,picks:[p]},{gameId:'g',teamId:'b',injuryVerified:true,historyGames:10,picks:[]}];
test('NHL shared pregame cohort freezes exact targets only with complete verified evidence',()=>{
 const b=N.capture('20261215',[g],teams,now);assert.equal(b.picks[0].key,'g:p:shots:3:over');assert.equal(N.capture('20261215',[g],teams,Date.parse(date)),null);assert.equal(N.capture('20261215',[g],[teams[0],{...teams[1],injuryVerified:false}],now),null);
});
test('NHL shared settlement requires official completed event, exact teams, participation and metric',()=>{
 const b=N.capture('20261215',[g],teams,now),after=Date.parse(date)+4*3600000,c={id:'g',date,competitors:g.competitors,status:{type:{name:'STATUS_FINAL',completed:true}}};
 const box={players:[{team:{id:'a'},statistics:[{names:['shots','timeOnIce'],athletes:[{athlete:{id:'p',displayName:'Player',position:{abbreviation:'C'}},stats:['3','15:00']}]}]}]};
 const summary={header:{competitions:[c]},boxscore:box};
 const [q]=N.grade(b,b.games[0],summary,after);assert.equal(q.status,'hit');assert.equal(q.actual,3);assert.equal(q.marketSettlement,false);
 assert.deepEqual(N.grade(b,b.games[0],{...summary,boxscore:{players:[]}},after),[]);
 assert.deepEqual(N.grade(b,b.games[0],{...summary,header:{competitions:[{...c,status:{type:{name:'STATUS_POSTPONED',completed:true}}}]}},after),[]);
});

test('Phase 2 browser and headless NHL ranking shares actual workload and exact injury identity',()=>{
 const HTML=require('node:fs').readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8'),rank=new Function(HTML.slice(HTML.indexOf('function nhlRankTargets('),HTML.indexOf('function loadNHLBoard('))+'\nreturn nhlRankTargets')();
 const side=g.competitors[0],history=Array.from({length:10},(_,i)=>({scope:'nhl',teamId:'a',eventId:'old'+i,kickoff:new Date(now-(i+1)*86400000).toISOString(),source:'https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/summary?event=old'+i,players:[{id:'p',name:'Same Name',values:{shots:3},opportunities:{iceTime:i<5?12:22}}]})),roster=[{id:'p',name:'Same Name',position:'C'}];
 const rows=rank(g,side,history,roster,[{id:'other',name:'Same Name',status:'Out'}],true,now);
 assert.ok(rows.length);assert.equal(rows[0].roleEvidence.trend,'declining');assert.equal(rows[0].intelligence.roleStable,false);
 assert.equal(rank(g,side,history,roster,[{id:'p',name:'Same Name',status:'Out'}],true,now).length,0);
 const stable=rank(g,side,history.map(x=>({...x,players:[{...x.players[0],opportunities:{iceTime:22}}]})),roster,[],true,now);
 assert.ok(stable[0].rank>rows[0].rank);
});

test('Phase 3 uses observed NHL player opponent rates in existing shared selection, not unverified opponents',()=>{
 const HTML=require('node:fs').readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8'),rank=new Function(HTML.slice(HTML.indexOf('function nhlRankTargets('),HTML.indexOf('function loadNHLBoard('))+'\nreturn nhlRankTargets')();
 const side=g.competitors[0],history=Array.from({length:10},(_,i)=>({scope:'nhl',teamId:'a',opponentId:i%3===0?'b':'c',eventId:'tactical'+i,kickoff:new Date(now-(i+1)*86400000).toISOString(),source:'https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/summary?event=tactical'+i,players:[{id:'p',name:'Player',values:{shots:i%3===0?2:4},opportunities:{iceTime:22}}]})),roster=[{id:'p',name:'Player',position:'C'}];
 const active=rank(g,side,history,roster,[],true,now).find(x=>x.metric==='shots'&&x.threshold===2),legacy=rank(g,side,history.map(x=>({...x,opponentId:undefined})),roster,[],true,now).find(x=>x.metric==='shots'&&x.threshold===2);
 assert.ok(active?.tacticalMatchup);assert.ok(active.rank<legacy.rank);assert.equal(legacy.tacticalMatchup,undefined);
});
