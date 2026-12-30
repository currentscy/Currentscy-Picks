/* Reuse the production NHL targets and identity-checked box scores. No Worker/D1 traffic.
 * One immutable Pacific-day board, only before the first game. Settle from official
 * participated player statistics, not estimated zeros or inferred market fills. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),B=require('../dashboard/basketball-picks.js'),D=require('../dashboard/basketball-data.js'),H=require('../dashboard/historical-player-research.js'),V=require('../dashboard/v4814-settlement.js'),A=require('./pick-audit.cjs');
const DP=require('../dashboard/dynamic-parlay.js');require('../ai-core/player-intelligence-v647.js');require('../dashboard/matchup-history.js');
const BASE='https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/',root=path.join(__dirname,'../research-ledger/daily-player-picks/nhl'),ts=Date.parse,day=A.dateKey;
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const rank=new Function(html.slice(html.indexOf('function nhlRankTargets('),html.indexOf('function loadNHLBoard('))+'\nreturn {nhlRankTargets,nhlSortTargets};')();
const roster=new Function(html.slice(html.indexOf('function flattenRoster('),html.indexOf('async function loadGameEvidence('))+'\nreturn flattenRoster;')();
const pair=g=>{const a=g?.competitors?.find(x=>x.homeAway==='away'),h=g?.competitors?.find(x=>x.homeAway==='home');return g?.competitors?.length===2&&a?.team?.id&&h?.team?.id&&String(a.team.id)!==String(h.team.id)?{awayId:String(a.team.id),homeId:String(h.team.id)}:null};
function capture(key,games,teams,now,phase4=false){
 const expected=new Set(games.flatMap(g=>(g.competitors||[]).map(t=>String(g.id)+'|'+String(t.team?.id))));
 if(!games.length||games.some(g=>!pair(g)||day(g.date)!==key||ts(g.date)<=now||g.state!=='pre')||teams.length!==games.length*2||teams.some(t=>!t||!t.injuryVerified||t.historyGames<8)||new Set(teams.map(t=>t.gameId+'|'+t.teamId)).size!==expected.size||teams.some(t=>!expected.has(t.gameId+'|'+t.teamId)))return null;
 const picks=rank.nhlSortTargets(teams.flatMap(t=>t.picks)).filter(p=>games.some(g=>String(g.id)===String(p.gameId)&&g.date===p.date&&Object.values(pair(g)).includes(String(p.teamId)))&&p.playerId&&Number.isInteger(p.threshold)&&p.threshold>0&&Number.isFinite(p.rank)).map(p=>({...p,line:p.threshold,score:p.rank,key:V.playerKey(p),marketStatus:'not_checked'}));
 if(!picks.length)return null;
 return {schemaVersion:1,policy:'nhl-daily-player-v1',day:key,capturedAt:new Date(now).toISOString(),games:games.map(g=>({id:String(g.id),date:g.date,...pair(g)})),picks,dynamicParlay:DP.leagueBoard(teams.flatMap(t=>t.picks),picks,games,now,phase4)};
}
function grade(board,g,summary,now){
 const c=summary?.header?.competitions?.find(x=>String(x.id)===String(g.id));
 if(!c||ts(c.date)!==ts(g.date)||ts(g.date)>=now||c.status?.type?.completed!==true||!/^STATUS_FINAL(?:_|$)/.test(c.status.type.name||'')||!pair(c)||pair(c).awayId!==g.awayId||pair(c).homeId!==g.homeId)return [];
 const event={id:g.id,date:g.date,competitions:[c]},byTeam=new Map();
 for(const teamId of [g.awayId,g.homeId])byTeam.set(teamId,H.readGame('nhl',event,summary,teamId,now));
 return DP.allPicks(board).filter(p=>String(p.gameId)===String(g.id)&&p.date===g.date&&p.key===V.playerKey(p)).flatMap(p=>{
  const actual=byTeam.get(String(p.teamId))?.players?.find(x=>x.id===String(p.playerId))?.values?.[p.metric];
  if(!Number.isSafeInteger(actual)||actual<0)return [];
  return [{key:p.key,status:actual>=p.line?'hit':'miss',actual,marketSettlement:false,observedAt:new Date(now).toISOString(),reason:'Identity-verified official NHL player box score'}];
 });
}
async function collect(g,t,summary,now){
 const teamId=String(t.team.id),season=new Date(g.date).getUTCFullYear()+(new Date(g.date).getUTCMonth()>=6?1:0);
 const [schedule,rosterData]=await Promise.all([D.request(BASE+'teams/'+encodeURIComponent(teamId)+'/schedule?season='+season),D.request(BASE+'teams/'+encodeURIComponent(teamId)+'/roster')]);
 if(rosterData.team?.id&&String(rosterData.team.id)!==teamId)return null;
 const rosterRows=roster(rosterData),injuryGroup=summary?.injuries?.find(x=>String(x.team?.id)===teamId),injuryVerified=Array.isArray(injuryGroup?.injuries);
 if(!rosterRows.length||!injuryVerified)return null;
 const seen=new Set(),past=(schedule.events||[]).filter(e=>e.id&&ts(e.date)<Math.min(now,ts(g.date))&&(e.status?.type?.completed===true||e.competitions?.[0]?.status?.type?.completed===true)&&(e.competitions?.[0]?.competitors||[]).some(x=>String(x.team?.id)===teamId)).sort((a,b)=>ts(b.date)-ts(a.date)).filter(e=>{if(seen.has(String(e.id)))return false;seen.add(String(e.id));return true}).slice(0,12);
 const history=(await Promise.all(past.map(async e=>{try{return H.readGame('nhl',e,await D.request(BASE+'summary?event='+encodeURIComponent(e.id)),teamId,Math.min(Date.now(),ts(g.date)))}catch{return null}}))).filter(Boolean);
 return {gameId:String(g.id),teamId,historyGames:history.length,injuryVerified,picks:rank.nhlRankTargets(g,t,history,rosterRows,B.parseInjuries(summary,teamId),injuryVerified,Date.now())};
}
async function main(){
 const now=Date.now(),key=day(now),dest=path.join(root,'predictions',key+'.json');
 if(!A.read(dest,null)){
  const next=new Date(Date.UTC(+key.slice(0,4),+key.slice(4,6)-1,+key.slice(6,8)+1)).toISOString().slice(0,10).replaceAll('-','');
  const data=await Promise.all([key,next].map(d=>D.request(BASE+'scoreboard?dates='+d+'&limit=100')));
  if(data.some(d=>!Array.isArray(d.events)))throw Error('Incomplete NHL schedule');
  const games=[...new Map(data.flatMap(d=>d.events).filter(e=>day(e.date)===key&&!/cancel|postpon/i.test(e.status?.type?.description||'')).map(e=>[String(e.id),{id:String(e.id),date:e.date,state:e.status?.type?.state,competitors:e.competitions?.[0]?.competitors}])).values()];
  if(games.length&&games.every(g=>pair(g)&&g.state==='pre'&&ts(g.date)>Date.now())){
   const teams=[];
   for(let i=0;i<games.length;i+=2){if(games.some(g=>ts(g.date)<=Date.now()))break;const rows=await Promise.all(games.slice(i,i+2).map(async g=>{try{const summary=await D.request(BASE+'summary?event='+encodeURIComponent(g.id),2),c=summary.header?.competitions?.[0],actual=pair(c),expected=pair(g);if(!actual||String(c.id)!==g.id||ts(c.date)!==ts(g.date)||actual.awayId!==expected.awayId||actual.homeId!==expected.homeId||c.status?.type?.state!=='pre')return [null,null];return await Promise.all(g.competitors.map(t=>collect(g,t,summary,now)))}catch{return [null,null]}}));teams.push(...rows.flat())}
   const board=capture(key,games,teams,Date.now(),true);if(board)A.write(dest,board);else console.log('NHL shared board withheld: incomplete history, personnel, or pregame coverage');
  }
 }
 const dir=path.join(root,'predictions');if(!fs.existsSync(dir))return;
 for(const name of fs.readdirSync(dir).filter(x=>/^\d{8}\.json$/.test(x)).sort().reverse().slice(0,4)){
  const board=A.read(path.join(dir,name),null);if(!board)continue;
  const file=path.join(root,'results',name),old=A.read(file,{schemaVersion:1,day:board.day,capturedAt:board.capturedAt,legs:[]});if(old.capturedAt!==board.capturedAt)continue;
  const rows=new Map(old.legs.map(x=>[x.key,x]));let changed=false;
  for(const g of board.games){if(ts(g.date)>=Date.now()||!DP.allPicks(board).some(p=>p.gameId===g.id&&!V.playerGrade(p,[rows.get(p.key)].filter(Boolean))))continue;
   try{for(const q of grade(board,g,await D.request(BASE+'summary?event='+encodeURIComponent(g.id),2),Date.now()))if(!rows.has(q.key)){rows.set(q.key,q);changed=true}}catch(e){console.warn('NHL final unavailable',g.id,e.message)}
  }
  if(changed)A.write(file,{...old,generatedAt:new Date().toISOString(),legs:[...rows.values()]});
 }
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});
module.exports={capture,grade};
