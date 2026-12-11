/* Matched pregame evidence ablation; no retrospective prediction rewritten. */
'use strict';
const M=require('../ai-core/tennis.js'),C=require('./cito-evidence.cjs'),DAY=86400000;
const brief=p=>({winner:p.winner,score:p.score,coverage:p.coverage,serve:p.features.find(f=>f.label==='Serve and return')?.value??null,players:p.summaries.map(s=>({id:s.id,name:s.name,stats:Object.fromEntries(Object.entries(s.stat).map(([k,v])=>[k,v.n]))}))});
function compare(target,rows,cache,now){
 if(target.completed||target.exceptional||target.stamp<=now)return null;
 const copy=rows.map(r=>({...r,stats:r.stats?.map(x=>({...x}))})),n=C.apply(copy,cache,now),a=M.build(target,rows,now),b=M.build(target,copy,now),base=brief(a),candidate=brief(b);
 if(!n||!candidate.players.some((p,i)=>Object.keys(p.stats).some(k=>p.stats[k]>base.players[i].stats[k])))return null;
 return {id:target.id+'|'+target.stamp+'|'+M.VERSION,matchId:target.id,stamp:target.stamp,ids:target.ids,names:target.names,asOf:new Date(now).toISOString(),version:M.VERSION,base,candidate,changedPick:base.winner!==candidate.winner,changedScore:base.score!==candidate.score,source:'Cito matched history',calibrated:false}
}
function report(prior,comparisons,results,now){
 const map=new Map();for(const r of [...(prior?.comparisons||[]),...comparisons])if(!map.has(r.id)&&Date.parse(r.asOf)<r.stamp&&Date.parse(r.asOf)<=now)map.set(r.id,r);
 const settled=new Map((prior?.settled||[]).map(x=>[x.id,x]));
 for(const r of map.values()){if(settled.has(r.id))continue;const m=results.find(x=>x.id===r.matchId&&x.stamp===r.stamp&&x.completed&&!x.exceptional&&[0,1].includes(x.winner)&&x.ids?.length===2&&r.ids.every((id,i)=>id===x.ids[i]));if(m&&m.stamp+2*DAY<=now)settled.set(r.id,{id:r.id,actual:m.winner,source:m.source,observedAt:new Date(now).toISOString(),base:r.base.winner,candidate:r.candidate.winner});}
 const paired=[...settled.values()].filter(x=>[0,1].includes(x.base)&&[0,1].includes(x.candidate)),newQualified=[...settled.values()].filter(x=>x.base===null&&[0,1].includes(x.candidate)),lost=[...settled.values()].filter(x=>[0,1].includes(x.base)&&x.candidate===null);
 const summary={captured:map.size,settled:settled.size,paired:paired.length,baselineCorrect:paired.filter(x=>x.base===x.actual).length,enhancedCorrect:paired.filter(x=>x.candidate===x.actual).length,newQualified:newQualified.length,newQualifiedCorrect:newQualified.filter(x=>x.candidate===x.actual).length,lostQualification:lost.length,changedPicks:[...map.values()].filter(x=>x.changedPick).length,changedScores:[...map.values()].filter(x=>x.changedScore).length};
 return {schemaVersion:1,observedAt:new Date(now).toISOString(),summary,comparisons:[...map.values()],settled:[...settled.values()],validated:false,method:'Same pre-match snapshot, identical model and results, Cito missing-stat enrichment only. First evidence-bearing comparison frozen per fixture. Scores not probabilities. No automatic weight promotion.'}
}
module.exports={compare,report};
