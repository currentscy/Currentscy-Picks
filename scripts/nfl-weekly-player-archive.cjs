/* Immutable NFL league-wide weekly player board, independent of game parlays. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),N=require('../nfl-player-picks.js'),M=require('../nfl-market-compare.js'),H=require('../matchup-history.js'),W=require('../weekly-picks.js'),A=require('./matchup-board.cjs'),K=require('./kalshi-contract-audit.cjs'),D=require('../basketball-data.js'),L=require('./player-workload.cjs');
const DP=require('../dynamic-parlay.js');
const ledger=path.join(__dirname,'../research-ledger'),root=path.join(ledger,'weekly-player-picks/nfl'),BASE='https://site.api.espn.com/apis/site/v2/sports/football/nfl/',WORKER='https://currentscy-picks-api.johnnybawmie.workers.dev',ts=Date.parse;
const read=p=>{try{return JSON.parse(fs.readFileSync(p,'utf8'))}catch{return null}},write=(p,v)=>{fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,JSON.stringify(v)+'\n')},code=t=>new Date(t).toISOString().slice(0,10).replaceAll('-','');
async function get(url){try{const r=await fetch(url,{signal:AbortSignal.timeout(12000)});return r.ok?await r.json():null}catch{return null}}
function capture(week,games,picks,now,pool=picks,verified=picks){
 if(!games.length||games.some(g=>!H.sides(g)||W.footballWeekKey(g.date)!==week||ts(g.date)<=now||g.state!=='pre')||!picks.length||picks.length>10)return null;
 if(picks.some(p=>!games.some(g=>g.id===String(p.gameId)&&ts(g.date)===ts(p.date)&&g.competitors.some(c=>String(c.team.id)===String(p.teamId)))||!p.playerId||!Number.isInteger(p.line)||p.line<1||p.direction!=='over'))return null;
 return {schemaVersion:1,policy:'nfl-weekly-player-v1',week,capturedAt:new Date(now).toISOString(),games:games.map(g=>({id:g.id,date:g.date,awayId:String(H.sides(g).away.id),homeId:String(H.sides(g).home.id)})),dynamicParlay:DP.leagueBoard(pool,verified,games,now),picks:DP.byPrice(picks,now).map(p=>({...p,quote:p.quote&&ts(p.quote.checkedAt)<=now&&ts(p.quote.checkedAt)<ts(p.date)?p.quote:null,key:[p.gameId,p.playerId,p.metric,p.line,p.direction].join(':')})),scope:'Verified weekly league-wide statistical player ranking; no exchange combo price.'};
}
async function main(){const now=Date.now(),monday=ts(W.mondayKey(now)+'T00:00:00Z'),days=Array.from({length:15},(_,i)=>code(monday-7*86400000+i*86400000)),groups=[];
 for(let i=0;i<days.length;i+=5)groups.push(...await Promise.all(days.slice(i,i+5).map(d=>get(BASE+'scoreboard?dates='+d+'&limit=100'))));
 if(groups.some(x=>!Array.isArray(x?.events)))return console.warn('NFL weekly schedule incomplete');
 const all=[...new Map(groups.flatMap(x=>x.events).filter(e=>e.id&&H.sides(e)&&!/(cancel|postpon)/i.test(e.status?.type?.description||'')).map(e=>[String(e.id),{id:String(e.id),date:e.date,competitors:e.competitions[0].competitors,state:e.status?.type?.state}])).values()].sort((a,b)=>ts(a.date)-ts(b.date));
 const first=all.find(g=>g.state==='pre'&&ts(g.date)>now),week=first&&W.footballWeekKey(first.date);
 if(week&&!read(path.join(root,'predictions',week+'.json'))){
  const games=all.filter(g=>W.footballWeekKey(g.date)===week);
  if(games.every(g=>g.state==='pre'&&ts(g.date)>now)){
   const histories=games.map(g=>read(path.join(ledger,'matchup-history/nfl',g.id+'.json')));
   const missing=games.filter((g,i)=>!H.valid(histories[i],'nfl',g,now));
   if(missing.length)console.warn('NFL player board awaiting current histories',missing.map(g=>g.id));
   if(!missing.length){
    const teams=new Map(histories.flatMap(h=>h.teams).map(t=>[String(t.id),t])),personnel={},fixtures=games.map(g=>D.fixtureFromGame(g));
    for(let i=0;i<games.length;i+=4)await Promise.all(games.slice(i,i+4).map(async g=>{const sum=await get(BASE+'summary?event='+g.id);if(!A.verifiedSummary(g,sum))return;const sides=H.sides(g);personnel[g.id]={teams:await Promise.all([sides.away,sides.home].map(t=>A.personnel(g,t,sum)))};}));
    const unavailable=games.filter(g=>!personnel[g.id]?.teams.every(t=>t.reported&&t.depthVerified));
    if(unavailable.length)console.warn('NFL player board awaiting verified personnel',unavailable.map(g=>g.id));
    if(!unavailable.length){
     const ranking=N.candidates({fixtures,teams,personnel,now:Date.now()}),snapshots=new Map();
     const byId=new Map(fixtures.map(f=>[String(f.id),f]));
     await Promise.all([...new Set(fixtures.map(f=>M.pacificDay(f.date)))].map(async day=>{
      snapshots.set(day,await get(WORKER+'/nfl-player-markets?date='+day));
     }));
     const prepare=raw=>{
      const fixture=byId.get(String(raw.gameId));
      return {...raw,line:raw.threshold,direction:'over',awayAbbr:fixture.awayAbbr,homeAbbr:fixture.homeAbbr};
     };
     const pool=ranking.pool.map(prepare);
     const checked=await require('./league-player-quote-archive.cjs').verifySlate(
      {pool,picks:ranking.picks.map(prepare)},
      p=>M.inspectPlayerStat(p,byId.get(String(p.gameId)),snapshots.get(M.pacificDay(p.date))),
      async(p,seed)=>{
       const m=await get(K.BASE+encodeURIComponent(seed.ticker));
       return K.validate(p,seed,m?.market,byId.get(String(p.gameId)),M.SERIES[p.metric],M.dateToken(p.date));
      });
     const picks=checked.picks.map(p=>({...p,workloadExpectation:L.expected(p,teams.get(String(p.teamId)))}));
     const b=capture(week,games,picks,Date.now(),pool,checked.verified);if(b)write(path.join(root,'predictions',week+'.json'),b);
    }
   }
  }
 }
 const dir=path.join(root,'predictions');if(!fs.existsSync(dir))return;
 for(const name of fs.readdirSync(dir).filter(n=>n.endsWith('.json')).sort().reverse().slice(0,4)){const b=read(path.join(dir,name));if(!b)continue;await require('./league-player-quote-archive.cjs').collect(root,name,b,'nfl');const out=path.join(root,'results',name),old=read(out)||{schemaVersion:1,week:b.week,capturedAt:b.capturedAt,legs:[]},legs=new Map(old.legs.map(x=>[x.key,x]));for(const g of b.games){const picks=DP.allPicks(b).filter(p=>String(p.gameId)===String(g.id));if(!picks.length||ts(g.date)>Date.now()||picks.every(p=>['hit','miss'].includes(legs.get(p.key)?.status)))continue;const summary=await get(BASE+'summary?event='+g.id),result=A.grade({id:b.week+'|'+g.id,sport:'nfl',gameId:g.id,kickoff:g.date,awayId:g.awayId,homeId:g.homeId,legs:picks},summary,Date.now());for(const q of result?.legs||[])if(!['hit','miss'].includes(legs.get(q.key)?.status))legs.set(q.key,q)}if(legs.size)write(out,{...old,generatedAt:new Date().toISOString(),legs:[...legs.values()]})}
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});module.exports={capture};
