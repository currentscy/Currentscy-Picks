const test=require('node:test'),assert=require('node:assert/strict'),R=require('./soccer-accuracy-recovery.js');
const now=Date.parse('2026-12-11T12:00:00Z'),iso=t=>new Date(t).toISOString();
const p={id:'p',scope:'soccer:eng.1',kind:'matchup',gameId:'1',modelVersion:'baseline',kickoff:iso(now-3600000),capturedAt:iso(now-7200000),sides:[{id:'a',side:'away'},{id:'h',side:'home'}],winnerId:'h',outcomeModel:{home:.45,away:.25,draw:.30},projected:{a:1,h:2}};
const r={id:'p',status:'miss',actualOutcome:'draw',actual:{a:1,h:1},regulationVerified:true,observedAt:iso(now),source:'https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/scoreboard'};
test('only verified regulation outcomes and genuine pregame forecasts; duplicate conflicts rejected',()=>{
 assert.equal(R.rows([p],[r],now).length,1);
 assert.equal(R.rows([p,{...p,id:'q'}],[r,{...r,id:'q'}],now).length,1);
 assert.equal(R.rows([{...p,capturedAt:p.kickoff}],[r],now).length,0);
 assert.equal(R.rows([p],[{...r,regulationVerified:false}],now).length,0);
 assert.equal(R.rows([p],[r,{...r,actual:{a:0,h:2}}],now).length,0);
 assert.equal(R.rows([p],[{...r,observedAt:iso(now+1)}],now).length,0);
});
test('market comparisons use same fixture archive, chronology and normalized probabilities',()=>{
 const q={...p,marketComparison:{model:p.outcomeModel,market:{home:.35,away:.30,draw:.35},observedAt:iso(now-7201000),eventTicker:'TEST'}};
 assert.ok(R.rows([q],[r],now)[0].market);
 assert.equal(R.rows([{...q,marketComparison:{...q.marketComparison,observedAt:iso(now-7199000)}}],[r],now)[0].market,null);
 assert.equal(R.rows([{...q,marketComparison:{...q.marketComparison,market:{home:.5,away:.5,draw:.5}}}],[r],now)[0].market,null);
 const x=R.report([q],[r],now);
 assert.equal(x.comparisons.market.baseline.n,x.comparisons.market.candidate.n);
 assert.equal(x.overall.drawHits,0);assert.equal(x.automaticPromotion,false);
});
test('draw challengers remain normalized and no promotion with inadequate sample',()=>{
 const row=R.rows([p],[r],now)[0],c=R.candidates(row);
 assert.equal(R.pick(c.draw180),'draw');assert.ok(R.valid(c.draw180));
 assert.equal(R.report([p],[r],now).prospective['eng.1|baseline'].state,'insufficient-training-or-no-improvement');
});
test('frozen candidate cannot use matches captured before freeze or promote automatically',()=>{
 const row=R.rows([p],[r],now)[0],training=Array.from({length:100},(_,i)=>({...row,id:'t'+i,kick:now-7200000-i*100,at:now-10800000-i*100,settled:now-3600000-i*100}));
 const key='eng.1|baseline',first=R.prospective(training,null,null,now),prior={version:R.VERSION,prospective:first};
 assert.equal(first[key].state,'awaiting-prospective-holdout');assert.equal(first[key].trainingIds.length,100);
 const stale={...row,id:'stale',kick:now+100,at:now-1,settled:now+200};
 const next=Array.from({length:50},(_,i)=>({...row,id:'f'+i,kick:now+1000+i*100,at:now+100+i*100,settled:now+2000+i*100}));
 const later=R.prospective([...training,stale,...next],null,prior,now+10000)[key];
 assert.equal(later.candidate,first[key].candidate);assert.equal(later.holdoutIds.length,50);assert.ok(!later.holdoutIds.includes('stale'));assert.equal(later.promotion,false);assert.equal(later.state,'eligible-for-review');
});

test('draw reliability distinguishes missed draw calls from probability bias and excludes invalid rows',()=>{
 const rows=[{actual:'draw',prob:{home:.45,away:.25,draw:.30}},{actual:'home',prob:{home:.6,away:.2,draw:.2}},{actual:'draw',prob:{home:.5,away:.5,draw:.5}}];
 const q=R.drawReliability(rows);assert.equal(q.n,2);assert.equal(q.meanForecast,.25);assert.equal(q.observedRate,.5);assert.equal(q.bias,-.25);assert.equal(q.drawRecall,0);assert.equal(q.drawPrecision,null);assert.ok(Math.abs(q.brier-.265)<1e-12);
 const d=R.drawCalibration(rows);assert.equal(d.state,'insufficient-training');assert.equal(d.promotion,false);
});
