const test=require('node:test'),assert=require('node:assert/strict'),R=require('./tennis-retention.cjs');
const now=Date.parse('2026-12-14T00:00:00Z'),row=(id,completed,stamp=now-1)=>({id,stamp,completed,ids:['101','102'],names:['Alpha Player','Beta Player'],winner:completed?0:null,stats:[{aces:8},{aces:5}]});
test('keep only prediction proofs and future fixtures, strip all raw stats',()=>{const a=Array.from({length:1000},(_,i)=>row('match'+i,true));a.push(row('saved',true),row('future',false,now+86400000),row('expired',false));const v=R.compact(a,['saved'],now);assert.deepEqual(v.map(x=>x.id),['future','saved']);assert.ok(v.every(x=>JSON.stringify(x.stats)==='[{},{}]'))});
test('caps apply separately',()=>{const a=Array.from({length:400},(_,i)=>row('f'+i,false,now+1000+i));const b=Array.from({length:400},(_,i)=>row('p'+i,true,now-1000-i));assert.equal(R.compact([...a,...b],b.map(x=>x.id),now).length,256)});
test('settled forecast proof requires matching identity and pregame capture',()=>{const f={forecastId:'x',matchId:'m',asOf:new Date(now-2000).toISOString(),target:{stamp:now-1000,ids:['101','102'],names:['Alpha Player','Beta Player']}},o={forecastId:'x',matchId:'m',stamp:now-1000,observedAt:new Date(now).toISOString(),ids:['102','101'],actualWinner:'101',exceptional:false};assert.equal(R.outcomeRows([o],[f],now)[0].winner,1);assert.equal(R.outcomeRows([{...o,stamp:now}],[f],now).length,0)});

test('only unchanged descriptive summaries skip writes with a bounded freshness heartbeat',()=>{
 const a={observedAt:new Date(now).toISOString(),rows:[],linked:5},b={...a,observedAt:new Date(now+3600000).toISOString()};
 assert.equal(R.unchangedSummary('supplement-atp.json',a,b),true);assert.equal(R.unchangedSummary('working-evidence-summary.json',a,b),true);assert.equal(R.unchangedSummary('supplement-wta.json',a,{...b,linked:6}),false);
 assert.equal(R.unchangedSummary('supplement-atp.json',a,{...b,observedAt:new Date(now+6*3600000).toISOString()}),false);
 for(const p of ['health.json','forecasts.json','outcomes.json','market-comparison.json','daily-top-v3.json','evaluation.json'])assert.equal(R.unchangedSummary(p,a,b),false);
});
