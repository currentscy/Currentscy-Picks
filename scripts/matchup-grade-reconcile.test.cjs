const test=require('node:test'),assert=require('node:assert/strict'),G=require('./matchup-grade-reconcile.cjs');
const kickoff='2026-12-09T18:00:00Z',t='2026-12-09T22:00:00Z',t2='2026-12-10T00:00:00Z',now=Date.parse(t2),b={id:'b',sport:'nfl',gameId:'g',kickoff,legs:[{key:'a'},{key:'b'},{key:'c'}]},base={id:'b',sport:'nfl',gameId:'g',source:'official',observedAt:t},hit=(key,actual=4)=>({key,status:'hit',actual,observedAt:t,marketSettlement:false}),old={...base,legs:[hit('a'),{key:'b',status:'unverified'}]},next={...base,observedAt:t2,legs:[{...hit('a',0),status:'miss'},hit('b',0),hit('c')]};
test('recover missing and unverified legs without replacing existing verified grades',()=>{const r=G.merge(old,next);assert.deepEqual(r.legs[0],old.legs[0]);assert.equal(r.legs[1].actual,0);assert.equal(r.legs[2].key,'c');assert.equal(G.complete(b,r),true);assert.equal(G.complete(b,old),false);assert.equal(G.merge(old,{...next,source:'wrong'}),old);assert.equal(G.complete(b,G.merge(old,{...next,legs:[hit('b'),hit('b'),hit('c')]})),false)});
test('retry incomplete records, deduplicate boards, exclude future and complete boards',()=>{assert.deepEqual(G.due([b,b,{...b,id:'future',kickoff:'2027-01-01T00:00:00Z'}],[old],now).map(x=>x.id),['b']);assert.equal(G.due([b],[G.merge(old,next)],now).length,0);const {overdueFixtures,...counts}=G.coverage([b],[old],now).nfl;assert.deepEqual(counts,{boards:1,completeBoards:0,missingBoards:0,legs:3,resolved:1,unverified:1,missing:1});assert.deepEqual(overdueFixtures[0].pending.map(x=>[x.key,x.state]),[['b','unverified'],['c','missing']]);assert.equal(G.coverage([b],[],now).nfl.missingBoards,1)});

 test('V4.8.9 checks recent games before the old backlog without declaring them final',()=>{const early={...b,id:'early',kickoff:new Date(now-3600000).toISOString()},stale={...b,id:'stale',kickoff:new Date(now-7*86400000).toISOString()};assert.deepEqual(G.due([stale,early],[],now,2).map(x=>x.id),['early','stale']);});
test('supplemental script grades are merged and missing recent evidence queues once without continuously retrying unverified research',()=>{
 const fixture={...b,kickoff:new Date(now-3600000).toISOString(),playerIntelligenceResearch:[{key:'research'}],scriptTiers:{tiers:[{legs:[{key:'tier'}]}]}};
 const completed=G.merge(old,next);
 assert.deepEqual(G.due([fixture],[completed],now).map(x=>x.id),[fixture.id]);
 const graded=G.merge(completed,{...next,playerIntelligenceResearch:[{...hit('research'),status:'unverified'}],scriptTierResults:[hit('tier')]});
 assert.equal(graded.scriptTierResults[0].key,'tier');assert.equal(G.due([fixture],[graded],now).length,0);
});

test('frozen ladder gets one representative actual only for uncovered exact team/player/metric groups',()=>{
 const fixture={...b,awayId:'A',homeId:'H',scriptTiers:{policy:'shared-script-ranked-player-tiers-v2',
 tiers:[{legs:[{key:'g:p:rec:2:over',playerId:'p',metric:'rec',teamId:'A'}],reserves:[]}],
 evaluatedGroups:[['A','p','rec'],['H','q','rec'],['H','q','recYds'],['A','z','rec'],['H','z','rec']],
 displayLadder:[['P','p','rec','3.0.1xg.0.1.0.0'],['Q','q','rec','4.1.1xg.0.1.0.0~5.1.1xg.0.1.0.0'],['Q','q','recYds','14.0.1xg.0.1.0.0'],['Z','z','rec','3.0.1xg.0.1.0.0']]}};
 const picks=G.scriptGradeRows(fixture);assert.deepEqual(picks.map(x=>x.key),['g:p:rec:2:over','g:q:rec:4:under','g:q:recYds:40:over']);assert.equal(picks[1].teamId,'H');
 const done=G.merge(old,next);assert.equal(G.due([fixture],[done],now).length,1);
 assert.equal(G.due([fixture],[{...done,scriptTierResults:picks.map(p=>hit(p.key))}],now).length,0);
});

// Prospective NFL zero-opportunity research is numeric-only and never a pick.
test('zero-opportunity mean research binds pairs, grades official zero and never overwrites a verified outcome',()=>{
 const Z=require('./nfl-opportunity-validation.cjs'),capturedAt='2026-12-09T16:00:00Z',id='p',teamId='A',metric='recYds',pairedMean={policy:'same-verified-history-window-v1',explicitN:6,explicit:30,complete:20};
 const player={id,rosterStatus:'active',status:'context/role not yet verified',verifiedOpportunityHistory:{recYds:{n:9,verifiedZeros:3,mean:20,pairedMean}}};
 const board={...b,legs:[],awayId:'A',homeId:'H',capturedAt,sportsOnly:true,personnelVerified:true,rosterCoverage:{policy:'full-team-roster-coverage-v1',sport:'nfl',gameId:b.gameId,kickoff,capturedAt,teams:[{teamId:'A',rosterVerified:true,players:[player]},{teamId:'H',rosterVerified:true,players:[]}]}};
 const zero={id,stats:{rushAtt:5},zeroOpportunityEvidence:{receiving:{policy:'official-complete-section-v1',fields:['targets','receptions','recYds']}}},parsed=[{teamId:'A',players:[zero]},{teamId:'H',players:[]}],summary={header:{competitions:[{id:b.gameId,date:kickoff,status:{type:{completed:true,name:'STATUS_FINAL'}},competitors:[{homeAway:'away',team:{id:'A'}},{homeAway:'home',team:{id:'H'}}]}]}};
 const trial=Z.rows(board)[0];assert.equal(trial.baseline,30);assert.equal(trial.challenger,20);assert.equal(trial.verifiedZeros,3);assert.equal(Z.rows({...board,personnelVerified:false}).length,0);assert.equal(Z.rows({...board,capturedAt:kickoff}).length,0);
 const q=Z.grade(board,summary,parsed,Date.parse(t))[0];assert.equal(q.actual,0);assert.equal(q.status,'observed');assert.equal(q.source,'official-complete-section-v1');assert.equal(Z.grade(board,summary,[{teamId:'A',players:[{...zero,stats:{rushAtt:0}}]},parsed[1]],Date.parse(t))[0].status,'unverified');assert.equal(Z.grade(board,{header:{competitions:[{...summary.header.competitions[0],id:'wrong'}]}},parsed,Date.parse(t)).length,0);assert.equal(Z.grade(board,summary,[{teamId:'A',players:[{id,stats:{recYds:25}}]},parsed[1]],Date.parse(t))[0].actual,25);
 const r={id:board.id,sport:'nfl',gameId:board.gameId,source:'https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event='+board.gameId,observedAt:t,legs:[],zeroOpportunityResults:[q]};
 assert.deepEqual(G.due([board],[{...r,zeroOpportunityResults:[]}],now).map(x=>x.id),[board.id]);assert.equal(G.due([board],[r],now).length,0);assert.equal(G.merge(r,{...r,observedAt:t2,zeroOpportunityResults:[{...q,actual:20,observedAt:t2}]}).zeroOpportunityResults[0].actual,0);
 const report=Z.report([board,{...board,id:'later-capture',capturedAt:'2026-12-09T17:00:00Z',rosterCoverage:{...board.rosterCoverage,capturedAt:'2026-12-09T17:00:00Z'}}],[r],now);assert.deepEqual(report.coverage,{captured:1,graded:1,verifiedZeroOutcomes:1});assert.equal(report.metrics.recYds.all.baselineMAE,30);assert.equal(report.metrics.recYds.all.challengerMAE,20);assert.equal(report.productionChanged,false);assert.equal(Z.report([board],[{...r,source:'wrong'}],now).coverage.graded,0);
 const wrong={...board,rosterCoverage:{...board.rosterCoverage,teams:[{teamId:'A',rosterVerified:true,players:[{...player,verifiedOpportunityHistory:{recYds:{...player.verifiedOpportunityHistory.recYds,pairedMean:{...pairedMean,complete:25}}}}]},board.rosterCoverage.teams[1]]}};assert.equal(Z.rows(wrong).length,0);
});

test('paired historical means and final grade use exact official zero evidence, not absence',()=>{
 const R=require('./roster-coverage.cjs'),N=require('../dashboard/nfl-player-picks.js'),Z=require('./nfl-opportunity-validation.cjs'),capturedAt='2026-12-09T16:00:00Z';
 const athlete=(id,stats)=>({athlete:{id,displayName:id,position:{abbreviation:'RB'}},stats});
 const summary={header:{competitions:[{id:b.gameId,date:kickoff,status:{type:{name:'STATUS_FINAL',completed:true}},competitors:[{homeAway:'away',team:{id:'A'}},{homeAway:'home',team:{id:'H'}}]}]},boxscore:{players:[{team:{id:'A'},statistics:[{name:'rushing',keys:['rushingAttempts','rushingYards'],totals:['3','12'],athletes:[athlete('p',['3','12'])]},{name:'receiving',keys:['receptions','receivingYards','receivingTargets'],totals:['2','15','3'],athletes:[athlete('w',['2','15','3'])]}]},{team:{id:'H'},statistics:[]}]}};
 const parsed=N.parseHistoryBox(summary);assert.equal(parsed[0].players.find(p=>p.id==='p').stats.recYds,undefined);assert.ok(parsed[0].players.find(p=>p.id==='p').zeroOpportunityEvidence.receiving);
 const games=Array.from({length:9},(_,i)=>({gameId:String(i+1),teamId:'A',opponentId:'H',scope:'nfl',date:new Date(Date.parse('2026-10-01T18:00:00Z')+i*6*86400000).toISOString(),observedAt:'2026-12-09T15:00:00Z',source:'https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event='+(i+1),players:[i<3?parsed[0].players.find(p=>p.id==='p'):{id:'p',name:'p',pos:'RB',stats:{rushAtt:3,recYds:30,receptions:2,targets:3}}]}));
 const rosterCoverage=R.rosterCoverage({sport:'nfl',fixture:{id:b.gameId,date:kickoff,awayId:'A',homeId:'H'},teams:new Map([['A',{games}],['H',{games:[]}]]),rosters:new Map([['A',[{id:'p',name:'p',position:'RB',status:'active'}]],['H',[]]]),now:Date.parse(capturedAt)});
 const board={...b,awayId:'A',homeId:'H',capturedAt:rosterCoverage.capturedAt,sportsOnly:true,personnelVerified:true,rosterCoverage},trial=Z.rows(board).find(x=>x.metric==='recYds');assert.equal(trial.baseline,30);assert.equal(trial.challenger,20);assert.equal(Z.grade(board,summary,parsed,Date.parse(t)).find(x=>x.key===trial.key).actual,0);
 const invalid=structuredClone(summary);invalid.boxscore.players[0].statistics[1].totals[1]='16';assert.equal(Z.grade(board,invalid,N.parseHistoryBox(invalid),Date.parse(t)).find(x=>x.key===trial.key).status,'unverified');
});
