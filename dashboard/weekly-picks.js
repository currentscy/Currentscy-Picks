/* V4.0.3 — NFL Top 5 is pinned until the FINAL NFL game of that week is final.
 * Week identity comes from the ESPN scoreboard gameweek, including Monday
 * Night Football. No clock-based rollover, postgame score rewrites, or mixed weeks.
 * Unconfirmed game status fails closed rather than advancing early.
 */
(function(root){
'use strict';
const DAY=86400000;
const fmt=new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'});
function pacificDate(value){
 const date=new Date(value);
 if(!Number.isFinite(date.getTime()))return null;
 const parts=fmt.formatToParts(date);
 const n=k=>Number(parts.find(p=>p.type===k)?.value);
 const year=n('year'),month=n('month'),day=n('day');
 return Number.isInteger(year)&&Number.isInteger(month)&&Number.isInteger(day)?
   Date.UTC(year,month-1,day):null;
}
function mondayKey(value){
 const date=pacificDate(value);
 if(date===null)return null;
 return new Date(date-((new Date(date).getUTCDay()+6)%7)*DAY).toISOString().slice(0,10);
}
function footballWeekKey(value){
 const day=pacificDate(value);
 if(day===null)return null;
 // ESPN's week runs Thu–Mon: a Monday night game belongs to the prior
 // Thu/Sun gameweek, not the gameweek starting on that Monday.
 const dow=new Date(day).getUTCDay();
 const currentMonday=day-((dow+6)%7)*DAY;
 return new Date(currentMonday-(dow===1?7*DAY:0)).toISOString().slice(0,10);
}
function rangeLabel(weekKey){
 if(!weekKey)return 'NFL gameweek (Pacific)';
 const monday=Date.parse(weekKey+'T00:00:00Z');
 const d=x=>new Intl.DateTimeFormat('en-US',{timeZone:'UTC',month:'short',day:'numeric'}).format(new Date(x));
 return d(monday+3*DAY)+'–'+d(monday+7*DAY)+' (Pacific)';
}
function validWeek(w){
 const n=Number(w);
 return w!=null&&Number.isInteger(n)&&n>=1&&n<=22?n:null;
}
function seasonType(g){
 const n=Number(g?.seasonType);
 return Number.isInteger(n)&&n>=1&&n<=4?n:2;
}
function verifiedFinal(g){
 if(!g)return false;
 const status=String(g.status||'');
 return g.completed===true||/\bfinal\b|\bcompleted\b|\bpostgame\b/i.test(status);
}
function gameEligible(g){
 return g&&g.id!=null&&Number.isFinite(Date.parse(g.date))&&
  !/\bcancelled\b|\bcanceled\b|\babandoned\b/i.test(String(g.status||''));
}
function future(g,now){
 return gameEligible(g)&&Date.parse(g.date)>now&&!verifiedFinal(g)&&
  !/\bpostponed\b|\bsuspended\b/i.test(String(g.status||''));
}
function groupWeeks(games){
 const buckets=new Map(),seen=new Set();
 for(const game of Array.isArray(games)?games:[]){
  if(!gameEligible(game))continue;
  const weekKey=footballWeekKey(game.date);
  if(!weekKey)continue;
  const id=String(game.id);
  if(seen.has(id))continue;
  seen.add(id);
  // Group by Thursday's local week anchor; reported ESPN week must agree
  // with the prevailing week in the group for promotion to be possible.
  if(!buckets.has(weekKey))buckets.set(weekKey,[]);
  buckets.get(weekKey).push(game);
 }
 return [...buckets].sort(([a],[b])=>a.localeCompare(b)).map(([weekKey,slate])=>{
  slate.sort((a,b)=>Date.parse(a.date)-Date.parse(b.date));
  const counts=new Map();
  for(const g of slate){
   const w=validWeek(g.week);
   if(w!==null)counts.set(w,(counts.get(w)||0)+1);
  }
  const weekNumber=[...counts].sort((a,b)=>b[1]-a[1]||a[0]-b[0])[0]?.[0]??null;
  // Prevent mixed NFL weeks even on inconsistent scoreboard data.
  const official=weekNumber===null?slate:slate.filter(g=>
    validWeek(g.week)===weekNumber||validWeek(g.week)===null);
  const allFinal=official.length>0&&official.every(verifiedFinal);
  const lastGame=official[official.length-1]||null;
  return {weekKey,weekNumber,slate:official,allFinal,
    lastGame,lastKickoff:lastGame?Date.parse(lastGame.date):null,
    seasonType:seasonType(lastGame),
    seasonYear:lastGame?(new Date(lastGame.date).getUTCFullYear()-
      (new Date(lastGame.date).getUTCMonth()<6?1:0)):null,
    label:(weekNumber===null?'NFL Week':'Week '+weekNumber)+' · '+rangeLabel(weekKey)};
 });
}
function cohort(games,now=Date.now()){
 const list=groupWeeks(games);
 // First unconfirmed week wins. A future Thursday cannot supersede an
 // unfinished Monday Night Football game. After all earlier games are
 // final, next official week becomes the visible selection immediately.
 const current=list.find(w=>!w.allFinal)||list[list.length-1]||null;
 if(!current)return {weekKey:null,weekNumber:null,slate:[],allFinal:false,
   lastGame:null,lastKickoff:null,seasonYear:null,seasonType:2,
   label:'Upcoming NFL week (Pacific)'};
 return current;
}
function qualifiedNFLWinner(g,p){
  const P=root.CurrentscyProductionForecast||(typeof require==='function'?require('../ai-core/production-forecast.js'):null);
  if(!P.eligible('nfl',p)||p.productionFixture&&p.productionFixture!==P.fixtureKey('nfl',g))return false;
  const n=p?.nflIntelligence,h=p?.scoreIntegrity?.hybrid;
  if(n?.eligible===false||n?.personnelRisk||n?.scoreConflict||n?.tacticalContradiction||p?.scoreIntegrity?.conflict)return false;
  if(!Number.isFinite(p?.rankScore))return false;
  // The current hybrid model must not bypass its own quality/availability gate.
  if(n?.tacticalPolicy==='nfl-hybrid-team-v1'||h?.policy==='nfl-hybrid-team-v1'||p.modelVersion==='nfl-v4.7'){
   const o=n?.outcome,ids=competitors(g),side=p.awayScore>p.homeScore?'away':'home';
   return n?.eligible===true&&n.tacticalPolicy==='nfl-hybrid-team-v1'&&h?.policy==='nfl-hybrid-team-v1'&&[p.awayScore,p.homeScore].every(v=>Number.isFinite(v)&&v>=0)&&p.awayScore!==p.homeScore&&h.combined?.away===p.awayScore&&h.combined?.home===p.homeScore&&!!ids.awayId&&!!ids.homeId&&ids.awayId!==ids.homeId&&String(p.winnerId)===ids[side+'Id']&&o&&[o.away,o.home].every(v=>Number.isFinite(v)&&v>=0&&v<=1)&&Math.abs(o.away+o.home-1)<=1e-9&&Number.isFinite(n.modelWin)&&Math.abs(o[side]-n.modelWin)<=1e-9;
  }
  return p.modelVersion!=='nfl-v4.2.15'||n?.eligible===true;

}
function selectNFLWeekly(games,forecasts={},now=Date.now()){
 const selected=cohort(games,now);
 const remaining=selected.slate.filter(g=>future(g,now));
 const qualified=g=>qualifiedNFLWinner(g,forecasts?.[g.id]);
 const ranked=remaining.filter(qualified)
  .sort((a,b)=>forecasts[b.id].rankScore-forecasts[a.id].rankScore||
    Date.parse(a.date)-Date.parse(b.date)).slice(0,5);
 return {...selected,ranked,remaining:remaining.length,
  eligibleRanked:remaining.filter(qualified).length,
  awaitingFinal:selected.slate.length>0&&!selected.allFinal&&
    selected.lastKickoff!==null&&selected.lastKickoff<=now,
  rolloverRule:'after-last-official-final',nextWeek:false};
}
function competitors(g){
 const cs=g?.competitors||[];
 const a=cs.find(x=>x.homeAway==='away'),h=cs.find(x=>x.homeAway==='home');
 return {awayId:String(a?.team?.id||''),homeId:String(h?.team?.id||'')};
}
function safeProjection(p){
 if(!p||!Number.isFinite(p.awayScore)||!Number.isFinite(p.homeScore)||
    !Number.isFinite(p.rankScore))return null;
 return {awayScore:p.awayScore,homeScore:p.homeScore,rankScore:p.rankScore,
  winner:String(p.winner||'Too close to call').slice(0,100),
  comparison:Object.fromEntries(Object.entries(p.comparison||{}).filter(([,v])=>
   typeof v==='number'&&Number.isFinite(v)).slice(0,16))};
}
function frozenValid(entry,g,now){
 if(!entry||!g||String(entry.id)!==String(g.id))return false;
 const ids=competitors(g),saved=Date.parse(entry.savedAt),kickoff=Date.parse(g.date);
 return !!ids.awayId&&!!ids.homeId&&ids.awayId===entry.awayId&&
  ids.homeId===entry.homeId&&Number.isFinite(saved)&&saved<kickoff&&
  saved<=now&&Math.abs(Date.parse(entry.date)-kickoff)<=36*3600000&&
  !!safeProjection(entry.projection);
}
function weeklyBoard(games,forecasts={},now=Date.now(),storage=null){
 const board=selectNFLWeekly(games,forecasts,now);
 if(!board.weekKey)return {...board,pinned:false};
 // Read existing V4.0.2 saved forecasts; do not lose legitimate pregame
 // snapshots as a side effect of this scheduling fix.
 const slot='currentscy-nfl-top5-v402:'+board.weekKey;
 const byId=new Map(board.slate.map(g=>[String(g.id),g]));
 try{
  const store=storage||(typeof root.localStorage!=='undefined'?root.localStorage:null);
  if(store){
   const raw=store.getItem(slot);
   if(raw){
    const snap=JSON.parse(raw);
    if(snap.weekKey===board.weekKey&&snap.weekNumber===board.weekNumber&&
       Array.isArray(snap.picks)&&snap.picks.length===5&&
       snap.picks.every(e=>frozenValid(e,byId.get(String(e.id)),now))){
      return {...board,pinned:true,ranked:snap.picks.map(e=>({
        ...byId.get(String(e.id)),weeklyForecast:e.projection,
        weeklyCapturedAt:e.savedAt
      }))};
    }
   }
   if(board.ranked.length===5){
    const savedAt=new Date(now).toISOString();
    const picks=board.ranked.map(g=>({
      id:String(g.id),date:g.date,...competitors(g),savedAt,
      projection:safeProjection(forecasts[g.id])
    }));
    if(picks.every(e=>frozenValid(e,byId.get(e.id),now))){
      store.setItem(slot,JSON.stringify({weekKey:board.weekKey,weekNumber:board.weekNumber,picks}));
      return {...board,pinned:true,ranked:board.ranked.map(g=>({
        ...g,weeklyForecast:safeProjection(forecasts[g.id]),
        weeklyCapturedAt:savedAt
      }))};
    }
   }
  }
 }catch(_){/* No local storage: never invent an after-kickoff pick. */}
 return {...board,pinned:false};
}
function mergeNFLWeekResults(games,events,weekNumber){
 const w=validWeek(weekNumber);
 const output=(Array.isArray(games)?games:[]).slice();
 if(w===null||!Array.isArray(events))return {games:output,changed:false,updated:0};
 const lookup=new Map(output.map((g,i)=>[String(g.id),i]));
 let updated=0;
 for(const e of events){
  const ew=validWeek(e?.week?.number??e?.week);
  if(ew!==w||!e?.id)continue;
  const at=lookup.get(String(e.id));
  if(at===undefined)continue;
  const original=output[at];
  if(validWeek(original.week)!==w)continue;
  const kickoff=Date.parse(original.date),reported=Date.parse(e.date);
  if(!Number.isFinite(kickoff)||!Number.isFinite(reported)||
     Math.abs(kickoff-reported)>36*3600000)continue;
  const status=e.status?.type?.description||e.status?.type?.name;
  if(typeof status!=='string'||!status.trim())continue;
  const old=competitors(original);
  const incoming=competitors({competitors:e.competitions?.[0]?.competitors||[]});
  if(old.awayId!==incoming.awayId||old.homeId!==incoming.homeId)continue;
  const completed=e.status?.type?.completed===true;
  if(original.status===status&&original.completed===completed)continue;
  output[at]={...original,status,completed,
    competitors:e.competitions?.[0]?.competitors||original.competitors};
  updated++;
 }
 return {games:output,changed:updated>0,updated};
}
// Browser-only recovery from the same complete server scoreboard used by weekly publication.
function recoverSchedule(snapshot,live,failedDays,dates,now=Date.now()){
 const at=Date.parse(snapshot?.observedAt),days=Array.isArray(dates)?dates:[],failed=new Set(failedDays||[]);
 if(snapshot?.schemaVersion!==1||snapshot.source!=='ESPN complete NFL scoreboard'||snapshot.requestedDays!==days.length||snapshot.windowStart!==days[0]||snapshot.windowEnd!==days.at(-1)||!Array.isArray(snapshot.games)||!Number.isFinite(at)||at>now||now-at>8*3600000||!failed.size)return null;
 const eastern=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'});
 const day=g=>{const d=new Date(g.date);return Number.isFinite(+d)?eastern.format(d).replace(/-/g,''):null;};
 const rows=new Map(),seen=new Set();
 for(const g of snapshot.games){
  const ids=competitors(g),key=String(g?.id||''),d=Date.parse(g?.date);
  if(!key||seen.has(key)||!ids.awayId||!ids.homeId||ids.awayId===ids.homeId||!Number.isFinite(d)||typeof g.status!=='string'||typeof g.completed!=='boolean')return null;
  seen.add(key);
  // A saved status is an observation, never a new live market or inferred final.
  if(failed.size===days.length||failed.has(day(g))){rows.set(key,{...g,sportsbookOdds:[],sportsbookObservedAt:null,scheduleCached:true,scheduleObservedAt:snapshot.observedAt});}
 }
 for(const g of live||[])rows.set(String(g.id),g);
 if(!rows.size)return null;
 return {games:[...rows.values()].sort((a,b)=>Date.parse(a.date)-Date.parse(b.date)),failedDays:[...failed],requestedDays:days.length,cached:true,cacheObservedAt:snapshot.observedAt};
}
const api={pacificDate,mondayKey,footballWeekKey,rangeLabel,verifiedFinal,
 groupWeeks,cohort,qualifiedNFLWinner,selectNFLWeekly,weeklyBoard,mergeNFLWeekResults,recoverSchedule};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
root.CurrentscyWeeklyPicks=api;
})(typeof window!=='undefined'?window:globalThis);
