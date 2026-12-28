const test=require('node:test'),assert=require('node:assert/strict'),B=require('./tennis-lower-tour-identity.cjs');
const now=Date.parse('2026-12-13T05:00Z'),DAY=86400000,iso=t=>new Date(t).toISOString();
const row=(id,opponent,oppId,t)=>({match_id:id,date:iso(t),joueur1:'Alpha Player',joueur2:opponent,joueur1_id:'a',joueur2_id:oppId,vainqueur_id:'a',genre:'atp',score:'6-3 6-4',surface:'Hard'});
const h=[row('m1','Beta Player','b',now-5*DAY),row('m2','Gamma Player','c',now-8*DAY)];
const final=(id,opp,oid,t)=>({id,ids:['100',oid],names:['Alpha Player',opp],stamp:t,gender:'atp',winner:0,observedAt:iso(now)});
const finals=[final('1','Beta Player','200',now-5*DAY),final('2','Gamma Player','300',now-8*DAY)];
test('two distinct opponent results required; name-only and ambiguous links rejected',()=>{
 const i=B.historyIndex(h,now);
 assert.equal(B.bridge(i,finals.slice(0,1),now).size,0);
 const v=B.bridge(i,finals,now).get('atp:100');assert.equal(v.historyId,'valuebetennis:atp:a');assert.equal(v.proofs.length,2);
 assert.equal(B.bridge(i,[...finals,{...finals[1],ids:['101','300']}],now).has('atp:100'),false);
 const ambiguous=B.historyIndex([...h,{...row('m3','Delta Player','d',now-10*DAY),joueur1_id:'other',vainqueur_id:'other'}],now);
 assert.equal(B.bridge(ambiguous,finals,now).has('atp:100'),false);
});
test('provider normal finals only; quota history plan preserves monthly limit',()=>{
 const x={id:1,players:{p1:{id:100,name:'Alpha Player'},p2:{id:200,name:'Beta Player'}},scheduled_time:iso(now-5*DAY),gender:'men',tour:'itf',draw:'singles',status:'completed',outcome:'completed',winner:1};
 assert.equal(B.normalizeFinal(x,now).winner,0);assert.equal(B.normalizeFinal({...x,outcome:'retired'},now),null);assert.equal(B.normalizeFinal({...x,scheduled_time:iso(now-DAY)},now),null);
 const fixtures=[{ids:['100','200'],gender:'men',tour:'itf'}],plan=B.historyPlan(fixtures,null,now);
 assert.match(plan.route,/status=completed/);assert.match(plan.route,/player=100/);assert.equal(B.historyPlan(fixtures,{month:plan.month,callsThisMonth:8},now),null);
 const cache=B.mergeHistory(null,plan,{status:200,body:{data:[x]}},now);assert.equal(cache.rows.length,1);assert.equal(cache.callsThisMonth,1);assert.equal(B.historyPlan(fixtures,cache,now+DAY),null);
 assert.equal(B.mergeHistory(cache,plan,{status:403},now).rows.length,1);
});
test('missing provider identities cannot create a forecast',()=>{
 const f={id:'live-tennis:9',sourceMatchId:'9',providerTour:'itf',providerGender:'men',providerPlayerIds:['100','999'],playerNames:['Alpha Player','Other Player'],providerStart:iso(now+DAY),observedAt:iso(now),tour:'ITF'};
 const r=B.report(h,[f],{rows:finals},null,now);assert.equal(r.coverage[0].linkedPlayers,1);assert.equal(r.forecasts.length,0);assert.equal(r.productionChanged,false);
});

test('identity diagnostics distinguish insufficient anchors, recent results, ambiguity and winner conflict',()=>{
 const d={},recent=final('3','Delta Player','400',now-DAY),unknown=final('4','Unlisted Player','500',now-9*DAY);
 const conflicting={...finals[0],winner:1};
 const ix=B.historyIndex(h,now);
 assert.equal(B.bridge(ix,[finals[1],recent,unknown,conflicting],now,d).size,0);
 assert.equal(d.sourceRows,4);assert.equal(d.embargoed,1);assert.equal(d.noPairDate,1);assert.equal(d.winnerConflict,1);assert.equal(d.corroborated,1);assert.equal(d.progress['atp:100'].distinctOpponents,1);
 const ambiguous=B.historyIndex([...h,{...h[0],match_id:'duplicate',vainqueur_id:'b'}],now);
 const da={};assert.equal(B.bridge(ambiguous,finals,now,da).size,0);assert.equal(da.ambiguousPairDate,1);
});
test('fixture reports expose partial progress without upgrading unverified identity',()=>{
 const f={id:'live-tennis:9',sourceMatchId:'9',providerTour:'itf',providerGender:'men',providerPlayerIds:['100','999'],playerNames:['Alpha Player','Other Player'],providerStart:iso(now+DAY),observedAt:iso(now),tour:'ITF'};
 const r=B.report(h,[f],{rows:finals.slice(0,1)},null,now);assert.equal(r.identityDiagnostics.oneAnchorPlayers,2);assert.equal(r.coverage[0].anchorProgress[0].distinctOpponents,1);assert.equal(r.coverage[0].modelEligible,false);
});
test('a frozen production forecast remains eligible only for its exact upcoming fixture',()=>{
 const hs=[...h,{...row('m3','Gamma Player','c',now-12*DAY),joueur1:'Beta Player',joueur1_id:'b',vainqueur_id:'b'}];
 const fs=[...finals,{...final('3','Gamma Player','300',now-12*DAY),ids:['200','300'],names:['Beta Player','Gamma Player']}];
 const f={id:'live-tennis:9',sourceMatchId:'9',providerTour:'itf',providerGender:'men',providerPlayerIds:['100','200'],playerNames:['Alpha Player','Beta Player'],providerStart:iso(now+DAY),observedAt:iso(now),tour:'ITF'};
 const p={matchId:'live-tennis:9',asOf:iso(now-1000),winner:0,coverage:75,shadowOnly:false,target:{stamp:now+DAY,providerGender:'atp',providerIds:['100','200']}};
 const r=B.report(hs,[f],{rows:fs},{forecasts:[p]},now);assert.equal(r.coverage[0].state,'production-forecast-frozen');assert.equal(r.coverage[0].modelEligible,true);assert.equal(r.forecasts.length,1);
 const changed=B.report(hs,[{...f,providerStart:iso(now+DAY+3600000)}],{rows:fs},{forecasts:[p]},now);assert.equal(changed.coverage[0].state,'frozen-fixture-changed');assert.equal(changed.coverage[0].modelEligible,false);
});

test('lower-tour measured rates require unique same-date winner and full score, preserve player order',()=>{
 const data=[{...h[0],joueur1:'Beta Player',joueur2:'Alpha Player',joueur1_id:'b',joueur2_id:'a'}];
 const ix=B.historyIndex(data,now);
 const x={id:'c1',ids:['atp_a','atp_b'],names:['Alpha Player','Beta Player'],stamp:now-5*DAY,gender:'atp',winner:0,measured:{sets:[[6,6],[3,4]],surface:'Hard',stats:[{firstServe:.8,secondServe:.6,servePoints:.7},{firstServe:.6,secondServe:.4,servePoints:.5}],observedAt:iso(now)}};
 assert.equal(B.enrichStats(ix,{cito:{rows:[x]}},now).matched,1);assert.equal(ix.list[0].stats[0].firstServe,.6);assert.equal(ix.list[0].stats[1].firstServe,.8);
 const run=(rows)=>B.enrichStats(B.historyIndex(data,now),{cito:{rows}},now);
 assert.equal(run([{...x,measured:{...x.measured,sets:[[6,6],[2,4]]}}]).matched,0);
 assert.equal(run([{...x,measured:{...x.measured,surface:'Clay'}}]).matched,0);
 assert.equal(run([{...x,measured:{...x.measured,observedAt:iso(now+DAY)}}]).matched,0);
 assert.equal(run([{...x,statsConflict:true}]).matched,0);
 const conflict=run([x,{...x,id:'c2',measured:{...x.measured,stats:[{firstServe:.5},{firstServe:.6}]}}]);assert.equal(conflict.matched,0);assert.equal(conflict.conflicting,1);
 const ambiguous=B.historyIndex([...data,{...data[0],match_id:'duplicate'}],now);assert.equal(B.enrichStats(ambiguous,{cito:{rows:[x]}},now).matched,0);
});
test('already reconciled Cito archive can transfer only on exact ESPN identity and independently matching score',()=>{
 const ix=B.historyIndex(h,now),p={id:'tennis/atp:42',ids:['101','102'],names:['Alpha Player','Beta Player'],stamp:now-5*DAY,winner:0,completed:true,exceptional:false,sets:[[6,6],[3,4]],surface:'Hard',source:'https://site.api.espn.com/apis/site/v2/sports/tennis/atp/scoreboard'};
 const a={id:p.id,ids:p.ids,stamp:p.stamp,winner:0,sourceMatchId:'m1',observedAt:iso(now),stats:[{firstServe:.8},{firstServe:.6}]};
 const archive={matches:{[p.id]:a}};
 assert.equal(B.enrichStats(ix,{primary:[p],archive},now).matched,1);
 assert.equal(B.enrichStats(B.historyIndex(h,now),{primary:[p],archive:{...archive,conflicts:[p.id]}},now).matched,0);
 assert.equal(B.enrichStats(B.historyIndex(h,now),{primary:[{...p,ids:['bad','102']}],archive},now).matched,0);
});

test('history quota rotates capped batches and prioritizes unrequested distinct-opponent evidence',()=>{
 const fixtures=Array.from({length:31},(_,i)=>({ids:[String(100+i),String(200+i)],gender:'men',tour:'itf'}));
 const prior={month:'2026-12',callsThisMonth:1,lastAttemptAt:iso(now-4*DAY),capped:true,rows:[{id:'r1',ids:['130','800'],gender:'atp',stamp:now-5*DAY},{id:'r2',ids:['130','800'],gender:'atp',stamp:now-7*DAY}]};
 const first=B.historyPlan(fixtures,prior,now);assert.equal(first.ids.length,20);assert.equal(first.ids[0],'130');
 const merged=B.mergeHistory(prior,first,{status:200,body:{data:[]}},now);
 assert.equal(Object.keys(merged.playerRequests).length,20);
 const next=B.historyPlan(fixtures,{...merged,capped:true},now+4*DAY);
 assert.equal(next.ids.length,20);assert.ok(next.ids.every(id=>!first.ids.includes(id)));
 assert.equal(B.historyPlan(fixtures,{...merged,callsThisMonth:8},now+4*DAY),null);
});
test('same provider match ID reused for contradictory results cannot verify an ITF identity',()=>{
 const d={};const ix=B.historyIndex(h,now);
 const bad=[...finals,{...finals[0],winner:1}];
 assert.equal(B.bridge(ix,bad,now,d).has('atp:100'),false);assert.equal(d.providerIdConflicts,1);
 const mirror={...finals[0],ids:finals[0].ids.slice().reverse(),names:finals[0].names.slice().reverse(),winner:1};
 const good={};assert.ok(B.bridge(ix,[...finals,mirror],now,good).has('atp:100'));assert.equal(good.providerIdConflicts,0);
});


test('ITF phase profiles preserve chronology, surface, and pregame embargo without inventing measured rates',()=>{
 const I=require('./itf-phase-readiness.cjs'),ix=B.historyIndex([...h,{...row('bad','Delta Player','d',now-9*DAY),score:'6-3 1-2'}],now);
 assert.equal(ix.list.length,2);
 const p=I.profiles(['valuebetennis:atp:a'],ix.byPlayer,now+DAY,now,'Hard')[0];
 assert.equal(p.windows[10].sequence,'WW');assert.equal(p.windows[10].observed,2);assert.equal(p.momentum,null);assert.equal(p.measured,0);assert.equal(p.sameSurface.observed,2);
 const recent={...ix.list[0],id:'future',stamp:now-DAY};const q=I.profiles([p.id],new Map([[p.id,[recent,...ix.list]]]),now+DAY,now,'Hard')[0];assert.equal(q.available,2);
});

test('ITF full path freezes a supported forecast, rejects a changed selection, and reports exact cohort readiness',()=>{
 const t=Date.now()-100,history=[],results=[];
 for(let i=0;i<14;i++)for(const side of ['a','b']){
  const a=side==='a',opp='Opponent '+(a?'Alpha ':'Beta ')+String.fromCharCode(65+i),oppId=side+i,at=t-(5+i)*DAY;
  const id=side+String(i),player=a?'Alpha Player':'Beta Player';
  history.push({match_id:id,date:iso(at),joueur1:player,joueur2:opp,joueur1_id:side,joueur2_id:oppId,vainqueur_id:a?side:oppId,genre:'atp',score:'6-3 6-4',surface:'Hard',categorie:'ITF M25'});
  if(i<2)results.push({id:'live'+id,ids:[a?'100':'200','900'+side+i],names:[player,opp],stamp:at,gender:'atp',winner:a?0:1,observedAt:iso(t)});
 }
 const f={id:'live-tennis:99',sourceMatchId:'99',providerTour:'itf',providerGender:'men',providerPlayerIds:['100','200'],playerNames:['Alpha Player','Beta Player'],providerStart:iso(t+DAY),observedAt:iso(t),surface:'Hard',tour:'ITF'};
 const valid=B.report(history,[f],{rows:results},null,t,(_,base)=>base);
 assert.equal(valid.coverage[0].linkedPlayers,2);assert.equal(valid.coverage[0].state,'production-forecast-frozen');assert.equal(valid.forecasts.length,1);
 assert.equal(B.report(history,[f],{rows:results},null,t,(_,base)=>({...base,winner:null})).forecasts.length,0);
 assert.equal(B.report(history,[f],{rows:results},null,t,(_,base)=>({...base,target:{...base.target,providerIds:['200','100']}})).forecasts.length,0);
 const I=require('./itf-phase-readiness.cjs'),ready=I.readiness(valid,{upcomingStatus:200,schemaValid:true,observedAt:iso(Date.now())},{lowerTour:{status:200},observedAt:iso(Date.now())},Date.now());
 assert.equal(ready.current.eligible,1);assert.equal(ready.byCohort['atp|Hard'].verifiedBoth,1);assert.equal(ready.phaseComplete,false);assert.ok(ready.blockers.includes('no-verified-itf-settlements'));
});
