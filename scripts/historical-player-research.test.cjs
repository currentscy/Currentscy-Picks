const test=require('node:test'),assert=require('node:assert/strict'),R=require('../dashboard/historical-player-research.js');
const now=Date.parse('2026-12-09T19:00Z'),kick='2026-12-09T22:00:00Z';
function game(i=0,scope='nhl'){const date=new Date(now-(i+1)*86400000).toISOString(),id='g'+i,competitors=[{team:{id:'a'},homeAway:'away'},{team:{id:'b'},homeAway:'home'}],c={id,date,competitors,status:{type:{completed:true,name:'STATUS_FINAL'}}};return {event:{id,date,competitions:[c],status:c.status},summary:{header:{competitions:[c]},boxscore:{players:[]}},scope}}
function hockey(i){const x=game(i),row=(id,name,pos,stats,more={})=>({athlete:{id,displayName:name,position:{abbreviation:pos}},stats,...more});x.summary.boxscore.players=[{team:{id:'a'},statistics:[{name:'forwards',keys:['G','A','PTS','SOG','TOI'],athletes:[row('p','Skater','C',[String(i%2),'1','1','2','15:30']),row('missing','Missing','C',['','--','—','0','0:00']),row('dnp','Did not play','C',['1','1','2','3','20:00'],{didNotPlay:true})]},{name:'goalies',keys:['SV','G','TOI'],athletes:[row('q','Goalie','G',['21','4','60:00']),row('backup','Backup','G',['0','0','0:00'])]}]}];return x}
test('recover NHL observed goals, assists, points, shots and goalie saves without counting zero-time backups or missing stats',()=>{const {scope,event,summary}=hockey(0),r=R.readGame(scope,event,summary,'a',now);assert.deepEqual(r.players.map(x=>x.id),['p','q']);assert.deepEqual(r.players[0].values,{goals:0,assists:1,points:1,shots:2});assert.deepEqual(r.players[1].values,{saves:21});assert.equal(R.readGame(scope,event,summary,'wrong',now),null);assert.equal(R.readGame(scope,event,summary,'a',Date.parse(event.date)),null)});
test('wrong fixture, venue, nonfinal, forfeited, or future result is not usable',()=>{const x=hockey(0),c=x.summary.header.competitions[0];for(const change of [{id:'wrong'},{status:{type:{completed:false}}},{status:{type:{completed:true,name:'STATUS_FORFEIT'}}},{competitors:[{team:{id:'a'},homeAway:'home'},{team:{id:'b'},homeAway:'away'}]},{date:new Date(now+1000).toISOString()}])assert.equal(R.readGame(x.scope,x.event,{...x.summary,header:{competitions:[{...c,...change}]}},'a',now),null)});
test('soccer explicit appearance and metric denominators; event-only goals never manufacture appearances or missing assists',()=>{const x=game(0,'soccer:eng.1');x.summary.rosters=[{team:{id:'a'},roster:[{athlete:{id:'p',displayName:'Played'},starter:true,stats:[{name:'goals',value:0}]},{athlete:{id:'q',displayName:'Sub'},subbedIn:true,stats:[{name:'assists',value:1}]},{athlete:{id:'bench',displayName:'Bench'},starter:false,stats:[{name:'goals',value:0}]}]}];x.summary.keyEvents=[{athletes:[{athlete:{id:'unknown'}}],text:'Goal'}];const r=R.readGame(x.scope,x.event,x.summary,'a',now);assert.deepEqual(r.players.map(p=>[p.id,p.values]),[['p',{goals:0}],['q',{assists:1}]]);assert.equal(R.readGame('soccer:all',x.event,x.summary,'a',now),null)});
test('distinct completed games, minimum sample, exact scope, conflicting records, and future results',()=>{const games=Array.from({length:6},(_,i)=>{const x=hockey(i);return R.readGame(x.scope,x.event,x.summary,'a',now)});assert.equal(R.summarize('nhl','a',games.slice(0,4),now).length,0);const r=R.summarize('nhl','a',[...games,games[0]],now);assert.equal(r.find(p=>p.metric==='goals').n,6);assert.equal(r.find(p=>p.metric==='goals').hits,3);assert.equal(r.find(p=>p.metric==='saves').hits,6);assert.equal(R.summarize('soccer:eng.1','a',games,now).length,0);assert.equal(R.summarize('nhl','a',[...games,{...games[0],players:[]}],now).find(p=>p.metric==='goals').n,5);assert.equal(R.summarize('nhl','a',games,Date.parse(games[3].kickoff)).length,0)});
test('conflicting metric values are excluded, never converted to zero',()=>{const x=hockey(0);x.summary.boxscore.players[0].statistics.push({name:'forwards',keys:['G','A','TOI'],athletes:[{athlete:{id:'p',displayName:'Skater',position:{abbreviation:'C'}},stats:['5','1','10:00']}]});const p=R.readGame(x.scope,x.event,x.summary,'a',now).players[0];assert.equal(p.values.goals,undefined);assert.equal(p.values.assists,1)});
test('UI discloses verified counts only on exact scope and fixture, and escapes source names',()=>{const fixture={id:'upcoming',date:kick,competitors:[{team:{id:'a',displayName:'A <script>'}},{team:{id:'b',displayName:'B'}}]},games=Array.from({length:6},(_,i)=>{const x=hockey(i);return R.readGame(x.scope,x.event,x.summary,'a',now)});const data={status:'ready',researchScope:'nhl',researchKickoff:kick,researchGameId:'upcoming',teams:[{teamId:'a',research:games}]};const html=R.render(data,'nhl',fixture,now);assert.match(html,/1\+ goals/);assert.match(html,/3\/6 recorded appearances/);assert.match(html,/20\+ saves/);assert.doesNotMatch(html,/<script>/);assert.match(html,/not forecast probabilities/);assert.doesNotMatch(R.render({...data,researchKickoff:'wrong'},'nhl',fixture,now),/3\/6/)});

test('the website reuses existing historical summaries and mounts recovered research only in Players',()=>{const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');assert.match(html,/historical-player-research\.js/);assert.match(html,/const primary=urlFor\('summary\?event='/);assert.match(html,/let sum=await summaryFor\(primary\)/);assert.match(html,/summaryRequests\.get\(url\)\.catch\(\(\)=>evidenceJSON\(url\)\)/);assert.match(html,/state\.tab==='Players'\?\(sp\.id==='soccer'/);assert.match(html,/CurrentscyHistoricalPlayerResearch\.readGame/);assert.match(html,/CurrentscyHistoricalPlayerResearch\.render/)});
test('real historical loader coalesces successful head-to-head summaries, retries a failed shared read, and isolates soccer competitions',async()=>{
 const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8'),start=html.indexOf('const playerLogsCache={}'),end=html.indexOf('const footballSort=',start),source=html.slice(start,end);
 const fixture={id:'upcoming',date:kick,competitors:[{homeAway:'away',team:{id:'a',displayName:'A'}},{homeAway:'home',team:{id:'b',displayName:'B'}}]},x=hockey(0);x.summary.boxscore.players.push({team:{id:'b'},statistics:[{name:'forwards',keys:['G','TOI'],athletes:[{athlete:{id:'bp',displayName:'B player',position:{abbreviation:'C'}},stats:['1','12:00']}]}]});
 async function exercise(failFirst=false,sport='nhl'){
  const calls=[],adapters={nhl:'hockey/nhl',soccer:'soccer/eng.1'},scheduleCache={[sport]:[fixture]},state={sport,page:'none'},window={CurrentscyHistoricalPlayerResearch:R};let attempt=0;
  const evidenceJSON=async url=>{calls.push(url);if(url.includes('scoreboard'))return {events:[x.event]};if(url.includes('/schedule'))return {events:[x.event]};if(url.includes('/summary?')){if(failFirst&&attempt++===0)throw Error('network failure');return x.summary}throw Error('unexpected URL')};
  const api=new Function('adapters','scheduleCache','state','window','evidenceJSON','evidenceUrl','gameTeams','render',source+';return {loadPlayerLogs,playerLogsCache}')(adapters,scheduleCache,state,window,evidenceJSON,(sp,p)=>adapters[sp]+'/'+p,g=>g.competitors,()=>{});
  await api.loadPlayerLogs(sport,fixture.id);const row=api.playerLogsCache[sport+':'+fixture.id];return {calls,row,api,adapters}
 }
 const ok=await exercise();assert.equal(ok.calls.filter(x=>x.includes('/summary?')).length,1);assert.equal(ok.row.status,'ready');assert.equal(ok.row.teams.filter(t=>t.research.length===1).length,2);assert.equal(ok.row.teams.filter(t=>t.loadedSamples===1).length,2);
 const failed=await exercise(true);assert.equal(failed.calls.filter(x=>x.includes('/summary?')).length,2);assert.equal(failed.row.teams.filter(t=>t.loadedSamples===1).length,1);
 const soccer=await exercise(false,'soccer');assert.equal(soccer.row.researchScope,'soccer:eng.1');soccer.adapters.soccer='soccer:esp.1'.replace(':','/');await soccer.api.loadPlayerLogs('soccer',fixture.id);assert.equal(soccer.api.playerLogsCache['soccer:'+fixture.id].researchScope,'soccer:esp.1');assert.ok(soccer.calls.some(x=>x.includes('/soccer/esp.1/summary?')));
});

test('Phase 2 observed role coverage parses sport-native opportunities, exact completed identity and no outcome invention',()=>{
 const examples=[
 ['nfl','receiving',['TGT'],['8'],'WR','targets',8],
 ['ncaa','passing',['C/ATT'],['22/31'],'QB','passAtt',31],
 ['nba','starters',['MIN','FG','3PT'],['28:30','8-15','2-6'],'G','minutes',28.5],
 ['ncaab','bench',['MIN'],['19:30'],'F','minutes',19.5],
 ['nhl','defensemen',['TOI','SOG'],['21:30','3'],'D','iceTime',21.5],
 ['soccer:eng.1','field',['MIN'],['90'],'F','minutes',90],
 ['mlb','batting',['PA','AB'],['5','4'],'OF','plateAppearances',5],
 ['mlb','pitching',['PC-ST'],['93-61'],'SP','pitchCount',93]
 ];
 for(const [scope,name,keys,stats,position,metric,value] of examples){
  const games=Array.from({length:10},(_,i)=>{const x=game(i,scope);x.summary.boxscore.players=[{team:{id:'a'},statistics:[{name,keys,athletes:[{athlete:{id:'p',displayName:'Player',position:{abbreviation:position}},stats}]}]}];return R.readGame(scope,x.event,x.summary,'a',now)});
  assert.ok(games.every(Boolean),scope);assert.equal(games[0].players[0].opportunities[metric],value,scope);
  const role=R.roles(scope,'a',games,{id:'upcoming',date:kick,now})[0].role;assert.equal(role.metric,metric,scope);assert.equal(role.trend,'stable',scope);assert.equal(role.sample,10,scope);assert.equal(role.currentLineupConfirmed,false);
  assert.equal(R.roles(scope,'wrong',games,{id:'upcoming',date:kick,now}).length,0);
  assert.equal(R.verifiedGames(scope,'a',[...games,{...games[0],players:[]}],now).length,9);
 }
});
test('Phase 2 rejects conflicting ice time while preserving independent observed stats',()=>{
 const x=hockey(0);x.summary.boxscore.players[0].statistics.push({name:'forwards',keys:['TOI'],athletes:[{athlete:{id:'p',displayName:'Skater',position:{abbreviation:'C'}},stats:['20:30']}]});
 const p=R.readGame(x.scope,x.event,x.summary,'a',now).players.find(x=>x.id==='p');assert.equal(p.opportunities.iceTime,undefined);assert.equal(p.values.shots,2);
});

test('Phase 4 uses sport and section specific columns, negative yards and original workload rows',()=>{
 for(const [scope,name,keys,stats,metric,value] of [
  ['ncaa','rushing',['CAR','YDS'],['12','-2'],'rushYds',-2],
  ['ncaab','starters',['MIN','PTS','TO'],['27','21','2'],'turnovers',2],
  ['mlb','pitching',['PC-ST','K','H'],['85-52','7','3'],'strikeouts',7],
  ['mlb','batting',['PA','K','H'],['4','2','1'],'hits',1],
  ['soccer:eng.1','field',['MIN','SOT'],['90','3'],'shotsOnTarget',3]
 ]){
  const games=Array.from({length:10},(_,i)=>{const x=game(i,scope);
   x.summary.boxscore.players=[{team:{id:'a'},statistics:[{name,keys,athletes:[{athlete:{id:'p',displayName:'Player'},stats}]}]}];
   return R.readGame(scope,x.event,x.summary,'a',now);
  });
  const rows=R.summarize(scope,'a',games,now,{id:'upcoming',date:kick,now}),p=rows.find(x=>x.metric===metric);
  assert.equal(p.average,value);assert.equal(p.intelligence.workloadConversion.n,10);
  if(scope==='mlb')assert.equal(rows.length,1);if(scope==='ncaa')assert.deepEqual(rows.map(x=>x.metric).sort(),['rushAtt','rushYds']);
  assert.ok(p.intelligence.milestones.length>1);assert.equal(p.intelligence.elite.stars,0);
 }
});

test('Phase 4 college milestones reuse measured workload and scoring columns, never infer unobserved stats',()=>{
 const cases=[['ncaa','rushing',['CAR','YDS','TD'],['12','60','1'],['rushAtt','rushYds','rushTD']],['ncaa','passing',['C/ATT','YDS','TD'],['18/27','215','2'],['passAtt','passYds','passTD']],['ncaab','starters',['MIN','FG','3PT','FT','STL','BLK'],['30','6-12','2-5','3-4','2','1'],['fga','threeAtt','fta','stl','blk']]];
 for(const [scope,name,keys,stats,expected] of cases){
  const games=Array.from({length:10},(_,i)=>{const x=game(i,scope);x.summary.boxscore.players=[{team:{id:'a'},statistics:[{name,keys,athletes:[{athlete:{id:'p',displayName:'Player'},stats}]}]}];return R.readGame(scope,x.event,x.summary,'a',now)});
  const rows=R.summarize(scope,'a',games,now,{id:'upcoming',date:kick,now});assert.deepEqual(rows.map(x=>x.metric).sort(),expected.sort());assert.ok(rows.every(x=>x.intelligence?.milestones.length));
  const fixture={id:'upcoming',date:kick,competitors:[{team:{id:'a'},homeAway:'away'},{team:{id:'b'},homeAway:'home'}]},data={status:'ready',researchScope:scope,researchKickoff:kick,researchGameId:'upcoming',teams:[{teamId:'a',research:games}]};
  const html=R.render(data,scope,fixture,now);assert.match(html,/Unvalidated statistical estimates/);assert.match(html,/conservative estimate/);assert.match(html,/Observed middle 50%/);assert.match(html,/production per/);
 }
});

test('soccer moderate eligibility is goals or assists only, bounded by team score expectation and verified lineup',()=>{
 const scope='soccer:eng.1',g={id:'g',date:'2026-12-09T22:00:00Z',competitors:[{homeAway:'away',team:{id:'a'}},{homeAway:'home',team:{id:'h'}}]},script={scope,gameId:'g',kickoff:g.date,awayId:'a',homeId:'h',score:{away:2,home:1}},ids=Array.from({length:11},(_,i)=>({id:'x'+i,name:'Player '+i})),e={lineupAt:new Date(now-1000).toISOString(),lineupFixture:{id:'g',date:g.date,participants:'away:a|home:h'},lineups:{away:{players:ids},home:{players:ids.map(x=>({...x,id:'h'+x.id}))}}},research=Array.from({length:10},(_,i)=>({scope,eventId:'g'+i,teamId:'a',kickoff:new Date(now-(i+1)*86400000).toISOString(),source:'https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/summary?event=g'+i,regulationVerified:true,players:[{id:'x0',name:'Player 0',started:true,opportunities:{minutes:90},values:{goals:2,assists:0,shots:5}},{id:'x1',name:'Player 1',started:true,opportunities:{minutes:90},values:{goals:1,assists:0,shots:7}}]}));
 const args=[scope,g,script,{away:2.5,home:1},[{teamId:'a',research}],e,now];const rows=R.soccerModerate(...args);assert.equal(rows.length,1);assert.equal(rows[0].metric,'goals');assert.equal(rows[0].expected,2);assert.deepEqual(R.soccerModerate('soccer:eng.2',g,{...script,scope:'soccer:eng.2'},args[3],args[4],e,now),[]);assert.deepEqual(R.soccerModerate(scope,{...g,sourcePath:'soccer/eng.2'},script,args[3],args[4],e,now),[]);assert.deepEqual(R.soccerModerate(...args.slice(0,5),null,now),[]);assert.deepEqual(R.soccerModerate(scope,g,script,{away:1.5,home:1},args[4],e,now),[]);
 // Even highly productive starters and positive model xG cannot override a
 // projected zero scoreline. The scoring side can still qualify independently.
 const homeResearch=research.map(r=>({...r,teamId:'h',players:r.players.map(p=>({...p,id:'h'+p.id}))})),both=[args[4][0],{teamId:'h',research:homeResearch}],goals={away:2.5,home:2.5};
 const run=(away,home,xg=goals,lineup=e)=>R.soccerModerate(scope,g,{...script,score:{away,home}},xg,both,lineup,now);
 assert.deepEqual(run(0,0),[]);
 assert.deepEqual(run(2,0).map(x=>x.side),['away']);assert.deepEqual(run(0,2).map(x=>x.side),['home']);
 assert.deepEqual(run(2,0,{away:2.5,home:0}).map(x=>x.side),['away']);
 assert.deepEqual(run(2,2).map(x=>x.side).sort(),['away','home']);
 assert.deepEqual(run(2,0,goals,{...e,lineups:{away:e.lineups.away}}).map(x=>x.side),['away']);
 assert.deepEqual(run(-1,2),[]);assert.deepEqual(run(null,2),[]);
 // Synthetic high-scoring scenario: seven qualifying scorers, with no fixed five-player cap.
 const highResearch=(side,number)=>research.map(r=>({...r,teamId:side==='away'?'a':'h',players:e.lineups[side].players.slice(0,number).map(p=>({id:p.id,name:p.name,started:true,opportunities:{minutes:90},values:{goals:2,assists:0}}))}));
 const highTeams=[{teamId:'a',research:highResearch('away',4)},{teamId:'h',research:highResearch('home',3)}];
 const high=(away,home,xg)=>R.soccerModerate(scope,g,{...script,score:{away,home}},xg,highTeams,e,now);
 assert.equal(high(8,6,{away:8,home:6}).length,7);
 assert.equal(high(2,1,{away:8,home:6}).length,3);
 assert.equal(high(8,6,{away:4,home:2}).length,3);
 assert.equal(high(0,6,{away:8,home:6}).length,3);


});

test('soccer scope gate rejects other competitions regardless of available player evidence',()=>{
 for(const league of ['eng.1','uefa.champions','fifa.world'])assert.equal(R.soccerPlayerScope('soccer:'+league),true);
 for(const league of ['eng.2','esp.1','ita.1','ger.1','fra.1','fifa.friendly','fifa.cwc','all','eng.10','unknown'])assert.equal(R.soccerPlayerScope('soccer:'+league),false);
 assert.equal(R.soccerPlayerScope(null),false);
});

test('shared cross-sport history rejects contradictory final scores, cross-team IDs and conflicting athlete names',()=>{
 const x=hockey(0),team=x.summary.boxscore.players[0],row=team.statistics[0].athletes[0];
 team.statistics[0].athletes.push(structuredClone(row));
 assert.deepEqual(R.readGame(x.scope,x.event,x.summary,'a',now).players.map(p=>p.id),['p','q']);
 const changed=structuredClone(row);changed.athlete.displayName='Different Athlete';team.statistics[0].athletes.push(changed);
 assert.deepEqual(R.readGame(x.scope,x.event,x.summary,'a',now).players.map(p=>p.id),['q']);
 team.statistics[0].athletes.pop();
 x.summary.boxscore.players.push({team:{id:'b'},statistics:[{name:'forwards',keys:['G','A','PTS','SOG','TOI'],athletes:[structuredClone(row)]}]});
 assert.deepEqual(R.readGame(x.scope,x.event,x.summary,'a',now).players.map(p=>p.id),['q']);
 assert.equal(R.readGame(x.scope,x.event,x.summary,'b',now),null);
 const c=x.event.competitions[0];x.event.competitions=[{...c,competitors:c.competitors.map((p,i)=>({...p,score:String(i+1)}))}];
 x.summary.header.competitions=[{...c,competitors:c.competitors.map((p,i)=>({...p,score:String(i+2)}))}];
 assert.equal(R.readGame(x.scope,x.event,x.summary,'a',now),null);
});
test('soccer cross-team ID is rejected across box and roster representations, not treated as a zero',()=>{
 const x=game(0,'soccer:eng.1'),row={athlete:{id:'p',displayName:'Player'},starter:true,stats:[{name:'goals',value:1},{name:'minutes',value:90}]};
 x.summary.rosters=[{team:{id:'a'},roster:[row]},{team:{id:'b'},roster:[{...row,athlete:{id:'safe',displayName:'Safe'}}]}];
 x.summary.boxscore.players=[{team:{id:'b'},statistics:[{name:'field',keys:['G','MIN'],athletes:[{athlete:row.athlete,stats:['2','90']}]}]}];
 assert.equal(R.readGame(x.scope,x.event,x.summary,'a',now),null);
 assert.deepEqual(R.readGame(x.scope,x.event,x.summary,'b',now).players.map(p=>p.id),['safe']);
});
