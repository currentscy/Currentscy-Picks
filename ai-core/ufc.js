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
// Existing UFCStats round counts support a conditional late response: how each
// fighter's differential changed against previously observed early strike
// pressure similar to today's opponent. This is evidence of response, not a
// future round script or confirmed intent. One shared late-round budget.
const COUNTER_RESPONSE_FROM=Date.parse('2026-12-31T23:22:00Z');
function earlyPressureRows(profile,now){
 if(!Array.isArray(profile?.history)||!/^ufcstats:[a-f0-9]+$/i.test(profile.fighterId||''))return [];
 const seen=new Map(),bad=new Set(),valid=x=>Number.isSafeInteger(x)&&x>=0;
 for(const r of profile.history){
  const id=r.boutKey,at=Date.parse(r.date),s=r.stats;
  if(!id||!finite(at)||at>=now||!s||!finite(s.earlySeconds)||s.earlySeconds<120||s.earlySeconds>300||!finite(s.seconds)||s.seconds<s.earlySeconds||!['earlySl','earlyAl'].every(k=>valid(s[k])))continue;
  const earlyFor=60*s.earlySl/s.earlySeconds,earlyAgainst=60*s.earlyAl/s.earlySeconds;
  const response=finite(s.lateSeconds)&&s.lateSeconds>=120&&s.lateSeconds+s.earlySeconds<=s.seconds&&['lateSl','lateAl'].every(k=>valid(s[k]))?60*(s.lateSl-s.lateAl)/s.lateSeconds-(earlyFor-earlyAgainst):null;
  const x={id,at,earlyFor,earlyAgainst,response};
  if(seen.has(id)&&JSON.stringify(seen.get(id))!==JSON.stringify(x))bad.add(id);else seen.set(id,x);
 }
 return [...seen.values()].filter(x=>!bad.has(x.id)).sort((a,b)=>b.at-a.at||String(a.id).localeCompare(String(b.id))).slice(0,12);
}
function counterResponse(left,right,now){
 if(now<COUNTER_RESPONSE_FROM)return null;
 const a=earlyPressureRows(left,now),b=earlyPressureRows(right,now),ids=new Set(a.map(x=>x.id).filter(id=>b.some(y=>y.id===id)));
 const sides=[a.filter(x=>!ids.has(x.id)),b.filter(x=>!ids.has(x.id))];
 if(sides.some(x=>x.length<5))return null;
 const results=sides.map((x,i)=>{
  const opponent=sides[1-i],target=mean(opponent.map(y=>y.earlyFor)),range=Math.max(1.5,target*.35),qualified=x.filter(y=>finite(y.response)),matched=qualified.filter(y=>Math.abs(y.earlyAgainst-target)<=range);
  if(qualified.length<5||matched.length<3)return null;
  return {sample:qualified.length,matched:matched.length,opponentEarlyPace:target,range,conditionalResponse:mean(matched.map(y=>y.response)),baselineResponse:mean(qualified.map(y=>y.response))};
 });
 if(results.some(x=>!x))return null;
 const weight=.3*Math.min(...results.map(x=>x.matched/(x.matched+4)));
 return {policy:'ufc-observed-pressure-response-v1',sides:results,weight,scope:'Observed early strike-pressure matchup and late-round differential; no future tactical assignment'};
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
 const counter=counterResponse(left,right,now);
 if(a.late?.n>=3&&b.late?.n>=3){
  const base=Math.tanh((a.late.value-b.late.value)/4),conditional=counter?Math.tanh((counter.sides[0].conditionalResponse-counter.sides[1].conditionalResponse)/4):base;
  add('Late-round performance',base*(1-(counter?.weight||0))+conditional*(counter?.weight||0));
 }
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
 // Provider summaries lack comparable per-bout exposure; mixed-promotion
 // averages cannot be treated as an elite UFC-only measurement. Retain a
 // limited-evidence matchup without promoting it into fully qualified picks.
 const summaryTransfer=p=>p.measurementScope==='cross-promotion-mma'?.60:p.measurementScope==='ufc-only'&&p.source==='ufcalendar'?.85:p.measurementScope==='ufc-career-summary'?.85:1;
 const transfer=Math.min(summaryTransfer(a),summaryTransfer(b));
 const reliability=sample*minutes*freshness*(coverage/100)*transfer;
 const rankScore=Math.abs(score)*reliability,side=score>=0?0:1,sign=side===0?1:-1;
 const strengths=factors.filter(f=>f.value*sign>0).sort((x,y)=>Math.abs(y.value*y.weight)-Math.abs(x.value*x.weight)),risks=factors.filter(f=>f.value*sign<0).sort((x,y)=>Math.abs(y.value*y.weight)-Math.abs(x.value*x.weight));
 const eligible=transfer===1&&minBouts>=5&&coverage>=45&&finite(da)&&finite(db)&&Math.max(da,db)<=730&&Math.abs(score)>=.06&&rankScore>=.015;
 return {version:VERSION,winner:(side===0?a:b).name,side,edge:Math.abs(score),rankScore,coverage,minBouts,reliability,...(transfer<1?{limitedEvidence:true,transferWeight:transfer}:{}),supplementalWeight:factors.filter(f=>f.provisional).reduce((s,f)=>s+f.weight,0),eligible,reason:strengths.slice(0,2).map(f=>f.label).join(' + ')+' advantage',risk:risks[0]?.label||'Unmeasured matchup factors',...(counter?{counterResponse:counter}:{}),factors,summaries:[a,b],calibrated:false};
}
const PROGRESSION_VERSION='ufc-progression-v69-2',validCount=x=>Number.isSafeInteger(x)&&x>=0;
const methods=['ko','submission','decision'],MIN=5;
function observeProgression(profile,cutoff,rounds){
 const byId=new Map(),bad=new Set(),limit=rounds*300;
 if(!/^ufcstats:[a-f0-9]+$/i.test(profile?.fighterId||'')||!Array.isArray(profile.history))return [];
 const observed=Date.parse(profile.observedAt);
 if(!finite(observed)||observed>cutoff)return [];
 for(const r of profile.history){
  const id=String(r.boutKey||''),at=Date.parse(r.date),s=r.stats;
  // A full-distance decision establishes its format. An early finish alone does not.
  const format=r.scheduledRounds??(r.method==='decision'&&[900,1500].includes(s?.seconds)?s.seconds/300:null);
  if(format!==rounds||!id||!finite(at)||at>=cutoff||at>observed||typeof r.won!=='boolean'||!methods.includes(r.method)||!finite(s?.seconds)||s.seconds<=0||s.seconds>limit||r.method==='decision'&&s.seconds!==limit)continue;
  const x={id,at,seconds:s.seconds,method:r.method,won:r.won,sl:validCount(s.sl)&&validCount(s.sa)&&s.sl<=s.sa?s.sl:null,al:validCount(s.al)&&validCount(s.aa)&&s.al<=s.aa?s.al:null,
   tl:validCount(s.tl)&&validCount(s.ta)&&s.tl<=s.ta?s.tl:null,ol:validCount(s.ol)&&validCount(s.oa)&&s.ol<=s.oa?s.ol:null,
   sub:validCount(s.sub)?s.sub:null,
   ...Object.fromEntries(['head','body','leg'].map(k=>[k,validCount(s.sl)&&validCount(s[k])&&s[k]<=s.sl?s[k]:null]))};
  const old=byId.get(id);if(old&&JSON.stringify(old)!==JSON.stringify(x))bad.add(id);else if(!old)byId.set(id,x);
 }
 return [...byId.values()].filter(x=>!bad.has(x.id)).sort((a,b)=>b.at-a.at||a.id.localeCompare(b.id)).slice(0,20);
}
function progressionRate(rows,key){
 const sample=rows.filter(x=>validCount(x[key])),seconds=sample.reduce((a,x)=>a+x.seconds,0);
 return sample.length>=MIN&&seconds>=900?sample.reduce((a,x)=>a+x[key],0)*60/seconds:null;
}
function estimateProgression(left,right,{kickoff,now=Date.now(),rounds}={}){
 const kick=Date.parse(kickoff);
 if(!finite(kick)||!finite(now)||now>=kick||![3,5].includes(rounds)||!left?.fighterId||left.fighterId===right?.fighterId)return null;
 const a=observeProgression(left,now,rounds),b=observeProgression(right,now,rounds),all=new Map(),bad=new Set();
 for(const r of [...a,...b]){const old=all.get(r.id);if(old&&(old.at!==r.at||old.method!==r.method||old.seconds!==r.seconds||old.won===r.won))bad.add(r.id);else if(!old)all.set(r.id,r)}
 // Exclude conflicting bouts from both fighter samples and count a mirrored
 // head-to-head only once in the pooled distribution.
 const l=a.filter(r=>!bad.has(r.id)),h=b.filter(r=>!bad.has(r.id)),pool=[...all.values()].filter(r=>!bad.has(r.id));
 if(l.length<MIN||h.length<MIN||pool.length<MIN*2)return null;
 const weights=pool.map(r=>1/pool.length),mean=pool.reduce((s,r,i)=>s+r.seconds*weights[i],0);
 const methodShares=Object.fromEntries(methods.map(m=>[m,pool.filter(r=>r.method===m).length/pool.length]));
 const roundShares=Array.from({length:rounds},(_,i)=>({round:i+1,share:pool.filter(r=>Math.ceil(r.seconds/300)===i+1).length/pool.length}));
 const average=(a,b)=>a===null||b===null?null:(a+b)/2;
 const pace=[average(progressionRate(l,'sl'),progressionRate(h,'al')),average(progressionRate(h,'sl'),progressionRate(l,'al'))];
 const expectedMinutes=mean/60,scale=(x,m=expectedMinutes)=>x===null?null:x*m,pair=(a,b)=>({left:a,right:b});
 const strikes=pair(scale(pace[0]),scale(pace[1]));
 const takedowns=pair(scale(average(progressionRate(l,'tl'),progressionRate(h,'ol'))),scale(average(progressionRate(h,'tl'),progressionRate(l,'ol'))));
 const submissionAttempts=pair(scale(progressionRate(l,'sub')),scale(progressionRate(h,'sub')));
 const targetKeys=['head','body','leg'];
 const split=(rows,total)=>{const observed=rows.filter(r=>validCount(r.sl)&&targetKeys.every(k=>validCount(r[k]))&&targetKeys.reduce((n,k)=>n+r[k],0)===r.sl),landed=observed.reduce((n,r)=>n+r.sl,0),seconds=observed.reduce((n,r)=>n+r.seconds,0);return Object.fromEntries(targetKeys.map(k=>[k,total===null||observed.length<MIN||seconds<900||!landed?null:total*observed.reduce((n,r)=>n+r[k],0)/landed]))};
 const lt=split(l,strikes.left),rt=split(h,strikes.right),targets=Object.fromEntries(targetKeys.map(k=>[k,pair(lt[k],rt[k])]));
 // Expected exposure includes early stoppages. Round estimates are incremental
 // (not misleading full-distance cumulative pace).
 const roundsDetail=roundShares.map(x=>{const m=pool.reduce((n,r)=>n+Math.max(0,Math.min(300,r.seconds-(x.round-1)*300)),0)/pool.length/60;return {...x,reachShare:pool.filter(r=>r.seconds>(x.round-1)*300).length/pool.length,expectedMinutes:m,strikes:pair(scale(pace[0],m),scale(pace[1],m))}});
 return {version:PROGRESSION_VERSION,calibrated:false,rounds,sample:{left:l.length,right:h.length,distinct:pool.length},methodShares,roundShares,roundsDetail,expectedMinutes,strikes,takedowns,submissionAttempts,targets};
}

// The sole fixture forecast entry point for browser and headless consumers.
// Historical scoring functions remain stable so existing adaptive traces replay
// exactly. Career evidence is a fallback, not a silently promoted winner.
function forecast(g,{stats=[],careers=[],policy=null}={},now=Date.now()){
 const P=root.CurrentscyProductionForecast||(typeof require==='function'?require('./production-forecast.js'):null),
 C=root.CurrentscyUFCCareer||(typeof require==='function'?require('./ufc-career.js'):null),
 F=root.CurrentscyUFCFactors||(typeof require==='function'?require('./ufc-factor-learning.js'):null);
 const identity=P?.identity(g),kick=Date.parse(g?.date);
 if(!identity||!finite(kick)||!finite(now)||now>=kick||g.completed||/cancel|postpon|abandon|suspend|final|complete|in progress/i.test(g.status||''))return null;
 const sides=['away','home'].map(side=>g.competitors.find(x=>x.homeAway===side)),ids=[identity.awayId,identity.homeId];
 const summarySource=p=>['ufcalendar','fighterapi'].includes(p?.source);
 const checked=(p,i)=>{const observed=Date.parse(p?.observedAt||p?.bioObservedAt);return p?.fighterId&&norm(p.name)===norm(sides[i]?.team?.displayName)&&finite(observed)&&observed<=now&&(!summarySource(p)||(String(p.espnAthleteId)===String(ids[i])&&p.verification==='fixture-identity-matched-provider-summary'&&now-observed<=7*DAY))?p:null};
 const l=checked(stats[0],0),r=checked(stats[1],1),cl=checked(careers[0],0),cr=checked(careers[1],1);
 if([ [l,r],[cl,cr] ].some(([a,b])=>a&&b&&a.fighterId===b.fighterId)||[ [l,cl],[r,cr] ].some(([a,b])=>a&&b&&a.fighterId!==b.fighterId&&!summarySource(a)))return null;
 const established=project(l,r,now);
 let selected=established?.eligible?established:C?.project(cl,cr,now)||established;
 if(selected&&F)selected=F.apply(g,selected,selected.careerOnly?cl:l,selected.careerOnly?cr:r,now,policy);
 const roles=[l,r].map(x=>measuredRole(x,g,now));
 const progression=estimateProgression(l,r,{kickoff:g.date,rounds:g.scheduledRounds,now});
 if(!selected&&!progression)return null;
 const asOf=new Date(now).toISOString();
 const q=progression?{...progression,gameId:String(g.id),kickoff:g.date,ids,fighterIds:[l.fighterId,r.fighterId],capturedAt:asOf}:null;
 const output={...(selected||{version:VERSION,eligible:false,calibrated:false,reason:'Winner evidence insufficient'}),...(roles.some(Boolean)?{roleEvidence:roles}:{}),...(q?{fightProgression:q}:{}),...(selected?.side===0||selected?.side===1?{winnerId:ids[selected.side],winner:sides[selected.side].team.displayName}:{}),analysisRevision:P.ANALYSIS_REVISION};
 // Scope and date binding is identical to the team-sport archive contract.
 return P.checkpoint('ufc',g,output,now)||(!output.eligible?output:null);
}
function savedProgression(q,g,now=Date.now()){
 const P=root.CurrentscyProductionForecast||(typeof require==='function'?require('./production-forecast.js'):null),i=P?.identity(g),at=Date.parse(q?.capturedAt),kick=Date.parse(g?.date);
 if(!i||q?.version!==PROGRESSION_VERSION||q.calibrated!==false||q.gameId!==String(g.id)||Date.parse(q.kickoff)!==kick||!finite(at)||at>=kick||at>now||!['awayId','homeId'].every((k,j)=>q.ids?.[j]===i[k])||!Array.isArray(q.fighterIds)||q.fighterIds.length!==2||q.fighterIds[0]===q.fighterIds[1]||!q.fighterIds.every(x=>/^ufcstats:[a-f0-9]+$/i.test(x))||![3,5].includes(q.rounds)||g.scheduledRounds!=null&&q.rounds!==g.scheduledRounds)return null;
 const sample=q.sample;
 if(!sample||![sample.left,sample.right,sample.distinct].every(Number.isSafeInteger)||sample.left<MIN||sample.right<MIN||sample.distinct<MIN*2||sample.distinct>sample.left+sample.right||!finite(q.expectedMinutes)||q.expectedMinutes<=0||q.expectedMinutes>q.rounds*5)return null;
 const share=x=>finite(x)&&x>=0&&x<=1,near=(a,b)=>Math.abs(a-b)<1e-8,number=x=>x===null||finite(x)&&x>=0,validPair=x=>x&&number(x.left)&&number(x.right);
 if(!methods.every(k=>share(q.methodShares?.[k]))||!near(methods.reduce((s,k)=>s+q.methodShares[k],0),1)||!Array.isArray(q.roundShares)||!Array.isArray(q.roundsDetail)||q.roundShares.length!==q.rounds||q.roundsDetail.length!==q.rounds||!q.roundShares.every((r,j)=>r.round===j+1&&share(r.share))||!near(q.roundShares.reduce((s,r)=>s+r.share,0),1)||!q.roundsDetail.every((r,j)=>r.round===j+1&&r.share===q.roundShares[j].share&&share(r.reachShare)&&finite(r.expectedMinutes)&&r.expectedMinutes>=0&&r.expectedMinutes<=5&&validPair(r.strikes))||!near(q.roundsDetail.reduce((s,r)=>s+r.expectedMinutes,0),q.expectedMinutes)||![q.strikes,q.takedowns,q.submissionAttempts,...['head','body','leg'].map(k=>q.targets?.[k])].every(validPair))return null;
 if(['left','right'].some(side=>q.strikes[side]===null?q.roundsDetail.some(r=>r.strikes[side]!==null):q.roundsDetail.some(r=>r.strikes[side]===null)||!near(q.roundsDetail.reduce((s,r)=>s+r.strikes[side],0),q.strikes[side])))return null;
 if(['left','right'].some(side=>{const t=['head','body','leg'].map(k=>q.targets[k][side]);return t.some(v=>v!==null)&&(t.some(v=>v===null)||q.strikes[side]===null||!near(t.reduce((a,b)=>a+b,0),q.strikes[side]))}))return null;
 return q;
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
const api={VERSION,WEIGHTS,norm,summarize,measuredRole,counterResponse,project,forecast,PROGRESSION_VERSION,observeProgression,estimateProgression,savedProgression,backtest};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyUFC=api;
})(typeof window!=='undefined'?window:globalThis);

