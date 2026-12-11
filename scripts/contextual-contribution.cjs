'use strict';
// Phase 10: incremental score overlays against the frozen original forecast.
// This is NOT a native model coefficient ablation. No activation here.
const T=require('../ai-core/tactical-intelligence.js'),P=require('./contextual-feature-validation.cjs'),F=require('./ncaa-qb-feedback.cjs'),V=require('./contextual-validation.cjs');
const VERSION='stage2-phase10-v1',ts=Date.parse,finite=Number.isFinite,WEIGHTS=[.25,.5,1],CAP={nba:2,ncaab:2,nfl:1.5,ncaa:1.5,nhl:.15,mlb:.25,soccer:.15};
function pair(p){const a=p.sides?.find(s=>s.side==='away'),h=p.sides?.find(s=>s.side==='home'),b=V.baseline(p),x=[b?.projected?.[a?.id],b?.projected?.[h?.id]];return a&&h&&a.id!==h.id&&x.every(v=>finite(v)&&v>=0&&v<=250)?x:null;}
function candidate(base,edge,scope,weight){const cap=CAP[scope.split(':')[0]];if(!cap||!Array.isArray(base)||base.length!==2||!base.every(v=>finite(v)&&v>=0&&v<=250)||!finite(edge)||Math.abs(edge)>1||!WEIGHTS.includes(weight))return null;
 const d=Math.max(-base[0],Math.min(base[1],cap*edge*weight));return [base[0]+d,base[1]-d];}
function unique(rows){const m=new Map(),bad=new Set();for(const x of rows||[]){if(!x?.id)continue;if(m.has(x.id)&&F.predictionHash(m.get(x.id))!==F.predictionHash(x))bad.add(x.id);else m.set(x.id,x);}for(const k of bad)m.delete(k);return m;}
function snapshot(p,packets,now){const base=pair(p);if(!base||p.kind!=='matchup'||!finite(ts(p.capturedAt))||ts(p.capturedAt)>=ts(p.kickoff)||p.contextualProduction||p.productionLearning?.chosen==='candidate'&&p.productionLearning?.policy==null)return null;
 const list=packets.filter(x=>T.valid(x,p,now)&&x.eventId===p.eventId&&x.baseline?.id===p.id&&x.baseline?.modelVersion===p.modelVersion&&x.baseline?.winnerId===p.winnerId&&ts(x.baseline?.capturedAt)===ts(p.capturedAt)&&ts(x.capturedAt)>=ts(p.capturedAt)&&x.baseline?.projected&&p.sides.every(s=>x.baseline.projected[s.id]===p.projected?.[s.id])).sort((a,b)=>ts(a.capturedAt)-ts(b.capturedAt)||a.id.localeCompare(b.id));
 const x=list[0];if(!x)return null;const metrics=new Map(),conflicts=new Set();for(const m of x.metrics||[]){const v=P.metric(m,p.scope);if(!v)continue;if(metrics.has(v.key)&&metrics.get(v.key).edge!==v.edge)conflicts.add(v.key);else metrics.set(v.key,v);}for(const k of conflicts)metrics.delete(k);
 return {packetId:x.id,captured:ts(x.capturedAt),base,metrics:[...metrics.values()]};}
function summarize(rows,w){const n=rows.length;if(!n)return {n,baselineMAE:null,candidateMAE:null,improvement:null,baselineMarginMAE:null,candidateMarginMAE:null,baselineRoundedMAE:null,candidateRoundedMAE:null,baselineHits:0,candidateHits:0,improved:0,worsened:0,changedWinner:0};
 const avg=fn=>rows.reduce((s,r)=>s+fn(r),0)/n,err=(a,b)=>(Math.abs(a[0]-b[0])+Math.abs(a[1]-b[1]))/2,margin=(a,b)=>Math.abs(a[0]-a[1]-b[0]+b[1]),side=x=>Math.sign(x[0]-x[1]),c=r=>candidate(r.base,r.edge,r.scope,w),be=avg(r=>err(r.base,r.actual)),ce=avg(r=>err(c(r),r.actual));
 return {n,baselineMAE:be,candidateMAE:ce,improvement:be?(be-ce)/be:0,baselineMarginMAE:avg(r=>margin(r.base,r.actual)),candidateMarginMAE:avg(r=>margin(c(r),r.actual)),baselineRoundedMAE:avg(r=>err(r.base.map(Math.round),r.actual)),candidateRoundedMAE:avg(r=>err(c(r).map(Math.round),r.actual)),baselineHits:rows.filter(r=>r.baselineHit).length,candidateHits:rows.filter(r=>side(c(r))===side(r.actual)).length,improved:rows.filter(r=>err(c(r),r.actual)<err(r.base,r.actual)-1e-9).length,worsened:rows.filter(r=>err(c(r),r.actual)>err(r.base,r.actual)+1e-9).length,changedWinner:rows.filter(r=>side(c(r))!==side(r.base)).length};}
function audit(predictions,results,packets,now=Date.now()){
 const ps=unique(predictions),rs=unique(results),pk=unique(packets),by=new Map(),fixtures=new Map(),groups=new Map(),stats={fixtures:0,settledWithFeatures:0,upcomingWithFeatures:0,featureObservations:0,groups:0,developmentQualified:0,holdoutQualified:0,productionEligible:0};
 for(const x of pk.values()){if(!x.baseline?.id)continue;const a=by.get(x.baseline.id)||[];a.push(x);by.set(x.baseline.id,a);}
 for(const p of [...ps.values()].filter(p=>p.kind==='matchup'&&finite(ts(p.capturedAt))&&ts(p.capturedAt)<=now&&ts(p.capturedAt)<ts(p.kickoff)).sort((a,b)=>ts(a.capturedAt)-ts(b.capturedAt)||a.id.localeCompare(b.id))){const k=[p.scope,p.gameId,ts(p.kickoff)].join('|');if(!fixtures.has(k))fixtures.set(k,p);}
 const upcoming=[];for(const p of fixtures.values()){const s=snapshot(p,by.get(p.id)||[],now);if(!s?.metrics.length)continue;stats.fixtures++;
 if(ts(p.kickoff)>now){stats.upcomingWithFeatures++;if(upcoming.length<40)upcoming.push({predictionId:p.id,packetId:s.packetId,scope:p.scope,gameId:p.gameId,kickoff:p.kickoff,featureCount:s.metrics.length});continue;}
 const r=rs.get(p.id),f=P.final(p,r,now);if(!f)continue;const a=p.sides.find(x=>x.side==='away'),h=p.sides.find(x=>x.side==='home'),side=Math.sign(s.base[0]-s.base[1]),pick=side>0?a.id:side<0?h.id:'draw';
 // Only compare baseline score overlays when the archived score direction
 // matches the archived winner; otherwise winner comparisons are misleading.
 if(pick!==p.winnerId)continue;stats.settledWithFeatures++;
 for(const m of s.metrics){const key=[p.scope,p.modelVersion,m.key,f.proof].join('|'),g=groups.get(key)||{scope:p.scope,modelVersion:p.modelVersion,metric:m.key,proof:f.proof,rows:[]};g.rows.push({id:p.id,kick:ts(p.kickoff),cap:s.captured,observed:ts(r.observedAt),scope:p.scope,base:s.base,actual:f.actual,edge:m.edge,baselineHit:r.status==='hit'});groups.set(key,g);stats.featureObservations++;}
 }
 const pass=m=>m.n>=20&&m.improvement>=.02&&m.candidateMarginMAE<=m.baselineMarginMAE+1e-9&&m.candidateRoundedMAE<=m.baselineRoundedMAE+1e-9&&m.candidateHits>=m.baselineHits&&m.improved>m.worsened;
 const cohorts=[];for(const g of groups.values()){const rows=g.rows.sort((a,b)=>a.kick-b.kick||a.id.localeCompare(b.id)),split=Math.floor(rows.length*.7),train=rows.slice(0,split),cut=train.length?Math.max(...train.map(x=>x.observed)):Infinity,hold=rows.slice(split).filter(x=>x.cap>cut),grid=WEIGHTS.map(weight=>({weight,...summarize(train,weight)})),chosen=grid.filter(pass).sort((a,b)=>b.improvement-a.improvement||a.weight-b.weight)[0]||null,validation=chosen?summarize(hold,chosen.weight):null;
 if(chosen)stats.developmentQualified++;const qualified=!!validation&&pass(validation);if(qualified)stats.holdoutQualified++;
 cohorts.push({scope:g.scope,modelVersion:g.modelVersion,metric:g.metric,proof:g.proof,n:rows.length,developmentN:train.length,holdoutN:hold.length,excludedOverlap:rows.length-train.length-hold.length,developmentGrid:grid,chosenWeight:chosen?.weight??null,holdout:validation,state:qualified?'research_candidate_only':chosen?'held_independent_validation':train.length<20?'insufficient_development':'no_development_gain',productionEligible:false});
 }
 stats.groups=cohorts.length;cohorts.sort((a,b)=>b.n-a.n||a.metric.localeCompare(b.metric));
 return {version:VERSION,generatedAt:new Date(now).toISOString(),stats,cohorts,upcoming,weights:WEIGHTS,caps:CAP,productionChanged:false,method:'Incremental advisory feature overlay on identical frozen score pair; total preserved, development-only weight selection, distinct chronological holdout, no winner/rounded score regression. Legacy results research only. Not native coefficient ablation; no production activation.'};
}
module.exports={VERSION,candidate,snapshot,summarize,audit};
