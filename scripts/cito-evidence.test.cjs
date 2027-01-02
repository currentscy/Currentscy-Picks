const test=require('node:test'),assert=require('node:assert/strict'),C=require('./cito-evidence.cjs');
const now=Date.parse('2026-12-11T16:00Z'),r={id:'tennis/atp:1',ids:['a','b'],names:['Alpha Player','Beta Player'],stamp:Date.parse('2026-12-06T14:00Z'),surface:'Hard',completed:true,winner:1,stats:[{}, {firstServe:.7}]},box={first_serves_in:40,first_serves_won:30,serve_points:60,second_serves_won:12,break_points_saved:3,break_points_faced:5},x={id:'m1',tour:'ATP',match_date:'2026-12-06',status:'COMPLETED',outcome:'COMPLETED',stats_available:true,winner_id:'z',loser_id:'q',winner:{name:'Beta Player'},loser:{name:'Alpha Player'},surface:'Hard',stats:{winner:box,loser:box}};
test('derive ratios from measured counts, never invent missing rates',()=>{const q=C.rates(box);assert.equal(q.firstServe,.75);assert.equal(q.secondServe,.6);assert.equal(q.breakSave,.6);assert.equal(q.return,undefined);assert.equal(C.rates({...box,first_serves_won:50}).firstServe,undefined)});
test('strict matching and alignment of winner-loser stats to ESPN order',()=>{const a=C.reconcile([x],[r],now);assert.equal(Object.keys(a).length,1);assert.equal(a[r.id].stats[1].firstServe,.75);assert.equal(Object.keys(C.reconcile([x],[r,{...r,id:'tennis/atp:2'}],now)).length,0);assert.equal(Object.keys(C.reconcile([{...x,surface:'Clay'}],[r],now)).length,0);assert.equal(Object.keys(C.reconcile([{...x,winner:{name:'Alpha Player'},loser:{name:'Beta Player'}}],[r],now)).length,0);assert.equal(Object.keys(C.reconcile([{...x,winner_partner_id:'p'}],[r],now)).length,0)});
test('only fill missing values, expire observations, preserve primary values',()=>{const rows=[{...r,stats:[{}, {firstServe:.7}]}],cache={schemaVersion:1,observedAt:new Date(now).toISOString(),matches:C.reconcile([x],[r],now)};assert.equal(C.apply(rows,cache,now),1);assert.equal(rows[0].stats[0].firstServe,.75);assert.equal(rows[0].stats[1].firstServe,.7);assert.equal(C.apply(rows,cache,now+3*86400000),0);assert.equal(C.apply([{...r,ids:['wrong','b']}],cache,now),0)});

test('documented percentage fields and match_id support, missing surface requires exact set-score agreement',()=>{assert.equal(C.rates({first_serve_won_pct:79.4}).firstServe,.794);const a={...r,surface:null,sets:[[4,5],[6,7]]},z={...x,id:undefined,match_id:'m1',score:'6-4 7-5',winner_id:undefined,loser_id:undefined,winner:{...x.winner,id:'z'},loser:{...x.loser,id:'q'}};assert.equal(Object.keys(C.reconcile([z],[a],now)).length,1);assert.equal(Object.keys(C.reconcile([{...z,score:'6-3 7-5'}],[a],now)).length,0);const diagnostics={};C.reconcile([z],[],now,diagnostics);assert.equal(diagnostics['no-pair-date-winner'],1)});

test('bounded statistical candidates reconcile only complete independent score and unique match identity',()=>{
 const z={...x,score:'6-4 7-5',stats:{winner:box,loser:box}},primary={...r,sets:[[4,5],[6,7]],stats:[{},{}]},cache=C.candidates([z],null,now);
 assert.equal(cache.rows.length,1);assert.equal(cache.rows[0].stats[0].firstServe,.75);assert.equal(cache.rows[0].point_stats,undefined);
 const q=C.applyCandidates([primary],cache,now);assert.equal(q.matched,1);assert.equal(q.filled,1);assert.equal(primary.stats[0].firstServe,.75);
 const b={...r,sets:[[4,5],[6,7]],stats:[{},{}]},dup={...b,id:'tennis/atp:2',winner:0};
 assert.equal(C.applyCandidates([b,dup],cache,now).ambiguous,1);assert.equal(Object.keys(b.stats[0]).length,0);
 assert.equal(C.applyCandidates([{...b,sets:[[3,5],[6,7]]}],cache,now).matched,0);
 assert.equal(C.applyCandidates([{...b,stats:[{firstServe:.4},{}]}],cache,now).conflicting,1);
 assert.equal(C.candidates([{...z,score:'6-4 RET'}],null,now).rows.length,0);
 assert.equal(C.candidates(Array.from({length:600},(_,i)=>({...z,id:'m'+i})),null,now).rows.length,C.CANDIDATE_LIMIT);
 const again=C.candidates([z],cache,now+1000);assert.deepEqual(again.rows,cache.rows);
});

test('matched Cito evidence rejects malformed, future, pre-match or quarantined source observations',()=>{
 const cache={schemaVersion:1,observedAt:new Date(now).toISOString(),matches:C.reconcile([x],[r],now)},original=cache.matches[r.id];
 assert.equal(C.apply([{...r,stats:[{},{}]}],cache,now),1);
 for(const observedAt of ['bad',null,new Date(r.stamp-1).toISOString(),new Date(now+1).toISOString()]){
  const row={...r,stats:[{},{}]},bad={...cache,matches:{[r.id]:{...original,observedAt}}};assert.equal(C.apply([row],bad,now,true),0);assert.deepEqual(row.stats,[{},{}]);
 }
 assert.equal(C.apply([{...r,stats:[{},{}]}],{...cache,conflicts:[r.id]},now,true),0);
});
test('Cito archive retains original measured values and timestamps newly added stats honestly',()=>{
 const source=C.reconcile([x],[r],now)[r.id],earlier=new Date(now-86400000).toISOString(),partial={...source,observedAt:earlier,stats:[{firstServe:source.stats[0].firstServe},{}]},old={matches:{[r.id]:partial}};
 const result=C.mergeServeArchive(old,{[r.id]:source},now);assert.equal(result.matches[r.id].observedAt,source.observedAt);assert.equal(result.matches[r.id].stats[0].secondServe,source.stats[0].secondServe);
 const repeated=C.mergeServeArchive(result,{[r.id]:{...source,observedAt:new Date(now+1000).toISOString()}},now+1000);assert.equal(repeated.matches[r.id].observedAt,source.observedAt);
 const disputed=C.mergeServeArchive(old,{[r.id]:{...source,stats:[{firstServe:.1},{}]}},now);assert.equal(disputed.matches[r.id],undefined);assert.deepEqual(disputed.conflicts,[r.id]);
 assert.equal(C.apply([{...r,stats:[{},{}]}],{schemaVersion:1,observedAt:earlier,matches:result.matches},Date.parse(earlier),true),0);
});
