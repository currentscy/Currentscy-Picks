/* Separate score-matchup and full-week ranking validation. */
'use strict';
const M=require('../ai-core/nfl-production-learning.js'),finite=Number.isFinite,ts=Date.parse;
function verifiedTrace(g,x){if(!x||x.adapter!==M.VERSION||x.gameId!==String(g.id)||ts(x.kickoff)!==ts(g.date)||!finite(ts(x.capturedAt))||ts(x.capturedAt)>=ts(g.date))return null;const pair=M.evaluate(g,x.input,ts(x.capturedAt));if(!pair||!M.same(x.baseline,M.slim(pair.base))||!M.same(x.score,M.slim(pair.score))||!M.same(x.rank,M.slim(pair.rank))||x.driveSupported!==pair.driveSupported||x.rankSupported!==pair.rankSupported)return null;return pair}
function outcome(p,r,now){if(!p||!r||r.id!==p.id||!['hit','miss'].includes(r.status)||!finite(ts(r.observedAt))||ts(r.observedAt)<ts(p.kickoff)||ts(r.observedAt)>now||!String(r.source||'').startsWith('https://site.api.espn.com/')||!p.sides?.some(s=>s.id===r.actualWinnerId)||(p.winnerId===r.actualWinnerId)!==(r.status==='hit'))return null;return r.actualWinnerId}
function game(p){return {id:p.gameId,date:p.kickoff,competitors:p.sides.map(s=>({homeAway:s.side,team:{id:s.id,displayName:s.name}}))}}
function gradeScore(p,r,now){const x=p.nflLearning,actual=outcome(p,r,now);if(p.scope!=='nfl'||p.kind!=='matchup'||!actual||!x?.driveSupported||ts(x.capturedAt)>ts(p.capturedAt)||ts(p.capturedAt)>=ts(p.kickoff)||!verifiedTrace(game(p),x))return null;
 const chosen=x.scoreActivationId?x.score:x.baseline,version=x.scoreActivationId?M.BASE+'+'+M.SCORE:M.BASE,a=p.sides.find(s=>s.side==='away'),h=p.sides.find(s=>s.side==='home');
 if(!a||!h||p.modelVersion!==version||p.winnerId!==chosen.winnerId||p.projected?.[a.id]!==chosen.awayScore||p.projected?.[h.id]!==chosen.homeScore||Math.abs(p.rankScore-chosen.rankScore)>1e-12||!r.actual||![r.actual[a.id],r.actual[h.id]].every(finite))return null;
 const error=y=>Math.abs(y.awayScore-r.actual[a.id])+Math.abs(y.homeScore-r.actual[h.id]);
 return {id:p.id,group:p.gameId+'|'+p.kickoff,kickoff:ts(p.kickoff),captured:ts(x.capturedAt),observed:ts(r.observedAt),n:1,b:Number(x.baseline.winnerId===actual),c:Number(x.score.winnerId===actual),baselineError:error(x.baseline),candidateError:error(x.score),activationId:x.scoreActivationId||null}
}
function freezeWeek(cohort,forecasts,now){const games=cohort?.slate||[];if(!cohort?.weekKey||!games.length||games.some(g=>!finite(ts(g.date))||ts(g.date)<=now||g.completed||/cancel|postpon|abandon|suspend|final/i.test(g.status||'')))return null;
 const rows=[];for(const g of games){const p=forecasts[g.id],x=p?.nflLearning;if(!x||ts(x.capturedAt)>now||!verifiedTrace(g,x))return null;rows.push({gameId:String(g.id),kickoff:g.date,game:g,trace:x,baseline:x.baseline,rank:x.rank})}
 const base=M.rankSelection(rows,'baseline'),candidate=M.rankSelection(rows,'rank');if(!base.length||base.length!==candidate.length)return null;
 const ids=new Set(rows.map(x=>x.trace.rankActivationId).filter(Boolean));if(ids.size>1)return null;
 return {id:M.RANK+'|'+cohort.weekKey,weekKey:cohort.weekKey,capturedAt:new Date(now).toISOString(),firstKickoff:Math.min(...rows.map(x=>ts(x.kickoff))),rows,baseline:base,candidate,activationId:[...ids][0]||null}
}
function gradeWeek(w,predictions,results,now){
 if(!w?.rows?.length||w.id!==M.RANK+'|'+w.weekKey||!finite(ts(w.capturedAt))||w.firstKickoff!==Math.min(...w.rows.map(x=>ts(x.kickoff)))||ts(w.capturedAt)>=w.firstKickoff||new Set(w.rows.map(x=>x.gameId)).size!==w.rows.length)return null;
 for(const x of w.rows)if(x.gameId!==String(x.game.id)||ts(x.kickoff)!==ts(x.game.date)||ts(x.trace.capturedAt)>ts(w.capturedAt)||!verifiedTrace(x.game,x.trace)||!M.same(x.baseline,x.trace.baseline)||!M.same(x.rank,x.trace.rank))return null;
 const base=M.rankSelection(w.rows,'baseline'),candidate=M.rankSelection(w.rows,'rank');if(JSON.stringify(base)!==JSON.stringify(w.baseline)||JSON.stringify(candidate)!==JSON.stringify(w.candidate)||!base.length||base.length!==candidate.length)return null;
 const selected=new Set([...base,...candidate]),actual=new Map(),observed=[];
 for(const x of w.rows.filter(x=>selected.has(x.gameId))){
 const sides=x.game.competitors.map(t=>String(t.team?.id)).sort().join('|'),p=predictions.filter(p=>p.scope==='nfl'&&p.kind==='matchup'&&p.gameId===x.gameId&&ts(p.kickoff)===ts(x.kickoff)&&p.sides.map(t=>t.id).sort().join('|')===sides).sort((a,b)=>ts(a.capturedAt)-ts(b.capturedAt))[0],r=results.get(p?.id),winner=outcome(p,r,now);if(!winner)return null;actual.set(x.gameId,winner);observed.push(ts(r.observedAt))}
 const hits=(ids,field)=>ids.reduce((n,id)=>n+Number(w.rows.find(x=>x.gameId===id)[field].winnerId===actual.get(id)),0);
 return {id:w.id,group:w.weekKey,kickoff:w.firstKickoff,captured:ts(w.capturedAt),observed:Math.max(...observed),n:base.length,b:hits(base,'baseline'),c:hits(candidate,'rank'),activationId:w.activationId||null}
}
function metric(rows){const n=rows.reduce((s,x)=>s+x.n,0),b=rows.reduce((s,x)=>s+x.b,0),c=rows.reduce((s,x)=>s+x.c,0);return {n,baselineHits:b,candidateHits:c,delta:n?(c-b)/n:null,baselineError:rows.reduce((s,x)=>s+(x.baselineError||0),0),candidateError:rows.reduce((s,x)=>s+(x.candidateError||0),0)}}
function prefix(rows,min){let n=0,i=0;for(;i<rows.length&&n<min;i++)n+=rows[i].n;return rows.slice(0,i)}
function validate(rows,policy){const sorted=rows.filter(x=>!x.activationId).sort((a,b)=>a.kickoff-b.kickoff||a.id.localeCompare(b.id)),train=prefix(sorted,100),tm=metric(train),ready=tm.n>=100?Math.max(...train.map(x=>x.observed)):Infinity,hold=prefix(sorted.filter(x=>x.captured>ready&&x.kickoff>ready),50),hm=metric(hold);
 return {train:tm.n,holdout:hm.n,trainingDelta:tm.delta,delta:hm.delta,equalCoverage:true,trainMetrics:tm,holdoutMetrics:hm,trainIds:train.map(x=>x.id),holdoutIds:hold.map(x=>x.id),lastResultAt:hold.length?new Date(Math.max(...hold.map(x=>x.observed))).toISOString():null,eligible:tm.n>=100&&hm.n>=50&&tm.delta>0&&hm.delta>=.05&&(policy!==M.SCORE||hm.candidateError<=hm.baselineError)}
}
function next(policy,prior,rows,now){const v=validate(rows,policy),common={policy,multiplier:1.05};
 if(prior?.state==='rolled_back')return prior;
 if(prior?.state==='active'){const after=rows.filter(x=>x.activationId===prior.activationId&&x.captured>=ts(prior.activatedAt)).sort((a,b)=>b.kickoff-a.kickoff),monitor=metric(prefix(after,50));if(monitor.n>=50&&(monitor.delta<=-.03||policy===M.SCORE&&monitor.candidateError>monitor.baselineError*1.05))return {...prior,state:'rolled_back',monitor,rolledBackAt:new Date(now).toISOString(),reason:'Paired performance deterioration'};if(M.configActive({schemaVersion:1,adapter:M.VERSION,generatedAt:new Date(now).toISOString(),policies:{[policy]:prior}},policy,now))return {...prior,monitor};return {...common,state:'hold',validation:v,reason:'Invalid prior activation'}}
 return v.eligible?{...common,state:'active',validation:v,activationId:policy+'|'+new Date(now).toISOString(),activatedAt:new Date(now).toISOString(),monitor:metric([]),reason:'Independent holdout passed'}:{...common,state:'hold',validation:v,reason:'Insufficient independent performance evidence'}
}
function report(predictions,results,weeks,previous,now){const rs=new Map(results.map(r=>[r.id,r])),seen=new Set(),scores=[];for(const p of [...predictions].sort((a,b)=>ts(a.capturedAt)-ts(b.capturedAt))){const x=gradeScore(p,rs.get(p.id),now);if(x&&!seen.has(x.group)){scores.push(x);seen.add(x.group)}}const ranks=[],seenWeeks=new Set();for(const w of [...weeks].sort((a,b)=>ts(a.capturedAt)-ts(b.capturedAt))){if(seenWeeks.has(w.weekKey))continue;seenWeeks.add(w.weekKey);const x=gradeWeek(w,predictions,rs,now);if(x)ranks.push(x)}
 const policies={[M.SCORE]:next(M.SCORE,previous?.policies?.[M.SCORE],scores,now),[M.RANK]:next(M.RANK,previous?.policies?.[M.RANK],ranks,now)};return {schemaVersion:1,adapter:M.VERSION,generatedAt:new Date(now).toISOString(),policies,scoreComparisons:scores.length,weeklyCaptures:weeks.length,settledWeeks:ranks.length,activePolicies:Object.keys(policies).filter(k=>policies[k].state==='active'),note:'Drive score winner and full-week equal-count ranking are separately validated; coaching and defender-specific unverified features not learned.'}
}
module.exports={verifiedTrace,gradeScore,freezeWeek,gradeWeek,metric,validate,next,report};
