const {test}=require('node:test'),assert=require('node:assert/strict');
const ui=require('./soccer-game-learning.js');
const observedAt=new Date().toISOString();
const match={id:'1234',date:'2026-12-06T18:00:00Z',competitors:[]};
const event={kind:'substitution',minute:64,teamId:'11',player:'Jude Bellingham',reason:'unspecified',eventId:'S1'};
const card={kind:'red-card',minute:55,teamId:'22',player:'Opposing defender',reason:'unspecified',eventId:'R1'};
const state={gameKey:'soccer-spain:1234',observedAt,teams:{away:{id:'11',name:'Real Madrid',score:1},
 home:{id:'22',name:'Opponent',score:0}},events:[card,event],eventCoverage:'reported',live:true};
const f={gameKey:'soccer-spain:1234',forecastId:'soccer-spain:1234:abc',
 model:'v409-conditional-score-time-poisson',calibrated:false,
 predictedAt:observedAt,matchMinute:65,observedScore:{away:1,home:0},
 outcomeModel:{away:.63,draw:.25,home:.12,mostLikelyScore:{away:2,home:0}},
 remainingExpectedGoals:{away:.37,home:.26},
 triggerEvents:[card,event],redCardAdjustment:{available:false},
 playerContributionVerified:false,injuryRiskEstimated:false};
const dataset={latest:{games:{'soccer-spain:1234':state}},forecasts:[f],
 risk:{'esp.1':{available:true,completedSample:50,redGames:9,fraction:.18,interval95:[.097,.306]}}};
test('only the correct league and game get the live update',()=>{
 assert.equal(ui.identity(match,'esp.1'),'soccer-spain:1234');
 assert.ok(ui.current(match,'esp.1',dataset).forecast);
 assert.equal(ui.current(match,'eng.1',dataset)?.forecast,null);
});
test('reported card and tactical substitution displayed without fake injury diagnosis',()=>{
 const html=ui.render(match,'esp.1',dataset);
 assert.match(html,/Red card/);
 assert.match(html,/Jude Bellingham/);
 assert.match(html,/reason not confirmed/);
 assert.doesNotMatch(html,/Jude Bellingham.*injured/i);
 assert.match(html,/Away 63.0%/);
 assert.match(html,/Draw 25.0%/);
 assert.match(html,/Home 12.0%/);
 assert.match(html,/red card confirmed/i);
 assert.match(html,/original pregame prediction unchanged/i);
});
test('injury label appears only when the upstream event explicitly said so',()=>{
 const injured={...event,reason:'injury-explicit-in-source'};
 const sample={...dataset,latest:{games:{'soccer-spain:1234':{...state,events:[injured]}}}};
 assert.match(ui.render(match,'esp.1',sample),/injury reported explicitly/);
});
test('empirical card likelihood has completed-game denominator and is not personal risk',()=>{
 const html=ui.render(match,'esp.1',dataset);
 assert.match(html,/18.0%/);assert.match(html,/50 completed/);
 assert.match(html,/Not an individual player probability/);
 assert.match(html,/An unexpected injury is not predicted/);
});
test('unverified winner or invented clinical probabilities are rejected',()=>{
 assert.equal(ui.validated({...f,calibrated:true},'soccer-spain:1234'),false);
 assert.equal(ui.validated({...f,gameKey:'soccer-england:1234'},'soccer-spain:1234'),false);
 assert.equal(ui.validated({...f,outcomeModel:{away:.75,home:.5,draw:0}},'soccer-spain:1234'),false);
 assert.equal(ui.validated({...f,injuryRiskEstimated:true},'soccer-spain:1234'),false);
});
test('XSS is escaped from team names and event text',()=>{
 const attack={...state,teams:{...state.teams,away:{...state.teams.away,name:'<script>bad</script>'}},
  events:[{...event,player:'<img src=x onerror=alert(1)>'}]};
 const data={...dataset,latest:{games:{'soccer-spain:1234':attack}}};
 const html=ui.render(match,'esp.1',data);
 assert.doesNotMatch(html,/<script>|<img/);
 assert.match(html,/&lt;script&gt;/);
});
test('pregame historical risk alone does not create an empty live panel',()=>{assert.equal(ui.render(match,'esp.1',{latest:{games:{}},forecasts:[],risk:dataset.risk}),'')});
test('missing data does not fabricate named-player odds or events',()=>{
 const result=ui.render(match,'esp.1',{latest:{games:{}},forecasts:[],risk:{}});
 assert.equal(result,''); // no sourced match or risk observations; do not manufacture a panel
 assert.doesNotMatch(result,/Jude Bellingham/);
});
