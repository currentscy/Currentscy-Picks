'use strict';
// Stage 2 phase 3: rebuild a bounded hypothesis index from existing immutable
// diagnosis records. No new network calls, raw match archive, or model changes.
const {createHash}=require('node:crypto'),D=require('./postgame-diagnosis.cjs');
const VERSION='stage2-phase3-v1',ts=Date.parse,finite=Number.isFinite;
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const norm=s=>String(s||'').trim().toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
const stamp=(p,r,d)=>D.valid(p,r,ts(d.diagnosedAt))&&d.predictionId===p.id&&d.scope===p.scope&&d.sport===p.sport&&String(d.gameId)===String(p.gameId)&&d.kind===p.kind&&d.modelVersion===p.modelVersion&&ts(d.kickoff)===ts(p.kickoff)&&ts(d.capturedAt)===ts(p.capturedAt)&&d.outcome===r.status&&String(d.actual)===String(p.playerId?r.actual:r.actualOutcome??r.actualWinnerId)&&d.pick===p.winner&&d.source===r.source;
function featureFor(p,r,d,f){
 const k=f.diagnostic?.key,rows=d.evidence||[],a=d.attribution;
 if(!k||!(k==='defense_vs_chances'||k.startsWith('paired_domain_'))||!a.eligibleKeys.includes(k))return null;
 const refs=(f.evidenceIds||[]).map(id=>rows.find(x=>x.id===id)),item=a.findings?.find(x=>x.key===k&&x.testCandidate&&x.label==='testable_pregame_mismatch');
 if(!item||refs.some(x=>!x)||JSON.stringify(item.evidenceIds)!==JSON.stringify(f.evidenceIds))return null;
 const signals=refs.filter(x=>x.type==='pregame_signal'&&x.favors===p.winnerId),actual=refs.find(x=>x.type==='paired_metric'&&x.favors===r.actualWinnerId&&x.favors!==p.winnerId);
 if(signals.length!==1||!actual)return null;
 const signal=signals[0],label=signal.text.split(/ tactical research snapshot favored | favored | signed home edge /)[0].trim(),metric=actual.text.split(' · ').at(-1);
 if(!label||!metric||label.length>120||metric.length>80||label===signal.text)return null;
 // Advisory evidence is NOT a production-model input. Keep those cohorts
 // separate, and retain the exact metric mismatch for later feature mapping.
 const origin=/independent advisory comparison/.test(signal.text)?'advisory_snapshot':/^N\d+$/.test(signal.id)?'production_tactical_trace':/^S\d+$/.test(signal.id)?'archived_forecast_factor':null;
 if(!origin)return null;
 const selectedSide=p.sides.find(x=>x.id===p.winnerId)?.side;
 if(!['home','away',undefined,null].includes(selectedSide))return null;
 const trigger={sport:p.sport,scope:p.scope,modelVersion:p.modelVersion,selectionClass:p.playerId?'player':'team',diagnosticKey:k,signalLabel:label,signalKey:norm(label),signalOrigin:origin,observedMetric:metric,metricKey:norm(metric),relationship:'signal_favors_selected_side'};
 const identity=[trigger.sport,trigger.scope,trigger.modelVersion,trigger.selectionClass,k,trigger.signalKey,origin,trigger.metricKey];
 return {id:'lesson-'+hash(identity).slice(0,24),trigger,selectedSide:selectedSide||null,evidenceIds:f.evidenceIds,diagnosticKey:k};
}
function build(jobs,records,now=Date.now()){
 const latest=new Map(),conflicts=new Set(),byJob=new Map(),jobConflicts=new Set();
 for(const j of jobs||[]){if(!j.p?.id)continue;const old=byJob.get(j.p.id);if(old&&hash(canonical(old))!==hash(canonical(j)))jobConflicts.add(j.p.id);else byJob.set(j.p.id,j);}
 for(const d of records||[]){if(!d?.predictionId||!finite(ts(d.diagnosedAt))||ts(d.diagnosedAt)>now)continue;const old=latest.get(d.predictionId);if(!old||ts(d.diagnosedAt)>ts(old.diagnosedAt)){latest.set(d.predictionId,d);conflicts.delete(d.predictionId);}else if(ts(old.diagnosedAt)===ts(d.diagnosedAt)&&hash(canonical(old))!==hash(canonical(d)))conflicts.add(d.predictionId);}
 const groups=new Map(),statusCounts={},stats={settledMisses:0,diagnosedMisses:0,phase2Eligible:0,rejectedEligible:0,eligibleSourcePredictions:0,duplicateFixtureObservations:0,conflictingRecords:0,retainedLessons:0,eligibleFixtureHypotheses:0};
 for(const [id,{p,r}] of byJob){if(r.status!=='miss'||!D.valid(p,r,now))continue;stats.settledMisses++;const d=latest.get(id);if(!d)continue;stats.diagnosedMisses++;
 const a=d.attribution,disposition=a?.version===D.ATTRIBUTION_VERSION?a.disposition:'legacy_partial_hold';statusCounts[disposition]=(statusCounts[disposition]||0)+1;
 if(jobConflicts.has(id)||conflicts.has(id)||!stamp(p,r,d)){stats.conflictingRecords++;continue;}
 if(a?.version!==D.ATTRIBUTION_VERSION||!a.eligibleForComparableTest)continue;stats.phase2Eligible++;
 if(a.disposition!=='candidate_for_comparable_test'||a.reviewMode!=='ai_selected_evidence'||a.fullPacket!==true||d.aiStatus!=='reviewed'||d.verifiedSummary!==true||d.automaticModelChange!==false||a.automaticTacticalChange!==false||a.confounds?.length!==0||!Array.isArray(a.eligibleKeys)||!Array.isArray(d.findings)||!Array.isArray(d.evidence)){stats.rejectedEligible++;continue;}
 // Recheck the compact retained evidence. Full packet completeness is the
 // Phase 2 attestation, not inferred from the absence of an archived row.
 const replay=D.classifyAttribution(p,r,{rows:d.evidence,verifiedSummary:true},d.findings,true,true);
 if(!replay.eligibleForComparableTest||a.eligibleKeys.some(k=>!replay.eligibleKeys.includes(k))){stats.rejectedEligible++;continue;}
 let retained=false;
 for(const f of d.findings){const v=featureFor(p,r,d,f);if(!v)continue;retained=true;
 const fixture=[p.sport,p.sourcePath||p.scope,String(p.gameId),new Date(ts(p.kickoff)).toISOString()].join('|'),g=groups.get(v.id)||{id:v.id,trigger:v.trigger,fixtures:new Map()};
 const proof={fixtureKey:fixture,predictionId:p.id,diagnosisId:d.id,gameId:String(p.gameId),kickoff:p.kickoff,capturedAt:p.capturedAt,resultObservedAt:r.observedAt,diagnosedAt:d.diagnosedAt,selectedSide:v.selectedSide,evidenceIds:v.evidenceIds,sourceReviewId:d.reusedReviewId||d.id};
 const old=g.fixtures.get(fixture);if(old){stats.duplicateFixtureObservations++;if(ts(old.capturedAt)<ts(proof.capturedAt)||ts(old.capturedAt)===ts(proof.capturedAt)&&old.predictionId.localeCompare(proof.predictionId)<=0)continue;}
 g.fixtures.set(fixture,proof);groups.set(v.id,g);
 }
 if(retained)stats.eligibleSourcePredictions++;else stats.rejectedEligible++;
 }
 const lessons=[...groups.values()].sort((a,b)=>a.id.localeCompare(b.id)).map(g=>{
 const v=[...g.fixtures.values()].sort((a,b)=>ts(a.kickoff)-ts(b.kickoff)||a.fixtureKey.localeCompare(b.fixtureKey));
 const first=v[0],last=v.at(-1);return {id:g.id,trigger:g.trigger,status:'unvalidated_hypothesis',independentFixtures:v.length,firstObservedAt:first.diagnosedAt,lastObservedAt:last.diagnosedAt,examples:v.length<=3?v:[first,...v.slice(-2)],testPlan:{comparison:'same archived pregame feature and selection relationship; chronological baseline vs candidate comparison',requiresFeatureMapping:g.trigger.signalOrigin==='advisory_snapshot'||g.trigger.signalKey!==g.trigger.metricKey,requireComparableControls:true,requireIndependentHoldout:true,minimumDistinctMissFixtures:5,minimumDistinctEvaluationFixtures:20},validation:{status:'not_tested',effect:null},active:false,automaticModelChange:false};
 });
 stats.retainedLessons=lessons.length;stats.eligibleFixtureHypotheses=lessons.reduce((n,x)=>n+x.independentFixtures,0);
 return {version:VERSION,generatedAt:new Date(now).toISOString(),source:'Existing verified diagnosis and settlement archives; latest review only',stats,heldDispositionCounts:statusCounts,lessons,activeModelChanged:false,scope:'Unvalidated transferable hypotheses only; no retrieval or prediction application until later phases'};
}
// Audit current pregame retrieval without any new data fetch.
function retrievalReport(memory,predictions,packets,now=Date.now()){
 const L=require('../ai-core/contextual-lesson-retrieval.js'),T=require('../ai-core/tactical-intelligence.js'),future=new Map(),packetIndex=new Map();
 for(const p of predictions||[]){if(p.kind!=='matchup'||!p.id||!finite(ts(p.capturedAt))||ts(p.capturedAt)>now||!finite(ts(p.kickoff))||ts(p.kickoff)<=now||ts(p.kickoff)>now+7*86400000)continue;
 const k=[p.scope,p.gameId,ts(p.kickoff)].join('|'),old=future.get(k);if(!old||ts(p.capturedAt)<ts(old.capturedAt))future.set(k,p);}
 for(const x of packets||[]){if(!x?.baseline?.id||!finite(ts(x.capturedAt))||ts(x.capturedAt)>now||ts(x.kickoff)<=now)continue;const a=packetIndex.get(x.baseline.id)||[];a.push(x);packetIndex.set(x.baseline.id,a);}
 const scopes={},examples=[],applications=[],applicationStats={evaluated:0,reasoningMatches:0,mappingRequired:0,shadowCandidates:0,actualProductionChanges:0},stats={upcomingForecasts:future.size,validTargets:0,withAdvisoryPacket:0,matchingFixtures:0,matchedLessons:0,forecastOriginMatches:0,advisoryOriginMatches:0};
 for(const p of future.values()){const list=(packetIndex.get(p.id)||[]).filter(x=>T.valid(x,{...p,scope:T.scopeOf(p)},now)&&x.baseline?.id===p.id).sort((a,b)=>ts(b.capturedAt)-ts(a.capturedAt)),packet=list[0]||null,trace=L.retrieve(memory,p,now,packet);
 const original=require('./contextual-validation.cjs').baseline(p),applied=original?L.application(memory,original,now,packet):{reviewQuestions:[],shadow:null};applicationStats.evaluated++;if(applied.reviewQuestions.length){applicationStats.reasoningMatches++;applicationStats.mappingRequired+=Number(applied.status==='reasoning_only_mapping_required');applicationStats.shadowCandidates+=Number(!!applied.shadow);const x={id:L.APPLICATION_VERSION+'|'+p.scope+'|'+p.gameId+'|'+p.kickoff+'|'+(applied.shadow?.lessonId||applied.lessonIds.join(',')),predictionId:p.id,scope:p.scope,gameId:p.gameId,kickoff:p.kickoff,originalCapturedAt:p.capturedAt,memoryGeneratedAt:memory.generatedAt,packetId:packet?.id||null,application:applied};applications.push(x);}
 const s=scopes[p.scope]||={evaluated:0,matching:0,withAdvisoryPacket:0,statuses:{}};s.evaluated++;s.statuses[trace.status]=(s.statuses[trace.status]||0)+1;if(trace.status!=='invalid_target')stats.validTargets++;if(packet){stats.withAdvisoryPacket++;s.withAdvisoryPacket++;}
 if(trace.lessons.length){s.matching++;stats.matchingFixtures++;stats.matchedLessons+=trace.lessons.length;stats.advisoryOriginMatches+=trace.lessons.filter(x=>x.signalOrigin==='advisory_snapshot').length;stats.forecastOriginMatches+=trace.lessons.filter(x=>x.signalOrigin!=='advisory_snapshot').length;if(examples.length<30)examples.push({predictionId:p.id,gameId:p.gameId,kickoff:p.kickoff,capturedAt:p.capturedAt,trace});}
 }
 return {version:L.VERSION,generatedAt:new Date(now).toISOString(),memoryGeneratedAt:memory?.generatedAt||null,stats,scopes,examples,applicationStats,applications,automaticModelChange:false,scope:'Current pregame archive retrieval, distinct from changing a forecast; exact feature origin and model version required.'};
}
module.exports={VERSION,build,featureFor,retrievalReport};
