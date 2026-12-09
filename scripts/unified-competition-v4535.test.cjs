'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{predict,evaluate}=require('./unified-competition-v4535.cjs');
const p={"id":"p1","scope":"nba","kind":"matchup","gameId":"g","modelVersion":"m","kickoff":"2026-12-09T00:00:00Z","capturedAt":"2026-12-08T00:00:00Z","sides":[{"id":"a"},{"id":"b"}],"winnerId":"a","factors":[{"label":"Recent scoring advantage","favors":"a","strength":2},{"label":"Recent scoring advantage","favors":"a","strength":2},{"label":"Confirmed lineup availability","favors":"b","strength":1.8},{"label":"Kalshi market favorite","favors":"a","strength":100}]},r={"id":"p1","status":"miss","actualWinnerId":"b","observedAt":"2026-12-09T03:00:00Z"},at=Date.parse(p.capturedAt),after=Date.parse('2026-12-10T00:00:00Z');
test('independent bounded factor families, dedup, market exclusion and changed pick',()=>{const c=predict(p,at);assert.equal(c.groups.offense[0],2);assert.equal(Object.keys(c.groups).length,2);assert.equal(c.candidates[1].pick,'b');assert.equal(predict(p,after),null)});
test('paired results dedup, reject late captures and conflicting or pregame outcomes',()=>{const c=predict(p,at),key='nba|matchup|m|matchup-personnel-v1';assert.equal(evaluate([c,c],[p],[r],after).groups[key].paired.candidateHits,1);assert.equal(evaluate([c],[p],[{...r,observedAt:p.capturedAt}],after).groups[key].paired.n,0);assert.equal(evaluate([{...c,baseline:'b'}],[p],[r],after).invalidCaptures,1);assert.equal(evaluate([c],[p],[r,{...r,status:'hit'}],after).conflictingResults,1);assert.equal(evaluate([c],[p],[r],after).groups[key].productionEligible,false)});

test('recovered V102 exact enumeration preserves previously verified original-function golden fixture',()=>{
 const M=require('./unified-competition-v4535.cjs');
 const a=[{"scored":10,"allowed":30},{"scored":40,"allowed":12},{"scored":30,"allowed":21}],h=[{"scored":12,"allowed":19},{"scored":50,"allowed":7},{"scored":10,"allowed":8}];
 assert.deepEqual(M.recoveredBootstrap(a,h),{"pairs":9,"awayWinShare":0.4444444444444444,"homeWinShare":0.5555555555555556,"tieShare":0,"awayScore":19.333333333333332,"homeScore":22.666666666666668,"pick":"1"});
 assert.equal(M.recoveredBootstrap(a.slice(0,2),h),null);
});
test('legacy replay has a strict 48-hour historical embargo and excludes invalid sources',()=>{
 const M=require('./unified-competition-v4535.cjs'),day=86400000,begin=Date.parse('2026-09-01T00:00Z');
 const row=(i,away='a',home='h')=>({sport:'ncaa-football',eventKey:'g'+i,completed:true,scheduledStart:new Date(begin+i*3*day).toISOString(),observedAt:new Date(begin+i*3*day+3600000).toISOString(),sourceUrl:'https://site.api.espn.com/apis/site/v2/sports/football/college-football/scoreboard?dates=20260901',teams:[{sourceTeamId:away,homeAway:'away',score:'30',winner:true},{sourceTeamId:home,homeAway:'home',score:'10',winner:false}]});
 const rows=Array.from({length:8},(_,i)=>row(i)),r=M.legacyReplay([...rows,{...row(9),sourceUrl:'https://example.test'}],begin+40*day);
 assert.equal(r.games,8);assert.equal(r.eligible,5);assert.equal(r.paired.n,5);assert.equal(r.paired.baselineHits,5);assert.equal(r.paired.candidateHits,5);assert.equal(r.productionEligible,false);
 assert.equal(M.legacyReplay(rows,begin+7*day).eligible,0);
});

test('current NCAA forecast and recovered challenger are archived before kickoff and graded against the same final',()=>{
 const M=require('./unified-competition-v4535.cjs'),N=require('../ai-core/ncaa-production-learning.js'),A=require('./pick-audit.cjs');
 const g={id:'g',date:'2026-12-09T00:00Z',competitors:[{homeAway:'away',team:{id:'a',displayName:'Away'}},{homeAway:'home',team:{id:'b',displayName:'Home'}}]},before=Date.parse('2026-12-08T00:00Z'),later=Date.parse('2026-12-10T00:00Z');
 const history=(team,score,allowed)=>Array.from({length:3},(_,i)=>({gameId:team+i,opponentId:'opp'+i,date:new Date(before-(i+2)*86400000).toISOString(),scored:score,allowed}));
 const p={winner:'Home',awayScore:20,homeScore:24,rankScore:.6,modelVersion:N.BASE},a=history('a',40,10),h=history('b',14,30),trace=N.legacyCapture(g,p,a,h,before);
 assert.ok(trace);assert.equal(trace.candidate.pick,'0');assert.equal(trace.baseline.winnerId,'b');assert.equal(N.legacyCapture(g,p,a,h,Date.parse(g.date)),null);
 assert.equal(N.legacyCapture(g,p,[{...a[0],date:g.date},...a.slice(1)],h,before),null);
 const archived=A.makeRecord('ncaa',g,{...p,legacyNcaa:trace},before,'matchup');assert.deepEqual(archived.legacyNcaa,trace);assert.equal(archived.winnerId,'b');
 assert.equal(A.makeRecord('ncaa',g,{...p,legacyNcaa:trace},before,'top').legacyNcaa,undefined);
 const r={id:archived.id,status:'miss',actualWinnerId:'a',actual:{a:35,b:12},source:'https://site.api.espn.com/apis/site/v2/sports/football/college-football/scoreboard?dates=20261208',observedAt:'2026-12-09T04:00Z'};
 const report=M.legacyProspective([archived,archived],[r],later);assert.equal(report.paired.n,1);assert.equal(report.paired.candidateHits,1);assert.equal(report.paired.baselineHits,0);assert.equal(report.productionEligible,false);
 assert.equal(M.legacyProspective([archived],[{...r,source:'https://example.test'}],later).paired.n,0);
 assert.equal(M.legacyProspective([archived],[r,{...r,actual:{a:36,b:12}}],later).paired.n,0);
 assert.equal(M.legacyProspective([{...archived,legacyNcaa:{...trace,candidate:{...trace.candidate,pick:'1'}}}],[r],later).coverage.invalid,1);
 assert.equal(M.legacyProspective([archived],[],before+1).coverage.pending,1);
});

test('four approaches share the exact fixture, snapshot and verified result; stale and missing market abstain',()=>{
 const M=require('./unified-competition-v4535.cjs'),A=require('./pick-audit.cjs'),now=Date.parse('2026-12-08T00:00Z'),g={id:'g',date:'2026-12-09T00:00Z',status:'Scheduled',competitors:[{homeAway:'away',team:{id:'a',displayName:'Away'}},{homeAway:'home',team:{id:'b',displayName:'Home'}}]},forecast={winner:'Away',rankScore:.7,winProbability:.6,modelVersion:'m',comparison:{awayScored:20,homeScored:18,awayAllowed:25,homeAllowed:20}},market={source:'Kalshi public markets',eventTicker:'KXNBAGAME-26DEC09AB',observedAt:new Date(now).toISOString(),quotes:{away:{ticker:'A',bid:.39,ask:.41},home:{ticker:'B',bid:.59,ask:.61}}};
 const input=M.fourInputs('nba',g,forecast,market,now);assert.ok(input);const decisions=M.fourDecisions(input);assert.equal(decisions.independent,'a');assert.equal(decisions.market,'b');assert.equal(decisions.hybrid,null);assert.equal(decisions.tactical,'b');assert.equal(decisions.weight,.5);assert.equal(M.fourInputs('nba',g,forecast,null,now),null);assert.equal(M.fourInputs('nba',g,forecast,{...market,observedAt:new Date(now-31*60000).toISOString()},now),null);
 const policy={weight:.75,n:100,generatedAt:new Date(now-1).toISOString(),trainingThrough:new Date(now-10000).toISOString()},d=M.fourDecisions(input,policy);assert.equal(d.hybrid,'b');assert.equal(M.fourDecisions(input,{...policy,generatedAt:new Date(now+1).toISOString()}).weight,.5);
 const p=A.makeRecord('nba',g,forecast,now),r={id:p.id,status:'miss',actualWinnerId:'b',source:'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard',observedAt:'2026-12-09T04:00Z'},report=M.fourReport([{...input,decisions:d},{...input,decisions:d}],[p],[r],Date.parse('2026-12-10T00:00Z')),row=Object.values(report.groups)[0];assert.equal(row.paired.n,1);assert.equal(row.paired.market.hits,1);assert.equal(row.paired.independent.hits,0);assert.equal(row.paired.hybrid.hits,1);assert.equal(row.paired.tactical.hits,1);assert.equal(report.additionalProviderRequests,0);assert.equal(row.productionEligible,false);
});

test('legacy NFL rollout manifest is retired and cannot activate',()=>{const L=require('./nfl-production-learning.cjs'),N=require('../ai-core/nfl-production-learning.js'),R=require('./release-readiness.cjs'),now=Date.parse('2026-12-08T00:00Z'),report=L.report([],[],[],null,now);assert.deepEqual(report.activePolicies,[]);for(const k of [N.SCORE,N.RANK]){assert.equal(report.policies[k].state,'retired');assert.equal(N.configActive(report,k,now),null)}const spec=['nfl-policy.json',N.VERSION,'adapter','policies',[N.SCORE,N.RANK],(m,k)=>N.configActive(m,k,now),'model'];assert.ok(R.check(spec,report,now).every(x=>x.state==='retired'&&!x.actualActive));});

test('four-way tactical calculation uses only its canonical policy and validates midpoint',()=>{const M=require('./unified-competition-v4535.cjs');assert.deepEqual(M.predict(p,at,'matchup-personnel-v1').candidates,[M.predict(p,at).candidates[1]]);const A=require('./pick-audit.cjs'),g={id:'g',date:'2026-12-09T00:00Z',status:'Scheduled',competitors:[{homeAway:'away',team:{id:'a',displayName:'Away'}},{homeAway:'home',team:{id:'b',displayName:'Home'}}]},f={winner:'Away',rankScore:.99,modelVersion:'m',comparison:{awayScored:20,homeScored:18,awayAllowed:25,homeAllowed:20}},market={source:'Kalshi public markets',eventTicker:'KXNBAGAME-26DEC09AB',observedAt:new Date(at).toISOString(),quotes:{away:{ticker:'A',bid:.39,ask:.41},home:{ticker:'B',bid:.59,ask:.61}}};const input=M.fourInputs('nba',g,f,market,at);assert.equal(input.mode,'ordinal-vote');assert.equal(input.modelScores.a,1);const q=A.makeRecord('nba',g,f,at),changed={...input,market:{...input.market,normalized:{a:.6,b:.4}}};assert.equal(M.fourReport([{...changed,decisions:M.fourDecisions(changed)}],[q],[],at).invalidCaptures,1)});
