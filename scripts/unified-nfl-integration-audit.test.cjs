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

test('shared NFL outcome is verified against actual frozen score and player context, not inferred from version',()=>{
 const p={id:'team',scope:'nfl',kind:'matchup',gameId:'old',capturedAt:base.capturedAt,kickoff:base.kickoff,sides:[{side:'away',id:'1'},{side:'home',id:'2'}],winnerId:'2',projected:{'1':20,'2':24},scoreIntegrity:{hybrid:{policy:'nfl-hybrid-team-v1',combined:{away:20,home:24}}},nflIntelligence:{tacticalPolicy:'nfl-hybrid-team-v1',modelWin:.6,outcome:{away:.4,home:.6}}};
 const ctx={policy:'nfl-hybrid-team-v1',predictionId:p.id,gameId:p.gameId,kickoff:p.kickoff,capturedAt:p.capturedAt,awayId:'1',homeId:'2',awayScore:20,homeScore:24};
 const board={...base,awayId:'1',homeId:'2',legs:[{...base.legs[0],teamForecastContext:ctx}]},upset={...p,id:'u',kind:'upset',winnerId:'1',projected:null,modelEstimate:.4,rankScore:.4};
 const r=A.teamPath([p,upset],[board],now);
 assert.equal(r.hybridRecords.matchup,1);assert.equal(r.sharedTeamForecast.verifiedLegs,1);assert.equal(r.upset.matchingSharedOutcome,1);
 assert.equal(r.upset.verifiedScoreLineage,1);
 assert.equal(A.teamPath([p,{...upset,scoreIntegrity:undefined}],[board],now).upset.missingScoreLineage,1);
 assert.equal(A.teamPath([p,{...upset,modelEstimate:.5}],[board],now).upset.invalidScoreLineage,1);
 assert.equal(A.teamPath([p,{...upset,scoreIntegrity:{hybrid:{policy:'nfl-hybrid-team-v1',combined:{away:21,home:24}}}}],[board],now).upset.invalidScoreLineage,1);
 assert.equal(A.teamPath([p],[{...board,legs:[{...board.legs[0],teamForecastContext:{...ctx,homeScore:25}}]}],now).sharedTeamForecast.unverifiedLegs,1);
 assert.equal(A.teamPath([p,{...p,projected:{'1':10,'2':24}}],[board],now).conflictingRecordIds,1);
 assert.equal(A.teamPath([{...p,capturedAt:p.kickoff}],[board],now).sharedTeamForecast.verifiedLegs,0);
});

test('future-dated settlement revisions cannot certify live adaptive feedback',()=>{
 const future={...result,observedAt:'2026-12-11T00:00:00.000Z',legs:[{...result.legs[0],observedAt:at}]};
 assert.equal(A.verifyTrace(field,group,[base,next],[future],now),false);
 assert.equal(A.verifyTrace(field,group,[base,next],[result],now),true);
});

 test('frozen upset forecast retains only the valid compact hybrid score lineage',()=>{
 const {compactForecast}=require('./upset-picks.cjs');
 const forecast={awayScore:20,homeScore:24,nflIntelligence:{tacticalPolicy:'nfl-hybrid-team-v1'},scoreIntegrity:{hybrid:{policy:'nfl-hybrid-team-v1',combined:{away:20,home:24},privateDetail:'not copied'}}};
 assert.deepEqual(compactForecast(forecast).scoreIntegrity,{hybrid:{policy:'nfl-hybrid-team-v1',combined:{away:20,home:24}}});
 assert.equal(compactForecast({...forecast,awayScore:21}).scoreIntegrity,undefined);
 assert.equal(compactForecast({...forecast,nflIntelligence:{}}).scoreIntegrity,undefined);
 });

test('weekly winner lineage requires a separate no-later matching game forecast',()=>{
 const p={id:'team',scope:'nfl',kind:'matchup',gameId:'old',capturedAt:base.capturedAt,kickoff:base.kickoff,sides:[{side:'away',id:'1'},{side:'home',id:'2'}],winnerId:'2',projected:{'1':20,'2':24},scoreIntegrity:{hybrid:{policy:'nfl-hybrid-team-v1',combined:{away:20,home:24}}},nflIntelligence:{tacticalPolicy:'nfl-hybrid-team-v1',modelWin:.6,outcome:{away:.4,home:.6}}};
 const top={...p,id:'top',kind:'top'};
 assert.deepEqual(A.teamPath([p,top],[],now).weekly,{verified:1,unmatched:0,invalid:0});
 assert.equal(A.teamPath([top],[],now).weekly.unmatched,1);
 assert.equal(A.teamPath([{...p,capturedAt:'2026-12-06T16:01:00.000Z'},top],[],now).weekly.unmatched,1);
 assert.equal(A.teamPath([p,{...top,winnerId:'1'}],[],now).weekly.invalid,1);
 assert.equal(A.teamPath([p,{...top,projected:{'1':21,'2':24},scoreIntegrity:{hybrid:{policy:'nfl-hybrid-team-v1',combined:{away:21,home:24}}}}],[],now).weekly.unmatched,1);
});

test('historical adaptive evidence survives rolling latest-feedback replacement',()=>{
 const r=A.inspect({now,reports:{[field]:{activeEvidenceApplied:true,groups:{g:{...group,feedback:{latest:{...group.feedback.latest,boardId:'newer-unlinked'}}}}}},boards:[base,next],results:[result]});
 assert.equal(r.factors[field].verifiedLaterFeedback,true);
 assert.equal(r.factors[field].feedbackVerification,'historical-archive');
 assert.equal(r.factors[field].historicalFeedbackTrace.nextForecast.boardId,next.id);
 assert.equal(r.productionWeightsChanged,false);
});
test('historical feedback rejects mixed modes, conflicting archives and unverified outcomes',()=>{
 assert.equal(A.historicalFeedback(field,[base,{...next,researchOnly:true}],[result],now),null);
 assert.equal(A.historicalFeedback(field,[base,next,{...base,legs:[]}],[result],now),null);
 assert.equal(A.historicalFeedback(field,[base,next],[result,{...result,legs:[]}],now),null);
 assert.equal(A.historicalFeedback(field,[base,next],[{...result,source:'unverified'}],now),null);
 assert.equal(A.historicalFeedback(field,[base,next],[{...result,legs:[{...result.legs[0],marketSettlement:true}]}],now),null);
 assert.ok(A.historicalFeedback(field,[base,next],[result],now));
});

test('production acceptance rejects stale, expired or mismatched fixture records',()=>{
 const ids=Array.from({length:30},(_,i)=>String(i+1)).concat(['33','34']);
 const at=new Date(now-3600000).toISOString(),kickoff=new Date(now+86400000).toISOString();
 const games=Object.fromEntries(Array.from({length:16},(_,i)=>{const id='g'+i;return [id,{gameId:id,awayId:ids[2*i],homeId:ids[2*i+1],observedAt:at,kickoff,playerTactics:{away:{team:'A'+i,games:5},home:{team:'H'+i,games:5}}}];}));
 const good=A.inspect({now,snapshot:{games}}).productionAcceptance;
 assert.equal(good.teamEvidence.verifiedTeams,32);assert.equal(good.checks.currentTeamEvidence,'verified');assert.equal(good.status,'not-accepted');assert.ok(good.blockers.includes('browserAcceptance'));
 const bad={...games,g0:{...games.g0,observedAt:new Date(now-73*3600000).toISOString()},g1:{...games.g1,gameId:'other'},g2:{...games.g2,kickoff:new Date(now-1000).toISOString()}};
 const q=A.inspect({now,snapshot:{games:bad}}).productionAcceptance;
 assert.equal(q.teamEvidence.verifiedTeams,26);assert.equal(q.teamEvidence.invalidFixtures,1);assert.equal(q.teamEvidence.expiredFixtures,2);assert.equal(q.checks.currentTeamEvidence,'incomplete');
});
test('zero observations cannot certify weekly or upset publication',()=>{
 const x=A.inspect({now}).productionAcceptance;
 assert.equal(x.checks.weeklyWinnerLineage,'incomplete');assert.equal(x.checks.upsetLineage,'incomplete');assert.equal(x.checks.playerParlayLineage,'incomplete');assert.equal(x.checks.deploymentAcceptance,'not-tested');
});
