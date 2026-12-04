const {test}=require('node:test'),assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
const api=require('../period-score.js');
const html=fs.readFileSync('index.html','utf8');
const inline=html.slice(html.lastIndexOf('<script>')+8,html.lastIndexOf('</script>'));
const from=inline.indexOf('function periodScorePanel('),to=inline.indexOf('function gamePage()',from);
assert.ok(from>=0&&to>from,'period renderer must be in the actual game page');
const sandbox={window:{CurrentscyPeriodScore:api},
 esc:x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))};
vm.createContext(sandbox);
new vm.Script(inline.slice(from,to)+'\nthis.renderPeriod=periodScorePanel',{filename:'period-renderer.js'}).runInContext(sandbox);
const g={id:'101',date:'2099-01-01T12:00:00Z',competitors:[
 {homeAway:'away',team:{id:'1',displayName:'Away',abbreviation:'AWY'}},
 {homeAway:'home',team:{id:'2',displayName:'Home',abbreviation:'HME'}}
]};
function model(sport,aq,hq){
 const mk=(q,opp)=>({date:'2098-12-02T20:00:00Z',quarters:q,opponentQuarters:opp,scored:q.reduce((a,b)=>a+b,0),allowed:opp.reduce((a,b)=>a+b,0)});
 const a=Array.from({length:4},()=>mk(aq,hq)),h=Array.from({length:4},()=>mk(hq,aq));
 return api.predictHistorical(sport,a,h,{kickoff:g.date});
}
function render(sport,periodModel){
 return sandbox.renderPeriod({id:sport},g,periodModel?{awayScore:28,homeScore:18,periodModel}:null);
}
test('real NFL Prediction score at Q1 and halftime is learned from period history, not full-game division',()=>{
 const out=render('nfl',model('nfl',[7,3,7,10],[0,10,3,7]));
 for(const label of ['End Q1','Halftime','End Q3','Final'])assert.match(out,new RegExp(label));
 assert.match(out,/AWY 7 <span>·<\/span> HME 0/);
 assert.match(out,/AWY 10 <span>·<\/span> HME 10/);
 assert.match(out,/This period only/);
 assert.match(out,/Running total/);
 assert.doesNotMatch(out,/Quarter scoring · historical share allocation/);
});
test('NBA and NCAA football show running quarter scores; soccer and college basketball show halves',()=>{
 for(const sport of ['nba','ncaa']){
  const out=render(sport,model(sport,[20,23,29,25],[26,19,30,23]));
  assert.match(out,/End Q1/);assert.match(out,/Halftime/);assert.match(out,/End Q3/);
 }
 for(const sport of ['soccer','ncaab']){
  const out=render(sport,model(sport,[1,0],[0,1]));
  assert.match(out,/Halftime/);assert.doesNotMatch(out,/End Q3/);
 }
});
test('NHL uses periods and MLB uses real past innings, not a split of final estimate',()=>{
 const nhl=render('nhl',model('nhl',[1,0,2],[0,1,1]));
 const mlb=render('mlb',model('mlb',[1,0,0,0,1,0,0,0,1],[0,1,0,0,0,0,0,1,0]));
 assert.match(nhl,/End P3/);assert.doesNotMatch(nhl,/End Q3/);
 assert.match(mlb,/After 9 innings/);assert.doesNotMatch(mlb,/End Q3/);
});
test('when evidence is absent, UI clearly withholds betting-period score',()=>{
 const out=render('nfl',null);
 assert.match(out,/No supported period prediction available/);
 assert.match(out,/No proportional estimates substituted/);
 assert.doesNotMatch(out,/AWY 7/);
});
test('UFC and tennis remain structure-only without fake scores',()=>{
 const mma=render('ufc',null),tennis=render('tennis',null);
 assert.match(mma,/Round 1/);assert.match(mma,/Not modeled/);
 assert.match(tennis,/Set 1/);assert.match(tennis,/Not modeled/);
});
test('team labels still escape untrusted content',()=>{
 const old=g.competitors[0].team.abbreviation;
 try{g.competitors[0].team.abbreviation='<script>';
 const out=render('nfl',model('nfl',[7,3,7,10],[0,10,3,7]));
 assert.doesNotMatch(out,/<script>/);assert.match(out,/&lt;script&gt;/);
 }finally{g.competitors[0].team.abbreviation=old}
});
