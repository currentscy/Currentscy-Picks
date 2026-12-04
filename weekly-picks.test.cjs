const test=require('node:test'),assert=require('node:assert/strict');
const {selectNFLWeekly,weeklyBoard,mondayKey,cohort,rangeLabel}=require('./weekly-picks.js');
const fri=Date.parse('2026-12-04T18:00:00Z'); // Fri 10:00 AM PT
const sundayLate=Date.parse('2026-12-07T07:59:00Z'); // Sun 11:59 PM PT
const mondayStart=Date.parse('2026-12-07T08:00:00Z'); // Mon 12:00 AM PT
const fixture=(id,date,week,extra={})=>({
 id:String(id),date,week,status:'Scheduled',
 competitors:[
  {homeAway:'away',team:{id:'away-'+id,displayName:'Visitor '+id}},
  {homeAway:'home',team:{id:'home-'+id,displayName:'Host '+id}}
 ],...extra
});
const week13=[
 fixture(1,'2026-12-04T01:15:00Z',13,{status:'Final',completed:true}),
 fixture(2,'2026-12-06T18:00:00Z',13),
 fixture(3,'2026-12-06T21:05:00Z',13),
 fixture(4,'2026-12-06T21:25:00Z',13),
 fixture(5,'2026-12-07T01:20:00Z',13),
 fixture(6,'2026-12-06T18:00:00Z',13),
 fixture(7,'2026-12-06T20:00:00Z',13),
 fixture(8,'2026-12-08T01:15:00Z',13) // MON DEC 7 — still official Week 13
];
const week14=[
 fixture(9,'2026-12-11T01:15:00Z',14),
 fixture(10,'2026-12-13T18:00:00Z',14),
 fixture(11,'2026-12-13T21:05:00Z',14),
 fixture(12,'2026-12-13T21:25:00Z',14),
 fixture(13,'2026-12-14T01:20:00Z',14),
 fixture(14,'2026-12-13T18:00:00Z',14),
 fixture(15,'2026-12-15T01:15:00Z',14) // MON DEC 14 — still official Week 14
];
const schedule=[...week13,...week14];
const forecasts=Object.fromEntries(schedule.map((g,i)=>[g.id,{
 rankScore:i*.013+.61,awayScore:21+i%5,homeScore:24+i%6,
 winner:'Host '+g.id,comparison:{awayScored:25,homeAllowed:23}
}]));
const memory=()=>{
 const m=new Map();
 return {getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,v)};
};
test('Friday Dec 4 and last minute of Sunday Dec 6 BOTH display NFL Week 13',()=>{
 const a=selectNFLWeekly(schedule,forecasts,fri);
 const b=selectNFLWeekly(schedule,forecasts,sundayLate);
 assert.equal(a.weekNumber,13);assert.equal(b.weekNumber,13);
 assert.equal(a.weekKey,'2026-11-30');assert.equal(b.weekKey,'2026-11-30');
 assert.match(a.label,/Week 13 · Nov 30–Dec 6 \(Pacific\)/);
 assert.ok(a.ranked.every(g=>g.week===13));
 assert.ok(b.ranked.every(g=>g.week===13));
});
test('Monday Dec 7 midnight Pacific switches to Week 14, excluding prior Week 13 MNF',()=>{
 const r=selectNFLWeekly(schedule,forecasts,mondayStart);
 assert.equal(r.weekNumber,14);assert.equal(r.weekKey,'2026-12-07');
 assert.equal(r.rolloverAt,'2026-12-14');
 assert.match(r.label,/Week 14 · Dec 7–Dec 13 \(Pacific\)/);
 assert.equal(r.ranked.length,5);
 assert.ok(r.ranked.every(g=>g.week===14));
 assert.ok(!r.slate.some(g=>g.id==='8'));
 assert.ok(r.slate.some(g=>g.id==='15')); // following Monday week14 still belongs to week14
});
test('last Sunday game ending or few remaining never triggers early Week 14 refresh',()=>{
 const late=Date.parse('2026-12-07T04:00:00Z'); // Sunday 8pm PT
 const r=selectNFLWeekly(schedule,forecasts,late);
 assert.equal(r.weekNumber,13);
 assert.equal(r.nextWeek,false);
 assert.ok(!r.ranked.some(g=>g.week===14));
});
test('freeze five source-backed pregame picks and keep identical rankings all Sunday',()=>{
 const store=memory();
 const first=weeklyBoard(schedule,forecasts,fri,store);
 assert.equal(first.pinned,true);assert.equal(first.ranked.length,5);
 const ids=first.ranked.map(g=>g.id);
 const finished=week13.map(g=>({...g,completed:true,status:'Final'}));
 const next=weeklyBoard([...finished,...week14],{},sundayLate,store);
 assert.equal(next.weekNumber,13);assert.equal(next.pinned,true);
 assert.deepEqual(next.ranked.map(g=>g.id),ids);
 assert.ok(next.ranked.every(g=>g.weeklyCapturedAt&&g.weeklyForecast?.winner));
 const refreshed=weeklyBoard([...finished,...week14],forecasts,mondayStart,store);
 assert.equal(refreshed.weekNumber,14);
 assert.ok(refreshed.ranked.every(g=>g.week===14));
});
test('at Sunday end without saved pregame picks, show same week and zero rather than jumping',()=>{
 const finished=week13.map(g=>({...g,completed:true,status:'Final'}));
 const r=weeklyBoard([...finished,...week14],forecasts,sundayLate,memory());
 assert.equal(r.weekNumber,13);assert.equal(r.pinned,false);
 assert.equal(r.ranked.length,0);
});
test('if only two games remain this week, do not select next week to fill Top 5',()=>{
 const sat=Date.parse('2026-12-06T10:00:00Z'); // Saturday 2am PT
 const small=week13.map((g,i)=>i<=4?{...g,completed:true,status:'Final'}:g);
 const r=selectNFLWeekly([...small,...week14],forecasts,sat);
 assert.equal(r.weekNumber,13);assert.ok(r.ranked.length<=3);
 assert.ok(r.ranked.every(g=>g.week===13));
});
test('no forecasts cannot fabricate five picks',()=>{
 const r=selectNFLWeekly(schedule,{},fri);
 assert.equal(r.weekNumber,13);assert.equal(r.ranked.length,0);
});
test('a tampered or post-kickoff weekly snapshot is rejected',()=>{
 const store=memory();
 const first=weeklyBoard(schedule,forecasts,fri,store);
 assert.equal(first.pinned,true);
 const key='currentscy-nfl-top5-v402:'+first.weekKey;
 const snap=JSON.parse(store.getItem(key));
 snap.picks[0].savedAt='2026-12-12T09:00:00Z';
 store.setItem(key,JSON.stringify(snap));
 const next=weeklyBoard(schedule,forecasts,sundayLate,store);
 assert.equal(next.pinned,false);
});
test('no NFL fixtures this calendar week is not mislabeled next week',()=>{
 const r=selectNFLWeekly(week14,forecasts,fri);
 assert.equal(r.weekNumber,null);
 assert.equal(r.ranked.length,0);assert.equal(r.weekKey,'2026-11-30');
});
test('mondayKey accounts for UTC/Pacific disagreement and daylight savings',()=>{
 assert.equal(mondayKey('2026-12-07T07:59:59Z'),'2026-11-30');
 assert.equal(mondayKey('2026-12-07T08:00:00Z'),'2026-12-07');
 assert.equal(mondayKey('2026-09-14T06:59:59Z'),'2026-09-07');
 assert.equal(mondayKey('2026-09-14T07:00:00Z'),'2026-09-14');
});
