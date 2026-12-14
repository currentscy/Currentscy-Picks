/* Compact tennis learning checkpoints; no raw source history. */
'use strict';
const crypto=require('node:crypto'),fs=require('node:fs'),DAY=86400000;
const VERSION='tennis-learning-checkpoint-v1';
function canonical(x){if(Array.isArray(x))return x.map(canonical);if(x&&typeof x==='object')return Object.fromEntries(Object.keys(x).sort().filter(k=>x[k]!==undefined).map(k=>[k,canonical(x[k])]));return x}
const stable=x=>JSON.stringify(canonical(x));
const digest=x=>crypto.createHash('sha256').update(stable(x)).digest('hex');
const sourceKey=paths=>digest([VERSION,...paths.map(p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'))]);
const unique=rows=>[...new Map(rows.map(x=>[stable(x),x])).entries()].sort((a,b)=>a[0].localeCompare(b[0])).map(x=>x[1]);
function factorKey(pairs,code){return digest([VERSION,code,unique(pairs.map(x=>({id:x.p.matchId,k:x.k,at:x.at,kick:x.kick,observed:x.observed,ids:x.ids,actual:x.actual,side:x.side,score:x.p.score,features:x.features,surface:x.p.target.surface,surfaceInferred:x.p.target.surfaceInferred})))])}
function compact(m){return {id:m.id,stamp:m.stamp,ids:m.ids,winner:m.winner,completed:true,exceptional:!!m.exceptional,...(m.sets?{sets:m.sets}:{}),...(m.bestOf!=null?{bestOf:m.bestOf}:{}),...(m.tournament?{tournament:m.tournament}:{}),...(m.name?{name:m.name}:{}),...(m.providerTour?{providerTour:m.providerTour}:{}),...(m.matchTiebreak?{matchTiebreak:true}:{}),...(m.noAd?{noAd:true}:{}),...(m.format?{format:m.format}:{})}}
function pairedEvidence(captures,results,prior,now,archivedIds=new Set()){
 const by=new Map();
 for(const c of captures||[]){if(!c?.matchId||!Number.isFinite(c.stamp)||c.stamp>=now-2*DAY||!Array.isArray(c.ids)||c.ids.length!==2||new Set(c.ids).size!==2||!Number.isFinite(Date.parse(c.asOf))||Date.parse(c.asOf)>=c.stamp)continue;(by.get(c.matchId)||by.set(c.matchId,[]).get(c.matchId)).push(c)}
 const valid=m=>m?.completed===true&&Number.isFinite(m.stamp)&&Array.isArray(m.ids)&&m.ids.length===2&&new Set(m.ids).size===2&&(m.exceptional||[0,1].includes(m.winner))&&by.get(m.id)?.some(c=>c.stamp===m.stamp&&c.ids.every(id=>m.ids.includes(id)));
 const groups=new Map();
 for(const m of [...(prior?.checkpoint?.proofs||[]),...(results||[])].filter(valid).map(compact))(groups.get(m.id)||groups.set(m.id,[]).get(m.id)).push(m);
 const all=[],proofs=[],excluded=[];
 for(const [id,values] of groups){const rows=unique(values),winners=new Set(rows.filter(m=>!m.exceptional).map(m=>m.ids[m.winner]));
  if(rows.some(m=>m.exceptional)||winners.size!==1){excluded.push(id);proofs.push(...rows);continue}
  const best=rows.slice().sort((a,b)=>Number(!!b.bestOf&&!!b.sets?.[0]?.length)-Number(!!a.bestOf&&!!a.sets?.[0]?.length)||stable(a).localeCompare(stable(b)))[0];
  all.push(best);if(!archivedIds.has(id))proofs.push(best);
 }
 const ids=new Set([...all.map(m=>m.id),...excluded]);
 return {captures:unique((captures||[]).filter(c=>ids.has(c.matchId))),results:unique(all),proofs:unique(proofs),excluded:excluded.sort()};
}
const pairedKey=(e,code)=>digest([VERSION,code,e.captures,e.results,e.excluded]);
function evaluate(prior,key,now,compute,options={}){
 const cp=prior?.checkpoint,at=Date.parse(cp?.evaluatedAt),priorAt=Date.parse(prior?.generatedAt||prior?.observedAt);
 if(cp?.version===VERSION&&cp.key===key&&Number.isFinite(at)&&at<=now&&Number.isFinite(priorAt)&&priorAt<=now&&prior.profiles&&typeof prior.profiles==='object'){
  let policy=prior;
  if(options.refreshFactor&&now-priorAt>=DAY&&Object.values(prior.profiles).some(p=>p.state==='active'))policy={...policy,generatedAt:new Date(now).toISOString()};
  if(Object.values(policy.profiles).some(p=>p.decisionChanged))policy={...policy,profiles:Object.fromEntries(Object.entries(policy.profiles).map(([k,p])=>[k,p.decisionChanged?{...p,decisionChanged:false}:p]))};
  if(options.proofs&&stable(cp.proofs||[])!==stable(options.proofs))policy={...policy,checkpoint:{...cp,proofs:options.proofs}};
  return {policy,reused:true};
 }
 const policy=compute();
 return {policy:{...policy,checkpoint:{version:VERSION,key,evaluatedAt:new Date(now).toISOString(),settled:options.settled??0,...(options.proofs?{proofs:options.proofs}:{})}},reused:false};
}
module.exports={VERSION,digest,sourceKey,factorKey,pairedEvidence,pairedKey,evaluate};
