/* Reuse the production NHL targets and identity-checked box scores. No Worker/D1 traffic.
 * One immutable Pacific-day board, only before the first game. Settle from official
 * participated player statistics, not estimated zeros or inferred market fills. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),B=require('../dashboard/basketball-picks.js'),D=require('../dashboard/basketball-data.js'),H=require('../dashboard/historical-player-research.js'),V=require('../dashboard/v4814-settlement.js'),A=require('./pick-audit.cjs');
const DP=require('../dashboard/dynamic-parlay.js'),S=require('../ai-core/sharp-money-v2.js');require('../ai-core/player-intelligence-v647.js');require('../dashboard/matchup-history.js');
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
// One immutable public statistical board per matchup, not an executable combination.
function captureMatchup(g,teams,now){
 const sides=pair(g);if(!sides||g.state!=='pre'||!(ts(g.date)>now)||!Array.isArray(teams)||teams.length!==2||teams.some(t=>!t?.injuryVerified||t.historyGames<8||String(t.gameId)!==String(g.id))||new Set(teams.map(t=>String(t.teamId))).size!==2||teams.some(t=>!Object.values(sides).includes(String(t.teamId))))return null;
 const bands=[[10,.95,.99],[5,.85,.90],[3,.80,.85]],seen=new Map(),bad=new Set();
 for(const t of teams)for(const p of t.matchupPicks||t.picks||[]){
  const x=p.intelligence;if(String(p.gameId)!==String(g.id)||String(p.teamId)!==String(t.teamId)||ts(p.date)!==ts(g.date)||p.injuryVerified!==true||!['goals','assists','points','shots','blocks'].includes(p.metric)||!S.forecast(p,x,now)||x.sport!=='nhl'||!x.availabilityVerified)continue;
  const row={...p,line:p.threshold,gameId:String(g.id),teamId:String(t.teamId),playerId:String(p.playerId),market:null,quote:null,marketStatus:'not_checked'},k=V.playerKey(row);row.key=k;
  if(seen.has(k)&&JSON.stringify(seen.get(k))!==JSON.stringify(row))bad.add(k);else seen.set(k,row);
 }
 const rows=[...seen].filter(([k])=>!bad.has(k)).map(([,p])=>p).sort((a,b)=>b.intelligence.enhancedProbability-a.intelligence.enhancedProbability||b.intelligence.stressProbability-a.intelligence.stressProbability||a.key.localeCompare(b.key));
 const used=new Set(),tiers=bands.map(([limit,lo,hi],j)=>{const out=[],players=new Set();for(const p of rows){const prob=p.intelligence.enhancedProbability;if(prob<lo||prob>hi||j===2&&prob===hi||used.has(p.key)||players.has(p.playerId))continue;out.push(p);used.add(p.key);players.add(p.playerId);if(out.length===limit)break}return out});
 if(!tiers.some(t=>t.length))return null; // retry while pregame; do not freeze an empty board
 return {policy:'nhl-matchup-research-v1',schemaVersion:1,gameId:String(g.id),date:g.date,...sides,capturedAt:new Date(now).toISOString(),tiers};
}
function grade(board,g,summary,now){
 const c=summary?.header?.competitions?.find(x=>String(x.id)===String(g.id));
 if(!c||ts(c.date)!==ts(g.date)||ts(g.date)>=now||c.status?.type?.completed!==true||!/^STATUS_FINAL(?:_|$)/.test(c.status.type.name||'')||!pair(c)||pair(c).awayId!==g.awayId||pair(c).homeId!==g.homeId)return [];
 const event={id:g.id,date:g.date,competitions:[c]},byTeam=new Map();
 for(const teamId of [g.awayId,g.homeId])byTeam.set(teamId,H.readGame('nhl',event,summary,teamId,now));
 return (board.policy==='nhl-matchup-research-v1'?board.tiers.flat():DP.allPicks(board)).filter(p=>String(p.gameId)===String(g.id)&&p.date===g.date&&p.key===V.playerKey(p)).flatMap(p=>{
  const actual=byTeam.get(String(p.teamId))?.players?.find(x=>x.id===String(p.playerId))?.values?.[p.metric];
  if(!Number.isSafeInteger(actual)||actual<0)return [];
  return [{key:p.key,status:(p.direction==='under'?actual<p.line:actual>=p.line)?'hit':'miss',actual,marketSettlement:false,observedAt:new Date(now).toISOString(),reason:'Identity-verified official NHL player box score'}];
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
 const matchupPicks=rank.nhlRankTargets(g,t,history,rosterRows,B.parseInjuries(summary,teamId),injuryVerified,Date.now(),true);
 return {gameId:String(g.id),teamId,historyGames:history.length,injuryVerified,picks:matchupPicks.filter(p=>p.direction==='over'),matchupPicks};
}
// Preserve current-day completeness while permitting separately dated future matchup research.
function scheduledGames(data,keys){
 if(data.some(d=>!Array.isArray(d.events)))throw Error('Incomplete NHL schedule');
 return [...new Map(data.flatMap(d=>d.events).filter(e=>keys.includes(day(e.date))&&!/cancel|postpon/i.test(e.status?.type?.description||'')).map(e=>[String(e.id),{id:String(e.id),date:e.date,state:e.status?.type?.state,competitors:e.competitions?.[0]?.competitors}])).values()].sort((a,b)=>ts(a.date)-ts(b.date));
}
function pendingMatchups(games,key,dailyNeeded,exists,now){
 return games.filter(g=>pair(g)&&/^\d+$/.test(g.id)&&g.state==='pre'&&ts(g.date)>now&&((day(g.date)===key&&dailyNeeded)||!exists(day(g.date),g.id)));
}
async function main(){
 const now=Date.now(),key=day(now),dest=path.join(root,'predictions',key+'.json');
 const next=new Date(Date.UTC(+key.slice(0,4),+key.slice(4,6)-1,+key.slice(6,8)+1)).toISOString().slice(0,10).replaceAll('-','');
 const data=await Promise.all([key,next].map(d=>D.request(BASE+'scoreboard?dates='+d+'&limit=100')));
 const fixtures=scheduledGames(data,[key,next]),games=fixtures.filter(g=>day(g.date)===key);
 const dailyNeeded=!A.read(dest,null)&&games.length&&games.every(g=>pair(g)&&g.state==='pre'&&ts(g.date)>Date.now()),matchupFile=(date,id)=>path.join(root,'matchups',date,id+'.json');
 const upcoming=pendingMatchups(fixtures,key,dailyNeeded,(date,id)=>!!A.read(matchupFile(date,id),null),Date.now());
 const teams=[];
 for(let i=0;i<upcoming.length;i+=2){
  const batch=upcoming.slice(i,i+2).filter(g=>ts(g.date)>Date.now());
  await Promise.all(batch.map(async g=>{
   try{const summary=await D.request(BASE+'summary?event='+encodeURIComponent(g.id),2),c=summary.header?.competitions?.[0],actual=pair(c),expected=pair(g);
    if(!actual||String(c.id)!==g.id||ts(c.date)!==ts(g.date)||actual.awayId!==expected.awayId||actual.homeId!==expected.homeId||c.status?.type?.state!=='pre')return;
    const rows=await Promise.all(g.competitors.map(t=>collect(g,t,summary,now)));if(day(g.date)===key)teams.push(...rows);
    const file=matchupFile(day(g.date),g.id),b=captureMatchup(g,rows,Date.now());if(b&&!A.read(file,null))A.write(file,b);
   }catch(e){console.warn('NHL matchup unavailable',g.id,e.message)}
  }));
 }
 if(dailyNeeded){const board=capture(key,games,teams,Date.now(),true);if(board)A.write(dest,board);else console.log('NHL shared board withheld: incomplete history, personnel, or pregame coverage')}
 // Grade only original matchup records in the most recent four Pacific days.
 const matchRoot=path.join(root,'matchups');
 if(fs.existsSync(matchRoot))for(const dateKey of fs.readdirSync(matchRoot).filter(x=>/^\d{8}$/.test(x)).sort().reverse().slice(0,4)){
  for(const name of fs.readdirSync(path.join(matchRoot,dateKey)).filter(x=>/^\d+\.json$/.test(x))){
   const board=A.read(path.join(matchRoot,dateKey,name),null);
   if(!board||ts(board.date)>=Date.now()||!board.tiers?.some(t=>t.length))continue;
   const file=path.join(root,'matchup-results',dateKey,name),old=A.read(file,{schemaVersion:1,gameId:board.gameId,capturedAt:board.capturedAt,legs:[]});
   if(old.capturedAt!==board.capturedAt||old.gameId!==board.gameId)continue;
   const rows=new Map(old.legs.map(x=>[x.key,x]));
   if(board.tiers.flat().every(p=>V.playerGrade(p,[rows.get(p.key)].filter(Boolean))))continue;
   try{let changed=false;for(const q of grade(board,{id:board.gameId,date:board.date,awayId:board.awayId,homeId:board.homeId},await D.request(BASE+'summary?event='+encodeURIComponent(board.gameId),2),Date.now()))if(!rows.has(q.key)){rows.set(q.key,q);changed=true}
    if(changed)A.write(file,{...old,generatedAt:new Date().toISOString(),legs:[...rows.values()]});
   }catch(e){console.warn('NHL matchup final unavailable',board.gameId,e.message)}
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
module.exports={capture,captureMatchup,grade,scheduledGames,pendingMatchups};
