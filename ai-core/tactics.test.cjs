const {test}=require('node:test'),assert=require('node:assert/strict');
const {build,validateReview}=require('./tactics.js');
const game={id:'401873108',date:'2099-12-08T01:15:00Z',competitors:[
 {homeAway:'away',team:{id:'6',displayName:'Dallas Cowboys'}},
 {homeAway:'home',team:{id:'26',displayName:'Seattle Seahawks'}}]};
const prediction={awayScore:23,homeScore:27,comparison:{awayScored:29,awayAllowed:25,homeScored:27,homeAllowed:20,awayRest:6,homeRest:7}};
const analysis={scenario:'defensive',who:'Seattle Seahawks defensive advantage',what:'Less scoring',where:'Both defenses',when:'Period unknown',why:'Seattle concedes fewer points',risks:'Turnovers',missing:'Confirmed lineups'};
const review={gameId:game.id,sport:'nfl',provider:'Gemini',reviewedAt:'2099-12-05T01:15:00Z',status:'reviewed',analysis,evidence:{
 kickoff:game.date,away:{id:'6'},home:{id:'26'},projection:{defensive:{away:19,home:24}}}};
test('AI review drives the qualitative scenario while numerical baseline remains unchanged',()=>{const r=build({sport:'nfl',game,forecast:prediction,review});assert.equal(r.hasAI,true);assert.equal(r.scenario.away,19);assert.equal(r.scoreBaseline.away,23);assert.equal(r.productionModelChanged,false)});
test('strict game, team identity and timestamp checks protect the match',()=>{assert.equal(validateReview({...review,gameId:'wrong'},game,'nfl'),false);assert.equal(validateReview({...review,reviewedAt:'2100-01-01T00:00:00Z'},game,'nfl'),false);assert.equal(validateReview({...review,evidence:{...review.evidence,away:{id:'9'}}},game,'nfl'),false)});
test('no AI review means honest statistical fallback, not fabricated claims',()=>{const r=build({sport:'nfl',game,forecast:prediction});assert.equal(r.hasAI,false);assert.equal(r.provider,null);assert.match(r.aiRole,/Statistical fallback/)});
test('corroborated observations are counted, not conflated with an AI opinion',()=>{const r=build({sport:'nfl',game,forecast:prediction,review,corroboration:{verified:[{kind:'injury'}]}});assert.equal(r.corroboratedClaims,1);assert.equal(r.sourceClass,'corroborated')});
test('unsupported sports and unknown scores do not generate numeric predictions',()=>{assert.equal(build({sport:'unknown',game}),null);assert.equal(build({sport:'soccer',game}).scoreBaseline,null)});
test('bad or incompatible AI response cannot hijack the decision',()=>{const bad={...review,analysis:{...analysis,scenario:'99% guaranteed'}};assert.equal(build({sport:'nfl',game,forecast:prediction,review:bad}).hasAI,false)});
