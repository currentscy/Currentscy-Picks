const test=require('node:test'),assert=require('node:assert/strict'),D=require('./postgame-diagnosis.cjs');
const kick='2026-12-05T20:00:00Z',now=Date.parse('2026-12-05T23:00:00Z'),p={id:'p',scope:'soccer:eng.1',sport:'soccer',kind:'top',eventId:'g',gameId:'g',sourcePath:'soccer/eng.1',kickoff:kick,capturedAt:'2026-12-05T10:00:00Z',modelVersion:'v1',winner:'A',winnerId:'a',rankScore:.7,sides:[{id:'a',name:'A',side:'away'},{id:'b',name:'B',side:'home'}],projected:{a:2,b:0},factors:[{label:'Attack',favors:'a'}]},r={id:'p',status:'miss',actualWinnerId:'b',actualOutcome:'b',actual:{a:0,b:1},observedAt:'2026-12-05T22:00:00Z',source:'official scoreboard'};
const summary={header:{competitions:[{id:'g',date:kick,status:{type:{completed:true}},competitors:[{team:{id:'a'},homeAway:'away'},{team:{id:'b'},homeAway:'home'}]}]},boxscore:{teams:[{team:{id:'a'},statistics:[{name:'expectedGoals',displayValue:'0.5'}]},{team:{id:'b'},statistics:[{name:'expectedGoals',displayValue:'1.5'}]}]}};
test('pregame cutoff and official result required',()=>{assert.ok(D.valid(p,r,now));assert.equal(D.valid({...p,capturedAt:kick},r,now),false);assert.equal(D.valid(p,{...r,status:'pending'},now),false)});
test('wrong identity cannot create box evidence',()=>{const e=D.evidence(p,r,{...summary,header:{competitions:[{...summary.header.competitions[0],id:'wrong'}]}});assert.equal(e.verifiedSummary,false);assert.ok(!e.rows.some(x=>x.type==='paired_metric'))});
test('verified stats and score error, no fabricated injury',()=>{const e=D.evidence(p,r,summary),a=D.deterministic(p,r,e);assert.ok(a.some(x=>x.category==='finishing_or_conversion'));assert.ok(!a.some(x=>x.category==='availability_event'));assert.ok(e.rows.some(x=>x.type==='score_error'))});
test('reject unsupported AI claims and arbitrary next tests',()=>{const e=D.evidence(p,r,summary),z={category:'finishing_or_conversion',evidenceIds:['B1'],nextTest:'review_finishing',hypothesis:'fabricated'};assert.ok(D.validate({findings:[z]},e,p,r));assert.ok(!D.validate({findings:[z]},e,p,r)[0].observation.includes('fabricated'));assert.equal(D.validate({findings:[{...z,category:'availability_event'}]},e,p,r),null);assert.equal(D.validate({findings:[{...z,evidenceIds:['fake']}]},e,p,r),null)});
test('draw separated from win/loss',()=>{const q={...p,outcomeModel:{draw:.3}},d={...r,actualOutcome:'draw',actualWinnerId:null,actual:{a:0,b:0}};assert.ok(D.deterministic(q,d,D.evidence(q,d,null)).some(x=>x.category==='draw_risk'));assert.ok(!D.deterministic(q,r,D.evidence(q,r,null)).some(x=>x.category==='draw_risk'))});
test('player workload separate from team box score',()=>{const q={...p,playerId:'x',playerName:'Player',playerWorkload:{metric:'targets',expected:8,actual:3,pattern:'opportunity shortfall'}};const e=D.evidence(q,{...r,actual:36},summary);assert.ok(D.deterministic(q,r,e).some(x=>x.category==='opportunity_shortfall'));assert.ok(!D.deterministic(q,r,e).some(x=>x.category==='tactical_mismatch'))});
test('Groq to Gemini fallback, no key explicitly labeled',async()=>{const e=D.evidence(p,r,summary),fetcher=async url=>url.includes('groq')?{ok:false,status:503}:{ok:true,json:async()=>({candidates:[{content:{parts:[{text:JSON.stringify({findings:[{category:'finishing_or_conversion',evidenceIds:['B1'],nextTest:'review_finishing'}]})}]}}]})};const x=await D.ai(p,r,e,fetcher,{GROQ_API_KEY:'test',GEMINI_API_KEY:'test'});assert.equal(x.status,'reviewed');assert.equal(x.provider,'Gemini');assert.equal((await D.ai(p,r,e,fetcher,{})).status,'not_configured')});
test('queue rotates and deduplicates learning games without promotion',()=>{const a={p,r},q={...p,id:'q'},b={p:q,r:{...r,id:'q'}},prior=new Map([['p',{diagnosedAt:'2026-12-05T21:00:00Z',aiStatus:'provider_unavailable'}]]);assert.equal(D.queue([a,b],prior,now)[0].p.id,'q');const e=D.evidence(p,r,summary),d=D.record(p,r,e,{status:'provider_unavailable'},now),v=D.record(q,b.r,e,{status:'reviewed',provider:'Groq',findings:d.findings},now),x=D.report([a,b],[d,v],now);assert.equal(x.scopes[p.scope].total,2);assert.equal(x.scopes[p.scope].aiReviewed,1);assert.ok(x.candidates.every(z=>z.games===1&&!z.active));assert.equal(x.activeModelChanged,false)});

test('higher xG for scoreless favorite is observed conversion gap, not inferred cause',()=>{const q={...summary,boxscore:{teams:[{team:{id:'a'},statistics:[{name:'expectedGoals',displayValue:'2.1'}]},{team:{id:'b'},statistics:[{name:'expectedGoals',displayValue:'0.4'}]}]}},e=D.evidence(p,r,q);assert.ok(e.rows.some(x=>x.type==='conversion_gap'));assert.ok(D.deterministic(p,r,e).some(x=>x.category==='finishing_or_conversion'))});

test('successful player legs receive evidence-supported opportunity explanations',()=>{const q={...p,playerId:'x',playerName:'Player',playerWorkload:{metric:'targets',expected:5,actual:9,pattern:'opportunity advantage'}},hit={...r,status:'hit',actual:95};assert.ok(D.deterministic(q,hit,D.evidence(q,hit,null)).some(x=>x.category==='opportunity_advantage'))});

test('queued never-attempted review is immediately eligible; provider failures retain cooldown',()=>{const a={p,r},fresh=new Date(now-1000).toISOString();assert.equal(D.queue([a],new Map([[p.id,{aiStatus:'queued',diagnosedAt:fresh}]]),now).length,1);assert.equal(D.queue([a],new Map([[p.id,{aiStatus:'provider_unavailable',diagnosedAt:fresh}]]),now).length,0)});

test('AI selection IDs are restricted to evidence-supported candidates',()=>{const e=D.evidence(p,r,summary),o=D.optionsFor(e,p,r),x=o.find(x=>x.category==='finishing_or_conversion');assert.ok(D.selection({selected:[x.id]},o,e,p,r));assert.equal(D.selection({selected:['C999']},o,e,p,r),null);assert.equal(D.selection({selected:[x.id,x.id]},o,e,p,r),null)});
test('429 cooldown avoids repeated requests and survives ledger reload',async()=>{const e=D.evidence(p,r,summary),env={GROQ_API_KEY:'test',GEMINI_API_KEY:'test'},s=D.providerSession(),calls=[];const fetcher=async url=>{calls.push(url);return {ok:false,status:429,headers:{get:()=> '3600'}}};const x=await D.ai(p,r,e,fetcher,env,s);assert.equal(x.status,'provider_unavailable');assert.equal(calls.length,2);assert.equal(D.providerReady(s,env),false);await D.ai(p,r,e,fetcher,env,s);assert.equal(calls.length,2);assert.equal(D.providerReady(D.providerSession([{attempts:x.attempts}]),env),false)});

test('V4.5.3 reserves diagnosis capacity for winners and upsets even with a player backlog',()=>{const {priorityQueue}=require('./diagnose-postgames.cjs'),rows=[...Array.from({length:50},(_,i)=>({p:{...p,id:'player'+i,kind:'player_leg'},r})),...Array.from({length:7},(_,i)=>({p:{...p,id:'team'+i,kind:i%2?'upset':'top'},r}))];const q=priorityQueue(rows,new Map(),now,12);assert.equal(q.length,12);assert.equal(q.filter(x=>x.p.kind!=='player_leg').length,6);assert.equal(new Set(q.map(x=>x.p.id)).size,12)});


test('V4.5.3.1 evidence recovery excludes reviewed selections and rotates scopes',()=>{
 const {evidenceQueue,reviewQueue}=require('./diagnose-postgames.cjs');
 const make=(id,scope,kind)=>({p:{...p,id,scope,kind},r:{...r,id}});
 const rows=[...Array.from({length:20},(_,i)=>make('n'+i,'nfl','player_leg')),make('b','nba','player_leg'),make('t','tennis','top'),make('u','ufc','top')];
 const prior=new Map([['n0',{aiStatus:'queued',diagnosedAt:new Date(now-1000).toISOString()}]]);
 const a=evidenceQueue(rows,prior,now,4);
 assert.equal(a.length,4);assert.deepEqual(new Set(a.map(x=>x.p.scope)),new Set(['nfl','nba','tennis','ufc']));
 assert.ok(!a.some(x=>x.p.id==='n0'));assert.deepEqual(reviewQueue(rows,prior,now,4).map(x=>x.p.id),['n0']);
});


test('V4.5.3.1 batched AI review validates each selection and rejects cross-selection or missing IDs',async()=>{
 const packet=D.evidence(p,r,summary),items=[{p,r,packet},{p:{...p,id:'q'},r:{...r,id:'q'},packet}],choice=D.optionsFor(packet,p,r).find(x=>x.category==='finishing_or_conversion').id;
 let calls=0;const fake=reviews=>async()=>{calls++;return {ok:true,json:async()=>({choices:[{message:{content:JSON.stringify({reviews})}}]})}};
 const env={GROQ_API_KEY:'test'},good=await D.aiBatch(items,fake([{id:'R0',selected:[choice]},{id:'R1',selected:[choice]}]),env);
 assert.equal(calls,1);assert.ok(good.every(x=>x.status==='reviewed'&&x.findings[0].category==='finishing_or_conversion'));
 const bad=await D.aiBatch(items,fake([{id:'R0',selected:[choice]},{id:'R1',selected:['C999']}]),env);
 assert.ok(bad.every(x=>x.status==='invalid_review'));
 const missing=await D.aiBatch(items,fake([{id:'R0',selected:[choice]}]),env);assert.ok(missing.every(x=>x.status==='invalid_review'));
});


test('V4.5.3.1 gives four of every five eligible AI slots to misses and prioritizes top and player selections',()=>{
 const {reviewQueue}=require('./diagnose-postgames.cjs');
 const make=(id,kind,status,scope='nfl')=>({p:{...p,id,kind,scope},r:{...r,id,status}});
 const hitControls=Array.from({length:500},(_,i)=>make('hit'+i,'player_leg','hit')).filter(x=>D.requiresAI(x.p,x.r)).slice(0,20);
 const rows=[...hitControls,make('upset','upset','miss'),...Array.from({length:8},(_,i)=>make('leg'+i,'player_leg','miss',i%2?'nba':'nfl')),make('top1','top','miss','nba'),make('top2','top','miss','nfl')];
 const prior=new Map(rows.map(x=>[x.p.id,{aiStatus:'queued',diagnosedAt:new Date(now-1000).toISOString()}]));
 const next=reviewQueue(rows,prior,now,10);
 assert.equal(next.filter(x=>x.r.status==='miss').length,8);
 assert.equal(next.filter(x=>x.r.status==='hit').length,2);
 assert.ok(next.filter(x=>x.r.status==='miss').every(x=>['top','player_leg'].includes(x.p.kind)));
 assert.ok(next.some(x=>x.p.kind==='top'&&x.r.status==='miss'));
 assert.ok(next.some(x=>x.p.kind==='player_leg'&&x.r.status==='miss'));
 assert.equal(new Set(next.map(x=>x.p.id)).size,10);
 const remaining=reviewQueue(rows.filter(x=>x.r.status==='hit'),prior,now,5);assert.equal(remaining.length,1);
});


test('V4.5.3.2 recovers missing evidence even for legacy reviewed picks without AI quota',()=>{
 const {repairQueue}=require('./diagnose-postgames.cjs'),old=new Date(now-3600000).toISOString();
 const rows=['missing','verified','recent'].map(id=>({p:{...p,id},r:{...r,id}}));
 const prior=new Map([['missing',{verifiedSummary:false,aiStatus:'reviewed',diagnosedAt:old}],['verified',{verifiedSummary:true,aiStatus:'queued',diagnosedAt:old}],['recent',{verifiedSummary:false,aiStatus:'queued',diagnosedAt:new Date(now-1000).toISOString()}]]);
 assert.deepEqual(repairQueue(rows,prior,now,24).map(x=>x.p.id),['missing']);
});
test('V4.5.3.2 reuses only complete verified evidence for the exact archived prediction and outcome',()=>{
 const {cachedPacket,packetKey}=require('./diagnose-postgames.cjs'),packet=D.evidence(p,r,summary),cache=new Map([[packetKey(p,r),packet]]);
 assert.deepEqual(cachedPacket(cache,p,r),packet);assert.equal(cachedPacket(cache,{...p,id:'different'},r),null);assert.equal(cachedPacket(cache,p,{...r,status:'hit'}),null);assert.equal(cachedPacket(cache,p,{...r,actual:{a:1,b:2}}),null);
 cache.set(packetKey(p,r),{...packet,verifiedSummary:false});assert.equal(cachedPacket(cache,p,r),null);
 cache.set(packetKey(p,r),{...packet,rows:[]});assert.equal(cachedPacket(cache,p,r),null);
});

 test('V4.5.3.2 all misses require AI; wins are deterministic sampled controls and evidence-only wins are not pending',()=>{
 const hit={...r,status:'hit'},ids=Array.from({length:1000},(_,i)=>({...p,id:'win-'+i})),controls=ids.filter(q=>D.requiresAI(q,hit));assert.ok(controls.length>60&&controls.length<140);assert.ok(ids.every(q=>D.requiresAI(q,r)));const q=ids.find(x=>!D.requiresAI(x,hit)),h={...hit,id:q.id},packet=D.evidence(q,h,summary),d=D.record(q,h,packet,{status:'evidence_only'},now);const rep=D.report([{p:q,r:h}],[d],now);assert.equal(rep.progress.pendingAI,0);assert.equal(rep.progress.hitEvidenceOnly,1);assert.ok(d.findings.length<=2);assert.equal(rep.progress.aiReviewed,0);
 const miss=D.report([{p,r}],[D.record(p,r,D.evidence(p,r,summary),{status:'queued'},now)],now);assert.equal(miss.progress.pendingMissAI,1);assert.equal(miss.progress.pendingAI,1);
 });

test('shared provider cooldowns preserve the strongest future expiry and ignore expired or unknown entries',()=>{const at=Date.now(),s=D.providerSession([],at);D.mergeProviderCooldowns(s,{Groq:new Date(at+600000).toISOString(),Gemini:new Date(at-1000).toISOString(),Other:new Date(at+900000).toISOString()},at);D.mergeProviderCooldowns(s,{Groq:new Date(at+10000).toISOString(),Gemini:new Date(at+120000).toISOString()},at);assert.equal(s.cooldowns.Groq,at+600000);assert.equal(s.cooldowns.Gemini,at+120000);assert.equal(s.cooldowns.Other,undefined);assert.equal(D.providerReady(s,{GROQ_API_KEY:'a',GEMINI_API_KEY:'b'},at),false)});

test('NFL diagnosis challenges frozen unified player projection and marginal factor, not fabricated causes',()=>{const q={...p,sport:'nfl',scope:'nfl',playerId:'p',playerName:'Player',unifiedTactical:{policy:'nfl-unified-overlap-v1',baselineMean:50,combinedMean:55,factors:[{field:'coverageTrial',combinedMean:55,withoutMean:52,weight:1}]}},z={...r,actual:40};const e=D.evidence(q,z,null);assert.ok(e.rows.some(x=>x.id==='U1'&&x.text.includes('after 15.00')));assert.ok(e.rows.some(x=>x.id==='U2'&&x.text.includes('marginal error change 3.00')));assert.ok(D.deterministic(q,z,e).some(x=>x.category==='pregame_assumption'));assert.ok(!D.deterministic(q,z,e).some(x=>x.category==='availability_event'));});


test('compact learning decision distinguishes variance from repeatable hypotheses and retains calibration',()=>{
 const packet=D.evidence(p,r,summary),make=category=>D.record(p,r,packet,{status:'reviewed',findings:[{category,evidenceIds:[],nextTest:'review'}]},now).learningDecision;
 assert.equal(make('variance_possible').disposition,'review_variance_or_game_event');
 assert.equal(make('availability_event').automaticTacticalChange,false);
 assert.equal(make('pregame_assumption').disposition,'test_repeatable_hypothesis');
 assert.equal(make('insufficient_evidence').disposition,'retain_pending_evidence');
 assert.equal(make('variance_possible').calibrationIncludesOutcome,true);
 assert.equal(D.record(p,r,packet,{status:'queued'},now).learningDecision.disposition,'retain_pending_evidence');
});


test('Stage 2 phase 1 identifies frozen context gaps and defensive divergence without asserting cause',()=>{
 const q={...p,marketComparison:{observedAt:p.capturedAt,model:{away:.46,home:.29,draw:.25},market:{away:.32,home:.43,draw:.25}},soccerContextLearning:{gameId:p.gameId,capturedAt:p.capturedAt,awayId:'a',homeId:'b',coverage:{away:12,home:0,awayLeague:'soccer/eng.1',homeLeague:null,awayOpponentN:1,homeOpponentN:0},input:{leagueEdge:0}},soccerEvidence:{observedAt:p.capturedAt,coverage:{missing:['pressing','xg']}},factors:[{label:'Recent defensive advantage',favors:'a'}]},z={...summary,boxscore:{teams:[{team:{id:'a'},statistics:[{name:'shotsOnTarget',displayValue:'2'}]},{team:{id:'b'},statistics:[{name:'shotsOnTarget',displayValue:'15'}]}]}},packet=D.evidence(q,r,z),opts=D.optionsFor(packet,q,r);
 const keys=['market_disagreement','opponent_context_gap','defense_vs_chances'],selected=keys.map(k=>opts.find(x=>x.diagnostic?.key===k).id),findings=D.selection({selected},opts,packet,q,r);
 assert.equal(findings.length,3);assert.ok(findings.every(x=>x.causalStatus==='hypothesis_not_verified'));
 const d=D.record(q,r,packet,{status:'reviewed',findings},now);assert.equal(d.depth.status,'ai_specific_review');assert.equal(d.depth.selected.length,3);assert.ok(d.depth.selected.every(x=>x.evidenceIds.every(id=>d.evidence.some(y=>y.id===id))));assert.equal(d.automaticModelChange,false);
 assert.equal(D.report([{p:q,r}],[d],now).depthProgress.reviewedSpecific,1);
 assert.equal(D.selection({selected:['Dfake']},opts,packet,q,r),null);
 const late={...q,marketComparison:{...q.marketComparison,observedAt:'2026-12-05T21:00:00Z'}};
 assert.ok(!D.evidence(late,r,z).rows.some(x=>x.id==='D1'));
 const bad={...z,header:{competitions:[{...z.header.competitions[0],competitors:[{team:{id:'a'},homeAway:'away',score:'9'},{team:{id:'b'},homeAway:'home',score:'1'}]}]}};
 assert.equal(D.evidence(q,r,bad).verifiedSummary,false);assert.equal(D.depthCandidates(D.evidence(q,r,bad),q,r).length,0);
});
test('Stage 2 phase 1 upgrade lane is bounded, recent and does not repeatedly review new versions',()=>{
 const {depthUpgradeQueue}=require('./diagnose-postgames.cjs'),rows=[{p,r},{p:{...p,id:'old',kickoff:'2026-11-01T00:00:00Z'},r:{...r,id:'old'}},{p:{...p,id:'new'},r:{...r,id:'new'}}],prior=new Map(rows.map(({p})=>[p.id,{aiStatus:'reviewed',verifiedSummary:true,...(p.id==='new'?{depth:{version:D.DEPTH_VERSION}}:{})}]));
 assert.deepEqual(depthUpgradeQueue(rows,prior,now,2).map(x=>x.p.id),['p']);
});


test('Stage 2 phase 2 distinguishes a supported pregame mismatch from a possible game event, without declaring cause',()=>{
 const q={...p,factors:[{label:'Recent defensive advantage',favors:'a'}]},z={...summary,boxscore:{teams:[{team:{id:'a'},statistics:[{name:'shotsOnTarget',displayValue:'2'}]},{team:{id:'b'},statistics:[{name:'shotsOnTarget',displayValue:'15'}]}]}};
 const packet=D.evidence(q,r,z),opts=D.optionsFor(packet,q,r),pick=opts.find(x=>x.diagnostic?.key==='defense_vs_chances'),f=D.selection({selected:[pick.id]},opts,packet,q,r);
 const a=D.classifyAttribution(q,r,packet,f,true);assert.equal(a.disposition,'candidate_for_comparable_test');assert.equal(a.avoidableErrorProven,false);assert.equal(a.randomnessProven,false);assert.equal(a.automaticTacticalChange,false);assert.equal(a.calibrationIncludesOutcome,true);
 const mixed={...packet,rows:[...packet.rows,{id:'I1',type:'reported_event',category:'availability_event',text:'Player left the game with injury'}]},b=D.classifyAttribution(q,r,mixed,f,true);assert.equal(b.disposition,'mixed_evidence_hold');assert.equal(b.eligibleForComparableTest,false);assert.equal(b.confounds[0].timing,'reported_in_game_prior_knowledge_unknown');
 assert.equal(D.classifyAttribution(q,r,packet,f,false).disposition,'awaiting_ai_confirmation');assert.equal(D.classifyAttribution(q,r,packet,f,true,false).disposition,'legacy_partial_hold');
 const rec=D.record(q,r,mixed,{status:'reviewed',findings:f},now);assert.equal(rec.learningDecision.eligibleForComparableTest,false);assert.ok(rec.evidence.some(x=>x.id==='I1'));
 const variance=D.optionsFor(packet,q,r).find(x=>x.category==='variance_possible');const vf=D.selection({selected:[variance.id]},D.optionsFor(packet,q,r),packet,q,r);assert.equal(D.classifyAttribution(q,r,packet,vf,true).disposition,'event_or_variance_hold');assert.equal(D.classifyAttribution(q,r,packet,vf,true).randomnessProven,false);
 assert.equal(D.classifyAttribution(q,{...r,status:'hit'},packet,f,true).disposition,'control_only');
 const report=D.report([{p:q,r}],[D.record(q,r,packet,{status:'reviewed',findings:f},now)],now);assert.equal(report.attributionProgress.eligibleForComparableTest,1);assert.equal(report.candidates.find(x=>x.category==='pregame_assumption').eligible,1);
});
test('Phase 2 reuses identical previously selected evidence without another AI request; refuses changed evidence',()=>{
 const {reuseVerifiedReview,attributionUpgradeQueue}=require('./diagnose-postgames.cjs'),q={...p,factors:[{label:'Recent defensive advantage',favors:'a'}]},packet=D.evidence(q,r,summary),opts=D.optionsFor(packet,q,r),pick=opts.find(x=>x.diagnostic?.key==='defense_vs_chances'),f=D.selection({selected:[pick.id]},opts,packet,q,r),old=D.record(q,r,packet,{status:'reviewed',provider:'Groq',findings:f},now);delete old.attribution;
 assert.equal(reuseVerifiedReview(q,r,packet,old).reusedReviewId,old.id);
 assert.equal(reuseVerifiedReview(q,r,{...packet,rows:packet.rows.map(x=>x.id===pick.evidenceIds[0]?{...x,text:'changed'}:x)},old),null);
 assert.equal(attributionUpgradeQueue([{p:q,r}],new Map([[q.id,old]]),now).length,1);
});
test('Phase 2 archived information gaps and score discrepancies are not sufficient to infer a repeatable model flaw',()=>{
 const q={...p,soccerContextLearning:{gameId:p.gameId,capturedAt:p.capturedAt,awayId:'a',homeId:'b',coverage:{away:12,home:0,awayLeague:'soccer/eng.1',homeLeague:null,awayOpponentN:1,homeOpponentN:0},input:{leagueEdge:0}}},packet=D.evidence(q,r,summary),opts=D.optionsFor(packet,q,r),pick=opts.find(x=>x.diagnostic?.key==='opponent_context_gap'),f=D.selection({selected:[pick.id]},opts,packet,q,r),a=D.classifyAttribution(q,r,packet,f,true);
 assert.equal(a.disposition,'pregame_evidence_review');assert.equal(a.findings[0].knowability,'gap_known_input_availability_unknown');assert.equal(a.eligibleForComparableTest,false);
});


test('Phase 3 retains transferable hypotheses, deduplicates the fixture, and removes superseded or held diagnoses',()=>{
 const M=require('./contextual-learning-memory.cjs'),q={...p,factors:[{label:'Recent defensive advantage',favors:'a'}]},packet=D.evidence(q,r,summary),opts=D.optionsFor(packet,q,r),pick=opts.find(x=>x.diagnostic?.key==='defense_vs_chances'),findings=D.selection({selected:[pick.id]},opts,packet,q,r),d=D.record(q,r,packet,{status:'reviewed',findings},now);
 const one=M.build([{p:q,r}],[d],now);assert.equal(one.lessons.length,1);const l=one.lessons[0];assert.equal(l.independentFixtures,1);assert.equal(l.trigger.signalOrigin,'archived_forecast_factor');assert.equal(l.trigger.signalKey,'recent defensive advantage');assert.equal(l.status,'unvalidated_hypothesis');assert.equal(l.active,false);assert.equal(l.examples[0].diagnosisId,d.id);
 const q2={...q,id:'second',kind:'matchup'},r2={...r,id:q2.id},d2=D.record(q2,r2,packet,{status:'reviewed',findings},now),two=M.build([{p:q,r},{p:q2,r:r2}],[d,d2],now);assert.equal(two.lessons.length,1);assert.equal(two.lessons[0].id,l.id);assert.equal(two.lessons[0].independentFixtures,1);
 const held={...d,diagnosedAt:new Date(now+1).toISOString(),attribution:{...d.attribution,eligibleForComparableTest:false,disposition:'mixed_evidence_hold'}};
 assert.equal(M.build([{p:q,r}],[d,held],now+1).lessons.length,0);
 assert.equal(M.build([{p:q,r}],[{...d,attribution:{...d.attribution,fullPacket:false}}],now).lessons.length,0);
 assert.equal(M.build([{p:q,r}],[{...d,evidence:d.evidence.filter(x=>x.id!=='B1')}],now).lessons.length,0);
 assert.equal(M.build([{p:q,r}],[d,{...d,pick:'different'}],now).lessons.length,0);
 assert.equal(M.build([{p:q,r}],[{...d,diagnosedAt:new Date(now+100).toISOString()}],now).lessons.length,0);
});


test('Phase 4 retrieves only same-feature same-origin lessons for a distinct pregame fixture, without mutation',()=>{
 const M=require('./contextual-learning-memory.cjs'),L=require('../ai-core/contextual-lesson-retrieval.js'),q={...p,factors:[{label:'Recent defensive advantage',favors:'a'}]},packet=D.evidence(q,r,summary),opts=D.optionsFor(packet,q,r),pick=opts.find(x=>x.diagnostic?.key==='defense_vs_chances'),findings=D.selection({selected:[pick.id]},opts,packet,q,r),d=D.record(q,r,packet,{status:'reviewed',findings},now),memory=M.build([{p:q,r}],[d],now),at=now+1000,target={...q,id:'next',gameId:'next',eventId:'next',kickoff:new Date(at+86400000).toISOString(),capturedAt:new Date(at).toISOString(),kind:'matchup',factors:[{label:'Recent defensive advantage',favors:'a',strength:.3}]};
 const before=JSON.stringify(target),result=L.retrieve(memory,target,at);assert.equal(result.status,'matched_research_only');assert.equal(result.lessons[0].lessonId,memory.lessons[0].id);assert.equal(result.automaticModelChange,false);assert.equal(JSON.stringify(target),before);
 for(const bad of [{...target,modelVersion:'different'},{...target,scope:'soccer:esp.1'},{...target,gameId:q.gameId},{...target,factors:[{label:'Recent defensive advantage',favors:'b',strength:.3}]},{...target,factors:[{label:'Attack',favors:'a',strength:.3}]}])assert.equal(L.retrieve(memory,bad,at).lessons.length,0);
 assert.equal(L.retrieve(memory,target,at-2000).lessons.length,0);
 assert.equal(L.retrieve(memory,target,Date.parse(target.kickoff)).lessons.length,0);
 const advisory={...memory,lessons:memory.lessons.map(l=>({...l,trigger:{...l.trigger,signalOrigin:'advisory_snapshot'}}))},T=require('../ai-core/tactical-intelligence.js'),t={schemaVersion:1,version:T.VERSION,id:'packet',scope:target.scope,gameId:target.gameId,kickoff:target.kickoff,capturedAt:target.capturedAt,sides:target.sides,baseline:{id:target.id,modelVersion:target.modelVersion,winnerId:target.winnerId,capturedAt:target.capturedAt},productionChanged:false,metrics:[{label:'Recent defensive advantage',edge:.1}]};
 assert.equal(L.retrieve(advisory,target,at).lessons.length,0);assert.equal(L.retrieve(advisory,target,at,t).lessons.length,1);assert.equal(L.retrieve(advisory,target,at,{...t,baseline:{...t.baseline,id:'wrong'}}).lessons.length,0);
 const rep=M.retrievalReport(advisory,[target,target],[t],at);assert.equal(rep.stats.upcomingForecasts,1);assert.equal(rep.stats.advisoryOriginMatches,1);
});


test('Phase 5 applies a capped shadow score sensitivity only to exact mapped production features',()=>{
 const M=require('./contextual-learning-memory.cjs'),L=require('../ai-core/contextual-lesson-retrieval.js'),q={...p,factors:[{label:'Recent defensive advantage',favors:'a'}]},packet=D.evidence(q,r,summary),opts=D.optionsFor(packet,q,r),pick=opts.find(x=>x.diagnostic?.key==='defense_vs_chances'),findings=D.selection({selected:[pick.id]},opts,packet,q,r),d=D.record(q,r,packet,{status:'reviewed',findings},now),memory=M.build([{p:q,r}],[d],now),at=now+1000,target={...q,id:'next',gameId:'next',eventId:'next',kickoff:new Date(at+86400000).toISOString(),capturedAt:new Date(at).toISOString(),kind:'matchup',projected:{a:2,b:0},factors:[{label:'Recent defensive advantage',favors:'a',strength:.3}]};
 assert.equal(L.application(memory,target,at).status,'reasoning_only_mapping_required');
 const mapped={...memory,lessons:memory.lessons.map(l=>({...l,trigger:{...l.trigger,observedMetric:l.trigger.signalLabel,metricKey:l.trigger.signalKey},testPlan:{...l.testPlan,requiresFeatureMapping:false}}))};
 const original=JSON.stringify(target),a=L.application(mapped,target,at);assert.equal(a.status,'shadow_candidate');assert.deepEqual(a.shadow.baselineExpected,[2,0]);assert.deepEqual(a.shadow.candidateExpected,[1.95,.05]);assert.equal(a.shadow.active,false);assert.equal(a.productionChanged,false);assert.equal(JSON.stringify(target),original);
 assert.equal(L.application(mapped,{...target,projected:{a:0,b:2}},at).shadow,null);
 assert.equal(L.application(mapped,{...target,gameId:q.gameId},at).shadow,null);
 const report=M.retrievalReport(mapped,[target,target],[],at);assert.equal(report.applicationStats.shadowCandidates,1);assert.equal(report.applications.length,1);assert.equal(report.applicationStats.actualProductionChanges,0);
});


test('Phase 6 chronological prospective validation, safe score activation, and rollback on regression',()=>{
 const M=require('./contextual-learning-memory.cjs'),L=require('../ai-core/contextual-lesson-retrieval.js'),V=require('./contextual-validation.cjs'),F=require('./ncaa-qb-feedback.cjs'),iso=t=>new Date(t).toISOString(),hour=3600000,start=now+hour,source='https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard';
 const q={...p,scope:'nba',sport:'nba',kind:'matchup',sourcePath:'basketball/nba',factors:[{label:'Rebounds',favors:'a',strength:.4}],projected:{a:100,b:60}};
 const jobs=[],records=[];
 for(let i=0;i<5;i++){const k=now-(10-i)*hour,g={...q,id:'src'+i,gameId:'src'+i,eventId:'src'+i,kickoff:iso(k),capturedAt:iso(k-hour)},result={...r,id:g.id,actual:{a:60,b:100},observedAt:iso(k+hour),source},z={header:{competitions:[{id:g.gameId,date:g.kickoff,status:{type:{completed:true}},competitors:[{team:{id:'a'},homeAway:'away'},{team:{id:'b'},homeAway:'home'}]}]},boxscore:{teams:[{team:{id:'a'},statistics:[{name:'totalRebounds',displayValue:'20'}]},{team:{id:'b'},statistics:[{name:'totalRebounds',displayValue:'45'}]}]}};
 const packet=D.evidence(g,result,z),opts=D.optionsFor(packet,g,result),pick=opts.find(x=>x.diagnostic?.key==='paired_domain_rebounds');assert.ok(pick);const findings=D.selection({selected:[pick.id]},opts,packet,g,result);jobs.push({p:g,r:result});records.push(D.record(g,result,packet,{status:'reviewed',findings},k+2*hour));}
 const preds=[],results=[],trials=[];
 function batch(n,cap,good){for(let i=0;i<n;i++){const id='trial'+preds.length,k=cap+hour,g={...q,id,gameId:id,eventId:id,kickoff:iso(k),capturedAt:iso(cap-1000)},mem=M.build(jobs,records,cap);assert.equal(mem.lessons[0].independentFixtures,5);assert.equal(mem.lessons[0].testPlan.requiresFeatureMapping,false);const a=L.application(mem,g,cap);assert.equal(a.status,'shadow_candidate');const trial=V.freeze({id:L.APPLICATION_VERSION+'|'+g.scope+'|'+g.gameId+'|'+g.kickoff+'|'+a.shadow.lessonId,predictionId:id,scope:g.scope,gameId:id,kickoff:g.kickoff,originalCapturedAt:g.capturedAt,memoryGeneratedAt:mem.generatedAt,application:a},g,mem);preds.push(g);trials.push(trial);results.push({id,status:'hit',actualWinnerId:'a',actualOutcome:'a',actual:good?{a:99,b:61}:{a:100,b:60},observedAt:iso(k+hour),source,contextualSettlement:{version:'contextual-final-v1',eventId:id,competitionId:id,kickoff:g.kickoff,awayId:'a',homeId:'b',completed:true,status:'STATUS_FINAL',predictionHash:F.predictionHash(g)}});}}
 batch(20,start,true);const check=t=>V.evaluate(trials,preds,results,jobs,records,M.build(jobs,records,t),t);
 assert.equal(check(start+3*hour).activePolicies,0);
 batch(20,start+4*hour,true);const at=start+7*hour,policy=check(at);assert.equal(policy.stats.settled,40);assert.equal(policy.activePolicies,1);assert.equal(policy.lessons[0].holdout.n,20);
 const target={...q,id:'future',gameId:'future',eventId:'future',kickoff:iso(at+hour),capturedAt:iso(at)},a=L.application(M.build(jobs,records,at),target,at),original={awayScore:100,homeScore:60,rankScore:.7},active=L.activate(original,target,a,policy,at);
 assert.equal(active.awayScore,99);assert.equal(active.homeScore,61);assert.equal(active.rankScore,.7);assert.equal(active.contextualProduction.productionChanged,true);
 assert.equal(L.activate(original,target,a,{...policy,expiresAt:iso(at)},at),original);
 assert.equal(L.activate({...original,ncaaOffense:{}},target,a,policy,at).contextualProduction,undefined);
 assert.equal(V.strictFinal(preds[0],{...results[0],contextualSettlement:{...results[0].contextualSettlement,predictionHash:'bad'}},at),null);
 assert.equal(V.evaluate(trials,preds,results.slice(1),jobs,records,M.build(jobs,records,at),at).activePolicies,0);
 batch(10,start+8*hour,false);const after=check(start+11*hour);assert.equal(after.activePolicies,0);assert.equal(after.lessons[0].state,'suspended_regression');assert.equal(L.activate(original,target,a,after,at),original);
});


test('Evidence optimization prefers exact offensive rebounds and never equates them to total rebounds',()=>{
 const q={...p,scope:'ncaab',sport:'ncaab',kind:'matchup',sourcePath:'basketball/mens-college-basketball',factors:[{label:'Offensive rebounds',favors:'a',strength:.3}]},z={...summary,boxscore:{teams:[{team:{id:'a'},statistics:[{name:'totalRebounds',displayValue:'23'},{name:'offensiveRebounds',displayValue:'5'}]},{team:{id:'b'},statistics:[{name:'totalRebounds',displayValue:'42'},{name:'offensiveRebounds',displayValue:'14'}]}]}};
 const packet=D.evidence(q,r,z),opts=D.optionsFor(packet,q,r),exact=opts.find(x=>x.diagnostic?.key==='paired_domain_offensive_rebounds');
 assert.ok(exact);assert.ok(!opts.some(x=>x.diagnostic?.key==='paired_domain_rebounds'));const findings=D.selection({selected:[exact.id]},opts,packet,q,r),d=D.record(q,r,packet,{status:'reviewed',findings},now),A=require('./learning-evidence-audit.cjs'),report=A.audit([{p:q,r},{p:q,r}],[d],now);
 assert.equal(report.stats.misses,1);assert.equal(report.stats.exactMetricOpportunities,1);assert.equal(report.stats.qualifiedMapped,1);assert.equal(report.productionChanged,false);
 const broad=D.evidence(q,r,{...z,boxscore:{teams:z.boxscore.teams.map(t=>({...t,statistics:t.statistics.slice(0,1)}))}});assert.ok(D.optionsFor(broad,q,r).some(x=>x.diagnostic?.key==='paired_domain_rebounds'));
 assert.ok(!D.optionsFor(broad,q,r).some(x=>x.diagnostic?.key==='paired_domain_offensive_rebounds'));
 const legacy={...d,attribution:undefined},queue=require('./diagnose-postgames.cjs').legacyEvidenceQueue,prior=new Map([[q.id,legacy]]);
 assert.equal(queue([{p:q,r}],prior,{},now,24).length,1);
 assert.equal(queue([{p:q,r}],prior,{[q.id]:new Date(now-1000).toISOString()},now,24).length,0);
 assert.equal(queue([{p:q,r}],new Map([[q.id,d]]),{},now,24).length,0);
});


test('Phase 7 changed-evidence recovery remains queued across cooldowns and never downgrades a completed review',()=>{
 const {legacyReReviewQueue}=require('./diagnose-postgames.cjs'),q={...p,id:'old-review',kickoff:new Date(now-40*86400000).toISOString()},result={...r,id:q.id},d={id:'review-original',aiStatus:'reviewed',verifiedSummary:true,depth:{version:D.DEPTH_VERSION}},prior=new Map([[q.id,d]]),pending={[q.id]:{reviewId:d.id,queuedAt:new Date(now-86400000).toISOString()}};
 assert.equal(legacyReReviewQueue([{p:q,r:result}],prior,pending,now).length,1);
 assert.equal(legacyReReviewQueue([{p:q,r:result}],prior,{[q.id]:{...pending[q.id],lastAIAt:new Date(now-1000).toISOString()}},now).length,0);
 assert.equal(legacyReReviewQueue([{p:q,r:result}],new Map([[q.id,{...d,id:'newer-review'}]]),pending,now).length,0);
 assert.equal(legacyReReviewQueue([{p:q,r:result}],new Map([[q.id,{...d,attribution:{version:D.ATTRIBUTION_VERSION,fullPacket:true}}]]),pending,now).length,0);
});


test('Phase 7 quota-free recovery has no historical age cutoff and skips pending changed-evidence reviews',()=>{
 const {legacyEvidenceQueue}=require('./diagnose-postgames.cjs'),q={...p,id:'historical',kickoff:new Date(now-90*86400000).toISOString()},result={...r,id:q.id},d={id:'old-review',aiStatus:'reviewed',verifiedSummary:true},prior=new Map([[q.id,d]]);
 assert.equal(legacyEvidenceQueue([{p:q,r:result}],prior,{},now,24).length,1);
 assert.equal(legacyEvidenceQueue([{p:q,r:result}],prior,{},now,24,{[q.id]:{reviewId:d.id}}).length,0);
 assert.equal(legacyEvidenceQueue([{p:q,r:result}],prior,{[q.id]:new Date(now-1000).toISOString()},now,24).length,0);
});


test('Phase 8 maps measurement aliases, keeps rates and totals separate and prioritizes fresh exact questions',()=>{
 const Map=require('./contextual-metric-map.cjs'),E=require('./learning-evidence-audit.cjs'),Q=require('./diagnose-postgames.cjs');
 assert.ok(Map.same('nfl','Yards/play','yards per play'));assert.ok(Map.same('ncaab','Three-point percentage','three-point %'));assert.ok(!Map.same('nfl','Passing yards/attempt','passing yards'));assert.ok(!Map.same('nba','Offensive rebounds','rebounds'));
 const q={...p,scope:'nfl',sport:'nfl',kind:'matchup',sourcePath:'football/nfl',factors:[{label:'Passing yards/attempt',favors:'a',strength:.3}]},z={...summary,boxscore:{teams:[{team:{id:'a'},statistics:[{name:'passingYards',displayValue:'150'},{name:'yardsPerPass',displayValue:'4'}]},{team:{id:'b'},statistics:[{name:'passingYards',displayValue:'300'},{name:'yardsPerPass',displayValue:'8'}]}]}};
 const packet=D.evidence(q,r,z),opts=D.optionsFor(packet,q,r);assert.ok(opts.some(x=>x.diagnostic?.key==='paired_domain_passing_yards_per_attempt'));assert.ok(!opts.some(x=>x.diagnostic?.key==='paired_domain_passing_yards'));
 const findings=D.deterministic(q,r,packet).slice(0,1),d=D.record(q,r,packet,{status:'reviewed',findings},now);assert.equal(d.attribution.eligibleForComparableTest,false);
 const prior=new globalThis.Map([[q.id,d]]),jobs=[{p:q,r}],queue=Q.featureReviewQueue(jobs,prior,{},now);assert.equal(E.opportunities(q,r,d).length,1);assert.equal(queue.length,1);
 assert.equal(Q.featureReviewQueue(jobs,prior,{[queue[0].fingerprint]:{completed:true}},now).length,1);
 assert.equal(Q.featureReviewQueue(jobs,prior,{[queue[0].fingerprint]:{protocol:'explicit-v2',completed:true,checks:queue[0].keys.map(key=>({key,status:'insufficient_evidence'}))}},now).length,0);
 assert.equal(Q.featureReviewQueue(jobs,prior,{[queue[0].fingerprint]:{attemptedAt:new Date(now-1000).toISOString()}},now).length,0);
 assert.equal(Q.featureReviewQueue(jobs,prior,{[queue[0].fingerprint]:{attemptedAt:new Date(now-7*3600000).toISOString()}},now).length,1);
 assert.equal(E.audit(jobs,[d],now).stats.exactMetricOpportunities,1);
});


test('Phase 9 screens both hits and misses using first frozen advisory snapshots and separates strict and legacy finals',()=>{
 const V=require('./contextual-feature-validation.cjs'),T=require('../ai-core/tactical-intelligence.js'),F=require('./ncaa-qb-feedback.cjs'),hour=3600000,iso=t=>new Date(t).toISOString(),start=now-2000*hour,source=T.BASE+'basketball/nba/scoreboard',ps=[],rs=[],packets=[];
 const rows=(n,offset,strict)=>{for(let i=0;i<n;i++){const id='screen-'+offset+'-'+i,k=start+(offset+i)*4*hour,q={...p,id,scope:'nba',sport:'nba',kind:'matchup',sourcePath:'basketball/nba',eventId:id,gameId:id,kickoff:iso(k),capturedAt:iso(k-hour),projected:{a:100,b:95}},win=i%4===0,actual=win?{a:100,b:90}:{a:90,b:100},r={id,status:win?'hit':'miss',actualWinnerId:win?'a':'b',actualOutcome:win?'a':'b',actual,source,observedAt:iso(k+hour),...(strict?{contextualSettlement:{version:'contextual-final-v1',eventId:id,competitionId:id,kickoff:q.kickoff,awayId:'a',homeId:'b',completed:true,status:'STATUS_FINAL',predictionHash:F.predictionHash(q)}}:{})},m={key:'orb',label:'Offensive rebounds',mode:'high',away:8,home:12,awayAgainst:12,homeAgainst:8,awayMatchup:8,homeMatchup:12,edge:-.2,sample:[3,4],sources:[T.BASE+'basketball/nba/summary?event=prior'],usage:'advisory',status:'identity-checked historical ESPN summaries'},x={id:'pkt-'+id,version:T.VERSION,schemaVersion:1,scope:q.scope,gameId:id,eventId:id,kickoff:q.kickoff,capturedAt:iso(k-hour+1000),sides:q.sides,baseline:{id,modelVersion:q.modelVersion,winnerId:q.winnerId,capturedAt:q.capturedAt},metrics:[m],productionChanged:false};ps.push(q);rs.push(r);packets.push(x);}};
 rows(80,0,true);rows(4,100,false);const report=V.audit(ps,rs,packets,now);assert.equal(report.stats.featureObservations,84);assert.equal(report.stats.verifiedFinals,80);assert.equal(report.stats.legacyFinals,4);assert.equal(report.stats.screenPositive,1);assert.equal(report.stats.productionEligible,0);const s=report.cohorts.find(x=>x.proof==='exact_final');assert.equal(s.all.baselineHits,20);assert.equal(s.all.featureHits,60);assert.equal(s.all.disagreements,80);assert.equal(s.holdout.n,24);
 const bad={...packets[0],id:'later',capturedAt:iso(Date.parse(ps[0].kickoff)-100),metrics:[{...packets[0].metrics[0],edge:.9}]};assert.equal(V.audit(ps,rs,[...packets,bad],now).stats.featureObservations,84);
 assert.equal(V.metric({...packets[0].metrics[0],edge:.9},'nba'),null);
 const invalid={...rs[0],contextualSettlement:{...rs[0].contextualSettlement,predictionHash:'bad'}};assert.equal(V.final(ps[0],invalid,now),null);assert.equal(V.audit(ps,[invalid,...rs.slice(1)],packets,now).stats.rejectedFinals,1);
 const late={...packets[0],capturedAt:ps[0].kickoff};assert.equal(V.audit([ps[0]],[rs[0]],[late],now).stats.featureObservations,0);
});


test('Phase 10 compares identical baseline plus bounded feature overlays, selects weights on development only and preserves production',()=>{
 const C=require('./contextual-contribution.cjs'),T=require('../ai-core/tactical-intelligence.js'),F=require('./ncaa-qb-feedback.cjs'),hour=3600000,iso=t=>new Date(t).toISOString(),start=now-2000*hour,ps=[],rs=[],packets=[];
 assert.deepEqual(C.candidate([100,95],-.5,'nba',1),[99,96]);assert.deepEqual(C.candidate([0,1],-1,'nba',1),[0,1]);assert.equal(C.candidate([100,95],.5,'nba',2),null);
 for(let i=0;i<80;i++){const id='contribution-'+i,k=start+i*4*hour,q={...p,id,scope:'nba',sport:'nba',kind:'matchup',sourcePath:'basketball/nba',eventId:id,gameId:id,kickoff:iso(k),capturedAt:iso(k-hour),projected:{a:100,b:95}},actual={a:99,b:96},r={id,status:'hit',actualWinnerId:'a',actualOutcome:'a',actual,source:T.BASE+'basketball/nba/scoreboard',observedAt:iso(k+hour),contextualSettlement:{version:'contextual-final-v1',eventId:id,competitionId:id,kickoff:q.kickoff,awayId:'a',homeId:'b',completed:true,status:'STATUS_FINAL',predictionHash:F.predictionHash(q)}},m={key:'orb',label:'Offensive rebounds',mode:'high',away:5,home:15,awayAgainst:15,homeAgainst:5,awayMatchup:5,homeMatchup:15,edge:-.5,sample:[3,4],sources:[T.BASE+'basketball/nba/summary?event=prior'],usage:'advisory',status:'identity-checked historical ESPN summaries'},x={id:'packet-'+id,version:T.VERSION,schemaVersion:1,scope:q.scope,gameId:id,eventId:id,kickoff:q.kickoff,capturedAt:iso(k-hour+1000),sides:q.sides,baseline:{id,modelVersion:q.modelVersion,winnerId:q.winnerId,capturedAt:q.capturedAt,projected:q.projected},metrics:[m],productionChanged:false};ps.push(q);rs.push(r);packets.push(x);}
 const original=JSON.stringify(ps),a=C.audit(ps,rs,packets,now);assert.equal(a.stats.featureObservations,80);assert.equal(a.stats.developmentQualified,1);assert.equal(a.stats.holdoutQualified,1);assert.equal(a.stats.productionEligible,0);assert.equal(a.cohorts[0].chosenWeight,1);assert.equal(a.cohorts[0].holdout.candidateMAE,0);assert.equal(JSON.stringify(ps),original);
 const altered=rs.map((r,i)=>i<56?r:{...r,actual:{a:100,b:95}}),b=C.audit(ps,altered,packets,now);assert.equal(b.cohorts[0].chosenWeight,1);assert.equal(b.stats.holdoutQualified,0);
 assert.equal(C.snapshot(ps[0],[{...packets[0],baseline:{...packets[0].baseline,projected:{a:101,b:95}}}],now),null);
 assert.equal(C.snapshot(ps[0],[{...packets[0],capturedAt:ps[0].kickoff}],now),null);
});


test('Phase 8 explicit feature review rejects generic responses, checks every requested key and preserves prior diagnosis on hold',async()=>{
 const q={...p,scope:'nfl',sport:'nfl',kind:'matchup',sourcePath:'football/nfl',factors:[{label:'Passing yards/attempt',favors:'a',strength:.3}]},z={...summary,boxscore:{teams:[{team:{id:'a'},statistics:[{name:'yardsPerPass',displayValue:'4'}]},{team:{id:'b'},statistics:[{name:'yardsPerPass',displayValue:'8'}]}]}};
 const packet=D.evidence(q,r,z),key='paired_domain_passing_yards_per_attempt',prior=D.record(q,r,packet,{status:'reviewed',findings:D.deterministic(q,r,packet).slice(0,1)},now),item={p:q,r,packet,previous:prior,featureKeys:[key]},env={GROQ_API_KEY:'test'};
 const fetcher=reply=>async(_url,options)=>{const body=JSON.parse(options.body),entries=JSON.parse(body.messages[1].content);assert.equal(entries[0].options[0].key,key);return {ok:true,json:async()=>({choices:[{message:{content:JSON.stringify(reply(entries))}}]})}};
 const generic=await D.aiFeatureBatch([item],fetcher(()=>({selected:['C1']})),env);assert.equal(generic[0].status,'invalid_review');
 const missing=await D.aiFeatureBatch([item],fetcher(()=>({reviews:[{id:'R0',checks:[]}]})),env);assert.equal(missing[0].status,'invalid_review');
 const held=await D.aiFeatureBatch([item],fetcher(e=>({reviews:[{id:'R0',checks:[{id:e[0].options[0].id,status:'hold_confounded'}]}]})),env);assert.equal(held[0].status,'reviewed');assert.deepEqual(held[0].featureChecks,[{key,status:'hold_confounded'}]);assert.equal(held[0].findings,null);
 const confounded={...packet,rows:[...packet.rows,{id:'I99',type:'reported_event',category:'availability_event',text:'Reported event'}]},checked=await D.aiFeatureBatch([{...item,packet:confounded}],fetcher(e=>({reviews:[{id:'R0',checks:[{id:e[0].options[0].id,status:'test_hypothesis'}]}]})),env);assert.equal(checked[0].featureChecks[0].status,'hold_confounded');assert.equal(checked[0].findings,null);
});


test('Phase 11 native team ablation reproduces frozen scorer and isolates one term, without changing production',()=>{
 const G=require('../ai-core/production-learning.js'),N=require('./native-ablation.cjs'),F=require('./ncaa-qb-feedback.cjs'),input={as:100,aa:90,hs:95,ha:80,venueA:2,venueH:1,restA:1,strengthA:-1,strengthH:1,scale:12},b=G.predict(input),q=G.paired(input);
 assert.deepEqual(G.ablate(input,'venue'),G.predict({...input,venueA:0,venueH:0}));assert.deepEqual(G.ablate(input,'rest'),G.predict({...input,restA:0}));assert.deepEqual(G.ablate(input,'opponentStrength'),G.predict({...input,strengthA:0,strengthH:0}));assert.equal(G.ablate(input,'defense').awayScore,102);assert.equal(G.ablate(input,'offense').awayScore,82);assert.equal(G.ablate(input,'unknown'),null);assert.deepEqual(G.predict(input),b);
 const p={id:'native-test',kind:'matchup',scope:'nba',modelVersion:G.BASE_VERSION,gameId:'native-game',eventId:'native-game',kickoff:'2026-01-02T00:00:00Z',capturedAt:'2026-01-01T00:00:00Z',sides:[{id:'a',side:'away'},{id:'h',side:'home'}],winnerId:b.side==='away'?'a':'h',rankScore:b.rankScore,projected:{a:b.awayScore,h:b.homeScore},productionLearning:{adapter:G.VERSION,policy:G.POLICY,baseVersion:G.BASE_VERSION,scope:'nba',gameId:'native-game',kickoff:'2026-01-02T00:00:00Z',capturedAt:'2026-01-01T00:00:00Z',awayId:'a',homeId:'h',input,baseline:q.baseline,candidate:q.candidate,retainedForCoverage:q.retainedForCoverage,chosen:'baseline',activationId:null}};
 const r={id:p.id,status:p.winnerId==='h'?'hit':'miss',actualWinnerId:'h',actualOutcome:'h',actual:{a:92,h:100},source:'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard',observedAt:'2026-01-02T03:00:00Z',contextualSettlement:{version:'contextual-final-v1',eventId:p.eventId,competitionId:p.gameId,kickoff:p.kickoff,awayId:'a',homeId:'h',completed:true,status:'STATUS_FINAL',predictionHash:F.predictionHash(p)}};
 const now=Date.parse('2026-01-03T00:00:00Z'),z=N.audit([p,p],[r,r],[],[],now);assert.equal(z.stats.teamFixtures,1);assert.equal(z.stats.featureObservations,5);assert.equal(z.stats.productionEligible,0);assert.equal(N.generic({...p,rankScore:.99},r,now),null);
});
test('Phase 11 soccer neutralization bypasses production coefficient bounds only in research',()=>{
 const S=require('../ai-core/soccer-context.js'),x={away:[1.2,1.4,1.1,1.1,1.1,1.0,1,1,1.01],home:[1.5,.9,.9,1.2,1,1,1,1,.99],layerAway:0,layerHome:0,restVerified:true,domesticAway:.02,domesticHome:-.01,leagueEdge:.01},b=S.predict(x);
 const q=S.ablate(x,'attack');assert.equal(q.weights.attack,0);assert.notEqual(q.awayXg,b.awayXg);assert.deepEqual(S.predict(x),b);assert.equal(S.predict(x,{attack:0}).weights.attack,S.weights.attack*.95);assert.equal(S.ablate(x,'draw').draw,S.distribution(b.awayXg,b.homeXg,1,true).draw);assert.equal(S.ablate(x,'unknown'),null);
});


test('tennis delayed starts preserve exact fixture identity and set evidence without inventing serve stats',()=>{
 const p={id:'t',scope:'tennis',sport:'tennis',kind:'matchup',eventId:'event',gameId:'tennis/atp:match',sourcePath:'tennis/atp',kickoff:'2026-12-12T19:30Z',capturedAt:'2026-12-12T08:00Z',winner:'B',winnerId:'b',rankScore:.4,sides:[{id:'a',name:'A'},{id:'b',name:'B'}]},r={id:p.id,status:'miss',actualWinnerId:'a',actualOutcome:'a',observedAt:'2026-12-13T01:00Z',source:'official scoreboard'},c={id:'match',date:'2026-12-12T20:10Z',status:{type:{completed:true,name:'STATUS_FINAL'}},competitors:[{athlete:{id:'a'},winner:true,linescores:[1,4,4,4].map(value=>({value}))},{athlete:{id:'b'},winner:false,linescores:[4,1,3,2].map(value=>({value}))}]};
 const s={events:[{groupings:[{competitions:[c]}]}]},e=D.evidence(p,r,s);
 assert.equal(e.verifiedSummary,true);assert.ok(e.rows.some(x=>x.id==='TS1'&&x.text.includes('A sets won 3')));assert.ok(e.rows.some(x=>x.id==='TG1'));assert.equal(e.rows.some(x=>x.type==='paired_metric'),false);
 assert.equal(D.evidence(p,{...r,actualWinnerId:'b'},s).verifiedSummary,false);assert.equal(D.evidence({...p,gameId:'tennis/atp:wrong'},r,s).verifiedSummary,false);
 assert.equal(D.evidence({...p,capturedAt:'2026-12-12T19:40Z'},r,s).verifiedSummary,false);
 const d=D.record(p,r,e,{status:'queued',attempts:[]},Date.parse(r.observedAt));assert.equal(d.tennisSetsVerified,true);assert.equal(d.tennisStatisticsAvailable,false);assert.ok(d.evidence.some(x=>x.id==='TS1'));
});


test('V4.8.9 diagnosis includes only valid statistical grades from immutable research checkpoints',()=>{
 const {collectJobs}=require('./diagnose-postgames.cjs');
 const kickoff='2026-12-09T18:00:00Z',capturedAt='2026-12-09T17:00:00Z',observedAt='2026-12-09T22:00:00Z',now=Date.parse(observedAt)+1000;
 const leg={key:'g:p:receptions:5:under',playerId:'p',teamId:'a',metric:'receptions',line:5,direction:'under',name:'Player',label:'Under 5 receptions',confidence:.8,selectionQuality:{passed:true},quote:null,reason:[]};
 const board={id:'research',schemaVersion:1,modelVersion:'model',sport:'nfl',gameId:'g',kickoff,capturedAt,awayId:'a',homeId:'b',researchOnly:true,researchStage:'pregame',personnelVerified:true,legs:[leg]};
 const grade={key:leg.key,status:'hit',actual:3,observedAt,marketSettlement:false};
 const result={id:board.id,sport:'nfl',gameId:'g',source:'https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event=g',observedAt,legs:[grade]};
 const run=(b=board,r=result)=>collectJobs([],[],[b],[r],now);
 const jobs=run();assert.equal(jobs.length,1);assert.equal(jobs[0].p.researchOnly,true);assert.equal(jobs[0].p.modelVersion,'model-research-pregame');assert.equal(jobs[0].r.status,'hit');
 for(const legs of [[grade,grade],[{...grade,marketSettlement:true}],[{...grade,status:'miss'}],[{...grade,observedAt:capturedAt}],[{...grade,actual:null}]])assert.equal(run(board,{...result,legs}).length,0);
 assert.equal(run({...board,capturedAt:kickoff}).length,0);assert.equal(run(board,{...result,source:'wrong'}).length,0);
});
