/* Independent pre-match scoring forecasts. Only compact predictions and results are retained. */
'use strict';
const M=require('./tennis.js'),F=require('./tennis-format.js'),S=require('./tennis-surface.js'),C=require('./tennis-learning-checkpoint.js'),L=require('./paired-model-learning.js'),W=require('./tennis-model-competition.js');
const VERSION='tennis-score-competition-v1',DAY=86400000,RULES={train:100,holdout:50,monitor:50,minDisagreements:15,minDelta:.05,alpha:.025},finite=Number.isFinite,ts=Date.parse;
const mode=m=>{const a=[...m].sort((x,y)=>y[1]-x[1]||String(x[0]).localeCompare(String(y[0])));return a.length&&(!a[1]||a[0][1]-a[1][1]>1e-10)?a[0][0]:null};
const add=(m,k,v)=>m.set(k,(m.get(k)||0)+v);
function pathModel(r,masses){
 if(!r||![3,5].includes(r.bestOf))return null;
 const need=(r.bestOf+1)/2,score=new Map(),totals=new Map(),sets=Array.from({length:r.bestOf},()=>({played:0,wins:[0,0],scores:new Map(),ties:0}));let anyTie=0,finalMass=0;
 let state=new Map([['0|0|0|0|0',.5],['0|0|1|0|0',.5]]);
 for(let i=0;i<r.bestOf&&state.size;i++){
  const next=new Map(),z=sets[i];
  for(const [k,m] of state){const [a,b,server,games,tie]=k.split('|').map(Number),paths=masses(server,i===r.bestOf-1);
   if(!paths?.length||Math.abs(paths.reduce((n,x)=>n+x.mass,0)-1)>1e-8)return null;
   for(const x of paths){if(!F.validSet(x.a,x.b,r)||![0,1].includes(x.next)||!finite(x.mass)||x.mass<0)return null;const v=m*x.mass;if(!v)continue;const w=x.a>x.b?0:1,na=a+ +(w===0),nb=b+ +(w===1),ng=games+x.a+x.b,nt=+(!!tie||x.tiebreak);z.played+=v;z.wins[w]+=v;z.ties+=x.tiebreak?v:0;add(z.scores,x.a+'–'+x.b,v);
    if(na===need||nb===need){finalMass+=v;add(score,na+'–'+nb,v);add(totals,ng,v);anyTie+=nt*v}else add(next,[na,nb,x.next,ng,nt].join('|'),v);
   }
  }state=next;
 }
 if(Math.abs(finalMass-1)>1e-8)return null;
 const distribution=[...totals].sort((a,b)=>a[0]-b[0]),quantile=q=>{let n=0;for(const [g,v] of distribution){n+=v;if(n>=q-1e-12)return g}return distribution.at(-1)?.[0]};
 return {exact:mode(score),total:Math.round(distribution.reduce((n,[g,v])=>n+g*v,0)*10)/10,totalRange:[quantile(.1),quantile(.9)],anyTie:Math.abs(anyTie-.5)<1e-10?null:+(anyTie>.5),tieMass:anyTie,sets:sets.map(z=>({playedMass:z.played,winner:z.played&&Math.abs(z.wins[0]-z.wins[1])>1e-10?(z.wins[0]>z.wins[1]?0:1):null,score:mode(z.scores),tieMass:z.played?z.ties/z.played:null})),calibrated:false};
}
function empirical(target,rows,now,r){
 const cutoff=now-2*DAY,court=S.getCourt(target),bad=new Set(),seen=new Map();
 for(const m of rows||[]){if(!m?.id||!finite(m.stamp)||m.stamp>=cutoff||m.stamp<cutoff-365*DAY||!m.completed||m.exceptional)continue;const v=F.result(m),sig=v?JSON.stringify(m.ids.map((id,i)=>[id,m.sets[i]]).sort((a,b)=>String(a[0]).localeCompare(String(b[0])))):null;if(seen.has(m.id)&&seen.get(m.id)!==sig)bad.add(m.id);else seen.set(m.id,sig)}
 const logs=[[],[]];
 for(const m of S.clean(rows,cutoff)){if(bad.has(m.id)||m.stamp<cutoff-365*DAY)continue;const mr=F.rules(m),v=F.result(m,mr);if(!v||mr.key!==r.key||mr.bestOf!==r.bestOf)continue;for(let i=0;i<2;i++){const k=target.ids.indexOf(m.ids[i]);if(k>=0)logs[k].push({court:S.getCourt(m),sets:v.sets.map(s=>i?[s.b,s.a]:[s.a,s.b])})}}
 const exact=logs.map(a=>a.filter(x=>court&&x.court===court)),useExact=exact.every(a=>a.length>=8),pool=(useExact?exact:logs).map(a=>a.slice(-30));if(!pool.every(a=>a.length>=8&&a.flatMap(x=>x.sets).length>=16))return null;
 const dist=new Map();for(let i=0;i<2;i++){const a=pool[i].flatMap(x=>x.sets);for(const [own,opp] of a)add(dist,(i?[opp,own]:[own,opp]).join('|'),.5/a.length)}
 const projection=pathModel(r,server=>[...dist].map(([k,mass])=>{const [a,b]=k.split('|').map(Number);return {a,b,mass,next:(server+a+b)%2,tiebreak:Math.max(a,b)===r.tieAt+1&&Math.min(a,b)===r.tieAt}}));
 return projection&&{...projection,samples:pool.map(a=>a.length),scope:useExact?'matching recorded court':'all recorded courts'};
}
function fromServe(q,r){
 const p=q?.evidence?.servePointInputs,d=q?.evidence?.decidingPointAdjustment??0;
 if(q?.method!=='serve-point-scoring'||p?.length!==2||!p.every(x=>finite(x)&&x>0&&x<1)||!finite(d)||Math.abs(d)>.02)return null;
 const cache=new Map(),clamp=x=>Math.max(.01,Math.min(.99,x));
 return pathModel(r,(server,deciding)=>{const k=server+'|'+deciding;if(!cache.has(k))cache.set(k,F.setMass(r,clamp(p[0]+(deciding?d:0)),clamp(p[1]-(deciding?d:0)),server,deciding));return cache.get(k)});
}
function values(p,r){
 const v={};if(typeof p?.exact==='string')v.exact=p.exact;if(finite(p?.total))v.total=p.total;if([0,1].includes(p?.anyTie))v.tiebreak=p.anyTie;
 for(let i=0;i<r.bestOf;i++){const s=p?.sets?.[i];if([0,1].includes(s?.winner))v['set'+(i+1)]=s.winner;if(typeof s?.score==='string')v['games'+(i+1)]=s.score}return v;
}
function baseline(p,r){
 const v={};if(typeof p.projected==='string'&&new RegExp('^\\d[–-]\\d$').test(p.projected))v.exact=p.projected.replace('-','–');
 for(let i=0;i<r.bestOf;i++){if([0,1].includes(p.sets?.[i]))v['set'+(i+1)]=p.sets[i];const a=String(p.setScores?.[i]||'').split(/[–-]/).map(Number);if(a.length===2&&F.validSet(...a,r))v['games'+(i+1)]=a.join('–')}
 return v;
}
function attach(p,base,rows,q,policy,now){
 const t=base?.target,r=F.rules(t||{}),scope=W.context(t);
 if(!r||!scope||!M.confirmedPair(t.ids,t.names)||ts(base.asOf)!==now||now>=t.stamp||base.coverage<50||!base.summaries?.every(x=>x.n>=10))return p;
 const e=empirical(t,rows,now,r),s=fromServe(q,r),models={baseline:baseline(base,r),empirical:values(e,r),serve:values(s,r)},metrics={};
 for(const metric of new Set(Object.values(models).flatMap(Object.keys))){
  const picks=Object.fromEntries(Object.entries(models).filter(([,v])=>Object.hasOwn(v,metric)).map(([k,v])=>[k,v[metric]])),names=Object.keys(picks).sort(),incumbent=names.includes('baseline')?'baseline':names.includes('empirical')?'empirical':'serve',profile=[scope,r.key,metric,names.join('+'),base.version,VERSION].join('|'),v=policy?.version===VERSION&&ts(policy.observedAt)<=now?policy.profiles?.[profile]:null;
  const rivals=names.filter(k=>k!==v?.champion),valid=v?.state==='active'&&v.lock?.candidate===v.champion&&v.holdout===RULES.holdout&&finite(ts(v.activatedAt))&&ts(v.activatedAt)<=now&&rivals.length>0&&rivals.every(k=>v.validation?.some(x=>x.rival===k&&x.n===RULES.holdout&&x.disagreements>=RULES.minDisagreements&&x.delta>=RULES.minDelta&&x.p<RULES.alpha/rivals.length));
  const chosen=valid&&Object.hasOwn(picks,v.champion)?v.champion:incumbent;
  metrics[metric]={profile,incumbent,chosen,picks,validated:valid&&chosen===v.champion};
 }
 if(!Object.keys(metrics).length)return p;
 return {...p,scoreCompetition:{version:VERSION,capturedAt:base.asOf,format:r.key,bestOf:r.bestOf,scope,metrics,models:{...(e?{empirical:{samples:e.samples,scope:e.scope,totalRange:e.totalRange,tieMass:e.tieMass,sets:e.sets.map(x=>({playedMass:x.playedMass,tieMass:x.tieMass}))}}:{}),...(s?{serve:{totalRange:s.totalRange,tieMass:s.tieMass,sets:s.sets.map(x=>({playedMass:x.playedMass,tieMass:x.tieMass}))}}:{})},calibrated:false}};
}
function actual(p,o){
 const t=p.target,r=F.rules(t);if(!r||!Array.isArray(o.actualSets)||o.actualSets.length!==2)return null;
 const sets=t.ids.map(id=>o.actualSets[o.ids.indexOf(id)]),v=F.result({...t,sets,completed:true,exceptional:false,winner:t.ids.indexOf(o.actualWinner)},r);if(!v)return null;
 const out={exact:v.score.join('–'),total:v.sets.reduce((n,s)=>n+s.a+s.b,0),tiebreak:+v.sets.some(s=>s.tiebreak)};
 v.sets.forEach((s,i)=>{out['set'+(i+1)]=s.winner;out['games'+(i+1)]=s.a+'–'+s.b});return out;
}
function rows(forecasts,outcomes,now,lowerResults=[]){
 const by=new Map(),bad=new Set(),fixtureBad=new Set(),fixtures=new Map(),out=new Map(),lower=new Map(),lowerBad=new Set();
 for(const o of lowerResults||[]){if(!o?.matchId)continue;const old=lower.get(o.matchId);if(old&&C.digest([old.actual,old.stamp,old.providerIds,old.actualSets,old.asOf])!==C.digest([o.actual,o.stamp,o.providerIds,o.actualSets,o.asOf]))lowerBad.add(o.matchId);else if(!old||ts(o.observedAt)<ts(old.observedAt))lower.set(o.matchId,o)}
 function lowerOutcome(p){
  const t=p.target,o=lower.get(p.matchId),at=ts(p.asOf),seen=ts(o?.observedAt);
  if(lowerBad.has(p.matchId)||!o||t?.id!==p.matchId||!M.confirmedPair(t.ids,t.names)||!['itf','challenger'].includes(t.providerTour)||p.shadowOnly!==false||!finite(at)||at>=t.stamp||o.stamp!==t.stamp||o.asOf!==p.asOf||!finite(seen)||seen<t.stamp||seen>now||!['hit','miss'].includes(o.status)||o.predicted!==p.winner||![0,1].includes(o.actual)||o.status!==(o.actual===p.winner?'hit':'miss')||t.providerIds?.length!==2||new Set(t.providerIds).size!==2||o.providerIds?.length!==2||!t.providerIds.every((v,i)=>v===o.providerIds[i])||!['live-tennis-history','live-tennis-detail','cito+valuebetennis','espn+valuebetennis'].includes(o.source)||!o.scoreProof?.valuebetennis||!(o.scoreProof.espn||o.scoreProof.cito)||!Array.isArray(o.actualSets)||o.actualSets.length!==2)return null;
  return {...o,ids:t.ids,actualWinner:t.ids[o.actual],exceptional:false};
 }
 for(const o of outcomes||[]){if(!o?.forecastId||!o.ids?.length)continue;const sig=C.digest([o.actualWinner,!!o.exceptional,o.ids.map((id,i)=>[id,o.actualSets?.[i]]).sort((a,b)=>String(a[0]).localeCompare(String(b[0])))]),old=by.get(o.forecastId);if(old&&old.sig!==sig)bad.add(o.forecastId);else if(!old||ts(o.observedAt)<ts(old.o.observedAt))by.set(o.forecastId,{o,sig});if(fixtures.has(o.matchId)&&fixtures.get(o.matchId)!==sig)fixtureBad.add(o.matchId);else fixtures.set(o.matchId,sig)}
 for(const p of forecasts||[]){const c=p.scoreCompetition,isLower=p.matchId?.startsWith('live-tennis:'),o=isLower?lowerOutcome(p):by.get(p.forecastId)?.o;if(c?.version!==VERSION||c.capturedAt!==p.asOf||!o||bad.has(p.forecastId)||fixtureBad.has(p.matchId)||o.exceptional||(!isLower&&!M.settlementMatch(p,o,now))||c.format!==F.rules(p.target)?.key)continue;const a=actual(p,o);if(!a)continue;
  for(const [metric,v] of Object.entries(c.metrics||{})){if(!Object.hasOwn(a,metric)||!v.picks||!Object.hasOwn(v.picks,v.chosen))continue;const names=Object.keys(v.picks).sort();if(!names.every(k=>['baseline','empirical','serve'].includes(k)))continue;const row={id:p.matchId+'|'+metric,profile:v.profile,metric,incumbent:v.incumbent,at:ts(p.asOf),settled:ts(o.observedAt),actual:a[metric],picks:v.picks};const old=out.get(row.id);if(old&&C.digest(old)!==C.digest(row))fixtureBad.add(p.matchId);else out.set(row.id,row)}
 }return [...out.values()].filter(r=>!fixtureBad.has(r.id.slice(0,r.id.lastIndexOf('|')))).sort((a,b)=>a.settled-b.settled||a.id.localeCompare(b.id));
}
const loss=(r,k)=>r.metric==='total'?Math.abs(r.picks[k]-r.actual):+(r.picks[k]!==r.actual);
function compare(rows,candidate,rival){
 const n=rows.length,a=rows.reduce((s,r)=>s+loss(r,rival),0),b=rows.reduce((s,r)=>s+loss(r,candidate),0),wins=rows.filter(r=>loss(r,candidate)<loss(r,rival)).length,losses=rows.filter(r=>loss(r,candidate)>loss(r,rival)).length,d=wins+losses;
 return {rival,n,baselineLoss:n?a/n:null,candidateLoss:n?b/n:null,delta:a>0?(a-b)/a:null,disagreements:d,p:d?L.tail(wins,d):1,pRival:d?L.tail(losses,d):1};
}
function report(rows,prior,now){
 const profiles={};
 for(const profile of new Set([...rows.map(r=>r.profile),...Object.keys(prior?.profiles||{})])){
  const all=rows.filter(r=>r.profile===profile),prev=prior?.version===VERSION?prior.profiles?.[profile]:null,names=Object.keys(all[0]?.picks||{}).sort(),incumbent=all[0]?.incumbent||prev?.incumbent,metric=all[0]?.metric||prev?.metric,base={metric,incumbent,champion:incumbent,n:all.length,state:'collecting',performance:Object.fromEntries(names.map(k=>[k,{n:all.length,meanLoss:all.reduce((s,r)=>s+loss(r,k),0)/all.length}]))};
  if(['rolled_back','rejected','quarantined'].includes(prev?.state)){profiles[profile]={...prev,n:all.length,performance:base.performance};continue}
  let lock=prev?.lock;
  if(lock){const train=all.filter(r=>r.settled<=ts(lock.at)).slice(0,RULES.train);if(train.length!==RULES.train||C.digest(train)!==lock.digest){profiles[profile]={...base,state:'quarantined',lock};continue}}
  else{const train=all.slice(0,RULES.train);if(train.length<RULES.train||names.length<2){profiles[profile]=base;continue}const rank=names.map(k=>({k,loss:train.reduce((s,r)=>s+loss(r,k),0)})).sort((a,b)=>a.loss-b.loss||a.k.localeCompare(b.k));if(rank[0].k===incumbent||rank[0].loss>=rank[1].loss){profiles[profile]={...base,reason:'No unique challenger advantage'};continue}lock={candidate:rank[0].k,at:new Date(now).toISOString(),digest:C.digest(train)}}
  const hold=all.filter(r=>r.at>ts(lock.at)).slice(0,RULES.holdout),rivals=names.filter(k=>k!==lock.candidate),validation=rivals.map(k=>compare(hold,lock.candidate,k)),pass=hold.length===RULES.holdout&&rivals.length>0&&validation.every(v=>v.disagreements>=RULES.minDisagreements&&v.delta>=RULES.minDelta&&v.p<RULES.alpha/rivals.length),fixed={...base,lock,holdout:hold.length,validation,holdoutDigest:C.digest(hold)};
  if(prev?.state==='active'&&(!pass||fixed.holdoutDigest!==prev.holdoutDigest)){profiles[profile]={...fixed,state:'quarantined'};continue}
  if(!pass){profiles[profile]={...fixed,state:hold.length===RULES.holdout?'rejected':'holdout'};continue}
  const activatedAt=prev?.activatedAt||new Date(now).toISOString(),fresh=all.filter(r=>r.at>ts(activatedAt)),blocks=Math.floor(fresh.length/RULES.monitor);let reviewed=prev?.reviewed||0,monitor=prev?.monitor||[],rollback=false;
  for(let i=reviewed;i<blocks;i++){monitor=rivals.map(k=>compare(fresh.slice(i*RULES.monitor,(i+1)*RULES.monitor),lock.candidate,k));reviewed=i+1;if(monitor.some(v=>v.disagreements>=RULES.minDisagreements&&v.candidateLoss>v.baselineLoss*1.05&&v.pRival<RULES.alpha/((i+1)*(i+2)*rivals.length))){rollback=true;break}}
  profiles[profile]={...fixed,champion:rollback?incumbent:lock.candidate,state:rollback?'rolled_back':'active',activatedAt,reviewed,monitor};
 }
 return {version:VERSION,observedAt:new Date(now).toISOString(),rules:RULES,profiles,calibrated:false,note:'Independent score targets; total games uses mean absolute error, other targets use exact accuracy. Unplayed sets are not graded.'};
}
module.exports={VERSION,RULES,pathModel,empirical,fromServe,attach,actual,rows,report};
