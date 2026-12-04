const test=require('node:test'),assert=require('node:assert/strict');
const {selectNFLWeekly,thursdayKey}=require('./weekly-picks.js');
const now=Date.parse('2026-12-04T18:00:00Z'); // Friday 10 AM PT
const game=(id,date,week,extra={})=>({id:String(id),date,week,
  status:'Scheduled',competitors:[{homeAway:'away',team:{id:String(id)+'a'}},{homeAway:'home',team:{id:String(id)+'h'}}],...extra});
const fixtures=[
 game(1,'2026-12-06T18:00:00Z',13),game(2,'2026-12-06T21:05:00Z',13),
 game(3,'2026-12-06T21:25:00Z',13),game(4,'2026-12-07T01:20:00Z',13),
 game(5,'2026-12-08T01:15:00Z',13),
 game(6,'2026-12-10T23:00:00Z',14),game(7,'2026-12-13T18:00:00Z',14),
 game(8,'2026-12-13T21:05:00Z',14),game(9,'2026-12-14T01:20:00Z',14),
 game(10,'2026-12-15T01:15:00Z',14)
];
const forecasts=Object.fromEntries(fixtures.map((g,i)=>[g.id,{rankScore:i<5?[.62,.86,.71,.79,.68][i]:.99-i*.025}]));
test('Thursday-to-Monday NFL gameweek gives five picks, not Friday-only games',()=>{
 const r=selectNFLWeekly(fixtures,forecasts,now);
 assert.equal(r.weekNumber,13);assert.equal(r.remaining,5);assert.equal(r.ranked.length,5);
 assert.deepEqual(r.ranked.map(x=>x.id),['2','4','3','5','1']);
 assert.match(r.label,/Week 13/);assert.match(r.label,/Dec 3–Dec 9 \(Pacific\)/);
});
test('after a gameweek has fewer than five remaining, advance to next available full week',()=>{
 const r=selectNFLWeekly(fixtures,forecasts,Date.parse('2026-12-07T02:00:00Z'));
 assert.equal(r.weekNumber,14);assert.equal(r.nextWeek,true);assert.equal(r.ranked.length,5);
 assert.ok(r.ranked.every(g=>g.week===14));
});
test('if no full gameweek is available show only genuine remaining fixtures, never invent five',()=>{
 const r=selectNFLWeekly(fixtures.slice(0,3),forecasts,now);
 assert.equal(r.remaining,3);assert.equal(r.ranked.length,3);
});
test('missing forecasts are not turned into fake picks; show board waiting for analysis',()=>{
 const r=selectNFLWeekly(fixtures,{},now);
 assert.equal(r.remaining,5);assert.equal(r.eligibleRanked,0);assert.equal(r.ranked.length,0);
});
test('completed, postponed or already-started games cannot enter upcoming ranked picks',()=>{
 const r=selectNFLWeekly([game(1,'2026-12-03T22:00:00Z',13),
  game(2,'2026-12-06T18:00:00Z',13,{completed:true}),
  game(3,'2026-12-06T19:00:00Z',13,{status:'Postponed'}),
  game(4,'2026-12-07T01:00:00Z',13)],forecasts,now);
 assert.deepEqual(r.ranked.map(g=>g.id),['4']);
});
test('Pacific Thursday evening belongs to Thursday week even if UTC Friday',()=>{
 assert.equal(thursdayKey('2026-12-04T03:00:00Z'),'2026-12-03');
 assert.equal(thursdayKey('2026-12-10T01:15:00Z'),'2026-12-03');
 assert.equal(thursdayKey('2026-12-10T21:00:00Z'),'2026-12-10');
});
test('no valid upcoming NFL schedule gives explicit empty-state metadata',()=>{
 const r=selectNFLWeekly([],{},now);
 assert.equal(r.remaining,0);assert.equal(r.weekKey,null);assert.deepEqual(r.ranked,[]);
});
