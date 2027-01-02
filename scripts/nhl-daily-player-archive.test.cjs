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

test('NHL observed regular teammate return conditions actual ice time and all production consumers',()=>{
 const HTML=require('node:fs').readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8'),rank=new Function(HTML.slice(HTML.indexOf('function nhlRankTargets('),HTML.indexOf('function loadNHLBoard('))+'\nreturn nhlRankTargets')();
 const side=g.competitors[0],roster=[{id:'p',name:'Player',position:'C'},{id:'t',name:'Regular',position:'LW'}];
 const history=Array.from({length:12},(_,i)=>{
  const present=i<8,players=[{id:'p',name:'Player',position:'C',values:{shots:present?2:5},opportunities:{iceTime:present?14:24}},{id:present?'t':'r',name:present?'Regular':'Reserve',position:'LW',values:{shots:1},opportunities:{iceTime:present?20:10}},
  ...Array.from({length:16},(_,j)=>({id:'f'+j,name:'Filler '+j,position:j<6?'D':'RW',values:{shots:1},opportunities:{iceTime:10}}))];
  return {scope:'nhl',teamId:'a',opponentId:'b',eventId:'rotation'+i,kickoff:new Date(now-(i+1)*86400000).toISOString(),source:'https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/summary?event=rotation'+i,players};
 });
 const candidate=(records=history,injuries=[],verified=true)=>rank(g,side,records,roster,injuries,verified,now).filter(x=>x.playerId==='p');
 const qualified=candidate();assert.ok(qualified.length);assert.ok(qualified.every(x=>x.threshold===2&&x.sample===8&&x.mean===2&&x.rotationContext.comparableGames===8&&x.intelligence.sample===8&&x.intelligence.roleStable===false));
 assert.deepEqual(candidate(history,[{id:'t',name:'Regular',status:'Questionable'}]),[]);
 assert.deepEqual(candidate(history,[{id:'t',name:'Regular',status:'Out'}]),[]); // four comparable absence games, insufficient
 assert.deepEqual(candidate(history,[],false),[]);
 assert.deepEqual(candidate(history,[{id:'',name:'Regular',status:'Out'}]),[]);
 // A partial box cannot establish an absence and must not form a workload cohort.
 const partial=history.map((x,i)=>i>=8?{...x,players:x.players.slice(0,17)}:x);
 assert.ok(candidate(partial).every(x=>!x.rotationContext));
 // Same historical contrast, but last observed regular absent: no inferred return.
 const notYetReturned=[...history];[notYetReturned[0],notYetReturned[8]]=[{...history[8],kickoff:history[0].kickoff},{...history[0],kickoff:history[8].kickoff}];
 assert.deepEqual(candidate(notYetReturned),[]);
 assert.ok(candidate(notYetReturned,[{id:'t',name:'Regular',status:'Available'}]).some(x=>x.rotationContext?.comparableGames===8));
});

test('NHL matchups independently archive exact pregame model tiers, over/under and final grades',()=>{
 const I=require('../ai-core/player-intelligence-v647.js');
 function candidate(id,metric,line,direction,hits){
  const rows=Array.from({length:10},(_,i)=>({gameId:'old'+i,date:new Date(now-(i+1)*86400000).toISOString(),value:direction==='under'?(i<hits?0:line):(i<hits?line:0),workload:16}));
  const intelligence=I.analyze({sport:'nhl',metric,line,direction,gameId:g.id,playerId:id,teamId:'a',kickoff:date,now,rows,availabilityVerified:true,roleStable:true});
  return {gameId:g.id,playerId:id,teamId:'a',date,metric,threshold:line,direction,rank:.8,name:'Player '+id,hit:hits,sample:10,recentHit:5,recentSample:5,injuryVerified:true,intelligence};
 }
 const under=candidate('p','goals',1,'under',10),over=candidate('q','shots',2,'over',10);
 const pair=[{...teams[0],matchupPicks:[under,over,{...over,teamId:'wrong'}]},teams[1]];
 const b=N.captureMatchup(g,pair,now);assert.ok(b);assert.equal(b.tiers.length,3);assert.ok(b.tiers.flat().some(p=>p.key==='g:p:goals:1:under'));assert.ok(b.tiers.flat().some(p=>p.key==='g:q:shots:2:over'));assert.equal(b.tiers.flat().length,2);
 assert.equal(N.captureMatchup(g,pair,Date.parse(date)),null);
 assert.equal(N.captureMatchup(g,pair.map(t=>({...t,matchupPicks:[]})),now),null);
 assert.equal(N.captureMatchup(g,[pair[0],{...pair[1],injuryVerified:false}],now),null);
 const after=Date.parse(date)+4*3600000,c={id:g.id,date,competitors:g.competitors,status:{type:{name:'STATUS_FINAL',completed:true}}},summary={header:{competitions:[c]},boxscore:{players:[{team:{id:'a'},statistics:[{names:['goals','shots','timeOnIce'],athletes:[{athlete:{id:'p',displayName:'P',position:{abbreviation:'C'}},stats:['0','1','15:00']},{athlete:{id:'q',displayName:'Q',position:{abbreviation:'C'}},stats:['0','1','15:00']}]}]}]}};
 const grades=N.grade(b,{id:g.id,date,awayId:'a',homeId:'b'},summary,after);assert.equal(grades.find(x=>x.key==='g:p:goals:1:under').status,'hit');assert.equal(grades.find(x=>x.key==='g:q:shots:2:over').status,'miss');
});

test('NHL next-day fixtures are eligible for pregame research without polluting current day',()=>{
 const event=(id,date,state='pre',description='Scheduled')=>({id,date,status:{type:{state,description}},competitions:[{competitors:g.competitors}]});
 const today=event('101','2027-01-02T02:00:00Z'),tomorrow=event('102','2027-01-02T18:00:00Z'),after=event('103','2027-01-03T01:00:00Z'),closed=event('104','2027-01-01T20:00:00Z','post','Final'),postponed=event('105','2027-01-02T19:00:00Z','pre','Postponed');
 const rows=N.scheduledGames([{events:[today,closed]},{events:[today,tomorrow,after,postponed]}],['20270101','20270102']);
 assert.deepEqual(rows.map(r=>r.id),['104','101','102','103']);
 const at=Date.parse('2027-01-02T01:30:00Z');
 assert.deepEqual(N.pendingMatchups(rows,'20270101',false,(date,id)=>date==='20270102'&&id==='103',at).map(r=>r.id),['101','102']);
 assert.deepEqual(N.pendingMatchups(rows,'20270101',true,()=>true,at).map(r=>r.id),['101']);
 assert.deepEqual(N.pendingMatchups(rows,'20270101',false,()=>false,Date.parse(tomorrow.date)).map(r=>r.id),['103']);
});
