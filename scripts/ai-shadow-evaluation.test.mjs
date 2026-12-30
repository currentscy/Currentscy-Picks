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
test('v5.1 scores each game once and rejects conflicting or future outcomes',()=>{
 const one=outcomes=>evaluate([p,p],outcomes,[r,r],[{gameKey,start}],Date.parse('2026-12-09T00:00Z'));
 assert.equal(one([o,o]).sample.pairedWithPregameAI,1);
 assert.equal(one([o,{...o,result:0}]).sample.pairedWithPregameAI,0);
 assert.equal(one([{...o,verifiedAt:'2026-12-10T06:00Z'}]).sample.pairedWithPregameAI,0);
 assert.equal(one([{...o,gameKey:'nba:other'}]).sample.pairedWithPregameAI,0);
});
test('v5.1 compares the saved site pick against a pregame AI scenario in the right sport',async()=>{
 const {default:E}=await import('./engine-scorecard.cjs'),{default:ui}=await import('../dashboard/provider-verification-ui.js');
 const pick={id:'f',kind:'matchup',scope:'nba',gameId:'401888888',sides:[{side:'home',id:'2'},{side:'away',id:'1'}],winnerId:'1',modelVersion:'v1',capturedAt:p.predictedAt,kickoff:start};
 const final={id:'f',actualOutcome:'2',actualWinnerId:'2',status:'miss',observedAt:o.verifiedAt};
 const review={...r,sport:'nba',gameId:pick.gameId,kickoff:start,evidence:{...r.evidence,gameId:pick.gameId,sport:'nba',gameKey}};
 const run=(reviews=[review],results=[final],predictions=[pick])=>E.evaluate(predictions,results,reviews,[],Date.parse('2026-12-09T00:00Z'));
 const board=run();assert.equal(Object.keys(board.sports).length,9);assert.equal(board.sports.mlb.graded,0);
 const c=board.sports.nba.challengers[0];
 assert.equal(c.paired.n,1);assert.equal(c.paired.baselineHits,0);assert.equal(c.paired.candidateHits,1);assert.equal(c.productionEligible,false);
 assert.equal(run([review,review],[final,final],[pick,pick]).sports.nba.graded,1);
 assert.equal(run([review],[final,{...final,status:'hit'}]).sports.nba.graded,0);
 for(const change of [{kickoff:o.verifiedAt},{reviewedAt:start},{analysis:{scenario:'uncertain'}},{gameId:'wrong'},{evidence:{...review.evidence,away:{id:'wrong'}}}])
  assert.equal(run([{...review,...change}]).sports.nba.challengers.length,0);
 assert.match(ui.enginePanel({generatedAt:o.verifiedAt,engines:board},'nba'),/Current 0 correct · Alternative 1 correct/);
 assert.match(ui.enginePanel({generatedAt:o.verifiedAt,engines:board},'mlb'),/No verified results yet/);
});
test('v5.1 requires 50 new decisions after the initial 150 results and never auto-promotes',async()=>{
 const {default:E}=await import('./engine-scorecard.cjs');
 const rows=Array.from({length:200},(_,i)=>({kick:i*3+1,cap:i*3,observed:i*3+2,base:false,challenger:true}));
 assert.equal(E.compare(rows).state,'independent-review-required');
 assert.equal(E.compare(rows).productionEligible,false);
 assert.equal(E.compare(rows.map(x=>({...x,cap:0}))).holdout.n,0);
 assert.equal(E.compare(rows.map((x,i)=>i<150?x:{...x,challenger:false})).state,'retain-current');
});
test('three-way soccer ties are scored only against the same league and sides',async()=>{
 const {default:E}=await import('./engine-scorecard.cjs');
 const gameKey='soccer-england:123';
 const pick={id:'s',scope:'soccer:eng.1',gameId:'123',modelVersion:'v1',kind:'matchup',sides:[{side:'away',id:'1'},{side:'home',id:'2'}],winnerId:'draw',kickoff:start,capturedAt:p.predictedAt};
 const final={id:'s',status:'hit',actualOutcome:'draw',actualWinnerId:null,observedAt:o.verifiedAt};
 const review={...r,gameKey,sport:'soccer-england',gameId:'123',kickoff:start,evidence:{...r.evidence,sport:'soccer-england',gameKey,gameId:'123',projection:{defensive:{away:1,home:1}}}};
 const run=scope=>E.evaluate([{...pick,scope}],[final],[review],[],Date.parse(o.verifiedAt)).sports.soccer;
 assert.equal(run('soccer:eng.1').challengers[0].paired.candidateHits,1);
 assert.equal(run('soccer:esp.1').challengers.length,0);
});
