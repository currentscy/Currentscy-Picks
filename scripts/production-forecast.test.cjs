const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),P=require('../ai-core/production-forecast.js');
const challenger={winner:'B',rankScore:.9},p={winner:'A',rankScore:.7,eligible:true,productionBoardBaseline:challenger,ncaaDailyBaseline:challenger,soccerBoardBaseline:challenger,individualBoardBaseline:challenger};
test('production board does not select nested challengers',()=>{for(const s of ['nba','ncaab','nfl','ncaa','nhl','mlb','soccer','tennis','ufc'])assert.equal(P.forBoard(s,{g:p}).g,p);assert.deepEqual(P.forBoard('ufc',{g:{...p,eligible:false}}),{});assert.equal(P.forBoard('nba',null).g,undefined)});
test('frozen board matches exact fixture, side identity and pregame checkpoint',()=>{const g={id:'1',date:'2026-12-20T00:00Z',competitors:[{homeAway:'away',team:{id:'a'}},{homeAway:'home',team:{id:'b'}}]},e={id:g.id,date:g.date,game:g,capturedAt:'2026-12-19T00:00Z',forecast:p},now=Date.parse('2026-12-19T10:00Z');assert.equal(P.frozen(e,g,now).winner,'A');assert.equal(P.frozen({...e,capturedAt:g.date},g,now),null);assert.equal(P.frozen(e,{...g,id:'2'},now),null);assert.equal(P.frozen(e,{...g,competitors:[{homeAway:'home',team:{id:'a'}},{homeAway:'away',team:{id:'b'}}]},now),null)});
test('both publishers consume the active engine and preserve pinned boards',()=>{const d=fs.readFileSync('scripts/daily-winners.cjs','utf8'),n=fs.readFileSync('scripts/ncaa-daily.cjs','utf8');assert.match(d,/ProductionForecast\.forBoard\(sport,predictionCache\[sport\]\)/);assert.match(n,/\.forBoard\('ncaa',cache\.ncaa\)/);assert.match(d,/board=pinned\?prior:/);assert.match(n,/board=pinned\?prior:/)});

test('all team boards reuse the first exact saved production checkpoint',()=>{const g={id:'g',date:'2026-12-20T00:00Z',competitors:[{homeAway:'away',team:{id:'a'}},{homeAway:'home',team:{id:'b'}}]},now=Date.parse('2026-12-19T10:00Z'),e={id:g.id,date:g.date,game:g,capturedAt:'2026-12-19T00:00Z',forecast:p};assert.equal(P.fromBoards([{entries:[{...e,date:'2026-12-21T00:00Z'}]},{entries:[e]}],g,now).winner,'A');assert.equal(P.fromBoards([{entries:[{...e,capturedAt:g.date}]}],g,now),null)});
test('tennis board rejects shadow, mismatched identities, dates, and winner labels',()=>{const g={id:'tennis/atp:1',date:'2026-12-20T00:00Z',competitors:[{team:{id:'a'}},{team:{id:'b'}}]},now=Date.parse('2026-12-19T10:00Z'),stamp=Date.parse(g.date),p={matchId:g.id,asOf:'2026-12-19T00:00Z',winner:0,target:{id:g.id,stamp,ids:['a','b'],names:['A','B']}},e={matchId:g.id,stamp,ids:['a','b'],winner:'A',model:p};assert.equal(P.tennisEntry(e,g,now),p);assert.equal(P.tennisEntry({...e,winner:'B'},g,now),null);assert.equal(P.tennisEntry({...e,model:{...p,competitionShadow:true}},g,now),null);assert.equal(P.tennisEntry(e,{...g,date:'2026-12-21T00:00Z'},now),null)});

test('retain distinct score trials and rich current evidence while keeping the original unchanged',()=>{const primary={winner:'A',awayScore:25,homeScore:20,modelVersion:'original'},pilot={...primary,awayScore:28,scorePilot:{baseline:{away:25,home:20},applied:{away:28,home:20}}},rich={...primary,nflIntelligence:{factors:[{label:'coverage'}]}};const rows=P.comparisons(primary,[{label:'same',forecast:{...primary}},{label:'pilot',forecast:pilot},{label:'duplicate',forecast:pilot},{label:'rich',forecast:rich}]);assert.deepEqual(rows.map(x=>x.label),['pilot','rich']);assert.equal(primary.awayScore,25)});
test('canonical release rejects mismatched competition, embedded fixture, future capture and extra competitors',()=>{
 const g={id:'g',date:'2026-12-20T00:00Z',competitors:[{homeAway:'away',team:{id:'a'}},{homeAway:'home',team:{id:'b'}}]},now=Date.parse('2026-12-19T10:00Z'),e={id:g.id,date:g.date,game:g,capturedAt:'2026-12-19T00:00Z',forecast:{...p,winnerId:'a'}};
 assert.ok(P.fromBoards([{scope:'nba',entries:[e]}],g,now,'nba'));
 assert.equal(P.fromBoards([{scope:'ncaab',entries:[e]}],g,now,'nba'),null);
 for(const delta of [{gameId:'other'},{winnerId:'other'},{capturedAt:'2026-12-19T01:00Z'},{kickoff:'2026-12-21T00:00Z'},{researchOnly:true},{marketComparison:{}}])assert.equal(P.frozen({...e,forecast:{...e.forecast,...delta}},g,now),null);
 assert.equal(P.frozen(e,{...g,competitors:[...g.competitors,g.competitors[0]]},now),null);
 assert.equal(P.eligible('ufc',{...p,eligible:false}),false);
});

test('all seven team sports share one exact forecast identity and authoritative board across display and capture',()=>{
 const A=require('./pick-audit.cjs'),now=Date.parse('2026-12-28T17:00:00Z'),g={id:'fixture',date:'2026-12-29T02:00Z',competitors:[{homeAway:'away',team:{id:'a',displayName:'A'}},{homeAway:'home',team:{id:'b',displayName:'B'}}]},raw={winner:'A',winnerId:'a',rankScore:.8,awayScore:3,homeScore:1};
 for(const scope of ['nba','ncaab','nfl','ncaa','nhl','mlb','soccer:eng.1']){
  const p=P.checkpoint(scope,g,raw,now),e={game:g,forecast:p,capturedAt:p.capturedAt},b={scope,entries:[e]},record=A.makeRecord(scope,g,p,p.capturedAt,'top'),live={...p,winner:'B',winnerId:'b'};
  assert.equal(record.productionFixture,P.fixtureKey(scope,g));assert.equal(P.resolve(scope,g,{boards:[b],current:live,now}).winner,'A');
  assert.equal(P.resolve(scope,g,{boards:[b],current:live,now,started:true}).winner,'A');
  assert.equal(P.archiveRows(scope,g,[record],now).length,1);
  const swapped={...g,competitors:g.competitors.map(c=>({...c,homeAway:c.homeAway==='away'?'home':'away'}))};
  assert.equal(P.resolve(scope,swapped,{boards:[b],current:live,now}),null);
  assert.equal(P.archiveRows(scope,swapped,[record],now).length,0);
  assert.equal(P.resolve('other',g,{boards:[b],current:live,now}),null);
  assert.equal(A.makeRecord(scope,g,{...p,shadowOnly:true},p.capturedAt),null);
  assert.equal(A.makeRecord(scope,swapped,p,p.capturedAt),null);
 }
});
test('NCAA legacy nested capture is found without recalculation, and new board validates the same record',()=>{
 const D=require('../ai-core/ncaa-daily.js'),now=Date.parse('2026-12-28T17:00:00Z'),g={id:'ncaa1',date:'2026-12-29T02:00Z',competitors:[{homeAway:'away',team:{id:'a',displayName:'A'}},{homeAway:'home',team:{id:'b',displayName:'B'}}]},raw={winner:'A',winnerId:'a',rankScore:.8,awayScore:30,homeScore:20,historySample:6},b=D.build([g],{[g.id]:raw},now);
 const legacy={...b,entries:b.entries.map(e=>({game:e.game,forecast:e.forecast}))};
 assert.ok(D.current(legacy,now));assert.equal(P.resolve('ncaa',g,{boards:[legacy],current:{...raw,awayScore:35},now}).awayScore,30);
 assert.equal(P.frozen({game:g,forecast:{...raw,capturedAt:g.date}},g,now,'ncaa'),null);
});
test('authoritative UFC public grade rejects shadow and ineligible models; boxing requires both source participant identities',()=>{
 const now=Date.parse('2026-12-28T17:00:00Z'),g={id:'mma/ufc:1',date:'2026-12-29T02:00Z',competitors:[{homeAway:'away',team:{id:'a'}},{homeAway:'home',team:{id:'b'}}]},p={winner:'A',winnerId:'a',rankScore:.8,eligible:true};
 const e={game:g,forecast:P.checkpoint('ufc',g,p,now)};
 assert.equal(P.resolve('ufc',g,{boards:[{entries:[e]}],now}).winner,'A');assert.equal(P.resolve('ufc',g,{current:{...p,eligible:false},now}),null);
 const f={verified:true,id:'f',start:Date.parse(g.date),rapidId:'r',ids:['a','b'],rapidIds:['x','y']},q={fixtureId:'f',rapidId:'r',start:f.start,ids:f.ids,rapidIds:f.rapidIds,asOf:new Date(now).toISOString(),winner:0};
 assert.equal(P.boxingEntry(q,f,now),q);assert.equal(P.boxingEntry({...q,rapidIds:['y','x']},f,now),null);assert.equal(P.boxingEntry(q,{...f,verified:false},now),null);assert.equal(P.boxingEntry({...q,researchOnly:true},f,now),null);
});
test('shared matchup identities do not merge distinct athletes who have the same name',()=>{
 const B=require('../dashboard/matchup-board.js'),g={competitors:[{homeAway:'away',team:{id:'a'}},{homeAway:'home',team:{id:'b'}}]};
 assert.deepEqual(P.playerIdentity(g,'123','a'),{playerId:'123',teamId:'a'});assert.equal(P.playerIdentity(g,'123','other'),null);
 const rows=B.merge([{id:'123',name:'Same Name',status:'Questionable'},{id:'456',name:'Same Name',status:'Out'}],[{name:'Same Name',status:'Out'}]);
 assert.equal(rows.find(r=>r.id==='123').status,'Questionable');assert.equal(rows.find(r=>r.id==='456').status,'Out');
});
test('tennis daily board and game authority both retain the first supported forecast, never a later shadow or higher ranked version',()=>{
 const D=require('../ai-core/tennis-daily.js'),M=require('../ai-core/tennis.js'),now=Date.parse('2026-12-28T17:00:00Z'),target={id:'tennis/atp:1',stamp:now+3600000,ids:['a','b'],names:['Alpha','Beta']},old={matchId:target.id,target,asOf:new Date(now-1000).toISOString(),winner:0,score:.3,coverage:80,summaries:[{n:15},{n:15}]},late={...old,asOf:new Date(now).toISOString(),winner:1,score:.8},shadow={...old,asOf:new Date(now-2000).toISOString(),shadowOnly:true,winner:1};
 assert.equal(D.build([late,old,shadow],now).entries[0].model,old);assert.equal(M.authoritativeForecast([late,old,shadow],target,now,false),old);
 const unranked={...old,coverage:10};assert.equal(D.build([late,unranked],now).entries.length,0);
 const conflicting={...old,target:{...target,ids:['a','c'],names:['Alpha','Gamma']}};assert.equal(D.build([old,conflicting],now).entries.length,0);
});

test('schedule merge retains an exact verified final but does not apply it to another participant sharing the event ID',()=>{
 const html=fs.readFileSync('index.html','utf8'),a=html.indexOf('function mergeDailySchedule('),b=html.indexOf('// ESPN tennis line scores',a);
 const merge=new Function('window','isCompletedGame',html.slice(a,b)+';return mergeDailySchedule')({CurrentscyProductionForecast:P},g=>g.completed);
 const g={id:'one',date:'2026-12-28T18:00Z',completed:true,competitors:[{homeAway:'away',team:{id:'a'}},{homeAway:'home',team:{id:'b'}}]};
 assert.equal(merge([g],[{...g,completed:false}])[0].completed,true);
 const changed={...g,completed:false,competitors:[g.competitors[0],{homeAway:'home',team:{id:'c'}}]};assert.equal(merge([g],[changed])[0],changed);
});

test('universal fixture matrix: every registered soccer competition shares the exact production, archive, form and tactical boundaries',()=>{
 const R=require('../dashboard/soccer-competition-registry.js'),T=require('../ai-core/tactical-intelligence.js'),F=require('../ai-core/form-integrity-v69.js'),A=require('./pick-audit.cjs'),now=Date.parse('2026-12-28T17:00:00Z'),date='2026-12-29T02:00Z',cs=[{homeAway:'away',team:{id:'a',displayName:'A'}},{homeAway:'home',team:{id:'b',displayName:'B'}}],p={winner:'A',winnerId:'a',rankScore:.7,awayScore:2,homeScore:1,soccerIntelligence:{awayXg:2.1,homeXg:1,awayWin:.7,homeWin:.17,draw:.13},analysisRevision:P.ANALYSIS_REVISION};
 assert.ok(R.candidates.length>=100);
 for(const {id} of R.candidates){
  const g={id:'g',date,sourcePath:'soccer/'+id,competitors:cs},scope='soccer:'+id;
  const captured=P.checkpoint(scope,g,p,now);assert.ok(captured,id);assert.equal(T.route(scope),g.sourcePath,id);assert.equal(P.fixtureKey('soccer:all',g),P.fixtureKey(scope,g),id);
  assert.equal(P.fixtureKey('soccer:other.1',g),null);
  const row=A.makeRecord(scope,g,captured,now,'analysis',null,P.ANALYSIS_REVISION);
  assert.ok(row,id);assert.deepEqual(row.soccerIntelligence,p.soccerIntelligence);assert.equal(P.archiveRows(scope,g,[row],now,['analysis']).length,1);
  assert.equal(P.archiveRows(scope,g,[row],now).length,0);assert.equal(P.currentAnalysis(scope,g,captured,Date.parse(date)),null);
  const board={scope,entries:[{game:g,forecast:{...captured,awayScore:1},capturedAt:captured.capturedAt}]};
  assert.equal(P.resolve(scope,g,{boards:[board],current:captured,now}).awayScore,1);
  assert.equal(F.soccerView({...captured}).scorelineTotal,3);
 }
});
test('shared score-response uses actual scoreboards in every team sport, rejects wrong routes and missing checkpoints',()=>{
 const T=require('../ai-core/tactical-intelligence.js'),now=Date.parse('2026-12-28T17:00:00Z'),date='2026-12-29T02:00Z',segments={nfl:4,ncaa:4,nba:4,ncaab:2,nhl:3,mlb:9,'soccer:eng.4':2,'soccer:fifa.world':2};
 for(const [scope,n] of Object.entries(segments)){
  const status={type:{completed:true,name:'STATUS_FINAL'}},start='2026-12-25T01:00Z';
  const e={id:'old',date:start,status,competitions:[{id:'old',date:start,status,competitors:['away','home'].map((homeAway,i)=>({homeAway,team:{id:i?'b':'a'},score:String((i?1:2)*n),linescores:Array.from({length:n},()=>({value:i?1:2}))}))}]};
  const source=T.BASE+T.route(scope)+'/scoreboard',r=T.scoreboardFlow(scope,e,source,now);assert.ok(r,scope);
  assert.equal(T.scoreboardFlow(scope,e,T.BASE+'wrong/scoreboard',now),null,scope);
  const g={scope,gameId:'g',kickoff:date,sides:[{side:'away',id:'a'},{side:'home',id:'c'}]},rows=Array.from({length:5},(_,i)=>({...r,id:'old'+i,kickoff:new Date(Date.parse(start)-i*86400000).toISOString()}));
  const q=T.flowProfile(g,rows,now);assert.equal(q.sides.away.windows[5].sample,5,scope);assert.equal(q.coachIdentityVerified,false);assert.equal(q.sides.home,undefined);
 }
});

test('shared NBA and NCAA basketball scoring keeps legacy replay and applies final-score tie rule only to live scopes',()=>{
 const M=require('../ai-core/production-learning.js'),x={as:100,aa:100,hs:100,ha:100,venueA:.1,venueH:.2,restA:0,strengthA:0,strengthH:0,scale:12};
 assert.equal(M.predict(x).side,null);
 for(const sport of ['nba','ncaab']){const p=M.predict(x,1,null,sport);assert.equal(p.side,'home');assert.equal(p.homeScore,101);assert.equal(p.awayScore,100);assert.equal(M.predict({...x,venueH:.1},1,null,sport).side,null)}
 assert.equal(M.predict(x,1,null,'nhl').side,null);
});
