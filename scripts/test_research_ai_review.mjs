import test from 'node:test';
import assert from 'node:assert/strict';
import {gameEvidence,recentGames,sanitizeAI,pregameBudget,fetchJSON,contextualEvidence,validatedScriptOrder} from './research-ai-review.mjs';
const now=Date.parse('2026-12-04T18:00:00Z');
const game={sport:'nfl',source:{eventId:'401222333',url:'https://site.api.espn.com/game'},
 gameKey:'nfl:401222333',start:'2026-12-06T18:00:00Z',
 teams:[{teamKey:'nfl:espn:1',homeAway:'away'},
        {teamKey:'nfl:espn:2',homeAway:'home'}],completed:false};
function previous(k){
 return {sport:'nfl',scheduledStart:new Date(now-(k+1)*86400000).toISOString(),
  completed:true,sourceUrl:'https://site.api.espn.com/source'+k,
  teams:[{sourceTeamId:'1',name:'Away Team',score:String(22+k)},
    {sourceTeamId:'2',name:'Home Team',score:String(14+k)}]};
}
const history=Array.from({length:9},(_,i)=>previous(i));
const quality={independentProviderAuthenticationVerified:false,
 injuryVerificationReady:false,lineupVerificationReady:false};
test('uses only historical completed games before kickoff',()=>{
 const result=recentGames([...history,{...previous(20),scheduledStart:'2026-12-07T11:00Z'}],'nfl','1',Date.parse(game.start));
 assert.equal(result.length,8);
 assert.ok(result.every(x=>Date.parse(x.date)<Date.parse(game.start)));
 assert.equal(result[0].scored,22);
});
test('game-level matchups derive both offense and opponent defense, never invent availability',()=>{
 const record=gameEvidence(game,history,[],quality,now);
 assert.ok(record);
 const e=record.evidence;
 assert.equal(e.sport,'nfl');
 assert.equal(e.sample.away,8);
 assert.equal(e.sample.home,8);
 assert.equal(e.matchup.awayScored,mean(Array.from({length:8},(_,i)=>22+i)));
 assert.equal(e.matchup.homeAllowed,e.matchup.awayScored);
 assert.equal(e.quality.independentProviderVerified,false);
 assert.equal(e.quality.injuryVerified,false);
 assert.equal(e.quality.lineupVerified,false);
 assert.equal(e.archivedForecast,null);
 assert.equal(e.projection.defensive.away<=e.projection.awayScore,true);
});
function mean(xs){return xs.reduce((a,b)=>a+b)/xs.length}
test('rejects matchups without enough verifiable completed history',()=>{
 assert.equal(gameEvidence(game,history.slice(0,2),[],quality,now),null);
});
test('matches archived forecast only for same team IDs and genuine pregame timestamp',()=>{
 const saved=[{gameKey:game.gameKey,homeTeamId:'2',awayTeamId:'1',
  baselineProbability:.6,predictedAt:'2026-12-05T11:00Z',modelVersion:'test-v1',
  sourceUrl:'https://espn.com'}, {...{gameKey:game.gameKey,homeTeamId:'2',awayTeamId:'1',
  baselineProbability:.9,predictedAt:'2026-12-08T11:00Z',modelVersion:'postgame',sourceUrl:'bad'}}];
 const e=gameEvidence(game,history,saved,quality,now)?.evidence;
 assert.equal(e.archivedForecast.homeWinBaseline,.6);
 assert.equal(e.archivedForecast.modelVersion,'test-v1');
 assert.equal(gameEvidence(game,history,[{...saved[0],homeTeamId:'wrong'}],quality,now)?.evidence.archivedForecast,null);
});
test('supports qualified scoreboard sports while excluding unsupported sports and completed games',()=>{
 assert.equal(gameEvidence({...game,sport:'ufc'},history,[],quality,now),null);
 assert.equal(gameEvidence({...game,completed:true},history,[],quality,now),null);
 assert.equal(gameEvidence({...game,start:'2026-12-03T18:00Z'},history,[],quality,now),null);
 const basketball={...game,sport:'ncaa-basketball',gameKey:'ncaa-basketball:401222333'};
 const collegeHistory=history.map(x=>({...x,sport:'ncaa-basketball'}));
 assert.ok(gameEvidence(basketball,collegeHistory,[],quality,now));
 const soccer={...game,sport:'soccer-england',gameKey:'soccer-england:401222333'};
 const soccerHistory=history.map(x=>({...x,sport:'soccer-england'}));
 assert.ok(gameEvidence(soccer,soccerHistory,[],quality,now));
});
test('historical filters reject completed games that happened after evaluation time',()=>{
 const possible=recentGames([...history,{...previous(0),scheduledStart:'2026-12-05T01:00Z'}],
 'nfl','1',Date.parse(game.start),now);
 assert.equal(possible.length,8);
 assert.equal(possible.some(x=>x.date==='2026-12-05T01:00Z'),false);
});
test('NFL AI receives actual fourth-quarter collapse and comeback evidence, never invented causes',()=>{
 const tendencies={teams:{
  '1':{recentN:8,recentSecondHalfMargin:-11,recentFourthQuarterMargin:-6.25,
    halftimeLeadsLost:4,halftimeLeadGames:4,halftimeComebacks:0,halftimeDeficitGames:3,
    overtimeGames:2,overtimeLosses:1,regulationHalftimeLeadsLost:3,
    q3LeadsLost:1,q3LeadGames:3,q3Comebacks:0,q3DeficitGames:5},
  '2':{recentN:8,recentSecondHalfMargin:6.75,recentFourthQuarterMargin:1.88,
    halftimeLeadsLost:0,halftimeLeadGames:3,halftimeComebacks:2,halftimeDeficitGames:3,
    q3LeadsLost:1,q3LeadGames:5,q3Comebacks:1,q3DeficitGames:2}
 }};
 const result=gameEvidence(game,history,[],quality,now,tendencies);
 assert.equal(result.evidence.lateGameTendencies.away.halftimeLeadsLost,4);
 assert.equal(result.evidence.lateGameTendencies.away.overtimeLosses,1);
 assert.equal(result.evidence.lateGameTendencies.away.regulationHalftimeLeadsLost,3);
 assert.equal(result.evidence.lateGameTendencies.away.halftimeLeadGames,4);
 assert.equal(result.evidence.lateGameTendencies.home.recentSecondHalfMargin,6.75);
 assert.match(result.evidence.lateGameTendencies.caution,/not.*verified.*coaching|no verified fitness/i);
 assert.equal(gameEvidence({...game,sport:'nba'},history.map(x=>({...x,sport:'nba'})),[],quality,now,tendencies).evidence.lateGameTendencies,null);
});
test('soccer AI includes reconciled half-time comeback patterns but not invented causes',()=>{
 const soccer={...game,sport:'soccer-england',gameKey:'soccer-england:401222333'};
 const events=history.map(h=>({...h,sport:'soccer-england'}));
 const finals=Array.from({length:6},(_,i)=>({
  gameKey:'soccer-england:'+i,league:'eng.1',complete:true,eventCoverage:'reported',
  scheduledStart:new Date(now-(20+i)*86400000).toISOString(),
  teams:{away:{id:'1',name:'Away',score:1},home:{id:'2',name:'Home',score:1}},
  events:[
   {kind:'goal',teamId:'1',minute:20,player:'Forward A',text:'Goal! Forward A.'},
   {kind:'goal',teamId:'2',minute:78,player:'Forward B',text:'Goal! Forward B.'}]
 }));
 const e=gameEvidence(soccer,events,[],quality,now,null,finals)?.evidence;
 assert.ok(e);
 assert.equal(e.soccerHalftimePatterns.away.halftimeLeads,6);
 assert.equal(e.soccerHalftimePatterns.away.leadsLost,0);
 assert.equal(e.soccerHalftimePatterns.home.halftimeDeficits,6);
 assert.match(e.soccerHalftimePatterns.source,/reconciled|Archived ESPN/);
 const absent=gameEvidence(soccer,events,[],quality,now,null,finals.slice(0,2))?.evidence;
 assert.equal(absent.soccerHalftimePatterns,null);
});
test('structured AI reviews require every 5W plus risk/limitations and valid scenario',()=>{
 const answer={who:'Home may have a defense edge',what:'Lower-score script',where:'Across opposing defenses',
  when:'Quarter outcome unknown',why:'Recent scoring',risks:'Turnover uncertainty',
  missing:'Verified players, lineups',scenario:'defensive'};
 assert.deepEqual(sanitizeAI(answer),answer);
 assert.equal(sanitizeAI({...answer,missing:undefined}),null);
 assert.equal(sanitizeAI({...answer,scenario:'90%'}),null);
});

test('pregame quota is reduced for unreviewed misses or stale diagnosis, restored for fresh cleared backlog',()=>{const report={generatedAt:new Date(now).toISOString(),progress:{pendingMissAI:1}};assert.equal(pregameBudget(report,now),4);assert.equal(pregameBudget({...report,progress:{pendingMissAI:0}},now),20);assert.equal(pregameBudget({...report,progress:{pendingMissAI:0}},now+91*60000),4);assert.equal(pregameBudget({},now),4);assert.equal(pregameBudget({...report,generatedAt:new Date(now+1000).toISOString(),progress:{pendingMissAI:0}},now),4)});
test('rate limited pregame provider immediately enters shared cooldown and all attempts count toward budget',async()=>{const session={calls:{},cooldowns:{},budget:2};let calls=0;const f=async()=>{calls++;return {ok:false,status:429,headers:{get:()=> '3600'}}};await assert.rejects(fetchJSON('https://example.com',{},'Groq',session,f),/429/);assert.equal(calls,1);assert.ok(session.cooldowns.Groq>Date.now()+3500000);await assert.rejects(fetchJSON('https://example.com',{},'Groq',session,f),/cooldown/);const good=async()=>{calls++;return {ok:true,json:async()=>({ok:true})}};assert.deepEqual(await fetchJSON('https://example.com',{},'Gemini',session,good),{ok:true});await assert.rejects(fetchJSON('https://example.com',{},'Gemini',session,good),/budget/);assert.equal(calls,2)});


test('Phase 5 pregame AI receives only matching archived contextual questions and must acknowledge exact lesson IDs',()=>{
 const e=gameEvidence(game,history,[],quality,now)?.evidence;
 const p={id:'p1',kind:'matchup',scope:'nfl',gameId:e.gameId,kickoff:e.kickoff,capturedAt:new Date(now-1000).toISOString(),modelVersion:'v1',winnerId:'1',sides:[{id:'1',side:'away'},{id:'2',side:'home'}],projected:{'1':24,'2':20},factors:[{label:'Passing yards',favors:'1',strength:.3}]};
 const prior=new Date(now-86400000).toISOString(),memory={version:'stage2-phase3-v1',activeModelChanged:false,generatedAt:prior,lessons:[{id:'lesson-1',status:'unvalidated_hypothesis',active:false,automaticModelChange:false,validation:{status:'not_tested'},firstObservedAt:prior,lastObservedAt:prior,independentFixtures:1,trigger:{scope:'nfl',sport:'nfl',modelVersion:'v1',selectionClass:'team',relationship:'signal_favors_selected_side',signalLabel:'Passing yards',signalKey:'passing yards',observedMetric:'passing yards',signalOrigin:'archived_forecast_factor',diagnosticKey:'paired_domain_passing_yards'},testPlan:{requiresFeatureMapping:false},examples:[{gameId:'old',capturedAt:new Date(now-4*86400000).toISOString(),kickoff:new Date(now-3*86400000).toISOString(),resultObservedAt:new Date(now-2*86400000).toISOString(),diagnosedAt:prior,diagnosisId:'old-review'}]}]};
 const readFn=(path,fallback)=>path.includes('/predictions/')?[p]:fallback,c=contextualEvidence(e,memory,now,readFn);assert.equal(c.questions[0].lessonId,'lesson-1');assert.equal(c.shadow.active,false);assert.equal(c.productionChanged,false);
 assert.equal(contextualEvidence({...e,home:{...e.home,id:'wrong'}},memory,now,readFn),null);
 const answer={who:'Away',what:'Review',where:'Matchup',when:'Pregame',why:'Evidence',risks:'Uncertainty',missing:'Lineup',scenario:'uncertain'},ev={...e,contextualLessons:c};
 assert.equal(sanitizeAI(answer,ev),null);assert.equal(sanitizeAI({...answer,contextualChecks:[{lessonId:'other',status:'recheck'}]},ev),null);
 assert.deepEqual(sanitizeAI({...answer,contextualChecks:[{lessonId:'lesson-1',status:'insufficient_current_evidence'}]},ev).contextualChecks,[{lessonId:'lesson-1',status:'insufficient_current_evidence'}]);
});

test('Gateway routing is limited to verified Groq requests and separates provider and gateway credentials',async()=>{
 const {gatewayRoute}=await import('./research-ai-review.mjs');const url='https://api.groq.com/openai/v1/chat/completions',opts={headers:{Authorization:'Bearer provider-test'}},env={CLOUDFLARE_AI_GATEWAY_ACCOUNT_ID:'a'.repeat(32),CLOUDFLARE_AI_GATEWAY_TOKEN:'gateway-test'};
 assert.equal(gatewayRoute(url,opts,{},env),null);assert.equal(gatewayRoute('https://example.test',opts,{gatewayEnabled:true},env),null);
 const result=gatewayRoute(url,opts,{gatewayEnabled:true},env);assert.match(result.url,/currentscy-picks\/groq\/chat\/completions$/);assert.equal(result.options.headers.Authorization,'Bearer provider-test');assert.equal(result.options.headers['cf-aig-authorization'],'Bearer gateway-test');assert.equal(opts.headers['cf-aig-authorization'],undefined);
});

test('AI reviewer consumes fixture-bound sport tactical evidence, never market fields or future receipts',async()=>{
 const {tacticalReviewEvidence}=await import('./research-ai-review.mjs');
 const e=gameEvidence(game,history,[],quality,now).evidence;
 const p={id:'p1',kind:'matchup',scope:'nfl',gameId:e.gameId,kickoff:e.kickoff,capturedAt:new Date(now-2000).toISOString(),modelVersion:'v1',winnerId:'1',sides:[{id:'1',side:'away'},{id:'2',side:'home'}]};
 const metric={key:'epaPlay',away:.1,home:.2,awayAgainst:.03,homeAgainst:.2,awayMatchup:.15,homeMatchup:.115,sample:[5,5],sources:['Archived NFL play-by-play tactical feed'],status:'fixture-matched sport evidence'};
 const packet={version:'tactical-v4.3.0',schemaVersion:1,scope:'nfl',gameId:e.gameId,kickoff:e.kickoff,capturedAt:new Date(now-1000).toISOString(),sides:p.sides,baseline:{id:p.id},productionChanged:false,metrics:[metric,{...metric,key:'marketProbability'}],market:{price:99},coaching:{coach:[{side:'away',games:5,tendencies:{neutralEarlyPass:{value:.61,n:100}}}]},scoreResponse:{policy:'observed-team-score-response-v1',scope:'nfl',gameId:e.gameId,kickoff:e.kickoff,sides:{away:{teamId:'1',windows:{5:{sample:5,events:['1','2','3','4','5'],averageLateSwing:-4,leadProtection:{n:3,wins:2}}}}}}};
 const readFn=(path,fallback)=>path.includes('/predictions/')?[p]:path.includes('/fixtures/')?[packet]:fallback;
 const out=tacticalReviewEvidence(e,now,readFn);assert.equal(out.metrics.length,1);assert.equal(out.metrics[0].metric,'epaPlay');assert.equal(out.scheme.away.tendencies.neutralEarlyPass.rate,.61);assert.equal(out.scoreResponse.away.averageLateSwing,-4);
 assert.doesNotMatch(JSON.stringify(out),/marketProbability|price/);
 packet.market.price=1;assert.deepEqual(tacticalReviewEvidence(e,now,readFn),out);
 assert.equal(tacticalReviewEvidence({...e,home:{id:'wrong'}},now,readFn),null);
 packet.capturedAt=new Date(now+1000).toISOString();assert.equal(tacticalReviewEvidence(e,now,readFn),null);
});

test('NBA and NCAA basketball AI receive exact shot-zone attack-versus-defense samples, not market or wrong opponents',async()=>{
 const {tacticalReviewEvidence}=await import('./research-ai-review.mjs');
 for(const [sport,scope] of [['nba','nba'],['ncaa-basketball','ncaab']]){
  const e={sport,gameId:'g1',kickoff:game.start,away:{id:'1'},home:{id:'2'}},at=new Date(now-1000).toISOString();
  const p={id:'score1',kind:'matchup',scope,gameId:e.gameId,kickoff:e.kickoff,capturedAt:at,sides:[{id:'1',side:'away'},{id:'2',side:'home'}]};
  const zone={zone:'three',ownFgPct:.4,opponentAllowedFgPct:.35,ownAttemptShare:.5,opponentAllowedAttemptShare:.4,ownAttempts:200,opponentAttempts:180,ownGames:5,opponentGames:5};
  const packet={version:'tactical-v4.3.0',schemaVersion:1,scope,gameId:e.gameId,kickoff:e.kickoff,capturedAt:at,sides:p.sides,baseline:{id:p.id},productionChanged:false,metrics:[],basketballLineupContext:{scope,gameId:e.gameId,kickoff:e.kickoff,observedAt:at,productionChanged:false,sides:{away:{teamId:'1',opponentId:'2',shotMatchups:[zone]},home:{teamId:'2',opponentId:'other',shotMatchups:[zone]}}}};
  const readFn=path=>path.includes('/predictions/')?[p]:[packet];
  assert.deepEqual(tacticalReviewEvidence(e,now,readFn).matchupZones.away[0].attempts,[200,180]);
  assert.equal(tacticalReviewEvidence(e,now,readFn).matchupZones.home,undefined);
  zone.ownAttempts=1;assert.equal(tacticalReviewEvidence(e,now,readFn),null);
 }
});

test('AI organizes the independent tactical story without adding claims or changing its forecast',()=>{
 const e={scriptReview:{policy:'grounded-scenario-order-v1',facts:[{id:'a',side:'away',text:'Away runs.'},{id:'h',side:'home',text:'Home counters.'},{id:'s',side:'state',text:'If ahead, run.'}]}};
 assert.deepEqual(validatedScriptOrder(['h','a','s'],e.scriptReview),['h','a','s']);
 for(const bad of [['a','a'],['a','s'],['a','h','invented'],['a'],['h','h','a']])assert.equal(validatedScriptOrder(bad,e.scriptReview),null);
 const fields=Object.fromEntries(['who','what','where','when','why','risks','missing'].map(k=>[k,'Observed evidence.']));
 const result=sanitizeAI({...fields,scenario:'baseline',scriptOrder:['a','h'],score:{away:99},market:{price:.9}},e);
 assert.deepEqual(result.scriptOrder,['a','h']);assert.equal(result.score,undefined);assert.equal(result.market,undefined);
 assert.equal(sanitizeAI({...fields,scenario:'baseline',scriptOrder:['invented','h']},e).scriptOrder,undefined);
});
