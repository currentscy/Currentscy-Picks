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
 const hockey={...x,as:3,aa:3,hs:3,ha:3,scale:2};
 assert.equal(M.predict(hockey).side,null);
 assert.deepEqual([M.predict(hockey,1,null,'nhl').awayScore,M.predict(hockey,1,null,'nhl').homeScore],[3,4]);
 assert.deepEqual([M.predict({...hockey,venueA:.2,venueH:.1},1,null,'nhl').awayScore,M.predict({...hockey,venueA:.2,venueH:.1},1,null,'nhl').homeScore],[4,3]);
 assert.equal(M.predict({...hockey,venueH:.1},1,null,'nhl').side,null);
});

test('game script is bound to the same exact fixture, winner and score',()=>{
 const g={id:'g',date:'2027-01-01T01:15:00Z',competitors:[{homeAway:'away',team:{id:'a',displayName:'Away Team'}},{homeAway:'home',team:{id:'h',displayName:'Home Team'}}]},p={winner:'Home Team',winnerId:'h',awayScore:24,homeScore:25},s=P.scoreScript('nfl',g,p),now=Date.parse('2026-12-31T20:00Z');
 assert.equal(s.score.margin,-1);assert.equal(s.score.total,49);assert.equal(s.winnerSide,'home');assert.ok(P.scriptMatches(s,P.scoreScript('nfl',g,p)));assert.equal(P.scoreScript('nfl',g,{...p,winnerId:'a'}),null);assert.equal(P.scoreScript('nfl',g,{...p,gameId:'other'}),null);assert.equal(P.scoreScript('nfl',g,{...p,contextOnly:true}),null);assert.equal(P.scoreScript('nba',g,{awayScore:100,homeScore:100}),null);
 assert.ok(!P.scriptMatches(s,P.scoreScript('nfl',g,{...p,homeScore:26})));
 const S=require('../ai-core/sharp-money-v2.js'),cards=S.scriptTiers([],{script:s,now});assert.deepEqual(cards.tiers.map(t=>t.target),[10,5,3]);assert.ok(cards.tiers.every(t=>t.status==='insufficient-evidence'&&t.jointProbability===null));assert.ok(S.validScriptTiers(cards,s,now));assert.equal(S.validScriptTiers(cards,{...s,score:{...s.score,home:26}},now),false);
 assert.equal(S.scriptTiers([],{script:{...s,scope:'nhl'},now}),null);assert.equal(S.scriptTiers([],{script:s,now:Date.parse(g.date)}),null);
});

test('validated sports-only tier actually accepts compatible overs and unders, ignores market inputs, and rejects wrong score context',()=>{
 const I=require('../ai-core/player-intelligence-v647.js'),S=require('../ai-core/sharp-money-v2.js'),g={id:'g',date:'2027-01-01T01:15:00Z',competitors:[{homeAway:'away',team:{id:'a',displayName:'A'}},{homeAway:'home',team:{id:'h',displayName:'H'}}]},now=Date.parse('2026-12-31T20:00Z'),capturedAt=new Date(now).toISOString(),script=P.scoreScript('nba',g,{awayScore:101,homeScore:110}),base={sport:'nba',gameId:'g',teamId:'a',date:g.date,metric:'pts',line:10,hit:10,sample:10,context:{projectedMean:15},matchupInputs:{margin:-9},injuryVerified:true};
 const pool=Array.from({length:12},(_,i)=>({...base,playerId:'p'+i,name:'Player '+i,direction:i%2?'under':'over',context:{projectedMean:i%2?5:15}}));
 const forecastFor=p=>({version:I.VERSION,sport:'nba',gameId:'g',playerId:p.playerId,teamId:p.teamId,kickoff:g.date,capturedAt,metric:'pts',line:10,direction:p.direction,mode:'threshold',method:'bounded-context-replay',sample:10,availabilityVerified:true,roleStable:true,contextVerified:true,validationStatus:'prospectively evaluated model',enhancedProbability:.97,stressProbability:.93,baselineProbability:.85,estimatedEdge:.12,historicalInterval:[.75,1],baseline:{yes:p.direction==='over'?.85:.15,no:p.direction==='over'?.15:.85,push:0},enhanced:{yes:p.direction==='over'?.97:.03,no:p.direction==='over'?.03:.97,push:0},elite:{stars:3}});
 const group={through:capturedAt,n:100,hits:90,baselineBrier:.2,enhancedBrier:.1,baselineLogLoss:.5,enhancedLogLoss:.3,ece:.02},validation={version:I.VERSION,generatedAt:capturedAt,groups:Object.fromEntries(pool.map(p=>[I.groupKey(forecastFor(p)),group]))},opts={script,now,forecastFor,validation};
 const card=S.scriptTiers(pool,opts);assert.deepEqual(card.tiers.map(x=>x.legs.length),[10,5,3]);assert.ok(card.tiers.every(x=>x.status==='qualified'));assert.deepEqual(card.tiers.map(x=>x.reserves.length),[2,5,3]);assert.ok(card.tiers.every(x=>new Set([...x.legs,...x.reserves].map(p=>p.playerId)).size===x.legs.length+x.reserves.length));assert.ok(S.validScriptTiers(card,script,now));assert.ok(card.tiers[0].legs.some(p=>p.direction==='under'));assert.deepEqual(S.scriptTiers(pool.map(p=>({...p,quote:{ask:.99},market:{price:.01}})),opts),card);assert.ok(S.scriptTiers(pool.map(p=>({...p,matchupInputs:{margin:9}})),opts).tiers.every(t=>t.legs.length===0));assert.ok(S.scriptTiers(pool,{...opts,validation:null}).tiers.every(t=>t.legs.length===0));
 const independent=S.scriptRankedTiers(pool.map(p=>({...p,context:{projectedMean:p.direction==='over'?5:15}})),opts);assert.deepEqual(independent.tiers.map(t=>t.legs.length),[10,5,3]);assert.ok(S.validScriptTiers(independent,script,now));
});

test('NFL and NBA scheme narrative crosses own offense against the actual opposing defense; market and wrong fixture are ignored',()=>{
 const now=Date.parse('2026-12-31T22:00Z'),date='2027-01-01T01:15Z',capturedAt=new Date(now-1000).toISOString(),g={id:'tactical',date,competitors:[{homeAway:'away',team:{id:'a',displayName:'A'}},{homeAway:'home',team:{id:'h',displayName:'H'}}]},sides=[{side:'away',id:'a',name:'A'},{side:'home',id:'h',name:'H'}],metric=(key,away,home,awayAgainst,homeAgainst)=>({key,away,home,awayAgainst,homeAgainst,sample:[5,5]}),p={gameId:g.id,kickoff:date,capturedAt,sides,scope:'nfl',reportedQb:{away:{id:'q',name:'Named QB',depthStatus:'reported QB1',observedAt:capturedAt}},metrics:[metric('epaDropback',-.1,.2,.01,.13),metric('rush',4.1,3.9,3.3,4.6),metric('qbHitRate',.15,.16,.21,.13),metric('playActionRate',.29,.20,.17,.29)]},s=P.scoreScript('nfl',g,{awayScore:24,homeScore:25});
 const story=P.scenarioStory(s,p,[],now);assert.match(story[0],/more permissive run defense.*Named QB/);assert.match(story[1],/strong run front.*quick-developing throws/);assert.deepEqual(P.scenarioStory(s,{...p,gameId:'wrong'},[],now),[]);
 const defender={id:'d',name:'Verified Defender',availability:'not ruled out',status:'not listed',workload:{recentMeanShare:.8},front:{pressures:22,pressuresGames:10,sacks:6}},leg={playerId:'p',teamId:'h',metric:'passYds',defensivePersonnel:{binding:{gameId:g.id,playerId:'p',teamId:'h',opponentId:'a',metric:'passYds',kickoff:date},observedAt:capturedAt,evidenceObservedAt:capturedAt,rotation:[defender,{...defender,id:'out',name:'Unavailable',status:'Out',front:{...defender.front,pressures:40}}]}},board={sport:'nfl',gameId:g.id,kickoff:date,capturedAt,awayId:'a',homeId:'h',personnelVerified:true,legs:[leg]};
 const defenders=P.scriptDefenders(s,[board],p,now);assert.equal(defenders.home.name,'Verified Defender');assert.match(P.scenarioStory(s,p,[],now,defenders)[1],/Verified Defender.*22 recorded pressures, 6 sacks/);assert.deepEqual(P.scriptDefenders(s,[{...board,gameId:'other'}],p,now),{});assert.deepEqual(P.scriptDefenders(s,[board],{...p,personnel:{observedAt:capturedAt,sides:{away:{teamId:'a',injuries:[{id:'d',status:'Out'}]}}}},now),{});assert.ok(!P.scenarioStory(s,p,[],now).join(' ').includes('matching player model projects'));
 const notes=P.schemeScript(s,p,now);assert.match(notes[0],/Named QB.*-0.10 EPA\/dropback faces 0.13 allowed.*4.1 yards\/carry vs 4.6 allowed/);assert.match(notes[1],/under pressure.*21.0% generated/);
 assert.deepEqual(notes,P.schemeScript(s,{...p,market:{favorite:'H',price:.98}},now));assert.deepEqual(P.schemeScript(s,{...p,gameId:'other'},now),[]);assert.deepEqual(P.schemeScript(s,{...p,capturedAt:date},Date.parse(date)+1),[]);
 const nba=P.scoreScript('nba',g,{awayScore:106,homeScore:122}),nap={...p,scope:'nba',metrics:[metric('ortg',106,122,120,112),metric('efg',.51,.59,.57,.55),metric('three',34,44,45,35),metric('pace',103,94,102,96)]},n=P.schemeScript(nba,nap,now);
 assert.match(n[0],/106.0 vs H allows 112.0.*three-point accuracy 34.0% vs H allows 35.0%/);assert.match(n[1],/122.0 vs A allows 120.0/);assert.ok(!n.join(' ').includes('Named QB'));
});
test('compact player profile is bound to named player, team, score and chronological form, even when all qualified tier legs are empty',()=>{
 const now=Date.parse('2026-12-31T22:00Z'),date='2027-01-01T01:15Z',capturedAt=new Date(now).toISOString(),g={id:'game',date,competitors:[{homeAway:'away',team:{id:'a',displayName:'A'}},{homeAway:'home',team:{id:'h',displayName:'H'}}]},script=P.scoreScript('nba',g,{awayScore:106,homeScore:122});
 const player=(id,team,margin)=>({playerId:id,teamId:team,name:'Player '+id,metric:'pts',gameId:g.id,date,matchupInputs:{margin},context:{projectedMean:20}});
 const f=()=>({availabilityVerified:true,roleStable:true,contextVerified:true,sample:10,chronologicalForm:{windows:{5:{n:5,mean:21}}},distribution:{mean:18}}),pool=[player('a1','a',-16),player('h1','h',16),player('bad','h',-16)];
 const profile=P.captureScriptPlayers(pool,script,now,f),board={sport:'nba',gameId:g.id,kickoff:date,awayId:'a',homeId:'h',capturedAt,personnelVerified:true,scriptContext:script,legs:[],scriptPlayerProfiles:profile};
 assert.deepEqual(profile.rows.map(x=>x.playerId),['a1','h1']);assert.deepEqual(P.scriptPlayerRows(script,board,now).map(x=>[x.name,x.projected,x.mean,x.recent]),[['Player a1',20,18,21],['Player h1',20,18,21]]);
 assert.deepEqual(P.scriptPlayerRows({...script,score:{...script.score,home:123}},board,now),[]);assert.deepEqual(P.scriptPlayerRows(script,{...board,personnelVerified:false},now),[]);assert.deepEqual(P.captureScriptPlayers(pool.map(x=>({...x,quote:{ask:.99}})),script,now,f),profile);
});

test('ranked script groups preserve 10/5/3 from contextual estimates without pretending validation, and remain independent of catalog pricing',()=>{
 const Q=require('../dashboard/matchup-parlays.js'),S=require('../ai-core/sharp-money-v2.js'),now=Date.parse('2026-12-31T20:00Z'),date='2027-01-01T01:15:00Z',g={id:'ranked-game',date,competitors:[{homeAway:'away',team:{id:'a',displayName:'Away'}},{homeAway:'home',team:{id:'h',displayName:'Home'}}]},script=P.scoreScript('nfl',g,{awayScore:24,homeScore:25});
 const values=[58,54,48,60,52,57,49,45,50,60],datedValues=values.map((value,i)=>({value,workload:8,gameId:'old'+i,date:new Date(now-(i+1)*86400000).toISOString()}));
 const pool=Array.from({length:12},(_,i)=>({gameId:g.id,date,teamId:'a',playerId:'p'+i,name:'Player '+i,position:'WR',role:'WR1',metric:'recYds',threshold:45,direction:'over',hit:10,sample:10,recentHit:5,recentSample:5,injuryVerified:true,matchupInputs:{available:true,values,datedValues,workloads:Array(10).fill(8),opponentAllowed:i<6?170:110,opponentBaseline:140,opponentGames:10,margin:-1}}));
 const run=candidates=>Q.rank({sport:'nfl',gameId:g.id,candidates,scriptContext:script,now,sharpV2:true,qualityGate:true,conservativePolicy:true,sharpPolicy:true,dynamicPolicy:true}).scriptTiers;
 const result=run(pool);assert.equal(result.policy,S.RANKED_SCRIPT_POLICY);assert.deepEqual(result.tiers.map(x=>x.legs.length),[10,5,3]);assert.ok(result.tiers.every(x=>x.qualified===0&&x.jointProbability===null&&x.legs.every((p,i)=>p.validationStatus==='unvalidated estimate'&&p.basis.method!=='recency-only'&&(!i||x.legs[i-1].modelProbability>=p.modelProbability))));assert.ok(S.validScriptTiers(result,script,now));
 const legs=result.tiers[0].legs,high=legs.find(x=>x.playerId==='p0'),low=legs.find(x=>x.playerId==='p6');assert.ok(high&&low&&high.projectedMean>low.projectedMean&&high.modelProbability>low.modelProbability,'same historical average, different opponent context');
 assert.deepEqual(run(pool.map(p=>({...p,quote:{ask:.99},market:{price:.01}}))),result);
 // A threshold supported by the independently estimated distribution is not vetoed by the mean.
 const meanBelow=structuredClone(result);meanBelow.tiers[0].legs[0].projectedMean=1;assert.ok(S.validScriptTiers(meanBelow,script,now));
 const bad=structuredClone(result);bad.tiers[0].legs[0].basis.method='recency-only';assert.equal(S.validScriptTiers(bad,script,now),false);
 const expanded=pool.flatMap(p=>[p,{...p,threshold:40},{...p,threshold:35},{...p,threshold:80,direction:'under'}]);
 const extended=run(expanded);assert.ok(S.validScriptTiers(extended,script,now));assert.ok(extended.tiers[0].reserves.length>5);assert.ok(extended.displayLadder.length>0);assert.ok(extended.displayLadder.some(g=>g[3].includes('~')));const malformed=structuredClone(extended);malformed.displayLadder[0][3]='invalid';assert.equal(S.validScriptTiers(malformed,script,now),false);assert.ok(extended.tiers[0].reserves.some(p=>p.direction==='under'));assert.ok(extended.tiers[0].reserves.every(p=>p.replaceKeys.length>0));assert.deepEqual(run(expanded.map(p=>({...p,quote:{ask:.02},market:{price:.98}}))),extended);
 const L=require('./script-ladder-calibration.cjs'),M=require('./matchup-board.cjs'),I=require('../ai-core/player-intelligence-v647.js'),G=require('./matchup-grade-reconcile.cjs');
 const rank=Q.rank({sport:'nfl',gameId:g.id,candidates:expanded,scriptContext:script,now,sharpV2:true,qualityGate:true,conservativePolicy:true,sharpPolicy:true,dynamicPolicy:true});
 const board=M.archive('nfl',g,rank,now,{modelVersion:'matchup-sharp-money-v2',sportsOnly:true,personnelVerified:true,quotesAvailable:false,selectionValidation:'independent-selection-v1',intelligenceCandidates:expanded,intelligenceTeams:new Map(),scriptContext:script});
 const end=Date.parse(date)+4*3600000,when=new Date(end).toISOString(),selected=L.selections([board,board],end);assert.ok(selected.length>0);assert.equal(selected.length,new Set(selected.map(x=>x.group)).size);
 const actual=55,grades=G.scriptGradeRows(board).map(p=>({key:p.key,actual,status:(p.direction==='under'?actual<p.line:actual>=p.line)?'hit':'miss',marketSettlement:false,observedAt:when}));
 const grade={id:board.id,sport:'nfl',gameId:g.id,source:'https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event='+g.id,observedAt:when,scriptTierResults:grades};
 const scored=L.build([board,board],[grade,grade],end);assert.equal(scored.captures,selected.length);assert.equal(scored.settled,selected.length);assert.ok(Object.values(scored.groups).every(x=>x.calibration.state==='hold'));
 const tierScores=Object.values(scored.tierBoardScores.groups);assert.equal(tierScores.length,3);
 for(const t of board.scriptTiers.tiers){const z=tierScores.find(q=>q.tier===t.id),hits=t.legs.filter(p=>p.direction==='under'?actual<p.line:actual>=p.line).length;assert.equal(z.boards,1);assert.equal(z.target,t.target);assert.equal(z.legCount,t.legs.length);assert.equal(z.gradedLegs,t.legs.length);assert.equal(z.hitLegs,hits);assert.equal(z.perfectBoards,Number(t.legs.length>0&&hits===t.legs.length));}
 const unsupported=Object.values(L.build([board],[{...grade,source:'not-official'}],end).tierBoardScores.groups);assert.ok(unsupported.every(q=>q.gradedLegs===0&&q.perfectBoards===0));
 const selectedLeg=board.scriptTiers.tiers.flatMap(t=>t.legs)[0];const duplicate=Object.values(L.build([board],[{...grade,scriptTierResults:[...grades,grades.find(x=>x.key===selectedLeg.key)]}],end).tierBoardScores.groups);assert.equal(duplicate.reduce((n,q)=>n+q.gradedLegs,0),tierScores.reduce((n,q)=>n+q.gradedLegs,0)-1);

 assert.equal(L.build([board],[{...grade,source:'unverified'}],end).settled,0);assert.equal(L.build([board],[{...grade,scriptTierResults:grades.map(x=>({...x,marketSettlement:true}))}],end).settled,0);assert.equal(L.build([{...board,modelIncludesMarket:true}],[grade],end).captures,0);
 const first=selected[0],matching=G.scriptGradeRows(board).filter(p=>p.playerId===first.p.playerId&&p.metric===first.p.metric),remaining=grades.filter(q=>!matching.some(p=>p.key===q.key));assert.equal(L.grade(first,{...grade,scriptTierResults:remaining},end),null);assert.equal(L.grade(first,{...grade,scriptTierResults:[...grades,...grades.filter(q=>matching.some(p=>p.key===q.key))]},end),null);
 // A subsequent capture never substitutes for an ungraded first selection.
 const late={...board,id:'late',capturedAt:new Date(now+1000).toISOString(),scriptTiers:{...board.scriptTiers,capturedAt:new Date(now+1000).toISOString()}};assert.equal(L.selections([late,board],end).every(x=>x.b.id===board.id),true);
 const extra={...pool[0],metric:'receptions',threshold:3,matchupInputs:{...pool[0].matchupInputs,values:Array(10).fill(6),datedValues:datedValues.map(x=>({...x,value:6})),opponentAllowed:180,opponentBaseline:140}};
 const multi=run([...pool.slice(0,2),extra]);assert.equal(multi.tiers[0].legs.filter(x=>x.playerId==='p0').length,2);assert.equal(new Set(multi.tiers[0].legs.filter(x=>x.playerId==='p0').map(x=>x.metric)).size,2);assert.ok(S.validScriptTiers(multi,script,now));assert.ok(multi.evaluatedGroups.some(x=>x[1]==='p0'&&x[2]==='receptions'));
 const noHistory=run(pool.map(p=>({...p,matchupInputs:{...p.matchupInputs,datedValues:[]}})));assert.ok(noHistory.tiers.every(t=>t.legs.length===0));
});

 test('single game presentation selects the newest exact pregame revision, without changing settlement authority',()=>{
  const now=Date.parse('2026-12-31T23:00Z'),g={id:'revision',date:'2027-01-01T01:15Z',competitors:[{homeAway:'away',team:{id:'a',displayName:'A'}},{homeAway:'home',team:{id:'b',displayName:'B'}}]};
  for(const scope of ['nfl','nba','ncaa','ncaab','nhl','mlb','soccer:eng.1']){
   const original=P.checkpoint(scope,g,{winner:'A',winnerId:'a',awayScore:3,homeScore:1},now-6000),board={scope,entries:[{game:g,forecast:original,capturedAt:original.capturedAt}]},revised=P.checkpoint(scope,g,{winner:'B',winnerId:'b',awayScore:1,homeScore:3,analysisRevision:P.ANALYSIS_REVISION,archived:true},now-4000),current=P.checkpoint(scope,g,{...revised,archived:false,capturedAt:undefined,awayScore:2},now-2000),options={boards:[board],revised,current,now};
   assert.equal(P.presentation(scope,g,options).awayScore,2,scope);assert.equal(P.presentation(scope,g,options).presentationRevision,true);
   assert.equal(P.resolve(scope,g,options).awayScore,3,scope);
   for(const bad of [{...current,shadowOnly:true},{...current,marketComparison:{}},{...current,productionFixture:'different'},{...current,capturedAt:new Date(now+1).toISOString()},{...current,winnerId:'a'}])assert.equal(P.presentation(scope,g,{...options,current:bad}).awayScore,1,scope);
   assert.equal(P.presentation(scope,g,{...options,now:Date.parse(g.date),started:true}).awayScore,1,scope);
   assert.equal(P.presentation(scope,g,{...options,revised:null,now:Date.parse(g.date),started:true}).awayScore,3,scope);
   assert.equal(P.resolve(scope,g,{...options,now:Date.parse(g.date),started:true}).awayScore,3,scope);
  }
 });

test('only an exact pregame AI ordering of supplied evidence can appear in the shared narrative',()=>{
 const now=Date.parse('2026-12-31T22:00Z'),date='2027-01-01T01:15Z',g={id:'story',date,competitors:[{homeAway:'away',team:{id:'a',displayName:'A'}},{homeAway:'home',team:{id:'h',displayName:'H'}}]},script=P.scoreScript('nfl',g,{awayScore:24,homeScore:25});
 const review={status:'reviewed',provider:'Gemini',reviewedAt:new Date(now).toISOString(),evidence:{scriptReview:{policy:'grounded-scenario-order-v1',script,facts:[{id:'a',side:'away',text:'A may run.'},{id:'h',side:'home',text:'H can counter.'}]}},analysis:{scriptOrder:['h','a']}};
 assert.deepEqual(P.reviewedStory(script,review,now),['H can counter.','A may run.']);
 assert.deepEqual(P.reviewedStory(P.scoreScript('nfl',g,{awayScore:24,homeScore:26}),review,now),[]);
 assert.deepEqual(P.reviewedStory(script,{...review,analysis:{scriptOrder:['h','fabricated']}},now),[]);
 assert.deepEqual(P.reviewedStory(script,{...review,reviewedAt:date},Date.parse(date)+1),[]);
});

test('tier-specific ordering prefers moderate band, estimates near 80%, and distinct thresholds before fallback',()=>{
 const S=require('../ai-core/sharp-money-v2.js'),mk=(key,modelProbability)=>({key,modelProbability,stressProbability:modelProbability-.05,sample:10}),rows=[mk('high',.949),mk('moderateA',.885),mk('moderateB',.879),mk('aggressiveA',.841),mk('aggressiveB',.805),mk('low',.76)];
 const ordered=(tier,prev=[])=>rows.slice().sort((a,b)=>S.rankedTierOrder(a,b,tier,new Set(prev))).map(x=>x.key);
 assert.equal(ordered('conservative')[0],'high');
 assert.deepEqual(ordered('moderate').slice(0,2),['moderateA','moderateB']);
 assert.equal(ordered('moderate',['moderateA'])[0],'moderateB');
 assert.equal(ordered('aggressive')[0],'aggressiveB');
 assert.ok(ordered('moderate').indexOf('high')>ordered('moderate').indexOf('moderateB'));
});

test('other team sports use exact historical opponent scheme evidence in shared short scripts',()=>{
 const T=require('../ai-core/tactical-intelligence.js'),now=Date.parse('2026-12-31T22:00Z'),date='2027-01-01T01:15Z',g={id:'story-other',date,competitors:[{homeAway:'away',team:{id:'a',displayName:'Away'}},{homeAway:'home',team:{id:'h',displayName:'Home'}}]};
 const base=(scope,metrics)=>({version:T.VERSION,schemaVersion:1,productionChanged:false,scope,gameId:g.id,kickoff:date,capturedAt:new Date(now).toISOString(),sides:[{id:'a',side:'away',name:'Away'},{id:'h',side:'home',name:'Home'}],metrics});
 const metric=(key,a,h,aa,ha)=>({key,away:a,home:h,awayAgainst:aa,homeAgainst:ha,sample:[5,5]});
 const cases=[['ncaa',[metric('rush',5,4,4.4,4.5),metric('sacks',2,2,3,3)],/establish the run.*quicker throws/],['ncaab',[metric('efg',.55,.49,.55,.48),metric('orb',12,12,11,11)],/effective accuracy.*second chances/],['nhl',[metric('shots',35,30,31,26),metric('pp',.24,.18,.21,.18)],/shots on goal.*power plays/],['mlb',[metric('hits',9,8,8,7),metric('walks',4,3,4,4)],/hits.*Patient at-bats/],['soccer:eng.1',[metric('xg',1.8,1.3,1.3,1.1),metric('sot',6,5,5,4)],/expected goals.*breaking down/]];
 for(const [scope,metrics,expected] of cases){
  const script=P.scoreScript(scope,g,{awayScore:2,homeScore:1}),packet=base(scope,metrics),story=P.scenarioStory(script,packet,[],now);
  assert.equal(story.length,2,scope);assert.match(story[0],expected);assert.deepEqual(P.schemeScript(script,packet,now),story);
  assert.deepEqual(P.scenarioStory(script,{...packet,gameId:'wrong'},[],now),[]);
  assert.deepEqual(P.scenarioStory(script,{...packet,capturedAt:date},[],Date.parse(date)+100),[]);
  assert.deepEqual(P.scenarioStory(script,{...packet,metrics:metrics.map(r=>({...r,sample:[2,5]}))},[],now),[]);
  assert.deepEqual(P.scenarioStory(script,{...packet,market:{price:.99}},[],now),story);
 }
});

 test('shared display rejects stale or mismatched candidate provenance without rewriting legacy records',()=>{
 const now=Date.parse('2027-01-02T16:00:00Z'),date='2027-01-02T20:00:00Z',g={id:'g',date,competitors:[{homeAway:'away',team:{id:'a'}},{homeAway:'home',team:{id:'h'}}]},p={winner:'A',winnerId:'a',awayScore:2,homeScore:1};
 for(const scope of ['nfl','nba','ncaa','ncaab','nhl','mlb','soccer:eng.1','ufc']){
  const candidate={...p,...(scope==='ufc'?{eligible:true}:{}),gameId:g.id,kickoff:date,capturedAt:new Date(now-1000).toISOString()};
  assert.equal(P.resolve(scope,g,{current:candidate,now}),candidate);
  assert.equal(P.resolve(scope,g,{archive:candidate,started:true,now}),candidate);
  for(const delta of [{gameId:'other'},{kickoff:'2027-01-02T21:00:00Z'},{winnerId:'other'},{capturedAt:date},{capturedAt:new Date(now+1000).toISOString()},{capturedAt:'bad'},{productionFixture:'other'}]){
   const invalid={...candidate,...delta};assert.equal(P.resolve(scope,g,{current:invalid,now}),null);assert.equal(P.resolve(scope,g,{archive:invalid,started:true,now}),null);
   assert.equal(P.resolve(scope,g,{archive:invalid,current:candidate,now}),candidate);
  }
 }
 const target={...g,sourcePath:'soccer/eng.1'},other={...g,sourcePath:'soccer/eng.2'},record={game:other,capturedAt:new Date(now-1000).toISOString(),forecast:p};
 assert.equal(P.frozen(record,target,now,'soccer:eng.1'),null);
 assert.equal(P.frozen(record,other,now,'soccer:eng.1'),null);
 assert.equal(P.frozen({...record,game:target},target,now,'soccer:eng.1').winner,'A');
});

test('all new captures and public consumers share supplied fixture provenance, with legacy records intact',()=>{
 const A=require('./pick-audit.cjs'),now=Date.parse('2027-01-02T16:00:00Z'),g={id:'g',sourceEventId:'99',sourcePath:'basketball/nba',date:'2027-01-02T20:00:00Z',competitors:[{homeAway:'away',team:{id:'a',displayName:'A'}},{homeAway:'home',team:{id:'h',displayName:'H'}}]};
 const p={winner:'A',winnerId:'a',rankScore:.8,awayScore:105,homeScore:99,scope:'nba',gameId:'g',eventId:'99',kickoff:g.date,sourcePath:g.sourcePath,sides:[{side:'away',id:'a'},{side:'home',id:'h'}],capturedAt:new Date(now-1000).toISOString()};
 assert.ok(A.makeRecord('nba',g,p,now));assert.ok(P.checkpoint('nba',g,p,now));
 assert.equal(P.archiveRows('nba',g,[A.makeRecord('nba',g,p,now),null],now).length,1);
 for(const delta of [{scope:'ncaab'},{sourcePath:'basketball/mens-college-basketball'},{eventId:'100'},{sides:[{side:'away',id:'h'},{side:'home',id:'a'}]},{gameId:'wrong'},{kickoff:'2027-01-02T21:00:00Z'},{capturedAt:new Date(now+1000).toISOString()}]){
  const invalid={...p,...delta};assert.equal(A.makeRecord('nba',g,invalid,now),null);assert.equal(P.checkpoint('nba',g,invalid,now),null);assert.equal(P.resolve('nba',g,{archive:invalid,started:true,now}),null);assert.equal(P.frozen({game:g,forecast:invalid,capturedAt:p.capturedAt},g,now,'nba'),null);
 }
 const legacy={winner:'A',winnerId:'a',rankScore:.8};assert.ok(A.makeRecord('nba',g,legacy,now));assert.equal(P.resolve('nba',g,{current:legacy,now}),legacy);
 assert.equal(P.resolve('nhl',{...g,sourcePath:'hockey/nhl'},{current:{winnerId:'draw'},now}),null);
});
test('board identity conflicts quarantine reused event IDs without touching original captures',()=>{
 const now=Date.parse('2027-01-02T16:00:00Z'),g={id:'g',date:'2027-01-02T20:00:00Z',competitors:[{homeAway:'away',team:{id:'a',displayName:'A'}},{homeAway:'home',team:{id:'h',displayName:'H'}}]},p={winner:'A',winnerId:'a',rankScore:.8,awayScore:30,homeScore:20,historySample:6,capturedAt:new Date(now-1000).toISOString()};
 const result=P.boardCandidates('ncaa',[g,{...g}],{g:p},now);assert.equal(result.games.length,1);assert.equal(result.forecasts.g.capturedAt,p.capturedAt);assert.equal(p.productionFixture,undefined);
 for(const bad of [{...g,date:'2027-01-02T21:00:00Z'},{...g,competitors:[g.competitors[0],{homeAway:'home',team:{id:'x'}}]}]){
  assert.equal(P.boardCandidates('ncaa',[g,bad],{g:p},now).games.length,0);assert.equal(P.boardCandidates('ncaa',[bad,g],{g:p},now).games.length,0);
 }
 const D=require('../ai-core/ncaa-daily.js');assert.equal(D.build([g,g],{g:p},now).entries[0].forecast.capturedAt,p.capturedAt);assert.equal(D.build([g,{...g,date:'2027-01-02T21:00:00Z'}],{g:p},now).entries.length,0);
});

test('player profile excludes all roles for conflicting athlete ownership and wrong model binding',()=>{
 const now=Date.parse('2027-01-02T16:00:00Z'),date='2027-01-02T20:00:00Z',g={id:'g',date,competitors:[{homeAway:'away',team:{id:'a',displayName:'A'}},{homeAway:'home',team:{id:'h',displayName:'H'}}]},script=P.scoreScript('nba',g,{awayScore:105,homeScore:99});
 const player=(id,team,metric='pts')=>({playerId:id,teamId:team,name:'Named Player',metric,gameId:'g',date,context:{projectedMean:20},matchupInputs:{margin:team==='a'?6:-6}});
 const forecast=p=>({availabilityVerified:true,roleStable:true,contextVerified:true,sample:10,chronologicalForm:{windows:{5:{n:5,mean:21}}},distribution:{mean:18},playerId:p.playerId,teamId:p.teamId,gameId:'g',sport:'nba',metric:p.metric,kickoff:date,capturedAt:new Date(now-1).toISOString()});
 const a=player('x','a'),b=player('x','h','ast'),q=player('y','a');for(const pool of [[a,b,q],[b,a,q]])assert.deepEqual(P.captureScriptPlayers(pool,script,now,forecast).rows.map(r=>r.playerId),['y']);
 assert.equal(P.playerIdentity(g,'unknown','a'),null);assert.equal(P.captureScriptPlayers([player('unknown','a')],script,now,forecast).rows.length,0);
 for(const delta of [{playerId:'other'},{teamId:'h'},{gameId:'different'},{metric:'ast'},{kickoff:'2027-01-02T21:00:00Z'},{capturedAt:date}])assert.equal(P.captureScriptPlayers([q],script,now,p=>({...forecast(p),...delta})).rows.length,0);
});
