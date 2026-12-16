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
