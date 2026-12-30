const test=require('node:test'),assert=require('node:assert/strict'),M=require('../dashboard/score-research-v453.js');
test('completed cards grade the saved selection, not the baseline winner or live favorite',()=>{const v={final:true,awayId:'a',homeId:'b',away:24,home:26};assert.equal(M.grade(v,'b'),'Correct');assert.equal(M.grade(v,'a'),'Incorrect');assert.equal(M.grade({...v,final:false},'b'),null);assert.equal(M.grade(v,'c'),null);assert.equal(M.grade({...v,away:26},'b'),'Tie — no winner')});
test('opponent-adjusted challenger is prospective, explicit about missing data, and inactive',()=>{const now=Date.parse('2026-12-06T20:00Z'),g={id:'1',date:new Date(now+86400000).toISOString(),competitors:[{homeAway:'away',team:{id:'a'}},{homeAway:'home',team:{id:'b'}}]},rows=Array.from({length:10},(_,i)=>({date:new Date(now-(i+1)*86400000).toISOString(),scored:24,allowed:20,opponentId:'c'})),r=new Map([['a',rows],['b',rows],['c',Array.from({length:30},(_,i)=>({date:new Date(now-(i+12)*86400000).toISOString(),scored:20,allowed:24,opponentId:'a'}))]]);const p={awayScore:39,homeScore:18},x=M.candidate(g,p,r,new Map(),null,now);assert.ok(x);assert.equal(x.features.form[0].rawFive.scored,24);assert.equal(x.features.defenseWeight,.55);assert.equal(x.active,false);assert.ok(x.missing.length);assert.equal(M.candidate(g,p,r,new Map(),null,Date.parse(g.date)),null);assert.equal(p.awayScore,39)});
test('drive evidence rejects mismatched or nonfinal summaries',()=>{assert.equal(M.drives({header:{competitions:[{id:'wrong'}]}},{id:'g',competitors:[]}),null)});

test('higher pressure faced reduces own score and higher opposing pressure faced increases it',()=>{assert.ok(M.pressureAdjustment({for:.35,against:.15},{for:.15,against:.35})<0);assert.ok(M.pressureAdjustment({for:.15,against:.35},{for:.35,against:.15})>0)});

test('late-added challenger captured before kickoff without rewriting original; results are joined independently',()=>{
 const C=require('./score-validation-capture.cjs'),kick='2026-12-13T18:00:00Z',first='2026-12-11T18:00:00Z',later='2026-12-12T18:00:00Z',after=Date.parse('2026-12-14T00:00:00Z');
 const p={id:'p',scope:'nfl',kind:'matchup',gameId:'1',kickoff:kick,capturedAt:first,modelVersion:'original',sides:[{id:'a',side:'away'},{id:'b',side:'home'}],winnerId:'a',projected:{a:39,b:18}};
 const v={version:M.VERSION,active:false,kickoff:kick,capturedAt:later,awayId:'a',homeId:'b',away:24,home:27,baselineAway:32,baselineHome:20,missing:['Verified drive history']};
 const f={...p,capturedAt:later,modelVersion:'current',projected:{a:32,b:20},scoreChallenger453:v};
 const c=C.capture(p,f,Date.parse(later));assert.equal(c.length,1);assert.equal(c[0].baselineSource,'contemporaneous_production_calculation');assert.equal(p.projected.a,39);assert.equal(p.scoreChallenger453,undefined);
 assert.equal(C.capture(p,{...f,capturedAt:kick},Date.parse(kick)).length,0);assert.equal(C.capture(p,{...f,scoreChallenger453:{...v,awayId:'wrong'}},Date.parse(later)).length,0);assert.equal(C.capture(p,{...f,scoreChallenger453:{...v,baselineAway:39}},Date.parse(later)).length,0);
 const r={id:p.id,status:'miss',actualWinnerId:'b',actual:{a:20,b:30},source:'https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard',observedAt:new Date(after).toISOString()};
 const full=C.capture(p,{...f,scoreChallenger453:{...v,missing:[]}},Date.parse(later));assert.equal(full.length,2);
 assert.equal(C.grade(c[0],p,{...r,observedAt:first},after),null);assert.equal(C.grade(c[0],p,{...r,source:'https://example.com/'},after),null);
 const report=C.report([p],[r],[...c,...full],M.VERSION,after);assert.equal(report.total,1);assert.equal(report.completeFeatureSamples,1);assert.equal(report.active,false);assert.equal(report.eligibleForReview,false);
 assert.equal(C.report([p],[r],[],M.VERSION,after).captureAudit.settledWithoutCapture,1);assert.equal(C.report([p],[],c,M.VERSION,Date.parse(later)).captureAudit.awaitingFinal,1);
});

test('controlled production trial is bounded, preserves weekly baseline, and rejects old or blocked fixtures',()=>{
 const C=require('./score-validation-capture.cjs'),now=Date.parse('2026-12-09T18:00:00Z'),kick='2026-12-13T18:00:00Z',at=new Date(now).toISOString(),g={id:'trial',date:kick,competitors:[{homeAway:'away',team:{id:'a',displayName:'Away'}},{homeAway:'home',team:{id:'b',displayName:'Home'}}]};
 const p={awayScore:39,homeScore:18,winner:'Away',winnerId:'a',rankScore:.9,modelVersion:'base'},v={version:M.VERSION,active:false,awayId:'a',homeId:'b',kickoff:kick,capturedAt:at,baselineAway:39,baselineHome:18,away:20,home:32,features:{form:[{adjusted:{n:3}},{adjusted:{n:3}}]},missing:['Verified pressure-rate sample']};
 const report={version:M.VERSION,generatedAt:at,pilot:{policy:M.PILOT,state:'trial',settled:0}},assess=(g,p)=>({...p,winnerId:p.awayScore>p.homeScore?'a':'b',winner:p.awayScore>p.homeScore?'Away':'Home'}),apply=(r=report,a=new Set(),e=null)=>M.applyPilot(g,p,v,r,a,()=>.7,assess,e,now);
 const t=apply();assert.equal(t.awayScore,32);assert.equal(t.homeScore,25);assert.equal(t.nflWeeklyBaseline,p);assert.equal(t.scorePilot.baseline.away,39);assert.equal(t.modelVersion,M.PILOT);assert.equal(t.probabilityUncalibrated,true);
 assert.equal(apply({...report,pilot:{...report.pilot,state:'review_required'}}),p);assert.equal(apply(report,new Set(['trial|'+new Date(kick).toISOString()])),p);assert.equal(apply(report,new Set(),{personnel:{away:{qb1:{flag:'Out'}}}}),p);
 const a=require('./pick-audit.cjs').makeRecord('nfl',g,t,at);assert.ok(C.pilotTrace(a));assert.equal(C.capture(a,a,now).length,1);
 const rs=new Map([[a.id,{id:a.id,status:'hit',actualWinnerId:'a',actual:{a:31,b:24},source:'https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard',observedAt:'2026-12-14T00:00:00Z'}]]);
 const x=C.report([a],[...rs.values()],[],M.VERSION,Date.parse('2026-12-14T01:00:00Z'));assert.equal(x.pilot.settled,1);assert.equal(x.pilot.metrics.pilotMAE,1);assert.equal(x.pilot.metrics.baselineMAE,7);assert.equal(x.active,false);
});


test('Dallas Seattle regression: 39–18 cannot override opposed defenses',()=>{
 const c={awayScored:37.2,homeScored:18.4,awayAllowed:34.2,homeAllowed:14.6};
 const x=M.matchupGuard(c,{}, {away:39,home:18});
 assert.equal(x.conflict,true);assert.equal(x.simulationWeight,0);assert.equal(x.away,25);assert.equal(x.home,27);
 assert.ok(x.home>x.away);assert.equal(x.defenseWeight,.55);
 const live=M.liveProjection({away:10,home:33,period:4,clock:'8:17',kickoff:'2026-12-08T01:15:00Z',observedAt:'2026-12-08T03:42:00Z',source:'ESPN summary'},c,Date.parse('2026-12-08T03:42:15Z'));
 assert.ok(live&&live.away>=10&&live.home>=33&&live.home>live.away);
 assert.equal(M.liveProjection({final:true},c),null);
});
test('drive matchup needs both verified samples and weighs opposing defense',()=>{
 const now=Date.parse('2026-12-07T12:00:00Z'),g={date:new Date(now+86400000).toISOString(),competitors:[{homeAway:'away',team:{id:'a'}},{homeAway:'home',team:{id:'h'}}]};
 const rows=(points,allowed)=>Array.from({length:5},(_,i)=>({gameId:String(i),date:new Date(now-(i+2)*86400000).toISOString(),possessions:10,opponentPossessions:10,points,allowed,otherPoints:0}));
 const ds=new Map([['a',rows(37,34)],['h',rows(18,14)]]),x=M.driveMatchup(g,ds,now);
 assert.ok(x&&x.home>x.away);assert.equal(x.pace,10);assert.equal(M.driveMatchup(g,new Map(),now),null);
});
test('historical replay rejects future results and reports retrospective coverage separately',()=>{
 const R=require('./nfl-score-replay-v4534.cjs'),now=Date.parse('2026-12-08T00:00Z');assert.equal(R.replay([{id:'future',date:'2026-12-09T00:00Z',awayId:'a',homeId:'b',away:1,home:2}],now).games,0);
 assert.equal(R.replay([],now).prospectiveSamplesAdded,0);assert.equal(R.replay([],now).productionEligible,false);
});

test('hybrid guard freezes baseline and factor-removal scores without stacking directions',()=>{const c={awayScored:22,homeScored:23,awayAllowed:23,homeAllowed:22},t={policy:'nfl-hybrid-team-v1',away:-.2,home:.2,factors:[{family:'pass',contribution:.2,weight:1}]};const x=M.matchupGuard(c,{hybrid:true,tactical:t},null);assert.equal(x.hybrid.policy,'nfl-hybrid-team-v1');assert.deepEqual(x.hybrid.factors[0].without,x.hybrid.baseline);assert.ok(x.hybrid.combined.expected[1]>x.hybrid.baseline.expected[1]);assert.equal(x.hybrid.combined.home,x.home);assert.equal(x.hybrid.combined.away,x.away);});


test('paired NFL removals run the same guarded scorer and preserve full forecast',()=>{const c={awayScored:22,homeScored:23,awayAllowed:23,homeAllowed:22},factors=[{family:'pass',contribution:.2},{family:'protection',contribution:.3},{family:'run',contribution:-.1}],t={policy:'nfl-hybrid-team-v1',away:-.4,home:.4,factors},simulation={away:27,home:20},x=M.matchupGuard(c,{hybrid:true,tactical:t},simulation);const expected=M.matchupGuard(c,{away:.1,home:-.1},simulation);const row=x.hybrid.jointRemovals.find(r=>r.factors.includes('pass')&&r.factors.includes('protection'));assert.ok(row);assert.ok(row.without.expected.every((v,i)=>Math.abs(v-expected.expected[i])<1e-9));assert.equal(x.hybrid.jointRemovals.length,3);assert.deepEqual(x.expected,M.matchupGuard(c,{away:-.4,home:.4},simulation).expected);});
