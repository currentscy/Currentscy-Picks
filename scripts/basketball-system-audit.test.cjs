const test=require('node:test'),assert=require('node:assert/strict'),{audit}=require('./basketball-system-audit.cjs');
const now=Date.parse('2026-12-14T20:00Z'),generatedAt=new Date(now).toISOString(),base={generatedAt,productionChanged:false};
test('engineering inventory is distinct from activation; no evidence cannot qualify',()=>{
 const x=audit({now});assert.equal(x.engineeringInventoryComplete,false);assert.equal(x.groups.nba.productionEligible,false);assert.ok(x.groups.ncaab.blockers.includes('selection_time_validation_top'));assert.equal(x.automaticActivation,false);
});
test('selection-time validation, not later pregame results, governs review eligibility',()=>{
 const row={scope:'nba',kind:'top',policy:'shooting-v1',modelVersion:'baseline',productionEligible:false,settled:100,early:{n:65,candidateHits:50,baselineHits:30},later:{n:35,candidateHits:30,baselineHits:20}};
 const input={now,cross:{...base,version:'basketball-cross-engine-v1',coverage:{nba:{top:100}},groups:{row}}};
 assert.equal(audit(input).groups.nba.boards.top.state,'hold');
 row.selectionTime={settled:100,training:{n:65,candidateHits:50,baselineHits:30},holdout:{n:35,candidateHits:30,baselineHits:20,changed:12}};
 assert.equal(audit(input).groups.nba.boards.top.state,'hold');
 row.linkedSelectionTime={...row.selectionTime,captured:100};
 const x=audit(input);assert.equal(x.groups.nba.boards.top.state,'manual_review_required');assert.equal(x.groups.nba.productionEligible,false);assert.equal(x.groups.ncaab.boards.top.state,'missing_capture');
});
