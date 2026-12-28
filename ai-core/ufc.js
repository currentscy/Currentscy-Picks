/* V4.2.0 UFC evidence-weighted ranking. Scores are not win probabilities. */
(function(root){'use strict';
const VERSION='4.2.0-ufc-2',DAY=86400000,finite=Number.isFinite,clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),mean=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
const norm=s=>String(s||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const WEIGHTS={'Striking':20,'Wrestling':20,'Recent form':15,'Opponent quality':15,'Late-round performance':10,'Finishing and durability':10,'Reach and stance':5,'Inactivity':5};
function summarize(history,cutoff=Infinity){
 const count=v=>Number.isSafeInteger(v)&&v>=0,seen=new Map(),bad=new Set(),unkeyed=[];
 for(const r of history||[]){if(!(Date.parse(r.date)<cutoff))continue;if(!r.boutKey){unkeyed.push(r);continue}const old=seen.get(r.boutKey);if(old&&JSON.stringify(old)!==JSON.stringify(r))bad.add(r.boutKey);else if(!old)seen.set(r.boutKey,r)}
 const h=[...unkeyed,...[...seen].filter(([k])=>!bad.has(k)).map(([,r])=>r)].sort((a,b)=>a.date.localeCompare(b.date)),valid=h.filter(x=>finite(x.stats?.seconds)&&x.stats.seconds>0&&['sl','al','tl','sub'].some(k=>count(x.stats[k]))),recent=h.filter(x=>typeof x.won==='boolean').slice(-5);
 const sum=(arr,k)=>arr.reduce((s,x)=>s+x.stats[k],0),sec=sum(valid,'seconds'),metrics={};
 if(sec>0){for(const [name,k,mult] of [['strikesLandedPerMinute','sl',60],['strikesAbsorbedPerMinute','al',60],['takedownsPer15','tl',900],['submissionsPer15','sub',900],['headStrikesPerMinute','head',60],['bodyStrikesPerMinute','body',60],['legStrikesPerMinute','leg',60]]){const rows=valid.filter(x=>count(x.stats[k])),exposure=sum(rows,'seconds');if(exposure>0)metrics[name]=sum(rows,k)*mult/exposure}
 for(const [name,num,den,def] of [['strikingAccuracy','sl','sa',false],['strikingDefense','al','aa',true],['takedownAccuracy','tl','ta',false],['takedownDefense','ol','oa',true]]){const rows=valid.filter(x=>count(x.stats[num])&&count(x.stats[den])&&x.stats[num]<=x.stats[den]),d=sum(rows,den);if(d>0)metrics[name]=def?1-sum(rows,num)/d:sum(rows,num)/d}}
 const measured={};for(const [name,num,den,def] of [['strikingAccuracy','sl','sa',false],['strikingDefense','al','aa',true],['takedownAccuracy','tl','ta',false],['takedownDefense','ol','oa',true]]){const rows=valid.filter(x=>finite(x.stats[num])&&finite(x.stats[den])&&x.stats[num]>=0&&x.stats[den]>=x.stats[num]&&x.stats[den]>0);if(rows.length>=3&&sum(rows,den)>0)measured[name]=def?1-sum(rows,num)/sum(rows,den):sum(rows,num)/sum(rows,den)}
 const decisions=h.filter(x=>x.method==='decision'&&typeof x.won==='boolean');
 const quality=recent.filter(x=>finite(x.opponentElo)&&finite(x.ownElo)&&x.opponentPrior>=3);
 const late=valid.filter(x=>x.stats.lateSeconds>=120&&x.stats.earlySeconds>=120&&['lateSl','lateAl','earlySl','earlyAl'].every(k=>count(x.stats[k])));
 const finish=h.filter(x=>typeof x.won==='boolean'&&['ko','submission','decision'].includes(x.method));
 return {metrics,measured,decisions:{n:decisions.length,w:decisions.filter(x=>x.won).length},sampleBouts:valid.length,sampleMinutes:sec/60,lastFightDate:h.at(-1)?.date||null,recent:{n:recent.length,w:recent.filter(x=>x.won).length},opponentQuality:{n:quality.length,value:mean(quality.map(x=>x.opponentElo)),adjusted:mean(quality.map(x=>Number(x.won)-1/(1+10**((x.opponentElo-x.ownElo)/400))))},late:{n:late.length,value:mean(late.map(x=>{const s=x.stats;return 60*((s.lateSl-s.lateAl)/s.lateSeconds-(s.earlySl-s.earlyAl)/s.earlySeconds)}))},finish:{n:finish.length,w:finish.filter(x=>x.won&&x.method!=='decision').length,l:finish.filter(x=>!x.won&&x.method!=='decision').length}};
}
function effective(p,now){const m=p?.history?.length?summarize(p.history,now):p||{};return {...m,metrics:m.metrics||{},name:p?.name||'',fighterId:p?.fighterId||'',source:p?.source||'',verification:p?.verification||'',bio:p?.bio,bioObservedAt:p?.bioObservedAt||p?.observedAt}}
function measuredRole(p,g,now){
 const I=root.CurrentscyPlayerIntelligence||(typeof require==='function'?require('./player-intelligence-v647.js'):null);
 if(!p?.fighterId||!g?.id||!finite(Date.parse(g.date))||now>=Date.parse(g.date)||!Array.isArray(p.history)||!I)return null;
 const byId=new Map(),bad=new Set();for(const x of p.history){if(!x.boutKey)continue;const old=byId.get(x.boutKey);if(old&&JSON.stringify(old)!==JSON.stringify(x))bad.add(x.boutKey);else if(!old)byId.set(x.boutKey,x)}
 const rows=[...byId.values()].filter(x=>!bad.has(x.boutKey)&&finite(x.stats?.seconds)&&x.stats.seconds>0).map(x=>({gameId:x.boutKey,date:x.date,minutes:x.stats.seconds/60,strikesAttemptedPerMinute:Number.isSafeInteger(x.stats.sa)&&x.stats.sa>=0?60*x.stats.sa/x.stats.seconds:null,takedownAttemptsPer15:Number.isSafeInteger(x.stats.ta)&&x.stats.ta>=0?900*x.stats.ta/x.stats.seconds:null}));
 const role=I.roleProfile({sport:'ufc',gameId:g.id,kickoff:g.date,now,playerId:p.fighterId,metric:'minutes',rows,secondary:['strikesAttemptedPerMinute','takedownAttemptsPer15']});
 return role?.sample||Object.keys(role?.trends||{}).length?{...role,scope:'observed bouts before assessment; no future style assignment'}:null
}
function project(left,right,now=Date.now(),opts={}){
 if(!left||!right||left.fighterId===right.fighterId||[left,right].some(p=>p.observedAt&&(!finite(Date.parse(p.observedAt))||Date.parse(p.observedAt)>now)))return null;
 const a=effective(left,now),b=effective(right,now),l=a.metrics,r=b.metrics,factors=[];
 const both=(...keys)=>[l,r].every(m=>keys.every(k=>finite(m[k])&&m[k]>=0));
 const add=(label,value)=>{if(finite(value))factors.push({label,weight:WEIGHTS[label],value:clamp(value,-1,1)})};
 const net=m=>m.strikesLandedPerMinute-m.strikesAbsorbedPerMinute;
 if(both('strikesLandedPerMinute','strikesAbsorbedPerMinute')&&[l,r].every(m=>m.strikesLandedPerMinute+m.strikesAbsorbedPerMinute>0))add('Striking',Math.tanh((net(l)-net(r))/4));
 if(both('takedownsPer15','takedownDefense','submissionsPer15')&&l.takedownDefense<=1&&r.takedownDefense<=1)add('Wrestling',.8*Math.tanh((l.takedownsPer15*(1-r.takedownDefense)-r.takedownsPer15*(1-l.takedownDefense))/3)+.2*Math.tanh((l.submissionsPer15-r.submissionsPer15)/2));
 if(a.recent?.n>=3&&b.recent?.n>=3)add('Recent form',(a.recent.w+1)/(a.recent.n+2)-(b.recent.w+1)/(b.recent.n+2));
 if(a.opponentQuality?.n>=3&&b.opponentQuality?.n>=3)add('Opponent quality',Math.tanh((a.opponentQuality.adjusted-b.opponentQuality.adjusted)*2));
 if(a.late?.n>=3&&b.late?.n>=3)add('Late-round performance',Math.tanh((a.late.value-b.late.value)/4));
 if(a.finish?.n>=5&&b.finish?.n>=5)add('Finishing and durability',((a.finish.w-a.finish.l)/(a.finish.n+4)-(b.finish.w-b.finish.l)/(b.finish.n+4))/2);
 const days=p=>{const d=Date.parse(p.lastFightDate);return finite(d)&&d<=now?(now-d)/DAY:null},da=days(a),db=days(b);
 // Inactivity is a measured gap, not proof of age, injury or readiness.
 if(finite(da)&&finite(db))add('Inactivity',Math.tanh((Math.max(0,db-180)-Math.max(0,da-180))/365));
 const coverage=factors.reduce((s,f)=>s+f.weight,0),minBouts=Math.min(a.sampleBouts||0,b.sampleBouts||0);
 if(coverage<40||minBouts<2)return null;
 const small=(label,value)=>{if(finite(value))factors.push({label,weight:Math.min(.5,coverage*.028/6),value:clamp(value,-1,1),provisional:true})};
 for(const [label,key] of [['Striking accuracy','strikingAccuracy'],['Striking defense','strikingDefense'],['Takedown accuracy','takedownAccuracy'],['Takedown defense','takedownDefense']])if([a,b].every(x=>finite(x.measured?.[key])&&x.measured[key]>=0&&x.measured[key]<=1))small(label,a.measured[key]-b.measured[key]);
 const verifiedReach=x=>finite(x.bio?.reachIn)&&x.bio.reachIn>=55&&x.bio.reachIn<=90&&finite(Date.parse(x.bioObservedAt))&&Date.parse(x.bioObservedAt)<=now;
 if(verifiedReach(a)&&verifiedReach(b))small('Reach advantage',Math.tanh((a.bio.reachIn-b.bio.reachIn)/12));
 if(a.decisions?.n>=5&&b.decisions?.n>=5)small('Decision performance',(a.decisions.w+2)/(a.decisions.n+4)-(b.decisions.w+2)/(b.decisions.n+4));
 const weighted=opts.weights||WEIGHTS,weight=f=>(Array.isArray(opts.researchOmit)?opts.researchOmit.includes(f.label):opts.researchOmit===f.label)?0:f.provisional?clamp(weighted[f.label]??f.weight,f.weight*.95,f.weight*1.05):weighted[f.label]??f.weight,den=factors.reduce((s,f)=>s+weight(f),0);if(!finite(den)||den<=0)return null;const score=factors.reduce((s,f)=>s+weight(f)*f.value,0)/den;
 // Small samples shrink toward no edge; unknown exposure further reduces reliability.
 const sample=minBouts/(minBouts+4),minutes=finite(a.sampleMinutes)&&finite(b.sampleMinutes)?Math.min(1,Math.min(a.sampleMinutes,b.sampleMinutes)/45):.8;
 const freshness=finite(da)&&finite(db)?Math.exp(-Math.max(0,Math.max(da,db)-180)/730):.65;
 const reliability=sample*minutes*freshness*(coverage/100);
 const rankScore=Math.abs(score)*reliability,side=score>=0?0:1,sign=side===0?1:-1;
 const strengths=factors.filter(f=>f.value*sign>0).sort((x,y)=>Math.abs(y.value*y.weight)-Math.abs(x.value*x.weight)),risks=factors.filter(f=>f.value*sign<0).sort((x,y)=>Math.abs(y.value*y.weight)-Math.abs(x.value*x.weight));
 const eligible=minBouts>=5&&coverage>=45&&finite(da)&&finite(db)&&Math.max(da,db)<=730&&Math.abs(score)>=.06&&rankScore>=.015;
 return {version:VERSION,winner:(side===0?a:b).name,side,edge:Math.abs(score),rankScore,coverage,minBouts,reliability,supplementalWeight:factors.filter(f=>f.provisional).reduce((s,f)=>s+f.weight,0),eligible,reason:strengths.slice(0,2).map(f=>f.label).join(' + ')+' advantage',risk:risks[0]?.label||'Unmeasured matchup factors',factors,summaries:[a,b],calibrated:false};
}
function backtest(rows){
 const sorted=[...rows].sort((a,b)=>a.date.localeCompare(b.date)),byName=new Map(),predictions=[];
 // Replay by event date: all fights from the same day remain hidden until that day is complete.
 for(let i=0;i<sorted.length;){let j=i+1;while(j<sorted.length&&sorted[j].date===sorted[i].date)j++;for(const r of sorted.slice(i,j)){const ids=r.fighters.map(f=>f.id),ps=ids.map(id=>({fighterId:id,name:id,history:byName.get(id)||[]})),p=project(ps[0],ps[1],Date.parse(r.date));if(p?.eligible&&typeof r.fighters[0].won==='boolean')predictions.push({date:r.date,correct:Number((p.side===0)===r.fighters[0].won),score:p.rankScore,coverage:p.coverage,side:p.side,winner:r.fighters[0].won?0:1,factors:p.factors})}for(const r of sorted.slice(i,j))for(const f of r.fighters){if(!byName.has(f.id))byName.set(f.id,[]);byName.get(f.id).push({...f,date:r.date})}i=j}
 const split=Math.floor(predictions.length*.7),hold=predictions.slice(split),train=predictions.slice(0,split).filter(x=>x.date<(hold[0]?.date||'9999-12-31')),bands={};for(const x of hold){const k=Math.floor(x.score*100/5)*5,b=bands[k]??={n:0,correct:0};b.n++;b.correct+=x.correct}
 const weights={...WEIGHTS};for(const label of Object.keys(WEIGHTS)){const f=train.flatMap(x=>x.factors.filter(y=>y.label===label&&Math.abs(y.value)>.04).map(y=>Number((y.value>0?0:1)===x.winner)));if(f.length>=50){const p=(f.reduce((s,v)=>s+v,0)+15)/(f.length+30);weights[label]*=clamp(.5+p,.65,1.35)}}
 const candidate=hold.reduce((n,x)=>n+Number((x.factors.reduce((s,f)=>s+(weights[f.label]??f.weight)*f.value,0)>=0?0:1)===x.winner),0);
 return {model:VERSION,method:'Chronological replay; no same-day results used; retrospective, not live accuracy',eligible:predictions.length,train:train.length,holdout:{n:hold.length,correct:hold.reduce((s,x)=>s+x.correct,0)},candidate:{n:hold.length,correct:candidate,weights},bands,productionEligible:false,calibrated:false};
}
const api={VERSION,WEIGHTS,norm,summarize,measuredRole,project,backtest};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyUFC=api;
})(typeof window!=='undefined'?window:globalThis);
