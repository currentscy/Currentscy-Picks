/* Currentscy Picks — bounded ESPN basketball game-log collector.
 * Reads public completed-game box scores; no synthetic data.
 * All dates and fixtures must be provided by the current app schedule.
 */
(function(root){
'use strict';
const BASE='https://site.api.espn.com/apis/site/v2/sports/basketball/';
const ROUTES={nba:'nba',ncaab:'mens-college-basketball'};
const WORKER='https://currentscy-picks-api.johnnybawmie.workers.dev';
const cache=new Map(),queue=[];
let active=0;
const CONCURRENT=7;
function pump(){
 while(active<CONCURRENT&&queue.length){
  const item=queue.shift();active++;
  const ctl=new AbortController(),clock=setTimeout(()=>ctl.abort(),11000);
  fetch(item.url,{signal:ctl.signal,headers:{Accept:'application/json'}})
   .then(r=>{if(!r.ok)throw Error('Source HTTP '+r.status);return r.json()})
   .then(item.ok,item.fail)
   .finally(()=>{active--;clearTimeout(clock);pump()});
 }
}
function request(url,priority=0){
 const old=cache.get(url);
 if(old&&Date.now()-old.date<8*60*1000)return old.promise;
 let ok,fail;
 const promise=new Promise((res,rej)=>{ok=res;fail=rej});
 // Evict failed requests so they can be retried on the next visit.
 const saved=promise.catch(e=>{cache.delete(url);throw e});
 cache.set(url,{date:Date.now(),promise:saved});
 queue.push({url,ok,fail,priority});
 queue.sort((a,b)=>b.priority-a.priority);
 pump();
 return saved;
}
function ptDay(value){return root.BasketballPicks.ptDay(value)}
function dateCode(date){const d=new Date(date);return d.getUTCFullYear()+(String(d.getUTCMonth()+1).padStart(2,'0'))+String(d.getUTCDate()).padStart(2,'0')}
function seasonStart(sport,value){
 const d=new Date(value),year=d.getUTCFullYear()-(d.getUTCMonth()<6?1:0);
 return Date.UTC(year,sport==='nba'?9:10,1);
}
async function markets(value=Date.now()) {
 try{
  const day=ptDay(value);
  const url=WORKER+'/basketball-markets?date='+day;
  const data=await request(url,0);
  if(data.ok&&data.date===day&&Array.isArray(data.markets)&&Number.isFinite(Date.parse(data.fetchedAt))&&Date.parse(data.fetchedAt)<=Date.now()&&Date.now()-Date.parse(data.fetchedAt)<=10*60000)
   return {status:data.partial?'partial':'available',markets:data.markets,updated:data.fetchedAt||null};
 }catch{}
 return {status:'unavailable',markets:[],updated:null};
}
function parseGameInjuries(sum,fixture){
 const out=[];
 for(const id of [fixture.awayId,fixture.homeId]){
  for(const x of root.BasketballPicks.parseInjuries(sum,id)){
   out.push({...x,teamId:String(id)});
  }
 }
 return out;
}
async function collectTeam(sport,fixture,teamId,startTime,progress){
 const base=BASE+ROUTES[sport]+'/';
 const season=new Date(fixture.date).getUTCFullYear()+(new Date(fixture.date).getUTCMonth()>=6?1:0);
 const schedule=await request(base+'teams/'+encodeURIComponent(teamId)+'/schedule?season='+season,2);
 const events=(schedule.events||[]).filter(ev=>{
  const match=ev.competitions?.[0]?.competitors||[];
  return match.some(c=>String(c.team?.id)===String(teamId))&&
   (ev.status?.type?.completed||ev.competitions?.[0]?.status?.type?.completed)&&
   Date.parse(ev.date)<Date.parse(fixture.date)&&Date.parse(ev.date)>=startTime;
 });
 const seen=new Set();
 const past=events.sort((a,b)=>Date.parse(b.date)-Date.parse(a.date)).filter(e=>{
  if(!e.id||seen.has(String(e.id)))return false;
  seen.add(String(e.id));return true;
 }).slice(0,sport==='nba'?12:10);
 const records=await Promise.all(past.map(async e=>{
  try{
   const sum=await request(base+'summary?event='+encodeURIComponent(e.id),1);
   const players=root.BasketballPicks.parseBox(sum,teamId);
   if(!players.length)return null;
   const sides=e.competitions?.[0]?.competitors||[];
   const opponent=sides.find(c=>String(c.team?.id)!==String(teamId));
   progress('report');
   return {date:e.date,gameId:String(e.id),opponentId:String(opponent?.team?.id||''),players,allowed:root.CurrentscyMatchupHistory?.allowed(root.BasketballPicks.parseBox(sum,opponent?.team?.id),'nba')||{}};
  }catch{progress('report');return null}
 }));
 return {id:String(teamId),name:fixture.names[teamId]||'Team',games:records.filter(Boolean)};
}
function limitFixtures(sport,fixtures){
 const day=ptDay(new Date()),now=Date.now();
 const all=fixtures.filter(f=>ptDay(f.date)===day&&Date.parse(f.date)>now)
  .sort((a,b)=>Date.parse(a.date)-Date.parse(b.date));
 // NCAA can have a very large slate. The initial integration scans up to 16
 // upcoming games, and reports coverage instead of implying a complete league scan.
 const max=sport==='nba'?16:16;
 return {all:all.length,fixtures:all.slice(0,max),partial:all.length>max};
}
function fixtureFromGame(g,forecast){
 const cs=g.competitors||[],away=cs.find(c=>c.homeAway==='away'),home=cs.find(c=>c.homeAway==='home');
 if(!away?.team?.id||!home?.team?.id)return null;
 const a=String(away.team.id),h=String(home.team.id);
 return {id:String(g.id),date:g.date,awayId:a,homeId:h,
  awayAbbr:away.team.abbreviation||'',homeAbbr:home.team.abbreviation||'',
  names:{[a]:away.team.displayName,[h]:home.team.displayName},
  comparison:forecast?.comparison||{},awayScore:forecast?.awayScore,homeScore:forecast?.homeScore};
}
async function load(sport,games,forecasts,onProgress=()=>{},options={}){
 if(!ROUTES[sport])throw Error('Unsupported basketball league');
 const verifiedGames=games.map(g=>fixtureFromGame(g,forecasts?.[g.id])).filter(Boolean);
 const selected=options.matchupOnly?{all:verifiedGames.length,fixtures:verifiedGames.filter(f=>Date.parse(f.date)>Date.now()).slice(0,1),partial:false}:limitFixtures(sport,verifiedGames);
 if(!selected.fixtures.length)return {picks:[],status:'empty',totalGames:selected.all,
  scannedGames:0,partial:selected.partial,teamsChecked:0,quotes:'unavailable'};
 const teamMap=new Map(),work=[];
 for(const f of selected.fixtures)for(const id of [f.awayId,f.homeId]){
  if(!teamMap.has(id)){teamMap.set(id,null);work.push({fixture:f,id})}
 }
 const data=new Map(),injuries={},injuryChecked={},started=Date.now();
 let teamsChecked=0,reportsChecked=0;
 const progress=(name)=>{
  if(name==='report')reportsChecked++;
  onProgress({teamsChecked,totalTeams:work.length,reportsChecked});
 };
 const quotesPromise=sport==='nba'?markets(options.matchupOnly?selected.fixtures[0].date:Date.now()):Promise.resolve({status:'not-listed',markets:[]});
 // Injury reports are looked up by the actual fixture ID, not team-season averages.
 const gameIssues=Promise.all(selected.fixtures.map(async f=>{
  try{
   const sum=await request(BASE+ROUTES[sport]+'/summary?event='+encodeURIComponent(f.id),0);
   injuries[f.id]=parseGameInjuries(sum,f);injuryChecked[f.id]=Array.isArray(sum.injuries)&&[f.awayId,f.homeId].every(id=>sum.injuries.some(x=>String(x.team?.id)===String(id)&&Array.isArray(x.injuries)));
  }catch{injuries[f.id]=[]}
 }));
 // All teams have a separate tracked source result. Missing teams are excluded.
 await Promise.all(work.map(async w=>{
  try{
   const result=options.matchupOnly&&options.history?.find(t=>String(t.id)===String(w.id))||await collectTeam(sport,w.fixture,w.id,seasonStart(sport,w.fixture.date),progress);
   if(result.games.length)data.set(w.id,result);
  }catch{}
  teamsChecked++;progress('team');
 }));
 await gameIssues;
 const quotes=await quotesPromise;
 const selectedResult=root.BasketballPicks.select({
  sport,fixtures:selected.fixtures,teams:data,injuries,markets:quotes.markets,now:Date.now(),max:10,matchupOnly:options.matchupOnly===true,injuryChecked,quoteObservedAt:quotes.updated
 });
 return {...selectedResult,status:'ready',totalGames:selected.all,
  scannedGames:selected.fixtures.length,partial:selected.partial,
  teamsChecked,usableTeams:data.size,reportsChecked,
  injuryChecked,quotes:quotes.status,quotesAt:quotes.updated,elapsedMs:Date.now()-started};
}
const api={load,fixtureFromGame,limitFixtures,markets,request};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
root.BasketballData=api;
})(typeof window!=='undefined'?window:globalThis);
