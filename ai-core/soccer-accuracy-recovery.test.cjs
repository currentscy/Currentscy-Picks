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

test('joint score challenger requires exact archived context, hybrid and draw replay',()=>{
 const C=require('./soccer-context.js'),H=require('./soccer-hybrid.js'),D=require('./soccer-draw-risk.js'),at=Date.parse(p.capturedAt),input={away:[1.3,1,1,.92,1,1,1,1,1],home:[1.3,1,1,1.08,1,1,1,1,1],layerAway:0,layerHome:0,restVerified:false,domesticAway:0,domesticHome:0,leagueEdge:0},b=C.predict(input),hy=H.blend(b,C,input,null,null,null,at,'eng.1'),d=D.apply(hy,null,'eng.1',at,null);
 const archive=(model,z)=>({...p,modelVersion:model,winnerId:z.side==='draw'?'draw':z.side==='away'?'a':'h',outcomeModel:{away:z.away,home:z.home,draw:z.draw},projected:{a:z.awayScore,h:z.homeScore},soccerContextLearning:{adapter:C.ADAPTER,league:'eng.1',gameId:p.gameId,kickoff:p.kickoff,capturedAt:p.capturedAt,awayId:'a',homeId:'h',input},soccerHybrid:z.hybrid||null,soccerDrawRisk:z.drawRisk||null});
 for(const x of [archive(C.VERSION,b),archive(D.MODEL,d)]){
  const result={...r,status:x.winnerId==='draw'?'hit':'miss'},rows=R.rows([x],[result],now),q=rows[0].scoreReplay;
  assert.ok(q);assert.ok(R.valid(q.challenger.prob));assert.ok(q.reference.actualProbability>0);assert.ok(R.candidates(rows[0],C).sharedGoal10);
  assert.equal(R.report([x],[result],now,C).scoreComparison.n,1);
  assert.equal(R.rows([{...x,soccerContextLearning:{...x.soccerContextLearning,homeId:'wrong'}}],[result],now)[0].scoreReplay,null);
 }
 const x=archive(D.MODEL,d);assert.equal(R.scoreReplay({...x,soccerDrawRisk:{...x.soccerDrawRisk,awayXg:4.8}},'a','h','eng.1',at,Date.parse(x.kickoff),1,1),null);
});

test('independent four-way cohort compares only verified market and tactical evidence and locks the holdout',()=>{
 const base={home:.45,away:.25,draw:.30},market={home:.30,away:.20,draw:.50},q={eventTicker:'KXEPLGAME-TEST',quotes:Object.fromEntries(Object.entries(market).map(([k,v])=>[k,{ticker:'KXEPLGAME-TEST-'+k,bid:v-.01,ask:v+.01,mid:v}]))};
 assert.deepEqual(R.strictMarket({marketComparison:q},market),market);
 assert.equal(R.strictMarket({marketComparison:{...q,quotes:{...q.quotes,draw:{...q.quotes.draw,ticker:q.quotes.home.ticker}}}},market),null);
 const pair={matched:{n:3,for:2,against:1},other:{n:3,for:1,against:1}},row={league:'eng.1',version:'draw',actual:'draw',chosen:'home',prob:market,strictMarket:market,scoreReplay:{independent:base},tacticalTrace:{leagueConditional:{version:'same-league-conditional-xg-v1',league:'eng.1',away:pair,home:pair}}},key='eng.1|draw';
 const train=Array.from({length:100},(_,i)=>({...row,id:'t'+i,at:now-3000-i*10,kick:now-2000-i*10,settled:now-1000-i*10}));
 const first=R.independentFour([...train,{...train[0],id:'missing',strictMarket:null}],null,now),g=first.groups[key];
 assert.equal(g.commonN,100);assert.equal(g.settled,101);assert.equal(g.paired.independent.hits,0);assert.equal(g.paired.market.hits,100);assert.equal(g.validation.candidate,'market');
 const future=Array.from({length:50},(_,i)=>({...row,id:'f'+i,at:now+10+i*10,kick:now+1000+i*10,settled:now+2000+i*10}));
 const second=R.independentFour([...train,...future,{...row,id:'stale',at:now-1,kick:now+1,settled:now+2}],first,now+3000);
 assert.equal(second.groups[key].validation.state,'eligible-for-review');assert.equal(second.groups[key].validation.holdoutN,50);assert.equal(second.automaticPromotion,false);
 const missing=R.independentFour([...train,...future.slice(1)],second,now+4000);assert.equal(missing.groups[key].validation.state,'invalid-cohort');
 assert.equal(R.independentFour([{...row,tacticalTrace:null}],null,now).groups[key].commonN,0);
});
test('learning publisher discovers expanded competition archive directories but not global boards',()=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{soccerArchiveScopes}=require('../scripts/publish-production-learning.cjs'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'soccer-archive-'));
 try{for(const [kind,scope] of [['predictions','soccer-eng.league_cup'],['results','soccer-new.1'],['predictions','soccer-all'],['results','nba']])fs.mkdirSync(path.join(tmp,kind,scope),{recursive:true});
 assert.deepEqual(soccerArchiveScopes(tmp,['eng.1']),['soccer-eng.1','soccer-eng.league_cup','soccer-new.1']);}finally{fs.rmSync(tmp,{recursive:true,force:true})}
});
