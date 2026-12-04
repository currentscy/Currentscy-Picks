const {test}=require('node:test'),assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
const api=require('../period-score.js');
const html=fs.readFileSync('index.html','utf8');
const inline=html.slice(html.lastIndexOf('<script>')+8,html.lastIndexOf('</script>'));
const from=inline.indexOf('function periodScorePanel('),to=inline.indexOf('function gamePage()',from);
assert.ok(from>=0&&to>from,'period renderer must be in the actual game page');
const sandbox={window:{CurrentscyPeriodScore:api},
 esc:x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))};
vm.createContext(sandbox);
new vm.Script(inline.slice(from,to)+'\nthis.renderPeriod=periodScorePanel',{filename:'period-renderer.js'}).runInContext(sandbox);
const g={id:'101',date:'2099-01-01T12:00:00Z',competitors:[
 {homeAway:'away',team:{id:'1',displayName:'Away',abbreviation:'AWY'}},
 {homeAway:'home',team:{id:'2',displayName:'Home',abbreviation:'HME'}}
]};
function render(sport,p){return sandbox.renderPeriod({id:sport},g,p)}
test('the real Prediction page draws NFL cumulative end-of-period scores',()=>{
 const html=render('nfl',{awayScore:28,homeScore:18,nflScenario:{quarterRows:[
  {quarter:1,away:6,home:2},{quarter:2,away:8,home:5},
  {quarter:3,away:6,home:5},{quarter:4,away:8,home:6}]}});
 for(const label of ['End Q1','Halftime','End Q3','Final'])assert.ok(html.includes(label));
 assert.match(html,/AWY 14 <span>·<\/span> HME 7/);
 assert.match(html,/AWY 28 <span>·<\/span> HME 18/);
 assert.doesNotMatch(html,/Quarter scoring · historical share allocation/);
});
test('NBA and NCAA football render quarters, soccer and college basketball render halves',()=>{
 for(const sport of ['nba','ncaa']){const x=render(sport,{awayScore:100,homeScore:90});assert.match(x,/End Q1/);assert.match(x,/Halftime/);assert.match(x,/End Q3/);}
 for(const sport of ['soccer','ncaab']){const x=render(sport,{awayScore:2,homeScore:1});assert.match(x,/Halftime/);assert.doesNotMatch(x,/End Q3/);}
});
test('NHL renders periods and MLB renders innings, never football quarters',()=>{
 const hockey=render('nhl',{awayScore:2,homeScore:1}),baseball=render('mlb',{awayScore:5,homeScore:4});
 assert.match(hockey,/End P3/);assert.doesNotMatch(hockey,/End Q3/);
 assert.match(baseball,/After 9 innings/);assert.doesNotMatch(baseball,/End Q3/);
});
test('tennis/UFC stages are included without fabricated round or set scores',()=>{
 const fight=render('ufc',null),match=render('tennis',null);
 assert.match(fight,/Round 1/);assert.match(fight,/Not modeled/);
 assert.match(match,/Set 1/);assert.match(match,/Not modeled/);
});
test('UI escapes untrusted team abbreviations',()=>{
 const original=g.competitors[0].team.abbreviation;
 try{
  g.competitors[0].team.abbreviation='<script>alert(1)</script>';
  const out=render('nfl',{awayScore:20,homeScore:10});
  assert.doesNotMatch(out,/<script>/);assert.match(out,/&lt;script&gt;/);
 }finally{g.competitors[0].team.abbreviation=original}
});
