/* V4.0.2 — NFL Top 5: one pinned NFL week, Monday rollover in Pacific time.
 * The user's weekly display cycle is MONDAY-SUNDAY, even though official NFL
 * weeks include the following Monday Night Football game. ESPN week metadata
 * identifies games in the selected week; old-week MNF is never carried into
 * the next displayed Top 5. No post-kickoff projections are invented.
 */
(function(root){
'use strict';
const DAY=86400000;
const formatter=new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'});
function pacificDate(value){
 const d=new Date(value);
 if(!Number.isFinite(d.getTime()))return null;
 const parts=formatter.formatToParts(d);
 const n=type=>Number(parts.find(p=>p.type===type)?.value);
 const year=n('year'),month=n('month'),day=n('day');
 return Number.isInteger(year)&&Number.isInteger(month)&&Number.isInteger(day)?
  Date.UTC(year,month-1,day):null;
}
function mondayKey(value){
 const day=pacificDate(value);
 if(day===null)return null;
 const weekday=new Date(day).getUTCDay();
 return new Date(day-((weekday+6)%7)*DAY).toISOString().slice(0,10);
}
function rangeLabel(key){
 if(!key)return 'Current NFL week (Pacific)';
 const d=Date.parse(key+'T00:00:00Z');
 const start=new Date(d),end=new Date(d+6*DAY);
 const f=x=>new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',timeZone:'UTC'}).format(x);
 return f(start)+'–'+f(end)+' (Pacific)';
}
function validWeek(value){
 const w=Number(value);
 return Number.isInteger(w)&&w>=1&&w<=22?w:null;
}
function seasonalWeek(monday){
 if(!monday)return null;
 const startDate=Date.parse(monday+'T00:00:00Z');
 const d=new Date(startDate);
 const seasonYear=d.getUTCMonth()<6?d.getUTCFullYear()-1:d.getUTCFullYear();
 // ESPN's official week number wins. Fallback uses the known 2026 season
 // kick-off (Thu Sep 10) only; don't invent future seasons' kickoff dates.
 if(seasonYear!==2026)return null;
 const weekOne=Date.UTC(2026,8,7);
 const n=Math.floor((startDate-weekOne)/(7*DAY))+1;
 return n>=1&&n<=18?n:null;
}
function scheduled(g){
 return g&&g.id!=null&&Number.isFinite(Date.parse(g.date))&&
  !/cancel|postpon|suspend|abandon/i.test(String(g.status||''));
}
function future(g,now){
 return scheduled(g)&&!g.completed&&!/final|post|complete/i.test(String(g.status||''))&&Date.parse(g.date)>now;
}
function cohort(games,now){
 const key=mondayKey(now);
 if(key===null)return {weekKey:null,weekNumber:null,slate:[],label:'Current NFL week (Pacific)'};
 const monday=Date.parse(key+'T00:00:00Z');
 const sundayEnd=monday+7*DAY;
 const all=(Array.isArray(games)?games:[]).filter(scheduled);
 // Thursday–Sunday games determine the displayed ESPN NFL week. A Monday
 // game still on last week's ESPN schedule must NOT choose the display week.
 const main=all.filter(g=>{
  const day=pacificDate(g.date);
  return day!==null&&day>=monday+3*DAY&&day<sundayEnd;
 });
 const counts=new Map();
 for(const g of main){
  const w=validWeek(g.week);
  if(w!==null)counts.set(w,(counts.get(w)||0)+1);
 }
 const fromSchedule=[...counts].sort((a,b)=>b[1]-a[1]||a[0]-b[0])[0]?.[0]??null;
 const weekNumber=fromSchedule??(main.length?seasonalWeek(key):null);
 let slate=[];
 if(weekNumber!==null){
  slate=all.filter(g=>validWeek(g.week)===weekNumber||
   (validWeek(g.week)===null&&pacificDate(g.date)!==null&&
   pacificDate(g.date)>=monday+3*DAY&&pacificDate(g.date)<sundayEnd));
 }else{
  // Unnumbered fixtures can still be displayed, but never mix in Monday
  // Night Football from the previously completed display week.
  slate=main;
 }
 // Restrict the fallback to only the Thu–Sunday window; ESPN's week
 // metadata is required to include a following Monday night fixture.
 slate.sort((a,b)=>Date.parse(a.date)-Date.parse(b.date));
 return {weekKey:key,weekNumber,slate,
  label:(weekNumber===null?'NFL Week':'Week '+weekNumber)+' · '+rangeLabel(key)};
}
function selectNFLWeekly(games,forecasts={},now=Date.now()){
 const current=cohort(games,now);
 const remaining=current.slate.filter(g=>future(g,now));
 const ranked=remaining.filter(g=>Number.isFinite(forecasts?.[g.id]?.rankScore))
  .sort((a,b)=>forecasts[b.id].rankScore-forecasts[a.id].rankScore||
   Date.parse(a.date)-Date.parse(b.date)).slice(0,5);
 return {ranked,slate:current.slate,remaining:remaining.length,
  eligibleRanked:remaining.filter(g=>Number.isFinite(forecasts?.[g.id]?.rankScore)).length,
  weekNumber:current.weekNumber,weekKey:current.weekKey,label:current.label,
  rolloverAt:current.weekKey?new Date(Date.parse(current.weekKey+'T00:00:00Z')+7*DAY).toISOString().slice(0,10):null,
  nextWeek:false};
}
function competitors(g){
 const c=g?.competitors||[];
 const away=c.find(x=>x.homeAway==='away'),home=c.find(x=>x.homeAway==='home');
 return {awayId:String(away?.team?.id||''),homeId:String(home?.team?.id||'')};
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
 if(!entry||!g||String(entry.id)!==String(g.id)||!scheduled(g))return false;
 const ids=competitors(g),saved=Date.parse(entry.savedAt),kickoff=Date.parse(g.date);
 return ids.awayId!==''&&ids.homeId!==''&&ids.awayId===entry.awayId&&
  ids.homeId===entry.homeId&&Number.isFinite(saved)&&saved<kickoff&&
  saved<=now&&Math.abs(Date.parse(entry.date)-kickoff)<=36*3600000&&
  !!safeProjection(entry.projection);
}
// Storage is optional; only true pregame saved predictions may be shown
// after kickoff. No retroactive forecasts are created or published.
function weeklyBoard(games,forecasts={},now=Date.now(),storage=null){
 const board=selectNFLWeekly(games,forecasts,now);
 if(!board.weekKey)return {...board,pinned:false};
 const slot='currentscy-nfl-top5-v402:'+board.weekKey;
 const byId=new Map(board.slate.map(g=>[String(g.id),g]));
 try{
  const store=storage||(typeof root.localStorage!=='undefined'?root.localStorage:null);
  if(store){
   const raw=store.getItem(slot);
   if(raw){
    const snap=JSON.parse(raw);
    if(snap.weekKey===board.weekKey&&snap.weekNumber===board.weekNumber&&
     Array.isArray(snap.picks)&&snap.picks.length>0&&snap.picks.length<=5&&
     snap.picks.every(e=>frozenValid(e,byId.get(String(e.id)),now))){
     return {...board,pinned:true,ranked:snap.picks.map(e=>({
      ...byId.get(String(e.id)),weeklyForecast:e.projection,weeklyCapturedAt:e.savedAt
     }))};
    }
   }
   // Lock only a full, actually pregame, five-pick board. Never move to the
   // next gameweek merely to fill five rows when a week is ending.
   if(board.ranked.length===5){
    const savedAt=new Date(now).toISOString();
    const picks=board.ranked.map(g=>{
     const ids=competitors(g),projection=safeProjection(forecasts[g.id]);
     return {id:String(g.id),date:g.date,...ids,savedAt,projection};
    });
    if(picks.every(e=>frozenValid(e,byId.get(e.id),now))){
     store.setItem(slot,JSON.stringify({weekKey:board.weekKey,weekNumber:board.weekNumber,picks}));
     return {...board,pinned:true,ranked:board.ranked.map(g=>({
      ...g,weeklyForecast:safeProjection(forecasts[g.id]),weeklyCapturedAt:savedAt
     }))};
    }
   }
  }
 }catch(_){/* Disabled storage: keep deterministic current-week ranking. */}
 return {...board,pinned:false};
}
const api={pacificDate,mondayKey,rangeLabel,selectNFLWeekly,weeklyBoard,cohort};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
root.CurrentscyWeeklyPicks=api;
})(typeof window!=='undefined'?window:globalThis);
