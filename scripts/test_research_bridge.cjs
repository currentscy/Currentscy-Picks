const test=require('node:test');
const assert=require('node:assert/strict');
const bridge=require('../dashboard/research-ledger-bridge.js');
const game={id:'401888888',date:'2026-12-06T19:00:00Z',
 competitors:[
  {homeAway:'away',team:{id:'1',displayName:'Visitor'}},
  {homeAway:'home',team:{id:'2',displayName:'Home'}}
 ]};
const a={who:'Home leans',what:'Lower score case',where:'Attacks vs defense',when:'No quarter evidence',
 why:'Recent scoring averages',risks:'Injuries missing',missing:'No independent source',scenario:'defensive'};
const review={sport:'nfl',gameId:game.id,gameKey:'nfl:'+game.id,
 status:'reviewed',reviewedAt:'2026-12-05T19:00:00Z',
 provider:'Gemini',analysis:a,evidence:{
  kickoff:game.date,away:{id:'1'},home:{id:'2'},projection:{awayScore:20,homeScore:22},
  quality:{source:'ESPN completed scoreboard',independentProviderVerified:false}
 }};
test('accepted published AI review requires actual kickoff, team IDs, sport and pregame timestamp',()=>{
 assert.equal(bridge.validReview(review,game,'nfl'),true);
 assert.equal(bridge.validReview(review,{...game,id:'401999999'},'nfl'),false);
 assert.equal(bridge.validReview(review,game,'nba'),false);
 assert.equal(bridge.validReview({...review,reviewedAt:'2026-12-08T10:00Z'},game,'nfl'),false);
 assert.equal(bridge.validReview({...review,provider:'Unknown'},game,'nfl'),false);
 assert.equal(bridge.validReview({...review,evidence:{...review.evidence,away:{id:'4'}}},game,'nfl'),false);
 assert.equal(bridge.validReview({...review,evidence:{...review.evidence,kickoff:'2026-12-07T10:00Z'}},game,'nfl'),false);
});
test('snapshot returns most recent AI review for the exact game only',()=>{
 const report={reviews:[{...review,reviewedAt:'2026-12-04T19:00Z'},
  {...review,reviewedAt:'2026-12-05T19:00Z'},
  {...review,gameId:'different'}]};
 assert.equal(bridge.viewFor({reviews:report},game,'nfl').reviewedAt,'2026-12-05T19:00Z');
});
test('research metadata does not falsely claim independent verification or verified injuries',()=>{
 const state=bridge.evidenceStatus({reviews:{reviews:[review]},quality:{
  independentProviderAuthenticationVerified:false,injuryVerificationReady:false,lineupVerificationReady:false,
  readyForStage3ModelTraining:false},integration:{metrics:{savedForecasts:237,scoredForecasts:200}}},game,'nfl');
 assert.equal(state.provider,'Gemini');
 assert.equal(state.independentlyVerified,false);
 assert.equal(state.injuriesVerified,false);
 assert.equal(state.lineupsVerified,false);
 assert.equal(state.modelCandidateReady,false);
 assert.equal(state.scoredForecasts,200);
});
test('league- and NCAA-mapped reviews are valid for their correct sport and game only',()=>{
 const ncaagame={...game};
 assert.equal(bridge.validReview({...review,sport:'ncaa-football',gameKey:'ncaa-football:'+game.id},ncaagame,'ncaa'),true);
 assert.equal(bridge.validReview({...review,sport:'ncaa-basketball',gameKey:'ncaa-basketball:'+game.id},ncaagame,'ncaab'),true);
 assert.equal(bridge.validReview({...review,sport:'soccer-england',gameKey:'soccer-england:'+game.id},ncaagame,'soccer'),true);
 assert.equal(bridge.validReview({...review,sport:'soccer-england',gameKey:'soccer-england:'+game.id},ncaagame,'nba'),false);
});
test('no match shows no AI claim, not a placeholder fabricated review',()=>{
 assert.equal(bridge.evidenceStatus({reviews:{reviews:[]}},game,'nfl').review,null);
 assert.equal(bridge.viewFor({},game,'nfl'),null);
});

test('v5.1 rejects a reschedule, conflicting review, market evidence or future record',()=>{
 assert.equal(bridge.validReview(review,{...game,date:'2026-12-06T19:01Z'},'nfl'),false);
 assert.equal(bridge.validReview(review,game,'nfl',Date.parse('2026-12-05T18:00Z')),false);
 assert.equal(bridge.validReview({...review,evidence:{...review.evidence,market:{ask:.84}}},game,'nfl'),false);
 assert.equal(bridge.viewFor({reviews:{reviews:[review,{...review,provider:'Groq'}]}},game,'nfl'),null);
});
