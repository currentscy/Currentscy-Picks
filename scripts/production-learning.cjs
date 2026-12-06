/* Chronological, paired production validation and automatic, latched rollback. */
'use strict';
const M=require('../ai-core/production-learning.js'),finite=Number.isFinite,ts=Date.parse;
function grade(p,r,now){
 const x=p.productionLearning;if(!x||p.kind!=='matchup'||!M.supported(p.scope)||x.adapter!==M.VERSION||x.policy!==M.POLICY||x.baseVersion!==M.BASE_VERSION||x.scope!==p.scope||x.gameId!==p.gameId||ts(x.kickoff)!==ts(p.kickoff)||!finite(ts(x.capturedAt))||!finite(ts(p.capturedAt))||!finite(ts(p.kickoff))||!finite(p.rankScore)||ts(x.capturedAt)>ts(p.capturedAt)||ts(p.capturedAt)>=ts(p.kickoff)||!r||r.id!==p.id||!['hit','miss'].includes(r.status)||!finite(ts(r.observedAt))||ts(r.observedAt)<ts(p.kickoff)||ts(r.observedAt)>now)return null;
 const routes={nba:'basketball/nba',ncaab:'basketball/mens-college-basketball',nhl:'hockey/nhl',mlb:'baseball/mlb'};if(!String(r.source||'').startsWith('https://site.api.espn.com/apis/site/v2/sports/'+routes[p.scope]+'/'))return null;
 const sides=p.sides||[],away=sides.find(s=>s.side==='away'),home=sides.find(s=>s.side==='home');if(!away||!home||away.id!==x.awayId||home.id!==x.homeId||away.id===home.id)return null;
 if(!r.actual||![r.actual[away.id],r.actual[home.id]].every(v=>finite(v)&&v>=0)||r.actual[away.id]===r.actual[home.id]||r.actualWinnerId!==(r.actual[away.id]>r.actual[home.id]?away.id:home.id))return null;
 const pair=M.paired(x.input);if(!pair||!M.same(pair.baseline,x.baseline)||!M.same(pair.candidate,x.candidate)||pair.baseline.side!==x.baseline.side||pair.candidate.side!==x.candidate.side||pair.retainedForCoverage!==x.retainedForCoverage)return null;
 const id=s=>s==='away'?away.id:home.id,baseline=id(pair.baseline.side),candidate=id(pair.candidate.side),chosen=x.chosen==='candidate'?candidate:x.chosen==='baseline'?baseline:null;
 if(!chosen||p.winnerId!==chosen||p.modelVersion!==(x.chosen==='candidate'?M.BASE_VERSION+'+'+M.POLICY:M.BASE_VERSION)||x.chosen==='candidate'&&!x.activationId||x.chosen==='baseline'&&x.activationId||!sides.some(s=>s.id===r.actualWinnerId)||(chosen===r.actualWinnerId)!==(r.status==='hit'))return null;
 if(!p.projected||p.projected[away.id]!==pair[x.chosen].awayScore||p.projected[home.id]!==pair[x.chosen].homeScore||Math.abs(p.rankScore-pair[x.chosen].rankScore)>1e-12)return null;
 return {id:p.id,scope:p.scope,gameId:p.gameId,kickoff:ts(p.kickoff),captured:ts(x.capturedAt),observed:ts(r.observedAt),baselineHit:baseline===r.actualWinnerId,candidateHit:candidate===r.actualWinnerId,changed:baseline!==candidate,activationId:x.activationId||null}
}
function metrics(rows){const n=rows.length,b=rows.filter(x=>x.baselineHit).length,c=rows.filter(x=>x.candidateHit).length;return {n,baselineHits:b,candidateHits:c,changed:rows.filter(x=>x.changed).length,delta:n?(c-b)/n:null}}
function validate(rows){
 // Freeze the first independent chronological split; do not keep searching holdout windows for a pass.
 const sorted=rows.filter(x=>!x.activationId).sort((a,b)=>a.kickoff-b.kickoff||a.id.localeCompare(b.id)),first=sorted.slice(0,100),ready=first.length===100?Math.max(...first.map(x=>x.observed)):Infinity;
 const train=first,hold=sorted.filter(x=>x.captured>ready&&x.kickoff>ready).slice(0,50),tm=metrics(train),hm=metrics(hold);
 return {train:train.length,holdout:hold.length,trainingDelta:tm.delta,delta:hm.delta,trainMetrics:tm,holdoutMetrics:hm,equalCoverage:true,productionParity:true,lastResultAt:hold.length?new Date(Math.max(...hold.map(x=>x.observed))).toISOString():null,eligible:train.length===100&&hold.length===50&&tm.delta>0&&hm.delta>=.05,trainIds:train.map(x=>x.id),holdoutIds:hold.map(x=>x.id)}
}
function nextState(scope,prior,rows,now){
 const v=validate(rows),base={policy:M.POLICY,baseVersion:M.BASE_VERSION,multiplier:1.05};
 if(prior?.state==='rolled_back')return {...prior,validation:prior.validation,monitor:prior.monitor};
 if(prior?.state==='active'&&prior.policy===M.POLICY&&prior.baseVersion===M.BASE_VERSION){
 const after=rows.filter(x=>x.activationId===prior.activationId&&x.captured>=ts(prior.activatedAt)).sort((a,b)=>a.kickoff-b.kickoff||a.id.localeCompare(b.id)),monitor=metrics(after.slice(-50));
 if(monitor.n>=50&&monitor.delta<=-.03)return {...prior,state:'rolled_back',rolledBackAt:new Date(now).toISOString(),monitor,reason:'Candidate lost at least 3 percentage points against paired baseline over 50 production games'};
 // A corrupt or incomplete prior activation is not renewed.
 if(!M.activation({schemaVersion:1,adapter:M.VERSION,generatedAt:new Date(now).toISOString(),scopes:{[scope]:prior}},scope,now))return {...base,state:'hold',validation:v,reason:'Prior activation failed integrity checks'};
 return {...prior,monitor};
 }
 if(v.eligible)return {...base,state:'active',activationId:M.POLICY+'|'+scope+'|'+new Date(now).toISOString(),activatedAt:new Date(now).toISOString(),validation:v,monitor:metrics([]),reason:'100 training and 50 untouched prospective paired games; >=5 percentage point holdout improvement'};
 return {...base,state:'hold',validation:v,reason:'Awaiting independent chronological sample and measured improvement'};
}
function evaluate(predictions,results,previous,now){
 const by=new Map(results.map(r=>[r.id,r])),groups={},seen=new Set(),scopes={};
 for(const p of [...predictions].sort((a,b)=>ts(a.capturedAt)-ts(b.capturedAt)||a.id.localeCompare(b.id))){const row=grade(p,by.get(p.id),now);if(!row)continue;const key=row.scope+'|'+row.gameId+'|'+row.kickoff;if(seen.has(key))continue;seen.add(key);(groups[row.scope]||=[]).push(row)}
 for(const scope of M.sports)scopes[scope]=nextState(scope,previous?.adapter===M.VERSION?previous.scopes?.[scope]:null,groups[scope]||[],now);
 return {schemaVersion:1,adapter:M.VERSION,generatedAt:new Date(now).toISOString(),scopes,activeScopes:Object.keys(scopes).filter(s=>scopes[s].state==='active'),unsupported:['nfl','ncaa','soccer','tennis','ufc','player_leg','upset'],note:'Exact production scoring adapter only. Winner matchup audit, not parlay or top-board selection accuracy. No historical replay or AI hypotheses used as prospective results.'}
}
module.exports={grade,metrics,validate,nextState,evaluate};
