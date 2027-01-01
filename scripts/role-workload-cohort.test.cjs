'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),R=require('./role-workload-cohort.cjs');
const day=86400000,start=Date.parse('2026-01-01T00:00Z'),iso=t=>new Date(t).toISOString();
test('roles require five aligned prior appearances and bounded, directional opportunity change',()=>{
 assert.equal(R.candidate({n:5,baseline:10,last3:12}).trend,'expanding');
 assert.deepEqual(R.candidate({n:5,baseline:10,last3:14}),{trend:'expanding',mean:12.5});
 assert.deepEqual(R.candidate({n:5,baseline:10,last3:5}),{trend:'declining',mean:7.5});
 for(const p of [{n:4,baseline:10,last3:12},{n:5,baseline:10,last3:10},{n:5,baseline:10,last3:17},{n:5,baseline:0,last3:0}])assert.equal(R.candidate(p),null);
});
function game(i,loss=false){
 const kickoff=start+i*day,id='g'+i,metric='minutes',p={n:5,baseline:10,last3:12,candidate:10.5,metric,teamId:'a',playerId:'p'};
 const capture={id,scope:'nba',gameId:id,kickoff:iso(kickoff),capturedAt:iso(kickoff-3600000),expectations:[p,{...p,playerId:'q'}]};
 const result={...capture,observedAt:iso(kickoff+7200000),metrics:capture.expectations.map(x=>({...x,actual:loss?10:12}))};delete result.expectations;
 return {capture,result}
}
function inputs(n,from=0,loss=false){const g=Array.from({length:n},(_,i)=>game(i+from,loss));return [g.map(x=>x.capture),g.map(x=>x.result)]}
const now=iso(start+100*day),k='nba|minutes|expanding';
test('only exact archived, unambiguous pregame identities are paired',()=>{
 const [c,r]=inputs(1);assert.equal(R.groups(c,r)[k][0].rows.length,2);
 assert.deepEqual(R.groups([c[0],c[0]],r),{});
 assert.deepEqual(R.groups(c,[{...r[0],gameId:'different'}]),{});
 assert.deepEqual(R.groups(c,[{...r[0],capturedAt:r[0].kickoff}]),{});
 assert.deepEqual(R.groups(c,[{...r[0],observedAt:c[0].kickoff}]),{});
 assert.equal(R.groups(c,[{...r[0],metrics:[...r[0].metrics,r[0].metrics[0]]}])[k][0].rows.length,1);
});
test('chronological prefixes extend for sample count and never use overlap',()=>{
 const [c,r]=inputs(55);const a=R.report(c,r,null,Date.parse(now)).policies[k];
 assert.equal(a.state,'prospective');assert.equal(a.train.games,30);assert.equal(a.holdout.games,25);assert.equal(a.holdout.observations,50);
 assert.equal(a.productionChanged,false);assert.equal(a.forward.games,0);
 const delayed=r.map((x,i)=>i===29?{...x,observedAt:iso(start+51*day)}:x);
 assert.equal(R.report(c,delayed,null,Date.parse(now)).policies[k].state,'hold');
});
test('frozen prospective role must beat both benchmarks on untouched fixtures',()=>{
 const [c,r]=inputs(55);const a=R.report(c,r,null,Date.parse(now));
 const [d,e]=inputs(30,101);const b=R.report([...c,...d],[...r,...e],a,start+140*day).policies[k];assert.equal(b.state,'advisory-qualified');
 const [f,g]=inputs(30,101,true);const bad=R.report([...c,...f],[...r,...g],a,start+140*day).policies[k];assert.equal(bad.state,'rejected');
 const [x,y]=inputs(30,141,true);const rollback=R.report([...c,...d,...x],[...r,...e,...y],{...a,policies:{[k]:b}},start+180*day).policies[k];assert.equal(rollback.state,'rolled_back');assert.equal(rollback.productionChanged,false);
});
test('adverse historical cohort cannot qualify even with sufficient games',()=>{
 const [c,r]=inputs(55,0,true);assert.equal(R.report(c,r,null,Date.parse(now)).policies[k].state,'hold');
});

const W=require('../ai-core/workload-standard.js');
test('qualified opportunity policy reaches new frozen workload predictions only',()=>{
 const [c,r]=inputs(55),prior=R.report(c,r,null,Date.parse(now));const [d,e]=inputs(30,101),when=start+140*day,roleCohorts=R.report([...c,...d],[...r,...e],prior,when);
 const report={version:W.VERSION,revision:W.REVISION,generatedAt:iso(when),roleCohorts},p={n:5,baseline:10,last3:12,candidate:10.5,metric:'minutes',teamId:'a',playerId:'p'},kick=iso(when+day);
 const f=W.roleForecast('nba',p,report,when,kick);assert.equal(f.expected,12);assert.ok(W.boundRoleForecast('nba',{...p,roleForecast:f},iso(when)));assert.equal(W.boundRoleForecast('nba',{...p,roleForecast:f},iso(when-1)),false);
 assert.equal(W.roleForecast('ncaab',p,report,when,kick),null);assert.equal(W.roleForecast('nba',p,report,when-1,kick),null);assert.equal(W.roleForecast('nba',p,report,when+4*day,iso(when+5*day)),null);assert.equal(W.roleForecast('nba',p,report,when,kick.replace('2026','2025')),null);
 for(const state of ['hold','prospective','rejected','rolled_back'])assert.equal(W.roleForecast('nba',p,{...report,roleCohorts:{...roleCohorts,policies:{[k]:{...roleCohorts.policies[k],state}}}},when,kick),null);
 const invalid={...roleCohorts.policies[k],forward:{...roleCohorts.policies[k].forward,observations:49}};assert.equal(W.roleForecast('nba',p,{...report,roleCohorts:{...roleCohorts,policies:{[k]:invalid}}},when,kick),null);
});