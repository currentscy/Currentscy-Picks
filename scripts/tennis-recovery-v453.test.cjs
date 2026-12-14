const test=require('node:test'),assert=require('node:assert/strict'),H=require('./tennis-recovery-v453.cjs'),now=Date.parse('2026-12-06T20:00Z');
test('bounded historical windows skip attempted ranges while retaining retry',()=>{const p=H.plan(now);assert.equal(p.length,6);assert.equal(new Set(p).size,6);const q=H.plan(now,{[p[0]]:{observedAt:new Date(now).toISOString(),state:'nonempty'}});assert.ok(!q.includes(p[0]));assert.ok(H.plan(now,{[p[0]]:{observedAt:new Date(now-100*86400000).toISOString(),state:'nonempty'}}).includes(p[0]))});
test('archive only preserves original winner identity and counts unique observed dates, not complete dates',()=>{const m={stamp:now-86400000,ids:['1','2'],winner:0,completed:true,exceptional:false,tourVerified:'atp',stats:[{},{}]};assert.equal(H.merge(m,{...m,winner:1}),m);assert.equal(H.merge(m,{...m,ids:['2','1'],winner:1}).winner,1);const x=H.coverage([m,{...m,ids:['3','4']},{...m,tourVerified:null}],'atp');assert.equal(x.tourVerifiedFinals,2);assert.equal(x.observedMatchDates,1);assert.equal(x.calendarCompletenessVerified,false)});

test('historical windows stay stable across days in the same recovery week',()=>{const monday=Date.parse('2026-12-07T20:00Z');assert.deepEqual(H.plan(monday),H.plan(monday+2*86400000))});


test('V4.5.3.1 old inconclusive ranges cannot starve unqueried history',()=>{
 const all=H.plan(now,{},1000),checks=Object.fromEntries(all.slice(0,20).map(key=>[key,{state:'inconclusive',observedAt:new Date(now-8*86400000).toISOString()}]));
 const next=H.plan(now,checks,6);
 assert.equal(next.length,6);assert.equal(next.filter(key=>!checks[key]).length,5);assert.equal(next.filter(key=>checks[key]).length,1);
});

test('sparse recovery prioritizes older candidate dates, not name-only identities',()=>{
 const d=86400000,t={id:'tennis/wta:future',stamp:now+d,ids:['P','Q'],names:['Sparse Player','Other Player'],completed:false},mk=(id,days,opp,playerId='1')=>({match_id:id,date:new Date(now-days*d).toISOString(),genre:'wta',joueur1:'Sparse Player',joueur2:'Opponent '+opp,joueur1_id:playerId,joueur2_id:opp,vainqueur_id:playerId,score:'6-4 6-4'});
 const data=[mk('1',140,'2'),mk('2',160,'3'),mk('3',180,'4'),mk('4',10,'5')],p=H.sparsePlan([t],data,'wta',now,2);
 assert.equal(p.ranges.length,2);assert.equal(p.candidatePlayers,1);assert.equal(p.sparsePlayers,2);
 assert.equal(H.sparsePlan([t],[...data,mk('5',200,'5','different')],'wta',now,4).ranges.length,0);
 assert.equal(H.sparsePlan([t],data,'atp',now,4).ranges.length,0);
 assert.equal(H.sparsePlan([t],data,'wta',now,0).ranges.length,0);
});
