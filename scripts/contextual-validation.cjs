'use strict';
// Stage 2 phase 6. First-capture prospective trials, exact settlement provenance,
// chronological holdout and continuously expiring score-only policy.
const M=require('./contextual-learning-memory.cjs'),L=require('../ai-core/contextual-lesson-retrieval.js'),F=require('./ncaa-qb-feedback.cjs');
const VERSION='stage2-phase6-v1',ts=Date.parse,finite=Number.isFinite,DAY=86400000;
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b),pair=x=>Array.isArray(x)&&x.length===2&&x.every(v=>finite(v)&&v>=0&&v<=250);
const routes={nba:'basketball/nba',ncaab:'basketball/mens-college-basketball',nfl:'football/nfl',ncaa:'football/college-football',nhl:'hockey/nhl',mlb:'baseball/mlb'};
const supported=new Set(['nba','ncaab','nhl','mlb']);
function strictFinal(p,r,now){
 const z=r?.contextualSettlement,a=p.sides?.find(s=>s.side==='away'),h=p.sides?.find(s=>s.side==='home'),route=routes[p.scope]||(/^soccer:[a-z0-9]+(?:_[a-z0-9]+)*(?:\.[a-z0-9]+(?:_[a-z0-9]+)*)*$/.test(p.scope)?'soccer/'+p.scope.split(':')[1]:null);
 const url='https://site.api.espn.com/apis/site/v2/sports/'+route+'/scoreboard';
 if(!route||!a||!h||a.id===h.id||r?.id!==p.id||z?.version!=='contextual-final-v1'||z.completed!==true||!/^STATUS_FINAL(?:_|$)/.test(z.status||'')||z.eventId!==p.eventId||z.competitionId!==p.gameId||ts(z.kickoff)!==ts(p.kickoff)||z.awayId!==a.id||z.homeId!==h.id||z.predictionHash!==F.predictionHash(p)||!(r.source===url||r.source?.startsWith(url+'?'))||!finite(ts(r.observedAt))||ts(r.observedAt)<ts(p.kickoff)||ts(r.observedAt)>now||!['hit','miss'].includes(r.status))return null;
 if(p.scope.startsWith('soccer:')&&r.regulationVerified!==true)return null;
 const actual=[r.actual?.[a.id],r.actual?.[h.id]];if(Object.keys(r.actual||{}).length!==2||!actual.every(v=>Number.isSafeInteger(v)&&v>=0))return null;
 const winner=actual[0]>actual[1]?a.id:actual[1]>actual[0]?h.id:'draw';if((winner==='draw'&&!p.scope.startsWith('soccer:'))||r.actualOutcome!==winner||(winner==='draw'?r.actualWinnerId!=null:r.actualWinnerId!==winner)||(p.winnerId===winner)!==(r.status==='hit'))return null;
 return actual;
}
function baseline(p){const x=p.contextualProduction;if(!x)return p;const a=x.awayId,h=x.homeId;if(x.version!==VERSION||!pair(x.baselineExpected)||!pair(x.candidateExpected)||p.projected?.[a]!==Math.round(x.candidateExpected[0])||p.projected?.[h]!==Math.round(x.candidateExpected[1]))return null;return {...p,projected:{[a]:x.baselineExpected[0],[h]:x.baselineExpected[1]}};}
function freeze(c,p,memory){
 if(!c?.application?.shadow||!p||c.predictionId!==p.id)return null;
 return {...c,predictionHash:F.predictionHash(p),lessonSnapshot:memory.lessons.find(l=>l.id===c.application.shadow.lessonId)||null};
}
function evaluate(trials,predictions,results,jobs,records,memory,now=Date.now()){
 const index=(rows,key)=>{const m=new Map(),bad=new Set();for(const v of rows){if(!v?.[key])continue;const k=v[key];if(m.has(k)&&F.predictionHash(m.get(k))!==F.predictionHash(v))bad.add(k);else m.set(k,v);}for(const k of bad)m.delete(k);return m;};
 const ps=index(predictions,'id'),rs=index(results,'id'),cs=index(trials,'id'),cache=new Map(),groups=new Map(),seen=new Set();
 const stats={frozenTrials:trials.length,reproducible:0,settled:0,pending:0,unverifiedFinals:0,rejected:trials.length-cs.size,duplicateFixtures:0};
 for(const c of [...cs.values()].sort((a,b)=>ts(a.application?.capturedAt)-ts(b.application?.capturedAt)||a.id.localeCompare(b.id))){
 const p=ps.get(c.predictionId),s=c.application?.shadow,cap=ts(c.application?.capturedAt),mat=ts(c.memoryGeneratedAt),kick=ts(c.kickoff),b=p&&baseline(p);
 if(!p||!b||!s||!finite(cap)||!finite(mat)||!finite(kick)||mat>cap||cap>=kick||cap>now||ts(p.capturedAt)>cap||ts(p.kickoff)!==kick||p.kind!=='matchup'||p.scope!==c.scope||p.gameId!==c.gameId||p.capturedAt!==c.originalCapturedAt||c.predictionHash!==F.predictionHash(p)||!c.lessonSnapshot||c.lessonSnapshot.id!==s.lessonId){stats.rejected++;continue;}
 if(!cache.has(mat))cache.set(mat,M.build(jobs,records,mat));
 const original=cache.get(mat),lesson=original.lessons.find(x=>x.id===s.lessonId);
 if(!lesson||!equal(lesson,c.lessonSnapshot)||lesson.independentFixtures<5||lesson.testPlan.requiresFeatureMapping){stats.rejected++;continue;}
 const replay=L.application(original,b,cap);if(!equal(replay.shadow,s)||replay.status!=='shadow_candidate'||!pair(s.baselineExpected)||!pair(s.candidateExpected)){stats.rejected++;continue;}
 const key=[c.scope,p.modelVersion,s.lessonId,p.gameId,kick].join('|');if(seen.has(key)){stats.duplicateFixtures++;continue;}seen.add(key);stats.reproducible++;
 const groupKey=[p.scope,p.modelVersion,s.lessonId].join('|'),g=groups.get(groupKey)||{scope:p.scope,modelVersion:p.modelVersion,lessonId:s.lessonId,rows:[],pending:0,unverified:0};groups.set(groupKey,g);
 if(kick>now){g.pending++;stats.pending++;continue;}
 const r=rs.get(p.id),actual=strictFinal(p,r,now);if(!actual){g.unverified++;stats.unverifiedFinals++;continue;}
 const error=x=>(Math.abs(x[0]-actual[0])+Math.abs(x[1]-actual[1]))/2,margin=x=>Math.abs(x[0]-x[1]-actual[0]+actual[1]);g.rows.push({id:c.id,gameId:p.gameId,kick,cap,observed:ts(r.observedAt),base:error(s.baselineExpected),candidate:error(s.candidateExpected),baseMargin:margin(s.baselineExpected),candidateMargin:margin(s.candidateExpected),baseRounded:error(s.baselineExpected.map(Math.round)),candidateRounded:error(s.candidateExpected.map(Math.round)),parity:supported.has(p.scope)&&p.productionLearning?.chosen!=='candidate'&&!p.ncaaOffense&&!p.scoreIntegrity&&!p.scoreChallenger&&!p.scoreChallenger453&&!p.scorePilot&&((s.candidateExpected[0]>s.candidateExpected[1])===(Math.round(s.candidateExpected[0])>Math.round(s.candidateExpected[1])))&&Math.round(s.candidateExpected[0])!==Math.round(s.candidateExpected[1])});stats.settled++;
 }
 const metrics=rows=>{const n=rows.length;if(!n)return {n:0,baselineMAE:null,candidateMAE:null,relativeImprovement:null,baselineMarginMAE:null,candidateMarginMAE:null,baselineRoundedMAE:null,candidateRoundedMAE:null,parity:false,wins:0,losses:0};const avg=k=>rows.reduce((a,x)=>a+x[k],0)/n,b=avg('base'),c=avg('candidate');return {n,baselineMAE:b,candidateMAE:c,relativeImprovement:b>0?(b-c)/b:0,baselineMarginMAE:avg('baseMargin'),candidateMarginMAE:avg('candidateMargin'),baselineRoundedMAE:avg('baseRounded'),candidateRoundedMAE:avg('candidateRounded'),parity:rows.every(x=>x.parity),wins:rows.filter(x=>x.candidate<x.base-1e-9).length,losses:rows.filter(x=>x.candidate>x.base+1e-9).length};};
 const pass=m=>m.n>=20&&m.relativeImprovement>=.02&&m.candidateMarginMAE<=m.baselineMarginMAE+1e-9&&m.wins>m.losses&&m.candidateRoundedMAE<=m.baselineRoundedMAE+1e-9&&m.parity;
 const entries={},report=[];
 for(const g of groups.values()){
 const rows=g.rows.sort((a,b)=>a.kick-b.kick||a.id.localeCompare(b.id)),train=rows.slice(0,20),trainEnd=train.length===20?Math.max(...train.map(x=>x.observed)):Infinity,hold=rows.slice(20).filter(x=>x.cap>trainEnd).slice(0,20),holdEnd=hold.length===20?Math.max(...hold.map(x=>x.observed)):Infinity,monitor=rows.filter(x=>x.cap>holdEnd).slice(-20);
 const training=metrics(train),holdout=metrics(hold),monitoring=metrics(monitor),l=memory.lessons.find(x=>x.id===g.lessonId),mapping=!!l&&l.independentFixtures>=5&&!l.testPlan.requiresFeatureMapping&&l.trigger.signalOrigin==='archived_forecast_factor',scopeSupported=supported.has(g.scope);
 // Any mature unverified result blocks promotion; a recent unsettled result
 // is not silently treated as success. No retraining on the holdout.
 const rollback=monitoring.n>=10&&(monitoring.relativeImprovement<0||monitoring.candidateMarginMAE>monitoring.baselineMarginMAE+1e-9||monitoring.candidateRoundedMAE>monitoring.baselineRoundedMAE+1e-9);
 const qualified=mapping&&scopeSupported&&pass(training)&&pass(holdout)&&!rollback&&g.unverified===0;
 const state=rollback?'suspended_regression':!mapping?'held_feature_mapping':!scopeSupported?'held_adapter_parity':g.unverified?'held_unverified_finals':qualified?'active_score_only':holdout.n<20||training.n<20?'awaiting_independent_samples':'held_no_improvement';
 const x={scope:g.scope,modelVersion:g.modelVersion,lessonId:g.lessonId,state,training,holdout,monitoring,pending:g.pending,unverified:g.unverified,sourceMissFixtures:l?.independentFixtures||0,validationEndedAt:finite(holdEnd)?new Date(holdEnd).toISOString():null};
 report.push(x);if(qualified)entries[[g.scope,g.modelVersion,g.lessonId].join('|')]={...x,policy:'contextual-margin-shrink-5pct-v1',scoreOnly:true};
 }
 for(const l of memory.lessons){if(report.some(x=>x.lessonId===l.id))continue;report.push({scope:l.trigger.scope,modelVersion:l.trigger.modelVersion,lessonId:l.id,state:l.testPlan.requiresFeatureMapping?'held_feature_mapping':l.independentFixtures<5?'awaiting_source_misses':'awaiting_independent_samples',sourceMissFixtures:l.independentFixtures,training:metrics([]),holdout:metrics([]),monitoring:metrics([]),pending:0,unverified:0,validationEndedAt:null});}
 return {version:VERSION,generatedAt:new Date(now).toISOString(),expiresAt:new Date(now+48*3600000).toISOString(),stats,lessons:report,entries,activePolicies:Object.keys(entries).length,source:'Exact archived ESPN finals; chronological disjoint fixture cohorts, not independent provider verification',thresholds:{sourceMisses:5,training:20,holdout:20,relativeMAEImprovement:.02,monitorMinimum:10},productionScope:'Score-only generic team adapters; probability and winner unchanged; NFL/NCAA/soccer specialized score parity not certified'};
}
module.exports={VERSION,strictFinal,baseline,freeze,evaluate};
