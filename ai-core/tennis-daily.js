(function(root){'use strict';
const finite=Number.isFinite;
function day(value){const p=new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(value));const get=k=>p.find(x=>x.type===k)?.value;return get('year')+get('month')+get('day')}
function rank(p){if(!p||![0,1].includes(p.winner)||!finite(p.score)||!finite(p.coverage)||p.coverage<50||!p.summaries?.every(x=>x.n>=10))return null;const n=Math.min(...p.summaries.map(x=>x.n));return Math.abs(p.score)*p.coverage/100*n/(n+10)}
function build(models,now=Date.now()){const date=day(now),seen=new Set(),entries=[];for(const p of models||[]){const t=p?.target,asOf=Date.parse(p?.asOf),r=rank(p);if(!t||!finite(t.stamp)||day(t.stamp)!==date||!finite(asOf)||asOf>=t.stamp||asOf>now||r===null||seen.has(p.matchId)||!t.ids?.length||t.ids.length!==2||t.ids[0]===t.ids[1])continue;seen.add(p.matchId);entries.push({matchId:p.matchId,stamp:t.stamp,ids:t.ids,names:t.names,winner:t.names[p.winner],rankScore:r,coverage:p.coverage,model:p})}entries.sort((a,b)=>b.rankScore-a.rankScore||b.coverage-a.coverage||a.stamp-b.stamp||a.matchId.localeCompare(b.matchId));return {day:date,observedAt:new Date(now).toISOString(),qualified:entries.length,entries:entries.slice(0,10),calibrated:false}}
function current(board,now=Date.now()){return board?.day===day(now)&&Array.isArray(board.entries)}
const api={day,rank,build,current};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyTennisDaily=api;
})(typeof window!=='undefined'?window:globalThis);
