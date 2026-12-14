/* Default-on format integration, with paired prospective evidence required to reverse it. */
'use strict';
const F=require('./tennis-format.js'),M=require('./tennis.js'),VERSION='tennis-format-policy-v1',DAY=86400000;
const Learning=require('./paired-model-learning.js');
const key=c=>[c.matchId?.split(':')[0],c.evidence?.rules?.key,c.method].join('|');
const pTail=(wins,n)=>{let term=2**(-n),sum=0;for(let k=0;k<=n;k++){if(k>=wins)sum+=term;term*= (n-k)/(k+1)}return sum};
function report(captures,results,prior,now){
 const finals=new Map(),bad=new Set(),groups={},profiles={};
 for(const m of results||[]){if(!m?.id||m.stamp>=now-2*DAY||!F.result(m))continue;const old=finals.get(m.id);if(old&&(old.stamp!==m.stamp||old.ids[old.winner]!==m.ids[m.winner]))bad.add(m.id);else finals.set(m.id,m)}
 const seen=new Set();
 for(const c of [...(captures||[])].sort((a,b)=>Date.parse(a.asOf)-Date.parse(b.asOf))){const m=finals.get(c.matchId),at=Date.parse(c.asOf);if(!m||bad.has(m.id)||seen.has(m.id)||c.version!==F.VERSION||!Number.isFinite(at)||at>=m.stamp||c.stamp!==m.stamp||c.ids?.length!==2||new Set(c.ids).size!==2||!c.ids.every(x=>m.ids.includes(x))||F.rules(m)?.key!==c.evidence?.rules?.key||![0,1].includes(c.winner)||![0,1].includes(c.baselineWinner))continue;
  seen.add(m.id);const actual=c.ids.indexOf(m.ids[m.winner]),k=key(c);(groups[k]??=[]).push({stamp:m.stamp,at,settled:m.stamp+2*DAY,id:m.id,newHit:Number(c.winner===actual),oldHit:Number(c.baselineWinner===actual)});
 }
 for(const k of new Set([...Object.keys(groups),...Object.keys(prior?.profiles||{})])){
  profiles[k]=Learning.decide(groups[k]||[],prior?.version===VERSION?prior.profiles?.[k]:null,now,{candidate:'format'});
 }
 return {version:VERSION,observedAt:new Date(now).toISOString(),profiles,default:'format',rules:Learning.RULES,calibrated:false};
}
function apply(base,c,policy,now){
 if(!base||!c||c.version!==F.VERSION||c.matchId!==base.matchId||c.stamp!==base.target?.stamp||c.stamp<=now||Date.parse(c.asOf)>now||Date.parse(c.asOf)>=c.stamp||!c.ids?.every((v,i)=>v===base.target.ids[i])||![0,1].includes(c.winner)||!Number.isFinite(c.score)||Math.abs(c.score)<.08||!Array.isArray(c.simulation?.distribution))return base;
 const k=key(c);if(policy?.version===VERSION&&Date.parse(policy.observedAt)<=now&&policy.profiles?.[k]?.state==='baseline')return base;
 const bestOf=c.evidence.rules.bestOf,need=(bestOf+1)/2,dist=c.simulation.distribution,chosen=dist.filter(x=>Number(x.score.split('–')[c.winner])===need).sort((a,b)=>b.mass-a.mass)[0];
 if(!chosen)return base;
 const scoreParts=chosen.score.split('–').map(Number),sets=Array(bestOf).fill(null);
 // A straight-set score determines each played set; other exact paths are not inferred.
 if(scoreParts[1-c.winner]===0)for(let i=0;i<need;i++)sets[i]=c.winner;
 const version=M.VERSION+'+'+F.VERSION;
 return {...base,version,forecastId:base.matchId+'|'+version,asOf:c.asOf,winner:c.winner,score:c.score,projected:chosen.score,sets,setScores:Array(bestOf).fill(null),simulation:dist.map(x=>({score:x.score,relativeMass:x.mass})),calibrated:false,formatProduction:{policy:VERSION,profile:k,method:c.method,rules:c.evidence.rules,baseline:{winner:base.winner,score:base.score,projected:base.projected},decision:'default-on unless verified paired evidence reverses it',evidence:c.evidence,conditionalSets:c.simulation.sets}};
}
module.exports={VERSION,key,report,apply};
