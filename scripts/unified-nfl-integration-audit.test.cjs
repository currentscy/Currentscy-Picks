'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),A=require('./unified-nfl-integration-audit.cjs');
const now=Date.parse('2026-12-10T20:00Z'),field='offensiveWorkloadTrial',at='2026-12-06T23:00:00.000Z';
const trial={active:true,combinedMean:80,withoutMean:75,weight:1};
const base={id:'b',sport:'nfl',gameId:'old',capturedAt:'2026-12-06T16:00:00.000Z',kickoff:'2026-12-06T18:00:00.000Z',legs:[{key:'p',playerId:'p',metric:'recYds',context:{projectedMean:80},[field]:trial}]};
const result={id:'b',sport:'nfl',gameId:'old',source:'https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event=old',observedAt:at,legs:[{key:'p',status:'hit',actual:80,marketSettlement:false}]};
const next={...base,id:'n',gameId:'new',capturedAt:'2026-12-07T16:00:00.000Z',kickoff:'2026-12-13T18:00:00.000Z',legs:[{...base.legs[0],[field]:{...trial,weight:1.1},offensiveAdaptive:{weights:{[field]:1.1},evidence:{[field]:{feedbackBoardId:'b',feedbackGameId:'old',feedbackObservedAt:at,generatedAt:'2026-12-07T15:00:00.000Z'}}}}]};
const group={eligible:1,graded:1,feedback:{latest:{boardId:'b',gameId:'old',resultId:'b',observedAt:at,playerId:'p',metric:'recYds',actual:80}},nextForecast:{boardId:'n',gameId:'new',playerId:'p',weight:1.1,projectedMean:80}};
test('all 24 factors and coverage gaps remain explicit',()=>{const r=A.inspect({now,snapshot:{games:{a:{awayId:'1',homeId:'2'}}}});assert.equal(Object.keys(A.OFF).length,15);assert.equal(Object.keys(A.DEF).length,9);assert.equal(r.summary.configuredFactors,24);assert.equal(r.summary.effectiveArchivedFactors,0);assert.equal(r.teamCoverage.uniqueTeams,2);assert.equal(r.teamCoverage.missingTeamIds.length,30);assert.equal(r.complete,false)});
test('a factor is effective only if the actual projected mean changes',()=>{assert.equal(A.effect(trial,80),true);assert.equal(A.effect({...trial,withoutMean:80},80),false);assert.equal(A.effect(trial,81),false);assert.equal(A.effect({...trial,active:false},80),false)});
test('actual trace requires completed earlier stat result and non-neutral later applied effect',()=>{assert.equal(A.verifyTrace(field,group,[base,next],[result],now),true);assert.equal(A.verifyTrace(field,group,[base,next],[{...result,source:'unverified'}],now),false);assert.equal(A.verifyTrace(field,group,[base,{...next,capturedAt:'2026-12-06T20:00:00.000Z'}],[result],now),false);const muted={...next,legs:[{...next.legs[0],[field]:{...next.legs[0][field],withoutMean:80}}]};assert.equal(A.verifyTrace(field,group,[base,muted],[result],now),false);const r=A.inspect({now,reports:{[field]:{activeEvidenceApplied:true,groups:{g:group}}},boards:[base,next],results:[result]});assert.equal(r.summary.effectiveArchivedFactors,1);assert.equal(r.summary.verifiedLaterFeedbackFactors,1);assert.equal(r.productionWeightsChanged,false)});
test('overlapping effects are flagged, not certified independent',()=>{const b={...base,legs:[{...base.legs[0],offensiveScriptTrial:trial,situationTrial:trial}]};const r=A.inspect({now,boards:[b]});assert.equal(r.overlap.opportunityAndScript.sameLegs,1);assert.ok(r.overlap.opportunityAndScript.maxMarginalSum>0);assert.equal(r.complete,false)});


test('independently reconciled board retains original verified feedback timestamp',()=>{
 const updated={...result,observedAt:'2026-12-08T00:00:00.000Z',legs:[{...result.legs[0],observedAt:at}]};
 assert.equal(A.verifyTrace(field,group,[base,next],[updated],now),true);
 const wrong={...updated,legs:[{...updated.legs[0],observedAt:'2026-12-07T23:00:00.000Z'}]};
 assert.equal(A.verifyTrace(field,group,[base,next],[wrong],now),false);
});
