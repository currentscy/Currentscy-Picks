const {test}=require('node:test'),assert=require('node:assert/strict');
const engine=require('./period-score.js');
const ex={awayScore:28,homeScore:18};
const scores=p=>p.rows.map(r=>[r.label,r.away,r.home]);
test('NFL end-Q1 / halftime / end-Q3 / final are cumulative, never individual-quarter scoring',()=>{
 const p=engine.build('nfl',{...ex,nflScenario:{quarterRows:[
 {quarter:1,away:6,home:2},{quarter:2,away:8,home:5},
 {quarter:3,away:6,home:5},{quarter:4,away:8,home:6}
 ]}});
 assert.equal(p.basis,'recorded-historical-shares');
 assert.deepEqual(scores(p),[
 ['End Q1',6,2],['Halftime',14,7],['End Q3',20,12],['Final',28,18]
 ]);
});
test('when no verified quarter splits, fallback is explicitly an illustrative full-game allocation',()=>{
 const p=engine.build('nfl',ex);
 assert.equal(p.basis,'even-paced');
 assert.deepEqual(scores(p),[
 ['End Q1',7,5],['Halftime',14,10],['End Q3',21,14],['Final',28,18]
 ]);
 assert.match(p.note,/not an independently calibrated period forecast/);
});
test('quarter weights that mismatch final score cannot be treated as source-derived',()=>{
 const p=engine.build('nfl',{...ex,nflScenario:{quarterRows:[
 {quarter:1,away:2,home:1},{quarter:2,away:3,home:2},
 {quarter:3,away:4,home:2},{quarter:4,away:5,home:3}]}});
 assert.equal(p.basis,'even-paced');
 assert.equal(p.rows.at(-1).away,28);
});
test('NBA and NCAA football both use running quarter checkpoints',()=>{
 for(const sport of ['nba','ncaa']){
  const p=engine.build(sport,{awayScore:110,homeScore:104});
  assert.deepEqual(p.rows.map(r=>r.label),['End Q1','Halftime','End Q3','Final']);
  assert.ok(p.rows.every((r,i,a)=>i===0||(r.away>=a[i-1].away&&r.home>=a[i-1].home)));
  assert.equal(p.rows.at(-1).away,110);assert.equal(p.rows.at(-1).home,104);
 }
});
test('NCAA men basketball and soccer use halves instead of quarters',()=>{
 const m=engine.build('ncaab',{awayScore:78,homeScore:72});
 assert.deepEqual(scores(m),[['Halftime',39,36],['Final',78,72]]);
 const s=engine.build('soccer',{awayScore:3,homeScore:1});
 assert.deepEqual(scores(s),[['Halftime',2,1],['Full time',3,1]]);
});
test('NHL displays goals at the end of all 3 periods and discloses unmodeled ties',()=>{
 const p=engine.build('nhl',{awayScore:3,homeScore:3});
 assert.deepEqual(p.rows.map(r=>r.label),['End P1','End P2','End P3 / Regulation']);
 assert.equal(p.rows.at(-1).home,3);
 assert.match(p.note,/overtime or a shootout/);
});
test('MLB shows running runs through innings 3, 6, 9 and does not invent overtime',()=>{
 const p=engine.build('mlb',{awayScore:5,homeScore:4});
 assert.deepEqual(scores(p),[
 ['After 3 innings',3,3],['After 6 innings',5,4],['After 9 innings',5,4]
 ]);
 assert.match(p.note,/extra innings, walk-offs/);
});
test('UFC and tennis use rounds/sets without fabricated numerical projections',()=>{
 const mma=engine.build('ufc',null,{rounds:5});
 assert.equal(mma.kind,'structure-only');
 assert.deepEqual(mma.rows.map(r=>r.label),['Round 1','Round 2','Round 3','Round 4','Round 5','Fight result']);
 assert.ok(mma.rows.every(r=>r.away===null&&r.home===null));
 const tennis=engine.build('tennis',{awayScore:3,homeScore:0},{bestOf:5});
 assert.equal(tennis.kind,'structure-only');
 assert.deepEqual(tennis.rows.map(r=>r.label),['Set 1','Set 2','Set 3','Set 4 (if needed)','Set 5 (if needed)','Match result']);
});
test('no recorded score means no made-up period projections; numeric safety',()=>{
 for(const x of [null,{awayScore:NaN,homeScore:4},{awayScore:-1,homeScore:4},{awayScore:2.7,homeScore:0}]){
  const p=engine.build('soccer',x);assert.equal(p.kind,'unavailable');assert.equal(p.rows.length,0);
 }
 assert.equal(engine.build('unknown',ex),null);
});
test('all cumulative sport endpoints reconcile exactly for many plausible totals',()=>{
 for(const sport of ['nfl','ncaa','nba','ncaab','soccer','nhl','mlb']){
  for(let a=0;a<25;a++)for(let h=0;h<12;h++){
   const p=engine.build(sport,{awayScore:a,homeScore:h});
   assert.equal(p.rows.at(-1).away,a, sport);
   assert.equal(p.rows.at(-1).home,h,sport);
   for(let i=1;i<p.rows.length;i++){
    assert.ok(p.rows[i].away>=p.rows[i-1].away);
    assert.ok(p.rows[i].home>=p.rows[i-1].home);
   }
  }
 }
});
