/* Immutable daily NBA player targets; same daily selector as the browser. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),B=require('../dashboard/basketball-picks.js'),H=require('../dashboard/matchup-history.js'),D=require('../dashboard/basketball-data.js'),A=require('./matchup-board.cjs'),K=require('./kalshi-contract-audit.cjs');
const DP=require('../dashboard/dynamic-parlay.js');
const root=path.join(__dirname,'../research-ledger/daily-player-picks/nba'),BASE='https://site.api.espn.com/apis/site/v2/sports/basketball/nba/',dayKey=t=>B.ptDay(t).replaceAll('-',''),ts=Date.parse;
const read=p=>{try{return JSON.parse(fs.readFileSync(p,'utf8'))}catch{return null}},write=(p,v)=>{fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,JSON.stringify(v)+'\n')};
// Three overlapping scoreboard dates can describe the same game. Do not let
// response order silently choose between changed opponents or tip times.
function slate(rows,day){
 const byId=new Map();
 for(const e of rows.flatMap(r=>r.events)){
  if(!e?.id||!Number.isFinite(ts(e.date)))return [];
  const id=String(e.id),g={id,date:e.date,competitors:e.competitions?.[0]?.competitors,state:e.status?.type?.state};
  const pair=H.sides(g),excluded=/cancel|postpon|suspend|abandon/i.test([e.status?.type?.name,e.status?.type?.description].join(' '));
  const signature=JSON.stringify([ts(g.date),g.state,pair?.away?.id,pair?.home?.id,excluded]);
  if(byId.has(id)&&byId.get(id).signature!==signature)return [];
  byId.set(id,{signature,g,excluded});
 }
 return [...byId.values()].filter(x=>!x.excluded&&dayKey(x.g.date)===day).map(x=>x.g);
}
function capture(day,games,result,now,phase4=false){
 if(!Number.isFinite(now)||!games.length||new Set(games.map(g=>String(g?.id))).size!==games.length||games.some(g=>!g?.id||!Number.isFinite(ts(g.date))||!H.sides(g)||dayKey(g.date)!==day||ts(g.date)<=now||g.state!=='pre')||result.status!=='ready'||result.partial||result.scannedGames!==games.length||result.usableTeams!==new Set(games.flatMap(g=>g.competitors.map(c=>String(c.team.id)))).size||!games.every(g=>result.injuryChecked?.[g.id]===true))return null;
 const picks=(result.picks||[]).filter(p=>games.some(g=>String(g.id)===String(p.gameId)&&ts(g.date)===ts(p.date)&&g.competitors.some(c=>String(c.team.id)===String(p.teamId)))&&p.playerId&&Number.isFinite(p.score)&&Number.isInteger(p.line)&&['over','under'].includes(p.direction)).slice(0,10);
 if(!picks.length)return null;
 return {schemaVersion:1,policy:'nba-daily-player-v1',day,capturedAt:new Date(now).toISOString(),games:games.map(g=>({id:g.id,date:g.date,awayId:String(H.sides(g).away.id),homeId:String(H.sides(g).home.id)})),dynamicParlay:DP.leagueBoard(result.pool||picks,result.verified||picks,games,now,phase4),picks:DP.byPrice(picks.map(p=>({...p,quote:null,market:null})),now).map(p=>({...p,market:null,quote:null,key:[p.gameId,p.playerId,p.metric,p.line,p.direction].join(':')})),scope:'First full verified Pacific-day slate, before first tipoff; league-wide statistical research list, not exchange combo settlement.'};
}
async function fetchJSON(url){const r=await fetch(url,{signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error('HTTP '+r.status);return r.json()}
async function verifyPrices(data){
 return {...require('../dashboard/market-access.js').sportsOnly(data),verified:[]};
}
async function main(){const now=Date.now(),day=dayKey(now),dest=path.join(root,'predictions',day+'.json');
 if(!read(dest)){
  const dates=[...new Set([new Date(now-8*3600000).toISOString().slice(0,10).replaceAll('-',''),new Date(now+24*3600000).toISOString().slice(0,10).replaceAll('-',''),day])];
  const rows=await Promise.all(dates.map(d=>fetchJSON(BASE+'scoreboard?dates='+d+'&limit=100')));
  if(rows.some(x=>!Array.isArray(x.events)))throw Error('Incomplete schedule');
  const games=slate(rows,day);
  if(games.length&&games.every(g=>g.state==='pre'&&ts(g.date)>Date.now())){const data=await verifyPrices(await D.load('nba',games,{}),games),board=capture(day,games,data,Date.now(),true);if(board)write(dest,board);else console.log('Daily capture withheld: full slate or verified personnel unavailable')}
 }
 for(const d of [day,dayKey(now-86400000),dayKey(now-2*86400000)]){const b=read(path.join(root,'predictions',d+'.json'));if(!b)continue;await require('./league-player-quote-archive.cjs').collect(root,d+'.json',b,'nba');const out=path.join(root,'results',d+'.json'),old=read(out)||{schemaVersion:1,day:d,capturedAt:b.capturedAt,legs:[]},legs=new Map(old.legs.map(x=>[x.key,x]));
 for(const g of b.games){const picks=DP.allPicks(b).filter(p=>String(p.gameId)===String(g.id));if(!picks.length||ts(g.date)>Date.now()||picks.every(p=>['hit','miss'].includes(legs.get(p.key)?.status)))continue;
 try{const summary=await fetchJSON(BASE+'summary?event='+encodeURIComponent(g.id)),r=A.grade({id:b.day+'|'+g.id,sport:'nba',gameId:g.id,kickoff:g.date,awayId:g.awayId,homeId:g.homeId,legs:picks},summary,Date.now());for(const q of r?.legs||[]){if(!['hit','miss'].includes(legs.get(q.key)?.status))legs.set(q.key,q)}}catch(e){console.warn('Daily grade unavailable',g.id,String(e.message))}
 }if(legs.size)write(out,{...old,generatedAt:new Date().toISOString(),legs:[...legs.values()]})}
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});module.exports={capture,slate};
