const test=require('node:test'),assert=require('node:assert/strict'),A=require('./tennis-parity-audit.cjs');
const base={id:'tennis/atp:1',stamp:Date.parse('2026-01-01'),ids:['101','102'],names:['Alpha Player','Beta Player'],completed:true,winner:0,tourVerified:'atp',surface:'Hard',bestOf:3,stats:[{},{}]};
test('persisted coverage excludes inferred surface, exceptional and duplicate conflicts',()=>{const v=A.auditTour('atp',[base,{...base,id:'tennis/atp:2',surfaceInferred:true},{...base,id:'tennis/atp:3',exceptional:true},{...base,id:'tennis/atp:4'},{...base,id:'tennis/atp:4',winner:1}]);assert.equal(v.total.finals,2);assert.equal(v.total.verifiedSurface,1);assert.equal(v.total.bothPlayersStats,0);assert.equal(v.exceptional,1);assert.deepEqual(v.conflictingIds,['tennis/atp:4'])});
test('missing ledgers never prove completeness or calibration',()=>{const r=A.report({},Date.parse('2026-12-14'));assert.equal(r.calendarCompletenessVerified,false);assert.equal(r.validation.backtests.atp.eligible,null);assert.equal(r.live.gradedCurrent,null);assert.equal(r.productionChanged,false)});

test('readiness never declares production complete on empty grades or missing coverage',()=>{
 const now=Date.parse('2026-12-15T08:05Z'),at=new Date(now).toISOString(),D=require('../ai-core/tennis-daily.js'),M=require('../ai-core/tennis.js');
 const input={health:{observedAt:at,tours:{atp:{dailyOK:true,successfulRanges:1},wta:{dailyOK:true,successfulRanges:1}}},board:{day:D.day(now),modelVersion:M.VERSION,observedAt:at,qualified:0,entries:[]},daily:{generatedAt:at,day:D.day(now),tours:{atp:{graded:0,missingSettlement:0},wta:{graded:0,missingSettlement:0}}},market:{observedAt:at,rows:[],groups:{}},lower:{verifiedPlayerLinks:0,sourceRows:84,identityDiagnostics:{embargoed:84},forecasts:[]}};
 const q=A.readiness(input,now);assert.equal(q.operationalChecksPassed,true);assert.equal(q.productionComplete,false);assert.equal(q.checks.lowerTourIdentity.state,'blocked');assert.equal(q.checks.prospectiveValidation.state,'collecting');assert.equal(q.checks.marketArchive.state,'collecting');
 input.daily.tours.wta.missingSettlement=1;assert.equal(A.readiness(input,now).operationalChecksPassed,false);assert.equal(A.readiness(input,now+86400000).checks.dailyPublication.state,'blocked');
 assert.equal(A.readiness({},now).operationalChecksPassed,false);
});
