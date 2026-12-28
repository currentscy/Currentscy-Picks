const test=require('node:test'),assert=require('node:assert/strict'),R=require('./tennis-lower-tour-recovery.cjs'),B=require('./tennis-lower-tour-identity.cjs');
const DAY=86400000,now=Date.parse('2026-12-13T20:00Z'),iso=t=>new Date(t).toISOString(),stamp=now-4*DAY;
const f={id:'1000',ids:['101','102'],names:['Alpha Player','Beta Player'],stamp,gender:'men',tour:'itf',surface:'Hard',bestOf:3};
const v={match_id:'v1',date:iso(stamp),joueur1:'Alpha Player',joueur2:'Beta Player',joueur1_id:'a',joueur2_id:'b',vainqueur_id:'a',genre:'atp',score:'6-3 6-4',surface:'Hard'};
const c={id:'c1',winner_id:'atp_a',loser_id:'atp_b',winner:{name:'Alpha Player'},loser:{name:'Beta Player'},tour:'ATP',status:'COMPLETED',outcome:'COMPLETED',is_doubles:false,match_date:iso(stamp).slice(0,10)};
const tracked=()=>R.track(null,[f],stamp-DAY);
test('persist fixture identity after disappearance; bounded detail recovery and permission stop',()=>{
 let s=R.track(tracked(),[],now);assert.equal(Object.keys(s.fixtures).length,1);assert.equal(R.plan(s,14,now).length,0);assert.equal(R.plan(s,100,now).length,1);
 R.accept(s,s.fixtures['1000'],{status:403},now);assert.equal(R.plan(s,100,now).length,0);
});
test('detail final requires original provider IDs, scheduled time, winner and ordinary final',()=>{
 const s=tracked(),x={id:1000,players:{p1:{id:101,name:'Alpha Player'},p2:{id:102,name:'Beta Player'}},scheduled_time:iso(stamp),gender:'men',tour:'itf',draw:'singles',status:'completed',outcome:'completed',winner:1};
 assert.equal(R.accept(s,s.fixtures['1000'],{status:200,body:{data:x}},now),true);
 assert.equal(R.evidence(s,null,[],null,now).rows[0].winner,0);
 assert.equal(R.accept(s,s.fixtures['1000'],{status:200,body:{data:{...x,players:{...x.players,p2:{id:999,name:'Beta Player'}}}}},now),false);
});
test('fallback requires both independent matching results, rejects contradictions and void outcomes',()=>{
 const s=tracked(),cito=R.citoRows([c],null,now);
 assert.equal(cito.rows.length,1);assert.equal(R.evidence(s,cito,[],null,now).rows.length,0);
 assert.equal(R.evidence(s,null,[v],null,now).rows.length,0);
 const q=R.evidence(s,cito,[v],null,now);assert.equal(q.rows[0].source,'cito+valuebetennis');
 assert.equal(R.evidence(s,cito,[{...v,vainqueur_id:'b'}],null,now).rows.length,0);
 assert.equal(B.bridge(B.historyIndex([v],now),q.rows,now).size,0);
 s.detail['1000']={terminal:true};assert.equal(R.evidence(s,cito,[v],null,now).rows.length,0);
});
test('verified hybrid result settles only the immutable pregame provider fixture',()=>{
 const q=R.evidence(tracked(),R.citoRows([c],null,now),[v],null,now),p={matchId:'live-tennis:1000',asOf:iso(stamp-DAY),winner:0,target:{sourceMatchId:'1000',stamp,providerIds:f.ids,providerGender:'atp'}};
 assert.equal(R.settle([p],q,now).hits,1);assert.equal(R.settle([{...p,asOf:iso(stamp)}],q,now).settled,0);assert.equal(R.settle([{...p,target:{...p.target,providerIds:['101','999']}}],q,now).settled,0);
});

test('ESPN and supplemental final corroboration recovers tracked lower-tour fixture without name-only identity',()=>{
 const s=tracked(),p={id:'tennis/atp:42',ids:['x','y'],names:f.names,stamp,completed:true,exceptional:false,winner:0,surface:'Hard',source:'https://site.api.espn.com/apis/site/v2/sports/tennis/atp/scoreboard'};
 const q=R.evidence(s,null,[v],null,now,[p]);
 assert.equal(q.rows.length,1);assert.equal(q.rows[0].source,'espn+valuebetennis');assert.equal(q.rows[0].proof.espn,p.id);
 assert.equal(R.evidence(s,null,[v],null,now,[]).rows.length,0);
 assert.equal(R.evidence(s,null,[v],null,now,[{...p,winner:1}]).rows.length,0);
 assert.equal(R.evidence(s,null,[v],null,now,[{...p,surface:'Clay'}]).rows.length,0);
 assert.equal(R.evidence(s,null,[v],null,now,[p,{...p,id:'tennis/atp:43'}]).rows.length,0);
 assert.equal(R.evidence(s,null,[v],null,now,[{...p,source:'unverified'}]).rows.length,0);
 assert.equal(B.bridge(B.historyIndex([v],now),q.rows,now).size,0);
});
test('lower-tour supplemental histories retain only verified completed set scores',()=>{
 const rows=B.historyIndex([{...v,categorie:'ITF M25'}],now).list;
 assert.deepEqual(rows[0].sets,[[6,6],[3,4]]);assert.equal(rows[0].bestOf,3);assert.equal(rows[0].providerTour,'itf');
 assert.equal(B.historyIndex([{...v,score:'6-3 RET'}],now).list.length,0);
});

test('detail quota prioritizes distinct opponent evidence for upcoming players while reserving FIFO',()=>{
 const old=Array.from({length:12},(_,i)=>({id:String(2000+i),ids:[String(3000+i*2),String(3001+i*2)],names:['Other Player','Second Player'],gender:'atp',stamp:now-10*DAY+i}));
 const candidates=[
 {id:'4000',ids:['101','201'],gender:'atp',stamp:now-3*DAY},
 {id:'4001',ids:['101','202'],gender:'atp',stamp:now-3*DAY+1},
 {id:'4002',ids:['101','201'],gender:'atp',stamp:now-3*DAY+2},
 {id:'5000',ids:['101','102'],gender:'atp',stamp:now+DAY},
 {id:'5001',ids:['101','202'],gender:'wta',stamp:now-3*DAY}
 ];
 const state={fixtures:Object.fromEntries([...old,...candidates].map(x=>[x.id,x])),detail:{},conflicts:[]};
 const picks=R.plan(state,100,now).map(x=>x.id);
 assert.equal(picks.length,12);assert.deepEqual(picks.slice(0,3),['2000','2001','2002']);assert.deepEqual(picks.slice(3,5),['4000','4001']);
 assert.ok(!picks.includes('4002'));assert.ok(!picks.includes('5000'));assert.ok(!picks.includes('5001'));
 state.detail['4000']={terminal:true,attempts:1,at:iso(now-2*DAY)};
 assert.ok(!R.plan(state,100,now).some(x=>x.id==='4000'));
 assert.equal(R.plan(state,15,now).length,5);
});

test('bounded pregame reschedule retains fixture identity and original timestamp',()=>{
 const before=stamp-DAY,changed={...f,stamp:stamp+3*3600000,ids:f.ids.slice().reverse(),names:f.names.slice().reverse()};
 const s=R.track(tracked(),[changed],before+3600000);
 assert.deepEqual(s.conflicts,[]);assert.equal(s.fixtures[f.id].stamp,changed.stamp);assert.equal(s.fixtures[f.id].originalStamp,stamp);assert.deepEqual(s.fixtures[f.id].ids,f.ids);
 const x={id:1000,players:{p1:{id:101,name:'Alpha Player'},p2:{id:102,name:'Beta Player'}},scheduled_time:iso(changed.stamp),gender:'men',tour:'itf',draw:'singles',status:'completed',outcome:'completed',winner:1};
 assert.equal(R.accept(s,s.fixtures[f.id],{status:200,body:{data:x}},now),true);
 const p={matchId:'live-tennis:1000',asOf:iso(before),winner:0,target:{sourceMatchId:'1000',stamp,providerIds:f.ids,providerGender:'atp'}};
 assert.equal(R.settle([p],R.evidence(s,null,[],null,now),now).settled,0);
 assert.ok(R.track(tracked(),[{...f,stamp:stamp+13*3600000}],before+3600000).conflicts.includes(f.id));
 assert.ok(R.track(tracked(),[changed],stamp+1000).conflicts.includes(f.id));
 assert.ok(R.track(tracked(),[{...changed,names:f.names}],before+3600000).conflicts.includes(f.id));
});

test('retain measured Cito rates only for complete scores and quarantine conflicting evidence',()=>{
 const rates=require('./cito-evidence.cjs').rates,box={first_serves_in:40,first_serves_won:30,serve_points:60,second_serves_won:12};
 const x={...c,score:'6-3 6-4',surface:'Hard',stats_available:true,stats:{winner:box,loser:box}};
 const a=R.citoRows([x],null,now,rates);assert.equal(a.rows[0].measured.stats[0].firstServe,.75);assert.deepEqual(a.rows[0].measured.sets,[[6,6],[3,4]]);
 assert.equal(R.citoRows([{...x,score:'6-3 RET'}],null,now,rates).rows[0].measured,undefined);
 const b=R.citoRows([{...x,stats:{winner:{...box,first_serves_won:20},loser:box}}],a,now,rates);assert.equal(b.rows[0].statsConflict,true);assert.equal(b.rows[0].measured,undefined);
});

test('lower-tour score settlement requires two complete matching scores and preserves provider order',()=>{
 const s=tracked(),p={id:'tennis/atp:42',ids:['y','x'],names:f.names.slice().reverse(),stamp,completed:true,exceptional:false,winner:1,surface:'Hard',sets:[[3,4],[6,6]],source:'https://site.api.espn.com/apis/site/v2/sports/tennis/atp/scoreboard'};
 const q=R.evidence(s,null,[v],null,now,[p]);assert.deepEqual(q.rows[0].sets,[[6,6],[3,4]]);assert.equal(q.rows[0].scoreProof.espn,p.id);
 const pick={matchId:'live-tennis:1000',asOf:iso(stamp-DAY),winner:1,target:{sourceMatchId:'1000',stamp,providerIds:f.ids.slice().reverse(),providerGender:'atp'}};
 const result=R.settle([pick],q,now).results[0];assert.equal(result.status,'hit');assert.deepEqual(result.actualSets,[[3,4],[6,6]]);
 const mismatch=R.evidence(s,null,[v],null,now,[{...p,sets:[[2,4],[6,6]]}]);assert.equal(mismatch.rows[0].scoreProof,undefined);
 const missing=R.evidence(s,null,[v],null,now,[{...p,sets:null}]);assert.equal(missing.rows[0].sets,undefined);
 const cito=R.citoRows([{...c,score:'6-3 6-4',surface:'Hard',stats_available:true,stats:{winner:{first_serve_won_pct:75},loser:{first_serve_won_pct:60}}}],null,now,require('./cito-evidence.cjs').rates);
 const q2=R.evidence(s,cito,[v],null,now);assert.equal(q2.rows[0].scoreProof.cito,'c1');assert.deepEqual(q2.rows[0].sets,[[6,6],[3,4]]);
});

test('ITF targeted Cito queries prioritize new underserved players without matching identities from names',()=>{
 const C=require('./cito-evidence.cjs'),make=(id,ids,names,tour='itf')=>({id,ids,names,tour,gender:'atp',stamp:now+DAY,firstSeen:iso(now-DAY)});
 const fixtures=[make('9',['11','12'],['Alpha Player','Beta Player']),make('8',['13','14'],['Gamma Player','Delta Player'],'challenger'),make('7',['15','16'],['Bad Player','Other Player'])];
 const state={fixtures:Object.fromEntries(fixtures.map(x=>[x.id,x])),conflicts:['7']};
 const anchors={rows:[],targetRequests:{'atp:11':{at:iso(now-DAY),rows:1}}};
 const targets=C.planLowerTargets(state,anchors,now);
 assert.deepEqual(targets.map(x=>x.id),['atp:12','atp:13']);
 assert.equal(targets[0].lowerTour,'itf');
 assert.equal(C.resolvePlayer({items:[{id:'atp_x',name:'Beta Player',tour:'atp'},{id:'atp_y',name:'Beta Player',tour:'atp'}]},targets[0]),null);
 assert.equal(C.resolvePlayer({items:[{id:'atp_x',name:'Beta Player',tour:'atp'}]},targets[0]),'atp_x');
 const prior=Array.from({length:5},(_,i)=>({id:'c'+i,names:['Beta Player','Opponent '+String.fromCharCode(65+i)],gender:'atp',stamp:now-(3+i)*DAY,observedAt:iso(now)}));
 assert.ok(!C.planLowerTargets(state,{...anchors,rows:prior},now).some(x=>x.id==='atp:12'));
 assert.ok(C.planLowerTargets(state,{...anchors,rows:prior,conflicts:['c0']},now).some(x=>x.id==='atp:12'));
 assert.ok(!C.planLowerTargets(state,{...anchors,targetRequests:{'atp:12':{at:iso(now-DAY),rows:0}}},now).some(x=>x.id==='atp:12'));
});

test('conflicted or pre-result Cito observations cannot recover an ITF fixture',()=>{
 const cache=R.citoRows([c],null,now);
 assert.equal(R.evidence(tracked(),cache,[v],null,now).rows.length,1);
 assert.equal(R.evidence(tracked(),{...cache,conflicts:['c1']},[v],null,now).rows.length,0);
 assert.equal(R.evidence(tracked(),{...cache,rows:cache.rows.map(x=>({...x,observedAt:iso(stamp-DAY)}))},[v],null,now).rows.length,0);
});


test('settlement excludes contradicted results or reused provider fixture IDs',()=>{
 const q=R.evidence(tracked(),R.citoRows([c],null,now),[v],null,now),p={matchId:'live-tennis:1000',asOf:iso(stamp-DAY),winner:0,target:{sourceMatchId:'1000',stamp,providerIds:f.ids,providerGender:'atp'}};
 assert.equal(R.settle([p],{...q,conflicts:['1000']},now).settled,0);
 assert.equal(R.settle([p],{rows:[...q.rows,{...q.rows[0],winner:1}]},now).settled,0);
});

test('bounded detail budget cannot starve settlement of genuine frozen forecasts behind the general backlog',()=>{
 const old=Array.from({length:20},(_,i)=>({id:String(6000+i),ids:['11','12'],gender:'atp',tour:'itf',stamp:now-12*DAY+i}));
 const fixture=(id)=>({id,ids:['41','42'],gender:'atp',tour:'itf',stamp:now-2*DAY});
 const past=['7001','7002','7003','7004','7005'].map(fixture),state={fixtures:Object.fromEntries([...old,...past].map(f=>[f.id,f])),detail:{},conflicts:['7004']};
 const pick=f=>({matchId:'live-tennis:'+f.id,shadowOnly:false,winner:0,asOf:iso(f.stamp-DAY),target:{sourceMatchId:f.id,stamp:f.stamp,providerIds:f.ids,providerGender:f.gender,providerTour:f.tour}});
 const prior={forecasts:past.map(pick),settlement:{results:[{matchId:'live-tennis:7002'}]}};
 prior.forecasts[2].target={...prior.forecasts[2].target,providerIds:['41','99']};
 prior.forecasts[4].shadowOnly=true;
 const work=R.plan(state,100,now,prior);
 assert.equal(work.length,12);
 assert.deepEqual(work.slice(0,3).map(x=>x.id),['6000','6001','6002']);
 assert.equal(work[3].id,'7001');
 assert.ok(!work.some(x=>['7002','7003','7004','7005'].includes(x.id)));
 assert.equal(R.plan(state,15,now,prior).length,5);
});

test('complete score without point statistics independently corroborates frozen result',()=>{
 const s=tracked(),cache=R.citoRows([{...c,score:'6-3 6-4',stats_available:false}],null,now);
 assert.deepEqual(cache.rows[0].score.sets,[[6,6],[3,4]]);
 assert.equal(cache.rows[0].measured,undefined);
 const out=R.evidence(s,cache,[v],null,now);
 assert.equal(out.rows[0].scoreProof.cito,'c1');
 assert.deepEqual(out.rows[0].sets,[[6,6],[3,4]]);
 const conflict=R.citoRows([{...c,score:'6-2 6-4',stats_available:false}],cache,now);
 assert.equal(conflict.rows[0].scoreConflict,true);
 assert.equal(R.evidence(s,conflict,[v],null,now).rows[0].scoreProof,undefined);
});
test('a provider detail and two independent contradicting finals are quarantined, not silently published',()=>{
 const s=tracked(),x={id:1000,players:{p1:{id:101,name:'Alpha Player'},p2:{id:102,name:'Beta Player'}},scheduled_time:iso(stamp),gender:'men',tour:'itf',draw:'singles',status:'completed',outcome:'completed',winner:2};
 assert.equal(R.accept(s,s.fixtures['1000'],{status:200,body:{data:x}},now),true);
 const out=R.evidence(s,R.citoRows([c],null,now),[v],null,now);
 assert.ok(out.conflicts.includes('1000'));assert.equal(out.rows.length,0);
});
test('exact unresolved ITF identity evidence is prioritized even when name matches exceed five',()=>{
 const C=require('./cito-evidence.cjs'),f={id:'9',ids:['11','12'],names:['Alpha Player','Beta Player'],tour:'itf',gender:'atp',stamp:now+DAY,firstSeen:iso(now-DAY)};
 const anchors={rows:Array.from({length:5},(_,i)=>({id:'c'+i,names:['Alpha Player','Opponent '+String.fromCharCode(65+i)],gender:'atp',stamp:now-(3+i)*DAY,observedAt:iso(now)}))};
 const prior={coverage:[{matchId:'live-tennis:9',stamp:f.stamp,providerGender:f.gender,providerIds:f.ids,anchorProgress:[{distinctOpponents:1},{distinctOpponents:2}],state:'awaiting-independent-identity-anchors'}]};
 const targets=C.planLowerTargets({fixtures:{'9':f}},anchors,now,2,prior);
 assert.equal(targets[0].id,'atp:11');assert.equal(targets[0].partnerLinked,true);
});
