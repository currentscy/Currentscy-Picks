const test=require('node:test'),assert=require('node:assert/strict'),R=require('./nfl-tactical-refresh.cjs');
const now=Date.parse('2026-12-13T03:00:00Z'),base={researchRevision:R.RESEARCH_REVISION,routeConfigured:false,generatedAt:'2026-12-13T02:00:00Z',games:{g:{kickoff:'2026-12-13T18:00:00Z'}}};
test('changed evidence collector revision forces refresh without accepting stale or future cache',()=>{
 assert.equal(R.reusable(base,false,now),true);
 assert.equal(R.reusable({...base,researchRevision:'football-charting-v2'},false,now),false);
 assert.equal(R.reusable(base,true,now),false);
 assert.equal(R.reusable({...base,generatedAt:'2026-12-12T20:00:00Z'},false,now),false);
 assert.equal(R.reusable({...base,generatedAt:'2026-12-13T04:00:00Z'},false,now),false);
 assert.equal(R.reusable({...base,games:{}},false,now),false);
});
test('scheme readiness distinguishes missing diagnostics from evaluated insufficiency',()=>{
 const side=(state,documentedPriorCoordinatorUnit=false)=>({coverageSchemeReadiness:{state,documentedPriorCoordinatorUnit}});
 const games={a:{playerTactics:{away:side('current_charted'),home:side('historical_lineage',true)}},b:{playerTactics:{away:side('insufficient_qualified_evidence'),home:{}}}};
 assert.deepEqual(R.schemeReadiness(games),{teamSides:4,currentCharted:1,historicalLineage:1,insufficient:1,notReported:1,documentedPriorUnit:1});
});

test('extend schedule only to uncovered NFL teams, reject past and duplicate fixtures',()=>{
 const g=(id,a,b,d,extra={})=>({id,date:new Date(now+d*86400000).toISOString(),state:'pre',completed:false,competitors:[{homeAway:'away',team:{id:String(a)}},{homeAway:'home',team:{id:String(b)}}],...extra});
 const games=[g('a',1,2,1),g('a',1,2,1),g('b',1,2,9),g('c',12,17,9),g('d',3,4,-1),g('e',5,6,10,{completed:true}),g('f',7,8,15),g('g',999,3,3)];
 const r=R.coveragePlan(games,now);assert.deepEqual(r.games.map(x=>x.id),['a','c']);assert.equal(r.extendedFixtures,1);assert.equal(r.scheduledTeams.length,4);assert.ok(!r.missingTeamIds.includes('12'));assert.ok(!r.missingTeamIds.includes('17'));assert.ok(r.missingTeamIds.includes('3'));
});

test('recover recent final history without duplicate event IDs or exceeding candidate bound',async()=>{
 const rows=['1','1','2','3','4','5','6','7','8','9'].map(id=>({id}));
 const calls=[];
 const result=await R.recoverHistory(rows,async row=>{calls.push(row.id);if(row.id==='2')throw Error('temporary');return ['3','6'].includes(row.id)?null:row;});
 assert.deepEqual(result.rows.map(r=>r.id),['1','4','5','7','8']);
 assert.deepEqual(calls,['1','2','3','4','5','6','7','8']);
 assert.deepEqual({attempted:result.attempted,recovered:result.recovered,missing:result.missing},{attempted:8,recovered:2,missing:0});
 const unavailable=await R.recoverHistory(rows,async()=>null);
 assert.equal(unavailable.attempted,8);assert.equal(unavailable.missing,5);
});

test('skill participation readiness separates measured snaps from charted play presence',()=>{
 const q={source:'PFR snap counts via nflverse',games:5,totalSnaps:40};
 const games={g:{playerTactics:{away:{skillParticipation:{a:q,b:{...q,dropbackPresence:{source:'nflverse participation'}},c:{...q,totalSnaps:0}}},home:{}}}};
 assert.deepEqual(R.skillParticipationReadiness(games),{teamSides:2,coveredSides:1,profiles:2,measuredDropbackProfiles:1,measuredRunProfiles:0});
});

test('route recovery summary rejects inconsistent source totals and reports scoring profiles separately',()=>{
 const q={eligible:10,direct:0,fine:4,coarse:5,unsupported:1};
 const games={g:{playerTactics:{away:{routeRecoveryReadiness:{a:q,b:{...q,eligible:11}},hybridRouteFamilies:{a:{passYds:{}}}},home:{}}}};
 assert.deepEqual(R.routeRecoverySummary(games),{teamSides:2,coveredSides:1,playerContexts:1,eligible:10,direct:0,fine:4,coarse:5,unsupported:1,scoringProfiles:1});
});

test('matchup readiness counts actual qualified side profiles separately from empty data',()=>{
 const games={g:{playerTactics:{away:{qbMatchupSignals:{a:{}},pocketMatchupSignals:{a:{},b:{}},coverageSchemeSignals:{}},home:{runMatchupSignals:{r:{}},pocketMatchupSignals:[]}}}};
 const q=R.matchupEvidenceReadiness(games);
 assert.equal(q.teamSides,2);assert.equal(q.qualifiedSides.qbMatchupSignals,1);assert.equal(q.profiles.pocketMatchupSignals,2);assert.equal(q.qualifiedSides.coverageSchemeSignals,0);assert.equal(q.qualifiedSides.runMatchupSignals,1);
});
