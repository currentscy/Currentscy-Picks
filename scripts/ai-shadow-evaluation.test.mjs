import {test} from 'node:test';import assert from 'node:assert/strict';
import {candidate,evaluate} from './ai-shadow-evaluation.mjs';
const start='2026-12-07T01:00:00Z',gameKey='nba:401888888';
const p={gameKey,predictionId:'pred1',modelVersion:'base',
 baselineProbability:.60,predictedAt:'2026-12-05T12:00:00Z',homeTeamId:'2',awayTeamId:'1'};
const r={gameKey,provider:'Gemini',status:'reviewed',reviewedAt:'2026-12-06T01:00:00Z',
 analysis:{scenario:'defensive'},evidence:{kickoff:start,away:{id:'1'},home:{id:'2'},
 projection:{awayScore:109,homeScore:111,defensive:{away:105,home:113}}}};
const o={predictionId:'pred1',result:1,verified:true,verifiedAt:'2026-12-07T06:00:00Z'};
test('AI scenario-conditioned candidate can be scored later but never deployed',()=>{
 const x=evaluate([p],[o],[r],[{gameKey,start}]);
 assert.equal(x.sample.pairedWithPregameAI,1);assert.equal(x.productionEligible,false);assert.equal(x.liveModelActivated,false);
 assert.equal(x.bySport.nba.pairedCandidate.n,1);
});
test('reject all after-kickoff reviews and identity mismatches',()=>{
 assert.equal(candidate(p,{...r,reviewedAt:'2026-12-07T02:00:00Z'},start),null);
 assert.equal(candidate(p,{...r,evidence:{...r.evidence,home:{id:'wrong'}}},start),null);
});
test('reject postgame retroactively created base prediction',()=>{
 const x=evaluate([{...p,predictedAt:'2026-12-08T00:00:00Z'}],[o],[r],[{gameKey,start}]);
 assert.equal(x.sample.totalScoredBaseline,0);assert.equal(x.rejected.postkickoff,1);
});
test('no AI review does not fabricate candidate improvements',()=>{
 const x=evaluate([p],[o],[],[{gameKey,start}]);
 assert.equal(x.sample.totalScoredBaseline,1);assert.equal(x.sample.pairedWithPregameAI,0);
 assert.equal(x.gates.pairedSampleSufficient,false);assert.equal(x.overall.pairedCandidate,null);
});
