// V3.7.4: Top 5 cards must be compact, readable and free of unverified personnel.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const script=html.slice(html.lastIndexOf('<script>')+8,html.lastIndexOf('</script>'));
const start=script.indexOf('function nflCompactWinnerCard(');
const end=script.indexOf('function sportPage()',start);
assert.ok(start>=0&&end>start,'Top Five card renderer should exist');
const teams=[
 {homeAway:'away',team:{id:'10',displayName:'Washington Commanders',logo:'https://example.com/a.png',color:'5A1425'}},
 {homeAway:'home',team:{id:'11',displayName:'Tennessee Titans',logo:'https://example.com/b.png',color:'1E90FF'}}
];
const game={id:'game-13',competitors:teams,date:'2026-12-06T18:00:00Z',status:'Scheduled'};
const model={awayScore:32,homeScore:21,winner:'Washington Commanders',
 rankScore:.77,winProbability:.77,probabilityUncalibrated:true,
 comparison:{awayScored:26.4,homeAllowed:23.5,homeScored:18.1,awayAllowed:19.5}};
const sandbox={predictionCache:{nfl:{'game-13':model}},Date,
 esc:x=>String(x).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])),
 teamColor:()=> '#405060'};
vm.createContext(sandbox);
vm.runInContext(script.slice(start,end)+'\nthis.card=nflCompactWinnerCard;',sandbox);
test('Top 5 presents matchup, PT time, ranked winner, score and grounded recent matchup',()=>{
 const card=sandbox.card(game,0);
 assert.match(card,/Washington Commanders/);
 assert.match(card,/Tennessee Titans/);
 assert.match(card,/Dec 6 at 10:00 AM PT/);
 assert.match(card,/Projected winner/);
 assert.match(card,/Projected score: 32–21/);
 assert.match(card,/Recent scoring: Washington Commanders 26\.4 PPG/);
 assert.match(card,/Tennessee Titans defense 23\.5 PPG allowed/);
 assert.match(card,/v374-rank">1/);
});
test('no misleading percentage, QB1 declarations, broad injuries or long provider text in top five',()=>{
 const card=sandbox.card(game,0);
 for(const disallowed of ['77%','QB verification','depth-chart QB1','NOT confirmed starter',
  'Personnel risk','No unvalidated injury','Questionable','Injured Reserve','uncalibrated']){
  assert.ok(!card.includes(disallowed),'unexpected noisy detail: '+disallowed);
 }
 assert.match(script,/Top 5 Winners'\?nflCompactWinnerCard\(g,i\)/);
});
test('the same team logs support opponent-adjusted text without invented numbers',()=>{
 const altered={...model,comparison:{}};
 sandbox.predictionCache.nfl['game-13']=altered;
 const card=sandbox.card(game,0);
 assert.doesNotMatch(card,/Recent matchup/);
 assert.match(card,/Projected score: 32–21/);
 sandbox.predictionCache.nfl['game-13']=model;
});
test('compact styling separates team names and scoring, with narrow screen rules',()=>{
 const css=html.slice(html.indexOf('/* V3.7.4 NFL Top 5:'),
  html.indexOf('</style><style id="soccer-league-select-style">'));
 assert.match(css,/\.v374-winner-card \.v374-topline\{display:grid;grid-template-columns:35px minmax\(0,1fr\)/);
 assert.match(css,/\.v374-winner-card \.v374-forecast\{display:flex;flex-wrap:wrap/);
 assert.match(css,/@media\(max-width:390px\)/);
});
