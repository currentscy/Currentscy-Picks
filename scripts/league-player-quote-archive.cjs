/* First independently verified pregame quote for each frozen league-board leg.
 * The original capture quote is immutable; later observations are separate. */
const fs=require('node:fs'),path=require('node:path'),B=require('../basketball-picks.js'),D=require('../basketball-data.js'),M=require('../nfl-market-compare.js'),K=require('./kalshi-contract-audit.cjs');
const ts=Date.parse,WORKER='https://currentscy-picks-api.johnnybawmie.workers.dev',read=p=>{try{return JSON.parse(fs.readFileSync(p,'utf8'))}catch{return null}};
async function get(url){try{const r=await fetch(url,{signal:AbortSignal.timeout(12000)});return r.ok?await r.json():null}catch{return null}}
function eligible(p,b,now){return !!p.key&&Number.isFinite(ts(p.date))&&now<ts(p.date)&&ts(b.capturedAt)<=now}
async function collect(root,name,b,sport,now=Date.now()){
 const dest=path.join(root,'quotes',name),old=read(dest),rows=new Map((old?.capturedAt===b.capturedAt?old.legs||[]:[]).map(x=>[x.key,x])),snapshots=new Map();let added=0;
 for(const p of require('../dynamic-parlay.js').allPicks(b).filter(p=>eligible(p,b,now)&&!p.quote&&!rows.has(p.key))){
  const fixture={date:p.date,awayAbbr:p.awayAbbr,homeAbbr:p.homeAbbr},day=M.pacificDay(p.date);if(!fixture.awayAbbr||!fixture.homeAbbr)continue;
  if(!snapshots.has(day))snapshots.set(day,sport==='nba'?D.markets(p.date):get(WORKER+'/nfl-player-markets?date='+day));
  const snap=await snapshots.get(day),seed=sport==='nba'?B.bestMarket(p,snap?.markets):M.inspectPlayerStat(p,fixture,snap).quote;if(!seed)continue;
  const m=(await get(K.BASE+encodeURIComponent(seed.ticker)))?.market,quote=K.validate(p,seed,m,fixture,(sport==='nba'?B.SERIES:M.SERIES)[p.metric],sport==='nba'?B.marketDate(p.date):M.dateToken(p.date));
  if(quote){rows.set(p.key,{key:p.key,quote});added++}
 }
 if(added){fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,JSON.stringify({schemaVersion:1,capturedAt:b.capturedAt,day:b.day,week:b.week,generatedAt:new Date().toISOString(),legs:[...rows.values()]})+'\n')}
 return added;
}
// The original top ten can be concentrated in just a few games. Check
// exact contracts from other qualified fixtures before the parlay is frozen.
async function verifySlate(ranking,inspect,verify){
 const DP=require('../dynamic-parlay.js'),rows=new Map(),candidates=new Map();
 const remember=p=>{
  const key=DP.key(p);
  if(!rows.has(key))rows.set(key,{p,...inspect(p)});
  return rows.get(key);
 };
 const picks=ranking.picks.map(remember);
 for(const p of ranking.pool||[]){
  if(!DP.qualifies(p,DP.TIERS[0],'league'))continue;
  const row=remember(p);
  if(!row.quote||picks.includes(row))continue;
  const group=candidates.get(p.gameId)||[];
  if(group.length<2)group.push(row);
  candidates.set(p.gameId,group);
 }
 const all=[...picks];
 for(let i=0;i<2;i++)for(const group of candidates.values())if(group[i]&&all.length<32)all.push(group[i]);
 const details=new Map();
 for(let i=0;i<all.length;i+=4)await Promise.all(all.slice(i,i+4).map(async ({p,quote:seed,state})=>{
  let quote=null,marketStatus=state||'no_exact_market';
  if(seed)try{quote=await verify(p,seed);marketStatus=quote?'verified':'detail_rejected'}catch{marketStatus='detail_source_unavailable'}
  details.set(DP.key(p),{...p,quote:quote||null,marketStatus});
 }));
 return {picks:picks.map(({p})=>details.get(DP.key(p))),verified:[...details.values()].filter(p=>p.quote)};
}
module.exports={collect,eligible,verifySlate};
