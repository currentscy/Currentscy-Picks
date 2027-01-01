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
