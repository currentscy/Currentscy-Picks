/* Independent selection-level, prospective, paired validation. Conditional promotion only after independent paired validation. */
'use strict';
const VERSION='selection-quality-1.05-v1',finite=Number.isFinite,ts=Date.parse;
function supported(p){return (finite(p?.historySample)&&p.historySample>=10)||(finite(p?.coverage)&&p.coverage>=70)||(finite(p?.nflIntelligence?.factorCount)&&p.nflIntelligence.factorCount>=5)||(finite(p?.soccerIntelligence?.awayGames)&&finite(p?.soccerIntelligence?.homeGames)&&Math.min(p.soccerIntelligence.awayGames,p.soccerIntelligence.homeGames)>=12)}
function ordered(rows,n){return rows.map((p,i)=>({p,i})).sort((a,b)=>b.p.score*(b.p.supported===true?1.05:1)-a.p.score*(a.p.supported===true?1.05:1)||a.i-b.i).slice(0,n).map(x=>x.p.id)}
const scopes=['nba','ncaab','nhl','mlb','ncaa','tennis','ufc',...['eng.1','esp.1','ita.1','ger.1','fra.1','uefa.champions','uefa.europa','usa.1','mex.1','all'].map(x=>'soccer:'+x)];
const keys=[...scopes.flatMap(x=>[x+'|top',x+'|upset']),'nfl|upset'];
function active(report,scope,kind,now){
 const key=scope+'|'+kind,p=report?.groups?.[key],v=p?.validation;
 if(!keys.includes(key)||report?.schemaVersion!==1||report.version!==VERSION||!finite(ts(report.generatedAt))||ts(report.generatedAt)>now||now-ts(report.generatedAt)>48*3600000||p?.state!=='active'||p.scope!==scope||p.kind!==kind||p.policy!==VERSION||!p.activationId||!finite(ts(p.activatedAt))||ts(p.activatedAt)>now||!v||v.qualified!==true||![v.train?.games,v.holdout?.games,v.train?.delta,v.holdout?.delta].every(finite)||v.train.games<100||v.holdout.games<50||v.train.delta<=0||v.holdout.delta<.05||!finite(ts(v.lastResultAt))||ts(v.lastResultAt)>ts(p.activatedAt))return null;
 return p
}
function freeze(scope,kind,key,rows,actual,now,manifest=null){
 if(!keys.includes(scope+'|'+kind)||!key||!Array.isArray(rows)||!Array.isArray(actual)||!actual.length||rows.length<actual.length||new Set(rows.map(p=>p.id)).size!==rows.length||rows.some(p=>!p.id||!p.recordId||!finite(p.score)||p.score<0||p.score>1||!finite(ts(p.kickoff))||ts(p.kickoff)<=now))return null;
 const baseline=rows.slice(0,actual.length).map(p=>p.id);if(JSON.stringify(baseline)!==JSON.stringify(actual))return null;
 const candidate=ordered(rows,baseline.length),policy=active(manifest,scope,kind,now);return {id:[VERSION,scope,kind,key].join('|'),version:VERSION,scope,kind,key,capturedAt:new Date(now).toISOString(),rows,baseline,candidate,published:(policy?candidate:baseline).slice(),activationId:policy?.activationId||null,active:!!policy}
}
function grade(c,predictions,results,now){
 if(!c||c.version!==VERSION||c.id!==[VERSION,c.scope,c.kind,c.key].join('|')||!finite(ts(c.capturedAt))||!c.rows?.length||!c.baseline?.length||new Set(c.rows.map(x=>x.id)).size!==c.rows.length||JSON.stringify(c.baseline)!==JSON.stringify(c.rows.slice(0,c.baseline.length).map(x=>x.id))||JSON.stringify(c.candidate)!==JSON.stringify(ordered(c.rows,c.baseline.length))||!keys.includes(c.scope+'|'+c.kind)||c.active!==!!c.activationId||JSON.stringify(c.published)!==JSON.stringify(c.activationId?c.candidate:c.baseline)||c.rows.some(x=>!finite(ts(x.kickoff))||ts(x.kickoff)<=ts(c.capturedAt)||!finite(x.score)))return null;
 const by=new Map(predictions.map(p=>[p.id,p])),rs=new Map(results.map(r=>[r.id,r])),selected=new Set([...c.baseline,...c.candidate]),actual=new Map(),observed=[];
 for(const x of c.rows.filter(x=>selected.has(x.id))){
 const p=by.get(x.recordId),r=rs.get(x.recordId),start=ts(x.kickoff);if(!p||!r||p.scope!==c.scope||p.kind!=='selection_shadow'||p.gameId!==x.id||p.winnerId!==x.winnerId||p.rankScore!==x.score||ts(p.kickoff)!==start||ts(p.capturedAt)!==ts(c.capturedAt)||!finite(ts(r.observedAt))||ts(r.observedAt)<start||ts(r.observedAt)>now||!['hit','miss'].includes(r.status)||!String(r.source||'').startsWith('https://site.api.espn.com/')||c.scope.startsWith('soccer:')&&r.regulationVerified!==true)return null;
 const winner=r.actualOutcome==='draw'?'draw':r.actualWinnerId;if(![...p.sides.map(s=>s.id),'draw'].includes(winner)||(winner===p.winnerId)!==(r.status==='hit'))return null;
 if(c.published.includes(x.id)&&!predictions.some(b=>b.scope===c.scope&&b.kind===c.kind&&String(b.boardKey)===String(c.key)&&b.gameId===x.id&&b.winnerId===x.winnerId&&b.rank===c.published.indexOf(x.id)+1&&b.rankScore===x.score&&ts(b.kickoff)===start&&ts(b.capturedAt)<=ts(c.capturedAt)))return null;
 actual.set(x.id,Number(r.status==='hit'));observed.push(ts(r.observedAt));
 }
 return {id:c.id,group:c.scope+'|'+c.kind,captured:ts(c.capturedAt),kickoff:Math.min(...c.rows.map(x=>ts(x.kickoff))),observed:Math.max(...observed),games:c.baseline.length,b:c.baseline.reduce((n,id)=>n+actual.get(id),0),c:c.candidate.reduce((n,id)=>n+actual.get(id),0),changed:c.candidate.filter(id=>!c.baseline.includes(id)).length,activationId:c.activationId||null,physical:c.rows.filter(x=>selected.has(x.id)).map(x=>x.id+'|'+x.kickoff)}
}
function metrics(rows){const games=rows.reduce((n,x)=>n+x.games,0),b=rows.reduce((n,x)=>n+x.b,0),c=rows.reduce((n,x)=>n+x.c,0);return {cohorts:rows.length,games,baselineHits:b,candidateHits:c,delta:games?(c-b)/games:null,changed:rows.reduce((n,x)=>n+x.changed,0)}}
function prefix(rows,min){let count=0,i=0;while(i<rows.length&&count<min)count+=rows[i++].games;return rows.slice(0,i)}
function evaluate(rows){const sorted=rows.filter(x=>!x.activationId).sort((a,b)=>a.kickoff-b.kickoff||a.id.localeCompare(b.id)),train=prefix(sorted,100),tm=metrics(train),boundary=tm.games>=100?Math.max(...train.map(x=>x.observed)):Infinity,hold=prefix(sorted.filter(x=>x.captured>boundary&&x.kickoff>boundary),50),hm=metrics(hold);return {train:tm,holdout:hm,qualified:tm.games>=100&&hm.games>=50&&tm.delta>0&&hm.delta>=.05,active:false,lastResultAt:hold.length?new Date(Math.max(...hold.map(x=>x.observed))).toISOString():null,reason:'Fixed prospective split, no reconstructed results'}}
function next(scope,kind,prior,rows,now){
 const v=evaluate(rows),base={scope,kind,policy:VERSION};
 if(prior?.state==='rolled_back'&&prior.policy===VERSION&&prior.scope===scope&&prior.kind===kind)return prior;
 if(prior?.state==='active'){
  const monitor=metrics(prefix(rows.filter(x=>x.activationId===prior.activationId&&x.captured>=ts(prior.activatedAt)).sort((a,b)=>b.kickoff-a.kickoff),50));
  if(monitor.games>=50&&monitor.delta<=-.03)return {...prior,state:'rolled_back',monitor,rolledBackAt:new Date(now).toISOString(),reason:'Paired selection accuracy deteriorated'};
  if(active({schemaVersion:1,version:VERSION,generatedAt:new Date(now).toISOString(),groups:{[scope+'|'+kind]:prior}},scope,kind,now))return {...prior,monitor};
  return {...base,state:'hold',validation:v,reason:'Invalid prior policy'}
 }
 return v.qualified?{...base,state:'active',validation:v,activatedAt:new Date(now).toISOString(),activationId:VERSION+'|'+scope+'|'+kind+'|'+new Date(now).toISOString(),monitor:metrics([]),reason:'Independent paired selection holdout passed'}:{...base,state:'hold',validation:v,reason:'Awaiting independent paired selection outcomes'}
}
function report(captures,predictions,results,now,previous=null){
 const groups=Object.fromEntries(keys.map(k=>{const [scope,kind]=k.split('|');return [k,{scope,kind,captured:0,settled:0,rows:[],physical:new Set()}]})),seen=new Set();
 for(const c of [...captures].sort((a,b)=>ts(a.capturedAt)-ts(b.capturedAt))){if(seen.has(c.id))continue;seen.add(c.id);const k=c.scope+'|'+c.kind,g=groups[k];if(!g)continue;g.captured++;const row=grade(c,predictions,results,now);if(row&&!row.physical.some(id=>g.physical.has(id))){row.physical.forEach(id=>g.physical.add(id));g.rows.push(row);g.settled++}}
 for(const [k,g] of Object.entries(groups)){Object.assign(g,next(g.scope,g.kind,previous?.version===VERSION?previous.groups?.[k]:null,g.rows,now));delete g.rows;delete g.physical}
 return {schemaVersion:1,version:VERSION,generatedAt:new Date(now).toISOString(),groups,active:Object.values(groups).some(g=>g.state==='active')}
}
module.exports={VERSION,keys,supported,ordered,active,freeze,grade,evaluate,next,report};
