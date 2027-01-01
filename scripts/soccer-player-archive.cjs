/* Immutable soccer player research, reusing the exact published fixture score,
 * shared lineup verifier, and existing soccer candidate engine. No raw statistics stored. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),A=require('./pick-audit.cjs'),P=require('../ai-core/production-forecast.js'),H=require('../dashboard/historical-player-research.js'),E=require('../dashboard/soccer-evidence.js'),D=require('../dashboard/basketball-data.js');
const scopes=['soccer:eng.1','soccer:uefa.champions','soccer:fifa.world'],root=path.join(__dirname,'../research-ledger/matchup-decisions/soccer-players'),ts=Date.parse,iso=x=>new Date(x).toISOString(),finite=Number.isFinite,base=s=>'https://site.api.espn.com/apis/site/v2/sports/soccer/'+s.slice(7)+'/',key=(scope,id,kick)=>H.soccerPlayerScope(scope)&&/^\d+$/.test(String(id))&&finite(ts(kick))?scope.slice(7)+'-'+id+'-'+ts(kick):null;
const playerKey=p=>[p.teamId,p.playerId,p.metric].join('|');
const same=(p,g)=>p.scope===g.scope&&String(p.gameId)===String(g.id)&&ts(p.kickoff)===ts(g.date)&&p.sides?.length===2&&g.competitors.every(c=>p.sides.filter(x=>x.side===c.homeAway&&String(x.id)===String(c.team.id)).length===1);
function fixture(p){
 if(!p||!H.soccerPlayerScope(p.scope)||!key(p.scope,p.gameId,p.kickoff)||String(p.eventId||p.gameId)!==String(p.gameId)||!['matchup','analysis','top'].includes(p.kind)||p.marketComparison||!p.id||!p.modelVersion||!(ts(p.capturedAt)<ts(p.kickoff))||p.sides?.length!==2)return null;
 if(p.sourcePath&&p.sourcePath!=='soccer/'+p.scope.slice(7))return null;
 const g={scope:p.scope,id:String(p.gameId),date:p.kickoff,sourcePath:'soccer/'+p.scope.slice(7),competitors:p.sides.map(s=>({homeAway:s.side,team:{id:String(s.id),displayName:s.name}}))};
 const ids=P.identity(g),x=p.soccerIntelligence;if(!ids||p.productionFixture!==P.fixtureKey(p.scope,g)||![x?.awayXg,x?.homeXg].every(v=>finite(v)&&v>=0&&v<=10))return null;
 const script=P.scoreScript(p.scope,g,{awayScore:p.projected?.[ids.awayId],homeScore:p.projected?.[ids.homeId],winner:p.winner,winnerId:p.winnerId,modelVersion:p.modelVersion,productionFixture:p.productionFixture});
 return script?{g,script,goals:{away:x.awayXg,home:x.homeXg}}:null;
}
function capture(p,summary,teams,lineupAt,now,learning=null){
 const f=fixture(p);if(!f||!(ts(p.capturedAt)<=now&&ts(lineupAt)<=now&&now<ts(p.kickoff)))return null;
 const {g,script,goals}=f,c=summary?.header?.competitions?.[0];
 if(!E.identity(summary,g)||ts(c.date)!==ts(g.date)||c.status?.type?.state!=='pre'||c.status?.type?.completed===true)return null;
 const lineups=E.lineup(summary,g,lineupAt);if(!lineups?.away||!lineups?.home)return null;
 const e={lineups,lineupAt,lineupFixture:{id:g.id,date:g.date,participants:g.competitors.map(x=>x.homeAway+':'+x.team.id).sort().join('|')}};
 if(['away','home'].some(s=>script.score[s]>0&&H.verifiedGames(p.scope,script[s+'Id'],teams.find(t=>t.teamId===script[s+'Id'])?.research,now).filter(x=>x.regulationVerified===true).length<8))return null;
 const candidates=H.soccerCandidates(p.scope,g,script,goals,teams,e,now).map(x=>({...x,key:playerKey(x)})),selectedRows=H.soccerModerate(p.scope,g,script,goals,teams,e,now,learning).map(x=>({...x,key:playerKey(x)})),selected=selectedRows.map(playerKey);
 return {schemaVersion:1,policy:'soccer-player-archive-v1',id:key(p.scope,p.gameId,p.kickoff),scope:p.scope,gameId:g.id,kickoff:g.date,sourceForecastId:p.id,modelVersion:p.modelVersion,capturedAt:iso(now),score:script.score,goals,sides:p.sides,source:base(p.scope)+'summary?event='+g.id,lineupAt,candidates,selected,selectedRows};
}
function grade(board,summary,now){
 const c=summary?.header?.competitions?.[0],g={id:board.gameId,date:board.kickoff,competitors:board.sides.map(s=>({homeAway:s.side,team:{id:s.id}}))};
 if(board.policy!=='soccer-player-archive-v1'||!(ts(board.capturedAt)<ts(board.kickoff)&&ts(board.kickoff)<now)||!E.identity(summary,g)||ts(c.date)!==ts(g.date)||c.status?.type?.completed!==true||c.status.type.state!=='post')return [];
 const event={id:g.id,date:g.date,competitions:[c]},teams=new Map(board.sides.map(s=>[s.id,H.readGame(board.scope,event,summary,s.id,now)]));
 if([...teams.values()].some(x=>!x||x.regulationVerified!==true))return [];
 return board.candidates.flatMap(p=>{
  const rs=teams.get(p.teamId)?.players?.filter(x=>x.id===p.playerId)||[],actual=rs[0]?.values?.[p.metric];
  if(rs.length!==1||!Number.isSafeInteger(actual)||actual<0||p.key!==playerKey(p))return [];
  return [{key:p.key,actual,status:actual>=1?'hit':'miss',observedAt:iso(now),marketSettlement:false,source:board.source}];
 });
}
async function teamHistory(scope,g,teamId,now){
 const schedule=await D.request(base(scope)+'teams/'+encodeURIComponent(teamId)+'/schedule',1).catch(()=>null);
 if(!Array.isArray(schedule?.events))return {teamId,research:[]};
 const seen=new Set(),past=schedule.events.filter(e=>e.id&&ts(e.date)<now&&ts(e.date)>=now-120*86400000&&(e.status?.type?.completed===true||e.competitions?.[0]?.status?.type?.completed===true)&&e.competitions?.[0]?.competitors?.some(x=>String(x.team?.id)===teamId)).sort((a,b)=>ts(b.date)-ts(a.date)).filter(e=>{if(seen.has(String(e.id)))return false;seen.add(String(e.id));return true}).slice(0,15);
 const research=(await Promise.all(past.map(async e=>{try{return H.readGame(scope,e,await D.request(base(scope)+'summary?event='+encodeURIComponent(e.id)),teamId,Math.min(now,ts(g.date)))}catch{return null}}))).filter(Boolean);
 return {teamId,research};
}
const dates=now=>[A.dateKey(now),A.dateKey(now+86400000)];
async function main(){
 const now=Date.now(),dir=path.join(root,'predictions'),out=path.join(root,'results'),learning=A.read(path.join(root,'report.json'),null)?.learning;fs.mkdirSync(dir,{recursive:true});
 for(const scope of scopes){
  const records=dates(now).flatMap(d=>A.read(path.join(A.root,'predictions',A.scopePath(scope),d+'.json'),[])),by=new Map();
  for(const p of records){const f=fixture(p);if(!f||!(ts(p.capturedAt)<=now&&ts(p.kickoff)>now&&ts(p.kickoff)-now<=90*60000))continue;const id=key(scope,p.gameId,p.kickoff),old=by.get(id);if(!old||ts(old.capturedAt)<ts(p.capturedAt))by.set(id,p)}
  for(const [id,p] of by){const dest=path.join(dir,id+'.json');if(A.read(dest,null)||ts(p.kickoff)<=Date.now())continue;
   try{const f=fixture(p),summary=await D.request(base(scope)+'summary?event='+p.gameId,10),lineupAt=iso(Date.now()),c=summary?.header?.competitions?.[0],lineups=E.lineup(summary,f.g,lineupAt);
    if(!lineups?.away||!lineups?.home||c?.status?.type?.state!=='pre'||ts(c.date)!==ts(p.kickoff))continue;
    const teams=await Promise.all(p.sides.map(s=>f.script.score[s.side]===0?{teamId:s.id,research:[]}:teamHistory(scope,f.g,s.id,Date.now())));
    const board=capture(p,summary,teams,lineupAt,Date.now(),learning);if(board)A.write(dest,board);
   }catch(e){console.warn('Soccer player pregame evidence unavailable',id,String(e.message).slice(0,100))}
  }
 }
 for(const name of fs.readdirSync(dir).filter(x=>/^[a-z.0-9]+-\d+-\d+\.json$/.test(x))){
  const b=A.read(path.join(dir,name),null);if(!b||!H.soccerPlayerScope(b.scope)||!(ts(b.kickoff)<now&&ts(b.kickoff)>now-5*86400000)||!b.candidates.length)continue;
  const dest=path.join(out,name),old=A.read(dest,{schemaVersion:1,id:b.id,capturedAt:b.capturedAt,legs:[]});
  if(old.capturedAt!==b.capturedAt||old.legs.length===b.candidates.length)continue;
  try{const fresh=grade(b,await D.request(b.source,5),Date.now()),map=new Map(old.legs.map(x=>[x.key,x]));for(const x of fresh)if(!map.has(x.key))map.set(x.key,x);if(map.size>old.legs.length)A.write(dest,{...old,generatedAt:iso(Date.now()),legs:[...map.values()]})}catch(e){console.warn('Soccer player final unavailable',b.id,String(e.message).slice(0,100))}
 }
 const boards=fs.readdirSync(dir).filter(x=>x.endsWith('.json')).map(name=>A.read(path.join(dir,name),null)).filter(Boolean),results=boards.map(b=>A.read(path.join(out,b.id+'.json'),null)).filter(Boolean);
 const counts={boards:boards.length,withSelected:boards.filter(b=>b.selected.length).length,candidates:boards.reduce((n,b)=>n+b.candidates.length,0),graded:results.reduce((n,r)=>n+r.legs.length,0)};
 A.write(path.join(root,'report.json'),{schemaVersion:1,generatedAt:iso(Date.now()),counts,learning:require('../ai-core/margin-learning.js').soccerPlayerLearning(boards,results,Date.now())});
 console.log(JSON.stringify(counts));
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});
module.exports={fixture,capture,grade,playerKey,key};