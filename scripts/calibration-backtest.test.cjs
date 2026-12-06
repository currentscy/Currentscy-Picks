const test=require('node:test'),assert=require('node:assert/strict'),C=require('../ai-core/probability-calibration.js'),B=require('./calibration-backtest.cjs');
const day=86400000,start=Date.parse('2024-01-01T00:00Z'),row=i=>({id:'r'+i,game:'g'+i,kickoff:start+i*day,captured:start+i*day-1000,observed:start+i*day+1000,x:(i%10)/10,y:i%10>=5?1:0,side:'1',actual:i%10>=5?'1':'0',formSide:'0',eloSide:'1',venueSide:'1'});
test('rank not probability; monotone map and bounded input',()=>{const p=C.fit(Array.from({length:150},(_,i)=>row(i)));assert.ok(p);assert.ok(C.probability(.9,p)>C.probability(.1,p));assert.equal(C.probability(2,p),null);assert.equal(C.fit(Array.from({length:150},(_,i)=>({...row(i),y:1}))),null)});
test('proper scoring and reliability bins',()=>{const m=C.metrics([{p:.8,y:1},{p:.2,y:0}]);assert.ok(Math.abs(m.brier-.04)<1e-10);assert.equal(m.n,2);assert.equal(m.bins.length,2);assert.ok(m.interval[0]<1)});
test('split excludes late observed outcomes',()=>{const rows=Array.from({length:200},(_,i)=>row(i));rows[2].observed=start+300*day;const s=C.split(rows);assert.ok(!s.train.some(x=>x.id==='r2'));assert.ok(s.train.every(x=>x.observed<Math.min(...s.holdout.map(r=>r.captured))))});
test('frozen prospective gate, no retrospective activation; bad future results reject',()=>{const rows=Array.from({length:200},(_,i)=>row(i)),freeze=start+201*day,p={key:'g',version:C.VERSION,state:'prospective',id:'frozen',frozenAt:new Date(freeze).toISOString(),params:{intercept:-4,slope:8,reference:.5},usedGames:rows.map(x=>x.game),train:140,validation:C.comparison(Array.from({length:100},(_,i)=>({x:i<50?0:1,y:i<50?0:1})),{intercept:-4,slope:8,reference:.5})};assert.equal(C.step('g',rows,p,freeze+day).state,'prospective');const future=Array.from({length:50},(_,i)=>{const r=row(i+202);return {...r,y:1-r.y}});assert.equal(C.step('g',[...rows,...future],p,freeze+55*day).state,'rejected')});
test('walk-forward embargo and no promotion',()=>{const v=B.walk(Array.from({length:240},(_,i)=>row(i)),300);assert.ok(v.walkForwardScored>0);assert.ok(v.folds.every(f=>Date.parse(f.trainThrough)<Date.parse(f.start)));assert.equal(v.productionEligible,false);assert.ok(v.coverage<1)});
test('Elo never sees recent or future results',()=>{const v=B.elo([{id:'a',ids:['x','y'],start,outcome:'0'},{id:'b',ids:['x','y'],start:start+day,outcome:'1'},{id:'c',ids:['x','y'],start:start+3*day,outcome:'0'}]);assert.equal(v.get('a'),0);assert.equal(v.get('b'),0);assert.ok(v.get('c')<0)});

test('weekly folds preserve 100 earlier observations, embargo, and no duplicate testing; fixed replay remains distinct',()=>{
 const rows=Array.from({length:240},(_,i)=>({...row(i),observed:row(i).kickoff+2*day}));
 const w=B.walk(rows,300),m=B.walk(rows,300,true);
 assert.equal(w.fixedReplay.n,240);assert.equal(w.fixedReplay.hits,120);
 assert.ok(w.walkForwardScored>=m.walkForwardScored);assert.ok(w.folds.every(f=>f.train>=100&&Date.parse(f.trainThrough)<Date.parse(f.start)));
 assert.equal(w.folds.reduce((n,f)=>n+f.test,0),w.walkForwardScored);
 assert.equal(B.walk(rows.slice(0,50),50).walkForwardScored,0);assert.equal(B.walk(rows.slice(0,50),50).fixedReplay.n,50);
 assert.equal(w.pairedFixed.n,240);assert.equal(w.pairedFixed.delta,0);assert.equal(w.productionEligible,false);
});
test('same-week outcomes cannot train on one another; missing results remain missing',()=>{
 const rows=Array.from({length:240},(_,i)=>row(i));const v=B.walk(rows,300);
 for(const f of v.folds){const start=Date.parse(f.start);assert.equal(f.train,rows.filter(r=>r.kickoff<start&&r.observed<start).length)}
 assert.equal(B.walk([],0).fixedReplay.accuracy,null);assert.equal(B.walk([],0).combined.accuracy,null);
});

test('combined weekly and month-start folds cannot drop monthly coverage',()=>{
 const dates=Array.from({length:240},(_,i)=>({...row(i),observed:row(i).kickoff+2*day}));
 const w=B.walk(dates,300),m=B.walk(dates,300,true);
 assert.ok(w.walkForwardScored>=m.walkForwardScored);
 const startOfMonth=Date.parse('2026-12-01T00:00Z');
 assert.equal(B.foldStart(startOfMonth),startOfMonth);
 assert.ok(w.folds.every(f=>Date.parse(f.trainThrough)<Date.parse(f.start)));
});
