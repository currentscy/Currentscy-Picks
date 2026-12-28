/* Historical fight-progression research only. It never changes the published
 * winner, rank, calibration, or market inputs. Missing observations stay missing. */
(function(root){'use strict';
const VERSION='ufc-progression-v69-1',finite=Number.isFinite,validCount=x=>Number.isSafeInteger(x)&&x>=0;
const methods=['ko','submission','decision'],MIN=5;
function observe(profile,cutoff,rounds){
 const byId=new Map(),bad=new Set(),limit=rounds*300;
 if(!/^ufcstats:[a-f0-9]+$/i.test(profile?.fighterId||'')||!Array.isArray(profile.history))return [];
 const observed=Date.parse(profile.observedAt);
 if(!finite(observed)||observed>cutoff)return [];
 for(const r of profile.history){
  const id=String(r.boutKey||''),at=Date.parse(r.date),s=r.stats;
  if(!id||!finite(at)||at>=cutoff||at>observed||typeof r.won!=='boolean'||!methods.includes(r.method)||!finite(s?.seconds)||s.seconds<=0||s.seconds>limit||r.method==='decision'&&s.seconds!==limit)continue;
  const x={id,at,seconds:s.seconds,method:r.method,won:r.won,sl:validCount(s.sl)&&validCount(s.sa)&&s.sl<=s.sa?s.sl:null,al:validCount(s.al)&&validCount(s.aa)&&s.al<=s.aa?s.al:null};
  const old=byId.get(id);if(old&&JSON.stringify(old)!==JSON.stringify(x))bad.add(id);else if(!old)byId.set(id,x);
 }
 return [...byId.values()].filter(x=>!bad.has(x.id)).sort((a,b)=>b.at-a.at||a.id.localeCompare(b.id)).slice(0,20);
}
function rate(rows,key){
 const sample=rows.filter(x=>validCount(x[key])),seconds=sample.reduce((a,x)=>a+x.seconds,0);
 return sample.length>=MIN&&seconds>=900?sample.reduce((a,x)=>a+x[key],0)*60/seconds:null;
}
function estimate(left,right,{kickoff,now=Date.now(),rounds}={}){
 const kick=Date.parse(kickoff);
 if(!finite(kick)||!finite(now)||now>=kick||![3,5].includes(rounds)||!left?.fighterId||left.fighterId===right?.fighterId)return null;
 const a=observe(left,now,rounds),b=observe(right,now,rounds),all=new Map(),bad=new Set();
 for(const r of [...a,...b]){const old=all.get(r.id);if(old&&(old.at!==r.at||old.method!==r.method||old.seconds!==r.seconds||old.won===r.won))bad.add(r.id);else if(!old)all.set(r.id,r)}
 // Exclude conflicting bouts from both fighter samples and count a mirrored
 // head-to-head only once in the pooled distribution.
 const l=a.filter(r=>!bad.has(r.id)),h=b.filter(r=>!bad.has(r.id)),pool=[...all.values()].filter(r=>!bad.has(r.id));
 if(l.length<MIN||h.length<MIN||pool.length<MIN*2)return null;
 const weights=pool.map(r=>1/pool.length),mean=pool.reduce((s,r,i)=>s+r.seconds*weights[i],0);
 const methodShares=Object.fromEntries(methods.map(m=>[m,pool.filter(r=>r.method===m).length/pool.length]));
 const roundShares=Array.from({length:rounds},(_,i)=>({round:i+1,share:pool.filter(r=>Math.ceil(r.seconds/300)===i+1).length/pool.length}));
 const al=rate(l,'sl'),ar=rate(l,'al'),bl=rate(h,'sl'),br=rate(h,'al'),paceA=al===null||br===null?null:(al+br)/2,paceB=bl===null||ar===null?null:(bl+ar)/2;
 const expectedMinutes=mean/60;
 return {version:VERSION,calibrated:false,rounds,sample:{left:l.length,right:h.length,distinct:pool.length},methodShares,roundShares,expectedMinutes,
  strikes:{left:paceA===null?null:paceA*expectedMinutes,right:paceB===null?null:paceB*expectedMinutes}};
}
const api={VERSION,estimate,observe};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
root.CurrentscyUFCProgressionV69=api;
})(typeof window!=='undefined'?window:globalThis);
