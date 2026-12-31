/* Professional boxing. Sports results only; no exchange, odds or MMA weights. */
(function(root){'use strict';
const VERSION='boxing-v69-1',DAY=86400000,finite=Number.isFinite,iso=t=>new Date(t).toISOString();
const normalize=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const names=v=>Array.isArray(v)&&v.length===2&&v.every(x=>normalize(x).includes(' '))&&normalize(v[0])!==normalize(v[1]);
const ids=v=>Array.isArray(v)&&v.length===2&&v.every(x=>typeof x==='string'&&x.length>0)&&v[0]!==v[1];
const day=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}(?:T|$)/.test(s)&&finite(Date.parse(s.slice(0,10)+'T00:00Z'))?s.slice(0,10):null;
const rounds=n=>typeof n!=='boolean'&&/^([1-9]|1[0-2])$/.test(String(n??''))?Number(n):null;
const pair=v=>v.map(normalize).sort().join('|');
function primary(x,now,final=false){
 const d=day(x?.date),p=[x?.a,x?.b],pid=p.map(v=>v?.id),pn=p.map(v=>v?.name),id=x?.id;
 if(!d||!/^((fx|bt)_[a-z0-9]+)$/i.test(id||'')||!ids(pid)||!pid.every(v=>/^fi_[a-z0-9]+$/i.test(v))||!names(pn))return null;
 const time=x.date_set!==false&&typeof x.start_time_utc==='string'&&/^\d{2}:\d{2}$/.test(x.start_time_utc)?Date.parse(d+'T'+x.start_time_utc+'Z'):null;
 const r={id,names:pn,ids:pid,day:d,start:finite(time)?time:null,dateConfirmed:x.date_set!==false,rounds:rounds(x.rounds_scheduled),observedAt:iso(now)};
 if(!final)return x.kind&&x.kind!=='professional'?null:r;
 if(x.kind!=='professional'||x.status!=='completed'||x.disputed===true||x.outcome!=='win'||!pid.includes(x.winner?.id)||Date.parse(d+'T00:00Z')>=now)return null;
 return {...r,winner:pid.indexOf(x.winner.id)};
}
function rapid(x,now,final=false){
 const d=day(x?.date),p=[x?.fighters?.fighter_1,x?.fighters?.fighter_2],pid=p.map(v=>v?.fighter_id),pn=p.map(v=>v?.full_name),id=x?.id;
 if(!d||typeof id!=='string'||!id||!ids(pid)||!names(pn))return null;
 const r={id,names:pn,ids:pid,day:d,rounds:rounds(x.scheduled_rounds),division:typeof x.division?.name==='string'?x.division.name:null,observedAt:iso(now)};
 if(!final)return x.status==='NOT_STARTED'?r:null;
 if(x.status!=='FINISHED'||Date.parse(d+'T00:00Z')>=now||p.filter(x=>x.winner===true).length!==1||p.filter(x=>x.winner===false).length!==1)return null;
 const method=String(x.results?.outcome||'').toUpperCase(),kind=['KO','TKO','RTD'].includes(method)?'stoppage':['UD','SD','MD','PTS','DECISION'].includes(method)?'decision':null,end=Number(x.results?.round);
 return {...r,winner:p.findIndex(x=>x.winner===true),method:kind,endRound:kind&&Number.isInteger(end)&&end>=1&&end<=12?end:null};
}
function unique(rows){
 const map=new Map(),bad=new Set();for(const r of rows||[]){if(!r?.id)continue;const old=map.get(r.id),key=v=>JSON.stringify([v.ids,v.names,v.day,v.start,v.rounds,v.winner,v.method,v.endRound]);
 if(old&&key(old)!==key(r))bad.add(r.id);else if(!old)map.set(r.id,r)}return [...map.values()].filter(r=>!bad.has(r.id));
}
function fixtures(schedule,other,now){
 const a=unique(schedule),b=unique(other),out=[];
 for(const x of a){if(!finite(x.start)||x.start<=now||!x.rounds)continue;const matches=b.filter(y=>y.day===x.day&&pair(y.names)===pair(x.names)&&y.rounds===x.rounds);
 if(matches.length!==1||a.filter(y=>y.day===x.day&&pair(y.names)===pair(x.names)).length!==1)continue;
 const y=matches[0],order=x.names.map(n=>y.names.findIndex(v=>normalize(v)===normalize(n)));if(order.some(i=>i<0))continue;
 out.push({...x,rapidId:y.id,rapidIds:order.map(i=>y.ids[i]),division:y.division,verified:true})}
 return out.sort((a,b)=>a.start-b.start||a.id.localeCompare(b.id));
}
function profile(rows,id,fixture,now){
 const F=root.CurrentscyFormIntegrityV69||(typeof require==='function'?require('./form-integrity-v69.js'):null),cut=Date.parse(fixture.day+'T00:00Z');
 const history=unique(rows).filter(r=>r.ids.includes(id)&&r.id!==fixture.rapidId&&Date.parse(r.day+'T00:00Z')<cut&&Date.parse(r.day+'T00:00Z')<now-DAY&&Date.parse(r.observedAt)<=now).sort((a,b)=>b.day.localeCompare(a.day)||a.id.localeCompare(b.id)).slice(0,20);
 const form=F?.summarize(history.map(r=>({id:r.id,at:r.day+'T00:00Z',result:r.ids[r.winner]===id?'W':'L'})),{fixtureId:fixture.rapidId,kickoff:fixture.start,now});
 const comparable=history.filter(r=>r.rounds===fixture.rounds&&r.method&&r.endRound&&r.endRound<=fixture.rounds);
 const I=root.CurrentscyPlayerIntelligence||(typeof require==='function'?require('./player-intelligence-v647.js'):null),roleEvidence=I?.roleProfile({sport:'boxing',gameId:fixture.rapidId,kickoff:iso(fixture.start),now,playerId:id,metric:'endRound',rows:comparable.map(r=>({gameId:r.id,date:r.day+'T00:00Z',endRound:r.endRound}))});
 return {id,form,...(roleEvidence?.sample?{roleEvidence}:{}),comparable:comparable.map(r=>({method:r.method,endRound:r.endRound,won:r.ids[r.winner]===id,id:r.id}))};
}
// Match demonstrated professional stoppage/decision success with the
// opposing fighter's observed susceptibility in the same scheduled format.
function methodMatchup(profiles){
 const shared=new Set(profiles[0].comparable.map(x=>x.id).filter(id=>profiles[1].comparable.some(y=>y.id===id))),sides=profiles.map(p=>p.comparable.filter(x=>!shared.has(x.id)));
 if(sides.some(x=>x.length<5))return null;
 const rates=sides.map(xs=>{const n=xs.length,rate=(method,won)=>(xs.filter(x=>x.method===method&&x.won===won).length+1)/(n+4);return {n,stoppageWin:rate('stoppage',true),stoppageLoss:rate('stoppage',false),decisionWin:rate('decision',true),decisionLoss:rate('decision',false)}});
 const scores=rates.map((x,i)=>Math.sqrt(x.stoppageWin*rates[1-i].stoppageLoss)+Math.sqrt(x.decisionWin*rates[1-i].decisionLoss));
 return {policy:'boxing-comparable-method-matchup-v1',rates,edge:scores[0]-scores[1],weight:.2*Math.min(...rates.map(x=>x.n/(x.n+5))),scope:'Observed same-format professional bout endings; not inferred tactics or future stoppage probability'};
}
function projection(f,history,now){
 if(!f?.verified||!ids(f.rapidIds)||!finite(f.start)||f.start<=now||!f.rounds)return null;
 const p=f.rapidIds.map(id=>profile(history,id,f,now)),windows=p.map(x=>x.form?.windows?.[10]);
 const enough=windows.every(x=>x&&x.n>=5);
 const rates=enough?windows.map(x=>(x.w+1)/(x.n+2)):null,counter=methodMatchup(p),baseEdge=rates?rates[0]-rates[1]:null,edge=baseEdge===null?null:counter?baseEdge*(1-counter.weight)+counter.edge*counter.weight:baseEdge,winner=edge!==null&&Math.abs(edge)>=.15?Number(edge<0):null;
 // Descriptive comparable bout endings, not a calibrated fight probability.
 const seen=new Map();for(const r of p.flatMap(x=>x.comparable))seen.set(r.id,r);
 const pool=[...seen.values()],methods=pool.length>=10&&p.every(x=>x.comparable.length>=4)?{n:pool.length,stoppages:pool.filter(x=>x.method==='stoppage').length,decisions:pool.filter(x=>x.method==='decision').length,endingRounds:Array.from({length:f.rounds},(_,i)=>pool.filter(x=>x.endRound===i+1).length)}:null;
 const result={version:VERSION,fixtureId:f.id,rapidId:f.rapidId,ids:f.ids,rapidIds:f.rapidIds,start:f.start,asOf:iso(now),winner,profiles:p.map(x=>({id:x.id,form:x.form,...(x.roleEvidence?{roleEvidence:x.roleEvidence}:{})})),methods,...(counter?{methodMatchup:counter}:{}),calibrated:false,reason:'Recent professional result form and comparable opponent method matchup when observed; round-level calibration not established'};
 const P=root.CurrentscyProductionForecast||(typeof require==='function'?require('./production-forecast.js'):null);return P.boxingEntry(result,f,now);
}
// Verified results only from the already connected primary provider. No odds,
// title-price metadata, inferred scorecards or unverifiable amateur wins.
function primaryHistory(x,now){
 const d=day(x?.date),p=[x?.a,x?.b],pid=p.map(v=>v?.id),pn=p.map(v=>v?.name),id=x?.id,k=x?.kind,quality=x?.result_check?.level;
 if(!d||Date.parse(d+'T00:00Z')>=now||!/^bt_[a-z0-9]+$/i.test(id||'')||!ids(pid)||!pid.every(v=>/^fi_[a-z0-9]+$/i.test(v))||!names(pn)||!['professional','amateur','olympic'].includes(k)||x.status!=='completed'||x.disputed===true||!['win','draw'].includes(x.outcome)||x.outcome==='win'&&!pid.includes(x.winner?.id)||x.outcome==='draw'&&x.winner?.id||!/^(confirmed|official)$/.test(quality||'')&&x.official_sheet!==true||/^(WO|DQ|NC)$/i.test(x.method||''))return null;
 const event=typeof x.event==='string'?x.event.slice(0,160):'',stage=typeof x.stage==='string'?x.stage.slice(0,60):'',title=typeof x.titles==='string'?x.titles.slice(0,160):'';
 const name=(event+' '+title).toLowerCase(),level=k==='professional'?(/\b(?:world|wba|wbc|ibf|wbo)\b/.test(title.toLowerCase())?'professional-title':'professional'):k==='olympic'?'olympic':/\bworld\b.*\b(?:championships?|cup)\b/.test(name)?'world-amateur':/\b(?:european|pan american|asian|african|oceania|continental|commonwealth|international)\b.*\b(?:championships?|games|cup|tournament)\b/.test(name)?'international-amateur':/\b(?:national|state)\b.*\b(?:championships?|games|cup|tournament)\b/.test(name)?'national-amateur':'amateur-unclassified';
 return {id,ids:pid,names:pn,day:d,kind:k,level,stage,winner:x.outcome==='draw'?null:pid.indexOf(x.winner.id),rounds:rounds(x.rounds_scheduled),source:'boxingapi-result-check',observedAt:iso(now)};
}
const levelWeights={'professional-title':1.15,professional:1,olympic:.9,'world-amateur':.8,'international-amateur':.65,'national-amateur':.50,'amateur-unclassified':.35};
function primaryHistoryUnique(rows){
 const map=new Map(),bad=new Set();
 for(const r of rows||[]){if(!r||r.source!=='boxingapi-result-check'||!ids(r.ids)||!names(r.names)||!day(r.day)||!Object.hasOwn(levelWeights,r.level)||!['professional','amateur','olympic'].includes(r.kind)||r.winner!==null&&![0,1].includes(r.winner)||!r.id||!finite(Date.parse(r.observedAt)))continue;
  const signature=JSON.stringify([r.ids,r.names,r.day,r.kind,r.level,r.stage,r.winner,r.rounds]),old=map.get(r.id);if(old&&old.signature!==signature)bad.add(r.id);else if(!old)map.set(r.id,{signature,r});
 }
 return [...map].filter(([k])=>!bad.has(k)).map(([,x])=>x.r)
}
function weightedProfile(rows,id,cut,now){
 const before=primaryHistoryUnique(rows).filter(r=>Date.parse(r.day+'T00:00Z')<cut&&Date.parse(r.day+'T00:00Z')<now&&Date.parse(r.observedAt)<=now),own=before.filter(r=>r.ids.includes(id)).sort((a,b)=>b.day.localeCompare(a.day)||a.id.localeCompare(b.id)),pro=own.filter(r=>r.kind==='professional'),amateur=own.filter(r=>r.kind!=='professional');
 const chosen=(pro.length>=5?pro:[...pro,...amateur]).sort((a,b)=>b.day.localeCompare(a.day)||a.id.localeCompare(b.id)).slice(0,20),counts={},opposition={known:0,unknown:0},byResult={wins:0,losses:0,draws:0};let weight=0,evidence=0;
 for(const r of chosen){const opponent=r.ids.find(x=>x!==id),cutoff=Date.parse(r.day+'T00:00Z'),history=before.filter(x=>x.id!==r.id&&x.ids.includes(opponent)&&Date.parse(x.day+'T00:00Z')<cutoff&&x.kind===r.kind).sort((a,b)=>b.day.localeCompare(a.day)).slice(0,12);
  const rate=history.length>=3?(history.reduce((s,x)=>s+(x.winner===null?.5:Number(x.ids[x.winner]===opponent)),0)+2)/(history.length+4):.5;
  opposition[history.length>=3?'known':'unknown']++;
  const outcome=r.winner===null?.5:Number(r.ids[r.winner]===id),recency=Math.max(.50,1-(cut-Date.parse(r.day+'T00:00Z'))/(10*365*DAY)),level=levelWeights[r.level],stage=r.kind!=='professional'&&level>=.65&&/^(?:semi[- ]?final|final)$/i.test(r.stage?.trim()||'')?1.05:1;
  const w=level*recency*stage*(outcome===.5?1:outcome===1?.75+.5*rate:1.25-.5*rate);
  weight+=w;evidence+=w*outcome;counts[r.level]=(counts[r.level]||0)+1;byResult[outcome===1?'wins':outcome===0?'losses':'draws']++;
 }
 return {id,sample:chosen.length,professional:chosen.filter(r=>r.kind==='professional').length,amateur:chosen.filter(r=>r.kind==='amateur').length,olympic:chosen.filter(r=>r.kind==='olympic').length,weight,formScore:(evidence+2)/(weight+4),levels:counts,opposition,...byResult,available:chosen.length>=5&&weight>=2.5};
}
function primaryProjection(f,rows,now){
 const cut=Date.parse(f?.day+'T00:00Z'),deadline=finite(f?.start)?f.start:cut;
 if(!f?.id||!ids(f.ids)||!names(f.names)||f.dateConfirmed!==true||!finite(cut)||deadline<=now)return null;
 const profiles=f.ids.map(id=>weightedProfile(rows,id,cut,now)),edge=profiles.every(p=>p.available)?profiles[0].formScore-profiles[1].formScore:null;
 return {policy:'boxing-primary-weighted-history-v1',fixtureId:f.id,ids:f.ids,day:f.day,start:f.start??null,asOf:iso(now),profiles,winner:edge!==null&&Math.abs(edge)>=.15?Number(edge<0):null,calibrated:false,researchOnly:true,reason:'Opposition-adjusted observed result form; Olympic and higher-level amateur evidence weighted below comparable professional evidence. Unknown opposition remains neutral.'};
}
function settle(forecasts,primaryRows,rapidRows,now){
 const a=unique(primaryRows),b=unique(rapidRows),out=[];
 for(const p of forecasts||[]){const P=root.CurrentscyProductionForecast||(typeof require==='function'?require('./production-forecast.js'):null);if(!P.eligible('boxing',p)||![0,1].includes(p.winner)||!finite(Date.parse(p.asOf))||Date.parse(p.asOf)>=p.start||p.start>=now)continue;
 const rr=b.find(r=>r.id===p.rapidId);if(!rr||rr.day!==iso(p.start).slice(0,10)||!rr.ids.every(id=>p.rapidIds.includes(id)))continue;
 const matches=a.filter(r=>r.day===rr.day&&r.ids.every(id=>p.ids.includes(id))&&pair(r.names)===pair(rr.names));
 if(matches.length!==1)continue;const pp=matches[0],i=p.ids.indexOf(pp.ids[pp.winner]),j=p.rapidIds.indexOf(rr.ids[rr.winner]);if(i<0||i!==j)continue;
 out.push({fixtureId:p.fixtureId,actual:i,predicted:p.winner,status:i===p.winner?'hit':'miss',observedAt:iso(now),sources:[pp.id,rr.id]})}
 return out;
}
const api={VERSION,primary,rapid,unique,fixtures,profile,methodMatchup,projection,primaryHistory,primaryHistoryUnique,weightedProfile,primaryProjection,settle};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyBoxingV69=api;
})(typeof window!=='undefined'?window:globalThis);
