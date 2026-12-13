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
