(function(root){'use strict';
const finite=Number.isFinite,M=typeof module!=='undefined'&&module.exports?require('./tennis.js'):root.CurrentscyTennis;
const P=()=>root.CurrentscyProductionForecast||(typeof require==='function'?require('./production-forecast.js'):null);
function day(value){const p=new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(value));const get=k=>p.find(x=>x.type===k)?.value;return get('year')+get('month')+get('day')}
function rank(p){if(!p||![0,1].includes(p.winner)||!finite(p.score)||!finite(p.coverage)||p.coverage<50||!p.summaries?.every(x=>x.n>=10))return null;const n=Math.min(...p.summaries.map(x=>x.n));return Math.abs(p.score)*p.coverage/100*n/(n+10)}
function build(models,now=Date.now(),limit=10,date=day(now)){
 const seen=new Set(),entries=[],rows=(models||[]).filter(p=>P().eligible('tennis',p)&&[0,1].includes(p.winner)&&p.target?.id===p.matchId);
 const targets=new Map();for(const p of rows){const t=p.target;if(!M.confirmedPair(t.ids,t.names)||!finite(t.stamp)||t.stamp<=now||day(t.stamp)!==date||!M.fixtureMatches(p,t,now,false))continue;const key=JSON.stringify([t.stamp,...t.ids.map(String)]);if(!targets.has(t.id))targets.set(t.id,new Map());const group=targets.get(t.id);if(!group.has(key))group.set(key,{target:t,rows:[]});group.get(key).rows.push(p)}
 for(const [id,fixtures] of targets){
  if(fixtures.size!==1)continue;const {target:t,rows}=fixtures.values().next().value,p=M.authoritativeForecast(rows,t,now,false),r=rank(p);if(r===null||seen.has(id))continue;seen.add(id);
  entries.push({matchId:id,stamp:t.stamp,ids:p.target.ids,names:p.target.names,winner:p.target.names[p.winner],rankScore:r,coverage:p.coverage,model:p});
 }
 entries.sort((a,b)=>b.rankScore-a.rankScore||b.coverage-a.coverage||a.stamp-b.stamp||a.matchId.localeCompare(b.matchId));return {modelVersion:M.VERSION,day:date,observedAt:new Date(now).toISOString(),qualified:entries.length,entries:entries.slice(0,limit),calibrated:false}
}
function current(board,now=Date.now()){return board?.day===day(now)&&Array.isArray(board.entries)&&new Set(board.entries.map(e=>e.matchId)).size===board.entries.length&&board.entries.every(e=>{const p=e.model,t=p?.target,at=Date.parse(p?.asOf);return P().eligible('tennis',p)&&t?.id===e.matchId&&M.confirmedPair(e.ids,e.names)&&M.confirmedPair(t?.ids,t?.names)&&e.matchId===p.matchId&&e.stamp===t.stamp&&finite(e.stamp)&&day(e.stamp)===board.day&&finite(at)&&at<e.stamp&&at<=now&&e.ids.every((id,i)=>String(id)===String(t.ids[i]))&&e.names.every((n,i)=>n===t.names[i])&&[0,1].includes(p.winner)&&e.winner===t.names[p.winner]})}
// Shared presentation grade for an immutable saved pre-match prediction.
function settlement(p,outcomes,now=Date.now()){
 const t=p?.target,at=Date.parse(p?.asOf);
 if(!t||!M.confirmedPair(t.ids,t.names)||![0,1].includes(p.winner)||!P().eligible('tennis',p)||!finite(at)||at>=t.stamp||at>now)return {status:'unverified',label:'Unverified'};
 const matches=(outcomes||[]).filter(o=>o?.forecastId===p.forecastId&&o.matchId===p.matchId&&M.settlementMatch(p,o,now));
 const signatures=new Set(matches.map(o=>JSON.stringify([!!o.exceptional,o.actualWinner,o.stamp])));
 if(signatures.size>1)return {status:'unverified',label:'Conflicting results'};
 if(matches.length){const o=matches[0];if(o.exceptional)return {status:'void',label:'Not graded'};const hit=t.ids[p.winner]===o.actualWinner;return {status:hit?'hit':'miss',label:hit?'✓ HIT':'✕ MISS',actual:t.names[t.ids.indexOf(o.actualWinner)]}}
 return {status:now<t.stamp?'pending':'unverified',label:now<t.stamp?'Pending':'Awaiting verified result'};
}
function lowerSettlement(p,o,now=Date.now()){
 const t=p?.target,at=Date.parse(p?.asOf),seen=Date.parse(o?.observedAt);
 if(!t||p.shadowOnly!==false||!M.confirmedPair(t.ids,t.names)||![0,1].includes(p.winner)||!finite(at)||at>=t.stamp||at>now)return {status:'unverified',label:'Unverified'};
 if(!o||o.matchId!==p.matchId||o.asOf!==p.asOf||o.stamp!==t.stamp||!finite(seen)||seen<t.stamp||seen>now||o.predicted!==p.winner||![0,1].includes(o.actual)||o.status!==(o.actual===p.winner?'hit':'miss')||!['live-tennis-detail','live-tennis-history','cito+valuebetennis','espn+valuebetennis'].includes(o.source)||!t.providerIds?.every((id,i)=>id===o.providerIds?.[i])||t.providerIds?.length!==2)return {status:now<t.stamp?'pending':'unverified',label:now<t.stamp?'Pending':'Awaiting verified result'};
 return {status:o.status,label:o.status==='hit'?'✓ HIT':'✕ MISS',actual:t.names[o.actual]};
}
const api={day,rank,build,current,settlement,lowerSettlement};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyTennisDaily=api;
})(typeof window!=='undefined'?window:globalThis);
