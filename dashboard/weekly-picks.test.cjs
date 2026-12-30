const test=require('node:test'),assert=require('node:assert/strict');
const {selectNFLWeekly,weeklyBoard,mondayKey,footballWeekKey,groupWeeks,verifiedFinal}=
 require('./weekly-picks.js');
const fri=Date.parse('2026-12-04T18:00:00Z'); // Fri 10 AM PT
const sunday=Date.parse('2026-12-07T07:59:00Z'); // Sun 11:59 PM PT
const mondayMidnight=Date.parse('2026-12-07T08:00:00Z'); // Mon 12 AM PT
const mondayLive=Date.parse('2026-12-08T02:30:00Z'); // Mon 6:30 PM PT
const mondayFinalTime=Date.parse('2026-12-08T05:40:00Z'); // Mon 9:40 PM PT
const game=(id,date,week,extra={})=>({
 id:String(id),date,week,seasonType:2,status:'Scheduled',completed:false,
 competitors:[{homeAway:'away',team:{id:'away-'+id,displayName:'Visitor '+id}},
 {homeAway:'home',team:{id:'home-'+id,displayName:'Host '+id}}],
 ...extra
});
const done=g=>({...g,status:'Final',completed:true});
const past12=[
 done(game(20,'2026-11-27T01:15:00Z',12)),
 done(game(21,'2026-11-29T18:00:00Z',12)),
 done(game(22,'2026-12-01T01:15:00Z',12))
];
const week13=[
 done(game(1,'2026-12-04T01:15:00Z',13)),
 game(2,'2026-12-06T18:00:00Z',13),
 game(3,'2026-12-06T21:05:00Z',13),
 game(4,'2026-12-06T21:25:00Z',13),
 game(5,'2026-12-07T01:20:00Z',13),
 game(6,'2026-12-06T18:00:00Z',13),
 game(7,'2026-12-06T20:00:00Z',13),
 game(8,'2026-12-08T01:15:00Z',13) // Monday DEC 7: LAST GAME
];
const week14=[
 game(9,'2026-12-11T01:15:00Z',14),
 game(10,'2026-12-13T18:00:00Z',14),
 game(11,'2026-12-13T21:05:00Z',14),
 game(12,'2026-12-13T21:25:00Z',14),
 game(13,'2026-12-14T01:20:00Z',14),
 game(14,'2026-12-13T18:00:00Z',14),
 game(15,'2026-12-15T01:15:00Z',14)
];
const schedule=[...past12,...week13,...week14];
const forecasts=Object.fromEntries(schedule.map((g,i)=>[g.id,{
 rankScore:.51+.011*i,awayScore:21+i%4,homeScore:24+i%4,
 winner:'Host '+g.id,comparison:{awayScored:25,homeAllowed:23}
}]));
const memory=()=>{const m=new Map();return {
 getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,v)}};
test('Monday Night Football groups with the preceding Thursday/Sunday NFL week',()=>{
 assert.equal(footballWeekKey('2026-12-04T01:15:00Z'),'2026-11-30');
 assert.equal(footballWeekKey('2026-12-06T21:00:00Z'),'2026-11-30');
 assert.equal(footballWeekKey('2026-12-08T01:15:00Z'),'2026-11-30');
 assert.equal(footballWeekKey('2026-12-11T01:15:00Z'),'2026-12-07');
 assert.equal(footballWeekKey('2026-12-15T01:15:00Z'),'2026-12-07');
});
test('Friday, Sunday and Monday midnight keep Week 13 (not Week 14)',()=>{
 for(const at of [fri,sunday,mondayMidnight]){
  const r=selectNFLWeekly(schedule,forecasts,at);
  assert.equal(r.weekNumber,13);assert.equal(r.weekKey,'2026-11-30');
  assert.match(r.label,/Week 13 · Dec 3–Dec 7 \(Pacific\)/);
  assert.ok(r.ranked.every(g=>g.week===13));
  assert.equal(r.rolloverRule,'after-last-official-final');
 }
});
test('an in-progress Monday game must keep Week 13 even after kickoff',()=>{
 const ready=[...past12,...week13.slice(0,-1).map(done),
  {...week13[7],status:'In Progress'},...week14];
 const r=selectNFLWeekly(ready,forecasts,mondayLive);
 assert.equal(r.weekNumber,13);assert.equal(r.awaitingFinal,true);
 assert.equal(r.lastGame.id,'8');assert.equal(r.allFinal,false);
});
test('after the official Monday final, promote Week 14 immediately, not at midnight',()=>{
 const ready=[...past12,...week13.map(done),...week14];
 const r=selectNFLWeekly(ready,forecasts,mondayFinalTime);
 assert.equal(r.weekNumber,14);assert.equal(r.weekKey,'2026-12-07');
 assert.match(r.label,/Week 14 · Dec 10–Dec 14 \(Pacific\)/);
 assert.equal(r.ranked.length,5);
 assert.ok(r.ranked.every(g=>g.week===14));
});
test('postponed or stale Monday result never triggers false week advance',()=>{
 const ready=[...past12,...week13.slice(0,-1).map(done),
  {...week13[7],status:'Scheduled',completed:false},...week14];
 const r=selectNFLWeekly(ready,forecasts,mondayFinalTime+3*86400000);
 assert.equal(r.weekNumber,13);assert.equal(r.awaitingFinal,true);
});
test('persist five original pregame picks through Sunday and Monday, even after kickoff',()=>{
 const store=memory();
 const selected=weeklyBoard(schedule,forecasts,fri,store);
 assert.equal(selected.weekNumber,13);assert.equal(selected.pinned,true);
 const ids=selected.ranked.map(g=>g.id);
 const underway=[...past12,...week13.slice(0,-1).map(done),
  {...week13[7],status:'In Progress'},...week14];
 const live=weeklyBoard(underway,{},mondayLive,store);
 assert.equal(live.weekNumber,13);assert.equal(live.pinned,true);
 assert.deepEqual(live.ranked.map(g=>g.id),ids);
 assert.ok(live.ranked.every(g=>g.weeklyCapturedAt&&g.weeklyForecast?.winner));
 const next=weeklyBoard([...past12,...week13.map(done),...week14],forecasts,mondayFinalTime,store);
 assert.equal(next.weekNumber,14);
 assert.ok(next.ranked.every(g=>g.week===14));
});
test('Monday visit without a prior snapshot cannot fabricate retroactive predictions',()=>{
 const underway=[...past12,...week13.slice(0,-1).map(done),
  {...week13[7],status:'In Progress'},...week14];
 const r=weeklyBoard(underway,forecasts,mondayLive,memory());
 assert.equal(r.weekNumber,13);assert.equal(r.pinned,false);
 assert.equal(r.ranked.length,0);
});
test('if there is NO Monday game, last Sunday final advances to next week',()=>{
 const sundayFinished=[...past12,...week13.slice(0,-1).map(done),...week14];
 const r=selectNFLWeekly(sundayFinished,forecasts,Date.parse('2026-12-07T05:00:00Z'));
 assert.equal(r.weekNumber,14);assert.ok(r.ranked.every(g=>g.week===14));
});
test('zero valid upcoming games never causes fabricated five picks',()=>{
 const r=selectNFLWeekly([...past12,...week13],{},fri);
 assert.equal(r.weekNumber,13);assert.equal(r.ranked.length,0);
});
test('do not advance because fewer than five games remain within unfinished week',()=>{
 const ready=[...past12,...week13.slice(0,6).map(done),week13[6],week13[7],...week14];
 const r=selectNFLWeekly(ready,forecasts,Date.parse('2026-12-06T22:00:00Z'));
 assert.equal(r.weekNumber,13);assert.ok(r.ranked.length<=2);
});
test('a forged post-kickoff saved projection is rejected',()=>{
 const store=memory();
 const first=weeklyBoard(schedule,forecasts,fri,store);
 assert.equal(first.pinned,true);
 const k='currentscy-nfl-top5-v402:'+first.weekKey;
 const snap=JSON.parse(store.getItem(k));
 snap.picks[0].savedAt='2026-12-20T09:00:00Z';
 store.setItem(k,JSON.stringify(snap));
 const r=weeklyBoard(schedule,forecasts,mondayLive,store);
 assert.equal(r.pinned,false);
});
test('NFL groups stay separate despite overlapping UTC dates',()=>{
 const groups=groupWeeks(schedule);
 assert.deepEqual(groups.map(g=>g.weekNumber),[12,13,14]);
 assert.equal(groups[1].lastGame.id,'8');
 assert.equal(groups[2].lastGame.id,'15');
});
test('Pacific DST transitions do not cause midnight or Monday boundary rollovers',()=>{
 assert.equal(mondayKey('2026-12-07T07:59:59Z'),'2026-11-30');
 assert.equal(mondayKey('2026-12-07T08:00:00Z'),'2026-12-07');
 assert.equal(footballWeekKey('2026-12-07T08:00:00Z'),'2026-11-30');
 assert.equal(footballWeekKey('2026-09-14T07:15:00Z'),'2026-09-07');
});
test('official final is recognized only by terminal status, not elapsed clock',()=>{
 assert.equal(verifiedFinal({status:'In Progress'}),false);
 assert.equal(verifiedFinal({status:'Final/OT'}),true);
 assert.equal(verifiedFinal({status:'Scheduled',completed:false}),false);
});

test('ESPN weekly final update switches the board only after the last game is confirmed',()=>{
 const {mergeNFLWeekResults}=require('./weekly-picks.js');
 const before=[...past12,...week13.slice(0,-1).map(done),
  {...week13[7],status:'In Progress'},...week14];
 const e={id:'8',date:week13[7].date,week:{number:13},
  status:{type:{description:'Final',completed:true}},
  competitions:[{competitors:week13[7].competitors}]};
 const merged=mergeNFLWeekResults(before,[e],13);
 assert.equal(merged.updated,1);assert.equal(merged.changed,true);
 assert.equal(merged.games.find(g=>g.id==='8').completed,true);
 assert.equal(selectNFLWeekly(merged.games,forecasts,mondayFinalTime).weekNumber,14);
});
test('ESPN mismatched gameweek or teams cannot force NFL Top 5 to roll',()=>{
 const {mergeNFLWeekResults}=require('./weekly-picks.js');
 const original=[...past12,...week13.slice(0,-1).map(done),week13[7],...week14];
 const valid={id:'8',date:week13[7].date,week:{number:13},
  status:{type:{description:'Final',completed:true}},
  competitions:[{competitors:week13[7].competitors}]};
 const otherWeek=mergeNFLWeekResults(original,[{...valid,week:{number:14}}],13);
 assert.equal(otherWeek.changed,false);
 const differentTeam=mergeNFLWeekResults(original,[{
  ...valid,competitions:[{competitors:game('fake',week13[7].date,13).competitors}]
 }],13);
 assert.equal(differentTeam.changed,false);
 const wrongDate=mergeNFLWeekResults(original,[{...valid,date:'2026-12-15T01:15:00Z'}],13);
 assert.equal(wrongDate.changed,false);
 for(const x of [otherWeek,differentTeam,wrongDate])
  assert.equal(selectNFLWeekly(x.games,forecasts,mondayFinalTime).weekNumber,13);
});

test('NFL saved schedule recovers missing dates without inventing live prices or advancing unfinished week',()=>{
 const {recoverSchedule}=require('./weekly-picks.js'),dates=['20261207','20261208','20261209','20261210'],now=Date.parse('2026-12-08T03:00:00Z');
 const monday=game('mon','2026-12-08T01:15Z',13,{status:'In Progress',sportsbookOdds:[{details:'old'}]}),thursday=game('thu','2026-12-11T01:15Z',14);
 const snapshot={schemaVersion:1,source:'ESPN complete NFL scoreboard',observedAt:new Date(now-3600000).toISOString(),requestedDays:dates.length,windowStart:dates[0],windowEnd:dates.at(-1),games:[monday,thursday]};
 const recovered=recoverSchedule(snapshot,[],dates,dates,now);
 assert.equal(recovered.games.length,2);assert.equal(recovered.cached,true);assert.deepEqual(recovered.games[0].sportsbookOdds,[]);assert.equal(recovered.games[0].sportsbookObservedAt,null);
 assert.equal(selectNFLWeekly(recovered.games,{},now).weekNumber,13);
 const current={...monday,status:'Final',completed:true};
 assert.equal(recoverSchedule(snapshot,[current],['20261210'],dates,now).games[0].completed,true);
 assert.equal(recoverSchedule({...snapshot,observedAt:new Date(now-9*3600000).toISOString()},[],dates,dates,now),null);
 assert.equal(recoverSchedule({...snapshot,windowStart:'20261206'},[],dates,dates,now),null);
 assert.equal(recoverSchedule({...snapshot,games:[monday,monday]},[],dates,dates,now),null);
});
