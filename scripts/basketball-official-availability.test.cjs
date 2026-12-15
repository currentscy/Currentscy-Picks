const test=require('node:test'),assert=require('node:assert/strict'),A=require('./basketball-official-availability.cjs');
test('official reports remain separate from ESPN identity and starting lineups',()=>{
 const now=Date.parse('2026-12-14T23:15Z'),g={scope:'nba',gameId:'99',kickoff:'2026-12-15T00:00Z',sides:[{id:'17',side:'away'},{id:'8',side:'home'}]};
 const d={version:'nba-official-availability-v1',productionChanged:false,generatedAt:'2026-12-14T23:10Z',issuedAt:'2026-12-14T23:00Z',source:'https://ak-static.cms.nba.com/referee/injury/Injury-Report_2026-12-14_06_00PM.pdf',games:{99:{gameId:'99',kickoff:g.kickoff,sides:{away:{teamId:'17',state:'reported_entries',players:[{name:'Player, A',status:'Out'}]},home:{teamId:'8',state:'not_submitted',players:[]}}}}};
 const x=A.build(g,d,now);assert.ok(x);assert.equal(x.playerIdentityLinked,false);assert.equal(x.startingLineupsConfirmed,false);assert.equal(x.sides.home.state,'not_submitted');
 assert.equal(A.build({...g,scope:'ncaab'},d,now),null);assert.equal(A.build(g,{...d,issuedAt:'2026-12-14T20:00Z'},now),null);assert.equal(A.build({...g,gameId:'98'},d,now),null);
});
