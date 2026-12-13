const test=require('node:test'),assert=require('node:assert/strict'),R=require('./tennis-serve-return.js'),M=require('./tennis.js');
const DAY=86400000,now=Date.parse('2026-12-12T20:00Z'),target={id:'tennis/atp:target',stamp:now+DAY,ids:['a','b'],names:['Alpha Player','Beta Player'],surface:'Hard',bestOf:3};
const row=(id,ids,winner,days,stats)=>({id,ids,winner,stamp:now-days*DAY,completed:true,exceptional:false,surface:'Hard',stats});
const high={firstIn:.65,firstServe:.8,secondServe:.6,hold:.85},low={firstIn:.55,firstServe:.55,secondServe:.4,hold:.5};
const h=Array.from({length:12},(_,i)=>[row('a'+i,['a','x'+i],0,30-i,[high,low]),row('b'+i,['b','y'+i],1,30-i,[low,high])]).flat();
test('derive only complementary measured rates, reject conflicts and preserve missing data',()=>{
 const v=R.observed({stats:[high,low]});assert.ok(Math.abs(v[0].servePoints-.73)<1e-9);assert.ok(Math.abs(v[1].returnPoints-.27)<1e-9);assert.ok(Math.abs(v[0].firstReturn-.45)<1e-9); 
});
test('missing and conflicting measures are not fabricated',()=>{
 const v=R.observed({stats:[{hold:.8},{return:.5}]});assert.equal(v[0].hold,undefined);assert.equal(v[1].return,undefined);assert.equal(v[0].firstIn,undefined);
 assert.deepEqual(R.observed({stats:[{},{}]}),[{},{}]);
});
test('historical samples, embargo and challenger preserve baseline',()=>{
 const base=M.build(target,h,now,null,2*DAY),before=JSON.stringify(base),p=R.challenge(target,[...h,row('late',['a','b'],1,1,[low,high])],now,base);
 assert.ok(p);assert.equal(p.evidence.players[0].firstIn.all.n,12);assert.equal(p.winner,0);assert.equal(p.calibrated,false);assert.equal(JSON.stringify(base),before);
 assert.equal(R.challenge(target,h.slice(0,2),now,base),null);assert.equal(R.audit(h,now).playersWithFivePointSamples,2);
 assert.equal(R.evaluate([p],[{...target,completed:true,winner:0}]).total.candidateHits,1);
});
