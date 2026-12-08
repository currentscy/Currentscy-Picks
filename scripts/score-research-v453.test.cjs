const test=require('node:test'),assert=require('node:assert/strict'),M=require('../score-research-v453.js');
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
