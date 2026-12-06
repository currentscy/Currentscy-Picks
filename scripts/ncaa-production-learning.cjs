/* Grade independent NCAA production branches, never mix NFL or historical replay. */
'use strict';
const M=require('../ai-core/ncaa-production-learning.js'),shared=require('./nfl-production-learning.cjs'),finite=Number.isFinite,ts=Date.parse;
function grade(p,r,now){
 const x=p?.ncaaLearning;if(p?.scope!=='ncaa'||p.kind!=='matchup'||!x||x.adapter!==M.VERSION||x.gameId!==p.gameId||!finite(ts(p.kickoff))||ts(x.kickoff)!==ts(p.kickoff)||!finite(ts(p.capturedAt))||!finite(ts(x.capturedAt))||ts(x.capturedAt)>ts(p.capturedAt)||ts(p.capturedAt)>=ts(p.kickoff)||!r||r.id!==p.id||!['hit','miss'].includes(r.status)||!finite(ts(r.observedAt))||ts(r.observedAt)<ts(p.kickoff)||ts(r.observedAt)>now||!String(r.source||'').startsWith('https://site.api.espn.com/apis/site/v2/sports/football/college-football/'))return null;
 const away=p.sides?.find(s=>s.side==='away'),home=p.sides?.find(s=>s.side==='home');if(!away||!home||away.id!==x.awayId||home.id!==x.homeId||away.id===home.id||![away.id,home.id].includes(r.actualWinnerId)||!r.actual||![r.actual[away.id],r.actual[home.id]].every(v=>finite(v)&&v>=0)||r.actual[away.id]===r.actual[home.id]||r.actualWinnerId!==(r.actual[away.id]>r.actual[home.id]?away.id:home.id))return null;
 const pair=M.paired(x.input);if(!pair||pair.policy!==x.policy||!M.same(pair.baseline,x.baseline)||!M.same(pair.candidate,x.candidate)||pair.baseline.side!==x.baseline.side||pair.candidate.side!==x.candidate.side||pair.retained!==x.retained)return null;
 const id=z=>z.side==='away'?away.id:home.id,chosen=x.activationId?pair.candidate:pair.baseline,version=x.activationId?M.BASE+'+'+x.policy:M.BASE;
 if(p.modelVersion!==version||p.winnerId!==id(chosen)||!finite(p.rankScore)||Math.abs(p.rankScore-chosen.rankScore)>1e-12||p.projected?.[away.id]!==chosen.awayScore||p.projected?.[home.id]!==chosen.homeScore||(p.winnerId===r.actualWinnerId)!==(r.status==='hit'))return null;
 const error=z=>Math.abs(z.awayScore-r.actual[away.id])+Math.abs(z.homeScore-r.actual[home.id]);
 return {id:p.id,policy:x.policy,group:p.gameId+'|'+p.kickoff,kickoff:ts(p.kickoff),captured:ts(x.capturedAt),observed:ts(r.observedAt),n:1,b:Number(id(pair.baseline)===r.actualWinnerId),c:Number(id(pair.candidate)===r.actualWinnerId),baselineError:error(pair.baseline),candidateError:error(pair.candidate),activationId:x.activationId||null}
}
function next(policy,prior,rows,now){
 const v={...shared.validate(rows,'drive-scoring-frequency-1.05-v1'),productionParity:true},base={policy,multiplier:1.05};
 if(prior?.state==='rolled_back'&&prior.policy===policy)return prior;
 if(prior?.state==='active'&&prior.policy===policy){
 const monitor=shared.metric(rows.filter(x=>x.activationId===prior.activationId&&x.captured>=ts(prior.activatedAt)).sort((a,b)=>b.kickoff-a.kickoff||a.id.localeCompare(b.id)).slice(0,50));
 if(monitor.n>=50&&(monitor.delta<=-.03||monitor.candidateError>monitor.baselineError*1.05))return {...prior,state:'rolled_back',monitor,rolledBackAt:new Date(now).toISOString(),reason:'Paired winner or score-error degradation'};
 if(M.active({schemaVersion:1,adapter:M.VERSION,generatedAt:new Date(now).toISOString(),policies:{[policy]:prior}},policy,now))return {...prior,monitor};return {...base,state:'hold',validation:v,reason:'Invalid prior activation'}
 }
 if(v.eligible)return {...base,state:'active',validation:v,activationId:policy+'|'+new Date(now).toISOString(),activatedAt:new Date(now).toISOString(),monitor:shared.metric([]),reason:'Independent NCAA holdout passed'};
 return {...base,state:'hold',validation:v,reason:'Awaiting genuine NCAA production comparisons'}
}
function report(predictions,results,previous,now){
 const rs=new Map(results.map(r=>[r.id,r])),seen=new Set(),groups={[M.DRIVE]:[],[M.FALLBACK]:[]};
 for(const p of [...predictions].sort((a,b)=>ts(a.capturedAt)-ts(b.capturedAt)||a.id.localeCompare(b.id))){const x=grade(p,rs.get(p.id),now);if(!x||seen.has(x.group))continue;seen.add(x.group);groups[x.policy].push(x)}
 const policies=Object.fromEntries(Object.entries(groups).map(([k,rows])=>[k,next(k,previous?.adapter===M.VERSION?previous.policies?.[k]:null,rows,now)]));
 return {schemaVersion:1,adapter:M.VERSION,generatedAt:new Date(now).toISOString(),policies,activePolicies:Object.keys(policies).filter(k=>policies[k].state==='active'),comparisons:Object.fromEntries(Object.entries(groups).map(([k,x])=>[k,x.length])),note:'Independent NCAA football drive and scoring fallback. Daily Top 5 frozen baseline. CFBD tactical weights, ranking, player props and upsets not validated by this policy.'}
}
module.exports={grade,next,report};
