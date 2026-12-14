const test=require('node:test'),assert=require('node:assert/strict'),P=require('./tennis-format-policy.js'),F=require('./tennis-format.js'),M=require('./tennis.js');
const DAY=86400000,now=Date.parse('2026-12-13T20:00Z'),target={id:'tennis/wta:1',stamp:now+DAY,ids:['a','b'],names:['Alpha Player','Beta Player'],surface:'Hard',bestOf:3,tournament:'WTA 250'};
const base={matchId:target.id,target,version:M.VERSION,winner:1,score:-.2,projected:'0–2',asOf:new Date(now).toISOString()};
const candidate={version:F.VERSION,matchId:target.id,stamp:target.stamp,ids:target.ids,asOf:base.asOf,winner:0,baselineWinner:1,score:.4,method:'format-matched-set-history',evidence:{rules:F.rules(target)},simulation:{distribution:[{score:'2–0',mass:.4},{score:'2–1',mass:.3},{score:'1–2',mass:.2},{score:'0–2',mass:.1}],sets:[]}};
test('new format is default on, insufficient data and proven rollback use incumbent',()=>{
 const q=P.apply(base,candidate,null,now);assert.equal(q.winner,0);assert.equal(q.projected,'2–0');assert.equal(q.formatProduction.method,candidate.method);assert.equal(q.calibrated,false);assert.equal(base.winner,1);
 assert.equal(P.apply(base,{...candidate,score:.01},null,now),base);
 assert.equal(P.apply(base,candidate,{version:P.VERSION,observedAt:base.asOf,profiles:{[P.key(candidate)]:{state:'baseline'}}},now),base);
});
const pairs=(n,oldWins,offset=0)=>Array.from({length:n},(_,i)=>{const m={...target,id:'tennis/wta:'+String(offset+i+100),stamp:now-(n-i+3)*DAY,completed:true,winner:i<oldWins?1:0,sets:i<oldWins?[[3,4],[6,6]]:[[6,6],[3,4]]};return {m,c:{...candidate,matchId:m.id,stamp:m.stamp,asOf:new Date(m.stamp-DAY).toISOString()}}});
test('paired prospective evidence controls rollback and reinstatement, never a small sample',()=>{
 const evalRows=(pairs,prior=null)=>P.report(pairs.map(x=>x.c),pairs.map(x=>x.m),prior,now),k=P.key(candidate);
 assert.equal(evalRows(pairs(10,10)).profiles[k].state,'format');
 const rollback=evalRows(pairs(40,35));assert.equal(rollback.profiles[k].state,'baseline');assert.ok(rollback.profiles[k].pOld<.025);
 assert.equal(evalRows(pairs(10,0),rollback).profiles[k].state,'baseline');
 assert.equal(evalRows(pairs(40,5,50),rollback).profiles[k].state,'baseline'); // historical matches cannot reinstate after the switch
 const late=pairs(40,40).map(x=>({...x,c:{...x.c,asOf:new Date(x.m.stamp+DAY).toISOString()}}));assert.equal(evalRows(late).profiles[k],undefined);
});
