'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),R=require('./parameter-replay-v4535.cjs');
test('parameter tournament chooses on training only, equal fixture coverage and no future data',()=>{
 const start=Date.parse('2026-09-01T00:00Z'),day=86400000,fixtures=[];
 for(let i=0;i<45;i++)for(let j=0;j<4;j++){const a=String(j),h=String(4+(j+i)%4);fixtures.push({id:i+'-'+j,date:new Date(start+i*day).toISOString(),awayId:a,homeId:h,away:20+(i+j)%11,home:18+(2*i+j)%13})}
 const now=start+46*day,x=R.replay(fixtures,now);assert.ok(x.paired>30);assert.ok(x.candidate.train.n>0&&x.candidate.holdout.n>0);
 assert.equal(x.candidate.train.n,x.baseline.train.n);assert.equal(x.candidate.holdout.n,x.baseline.holdout.n);assert.ok(x.holdoutEvaluatedVariants.length<=2);assert.equal(x.productionEligible,false);
 const changed=fixtures.map(g=>g.date.slice(0,10)>=x.boundary?{...g,away:g.away+30}:g),y=R.replay(changed,now);assert.equal(x.candidate.parameters.id,y.candidate.parameters.id);assert.deepEqual(x.candidate.train,y.candidate.train);
 assert.equal(R.replay([...fixtures,{...fixtures[0],id:'future',date:new Date(now+day).toISOString()}],now).games,x.games);
});
test('no evidence cannot yield a validated model',()=>{const x=R.replay([],Date.now());assert.equal(x.paired,0);assert.equal(x.candidate.holdout,null);assert.equal(x.productionEligible,false)});
