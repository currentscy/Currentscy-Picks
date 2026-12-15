const test=require('node:test'),assert=require('node:assert/strict'),C=require('./basketball-calibration.cjs');
const day=86400000,start=Date.parse('2026-01-01T00:00Z');
function rows(n){return Array.from({length:n},(_,i)=>({fixtureKey:String(i),capturedAt:new Date(start+i*day).toISOString(),kickoff:new Date(start+i*day+3600000).toISOString(),observedAt:new Date(start+i*day+4*3600000).toISOString(),edge:i%2?.12:.04,candidate:i%2?1:Number(i%4===0)}))}
test('calibration requires distinct chronological training and independent holdout outcomes',()=>{
 assert.equal(C.evaluate('shooting-v1',rows(59)).state,'insufficient_training');
 assert.equal(C.evaluate('shooting-v1',rows(89)).state,'insufficient_independent_holdout');
 const r=C.evaluate('shooting-v1',rows(100));assert.equal(r.training,60);assert.equal(r.holdout,40);assert.ok(r.calibrated.brier<r.constant.brier);assert.ok(r.calibrated.logLoss<r.neutral.logLoss);assert.equal(r.state,'manual_review_required');assert.equal(r.productionEligible,false);
 const overlap=rows(100);overlap[59].observedAt=new Date(start+85*day+4*3600000).toISOString();assert.equal(C.evaluate('shooting-v1',overlap).holdout,14);
 assert.equal(C.evaluate('shooting-v1',[...rows(100),rows(100)[0]]).settled,100);
 assert.equal(C.evaluate('shooting-v1',[...rows(100),{...rows(100)[0],candidate:0}]).conflictingFixtures,1);
});
test('agreement policy cannot claim improvement over its identical constant comparator',()=>{
 const r=C.evaluate('tactical-agreement-v1',rows(100));assert.equal(r.state,'hold_no_calibration_improvement');assert.equal(r.automaticActivation,false);
});
