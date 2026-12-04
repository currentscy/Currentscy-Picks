const {test}=require('node:test'),assert=require('node:assert/strict');
const p=require('./period-score.js');
const dates=['2026-11-22T20:00:00Z','2026-11-29T20:00:00Z','2026-12-01T20:00:00Z'];
const game=(q,opp,i=0)=>({date:dates[i],quarters:q,opponentQuarters:opp,
 scored:q.reduce((a,b)=>a+b,0),allowed:opp.reduce((a,b)=>a+b,0)});
const away=dates.map((_,i)=>game([7,3,7,10],[3,7,0,7],i));
const home=dates.map((_,i)=>game([0,10,3,7],[10,0,7,0],i));
const forecast={awayScore:28,homeScore:18}; // independent baseline
const fit=(sport='nfl',a=away,h=home)=>p.predictHistorical(sport,a,h,{kickoff:'2026-12-06T18:00:00Z'});
test('Q1, halftime, Q3 and final are independently predicted from historic per-quarter scoring',()=>{
 const model=fit();
 assert.ok(model);
 assert.equal(model.basis,'historical-per-period-matchup');
 const series=p.build('nfl',{...forecast,periodModel:model});
 assert.equal(series.kind,'period-model');
 assert.deepEqual(series.rows.map(r=>r.label),['End Q1','Halftime','End Q3','Final']);
 assert.deepEqual(series.rows.map(r=>[r.away,r.home]),[[9,2],[10,10],[17,12],[22,19]]);
 assert.equal(series.rows[0].periodTotal,11);
 assert.equal(series.rows[1].periodTotal,9);
 assert.equal(series.rows[1].total,20); // halftime combined is NOT Q2-only total
 assert.notDeepEqual(series.final,{away:28,home:18},'model is not forced to match main final forecast');
 assert.match(series.note,/Uncalibrated single-source estimates/);
});
test('without completed quarter history it refuses to create fantasy score checkpoints',()=>{
 let result=p.build('nfl',forecast);
 assert.equal(result.kind,'unavailable');
 assert.equal(result.rows.length,0);
 assert.match(result.note,/No proportional estimates substituted/);
 const insufficient=fit('nfl',away.slice(0,2),home);
 assert.equal(insufficient,null);
 assert.equal(p.build('nfl',{...forecast,periodModel:insufficient}).kind,'unavailable');
});
test('outcome histories later than kickoff are excluded, preventing future data leakage',()=>{
 const future=game([45,45,45,45],[0,0,0,0]);
 future.date='2026-12-10T20:00:00Z';
 assert.deepEqual(fit('nfl',[...away,future],home).periodAway,fit().periodAway);
 const noValid=p.predictHistorical('nfl',away,home,{kickoff:'2026-11-01T00:00:00Z'});
 assert.equal(noValid,null);
});
test('valid opponent period-allowed observations and completed total consistency are enforced',()=>{
 const corrupted=game([7,3,7,10],[3,7,0,7]);corrupted.scored=200;
 const broken=fit('nfl',[corrupted,...away.slice(0,2)],home);
 assert.equal(broken,null);
 const tampered=fit('nfl',away,[{...home[0],opponentQuarters:[1,1,1,1]},...home.slice(1)]);
 assert.equal(tampered,null);
});
test('basketball and college football predict quarter-stage scoring with non-proportional estimates',()=>{
 for(const sport of ['nba','ncaa']){
  const model=fit(sport),result=p.build(sport,{periodModel:model,awayScore:91,homeScore:92});
  assert.equal(result.kind,'period-model');
  assert.deepEqual(result.rows.map(x=>x.label),['End Q1','Halftime','End Q3','Final']);
  assert.notEqual(result.final.away,91);
 }
});
test('men’s college basketball and soccer independently estimate half-time and full time if half scores exist',()=>{
 const a=dates.map((_,i)=>game([1,0],[0,1],i));
 const h=dates.map((_,i)=>game([0,1],[1,0],i));
 for(const sport of ['ncaab','soccer']){
  const model=fit(sport,a,h);
  assert.ok(model);
  const r=p.build(sport,{periodModel:model,awayScore:3,homeScore:2});
  assert.deepEqual(r.rows.map(x=>x.label),['Halftime',sport==='soccer'?'Full time':'Final']);
  assert.equal(r.rows[0].periodTotal,r.rows[0].total);
  assert.equal(r.rows[1].periodTotal,r.rows[1].total-r.rows[0].total);
 }
});
test('NHL scores periods and MLB innings are estimated separately from observed segment scores',()=>{
 const a3=dates.map((_,i)=>game([1,0,2],[0,1,1],i));
 const h3=dates.map((_,i)=>game([0,1,1],[1,0,0],i));
 const hockey=p.build('nhl',{periodModel:fit('nhl',a3,h3)});
 assert.deepEqual(hockey.rows.map(x=>x.label),['End P1','End P2','End P3 / Regulation']);
 const a9=dates.map((_,i)=>game([1,0,0,0,1,0,0,0,1],[0,1,0,0,0,0,0,1,0],i));
 const h9=dates.map((_,i)=>game([0,0,1,0,0,1,0,0,0],[1,0,0,0,1,0,0,0,0],i));
 const model=fit('mlb',a9,h9);
 const baseball=p.build('mlb',{periodModel:model});
 assert.deepEqual(baseball.rows.map(x=>x.label),['After 3 innings','After 6 innings','After 9 innings']);
 assert.equal(baseball.rows[1].total,baseball.rows[0].total+baseball.rows[1].periodTotal);
 assert.match(baseball.note,/extra innings/);
});
test('sparse MLB runs are cumulatively rounded without inventing one run every inning',()=>{
 const a9=dates.map((_,i)=>game([1,0,0,0,0,0,0,0,0],[1,0,0,0,0,0,0,0,0],i));
 const h9=dates.map((_,i)=>game([1,0,0,0,0,0,0,0,0],[1,0,0,0,0,0,0,0,0],i));
 const model=fit('mlb',a9,h9);
 assert.equal(model.totalAway,1);
 assert.equal(model.periodAway.reduce((x,y)=>x+y,0),1);
});
test('UFC and tennis never pretend a statistical points score predicts rounds or sets',()=>{
 const mma=p.build('ufc',null,{rounds:5}),tennis=p.build('tennis',null,{bestOf:5});
 assert.equal(mma.kind,'structure-only');assert.equal(tennis.kind,'structure-only');
 assert.ok(mma.rows.every(r=>r.away===null));assert.ok(tennis.rows.every(r=>r.home===null));
});
test('unrecognized sports and incomplete metadata cannot produce manufactured estimates',()=>{
 assert.equal(p.build('unknown',{awayScore:20,homeScore:10}),null);
 assert.equal(p.predictHistorical('ufc',away,home),null);
 assert.equal(p.predictHistorical('nfl',away,home,{kickoff:'not a date'}),null);
 assert.equal(p.build('nba',{periodModel:{model:'fake',periodAway:[3],periodHome:[4]}}).kind,'unavailable');
});
