const test=require('node:test'),assert=require('node:assert/strict');
const bridge=require('../dashboard/research-ledger-bridge.js');
const evidence=require('./evidence.js');
const engine=require('./tactics.js');
const game={id:'401234567',date:'2099-12-07T20:00:00Z',competitors:[
 {homeAway:'away',team:{id:'1',displayName:'Visitor'}},
 {homeAway:'home',team:{id:'2',displayName:'Host'}}]};
const review={sport:'soccer-england',gameId:game.id,gameKey:'soccer-england:'+game.id,
 kickoff:game.date,reviewedAt:'2099-12-05T18:00:00Z',provider:'Gemini',status:'reviewed',
 analysis:{who:'Host close edge',what:'one-goal',where:'near the box',when:'tempo not known',why:'recent scoring averages',
  risks:'unverified starters',missing:'verified injury and lineup',scenario:'defensive'},
 evidence:{kickoff:game.date,away:{id:'1'},home:{id:'2'},projection:{defensive:{away:0,home:1}}}};
const forecast={awayScore:1,homeScore:2,comparison:{awayScored:1.3,homeScored:2.0,awayAllowed:1.4,homeAllowed:1.1}};
test('V4.0.0 end-to-end: stored AI review maps to sport and drives a constrained scenario',()=>{
 const hit=bridge.viewFor({reviews:{reviews:[review]}},game,'soccer',Date.parse('2099-12-05T19:00:00Z'));
 assert.equal(hit.provider,'Gemini');
 const facts=evidence.fuse({gameKey:review.gameKey,start:game.date},[],{},Date.parse('2099-12-05T19:00:00Z'));
 const result=engine.build({sport:'soccer',game,forecast,review:hit,corroboration:facts});
 assert.equal(result.hasAI,true);assert.equal(result.scenario.home,1);
 assert.equal(result.scoreBaseline.home,2);assert.equal(result.productionModelChanged,false);
 assert.equal(result.sourceClass,'single-source-or-unverified');
});
test('V4.0.0 end-to-end: wrong game or late AI cannot replace the sports projection',()=>{
 const hit=bridge.viewFor({reviews:{reviews:[{...review,gameId:'wrong'}]}},game,'soccer');
 assert.equal(hit,null);
 const result=engine.build({sport:'soccer',game,forecast,review:hit});
 assert.equal(result.hasAI,false);assert.equal(result.scoreBaseline.home,2);
});
test('V4.0.0 end-to-end: cross-source conflict blocks verified injury influence',()=>{
 const gate=evidence.fuse({gameKey:review.gameKey,start:game.date},[{
  provider:'external',kind:'injury',entityId:'player:1',gameKey:review.gameKey,sourceObservationId:'yes',
  providerEventId:'123',observedAt:'2099-12-05T18:00:00Z',effectiveAt:'2099-12-05T18:00:00Z',
  sourceUrl:'https://external.example/info',value:'Out',verified:true
 }],{},Date.parse('2099-12-05T19:00:00Z'));
 assert.equal(gate.safeToApplyPlayerAdjustments,false);assert.equal(gate.verified.length,0);
});
