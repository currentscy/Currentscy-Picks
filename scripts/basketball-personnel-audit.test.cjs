const test=require('node:test'),assert=require('node:assert/strict'),T=require('../ai-core/tactical-intelligence.js'),P=require('./basketball-personnel-audit.cjs');
const now=Date.parse('2026-12-14T20:00Z'),g={scope:'nba',gameId:'99',kickoff:'2026-12-14T21:00Z',sides:[{id:'1',name:'Away',side:'away'},{id:'2',name:'Home',side:'home'}]};
function summary(f=g){return {header:{competitions:[{id:f.gameId,date:f.kickoff,status:{type:{completed:false,name:'STATUS_SCHEDULED'}},competitors:f.sides.map(t=>({team:{id:t.id},homeAway:t.side}))}]},injuries:[{team:{id:'1'},injuries:[]},{team:{id:'2'},injuries:[{athlete:{id:'99',displayName:'Player'},status:{name:'Out'}}]}],boxscore:{players:f.sides.map(t=>({team:{id:t.id},statistics:[{name:'Starters',athletes:Array.from({length:5},(_,i)=>({athlete:{id:t.id+String(i),displayName:'Starter '+i}}))}]}))}}}
test('basketball explicit starter groups, empty report and object injury status are preserved',()=>{
 for(const scope of ['nba','ncaab']){const f={...g,scope},s=summary(f),v=T.personnel(f,s,now);assert.equal(v.sides.away.starterStatus,'source_reported_five');assert.equal(v.sides.away.reportedStarters.length,5);assert.equal(v.sides.away.injuryReportStatus,'empty_report_not_clearance');assert.equal(v.sides.home.injuries[0].status,'Out');assert.equal(v.sides.home.independentlyConfirmed,false);
 s.boxscore.players[0].statistics[0].name='Players';assert.equal(T.personnel(f,s,now).sides.away.starterStatus,'unavailable');
 s.header.competitions[0].status.type.state='in';assert.equal(T.personnel(f,s,now).status,'unavailable')}
});
test('conflicting injury or starter entries cannot qualify a complete report',()=>{
 const s=summary();s.injuries[0].injuries=[{athlete:{id:'10'},status:'Out'},{athlete:{id:'10'},status:'Questionable'}];s.rosters=[{team:{id:'1'},roster:[{athlete:{id:'15'},starter:true}]}];
 const v=T.personnel(g,s,now);assert.equal(v.sides.away.injuryReportPresent,false);assert.equal(v.sides.away.injuryReportStatus,'incomplete_or_conflicting');assert.equal(v.sides.away.starterStatus,'conflicting');assert.equal(v.sides.away.reportedStarters.length,0);
 assert.equal(T.personnel(g,summary({...g,kickoff:'2026-12-14T21:05Z'}),now).status,'unavailable')
});
test('upcoming audit counts only fresh exact fixture evidence and never independent confirmation',()=>{
 const p=T.build(g,null,[],summary(),null,now),r=P.report([p],[{g},{g}],now+1000).groups.nba;assert.equal(r.upcoming,1);assert.equal(r.freshFixtures,1);assert.equal(r.withBothReportedFives,1);assert.equal(r.withBothInjuryReports,1);assert.equal(r.emptyReportsNotClearance,1);assert.equal(r.independentlyConfirmedFives,0);assert.equal(P.report([p],[{g}],now+31*60000).groups.nba.freshFixtures,0);
});
