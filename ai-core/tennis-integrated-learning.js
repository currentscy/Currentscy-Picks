/* Surface and serve upgrades use one factor budget; format simulation remains an independent candidate. */
'use strict';
const M=require('./tennis.js'),S=require('./tennis-surface.js'),R=require('./tennis-serve-return.js'),L=require('./paired-model-learning.js'),VERSION='tennis-integrated-v1',DAY=86400000;
const finite=Number.isFinite,labels=['Court surface','Opponent-adjusted form','Comparable opponent strength','Serve and return'];
const key=c=>[c.matchId.split(':')[0],c.surface||'Unknown',c.components.join('+')].join('|');
function challenge(target,rows,now,base){
 if(!base||![0,1].includes(base.winner)||!finite(base.score))return null;
 const s=S.challenge(target,rows,now,base),r=R.challenge(target,rows,now,base),features=base.features.map(f=>({...f})),components=[];
 for(const [p,group,name] of [[s,labels.slice(0,3),'surface'],[r,labels.slice(3),'serve']]){
  if(!p)continue;let changed=false;
  for(const f of p.features.filter(x=>group.includes(x.label))){const i=features.findIndex(x=>x.label===f.label);if(i>=0&&features[i].value!==f.value){features[i]={...features[i],value:f.value,reason:f.reason+'; integrated evidence'};changed=true}else if(i<0&&name==='serve'){features.push({...f});changed=true}}
  if(changed)components.push(name);
 }
 if(!components.length)return null;const score=M.featureScore(features),winner=finite(score)&&Math.abs(score)>=.08?score>0?0:1:null;
 if(winner===null)return null;
 return {version:VERSION,matchId:target.id,stamp:target.stamp,ids:target.ids,asOf:new Date(now).toISOString(),surface:S.getCourt(target),components,features,score,winner,baselineWinner:base.winner,baselineScore:base.score};
}
function apply(base,c,policy,now){
 if(!c||c.version!==VERSION||!finite(Date.parse(c.asOf))||Date.parse(c.asOf)>now||now>=c.stamp||c.matchId!==base.matchId||c.stamp!==base.target.stamp||c.ids.length!==2||!c.ids.every((x,i)=>x===base.target.ids[i])||![0,1].includes(c.winner))return base;
 const k=key(c),p=policy?.version===VERSION&&Date.parse(policy.observedAt)<=now?policy.profiles?.[k]:null;if(p?.state==='baseline')return base;
 const version=M.VERSION+'+'+VERSION,coverage=c.features.filter(f=>!f.provisional).reduce((s,f)=>s+f.weight,0);
 // Incumbent score paths are not reused after a changed decision.
 return {...base,version,forecastId:base.matchId+'|'+version,asOf:c.asOf,winner:c.winner,score:c.score,coverage:Math.min(100,coverage),features:c.features,projected:null,sets:Array(base.target.bestOf||3).fill(null),setScores:Array(base.target.bestOf||3).fill(null),simulation:[],calibrated:false,integratedProduction:{version:VERSION,profile:k,components:c.components,baseline:{winner:base.winner,score:base.score}}};
}
function report(captures,results,prior,now){
 const finals=new Map(),bad=new Set(),groups={},profiles={},seen=new Set();
 for(const m of results||[]){if(!m?.id||!m.completed||m.exceptional||![0,1].includes(m.winner)||!finite(m.stamp)||m.stamp>=now-2*DAY||m.ids?.length!==2||new Set(m.ids).size!==2)continue;const old=finals.get(m.id);if(old&&(old.stamp!==m.stamp||old.ids[old.winner]!==m.ids[m.winner]))bad.add(m.id);else finals.set(m.id,m)}
 for(const c of [...(captures||[])].sort((a,b)=>Date.parse(a.asOf)-Date.parse(b.asOf))){const m=finals.get(c.matchId),at=Date.parse(c.asOf);if(!m||bad.has(m.id)||seen.has(m.id)||c.version!==VERSION||c.stamp!==m.stamp||!finite(at)||at>=m.stamp||c.ids?.length!==2||new Set(c.ids).size!==2||!c.ids.every(x=>m.ids.includes(x))||![0,1].includes(c.winner)||![0,1].includes(c.baselineWinner)||![c.score,c.baselineScore].every(finite)||!Array.isArray(c.components)||!c.components.length)continue;
  seen.add(m.id);const actual=c.ids.indexOf(m.ids[m.winner]),sign=actual===0?1:-1;(groups[key(c)]??=[]).push({id:m.id,at,stamp:m.stamp,settled:m.stamp+2*DAY,oldHit:+(c.baselineWinner===actual),newHit:+(c.winner===actual),oldMarginLoss:(1-sign*c.baselineScore)**2,newMarginLoss:(1-sign*c.score)**2});
 }
 for(const k of new Set([...Object.keys(groups),...Object.keys(prior?.profiles||{})]))profiles[k]=L.decide(groups[k]||[],prior?.version===VERSION?prior.profiles?.[k]:null,now,{candidate:'integrated',lossPairs:[['oldMarginLoss','newMarginLoss']]});
 return {version:VERSION,observedAt:new Date(now).toISOString(),profiles,default:'integrated',rules:L.RULES,calibrated:false};
}
module.exports={VERSION,key,challenge,apply,report};
