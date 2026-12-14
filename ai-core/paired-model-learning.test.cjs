const test=require('node:test'),assert=require('node:assert/strict'),L=require('./paired-model-learning.js');
const rows=(n,oldWins,offset=0)=>Array.from({length:n},(_,i)=>({id:'m'+(i+offset),at:100+10*(i+offset),stamp:101+10*(i+offset),settled:102+10*(i+offset),oldHit:+(i<oldWins),newHit:+(i>=oldWins),oldBrier:i<oldWins?.1:.8,newBrier:i<oldWins?.8:.1}));
test('fixed reviews, fresh evidence after switch, no reuse of old cohort',()=>{
 const opts={candidate:'new',lossPairs:[['oldBrier','newBrier']]};
 assert.equal(L.decide(rows(39,39),null,1000,opts).state,'new');
 const r=L.decide(rows(40,38),null,1000,opts);assert.equal(r.state,'baseline');assert.equal(r.switchAt,1000);
 assert.equal(L.decide(rows(40,0),r,1000,opts).state,'baseline');
 const later=[...rows(40,38),...rows(40,1,100)];const q=L.decide(later,r,2000,opts);assert.equal(q.state,'new');assert.equal(q.cohortN,40);
});
test('reject conflicting, future and postgame captures, check probability loss safeguards',()=>{
 const x=rows(40,40),opts={candidate:'new',lossPairs:[['oldBrier','newBrier']]};
 assert.equal(L.decide(x.map(r=>({...r,oldBrier:1,newBrier:0})),null,1000,opts).state,'new');
 const q=L.decide([...x,{...x[0],oldHit:0},{...x[1],id:'future',settled:1001},{...x[1],id:'late',at:x[1].stamp}],null,1000,opts);assert.equal(q.conflicts,1);assert.equal(q.n,39);
});
test('repeated reads do not trigger a new review without new samples',()=>{const x=rows(40,20),r=L.decide(x,null,1000);assert.equal(r.reviewedCount,40);assert.equal(L.decide(x,r,1100).reviewedCount,40);assert.equal(L.decide(rows(60,30),r,1200).reviewedCount,60);});
