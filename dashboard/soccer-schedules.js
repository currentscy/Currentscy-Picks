/* Display schedules only. No cross-provider IDs or entries in forecast / result caches. */
(function(root){
 'use strict';
 const DAY=86400000;
 // OpenFootball football.json is public domain. Match clocks are local to the league.
 const europe={
  'eng.1':['en.1','Premier League','London','English Premier League'],
  'eng.2':['en.2','EFL Championship','London','English Championship'],
  'esp.1':['es.1','La Liga','Madrid','Spain Primera División'],
  'ger.1':['de.1','Bundesliga','Berlin','Deutsche Bundesliga'],
  'ita.1':['it.1','Serie A','Rome','Italian Serie A'],
  'fra.1':['fr.1','Ligue 1','Paris','French Ligue 1'],
  'ned.1':['nl.1','Eredivisie','Amsterdam','Netherlands Eredivisie'],
  'por.1':['pt.1','Primeira Liga','Lisbon','Portuguese Primeira Liga']
 };
 const clocks=new Map();
 function localClock(t,zone){
  if(!clocks.has(zone))clocks.set(zone,new Intl.DateTimeFormat('en-GB',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}));
  const v=Object.fromEntries(clocks.get(zone).formatToParts(t).map(p=>[p.type,p.value]));
  return v.year+'-'+v.month+'-'+v.day+'T'+v.hour+':'+v.minute;
 }
 function kickoff(date,time,zone){
  if(!/^\d{4}-\d\d-\d\d$/.test(date)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))return null;
  const label=date+'T'+time,utc=Date.parse(label+'Z');
  if(!Number.isFinite(utc))return null;
  // These eight leagues use UTC through UTC+2. Reject DST gaps and ambiguous times.
  const matches=[utc,utc-3600000,utc-7200000].filter(t=>localClock(t,zone)===label);
  return matches.length===1?matches[0]:null;
 }
 function season(now){
  const d=new Date(now),year=d.getUTCFullYear()-(d.getUTCMonth()<6?1:0);
  return year+'-'+String(year+1).slice(-2);
 }
 function fixtures(league,data,now){
  const def=europe[league],year=season(now);
  if(!def||!Array.isArray(data?.matches)||data.name!==def[3]+' '+year.replace('-','/'))return [];
  const rows=new Map(),bad=new Set();
  for(const m of data.matches){
   if(!m||m.score!=null||m.status&&!/^scheduled$/i.test(m.status)||m.cancelled||m.postponed||!m.time)continue;
   const [home,away]=[m.team1,m.team2].map(v=>typeof v==='string'?v.trim():'');
   if(!home||!away||home===away||home.length>100||away.length>100)continue;
   const t=kickoff(m.date,m.time,'Europe/'+def[2]);
   if(t==null||t<=now||t>now+7*DAY)continue;
   const key=JSON.stringify([home,away]),date=new Date(t).toISOString();
   if(rows.has(key)&&rows.get(key).date!==date)bad.add(key);
   rows.set(key,{league,label:def[1],date,home,away,scheduleOnly:true});
  }
  return [...rows].filter(([key])=>!bad.has(key)).map(([,row])=>row);
 }
 // Never merge teams by name or guess a mapping. Prefer the entire verified
 // competition, even on a quiet week. Fill gaps only for missing schedules.
 async function backup(covered,now,request=fetch){
  const missing=Object.keys(europe).filter(id=>!covered.has(id));
  const results=await Promise.allSettled(missing.map(async id=>{
   const url='https://raw.githubusercontent.com/openfootball/football.json/master/'+season(now)+'/'+europe[id][0]+'.json';
   const r=await request(url,{signal:AbortSignal.timeout(5500),credentials:'omit',referrerPolicy:'no-referrer'});
   return r.ok?fixtures(id,await r.json(),now):[];
  }));
  return results.flatMap(r=>r.status==='fulfilled'?r.value:[]).sort((a,b)=>a.date.localeCompare(b.date));
 }
 function pool(snapshot,now,R){
  if(!R.validSnapshot(snapshot,now)||!snapshot.competitions.length)return null;
  const day=t=>localClock(t,'America/Los_Angeles').slice(0,10).replaceAll('-','');
  const observed=Date.parse(snapshot.observedAt);
  if(snapshot.day!==day(observed))return null;
  const carried=snapshot.day!==day(now),seen=new Set(),rows=[],labels=[],limited=[];
  for(const c of snapshot.competitions){
   if(seen.has(c.id))return null;
   seen.add(c.id);labels.push([c.id,c.label]);
   if(c.coverage&&c.coverage!=='14-day'&&!(c.coverage==='visibility-window'&&c.windowDays>=R.visibilityDays(c.id)))limited.push(c.id);
   for(const e of c.games){
    const t=Date.parse(e.date),g=e.game,sides=g.competitors;
    if(!Array.isArray(sides)||sides.length!==2||!['home','away'].every(k=>sides.some(s=>s.homeAway===k&&s.team?.id&&s.team.displayName))||
       String(sides[0].team.id)===String(sides[1].team.id)||!e.id)continue;
    // Midnight must not discard tomorrow's confirmed games or replay a stale live score.
    if(carried&&(t<=now||g.completed||g.statusState==='in'||g.statusState==='post'))continue;
    if(g.statusState==='in'&&now-observed>15*60000)continue;
    rows.push(e);
   }
  }
  rows.sort((a,b)=>Date.parse(a.date)-Date.parse(b.date)||a.league.localeCompare(b.league)||String(a.id).localeCompare(String(b.id)));
  return {rows,labels,limited,carried,observed,coverage:labels.length-limited.length,
   failed:[...new Set([...(snapshot.failed||[]).map(c=>c.id),...limited])]};
 }
 const api={fixtures,backup,pool};
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
 else root.CurrentscySchedules=Object.freeze(api);
})(globalThis);
