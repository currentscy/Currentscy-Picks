const test=require('node:test'),assert=require('node:assert/strict');
const ui=require('./nfl-game-learning.js');
const game={id:'401000123',date:'2026-12-06T18:00:00Z',competitors:[
 {homeAway:'away',team:{id:'1',displayName:'Baltimore Ravens',abbreviation:'BAL'}},
 {homeAway:'home',team:{id:'2',displayName:'Los Angeles Rams',abbreviation:'LAR'}}
]};
const f={forecastId:'nfl:401000123:halftime',gameKey:'nfl:401000123',checkpoint:'halftime',
 predictedAt:'2026-12-06T20:00:00Z',scheduledStart:game.date,
 atCheckpoint:{away:17,home:10},remainingProjection:{away:7,home:16},
 revisedFinal:{away:24,home:26},calibrated:false};
const tendencies={teams:{
 '1':{team:'Baltimore Ravens',recentN:8,recentSecondHalfMargin:-3.5,
 recentFourthQuarterMargin:-5.1,halftimeLeadsLost:3,halftimeLeadGames:5,
 q3LeadsLost:3,q3LeadGames:6,halftimeComebacks:0,halftimeDeficitGames:2,
 overtimeGames:2,overtimeLosses:1},
 '2':{team:'Los Angeles Rams',recentN:8,recentSecondHalfMargin:4.1,
 recentFourthQuarterMargin:5.3,halftimeLeadsLost:1,halftimeLeadGames:3,
 q3LeadsLost:0,q3LeadGames:3,halftimeComebacks:3,halftimeDeficitGames:5}
}};
const dataset={forecasts:[f],tendencies,summary:{games:{'401000123':{
 recordings:9,lastObservedAt:'2026-12-06T20:00:00Z'}}}};
test('only a real immutable half checkpoint, the correct event ID and a coherent score are accepted',()=>{
 assert.equal(ui.validateForecast(f,game),true);
 assert.equal(ui.validateForecast({...f,gameKey:'nfl:wrong'},game),false);
 assert.equal(ui.validateForecast({...f,checkpoint:'imagined'},game),false);
 assert.equal(ui.validateForecast({...f,predictedAt:'2026-12-06T15:00:00Z'},game),false);
 assert.equal(ui.validateForecast({...f,revisedFinal:{away:99,home:0}},game),false);
});
test('NFL panel displays the new halftime estimate and the observed results without overwriting the pregame score',()=>{
 const html=ui.render(game,dataset);
 assert.match(html,/New prediction after actual halftime/);
 assert.match(html,/BAL 17 · LAR 10/);
 assert.match(html,/BAL 24 · LAR 26/);
 assert.match(html,/9 distinct scoreboard observations/);
 assert.match(html,/Halftime leads lost 3\/5/);
 assert.match(html,/Q3 leads lost 3\/6/);
 assert.match(html,/Comebacks from halftime deficits 3\/5/);
 assert.match(html,/Overtime games 2 \(losses 1\)/);
 assert.match(html,/fourth-quarter scoring excludes overtime/);
 assert.match(html,/earlier pregame forecast unchanged/);
});
test('late-game profile counts reflect recorded games, not causal claims or probabilities',()=>{
 const html=ui.render(game,dataset);
 assert.match(html,/coaching, cardio or scheme causes/);
 assert.match(html,/Single-source ESPN/);
 assert.doesNotMatch(html,/>\s*74%/);
});
test('unsafe or unsupported snapshots cannot create forged forecasts on the page',()=>{
 const html=ui.render(game,{...dataset,forecasts:[{...f,revisedFinal:{away:0,home:0}}]});
 assert.doesNotMatch(html,/New prediction after actual halftime/);
 assert.match(html,/second-half margin/);
});
test('missing player profiles and no archived observations return an empty, stable panel',()=>{
 assert.equal(ui.render(game,null),'');
 const html=ui.render(game,{forecasts:[],tendencies:{teams:{}},summary:{games:{}}});
 assert.equal(html,'');
});
test('renderer escapes untrusted team names sourced from public reports',()=>{
 const malicious={...dataset,tendencies:{teams:{...dataset.tendencies.teams,
  '1':{...dataset.tendencies.teams['1'],team:'<script>alert(1)</script>'}}}};
 const altered={...game,competitors:[
  {homeAway:'away',team:{id:'1',displayName:'<script>alert(1)</script>',abbreviation:'BAL'}},
  game.competitors[1]]};
 const html=ui.render(altered,malicious);
 assert.doesNotMatch(html,/<script>/);
 assert.match(html,/&lt;script&gt;/);
});
