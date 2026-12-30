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
const sandbox={window:{CurrentscyGameCard:require('../dashboard/game-card.js')},predictionCache:{nfl:{'game-13':model}},Date,
 esc:x=>String(x).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])),
 teamColor:()=> '#405060'};
vm.createContext(sandbox);
const resultStart=script.indexOf('function topWinnerResult('),resultEnd=script.indexOf('function dailyTopResult(',resultStart);
assert.ok(resultStart>=0&&resultEnd>resultStart);
vm.runInContext(script.slice(resultStart,resultEnd)+'\n'+script.slice(start,end)+'\nthis.card=nflCompactWinnerCard;',sandbox);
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
 assert.match(script,/Top Winners'\?nflCompactWinnerCard\(g,i\)/);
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

test('scheduled and live headers share the same team-color surface; no duplicate live border',()=>{
 assert.match(html,/\.game-banner\{[^}]*border:1px solid #a98b51;border-radius:14px;[^}]*var\(--away-color\) 82%[^}]*var\(--home-color\) 82%/);
 assert.match(script,/class="game-banner cp-live-banner"/);
 assert.match(script,/class="game-banner"/);
 assert.doesNotMatch(html,/\.game-layout \.cp-live-banner\{[^}]*border:/);
});
test('NFL and NBA player picks and parlays reuse verified ID portrait renderer',()=>{
 const a=script.indexOf('function playerPortrait('),b=script.indexOf('function premiumParlayLeg(',a);
 const ctx={esc:sandbox.esc};vm.createContext(ctx);vm.runInContext(script.slice(a,b)+'\nthis.portrait=playerPortrait;this.color=gameTeamColor;',ctx);
 assert.match(ctx.portrait({name:'Test Player',playerId:'123'},'nba'),/headshots\/nba\/players\/full\/123\.png/);
 assert.match(ctx.portrait({name:'Test Player',playerId:'123'},'nfl'),/headshots\/nfl\/players\/full\/123\.png/);
 assert.doesNotMatch(ctx.portrait({name:'Test Player',playerId:'invalid'},'nba'),/<img/);
 assert.match(ctx.portrait({name:'Test Player',playerId:'invalid'},'nba'),/TP/);
 assert.equal(ctx.color({team:{color:'000000',alternateColor:'C4CED4'}},'nba','away','#a42bda'),'#C4CED4');
 assert.equal(ctx.color({team:{color:'007A33'}},'nba','home','#a42bda'),'#007A33');
 assert.equal(ctx.color({},'ufc','home','#e63838'),'#315b9a');
 assert.match(script,/basketballPlayerCard\(c,i,sp\)/);assert.match(script,/basketballPlayerCard\(b.sharedWeekly\?savedLeagueQuote\(p,b\):nflSavedPrice\(p\),i,\{id:'nfl'\}/);assert.match(script,/return premiumParlayLeg\(p,i,q,null,sp.id,fixture,closed/);assert.match(script,/playerPortrait\(p,sp\)/);
});
test('saved top winner result uses actual final scores, not current projection',()=>{
 const final={...game,completed:true,status:'Final',competitors:[{...teams[0],score:'10'},{...teams[1],score:'21'}]};
 const card=sandbox.card({...final,weeklyForecast:model,weeklyCapturedAt:'2026-12-05T18:00Z'},0);
 sandbox.window.CurrentscyV4814=require('../dashboard/v4814-settlement.js');sandbox.state={sport:'nfl'};sandbox.pickAuditReport={scopes:{nfl:{recentTop:[{kind:'top',gameId:game.id,kickoff:game.date,capturedAt:'2026-12-05T18:00Z',winner:model.winner,winnerId:'10',status:'miss',actual:{10:10,11:21},actualWinnerId:'11'}]}}};
 const verifiedCard=sandbox.card({...final,weeklyForecast:model,weeklyCapturedAt:'2026-12-05T18:00Z'},0);assert.match(verifiedCard,/MISS/);assert.match(verifiedCard,/Final:/);assert.doesNotMatch(card,/data-grade="miss"/);
});
