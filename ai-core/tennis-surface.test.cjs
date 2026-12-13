const test=require('node:test'),assert=require('node:assert/strict'),S=require('./tennis-surface.js'),M=require('./tennis.js');
const DAY=86400000,now=Date.parse('2026-12-12T20:00Z');
const target={id:'tennis/atp:target',stamp:now+DAY,ids:['a','b'],names:['Alpha Player','Beta Player'],surface:'Clay',bestOf:3,tier:'ATP Challenger'};
const row=(id,ids,winner,surface,days)=>({id,ids,winner,surface,stamp:now-days*DAY,completed:true,exceptional:false,tier:'ATP Challenger'});
const history=Array.from({length:24},(_,i)=>[row('a'+i,['a','x'+i],i<12?0:1,i<12?'Clay':'Hard',50-i),row('b'+i,['b','y'+i],i<12?1:0,i<12?'Clay':'Hard',50-i)]).flat();
test('surface categories and shrinkage depend on evidence, not invented venue',()=>{
 assert.equal(S.court('Indoor Hard'),'Indoor hard');assert.equal(S.court('dur intérieur'),'Indoor hard');assert.equal(S.court('Hard'),'Hard');assert.equal(S.getCourt({...target,surfaceInferred:true}),null);assert.equal(S.tier('ATP Challenger'),'challenger');
 const q=S.inspect(target,history,now);assert.equal(q.eligible,true);assert.equal(q.players[0].surfaceN,12);assert.ok(q.players[0].weight<.5);assert.ok(q.players[0].blended>q.players[1].blended);assert.equal(S.inspect({...target,surface:'Grass'},history,now).eligible,false);
});
test('embargo and conflicts exclude late, retired and contradictory rows',()=>{
 const late=row('late',['a','z'],0,'Clay',1),bad=row('bad',['a','z'],0,'Clay',10),retired={...bad,id:'ret',exceptional:true};
 const clean=S.clean([...history,late,bad,{...bad,winner:1},retired],now-2*DAY);assert.equal(clean.length,history.length);
 assert.equal(S.inspect(target,[...history,late],now).players[0].surfaceN,12);
});
test('candidate replaces features without changing baseline or publishing probabilities',()=>{
 const b=M.build(target,history,now,null,2*DAY),copy=JSON.stringify(b),q=S.challenge(target,history,now,b);
 assert.ok(q);assert.equal(JSON.stringify(b),copy);assert.equal(q.shadowOnly,true);assert.equal(q.calibrated,false);assert.deepEqual(q.features.map(f=>f.weight),b.features.map(f=>f.weight));assert.equal(q.baselineWinner,b.winner);
 const r=S.evaluate([q],[{...target,completed:true,winner:0}]);assert.equal(r.total.settled,1);assert.equal(r.promotion,false);
});
test('source replay compares equal coverage and reports no promotion',()=>{
 const rows=[...history,...Array.from({length:15},(_,i)=>row('future'+i,['a','b'],0,'Clay',20-i))],q=S.benchmark(rows,now);
 assert.ok(q.all.n>0);assert.ok(Number.isFinite(q.all.globalBrier));assert.ok(Number.isFinite(q.all.blendBrier));assert.equal(q.promotion,false);
});
