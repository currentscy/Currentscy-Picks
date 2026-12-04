/* V4.0.1 — NFL weekly Top 5. Pure, time-zone-aware fixture selector.
 * NFL gameweeks are Thursday through Wednesday in Pacific time; ESPN
 * week numbers label the group when supplied. No fabricated forecasts.
 * NBA/soccer/other daily sports must keep using topWinnersForDay.
 */
(function(root){
'use strict';
const DAY=86400000;
const tz='America/Los_Angeles';
const formatter=new Intl.DateTimeFormat('en-US',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit'});
function pacificDate(value){
 const date=new Date(value);
 if(!Number.isFinite(date.getTime()))return null;
 const parts=formatter.formatToParts(date);
 const n=type=>Number(parts.find(p=>p.type===type)?.value);
 const year=n('year'),month=n('month'),day=n('day');
 return Number.isInteger(year)&&Number.isInteger(month)&&Number.isInteger(day)
  ?Date.UTC(year,month-1,day):null;
}
function thursdayKey(value){
 const local=pacificDate(value);
 if(local===null)return null;
 const offset=(new Date(local).getUTCDay()+3)%7;
 return new Date(local-offset*DAY).toISOString().slice(0,10);
}
function rangeLabel(key){
 if(!key)return 'Upcoming NFL week (Pacific)';
 const start=new Date(key+'T12:00:00Z');
 const end=new Date(start.getTime()+6*DAY);
 const f=d=>new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',timeZone:'UTC'}).format(d);
 return f(start)+'–'+f(end)+' (Pacific)';
}
function eligible(g,now){
 const kickoff=Date.parse(g?.date);
 return g&&g.id!=null&&Number.isFinite(kickoff)&&kickoff>now&&
  g.completed!==true&&!/final|post|complete|cancel|postpon/i.test(String(g.status||''));
}
function selectNFLWeekly(games,forecasts={},now=Date.now()){
 const next=(Array.isArray(games)?games:[]).filter(g=>eligible(g,now))
  .sort((a,b)=>Date.parse(a.date)-Date.parse(b.date));
 const groups=new Map();
 for(const g of next){
  const key=thursdayKey(g.date);
  if(!key)continue;
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(g);
 }
 // Prefer a full five-game board. If a gameweek is almost over, display
 // the next gameweek rather than giving users an artificial one-game Top 5.
 const weeks=[...groups.entries()].sort(([a],[b])=>a.localeCompare(b));
 const chosen=weeks.find(([,rows])=>rows.length>=5)||weeks[0]||null;
 if(!chosen)return {ranked:[],remaining:0,eligibleRanked:0,weekNumber:null,
  weekKey:null,label:'Upcoming NFL week (Pacific)',nextWeek:false};
 const [key,slate]=chosen;
 const official=slate.map(g=>Number(g.week)).filter(w=>Number.isInteger(w)&&w>=1&&w<=22);
 const counts=new Map();
 for(const w of official)counts.set(w,(counts.get(w)||0)+1);
 const weekNumber=[...counts].sort((a,b)=>b[1]-a[1]||a[0]-b[0])[0]?.[0]??null;
 const ranked=slate.filter(g=>Number.isFinite(forecasts?.[g.id]?.rankScore))
  .sort((a,b)=>forecasts[b.id].rankScore-forecasts[a.id].rankScore||Date.parse(a.date)-Date.parse(b.date))
  .slice(0,5);
 const nextWeek=weeks[0][0]!==key;
 return {ranked,remaining:slate.length,
  eligibleRanked:slate.filter(g=>Number.isFinite(forecasts?.[g.id]?.rankScore)).length,
  weekNumber,weekKey:key,nextWeek,
  label:(weekNumber===null?'NFL Week':'Week '+weekNumber)+' · '+rangeLabel(key)};
}
const api={selectNFLWeekly,thursdayKey,rangeLabel};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
root.CurrentscyWeeklyPicks=api;
})(typeof window!=='undefined'?window:globalThis);
