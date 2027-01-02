const fs=require('node:fs'),path=require('node:path'),H=require('../dashboard/matchup-history.js'),N=require('../dashboard/nfl-player-picks.js'),B=require('../dashboard/basketball-picks.js');
const ROOT=path.join(__dirname,'..'),now=Date.now(),end=now+14*86400000,teamHistory=new Map(),V=require('../dashboard/matchup-board.js');
const BASE={nfl:'https://site.api.espn.com/apis/site/v2/sports/football/nfl/',nba:'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/'};
const {bdlSlateUrl,bdlFinalCheck,createRequestManager}=require('./provider-verification.cjs');
const manager=createRequestManager({maxRequests:1000,maxEntries:768});
let independentNBA=null;
const bdlStats={verified:0,conflict:0,unconfirmed:0};
async function nbaIndependentSlate(){
 if(!independentNBA)independentNBA=(async()=>{
  const key=process.env.BALLDONTLIE_API_KEY?.trim();if(!key)return null;
  const days=[0,1,2].map(i=>new Date(now-i*86400000).toISOString().slice(0,10));
  const r=await manager.get(bdlSlateUrl(days),{headers:{Authorization:key}});
  console.log(JSON.stringify({provider:'BALLDONTLIE',state:r.meta.state,httpStatus:r.meta.httpStatus,records:Array.isArray(r.data?.data)?r.data.data.length:null}));
  return r.meta.state==='reachable'?r.data:null;
 })();
 return independentNBA;
}
const code=t=>new Date(t).toISOString().slice(0,10).replace(/-/g,'');
async function get(url){const r=await manager.get(url,{timeoutMs:12000});return r.meta.state==='reachable'?r.data:null}
// Use the supported date range scoreboard already used by other sports.
// Split back into the original individual day calls on invalid/capped pages.
async function upcomingBoards(base,days,getter=get){
 const events=[];
 for(let i=0;i<days.length;i+=5){
  const chunk=days.slice(i,i+5),suffix=chunk.length===1?chunk[0]:chunk[0]+'-'+chunk.at(-1);
  const board=await getter(base+'scoreboard?dates='+suffix+'&limit=500');
  if(Array.isArray(board?.events)&&board.events.length>0&&board.events.length<500){events.push(...board.events);continue}
  for(const date of chunk){const single=await getter(base+'scoreboard?dates='+date+'&limit=100');if(Array.isArray(single?.events))events.push(...single.events)}
 }
 return events;
}
async function rosterPositions(base,id){
 const roster=await get(base+'teams/'+encodeURIComponent(id)+'/roster'),positions=new Map();
 for(const group of roster?.athletes||[])for(const a of Array.isArray(group.items)?group.items:group.id?[group]:[]){const id=String(a.id||''),pos=a.position?.abbreviation;if(!id||!pos)continue;if(positions.has(id)&&positions.get(id)!==pos)positions.set(id,null);else positions.set(id,pos)}
 return positions
}
function sharedHistory(sport,g,t){const d=new Date(g.date),year=d.getUTCFullYear(),season=sport==='nfl'?year-(d.getUTCMonth()<3?1:0):year+(d.getUTCMonth()>=6?1:0),key=[sport,t.id,season].join('|');if(!teamHistory.has(key))teamHistory.set(key,history(sport,g,t));return teamHistory.get(key)}
async function history(sport,g,t){const base=BASE[sport],kick=Date.parse(g.date),d=new Date(kick),year=d.getUTCFullYear(),season=sport==='nfl'?year-(d.getUTCMonth()<3?1:0):year+(d.getUTCMonth()>=6?1:0),data=await get(base+'teams/'+encodeURIComponent(t.id)+'/schedule?season='+season+(sport==='nfl'?'&seasontype=2':''));
 const past=[...new Map((data?.events||[]).filter(e=>{const c=e.competitions?.[0],s=H.sides(e);return s&&e.id&&(String(s.away.id)===String(t.id)||String(s.home.id)===String(t.id))&&(c?.status?.type?.completed===true||e.status?.type?.completed===true)&&Date.parse(e.date)<now&&Date.parse(e.date)<kick}).map(e=>[String(e.id),e])).values()].sort((a,b)=>Date.parse(b.date)-Date.parse(a.date)).slice(0,12);
 const parse=sport==='nba'?B.parseBox:(sum,id)=>N.parseHistoryBox(sum).find(x=>x.teamId===String(id))?.players||[];
 const games=[];for(let i=0;i<past.length;i+=5){const rows=await Promise.all(past.slice(i,i+5).map(async e=>{
  const sum=await get(base+'summary?event='+encodeURIComponent(e.id));if(sport!=='nfl'){
   const record=H.historyRecord(sport,e,sum,String(t.id),parse,Date.now(),kick);if(!record)return null;
   const slate=await nbaIndependentSlate();if(!slate)return record;
   const state=bdlFinalCheck(slate,e,t.id,record);bdlStats[state]++;
   // Exact matched independent final disagrees: exclude this event from the
   // incumbent history/forecast. Missing/unauthorized coverage never blocks ESPN.
   if(state==='conflict')return null;
   return record;
  }
  const side=H.sides(e);if(!side||!sum)return null;const teams=[side.away,side.home],mapped=new Map();
  await Promise.all(teams.map(async team=>{const id=String(team.id),players=parse(sum,id);if(players.some(p=>!p.pos)){const lookup=await rosterPositions(base,id);for(const p of players)if(!p.pos&&lookup.get(String(p.id)))p.pos=lookup.get(String(p.id))}mapped.set(id,players)}));
  return H.historyRecord(sport,e,sum,String(t.id),(_,id)=>mapped.get(String(id))||[],Date.now(),kick);
 }));games.push(...rows.filter(Boolean))}
 return {id:String(t.id),name:t.displayName,games}
}
// The league archive needs every game in the upcoming NFL week to pass the
// same eight-hour freshness check. A research checkpoint cannot supply that.
const weekly=require('../dashboard/weekly-picks.js');
function weeklyRefresh(g,at,week,prior){
 if(weekly.footballWeekKey(g.date)!==week||Date.parse(g.date)<=at)return false;
 return !H.valid(prior,'nfl',g,at)||at-Date.parse(prior.generatedAt)>=4*3600000;
}
function reusableHistory(prior,sport,g,at){return Date.parse(g.date)-at>24*3600000&&H.valid(prior,sport,g,at)&&at-Date.parse(prior.generatedAt)<4*3600000}
function loadJSON(...parts){
 try{return JSON.parse(fs.readFileSync(path.join(ROOT,'research-ledger',...parts),'utf8'))}catch{return null}
}
async function main(){for(const sport of ['nfl','nba']){const rows=new Map(),week=weekly.mondayKey(now);
 let pending=sport==='nfl'&&!loadJSON('weekly-player-picks/nfl/predictions',week+'.json');
 for(const e of await upcomingBoards(BASE[sport],Array.from({length:15},(_,i)=>code(now+i*86400000)))){const s=H.sides(e),kick=Date.parse(e.date);if(pending&&s&&kick<=now&&weekly.footballWeekKey(e.date)===week)pending=false;
 if(s&&e.id&&kick>now&&kick<=end&&e.status?.type?.state==='pre')rows.set(String(e.id),{id:String(e.id),date:e.date,competitors:e.competitions[0].competitors})}

 let saved=0;const ordered=[...rows.values()].sort((a,b)=>Date.parse(a.date)-Date.parse(b.date)),activeWeek=sport==='nfl'&&ordered.length?weekly.footballWeekKey(ordered[0].date):null;const list=ordered.filter(g=>{if(Date.parse(g.date)-now<=48*3600000){const old=loadJSON('matchup-history/'+sport,g.id+'.json');return !reusableHistory(old,sport,g,now);}
 if(activeWeek&&weekly.footballWeekKey(g.date)===activeWeek)return weeklyRefresh(g,now,activeWeek,loadJSON('matchup-history/nfl',g.id+'.json'));
 if(pending&&weeklyRefresh(g,now,week,loadJSON('matchup-history/nfl',g.id+'.json')))return true;
 const stage=V.researchStage(g.date,now);if(!stage)return false;let old=[];try{old=JSON.parse(fs.readFileSync(path.join(ROOT,'research-ledger/matchup-decisions/research-predictions',sport,g.id+'.json'),'utf8'))}catch{}return !V.researchCheckpoints(old,sport,g,now).some(b=>b.researchStage===stage)});for(let i=0;i<list.length;i+=2)await Promise.all(list.slice(i,i+2).map(async g=>{const s=H.sides(g),teams=await Promise.all([s.away,s.home].map(t=>sharedHistory(sport,g,t))),stamp=new Date().toISOString(),data={schemaVersion:1,sport,gameId:g.id,kickoff:g.date,awayId:String(s.away.id),homeId:String(s.home.id),generatedAt:stamp,teams};if(!H.valid(data,sport,g))return;const dir=path.join(ROOT,'research-ledger/matchup-history',sport);fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,g.id+'.json'),JSON.stringify(data)+'\n');saved++}));console.log(JSON.stringify({sport,upcoming:list.length,precomputed:saved,...(sport==='nba'?{independentFinalChecks:bdlStats}:{})}))}console.log(JSON.stringify({requestEfficiency:manager.metrics}));}
module.exports={weeklyRefresh,upcomingBoards,reusableHistory};
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});
