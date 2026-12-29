const test=require('node:test'),assert=require('node:assert/strict'),{capture}=require('./nba-daily-player-archive.cjs');
test('shared NBA day capture is pre-tipoff, complete and rejects incomplete personnel',()=>{const now=Date.parse('2026-12-15T17:00Z'),date='2026-12-16T02:00Z',g={id:'g',date,state:'pre',competitors:[{homeAway:'away',team:{id:'a'}},{homeAway:'home',team:{id:'b'}}]},p={gameId:'g',date,teamId:'a',playerId:'p',score:.8,line:10,direction:'over',metric:'pts'},r={status:'ready',partial:false,scannedGames:1,usableTeams:2,injuryChecked:{g:true},picks:[p]};const b=capture('20261215',[g],r,now);assert.equal(b.picks[0].key,'g:p:pts:10:over');assert.equal(capture('20261215',[g],r,Date.parse(date)),null);assert.equal(capture('20261215',[g],{...r,injuryChecked:{g:false}},now),null);assert.equal(capture('20261215',[g],{...r,usableTeams:1},now),null);assert.equal(capture('20261214',[g],r,now),null);});

test('overlapping NBA feeds deduplicate identical schedules and withhold conflicting fixtures',()=>{
 const {slate}=require('./nba-daily-player-archive.cjs'),date='2026-12-16T02:00Z';
 const teams=['away','home'].map(homeAway=>({homeAway,team:{id:homeAway}}));
 const game={id:'g',date,competitions:[{competitors:teams}],status:{type:{state:'pre'}}};
 const read=x=>slate([{events:[game]},{events:[x]}],'20261215');
 assert.equal(read(game).length,1);
 for(const change of [{date:'2026-12-16T03:00Z'},{date:'not-known'},{status:{type:{state:'post'}}},{competitions:[{competitors:[teams[0],{...teams[1],team:{id:'other'}}]}]}])assert.equal(read({...game,...change}).length,0);
});
