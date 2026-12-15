const test=require('node:test'),assert=require('node:assert/strict'),A=require('./ncaab-availability.cjs');
const now=Date.parse('2026-12-14T23:00Z'),g={scope:'ncaab',gameId:'99',kickoff:'2026-12-15T01:00Z',sides:[{id:'1',side:'away'},{id:'2',side:'home'}]};
const row={team:{id:'1'},injuries:[{athlete:{id:'10',displayName:'Player A'},status:'Out'}]};
test('college team feed remains same-provider context and never infers healthy teams',()=>{
 const d=A.parse({injuries:[row,{team:{id:'2'},injuries:[]}]},now),v=A.build(g,d,now);
 assert.equal(d.health.teams,1);assert.equal(v.sides.away.players[0].status,'Out');assert.equal(v.sides.home,undefined);assert.equal(v.independentlyConfirmed,false);assert.equal(v.fixtureSpecificReport,false);
 assert.equal(A.build(g,A.parse({injuries:[]},now),now),null);
 assert.equal(A.parse({injuries:[]},now).health.state,'empty_not_clearance');assert.equal(A.parse(null,now).health.state,'unavailable');
 assert.equal(A.build(g,A.parse({injuries:[row,row]},now),now),null);
 assert.equal(A.build(g,d,now+91*60000),null);assert.equal(A.build({...g,scope:'nba'},d,now),null);
});
