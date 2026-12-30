const test=require('node:test'),assert=require('node:assert/strict'),T=require('../ai-core/tactical-intelligence.js');
const now=Date.parse('2026-12-05T18:00Z'),DAY=86400000,kick='2026-12-06T18:00:00Z',g={scope:'nba',gameId:'g',eventId:'g',kickoff:kick,sides:[{id:'a',name:'A',side:'away'},{id:'h',name:'H',side:'home'}]},p={...g,id:'p',kind:'matchup',capturedAt:new Date(now-1000).toISOString(),winnerId:'a',winner:'A',modelVersion:'old',rankScore:.8};
function summary(g,final=true){return {header:{competitions:[{id:g.eventId,date:g.kickoff,status:{type:{completed:final,name:final?'STATUS_FINAL':'STATUS_SCHEDULED'}},competitors:g.sides.map(x=>({team:{id:x.id},homeAway:x.side,score:'100'}))}]},boxscore:{teams:g.sides.map(x=>({team:{id:x.id},statistics:[{name:'fieldGoalsMade-fieldGoalsAttempted',displayValue:'40-80'},{name:'threePointFieldGoalsMade-threePointFieldGoalsAttempted',displayValue:'10-30'},{name:'freeThrowsMade-freeThrowsAttempted',displayValue:'10-12'},{name:'offensiveRebounds',displayValue:'10'},{name:'turnovers',displayValue:'12'}]}))}}}
test('all 18 competition routes, nine sports, native basketball metrics',()=>{assert.equal(T.scopes.length,18);assert.equal(new Set(T.scopes.map(s=>s.split(':')[0])).size,9);const x=T.stats('nba',summary(g).boxscore.teams[0],100);assert.equal(x.efg,45/80);assert.equal(x.pace,80+.44*12-10+12);assert.equal(x.ortg,10000/x.pace)});
test('historical summary rejects wrong game, wrong participants and future or nonfinal',()=>{const old={...g,gameId:'1',eventId:'1',kickoff:new Date(now-DAY).toISOString()};assert.ok(T.historical(old,summary(old),now));assert.equal(T.historical(old,summary(g),now),null);assert.equal(T.historical(old,summary(old,false),now),null);assert.equal(T.historical(g,summary(g),now),null);assert.equal(T.historical(old,summary({...old,sides:[{id:'z',side:'away'},old.sides[1]]}),now),null)});
const hist=[];for(const [side,id] of [['away','a'],['home','h']])for(let i=0;i<4;i++){const key=id+i,other='o'+key;hist.push({scope:'nba',id:key,kickoff:new Date(now-(i+2)*DAY).toISOString(),observedAt:new Date(now-1000).toISOString(),ids:[id,other],source:T.BASE+'basketball/nba/summary?event='+key,values:{[id]:{efg:id==='a'?.65:.4,ortg:id==='a'?120:90,pace:100,to:10},[other]:{efg:id==='a'?.4:.65,ortg:id==='a'?90:120,pace:98,to:12}}})}
test('paired observed samples, distinct domains and no neutral pace vote',()=>{const x=T.build(g,p,hist,null,null,now);assert.equal(x.challenger.winnerId,'a');assert.equal(x.metrics.find(y=>y.key==='pace').edge,null);assert.equal(x.metrics.find(y=>y.key==='efg').sample[0],4);assert.equal(x.productionChanged,false);assert.equal(T.build(g,p,hist.slice(0,2),null,null,now).challenger,null)});
test('no postkickoff capture and missing data remains missing',()=>{assert.equal(T.build(g,p,hist,null,null,Date.parse(kick)),null);const x=T.build(g,p,[],null,null,now);assert.equal(x.metrics.length,0);assert.equal(x.challenger,null);assert.ok(x.missing.includes('Complete source-reported starting personnel'));assert.equal(T.build(g,{...p,capturedAt:kick},hist,null,null,now).baseline,null)});
test('reported injuries require exact fixture; empty report not clean bill of health',()=>{const s=summary(g,false);s.injuries=[{team:{id:'a'},injuries:[{athlete:{id:'1',displayName:'Player'},status:'Out'}]}];const x=T.personnel(g,s,now);assert.equal(x.sides.away.injuries[0].status,'Out');assert.equal(x.sides.home.injuryReportPresent,false);assert.equal(T.personnel(g,summary({...g,eventId:'other'},false),now).status,'unavailable')});
test('native individual feature identity and independent player archive',()=>{const tg={...g,scope:'tennis:atp',gameId:'tennis/atp:1'},tp={...p,scope:'tennis',sourcePath:'tennis/atp',gameId:tg.gameId,tacticalInputs:{ids:['a','h'],source:'ESPN tennis historical model',factors:[{label:'Court surface',weight:20,value:.2},{label:'Serve and return',weight:25,value:.4}]}};assert.equal(T.build(tg,tp,[],null,null,now).challenger.winnerId,'a');assert.equal(T.build(tg,{...tp,tacticalInputs:{...tp.tacticalInputs,ids:['h','a']}},[],null,null,now).challenger,null);assert.equal(T.playerContext({...g,scope:'nfl'},{sport:'nfl',gameId:'wrong'},now),null)});
test('prospective challenger settlement checks archive, official route and replays exact edge',()=>{const x=T.build(g,p,hist,null,null,now),r={id:'p',status:'hit',actualWinnerId:'a',observedAt:'2026-12-06T23:00Z',source:T.BASE+'basketball/nba/scoreboard'},later=now+2*DAY;assert.equal(T.grade(x,p,r,later).challengerHit,1);assert.equal(T.grade(x,p,{...r,source:T.BASE+'basketball/mens-college-basketball/scoreboard'},later),null);assert.equal(T.grade({...x,challenger:{...x.challenger,edge:1}},p,r,later),null)});

test('advanced NFL timestamp may follow initial collection but cannot follow capture or kickoff',()=>{const ng={...g,scope:'nfl'},ev={gameId:g.gameId,kickoff:kick,awayId:'a',homeId:'h',observedAt:new Date(now-10000).toISOString(),advanced:{observedAt:new Date(now-5000).toISOString(),metrics:{away:{epaPlay:{for:.2,against:.1,n:5}},home:{epaPlay:{for:.05,against:.2,n:5}}}}};assert.ok(T.build(ng,null,[],null,null,now,ev).metrics.some(x=>x.key==='epaPlay'));assert.equal(T.build(ng,null,[],null,null,now,{...ev,advanced:{...ev.advanced,observedAt:kick}}).metrics.length,0)});
test('tactical source conflicts are excluded independent of arrival order and incomplete fixture identity is rejected',()=>{
 const conflicting={...hist[0],values:{...hist[0].values,a:{...hist[0].values.a,efg:.01}}};
 const a=T.aggregate(g,[...hist,conflicting],now),b=T.aggregate(g,[conflicting,...hist],now);
 assert.deepEqual(a,b);assert.equal(a.away.efg.n,3);
 const x=T.build(g,{...p,sides:[p.sides[0]]},hist,null,null,now);assert.equal(x.baseline,null);
});

test('Phase 3 rejects contradictory fixture, box group, metric aliases and market inputs',()=>{
 const old={...g,gameId:'past',eventId:'past',kickoff:new Date(now-DAY).toISOString()},s=summary(old),c=s.header.competitions[0];
 assert.equal(T.historical(old,{...s,competitions:[{...c,status:{type:{completed:true,name:'STATUS_FORFEIT'}}}]},now),null);
 assert.equal(T.historical(old,{...s,boxscore:{teams:[...s.boxscore.teams,s.boxscore.teams[0]]}},now),null);
 const t=s.boxscore.teams[0];t.statistics.push({name:'fieldGoalsMadeFieldGoalsAttempted',displayValue:'30-80'});assert.equal(T.stats('nba',t,100).efg,undefined);
 const tg={...g,scope:'tennis:atp',gameId:'tennis/atp:1'},tp={...p,scope:'tennis',sourcePath:'tennis/atp',gameId:tg.gameId,tacticalInputs:{ids:['a','h'],source:'Archived ESPN tennis model inputs',factors:[{label:'Kalshi price',weight:40,value:1},{label:'Serve and return',weight:20,value:.2},{label:'Serve and return',weight:20,value:-.2}]}};
 assert.deepEqual(T.native(tg,tp,now),[]);
});

test('Phase 3 add-on: exact score checkpoints across team sports, including absence and conflicting sources',()=>{
 const make=(a,h)=>({status:{type:{completed:true,name:'STATUS_FINAL'}},competitors:[{homeAway:'away',team:{id:'a'},score:String(a.reduce((n,v)=>n+v,0)),linescores:a.map(value=>({value}))},{homeAway:'home',team:{id:'h'},score:String(h.reduce((n,v)=>n+v,0)),linescores:h.map(value=>({value}))}]});
 for(const [sp,a,h] of [['nfl',[7,7,0,3],[0,3,7,0]],['ncaa',[7,7,0,3],[0,3,7,0]],['nba',[30,30,20,20],[20,20,30,25]],['ncaab',[45,40],[30,40]],['nhl',[2,1,0],[0,0,2]],['mlb',[0,1,1,2,1,0,0,0,0],[0,0,0,0,0,1,1,0,0]],['soccer:epl',[1,0],[0,0]]]){
  const c=make(a,h),f=T.scoreFlow(sp,c);assert.ok(f,sp);assert.equal(T.flowFor(sp,f,'a').state,'leading',sp);assert.equal(T.flowFor(sp,f,'h').state,'trailing',sp);
  assert.equal(T.scoreFlow(sp,{...c,competitors:c.competitors.map((x,i)=>i?x:{...x,score:'999'})}),null);
 }
 const c=make([30,30,20,20],[20,20,30,25]),flow=T.scoreFlow('nba',c),rows=Array.from({length:10},(_,i)=>({scope:'nba',id:'flow'+i,kickoff:new Date(now-(i+1)*DAY).toISOString(),observedAt:new Date(now).toISOString(),ids:['a','h'],source:T.BASE+'basketball/nba/summary?event=flow'+i,flow}));
 const profiles=T.flowProfile(g,rows,now);assert.equal(profiles.sides.away.windows[10].leadProtection.wins,10);assert.equal(profiles.sides.home.windows[3].deficitRecovery.wins,0);assert.equal(profiles.coachIdentityVerified,false);
 const conflict={...rows[0],flow:{...flow,checkpointMargin:0}};assert.equal(T.flowProfile(g,[...rows,conflict],now).sides.away.windows[10],undefined);
 assert.equal(T.scoreFlow('nhl',{...make([1,1,0,0,1],[0,1,1,0,0]),status:{type:{completed:true,detail:'Final/SO'}}}),null);
});

test('Phase 3 add-on: matched opportunity scenarios and secondary player evidence change the active replay, not market data',()=>{
 const H=require('../dashboard/matchup-history.js'),I=require('../ai-core/player-intelligence-v647.js'),P=require('../dashboard/matchup-parlays.js');
 const f={id:'g',date:kick},side={id:'a',opponentId:'h'},player={id:'p',name:'Secondary',position:'F'};
 const makeRows=(id,other)=>Array.from({length:10},(_,i)=>{
  const state=[14,0,-14,14,0,-14,14,0,-14,14][i],margin=id==='a'?state:-state,low=i%2===0,shots=low?20:34,secondary=low?17:11;
  const roster=[{id:'primary',name:'Primary',position:'G',stats:{minutes:30,fga:shots,threeAtt:5,pts:30,reb:2,ast:5}},{...player,stats:{minutes:30,fga:secondary,threeAtt:4,pts:secondary+8,reb:5,ast:4}},...Array.from({length:6},(_,j)=>({id:'other'+j,name:'Other'+j,position:j===0?'G':'F',stats:{minutes:30,fga:8,threeAtt:2,pts:12,reb:4,ast:3}}))];
  return {scope:'nba',gameId:id+i,teamId:id,opponentId:other+i,date:new Date(now-(i+1)*DAY).toISOString(),source:T.BASE+'basketball/nba/summary?event='+id+i,observedAt:new Date(now-1000).toISOString(),players:roster,flow:{policy:'verified-score-flow-v1',checkpoint:2,awayId:id,homeId:other+i,firstMargin:margin,checkpointMargin:margin,finalMargin:margin},defenseShares:{fga:{total:90,groups:{G:.12,F:.88}}}};
 });
 const history=new Map([['a',makeRows('a','x')],['h',makeRows('h','y')]]),binding={sport:'nba',gameId:'g',date:kick,teamId:'a',opponentId:'h',playerId:'p',metric:'pts',roleEvidence:{stable:true}},e=H.scenarioProfile('nba',f,side,player,'pts',history,now,{verified:true}),q=H.scenarioAdjustments(e,binding,now);
 assert.ok(q?.mix);assert.equal(q.mix.reduce((n,s)=>n+s.ownCount,0),10);assert.ok(q.secondary>0);assert.ok(Math.abs(q.mix.reduce((n,s)=>n+s.probability,0)-1)<1e-8);
 assert.equal(H.scenarioProfile('nba',f,side,player,'pts',history,now,{verified:false}),null);
 assert.equal(H.scenarioProfile('nba',f,side,player,'pts',history,now,{verified:true,reports:[{id:'primary',status:'Out'}]}).secondary,null);
 assert.equal(H.scenarioAdjustments(e,{...binding,playerId:'p2'},now),null);
 assert.equal(H.scenarioAdjustments(e,{...binding,roleEvidence:{stable:false}},now),null);
 assert.equal(H.scenarioAdjustments({...e,observedAt:kick},binding,now),null);
 assert.equal(H.scenarioAdjustments({...e,scenarios:{...e.scenarios,opponentEvents:e.scenarios.opponentEvents.map((x,i)=>i?'z'+i:e.scenarios.states.find(s=>s.events.length).events[0])},secondary:null},binding,now),null);
 const values=history.get('a').map(r=>r.players[1].stats.pts),datedValues=history.get('a').map((r,i)=>({gameId:r.gameId,date:r.date,value:values[i]}));
 const p={...binding,position:'F',threshold:19,direction:'over',tacticalScenario:e,matchupInputs:{values,datedValues,workloads:Array(10).fill(30),opponentGames:10,opponentAllowed:100,opponentBaseline:100,available:true,margin:0}};
 const c=P.evaluate(p,'nba',false,now);assert.ok(c?.tacticalScenario?.mix);assert.ok(c.projectedMean>P.evaluate({...p,tacticalScenario:null},'nba',false,now).projectedMean);
 const x=I.fromCandidate('nba',{...p,context:c},now),old=I.fromCandidate('nba',{...p,context:{...c,tacticalScenario:null}},now);
 assert.equal(x.method,'bounded-context-tactical-v1');assert.ok(I.ladderValid(x));assert.notEqual(x.method,old.method);
 assert.deepEqual(I.fromCandidate('nba',{...p,quote:{price:.99},context:c},now),x);
 assert.equal(I.fromCandidate('nba',{...p,context:{...c,tacticalScenario:{...c.tacticalScenario,evidence:{...e,playerId:'wrong'}}}},now).method,'bounded-context-replay');
 const a={...p,context:{tacticalScenario:{evidence:e,mix:q.mix.map((s,i)=>({...s,hitRate:i===0?1:0}))}}},b={...a,playerId:'p2',context:{tacticalScenario:{evidence:{...e,playerId:'p2'},mix:q.mix.map((s,i)=>({...s,hitRate:i===2?1:0}))}}};assert.match(P.conflict(a,b),/Contradictory/);
 assert.equal(P.conflict(a,{...b,gameId:'other',matchupInputs:{...b.matchupInputs,datedValues:[]}}),null);
});

test('Phase 3 add-on: production team cards consume freshly regenerated shared histories without fetching them again',()=>{
 const make=(id,other)=>Array.from({length:10},(_,i)=>({scope:'nba',gameId:id+i,teamId:id,opponentId:other+i,date:new Date(now-(i+1)*DAY).toISOString(),source:T.BASE+'basketball/nba/summary?event='+id+i,observedAt:new Date(now-2000).toISOString(),flow:{policy:'verified-score-flow-v1',checkpoint:2,awayId:id,homeId:other+i,firstMargin:i%2===0?5:-5,checkpointMargin:i%2===0?15:-15,finalMargin:i%2===0?8:-8}}));
 const data={schemaVersion:1,sport:'nba',gameId:g.gameId,kickoff:kick,awayId:'a',homeId:'h',generatedAt:new Date(now-1000).toISOString(),teams:[{id:'a',games:make('a','x')},{id:'h',games:make('h','y')}]};
 const x=T.build(g,p,[],summary(g,false),null,now,null,data);
 assert.equal(x.scoreResponse.sides.away.windows[10].sample,10);
 assert.equal(x.scoreResponse.scenarioProbabilities.states.reduce((n,s)=>n+s.probability,0),1);
 assert.equal(x.scoreResponse.scenarioProbabilities.calibrated,false);
 assert.equal(T.sharedFlowRows(g,{...data,homeId:'wrong'},now).length,0);
 assert.equal(T.sharedFlowRows(g,{...data,generatedAt:kick},now).length,0);
 const c=summary(g).header.competitions[0];c.competitors[0].score="101";const plays=[{period:{number:1},clock:{displayValue:'0:00'},type:{text:'End of 1st Quarter'},awayScore:28,homeScore:21},{period:{number:2},clock:{displayValue:'0:00'},type:{text:'End of 2nd Quarter'},awayScore:52,homeScore:43},{period:{number:4},clock:{displayValue:'0:00'},type:{text:'End of Game'},awayScore:101,homeScore:100}];
 assert.equal(T.scoreFlow('nba',c,plays).checkpointMargin,9);
 assert.equal(T.scoreFlow('nba',c,plays.slice(0,2)),null);
 assert.equal(T.scoreFlow('nba',c,[...plays,{...plays[0],awayScore:29}]),null);
});

test('one starter cannot represent both teams or fill a soccer XI twice',()=>{
 for(const [scope,count] of [['nba',5],['ncaab',5],['soccer:esp.1',11],['nhl',6],['mlb',9],['nfl',22],['ncaa',22]]){
  const fixture={...g,scope},s=summary(fixture,false);
  s.rosters=g.sides.map(t=>({team:{id:t.id},roster:Array.from({length:count},(_,i)=>({athlete:{id:t.id+i,displayName:'Player '+i},starter:true}))}));
  assert.equal(T.personnel(fixture,s,now).sides.home.reportedStarters.length,count,scope);
  s.rosters[1].roster[0]=s.rosters[0].roster[0];
  const packet=T.build(fixture,null,[],s,null,now);
  assert.equal(packet.personnel.sides.home.reportedStarters.length,0,scope);
  assert.ok(packet.missing.includes('Complete source-reported starting personnel'),scope);
  if(scope.startsWith('soccer:')){
   s.rosters[1].roster[0]=s.rosters[1].roster[1];
   assert.equal(T.personnel(fixture,s,now).sides.home.reportedStarters.length,0);
  }
 }
});
test('player matchups retain identity and reject switched teams, fixtures and tip times',()=>{
 const a={playerId:'8',teamId:'a',name:'Same Name',gameId:g.gameId,date:kick};
 const board={sport:'nba',gameId:g.gameId,kickoff:kick,capturedAt:p.capturedAt,awayId:'a',homeId:'h',personnelVerified:true};
 const players=(...legs)=>T.playerContext(g,{...board,legs},now);
 assert.equal(players(a).legs[0].playerId,'8');assert.equal(players(a).legs[0].teamId,'a');
 assert.equal(players(a,{...a,teamId:'h'}),null);
 for(const wrong of [{gameId:'other'},{date:p.capturedAt},{teamId:'invalid'}])assert.equal(players({...a,...wrong}),null);
});
test('soccer tactical supplements cannot cross leagues or share a starting player',()=>{
 const fixture={...g,scope:'soccer:esp.1'},xi=prefix=>({players:Array.from({length:11},(_,i)=>({id:prefix+i,name:'P'+i}))});
 const ev={gameId:g.gameId,kickoff:kick,awayId:'a',homeId:'h',league:'esp.1',observedAt:p.capturedAt,lineups:{away:xi('a'),home:xi('h')}};
 const packet=e=>T.build(fixture,null,[],null,null,now,e);
 assert.equal(packet(ev).sourceLineups.away.players.length,11);
 assert.equal(packet({...ev,league:'eng.1'}).sourceLineups,null);
 ev.lineups.home.players[0]=ev.lineups.away.players[0];assert.equal(packet(ev).sourceLineups,null);
});


test('Solihull–Forest Green source placeholders cannot become tactical evidence; measured zeros survive',()=>{
 const E=require('../dashboard/soccer-evidence.js'),T=require('../ai-core/tactical-intelligence.js');
 // Dec 29 fixture 401889119: scoreboard displayed both possession, shots, shots on target and corners as zero
 // even though the summary confirmed 6–0 and omitted the team-statistics arrays.
 const fields=['possessionPct','totalShots','shotsOnTarget','wonCorners','foulsCommitted'];
 const ids=['13061','282'],kick='2026-12-29T19:00:00Z',observed='2026-12-30T00:00:00Z',future='2027-01-01T19:00:00Z';
 const fixture={id:'401889119',league:'eng.5',date:kick,competitors:ids.map((id,i)=>({team:{id,displayName:i?'Forest Green Rovers':'Solihull Moors'},homeAway:i?'home':'away',score:i?'6':'0'}))};
 const comp={...fixture,status:{type:{completed:true,name:'STATUS_FULL_TIME'}}};
 const make=stats=>({header:{league:{slug:'eng.5'},competitions:[comp]},boxscore:{teams:ids.map(id=>({team:{id},...(stats?{statistics:fields.map(name=>({name,displayValue:'0'}))}:{})}))}});
 for(const summary of [make(false),make(true)]){
  const row=E.historical(summary,fixture,ids[0],observed,future);
  assert.ok(row);assert.equal(row.stats.shots,null);assert.equal(row.stats.possession,null);assert.equal(row.against.sot,null);
  const historic=T.historical({scope:'soccer:eng.5',gameId:fixture.id,eventId:fixture.id,kickoff:kick,sides:ids.map((id,i)=>({id,side:i?'home':'away'}))},summary,Date.parse(observed));
  assert.ok(historic);assert.deepEqual(historic.values,{[ids[0]]:{},[ids[1]]:{}});
 }
 const bad={possession:0,shots:0,sot:0,corners:0,xg:0};
 assert.deepEqual(E.aggregate([1,2,3].map(i=>({gameId:String(i),stats:bad,against:bad}))),{});
 const pair=E.validatePair({possession:40,shots:0,sot:0,corners:0},{possession:60,shots:7,sot:3,corners:0});
 assert.equal(pair.own.shots,0);assert.equal(pair.own.corners,0);assert.equal(pair.opp.sot,3);
 const history={away:Object.fromEntries(Object.keys(bad).map(k=>[k,{for:0,against:0,n:3}])),home:Object.fromEntries(Object.keys(bad).map(k=>[k,{for:0,against:0,n:3}]))};
 assert.deepEqual(E.cleanHistory(history),{away:{},home:{}});
 const nextFixture={...fixture,id:'next',date:future};
 const html=E.render(nextFixture,null,{gameId:'next',kickoff:future,awayId:ids[0],homeId:ids[1],observedAt:observed,history});
 assert.match(html,/Unavailable: no verified paired historical tactical measurements/);
 assert.doesNotMatch(html,/Even at shown precision|>0\.0</);
});
test('invalid archived soccer placeholders do not enter the challenger or production xG blend',()=>{
 const E=require('../dashboard/soccer-evidence.js'),T=require('../ai-core/tactical-intelligence.js'),H=require('../ai-core/soccer-hybrid.js');
 const ids=['1','2'],now=Date.parse('2026-12-29T12:00:00Z'),kick='2026-12-30T19:00:00Z';
 const fixture={scope:'soccer:eng.5',gameId:'next',kickoff:kick,sides:ids.map((id,i)=>({id,side:i?'home':'away'}))};
 const z={poss:0,shots:0,sot:0,corners:0,xg:0};
 const rows=[1,2,3].map(i=>({id:String(i),scope:fixture.scope,kickoff:new Date(now-(i+1)*86400000).toISOString(),observedAt:new Date(now-i*86400000).toISOString(),ids,source:T.BASE+'soccer/eng.5/summary?event='+i,values:{'1':z,'2':z}}));
 assert.deepEqual(T.compare(fixture,rows,now),[]);
 const history={away:{possession:{for:0,against:0,n:3},shots:{for:0,against:0,n:3},sot:{for:0,against:0,n:3},xg:{for:0,against:0,n:3}},home:{possession:{for:0,against:0,n:3},shots:{for:0,against:0,n:3},sot:{for:0,against:0,n:3},xg:{for:0,against:0,n:3}}};
 const base={away:.3,home:.5,draw:.2,awayXg:1,homeXg:1.5,side:'home',awayScore:1,homeScore:2};
 const result=H.blend(base,{distribution:()=>{throw Error('placeholder xG must not be evaluated')}},{},null,{history},null,now,'eng.5');
 assert.ok(!result.hybrid?.parts?.some(x=>x.name==='offenseDefense'));
 assert.deepEqual(E.cleanHistory(history),{away:{},home:{}});
});
