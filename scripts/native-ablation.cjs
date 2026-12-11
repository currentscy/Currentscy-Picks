'use strict';
// Actual scorer replay, or frozen native football counterfactual. Research only.
const G=require('../ai-core/production-learning.js'),S=require('../ai-core/soccer-context.js'),T=require('../ai-core/tennis.js'),TF=require('../ai-core/tennis-factor-learning.js'),U=require('../ai-core/ufc-factor-learning.js'),N=require('./ncaa-qb-feedback.cjs'),V=require('./contextual-feature-validation.cjs');
const VERSION='stage2-phase11-v1',finite=Number.isFinite,ts=Date.parse,eq=(a,b)=>finite(a)&&finite(b)&&Math.abs(a-b)<1e-9;
const pair=x=>Array.isArray(x)&&x.length===2&&x.every(v=>finite(v)&&v>=0&&v<=250),same=(a,b)=>pair(a)&&pair(b)&&a.every((v,i)=>eq(v,b[i]));
function unique(rows){const m=new Map(),bad=new Set();for(const x of rows||[]){if(!x?.id)continue;if(m.has(x.id)&&N.predictionHash(m.get(x.id))!==N.predictionHash(x))bad.add(x.id);else m.set(x.id,x);}for(const k of bad)m.delete(k);return m;}
const side=x=>Math.sign(x[0]-x[1]),mae=(x,y)=>(Math.abs(x[0]-y[0])+Math.abs(x[1]-y[1]))/2;
function generic(p,r,now){const x=p.productionLearning,a=p.sides?.find(s=>s.side==='away'),h=p.sides?.find(s=>s.side==='home'),f=V.final(p,r,now);
 if(!f||!G.supported(p.scope)||!a||!h||!x||x.adapter!==G.VERSION||x.policy!==G.POLICY||x.baseVersion!==G.BASE_VERSION||x.scope!==p.scope||x.gameId!==p.gameId||ts(x.kickoff)!==ts(p.kickoff)||!finite(ts(x.capturedAt))||ts(x.capturedAt)>ts(p.capturedAt)||x.awayId!==a.id||x.homeId!==h.id||p.contextualProduction)return null;
 const q=G.paired(x.input),active=x.chosen==='candidate',m=active&&!x.retainedForCoverage?1.05:1,b=q?.[x.chosen];if(!q||!b||!G.same(q.baseline,x.baseline)||!G.same(q.candidate,x.candidate)||q.retainedForCoverage!==x.retainedForCoverage||!!x.activationId!==active||p.modelVersion!==(active?G.BASE_VERSION+'+'+G.POLICY:G.BASE_VERSION)||p.winnerId!==(b.side==='away'?a.id:h.id)||!eq(p.rankScore,b.rankScore)||!same([p.projected?.[a.id],p.projected?.[h.id]],[b.awayScore,b.homeScore]))return null;
 return {proof:f.proof,base:[b.awayScore,b.homeScore],actual:f.actual,factors:G.ABLATION_FACTORS.map(k=>{const z=G.ablate(x.input,k,m);return {factor:k,without:[z.awayScore,z.homeScore]};})};
}
function soccer(p,r,now){const f=V.final(p,r,now),x=p.soccerContextLearning;if(!f||p.contextualProduction||!x)return null;const rows=S.pairs([p],[r],now);if(rows.length!==1)return null;
 const override=x.activationId?{[x.factor]:S.weights[x.factor]*x.multiplier}:{},b=S.predict(x.input,override),loss=q=>['away','home','draw'].reduce((n,k)=>n+(q[k]-Number(k===rows[0].actual))**2,0);
 return {proof:f.proof,base:[b.awayScore,b.homeScore],actual:f.actual,factors:Object.keys(S.weights).map(k=>{const z=S.ablate(x.input,k,override);return {factor:k,without:[z.awayScore,z.homeScore],fullLoss:loss(b),withoutLoss:loss(z),changedProbability:['away','home','draw'].some(s=>!eq(b[s],z[s]))};})};
}
function football(p,r,now){if(p.scope==='ncaa'){const z=N.identity(p,r,now);if(!z)return null;const factors=[];for(const [k,policy] of Object.entries(N.POLICIES)){const f=z.q[k];if(k!=='combinedOffense'&&f?.policy===policy&&f.active===true&&same(f.combinedExpected,z.y)&&pair(f.withoutExpected))factors.push({factor:k,without:f.withoutExpected});}return {proof:'ncaa_exact_archived_trace',base:z.y,actual:z.actual,factors};}
 const f=V.final(p,r,now),h=p.scoreIntegrity?.hybrid,a=p.sides?.find(x=>x.side==='away'),b=p.sides?.find(x=>x.side==='home');if(!f||h?.policy!=='nfl-hybrid-team-v1'||!a||!b||!pair(h.combined?.expected)||p.projected?.[a.id]!==h.combined.away||p.projected?.[b.id]!==h.combined.home)return null;
 return {proof:f.proof+'_archived_trace',base:h.combined.expected,actual:f.actual,factors:(h.factors||[]).filter(t=>['protection','pass','run','situation','turnovers','overall'].includes(t.family)&&pair(t.without?.expected)).map(t=>({factor:t.family,without:t.without.expected}))};
}
function audit(predictions,results,tennisForecasts=[],tennisOutcomes=[],now=Date.now()){
 const ps=unique(predictions),rs=unique(results),groups=new Map(),seen=new Set(),coverage={},stats={teamFixtures:0,individualFixtures:0,featureObservations:0,changedObservations:0,groups:0,productionEligible:0};
 function add(scope,model,proof,fixture,kick,cap,observed,factor,full,without,changed,fullHit,withoutHit,metric,abstained=false){
 const key=[scope,model,proof,metric,factor].join('|'),id=key+'|'+fixture;if(seen.has(id)||![full,without].every(finite))return;seen.add(id);const g=groups.get(key)||{scope,modelVersion:model,proof,metric,factor,rows:[]};g.rows.push({kick,cap,observed,full,without,changed,fullHit,withoutHit,abstained});groups.set(key,g);stats.featureObservations++;stats.changedObservations+=Number(changed);}
 const fixtures=new Set();
 for(const p of [...ps.values()].sort((a,b)=>ts(a.capturedAt)-ts(b.capturedAt)||a.id.localeCompare(b.id))){const r=rs.get(p.id);if(!r||!['matchup','tactical_trial'].includes(p.kind))continue;const scope=p.scope,sp=scope.split(':')[0],key=[scope,p.gameId,ts(p.kickoff)].join('|'),z=G.supported(scope)?generic(p,r,now):sp==='soccer'?soccer(p,r,now):['nfl','ncaa'].includes(sp)?football(p,r,now):null;if(!z?.factors.length)continue;
 if(!fixtures.has(key)){fixtures.add(key);stats.teamFixtures++;coverage[scope]=(coverage[scope]||0)+1;}
 for(const f of z.factors){const y=f.without,b=z.base,actual=z.actual;if(!pair(y)||!pair(b)||!pair(actual))continue;add(scope,p.modelVersion,z.proof,key,ts(p.kickoff),ts(p.capturedAt),ts(r.observedAt),f.factor,mae(b,actual),mae(y,actual),!same(b,y),Number(side(b)===side(actual)),Number(side(y)===side(actual)),'score_mae');
 if(finite(f.fullLoss)&&finite(f.withoutLoss))add(scope,p.modelVersion,z.proof,key,ts(p.kickoff),ts(p.capturedAt),ts(r.observedAt),f.factor,f.fullLoss,f.withoutLoss,f.changedProbability,Number(side(b)===side(actual)),Number(side(y)===side(actual)),'three_way_squared_probability_loss');}}
 for(const x of TF.pairs(tennisForecasts,tennisOutcomes,now)){const scope='tennis:'+x.k,sign=x.actual===0?1:-1;stats.individualFixtures++;coverage[scope]=(coverage[scope]||0)+1;for(const f of x.features){const q=T.featureScore(x.features.filter(y=>y.label!==f.label));if(!finite(q))continue;add(scope,x.p.version,'native_frozen_tennis_inputs',x.p.matchId,x.kick,x.at,x.observed,f.label,(1-sign*x.p.score)**2,Math.abs(q)<.08?1:(1-sign*q)**2,!eq(q,x.p.score),Number(x.side===x.actual),Number(Math.abs(q)>=.08&&(q>0?0:1)===x.actual),'signed_margin_loss',Math.abs(q)<.08);}}
 for(const x of U.pairs([...ps.values()],[...rs.values()],now)){const b=U.baseline(x.input,x.key,x.at);if(!b||x.activationId)continue;const scope=x.key;stats.individualFixtures++;coverage[scope]=(coverage[scope]||0)+1;const loss=q=>(1-(q.side===x.actual?1:-1)*q.rankScore)**2;
 for(const f of b.p.factors){const q=b.model.project(x.input.left,x.input.right,x.at,{researchOmit:f.label});const usable=q&&finite(q.rankScore)&&(scope==='ufc:career'||q.eligible);add(scope,b.p.version,'native_frozen_ufc_inputs',x.id,x.kick,x.at,x.observed,f.label,loss(b.p),usable?loss(q):1,!usable||!eq(q.rankScore,b.p.rankScore)||q.side!==b.p.side,Number(b.p.side===x.actual),Number(!!usable&&q.side===x.actual),'signed_rank_loss',!usable);}}
 function summary(rows){const n=rows.length,avg=k=>n?rows.reduce((s,x)=>s+x[k],0)/n:null;return {n,changed:rows.filter(x=>x.changed).length,withoutAbstentions:rows.filter(x=>x.abstained).length,fullLoss:avg('full'),withoutLoss:avg('without'),nativeContribution:n?avg('without')-avg('full'):null,fullHits:rows.reduce((s,x)=>s+x.fullHit,0),withoutHits:rows.reduce((s,x)=>s+x.withoutHit,0)};}
 const cohorts=[];for(const g of groups.values()){const rows=g.rows.sort((a,b)=>a.kick-b.kick||a.cap-b.cap),train=rows.slice(0,Math.floor(rows.length*.7)),cut=train.length?Math.max(...train.map(x=>x.observed)):Infinity,hold=rows.slice(train.length).filter(x=>x.cap>cut);cohorts.push({...Object.fromEntries(Object.entries(g).filter(([k])=>k!=='rows')),all:summary(rows),development:summary(train),holdout:summary(hold),excludedOverlap:rows.length-train.length-hold.length,productionEligible:false});}
 // A later immutable tactical trial can supply a native trace absent from the first
 // matchup record. Aggregate by fixture, not the first archive row encountered.
 const captureCoverage={},captures=new Map();for(const p of ps.values()){
  const cap=ts(p.capturedAt),kick=ts(p.kickoff);
  if(!['matchup','tactical_trial'].includes(p.kind)||!finite(cap)||!finite(kick)||cap>=kick||cap>now)continue;
  const k=JSON.stringify([p.scope,p.gameId,kick]),q=captures.get(k)||{scope:p.scope,kick,native:false,trace:false,settled:false,verified:false,trial:false};
  const native=!!(p.productionLearning?.input||p.soccerContextLearning?.input||p.scoreIntegrity?.hybrid||p.ncaaOffense?.active||p.ufcFactorLearning?.input||p.individualLearning?.input);
  q.native||=native;q.trace||=!!(p.scoreIntegrity?.hybrid?.jointRemovals?.length||p.ncaaOffense?.jointRemovals?.length);
  q.trial||=p.kind==='tactical_trial';const r=rs.get(p.id);q.settled||=!!r;
  if(native&&r&&['nfl','ncaa'].includes(p.scope))q.verified||=!!football(p,r,now);
  captures.set(k,q);
 }
 for(const x of captures.values()){const q=captureCoverage[x.scope]||={fixtures:0,withNativeInput:0,upcomingWithNativeInput:0,withCombinedTrace:0,withTacticalTrial:0,settledFixtures:0,verifiedFootballFixtures:0,completedWithoutNativeInput:0};
  q.fixtures++;q.withNativeInput+=Number(x.native);q.upcomingWithNativeInput+=Number(x.native&&x.kick>now);q.withCombinedTrace+=Number(x.trace);q.withTacticalTrial+=Number(x.trial);q.settledFixtures+=Number(x.settled);q.verifiedFootballFixtures+=Number(x.verified);q.completedWithoutNativeInput+=Number(x.settled&&!x.native);
 }
 stats.groups=cohorts.length;cohorts.sort((a,b)=>b.all.n-a.all.n||a.factor.localeCompare(b.factor));
 return {version:VERSION,generatedAt:new Date(now).toISOString(),stats,coverage,captureCoverage,cohorts,productionChanged:false,method:'Actual native scorer replay, or immutable native football ablation trace with provenance; one factor omitted, frozen same-game baseline; loss metrics separated, historical research only. No automatic weight updates.'};
}
module.exports={VERSION,audit,generic,soccer,football};
