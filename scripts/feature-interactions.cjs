'use strict';
// Stage 2 Phase 12: matched native ablation effects; research only.
const N=require('./native-ablation.cjs'),G=require('../ai-core/production-learning.js'),
 S=require('../ai-core/soccer-context.js'),T=require('../ai-core/tennis.js'),TF=require('../ai-core/tennis-factor-learning.js'),
 U=require('../ai-core/ufc-factor-learning.js'),F=require('./ncaa-qb-feedback.cjs');
const VERSION='stage2-phase12-v4',finite=Number.isFinite,ts=Date.parse,EPS=1e-9;
const avg=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
const mae=(x,y)=>(Math.abs(x[0]-y[0])+Math.abs(x[1]-y[1]))/2;
const margin=x=>x[0]-x[1];
const validPair=x=>Array.isArray(x)&&x.length===2&&x.every(finite);
function unique(rows){const m=new Map(),bad=new Set();for(const x of rows||[]){if(!x?.id)continue;if(m.has(x.id)&&F.predictionHash(m.get(x.id))!==F.predictionHash(x))bad.add(x.id);else m.set(x.id,x);}for(const k of bad)m.delete(k);return m;}
function pearson(a,b){if(a.length!==b.length||a.length<3||!a.every(finite)||!b.every(finite))return null;const x=avg(a),y=avg(b),da=a.map(v=>v-x),db=b.map(v=>v-y),d=Math.sqrt(da.reduce((s,v)=>s+v*v,0)*db.reduce((s,v)=>s+v*v,0));return d>EPS?Math.max(-1,Math.min(1,da.reduce((s,v,i)=>s+v*db[i],0)/d)):null;}
function summarize(rows){const n=rows.length,j=rows.filter(x=>finite(x.joint)),a=rows.map(x=>x.a),b=rows.map(x=>x.b);return {n,effectCorrelation:pearson(a,b),lossCorrelation:pearson(rows.map(x=>x.la),rows.map(x=>x.lb)),meanEffectA:avg(a),meanEffectB:avg(b),meanLossDeltaA:avg(rows.map(x=>x.la)),meanLossDeltaB:avg(rows.map(x=>x.lb)),bothChanged:rows.filter(x=>Math.abs(x.a)>EPS&&Math.abs(x.b)>EPS).length,jointN:j.length,jointLossDelta:avg(j.map(x=>x.joint)),interactionLoss:avg(j.map(x=>x.joint-x.la-x.lb))};}
// Joint omission candidates are chosen on development only and checked on the same paired observations.
function screenJoint(rows){const j=rows.filter(r=>finite(r.joint)&&finite(r.la)&&finite(r.lb)),n=j.length,versusFull=avg(j.map(r=>r.joint)),versusA=avg(j.map(r=>r.joint-r.la)),versusB=avg(j.map(r=>r.joint-r.lb)),wins=j.filter(r=>r.joint<Math.min(0,r.la,r.lb)-EPS).length,losses=j.filter(r=>r.joint>Math.min(0,r.la,r.lb)+EPS).length;return {n,versusFull,versusA,versusB,wins,losses,passes:n>=20&&versusFull<-EPS&&versusA<-EPS&&versusB<-EPS&&wins>losses};}
function jointReview(dev,hold){const development=screenJoint(dev),holdout=development.passes?screenJoint(hold):null;return {development,holdout,state:!development.passes?'held_development':holdout.passes?'candidate_research_only':'held_independent_validation',productionEligible:false};}
function split(rows){const s=[...rows].sort((a,b)=>a.kick-b.kick||a.cap-b.cap||a.fixture.localeCompare(b.fixture)),i=Math.floor(s.length*.7),dev=s.slice(0,i),cut=dev.length?Math.max(...dev.map(x=>x.observed)):Infinity,hold=s.slice(i).filter(x=>x.cap>cut);return {all:summarize(s),development:summarize(dev),holdout:summarize(hold),excludedOverlap:s.length-dev.length-hold.length,jointReview:jointReview(dev,hold)};}
// Only use counterfactuals frozen by the native scorer before kickoff; never sum single-removal scores.
function footballJoint(p,z,a,b){
 const nfl=p.scope==='nfl',q=nfl?p.scoreIntegrity?.hybrid:p.ncaaOffense;
 const policy=nfl?'nfl-fixed-family-replay-v1':'ncaa-disjoint-marginal-replay-v1';
 if(q?.jointRemovalPolicy!==policy||!Array.isArray(q.jointRemovals)||!validPair(q.combined?.expected)||!validPair(z.base)||q.combined.expected.some((v,i)=>Math.abs(v-z.base[i])>EPS))return null;
 const rows=q.jointRemovals.filter(x=>Array.isArray(x.factors)&&x.factors.length===2&&x.factors.includes(a)&&x.factors.includes(b)&&a!==b);
 if(rows.length!==1)return null;
 const y=nfl?rows[0].without?.expected:rows[0].withoutExpected;
 return validPair(y)&&y.every(v=>v>=0&&v<=150)?y:null;
}
// Phase 13: actual native combined traces, never reconstruct an omitted score by
// summing rounded or single-removal scores. Strict football settlement only.
function footballTriple(p,z,keys){
 const nfl=p.scope==='nfl',q=nfl?p.scoreIntegrity?.hybrid:p.ncaaOffense,policy=nfl?'nfl-fixed-family-triple-v1':'ncaa-disjoint-marginal-triple-v1';
 if(!Array.isArray(keys)||keys.length!==3||new Set(keys).size!==3||q?.tripleRemovalPolicy!==policy||!Array.isArray(q.tripleRemovals)||!validPair(q.combined?.expected)||!validPair(z.base)||q.combined.expected.some((v,i)=>Math.abs(v-z.base[i])>EPS))return null;
 const rows=q.tripleRemovals.filter(x=>Array.isArray(x.factors)&&x.factors.length===3&&keys.every(k=>x.factors.includes(k)));
 if(rows.length!==1)return null;const y=nfl?rows[0].without?.expected:rows[0].withoutExpected;
 return validPair(y)&&y.every(v=>v>=0&&v<=150)?y:null;
}
function combinedFootball(predictions,results,now,competition=[]){
 const V=require('./contextual-validation.cjs'),ps=unique(predictions),rs=unique(results),groups=new Map(),seen=new Set(),coverage={};
 for(const p of [...ps.values()].sort((a,b)=>ts(a.capturedAt)-ts(b.capturedAt)||a.id.localeCompare(b.id))){
  if(!['nfl','ncaa'].includes(p.scope)||!['matchup','tactical_trial'].includes(p.kind)||!finite(ts(p.capturedAt))||ts(p.capturedAt)>=ts(p.kickoff)||ts(p.capturedAt)>now)continue;
  const q=p.scope==='nfl'?p.scoreIntegrity?.hybrid:p.ncaaOffense;if(!q?.tripleRemovals?.length)continue;
  const fixture=JSON.stringify([p.scope,p.gameId,ts(p.kickoff)]),v=coverage[p.scope]||={captured:new Set(),settled:new Set(),verified:new Set()};
  v.captured.add(fixture);const r=rs.get(p.id);if(!r)continue;v.settled.add(fixture);
  const z=N.football(p,r,now);if(!z||p.scope==='nfl'&&!V.strictFinal(p,r,now))continue;
  const full=mae(z.base,z.actual),factors=new Map(z.factors.map(x=>[x.factor,x.without]));
  for(const row of q.tripleRemovals){if(!Array.isArray(row.factors)||row.factors.length!==3||new Set(row.factors).size!==3)continue;const keys=[...row.factors].sort(),triple=footballTriple(p,z,keys);
   const singles=keys.map(k=>factors.get(k)),pairs=[[0,1],[0,2],[1,2]].map(([i,j])=>footballJoint(p,z,keys[i],keys[j]));if(!triple||!singles.every(validPair)||!pairs.every(validPair))continue;
   const cohort=JSON.stringify([p.scope,p.modelVersion,q.tripleRemovalPolicy,keys]),k=cohort+'|'+fixture;if(seen.has(k))continue;seen.add(k);v.verified.add(fixture);
   const x=groups.get(cohort)||{scope:p.scope,modelVersion:p.modelVersion,policy:q.tripleRemovalPolicy,factors:keys,rows:[]};
   x.rows.push({fixture,kick:ts(p.kickoff),cap:ts(p.capturedAt),observed:ts(r.observedAt),full,singles:singles.map(y=>mae(y,z.actual)),pairs:pairs.map(y=>mae(y,z.actual)),triple:mae(triple,z.actual)});groups.set(cohort,x);
  }
 }
 const summary=rows=>({n:rows.length,fullMAE:avg(rows.map(x=>x.full)),tripleMAE:avg(rows.map(x=>x.triple)),delta:avg(rows.map(x=>x.triple-x.full)),wins:rows.filter(x=>x.triple<Math.min(x.full,...x.singles,...x.pairs)-EPS).length,losses:rows.filter(x=>x.triple>Math.min(x.full,...x.singles,...x.pairs)+EPS).length,thirdOrderContrast:avg(rows.map(x=>x.triple-x.pairs.reduce((n,v)=>n+v,0)+x.singles.reduce((n,v)=>n+v,0)-x.full))});
 for(const g of groups.values())competition.push({scope:g.scope,modelVersion:g.modelVersion,proof:g.scope==='nfl'?'exact_final_archived_trace:'+g.policy:'ncaa_exact_archived_trace',metric:'score_mae',factors:g.factors,alternatives:['full',...g.factors.map(k=>'omit:'+k),'omit:'+g.factors.slice(0,2).join('+'),'omit:'+g.factors.filter((_,i)=>i!==1).join('+'),'omit:'+g.factors.slice(1).join('+'),'omit:'+g.factors.join('+')],rows:g.rows.map(r=>({fixture:r.fixture,kick:r.kick,cap:r.cap,observed:r.observed,losses:[r.full,...r.singles,...r.pairs,r.triple]}))});
 const cohorts=[...groups.values()].map(({rows,...g})=>{rows.sort((a,b)=>a.kick-b.kick||a.cap-b.cap);const dev=rows.slice(0,Math.floor(rows.length*.7)),cut=dev.length?Math.max(...dev.map(x=>x.observed)):Infinity,hold=rows.slice(dev.length).filter(x=>x.cap>cut);return {...g,all:summary(rows),development:summary(dev),holdout:summary(hold),excludedOverlap:rows.length-dev.length-hold.length,productionEligible:false};});
 return {version:'stage2-phase13-native-combined-v1',coverage:Object.fromEntries(Object.entries(coverage).map(([k,v])=>[k,Object.fromEntries(Object.entries(v).map(([a,b])=>[a,b.size]))])),cohorts,productionChanged:false};
}
function audit(predictions,results,tennisForecasts=[],tennisOutcomes=[],now=Date.now()){
 const ps=unique(predictions),rs=unique(results),groups=new Map(),seen=new Set(),fixtureSeen=new Set(),coverage={},stats={fixtures:0,metricCohortFixtures:0,pairObservations:0,jointObservations:0,groups:0,productionEligible:0};
 function record(scope,model,proof,metric,fixture,kick,cap,observed,factors,joint,fullLoss){
  if(![kick,cap,observed].every(finite)||cap>=kick||observed<kick||observed>now||typeof model!=='string')return;
  const fs=[...new Map(factors.filter(f=>typeof f.key==='string'&&finite(f.effect)&&finite(f.delta)).map(f=>[f.key,f])).values()].sort((a,b)=>a.key.localeCompare(b.key));if(fs.length<2)return;
  const fid=JSON.stringify([scope,model,proof,metric,fixture]);if(seen.has(fid))return;seen.add(fid);stats.metricCohortFixtures++;const fixtureKey=JSON.stringify([scope,fixture]);if(!fixtureSeen.has(fixtureKey)){fixtureSeen.add(fixtureKey);stats.fixtures++;coverage[scope]=(coverage[scope]||0)+1;}
  for(let i=0;i<fs.length;i++)for(let k=i+1;k<fs.length;k++){const a=fs[i],b=fs[k],key=JSON.stringify([scope,model,proof,metric,a.key,b.key]),g=groups.get(key)||{scope,modelVersion:model,proof,metric,factors:[a.key,b.key],rows:[]};const j=joint?joint(a.key,b.key):null;g.rows.push({fixture,kick,cap,observed,a:a.effect,b:b.effect,la:a.delta,lb:b.delta,fullLoss:finite(fullLoss)?fullLoss:null,joint:finite(j)?j:null});groups.set(key,g);stats.pairObservations++;if(finite(j))stats.jointObservations++;}
 }
 for(const p of [...ps.values()].sort((a,b)=>ts(a.capturedAt)-ts(b.capturedAt)||a.id.localeCompare(b.id))){const r=rs.get(p.id);if(!r||typeof p.scope!=='string'||!['matchup','tactical_trial'].includes(p.kind))continue;const scope=p.scope,sp=scope.split(':')[0],z=G.supported(scope)?N.generic(p,r,now):sp==='soccer'?N.soccer(p,r,now):['nfl','ncaa'].includes(sp)?N.football(p,r,now):null;if(!z||!validPair(z.base)||!validPair(z.actual))continue;
 const loss=mae(z.base,z.actual),fixture=JSON.stringify([p.gameId,ts(p.kickoff)]),factors=z.factors.filter(f=>validPair(f.without)).map(f=>({key:f.factor,effect:margin(f.without)-margin(z.base),delta:mae(f.without,z.actual)-loss}));
 const replay=G.supported(scope)?(a,b)=>{const x=p.productionLearning,m=x.chosen==='candidate'&&!x.retainedForCoverage?1.05:1;return G.predict(x.input,m,[a,b]);}:sp==='soccer'?(a,b)=>{const x=p.soccerContextLearning,override=x.activationId?{[x.factor]:S.weights[x.factor]*x.multiplier}:{};return S.predict(x.input,override,[a,b]);}:null;
 const joint=replay?(a,b)=>{const q=replay(a,b),y=[q?.awayScore,q?.homeScore];return validPair(y)?mae(y,z.actual)-loss:null;}:['nfl','ncaa'].includes(sp)?(a,b)=>{const y=footballJoint(p,z,a,b);return y?mae(y,z.actual)-loss:null;}:null;
 record(scope,p.modelVersion,z.proof+(['nfl','ncaa'].includes(sp)?':'+(p.scoreIntegrity?.hybrid?.jointRemovalPolicy||p.ncaaOffense?.jointRemovalPolicy||'single_only'):''),'score_mae',fixture,ts(p.kickoff),ts(p.capturedAt),ts(r.observedAt),factors,joint,loss);
 if(sp==='soccer'){
  const x=p.soccerContextLearning,rows=S.pairs([p],[r],now),override=x.activationId?{[x.factor]:S.weights[x.factor]*x.multiplier}:{},base=S.predict(x.input,override),keys=['away','home','draw'];
  if(rows.length===1&&base&&keys.every(k=>finite(base[k]))){const probabilityLoss=q=>keys.reduce((n,k)=>n+(q[k]-Number(k===rows[0].actual))**2,0),bl=probabilityLoss(base),fs=z.factors.map(f=>{const q=S.ablate(x.input,f.factor,override);return {key:f.factor,effect:q?q.away-q.home-(base.away-base.home):null,delta:q?probabilityLoss(q)-bl:null};});record(scope,p.modelVersion,z.proof,'three_way_squared_probability_loss',fixture,ts(p.kickoff),ts(p.capturedAt),ts(r.observedAt),fs,(a,b)=>{const q=replay(a,b);return q&&keys.every(k=>finite(q[k]))?probabilityLoss(q)-bl:null;},bl);}
 }
 }
 for(const x of TF.pairs(tennisForecasts,tennisOutcomes,now)){const sign=x.actual===0?1:-1,loss=q=>Math.abs(q)<.08?1:(1-sign*q)**2,base=x.p.score,omit=(...keys)=>T.featureScore(x.features.filter(f=>!keys.includes(f.label))),factors=x.features.map(f=>{const q=omit(f.label);return {key:f.label,effect:q-base,delta:finite(q)?loss(q)-loss(base):null};});record('tennis:'+x.k,x.p.version,'native_frozen_tennis_inputs','signed_margin_loss',String(x.p.matchId),x.kick,x.at,x.observed,factors,(a,b)=>{const q=omit(a,b);return finite(q)?loss(q)-loss(base):null;},loss(base));}
 for(const x of U.pairs([...ps.values()],[...rs.values()],now)){const b=U.baseline(x.input,x.key,x.at);if(!b||x.activationId)continue;const signed=q=>(q.side===0?1:-1)*q.rankScore,loss=q=>(1-(q.side===x.actual?1:-1)*q.rankScore)**2;const factors=b.p.factors.map(f=>{const q=b.model.project(x.input.left,x.input.right,x.at,{researchOmit:f.label}),usable=q&&finite(q.rankScore)&&(x.key==='ufc:career'||q.eligible);return {key:f.label,effect:usable?signed(q)-signed(b.p):-signed(b.p),delta:(usable?loss(q):1)-loss(b.p)};});record(x.key,b.p.version,'native_frozen_ufc_inputs','signed_rank_loss',String(x.id),x.kick,x.at,x.observed,factors,(a,d)=>{const q=b.model.project(x.input.left,x.input.right,x.at,{researchOmit:[a,d]}),usable=q&&finite(q.rankScore)&&(x.key==='ufc:career'||q.eligible);return (usable?loss(q):1)-loss(b.p);},loss(b.p));}
 const cohorts=[...groups.values()].map(({rows,...g})=>({...g,...split(rows),state:'research_only',productionEligible:false})).sort((a,b)=>b.all.n-a.all.n||a.factors.join('|').localeCompare(b.factors.join('|')));stats.groups=cohorts.length;
 const competition=[...groups.values()].map(g=>({scope:g.scope,modelVersion:g.modelVersion,proof:g.proof,metric:g.metric,factors:g.factors,alternatives:['full',...g.factors.map(k=>'omit:'+k),'omit:'+g.factors.join('+')],rows:g.rows.filter(r=>finite(r.joint)&&finite(r.fullLoss)).map(r=>({fixture:r.fixture,kick:r.kick,cap:r.cap,observed:r.observed,losses:[r.fullLoss,r.fullLoss+r.la,r.fullLoss+r.lb,r.fullLoss+r.joint].map(v=>Math.max(0,v))}))}));
 const combined=combinedFootball(predictions,results,now,competition),modelCompetition=require('./combined-model-competition.cjs').audit(competition,now);
 return {version:VERSION,generatedAt:new Date(now).toISOString(),stats,coverage,cohorts,combinedFootball:combined,modelCompetition,productionChanged:false,method:'Same frozen fixture and native model/proof/metric; signed single-removal effect correlation and loss correlation are descriptive, not proof of redundancy. Actual joint removal for eligible generic team, soccer, tennis and UFC scorers; unavailable combinations have null joint metrics. Football new native paired traces are used; legacy single-only traces never fabricate joint replay. NCAA nested overlapping source terms are excluded from joint removal. Fixture counts deduplicate score and probability metric cohorts. Chronological disjoint holdout, no weight activation.'};
}
module.exports={VERSION,pearson,summarize,split,screenJoint,jointReview,footballJoint,footballTriple,combinedFootball,audit};
