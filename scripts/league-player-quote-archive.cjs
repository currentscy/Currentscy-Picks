/* First independently verified pregame quote for each frozen league-board leg.
 * The original capture quote is immutable; later observations are separate. */
const fs=require('node:fs'),path=require('node:path'),B=require('../basketball-picks.js'),D=require('../basketball-data.js'),M=require('../nfl-market-compare.js'),K=require('./kalshi-contract-audit.cjs');
const ts=Date.parse,WORKER='https://currentscy-picks-api.johnnybawmie.workers.dev',read=p=>{try{return JSON.parse(fs.readFileSync(p,'utf8'))}catch{return null}};
async function get(url){try{const r=await fetch(url,{signal:AbortSignal.timeout(12000)});return r.ok?await r.json():null}catch{return null}}
function eligible(p,b,now){return !!p.key&&Number.isFinite(ts(p.date))&&now<ts(p.date)&&ts(b.capturedAt)<=now}
async function collect(root,name,b,sport,now=Date.now()){
 const dest=path.join(root,'quotes',name),old=read(dest),rows=new Map((old?.capturedAt===b.capturedAt?old.legs||[]:[]).map(x=>[x.key,x])),snapshots=new Map();let added=0;
 for(const p of b.picks.filter(p=>eligible(p,b,now)&&!p.quote&&!rows.has(p.key))){
  const fixture={date:p.date,awayAbbr:p.awayAbbr,homeAbbr:p.homeAbbr},day=M.pacificDay(p.date);if(!fixture.awayAbbr||!fixture.homeAbbr)continue;
  if(!snapshots.has(day))snapshots.set(day,sport==='nba'?D.markets(p.date):get(WORKER+'/nfl-player-markets?date='+day));
  const snap=await snapshots.get(day),seed=sport==='nba'?B.bestMarket(p,snap?.markets):M.inspectPlayerStat(p,fixture,snap).quote;if(!seed)continue;
  const m=(await get(K.BASE+encodeURIComponent(seed.ticker)))?.market,quote=K.validate(p,seed,m,fixture,(sport==='nba'?B.SERIES:M.SERIES)[p.metric],sport==='nba'?B.marketDate(p.date):M.dateToken(p.date));
  if(quote){rows.set(p.key,{key:p.key,quote});added++}
 }
 if(added){fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,JSON.stringify({schemaVersion:1,capturedAt:b.capturedAt,day:b.day,week:b.week,generatedAt:new Date().toISOString(),legs:[...rows.values()]})+'\n')}
 return added;
}
module.exports={collect,eligible};
